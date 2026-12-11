<script setup lang="ts">
import { computed, ref, watch, watchEffect } from 'vue'
import { useArtRenderer } from '@/composables/useArtRenderer'
import { useLocale } from '@/composables/useLocale'
import type { ArtMaskName } from '@/components/NeumorphismArt/effects'
import {
  DEFAULT_DOT_MAX,
  DEFAULT_DOT_MIN,
  DEFAULT_OCCUPANCY,
} from '@/components/NeumorphismArt/effects/masks'
import { checkAsciiArtParams, type AsciiArtParamReport } from './params'

/** 图片蒙版：把图片按亮度重绘成什么点阵 */
export type AsciiArtMask = ArtMaskName

/** @deprecated 旧圆角档位（字符串）——保留仅为兼容映射，新代码请传数字（px） */
export type AsciiArtRadius = 'none' | 'small' | 'medium' | 'large' | 'xl'

export interface NeumorphismAsciiArtProps {
  /** Image source to render as a luminance mask (required) */
  src: string
  /**
   * 图片蒙版：把图片按亮度重绘成什么点阵。
   * - `ascii`（默认）：字符梯度 ` .·:-=+*#%@`
   * - `dots`：波点（半调网点，直径随亮度连续变化）
   * - `particles`：粒子人像——静止时是一张**单色网点照片**（半调），悬停时粒子
   *   从指针处向外散开，露出压在下面的彩色原图。需要同时开 `reactive`；关掉
   *   （或触屏、系统要求减少动态）时停在静止态，也就是那张完整的网点照片。
   */
  mask?: AsciiArtMask
  /** 波点蒙版：暗部波点直径（px） */
  dotMin?: number
  /** 波点蒙版：亮部波点直径（px） */
  dotMax?: number
  /**
   * 波点蒙版：网格占用——最大波点直径占单元格边长的比例。
   * `1` = 最亮处波点相切；`0.5` = 只占半格（稀疏网格）。栅格步长 = `dotMax / occupancy`。
   */
  occupancy?: number
  /** Density multiplier of the character grid */
  density?: number
  /** Container width (CSS value or px number); default 100% */
  width?: string | number
  /** Container height (CSS value or px number); omit to auto-fit the image aspect ratio */
  height?: string | number
  /** Pointer interaction: characters near the pointer brighten and enlarge */
  reactive?: boolean
  /** Playback speed multiplier of the shimmer */
  speed?: number
  /** Custom palette; defaults to theme tokens */
  palette?: string[]
  /**
   * 容器圆角半径（px，直接就是像素值）。默认 24。
   */
  radius?: number | AsciiArtRadius
  /** Accessible label */
  ariaLabel?: string
}

const props = withDefaults(defineProps<NeumorphismAsciiArtProps>(), {
  mask: 'ascii',
  dotMin: DEFAULT_DOT_MIN,
  dotMax: DEFAULT_DOT_MAX,
  occupancy: DEFAULT_OCCUPANCY,
  density: 1,
  reactive: false,
  speed: 1,
  radius: undefined,
})

/** 旧字符串档位 → px（与 `--nm-border-radius-*` 的值一致；已弃用） */
const LEGACY_RADIUS_PX: Record<AsciiArtRadius, number> = {
  none: 0,
  small: 8,
  medium: 16,
  large: 24,
  xl: 32,
}
const DEFAULT_RADIUS_PX = 24

/**
 * 圆角（px）。几何量用数字：档位只能近似表达设计稿上的值。
 *
 * 容错：非有限数退回默认。**区间检查统一交给 `checkAsciiArtParams`**——它要
 * 连同其余五个参数一起出一份报告，两处各夹一次只会让"到底谁在改我的值"变成
 * 新的谜团。
 */
const radiusRequested = computed(() => {
  const raw = props.radius ?? DEFAULT_RADIUS_PX
  const px = typeof raw === 'number' ? raw : LEGACY_RADIUS_PX[raw]
  return Number.isFinite(px) ? px : DEFAULT_RADIUS_PX
})
/** 圆角像素值（已夹取） */
const radiusPx = computed(() => effective.value.radius)

/**
 * 参数合理性检查（2026-12）。
 *
 * 夹取 + 交叉检查都在 `./params` 里（纯函数，面板与示例可以直接复用同一份
 * 判定）。这里只做两件事：把**生效值**喂给绘制管线，并把问题讲清楚。
 *
 * 为什么换成生效值而不是继续传原值：下游 `dotGeometry()` 自己也夹，但它是按
 * "绘制不炸"的粗界夹（`density` 允许到 8），而对外的合理区间更窄（到 4）。
 * 两套界并存时，行为取决于"哪一层先夹"——最难解释的那类不一致。
 */
const paramReport = computed<AsciiArtParamReport>(() =>
  checkAsciiArtParams({
    density: props.density,
    dotMin: props.dotMin,
    dotMax: props.dotMax,
    occupancy: props.occupancy,
    speed: props.speed,
    radius: radiusRequested.value,
  })
)
/** 实际生效的参数（已夹到合理区间） */
const effective = computed(() => paramReport.value.effective)
/**
 * 参数问题清单（只读投影，供面板/示例显示；组件自身不渲染它）。
 *
 * 为什么暴露出去而不是只在控制台 warn：这类问题的症状是"卡"和"糊"，而这两种
 * 症状都会先被归因到组件本身。能看到"我传了 0、实际用了 0.2、原因是什么"，
 * 排查成本从半天降到一眼。
 */
const paramIssues = computed(() => paramReport.value.issues)

/**
 * 每个**不同**的问题只 warn 一次。不去重的话，滑块拖动时每帧一条，控制台会
 * 被淹掉——而被淹掉的控制台等于没有控制台。
 */
const warnedIssues = new Set<string>()
watchEffect(() => {
  for (const issue of paramIssues.value) {
    const key = `${issue.param}:${issue.level}:${issue.requested}`
    if (warnedIssues.has(key)) continue
    warnedIssues.add(key)
    console.warn(`[NeumorphismAsciiArt] ${issue.message}`)
  }
})

/** 对外暴露检查结果（父组件经模板 ref 读取）。 */
defineExpose({
  /** 生效参数（已夹取） */
  effectiveParams: effective,
  /** 参数问题清单（空数组 = 全部合理） */
  paramIssues,
})

/** 图片自然宽高比（w/h）；height 留空时用于容器自适应 */
const imgRatio = ref(0)

watch(
  () => props.src,
  src => {
    imgRatio.value = 0
    if (!src || typeof Image === 'undefined') return
    const img = new Image()
    img.onload = () => {
      if (img.height) imgRatio.value = img.width / img.height
    }
    img.src = src
  },
  { immediate: true }
)

const { t } = useLocale()

const canvasRef = ref<HTMLCanvasElement | null>(null)

useArtRenderer({
  canvas: canvasRef,
  effect: computed(() => 'ascii'),
  reactive: computed(() => props.reactive),
  speed: computed(() => props.speed),
  // 传**生效值**（见 paramReport 的注释）。
  density: computed(() => effective.value.density),
  palette: computed(() => props.palette),
  seed: computed(() => undefined),
  src: computed(() => props.src),
  mask: computed(() => props.mask),
  dotMin: computed(() => effective.value.dotMin),
  dotMax: computed(() => effective.value.dotMax),
  occupancy: computed(() => effective.value.occupancy),
  // 呼吸流光为低频缓动：30fps 上限于观感无差别，空闲常驻开销减半
  // （指针交互中不节流；滚动期间降到 20fps 继续走，视口外才完全停摆）
  idleFps: 30,
})

/**
 * 「忘了开 reactive」是这个蒙版最容易踩的坑：粒子人像的卖点就是锁住 / 解锁，
 * 而 `reactive` 默认 false —— 不警告的话用户看到的只是一张静态点阵图，会以为
 * 功能没做出来。只警告一次（每次渲染都刷会淹掉控制台）。
 */
let warnedParticlesNeedsReactive = false
watchEffect(() => {
  if (props.mask !== 'particles' || props.reactive || warnedParticlesNeedsReactive) return
  warnedParticlesNeedsReactive = true
  console.warn(
    '[NeumorphismAsciiArt] mask="particles" 的「悬停散开露照片」需要 reactive；' +
      '当前未开启，只会显示静止的网点人像。'
  )
})

/** 蒙版 → 无障碍文案键（新增蒙版时在这里补一行，别让读屏用户听到错的描述） */
const MASK_LABEL_KEYS = {
  ascii: 'asciiArtLabel',
  dots: 'dotArtLabel',
  particles: 'particleArtLabel',
} as const

const resolvedAriaLabel = computed(
  () => props.ariaLabel || t(MASK_LABEL_KEYS[props.mask] ?? 'asciiArtLabel')
)

function toCssLength(v: string | number): string {
  return typeof v === 'number' ? `${v}px` : v
}

/** 容器尺寸：width 默认撑满；height 显式传入即拉伸为该尺寸，
 *  留空时按图片宽高比自适应（图片未加载完成前退回 240px 占位） */
const boxStyle = computed(() => ({
  borderRadius: `${radiusPx.value}px`,
  width: props.width !== undefined ? toCssLength(props.width) : '100%',
  ...(props.height !== undefined
    ? { height: toCssLength(props.height) }
    : imgRatio.value
      ? { aspectRatio: String(imgRatio.value) }
      : { height: '240px' }),
}))
</script>

<template>
  <div class="nm-ascii-art" :style="boxStyle">
    <canvas
      ref="canvasRef"
      class="nm-ascii-art__canvas"
      role="img"
      :aria-label="resolvedAriaLabel"
    />
    <div v-if="$slots.default" class="nm-ascii-art__overlay">
      <slot />
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/variables.scss' as *;

.nm-ascii-art {
  position: relative;
  width: 100%;
  overflow: hidden;
  background-color: var(--nm-bg-color);
  @include nm-inset(3px, 6px);
  @include nm-theme-transition;
}

.nm-ascii-art__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.nm-ascii-art__overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  color: var(--nm-text-primary);
}

@media (prefers-reduced-motion: reduce) {
  .nm-ascii-art {
    transition: none;
  }
}
</style>
