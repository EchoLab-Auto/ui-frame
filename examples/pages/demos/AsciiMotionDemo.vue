<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { createMotion, duration } from './asciiMotion'

const standalone = useRoute().name === 'AsciiMotion'
const canvas = ref<HTMLCanvasElement>()
const time = ref(0)
const playing = ref(true)
let paint: ReturnType<typeof createMotion> | undefined
let visibility: IntersectionObserver
let size: ResizeObserver
let visible = false
let narrow = false
let frame = 0
let previous = 0

function animate(now: number) {
  if (previous) time.value = Math.min(duration, time.value + now - previous)
  previous = now
  paint?.(time.value, narrow)
  if (time.value >= duration) playing.value = false
  else frame = requestAnimationFrame(animate)
}

function refresh() {
  cancelAnimationFrame(frame)
  previous = 0
  if (!visible || !paint || document.hidden) return
  if (playing.value) frame = requestAnimationFrame(animate)
  else paint(time.value, narrow)
}

function play(restart = false) {
  if (restart || time.value >= duration) time.value = 0
  playing.value = restart || !playing.value
  refresh()
}

function seek(event: Event) {
  playing.value = false
  time.value = (event.target as HTMLInputElement).valueAsNumber
  refresh()
}

onMounted(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    playing.value = false
    time.value = duration
  }
  const target = canvas.value!
  size = new ResizeObserver(([entry]) => {
    narrow = entry.contentRect.width < 640
    refresh()
  })
  size.observe(target)
  visibility = new IntersectionObserver(
    async ([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.25
      if (visible && !paint) {
        // 等内置像素字体就绪后再缓存两帧，避免一直使用后备字体。
        await document.fonts.load('21px "Termsyn 6x11"').catch(() => [])
        if (!canvas.value || !visible) return
        paint ??= createMotion(target)
      }
      refresh()
    },
    { threshold: [0, 0.25] }
  )
  visibility.observe(target)
  document.addEventListener('visibilitychange', refresh)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  visibility.disconnect()
  size.disconnect()
  document.removeEventListener('visibilitychange', refresh)
})
</script>

<template>
  <section
    class="ascii-demo"
    :class="{ 'ascii-demo--solo': standalone }"
    aria-label="ASCII 字符转场"
  >
    <div class="player">
      <canvas
        ref="canvas"
        role="img"
        aria-label="彩色字符波扫过三张卡片，依次完成值机、版本发布和加入设计评审。"
      />
      <div class="controls">
        <button type="button" @click="play()">
          {{ playing ? '暂停' : time >= duration ? '重播' : '播放' }}
        </button>
        <input
          type="range"
          min="0"
          :max="duration"
          step="1"
          :value="time"
          aria-label="动画进度"
          @input="seek"
        />
        <span>{{ (time / 1000).toFixed(2) }} / {{ (duration / 1000).toFixed(2) }} s</span>
        <button v-if="time < duration" type="button" @click="play(true)">重播</button>
        <router-link v-if="!standalone" to="/ascii-motion">独立预览</router-link>
      </div>
    </div>
  </section>
</template>

<style scoped>
.ascii-demo {
  width: 100%;
  min-width: 0;
}
.ascii-demo--solo {
  overflow-y: auto;
  background: #0b0b0b;
  display: flex;
  flex-direction: column;
}
.player {
  container-type: inline-size;
  margin: auto;
  width: 100%;
  max-width: 1440px;
  color: #eee;
  background: #0b0b0b;
  border-radius: 14px;
  overflow: hidden;
  flex-shrink: 0;
}
.ascii-demo--solo .player {
  max-width: min(1440px, max(640px, calc((100dvh - 130px) * 1.77)));
}
canvas {
  display: block;
  width: 100%;
  aspect-ratio: 1276 / 720;
}
.controls {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 22px;
  border-top: 1px solid #262626;
  font: 12px monospace;
  color: #bdbdbd;
}
button,
a {
  border: none;
  background: none;
  cursor: pointer;
  text-decoration: none;
  color: #eee;
  font: inherit;
  padding: 7px 4px;
}
button:hover,
a:hover {
  color: #50d877;
}
input {
  min-width: 0;
  flex: 1;
  cursor: pointer;
  accent-color: #eee;
}
@container (width < 640px) {
  canvas {
    aspect-ratio: 640 / 1240;
  }
  .controls {
    gap: 8px;
    padding: 8px;
    flex-wrap: wrap;
  }
  input {
    flex: 0 0 100%;
    order: -1;
  }
  span {
    margin-right: auto;
  }
}
</style>
