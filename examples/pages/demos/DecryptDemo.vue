<script setup lang="ts">
import { computed, ref } from 'vue'
import { DemoPlayground, DemoField } from '../../demo'
import {
  DEFAULT_BLOCK_RATIO,
  DEFAULT_DURATION,
  DEFAULT_STAGGER,
} from '@/components/NeumorphismDecryptText'

/**
 * 文字解析落地（NeumorphismDecryptText）。
 *
 * 这里的舞台是照着源效果重搭的：黑底、等宽、白字，元素先是一根实心亮块，
 * 再逐字解析成真字符，整体从左往右扫。
 *
 * 为什么舞台里每一行都自己调 `replay()` 而不是靠 `:key` 重挂载：`key` 变会
 * 把整棵子树销毁重建，连滑杆焦点都会丢；组件本身暴露了 `replay()`，直接用就好。
 */
const duration = ref(DEFAULT_DURATION)
const stagger = ref(DEFAULT_STAGGER)
const blockRatio = ref(DEFAULT_BLOCK_RATIO)

/** 一次性拿到台上所有行，统一重播 */
const stageRefs = ref<Array<{ replay: () => void } | null>>([])
function setStageRef(el: unknown, index: number) {
  stageRefs.value[index] = (el as { replay: () => void } | null) ?? null
}
function replayAll() {
  for (const line of stageRefs.value) line?.replay()
}

/** 台上每行文字与它的出场延迟（ms）——错峰只体现在"何时开始"上 */
const lines = [
  { text: 'FIELD NOTES / 2026.12', delay: 0 },
  { text: 'ASCII MOTION', delay: 90 },
  { text: '实心亮块 → 逐字解析 → 落到真字符', delay: 210 },
  { text: '这段动效真正的手法只有一条：', delay: 330 },
  { text: '亮度在降，细节在增。', delay: 420 },
  { text: '不是淡入，是整块碎成字符。', delay: 500 },
  { text: 'REPRODUCED IN @echolab-auto/ui-frame', delay: 640 },
]

const snippet = computed(
  () => `<NeumorphismDecryptText
  text="ASCII MOTION"
  :duration="${duration.value}"
  :stagger="${stagger.value.toFixed(2)}"
  :block-ratio="${blockRatio.value.toFixed(2)}"
/>`
)
</script>

<template>
  <div class="demo-block">
    <h4 class="demo-label">展示 + 配置（左侧实时预览，右侧调整参数）</h4>
    <DemoPlayground :snippet="snippet" :stage-switch="false">
      <div class="decrypt-stage">
        <p
          v-for="(line, i) in lines"
          :key="i"
          class="decrypt-stage__line"
          :class="`decrypt-stage__line--${i}`"
        >
          <NeumorphismDecryptText
            :ref="el => setStageRef(el, i)"
            :text="line.text"
            :duration="duration"
            :stagger="stagger"
            :block-ratio="blockRatio"
            :delay="line.delay"
          />
        </p>
      </div>

      <template #spec>
        duration=<b>{{ duration }}ms</b> · stagger=<b>{{ stagger.toFixed(2) }}</b> · blockRatio=<b
          >{{ blockRatio.toFixed(2) }}</b
        >
      </template>

      <template #hint>
        把 <code>blockRatio</code> 拖到 0：实心段消失，只剩乱码解析；拖到 1 则整块一路亮到底。<code
          >stagger</code
        >
        越大，解析越像一道从左扫到右的波。 系统开了「减少动态效果」时组件直接呈现结果，不播动画。
      </template>

      <template #config>
        <DemoField label="时长 duration" :value="`${duration}ms`" label-width="92px" grow>
          <NeumorphismSlider v-model="duration" :min="200" :max="2400" :step="100" :size="6" />
        </DemoField>

        <DemoField label="错峰 stagger" :value="stagger.toFixed(2)" label-width="92px" grow>
          <NeumorphismSlider v-model="stagger" :min="0" :max="1" :step="0.05" :size="6" />
        </DemoField>

        <DemoField label="实心段占比" :value="blockRatio.toFixed(2)" label-width="92px" grow>
          <NeumorphismSlider v-model="blockRatio" :min="0" :max="1" :step="0.05" :size="6" />
        </DemoField>

        <DemoField label="重播" label-width="92px">
          <NeumorphismButton variant="raised" :size="30" @click="replayAll()">
            再播一次
          </NeumorphismButton>
        </DemoField>
      </template>
    </DemoPlayground>
  </div>
</template>

<style scoped lang="scss">
/**
 * 舞台：照源效果的黑底终端质感。`--nm-decrypt-flash-color` 设成纯白，
 * 让"未解析的那一格"比最终文案更亮——源效果里那根条是过曝的。
 */
.decrypt-stage {
  display: flex;
  flex-direction: column;
  gap: var(--nm-spacing-sm);
  width: 100%;
  padding: var(--nm-spacing-lg);
  border-radius: var(--nm-border-radius-md);
  background: #050505;
  color: #d8d8d8;
  font-family: var(--nm-font-mono);
  --nm-decrypt-flash-color: #ffffff;
}

.decrypt-stage__line {
  margin: 0;
  font-size: var(--nm-font-sm);
  line-height: 1.6;
  letter-spacing: 0.2px;

  &--0,
  &--6 {
    color: #6d6d6d;
    font-size: var(--nm-font-xs);
    letter-spacing: 1.2px;
  }

  &--1 {
    color: #ffffff;
    font-size: var(--nm-heading-h2-size);
    font-weight: var(--nm-font-weight-semibold);
    letter-spacing: 2px;
  }

  &--2 {
    color: #9a9a9a;
  }

  &--3,
  &--4,
  &--5 {
    color: #c4c4c4;
  }

  &--6 {
    margin-top: var(--nm-spacing-sm);
    padding-top: var(--nm-spacing-sm);
    border-top: 1px solid #1e1e1e;
  }
}
</style>
