---
'@echolab-auto/ui-frame': patch
---

**NeumorphismLayout：窄屏抽屉的 `collapsed` 语义、抽屉控制出口与无障碍**

三处都是"窄屏才暴露"的问题：

1. **`sider` slot 的 `{ collapsed }` 在窄屏恒为 `true`** — 窄屏侧栏是 280px 满宽的
   `fixed` 抽屉，从来不是"折叠成 64px"的形态，恒返 `true` 等于告诉消费者
   "现在是折叠的"。而消费者普遍写 `v-if="!collapsed"`，于是**抽屉拉开后里面是空的**。
   改为 `!mobileDrawerOpen`：关=折叠（无内容可看，与旧行为等价）、开=展开。
   示例站「组件总览 / 文档组件」正好是 `:show-header="false"`，实测
   `document.querySelectorAll('.sider-nav .nav-link').length === 0` —— 手机上整站
   导航消失，就是这个原因（外加下面第 2 条）。
2. **`defineExpose` 抽屉控制** — `toggleCollapse()` / `openDrawer()` / `closeDrawer()` /
   `drawerOpen` / `collapsed`。抽屉的唯一入口原本是 header 里的折叠键，
   `show-header={false}` 的页面根本没有 header，于是窄屏上侧栏永远打不开。
   现在这类页面可以自己放一个按钮：
   ```vue
   <NeumorphismLayout ref="layoutRef" :show-header="false" show-sider collapsible>
   ```
   > 按钮若渲染在默认 slot 里（`.nm-layout__content` 内），点击必须 `@click.stop`：
   > 框架为「点内容收起抽屉」在 `<main>` 上挂了 `@click`，不拦截冒泡会先开再立刻被关。
3. **无障碍与高度**：抽屉关闭时加 `visibility: hidden`（只靠 `translateX(-100%)` 仍留在
   tab 序与命中测试里，键盘 Tab 会跳进看不见的抽屉），`<aside>` 加 `aria-hidden`；
   抽屉高度改 `100dvh`（回落 `100vh`），iOS 地址栏收展时底部条目不再被工具栏挡住。
