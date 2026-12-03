import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { computed, defineComponent, h, provide } from 'vue'
import { mount } from '@vue/test-utils'
import { useConfig, ConfigKey } from './useConfig'
import type { NeumorphismGlobalConfig } from './useConfig'
import NeumorphismButton from '@/components/NeumorphismButton/NeumorphismButton.vue'

function withConfig(configOverride?: NeumorphismGlobalConfig) {
  let configResult: ReturnType<typeof useConfig> | null = null

  const Child = defineComponent({
    setup() {
      configResult = useConfig()
      return () => h('div')
    },
  })

  const Parent = defineComponent({
    setup() {
      if (configOverride) {
        provide(
          ConfigKey,
          computed(() => configOverride)
        )
      }
      return () => h(Child)
    },
  })

  const wrapper = mount(Parent)

  return { config: () => configResult!, unmount: () => wrapper.unmount() }
}

describe('useConfig', () => {
  it('should return empty object by default', () => {
    const { config } = withConfig()
    expect(config().value).toEqual({})
  })

  it('should receive provided config', () => {
    const { config } = withConfig({
      button: { size: 'large', variant: 'flat' },
      input: { size: 'small' },
    })
    expect(config().value.button?.size).toBe('large')
    expect(config().value.button?.variant).toBe('flat')
    expect(config().value.input?.size).toBe('small')
  })

  it('should support all config sections', () => {
    const cfg: NeumorphismGlobalConfig = {
      button: { size: 'small' },
      input: { size: 'medium' },
      select: { size: 'large', clearable: true },
      modal: { size: 'medium', closable: true },
      toast: { position: 'top-right', maxCount: 5 },
      tooltip: { position: 'bottom', trigger: 'click' },
      tabs: { position: 'left', size: 'small' },
      pagination: { size: 'medium', showTotal: true },
      collapse: { size: 'small', accordion: true },
      form: { size: 'large', direction: 'vertical' },
      tag: { variant: 'primary', size: 'small' },
      progress: { variant: 'success', size: 'medium' },
      avatar: { size: 'large', shape: 'circle' },
      tree: { showSearch: true, multiple: false },
      switch: { size: 20 },
      table: { size: 'medium', striped: true },
      locale: 'en-US',
      theme: { defaultTheme: 'dark', followSystem: false },
      rtl: true,
    }
    const { config } = withConfig(cfg)
    expect(config().value.locale).toBe('en-US')
    expect(config().value.rtl).toBe(true)
    expect(config().value.theme?.defaultTheme).toBe('dark')
    expect(config().value.table?.striped).toBe(true)
  })

  it('should allow custom extension fields', () => {
    const { config } = withConfig({
      customSection: { foo: 'bar' },
    } as NeumorphismGlobalConfig)
    expect((config().value as Record<string, unknown>).customSection).toEqual({ foo: 'bar' })
  })

  // 配置段的枚举必须与组件 prop 类型逐项一致。
  //
  // 两者是同一组取值的两份手抄：组件加一档、配置忘了跟，类型层不会报错——只有
  // 调用方写 `config.button.shape = 'square'` 时才会挨一记「不能赋给该类型」，而
  // 那时 runtime 早就认得这个值了（`resolvedShape` 会直接拼成类名）。所以这里
  // 拿源码当契约比对，缺项即红，并直接指出差在哪一项。
  //
  // 为什么不用「从 .vue 里 import 类型」：那会把
  // `import type { ButtonShape } from '…/NeumorphismButton.vue'` 写进产物的
  // `composables/useConfig.d.ts`，纯 TS 消费者（无 vue shim）会解析失败。
  describe('配置枚举与组件类型一致', () => {
    const BUTTON_VUE = readFileSync(
      resolve(__dirname, '../components/NeumorphismButton/NeumorphismButton.vue'),
      'utf8'
    )
    const CONFIG_TS = readFileSync(resolve(__dirname, './useConfig.ts'), 'utf8')

    /** 从 `'a' | 'b'` 这样的字面量并集里取成员，排序便于比对 */
    function membersOf(literal: string): string[] {
      return [...literal.matchAll(/'([^']+)'/g)].map(m => m[1]).sort()
    }

    /**
     * 组件里 `export type <Name> = …` 的并集。
     *
     * 声明可能折行（`ButtonVariant` 就是 `=` 后换行再逐项竖排），所以取到**空行**
     * 为止，而不是取一行。解析不到就返回空数组——由调用方断言非空，避免正则失配
     * 后「两边都是空、比较相等」这种静默放过。
     */
    function componentUnion(name: string): string[] {
      const at = BUTTON_VUE.indexOf(`export type ${name} =`)
      if (at < 0) return []
      const body = BUTTON_VUE.slice(at)
      const end = body.indexOf('\n\n')
      return membersOf(end < 0 ? body : body.slice(0, end))
    }

    /**
     * `NeumorphismGlobalConfig['button']` 这一段源码。
     *
     * 按「块首 `button?: {` → 之后第一个两空格缩进的 `}`」切，而不是全文搜索
     * `shape?:`：别的段（avatar / tag…）也有同名字段，全文搜会串段。
     */
    function configButtonBlock(): string {
      const start = CONFIG_TS.indexOf('  button?: {')
      const end = CONFIG_TS.indexOf('\n  }', start)
      return start >= 0 && end > start ? CONFIG_TS.slice(start, end) : ''
    }

    /**
     * 配置段落里某个字段的并集。
     *
     * 同样要容忍折行：prettier 遇到长并集会排版成 `?:` 换行 + 每项一行加前缀 `|`，
     * 只取首行会拿到空串，于是「两边都空」被误判为一致。这里从字段行起，把后续以
     * `|` 开头的续行一并收下。
     */
    function configUnion(field: string): string[] {
      const block = configButtonBlock()
      const at = block.indexOf(`${field}?:`)
      if (at < 0) return []
      const lines = block.slice(at).split('\n')
      const collected = [lines[0]]
      for (const line of lines.slice(1)) {
        if (!line.trimStart().startsWith('|')) break
        collected.push(line)
      }
      return membersOf(collected.join(' '))
    }

    it('shape：配置段 === ButtonShape', () => {
      const fromComponent = componentUnion('ButtonShape')
      expect(fromComponent, 'ButtonShape 解析失败（守卫自身失效）').not.toEqual([])
      expect(configUnion('shape'), 'config.button.shape 与 ButtonShape 不一致').toEqual(
        fromComponent
      )
    })

    it('variant：配置段 === ButtonVariant', () => {
      const fromComponent = componentUnion('ButtonVariant')
      expect(fromComponent, 'ButtonVariant 解析失败（守卫自身失效）').not.toEqual([])
      expect(configUnion('variant'), 'config.button.variant 与 ButtonVariant 不一致').toEqual(
        fromComponent
      )
    })

    it('全局配置真的能把 square / ghost 落到类名上', () => {
      // 类型放开了还不够——这两个值必须能一路走到 classList
      const wrapper = mount(NeumorphismButton, {
        global: {
          provide: {
            [ConfigKey as symbol]: computed(() => ({
              button: { shape: 'square' as const, variant: 'ghost' as const },
            })),
          },
        },
      })
      const classes = wrapper.find('button').classes()
      expect(classes).toContain('nm-button--square')
      expect(classes).toContain('nm-button--ghost')
    })
  })
})
