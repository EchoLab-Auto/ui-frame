import { describe, it, expect, beforeEach } from 'vitest'
import { ref, nextTick } from 'vue'
import { useScrollbar } from './useScrollbar'

function makeOptions(overrides: Record<string, unknown> = {}) {
  return {
    variant: ref('standard' as const),
    target: ref('#scroll-box'),
    dotColor: ref('153,153,153'),
    accentColor: ref('205,250,78'),
    sigma: ref(14),
    ...overrides,
  }
}

/**
 * 造一个**真的能滚**的容器。
 *
 * 2026-11 起 `useScrollbar` 只在「容器自己可滚」（`scrollHeight > clientHeight`）
 * 时才挂 dots/glow 覆盖层 —— 不滚的容器上挂点阵既无意义（游标恒在顶端），
 * 又会在窄屏把 clientHeight（= 整篇文档高度）当画布高度，生成每个像素一条
 * 渐变，直接把 renderer 卡死。happy-dom 不做布局，两个值必须显式 mock，
 * 所以夹具要写成"内容比容器高"。
 */
function makeScrollBox(id = 'scroll-box', clientHeight = 100, scrollHeight = 1000) {
  const el = document.createElement('div')
  el.id = id
  el.style.overflow = 'auto'
  Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true })
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true })
  document.body.appendChild(el)
  return el
}

describe('useScrollbar', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    makeScrollBox()
  })

  it('CSS 类变体：start 为目标元素添加类,stop 移除', () => {
    const { start, stop } = useScrollbar(makeOptions({ variant: ref('primary' as const) }))
    start()
    const el = document.querySelector('#scroll-box')!
    expect(el.classList.contains('nm-scrollbar--primary')).toBe(true)
    stop()
    expect(el.classList.contains('nm-scrollbar--primary')).toBe(false)
  })

  it('变体切换时替换旧类', async () => {
    const variant = ref<'standard' | 'primary'>('standard')
    const { start } = useScrollbar(makeOptions({ variant }))
    start()
    const el = document.querySelector('#scroll-box')!
    expect(el.classList.contains('nm-scrollbar--standard')).toBe(true)
    variant.value = 'primary'
    await nextTick()
    expect(el.classList.contains('nm-scrollbar--primary')).toBe(true)
    expect(el.classList.contains('nm-scrollbar--standard')).toBe(false)
  })

  it('空 target 为安全 no-op', () => {
    const { start, stop } = useScrollbar(makeOptions({ target: ref('') }))
    expect(() => {
      start()
      stop()
    }).not.toThrow()
    expect(document.querySelector('#scroll-box')!.className).toBe('')
  })

  it('dots 覆盖层：注入隐藏原生滚动条的 style 并构建 sticky 包装', () => {
    const { start, stop } = useScrollbar(makeOptions({ variant: ref('dots' as const) }))
    start()
    const el = document.querySelector('#scroll-box')!
    expect(el.querySelector('div')).not.toBeNull()
    expect(document.getElementById('nm-sb-hide--scroll-box')).not.toBeNull()
    stop()
    expect(document.getElementById('nm-sb-hide--scroll-box')).toBeNull()
  })

  it('glow 覆盖层：辉光随滚动进度移动', () => {
    const { start, stop } = useScrollbar(makeOptions({ variant: ref('glow' as const) }))
    start()
    const el = document.querySelector('#scroll-box') as HTMLElement
    const wrapper = el.children[0] as HTMLElement
    const glow = wrapper.children[0] as HTMLElement
    expect(glow).not.toBeNull()
    expect(glow.style.backgroundImage).toContain('radial-gradient')
    expect(glow.style.backgroundImage.replace(/\s/g, '')).toContain('205,250,78')
    stop()
  })

  /**
   * 2026-11 回归：容器不可滚 → **不建覆盖层**。
   *
   * 现场：示例站窄屏下 `.nm-layout__content` 是 `overflow-y: visible`
   * （整页滚动，设计如此），clientHeight 等于整篇文档高度。dots 的算法是
   * 「每 5px 一行 × 每行 5 点」，也就是**每个 CSS 像素一条 radial-gradient**
   * —— 数万条渐变直接把 renderer 卡死（CDP 全部超时、标签页无响应）。
   */
  it('容器不可滚时不建 dots 覆盖层（防止渐变爆炸卡死 renderer）', () => {
    document.body.innerHTML = ''
    const el = makeScrollBox('scroll-box', 800, 800) // 内容高度 == 容器高度
    const { start, stop } = useScrollbar(makeOptions({ variant: ref('dots' as const) }))
    start()
    expect(el.children.length, '不滚的容器不该有覆盖层').toBe(0)
    expect(document.getElementById('nm-sb-hide--scroll-box')).toBeNull()
    stop()
  })

  it('dots 覆盖层高度有上限（不随容器高度无限增长）', () => {
    document.body.innerHTML = ''
    // 模拟"窄屏下 clientHeight = 整篇文档高度"的极端值
    const el = makeScrollBox('scroll-box', 30000, 30000)
    // 强行让它看起来可滚（scrollHeight 更大），但 clientHeight 极大
    Object.defineProperty(el, 'scrollHeight', { value: 40000, configurable: true })
    const { start, overlayH, stop } = useScrollbar(makeOptions({ variant: ref('dots' as const) }))
    start()
    expect(overlayH.value, 'clamp 到 1200，不是 30000').toBe(1200)
    stop()
  })

  it('卸载时清理监听器与 DOM', () => {
    const { start, stop } = useScrollbar(makeOptions({ variant: ref('dots' as const) }))
    start()
    const el = document.querySelector('#scroll-box')!
    expect(el.children.length).toBeGreaterThan(0)
    stop()
    expect(el.children.length).toBe(0)
  })
})
