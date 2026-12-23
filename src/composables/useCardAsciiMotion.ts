import { nextTick, onBeforeUnmount, ref, type Ref } from 'vue'
import { prefersReducedMotion } from './useReducedMotion'

/**
 * 卡片表面的 ASCII 字符扫掠 —— 一次性动画，播放时机交给调用方（2026-12）。
 *
 * 观感来自原示例页的 ASCII 三卡转场（`AsciiMotionDemo`，2026-12 已删）：一波彩色字符
 * 自下而上扫过卡面，波前处字形最亮最密（`.:+x*=#%@` 由疏到密），身后拖一条按四次方
 * 衰减的尾迹；每 48ms 换一次噪声，字形与亮度跟着抖一下。那一版是「三张固定尺寸 mock
 * 卡的内容转场」——尺寸、时间轴全写死；这里只保留可移植的那一层：
 *
 *   - 格子 6 CSS px 见方，网格与波形按卡片**实测盒子**现算；
 *   - 时间尺度按卡片高度缩放（见 REF_HEIGHT / MIN_SCALE / MAX_SCALE）；
 *   - 色相取自主题变量 `--nm-primary-color`（canvas 拿不到 CSS 变量继承，只能读计算值）。
 *
 * 它**不是**常驻底纹：卡片不做任何自动播放，`play()` 调一次播一次，播完就把画布摘掉。
 * 触发逻辑（悬停 / 点击 / 内容变化…）因此全在调用方手里。
 */

/** 亮度分档用的字形，由疏到密（与原示例页同一套） */
const GLYPHS = '.:+x*=#%@'
/** 格子边长（CSS px） */
const CELL = 6
/** DPR 上限：字符是方的，2 倍屏以上再加分辨率看不出差别，只烧 GPU */
const MAX_DPR = 2
/** 时间尺度的参考高度：示例页的卡片约 500px 高，下面几条时长都以它为准 */
const REF_HEIGHT = 500
/** 时间缩放系数的上下限：太小的卡别快到看不清，太大的卡别慢到拖沓 */
const MIN_SCALE = 0.6
const MAX_SCALE = 2
/** 波前从卡片底部扫到顶部的基准时长（ms） */
const SWEEP_MS = 500
/** 波前到达前的上升（淡入）时长（ms） */
const RISE_MS = 265
/** 波峰过后的拖尾时长（ms） */
const TRAIL_MS = 760
/** 贴着边界的一圈格子滞后多少（ms）：波先走中间，四周慢半拍 */
const EDGE_DELAY_MS = 110
/** 同一圈格子的拖尾加长多少（ms） */
const EDGE_TRAIL_MS = 390
/** 「边缘带」的宽度（px）：离边界这么近才算边缘 */
const EDGE_BAND = 38
/** 噪声抖动周期（ms）：字形与亮度每 48ms 换一次 */
const NOISE_TICK_MS = 48
/** 色相沿横向的铺展（度） */
const HUE_SPREAD = 44
/** 读不到主题色时的色相（示例页第一张卡） */
const FALLBACK_HUE = 24
/** 强度低于该值的格子不写（留白才是字符波） */
const MIN_STRENGTH = 0.003

const clamp = (value: number): number => Math.max(0, Math.min(1, value))

export interface UseCardAsciiMotionOptions {
  /** 目标 canvas：由组件 `v-if="playing"` 控制，未播放时为 null */
  canvas: Ref<HTMLCanvasElement | null>
  /** 宿主元素（卡片根节点）：量盒子尺寸、读主题色 */
  host: Ref<HTMLElement | null>
}

export interface UseCardAsciiMotionReturn {
  /** 是否正在播放（组件用它控制 canvas 的 v-if） */
  playing: Ref<boolean>
  /** 播放一次；正在播就从 0 重来。`prefers-reduced-motion: reduce` 时什么都不做 */
  play: () => void
}

/** 一个格子的全部参数：初始化时算定，之后每帧只做查表和算术 */
interface SweepCell {
  /** 该格左上角像素在 ImageData 里的下标 */
  offset: number
  /** 波峰到达的时刻（ms，自播放起） */
  peak: number
  /** 波峰过后拖尾的时长（ms） */
  tail: number
  /** 噪声种子（决定这格每次抖动用哪个字形、亮多少） */
  seed: number
  /** 该格色相经 HSL→RGB 拆出来的三个通道 */
  r: number
  g: number
  b: number
}

interface SweepGeometry {
  /** 每格的设备像素边长（CELL × dpr 取整） */
  tile: number
  /** 离屏字符层的宽（= 列数 × tile） */
  layerW: number
  layerH: number
  cells: SweepCell[]
  /** 波前上升时长（已按 scale 缩放） */
  rise: number
  /** 整段动画的时长：最后一格衰减到 0 的时刻 */
  total: number
}

/** 字形亮度模板的缓存：按 tile 尺寸（dpr）存，全局共用 */
const maskCache = new Map<number, Float32Array[]>()

/**
 * 把 10 个字形各画一次到 tile×tile 的小画布，读出 alpha 当「亮度模板」。
 *
 * 逐帧 `fillText` 上千个格子太贵（示例页也是这么绕开的）：这里只在首次播放时栅格化
 * 一次，之后每帧按模板把像素直接写进 ImageData。
 */
function glyphMasks(tile: number): Float32Array[] {
  const cached = maskCache.get(tile)
  if (cached) return cached
  if (typeof document === 'undefined') return []
  const scratch = document.createElement('canvas')
  scratch.width = scratch.height = tile
  const c = scratch.getContext('2d', { willReadFrequently: true })
  if (!c) return []
  // 与示例页同比例：6px 的格子里写 7px 的字，基线落在 5/6 处
  c.font = `bold ${Math.max(1, Math.round((tile * 7) / 6))}px monospace`
  c.textAlign = 'center'
  const masks = Array.from(GLYPHS, char => {
    c.clearRect(0, 0, tile, tile)
    c.fillText(char, tile / 2, Math.round((tile * 5) / 6))
    const { data } = c.getImageData(0, 0, tile, tile)
    return Float32Array.from({ length: tile * tile }, (_, i) => data[i * 4 + 3] / 255)
  })
  maskCache.set(tile, masks)
  return masks
}

/** 把 `rgb()` / `rgba()` 的计算色解析成 [r,g,b]；解析不了返回 null */
function parseRgb(color: string): [number, number, number] | null {
  const match = /rgba?\(([^)]+)\)/i.exec(color)
  if (!match) return null
  const parts = match[1]
    .split(/[\s,/]+/)
    .filter(Boolean)
    .map(Number)
  if (parts.length < 3 || parts.slice(0, 3).some(n => !Number.isFinite(n))) return null
  return [parts[0], parts[1], parts[2]]
}

/** [r,g,b] → 色相（0~360）。灰阶没有色相，返回 null */
function hueOf([r, g, b]: [number, number, number]): number | null {
  const max = Math.max(r, g, b)
  const span = max - Math.min(r, g, b)
  if (span === 0) return null
  const h = max === r ? ((g - b) / span) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4
  return (h * 60 + 360) % 360
}

/**
 * 读主题主色的色相。
 *
 * canvas 拿不到 CSS 变量继承，连 `color: var(--nm-primary-color)` 也得有个元素去算：
 * 临时挂一个不可见的探针、读它的计算色 —— `var()` 链、`rgb()`、`color-mix()` 都由
 * 浏览器自己解析（手写字符串解析会漏掉一半写法）。读不到就退回示例第一张的色相。
 */
function readThemeHue(host: HTMLElement): number {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return FALLBACK_HUE
  const probe = document.createElement('span')
  probe.setAttribute('aria-hidden', 'true')
  probe.style.cssText =
    'position:absolute;width:0;height:0;visibility:hidden;color:var(--nm-primary-color)'
  host.appendChild(probe)
  const color = getComputedStyle(probe).color
  probe.remove()
  const rgb = parseRgb(color ?? '')
  const hue = rgb ? hueOf(rgb) : null
  return hue === null ? FALLBACK_HUE : hue
}

/**
 * 按画布缓冲区尺寸现算一套扫掠几何：每个格子的峰值时刻、拖尾长度、颜色与噪声种子。
 *
 * 峰值 = (1 - v) × 扫掠时长 + 边缘滞后 + 两翼微滞后 + 相位抖动 —— 与示例页前两张卡的
 * 公式同构（那两张是纵向自下而上扫），只是把写死的 505 / 110 / 80 换成了按卡片高度
 * 缩放的量。
 */
function buildGeometry(
  bufW: number,
  bufH: number,
  dpr: number,
  hue: number,
  radius: number
): SweepGeometry | null {
  const tile = Math.max(1, Math.round(CELL * dpr))
  const cols = Math.ceil(bufW / tile)
  const rows = Math.ceil(bufH / tile)
  if (cols < 1 || rows < 1) return null

  const cssW = bufW / dpr
  const cssH = bufH / dpr
  const cellCss = tile / dpr
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, cssH / REF_HEIGHT))
  const sweep = SWEEP_MS * scale
  const rise = RISE_MS * scale

  // 圆角矩形的有符号距离：负数在卡内（绝对值 = 到边界的距离），0 = 边界
  const r = Math.min(radius, cssW / 2, cssH / 2)
  const halfW = cssW / 2 - r
  const halfH = cssH / 2 - r

  const layerW = cols * tile
  const cells: SweepCell[] = []
  let total = 0

  for (let y = 0; y < rows; y++) {
    const v = (y + 0.5) / rows
    for (let x = 0; x < cols; x++) {
      const u = (x + 0.5) / cols
      const dx = Math.abs((x + 0.5) * cellCss - cssW / 2) - halfW
      const dy = Math.abs((y + 0.5) * cellCss - cssH / 2) - halfH
      const distance =
        Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r
      const edge = clamp(1 + distance / EDGE_BAND) ** 2
      const phase = 18 * Math.sin(u * 9 + v * 3) + 12 * Math.cos(v * 11 - u * 6)

      // 波自下而上（v=0 在顶部 → 峰值最晚）；边缘一圈与两翼稍滞后
      const peak =
        (1 - v) * sweep +
        edge * EDGE_DELAY_MS * scale +
        (2 * u - 1) ** 4 * 80 * scale +
        phase * scale
      const tail = (TRAIL_MS + edge * EDGE_TRAIL_MS) * scale

      const tone = hue + u * HUE_SPREAD + 18 * v + phase * 0.45
      const channel = (shift: number) => clamp(Math.abs(((tone + shift + 720) % 360) / 60 - 3) - 1)

      cells.push({
        offset: (y * tile * layerW + x * tile) * 4,
        peak,
        tail,
        seed: Math.imul(y * cols + x + 1, 2654435761) >>> 16,
        r: channel(0),
        g: channel(240),
        b: channel(120),
      })
      if (peak + tail > total) total = peak + tail
    }
  }

  return { tile, layerW, layerH: rows * tile, cells, rise, total }
}

export function useCardAsciiMotion(opts: UseCardAsciiMotionOptions): UseCardAsciiMotionReturn {
  const playing = ref(false)

  let rafId = 0
  /** 动画起点。首帧的 rAF 时间戳就是起点，用 -1 当「还没开始」的哨兵 */
  let startAt = -1
  let ctx: CanvasRenderingContext2D | null = null
  let ink: CanvasRenderingContext2D | null = null
  let image: ImageData | null = null
  let geo: SweepGeometry | null = null
  let masks: Float32Array[] = []
  /** 播放请求的序号：连点两次只让最后一次生效（上一次的 nextTick 回调作废） */
  let token = 0

  function stop(): void {
    if (rafId) cancelAnimationFrame(rafId)
    rafId = 0
    startAt = -1
    ctx = null
    ink = null
    image = null
    geo = null
  }

  /** 一场结束：停循环 + 摘画布（组件看到 playing=false 会把 canvas 从 DOM 摘掉） */
  function end(): void {
    stop()
    playing.value = false
  }

  /**
   * 画一帧（t = 自播放起的毫秒数）。
   *
   * 每格先算「还有多亮」：波前未到按二次方淡入，过峰按四次方衰减；再拿噪声挑一个字形的
   * 亮度模板（预栅格化的 alpha 数组），把 tile×tile 个像素直接写进 ImageData，最后整张
   * `putImageData` 到离屏层、1:1 贴到画布上。
   */
  function paint(t: number): void {
    const c = ctx
    const inkCtx = ink
    const img = image
    if (!c || !inkCtx || !img || !geo || masks.length === 0) return

    const pixels = img.data
    pixels.fill(0)
    const tick = Math.floor(t / NOISE_TICK_MS)
    const tile = geo.tile
    const stride = geo.layerW * 4
    const lastMask = masks.length - 1

    for (const cell of geo.cells) {
      const age = t - cell.peak
      const strength = age < 0 ? clamp(1 + age / geo.rise) ** 2 : clamp(1 - age / cell.tail) ** 4
      if (strength < MIN_STRENGTH) continue
      const noise = Math.imul(cell.seed ^ tick, 1597334677) >>> 16
      const mask = masks[Math.min(lastMask, Math.floor(strength * 5 + (noise % 5)))]
      const alpha = Math.min(1, strength * 1.65) * 255
      const light = 0.7 + (noise % 41) * 0.01
      for (let row = 0; row < tile; row++) {
        let p = cell.offset + row * stride
        for (let col = 0; col < tile; col++) {
          const mark = mask[row * tile + col]
          const base = 13 + mark * 124
          const color = (26 + mark * 217) * light
          pixels[p++] = base + color * cell.r
          pixels[p++] = base + color * cell.g
          pixels[p++] = base + color * cell.b
          pixels[p++] = alpha
        }
      }
    }

    inkCtx.putImageData(img, 0, 0)
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, c.canvas.width, c.canvas.height)
    c.drawImage(inkCtx.canvas, 0, 0)
  }

  function frame(now: number): void {
    if (!geo) return
    if (startAt < 0) startAt = now
    const t = now - startAt
    if (t >= geo.total) {
      end()
      return
    }
    paint(t)
    rafId = requestAnimationFrame(frame)
  }

  /** 真正开播：量盒子、按 DPR 开缓冲区、建几何与离屏层，排第一帧 */
  function begin(): void {
    stop()
    const canvas = opts.canvas.value
    const host = opts.host.value
    if (!canvas || !host || typeof window === 'undefined') return
    // 卡片被隐藏（display:none）或还没排版：不播，也别把画布留在 DOM 里
    const rect = host.getBoundingClientRect()
    if (rect.width < CELL || rect.height < CELL) {
      end()
      return
    }
    const c = canvas.getContext('2d')
    if (!c) {
      end()
      return
    }

    const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1)
    const bufW = Math.max(1, Math.round(rect.width * dpr))
    const bufH = Math.max(1, Math.round(rect.height * dpr))
    canvas.width = bufW
    canvas.height = bufH

    const tile = Math.max(1, Math.round(CELL * dpr))
    const glyphs = glyphMasks(tile)
    if (glyphs.length === 0) {
      end()
      return
    }

    const radius = Number.parseFloat(getComputedStyle(host).borderTopLeftRadius) || 0
    const geometry = buildGeometry(bufW, bufH, dpr, readThemeHue(host), radius)
    if (!geometry) {
      end()
      return
    }

    const layer = document.createElement('canvas')
    layer.width = geometry.layerW
    layer.height = geometry.layerH
    const inkCtx = layer.getContext('2d')
    if (!inkCtx) {
      end()
      return
    }

    masks = glyphs
    geo = geometry
    ctx = c
    ink = inkCtx
    image = inkCtx.createImageData(geometry.layerW, geometry.layerH)
    startAt = -1
    rafId = requestAnimationFrame(frame)
  }

  /**
   * 播放一次。
   *
   * `playing` 由 `v-if` 控制画布挂载，所以要先把它翻成 true、等 DOM 落地后再开播
   * （同一个 tick 里连调两次只有最后一次生效）。
   */
  function play(): void {
    if (prefersReducedMotion()) return
    const mine = ++token
    playing.value = true
    void nextTick(() => {
      if (mine !== token) return
      begin()
    })
  }

  onBeforeUnmount(() => {
    token += 1
    stop()
  })

  return { playing, play }
}
