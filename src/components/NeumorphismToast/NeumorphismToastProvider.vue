<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, provide } from 'vue'
import { useToast, ToastInjectionKey } from '@/composables/useToast'
import { useLocale } from '@/composables/useLocale'
import { useNeumorphismSetup } from '@/extensions/createComponent'
import { useZIndex } from '@/composables/useZIndex'
import type { ToastType, ToastPosition, ToastItem, ToastOptions } from '@/composables/useToast'
import NeumorphismIcon from '@/components/NeumorphismIcon/NeumorphismIcon.vue'

export type { ToastType, ToastPosition, ToastItem, ToastOptions }

export interface NeumorphismToastProviderProps {
  position?: ToastPosition
  maxCount?: number
  closeLabel?: string
}

const props = withDefaults(defineProps<NeumorphismToastProviderProps>(), {
  closeLabel: '',
})

const { config, resolveProp } = useNeumorphismSetup()

const resolvedPosition = computed(() =>
  resolveProp(props.position, config.value.toast?.position, 'top-right')
)
const resolvedMaxCount = computed(() =>
  resolveProp(props.maxCount, config.value.toast?.maxCount, 5)
)

const { t } = useLocale()
const resolvedCloseLabel = computed(() => props.closeLabel || t('toastClose'))

// Use headless toast composable for all behavioral logic.
// Expose the instance via provide so descendant useToast() callers share
// this queue and their notifications are actually rendered here.
const { getZIndex } = useZIndex()
const toastZIndex = computed(() => getZIndex('toast'))
const toastApi = useToast({
  maxCount: resolvedMaxCount.value,
})
provide(ToastInjectionKey, toastApi)
const { toasts, addToast, removeToast, clearAll } = toastApi

defineExpose({ addToast, removeToast, clearAll, toasts })

// Escape 关闭最新一条 toast（逐次、由新到旧）。
// 不再「清空全部」：一是与「浮层 Esc 关闭自身」的语义对齐（不殃及其他浮层场景），
// 二是避免与 Modal 等同时按下 Esc 时把全部 toast 一并抹掉。
function handleEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  const last = toasts.value[toasts.value.length - 1]
  if (last) removeToast(last.id)
}

onMounted(() => {
  document.addEventListener('keydown', handleEscape)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', handleEscape)
})

/** 最新一条 toast 的可访问性播报文本（新增时更新，leaving 不打扰）。 */
const latestAnnounce = computed(() => {
  const active = toasts.value.filter(t => !t.leaving)
  return active.length > 0 ? active[active.length - 1].message : ''
})

const classList = computed(() => [
  'nm-toast-container',
  `nm-toast-container--${resolvedPosition.value}`,
])
</script>

<template>
  <teleport to="body">
    <!-- 屏幕阅读器播报区：最新一条 toast 的文本（此前为空占位死代码）。 -->
    <div aria-live="assertive" aria-atomic="true" class="nm-sr-only">{{ latestAnnounce }}</div>
    <div :class="classList" :style="{ zIndex: toastZIndex }">
      <transition-group name="nm-toast-list">
        <!-- @slot Custom toast item rendering. Bind: toast -->
        <slot
          v-for="(toast, index) in toasts"
          :key="toast.id"
          name="toast-item"
          :toast="toast"
          :remove="() => removeToast(toast.id)"
        >
          <div
            class="nm-toast"
            :class="[`nm-toast--${toast.type}`, { 'nm-toast--leaving': toast.leaving }]"
            :style="{ '--nm-toast-depth': toasts.length - 1 - index }"
            :role="toast.type === 'error' || toast.type === 'warning' ? 'alert' : 'status'"
          >
            <span class="nm-toast__icon">
              <NeumorphismIcon v-if="toast.type === 'success'" name="check" size="lg" />
              <NeumorphismIcon v-else-if="toast.type === 'error'" name="circle-close" size="lg" />
              <NeumorphismIcon v-else-if="toast.type === 'warning'" name="warning" size="lg" />
              <NeumorphismIcon v-else name="circle-info" size="lg" />
            </span>
            <span class="nm-toast__message">{{ toast.message }}</span>
            <button
              v-if="toast.closable"
              class="nm-toast__close"
              :aria-label="resolvedCloseLabel"
              type="button"
              @click="removeToast(toast.id)"
            >
              <NeumorphismIcon name="close" size="sm" />
            </button>
          </div>
        </slot>
      </transition-group>
    </div>
  </teleport>
</template>

<style scoped lang="scss">
@use '@/styles/variables.scss' as *;
@use '@/styles/mixins.scss' as *;

.nm-toast-container {
  position: fixed;
  z-index: var(--nm-z-toast);
  display: flex;
  flex-direction: column;
  gap: var(--nm-toast-gap);
  pointer-events: none;
  // 安全区：容器贴在视口边缘（top/bottom: 0），不垫安全区时底部 toast 被
  // iPhone Home 指示条压住、顶部 toast 压在 Dynamic Island / 状态栏下。
  // 只按方位加，避免四条边都多出内边距把居中档挤偏。
  padding: var(--nm-spacing-md);

  &--top-left,
  &--top-right,
  &--top-center {
    padding-top: calc(var(--nm-spacing-md) + env(safe-area-inset-top, 0px));
  }

  &--bottom-left,
  &--bottom-right,
  &--bottom-center {
    padding-bottom: calc(var(--nm-spacing-md) + env(safe-area-inset-bottom, 0px));
  }

  &--top-left,
  &--bottom-left {
    padding-left: calc(var(--nm-spacing-md) + env(safe-area-inset-left, 0px));
  }

  &--top-right,
  &--bottom-right {
    padding-right: calc(var(--nm-spacing-md) + env(safe-area-inset-right, 0px));
  }

  &--top-left {
    top: 0;
    left: 0;
  }
  &--top-right {
    top: 0;
    right: 0;
  }
  &--top-center {
    top: 0;
    left: 50%;
    transform: translateX(-50%);
  }
  &--bottom-left {
    bottom: 0;
    left: 0;
    flex-direction: column-reverse;
  }
  &--bottom-right {
    bottom: 0;
    right: 0;
    flex-direction: column-reverse;
  }
  &--bottom-center {
    bottom: 0;
    left: 50%;
    transform: translateX(-50%);
    flex-direction: column-reverse;
  }
}

.nm-toast {
  display: flex;
  align-items: center;
  gap: var(--nm-toast-gap);
  padding: var(--nm-toast-padding-y) var(--nm-toast-padding-x);
  pointer-events: auto;
  min-width: var(--nm-toast-min-width);
  max-width: var(--nm-toast-max-width);
  background-color: var(--nm-surface-color);
  border-radius: var(--nm-border-radius-md);
  @include nm-raised(4px, 12px);
  @include nm-theme-transition;

  &--success .nm-toast__icon {
    color: var(--nm-color-success);
  }
  &--error .nm-toast__icon {
    color: var(--nm-color-error);
  }
  &--warning .nm-toast__icon {
    color: var(--nm-color-warning);
  }
  &--info .nm-toast__icon {
    color: var(--nm-primary-color);
  }

  &--leaving {
    opacity: 0;
    transform: translateX(20px);
  }
}

.nm-toast__icon {
  display: flex;
  flex-shrink: 0;
}

.nm-toast__message {
  flex: 1;
  font-size: var(--nm-font-base);
  color: var(--nm-text-primary);
  line-height: 1.4;
}

.nm-toast__close {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  padding: var(--nm-spacing-2xs);
  border: none;
  background: none;
  color: var(--nm-text-placeholder);
  cursor: pointer;
  border-radius: var(--nm-border-radius-xs);
  transition:
    color 0.2s ease,
    transform 0.25s $nm-ease-spring,
    background-color 0.2s ease;

  // 触屏：~18px → 44×44 命中热区（视觉不变）
  @include nm-touch-target;

  @media (hover: hover) {
    &:hover {
      color: var(--nm-text-primary);
      background-color: var(--nm-surface-raised);
      transform: rotate(90deg);
    }
  }

  &:active {
    transform: rotate(90deg) scale(0.85);
  }

  @include nm-focus-ring;
}

// Toast list transitions — position-aware elastic entrance
.nm-toast-list-enter-active {
  transition: all 0.35s $nm-ease-spring;
}
.nm-toast-list-leave-active {
  transition: all 0.2s $nm-ease-accelerate;
}

.nm-toast-container--top-right .nm-toast-list-enter-from,
.nm-toast-container--bottom-right .nm-toast-list-enter-from {
  opacity: 0;
  transform: translateX(40px) scale(0.95);
}

.nm-toast-container--top-left .nm-toast-list-enter-from,
.nm-toast-container--bottom-left .nm-toast-list-enter-from {
  opacity: 0;
  transform: translateX(-40px) scale(0.95);
}

.nm-toast-container--top-center .nm-toast-list-enter-from,
.nm-toast-container--bottom-center .nm-toast-list-enter-from {
  opacity: 0;
  transform: translateY(-20px) scale(0.95);
}

.nm-toast-list-leave-to {
  opacity: 0;
  transform: translateX(30px) scale(0.95);
}

// ── 移动端（<768px）：多条消息叠成一摞，不再竖着排一列 ───────────────────
//
// 窄屏一条 toast 约 72px 高，来 4 条就是 350px（844 高的视口占掉四成），
// 顶栏下面整块被盖住。这里把同格叠放：最新一条（depth 0）完整显示在最前，
// 更早的每一层向下错开 8px、横向缩 4%，只露一条边。
// 深度 `--nm-toast-depth` 由模板按队列下标倒着写（0 = 最新）。
@include nm-screen-below-md {
  .nm-toast-container {
    display: grid;
    // 列宽用 auto（=内容最宽的一条）：`minmax(0, 1fr)` 在 left:50% 的
    // 收缩到内容宽度（shrink-to-fit）里会塌成「可用宽度的一半」（实测 348 → 195）。
    grid-template-columns: auto;
  }

  // 顶 / 底两族错开方向相反：顶部的往下露边（不压顶栏），底部的往上露边。
  .nm-toast-container--top-left .nm-toast,
  .nm-toast-container--top-right .nm-toast,
  .nm-toast-container--top-center .nm-toast {
    --nm-toast-stack-dir: 1;
  }

  .nm-toast-container--bottom-left .nm-toast,
  .nm-toast-container--bottom-right .nm-toast,
  .nm-toast-container--bottom-center .nm-toast {
    --nm-toast-stack-dir: -1;
  }

  .nm-toast {
    grid-area: 1 / 1;
    transform: translateY(calc(var(--nm-toast-depth, 0) * 8px * var(--nm-toast-stack-dir, 1)))
      scaleX(calc(1 - var(--nm-toast-depth, 0) * 0.04));
    // 越深越靠后（层叠顺序）
    z-index: calc(1000 - var(--nm-toast-depth, 0));
  }

  // 离场：窄屏下不再横向滑出（会从叠层里横着飘），改为原位淡出并微微缩小。
  // 两个类 = 压得住上面那条 .nm-toast 的 transform。
  .nm-toast.nm-toast-list-leave-to {
    opacity: 0;
    transform: translateY(calc(var(--nm-toast-depth, 0) * 8px * var(--nm-toast-stack-dir, 1)))
      scaleX(calc(1 - var(--nm-toast-depth, 0) * 0.04)) scale(0.95);
  }
}

@keyframes nm-toast-icon-pop {
  0% {
    transform: scale(0) rotate(-30deg);
  }
  60% {
    transform: scale(1.2) rotate(5deg);
  }
  100% {
    transform: scale(1) rotate(0deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .nm-toast {
    transition: none;
  }
  .nm-toast .nm-toast__icon svg {
    animation: none;
  }
  .nm-toast__close {
    transition: none;
  }
}

// Screen-reader-only utility for the dedicated live region
.nm-sr-only {
  position: fixed;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
  pointer-events: none;
  z-index: -1;
}
</style>
