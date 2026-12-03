---
'@echolab-auto/ui-frame': patch
---

修复 `NeumorphismButton` 圆形钮（`shape="circle"`）在数字 `size` 下不保持正方：宽度恒为档位 token `--nm-button-min-height`（44px），而高度被 `.nm-button--sized` 的 `min-height` 抬到 `size`，于是 `:size="120"` 渲染成 44×120 的纵向胶囊、`:size="26"` 又被撑成 44×44，`size` 形同失效。

圆形钮与方形钮现在共用一份边长定义（SCSS mixin `nm-icon-button-side`，宽高同读 `--nm-button-sz-height`，fallback 到 `md` 锚点），两者只差圆角；`padding: 0` 与触屏 ≥44×44 兜底一并保留。方形钮自 2026-11 起已是该行为，圆形钮当时漏改,本次补齐并加样式源码守卫，防止两者再次分化。

浏览器的真实几何：circle 在 size 26 / 44 / 80 / 120 下量得 26×26 / 44×44 / 80×80 / 120×120，square 与 rounded 的行为不变。

另修 `NeumorphismGlobalConfig.button` 的类型缺项：`shape` 少了 `square`、`variant` 少了 `ghost`。两者都已发布（2026-11），运行时也认得（`resolvedShape` / `resolvedVariant` 会直接拼成类名），但全局配置写这两个值会被类型挡下；`useConfig.test.ts` 新增源码比对守卫，配置段与组件类型逐项不等即红，防第三次分化。
