---
prodoc: true
id: comp-code-block
title: 'NeumorphismCodeBlock（代码块）'
x: 2101
y: 2160
group: 使用
---

# NeumorphismCodeBlock

> 代码块——语言标签 + 行数 + 行号 + 一键复制，内置零依赖的 `highlightCode` 正则高亮（注释风格按语言族分发）。`MarkdownRenderer` 的 fenced 代码块即由它挂载渲染；任意要展示一段带语法着色源码的场景都可直接用它。2026-12 由 doc 模块的 `DocCodeBlock` 晋升为通用基础组件并改名。源码：`src/components/NeumorphismCodeBlock/`。

```vue
<NeumorphismCodeBlock :code="source" lang="ts" />
```

---

## 可配置项

### Props

| 名称              | 类型      | 默认值   | 说明                                                                                       |
| ----------------- | --------- | -------- | ------------------------------------------------------------------------------------------ |
| `code`            | `string`  | **必填** | 源代码原文                                                                                 |
| `lang`            | `string`  | `'text'` | 语言标记（fence 标识，如 `ts` / `bash` / `json`）；`text` / `plain` 只做 HTML 转义、不着色 |
| `showLineNumbers` | `boolean` | `true`   | 是否显示行号列                                                                             |

### Events / Slots

无——纯展示组件，无自定义事件与插槽。

---

## 效果与机制

- **高亮**：`highlightCode(code, lang)` 两遍式——先把字符串 / 注释换成占位符（其中不再参与词法高亮），再对剩余裸文本做关键字 / 函数 / 数字 / 类型着色，最后还原为 `token-*` span；输入先经 `escapeHtml` 转义，再交给 `v-html`
- **注释风格按语言族分发**：C 系 `//` `/* */`（默认）、`#` 系（bash / python / yaml / toml / ruby…）、SQL `--`（sql / lua）；`html` / `xml` / `vue` 无行注释
- **行号与代码是两列独立容器**：正文横向滚动时行号列不动（`flex-shrink: 0`）；行号列 `user-select: none` + `aria-hidden`
- **一键复制**：`useClipboard` 驱动，1.5s 后复位；成功态背景变 `--nm-primary-color`、文字变 `--nm-text-on-primary`
- **配色 token**：`--nm-code-comment / string / keyword / function / number / type / operator / punctuation`（亮 / 暗两套）
- **状态**：`prefers-reduced-motion` 时复制按钮的过渡移除
- **高亮器可单独复用**：`highlightCode` 从 `@echolab-auto/ui-frame/components/NeumorphismCodeBlock` 导出（`@echolab-auto/ui-frame/doc` 也仍转出）——自定义外壳、不需要本组件样式时可以只要它

---

## 用法

```vue
<!-- 带行号（默认） -->
<NeumorphismCodeBlock :code="snippet" lang="ts" />

<!-- 关掉行号 -->
<NeumorphismCodeBlock :code="shell" lang="bash" :show-line-numbers="false" />
```

`MarkdownRenderer` 里的 fenced 代码块渲染成同一个组件：

````md
```ts
const a = 1
```
````

---

## 深入

- [组件总览](../components.md) — 返回全组件分类目录
- [API 参考](../api.md) — 完整 Props/Slots 签名
- [Doc 文档渲染](./doc.md) — MarkdownRenderer 里的代码块
