/**
 * 正文链接的分类与判据（`MarkdownRenderer` 的渲染与点击拦截共用）。
 *
 * 单独成文件而不是写在 `.vue` 里：`<script setup>` 不允许 ES 模块导出，
 * 而这两个判据既被组件用，也要作为公共工具给集成方（判断"这个 href 归我处理
 * 还是浏览器处理"）。放在这里，组件与消费方读的是同一份规则。
 */

/**
 * 正文链接的语义分类。
 *
 * 为什么要给 class：此前正文链接只有 `.neumorphism-markdown-content a` 一条钩子，
 * 集成方想把某一类链接（比如指向文档图某个节点的内部链接）画成按钮，只能用双属性
 * 选择器把特异性抬到 `0,2,1` 才压得过底层 —— 而集成方的样式往往是运行期插进
 * `<head>` 的，谁赢取决于插入顺序。给出稳定 class 后不必再靠优先级打架。
 */
export type MarkdownLinkKind = 'external' | 'anchor' | 'doc' | 'other'

/**
 * 是否属于"文档内链接"（点了应该由宿主导航，而不是浏览器跳走）。
 *
 * 渲染（挂 `--doc` class）与点击拦截必须用**同一个判据**，否则会出现
 * "标成文档链接却不拦"或"拦了却没标"的错位。
 *
 * 协议相对地址（`//example.com`）不算：它指向的是外部站点。
 */
export function isDocLinkHref(href: string): boolean {
  if (!href) return false
  if (href.startsWith('//')) return false
  return href.startsWith('/') || href.startsWith('.') || href.endsWith('.md')
}

/** 按 href 归类，决定 `<a>` 上的 class 与外链行为。 */
export function classifyMarkdownLink(href: string): MarkdownLinkKind {
  if (href.startsWith('#')) return 'anchor'
  if (isDocLinkHref(href)) return 'doc'
  // http(s) 与协议相对；其余 `scheme:`（mailto / tel / data …）不当作可导航外链
  if (/^https?:/i.test(href) || href.startsWith('//')) return 'external'
  return 'other'
}
