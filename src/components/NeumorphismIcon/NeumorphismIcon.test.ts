import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import NeumorphismIcon from './NeumorphismIcon.vue'
import { ICON_NAMES, ICON_REGISTRY, ICON_SIZE_PX, defaultStrokeWidth } from '@/icons/registry'

describe('NeumorphismIcon', () => {
  it('按语义名渲染对应 path，默认 14px / 线宽 2', () => {
    const wrapper = mount(NeumorphismIcon, { props: { name: 'close' } })
    expect(wrapper.classes()).toContain('nm-icon')
    expect(wrapper.classes()).toContain('nm-icon--close')
    expect(wrapper.attributes('width')).toBe('14')
    expect(wrapper.attributes('height')).toBe('14')
    expect(wrapper.attributes('stroke-width')).toBe('2')
    expect(wrapper.attributes('viewBox')).toBe('0 0 24 24')
    expect(wrapper.attributes('stroke')).toBe('currentColor')
    const paths = wrapper.findAll('path')
    expect(paths).toHaveLength(1)
    expect(paths[0].attributes('d')).toBe(ICON_REGISTRY.close.paths[0])
  })

  it('七档尺寸分别落到 --nm-icon-size-* 的像素值', () => {
    const cases = Object.entries(ICON_SIZE_PX) as [keyof typeof ICON_SIZE_PX, number][]
    for (const [size, px] of cases) {
      const wrapper = mount(NeumorphismIcon, { props: { name: 'gear', size } })
      expect(wrapper.attributes('width')).toBe(String(px))
      expect(wrapper.attributes('height')).toBe(String(px))
    }
  })

  it('数字尺寸直传', () => {
    const wrapper = mount(NeumorphismIcon, { props: { name: 'gear', size: 20 } })
    expect(wrapper.attributes('width')).toBe('20')
  })

  it('线宽按尺寸档自动：≤12→2.5 / ≥24→1.5 / 其余 2', () => {
    expect(defaultStrokeWidth(12)).toBe(2.5)
    expect(defaultStrokeWidth(13)).toBe(2)
    expect(defaultStrokeWidth(23)).toBe(2)
    expect(defaultStrokeWidth(24)).toBe(1.5)
    expect(
      mount(NeumorphismIcon, { props: { name: 'gear', size: 'xs' } }).attributes('stroke-width')
    ).toBe('2.5')
    expect(
      mount(NeumorphismIcon, { props: { name: 'gear', size: '2xl' } }).attributes('stroke-width')
    ).toBe('1.5')
    expect(
      mount(NeumorphismIcon, { props: { name: 'gear', size: 'md' } }).attributes('stroke-width')
    ).toBe('2')
  })

  it('显式 stroke-width 覆盖按档自动值（勾选语义用 3）', () => {
    const wrapper = mount(NeumorphismIcon, {
      props: { name: 'check', size: 'sm', strokeWidth: 3 },
    })
    expect(wrapper.attributes('stroke-width')).toBe('3')
  })

  it('a11y：有 label 时 role=img + aria-label，无 label 时 aria-hidden', () => {
    const withLabel = mount(NeumorphismIcon, { props: { name: 'warning', label: '高风险' } })
    expect(withLabel.attributes('role')).toBe('img')
    expect(withLabel.attributes('aria-label')).toBe('高风险')
    expect(withLabel.attributes('aria-hidden')).toBeUndefined()

    const decorative = mount(NeumorphismIcon, { props: { name: 'warning' } })
    expect(decorative.attributes('aria-hidden')).toBe('true')
    expect(decorative.attributes('aria-label')).toBeUndefined()
  })
  it('a11y：ariaLabel 与 label 等价，且 ariaLabel 优先', () => {
    const alias = mount(NeumorphismIcon, { props: { name: 'warning', ariaLabel: '高风险' } })
    expect(alias.attributes('role')).toBe('img')
    expect(alias.attributes('aria-label')).toBe('高风险')

    const both = mount(NeumorphismIcon, {
      props: { name: 'warning', ariaLabel: '优先', label: '兜底' },
    })
    expect(both.attributes('aria-label')).toBe('优先')
  })

  it('tone：默认 inherit 不加 tone 类，各档落到对应修饰类', () => {
    expect(mount(NeumorphismIcon, { props: { name: 'gear' } }).classes()).not.toContain(
      'nm-icon--tone-inherit'
    )

    const tones = ['accent', 'muted', 'success', 'warning', 'error', 'info'] as const
    for (const tone of tones) {
      const wrapper = mount(NeumorphismIcon, { props: { name: 'gear', tone } })
      expect(wrapper.classes(), tone).toContain(`nm-icon--tone-${tone}`)
    }
  })

  it('tone 类名带 tone- 前缀（不与 warning / info 这类型语义名撞钩子）', () => {
    const wrapper = mount(NeumorphismIcon, { props: { name: 'warning', tone: 'warning' } })
    expect(wrapper.classes()).toContain('nm-icon--warning')
    expect(wrapper.classes()).toContain('nm-icon--tone-warning')
  })
  it('spin / pulse 修饰类', () => {
    expect(mount(NeumorphismIcon, { props: { name: 'refresh', spin: true } }).classes()).toContain(
      'nm-icon--spin'
    )
    expect(mount(NeumorphismIcon, { props: { name: 'clock', pulse: true } }).classes()).toContain(
      'nm-icon--pulse'
    )
  })

  it('实心图标带 filled 修饰类（不参与 stroke）', () => {
    const wrapper = mount(NeumorphismIcon, { props: { name: 'dot' } })
    expect(wrapper.classes()).toContain('nm-icon--filled')
  })

  it('注册表完整性：每个语义至少 1 条几何，且不含非法字符', () => {
    expect(ICON_NAMES.length).toBeGreaterThan(30)
    for (const name of ICON_NAMES) {
      const def = ICON_REGISTRY[name]
      expect(def.paths.length, `${name} 无几何`).toBeGreaterThan(0)
      for (const item of def.paths) {
        // `paths` 三种写法：`d` 字符串 / `{ d, part }` / `{ rect }` / `{ circle }`
        if (typeof item === 'string' || 'd' in item) {
          const d = typeof item === 'string' ? item : item.d
          expect(d.trim().length, `${name} path 过短`).toBeGreaterThan(5)
          // 只允许 SVG path 语法字符（防误把文字/emoji 塞进来）
          expect(/^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\-\s*]+$/.test(d), `${name} path 含非法字符`).toBe(
            true
          )
        } else if ('rect' in item) {
          expect(item.rect.width, `${name} rect 宽须为正`).toBeGreaterThan(0)
          expect(item.rect.height, `${name} rect 高须为正`).toBeGreaterThan(0)
        } else {
          expect(item.circle.r, `${name} circle 半径须为正`).toBeGreaterThan(0)
        }
        if (typeof item !== 'string') {
          // part 是给消费方的句柄：不能为空、不能带空白（CSS 属性选择器要用）。
          if (item.part != null) {
            expect(item.part, `${name} 的 part 不能为空`).toMatch(/^[a-z][a-z0-9-]*$/)
          }
        }
      }
    }
  })

  it('具名子元素渲染成 data-part（消费方靠它单独挂动画）', () => {
    // 这条是 `IconPath.part` 的存在理由：没有它，需要"只动一条路径"的图标
    // 只能由消费方再画一份 SVG，几何就分裂成两份。
    const wrapper = mount(NeumorphismIcon, { props: { name: 'terminal' } })
    const parts = wrapper.findAll('path[data-part]')
    expect(parts.length).toBe(1)
    expect(parts[0].attributes('data-part')).toBe('cursor')
    // 没声明 part 的路径不该凭空多出属性（否则 CSS 会选中一整片）。
    expect(wrapper.findAll('path:not([data-part])').length).toBe(1)
  })

  it('未声明 part 的图标与从前一致（没有多余的 data-part）', () => {
    const wrapper = mount(NeumorphismIcon, { props: { name: 'close' } })
    expect(wrapper.findAll('path[data-part]').length).toBe(0)
    expect(wrapper.findAll('path').length).toBe(ICON_REGISTRY.close.paths.length)
  })

  it('未知语义名回退 close（不崩、不空白）', () => {
    // 类型层禁止，但运行时（模板字符串拼出来）仍可能命中
    const wrapper = mount(NeumorphismIcon, { props: { name: 'nope' as never } })
    expect(wrapper.classes()).toContain('nm-icon--nope')
    expect(wrapper.findAll('path')).toHaveLength(1)
  })

  it('tone 别名：ok / warn / err 落到同色的规范档', () => {
    // 「同义词不该有两个名字」——产品侧惯用短词，库里给别名而不是让每个
    // 集成方在边界上翻译一次。别名归一后，样式表仍只认 7 档。
    const aliases = [
      ['ok', 'success'],
      ['warn', 'warning'],
      ['err', 'error'],
    ] as const
    for (const [alias, canonical] of aliases) {
      const wrapper = mount(NeumorphismIcon, { props: { name: 'gear', tone: alias } })
      expect(wrapper.classes(), alias).toContain(`nm-icon--tone-${canonical}`)
      expect(wrapper.classes(), alias).not.toContain(`nm-icon--tone-${alias}`)
    }
  })

  it('rect 几何渲染成 <rect>（不是转成 path）', () => {
    // 注册表里 grid 是四个圆角矩形。以前它们是被手写成 path 的——从设计稿
    // 复制过来要手工算圆弧，`check:icons` 只验语法、验不出形状对不对。
    const wrapper = mount(NeumorphismIcon, { props: { name: 'grid' } })
    const rects = wrapper.findAll('rect')
    expect(rects).toHaveLength(4)
    expect(wrapper.findAll('path')).toHaveLength(0)
    expect(rects[0].attributes()).toMatchObject({
      x: '3',
      y: '3',
      width: '7',
      height: '7',
      rx: '1.5',
    })
    // 具名子元素在原生元素上同样生效
    expect(rects[0].attributes('data-part')).toBe('q1')
  })

  it('circle 几何渲染成 <circle>', () => {
    // 注册表里目前没有以圆为主的语义，这里临时注入一条再撤销——让 `<circle>`
    // 分支被组件真正走到，而不是只验一份复制到测试里的映射函数。
    const registry = ICON_REGISTRY as unknown as Record<string, unknown>
    registry.__test_ring = { paths: [{ circle: { cx: 12, cy: 12, r: 4 }, part: 'ring' }] }
    try {
      const wrapper = mount(NeumorphismIcon, { props: { name: '__test_ring' as never } })
      const circles = wrapper.findAll('circle')
      expect(circles).toHaveLength(1)
      expect(circles[0].attributes()).toMatchObject({
        cx: '12',
        cy: '12',
        r: '4',
        'data-part': 'ring',
      })
      expect(wrapper.findAll('path')).toHaveLength(0)
    } finally {
      delete registry.__test_ring
    }
  })
})
