import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import NeumorphismAsciiArt from './NeumorphismAsciiArt.vue'
import { createResizeObserverMock } from '@/__test-utils__/test-helpers'

// jsdom 无 canvas 2D 实现：桩掉 getContext，验证组件行为而非像素输出
function stubCanvas() {
  const ctxStub = new Proxy(
    {},
    {
      get: () => vi.fn(),
      set: () => true,
    }
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    ctxStub as unknown as CanvasRenderingContext2D
  )
}

describe('NeumorphismAsciiArt', () => {
  beforeEach(() => {
    stubCanvas()
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      onchange: null,
      dispatchEvent: vi.fn(),
    }))
    globalThis.ResizeObserver = createResizeObserverMock()
      .ResizeObserver as unknown as typeof ResizeObserver
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders canvas with role=img and locale aria-label', () => {
    const wrapper = mount(NeumorphismAsciiArt, { props: { src: '/test.jpg' } })
    const canvas = wrapper.find('canvas')
    expect(canvas.exists()).toBe(true)
    expect(canvas.attributes('role')).toBe('img')
    expect(canvas.attributes('aria-label')).toBeTruthy()
  })

  it('默认无障碍文案随蒙版走（粒子人像不能读成「字符画」）', () => {
    // 读屏用户听到的描述必须与看到的图案一致；蒙版是新增维度，最容易漏
    const ascii = mount(NeumorphismAsciiArt, { props: { src: '/test.jpg' } })
    expect(ascii.find('canvas').attributes('aria-label')).toBe('字符画')
    const dots = mount(NeumorphismAsciiArt, { props: { src: '/test.jpg', mask: 'dots' } })
    expect(dots.find('canvas').attributes('aria-label')).toBe('波点画')
    const particles = mount(NeumorphismAsciiArt, {
      props: { src: '/test.jpg', mask: 'particles', reactive: true },
    })
    expect(particles.find('canvas').attributes('aria-label')).toBe('粒子人像')
  })

  it('mask=particles 但没开 reactive 时警告一次（否则用户以为功能没做出来）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mount(NeumorphismAsciiArt, { props: { src: '/test.jpg', mask: 'particles' } })
    const relevant = warn.mock.calls.filter(c => String(c[0]).includes('reactive'))
    expect(relevant).toHaveLength(1)
    warn.mockRestore()
  })

  it('开了 reactive 就不警告', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mount(NeumorphismAsciiArt, { props: { src: '/test.jpg', mask: 'particles', reactive: true } })
    const relevant = warn.mock.calls.filter(c => String(c[0]).includes('reactive'))
    expect(relevant).toHaveLength(0)
    warn.mockRestore()
  })

  it('applies custom aria-label and numeric height', () => {
    const wrapper = mount(NeumorphismAsciiArt, {
      props: { src: '/test.jpg', ariaLabel: '蒙娜丽莎字符画', height: 320 },
    })
    expect(wrapper.find('canvas').attributes('aria-label')).toBe('蒙娜丽莎字符画')
    expect(wrapper.find('.nm-ascii-art').attributes('style')).toContain('height: 320px')
  })

  it('accepts string height', () => {
    const wrapper = mount(NeumorphismAsciiArt, { props: { src: '/test.jpg', height: '50vh' } })
    expect(wrapper.find('.nm-ascii-art').attributes('style')).toContain('height: 50vh')
  })

  it('stretches to explicit width', () => {
    const wrapper = mount(NeumorphismAsciiArt, {
      props: { src: '/test.jpg', width: 320, height: 400 },
    })
    const style = wrapper.find('.nm-ascii-art').attributes('style') ?? ''
    expect(style).toContain('width: 320px')
    expect(style).toContain('height: 400px')
  })

  it('falls back to 240px placeholder height before image ratio is known', () => {
    // jsdom 不触发 Image onload —— 比例未知时应为占位高度而非 aspect-ratio
    const wrapper = mount(NeumorphismAsciiArt, { props: { src: '/test.jpg' } })
    const style = wrapper.find('.nm-ascii-art').attributes('style') ?? ''
    expect(style).toContain('height: 240px')
    expect(style).not.toContain('aspect-ratio')
  })

  it('圆角是 px 数字：默认 24，0 为直角', () => {
    const def = mount(NeumorphismAsciiArt, { props: { src: '/t.jpg' } })
    expect(def.find('.nm-ascii-art').attributes('style')).toContain('border-radius: 24px')
    const square = mount(NeumorphismAsciiArt, { props: { src: '/t.jpg', radius: 0 } })
    expect(square.find('.nm-ascii-art').attributes('style')).toContain('border-radius: 0px')
    const loose = mount(NeumorphismAsciiArt, { props: { src: '/t.jpg', radius: 40 } })
    expect(loose.find('.nm-ascii-art').attributes('style')).toContain('border-radius: 40px')
  })

  it('旧字符串档位仍兼容映射（none=0 / small=8 / medium=16 / large=24 / xl=32）', () => {
    const cases = [
      ['none', 0],
      ['small', 8],
      ['medium', 16],
      ['large', 24],
      ['xl', 32],
    ] as const
    for (const [radius, px] of cases) {
      const wrapper = mount(NeumorphismAsciiArt, { props: { src: '/t.jpg', radius } })
      expect(wrapper.find('.nm-ascii-art').attributes('style')).toContain(`border-radius: ${px}px`)
    }
  })

  it('容错：负值夹到 0，NaN 退回默认 24', () => {
    const neg = mount(NeumorphismAsciiArt, { props: { src: '/t.jpg', radius: -8 } })
    expect(neg.find('.nm-ascii-art').attributes('style')).toContain('border-radius: 0px')
    const nan = mount(NeumorphismAsciiArt, { props: { src: '/t.jpg', radius: Number.NaN } })
    expect(nan.find('.nm-ascii-art').attributes('style')).toContain('border-radius: 24px')
  })

  it('默认蒙版为字符画，无障碍名走字符画文案', () => {
    const wrapper = mount(NeumorphismAsciiArt, { props: { src: '/t.jpg' } })
    expect(wrapper.find('canvas').attributes('aria-label')).toBe('字符画')
  })

  it('mask="dots" 时无障碍名改为波点画（蒙版可切换）', () => {
    const wrapper = mount(NeumorphismAsciiArt, { props: { src: '/t.jpg', mask: 'dots' } })
    expect(wrapper.find('canvas').attributes('aria-label')).toBe('波点画')
  })

  it('显式 ariaLabel 优先于蒙版默认文案', () => {
    const wrapper = mount(NeumorphismAsciiArt, {
      props: { src: '/t.jpg', mask: 'dots', ariaLabel: '网点构成的人像' },
    })
    expect(wrapper.find('canvas').attributes('aria-label')).toBe('网点构成的人像')
  })

  it('renders overlay slot', () => {
    const wrapper = mount(NeumorphismAsciiArt, {
      props: { src: '/test.jpg' },
      slots: { default: '<figcaption>说明</figcaption>' },
    })
    expect(wrapper.find('.nm-ascii-art__overlay').exists()).toBe(true)
    expect(wrapper.text()).toContain('说明')
  })
})
