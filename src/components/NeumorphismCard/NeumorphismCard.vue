<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useNeumorphismSetup } from '@/extensions/createComponent'
import { useCardAsciiMotion } from '@/composables/useCardAsciiMotion'
import { glassClassNames, normalizeGlass, type GlassVariant } from '@/utils/glass'
import { squircleClipPath } from '@/utils/squircle'

export type CardVariant = 'raised' | 'pressed'
export type CardDepth = 'shallow' | 'medium' | 'deep' | 'very-deep'

/**
 * 玻璃拟态档位——与按钮等其它组件共用 `GlassVariant`（见 `@/utils/glass`）。
 *
 * 与 `elevation` 正交：玻璃只替换「表面材质」，台阶高度模型仍由 `elevation` 决定
 * （档位定阴影方向、`|elevation|` 定强度）。
 */
export type CardGlass = GlassVariant

/**
 * 卡面动态效果。
 *
 * 目前只有一种：`'ascii'` —— 彩色 ASCII 字符波，用字形疏密表达亮度，作为**背景**
 * 铺在内容之下（见 `useCardAsciiMotion`）。`true` 是它的简写。
 *
 * 刻意不做成开放字符串：每种效果都要自带一套调度、降级与配色，松散的字符串
 * 会让「传错了但没报错、只是什么都不显示」变成常态，所以类型收窄到枚举。
 */
export type CardMotion = 'ascii'

/** `true` 归一为 `'ascii'`；未开 / 非法值一律当关闭 */
function normalizeMotion(value: boolean | CardMotion | undefined): CardMotion | false {
  if (value === true) return 'ascii'
  return value === 'ascii' ? 'ascii' : false
}

/**
 * Card elevation — unified step-height model:
 *
 *   "台阶" (step) metaphor:
 *     - 台阶底部 (bottom) = the background surface (0)
 *     - 台阶顶部 (top)    = where the card sits
 *
 *   top > 0  → card sits above the surface (raised / convex shadow)
 *   top < 0  → card sits below the surface (pressed / concave shadow)
 *   top = 0  → flush with the surface (flat)
 *
 *   |top|    → determines shadow intensity (1–4)
 *
 *   Hover temporarily shifts `top`:
 *     bulge  → top += 2  (card pushes further out)
 *     sink   → top -= 2  (card sinks further in)
 */
export interface NeumorphismCardProps {
  /**
   * Elevation (step top) relative to the surface.
   *   positive = raised, negative = pressed, 0 = flush.
   *   Magnitude 1–4 controls shadow intensity.
   */
  elevation?: number
  /** @deprecated Use `elevation` instead. Positive = raised, negative = pressed. */
  variant?: CardVariant
  /** @deprecated Use `elevation` magnitude (1–4) instead. */
  depth?: CardDepth
  /**
   * 圆角半径（px，直接就是像素值）。
   *
   * 例：`0` 直角、`8` 紧凑、`24`（默认）、`40` 胶囊感。
   * 支持全局配置 `card.radius` 级联；组件把它写到 `--nm-card-radius`，样式侧
   * 消费该变量，所以消费方也能用 CSS 覆盖（见 `.nm-card` 规则）。
   */
  radius?: number
  /** Whether the card has no padding */
  noPadding?: boolean
  /**
   * Hover effect:
   *   - `true` or `'bulge'` — elevation increases (card swells outward)
   *   - `'sink'` — elevation decreases (card sinks inward)
   */
  hoverable?: boolean | 'bulge' | 'sink'
  /**
   * 玻璃拟态：磨砂玻璃 + 背景模糊。
   *   - `true` / `'float'` — 悬浮磨砂玻璃（环境投影 + 亮边；hover 抬升）
   *   - `'raised'`         — 磨砂玻璃上的凸起双阴影，强度跟随 `elevation`
   *   - `'pressed'`        — 磨砂玻璃上的凹陷内阴影，强度跟随 `|elevation|`
   *
   * 需置于有色背景 / 图片之上才能看到半透明与模糊效果。
   */
  glass?: boolean | CardGlass
  /**
   * 超椭圆圆角（可选）：`true` = 默认指数 2.5；`number` = 自定义指数。
   *
   * 关闭（`false`，默认）时卡片的角是 CSS `border-radius` 的**圆弧**；
   * 开启后改由 `clip-path: path()` 画超椭圆（连续曲率），曲线与设备屏幕角同族 ——
   * 圆弧贴超椭圆会在 45° 附近错位（实测最优半径仍差 2.3px）。
   *
   * 半径取卡片**当前生效的** `border-radius`（即 `radius` prop / 全局配置 /
   * 消费方 CSS 覆盖之后的值），所以「角形状」与「角大小」互不干扰。
   * 注意：开启后 `border-radius` 会被置 0（clip 与圆角是取交集关系，留着会把
   * 超椭圆又裁回圆角矩形）。
   */
  squircle?: boolean | number
  /**
   * 自定义轮廓（任意 `clip-path` 值，典型如 `path("…")`）。给了就以它为准，
   * `squircle` 与 `border-radius` 都让位（同样会把圆角置 0）。
   *
   * 用于「角形状无法用等半径超椭圆表达」的场景 —— 例如会话输入区要贴合设备
   * 屏幕角：下角是屏幕超椭圆的**偏移曲线**、上角取剩余高度，四角并不对称，
   * 由消费方用 `sampleCornerOffset()` 算好后传进来。
   */
  clipPath?: string
  /**
   * 卡面动态效果：`'ascii'`（或简写 `true`）= 彩色 ASCII 字符波底纹。
   *
   * 铺在内容**之下**、`pointer-events: none`，不拦截任何交互；指针划过会带起
   * 涟漪。`prefers-reduced-motion: reduce` 时自动降级成一张静止画面。
   */
  motion?: boolean | CardMotion
}

/**
 * 布局契约（支持而非实现）：卡片的 class/style/attrs 透传到根节点，
 * 父级容器可以经自定义类为卡片施加任意布局（flex 高度分配、网格等）。
 * 卡片自身不内置任何布局模式——布局策略属于消费方（高内聚、可插拔）。
 *
 * 例（Panel 右侧边栏卡片栈）：
 *   <NeumorphismCard glass class="rail-card" :style="{ flexGrow }" />
 *   .rail-card { display: flex; flex-direction: column; min-height: 0; }
 *   .rail-card > .nm-card__body { flex: 1; min-height: 0; overflow-y: auto; }
 */

// Map old variant+depth to unified elevation
const DEPTH_TO_MAGNITUDE: Record<CardDepth, number> = {
  shallow: 1,
  medium: 2,
  deep: 3,
  'very-deep': 4,
}

const props = withDefaults(defineProps<NeumorphismCardProps>(), {
  hoverable: undefined,
  noPadding: false,
  // 默认留 undefined，让全局配置 card.glass 有机会生效
  glass: undefined,
  squircle: false,
  clipPath: undefined,
  // 动态效果默认关：它是纯装饰，默认开等于给每一张卡加一层 canvas 与一条 rAF
  motion: false,
})

const { config, resolveProp } = useNeumorphismSetup()

/** 默认圆角（px）——等价于原先的 `'large'` 档（`--nm-border-radius-lg` = 24px） */
const DEFAULT_RADIUS = 24

/**
 * 圆角（px）：`prop` → 全局配置 `card.radius` → 24 逐级兜底。
 *
 * 负值在 CSS 里是非法值（整条 `border-radius` 声明会被丢弃），`NaN` 更会直接
 * 拼出 `NaNpx`；这里统一夹到 0 / 退回默认，让「传错值」的表现可预期而不是玄学。
 */
const resolvedRadius = computed(() => {
  const px = resolveProp(props.radius, config.value.card?.radius, DEFAULT_RADIUS)
  return Number.isFinite(px) ? Math.max(0, px) : DEFAULT_RADIUS
})
/** `true` 归一为 `'float'`（旧布尔语义的等价档） */
const resolvedGlass = computed<CardGlass | false>(() =>
  normalizeGlass(resolveProp(props.glass, config.value.card?.glass, undefined))
)
const resolvedHoverable = computed(() =>
  resolveProp(props.hoverable, config.value.card?.hoverable, false)
)

const elevation = computed<number>(() => {
  if (props.elevation !== undefined) return props.elevation
  // Backward-compatible: compute from variant + depth
  const mag = DEPTH_TO_MAGNITUDE[props.depth ?? 'medium']
  return props.variant === 'pressed' ? -mag : mag
})

// ============================================================
//  超椭圆轮廓（可选）
// ============================================================

/** 卡片 `squircle: true` 时用的默认指数（iOS 屏角实测 2.42~2.54） */
const DEFAULT_SQUIRCLE_EXPONENT = 2.5

const rootRef = ref<HTMLElement | null>(null)
/** 实测盒尺寸 + 生效圆角（圆角的取法见 measure） */
const box = ref({ width: 0, height: 0, radius: 0 })

// ============================================================
//  卡面动态效果（可选）
// ============================================================

const resolvedMotion = computed(() => normalizeMotion(props.motion))
const motionEnabled = computed(() => resolvedMotion.value !== false)
const motionRef = ref<HTMLCanvasElement | null>(null)

/** 淡出时长（ms）。**必须与样式里 `.nm-card__motion` 的 transition 时长一致**。 */
const MOTION_FADE_MS = 480

/**
 * canvas 的挂载 / 淡出，与 `motionEnabled` 分开两层。
 *
 * 让 `v-if` 直连开关会把收场做成「关灯」：波还在动，画布一帧之内消失。这里多留一档
 * ——关闭时先把画布淡出（内容停在最后一帧），淡完再摘元素；淡出期间重新开启就原地接回。
 * reduced-motion 下样式把过渡压成 0，等价于立即消失，正是该场景要的。
 */
const motionVisible = ref(false)
const motionFading = ref(false)
let motionFadeTimer: ReturnType<typeof setTimeout> | undefined

watch(
  motionEnabled,
  on => {
    if (motionFadeTimer !== undefined) {
      clearTimeout(motionFadeTimer)
      motionFadeTimer = undefined
    }
    if (on) {
      motionVisible.value = true
      motionFading.value = false
      return
    }
    if (!motionVisible.value) return
    motionFading.value = true
    motionFadeTimer = setTimeout(() => {
      motionVisible.value = false
      motionFading.value = false
      motionFadeTimer = undefined
    }, MOTION_FADE_MS)
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  if (motionFadeTimer !== undefined) {
    clearTimeout(motionFadeTimer)
    motionFadeTimer = undefined
  }
})

// 渲染循环整个交给组合式函数：这里只负责「开关」与「往哪儿画」，
// 调度（rAF / 视口 / 尺寸 / 主题 / 降级）都是它自己的事，组件不再长第二套。
useCardAsciiMotion({ canvas: motionRef, host: rootRef, active: motionEnabled })
const squircleEnabled = computed(() => props.squircle !== false && props.squircle !== undefined)

/**
 * 量盒尺寸与"生效圆角"。
 *
 * 圆角优先读计算值 —— 消费方可能用更高特异性的选择器覆盖 `border-radius`
 * （`.wrap .nm-card { border-radius: 12px }`），轮廓得跟着那条曲线走。
 *
 * 读不到（0）时不是"缓存上一次"，而是退回组件自己持有的 `radius`：开启轮廓后
 * 我们会把 `border-radius` 置 0（clip 与圆角取交集，留着会把超椭圆又裁回圆角
 * 矩形），此时计算值 0 表达的是"我们自己清零了"，不是真实意图。
 *
 * 早先这里缓存过上一次的非零值，那是 `radius` 还是离散档位的年代的权宜之计；
 * 现在 `radius` 是连续数字（滑块可以实时拖），缓存只会让"改成 0"失灵。
 */
function measure(): void {
  const el = rootRef.value
  if (!el || typeof window === 'undefined') return
  const rect = el.getBoundingClientRect()
  const rawRadius = Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0
  const radius = rawRadius > 0 ? rawRadius : resolvedRadius.value
  if (
    box.value.width !== rect.width ||
    box.value.height !== rect.height ||
    box.value.radius !== radius
  ) {
    box.value = { width: rect.width, height: rect.height, radius }
  }
}

const clipValue = computed<string | undefined>(() => {
  if (props.clipPath) return props.clipPath
  if (!squircleEnabled.value) return undefined
  const { width, height, radius } = box.value
  if (width < 1 || height < 1 || radius < 0.5) return undefined
  const exponent =
    props.squircle === true
      ? DEFAULT_SQUIRCLE_EXPONENT
      : Number(props.squircle) || DEFAULT_SQUIRCLE_EXPONENT
  return squircleClipPath({ width, height, radius, exponent })
})

/**
 * 根节点的内联自定义属性：
 * - `--nm-card-clip`：超椭圆 / 自定义轮廓（见上）。
 * - `--nm-card-radius`：圆角半径（px）。走变量而不是直接写 `border-radius`，
 *   是为了让「轮廓开启时强制圆角归零」的 `!important` 规则继续成立，也让消费方
 *   仍可在样式表里整体覆盖圆角（`.wrap .nm-card { border-radius: … }`）。
 * 样式侧见 `.nm-card { border-radius: var(--nm-card-radius, 24px) }`。
 */
const rootStyle = computed(() => {
  const style: Record<string, string> = {
    '--nm-card-radius': `${resolvedRadius.value}px`,
  }
  if (clipValue.value) style['--nm-card-clip'] = clipValue.value
  return style
})

let observer: ResizeObserver | null = null

function observe(): void {
  const el = rootRef.value
  if (!el || typeof ResizeObserver === 'undefined') return
  observer?.disconnect()
  observer = new ResizeObserver(() => measure())
  observer.observe(el)
}

onMounted(() => {
  if (!squircleEnabled.value) return
  measure()
  observe()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})

// 运行期开关（如响应式布局在窄/宽屏切换形状）：开则重新测量并开始观察
watch(squircleEnabled, on => {
  if (on) {
    measure()
    observe()
  } else {
    observer?.disconnect()
    observer = null
  }
})

/**
 * 半径变化也要重测。
 *
 * `ResizeObserver` 只盯盒子尺寸：改 `radius` 时盒尺寸不变，不会触发回调，轮廓
 * 就停在首次测量出来的那个半径上 —— 也就是「拖半径、轮廓不动」。半径已是连续
 * 的 px 值（滑块实时改它），这个坑比档位时代明显得多。
 * `flush: 'post'`：等组件把新的 `--nm-card-radius` 写进 DOM 之后再读计算值。
 */
watch(
  resolvedRadius,
  () => {
    if (squircleEnabled.value) measure()
  },
  { flush: 'post' }
)

const classList = computed(() => [
  'nm-card',
  `nm-card--elevation-${elevation.value}`,
  {
    ...Object.fromEntries(glassClassNames('nm-card', resolvedGlass.value).map(c => [c, true])),
    'nm-card--no-padding': props.noPadding,
    'nm-card--hoverable': !!resolvedHoverable.value,
    'nm-card--hover-bulge': resolvedHoverable.value === true || resolvedHoverable.value === 'bulge',
    'nm-card--hover-sink': resolvedHoverable.value === 'sink',
    'nm-card--clipped': !!clipValue.value,
    // 用 motionVisible：淡出期间画布还在 DOM 里，定位上下文不能先撤（否则画布会跑位）
    'nm-card--motion': motionVisible.value,
  },
])
</script>

<template>
  <div ref="rootRef" :class="classList" :style="rootStyle">
    <canvas
      v-if="motionVisible"
      ref="motionRef"
      class="nm-card__motion"
      :class="{ 'nm-card__motion--fading': motionFading }"
      aria-hidden="true"
    />
    <div v-if="$slots.header" class="nm-card__header">
      <slot name="header" />
    </div>
    <div class="nm-card__body">
      <slot />
    </div>
    <div v-if="$slots.footer" class="nm-card__footer">
      <slot name="footer" />
    </div>
  </div>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '@/styles/variables.scss' as *;

// ============================================================
//  Unified elevation shadow map
//
//  Each |elevation| level defines:
//    ambient — subtle occlusion that anchors the card
//    dark    — (offset, blur) for the directional dark shadow
//    light   — (offset, blur) for the edge highlight
// ============================================================
$elevation-shadows: (
  0: (
    ambient: none,
    dark-offset: 0,
    dark-blur: 0,
    light-offset: 0,
    light-blur: 0,
  ),
  1: (
    ambient: 0 1px 2px var(--nm-shadow-ambient-sm),
    dark-offset: 4px,
    dark-blur: 10px,
    light-offset: -2px,
    light-blur: 6px,
  ),
  2: (
    ambient: 0 2px 4px var(--nm-shadow-ambient-lg),
    dark-offset: 8px,
    dark-blur: 20px,
    light-offset: -4px,
    light-blur: 12px,
  ),
  3: (
    ambient: 0 4px 8px var(--nm-shadow-ambient-xl),
    dark-offset: 12px,
    dark-blur: 28px,
    light-offset: -6px,
    light-blur: 16px,
  ),
  4: (
    ambient: 0 6px 12px var(--nm-shadow-ambient-2xl),
    dark-offset: 16px,
    dark-blur: 36px,
    light-offset: -8px,
    light-blur: 20px,
  ),
);

/// Emit a raised (convex) shadow for the given |elevation| magnitude.
@mixin nm-card-raised($level) {
  $s: map.get($elevation-shadows, $level);
  box-shadow:
    map.get($s, ambient),
    map.get($s, dark-offset) map.get($s, dark-offset) map.get($s, dark-blur) var(--nm-shadow-dark),
    map.get($s, light-offset) map.get($s, light-offset) map.get($s, light-blur)
      var(--nm-shadow-light);
}

/// Emit a pressed (concave) shadow for the given |elevation| magnitude.
@mixin nm-card-pressed($level) {
  $s: map.get($elevation-shadows, $level);
  box-shadow:
    inset map.get($s, dark-offset) map.get($s, dark-offset) map.get($s, dark-blur)
      var(--nm-shadow-dark-deep),
    inset map.get($s, light-offset) map.get($s, light-offset) map.get($s, light-blur)
      var(--nm-shadow-light-deep);
}

// ============================================================
//  Base
// ============================================================
.nm-card {
  background-color: var(--nm-surface-color);
  /* 圆角（px）：组件把 `radius` 写到这个自定义属性，此处取用。
     兜底 24px 对应组件默认值，防止有人把变量清空后圆角消失。 */
  border-radius: var(--nm-card-radius, 24px);
  /* 超椭圆轮廓（可选）：组件把 `path("…")` 写进这个自定义属性；
     未启用时 var 取兜底 none，等价于没有 clip。 */
  clip-path: var(--nm-card-clip, none);
  color: var(--nm-text-primary);
  overflow: hidden;
  @include nm-theme-transition;
}

// ---------- 超椭圆轮廓 ----------
// clip 与 border-radius 是**取交集**关系：留着圆弧会把超椭圆又裁回圆角矩形
// （实测角部间隙 14 → 16.6px，等于白改）。故轮廓生效时圆角必须归零。
// `!important`：消费方常用更高特异性的选择器覆盖半径（如
// `.wrap .nm-card { border-radius: 24px }`），而这里必须赢。
.nm-card--clipped {
  border-radius: 0 !important;
}

// ---------- Padding ----------
// 子选择器（>）：padding 只作用于本卡片自己的 header/body/footer，
// 避免后代选择器在「卡片套卡片」时把外层卡片的 padding 泄漏给内层卡片
.nm-card:not(.nm-card--no-padding) {
  > .nm-card__header {
    padding: var(--nm-spacing-md) var(--nm-spacing-lg);
  }
  > .nm-card__body {
    padding: var(--nm-spacing-lg);
  }
  > .nm-card__footer {
    padding: var(--nm-spacing-md) var(--nm-spacing-lg);
  }
}
.nm-card--no-padding {
  > .nm-card__header,
  > .nm-card__body,
  > .nm-card__footer {
    padding: 0;
  }
}

// ---------- Header / Footer ----------
.nm-card__header {
  border-bottom: 1px solid transparent;
}
.nm-card__footer {
  border-top: 1px solid transparent;
}

// ============================================================
//  Elevation levels — raised (positive)
// ============================================================
.nm-card--elevation-1 {
  @include nm-card-raised(1);
}
.nm-card--elevation-2 {
  @include nm-card-raised(2);
}
.nm-card--elevation-3 {
  @include nm-card-raised(3);
}
.nm-card--elevation-4 {
  @include nm-card-raised(4);
}

// Raised cards get subtle header/footer dividers
.nm-card--elevation-1,
.nm-card--elevation-2,
.nm-card--elevation-3,
.nm-card--elevation-4 {
  .nm-card__header {
    border-bottom-color: var(--nm-shadow-ambient-subtle);
  }
  .nm-card__footer {
    border-top-color: var(--nm-shadow-ambient-subtle);
  }
}

// ============================================================
//  Elevation levels — pressed (negative)
// ============================================================
.nm-card--elevation--1 {
  @include nm-card-pressed(1);
  background-color: var(--nm-surface-raised);
}
.nm-card--elevation--2 {
  @include nm-card-pressed(2);
  background-color: var(--nm-surface-raised);
}
.nm-card--elevation--3 {
  @include nm-card-pressed(3);
  background-color: var(--nm-surface-raised);
}
.nm-card--elevation--4 {
  @include nm-card-pressed(4);
  background-color: var(--nm-surface-raised);
}

// ============================================================
//  Elevation 0 — flush with the background (no shadow, same color)
// ============================================================
.nm-card--elevation-0 {
  box-shadow: none;
  background-color: var(--nm-bg-color);
}

// ============================================================
//  Hover: bulge outward
//  Elevation increases, never crosses sign boundary.
// ============================================================
.nm-card--hover-bulge {
  @media (hover: hover) {
    // Raised → more raised
    &.nm-card--elevation-1:hover {
      @include nm-card-raised(3);
    }
    &.nm-card--elevation-2:hover {
      @include nm-card-raised(4);
    }
    &.nm-card--elevation-3:hover,
    &.nm-card--elevation-4:hover {
      @include nm-card-raised(4);
    }

    // Pressed → less pressed (toward surface)
    &.nm-card--elevation--4:hover {
      @include nm-card-pressed(2);
    }
    &.nm-card--elevation--3:hover {
      @include nm-card-pressed(1);
    }
    &.nm-card--elevation--2:hover,
    &.nm-card--elevation--1:hover {
      box-shadow: none;
      background-color: var(--nm-bg-color);
    }

    // Flush → raised
    &.nm-card--elevation-0:hover {
      @include nm-card-raised(2);
      background-color: var(--nm-surface-color);
    }
  }
}

// ============================================================
//  Hover: sink inward
//  Elevation decreases, never crosses sign boundary.
// ============================================================
.nm-card--hover-sink {
  @media (hover: hover) {
    // Pressed → more pressed
    &.nm-card--elevation--1:hover {
      @include nm-card-pressed(3);
    }
    &.nm-card--elevation--2:hover {
      @include nm-card-pressed(4);
    }
    &.nm-card--elevation--3:hover,
    &.nm-card--elevation--4:hover {
      @include nm-card-pressed(4);
    }

    // Raised → less raised (toward surface)
    &.nm-card--elevation-4:hover {
      @include nm-card-raised(2);
    }
    &.nm-card--elevation-3:hover {
      @include nm-card-raised(1);
    }
    &.nm-card--elevation-2:hover,
    &.nm-card--elevation-1:hover {
      box-shadow: none;
      background-color: var(--nm-bg-color);
    }

    // Flush → pressed
    &.nm-card--elevation-0:hover {
      @include nm-card-pressed(2);
      background-color: var(--nm-surface-raised);
    }
  }
}

// ============================================================
//  Hover transitions & transforms
// ============================================================
// ============================================================
//  Glass morphism
//
//  玻璃只替换「表面材质」：半透明底 + 背景模糊 + 1px 高光边；
//  阴影由档位决定，与台阶高度模型正交——
//    float   → 环境投影（悬浮感，≈ button `glass`）
//    raised  → 新拟态凸起双阴影，强度跟随 elevation（≈ button `glass-raised`）
//    pressed → 新拟态凹陷内阴影，强度跟随 |elevation|
//
//  `isolation: isolate` 让模糊只在本层发生一次：否则逐层 backdrop-filter
//  既昂贵又会把嵌套内容的边缘糊掉。
// ============================================================

/// 半透明表面上的 1px 高光边——用内描边而非 border，贴合圆角且不占布局
@function nm-card-glass-edge-content() {
  @return inset 0 0 0 1px
    color-mix(
      in srgb,
      var(--nm-shadow-light) calc(var(--nm-glass-border-opacity) * 100%),
      transparent
    );
}

/// 磨砂玻璃 + 凸起双阴影（强度 $level），高光边一并带上
@mixin nm-card-glass-raised($level) {
  $s: map.get($elevation-shadows, $level);
  box-shadow:
    nm-card-glass-edge-content(),
    map.get($s, dark-offset) map.get($s, dark-offset) map.get($s, dark-blur) var(--nm-shadow-dark),
    map.get($s, light-offset) map.get($s, light-offset) map.get($s, light-blur)
      var(--nm-shadow-light);
}

/// 磨砂玻璃 + 凹陷内阴影（强度 $level）
@mixin nm-card-glass-pressed($level) {
  $s: map.get($elevation-shadows, $level);
  box-shadow:
    inset map.get($s, dark-offset) map.get($s, dark-offset) map.get($s, dark-blur)
      var(--nm-shadow-dark-deep),
    inset map.get($s, light-offset) map.get($s, light-offset) map.get($s, light-blur)
      var(--nm-shadow-light-deep),
    nm-card-glass-edge-content();
}

/// 玻璃表面（所有档位共用）
@mixin nm-card-glass-surface {
  background: var(--nm-glass-bg);
  backdrop-filter: blur(var(--nm-glass-blur)) saturate(1.15);
  -webkit-backdrop-filter: blur(var(--nm-glass-blur)) saturate(1.15);
  border: none;
  isolation: isolate;
  // 玻璃更需要主题切换的平滑过渡（底色与环境色都在变）
  transition:
    background-color var(--nm-transition-slow),
    box-shadow var(--nm-transition-slow),
    transform var(--nm-transition-slow);
}

.nm-card--glass {
  @include nm-card-glass-surface;
  box-shadow: nm-card-glass-edge-content();
}

// 不支持 backdrop-filter 时退回近不透明表面色，保证内容可读
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .nm-card--glass {
    background: color-mix(in srgb, var(--nm-surface-color) 94%, transparent);
  }
}

// ---------- float：悬浮磨砂玻璃 ----------
.nm-card--glass-float {
  box-shadow:
    nm-card-glass-edge-content(),
    0 4px 16px var(--nm-shadow-ambient-md),
    0 2px 4px color-mix(in srgb, var(--nm-shadow-dark) 30%, transparent);
}

// ---------- raised / pressed：磨砂玻璃 + 新拟态双阴影 ----------
// 阴影「方向」由玻璃档位决定（raised = 凸起、pressed = 凹陷），
// 强度跟随 |elevation| 且不低于 1 级——elevation=0 或反号时不会塌成无阴影。
@for $level from 1 through 4 {
  .nm-card--glass-raised.nm-card--elevation-#{$level},
  .nm-card--glass-raised.nm-card--elevation--#{$level} {
    @include nm-card-glass-raised($level);
  }

  .nm-card--glass-pressed.nm-card--elevation-#{$level},
  .nm-card--glass-pressed.nm-card--elevation--#{$level} {
    @include nm-card-glass-pressed($level);
  }
}

// 平齐（elevation 0）：按 1 级呈现，避免玻璃"没有体积"
.nm-card--glass-raised.nm-card--elevation-0 {
  @include nm-card-glass-raised(1);
}

.nm-card--glass-pressed.nm-card--elevation-0 {
  @include nm-card-glass-pressed(1);
}

// ---------- 玻璃 + hoverable：抬升段落感（按钮同款观感） ----------
@media (hover: hover) {
  // 悬浮档：离开表面（translateY 抬升 + 影子变深变大）
  .nm-card--glass-float.nm-card--hoverable:hover {
    transform: translateY(-4px);
    background: color-mix(in srgb, var(--nm-surface-color) 75%, transparent);
    box-shadow:
      inset 0 0 0 1px
        color-mix(
          in srgb,
          var(--nm-shadow-light) calc(var(--nm-glass-border-opacity) * 100%),
          transparent
        ),
      0 14px 36px var(--nm-shadow-ambient-xl),
      0 4px 10px color-mix(in srgb, var(--nm-shadow-dark) 30%, transparent);
  }

  // 凸起档：双阴影加强一档（最多到 4 级），并轻微抬升
  .nm-card--glass-raised.nm-card--hoverable:hover {
    transform: translateY(-2px);
    background: color-mix(in srgb, var(--nm-surface-color) 78%, transparent);

    // 凸起档：抬升一档，封顶 4 级
    &.nm-card--elevation-0,
    &.nm-card--elevation-1,
    &.nm-card--elevation--1 {
      @include nm-card-glass-raised(3);
    }
    &.nm-card--elevation-2,
    &.nm-card--elevation-3,
    &.nm-card--elevation-4,
    &.nm-card--elevation--2,
    &.nm-card--elevation--3,
    &.nm-card--elevation--4 {
      @include nm-card-glass-raised(4);
    }
  }

  // 凹陷档：向表面浮起（内阴影减弱一档）
  .nm-card--glass-pressed.nm-card--hoverable:hover {
    background: color-mix(in srgb, var(--nm-bg-color) 70%, transparent);

    // 凹陷档：向表面浮起（内阴影减弱一档）
    &.nm-card--elevation-0,
    &.nm-card--elevation-1,
    &.nm-card--elevation--1,
    &.nm-card--elevation--2 {
      @include nm-card-glass-pressed(1);
    }
    &.nm-card--elevation-2,
    &.nm-card--elevation-3,
    &.nm-card--elevation-4,
    &.nm-card--elevation--3,
    &.nm-card--elevation--4 {
      @include nm-card-glass-pressed(2);
    }
  }
}

.nm-card--hoverable {
  transition:
    box-shadow 0.4s cubic-bezier(0.34, 1.56, 0.64, 1),
    transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1),
    background-color var(--nm-transition-slow);
}

@media (hover: hover) {
  .nm-card--hover-bulge:hover {
    transform: scale(1.015);
  }

  .nm-card--hover-sink:hover {
    transform: scale(0.985);
    background-color: var(--nm-surface-raised);
  }
}

// ============================================================
//  Motion：ASCII 字符波（可选动态底纹）
//
//  这张卡是「容器 + 表面」两层：canvas 铺满整张卡（含 header / footer），
//  内容整体抬到它上面一层。字符波是**表面纹理**，不是前景装饰 ——
//  压在文字上面会直接吃掉可读性，所以 z-order 必须写死在这里，
//  不能指望消费方各自去抬 z-index。
//
//  `position: relative` 只在开启时加：卡片默认不建立定位上下文，
//  凭空给所有卡片加一个会让「消费方依赖更远祖先定位」的绝对定位元素错位。
// ============================================================
.nm-card--motion {
  position: relative;
  isolation: isolate;

  > .nm-card__header,
  > .nm-card__body,
  > .nm-card__footer {
    position: relative;
    z-index: 1;
  }
}

.nm-card__motion {
  position: absolute;
  inset: 0;
  z-index: 0;
  /* 尺寸交给卡片，canvas 的后备缓冲区大小由组件按 DPR 设定（属性，不是 CSS） */
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
  /* 与组件里的 MOTION_FADE_MS 同值：关闭时先把最后一帧淡出，再摘元素（见脚本注释） */
  transition: opacity 0.48s ease;
}

.nm-card__motion--fading {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  * {
    transition: none !important;
    animation: none !important;
  }
}
</style>
