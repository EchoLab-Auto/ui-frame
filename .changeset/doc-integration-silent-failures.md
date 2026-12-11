---
'@echolab-auto/ui-frame': minor
---

文档集成（ProDoc 画布）那一批「失败是静默的」问题，五条在库里修掉了；剩两条收窄成集成方一侧的收尾动作，记在 `document/develop/known-issues.md`。

**`DocTocNav` 不再按视口给自己设高度上限**：原来是 `max-height: calc(100vh - 100px)`——对"独立页面里的阅读器"是对的，但嵌进别人的壳之后可用高度由父容器决定：宿主 600px 高、视口 900px，目录上限却是 800px，比它所在的滚动区还高，`position: sticky` 越过就贴不住、底部被祖先的 `overflow: hidden` 裁掉（用户看到"目录卡缺了一截"，还会以为是滚动 bug）。现在默认 `calc(100cqh - 40px)`：跟随最近的**尺寸容器**，没有容器时按规范退回小视口高度，独立页面行为不变。另加 `maxHeight` prop（`DocViewer` / `MarkdownRenderer` 上的 `tocMaxHeight`）给"不能声明尺寸容器"的宿主。

**scroll-spy 不再只认 `.nm-layout__content`**：这是 `resolveScrollContainer()` 的兜底分支，找不到就 `null`，两个调用点各自 `return`——不报错、不警告，只是目录当前章节高亮**从来不动**。宿主自己管滚动的地方（面板主区视图就是）永远走这条路，而开关 `scrollContainer` 藏在 `MarkdownRenderer` 上、`DocViewer` 没有这个 prop，等于不存在。现在按三步解析：`.nm-layout__content` → 最近的 `overflow-y: auto | scroll` 祖先（优先真的在溢出的那个）→ 文档滚动元素；`DocViewer` 透传 `scrollContainer`；解析真的落空时 `console.warn` 一次——但只在"内容比视口还高"时报，短文档不刷噪音。

**Markdown 链接有了渲染出口**：`<a>` 现在带 `neumorphism-link--{external,anchor,doc,other}` 四个稳定钩子。此前想把某一类链接（比如指向文档图节点的内部链接）画成按钮，只能用双属性选择器把特异性抬到 `0,2,1` 去赢过 `.neumorphism-markdown-content a`——而集成方的样式往往是运行期插进 `<head>` 的，谁赢取决于插入顺序。另加 `linkClass?: (href) => string | null` 给宿主做业务分类。**外链现在默认 `target="_blank" rel="noopener noreferrer"`**：此前点一个外站链接就是整页导航，SPA 里 WebSocket 连接和正在跑的会话状态全丢，用户按"后退"回来是个重连中的空壳（DOMPurify 的 `ADD_ATTR` 本来就放行了 `target`，只是从来没人往上写）。渲染与点击拦截共用 `isDocLinkHref()` 一个判据，不会出现"标成文档链接却不拦"的错位。

**`tone` 接受别名 `ok` / `warn` / `err`**：与 `success` / `warning` / `error` 等价，渲染时归一，样式表仍只认 7 档。这是**加**不是改，对现有调用方零影响。产品侧 `PanelIcon` 的 8 条颜色规则里有 5 档可以直接透传了（`reasoning` / `subagent` 仍是产品令牌，走 `style`），见 known-issues。

**图标 `paths` 接受 `{ rect }` / `{ circle }`**：path 能表达一切，所以这不是能力缺失——问题是**从设计稿复制过来要手工转换**，而手写圆弧极易算错（`rx` 偏移、扫掠方向、大弧标志位任一写错，图形就是错的），`check:icons` 只校验 path 语法合法、验不出形状对不对。`grid`（四宫格）已从四条手写圆角矩形 path 改成四个 `rect` 原语。

**`check:icons` 新增规则 4：文档数字与名单必须与注册表对齐**：`icon.md` 写着「79 个语义名」，注册表早已是 92——少的那 13 个一条都没进图标目录表，而"要不要给某个语义加个图标"的人看着表会以为没有、于是再加一个重名的。现在脚本读文档，把「N 个语义」、目录标题里的数字、目录表列出的名单逐条对账。注册表几何校验同时扩展到 `rect` / `circle`，查重签名也把它们算进去（否则这类图标整体退出查重）。顺手修掉脚本的一处误报：类型定义与 `@example` 里的 `{ rect: {…} }` 不是几何，扫之前先剥注释。
