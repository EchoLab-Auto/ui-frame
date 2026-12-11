import { clamp, type ArtState } from '../types'
import type { ImageMask } from './types'
import { dotGeometry } from './dot-mask'
import { BREATH_FREQ, buildCenters } from './shared'

/**
 * 粒子人像蒙版（`mask: 'particles'`）——**半调网点人像，悬停散开露照片**。
 *
 * ## 观感（按原版逐帧测过时序）
 *
 * 同一张亮度栅格，静止时是一张**单色网点照片**：每格一个圆点，暗处点大、
 * 亮处点小（经典半调）。鼠标进入后，粒子从指针处**向外散开**、缩小、变淡，
 * 压在下面的**彩色原图**从缝里透出来；移开再收回。
 *
 * 实测曲线（10fps 采样人物区饱和度）：`0~0.5s` 静止（7.6）→ `0.5~0.9s`
 * 迅速升到 37 → 稳定到 `1.9s` → `1.9~2.5s` 缓慢回落到 8.6。
 * 所以**进快出慢**：展开约 0.4s、收回约 0.6s。匀速或对称曲线都不像。
 *
 * ## 两条与"聚拢式粒子"相反的决定
 *
 * 1. **静止态就是成品**，不是等待态。散成一团噪点在等待并不能让人看出"这
 *    是一张人脸"——那是坏掉的噪点图。静止态必须是能直接看的网点人像。
 * 2. **照片是画在画布上的，不是 DOM 叠层**。逐格用采样到的 RGB 填小方块，
 *    只在粒子散开的地方填。DOM 叠层要靠 canvas 透明才能露出来，而
 *    `render` 会先铺背景色；改成透明会把「切主题时底色跟着变」这件事弄丢。
 *
 * ## 为什��点大小按 `1 - 亮度`
 *
 * 半调是**墨**的逻辑：越暗墨越厚。按亮度直接映射会把照片画成负片。
 * 实测原片静止帧：人物特征（眼、发）比背景暗，正是墨厚的那些位置。
 *
 * ## 性能
 *
 * 静止态是**每帧全量重画**（几千颗），所以按「半径 8 档 × 透明度 4 档」合并
 * 路径，每桶一次 `beginPath`/`fill`。照片的逐格方块只在散开区域画，且与粒子
 * 共用同一趟遍历。
 */

/** 半径量化档数（8 档在 8.7px 网格上的直径差约 0.5px，肉眼不可分） */
const RADIUS_BUCKETS = 8
/** 透明度量化档数 */
const ALPHA_BUCKETS = 4
const TOTAL_BUCKETS = RADIUS_BUCKETS * ALPHA_BUCKETS

/** 半调墨色的最大不透明度（再高会把亮部也压成实心） */
const INK_ALPHA = 0.88
/** 散开后粒子的最小不透明度（留一点残影，全消失会像"删了一层"） */
const SCATTER_ALPHA = 0.1
/** 散开后半径的残余比例 */
const SCATTER_SCALE = 0.22
/** 散开距离 = pitch × 该系数（再乘每粒子的固定方向与抖动） */
const SCATTER_PITCHES = 1.9
/** 波前占总进度的比例：0.55 表示最远的粒子在 progress=0.55 才起步 */
const WAVE_SPREAD = 0.55
/** 展开趋近速率（1/s）。约 0.4s 到 95%，对应原片 0.5→0.9s 那段 */
const REVEAL_RATE = 8
/** 收回速率（1/s）。约 0.65s，对应原片 1.9→2.5s */
const RELOCK_RATE = 4.5
/** 亮度低于此值的格子不出粒子（纯亮部，网点本来就该空着） */
const LUM_CUTOFF = 0.02
/** 逐格照片开始显形的散开量阈值：低于它只画粒子，不画照片 */
const PHOTO_FROM = 0.15
/** 从"开始显形"到"完全不透明"还要多少散开量 */
const PHOTO_SPAN = 0.5
/** 单帧时间步上限（切标签页回来时 dt 会是几秒，直接跳完动画很难看） */
const DT_MAX = 0.1

interface ParticleScratch {
  /** 每粒子的散开方向（单位向量；由指针位置决定，无指针时用黄金角） */
  dirX: Float32Array
  dirY: Float32Array
  /** 散开距离的固定抖动 0.7~1.3 */
  reach: Float32Array
  /** 波前延迟 0~1（已归一到 progress 尺度） */
  delay: Float32Array
  /** 每列 / 每行中心坐标 */
  colX: Float32Array
  rowY: Float32Array
  /** 分桶坐标缓冲（每桶存 x,y,r,alpha 交替；每帧清长度复用） */
  buckets: number[][]
  /** 展开进度 0~1（静止 = 0，全散开 = 1） */
  progress: number
  /** 上一帧的 t（算 dt） */
  lastT: number
  /** 上一帧指针是否在展开态（上升沿重排方向与波前） */
  wasRevealing: boolean
}

function emptyScratch(): ParticleScratch {
  return {
    dirX: new Float32Array(0),
    dirY: new Float32Array(0),
    reach: new Float32Array(0),
    delay: new Float32Array(0),
    colX: new Float32Array(0),
    rowY: new Float32Array(0),
    buckets: [],
    progress: 0,
    lastT: -1,
    wasRevealing: false,
  }
}

/**
 * 整数哈希 → [0, 1)。确定性、无浮点误差、不受 32 位截断影响。
 *
 * 为什么不用 `i * 2654435761 >>> 8`：`>>>` 会先把操作数按 ToUint32 截断，
 * 乘积一旦超 32 位，结果就是"看起来随机"的另一个数——实测会让一部分粒子
 * 的散开幅度落到 0 附近，静止态里出现几颗恰好不动的点。
 */
function hash01(n: number): number {
  let x = (n + 0x9e3779b9) | 0
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad)
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97)
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296
}

/** 平滑阶跃：`3p² - 2p³`（两端速度为 0，观感是"化开"而不是"飞过去"） */
function smoothstep(p: number): number {
  return p * p * (3 - 2 * p)
}

/**
 * 重排散开方向与波前：方向背离指针，延迟按到指针的距离。
 *
 * 只在展开上升沿调一次——每帧重排的话，指针一动方向就跳，整片粒子会抖成
 * 噪点。上升沿固定下来的方向才像"被指针推开"。
 *
 * 指针不活跃（键盘触发 / 首帧）时退化成黄金角螺旋 + 对角线波前，至少比
 * "同时消失"好看。
 */
function reseed(
  s: ParticleScratch,
  active: boolean,
  px: number,
  py: number,
  cols: number,
  rows: number
): void {
  const golden = Math.PI * (3 - Math.sqrt(5))
  let maxDist = 1
  if (active) {
    for (let r = 0, i = 0; r < rows; r++) {
      const dy = s.rowY[r] - py
      for (let c = 0; c < cols; c++, i++) {
        const dx = s.colX[c] - px
        const d = Math.sqrt(dx * dx + dy * dy)
        if (d > maxDist) maxDist = d
      }
    }
  }
  for (let r = 0, i = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++, i++) {
      if (active) {
        const dx = s.colX[c] - px
        const dy = s.rowY[r] - py
        const d = Math.sqrt(dx * dx + dy * dy)
        if (d > 0.0001) {
          // 背离指针：被"推开"而不是被吸走
          s.dirX[i] = dx / d
          s.dirY[i] = dy / d
        } else {
          s.dirX[i] = Math.cos(golden * i)
          s.dirY[i] = Math.sin(golden * i)
        }
        s.delay[i] = (d / maxDist) * WAVE_SPREAD
      } else {
        s.dirX[i] = Math.cos(golden * i)
        s.dirY[i] = Math.sin(golden * i)
        s.delay[i] = ((c + r) / Math.max(1, cols - 1 + rows - 1)) * WAVE_SPREAD
      }
    }
  }
}

/**
 * 粒子人像蒙版。
 *
 * 交互能力来自 `state.reactive`：它为 false 时（`reactive` prop 关闭、触屏、
 * 系统要求减少动态）**停在静止态**——一张完整的网点人像。这正是新语义下
 * 正确的降级：效果本身是"悬停才发生"的，没有悬停就看成品。
 */
export const particleMask: ImageMask = {
  name: 'particles',

  cell(state) {
    const { pitch } = dotGeometry(state)
    return { w: pitch, h: pitch }
  },

  create() {
    return emptyScratch()
  },

  build(grid, scratch) {
    const s = scratch as ParticleScratch
    const n = Math.max(1, grid.cols * grid.rows)
    const centers = buildCenters(grid)
    s.colX = centers.colX
    s.rowY = centers.rowY
    s.dirX = new Float32Array(n)
    s.dirY = new Float32Array(n)
    s.reach = new Float32Array(n)
    s.delay = new Float32Array(n)
    // 吞吐量抖动：等距散开像网格，抖一下才像被推开的一团
    for (let i = 0; i < n; i++) s.reach[i] = 0.7 + 0.6 * hash01(i + 7919)
    reseed(s, false, 0, 0, grid.cols, grid.rows)
    s.buckets = []
    for (let b = 0; b < TOTAL_BUCKETS; b++) s.buckets.push([])
    s.lastT = -1
  },

  draw(ctx, grid, state: ArtState, scratch, t) {
    const s = scratch as ParticleScratch
    const n = grid.cols * grid.rows
    // 懒校验：测试手工构造 data、或几何被外部改动时自愈
    if (s.colX.length !== grid.cols || s.dirX.length !== Math.max(1, n)) {
      particleMask.build(grid, s)
    }

    // ── 时间步与展开进度 ──
    const dt = s.lastT < 0 ? 0 : clamp(t - s.lastT, 0, DT_MAX)
    s.lastT = t
    const geom = dotGeometry(state)
    const speed = clamp(state.speed, 0.1, 8)
    const interactive = state.reactive && state.pointer.active
    const target = interactive ? 1 : 0
    const rate = (target > s.progress ? REVEAL_RATE : RELOCK_RATE) * speed
    const ease = dt > 0 ? 1 - Math.exp(-rate * dt) : 0
    s.progress += (target - s.progress) * ease
    if (target === 1 && s.progress > 0.999) s.progress = 1
    if (target === 0 && s.progress < 0.001) s.progress = 0

    // 上升沿重排方向与波前（见 reseed 的注释）。静止起步时顺带把进度归零，
    // 否则旧的 delay 会让整片先亮一下。
    if (interactive && !s.wasRevealing) {
      reseed(s, true, state.pointer.x, state.pointer.y, grid.cols, grid.rows)
    }
    s.wasRevealing = interactive

    const p = s.progress

    // ── 呼吸（每帧一次 sin）──
    //
    // 这里**不用** `breatheAt` 那套逐格相位展开：那套是给"流光扫过"用的，
    // 而网点人像要的是整片一起轻轻胀缩——逐格错相会让网点边缘泛起一层
    // 涟漪，像水面而不是纸。一个全局标量就够，也省掉两张相位表。
    const breath = 0.965 + 0.035 * Math.sin(t * BREATH_FREQ)

    const cols = grid.cols
    const rows = grid.rows
    const lum = grid.lum
    const rgb = grid.rgb
    const colX = s.colX
    const rowY = s.rowY
    const dirX = s.dirX
    const dirY = s.dirY
    const reach = s.reach
    const delay = s.delay

    const rMax = Math.max(0.5, geom.rMax)
    const rMin = geom.rMin
    const scatterDist = grid.cellW * SCATTER_PITCHES
    const cellW = grid.cellW
    const cellH = grid.cellH
    const offX = grid.offsetX
    const offY = grid.offsetY

    for (let b = 0; b < TOTAL_BUCKETS; b++) s.buckets[b].length = 0

    // ── pass 1：逐粒子算散开量、位置、半径，顺手画透出来的照片 ──
    let idx = 0
    for (let row = 0; row < rows; row++) {
      const baseY = rowY[row]
      for (let col = 0; col < cols; col++, idx++) {
        const v = lum[idx]
        // 波前：delay 之前的粒子还没动，之后在剩余区间里平滑散开
        const raw = p > 0 ? (p - delay[idx]) / (1 - WAVE_SPREAD) : 0
        const local = raw <= 0 ? 0 : raw >= 1 ? 1 : smoothstep(raw)

        // 照片只在粒子已经让开的位置显形。画在粒子**之前**——先透出底色，
        // 再把粒子画到散开后的位置上，否则照片会盖住还没来得及散的点。
        if (rgb && local > PHOTO_FROM) {
          const cover = clamp((local - PHOTO_FROM) / PHOTO_SPAN, 0, 1)
          if (cover > 0.02) {
            const q = idx * 3
            ctx.fillStyle = `rgb(${rgb[q]},${rgb[q + 1]},${rgb[q + 2]})`
            ctx.globalAlpha = cover
            // 多铺 0.5px 消掉相邻方块之间的缝（缩放取整会露出背景色细线）
            ctx.fillRect(offX + col * cellW, offY + row * cellH, cellW + 0.5, cellH + 0.5)
          }
        }

        // 几乎纯亮的格子本来就没有墨，静止态看不见，散开时也没有照片要透
        if (v < LUM_CUTOFF) continue

        const move = local * scatterDist * reach[idx]
        const x = colX[col] + dirX[idx] * move
        const y = baseY + dirY[idx] * move

        // 半调：暗处墨厚（半径大）。乘呼吸只影响静止态的轻微胀缩。
        const inkR = (rMin + (rMax - rMin) * (1 - clamp(v, 0, 1))) * breath
        const r = inkR * (1 - local * (1 - SCATTER_SCALE))
        if (r < 0.18) continue

        const alpha = INK_ALPHA + (SCATTER_ALPHA - INK_ALPHA) * local
        const rb = Math.min(RADIUS_BUCKETS - 1, Math.round((r / rMax) * (RADIUS_BUCKETS - 1)))
        // 下限 1：0 档由 pass 2 的 `ab = 0` 跳过，太淡的粒子没必要进桶
        const ab = Math.max(1, Math.round(alpha * (ALPHA_BUCKETS - 1)))
        s.buckets[rb * ALPHA_BUCKETS + ab].push(x, y, r)
      }
    }
    ctx.globalAlpha = 1

    // ── pass 2：每桶一次状态切换（半径与透明度在桶内恒定）──
    ctx.fillStyle = state.fg
    for (let rb = 0; rb < RADIUS_BUCKETS; rb++) {
      for (let ab = 1; ab < ALPHA_BUCKETS; ab++) {
        const pts = s.buckets[rb * ALPHA_BUCKETS + ab]
        const count = pts.length
        if (count === 0) continue
        ctx.globalAlpha = ab / (ALPHA_BUCKETS - 1)
        ctx.beginPath()
        for (let i = 0; i < count; i += 3) {
          const x = pts[i]
          const y = pts[i + 1]
          const r = pts[i + 2]
          // moveTo 到圆周起点再 arc：否则相邻粒子间会连出一条直线
          ctx.moveTo(x + r, y)
          ctx.arc(x, y, r, 0, Math.PI * 2)
        }
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  },
}
