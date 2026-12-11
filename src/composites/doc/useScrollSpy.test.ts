import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref, nextTick } from 'vue'
import { useScrollSpy, getScrollBehavior } from './useScrollSpy'
import { createIntersectionObserverMock } from '@/__test-utils__/test-helpers'

function createContainerWithHeadings(ids: string[]): HTMLElement {
  const el = document.createElement('div')
  for (const id of ids) {
    const h = document.createElement('h2')
    h.id = id
    el.appendChild(h)
  }
  return el
}

/**
 * 只收 useScrollSpy 自己的告警。
 *
 * 不能直接 `expect(spy).not.toHaveBeenCalled()` —— 同一窗口里 Vue 会因为
 * "没有活跃组件实例"之类的理由插话，断言会被无关 warn 带偏。
 */
function spyOnScrollSpyWarn() {
  const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  return () => spy.mock.calls.map(c => String(c[0])).filter(msg => msg.includes('[useScrollSpy]'))
}

describe('useScrollSpy', () => {
  const originalIO = globalThis.IntersectionObserver

  beforeEach(() => {
    const io = createIntersectionObserverMock()
    globalThis.IntersectionObserver =
      io.IntersectionObserver as unknown as typeof IntersectionObserver
  })

  afterEach(() => {
    globalThis.IntersectionObserver = originalIO
    vi.restoreAllMocks()
  })

  it('scrollToHeading 立即设置激活项并平滑滚动到目标', () => {
    vi.useFakeTimers()
    const container = createContainerWithHeadings(['h-a', 'h-b'])
    const content = ref<HTMLElement | null>(container)
    const { activeHeading, scrollToHeading } = useScrollSpy({ content })

    const target = container.querySelector('#h-b') as HTMLElement
    target.scrollIntoView = vi.fn()

    scrollToHeading('h-b')
    expect(activeHeading.value).toBe('h-b')
    expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth' })
    vi.useRealTimers()
  })

  it('syncActiveHeading 依据视口位置计算激活项', () => {
    const scrollContainer = document.createElement('div')
    const contentEl = createContainerWithHeadings(['h-a', 'h-b'])
    scrollContainer.appendChild(contentEl)
    const content = ref<HTMLElement | null>(contentEl)

    // 布局环境 mock：滚动容器顶部为 0，h-a 在偏移上方，h-b 在下方
    scrollContainer.getBoundingClientRect = () => ({ top: 0, bottom: 600, height: 600 }) as DOMRect
    const [ha, hb] = Array.from(contentEl.querySelectorAll('h2'))
    ha.getBoundingClientRect = () => ({ top: 10, bottom: 40 }) as DOMRect
    hb.getBoundingClientRect = () => ({ top: 300, bottom: 340 }) as DOMRect

    const { activeHeading, syncActiveHeading } = useScrollSpy({
      content,
      scrollContainer: ref(scrollContainer),
    })
    syncActiveHeading()
    expect(activeHeading.value).toBe('h-a')
  })

  it('内容容器为空时静默安全', () => {
    const content = ref<HTMLElement | null>(null)
    const { activeHeading, syncActiveHeading, scrollToHeading } = useScrollSpy({ content })
    expect(() => {
      syncActiveHeading()
      scrollToHeading('x')
    }).not.toThrow()
    // 目标不存在时不滚动，但点击导航语义仍会立即高亮（与原有行为一致）
    expect(activeHeading.value).toBe('x')
  })

  it('getScrollBehavior 跟随 prefers-reduced-motion', () => {
    const original = window.matchMedia
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof matchMedia
    expect(getScrollBehavior()).toBe('auto')
    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof matchMedia
    expect(getScrollBehavior()).toBe('smooth')
    window.matchMedia = original
  })

  it('兜底：没有 .nm-layout__content 时向上找最近的可滚祖先', () => {
    // 原实现只认 `.nm-layout__content`，找不到就 `return null`，两个调用点
    // 于是各自静默退出——目录高亮永远不动。宿主自己管滚动的地方全走这条路。
    const scroller = document.createElement('div')
    scroller.style.overflowY = 'auto'
    // jsdom 不做布局，手工声明"确实在溢出"
    Object.defineProperty(scroller, 'scrollHeight', { value: 2000, configurable: true })
    Object.defineProperty(scroller, 'clientHeight', { value: 600, configurable: true })
    const contentEl = createContainerWithHeadings(['h-a', 'h-b'])
    scroller.appendChild(contentEl)
    document.body.appendChild(scroller)

    const content = ref<HTMLElement | null>(contentEl)
    const spy = spyOnScrollSpyWarn()
    const { activeHeading, syncActiveHeading } = useScrollSpy({ content })

    scroller.getBoundingClientRect = () => ({ top: 0, bottom: 600, height: 600 }) as DOMRect
    const [ha, hb] = Array.from(contentEl.querySelectorAll('h2'))
    ha.getBoundingClientRect = () => ({ top: 10, bottom: 40 }) as DOMRect
    hb.getBoundingClientRect = () => ({ top: 400, bottom: 440 }) as DOMRect

    syncActiveHeading()
    expect(activeHeading.value).toBe('h-a')
    // 解析成功就不该告警
    expect(spy()).toHaveLength(0)

    document.body.removeChild(scroller)
    vi.restoreAllMocks()
  })

  it('找不到滚动容器时告警一次（而不是什么都不发生）', () => {
    const contentEl = createContainerWithHeadings(['h-a'])
    document.body.appendChild(contentEl)
    // jsdom 不做布局：声明"内容比视口高出一大截"——这个前提才是不该沉默的情形
    contentEl.getBoundingClientRect = () => ({ top: 0, bottom: 5000, height: 5000 }) as DOMRect

    const spy = spyOnScrollSpyWarn()
    const { syncActiveHeading } = useScrollSpy({ content: ref<HTMLElement | null>(contentEl) })
    syncActiveHeading()
    syncActiveHeading()
    // 两个内容版本不刷两条 —— 一次就够定位问题，再多只是噪音
    expect(spy()).toHaveLength(1)
    expect(spy()[0]).toContain('找不到滚动容器')

    document.body.removeChild(contentEl)
    vi.restoreAllMocks()
  })

  it('内容比视口还短时不告警（短文档本来就不需要 scroll-spy）', () => {
    const contentEl = createContainerWithHeadings(['h-a'])
    document.body.appendChild(contentEl)
    const spy = spyOnScrollSpyWarn()
    const { syncActiveHeading } = useScrollSpy({ content: ref<HTMLElement | null>(contentEl) })
    syncActiveHeading()
    expect(spy()).toHaveLength(0)
    document.body.removeChild(contentEl)
    vi.restoreAllMocks()
  })

  it('选择器没匹配上时退回向上查找，不静默丢弃', () => {
    const scroller = document.createElement('div')
    scroller.style.overflowY = 'scroll'
    Object.defineProperty(scroller, 'scrollHeight', { value: 1200, configurable: true })
    Object.defineProperty(scroller, 'clientHeight', { value: 400, configurable: true })
    const contentEl = createContainerWithHeadings(['h-a'])
    scroller.appendChild(contentEl)
    document.body.appendChild(scroller)

    scroller.getBoundingClientRect = () => ({ top: 0, bottom: 400, height: 400 }) as DOMRect
    const ha = contentEl.querySelector('h2') as HTMLElement
    ha.getBoundingClientRect = () => ({ top: 10, bottom: 40 }) as DOMRect

    const spy = spyOnScrollSpyWarn()
    const { activeHeading, syncActiveHeading } = useScrollSpy({
      content: ref<HTMLElement | null>(contentEl),
      scrollContainer: ref('.does-not-exist'),
    })
    syncActiveHeading()
    expect(activeHeading.value).toBe('h-a')
    expect(spy()).toHaveLength(0)
    document.body.removeChild(scroller)
    vi.restoreAllMocks()
  })

  it('watchSource 变化后重建观察器', async () => {
    const io = createIntersectionObserverMock()
    globalThis.IntersectionObserver =
      io.IntersectionObserver as unknown as typeof IntersectionObserver

    const scrollContainer = document.createElement('div')
    const contentEl = createContainerWithHeadings(['h-a'])
    scrollContainer.appendChild(contentEl)
    document.body.appendChild(scrollContainer)

    const version = ref(0)
    useScrollSpy({
      content: ref(contentEl),
      scrollContainer: ref(scrollContainer),
      watchSource: () => version.value,
    })
    await nextTick()
    await nextTick()

    version.value = 1
    await nextTick()
    await nextTick()
    // 无异常即通过（观察器重建路径）
    document.body.removeChild(scrollContainer)
  })
})
