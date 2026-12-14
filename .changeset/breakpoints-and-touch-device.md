---
'@echolab-auto/ui-frame': patch
---

**补 max-width 断点 mixin；`useTouchDevice` 初值改为同步求值**

**断点 mixin**：库原先只有 `min-width` 方向（`nm-screen-sm/md/lg/...`），"窄屏"只能由
调用方自己写 `@media (max-width: ...)` —— 实测各处散着 `767` / `767.98` / `640` 三种值，
且**与 JS 的 `useTouchDevice` 差 1px**：JS 判 `innerWidth < 768`，CSS 写 `max-width: 767px`
时，767.5px（浏览器缩放 / 亚像素）既不是移动也不是桌面。

新增 `nm-screen-below-sm/md/lg`，统一取 `断点 - 0.02px`（767.98px），与
`innerWidth < 768` 逐像素等价；`nm-mobile-only`（legacy）内部也一并对齐。

**`useTouchDevice` 初值**：原先两个 ref 都是 `false`，真值要等各自的 `onMounted`。
后果有二：

- **首帧画的是桌面版**，挂载后跳成手机版（示例站实测先闪一下五栏顶栏 + 常驻侧栏）；
- 每个调用方各拿一份 ref，`onMounted` 时机不同 → 出现「A 已按手机渲染、B 还是桌面」
  的中间态。面板仓为这个坑写过两段事故复盘（键盘监听没挂上、toast 位置错），
  都是绕开而不是修掉根因。

现在模块加载时若在浏览器环境就先求值一次（`typeof window` 守卫保证 SSR / 构建安全），
`onMounted` 只负责挂监听。
