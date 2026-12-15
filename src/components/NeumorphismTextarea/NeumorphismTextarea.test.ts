import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import NeumorphismTextarea from './NeumorphismTextarea.vue'

describe('NeumorphismTextarea', () => {
  it('should render with default props', () => {
    const wrapper = mount(NeumorphismTextarea)
    const textarea = wrapper.find('textarea')
    expect(textarea.exists()).toBe(true)
    expect(textarea.attributes('disabled')).toBeUndefined()
    expect(textarea.attributes('readonly')).toBeUndefined()
    expect(textarea.attributes('rows')).toBe('4')
  })

  it('should bind modelValue', () => {
    const wrapper = mount(NeumorphismTextarea, { props: { modelValue: 'hello' } })
    expect(wrapper.find('textarea').element.value).toBe('hello')
  })

  it('should emit update:modelValue on input', async () => {
    const wrapper = mount(NeumorphismTextarea)
    await wrapper.find('textarea').setValue('new value')
    expect(wrapper.emitted('update:modelValue')).toBeDefined()
    expect(wrapper.emitted('update:modelValue')![0]).toEqual(['new value'])
  })

  it('should set placeholder', () => {
    const wrapper = mount(NeumorphismTextarea, { props: { placeholder: 'Enter text' } })
    expect(wrapper.find('textarea').attributes('placeholder')).toBe('Enter text')
  })

  it('should apply disabled state', () => {
    const wrapper = mount(NeumorphismTextarea, { props: { disabled: true } })
    expect(wrapper.find('textarea').attributes('disabled')).toBeDefined()
    expect(wrapper.find('.nm-textarea').classes()).toContain('nm-textarea--disabled')
  })

  it('should apply readonly state', () => {
    const wrapper = mount(NeumorphismTextarea, { props: { readonly: true } })
    expect(wrapper.find('textarea').attributes('readonly')).toBeDefined()
    expect(wrapper.find('.nm-textarea').classes()).toContain('nm-textarea--readonly')
  })

  it('数字 size：走 --sized 类 + 内联 CSS 变量，不挂档位类', () => {
    const wrapper = mount(NeumorphismTextarea, { props: { size: 42 } })
    const box = wrapper.find('.nm-textarea')
    expect(box.classes()).toContain('nm-textarea--sized')
    expect(box.classes().some(c => /--(small|medium|large)$/.test(c))).toBe(false)
    // 42 落在 36(sm) 与 48(md) 之间：位置 0.5
    expect(box.attributes('style')).toContain('--nm-field-sz-height: 42px')
    expect(box.attributes('style')).toContain('--nm-field-sz-font: 13.5px')
    expect(box.attributes('style')).toContain('--nm-field-sz-pad-y: 8px')
    expect(box.attributes('style')).toContain('--nm-field-sz-pad-x: 14px')
  })

  it('数字 size 落在锚点上：内联变量原样下发该 px', () => {
    const anchors = [
      [36, 13, 6, 12],
      [48, 14, 10, 16],
      [60, 16, 14, 20],
    ] as const
    for (const [px, font, padY, padX] of anchors) {
      const style = mount(NeumorphismTextarea, { props: { size: px } })
        .find('.nm-textarea')
        .attributes('style')
      expect(style).toContain(`--nm-field-sz-height: ${px}px`)
      expect(style).toContain(`--nm-field-sz-font: ${font}px`)
      expect(style).toContain(`--nm-field-sz-pad-y: ${padY}px`)
      expect(style).toContain(`--nm-field-sz-pad-x: ${padX}px`)
    }
  })

  it('数字 size 容错：0 / 负数 / NaN 回落到 medium 锚点 48', () => {
    for (const bad of [0, -12, Number.NaN]) {
      const style = mount(NeumorphismTextarea, { props: { size: bad } })
        .find('.nm-textarea')
        .attributes('style')
      expect(style).toContain('--nm-field-sz-height: 48px')
      expect(style).toContain('--nm-field-sz-font: 14px')
    }
  })

  it('should display label', () => {
    const wrapper = mount(NeumorphismTextarea, { props: { label: 'Description' } })
    expect(wrapper.text()).toContain('Description')
    expect(wrapper.find('.nm-textarea').classes()).toContain('nm-textarea--has-label')
  })

  it('should apply error state', () => {
    const wrapper = mount(NeumorphismTextarea, { props: { error: 'Required' } })
    expect(wrapper.find('.nm-textarea').classes()).toContain('nm-textarea--error')
    expect(wrapper.find('textarea').attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('Required')
  })

  it('should set rows', () => {
    const wrapper = mount(NeumorphismTextarea, { props: { rows: 8 } })
    expect(wrapper.find('textarea').attributes('rows')).toBe('8')
  })

  it('should set maxlength and minlength', () => {
    const wrapper = mount(NeumorphismTextarea, {
      props: { maxlength: 200, minlength: 10 },
    })
    const textarea = wrapper.find('textarea')
    expect(textarea.attributes('maxlength')).toBe('200')
    expect(textarea.attributes('minlength')).toBe('10')
  })

  it('should set name', () => {
    const wrapper = mount(NeumorphismTextarea, { props: { name: 'description' } })
    expect(wrapper.find('textarea').attributes('name')).toBe('description')
  })

  it('should show character count when showCount is true', () => {
    const wrapper = mount(NeumorphismTextarea, {
      props: { modelValue: 'hello', maxlength: 100, showCount: true },
    })
    expect(wrapper.text()).toContain('5 / 100')
  })

  it('should emit focus event', async () => {
    const wrapper = mount(NeumorphismTextarea)
    await wrapper.find('textarea').trigger('focus')
    expect(wrapper.emitted('focus')).toBeDefined()
  })

  it('should emit blur event', async () => {
    const wrapper = mount(NeumorphismTextarea)
    await wrapper.find('textarea').trigger('blur')
    expect(wrapper.emitted('blur')).toBeDefined()
  })

  describe('auto-resize 高度测量（placeholder 隔离，2026-10 回归修复）', () => {
    /** 模拟 Chromium：折行 placeholder 会计入 scrollHeight（窄容器 + 长占位文本）。 */
    function stubPlaceholderInflatedScrollHeight(
      el: HTMLTextAreaElement,
      contentH: number,
      inflatedH: number
    ) {
      Object.defineProperty(el, 'scrollHeight', {
        configurable: true,
        get: () => (el.placeholder ? inflatedH : contentH),
      })
    }

    it('空内容 + 长 placeholder（折行）：高度按内容测量，不被 placeholder 撑高', async () => {
      const wrapper = mount(NeumorphismTextarea, {
        props: { autoResize: true, placeholder: '输入消息，Enter 发送（Shift+Enter 换行）' },
      })
      const ta = wrapper.find('textarea').element as HTMLTextAreaElement
      // placeholder 折行 → scrollHeight 虚报 71px（2 行）；真实内容高度 46px
      stubPlaceholderInflatedScrollHeight(ta, 46, 71)
      await wrapper.find('textarea').trigger('input')
      expect(ta.style.height).toBe('46px')
      // placeholder 测量后恢复（不因测量被吞）
      expect(ta.placeholder).toBe('输入消息，Enter 发送（Shift+Enter 换行）')
    })

    it('有内容时：多行内容正常按 scrollHeight 撑高', async () => {
      const wrapper = mount(NeumorphismTextarea, {
        props: { autoResize: true, modelValue: '多行\n内容\n测试' },
      })
      const ta = wrapper.find('textarea').element as HTMLTextAreaElement
      // 有内容时 placeholder 不渲染；高度应反映内容
      Object.defineProperty(ta, 'scrollHeight', { configurable: true, get: () => 92 })
      await wrapper.find('textarea').trigger('input')
      expect(ta.style.height).toBe('92px')
    })

    it('无 placeholder 时行为不变（回归保护）', async () => {
      const wrapper = mount(NeumorphismTextarea, { props: { autoResize: true } })
      const ta = wrapper.find('textarea').element as HTMLTextAreaElement
      Object.defineProperty(ta, 'scrollHeight', { configurable: true, get: () => 60 })
      await wrapper.find('textarea').trigger('input')
      expect(ta.style.height).toBe('60px')
    })

    it('autoResize=false：不设置内联高度', async () => {
      const wrapper = mount(NeumorphismTextarea, { props: { autoResize: false, placeholder: 'x' } })
      const ta = wrapper.find('textarea').element as HTMLTextAreaElement
      Object.defineProperty(ta, 'scrollHeight', { configurable: true, get: () => 200 })
      await wrapper.find('textarea').trigger('input')
      expect(ta.style.height).toBe('')
    })

    it('隐藏容器（scrollHeight=0）：不把内联高度压成 0px；可见后由 ResizeObserver 重测', async () => {
      let resizeCb: (() => void) | null = null
      class CapturingResizeObserver {
        constructor(cb: () => void) {
          resizeCb = cb
        }
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      }
      const original = globalThis.ResizeObserver
      globalThis.ResizeObserver = CapturingResizeObserver as unknown as typeof ResizeObserver
      try {
        const wrapper = mount(NeumorphismTextarea, { props: { autoResize: true } })
        const ta = wrapper.find('textarea').element as HTMLTextAreaElement
        // jsdom 的 scrollHeight 默认 0（等价于 display:none 的隐藏态）：
        // 不能把 0 写进 height，否则框会被永久压扁
        await wrapper.find('textarea').trigger('input')
        expect(ta.style.height).toBe('')

        // 显示出来：clientWidth / scrollHeight 有了真实值 → 重测并撑开
        Object.defineProperty(ta, 'clientWidth', { configurable: true, value: 342 })
        Object.defineProperty(ta, 'scrollHeight', { configurable: true, get: () => 87 })
        resizeCb!()
        expect(ta.style.height).toBe('87px')
      } finally {
        globalThis.ResizeObserver = original
      }
    })
  })
})
