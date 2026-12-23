---
'@echolab-auto/ui-frame': minor
---

`DocCodeBlock` 从 doc 模块的元组件晋升为主库通用基础组件，改名 **`NeumorphismCodeBlock`**（数据展示类）：

- 新位置 `src/components/NeumorphismCodeBlock/`，从主入口导出并进 `app.use(NeumorphismUI)` 的 `NAME_TO_COMPONENT` 全局注册；`NeumorphismCodeBlockProps` 同名导出。
- 类名改为 `nm-code-block` 系列（`__header` / `__lang` / `__lines` / `__copy` / `__body` / `__line-numbers` / `__line-num`，成功态 `__copy--copied`）；token 配色改用 `:deep(.token-*)`，不再全局泄露 `token-*` 类。
- 高亮器 `highlightCode` 随组件迁到 `src/components/NeumorphismCodeBlock/highlight.ts`（从组件入口导出）；`@echolab-auto/ui-frame/doc` 仍转出它，既有导入不受影响。
- `MarkdownRenderer` 改为挂载 `NeumorphismCodeBlock`；doc 子路径不再导出 `DocCodeBlock` / `DocCodeBlockProps`，`componentCategories.meta` 移除 `DocCodeBlock`。
- 示例站 `DocCodeBlockDemo` → `CodeBlockDemo`，从「文档元组件」分组移入「数据展示」分组。
- 文档：新增 `document/user/components/code-block.md`；components.md / api.md / doc.md / interaction.md / README / agent-guide 同步（顺带把过时的「64 个组件」更正为 67 个）。
