<script setup lang="ts">
/**
 * `NeumorphismDecryptText` —— 文字解析落地。
 *
 * 元素先以一根**实心亮块**出现，再逐字解析成真正的字符。逻辑全在 `./decrypt`
 * （纯函数），这里只负责：按时间推进进度、把格子渲染成 span、遵守无障碍与
 * `prefers-reduced-motion`。
 *
 * 为什么进度用 rAF 自己推而不是 CSS 动画：解析期每一格要**换字**（`█` → 乱码 →
 * 真字），CSS 只能改样式改不了文本内容。而 per-char 的 `animation-delay` +
 * 伪元素 hack 既做不到确定性乱码，也没法在结束时回到可读文本。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  DEFAULT_BLOCK_RATIO,
  DEFAULT_CHARSET,
  DEFAULT_DURATION,
  DEFAULT_STAGGER,
  decryptFrame,
  type DecryptCell,
} from './decrypt'

export interface NeumorphismDecryptTextProps {
  /** 要解析出来的原文（必填） */
  text: string
  /** 整段动画时长（ms）。0 = 直接显示结果，不做动画 */
  duration?: number
  /** 错峰系数（0~1）：0 = 全部同时解析，越大越"从左往右扫" */
  stagger?: number
  /** 每格生命周期里实心块占的比例（0~1）：0 = 跳过实心块，只做乱码 */
  blockRatio?: number
  /** 乱码字符集 */
  charset?: string
  /** 延迟多少毫秒后开始（用于把多行排成先后落地的序列） */
  delay?: number
  /** 挂载后自动播放；关掉则由父组件调 `replay()` */
  autoplay?: boolean
  /** 渲染成什么标签（`span` / `h2` / `p` …） */
  tag?: string
}

const props = withDefaults(defineProps<NeumorphismDecryptTextProps>(), {
  duration: DEFAULT_DURATION,
  stagger: DEFAULT_STAGGER,
  blockRatio: DEFAULT_BLOCK_RATIO,
  charset: DEFAULT_CHARSET,
  delay: 0,
  autoplay: true,
  tag: 'span',
})

const emit = defineEmits<{
  /** 解析完成（进度到 1）。多段串联时用它触发下一段 */
  (e: 'settled'): void
}>()

/** 非有限数回落默认值并夹到非负：`duration: -5` 会让进度立刻到 1，静默不播 */
function nonNegative(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return value < 0 ? 0 : value
}

const durationMs = computed(() => nonNegative(props.duration, DEFAULT_DURATION))
const delayMs = computed(() => nonNegative(props.delay, 0))

/** 全局进度 0~1；初始给 1，避免挂载前闪一帧空内容 */
const progress = ref(1)
const cells = computed<DecryptCell[]>(() =>
  decryptFrame({
    text: props.text,
    progress: progress.value,
    stagger: props.stagger,
    blockRatio: props.blockRatio,
    charset: props.charset,
  })
)

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

let rafId = 0
let timerId: ReturnType<typeof setTimeout> | undefined
/** 首帧时间戳用 -1 当哨兵：rAF 的 timestamp 在测试里可能正好是 0，
 *  用 0 当"未开始"会让每一帧都把起点重设成当前时间，进度永远停在 0 */
let startAt = -1

function stop(): void {
  if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
  rafId = 0
  if (timerId !== undefined) clearTimeout(timerId)
  timerId = undefined
}

function finish(): void {
  progress.value = 1
  emit('settled')
}

function tick(now: number): void {
  if (startAt < 0) startAt = now
  const span = durationMs.value
  const p = span > 0 ? Math.min(1, (now - startAt) / span) : 1
  progress.value = p
  if (p < 1) {
    rafId = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(tick) : 0
    // 没有 rAF（SSR/测试环境）时不能停在中途：直接落到结果
    if (!rafId) finish()
    return
  }
  rafId = 0
  emit('settled')
}

/**
 * 从头播一次。
 *
 * 先把进度归零再等 `delay`：不归零的话重播的第一帧会从"上一次的最后状态"
 * 跳到开头，看上去像闪了一下。
 */
function replay(): void {
  stop()
  if (typeof window === 'undefined') {
    finish()
    return
  }
  if (prefersReducedMotion() || durationMs.value === 0) {
    progress.value = 0
    finish()
    return
  }
  progress.value = 0
  const begin = (): void => {
    startAt = -1
    if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(tick)
    else finish()
  }
  if (delayMs.value > 0) timerId = setTimeout(begin, delayMs.value)
  else begin()
}

onMounted(() => {
  if (props.autoplay) replay()
})

onBeforeUnmount(stop)

// 文本变了要重播：否则会停在上一段文字解析完的样子（新文字直接可见，没有动效）
watch(
  () => props.text,
  () => {
    if (props.autoplay) replay()
    else progress.value = 1
  }
)

defineExpose({ replay, progress })
</script>

<template>
  <component :is="tag" class="nm-decrypt-text">
    <!--
      逐字渲染：断行只发生真实空格处，因此词不会被拆开。
      `aria-hidden` + 下面的真文本（视觉隐藏）保证读屏用户听到的永远是原文。
    -->
    <span class="nm-decrypt-text__track" aria-hidden="true">
      <span
        v-for="(cell, i) in cells"
        :key="i"
        class="nm-decrypt-text__cell"
        :class="`nm-decrypt-text__cell--${cell.phase}`"
        >{{ cell.ch }}</span
      >
    </span>
    <span class="nm-decrypt-text__source">{{ text }}</span>
  </component>
</template>

<style scoped lang="scss">
.nm-decrypt-text {
  // `inline-block`：解析期每格字符宽度会变，行内容不想把外层布局一起顶动
  display: inline-block;
  // 空格要占位（逐字 span 之间的空白不能靠 HTML 空白）
  white-space: pre-wrap;
  // 等宽字体下 `█` 与真字符宽度一致，解析过程不会有横向抖动；
  // 不等宽字体也能用，只是过程中会有轻微宽度起伏。
  font-variant-ligatures: none;
  font-kerning: none;
}

.nm-decrypt-text__track {
  display: inline;
}

.nm-decrypt-text__cell {
  display: inline;
  // 实心块与乱码段用"过曝色"，落到真字符时回到继承色——
  // 这一步正是源效果里"亮度降下来、细节多出来"的那一帧。
  color: var(--nm-decrypt-flash-color, currentColor);

  &--settled {
    color: inherit;
  }
}

/**
 * 视觉隐藏但读屏可读。用 `clip-path` 而不是 `display: none`：后者会把文本
 * 从无障碍树里摘掉，正好把这条信息的用途废掉。
 */
.nm-decrypt-text__source {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
