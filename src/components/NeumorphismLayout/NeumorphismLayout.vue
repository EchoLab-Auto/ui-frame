<script setup lang="ts">
import { computed, ref } from 'vue'
import { useLocale } from '@/composables/useLocale'
import { useTouchDevice } from '@/composables/useTouchDevice'
import { useNeumorphismSetup } from '@/extensions/createComponent'
import NeumorphismIcon from '@/components/NeumorphismIcon/NeumorphismIcon.vue'

export interface NeumorphismLayoutProps {
  /** 是否显示顶部导航 */
  showHeader?: boolean
  /** 是否显示侧边栏 */
  showSider?: boolean
  /** 侧边栏宽度 */
  siderWidth?: number
  /** 侧边栏是否可折叠 */
  collapsible?: boolean
  /** 侧边栏是否默认折叠 */
  defaultCollapsed?: boolean
  /** 侧边栏折叠后宽度 */
  collapsedWidth?: number
  /** 是否移动端自动折叠侧边栏 */
  mobileAutoCollapse?: boolean
  /**
   * Layout 高度。默认 '100vh' 用于页面级根容器。
   * 嵌套使用时设为 '100%'（父容器需有确定高度）。
   */
  height?: string
}

const props = withDefaults(defineProps<NeumorphismLayoutProps>(), {
  collapsible: undefined,
  mobileAutoCollapse: undefined,
  showHeader: undefined,
  showSider: undefined,
  defaultCollapsed: false,
  height: '100vh',
})

const { config, resolveProp } = useNeumorphismSetup()

const resolvedShowHeader = computed(() =>
  resolveProp(props.showHeader, config.value.layout?.showHeader, true)
)
const resolvedShowSider = computed(() =>
  resolveProp(props.showSider, config.value.layout?.showSider, false)
)
const resolvedSiderWidth = computed(() =>
  resolveProp(props.siderWidth, config.value.layout?.siderWidth, 240)
)
const resolvedCollapsible = computed(() =>
  resolveProp(props.collapsible, config.value.layout?.collapsible, false)
)
const resolvedCollapsedWidth = computed(() =>
  resolveProp(props.collapsedWidth, config.value.layout?.collapsedWidth, 64)
)
const resolvedMobileAutoCollapse = computed(() =>
  resolveProp(props.mobileAutoCollapse, config.value.layout?.mobileAutoCollapse, true)
)

const emit = defineEmits<{
  (e: 'collapse', collapsed: boolean): void
}>()

const { isMobile } = useTouchDevice()

const collapsed = ref(props.defaultCollapsed)
const mobileDrawerOpen = ref(false)

/**
 * 侧栏是否处于「折叠」形态 —— 这个值最后会作为 **`#sider` 插槽的 `collapsed`**
 * 交给消费者，消费者普遍写成 `v-if="!collapsed"`（折叠时不渲染导航内容）。
 *
 * ## 窄屏必须改成「抽屉是否关闭」，不能恒为 true（2026-11 修复）
 *
 * 窄屏下侧栏不是"变窄 64px 的常驻列"，而是 `position: fixed` 的**抽屉**：
 * 关上时在屏幕外，拉开时是完整的 280px。也就是说它**从来不是折叠形态**。
 * 旧实现写 `if (isMobile) return true`，于是：
 *
 *   `抽屉打开（视觉上 280px 满宽）` → 插槽收到 `collapsed: true`
 *   → 消费者 `v-if="!collapsed"` 为假 → **抽屉拉开后里面是空的**
 *
 * 示例站的「组件总览 / 文档组件」两页正好是 `:show-header="false"`，实测
 * `document.querySelectorAll('.sider-nav .nav-link').length === 0` —— 手机上
 * 整站导航消失。改成 `!mobileDrawerOpen`：关着=折叠（无内容可看，与旧行为
 * 等价），拉开=不折叠（导航渲染出来）。
 */
const effectiveCollapsed = computed(() => {
  if (resolvedMobileAutoCollapse.value && isMobile.value) return !mobileDrawerOpen.value
  return collapsed.value
})

/**
 * 抽屉/侧栏的开关。
 *
 * 窄屏走抽屉，桌面走折叠 —— 两条路径语义不同但入口应该一致，所以对外只暴露
 * 一个 `toggleCollapse`。`show-header=false` 的页面拿不到 header 里的按钮，
 * 需要经 `defineExpose` 自己触发（见下方）。
 */
function toggleCollapse() {
  if (isMobile.value) {
    mobileDrawerOpen.value = !mobileDrawerOpen.value
  } else {
    collapsed.value = !collapsed.value
    emit('collapse', collapsed.value)
  }
}

/** 显式开/关抽屉（窄屏）。桌面下是空操作 —— 抽屉概念不存在。 */
function openDrawer() {
  if (isMobile.value) mobileDrawerOpen.value = true
}
function closeDrawer() {
  mobileDrawerOpen.value = false
}

const { t } = useLocale()

function closeMobileDrawer() {
  closeDrawer()
}

function handleContentClick() {
  if (isMobile.value && mobileDrawerOpen.value) {
    closeMobileDrawer()
  }
}

const classList = computed(() => [
  'nm-layout',
  {
    'nm-layout--has-sider': resolvedShowSider.value,
    'nm-layout--sider-collapsed': effectiveCollapsed.value,
    'nm-layout--mobile': isMobile.value,
    'nm-layout--drawer-open': mobileDrawerOpen.value,
  },
])

const siderStyle = computed(() => ({
  width: effectiveCollapsed.value
    ? `${resolvedCollapsedWidth.value}px`
    : `${resolvedSiderWidth.value}px`,
}))

/**
 * 对外暴露抽屉控制（2026-11）。
 *
 * 为什么必须暴露：抽屉开关的**唯一**入口是 header 里的折叠按钮，而
 * `show-header={false}` 的页面（示例站的组件总览 / 文档组件就是）根本没有
 * header —— 于是窄屏上 `mobileDrawerOpen` 永远不可能变 true，整站导航
 * 在手机上不可达。这类页面需要一个自己的入口（浮动「目录」按钮、顶栏汉堡…），
 * 让它能命令这个 Layout。
 *
 * 用 ref 而不是只暴露函数：调用方通常要按 `drawerOpen` 渲染遮罩文案/
 * aria-expanded。
 */
defineExpose({
  toggleCollapse,
  openDrawer,
  closeDrawer,
  drawerOpen: mobileDrawerOpen,
  collapsed: effectiveCollapsed,
})
</script>

<template>
  <div :class="classList" :style="{ '--nm-layout-height': height }">
    <!-- Skip navigation link (hidden until focused, for keyboard users) -->
    <a
      class="nm-layout__skip-nav"
      href="#nm-layout-content"
      @click.prevent="
        e => {
          const target = (e.target as HTMLElement)
            ?.closest('.nm-layout')
            ?.querySelector('#nm-layout-content') as HTMLElement | null
          target?.focus()
        }
      "
    >
      <slot name="skip-nav">{{ t('layoutSkipNav') || '跳转到主内容' }}</slot>
    </a>

    <!-- Header -->
    <header v-if="resolvedShowHeader" class="nm-layout__header">
      <div class="nm-layout__header-left">
        <button
          v-if="resolvedShowSider && resolvedCollapsible"
          class="nm-layout__collapse-btn"
          type="button"
          :aria-label="effectiveCollapsed ? t('layoutExpandSider') : t('layoutCollapseSider')"
          @click="toggleCollapse"
        >
          <NeumorphismIcon
            :name="effectiveCollapsed ? 'chevron-right' : 'chevron-left'"
            size="lg"
          />
        </button>
        <slot name="header-left" />
      </div>
      <div class="nm-layout__header-center">
        <slot name="header-center" />
      </div>
      <div class="nm-layout__header-right">
        <slot name="header-right" />
      </div>
    </header>

    <div class="nm-layout__body">
      <!-- Mobile drawer overlay -->
      <transition name="nm-layout-fade">
        <div
          v-if="isMobile && mobileDrawerOpen"
          class="nm-layout__drawer-overlay"
          @click="closeMobileDrawer"
          @touchmove.prevent
        />
      </transition>

      <!-- Sider -->
      <aside
        v-if="resolvedShowSider"
        class="nm-layout__sider"
        role="navigation"
        :aria-label="t('layoutSiderLabel')"
        :class="{
          'nm-layout__sider--drawer': isMobile,
          'nm-layout__sider--open': mobileDrawerOpen,
        }"
        :style="!isMobile ? siderStyle : undefined"
        :aria-hidden="isMobile ? !mobileDrawerOpen : undefined"
      >
        <div class="nm-layout__sider-inner">
          <slot name="sider" :collapsed="effectiveCollapsed" />
        </div>
      </aside>

      <!-- Content -->
      <main
        id="nm-layout-content"
        class="nm-layout__content"
        tabindex="-1"
        @click="handleContentClick"
      >
        <slot />
      </main>
    </div>

    <!-- Footer -->
    <footer v-if="$slots.footer" class="nm-layout__footer">
      <slot name="footer" />
    </footer>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/variables.scss' as *;
@use '@/styles/mixins.scss' as *;

// ---- Skip navigation (visually hidden until focused) ----
.nm-layout__skip-nav {
  position: absolute;
  top: -100%;
  left: 50%;
  transform: translateX(-50%);
  z-index: var(--nm-z-popover);
  padding: var(--nm-spacing-sm) var(--nm-spacing-md);
  background-color: var(--nm-primary-color);
  color: var(--nm-text-on-primary);
  border-radius: 0 0 var(--nm-border-radius-md) var(--nm-border-radius-md);
  font-size: var(--nm-font-base);
  font-weight: 500;
  text-decoration: none;
  transition: top 0.2s ease;

  &:focus {
    top: 0;
    outline: 2px solid var(--nm-primary-color);
    outline-offset: 2px;
  }
}

.nm-layout {
  display: flex;
  flex-direction: column;
  height: var(--nm-layout-height, 100vh);
  overflow: hidden;
  background-color: var(--nm-bg-color);
  @include nm-theme-transition;

  // On mobile, allow full page scroll (drawer mode)
  &--mobile {
    height: auto;
    min-height: 100vh;
    overflow: visible;
  }
}

// ---- Header ----
.nm-layout__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 56px;
  padding: 0 var(--nm-spacing-md);
  flex-shrink: 0;
  background-color: var(--nm-surface-color);
  z-index: var(--nm-z-dropdown);

  @include nm-screen-md {
    height: 64px;
    padding: 0 var(--nm-spacing-lg);
  }
}

.nm-layout__header-left,
.nm-layout__header-right {
  display: flex;
  align-items: center;
  gap: var(--nm-spacing-12);
  flex: 0 0 auto;
}

.nm-layout__header-center {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  min-width: 0;
}

.nm-layout__collapse-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: none;
  border-radius: var(--nm-border-radius-sm);
  cursor: pointer;
  color: var(--nm-text-secondary);
  background: none;
  transition:
    color 0.25s $nm-ease-ambient,
    background-color 0.25s $nm-ease-ambient,
    box-shadow 0.3s $nm-ease-spring,
    transform 0.25s $nm-ease-spring;
  @include nm-raised(1px, 2px);

  @media (hover: hover) {
    &:hover {
      color: var(--nm-text-primary);
      background-color: var(--nm-surface-raised);
      transform: translateY(-1px);
      box-shadow:
        3px 3px 8px var(--nm-shadow-dark),
        -2px -2px 4px var(--nm-shadow-light);
    }
  }

  &:active {
    @include nm-inset(1px, 2px);
    transform: translateY(0);
    transition:
      box-shadow 0.1s $nm-ease-compress,
      transform 0.1s $nm-ease-compress;
  }

  // Icon rotation on collapse state change
  svg {
    transition: transform 0.3s $nm-ease-spring;
  }
}

// ---- Body ----
.nm-layout__body {
  display: flex;
  flex: 1;
  min-height: 0;
  position: relative;
  overflow: hidden;

  .nm-layout--mobile & {
    overflow: visible;
    min-height: auto;
  }
}

// ---- Sider ----
.nm-layout__sider {
  flex-shrink: 0;
  background-color: var(--nm-surface-color);
  transition: width 0.4s $nm-ease-spring;
  overflow: hidden;
  z-index: calc(var(--nm-z-dropdown) - 10);
  height: 100%;

  &:not(&--drawer) {
    border-right: 1px solid var(--nm-border-subtle);
    box-shadow:
      2px 0 8px var(--nm-shadow-dark),
      -1px 0 4px var(--nm-shadow-light);
  }

  &--drawer {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    width: 280px;
    max-width: 85vw;
    z-index: var(--nm-z-dropdown);
    /* dvh：iOS 地址栏收起/展开时 100vh 会比可见区高一个工具条，
       抽屉底部的最后几项会藏到工具栏后面。两行写法，旧浏览器落到 vh。 */
    height: 100vh;
    height: 100dvh;
    transform: translateX(-100%);
    /* 关着的时候必须 `visibility: hidden`（2026-11）：
       只靠 translateX(-100%) 移出屏幕，元素**仍在 tab 序与命中测试里** ——
       键盘 Tab 会跳进看不见的抽屉，读屏也会念它。transition 里带上
       visibility 并给它一个与滑出等长的延迟，滑出动画仍然播完。 */
    visibility: hidden;
    transition:
      transform 0.4s $nm-ease-spring,
      visibility 0s linear 0.4s;
    box-shadow: 8px 0 24px var(--nm-shadow-dark);

    &.nm-layout__sider--open {
      transform: translateX(0);
      visibility: visible;
      /* 打开时立刻可见（延迟 0），否则滑入过程是隐形的 */
      transition:
        transform 0.4s $nm-ease-spring,
        visibility 0s linear 0s;
    }
  }
}

.nm-layout__sider-inner {
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;

  // Subtle inner scrolling shadow hint
  background:
    linear-gradient(var(--nm-surface-color) 30%, rgba(255, 255, 255, 0)),
    linear-gradient(rgba(255, 255, 255, 0), var(--nm-surface-color) 70%) 0 100%,
    radial-gradient(farthest-side at 50% 0, var(--nm-shadow-dark-strong), transparent),
    radial-gradient(farthest-side at 50% 100%, var(--nm-shadow-dark-strong), transparent) 0 100%;
  background-repeat: no-repeat;
  background-size:
    100% 24px,
    100% 24px,
    100% 8px,
    100% 8px;
  background-attachment: local, local, scroll, scroll;
}

// ---- Drawer overlay ----
.nm-layout__drawer-overlay {
  position: fixed;
  inset: 0;
  background-color: var(--nm-overlay-bg);
  z-index: calc(var(--nm-z-dropdown) - 1);
}

.nm-layout-fade-enter-active {
  transition: opacity 0.3s $nm-ease-decelerate;
}
.nm-layout-fade-leave-active {
  transition: opacity 0.2s $nm-ease-accelerate;
}
.nm-layout-fade-enter-from,
.nm-layout-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .nm-layout__sider {
    transition: none;
  }
  .nm-layout__collapse-btn {
    transition: none;
  }
  .nm-layout__collapse-btn svg {
    transition: none;
  }
}

// ---- Content ----
.nm-layout__content {
  position: relative;
  flex: 1;
  min-width: 0;
  overflow-y: auto;

  .nm-layout--mobile & {
    overflow-y: visible;
  }
}

// ---- Footer ----
.nm-layout__footer {
  flex-shrink: 0;
  padding: var(--nm-spacing-md);
  text-align: center;
  color: var(--nm-text-secondary);
  font-size: var(--nm-font-md);

  @include nm-screen-md {
    padding: var(--nm-spacing-20) var(--nm-spacing-lg);
  }
}
</style>
