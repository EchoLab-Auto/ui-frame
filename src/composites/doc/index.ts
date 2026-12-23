/**
 * @echolab-auto/ui-frame/doc — 文档渲染模块（组合组件模块）
 *
 * 提供 Markdown 渲染、文档查看器和编辑器组件，
 * 以及文档解析和树形结构工具。
 *
 * 模块内部分两层（分类定义见 document/user/components.md「组件分层」）：
 * - **组合组件**：DocViewer / DocEditor / MarkdownRenderer / MarkdownEditor /
 *   DocFlowCanvas —— 由主库基础组件拼装，消费 ProDocNode / ProDocFlowGraph
 *   数据契约，纯渲染层（不持业务状态、不发网络请求）
 * - **元组件**：DocTocNav / TocNodeItem —— 纯 UI 原语，
 *   零领域类型，性质上属于基础组件，可脱离本模块自由组装
 *   （代码块 DocCodeBlock 已晋升为通用基础组件 `NeumorphismCodeBlock`，见主库）
 *
 * @example
 * ```ts
 * import { DocViewer, MarkdownRenderer, DocEditor, MarkdownEditor } from '@echolab-auto/ui-frame/doc'
 * import type { ProDocNode, DocTree, DocViewerProps, MarkdownRendererProps } from '@echolab-auto/ui-frame/doc'
 * ```
 */

/**
 * 组件分类元数据：composite 为组合组件（数据契约驱动），
 * meta 为元组件（纯 UI 原语，归基础组件层）。
 */
export const componentCategories = {
  composite: ['DocViewer', 'DocEditor', 'MarkdownRenderer', 'MarkdownEditor', 'DocFlowCanvas'],
  meta: ['DocTocNav', 'TocNodeItem', 'DocTreeIcon'],
} as const

// === 组合组件（数据契约驱动，现成可用） ===

/** @category 组合组件 */
export { default as DocViewer } from './DocViewer.vue'
export type { DocViewerProps } from './DocViewer.vue'

/** @category 组合组件 */
export { default as MarkdownRenderer } from './MarkdownRenderer.vue'
export type { MarkdownRendererProps } from './MarkdownRenderer.vue'
export { classifyMarkdownLink, isDocLinkHref } from './markdown-link'
export type { MarkdownLinkKind } from './markdown-link'

/** @category 组合组件 */
export { default as DocEditor } from './DocEditor.vue'
export type { DocEditorProps } from './DocEditor.vue'

/** @category 组合组件 */
export { default as MarkdownEditor } from './MarkdownEditor.vue'
export type { MarkdownEditorProps } from './MarkdownEditor.vue'

/** @category 组合组件 */
export { default as DocFlowCanvas } from './DocFlowCanvas.vue'
export type { DocFlowCanvasProps } from './DocFlowCanvas.vue'

// === 元组件（纯 UI 原语，归基础组件层） ===

/** @category 元组件 */
export { default as DocTocNav } from './DocTocNav.vue'
export type { DocTocNavProps } from './DocTocNav.vue'

/** @category 元组件 */
export { default as TocNodeItem } from './TocNodeItem.vue'
export { default as DocTreeIcon } from './DocTreeIcon.vue'
export type { DocTreeIconProps } from './DocTreeIcon.vue'

// === Headless 元逻辑 ===
export { useMarkdownToc } from './useMarkdownToc'
export type { TocItem, TocNode, UseMarkdownTocReturn } from './useMarkdownToc'

export { useScrollSpy, getScrollBehavior } from './useScrollSpy'
export type { UseScrollSpyOptions, UseScrollSpyReturn } from './useScrollSpy'

// 代码高亮器随 NeumorphismCodeBlock 迁到主库（src/components/NeumorphismCodeBlock）；
// doc 子路径继续转出，既有 `import { highlightCode } from '…/doc'` 不受影响。
export { highlightCode } from '@/components/NeumorphismCodeBlock/highlight'

// === 数学公式（KaTeX，可选依赖；占位 → 挂载后延迟渲染） ===
export {
  mathExtensions,
  renderMath,
  stripMathDelimiters,
  matchBlockDollar,
  matchBlockBracket,
  matchInlineDollar,
  matchInlineDoubleDollar,
  matchInlineBracket,
  matchInlineParen,
  MATH_MOUNT_CLASS,
  MATH_SOURCE_CLASS,
  MATH_STATE_ATTR,
} from './math'

// === 核心类型 ===
export type { ProDocNode, DocTree, ProDocOptions } from './types.js'
export type {
  ProDocFlowDirection,
  ProDocFlowNodeShape,
  ProDocFlowNode,
  ProDocFlowEdge,
  ProDocFlowError,
  ProDocFlowGraph,
} from './types.js'

// === 解析器 ===
export { parseFrontmatter, pathToId, extractTitle, createNode, buildDocTree } from './parser.js'

// === 流程图（prodoc-flow） ===
export { parseProDocFlow, extractFlowBlocks, writeFlowNodePosition } from './flow-parser.js'
export { default as DocSequenceChart } from './DocSequenceChart.vue'
export type { DocSequenceChartProps } from './DocSequenceChart.vue'
export { default as DocGanttChart } from './DocGanttChart.vue'
export type { DocGanttChartProps } from './DocGanttChart.vue'
export { useContainerWidth } from './useContainerWidth.js'
export type { ContainerWidth, UseContainerWidthOptions } from './useContainerWidth.js'
export { isMermaidFlowchart, parseMermaidFlow } from './mermaid-flow.js'
export { isMermaidSequence, parseMermaidSequence } from './mermaid-sequence.js'
export type {
  SequenceActor,
  SequenceArrowKind,
  SequenceGraph,
  SequenceItem,
  SequenceMessage,
  SequenceNote,
} from './mermaid-sequence.js'
export { formatGanttTick, isMermaidGantt, parseMermaidGantt } from './mermaid-gantt.js'
export type { GanttGraph, GanttSection, GanttTask, GanttTaskStatus } from './mermaid-gantt.js'
export { parseMermaidDiagram } from './mermaid-diagram.js'
export type { MermaidDiagram, MermaidDiagramResult } from './mermaid-diagram.js'
export { layoutProDocFlow } from './flow-layout.js'
export type { FlowLayoutNode, FlowLayoutEdge, FlowLayoutResult } from './flow-layout.js'
export { resolveCanvasGraph, buildHierarchyGraph } from './flow-graph.js'

// === 文档树工具 ===
export { createDocTree, flattenDocTree, getAncestors } from './doc-tree.js'

// === 树节点转换 ===
export { getNodeIcon, nodeToTreeData } from './tree-utils.js'
export type { DocTreeNode } from './tree-utils.js'

// === 共享布局逻辑 ===
export { useDocLayout } from './useDocLayout'
export type { UseDocLayoutOptions, UseDocLayoutReturn } from './useDocLayout'
