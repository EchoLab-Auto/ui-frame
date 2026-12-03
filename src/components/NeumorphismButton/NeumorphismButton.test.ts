import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { computed } from 'vue'
import { mount } from '@vue/test-utils'
import NeumorphismButton from './NeumorphismButton.vue'
import { ConfigKey } from '@/composables/useConfig'

describe('NeumorphismButton', () => {
  it('should render with default props', () => {
    const wrapper = mount(NeumorphismButton, { slots: { default: 'Click me' } })
    const btn = wrapper.find('button')
    expect(btn.exists()).toBe(true)
    expect(btn.text()).toBe('Click me')
    expect(btn.classes()).toContain('nm-button')
    expect(btn.classes()).toContain('nm-button--raised')
    expect(btn.classes()).toContain('nm-button--sized')
    expect(btn.classes()).toContain('nm-button--rounded')
    expect(btn.attributes('type')).toBe('button')
    expect(btn.attributes('disabled')).toBeUndefined()
  })

  it('should apply variant classes', () => {
    // 玻璃三档同样是变体：基础档一律落 `raised`，玻璃类另行叠加
    const plain = ['raised', 'pressed', 'ghost', 'primary', 'glow'] as const
    for (const variant of plain) {
      const wrapper = mount(NeumorphismButton, { props: { variant } })
      expect(wrapper.find('button').classes()).toContain(`nm-button--${variant}`)
    }

    const glassTiers = [
      ['glass', 'float'],
      ['glass-raised', 'raised'],
      ['glass-pressed', 'pressed'],
    ] as const
    for (const [variant, tier] of glassTiers) {
      const wrapper = mount(NeumorphismButton, { props: { variant } })
      const classes = wrapper.find('button').classes()
      expect(classes).toContain('nm-button--glass')
      expect(classes).toContain(`nm-button--glass-${tier}`)
      expect(classes).toContain('nm-button--raised')
    }
  })

  describe('glass morphism（玻璃是 variant 的一档）', () => {
    it('variant="glass" → float 档', () => {
      const classes = mount(NeumorphismButton, { props: { variant: 'glass' } })
        .find('button')
        .classes()
      expect(classes).toContain('nm-button--glass')
      expect(classes).toContain('nm-button--glass-float')
      expect(classes).not.toContain('nm-button--glass-raised')
      expect(classes).not.toContain('nm-button--glass-pressed')
    })

    it('variant="glass-raised" → raised 档', () => {
      const classes = mount(NeumorphismButton, { props: { variant: 'glass-raised' } })
        .find('.nm-button')
        .classes()
      expect(classes).toContain('nm-button--glass')
      expect(classes).toContain('nm-button--glass-raised')
      expect(classes).not.toContain('nm-button--glass-float')
    })

    it('variant="glass-pressed" → pressed 档', () => {
      const classes = mount(NeumorphismButton, { props: { variant: 'glass-pressed' } })
        .find('.nm-button')
        .classes()
      expect(classes).toContain('nm-button--glass')
      expect(classes).toContain('nm-button--glass-pressed')
      expect(classes).not.toContain('nm-button--glass-float')
    })

    it('三个玻璃变体各自只挂一个档位类', () => {
      for (const variant of ['glass', 'glass-raised', 'glass-pressed'] as const) {
        const classes = mount(NeumorphismButton, { props: { variant } })
          .find('.nm-button')
          .classes()
        expect(
          classes.filter(c => /^nm-button--glass-(float|raised|pressed)$/.test(c))
        ).toHaveLength(1)
      }
    })

    it('不再接受 glass prop：传了也不会变成玻璃（属性落到原生 button 上）', () => {
      // @ts-expect-error glass 已从 props 中移除，这里故意用旧写法验证不会静默生效
      const wrapper = mount(NeumorphismButton, { props: { glass: 'raised' } })
      const classes = wrapper.find('.nm-button').classes()
      expect(classes.some(c => c.startsWith('nm-button--glass'))).toBe(false)
    })

    it('全局配置 button.variant 可设成玻璃变体', () => {
      const wrapper = mount(NeumorphismButton, {
        global: {
          provide: {
            [ConfigKey as symbol]: computed(() => ({
              button: { variant: 'glass-pressed' as const },
            })),
          },
        },
      })
      const classes = wrapper.find('.nm-button').classes()
      expect(classes).toContain('nm-button--glass-pressed')
    })

    it('显式 variant 覆盖全局配置', () => {
      const wrapper = mount(NeumorphismButton, {
        props: { variant: 'raised' },
        global: {
          provide: {
            [ConfigKey as symbol]: computed(() => ({
              button: { variant: 'glass-pressed' as const },
            })),
          },
        },
      })
      const classes = wrapper.find('.nm-button').classes()
      expect(classes.some(c => c.startsWith('nm-button--glass'))).toBe(false)
    })

    it('默认不挂任何玻璃类', () => {
      const wrapper = mount(NeumorphismButton)
      expect(
        wrapper
          .find('.nm-button')
          .classes()
          .some(c => c.startsWith('nm-button--glass'))
      ).toBe(false)
    })
  })

  it('数字 size：走 --sized 类 + 内联 CSS 变量，不挂档位类', () => {
    const wrapper = mount(NeumorphismButton, { props: { size: 40 } })
    const btn = wrapper.find('button')
    expect(btn.classes()).toContain('nm-button--sized')
    expect(btn.classes().some(c => /--(small|medium|large)$/.test(c))).toBe(false)
    // 40 落在 32(sm) 与 44(md) 之间：位置 0.667
    expect(btn.attributes('style')).toContain('--nm-button-sz-height: 40px')
    expect(btn.attributes('style')).toContain('--nm-button-sz-font: 13.7px')
  })

  it('数字 size 落在锚点上：内联变量原样下发该 px', () => {
    const anchors = [[32], [44], [56]] as const
    for (const [px] of anchors) {
      const byNumber = mount(NeumorphismButton, { props: { size: px } })
      expect(byNumber.attributes('style')).toContain(`--nm-button-sz-height: ${px}px`)
      // 反查档位 class 对应的 token，确认两者指向同一个 px
    }
  })

  it('数字 size 容错：0 / 负数 / NaN 回落到 medium 锚点 44', () => {
    for (const bad of [0, -12, Number.NaN]) {
      const wrapper = mount(NeumorphismButton, { props: { size: bad } })
      expect(wrapper.find('button').attributes('style')).toContain('--nm-button-sz-height: 44px')
    }
  })

  it('should apply shape classes', () => {
    const shapes = ['rounded', 'pill', 'circle', 'square'] as const
    for (const shape of shapes) {
      const wrapper = mount(NeumorphismButton, { props: { shape } })
      expect(wrapper.find('button').classes()).toContain(`nm-button--${shape}`)
    }
  })

  // 图标钮的边长必须来自 size 轴（2026-12 修复）。
  //
  // happy-dom 不算布局，所以这里断言**样式源码**而不是渲染结果。真正的判据是
  // 一场 CSS 权重之争：`.nm-button--sized` 的 `min-height` 恒压过 `height`。
  // 旧实现里圆形钮的宽度读档位 token（恒定 44px）、高度被 min-height 抬到 size，
  // 于是 `size="120"` 量出来是 44×120 的纵向胶囊，`size="26"` 又被撑成 44×44。
  // 方形钮 2026-11 修过，圆形钮漏了——所以这条守卫同时盯两者，防第三次分化。
  describe('图标钮边长：宽高同源（size 轴）', () => {
    const SOURCE = readFileSync(resolve(__dirname, './NeumorphismButton.vue'), 'utf8')

    it('mixin 的 width / height 读同一个 size 变量，且压掉 padding', () => {
      const mixin = SOURCE.match(/@mixin nm-icon-button-side \{([\s\S]*?)\n\}/)?.[1] ?? ''
      expect(mixin, '@mixin nm-icon-button-side 不存在（circle/square 的边长来源）').not.toBe('')
      const width = mixin.match(/^\s*width:\s*(.+);$/m)?.[1] ?? ''
      const height = mixin.match(/^\s*height:\s*(.+);$/m)?.[1] ?? ''
      expect(width).toContain('--nm-button-sz-height')
      // 宽高必须是同一个表达式：谁单独换来源，钮就会变长条
      expect(width).toBe(height)
      // pad-x 按锚点插值（26px → 16px），图标钮会因此被撑宽
      expect(mixin).toContain('padding: 0')
    })

    it('circle 与 square 都通过该 mixin 取边长，只差圆角', () => {
      for (const shape of ['circle', 'square']) {
        const block =
          SOURCE.match(new RegExp(`\\.nm-button--${shape} \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? ''
        expect(block, `.nm-button--${shape} 样式块不存在`).not.toBe('')
        expect(block).toContain('@include nm-icon-button-side')
        expect(block).toMatch(/border-radius:/)
        // 边长不许在形状块里另写一份（那正是漂移的入口）
        expect(block).not.toMatch(/^\s*(width|height):/m)
      }
    })

    it('没有裸读档位高度的宽度声明（那个 bug 的形状）', () => {
      expect(SOURCE).not.toMatch(/width:\s*var\(--nm-button-min-height\)/)
      expect(SOURCE).not.toMatch(/height:\s*var\(--nm-button-min-height\)/)
    })
  })

  // `variant="ghost"` + `shape="square"`（2026-11）：卡头图标钮的官方组合。
  // 它替代了此前各处「局部 CSS 覆盖 NeumorphismButton」的做法——覆盖一旦散落
  // 在多个仓/多个文件，每个位置都要自己重写一遍透明底与三态深度。
  describe('ghost 图标钮（ghost + square）', () => {
    it('ghost 不落玻璃类、不落 raised 基础档', () => {
      const classes = mount(NeumorphismButton, { props: { variant: 'ghost' } })
        .find('button')
        .classes()
      expect(classes).toContain('nm-button--ghost')
      expect(classes).not.toContain('nm-button--glass')
      expect(classes.some(c => c.startsWith('nm-button--glass-'))).toBe(false)
      // 玻璃三档才被改写成 raised；ghost 是自己的档
      expect(classes).not.toContain('nm-button--raised')
    })

    it('square 仍然拿到 size 轴上的 min-height（图标钮的边长来源）', () => {
      const style = mount(NeumorphismButton, {
        props: { variant: 'ghost', shape: 'square', size: 26 },
      })
        .find('button')
        .attributes('style')
      // 宽高在样式侧读这个变量（.nm-button--square），size 必须真的下发它
      expect(style).toContain('--nm-button-sz-height: 26px')
    })

    it('全局配置可把 variant 设为 ghost', () => {
      const wrapper = mount(NeumorphismButton, {
        global: {
          provide: {
            [ConfigKey as symbol]: computed(() => ({
              button: { variant: 'ghost' as const },
            })),
          },
        },
      })
      expect(wrapper.find('button').classes()).toContain('nm-button--ghost')
    })
  })

  it('should emit click event', () => {
    const wrapper = mount(NeumorphismButton)
    wrapper.find('button').trigger('click')
    expect(wrapper.emitted('click')).toHaveLength(1)
  })

  it('should not emit click when disabled', () => {
    const wrapper = mount(NeumorphismButton, { props: { disabled: true } })
    wrapper.find('button').trigger('click')
    expect(wrapper.emitted('click')).toBeUndefined()
  })

  it('should not emit click when loading', () => {
    const wrapper = mount(NeumorphismButton, { props: { loading: true } })
    wrapper.find('button').trigger('click')
    expect(wrapper.emitted('click')).toBeUndefined()
  })

  it('should have disabled attribute when disabled', () => {
    const wrapper = mount(NeumorphismButton, { props: { disabled: true } })
    expect(wrapper.find('button').attributes('disabled')).toBeDefined()
    expect(wrapper.find('button').classes()).toContain('nm-button--disabled')
  })

  it('should have disabled attribute when loading', () => {
    const wrapper = mount(NeumorphismButton, { props: { loading: true } })
    expect(wrapper.find('button').attributes('disabled')).toBeDefined()
    expect(wrapper.find('button').classes()).toContain('nm-button--loading')
  })

  it('should render loading spinner', () => {
    const wrapper = mount(NeumorphismButton, {
      props: { loading: true },
      slots: { default: 'Save' },
    })
    expect(wrapper.find('.nm-button__spinner').exists()).toBe(true)
    expect(wrapper.find('.nm-button__content--hidden').exists()).toBe(true)
  })

  it('should set aria-label', () => {
    const wrapper = mount(NeumorphismButton, { props: { ariaLabel: 'Close dialog' } })
    expect(wrapper.find('button').attributes('aria-label')).toBe('Close dialog')
  })

  it('should set aria-busy when loading', () => {
    const wrapper = mount(NeumorphismButton, { props: { loading: true } })
    expect(wrapper.find('button').attributes('aria-busy')).toBe('true')
  })

  it('should not set aria-busy when not loading', () => {
    const wrapper = mount(NeumorphismButton)
    expect(wrapper.find('button').attributes('aria-busy')).toBeUndefined()
  })

  it('should support different button types', () => {
    const types = ['button', 'submit', 'reset'] as const
    for (const type of types) {
      const wrapper = mount(NeumorphismButton, { props: { type } })
      expect(wrapper.find('button').attributes('type')).toBe(type)
    }
  })

  it('should set form attribute', () => {
    const wrapper = mount(NeumorphismButton, { props: { form: 'my-form' } })
    expect(wrapper.find('button').attributes('form')).toBe('my-form')
  })

  it('should render slot content', () => {
    const wrapper = mount(NeumorphismButton, {
      slots: { default: '<span class="icon">*</span> Save' },
    })
    expect(wrapper.find('.icon').exists()).toBe(true)
    expect(wrapper.text()).toContain('Save')
  })

  // 级联配置回归：显式 prop > 全局配置 > 默认值（withDefaults 不得遮蔽全局配置）
  it('should apply variant/size from global config when props are absent', () => {
    const wrapper = mount(NeumorphismButton, {
      slots: { default: 'x' },
      global: {
        provide: {
          [ConfigKey]: { value: { button: { variant: 'pressed', size: 56 } } },
        },
      },
    })
    expect(wrapper.classes()).toContain('nm-button--pressed')
    expect(wrapper.find('button').attributes('style')).toContain('--nm-button-sz-height: 56px')
  })

  it('should let explicit props override global config', () => {
    const wrapper = mount(NeumorphismButton, {
      props: { variant: 'glow', size: 32 },
      slots: { default: 'x' },
      global: {
        provide: {
          [ConfigKey]: { value: { button: { variant: 'pressed', size: 56 } } },
        },
      },
    })
    expect(wrapper.classes()).toContain('nm-button--glow')
    // 显式 prop 压过全局配置：32 而非 56
    expect(wrapper.find('button').attributes('style')).toContain('--nm-button-sz-height: 32px')
  })
})
