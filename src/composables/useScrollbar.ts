import { ref, computed, watch, onBeforeUnmount, type Ref, type ComputedRef } from 'vue'

export type ScrollbarVariant = 'standard' | 'primary' | 'none' | 'dots' | 'glow'

export interface UseScrollbarOptions {
  /** 变体：standard/primary/none 为 CSS 类变体，dots/glow 为覆盖层变体 */
  variant: Ref<ScrollbarVariant>
  /** 目标滚动容器的 CSS 选择器；空串为禁用（不再默认耦合应用布局类名） */
  target: Ref<string>
  /** 点阵基础色（"r,g,b"） */
  dotColor: Ref<string>
  /** 强调色（"r,g,b"） */
  accentColor: Ref<string>
  /** 点阵高斯半径 */
  sigma: Ref<number>
}

export interface UseScrollbarReturn {
  /** 是否覆盖层变体（dots/glow） */
  overlayKind: ComputedRef<'dots' | 'glow' | null>
  /** 当前滚动位置（覆盖层变体使用） */
  scrollY: Ref<number>
  /** 可视高度（覆盖层变体使用） */
  overlayH: Ref<number>
  /** 文档总高（覆盖层变体使用） */
  overlayDocH: Ref<number>
  /** 挂载行为（CSS 类或覆盖层）；空 target 为安全 no-op */
  start: () => void
  /** 卸载全部行为与监听器 */
  stop: () => void
}

const GLOW_WIDTH = 26
const GLOW_HEIGHT = 72

/**
 * Headless 滚动条行为 —— CSS 类变体应用、点阵/辉光覆盖层的构建、
 * 滚动进度同步与监听器清理。组件层仅声明 props 并调用 start/stop。
 *
 * @example
 * ```ts
 * const { start, stop } = useScrollbar({
 *   variant: toRef(props, 'variant'),
 *   target: toRef(props, 'target'),
 *   dotColor: toRef(props, 'dotColor'),
 *   accentColor: toRef(props, 'accentColor'),
 *   sigma: toRef(props, 'sigma'),
 * })
 * onMounted(start)
 * onBeforeUnmount(stop)
 * ```
 */
export function useScrollbar(opts: UseScrollbarOptions): UseScrollbarReturn {
  const { variant, target, dotColor, accentColor, sigma } = opts

  const overlayKind = computed<'dots' | 'glow' | null>(() =>
    variant.value === 'dots' || variant.value === 'glow' ? variant.value : null
  )

  // ==================== CSS-class variants ====================
  let targetEl: HTMLElement | null = null

  function applyClass(cls: string) {
    if (!targetEl) return
    const existing = Array.from(targetEl.classList).filter(c => c.startsWith('nm-scrollbar--'))
    existing.forEach(c => targetEl!.classList.remove(c))
    targetEl.classList.add(cls)
  }

  function startClassVariant() {
    if (!target.value) return
    targetEl = document.querySelector(target.value)
    if (targetEl) applyClass(`nm-scrollbar--${variant.value}`)
  }

  function stopClassVariant() {
    if (targetEl) {
      const existing = Array.from(targetEl.classList).filter(c => c.startsWith('nm-scrollbar--'))
      existing.forEach(c => targetEl!.classList.remove(c))
      targetEl = null
    }
  }

  // ==================== Overlay variants (dots / glow) ====================
  const scrollY = ref(0)
  const overlayH = ref(100)
  const overlayDocH = ref(1000)
  let el: HTMLElement | null = null
  let wrapperEl: HTMLDivElement | null = null
  let overlayEl: HTMLDivElement | null = null
  let glowEl: HTMLDivElement | null = null
  let styleId: string | null = null
  let resizeObserver: ResizeObserver | null = null
  /**
   * 「容器暂时不可滚 → 只挂一个重试」的句柄。
   *
   * 断点切换（手机横屏 / 转回桌面）会让 `.nm-layout__content` 在
   * `overflow: visible` 与 `auto` 之间来回切，可滚与否跟着变。
   * 组件只在 `onMounted` 调一次 `start()`，没有这个重试的话，
   * 一次「不可滚」判定会让点阵**永久消失**。
   */
  let retryHandler: (() => void) | null = null

  /**
   * dots 覆盖层的像素高度上限。
   *
   * ## 为什么必须有上限（2026-11，示例站在手机上卡死的根因）
   *
   * `bgImage` 的算法是「每 5px 一行 × 每行 5 个点」，也就是**每个 CSS 像素
   * 生成一条 `radial-gradient`**。而 `overlayH` 取自 `el.clientHeight`。
   *
   * 桌面没问题：滚动容器是固定高（`100vh` 的 `.nm-layout__content`），
   * clientHeight ≈ 800 → 800 条渐变，浏览器还能忍。
   *
   * 移动端就炸了：`NeumorphismLayout` 在窄屏把 `.nm-layout__content` 改成
   * `overflow-y: visible`（整页滚动而不是容器内滚动，这个设计是对的），
   * 于是 **clientHeight 等于整篇文档高度** —— 示例站「组件总览」实测数万
   * 像素，等于要求浏览器解析数万条渐变层。实测表现不是"慢"，是
   * **renderer 直接卡死**：CDP 全部超时、标签页无响应、只能强杀。
   *
   * 1200 是「够长但无害」的折中：超出的部分点阵停在 1200px 处，游标
   * 仍会随滚动移动（只是不再往下铺）。真正该做的是**不给不滚动的容器
   * 挂点阵**，见 `wantsOverlay()`。
   */
  const MAX_DOTS_HEIGHT = 1200

  /**
   * 目标容器**是否值得**挂覆盖层。
   *
   * 判据是「它自己能不能滚」：`scrollHeight > clientHeight + 1`。
   * 不能滚的容器上挂点阵既没有意义（游标恒在顶端），又会因为
   * clientHeight = 内容全高而触发上面那个梯度爆炸。
   */
  function wantsOverlay(node: HTMLElement): boolean {
    return node.scrollHeight > node.clientHeight + 1
  }

  // ---- 颜色解析：空串 = 从 CSS 变量读取（token 驱动，主题跟随）；prop 仅作可选覆盖 ----
  /** 把 #rgb/#rrggbb/rgb(r,g,b) 归一为 "r,g,b"；无法解析时返回 fallback */
  function normalizeColor(raw: string, fallback: string): string {
    const hex = raw.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
    if (hex) {
      let h = hex[1]
      if (h.length === 3)
        h = h
          .split('')
          .map(c => c + c)
          .join('')
      return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).join(',')
    }
    const rgb = raw.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
    if (rgb) return `${rgb[1]},${rgb[2]},${rgb[3]}`
    return fallback
  }

  /** 读取 CSS 变量并归一；变量缺失/空值回退到给定字面量 */
  function resolveColor(value: string, cssVar: string, fallback: string): string {
    // prop 也要过 normalizeColor：原实现原样返回，#rrggbb 经 split(',') 得到
    // ["#ff0000"] → Number → NaN，整个点阵变成 rgba(NaN,NaN,NaN,*)（浏览器丢弃
    // 这些渐变层），点阵直接消失。demo 文档说「写成 r,g,b 会失败」也是这同一个洞。
    if (value) return normalizeColor(value, fallback)
    if (typeof document === 'undefined') return fallback
    const v = getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim()
    return v ? normalizeColor(v, fallback) : fallback
  }

  const resolvedAccentColor = ref('205,250,78')
  const resolvedDotColor = ref('153,153,153')

  function refreshColors() {
    resolvedAccentColor.value = resolveColor(accentColor.value, '--nm-primary-color', '205,250,78')
    resolvedDotColor.value = resolveColor(dotColor.value, '--nm-text-placeholder', '153,153,153')
  }

  function accentRgb(): [number, number, number] {
    const [r, g, b] = resolvedAccentColor.value.split(',').map(Number)
    return [r, g, b]
  }

  // A soft bloom hugging the container's right edge plus a slim bright core.
  function paintGlow() {
    if (!glowEl) return
    const [r, g, b] = accentRgb()
    glowEl.style.backgroundImage = `radial-gradient(ellipse 55% 42% at 82% 50%, rgba(${r},${g},${b},0.5), transparent 70%)`
    const core = glowEl.firstElementChild as HTMLElement | null
    if (core) {
      core.style.background = `rgba(${r},${g},${b},0.95)`
      core.style.boxShadow = `0 0 6px rgba(${r},${g},${b},0.9), 0 0 18px rgba(${r},${g},${b},0.45)`
    }
  }

  // The glow rides the edge: scroll progress maps to its vertical position.
  function positionGlow() {
    if (!el || !glowEl) return
    const maxScroll = el.scrollHeight - el.clientHeight
    const progress = maxScroll > 0 ? Math.min(1, Math.max(0, el.scrollTop / maxScroll)) : 0
    glowEl.style.transform = `translateY(${progress * (el.clientHeight - GLOW_HEIGHT)}px)`
  }

  function onResize() {
    if (!el) return
    if (overlayKind.value === 'glow') {
      positionGlow()
      return
    }
    // 封顶见 MAX_DOTS_HEIGHT：不封顶时 clientHeight = 整篇文档高度（窄屏
    // 下容器不再自己滚），点阵会生成数万条渐变把 renderer 卡死。
    overlayH.value = Math.min(el.clientHeight, MAX_DOTS_HEIGHT)
    if (overlayEl) overlayEl.style.height = `${overlayH.value}px`
  }

  let scrollRaf = 0

  function readScroll() {
    if (!el) return
    if (overlayKind.value === 'glow') {
      positionGlow()
      return
    }
    scrollY.value = el.scrollTop
    overlayDocH.value = el.scrollHeight
  }

  // 滚动事件每帧可达多次，dots 每次都重建 ~N×5 条渐变层；
  // 用 rAF 合并到每帧至多一次，与视觉刷新对齐。
  function onScroll() {
    if (scrollRaf) return
    if (typeof requestAnimationFrame !== 'function') {
      readScroll()
      return
    }
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0
      readScroll()
    })
  }

  function injectHider(selector: string) {
    const id = `nm-sb-hide-${selector.replace(/[^a-zA-Z0-9]/g, '-')}`
    if (document.getElementById(id)) return
    const s = document.createElement('style')
    s.id = id
    s.textContent = `${selector}{scrollbar-width:none}${selector}::-webkit-scrollbar{display:none}`
    document.head.appendChild(s)
    styleId = id
  }

  function removeHider() {
    if (styleId) {
      const s = document.getElementById(styleId)
      if (s) s.remove()
      styleId = null
    }
  }

  function removeRetry() {
    if (retryHandler) {
      window.removeEventListener('resize', retryHandler)
      retryHandler = null
    }
  }

  function startOverlay(kind: 'dots' | 'glow') {
    if (!target.value) return
    el = document.querySelector(target.value)
    if (!el) return
    // 容器自己不滚 → 覆盖层没有意义，且窄屏下会把 clientHeight 当内容高度用
    // （点阵会生成数万条渐变，实测直接卡死 renderer）。
    // 不彻底放弃：挂一个 resize 重试，断点切换/旋转后容器可能重新变成可滚。
    if (!wantsOverlay(el)) {
      const node = el
      if (!retryHandler) {
        retryHandler = () => {
          if (!wantsOverlay(node)) return
          removeRetry()
          startOverlay(kind)
        }
        window.addEventListener('resize', retryHandler, { passive: true })
      }
      el = null
      return
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    injectHider(target.value)
    window.addEventListener('resize', onResize, { passive: true })
    // 容器高度不随 window.resize 改变的情况很常见（侧栏折叠、头部高度变化、
    // 字体/图片加载完毕），仅靠 window resize 会让点阵只画到旧高度。
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(onResize)
      resizeObserver.observe(el)
    }

    // Zero-height sticky wrapper — occupies no vertical space in flow
    // but stays pinned to the visible top while scrolling.
    wrapperEl = document.createElement('div')
    wrapperEl.style.cssText =
      'position:sticky;top:0;margin-left:auto;margin-right:4px;width:25px;height:0;z-index:1'

    if (kind === 'glow') {
      glowEl = document.createElement('div')
      glowEl.style.cssText = `position:absolute;right:0;top:0;width:${GLOW_WIDTH}px;height:${GLOW_HEIGHT}px;pointer-events:none;will-change:transform;background-repeat:no-repeat`
      const core = document.createElement('div')
      core.style.cssText =
        'position:absolute;right:1px;top:50%;transform:translateY(-50%);width:3px;height:36px;border-radius:2px'
      glowEl.appendChild(core)
      paintGlow()
      wrapperEl.appendChild(glowEl)
    } else {
      // Dots overlay — absolute within the wrapper, rendered at full container
      // height so the dot pattern spans the entire visible area.
      overlayEl = document.createElement('div')
      overlayEl.style.cssText = 'position:absolute;right:0;top:0;width:25px;pointer-events:none'
      overlayEl.style.height = `${overlayH.value}px`
      wrapperEl.appendChild(overlayEl)
    }
    el.insertBefore(wrapperEl, el.firstChild)

    readScroll()
    onResize()
    if (kind === 'dots') paintDots()
    // onMounted 时容器可能尚未完成布局（字体/图片/侧栏折叠动画），
    // 首帧后再量一次，避免点阵高度停留在旧值。
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        readScroll()
        onResize()
        if (kind === 'dots') paintDots()
      })
    }
  }

  function stopOverlay() {
    removeRetry()
    if (el) el.removeEventListener('scroll', onScroll)
    window.removeEventListener('resize', onResize)
    resizeObserver?.disconnect()
    resizeObserver = null
    if (scrollRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(scrollRaf)
      scrollRaf = 0
    }
    removeHider()
    wrapperEl?.remove()
    wrapperEl = null
    overlayEl = null
    glowEl = null
    el = null
  }

  // ---- dots 点阵背景（滚动进度 → 游标位置 → 高斯权重混色） ----
  const bgImage = computed(() => {
    const h = overlayH.value
    const maxScroll = overlayDocH.value - h
    const progress = maxScroll > 0 ? Math.min(1, Math.max(0, scrollY.value / maxScroll)) : 0
    // 游标不能贴着边：0 会让一半的高斯晕落出画布外，顶部看起来是「半截」亮点。
    // 让游标始终在 [edge, h - edge] 内移动，两端都完整可见。
    const edge = Math.min(sigma.value, h / 2)
    const cursorY = edge + progress * Math.max(0, h - 2 * edge)
    const s = sigma.value

    const rows = Math.ceil(h / 5)
    const layers: string[] = []

    const [dR, dG, dB] = resolvedDotColor.value.split(',').map(Number)
    const [aR, aG, aB] = resolvedAccentColor.value.split(',').map(Number)

    for (let i = 0; i < rows; i++) {
      const y = i * 5 + 2.5
      const dist = Math.abs(y - cursorY)
      const t = Math.exp(-(dist * dist) / (2 * s * s))
      const r = Math.round(dR + (aR - dR) * t)
      const g = Math.round(dG + (aG - dG) * t)
      const b = Math.round(dB + (aB - dB) * t)
      const a = (0.3 + 0.7 * t).toFixed(2)
      const c = `rgba(${r},${g},${b},${a})`

      for (let j = 0; j < 5; j++) {
        const cx = 2.5 + j * 5
        layers.push(`radial-gradient(circle at ${cx}px ${y}px, ${c} 1px, transparent 1.1px)`)
      }
    }
    return layers.join(',\n')
  })

  // Sync computed background to DOM overlay.
  // immediate: true —— 首次 startOverlay 时 bgImage 只是被 watch 惰性求值过一次，
  // 非 immediate 的 watch 不会在「建立依赖的初次求值」上回调，点阵会一片空白
  // 直到用户真的滚动才出现。
  function paintDots() {
    if (!overlayEl) return
    overlayEl.style.backgroundImage = bgImage.value
    overlayEl.style.backgroundSize = `25px ${overlayH.value}px`
    overlayEl.style.backgroundRepeat = 'no-repeat'
  }

  watch(bgImage, paintDots, { immediate: true })
  watch([dotColor, accentColor], () => {
    refreshColors()
    paintDots()
  })

  // ==================== 生命周期 ====================
  function start() {
    if (typeof document === 'undefined') return
    refreshColors()
    if (overlayKind.value) {
      startOverlay(overlayKind.value)
    } else {
      startClassVariant()
    }
  }

  function stop() {
    stopOverlay()
    stopClassVariant()
  }

  watch([variant, target], () => {
    stop()
    start()
  })

  watch([variant, dotColor, accentColor], () => {
    refreshColors()
    if (overlayKind.value === 'glow') paintGlow()
  })

  onBeforeUnmount(stop)

  return {
    overlayKind,
    scrollY,
    overlayH,
    overlayDocH,
    start,
    stop,
  }
}

export default useScrollbar
