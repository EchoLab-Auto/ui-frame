/**
 * 「点外面关闭」的豁免标记。
 *
 * 有些浮在页面上的东西**不是外面**：截图悬浮球、开发辅助工具条、全局通知条……
 * 用户先展开一个下拉（Select / Popover / Menu / Tooltip / AutoComplete），再去点
 * 悬浮球截图——"点外面就关"的监听会把刚展开的下拉收掉，截图里也就没有它了。
 *
 * 约定：把 {@link OUTSIDE_CLICK_IGNORE_ATTR} 加在这些元素的根上（它的子树都算
 * 「里面」），各浮层的外点判定先过一遍 {@link isOutsideClickIgnored}。
 */

/** 豁免属性名：带它的元素及其子树里的点击不算「点了外面」。 */
export const OUTSIDE_CLICK_IGNORE_ATTR = 'data-nm-outside-click-ignore'

/**
 * 事件目标是否落在「外点豁免」子树里（见 {@link OUTSIDE_CLICK_IGNORE_ATTR}）。
 *
 * 目标可能是文本节点 / Document / Window：非 Element 时用 `parentElement` 往上找；
 * 找不到（null）就当不是豁免——保持"点了外面就关"的默认语义。
 */
export function isOutsideClickIgnored(target: EventTarget | null | undefined): boolean {
  if (target == null) return false
  const el =
    typeof Element !== 'undefined' && target instanceof Element
      ? target
      : ((target as Node).parentElement ?? null)
  return el?.closest?.(`[${OUTSIDE_CLICK_IGNORE_ATTR}]`) != null
}

/**
 * 事件是不是发生在豁免区里——用 `composedPath()` 而不是只看 `event.target`。
 *
 * 为什么不能只看 target：监听挂在 document **冒泡**阶段时，目标元素的 click 处理
 * 函数可能已经把这块 DOM 摘掉了（如悬浮球菜单 `closeMenu()` 后 Vue 刷掉 v-if），
 * 元素一旦脱离文档，`closest()` 就爬不到祖先。`composedPath()` 是派发时就定格的
 * 路径，不受后来的 DOM 变动影响。
 */
export function isOutsideClickIgnoredEvent(event: Event): boolean {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : []
  for (const node of path) {
    if (
      typeof Element !== 'undefined' &&
      node instanceof Element &&
      node.hasAttribute(OUTSIDE_CLICK_IGNORE_ATTR)
    ) {
      return true
    }
  }
  return isOutsideClickIgnored(event.target)
}
