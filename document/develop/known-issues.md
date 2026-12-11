---
prodoc: true
id: known-issues
title: '已知问题与改进建议'
x: 40
y: 2200
group: 开发
---

# 已知问题与改进建议

> **定位**：集成方在真实产品里踩到、但**不适合在集成方就地改**的问题——要么改动跨了库与产品的
> 边界，要么需要 API 层面的决策。每条都写清：现象、根因（带文件位置）、临时绕法、建议的修法。
> 读者：ui-frame 维护者与集成方。**不是 bug 列表——修掉的不进这里**；修掉的留在
> `.changeset/` 与本文件末尾的「教训」里。

这批来自 EchoAgent Panel 的 ProDoc 文档画布集成（2026-12）。当初六条里有五条的共同点是
**失败是静默的**：高度算错不报错、滚动容器找不到不报错、图标名字对不上不报错。只有肉眼
看得出来，所以写下来。2026-12-11 那轮把其中五条在库里修掉了（记录见本节末尾），
下面只剩两件**必须由集成方动手**的事。

---

## 一、产品私有色调仍在库外（设计如此，但集成方可以少写一半代码）

**现象**：产品侧 `PanelIcon` 从不把 `tone` 传给 `NeumorphismIcon`，而是自己定义 8 条
`.panel-icon--*` 颜色规则——等于把库的五条颜色映射又写了一遍。

**现状**：库侧已接受别名（`ok` = `success`、`warn` = `warning`、`err` = `error`），
所以 8 档里的 5 档（`inherit` / `accent` / `muted` / `ok` / `warn` / `err`）现在可以直接
透传，不需要自己再写一遍颜色规则。

**仍开放的部分**：`reasoning` / `subagent` 是产品私有语义，库不认识也不会认识（它们指向
`--panel-reasoning` / `--panel-subagent`）。按 `NeumorphismIcon` 的既有约定，这类语义由
调用方用 `style="color: …"` 传自己的令牌，`inherit` 档就是纯 `currentColor`。

**建议**：`PanelIcon` 收成一层薄封装——`ok`/`warn`/`err` 走 `tone` 透传，只剩
`reasoning`/`subagent` 两档走行内 `style`。8 条颜色规则可以去到 2 条。

**顺带的原则**（值得写进规范，不只是修这一处）：**同义词不该有两个名字**。谁先出现就用
谁的，后来者接受别名——否则每个集成方都要在边界上翻译一次，翻译一次就多一处会漂的映射。

---

## 二、集成方侧的两处临时补丁可以撤了

`@echolab-auto/prodoc-renderer` 的产物 CSS/JS 里有为此打的补丁，现在库侧已原生支持，
可以删掉——留着不会错，但会成为下一次"为什么这里有个魔数"的考古现场。

**其一：目录高度上限的容器查询覆盖**（原「一」）

```css
/* prodoc-renderer 现状（可删） */
.pd-doc-view {
  container-type: size;
}
.pd-doc-view .neumorphism-toc {
  max-height: calc(100cqh - 40px);
}
```

`DocTocNav` 的默认值现在就是 `calc(100cqh - 40px)`（不认识容器单位的浏览器丢弃这条，
退回 `100vh - 100px`）。**只要宿主滚动区保留 `container-type: size`，覆盖那行就该删**；
如果宿主的布局不允许声明尺寸容器，改用新加的 `maxHeight` prop（`DocViewer` / 上叫
`tocMaxHeight`）显式给值。

**其二：目录高亮的滚动容器**（原「二」）

`useScrollSpy` 现在按三步解析滚动容器：`.nm-layout__content` → 最近的 `overflow-y:
auto | scroll` 祖先 → 文档滚动元素。宿主自管滚动的场景通常在第二步就命中，不必再传参。
解析真的落空时会 `console.warn` 一次（只在"内容比视口还高"时才报，短文档不刷噪音）——
控制台里看到这条就说明该传 `scrollContainer` 了，`DocViewer` 与 `MarkdownRenderer` 都已
支持这个 prop。

---

## 三、本轮修复（2026-12-11）

只列"当初写在这里、现在不在了"的条目与落点，细节见 `.changeset/doc-integration-fixes.md`。

| 原编号 | 问题                                  | 现在的行为                                                                                       |
| ------ | ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 一     | `DocTocNav` 按视口设高度上限          | 跟随最近的尺寸容器（`100cqh`），`maxHeight` prop 可覆盖                                          |
| 二     | scroll-spy 只认 `.nm-layout__content` | 兜底向上找可滚祖先；`DocViewer` 透传 `scrollContainer`；落空告警                                 |
| 三     | Markdown 链接没有渲染出口             | `<a>` 挂 `neumorphism-link--{external,anchor,doc,other}`；外链 `target=_blank`；`linkClass` prop |
| 四     | `tone` 同义不同词                     | 接受 `ok` / `warn` / `err` 别名（加，不是改）                                                    |
| 五     | 图标只支持 `path`                     | `paths` 接受 `{ rect }` / `{ circle }`，`grid` 已改用 `rect`                                     |
| 六     | 文档写「79 个语义」，实际 92          | 数字与名单由 `check:icons` 规则 4 校验，漂了就红                                                 |

原「二」里提到的组件名是 `DocGraphViewer`——该组件早已更名为 `DocViewer`（三个 prop：
`root` / `initialPath` / `className`），文中的「9 个 prop」也是旧数。引用旧名会让人去
找一个不存在的文件，所以这里顺手改正。

---

## 四、教训（留档，不是待办）

### 过期注释比没有注释更贵

`check:icons` 的注释曾经写着「豁免 `src/composites/doc/**`」，而 `SKIP_DIRS` 里只有
`src/locales`——**那条豁免从来没实现过**。更麻烦的是它早就没有存在意义了：
`DocTreeIcon.vue` 2026-10 起就改成了「文档域语义 → 注册表语义」的映射表，0 条 path。
一句不存在的豁免会让下一个读它的人以为那里有存量要迁，白花半天。

### 写进文档的数字当场开始漂

同一次，文档写「79 个语义名」、注册表实际 92——少的那 13 个一条都没进图标目录表，
而"要不要给某个语义加个图标"的人看着目录表会以为没有、于是再加一个重名的。

结论不是"下次记得改文案"，而是**别让文案当事实源**：`check:icons` 规则 4 现在会读
`document/user/components/icon.md`，把「N 个语义」、目录标题里的数字、以及目录表列出的
名单逐条与注册表对齐，对不上就退 1。加图标只改注册表，文案漏改会被 CI 拦住。
