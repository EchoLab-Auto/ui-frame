/**
 * 图标模块入口（子路径 `@echolab-auto/ui-frame/icons`）。
 *
 * 只导出注册表与常量，**不含** Vue 组件——消费方若要渲染成 SVG，用
 * `NeumorphismIcon`（从主入口或 `components/NeumorphismIcon` 取），
 * 或按几何自己渲染：`paths` 的每项可能是 `d` 字符串、`{ d }`、
 * `{ rect }` / `{ circle }`（见 `IconPath`），三种元素混排。
 */
export {
  ICON_REGISTRY,
  ICON_NAMES,
  ICON_SIZE_PX,
  ICON_SIZE_ALLOWED,
  ICON_STROKE_ALLOWED,
  defaultStrokeWidth,
} from './registry'
export type {
  IconDefinition,
  IconName,
  IconSize,
  IconPath,
  IconPathPath,
  IconPathRect,
  IconPathCircle,
  IconRectGeometry,
  IconCircleGeometry,
} from './registry'
