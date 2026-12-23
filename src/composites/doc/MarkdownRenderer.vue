<script setup lang="ts">
import {
  ref,
  watch,
  nextTick,
  onMounted,
  onBeforeUnmount,
  h,
  render,
  getCurrentInstance,
  toRef,
  type VNode,
} from 'vue'
// TODO(perf): Change to dynamic import for lazy-loading (~40KB saving for non-doc consumers).
// Requires refactoring extractToc + doRender + renderer setup to async patterns.
import { marked, Marked } from 'marked'
import NeumorphismCard from '@/components/NeumorphismCard/NeumorphismCard.vue'
import { escapeHtml } from '@/utils'
import { useLocale } from '@/composables/useLocale'
import DocTocNav from './DocTocNav.vue'
import NeumorphismCodeBlock from '@/components/NeumorphismCodeBlock/NeumorphismCodeBlock.vue'
import DocFlowCanvas from './DocFlowCanvas.vue'
import { parseProDocFlow } from './flow-parser'
import { useMarkdownToc } from './useMarkdownToc'
import { useScrollSpy } from './useScrollSpy'
import { mathExtensions, renderMath } from './math'
import { MERMAID_GRAPH_ATTR, mermaidPlaceholder, setMermaidState } from './mermaid'
import { classifyMarkdownLink, isDocLinkHref } from './markdown-link'
import { parseMermaidDiagram } from './mermaid-diagram'
import DocSequenceChart from './DocSequenceChart.vue'
import DocGanttChart from './DocGanttChart.vue'
import NeumorphismIcon from '@/components/NeumorphismIcon/NeumorphismIcon.vue'

export type { TocNode } from './useMarkdownToc'

export interface MarkdownRendererProps {
  /** Markdown 内容 */
  content: string
  /** 自定义样式类名 */
  className?: string
  /** 是否显示目录 */
  showToc?: boolean
  /**
   * 滚动容器（HTMLElement 或 CSS 选择器）。
   *
   * 不传时自动解析：`.nm-layout__content` → 最近的样式可滚祖先 → 文档滚动元素。
   */
  scrollContainer?: HTMLElement | string
  /** prodoc-flow 画布节点可拖拽编辑（松手触发 flowNodeMove，由宿主持久化） */
  flowEditable?: boolean
  /**
   * 目录侧栏的高度上限，透传给 `DocTocNav`（不传则跟随最近的尺寸容器）。
   */
  tocMaxHeight?: string
  /**
   * 给正文里的 `<a>` 追加 class。
   *
   * 渲染器已经按语义挂好了 `neumorphism-link--external` / `--anchor` / `--doc` /
   * `--other` 四个稳定钩子；这个函数用于更细的业务分类（例如把「指向文档图节点」
   * 的链接画成按钮）。返回 `null` / 空串表示不加。
   */
  linkClass?: (href: string) => string | null | undefined
}

const props = withDefaults(defineProps<MarkdownRendererProps>(), {
  className: '',
  showToc: true,
  flowEditable: false,
  tocMaxHeight: '',
  linkClass: undefined,
})

const emit = defineEmits<{
  (e: 'docLink', path: string): void
  /** 流程画布节点拖拽松手（source 为该 prodoc-flow 块的源码，供宿主定位写回） */
  (
    e: 'flowNodeMove',
    payload: { id: string; x: number; y: number; source: string; blockIndex: number }
  ): void
}>()

const contentRef = ref<HTMLDivElement | null>(null)
const showMobileToc = ref(false)

const { t } = useLocale()

// 目录提取（headless，见 useMarkdownToc）—— 必须先于 doRender 接线（其依赖 toc）
const { toc, tocTree, makeUniqueId } = useMarkdownToc(toRef(props, 'content'))

/** 滚动到指定 heading 并关闭移动端 TOC */
function scrollToHeadingAndClose(id: string) {
  scrollToHeading(id)
  showMobileToc.value = false
}

// ==========================================
// 预创建 Renderer 实例 — 避免每次 content 变化都重建
// ==========================================
const renderer = new marked.Renderer()
renderer.code = ({ text, lang }) => {
  // Mermaid：占位与渲染都由本库的 mermaid 管线负责（可选 peer，按需加载）。
  if (lang === 'mermaid') {
    return mermaidPlaceholder(text)
  }

  // ProDoc 流程画布：占位 div + 挂载后替换为 DocFlowCanvas（见 mountFlowDiagrams）。
  // 源码不放在 data-* 属性里 —— DOMPurify 的 mXSS 防护会剥除值含 "-->"
  // 的自定义属性（流程图箭头必然命中）。<pre><code> 既作源码回退显示，
  // 又是挂载时 textContent 还原源码的唯一来源（属性无法承担的通道）。
  if (lang === 'prodoc-flow') {
    return `<div class="prodoc-flow-diagram"><pre><code>${escapeHtml(text)}</code></pre></div>`
  }

  // 常规代码块：占位 div + 挂载后替换为 NeumorphismCodeBlock（同流程画布管线）。
  const language = lang || 'text'
  return `<div class="doc-code-block-mount" data-lang="${escapeHtml(language)}"><pre><code>${escapeHtml(text)}</code></pre></div>`
}

renderer.codespan = ({ text }) => {
  return `<code class="inline-code">${escapeHtml(text)}</code>`
}

/**
 * `<a>`：挂语义 class，外链在新窗口打开。
 *
 * 外链必须拦一道 —— SPA 里点一个外站链接就是整页导航，WebSocket 连接、正在跑的
 * 会话状态全部丢掉，用户按"后退"回来看到的是一个重连中的空壳。DOMPurify 的
 * `ADD_ATTR` 里本来就放行了 `target`，只是从来没人往上写。
 */
renderer.link = function (this: InstanceType<typeof marked.Renderer>, { href, title, tokens }) {
  const text = this.parser.parseInline(tokens)
  const kind = classifyMarkdownLink(href)
  const classes = ['neumorphism-link', `neumorphism-link--${kind}`]
  const extra = props.linkClass?.(href)
  if (extra) classes.push(extra)
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : ''
  const targetAttr = kind === 'external' ? ' target="_blank" rel="noopener noreferrer"' : ''
  return `<a href="${escapeHtml(href)}" class="${escapeHtml(classes.join(' '))}"${titleAttr}${targetAttr}>${text}</a>`
}

renderer.image = ({ href, title, text }) => {
  return `<img src="${href}" alt="${escapeHtml(text)}" title="${escapeHtml(title || '')}" loading="lazy" />`
}

renderer.listitem = function (
  this: InstanceType<typeof marked.Renderer>,
  { tokens, task, checked }
) {
  if (task) {
    // 任务列表：首个 token 为 checkbox，其余内容做完整块级解析（行内格式生效）
    const body = this.parser.parse(tokens.slice(1))
    return `
      <li class="task-list-item">
        <label class="task-checkbox">
          <input type="checkbox" ${checked ? 'checked' : ''} disabled />
          <span class="checkmark"></span>
          <span class="task-text">${body}</span>
        </label>
      </li>
    `
  }
  // 默认行为：块级解析 item tokens（行内格式 **加粗**、`code`、链接等正常生效）
  return `<li>${this.parser.parse(tokens)}</li>`
}

/**
 * 独立解析器实例（2026-10 数学公式支持）。
 *
 * 数学扩展**不能**用 `marked.use()` 注册：那改动的是 marked 的全局单例，
 * 会把 `$…$` 语法泄漏给本库其他消费方（`useMarkdownToc` 的 lexer、编辑器
 * 预览等）。这里用私有实例，只让 Markdown 渲染走数学扩展，其余行为与
 * 之前完全一致（gfm/breaks 仍在 parse 选项里显式给出）。
 */
const md = new Marked({ gfm: true, breaks: false })
md.use({ extensions: mathExtensions })

/** 渲染错误状态 */
const renderError = ref<string | null>(null)

/** 渲染后的 HTML */
const renderedHtml = ref('')

/**
 * 可选 XSS 净化：动态加载 DOMPurify（可选 peer dependency）对 marked 输出净化。
 * marked 默认放行原始 HTML，对外部/不可信 markdown 必须净化后再 v-html。
 * 未安装时回退到原始 HTML 并警告一次；DOMPurify 不在主包入口，主包体积不受影响。
 */
let purify: ((html: string) => string) | null = null
let purifyLoaded = false
let purifyWarned = false

function loadPurify(): void {
  if (purifyLoaded) return
  purifyLoaded = true
  import('dompurify')
    .then(mod => {
      const dp = mod?.default
      if (dp && typeof dp.sanitize === 'function') {
        purify = (html: string) =>
          dp.sanitize(html, {
            ADD_ATTR: ['data-code', 'data-heading-id', 'data-lang', 'target', 'rel'],
          })
        // Re-render now that sanitization is available.
        doRender()
      }
    })
    .catch(() => {
      if (!purifyWarned) {
        purifyWarned = true
        console.warn(
          '[MarkdownRenderer] dompurify 未安装，markdown 输出未做 XSS 净化；建议安装 dompurify 作为可选依赖以渲染不可信内容。'
        )
      }
    })
}

function doRender() {
  renderError.value = null
  try {
    // 使用 useMarkdownToc 预计算的 heading ID，确保目录与渲染标题 ID 一致（含碰撞后缀）
    const headingIds = toc.value.map(h => h.id)
    let headingIndex = 0

    const renderRenderer = Object.create(renderer)
    renderRenderer.heading = ({ tokens, depth }: { tokens: unknown[]; depth: number }) => {
      const text = extractTextFromTokens(tokens)
      const id = headingIds[headingIndex++] ?? makeUniqueId(text)
      return `<h${depth} id="${id}"><a href="#" data-heading-id="${id}" class="heading-anchor" aria-hidden="true">#</a>${text}</h${depth}>`
    }

    const raw = md.parse(props.content, {
      async: false,
      gfm: true,
      breaks: false,
      renderer: renderRenderer,
    }) as string
    // Sanitize before assigning — renderedHtml is rendered via v-html.
    renderedHtml.value = purify ? purify(raw) : raw
  } catch (err) {
    renderError.value = (err as Error).message || 'Unknown error rendering markdown'
    renderedHtml.value = ''
  }
}

function extractTextFromTokens(tokens: unknown[]): string {
  return tokens
    .map(t => {
      const token = t as Record<string, unknown>
      if (token.text) return String(token.text)
      if (token.tokens) return extractTextFromTokens(token.tokens as unknown[])
      return ''
    })
    .join('')
}

// Kick off the optional DOMPurify load; once ready it re-renders sanitized.
loadPurify()
watch(() => props.content, doRender, { immediate: true })

// ==========================================
// scroll-spy（headless，见 useScrollSpy）
// 注意顺序：watchSource 引用 renderedHtml，必须在声明之后接线
// ==========================================
const { activeHeading, scrollToHeading } = useScrollSpy({
  content: contentRef,
  scrollContainer: toRef(props, 'scrollContainer'),
  watchSource: () => renderedHtml.value,
})

// 桌面侧栏与移动端抽屉共享同一份目录折叠状态；内容切换时重置
const collapsedGroups = ref<Set<string>>(new Set())
watch(
  () => props.content,
  () => {
    collapsedGroups.value = new Set()
  }
)

/**
 * Mermaid 代码块的唯一渲染入口：原生画布，**没有官方 SVG 兜底**。
 *
 * 图型分发在 `parseMermaidDiagram` 里（纯函数、可单测）：有原生实现的画图，其余
 * 一律保留源码——同一份文档里只允许一种皮肤。
 */
function runMermaidDiagrams(): void {
  mountMermaidDiagrams()
}

// content 或 renderedHtml 变化后重跑后处理（mermaid 替换 + 流程画布/代码块挂载）
watch(renderedHtml, () => {
  // v-html 即将替换 innerHTML —— 先把存活子树的根节点摘下暂存，
  // runPostRender 里同源占位可直接认领（保活组件状态，避免流式更新全量重建）
  stashMountedBlocks()
  nextTick(runPostRender)
})

// 首次挂载也必须跑后处理：renderedHtml 由 immediate watch 在本 watch 注册
// 之前就已赋值，初始渲染不会触发上述 watch（此前 mermaid 首挂载同样依赖
// purify 二次渲染"碰巧"触发，无 purify 时首挂载 mermaid 静默不渲染）
onMounted(runPostRender)

function runPostRender(): void {
  runMermaidDiagrams()
  mountFlowDiagrams()
  mountCodeBlocks()
  // 公式：动态 import katex 后把占位替换成 KaTeX 输出（未装则保留 TeX 原文）
  void renderMath(contentRef.value)
  cleanupUnclaimedBlocks()
}
// ==========================================
// 手动挂载管线（占位 → Vue 子树：流程画布 / 代码块）
// ==========================================
// 登记制：每个被替换的占位元素都记录在案，内容更新前与组件卸载时统一清理。
// 保活机制：v-html 全量替换 DOM 时，同源（key 相同）的子树根节点被整体迁移到
// 新占位下继续存活（复制反馈态、块内滚动位置不丢失），只有真正消失/变更的
// 子树才走 render(null) 卸载。
interface MountedBlock {
  key: string
  /** 子树根节点（随 DOM 迁移而换父级） */
  rootEl: HTMLElement
  /**
   * render() 初次挂载的容器 —— Vue 的卸载凭证（container._vnode 关联），
   * 即使 DOM 已迁移，也必须用它调用 render(null, …) 才能正确卸载。
   */
  ownerContainer: HTMLElement
}

let mountedBlocks: MountedBlock[] = []
/** 待认领暂存：key → 同源候选队列（重复相同代码块按序认领） */
let pendingAdopt: Map<string, Array<{ rootEl: HTMLElement; ownerContainer: HTMLElement }>> | null =
  null

// 关键：手动 render 的子树默认没有应用上下文，useLocale / 全局配置注入会静默
// 回退默认值 —— 必须继承当前组件实例的 appContext
const currentInstance = getCurrentInstance()

function stashMountedBlocks(): void {
  const stash = new Map<string, Array<{ rootEl: HTMLElement; ownerContainer: HTMLElement }>>()
  for (const block of mountedBlocks) {
    const bucket = stash.get(block.key) ?? []
    bucket.push({ rootEl: block.rootEl, ownerContainer: block.ownerContainer })
    stash.set(block.key, bucket)
  }
  mountedBlocks = []
  pendingAdopt = stash
}

/** 暂存区无人认领的子树真正卸载（runPostRender 末尾调用） */
function cleanupUnclaimedBlocks(): void {
  if (!pendingAdopt) return
  for (const bucket of pendingAdopt.values()) {
    for (const item of bucket) {
      render(null, item.ownerContainer)
    }
  }
  pendingAdopt = null
}

/** 同源子树优先认领；否则全新挂载 */
function adoptOrMount(el: Element, key: string, createVnode: () => VNode): void {
  const bucket = pendingAdopt?.get(key)
  const candidate = bucket?.shift()
  if (bucket && bucket.length === 0) pendingAdopt?.delete(key)

  el.innerHTML = ''
  if (candidate) {
    el.appendChild(candidate.rootEl)
    mountedBlocks.push({
      key,
      rootEl: candidate.rootEl,
      ownerContainer: candidate.ownerContainer,
    })
    return
  }

  const vnode = createVnode()
  vnode.appContext = currentInstance?.appContext ?? null
  render(vnode, el as HTMLElement)
  const rootEl = el.firstElementChild as HTMLElement | null
  if (rootEl) {
    mountedBlocks.push({ key, rootEl, ownerContainer: el as HTMLElement })
  }
}

function mountMermaidDiagrams(): void {
  if (!contentRef.value) return
  const placeholders = contentRef.value.querySelectorAll('.mermaid-diagram')
  for (const el of placeholders) {
    if (el.getAttribute('data-mermaid-state') === 'done') continue
    const source = el.querySelector('pre code')?.textContent ?? ''
    const { type, diagram } = parseMermaidDiagram(source)
    el.setAttribute(MERMAID_GRAPH_ATTR, type)

    if (!diagram) {
      // 两种"画不出来"都不换皮肤，一律保留源码；`type` 让它们在 DOM 上可区分：
      // - `flowchart` / `sequence` / `gantt`：图型有实现，但这几行写法超界；
      // - `other`：图型本身没有原生实现（class / state / pie / mindmap …）。
      setMermaidState(el, 'error')
      continue
    }

    const canvas =
      diagram.kind === 'flowchart'
        ? h(DocFlowCanvas, { graph: diagram.graph, height: '480px', editable: false })
        : diagram.kind === 'sequence'
          ? h(DocSequenceChart, { graph: diagram.graph })
          : h(DocGanttChart, { graph: diagram.graph })

    adoptOrMount(el, `mermaid-${diagram.kind}:${source}`, () => canvas)
    setMermaidState(el, 'done')
    el.setAttribute('data-mermaid-renderer', 'ui-frame')
  }
}

function mountFlowDiagrams(): void {
  if (!contentRef.value) return
  const placeholders = contentRef.value.querySelectorAll('.prodoc-flow-diagram')
  placeholders.forEach((el, blockIndex) => {
    // 源码从 <pre><code> 回退内容的 textContent 还原（实体自动解码）——
    // data-* 属性通道会被 DOMPurify 的 mXSS 规则剥除（值含 "-->"）
    const source = el.querySelector('pre code')?.textContent ?? el.textContent ?? ''
    const graph = parseProDocFlow(source)
    // 无有效节点（全非法/空源码）→ 保留 <pre> 源码回退
    if (graph.nodes.length === 0) return

    // blockIndex = 文档内第 N 个 prodoc-flow 块（含非法块的占位），
    // 与正文中 FLOW_BLOCK_RE 的匹配序一致，供宿主写回时按序号唯一定位
    adoptOrMount(el, `flow:${source}`, () =>
      h(DocFlowCanvas, {
        graph,
        height: '420px',
        editable: props.flowEditable,
        onNavigate: (path: string) => emit('docLink', path),
        onNodeMove: (p: { id: string; x: number; y: number }) =>
          emit('flowNodeMove', { ...p, source, blockIndex }),
      })
    )
  })
}

function mountCodeBlocks(): void {
  if (!contentRef.value) return
  const placeholders = contentRef.value.querySelectorAll('.doc-code-block-mount')
  for (const el of placeholders) {
    const source = el.querySelector('pre code')?.textContent ?? el.textContent ?? ''
    const lang = (el as HTMLElement).dataset.lang || 'text'
    adoptOrMount(el, `code:${lang}:${source}`, () =>
      h(NeumorphismCodeBlock, { code: source, lang })
    )
  }
}

/** 统一处理内容区点击：heading 锚点 + 文档链接（代码块复制由 NeumorphismCodeBlock 自理） */
function handleContentClick(e: MouseEvent) {
  const target = e.target as HTMLElement

  // 1. 处理 heading 锚点点击（阻止 hash 变更，改为平滑滚动）
  const anchor = target.closest('.heading-anchor') as HTMLAnchorElement | null
  if (anchor) {
    const id = anchor.dataset.headingId
    if (id) {
      e.preventDefault()
      scrollToHeading(id)
    }
    return
  }

  // 2. 处理文档链接拦截（判据与渲染时挂 `--doc` class 的是同一个）
  const link = target.closest('a')
  if (link) {
    const href = link.getAttribute('href')
    if (href && isDocLinkHref(href)) {
      e.preventDefault()
      emit('docLink', href)
    }
  }
}

// 卸载时清理手动挂载的子树
onBeforeUnmount(() => {
  // 存活子树与暂存区（若有）全部经 ownerContainer 正确卸载
  for (const block of mountedBlocks) {
    render(null, block.ownerContainer)
  }
  mountedBlocks = []
  if (pendingAdopt) {
    for (const bucket of pendingAdopt.values()) {
      for (const item of bucket) {
        render(null, item.ownerContainer)
      }
    }
    pendingAdopt = null
  }
})
</script>

<template>
  <div :class="`neumorphism-markdown ${props.className}`">
    <!-- Markdown 内容 -->
    <div class="neumorphism-markdown-body">
      <div v-if="renderError" class="neumorphism-markdown-error" role="alert">
        <p class="neumorphism-markdown-error-title">
          <NeumorphismIcon name="warning" size="md" />
          渲染错误
        </p>
        <pre class="neumorphism-markdown-error-msg">{{ renderError }}</pre>
      </div>
      <div
        v-else
        ref="contentRef"
        class="neumorphism-markdown-content"
        @click="handleContentClick"
        v-html="renderedHtml"
      />
    </div>

    <!-- 目录侧边栏（桌面端） -->
    <DocTocNav
      v-if="showToc && toc.length > 0"
      v-model:collapsed-groups="collapsedGroups"
      :items="tocTree"
      :active-id="activeHeading"
      :max-height="props.tocMaxHeight"
      @select="scrollToHeading"
    />

    <!-- 移动端 TOC 浮动按钮 -->
    <button
      v-if="showToc && toc.length > 0"
      class="neumorphism-toc-mobile-btn"
      :class="{ active: showMobileToc }"
      :aria-label="t('markdownTocToggle')"
      @click="showMobileToc = !showMobileToc"
    >
      <NeumorphismIcon name="list" size="2xl" />
    </button>

    <!-- 移动端 TOC 面板 -->
    <Transition name="neumorphism-toc-drawer">
      <div
        v-if="showToc && toc.length > 0 && showMobileToc"
        class="neumorphism-toc-mobile-overlay"
        @click.self="showMobileToc = false"
      >
        <NeumorphismCard :elevation="0" class="neumorphism-toc-mobile-panel">
          <div class="neumorphism-toc-mobile-header">
            <span class="neumorphism-toc-mobile-title"
              ><NeumorphismIcon name="list" size="sm" /> {{ t('markdownTocLabel') }}</span
            >
            <button
              class="neumorphism-toc-mobile-close"
              :aria-label="t('markdownTocClose')"
              @click="showMobileToc = false"
            >
              <NeumorphismIcon name="close" size="sm" />
            </button>
          </div>
          <DocTocNav
            v-model:collapsed-groups="collapsedGroups"
            :items="tocTree"
            :active-id="activeHeading"
            :framed="false"
            @select="scrollToHeadingAndClose"
          />
        </NeumorphismCard>
      </div>
    </Transition>
  </div>
</template>

<style>
.neumorphism-markdown {
  display: flex;
  gap: 28px;
  align-items: flex-start;
  transition:
    background-color var(--nm-transition-slow),
    color var(--nm-transition-slow),
    border-color var(--nm-transition-slow);
}

.neumorphism-markdown-body {
  flex: 1;
  min-width: 0;
}

/* Markdown render error */
.neumorphism-markdown-error {
  padding: var(--nm-spacing-xl);
  background: var(--nm-surface-color);
  border-radius: var(--nm-border-radius-lg);
  border: 1px solid var(--nm-color-error);
}

.neumorphism-markdown-error-title {
  display: flex;
  align-items: center;
  gap: var(--nm-spacing-xs);
  font-weight: 600;
  color: var(--nm-color-error);
  margin: 0 0 var(--nm-spacing-12);
}

.neumorphism-markdown-error-msg {
  font-family: var(--nm-font-mono);
  font-size: var(--nm-font-md);
  color: var(--nm-text-secondary);
  white-space: pre-wrap;
  word-break: break-word;
  margin: 0;
  padding: var(--nm-spacing-12);
  background: var(--nm-bg-color);
  border-radius: var(--nm-border-radius-sm);
}

/* Markdown content */
.neumorphism-markdown-content {
  line-height: 1.75;
  color: var(--nm-text-primary);
  font-size: var(--nm-font-lg);
}

/* ── Mermaid（见 ./mermaid.ts；无官方渲染器，只有占位与状态）──────────────
   成功 = 原生图（流程图是画布 `.nm-flow`，时序/甘特是图表 `.nm-seq` / `.nm-gantt`）；
   画不出来 = 等宽源码回退。**框由这里统一提供**：三张图共用同一种外框与间距，
   组件自身只负责内部布局。`> svg` 规则是宿主自定义渲染的兼容位，本库不再产出 SVG。 */
.mermaid-diagram {
  max-width: 100%;
  margin: var(--nm-spacing-md) 0;
  overflow-x: auto;
  overflow-y: hidden;
  -webkit-overflow-scrolling: touch;
}

.mermaid-diagram[data-mermaid-state='done'] {
  padding: var(--nm-spacing-md);
  border: 1px solid var(--nm-border-subtle);
  border-radius: var(--nm-border-radius-lg);
  background: var(--nm-surface-color);
}

.mermaid-diagram > svg {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
}

.mermaid-diagram > pre {
  margin: 0;
  white-space: pre;
  font-family: var(--nm-font-mono);
  font-size: var(--nm-font-sm);
  color: var(--nm-text-secondary);
}
/* ── 数学公式（KaTeX，可选依赖；见 ./math.ts） ─────────────────────────
   占位元素在 katex 加载完成前显示 TeX 原文（`.md-math-src`），加载完成后
   innerHTML 被替换成 KaTeX 输出。两条路径都必须：不撑破容器、长公式可
   横向滚动（移动端尤其重要）、颜色继承正文（暗色主题无需另配）。 */
.md-math-mount {
  max-width: 100%;
}

.md-math-mount--block {
  display: block;
  overflow-x: auto;
  overflow-y: hidden;
  padding: var(--nm-spacing-2xs) 0;
  text-align: center;
  /* 惯性滚动 + 触屏横向拖动（移动端长公式的唯一查看方式） */
  -webkit-overflow-scrolling: touch;
}

/* 降级/加载中：以等宽字体原样显示 TeX 源码 */
.md-math-src {
  font-family: var(--nm-font-mono);
  font-size: 0.92em;
  color: var(--nm-text-secondary);
  white-space: pre-wrap;
  word-break: break-word;
}

.neumorphism-markdown-content .katex {
  /* 与正文同色（KaTeX 默认继承 color，这里显式声明以防宿主覆盖） */
  color: inherit;
  font-size: 1.05em;
}

.neumorphism-markdown-content .katex-display {
  margin: var(--nm-spacing-sm) 0;
  padding: var(--nm-spacing-2xs) 0;
  overflow-x: auto;
  overflow-y: hidden;
  -webkit-overflow-scrolling: touch;
}

/* KaTeX 默认 nowrap：允许在滚动容器内横向溢出而不是撑宽正文 */
.neumorphism-markdown-content .katex-display > .katex {
  white-space: nowrap;
}

/* 渲染失败（非法 TeX）时 katex 输出的红色原文 */
.neumorphism-markdown-content .katex-error {
  font-family: var(--nm-font-mono);
  font-size: 0.92em;
  word-break: break-word;
}

.neumorphism-markdown-content h1,
.neumorphism-markdown-content h2,
.neumorphism-markdown-content h3,
.neumorphism-markdown-content h4,
.neumorphism-markdown-content h5,
.neumorphism-markdown-content h6 {
  margin-top: 36px;
  margin-bottom: var(--nm-spacing-md);
  font-weight: 600;
  color: var(--nm-text-primary);
  line-height: 1.25;
  letter-spacing: -0.3px;
  position: relative;
}

/* 标题梯度：映射到全局 heading 阶梯（文档语境降一档，h5 由 font 阶梯承接） */
.neumorphism-markdown-content h1 {
  font-size: var(--nm-heading-h2-size);
}
.neumorphism-markdown-content h2 {
  font-size: var(--nm-heading-h3-size);
}
.neumorphism-markdown-content h3 {
  font-size: var(--nm-heading-h4-size);
}
.neumorphism-markdown-content h4 {
  font-size: var(--nm-heading-h5-size);
}
.neumorphism-markdown-content h5 {
  font-size: var(--nm-font-lg);
}
.neumorphism-markdown-content h6 {
  font-size: var(--nm-font-base);
  color: var(--nm-text-secondary);
}

.heading-anchor {
  position: absolute;
  right: -22px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--nm-text-placeholder);
  text-decoration: none;
  font-size: var(--nm-font-xl);
  font-weight: 400;
  opacity: 0;
  transition:
    opacity 0.2s ease,
    color 0.2s ease;
}

@media (hover: hover) {
  .neumorphism-markdown-content h1:hover .heading-anchor,
  .neumorphism-markdown-content h2:hover .heading-anchor,
  .neumorphism-markdown-content h3:hover .heading-anchor,
  .neumorphism-markdown-content h4:hover .heading-anchor,
  .neumorphism-markdown-content h5:hover .heading-anchor,
  .neumorphism-markdown-content h6:hover .heading-anchor {
    opacity: 1;
  }
}

@media (hover: hover) {
  .heading-anchor:hover {
    color: var(--nm-primary-color);
  }
}

.neumorphism-markdown-content p {
  margin: 0 0 var(--nm-spacing-md) 0;
  color: var(--nm-text-primary);
}

.neumorphism-markdown-content a {
  color: var(--nm-primary-color);
  text-decoration: none;
  transition: opacity 0.2s ease;
}

@media (hover: hover) {
  .neumorphism-markdown-content a:hover {
    text-decoration: underline;
    opacity: 0.85;
  }
}

.neumorphism-markdown-content ul,
.neumorphism-markdown-content ol {
  margin: 0 0 var(--nm-spacing-md) 0;
  padding-left: var(--nm-spacing-lg);
  color: var(--nm-text-primary);
}

.neumorphism-markdown-content li {
  margin-bottom: var(--nm-spacing-6);
}

.neumorphism-markdown-content li::marker {
  color: var(--nm-text-placeholder);
}

.task-list-item {
  list-style: none;
  padding-left: 0;
  margin-left: var(--nm-spacing-neg-xs);
}

.task-checkbox {
  display: flex;
  align-items: center;
  gap: var(--nm-spacing-10);
  cursor: default;
}

.task-checkbox input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
}

.checkmark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: var(--nm-border-radius-sm);
  flex-shrink: 0;
  background-color: var(--nm-surface-color);
  border: 1px solid var(--nm-border-medium);
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease;
}

.task-checkbox input:checked + .checkmark {
  background-color: var(--nm-primary-color);
  border-color: var(--nm-primary-color);
}

.checkmark::after {
  content: '';
  width: 5px;
  height: 9px;
  border: solid var(--nm-text-on-primary);
  border-width: 0 2px 2px 0;
  transform: rotate(45deg) translate(-1px, -1px);
  opacity: 0;
  transition: opacity 0.2s ease;
}

.task-checkbox input:checked + .checkmark::after {
  opacity: 1;
}

.task-text {
  color: var(--nm-text-primary);
}

.task-checkbox input:checked ~ .task-text {
  text-decoration: line-through;
  color: var(--nm-text-placeholder);
}

.inline-code {
  background-color: var(--nm-surface-color);
  padding: 3px var(--nm-spacing-sm);
  border-radius: var(--nm-border-radius-sm);
  font-size: 0.88em;
  font-family: var(--nm-font-mono);
  color: var(--nm-primary-color);
  border: 1px solid var(--nm-border-subtle);
}

.neumorphism-markdown-content blockquote {
  margin: 0 0 18px 0;
  padding: var(--nm-spacing-md) 22px;
  border-left: 3px solid var(--nm-primary-color);
  background-color: var(--nm-surface-color);
  color: var(--nm-text-primary);
  border-radius: 0 var(--nm-border-radius-lg) var(--nm-border-radius-lg) 0;
}

.neumorphism-markdown-content blockquote p:last-child {
  margin-bottom: 0;
}

.neumorphism-markdown-content table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  margin: 0 0 18px 0;
  border-radius: var(--nm-border-radius-lg);
  overflow: hidden;
  background-color: var(--nm-surface-color);
  border: 1px solid var(--nm-border-subtle);
}

.neumorphism-markdown-content th,
.neumorphism-markdown-content td {
  padding: var(--nm-spacing-12) var(--nm-spacing-md);
  border-bottom: 1px solid var(--nm-border-subtle);
  text-align: left;
}

.neumorphism-markdown-content th {
  background-color: var(--nm-bg-color);
  font-weight: 600;
  color: var(--nm-text-primary);
  font-size: var(--nm-font-sm);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.neumorphism-markdown-content td {
  color: var(--nm-text-primary);
  font-size: var(--nm-font-base);
}

.neumorphism-markdown-content tr:last-child td {
  border-bottom: none;
}

.neumorphism-markdown-content tr:nth-child(even) td {
  background-color: color-mix(in srgb, var(--nm-text-placeholder) 4%, transparent);
}

.neumorphism-markdown-content img {
  max-width: 100%;
  height: auto;
  border-radius: var(--nm-border-radius-lg);
}

.neumorphism-markdown-content hr {
  border: none;
  border-top: 1px solid var(--nm-border-subtle);
  margin: var(--nm-spacing-xl) 0;
}

.neumorphism-markdown-content strong {
  color: var(--nm-text-primary);
  font-weight: 600;
}

.neumorphism-markdown-content del,
.neumorphism-markdown-content s {
  color: var(--nm-text-placeholder);
  text-decoration-color: var(--nm-text-secondary);
}

/* ==========================================
   Focus-visible for accessibility
   ========================================== */
.neumorphism-markdown-content a:focus-visible,
.heading-anchor:focus-visible,
.neumorphism-toc-mobile-btn:focus-visible,
.neumorphism-toc-mobile-close:focus-visible {
  outline: 2px solid var(--nm-primary-color);
  outline-offset: 2px;
  border-radius: var(--nm-border-radius-sm);
}

.neumorphism-markdown-content a:focus-visible {
  border-radius: 2px;
}

/* ==========================================
   Mobile TOC
   ========================================== */
.neumorphism-toc-mobile-btn {
  display: none;
  align-items: center;
  justify-content: center;
  color: var(--nm-text-secondary);
  position: fixed;
  right: 20px;
  bottom: 20px;
  /* 归位全局 z 体系：内容浮层档（dropdown=100），按钮浮于遮罩之上 */
  z-index: calc(var(--nm-z-dropdown) + 1);
  width: 48px;
  height: 48px;
  border-radius: 50%;
  border: none;
  font-size: var(--nm-font-2xl);
  cursor: pointer;
  background-color: var(--nm-surface-color);
  box-shadow:
    6px 6px 12px var(--nm-shadow-dark),
    -6px -6px 12px var(--nm-shadow-light);
  transition:
    transform 0.2s ease,
    box-shadow 0.2s ease;
}

@media (hover: hover) {
  .neumorphism-toc-mobile-btn:hover {
    transform: scale(1.05);
  }
}

.neumorphism-toc-mobile-btn.active {
  background-color: var(--nm-primary-color);
  color: var(--nm-surface-color);
}

.neumorphism-toc-mobile-overlay {
  display: none;
  position: fixed;
  inset: 0;
  z-index: var(--nm-z-dropdown);
  background-color: var(--nm-mask-bg);
  backdrop-filter: blur(2px);
  -webkit-backdrop-filter: blur(2px);
}

.neumorphism-toc-mobile-panel {
  position: absolute;
  right: 16px;
  bottom: 80px;
  width: 280px;
  max-height: 60vh;
  overflow-y: auto;
  background-color: var(--nm-surface-raised);
}

.neumorphism-toc-mobile-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--nm-spacing-12) var(--nm-spacing-md);
  border-bottom: 1px solid var(--nm-border-subtle);
}

.neumorphism-toc-mobile-title {
  display: flex;
  align-items: center;
  gap: var(--nm-spacing-xs);
  font-size: var(--nm-font-sm);
  font-weight: 700;
  color: var(--nm-text-placeholder);
  text-transform: uppercase;
  letter-spacing: 1px;
}

.neumorphism-toc-mobile-close {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: none;
  background-color: var(--nm-surface-color);
  color: var(--nm-text-secondary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    color 0.2s ease,
    background-color 0.2s ease;
}

@media (hover: hover) {
  .neumorphism-toc-mobile-close:hover {
    color: var(--nm-primary-color);
  }
}

/* ==========================================
   TOC Drawer transition
   ========================================== */
.neumorphism-toc-drawer-enter-active,
.neumorphism-toc-drawer-leave-active {
  transition: opacity 0.2s ease;
}

.neumorphism-toc-drawer-enter-from,
.neumorphism-toc-drawer-leave-to {
  opacity: 0;
}

/* ==========================================
   Table horizontal scroll on mobile
   ========================================== */
.neumorphism-markdown-content table {
  display: block;
  overflow-x: auto;
  white-space: nowrap;
}

.neumorphism-markdown-content th,
.neumorphism-markdown-content td {
  white-space: normal;
}

/* ==========================================
   Responsive
   ========================================== */
/* 断点取系统集 xl=1200（与 DocTocNav 的侧 TOC 收起配对） */
@media (max-width: 1200px) {
  .neumorphism-toc-mobile-btn {
    display: flex;
  }

  .neumorphism-toc-mobile-overlay {
    display: block;
  }
}

/* ==========================================
   Print stylesheet
   ========================================== */
@media print {
  .neumorphism-toc,
  .neumorphism-toc-mobile-btn,
  .neumorphism-toc-mobile-overlay,
  .nm-code-block__header .nm-code-block__copy,
  .heading-anchor {
    display: none !important;
  }

  .nm-code-block {
    break-inside: avoid;
    border: 1px solid #ccc;
  }

  .neumorphism-markdown {
    display: block;
  }

  .neumorphism-markdown-body {
    max-width: none;
  }

  .neumorphism-markdown-content {
    font-size: var(--nm-font-md);
    line-height: 1.6;
    color: #000;
  }

  .neumorphism-markdown-content a {
    color: #000;
    text-decoration: underline;
  }

  .neumorphism-markdown-content pre,
  .neumorphism-markdown-content code {
    background: #f5f5f5;
    border: 1px solid #ddd;
  }

  .neumorphism-markdown-content table {
    border: 1px solid #ddd;
  }

  .neumorphism-markdown-content th,
  .neumorphism-markdown-content td {
    border-bottom: 1px solid #ddd;
  }
}

/* ==========================================
   prefers-reduced-motion
   ========================================== */
@media (prefers-reduced-motion: reduce) {
  .heading-anchor,
  .checkmark,
  .neumorphism-toc-mobile-btn,
  .neumorphism-toc-drawer-enter-active,
  .neumorphism-toc-drawer-leave-active {
    transition: none !important;
  }

  .neumorphism-toc-drawer-enter-from,
  .neumorphism-toc-drawer-leave-to {
    opacity: 1;
  }
}
</style>
