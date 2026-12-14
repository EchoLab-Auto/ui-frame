<script setup lang="ts">
//! 窄屏页内目录开关（2026-11）。
//!
//! ## 为什么需要它
//!
//! 示例站的「组件总览 / 文档组件」两页用 `NeumorphismLayout` 的 `#sider`
//! 承载页内目录，并且传了 `:show-header="false"`（页面自己不要那条 header）。
//! 但侧栏在窄屏是靠**抽屉**呈现的，而打开抽屉的按钮只有 header 里的那个
//! 折叠键 —— `show-header=false` 等于把唯一入口删掉了。
//!
//! 实测（375px）：`document.querySelectorAll('.sider-nav .nav-link').length === 0`，
//! `mobileDrawerOpen` 恒 false，侧栏 `left: -280` 永久停在屏幕外。
//! 于是手机上整站导航不可达，只能靠浏览器前进后退。
//!
//! ## 契约
//!
//! - 只在窄屏渲染（`nm-screen-below-md`）；桌面侧栏常驻，不需要按钮。
//! - 按钮固定在**右下角**：避开顶栏（sticky）与页面底部的其它浮动元素；
//!   右下是拇指自然落点，且不会盖住正文首行。
//! - 44×44 触控区 + `safe-area-inset` 让位（刘海横屏的右边、Home 指示条）。
//! - 它不自己持有状态：`aria-expanded` 与开/关全部由宿主通过 props 传入 ——
//!   抽屉的真实状态在 `NeumorphismLayout` 里，抄一份必然不同步。
//! - **`@click.stop` 是必需的**（不是防御性写法）：本按钮渲染在 Layout 的
//!   `#default` 插槽里，也就是 `.nm-layout__content` 内部；而 Layout 为了
//!   "点内容就把抽屉收起来"在 `<main>` 上挂了 `@click`。不 stop 的话，
//!   一次点击会先 toggle 成 true、紧接着冒泡到 main 立刻被关掉 ——
//!   **表现是"点了没反应"**（实测：`toggleCollapse` 里 `before=false`，
//!   点击后 DOM 仍无 `nm-layout--drawer-open`）。

defineProps<{
  /** 抽屉当前是否打开（`aria-expanded` 用）。 */
  expanded: boolean
}>()

const emit = defineEmits<{ (event: 'toggle'): void }>()
</script>

<template>
  <button
    type="button"
    class="toc-toggle"
    data-example-toc-toggle
    aria-label="打开页内目录"
    :aria-expanded="expanded"
    @click.stop="emit('toggle')"
  >
    <NeumorphismIcon :name="expanded ? 'close' : 'list'" size="lg" />
  </button>
</template>

<style scoped lang="scss">
@use '../../src/styles/mixins.scss' as *;

.toc-toggle {
  /* 桌面不渲染：侧栏本来就常驻。 */
  display: none;

  @include nm-screen-below-md {
    position: fixed;
    right: max(16px, env(safe-area-inset-right, 0px));
    bottom: max(16px, env(safe-area-inset-bottom, 0px));
    z-index: calc(var(--nm-z-dropdown) - 5);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    padding: 0;
    border: 1px solid var(--nm-border-subtle);
    border-radius: 50%;
    background-color: var(--nm-surface-raised);
    color: var(--nm-text-primary);
    box-shadow: 0 4px 14px var(--nm-shadow-dark);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;

    /* 按压缩一下：移动端没有 hover，唯一的状态反馈是 active。 */
    &:active {
      transform: scale(0.94);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
}
</style>
