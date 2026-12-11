---
prodoc: true
id: known-issues
title: '已知问题与改进建议'
x: 40
y: 2200
group: 开发
---

# 已知问题与改进建议

> **定位**：集成方在真实产品里踩到、但**不适合就地改**的问题——要么改动跨了库与产品的边界，
> 要么需要 API 层面的决策。每条都写清：现象、根因（带文件行号）、临时绕法、建议的修法。
> 读者：ui-frame 维护者与集成方。不是 bug 列表——修掉的不进这里。

这批来自 EchoAgent Panel 的 ProDoc 文档画布集成（2026-12）。四条里有三条的共同点是
**失败是静默的**：高度算错不报错、滚动容器找不到不报错、图标重复不报错。只有肉眼看得出
来，所以写下来。

---

## 一、`DocTocNav` 用视口高度给自己设上限

**现象**：目录侧栏（`DocTocNav`）比它所在的滚动区还高，`position: sticky` 一旦越过滚动区
高度就贴不住，底部被祖先的 `overflow: hidden` 裁掉。用户看到的是"目录卡缺了一截"，而且
会误以为是滚动 bug。

**根因**：`src/composites/doc/DocTocNav.vue:220`

```css
.neumorphism-toc {
  position: sticky;
  top: 20px;
  max-height: calc(100vh - 100px); /* ← 按视口算 */
}
```

`100vh` 对"独立页面里的阅读器"是对的。但一旦嵌进别人的壳，可用高度由父容器决定，与视口
无关：宿主可能只有 600px 高、视口 900px，目录上限却是 800px。

**临时绕法**（集成方在做的事，写进自己的补丁）：

```css
.pd-doc-view {
  container-type: size;
}
.pd-doc-view .neumorphism-toc {
  max-height: calc(100cqh - 40px);
}
```

**建议**：默认值改成 `100%` 或容器查询单位。若担心兼容，退一步也可以提供
`maxHeight?: string` prop，让宿主自己给——总比让每个集成方都写一遍补丁强。

---

## 二、scroll-spy 只认 `.nm-layout__content`，找不到就静默放弃

**现象**：文档正文右侧的目录**当前章节高亮从来不动**。不报错、不警告，只是永远不高亮。

**根因**：`src/composites/doc/useScrollSpy.ts:64`

```ts
return el.closest('.nm-layout__content') as HTMLElement | null
```

这是 `resolveScrollContainer()` 的兜底分支。它的两个调用点都在拿到 `null` 时**直接
return**（`:90`、`:155`）：

```ts
const main = resolveScrollContainer()
if (!main) return // ← 静默退出
```

不在 `.nm-layout` 结构里的宿主（自己管滚动的容器，比如面板主区视图）永远走这条路。

`MarkdownRendererProps` 其实有 `scrollContainer`（`MarkdownRenderer.vue:43`），但
`DocGraphViewer` 没有这个 prop，传不进去——所以在"用了 DocGraphViewer"这个最常见的场景
里，这个开关等于不存在。

**建议**，按优先级：

1. 兜底改成"向上找最近的 `overflow: auto | scroll` 祖先"。这比写死一个 class 稳得多，
   也能一次覆盖绝大多数自管滚动的宿主；
2. `DocGraphViewer` 把 `scrollContainer` 透传给 `MarkdownRenderer`（现在它有 9 个 prop，
   没有一个能表达"正文会滚在哪"）；
3. 找不到容器时**至少 console.warn 一次**。"什么都没发生"是最难查的那种失败。

---

## 三、Markdown 里的链接没有渲染出口

**现象**：想把正文里某一类链接（比如指向文档图某个节点的内部链接）渲染成按钮，只能：

```css
.msg-item a[href^='#prodoc/'][href$='.md'] {
  /* 自己画一个按钮 */
}
```

用双属性选择器把特异性抬到 `0,2,1` 才压得过 `.neumorphism-markdown-content a`
（`0,1,1`，hover `0,2,1`）。单写前缀选择器与底层同分，谁赢取决于样式表加载顺序——而集成方
的 style 往往是运行期插进 `<head>` 的，顺序靠不住。

**根因**：`MarkdownRendererProps`（`MarkdownRenderer.vue:36-46`）只有五个 prop：
`content` / `className` / `showToc` / `scrollContainer` / `flowEditable`。没有任何
"链接怎么呈现"的钩子。

**建议**：

- 最小改动：给渲染出的 `<a>` 自动加语义 class（`href` 是外链 / 相对路径 / 锚点各一个），
  集成方就有了稳定的选择器，不必靠优先级打架；
- 更彻底：`linkClass?: (href: string) => string | null`，让宿主决定。

顺带提一句：现在**外链没有任何拦截**，点了整页导航离开（SPA 会跟着丢掉 WebSocket 连接）。
`target` 在 DOMPurify 白名单里是允许的，但渲染器没有加。

---

## 四、`tone` 与产品侧同义不同词，导致整套重写

**现象**：集成方为了加两个产品语义，不得不把整套色调映射复制一份。

| ui-frame `NeumorphismIconTone`  | 产品侧 `PanelIconTone`   | 关系           |
| ------------------------------- | ------------------------ | -------------- |
| `inherit` / `accent` / `muted`  | 同名                     | 重合           |
| `success` / `warning` / `error` | `ok` / `warn` / `err`    | **同义不同词** |
| `info`                          | —                        | 产品侧没有     |
| —                               | `reasoning` / `subagent` | 产品私有语义   |

结果是产品侧的 `PanelIcon.vue` **从不把 `tone` 传给 `NeumorphismIcon`**，而是自己定义
8 条 `.panel-icon--*` 颜色规则——等于把 ui-frame 的五条颜色映射又写了一遍，还多写了两条
同义的。

**建议**：

- 接受别名（`ok` = `success`、`warn` = `warning`、`err` = `error`）。这是**加**不是**改**，
  对现有调用方零影响；
- 或者反过来：把产品私有的两个语义提到库里的通用档（`reasoning` 其实很通用——
  "推理中"是任何 agent 界面都要的视觉语义），那样产品侧就只剩一层薄封装。

原则值得写进规范，不只是修这一处：**同义词不该有两个名字**。谁先出现就用谁的，
后来者接受别名——否则每个集成方都要在边界上翻译一次。

---

## 五、图标只支持 `path`，不支持 `circle` / `rect`

**现象**：给注册表加一个"四宫格"语义时，`IconDefinition.paths` 只收 `d` 字符串，于是原本
四个 `<rect rx="1.5">` 要手写成 path：

```ts
{
  d: 'M4.5 3h4A1.5 1.5 0 0 1 10 4.5v4A1.5 1.5 0 0 1 8.5 10h-4A1.5 1.5 0 0 1 3 8.5v-4…'
}
```

**为什么值得改**：path 理论上能表达一切，所以这不是能力缺失。问题是**从设计稿复制过来要
手工转换**，而手写圆弧极易算错——`rx` 偏移、扫掠方向、大弧标志位任一写错，图形就是错的，
而 `check:icons` 只校验 path 语法合法，验不出形状对不对。

**建议**：`paths` 的元素扩展成 `string | { path?: string; circle?: …; rect?: …; part?: string }`。
内部仍可归一成 path 渲染（或直接渲染对应元素���，成本不高，收益是"从 SVG 直接粘贴"。

---

## 六、`check:icons` 曾经有两条与代码不符的说法（已修）

留在这里是因为它值得当作教训，不是因为还没修。

- 注释写着「豁免 `src/composites/doc/**`」，但 `SKIP_DIRS` 里只有 `src/locales`——
  **那条豁免从来没实现过**。而且早就没东西可豁免了：`DocTreeIcon.vue` 2026-10 起就改成了
  「文档域语义 → 注册表语义」的映射表，0 条 path。
- 规范里写「79 个语义名」，实际 92。

**教训**：过期注释比没有注释更贵——它让下一个读它的人以为那里有存量要迁。数字同理：写进
文档的那一刻就开始漂，与其写死不如让脚本报。
