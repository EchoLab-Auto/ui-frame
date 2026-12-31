<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { provideTheme } from '../src/composables/useTheme'
import { useTouchDevice } from '../src/composables/useTouchDevice'

const route = useRoute()
const router = useRouter()

// ---- 全局主题（Provide 给整个组件树） ----
const themeContext = provideTheme()
const themeValue = themeContext.theme
const isDark = themeContext.isDark

/**
 * 窄屏判定走库的 `useTouchDevice`（与 `nm-screen-below-md` 的 767.98px 同源）。
 * 它的初值自 2026-11 起是**同步**求出的，所以首帧就是正确形态，
 * 不会先画一遍五栏顶栏再跳。
 */
const { isMobile } = useTouchDevice()

const navItems = [
  { path: '/components', label: '组件总览' },
  { path: '/layout', label: '排版系统' },
  { path: '/doc', label: '文档组件' },
  { path: '/chat', label: '聊天组件' },
  { path: '/color-gamut', label: '色彩能力' },
  { path: '/voice', label: '语音输入' },
]

/**
 * 窄屏导航抽屉。
 *
 * ## 为什么不能把 5 个链接留在顶栏里（2026-11 实测）
 *
 * 375px 下实测：品牌（logo 28 + `@echolab-auto/ui-frame` 文本 188px）
 * 已经吃掉 240px，5 个链接被 flex 压成 **42px 宽、92px 高**（中文按字竖排，
 * 溢出 56px 高的顶栏上下各 18px），主题切换被挤到 `left: 498` —— 视口只有
 * 375px，**完全不可达**。而 `documentElement.scrollWidth` 仍是 375，
 * 因为根上有 `overflow: hidden`：这不是"能横滑"，是**被裁掉**。
 *
 * 所以窄屏改成「品牌 + 汉堡」，导航整体进抽屉（复用库的 NeumorphismDrawer，
 * 自带遮罩、Esc、焦点管理）。桌面一切不变。
 */
const navOpen = ref(false)

/** 窄屏顶栏当前页标题：手机上没有横向导航条，必须让人知道"我在哪"。 */
const currentLabel = computed(() => navItems.find(i => i.path === route.path)?.label ?? '组件展示')

function go(path: string) {
  navOpen.value = false
  void router.push(path)
}

// 桌面 ↔ 窄屏切换时收掉抽屉：否则回到桌面会留一个没有意义的遮罩状态。
watch(isMobile, m => {
  if (!m) navOpen.value = false
})
</script>

<template>
  <div class="showcase-root" :data-theme="isDark ? 'dark' : undefined">
    <!-- Top nav bar — simple fixed bar, NOT a NeumorphismLayout header -->
    <header class="top-bar">
      <span class="brand">
        <NeumorphismLogo
          mode="wave"
          :width="28"
          :floating="false"
          aria-label="@echolab-auto/ui-frame logo"
        />
        <!-- 窄屏不放全名（188px 宽，占满半屏）：品牌名是"这是什么"，
             手机上更重要的是"我在哪一页"，所以让位给页名。 -->
        <span v-if="!isMobile" class="brand-name">@echolab-auto/ui-frame</span>
        <span v-else class="brand-name brand-name--page">{{ currentLabel }}</span>
      </span>

      <nav v-if="!isMobile" class="top-nav">
        <router-link
          v-for="item in navItems"
          :key="item.path"
          :to="item.path"
          class="top-nav-link"
          :class="{ 'top-nav-link--active': route.path === item.path }"
        >
          {{ item.label }}
        </router-link>
      </nav>

      <NeumorphismThemeToggle v-model="themeValue" :size="5" />

      <!-- 窄屏导航入口（汉堡）。44×44 触控区，视觉与顶栏其它元素同族。 -->
      <button
        v-if="isMobile"
        type="button"
        class="nav-toggle"
        data-example-nav-toggle
        aria-label="打开导航"
        :aria-expanded="navOpen"
        @click="navOpen = !navOpen"
      >
        <NeumorphismIcon :name="navOpen ? 'close' : 'list'" size="lg" />
      </button>
    </header>

    <!-- 窄屏导航抽屉 -->
    <NeumorphismDrawer v-if="isMobile" v-model="navOpen" position="left" title="导航" width="82%">
      <nav class="drawer-nav" aria-label="站点导航">
        <button
          v-for="item in navItems"
          :key="item.path"
          type="button"
          class="drawer-nav__item"
          :class="{ 'drawer-nav__item--active': route.path === item.path }"
          :aria-current="route.path === item.path ? 'page' : undefined"
          @click="go(item.path)"
        >
          {{ item.label }}
        </button>
      </nav>
    </NeumorphismDrawer>

    <!-- Page content — each page manages its own Layout -->
    <main class="page-content">
      <router-view />
    </main>
  </div>
</template>

<style scoped lang="scss">
@use '../src/styles/mixins.scss' as *;

.showcase-root {
  display: flex;
  flex-direction: column;
  /* dvh 优先（2026-11）：`100vh` 在 iOS Safari 上是"大视口"，地址栏可见时
     比真实可见区高一个工具条 —— 而这里 `overflow: hidden`，多出来的部分
     就是**够不到的空白**。两行写法，旧浏览器落到 vh。 */
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  background-color: var(--nm-bg-color);
  color: var(--nm-text-primary);
  transition:
    background-color var(--nm-transition-slow),
    color var(--nm-transition-slow);

  /* 窄屏改为「外壳让位」：页面整体交给文档滚动，根容器不再锁 100dvh。
     ⚠️ 这条是手机端"整页不能滚"的修复（2026-11 实测）：原先根是
     `height: 100dvh; overflow: hidden`，而 NeumorphismLayout 在窄屏
     主动变成 `height: auto; min-height: 100vh`（整页滚动是它的正确设计）。
     两者叠加 = 内容 7948px 高被塞进 812px 的裁切框，`scrollHeight` 恒等于
     `innerHeight` → **手指怎么划都不动，第一屏以下全部看不到**。
     窄屏不裁切 + 高度 auto，滚动交还给文档。 */
  @include nm-screen-below-md {
    height: auto;
    min-height: 100vh;
    min-height: 100dvh;
    overflow: visible;
  }
}

// ---- Top navigation bar (not a NeumorphismLayout header) ----
.top-bar {
  display: flex;
  align-items: center;
  height: 56px;
  padding: 0 16px;
  flex-shrink: 0;
  gap: 16px;
  background-color: var(--nm-surface-color);
  z-index: 100;

  /* 窄屏：贴到顶部安全区之下（刘海 / 灵动岛），左右留出横屏刘海的内缩。 */
  @include nm-screen-below-md {
    position: sticky;
    top: 0;
    gap: 10px;
    padding: env(safe-area-inset-top, 0px) max(12px, env(safe-area-inset-right, 0px)) 0
      max(12px, env(safe-area-inset-left, 0px));
    height: calc(56px + env(safe-area-inset-top, 0px));
  }

  @media (min-width: 768px) {
    height: 64px;
    padding: 0 24px;
  }
}

.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.3px;
  white-space: nowrap;

  /* 窄屏允许收缩（长页名要打省略号，而不是把汉堡推出屏幕） */
  @include nm-screen-below-md {
    min-width: 0;
    flex: 1 1 auto;
  }
}

.brand-name {
  line-height: 1;

  &--page {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 15px;
    font-weight: 600;
  }
}

.top-nav {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
}

.top-nav-link {
  display: block;
  padding: 6px 14px;
  font-size: 14px;
  font-weight: 500;
  color: var(--nm-text-secondary);
  text-decoration: none;
  border-radius: var(--nm-border-radius-md);
  transition: all var(--nm-transition-fast);

  &:hover {
    color: var(--nm-text-primary);
    background-color: var(--nm-surface-raised);
  }

  &--active {
    color: var(--nm-primary-color);
    font-weight: 600;
    background-color: var(--nm-surface-raised);
  }
}

// ---- 窄屏：汉堡 + 抽屉导航 ----
.nav-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  padding: 0;
  border: none;
  border-radius: var(--nm-border-radius-sm);
  background: none;
  color: var(--nm-text-primary);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;

  &:active {
    background-color: var(--nm-surface-raised);
  }
}

.drawer-nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
}

.drawer-nav__item {
  /* 44px 是 iOS HIG 的下限；示例站原来的 `.top-nav-link` 只有 ~32px。 */
  display: flex;
  align-items: center;
  min-height: 48px;
  padding: 0 14px;
  border: none;
  border-radius: var(--nm-border-radius-md);
  background: none;
  color: var(--nm-text-secondary);
  font-size: 15px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;

  &--active {
    color: var(--nm-primary-color);
    font-weight: 600;
    background-color: var(--nm-surface-raised);
  }
}

// ---- Page content fills remaining space ----
// display:flex so child pages fill via flex:1 (no fragile percentage heights)
.page-content {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;

  /* 窄屏：布局变成"内容多高就多高"，不得再被父级 flex 高度锁住。 */
  @include nm-screen-below-md {
    flex: 0 0 auto;
    min-height: auto;
  }
}
</style>
