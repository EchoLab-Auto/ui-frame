---
'@echolab-auto/ui-frame': patch
---

**NeumorphismScrollbar：目标容器自己不滚时不再挂覆盖层（修窄屏卡死渲染进程）**

`dots` 点阵的画布高度取自 `el.clientHeight`，而算法是「每 5px 一行 × 每行 5 个点」——
也就是**每个 CSS 像素生成一条 `radial-gradient`**。

桌面看不出问题：滚动容器是固定高的 `.nm-layout__content`，`clientHeight ≈ 800`，
800 条渐变浏览器还吃得消。窄屏就炸了 —— `NeumorphismLayout` 在移动端把
`.nm-layout__content` 改成 `overflow-y: visible`（整页滚动，这个设计是对的），
于是 `clientHeight` 等于**整篇文档的高度**。示例站的「组件总览」实测数万像素，
等于要求浏览器解析数万条渐变层：表现不是"慢"，是 **renderer 直接卡死**
（标签页无响应、CDP 全部超时，只能强杀）。

两处改动：

1. `startOverlay` 入口加 `wantsOverlay()`：`scrollHeight <= clientHeight` 的容器
   直接不上覆盖层 —— 游标恒在顶端本来也没有信息量。同时挂一个 `resize` 重试，
   断点切换（手机横屏 / 转回桌面）后容器可能重新变成可滚，不能一次判定永久放弃。
2. `overlayH` 封顶 `MAX_DOTS_HEIGHT = 1200`：极端容器高度下点阵只铺到 1200px，
   游标仍随滚动移动。

测试夹具相应改为「内容比容器高」的容器（旧夹具是空 div，隐含假设了"不滚也要挂"，
正是这个 bug 的来源），并新增两条回归：不可滚容器不建覆盖层、点阵高度被封顶。
