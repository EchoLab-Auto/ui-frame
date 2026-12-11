import { clamp, type ArtState } from '../types'
import type { ImageMask } from './types'
import { dotGeometry } from './dot-mask'
import { BREATH_FREQ, buildCenters } from './shared'

/**
 * 粒子人像蒙版（`mask: 'particles'`）——**半调网点人像，悬停散开露照片**。
 *
 * ## 观感（按原版逐帧测过时序）
 *
 * 静止时是一张**单色网点照片**：每格一个圆点，暗处点大、亮处点小（经典半调）。
 * 鼠标进入后，粒子从指针处**向外散开**、缩小、变淡，压在下面的**彩色原图**
 * 从缝里透出来；移开再收回。
 *
 * 实测曲线（10fps 采样人物区饱和度）：`0~0.5s` 静止（7.6）→ `0.5~0.9s`
 * 迅速升到 37 → 稳定到 `1.9s` → `1.9~2.5s` 缓慢回落到 8.6。
 * 所以**进快出慢**：展开约 0.4s、收回约 0.65s。
 *
 * ## 性能：三条快路径
 *
 * 这个蒙版的默认状态（静止）恰恰是**成本最高**的状态——全画面几千个点，每帧
 * 都要重画。而它又占了 99% 的帧。三条优化都围绕这件事：
 *
 * 1. **静止态位图缓存**：静止帧只 `drawImage` 一次，不进逐格循环。呼吸用
 *    整体缩放表达（±3.5%，肉眼是"轻轻起伏"），因此不必每帧重绘几千个圆弧。
 *    缓存键里含画布尺寸、偏移、前景色与点径——任一变化就重建。
 * 2. **照片走 ImageData + 一次 drawImage**：散开时要逐格透出照片。原先每格
 *    一次 `fillStyle = \`rgb(…)''` + `fillRect`，等于**每格两次 canvas 状态
 *    切换**（字符串拼接还要另算），几千格就是几千次。现在改成往一张
 *    `cols×rows` 的 ImageData 里写 alpha 字节，然后一次 `putImageData` +
 *    一次缩放 `drawImage`（`imageSmoothingEnabled = false` 得到硬边方块）。
 *    每帧成本从"几千次状态切换"降到"几千次字节写 + 两次 canvas 调用"。
 * 3. **圆弧按桶合并**：散开中仍有几千个圆弧，按「半径 8 档 × 透明度 4 档」
 *    合并成最多 32 条路径，每桶一次 `beginPath`/`fill`。
 *
 * 三条都有**降级路径**：拿不到离屏 2D 上下文时（jsdom、极老环境）退回逐格
 * `fillRect` 与逐帧圆弧——功能不变，只是慢。降级不是"失败"，是显式的环境差异。
 */

/** 半径量化档数（8 档在 8.7px 网格上的直径差约 0.5px，肉眼不可分） */
const RADIUS_BUCKETS = 8
/** 透明度量化档数 */
const ALPHA_BUCKETS = 4
const TOTAL_BUCKETS = RADIUS_BUCKETS * ALPHA_BUCKETS

/** 半调墨色的最大不透明度（再高会把亮部压成实心） */
const INK_ALPHA = 0.88
/** 散开后粒子的最小不透明度（留残影；全消失会像"删了一层"） */
const SCATTER_ALPHA = 0.1
/** 散开后半径的残余比例 */
const SCATTER_SCALE = 0.22
/** 散开距离 = pitch × 该系数（再乘每粒子的固定抖动） */
const SCATTER_PITCHES = 1.9
/** 波前占总进度的比例：0.55 表示最远的粒子在 progress=0.55 才起步 */
const WAVE_SPREAD = 0.55
/** 展开趋近速率（1/s）。约 0.4s 到 95%，对应原片 0.5→0.9s */
const REVEAL_RATE = 8
/** 收回速率（1/s）。约 0.65s，对应原片 1.9→2.5s */
const RELOCK_RATE = 4.5
/** 亮度低于此值的格子不出粒子（纯亮部，网点本来就该空着） */
const LUM_CUTOFF = 0.02
/** 逐格照片开始显形的散开量阈值 */
const PHOTO_FROM = 0.15
/** 从"开始显形"到"完全不透明"还要多少散开量 */
const PHOTO_SPAN = 0.5
/** 单帧时间步上限（切标签页回来时 dt 会是几秒，直接跳完动画很难看） */
const DT_MAX = 0.1
/** 判定"已静止"的阈值：低于它就只画缓存位图 */
const STILL_EPSILON = 0.004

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
  /** 分桶坐标缓冲（每桶存 x,y,r 交替；每帧清长度复用） */
  buckets: number[][]
  /** 展开进度 0~1（静止 = 0，全散开 = 1） */
  progress: number
  /** 上一帧的 t（算 dt） */
  lastT: number
  /** 上一帧指针是否在展开态（上升沿重排方向与波前） */
  wasRevealing: boolean

  // ── 缓存（见文件头"三条快路径"） ──
  /** 缓存键：画布尺寸 / 栅格几何 / 前景色 / 点径，任一变化即重建 */
  cacheKey: string
  /** 静止态位图（null = 无离屏上下文，走逐帧圆弧） */
  locked: HTMLCanvasElement | null
  /** 照片画布（cols×rows；null = 无离屏上下文，走逐格 fillRect） */
  photo: HTMLCanvasElement | null
  /** 照片像素缓冲（alpha 通道逐帧改写） */
  photoData: ImageData | null
  /** 照片画布的 2D 上下文（每帧 putImageData 用） */
  photoCtx: CanvasRenderingContext2D | null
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
    cacheKey: '',
    locked: null,
    photo: null,
    photoData: null,
    photoCtx: null,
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
  const span = Math.max(1, cols - 1 + rows - 1)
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
        s.delay[i] = ((c + r) / span) * WAVE_SPREAD
      }
    }
  }
}

/** 建一张离屏画布；任何一步失败都返回 null（走降级路径）。 */
function createOffscreen(
  w: number,
  h: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w))
    canvas.height = Math.max(1, Math.round(h))
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    return { canvas, ctx }
  } catch {
    return null
  }
}

/** 一帧的参数打包：避免在逐格循环里反复读 `state.*` 与算派生量。 */
interface Frame {
  cols: number
  rows: number
  cellW: number
  cellH: number
  offX: number
  offY: number
  rMin: number
  rMax: number
  scatterDist: number
  breath: number
  progress: number
  lum: Float32Array
  rgb: Uint8Array | undefined
}

/**
 * 逐格收集：粒子分桶 + 照片 alpha。
 *
 * 照片走两条路：有 ImageData 时只写 alpha 字节（快），没有时退回逐格
 * `fillStyle` + `fillRect`（慢但可用）。两条路都只处理"已经让开"的格子。
 */
function collect(
  s: ParticleScratch,
  f: Frame,
  ctx: CanvasRenderingContext2D | null,
  photoAlpha: Uint8ClampedArray | null
): void {
  const { cols, rows, cellW, cellH, offX, offY, rMin, rMax, scatterDist, breath, progress } = f
  // 直接取字段，**不要** `{ ...s, ...f }`：那是每帧一次对象分配 + 20 多次属性
  // 拷贝，在 60fps 的路径上纯属自伤。
  const { dirX, dirY, reach, delay, colX, rowY, buckets } = s
  const { lum, rgb } = f

  for (let b = 0; b < TOTAL_BUCKETS; b++) buckets[b].length = 0

  const rSpan = rMax - rMin
  const invRMax = rMax > 0 ? (RADIUS_BUCKETS - 1) / rMax : 0
  let idx = 0

  for (let row = 0; row < rows; row++) {
    const baseY = rowY[row]
    const rowCellY = offY + row * cellH
    for (let col = 0; col < cols; col++, idx++) {
      // 波前：delay 之前的粒子还没动，之后在剩余区间里平滑散开
      const raw = progress > 0 ? (progress - delay[idx]) / (1 - WAVE_SPREAD) : 0
      const local = raw <= 0 ? 0 : raw >= 1 ? 1 : smoothstep(raw)

      // ── 照片：只在粒子已经让开的位置显形 ──
      if (rgb && local > PHOTO_FROM) {
        const cover = local >= PHOTO_FROM + PHOTO_SPAN ? 1 : (local - PHOTO_FROM) / PHOTO_SPAN
        if (cover > 0.02) {
          if (photoAlpha) {
            // 快路径：只改 alpha 字节。RGB 在重建缓存时已写好，不再重写。
            photoAlpha[idx * 4 + 3] = cover >= 1 ? 255 : (cover * 255) | 0
          } else if (ctx) {
            const q = idx * 3
            ctx.fillStyle = `rgb(${rgb[q]},${rgb[q + 1]},${rgb[q + 2]})`
            ctx.globalAlpha = cover
            // 多铺 0.5px 消掉相邻方块之间的缝（缩放取整会露出背景色细线）
            ctx.fillRect(offX + col * cellW, rowCellY, cellW + 0.5, cellH + 0.5)
          }
        }
      }

      // 几乎纯亮的格子本来就没有墨，也没有照片要透
      const v = lum[idx]
      if (v < LUM_CUTOFF) continue

      const move = local * scatterDist * reach[idx]
      const x = colX[col] + dirX[idx] * move
      const y = baseY + dirY[idx] * move

      // 半调：暗处墨厚（半径大）。乘呼吸只影响静止态的轻微胀缩。
      const inkR = (rMin + rSpan * (1 - clamp(v, 0, 1))) * breath
      const r = inkR * (1 - local * (1 - SCATTER_SCALE))
      if (r < 0.18) continue

      const alpha = INK_ALPHA + (SCATTER_ALPHA - INK_ALPHA) * local
      let rb = (r * invRMax) | 0
      if (rb > RADIUS_BUCKETS - 1) rb = RADIUS_BUCKETS - 1
      // 下限 1：0 档由 fillBuckets 的 `ab = 0` 跳过，太淡的粒子不必进桶
      let ab = (alpha * (ALPHA_BUCKETS - 1) + 0.5) | 0
      if (ab < 1) ab = 1
      else if (ab > ALPHA_BUCKETS - 1) ab = ALPHA_BUCKETS - 1
      buckets[rb * ALPHA_BUCKETS + ab].push(x, y, r)
    }
  }
}

/** 按桶批量下笔：每桶一次状态切换 + 一次 fill。 */
function fillBuckets(ctx: CanvasRenderingContext2D, s: ParticleScratch, color: string): void {
  ctx.fillStyle = color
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
}

/**
 * 重建缓存：静止态位图（全墨、无呼吸）+ 照片画布（RGB 预填、alpha 逐帧改写）。
 *
 * 为什么把 RGB 预填在这里：散开时每格只需要更新 alpha，RGB 三字节恒定不变。
 * 每帧重写 4 字节/格 vs 1 字节/格，差的是三倍内存带宽——在 6000 格 × 60fps
 * 的规模上不是小数。
 */
function rebuildCache(
  s: ParticleScratch,
  f: Frame,
  width: number,
  height: number,
  dpr: number,
  fg: string
): void {
  // ── 静止态位图 ──
  s.locked = null
  const layer = createOffscreen(width * dpr, height * dpr)
  if (layer) {
    try {
      layer.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      // 用中性呼吸值烘焙：运行时的呼吸用整体缩放表达（见 draw）
      collect(s, { ...f, progress: 0, breath: 1 }, null, null)
      fillBuckets(layer.ctx, s, fg)
      s.locked = layer.canvas
    } catch {
      s.locked = null
    }
  }

  // ── 照片画布 ──
  s.photo = null
  s.photoData = null
  s.photoCtx = null
  if (f.rgb) {
    const off = createOffscreen(f.cols, f.rows)
    if (off) {
      try {
        const data = off.ctx.createImageData(f.cols, f.rows)
        const d = data.data
        const rgb = f.rgb
        for (let i = 0, n = f.cols * f.rows; i < n; i++) {
          const q = i * 3
          const p = i * 4
          d[p] = rgb[q]
          d[p + 1] = rgb[q + 1]
          d[p + 2] = rgb[q + 2]
          d[p + 3] = 0
        }
        s.photo = off.canvas
        s.photoData = data
        s.photoCtx = off.ctx
      } catch {
        s.photo = null
        s.photoData = null
        s.photoCtx = null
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
    // 几何变了 → 缓存必须重建（键会在 draw 里比对）
    s.cacheKey = ''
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
    if (target === 0 && s.progress < STILL_EPSILON) s.progress = 0

    // 上升沿重排方向与波前（见 reseed 的注释）
    if (interactive && !s.wasRevealing) {
      reseed(s, true, state.pointer.x, state.pointer.y, grid.cols, grid.rows)
      // 从静止起步：旧 delay 会让人像"先亮一下"，把进度归零重来
      if (s.progress < 0.02) s.progress = 0
    }
    s.wasRevealing = interactive

    const breath = 0.965 + 0.035 * Math.sin(t * BREATH_FREQ)

    const frame: Frame = {
      cols: grid.cols,
      rows: grid.rows,
      cellW: grid.cellW,
      cellH: grid.cellH,
      offX: grid.offsetX,
      offY: grid.offsetY,
      rMin: geom.rMin,
      rMax: Math.max(0.5, geom.rMax),
      scatterDist: grid.cellW * SCATTER_PITCHES,
      breath,
      progress: s.progress,
      lum: grid.lum,
      rgb: grid.rgb,
    }

    // ── 缓存失效检查 ──
    const canvas = ctx.canvas as HTMLCanvasElement | undefined
    const dpr = canvas && state.width > 0 ? canvas.width / state.width : 1
    const cacheKey = [
      state.width,
      state.height,
      dpr,
      grid.cols,
      grid.rows,
      grid.cellW,
      grid.cellH,
      grid.offsetX,
      grid.offsetY,
      state.fg,
      geom.rMin,
      frame.rMax,
      grid.rgb ? 1 : 0,
    ].join('|')
    if (s.cacheKey !== cacheKey) {
      rebuildCache(s, frame, state.width, state.height, dpr, state.fg)
      s.cacheKey = cacheKey
    }

    // ── 快路径 1：静止帧只贴一次位图 ──
    //
    // 这是 99% 的帧，也是"几千个圆弧 × 60fps"最没必要发生的地方。
    if (s.progress === 0 && s.locked) {
      const w = state.width
      const h = state.height
      // 呼吸用整体缩放表达：±3.5% 的极轻微起伏，观感是"纸在呼吸"
      const dw = w * breath
      const dh = h * breath
      ctx.drawImage(s.locked, (w - dw) / 2, (h - dh) / 2, dw, dh)
      return
    }

    // ── 逐格收集（照片 alpha 顺带在这里写） ──
    collect(s, frame, ctx, s.photoData ? s.photoData.data : null)

    // ── 快路径 2：照片一次 putImageData + 一次缩放 drawImage ──
    //
    // 关掉平滑：网点透出的照片要「硬边方块」，插值会糊成一团颜色，也看不出
    // 网点与照片的对应关系。
    if (s.photoData && s.photoCtx && s.photo) {
      s.photoCtx.putImageData(s.photoData, 0, 0)
      const prevSmoothing = ctx.imageSmoothingEnabled
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(
        s.photo,
        0,
        0,
        frame.cols,
        frame.rows,
        grid.offsetX,
        grid.offsetY,
        frame.cols * grid.cellW,
        frame.rows * grid.cellH
      )
      ctx.imageSmoothingEnabled = prevSmoothing
    }

    // ── 粒子（按桶合并） ──
    fillBuckets(ctx, s, state.fg)
  },
}
