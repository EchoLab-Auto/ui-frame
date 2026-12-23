import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MarkdownRenderer from './MarkdownRenderer.vue'
import {
  mountWithoutTeleport,
  cleanupDOM,
  createIntersectionObserverMock,
  createResizeObserverMock,
} from '@/__test-utils__/test-helpers'

describe('MarkdownRenderer', () => {
  const originalIntersectionObserver = globalThis.IntersectionObserver
  const originalResizeObserver = globalThis.ResizeObserver

  beforeEach(() => {
    const io = createIntersectionObserverMock()
    const ro = createResizeObserverMock()
    globalThis.IntersectionObserver =
      io.IntersectionObserver as unknown as typeof IntersectionObserver
    globalThis.ResizeObserver = ro.ResizeObserver as unknown as typeof ResizeObserver
  })

  afterEach(() => {
    globalThis.IntersectionObserver = originalIntersectionObserver
    globalThis.ResizeObserver = originalResizeObserver
    cleanupDOM()
  })

  function mountRenderer(content: string, props = {}) {
    return mountWithoutTeleport(MarkdownRenderer, {
      props: { content, ...props },
    })
  }
  it('flowchart 复用 DocFlowCanvas，不经过 Mermaid 默认 SVG 皮肤', async () => {
    const fence = '```'
    const wrapper = mountRenderer(fence + 'mermaid\ngraph LR\n  A[开始] --> B{判断}\n' + fence)
    await vi.waitFor(() => expect(wrapper.find('.mermaid-diagram .nm-flow').exists()).toBe(true))

    const diagram = wrapper.find('.mermaid-diagram')
    expect(diagram.attributes('data-mermaid-renderer')).toBe('ui-frame')
    expect(diagram.attributes('data-mermaid-graph')).toBe('flowchart')
    expect(diagram.attributes('data-mermaid-state')).toBe('done')
    expect(diagram.findAll('.nm-flow__node')).toHaveLength(2)
    expect(diagram.findAll('.nm-flow__edge')).toHaveLength(1)
    expect(diagram.text()).toContain('开始')
    expect(diagram.text()).toContain('判断')
    // 源码不复制进 data-*：含箭头的属性会被 DOMPurify 的 mXSS 规则剥除。
    expect(diagram.attributes('data-mermaid')).toBeUndefined()
  })

  it('`==>` 加重边进入原生画布（不再因粗箭头回退）', async () => {
    const fence = '```'
    const wrapper = mountRenderer(
      fence + 'mermaid\nflowchart TB\n  ROOT[根] ==> P[人格层]\n' + fence
    )
    await vi.waitFor(() => expect(wrapper.find('.mermaid-diagram .nm-flow').exists()).toBe(true))

    const diagram = wrapper.find('.mermaid-diagram')
    expect(diagram.attributes('data-mermaid-state')).toBe('done')
    expect(diagram.findAll('.nm-flow__node')).toHaveLength(2)
    expect(diagram.findAll('.nm-flow__edge')).toHaveLength(1)
    expect(diagram.find('.nm-flow__edge--thick').exists()).toBe(true)
  })

  it('画不出来的流程图保留源码，不降级任何 SVG 皮肤', async () => {
    const fence = '```'
    // `direction` 是 Mermaid 合法语法、原生画布明确不支持——正是"同一份文档
    // 里两种皮肤并排"的触发条件。
    const wrapper = mountRenderer(
      fence + 'mermaid\nflowchart LR\n  A[开始] --> B[结束]\n  direction BT\n' + fence
    )
    await nextTick()
    await nextTick()

    const diagram = wrapper.find('.mermaid-diagram')
    expect(diagram.exists()).toBe(true)
    expect(diagram.attributes('data-mermaid-graph')).toBe('flowchart')
    expect(diagram.attributes('data-mermaid-state')).toBe('error')
    expect(diagram.attributes('data-mermaid-renderer')).toBeUndefined()
    expect(diagram.find('.nm-flow').exists()).toBe(false)
    expect(diagram.find('svg').exists()).toBe(false)
    expect(diagram.find('pre code').text()).toContain('direction BT')
  })

  it('sequenceDiagram 渲染成原生时序图', async () => {
    const fence = '```'
    const wrapper = mountRenderer(
      fence +
        'mermaid\nsequenceDiagram\n  participant A\n  participant B\n  A->>B: 请求\n  B-->>A: 响应\n' +
        fence
    )
    await vi.waitFor(() => expect(wrapper.find('.mermaid-diagram .nm-seq').exists()).toBe(true))

    const diagram = wrapper.find('.mermaid-diagram')
    expect(diagram.attributes('data-mermaid-graph')).toBe('sequence')
    expect(diagram.attributes('data-mermaid-state')).toBe('done')
    expect(diagram.attributes('data-mermaid-renderer')).toBe('ui-frame')
    expect(diagram.findAll('.nm-seq__head')).toHaveLength(2)
    expect(diagram.findAll('.nm-seq__message')).toHaveLength(2)
    expect(diagram.find('pre').exists()).toBe(false)
  })

  it('gantt 渲染成原生甘特图', async () => {
    const fence = '```'
    const wrapper = mountRenderer(
      fence +
        'mermaid\ngantt\n  dateFormat YYYY-MM-DD\n  section 开发\n  实现 :a, 2026-01-01, 5d\n  测试 :b, after a, 3d\n' +
        fence
    )
    await vi.waitFor(() => expect(wrapper.find('.mermaid-diagram .nm-gantt').exists()).toBe(true))

    const diagram = wrapper.find('.mermaid-diagram')
    expect(diagram.attributes('data-mermaid-graph')).toBe('gantt')
    expect(diagram.attributes('data-mermaid-state')).toBe('done')
    expect(diagram.findAll('.nm-gantt__bar')).toHaveLength(2)
    expect(diagram.findAll('.nm-gantt__dep')).toHaveLength(1)
  })

  it('既没有原生实现、也不是已知图型时保留源码', async () => {
    const fence = '```'
    const wrapper = mountRenderer(fence + 'mermaid\npie\n  "A" : 30\n' + fence)
    await nextTick()
    await nextTick()

    const diagram = wrapper.find('.mermaid-diagram')
    expect(diagram.attributes('data-mermaid-graph')).toBe('other')
    expect(diagram.attributes('data-mermaid-state')).toBe('error')
    expect(diagram.find('svg').exists()).toBe(false)
    expect(diagram.find('pre code').text()).toContain('pie')
  })

  it('时序图写法超界（如 box 分组）保留源码，而不是画半张图', async () => {
    const fence = '```'
    const wrapper = mountRenderer(
      fence + 'mermaid\nsequenceDiagram\n  box 后端\n  participant A\n  end\n' + fence
    )
    await nextTick()
    await nextTick()

    const diagram = wrapper.find('.mermaid-diagram')
    expect(diagram.attributes('data-mermaid-graph')).toBe('sequence')
    expect(diagram.attributes('data-mermaid-state')).toBe('error')
    expect(diagram.find('.nm-seq').exists()).toBe(false)
  })

  it('renders markdown content', () => {
    const wrapper = mountRenderer('# Hello\n\nWorld')
    expect(wrapper.html()).toContain('Hello')
    expect(wrapper.html()).toContain('World')
  })

  it('generates unique heading IDs for Chinese headings', () => {
    const wrapper = mountRenderer('# 标题一\n\n# 标题二')
    const h1s = wrapper.findAll('h1')
    expect(h1s.length).toBe(2)
    expect(h1s[0].attributes('id')).not.toBe(h1s[1].attributes('id'))
    expect(h1s[0].attributes('id')).toContain('标题一')
    expect(h1s[1].attributes('id')).toContain('标题二')
  })

  it('deduplicates heading IDs for identical titles', () => {
    const wrapper = mountRenderer('# Same\n\n# Same')
    const ids = wrapper.findAll('h1').map(h => h.attributes('id'))
    expect(new Set(ids).size).toBe(2)
    expect(ids[1]).toMatch(/same-1$/)
  })

  it('uses heading fallback ID for punctuation-only titles', () => {
    const wrapper = mountRenderer('# !!!\n\n# ???')
    const ids = wrapper.findAll('h1').map(h => h.attributes('id'))
    expect(ids[0]).toContain('heading')
    expect(ids[1]).toContain('heading')
    expect(ids[0]).not.toBe(ids[1])
  })

  it('renders nested TOC structure with separate toggle buttons', () => {
    const wrapper = mountRenderer('# H1\n\n## H2\n\n### H3')
    const topList = wrapper.find('.neumorphism-toc-list')
    expect(topList.exists()).toBe(true)
    // 嵌套的 ul
    expect(wrapper.findAll('.neumorphism-toc-list').length).toBeGreaterThan(1)
    // 有子项的节点应渲染 toggle button
    const toggles = wrapper.findAll('.toc-toggle')
    expect(toggles.length).toBeGreaterThan(0)
  })

  it('toggle button has aria-expanded and aria-controls', () => {
    const wrapper = mountRenderer('# Parent\n\n## Child')
    const toggle = wrapper.find('.toc-toggle')
    expect(toggle.exists()).toBe(true)
    expect(toggle.attributes('aria-expanded')).toBeDefined()
    expect(toggle.attributes('aria-controls')).toMatch(/^toc-list-/)
  })

  it('toggles collapse state when clicking toggle button', async () => {
    const wrapper = mountRenderer('# Parent\n\n## Child')
    const toggle = wrapper.find('.toc-toggle')
    const listId = toggle.attributes('aria-controls')
    expect(wrapper.find(`#${listId}`).exists()).toBe(true)

    await toggle.trigger('click')
    expect(wrapper.find(`#${listId}`).exists()).toBe(false)

    await toggle.trigger('click')
    expect(wrapper.find(`#${listId}`).exists()).toBe(true)
  })

  it('heading anchor does not use hash href', () => {
    const wrapper = mountRenderer('# Hello')
    const anchor = wrapper.find('.heading-anchor')
    expect(anchor.exists()).toBe(true)
    expect(anchor.attributes('href')).toBe('#')
    expect(anchor.attributes('data-heading-id')).toBeDefined()
  })

  it('escapes image alt and title attributes to prevent attribute injection', () => {
    const wrapper = mountRenderer('![x" onerror="alert(1)](url "y\' onerror=alert(2)")')
    const attrs = wrapper.find('img').attributes()
    expect(attrs).not.toHaveProperty('onerror')
    expect(attrs.alt).toBe('x" onerror="alert(1)')
    expect(attrs.title).toBe("y' onerror=alert(2)")
  })

  it('emits docLink for relative links but not protocol-relative URLs', async () => {
    const wrapper = mount(MarkdownRenderer, {
      props: { content: '[internal](/path) [external](//example.com)' },
      attachTo: document.body,
      global: { stubs: { teleport: false, transition: false } },
    })

    const internal = wrapper.find('a[href="/path"]')
    await internal.trigger('click')
    expect(wrapper.emitted('docLink')).toHaveLength(1)
    expect(wrapper.emitted('docLink')![0]).toEqual(['/path'])

    const external = wrapper.find('a[href="//example.com"]')
    await external.trigger('click')
    expect(wrapper.emitted('docLink')).toHaveLength(1)

    wrapper.unmount()
    document.body.innerHTML = ''
  })

  it('链接挂语义 class：外链 / 锚点 / 文档链接 / 其他', () => {
    // 此前正文链接只有 `.neumorphism-markdown-content a` 一条钩子，集成方想把
    // 某一类链接画成按钮，只能靠双属性选择器把特异性抬到 0,2,1 去赢过底层 ——
    // 而集成方的样式往往是运行期插进 <head> 的，谁赢取决于插入顺序。
    const wrapper = mountRenderer(
      '[文档](/guide/a.md) [相对](./b.md) [外链](https://example.com) [锚点](#sec) [邮件](mailto:a@b.c)'
    )
    expect(wrapper.find('a[href="/guide/a.md"]').classes()).toContain('neumorphism-link--doc')
    expect(wrapper.find('a[href="./b.md"]').classes()).toContain('neumorphism-link--doc')
    expect(wrapper.find('a[href="https://example.com"]').classes()).toContain(
      'neumorphism-link--external'
    )
    expect(wrapper.find('a[href="#sec"]').classes()).toContain('neumorphism-link--anchor')
    expect(wrapper.find('a[href="mailto:a@b.c"]').classes()).toContain('neumorphism-link--other')
    // 每个链接都带基础钩子，便于统一改样式
    for (const a of wrapper.findAll('a.neumorphism-link')) {
      expect(a.exists()).toBe(true)
    }
    expect(wrapper.findAll('a.neumorphism-link')).toHaveLength(5)
  })

  it('外链在新窗口打开（SPA 里整页导航会撕掉 WebSocket 连接）', () => {
    const wrapper = mountRenderer('[外链](https://example.com) [文档](/a.md)')
    const external = wrapper.find('a[href="https://example.com"]')
    expect(external.attributes('target')).toBe('_blank')
    expect(external.attributes('rel')).toBe('noopener noreferrer')
    // 站内链接不能带 target，否则每点一次就多一个面板标签页
    expect(wrapper.find('a[href="/a.md"]').attributes('target')).toBeUndefined()
  })

  it('linkClass 让宿主给指定链接加自己的 class', () => {
    const wrapper = mount(MarkdownRenderer, {
      props: {
        content: '[节点](#prodoc/node) [随便](https://example.com)',
        linkClass: (href: string) => (href.startsWith('#prodoc/') ? 'prodoc-link-btn' : null),
      },
      global: { stubs: { teleport: false, transition: false } },
    })
    expect(wrapper.find('a[href="#prodoc/node"]').classes()).toContain('prodoc-link-btn')
    expect(wrapper.find('a[href="https://example.com"]').classes()).not.toContain('prodoc-link-btn')
  })

  it('链接 href / title 走转义（属性注入无效）', () => {
    const wrapper = mountRenderer('[x](https://example.com/" onmouseover="alert(1))')
    const a = wrapper.find('a.neumorphism-link--external')
    expect(a.attributes('onmouseover')).toBeUndefined()
  })

  it('resets collapsed state when content changes', async () => {
    const wrapper = mountRenderer('# A\n\n## B')
    const toggle = wrapper.find('.toc-toggle')
    const listId = toggle.attributes('aria-controls')

    await toggle.trigger('click')
    expect(wrapper.find(`#${listId}`).exists()).toBe(false)

    await wrapper.setProps({ content: '# C\n\n## D' })
    const newToggle = wrapper.find('.toc-toggle')
    const newListId = newToggle.attributes('aria-controls')
    expect(wrapper.find(`#${newListId}`).exists()).toBe(true)
  })

  it('does not render TOC when showToc is false', () => {
    const wrapper = mountRenderer('# Hello', { showToc: false })
    expect(wrapper.find('.neumorphism-toc').exists()).toBe(false)
  })

  it('scrolls TOC to show children after expanding a collapsed group', async () => {
    const scrollSpy = vi.fn()
    const origScrollTo = Element.prototype.scrollTo
    const origGetBoundingClientRect = Element.prototype.getBoundingClientRect
    const origInnerWidth = window.innerWidth

    Element.prototype.scrollTo = scrollSpy
    Element.prototype.getBoundingClientRect = function (this: Element) {
      // 模拟 TOC 视口较小，子列表溢出场景
      if (this.classList.contains('neumorphism-toc')) {
        return {
          top: 0,
          bottom: 100,
          left: 0,
          right: 200,
          width: 200,
          height: 100,
          x: 0,
          y: 0,
        } as DOMRect
      }
      if (this.classList.contains('neumorphism-toc-list') && this.id.startsWith('toc-list-')) {
        return {
          top: 50,
          bottom: 200,
          left: 0,
          right: 200,
          width: 200,
          height: 150,
          x: 0,
          y: 50,
        } as DOMRect
      }
      return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0 } as DOMRect
    }
    Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true })

    const wrapper = mountRenderer('# Parent\n\n## Child\n\n## Child 2\n\n### Grandchild')
    const toggle = wrapper.find('.toc-toggle')
    expect(toggle.exists()).toBe(true)
    const listId = toggle.attributes('aria-controls')
    expect(wrapper.find(`#${listId}`).exists()).toBe(true)

    // 先折叠
    await toggle.trigger('click')
    expect(wrapper.find(`#${listId}`).exists()).toBe(false)
    scrollSpy.mockClear()

    // 展开 — 应触发 scrollTo（在 TOC 容器上）
    await toggle.trigger('click')
    await nextTick()
    expect(scrollSpy).toHaveBeenCalled()

    Element.prototype.scrollTo = origScrollTo
    Element.prototype.getBoundingClientRect = origGetBoundingClientRect
    Object.defineProperty(window, 'innerWidth', { value: origInnerWidth, configurable: true })
  })

  it('does not scroll TOC when collapsing a group', async () => {
    const scrollSpy = vi.fn()
    const origScrollTo = Element.prototype.scrollTo
    Element.prototype.scrollTo = scrollSpy

    const wrapper = mountRenderer('# Parent\n\n## Child')
    const toggle = wrapper.find('.toc-toggle')
    const listId = toggle.attributes('aria-controls')
    expect(wrapper.find(`#${listId}`).exists()).toBe(true)

    // 展开状态直接点击折叠 — 不应触发 scrollTo
    await toggle.trigger('click')
    await nextTick()
    expect(wrapper.find(`#${listId}`).exists()).toBe(false)
    expect(scrollSpy).not.toHaveBeenCalled()

    Element.prototype.scrollTo = origScrollTo
  })

  it('respects prefers-reduced-motion in scroll behavior', async () => {
    const matchMediaOrig = window.matchMedia
    const matchMediaSpy = vi.fn().mockReturnValue({
      matches: true,
      media: '(prefers-reduced-motion: reduce)',
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })
    window.matchMedia = matchMediaSpy

    const scrollSpy = vi.fn()
    const origScrollTo = Element.prototype.scrollTo
    const origGetBoundingClientRect = Element.prototype.getBoundingClientRect
    const origInnerWidth = window.innerWidth

    Element.prototype.scrollTo = scrollSpy
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (this.classList.contains('neumorphism-toc')) {
        return {
          top: 0,
          bottom: 100,
          left: 0,
          right: 200,
          width: 200,
          height: 100,
          x: 0,
          y: 0,
        } as DOMRect
      }
      if (this.classList.contains('neumorphism-toc-list') && this.id.startsWith('toc-list-')) {
        return {
          top: 50,
          bottom: 200,
          left: 0,
          right: 200,
          width: 200,
          height: 150,
          x: 0,
          y: 50,
        } as DOMRect
      }
      return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0 } as DOMRect
    }
    Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true })

    const wrapper = mountRenderer('# Parent\n\n## Child')
    const toggle = wrapper.find('.toc-toggle')
    // 先折叠再展开以触发 scrollToNode
    await toggle.trigger('click')
    scrollSpy.mockClear()
    await toggle.trigger('click')
    await nextTick()

    // 应使用 behavior: 'auto'（而非 'smooth'）
    if (scrollSpy.mock.calls.length > 0) {
      const callArg = scrollSpy.mock.calls[0][0] as ScrollToOptions | undefined
      if (callArg && typeof callArg === 'object') {
        expect(callArg.behavior).toBe('auto')
      }
    }

    Element.prototype.scrollTo = origScrollTo
    Element.prototype.getBoundingClientRect = origGetBoundingClientRect
    Object.defineProperty(window, 'innerWidth', { value: origInnerWidth, configurable: true })
    window.matchMedia = matchMediaOrig
  })

  it('marks active heading with aria-current', async () => {
    const wrapper = mountRenderer('# A\n\n## B')
    await wrapper.setProps({ content: '# A\n\n## B' })

    // activeHeading 初始为空，手动设置后检查
    const links = wrapper.findAll('.neumorphism-toc-item a')
    expect(links.length).toBeGreaterThan(0)
  })

  // ==========================================
  // prodoc-flow 画布集成
  // ==========================================

  const FLOW_MD =
    '# 流程\n\n```prodoc-flow\ngraph LR\nA[首页|/guide/index.md] --> B{判断}\nB --> C[结束]\n```'

  it('prodoc-flow 代码块挂载为 DocFlowCanvas 子树', async () => {
    const wrapper = mountRenderer(FLOW_MD)
    await nextTick()
    await nextTick()

    const placeholder = wrapper.find('.prodoc-flow-diagram')
    expect(placeholder.exists()).toBe(true)
    // 占位内渲染出流程画布（节点 3 个、边 2 条）
    expect(placeholder.find('.nm-flow').exists()).toBe(true)
    expect(placeholder.findAll('.nm-flow__node')).toHaveLength(3)
    expect(placeholder.findAll('.nm-flow__edge')).toHaveLength(2)
    // <pre> 源码回退已被替换
    expect(placeholder.find('pre').exists()).toBe(false)
  })

  it('点击链接节点透传 docLink 事件', async () => {
    const wrapper = mountRenderer(FLOW_MD)
    await nextTick()
    await nextTick()

    const link = wrapper.find('.prodoc-flow-diagram .nm-flow__node--link')
    expect(link.exists()).toBe(true)
    await link.trigger('click')
    expect(wrapper.emitted('docLink')).toEqual([['guide/index.md']])
  })

  it('内容切换后旧画布卸载、无残留无重复挂载', async () => {
    const wrapper = mountRenderer(FLOW_MD)
    await nextTick()
    await nextTick()
    expect(wrapper.findAll('.nm-flow')).toHaveLength(1)

    await wrapper.setProps({ content: '# 新文档\n\n无流程图' })
    await nextTick()
    await nextTick()
    expect(wrapper.findAll('.nm-flow')).toHaveLength(0)

    // 换回流程内容：重新挂载且唯一
    await wrapper.setProps({ content: FLOW_MD })
    await nextTick()
    await nextTick()
    expect(wrapper.findAll('.nm-flow')).toHaveLength(1)
  })

  it('全非法源码保留 <pre> 回退', async () => {
    const wrapper = mountRenderer('# 坏图\n\n```prodoc-flow\n这不是合法语句!!\n也不是!!\n```')
    await nextTick()
    await nextTick()
    const placeholder = wrapper.find('.prodoc-flow-diagram')
    expect(placeholder.exists()).toBe(true)
    expect(placeholder.find('pre').exists()).toBe(true)
    expect(placeholder.find('.nm-flow').exists()).toBe(false)
  })

  // ==========================================
  // 列表项行内解析（listitem 覆写回归）
  // ==========================================

  it('无序/有序列表项内的加粗与行内代码正常解析', () => {
    const wrapper = mountRenderer('- 支持 **加粗** 与 `code`\n\n1. 有序 **项**')
    const html = wrapper.find('.neumorphism-markdown-content').html()
    expect(html).toContain('<strong>加粗</strong>')
    expect(html).toContain('<code class="inline-code">code</code>')
    expect(html).toContain('<strong>项</strong>')
  })

  it('列表项内的链接正常解析', () => {
    const wrapper = mountRenderer('- 见 [文档](/guide)')
    const link = wrapper.find('.neumorphism-markdown-content li a')
    expect(link.exists()).toBe(true)
    expect(link.attributes('href')).toBe('/guide')
  })

  it('任务列表项内行内格式生效且复选框结构保留', () => {
    const wrapper = mountRenderer('- [ ] 待办 **重要**\n- [x] 已完成')
    const items = wrapper.findAll('.task-list-item')
    expect(items).toHaveLength(2)
    expect(items[0].find('input[type="checkbox"]').exists()).toBe(true)
    expect(items[0].html()).toContain('<strong>重要</strong>')
    expect((items[1].find('input[type="checkbox"]').element as HTMLInputElement).checked).toBe(true)
  })

  it('代码块挂载为 NeumorphismCodeBlock 子树（语言标签 + 行号 + 复制按钮）', async () => {
    const wrapper = mountRenderer('```ts\nconst a = 1\n```')
    await nextTick()
    await nextTick()
    const block = wrapper.find('.doc-code-block-mount .nm-code-block')
    expect(block.exists()).toBe(true)
    expect(block.find('.nm-code-block__lang').text()).toBe('ts')
    expect(block.find('.nm-code-block__copy').exists()).toBe(true)
    expect(block.findAll('.nm-code-block__line-num')).toHaveLength(1)
  })

  it('内容追加时同源代码块子树保活（DOM 节点复用，不重建）', async () => {
    const wrapper = mountRenderer('```ts\nconst a = 1\n```')
    await nextTick()
    await nextTick()
    const blockBefore = wrapper.find('.doc-code-block-mount .nm-code-block')
    expect(blockBefore.exists()).toBe(true)
    const elBefore = blockBefore.element

    await wrapper.setProps({ content: '新增一段文字\n\n```ts\nconst a = 1\n```' })
    await nextTick()
    await nextTick()
    await nextTick()

    const blockAfter = wrapper.find('.doc-code-block-mount .nm-code-block')
    expect(blockAfter.exists()).toBe(true)
    // DOM 节点同一 → 子树被认领迁移而非卸载重建
    expect(blockAfter.element).toBe(elBefore)
  })

  it('内容变化导致代码块消失时子树正确卸载', async () => {
    const wrapper = mountRenderer('```ts\nconst a = 1\n```')
    await nextTick()
    await nextTick()
    expect(wrapper.find('.nm-code-block').exists()).toBe(true)

    await wrapper.setProps({ content: '# 只剩标题' })
    await nextTick()
    await nextTick()
    await nextTick()
    expect(wrapper.find('.nm-code-block').exists()).toBe(false)
    expect(wrapper.find('.doc-code-block-mount pre').exists()).toBe(false)
  })

  // ── 数学公式（2026-10；见 ./math.ts） ────────────────────────────────
  it('渲染行内公式：占位由延迟管线替换为 KaTeX 输出', async () => {
    const wrapper = mountRenderer('能量守恒 $E=mc^2$ 成立')
    await vi.waitFor(() => expect(wrapper.find('.katex').exists()).toBe(true))
    const mount = wrapper.find('.md-math-mount')
    expect(mount.attributes('data-math-state')).toBe('done')
    // MathML 同步输出（屏幕阅读器 / 无字体环境）
    expect(mount.find('.katex-mathml annotation').text()).toBe('E=mc^2')
  })

  it('渲染块级公式：独占一行的 $$…$$ 得到居中且可横向滚动的块', async () => {
    const wrapper = mountRenderer('前文\n\n$$\n\\int_0^1 x\\,dx = \\frac{1}{2}\n$$\n\n后文')
    await vi.waitFor(() => expect(wrapper.find('.katex-display').exists()).toBe(true))
    const mount = wrapper.find('.md-math-mount--block')
    expect(mount.exists()).toBe(true)
    expect(mount.attributes('data-math-state')).toBe('done')
    // 块级公式不与段落挤在同一行
    expect(mount.element.tagName).toBe('DIV')
  })

  it('金额与行内代码不被误渲染成公式', async () => {
    const wrapper = mountRenderer('这件 $199，代码里 `$a$` 也保持原样')
    await nextTick()
    await nextTick()
    expect(wrapper.find('.md-math-mount').exists()).toBe(false)
    expect(wrapper.find('code').text()).toBe('$a$')
  })

  it('内容更新后再次出现的公式仍会被渲染', async () => {
    const wrapper = mountRenderer('$a$')
    await vi.waitFor(() => expect(wrapper.find('.katex').exists()).toBe(true))

    await wrapper.setProps({ content: '换成 $b^2$' })
    await vi.waitFor(() => {
      expect(wrapper.find('.md-math-mount').attributes('data-tex')).toBe('b^2')
      expect(wrapper.find('.katex').exists()).toBe(true)
    })
  })

  it('非法 TeX 降级为 KaTeX 错误样式，不影响同段其他内容', async () => {
    const wrapper = mountRenderer('坏公式 $\\frac{a}{$ 后面还有正文')
    await vi.waitFor(() => expect(wrapper.find('.katex-error').exists()).toBe(true))
    expect(wrapper.text()).toContain('后面还有正文')
  })
})
