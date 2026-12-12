import { onBeforeUnmount, watch, type Ref } from 'vue'
import { useReducedMotion } from './useReducedMotion'

/**
 * 卡片表面的 ASCII 字符波 —— headless 渲染循环（2026-12）。
 *
 * 观感来自示例页的 `AsciiMotionDemo`：彩色字符波扫过卡片，用「字形的疏密」表达
 * 亮度（暗处留白、亮处 `#` / `@`）。但那一版是**三张固定尺寸 mock 卡的转场演示**
 * ——画布尺寸、卡片内容、时间轴全写死在 demo 里。卡片是通用容器，盒子由消费方
 * 决定、内容是任意插槽，所以这里只保留可移植的那一层：把「亮度 → 字形」的映射
 * 抽出来，波源换成跟着盒子尺寸自适应的连续正弦场。
 *
 * 三个必须由组件负责、不能交给 CSS 的事情：
 *   - 字符波是 JS 逐帧画的，`prefers-reduced-motion` 的 CSS 兜底管不到它 →
 *     降级在 JS 里做（只画一帧静止画面，不启动循环）。
 *   - 画布尺寸依赖卡片实测盒子（不是视口），窗口/容器变化都可能改它 →
 *     `ResizeObserver` 跟踪。
 *   - 卡片滚出视口后没人看，继续满帧重绘纯属白烧 CPU → `IntersectionObserver` 停摆。
 *
 * 主题色不写死：每帧从宿主元素的计算样式里读 `--nm-primary-color` /
 * `--nm-text-placeholder`，主题切换时重读（canvas 拿不到 CSS 变量继承）。
 */

/** 亮度分档用的字形，由疏到密（与示例页同一套） */
const GLYPHS = '.:+x*=#%@'
/** 亮度分档数。档数越多层次越细，但每帧切换 `fillStyle` 的次数也越多（6 档肉眼无损） */
const LEVELS = 6
/**
 * 低于该亮度的格子直接不画 —— 留白才是「字符波」，满屏字符只会糊成一堵墙。
 *
 * 0.12 是复算出来的：按下面这组场参数，一张 260×140 的卡片可见格约 33%，
 * 波峰收成两三条流动的带状，其余留白。0.08 会到 60%+（几乎糊满整张卡）。
 */
const MIN_LUM = 0.12
/** 格子边长（px）。8px 时 300×200 的卡约 950 格，其中可见的通常不到一半 */
const CELL = 8
/** 格子内容字号相对格子的比例：留白给行距，否则字符会互相粘连 */
const GLYPH_RATIO = 0.92
/** 空闲帧率上限。字符波是慢速底纹，30fps 与 60fps 观感无差，主线程成本减半 */
const IDLE_FPS = 30
/** DPR 上限。字符是方的，2 倍屏以上再加分辨率只烧 GPU，看不出区别 */
const MAX_DPR = 2
/** 指针涟漪每帧的衰减系数（≈0.5s 消失） */
const POINTER_DECAY = 0.94
/** 涟漪半径相对卡片短边的比例 */
const POINTER_RADIUS = 0.42
/** 缓存兜底色（读不到 CSS 变量时，如 SSR 首帧 / 单测无样式表） */
const FALLBACK_PRIMARY = '#cdfa4e'
const FALLBACK_DIM = '#888888'

export interface UseCardAsciiMotionOptions {
  /** 目标 canvas（由卡片模板 `v-if` 控制，关闭时为 null） */
  canvas: Ref<HTMLCanvasElement | null>
  /** 宿主元素（卡片根节点）：量盒子尺寸、读主题色、做视口观察 */
  host: Ref<HTMLElement | null>
  /** 是否启用。关闭时立刻停循环并清屏 */
  active: Ref<boolean>
}

/**
 * 亮度场：两道正交正弦叠一道更快的斜向窄带。
 *
 * 只用一道正弦会像「呼吸」，加第二道才成为「流动」；第三道的频率更高、方向斜，
 * 负责扫出那条一眼能看见的扫描带 —— 少了它，动态就只是缓慢明暗，不像字符波。
 */
function fieldLum(u: number, v: number, t: number): number {
  const primary = Math.sin(u * 7.6 + t * 0.85)
  const cross = Math.sin(v * 5.2 - t * 0.62 + u * 2.2)
  const sweep = Math.sin((u * 1.7 + v) * 7.4 - t * 1.35)
  const raw = primary * 0.42 + cross * 0.32 + sweep * 0.26 + 0.18
  // 2.4 次幂压暗低亮度区：让大部分格子留在阈值以下，可见的只有波峰
  // （指数与 MIN_LUM 是一对参数，单独调一个只会得到「糊满」或「一片空白」）
  return Math.pow(Math.max(0, raw), 2.4)
}

export function useCardAsciiMotion(opts: UseCardAsciiMotionOptions): void {
  const { isReducedMotion } = useReducedMotion()

  let ctx: CanvasRenderingContext2D | null = null
  let rafId = 0
  let running = false
  /** 动画起点：reduced-motion 时把起点设成「现在」，第一帧就是 t=0 的静止画面 */
  let startAt = 0
  /** 下一帧允许绘制的时刻（30fps 节拍器；rAF 仍按显示器刷新率跑，只是少画几帧） */
  let nextAt = 0
  let cssW = 0
  let cssH = 0
  let cols = 0
  let rows = 0
  /** 每档亮度的格子坐标（[x0, y0, x1, y1, …]，扁平数组复用，避免每帧造上千个对象） */
  let buckets: number[][] = []
  let primary = FALLBACK_PRIMARY
  let dim = FALLBACK_DIM
  /**
   * 整体浓淡系数（`--nm-card-motion-opacity`，缺省 1）。
   *
   * 字符波是装饰，浓淡是口味问题：卡片里塞满小字时可能想压到 0.5。
   * 走自定义属性而不是新 prop，一来不必为「调淡一点」加组件 API，
   * 二来消费方能在样式表里按上下文覆盖。与配色一起在主题观察器里重读。
   */
  let opacityScale = 1
  let inView = true

  let resizeObserver: ResizeObserver | null = null
  let intersectionObserver: IntersectionObserver | null = null
  let themeObserver: MutationObserver | null = null

  /**
   * 指针涟漪。canvas 是 `pointer-events: none` 的背景层，收不到事件，
   * 所以监听挂在宿主（卡片根）上，坐标换算成 canvas 内的 CSS px。
   */
  const pointer = { x: 0, y: 0, strength: 0 }

  function readColors(): void {
    const el = opts.host.value
    if (!el || typeof window === 'undefined') return
    const style = getComputedStyle(el)
    primary = style.getPropertyValue('--nm-primary-color').trim() || FALLBACK_PRIMARY
    dim = style.getPropertyValue('--nm-text-placeholder').trim() || FALLBACK_DIM
    const rawScale = Number.parseFloat(style.getPropertyValue('--nm-card-motion-opacity'))
    opacityScale = Number.isFinite(rawScale) && rawScale >= 0 ? rawScale : 1
  }

  /** 量宿主盒子 → 按 DPR 放大后备缓冲区 → 重算网格。尺寸未变时不重来（避免每帧重建） */
  function resize(): void {
    const el = opts.host.value
    const c = ctx
    if (!el || !c || typeof window === 'undefined') return
    const rect = el.getBoundingClientRect()
    const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1)
    if (rect.width < CELL || rect.height < CELL) {
      // 卡片被隐藏（display:none）或还没排版：清空并放弃这一轮。
      // 清屏前先把 transform 归位——后备缓冲区是物理像素，带着 DPR 缩放去清会清不干净。
      cssW = 0
      cssH = 0
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.clearRect(0, 0, c.canvas.width, c.canvas.height)
      return
    }
    cssW = rect.width
    cssH = rect.height
    cols = Math.max(1, Math.ceil(cssW / CELL))
    rows = Math.max(1, Math.ceil(cssH / CELL))
    const bufW = Math.round(cssW * dpr)
    const bufH = Math.round(cssH * dpr)
    if (c.canvas.width !== bufW || c.canvas.height !== bufH) {
      c.canvas.width = bufW
      c.canvas.height = bufH
    }
    // 只 setTransform 一次：之后所有绘制都用 CSS px 坐标，DPR 缩放交给它
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (buckets.length !== LEVELS) {
      buckets = Array.from({ length: LEVELS }, () => [])
    }
  }

  function paint(now: number): void {
    const c = ctx
    // buckets 与网格同生共死：没初始化过（尺寸为 0 / 已卸载）就没有可画的
    if (!c || cssW < CELL || cssH < CELL || buckets.length !== LEVELS) return
    c.clearRect(0, 0, cssW, cssH)

    const t = ((now - startAt) / 1000) * 0.55
    for (const bucket of buckets) bucket.length = 0

    const rippleOn = pointer.strength > 0.01
    const radius = Math.min(cssW, cssH) * POINTER_RADIUS
    const radius2 = radius * radius

    for (let y = 0; y < rows; y++) {
      const cy = (y + 0.5) * CELL
      const v = (y + 0.5) / rows
      for (let x = 0; x < cols; x++) {
        const u = (x + 0.5) / cols
        let lum = fieldLum(u, v, t)
        if (rippleOn) {
          const dx = (x + 0.5) * CELL - pointer.x
          const dy = cy - pointer.y
          const d2 = dx * dx + dy * dy
          if (d2 < radius2) lum += (1 - d2 / radius2) * pointer.strength * 0.75
        }
        if (lum < MIN_LUM) continue
        if (lum > 1) lum = 1
        const level = Math.min(LEVELS - 1, Math.floor(lum * LEVELS))
        buckets[level].push(x, y)
      }
    }

    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = `${Math.round(CELL * GLYPH_RATIO)}px ui-monospace, SFMono-Regular, Menlo, monospace`

    // 按档批量画：fillStyle / fillText 的字体状态每档只设一次，
    // 而不是逐格设（950 格逐格改样式会把主线程吃满）。
    for (let level = 0; level < LEVELS; level++) {
      const cells = buckets[level]
      if (cells.length === 0) continue
      const ratio = (level + 1) / LEVELS
      c.globalAlpha = Math.min(1, (0.1 + ratio * 0.42) * opacityScale)
      c.fillStyle = ratio > 0.66 ? primary : dim
      const glyph = GLYPHS[Math.min(GLYPHS.length - 1, Math.round(ratio * (GLYPHS.length - 1)))]
      for (let i = 0; i < cells.length; i += 2) {
        c.fillText(glyph, (cells[i] + 0.5) * CELL, (cells[i + 1] + 0.5) * CELL)
      }
    }
    c.globalAlpha = 1
  }

  function loop(now: number): void {
    rafId = 0
    if (!running) return
    if (now >= nextAt) {
      nextAt = now + 1000 / IDLE_FPS
      if (pointer.strength > 0.01) pointer.strength *= POINTER_DECAY
      else pointer.strength = 0
      paint(now)
    }
    rafId = requestAnimationFrame(loop)
  }

  function start(): void {
    if (running || typeof requestAnimationFrame !== 'function') return
    running = true
    startAt = performance.now()
    nextAt = 0
    rafId = requestAnimationFrame(loop)
  }

  function stop(): void {
    running = false
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    pointer.strength = 0
  }

  /** 静止的一帧。reduced-motion 用它代替循环，主题切换时也用它刷新配色 */
  function paintStatic(): void {
    stop()
    resize()
    startAt = performance.now()
    paint(startAt)
  }

  function onPointerMove(event: PointerEvent): void {
    const el = opts.host.value
    if (!el || isReducedMotion.value) return
    const rect = el.getBoundingClientRect()
    pointer.x = event.clientX - rect.left
    pointer.y = event.clientY - rect.top
    pointer.strength = 1
    // 静止降级下没有循环在跑，靠事件补一帧，指针涟漪才跟得上手
    if (!running) start()
  }

  function onPointerLeave(): void {
    pointer.strength = 0
  }

  function observe(): void {
    const el = opts.host.value
    if (!el || typeof window === 'undefined') return

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver?.disconnect()
      resizeObserver = new ResizeObserver(() => {
        resize()
        if (!running) paintStatic()
      })
      resizeObserver.observe(el)
    }

    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver?.disconnect()
      intersectionObserver = new IntersectionObserver(
        entries => {
          const entry = entries[0]
          if (!entry) return
          inView = entry.isIntersecting
          if (inView && !isReducedMotion.value) start()
          else stop()
        },
        { rootMargin: '80px' }
      )
      intersectionObserver.observe(el)
    }

    // canvas 拿不到 CSS 变量继承，配色只能主动重读；主题切换是根节点属性变化
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
      themeObserver?.disconnect()
      themeObserver = new MutationObserver(() => {
        readColors()
        if (!running) paintStatic()
      })
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme', 'class', 'style'],
      })
    }

    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerleave', onPointerLeave)
  }

  function teardown(): void {
    stop()
    resizeObserver?.disconnect()
    resizeObserver = null
    intersectionObserver?.disconnect()
    intersectionObserver = null
    themeObserver?.disconnect()
    themeObserver = null
    const el = opts.host.value
    if (el) {
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerleave', onPointerLeave)
    }
    ctx = null
  }

  /**
   * 单一入口：canvas 出现 / 启用状态 / 降级偏好任一变化时整体重建。
   *
   * `flush: 'post'` 是必需的 —— canvas 由 `v-if` 控制，回调必须等 DOM 落地之后
   * 才能拿到元素；否则会在「开关刚打开、canvas 还没插进文档」的那一帧里失败。
   */
  watch(
    [opts.canvas, opts.active, isReducedMotion],
    ([canvasEl, active]) => {
      teardown()
      if (!canvasEl || !active) return
      const c = canvasEl.getContext('2d')
      if (!c) return
      ctx = c
      readColors()
      resize()
      observe()
      if (isReducedMotion.value) paintStatic()
      else if (inView) start()
    },
    { flush: 'post', immediate: true }
  )

  onBeforeUnmount(teardown)
}
