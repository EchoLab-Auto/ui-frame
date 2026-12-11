---
prodoc: true
id: comp-doc
title: 'Doc 文档组件'
x: 1709
y: 1693
group: 使用
---

# Doc 文档组件

> 文档渲染模块——库内**组合组件**的典型代表：由主库基础组件（Layout / Tree / Card / Button / Input / Tag / Canvas 等）与 headless composable 拼装而成，消费 `ProDocNode` 文档树数据契约，交付「文档站点 / 知识库」的完整场景。经子路径 `@echolab-auto/ui-frame/doc` 引入。源码：`src/composites/doc/`。

```ts
import { DocViewer, MarkdownRenderer } from '@echolab-auto/ui-frame/doc'
import type { ProDocNode } from '@echolab-auto/ui-frame/doc'
```

> **依赖**：Markdown 渲染基于 `marked`；XSS 净化可选动态加载 `dompurify`（可选 peer 依赖，未安装时跳过净化）。

---

## 组件分层

模块内部的组件分两层（两类划分见 [组件总览](../components.md#组件分类基础组件与组合组件)）：组合组件消费数据契约、现成可用；元组件是纯 UI 原语，性质上属于基础组件，可脱离本模块自由组装：

```
组合组件（数据驱动，现成可用）
├─ DocViewer          文档查看器：树导航 + 搜索 + Markdown 正文 + 流程画布视图
├─ DocEditor          文档编辑器：DocViewer 骨架 + Markdown 编辑 + 保存事件
├─ MarkdownRenderer   Markdown 渲染器：TOC scroll-spy + 代码高亮 + 内嵌流程图
├─ MarkdownEditor     Markdown 编辑器：工具栏 + 编辑/预览/分栏 + 自动保存
└─ DocFlowCanvas      prodoc-flow 流程图画布：布局渲染 + 节点拖拽

元组件（纯 UI 原语，自由组装）
├─ DocCodeBlock       代码块卡片：高亮 + 行号 + 复制
├─ DocTocNav          目录导航面板：层级折叠 + 激活高亮
└─ TocNodeItem        目录树单项（DocTocNav 的递归子件）

Headless 逻辑（无 UI）
└─ useMarkdownToc / useScrollSpy / useDocLayout
   parser / doc-tree / tree-utils / flow-parser / flow-layout / flow-graph / highlight
```

| 组合组件           | 由哪些基础组件拼成                                                                                                        | 数据契约            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| `DocViewer`        | Layout + Tree + Input（搜索）+ ThemeToggle + Button + Tag + Container + Card + Divider + MarkdownRenderer + DocFlowCanvas | `ProDocNode` 文档树 |
| `DocEditor`        | 同 DocViewer 骨架，正文区换为 MarkdownEditor                                                                              | `ProDocNode` 文档树 |
| `MarkdownRenderer` | Card + DocCodeBlock + DocTocNav + DocFlowCanvas（prodoc-flow 块）                                                         | Markdown 字符串     |
| `MarkdownEditor`   | Tabs + Button（工具栏）+ Textarea + MarkdownRenderer（预览）                                                              | Markdown 字符串     |
| `DocFlowCanvas`    | Canvas（缩放/平移）+ SVG 节点与连线                                                                                       | `ProDocFlowGraph`   |

**共同约定**：纯渲染层——不持业务状态、不发网络请求；文档选中、保存、节点移动等意图全部经事件上交宿主（`docLink` / `save` / `nodeMove` / `flowNodeMove`），由宿主持久化。

---

## DocViewer 文档查看器

完整的文档浏览体验：侧边栏文档树（可搜索、可折叠）、Markdown 正文渲染、文档内链接跳转、亮/暗主题切换。

| Props             | 类型                    | 默认值 | 说明                                                             |
| ----------------- | ----------------------- | ------ | ---------------------------------------------------------------- |
| `root`            | `ProDocNode`            | —      | 文档树根节点（必需）                                             |
| `initialPath`     | `string`                | —      | 初始选中的文档路径                                               |
| `className`       | `string`                | `''`   | 自定义样式类名                                                   |
| `scrollContainer` | `HTMLElement \| string` | —      | 正文滚动容器。宿主自管滚动时必须传，否则目录高亮跟不上（见下文） |
| `tocMaxHeight`    | `string`                | `''`   | 目录侧栏高度上限。缺省跟随最近的尺寸容器                         |

| Events    | 参数           | 说明                                 |
| --------- | -------------- | ------------------------------------ |
| `docLink` | `path: string` | 文档内链接点击（宿主可做路由同步等） |

**亮点**：

- **双视图**：📄 文档 / 🗺 画布切换。画布视图把当前文档的 prodoc-flow 流程图（无流程时回退为子文档层级地图）渲染为可交互节点图，点击节点逐级钻取（抽象 → 具体），无子内容的终点自动落回正文视图
- 树导航由 headless `useDocLayout` 驱动（DocViewer / DocEditor 共享），支持搜索过滤
- 正文 `docLink` 链接在树 key 上做多级归一匹配，命中后选中对应节点

```vue
<script setup lang="ts">
import { DocViewer, buildDocTree } from '@echolab-auto/ui-frame/doc'

// buildDocTree 接收「路径 → Markdown 原文」表，返回虚拟根节点
const root = buildDocTree({
  'guide.md': '# 指南\n\n欢迎使用……',
  'api.md': '# API\n\n……',
})
</script>

<template>
  <DocViewer :root="root" initial-path="guide.md" @doc-link="p => console.log(p)" />
</template>
```

---

## DocEditor 文档编辑器

在 DocViewer 同款骨架上把正文区换成 MarkdownEditor，增加保存能力。

| Props / Events | 说明                                                             |
| -------------- | ---------------------------------------------------------------- |
| Props          | 同 DocViewer（`root` / `initialPath` / `className`）             |
| `save`         | `(path: string, content: string)` — 保存当前文档，由宿主写回存储 |
| `docLink`      | `(path: string)` — 文档内链接点击                                |

**亮点**：

- **编辑缓存 LRU**：各文档的未保存改动按 path 缓存（上限 50 篇，超出淘汰最久未访问），切换文档不丢草稿
- 未保存文档在顶栏显示「未保存」Tag；`Ctrl/Cmd + S` 快捷保存
- 保存按钮在有改动时才可用

---

## MarkdownRenderer 渲染器

Markdown 正文的渲染核心，DocViewer / DocEditor / MarkdownEditor 的预览区都复用它，也可单独使用（如渲染 Agent 回复）。

| Props             | 类型                       | 默认值  | 说明                                                      |
| ----------------- | -------------------------- | ------- | --------------------------------------------------------- |
| `content`         | `string`                   | —       | Markdown 内容（必需）                                     |
| `className`       | `string`                   | `''`    | 自定义样式类名                                            |
| `showToc`         | `boolean`                  | `true`  | 是否显示右侧目录（TOC）                                   |
| `scrollContainer` | `HTMLElement \| string`    | —       | 滚动容器；不传则自动解析（见下文「滚动容器怎么找」）      |
| `flowEditable`    | `boolean`                  | `false` | prodoc-flow 画布节点可拖拽编辑（松手触发 `flowNodeMove`） |
| `tocMaxHeight`    | `string`                   | `''`    | 目录侧栏高度上限；不传则跟随最近的尺寸容器                |
| `linkClass`       | `(href) => string \| null` | —       | 给正文 `<a>` 追加 class（渲染器已按语义挂好四个钩子）     |

| Events         | 参数                               | 说明                                                    |
| -------------- | ---------------------------------- | ------------------------------------------------------- |
| `docLink`      | `path: string`                     | 相对链接点击（文档内跳转，宿主负责选中目标文档）        |
| `flowNodeMove` | `{ id, x, y, source, blockIndex }` | 流程图节点拖拽松手；`source` 为该块源码，供宿主定位写回 |

**亮点**：

- **目录 scroll-spy**：`useMarkdownToc` 提取标题树 + `useScrollSpy`（IntersectionObserver）跟踪激活标题，点击平滑滚动并高亮锁定 800ms 防闪烁；遵循 prefers-reduced-motion
- **代码块**：`DocCodeBlock` 挂载渲染，自研 `highlightCode` 正则高亮（零依赖）、行号、一键复制
- **内嵌流程图**：` ```prodoc-flow ` 代码块解析为 `ProDocFlowGraph`，由 `DocFlowCanvas` 渲染成可交互画布；节点可声明文档链接，点击触发 `docLink` 跳转
- **内嵌 Mermaid 图**：` ```mermaid ` 代码块的 `flowchart` / `sequenceDiagram` / `gantt` 分别渲染为原生流程图、时序图、甘特图（见下文「Mermaid 代码块：三种原生图」）；其余图型保留源码，不引入官方渲染器
- **安全**：marked 输出可经 DOMPurify（可选 peer 依赖，动态加载）净化；链接白名单过滤
- 移动端 TOC 折叠为浮层

### 滚动容器怎么找

目录高亮要跟着"正文实际在哪滚"走。`useScrollSpy` 按三步解析，前一步落空才走下一步：

1. `scrollContainer` prop（元素，或选择器 → `closest` 匹配）；
2. 最近的 `.nm-layout__content` 祖先（库自己的布局壳）；
3. 向上找最近一个 `overflow-y: auto | scroll` 的祖先，优先**真的在溢出**的那个；都没有
   就退到文档滚动元素。

把阅读器嵌进自己的主区视图（面板、抽屉、分栏）时，第 3 步通常就能命中，不必传参。
真落空了会 `console.warn` 一次——但只在**内容比视口还高**时才报：短文档本来就不需要
scroll-spy，报一句"高亮不会跟随"只是噪音，噪音多了真问题就被淹掉。看到这条告警就说明
该传 `scrollContainer` 了。

目录侧栏的高度上限同理，默认跟随**最近的尺寸容器**（`100cqh`）：宿主只要在自己的滚动区
上声明 `container-type: size` 就自动贴合，独立页面则退回小视口高度。布局不允许声明尺寸
容器时，用 `tocMaxHeight`（`DocTocNav` 上是 `maxHeight`）显式给值。

### 正文链接的语义钩子

渲染出的 `<a>` 一律带 `neumorphism-link`，并按 `href` 再加一个语义钩子：

| class                        | 判据                                           | 附带行为                                        |
| ---------------------------- | ---------------------------------------------- | ----------------------------------------------- |
| `neumorphism-link--external` | `http(s):` 开头，或协议相对（`//example.com`） | `target="_blank"` + `rel="noopener noreferrer"` |
| `neumorphism-link--doc`      | `/` 或 `.` 开头，或以 `.md` 结尾               | 点击拦截并发 `docLink`（由宿主导航）            |
| `neumorphism-link--anchor`   | `#` 开头                                       | —                                               |
| `neumorphism-link--other`    | 其余（`mailto:` / `tel:` / `data:` …）         | —                                               |

有了稳定钩子就不必再靠特异性打架（此前想改某一类链接的样子，得用双属性选择器把特异性
抬到 `0,2,1` 才压得过底层，而集成方的样式往往是运行期插进 `<head>` 的，谁赢取决于顺序）。
更细的业务分类用 `linkClass`：

```ts
// 把指向文档图节点的链接画成按钮
const linkClass = (href: string) => (href.startsWith('#prodoc/') ? 'prodoc-link-btn' : null)
```

外链默认新窗口打开——SPA 里点一个外站链接就是整页导航，连接状态和正在跑的会话全丢，
用户按"后退"回来是个重连中的空壳。

---

## MarkdownEditor 编辑器

| Props              | 类型      | 默认值  | 说明                  |
| ------------------ | --------- | ------- | --------------------- |
| `value`            | `string`  | —       | Markdown 内容（必需） |
| `className`        | `string`  | `''`    | 自定义样式类名        |
| `autoSave`         | `boolean` | `false` | 启用自动保存          |
| `autoSaveInterval` | `number`  | `30000` | 自动保存间隔（毫秒）  |

| Events    | 参数            | 说明                               |
| --------- | --------------- | ---------------------------------- |
| `change`  | `value: string` | 内容变化（自动保存也经此事件发出） |
| `docLink` | `path: string`  | 预览区文档内链接点击               |

**亮点**：

- **三种模式**：✏️ 编辑 / ⬌ 分栏 / 👁 预览，分栏模式左右同步滚动
- **格式化工具栏**：在光标处插入标题、加粗、斜体、代码块、链接、列表等 Markdown 语法
- 状态栏显示字数 / 行数统计

---

## DocFlowCanvas 流程图画布

把解析后的 prodoc-flow 图渲染为可缩放/平移的交互画布。它是「基础组件当视口、headless 流水线当大脑」的典型组合：

```
NeumorphismCanvas（基础组件：缩放/平移/网格/适配/全屏视口）
  └─ DocFlowCanvas（组合组件：SVG 节点 + 连线图层 + 拖拽编辑）
       └─ flow-parser / flow-layout / flow-graph（headless：解析 → 布局 → 图模型）
```

| Props      | 类型              | 默认值    | 说明                                  |
| ---------- | ----------------- | --------- | ------------------------------------- |
| `graph`    | `ProDocFlowGraph` | —         | 已解析的流程图（解析职责在调用方）    |
| `height`   | `string`          | `'480px'` | 画布高度（CSS 值）                    |
| `showGrid` | `boolean`         | `true`    | 是否显示点阵网格                      |
| `editable` | `boolean`         | `false`   | 节点可拖拽编辑（松手触发 `nodeMove`） |

| Events     | 参数           | 说明                            |
| ---------- | -------------- | ------------------------------- |
| `navigate` | `path: string` | 点击带文档链接的节点            |
| `nodeMove` | `{ id, x, y }` | 拖拽松手：节点新坐标（画布 px） |

**亮点**：

- 布局由 `layoutProDocFlow` 计算（零依赖分层 DAG 布局），拖拽预览实时重排（O(V+E)，边自动跟随）
- 箭头 marker id 实例级唯一，多画布共存互不干扰
- 画布自身具备缩放（Ctrl/Cmd + 滚轮）、平移（空格 + 拖拽）、一键适配与全屏能力（继承自 NeumorphismCanvas）

### prodoc-flow 语法速览

在 Markdown 中用 ` ```prodoc-flow ` 代码块声明（MarkdownRenderer 内嵌渲染），或自行解析后传给 `graph`：

```
graph LR
  A[开始] --> B{判断}            // [] 矩形 [/x/] 圆角 () 体育场 {} 菱形
  B -->|是| C[处理|/a/b.md]      // 边标签 |文本|；"显示文本|路径.md" 即文档链接
  A --> C                        // 裸 id 引用（自动登记为矩形节点）
  D[独立节点] @ 100, 200         // 手动排版：固定左上角画布坐标
```

| 语法           | 含义                                                 |
| -------------- | ---------------------------------------------------- |
| `graph <方向>` | `LR` / `RL` / `TB` / `BT`，缺省 `LR`                 |
| `A[文本]`      | 矩形节点；`[/x/]` 圆角、`(x)` 体育场、`{x}` 菱形     |
| `A --> B`      | 有向边；`-->                                         | 标签                                                        | ` 带边标签 |
| `A[文本        | 路径.md]`                                            | 节点关联文档，点击触发 `navigate`（路径统一存为无前导斜杠） |
| `@ x, y`       | 行尾手动排版标注，绑定该行最后一个节点；缺省自动布局 |

**容错**：非法行不阻断渲染，收集进 `graph.errors`（含 1-based 行号与原文），渲染器可提示。

### 编辑与持久化

`editable` 开启后节点可拖拽，松手发出 `nodeMove`——组件**不写回数据**，持久化是宿主的责任。标准链路：

```ts
import { writeFlowNodePosition } from '@echolab-auto/ui-frame/doc'

// MarkdownRenderer 场景：flowNodeMove 事件的 payload 携带块源码 source 与 blockIndex，
// 宿主据此把新坐标写回文档全文：
function onFlowNodeMove({ id, x, y, source, blockIndex }) {
  const next = writeFlowNodePosition(docBody, source, id, x, y, blockIndex) // 就地更新/追加 `@ x, y`
  // 持久化 next（写回存储）
}
```

`writeFlowNodePosition(body, blockSource, nodeId, x, y, blockIndex?)` 的写回策略：节点有独立声明行则就地替换/追加标注（保留行尾 `%%` 注释）；仅出现在边链中的节点，在块尾新增 `id @ x, y` 行；`blockIndex` 用于多个相同块时的按序定位；CRLF 归一化比较。

### 画布交互详解

画布上的交互分两层：**视口层**（整体移动/缩放，来自 NeumorphismCanvas）与**图节点层**（节点自身的点按行为，由 DocFlowCanvas 实现）。

**视口层**（任何情况下可用，完整清单见 [API 参考 · NeumorphismCanvas](../api.md#neumorphismcanvas)）：

| 操作     | 方式                                                                       |
| -------- | -------------------------------------------------------------------------- |
| 平移     | 鼠标拖拽 / 按住空格拖拽（`panOnDrag` 可关）；触屏走原生滚动                |
| 缩放     | `Ctrl/⌘ + 滚轮` 缩放至光标位置（`wheelZoom` 可关）；控制条按钮锚定视口中心 |
| 适应屏幕 | 控制条 fit 按钮，或调用 expose 的 `fit()`                                  |
| 全屏     | 控制条全屏按钮 / `toggleFullscreen()`                                      |
| 键盘     | 视口聚焦后方向键平移（Shift 加速）、`+`/`-` 缩放、`0` 重置                 |
| 网格     | 点阵 / 线条两种 `gridVariant`，网格尺寸 `gridSize`                         |

**图节点层**：

| 操作     | 行为与规则                                                                |
| -------- | ------------------------------------------------------------------------- |
| 单击节点 | 节点带文档链接（`文本                                                     | 路径.md`语法）时触发`navigate(path)`；无链接则无动作 |
| 拖拽节点 | 仅 `editable` 时可用；拖动中实时预览重排（边自动跟随），松手发 `nodeMove` |
| 拖拽平移 | 在节点上按住拖动 = 移动节点；想平移视口请用空白处拖拽或按住空格           |

> DocViewer 的「🗺 画布」视图就是这套交互的完整实例：流程图节点逐级钻取（点击 → 目标文档的画布继续钻取，无子内容则落回正文），画布内平移/缩放/fit 全部继承自 NeumorphismCanvas。

### 能力边界

DocFlowCanvas 的定位是**只读呈现 + 节点位置微调**，明确不包含：

- 连线的新建 / 删除 / 改接（四边连接点、端点手柄）
- 节点的创建 / 删除、分组围合
- 撤销 / 重做栈、脏状态管理

需要完整图编辑器时，建议以 `NeumorphismCanvas` 为视口、参考本组件的 SVG 图层与拖拽管线自建编辑层。本项目的姊妹项目 DocRenderer 即采用此路线：它对 `NeumorphismCanvas` **零修改**（仅用作缩放/平移视口），在插槽内自建了约 2000 行的图编辑器（连线编辑、节点增删、撤销重做、frontmatter 坐标写回）——证明这套组合方式足以承载完整的图编辑场景，同时说明这类编辑器逻辑属于应用层，不收进组件库。

---

## Mermaid 代码块：三种原生图

`MarkdownRenderer` 把 ` ```mermaid ` 代码块按图型分发给三张原生图，**不使用 Mermaid 官方渲染器**（`mermaid` 既不是依赖也不是可选 peer 依赖）：

| 写法                          | 渲染结果       | 解析器 / 组件                               |
| ----------------------------- | -------------- | ------------------------------------------- |
| `flowchart` / `graph`         | 流程图画布     | `parseMermaidFlow` → `DocFlowCanvas`        |
| `sequenceDiagram`             | 时序图（图表） | `parseMermaidSequence` → `DocSequenceChart` |
| `gantt`                       | 甘特图（图表） | `parseMermaidGantt` → `DocGanttChart`       |
| `classDiagram` / `pie` / 其它 | 源码回退       | —                                           |

三种图共用一套**失败语义**：图型有原生实现但写法超出支持子集时，保留源码而不是画半张图（少一条消息的时序是**错误**的时序，不是不完整的时序）。渲染成功的占位带 `data-mermaid-state="done"` 与 `data-mermaid-renderer="ui-frame"`；回退时 `data-mermaid-state="error"` 且 `data-mermaid-graph` 标明判定出的图型——`flowchart` / `sequence` / `gantt` 表示"改写法就有图"，`other` 表示"这个图型还没实现"。

### 支持子集

**flowchart**：`-->`（支持 `==>` 加重边、`-.->` 点线）、四种节点形状、边标签、文档链接。

**sequenceDiagram**：`participant` / `actor`（`as` 别名）、八种箭头（`->>` `-->>` `->` `-->` `-)` `--)` `-x` `--x`）、自消息、`Note left of / right of / over`、`activate` / `deactivate`（含 `->>+` `->>-` 简写）、`autonumber`、`loop` / `alt` / `opt` / `par` / `critical` / `break` 与 `else` / `and` 分隔。不支持 `box`（参与者分组）。

**gantt**：`title` / `dateFormat` / `axisFormat` / `section`、状态 `done` / `active` / `crit` / `milestone`、`after` 依赖、时长 `ms|s|m|h|d|w`、`excludes weekends` 与具体日期排除（按工作日推进，起始日计为第 1 个工作日）。不支持 `vert` 竖向布局。

### 为什么时序图与甘特图是「图表」而不是「画布」

流程图是**探索视图**：节点多、需要拖拽与缩放去找关系，所以它挂在 `NeumorphismCanvas`
视口上。时序图与甘特图不是这个性质——

| 维度 | 流程图               | 时序图 / 甘特图                                              |
| ---- | -------------------- | ------------------------------------------------------------ |
| 读法 | 挑着看，找路径       | 从头顺序读一遍                                               |
| 缩放 | 大图必需             | **有害**——甘特图换缩放后条长不再可比；时序图缩小后文字不可读 |
| 尺寸 | 视口固定，内容可溢出 | 宽度铺满正文，**高度随内容**                                 |

所以 `DocSequenceChart` / `DocGanttChart` 是普通文档图表：宽度跟随容器（`useContainerWidth`
测量，最小 360 / 400 px 兜底），高度由内容决定，没有缩放控件与网格。参与者或行数过多时
时序图横向滚动，而不是把文字压扁。

```ts
import {
  parseMermaidDiagram,
  parseMermaidSequence,
  parseMermaidGantt,
} from '@echolab-auto/ui-frame/doc'

// 宿主只需问一件事：这段源码该画成什么，还是只能给源码
const { type, diagram } = parseMermaidDiagram(source)
// type: 'flowchart' | 'sequence' | 'gantt' | 'other'
// diagram: { kind: 'sequence', graph } | ... | undefined（undefined = 回退源码）
```

---

## 元组件

| 组件           | 职责           | 关键 props / 接口                                                                                                                      |
| -------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `DocCodeBlock` | 代码块卡片     | `code`、`lang`（text/plain 不高亮）、`showLineNumbers`；一键复制（`useClipboard`）                                                     |
| `DocTocNav`    | 目录导航面板   | `items`（`TocNode[]`）、`activeId`、`title`、`framed`、`maxHeight`、`collapsedGroups`；`select(id)` 事件；expose `scrollTocToActive()` |
| `TocNodeItem`  | 目录树递归子件 | 一般经 DocTocNav 间接使用                                                                                                              |

元组件不依赖 `ProDocNode` 数据契约，可脱离查看器自由组装——例如用 `useMarkdownToc` + `useScrollSpy` + `DocTocNav` 给任意长文页面加目录导航：

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { DocTocNav, useMarkdownToc, useScrollSpy } from '@echolab-auto/ui-frame/doc'

const contentRef = ref<HTMLElement | null>(null)
const { tocTree } = useMarkdownToc(markdown)
const { activeHeading, scrollToHeading } = useScrollSpy({ content: contentRef })
</script>

<template>
  <div ref="contentRef" v-html="html" />
  <DocTocNav :items="tocTree" :active-id="activeHeading" @select="scrollToHeading" />
</template>
```

---

## 侧边栏文档树：渲染规则与排版逻辑

DocViewer / DocEditor 的侧边栏文档树由 `buildDocTree`（建树）→ `nodeToTreeData`（节点转换）→ `useDocLayout`（选中/搜索/布局状态）三级流水线驱动，规则全部内置，无需配置。

### 树构建规则（buildDocTree）

输入「路径 → Markdown 原文」表，输出虚拟根节点：

- **过滤**：仅 `.md` 结尾的路径成为节点，其余忽略
- **父子推导**：`guide/getting-started.md` 的父节点依次尝试 ① 上级目录的 `guide/index.md` → ② 上级文件 `guide.md` → ③ 都缺失则挂到根节点下
- **排序**：frontmatter `order`（数值，缺省 `9999`）升序；`order` 相同按 `title` 字典序（`localeCompare`）
- **虚拟根**：返回的 root（`id: 'root'`、`path: ''`）自身不渲染，侧边栏数据 = `root.children`

### 节点渲染规则（nodeToTreeData / getNodeIcon）

| 属性    | 取值规则                                                              |
| ------- | --------------------------------------------------------------------- |
| `key`   | 节点 `path`（选中态、URL hash 均以此为准）                            |
| `label` | 节点 `title`（frontmatter `title`，缺省取首个一级标题）               |
| `icon`  | 有子节点固定为 📁；叶子按路径关键词匹配（小写、首个命中生效，见下表） |

| 路径包含  | 图标 | 路径包含    | 图标 |
| --------- | ---- | ----------- | ---- |
| `api`     | 🔌   | `install`   | 📦   |
| `guide`   | 📖   | `changelog` | 📝   |
| `config`  | ⚙️   | `faq`       | ❓   |
| `example` | 💡   | 兜底        | 📄   |

### 选中与展开（useDocLayout）

- **初始选中优先级**：`initialPath` prop → URL hash → 第一个子节点
- **选中落空回退**：路径找不到节点时，正文回退显示第一个子节点（不会白屏）
- **展开状态**：`expandedKeys` 默认为 `[]`（初始全部收起），经 `v-model:expanded-keys` 由 NeumorphismTree 双向维护
- **URL hash 同步**：选中变化经 `history.replaceState` 写入 `#path`；监听 `hashchange` 支持浏览器前进/后退；`syncUrlHash: false` 可关闭（SSR 下自动禁用）
- **搜索**：顶栏搜索框全局匹配**标题 + 正文**（小写包含），跳过根节点，最多返回 10 条，选中后清空查询；侧边栏树另有 NeumorphismTree 内置 `show-search` 按标题过滤

### 排版逻辑

```
NeumorphismLayout（show-header show-sider，sider-width 280，collapsible）
├─ header-left    📚 品牌文案
├─ header-right   视图切换（📄 文档 / 🗺 画布）→ 全局搜索框（结果下拉：标题 + 路径）→ ThemeToggle
├─ sider          NeumorphismTree（v-model 选中/展开，show-search）；
│                 折叠态仅显示 📚 占位；移动端断点下 Layout 自动折叠
└─ 内容区          NeumorphismContainer(no-padding)
                  └─ NeumorphismCard(elevation -3，凹陷井)
                     ├─ 文档头：H1 标题 + path Tag + 「📁 N 个子项」Tag
                     ├─ NeumorphismDivider
                     └─ MarkdownRenderer（文档切换带 out-in 过渡）
```

DocEditor 复用同一排版骨架，差异仅在：header 右侧为「未保存 Tag + 保存按钮」，正文区为 MarkdownEditor。

---

## 数据契约

组合组件消费的文档节点由工具函数从 Markdown 源构建：

```ts
interface ProDocNode {
  id: string // pathToId(path) 生成
  title: string // frontmatter title 或首个一级标题
  path: string // 文档路径（树 key）
  content: string // 完整 Markdown 原文
  body: string // 剥离 frontmatter 后的正文
  meta: Record<string, unknown> // frontmatter 参数区
  children: ProDocNode[]
  order: number
}
```

| 构建函数                          | 说明                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------- |
| `createNode`                      | `(path, content) => ProDocNode` 单节点                                       |
| `buildDocTree`                    | `(files: Record<string, string>) => ProDocNode` 由路径层级自动建树（虚拟根） |
| `createDocTree`                   | `(root) => DocTree` 已有根节点时包装                                         |
| `flattenDocTree` / `getAncestors` | 树遍历工具                                                                   |

frontmatter 参数区（`id` / `title` / `x` / `y` / `group` / `link`）即本项目 `document/` 目录采用的 ProDoc 格式——本组件群正是渲染这套文档群的运行时。

---

## 深入

- [组件总览](../components.md) — 基础组件 / 组合组件分层定义与全组件分类目录
- [API 参考](../api.md#doc-文档渲染) — 完整 Props/Events/工具函数签名（含 useDocLayout / flow-parser 等）
- [文档规范](../../develop/documentation-guide.md) — ProDoc 参数区规范（文档群格式）
