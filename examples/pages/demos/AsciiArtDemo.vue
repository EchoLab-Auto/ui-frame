<script setup lang="ts">
import { ref, computed } from 'vue'
import { DemoPlayground, DemoField } from '../../demo'
import artImage from '../../assets/images.jpeg'

/**
 * 图片蒙版（NeumorphismAsciiArt）：图片 → 点阵的调参面板。
 *
 * 蒙版只是「每格画什么」：字符画是字符梯度，波点是半调网点，
 * 粒子人像是一群会「锁住 / 解锁」的圆点。
 * 采样、适配、呼吸、指针全部共用一条管线，所以切换蒙版时只有图案变。
 */
type AsciiMaskName = 'ascii' | 'dots' | 'particles'
type AsciiSizeMode = 'auto' | 'fixed'
type AsciiPaletteName = 'theme' | 'warm' | 'cool'

// ---- 配置台状态（沿用原页面命名，便于与旧演示逐项对照）----
const asciiMask = ref<AsciiMaskName>('ascii')
/** 波点直径（px）：暗部 → 亮部，规格直接是像素，不经档位换算 */
const asciiDotMin = ref(1)
const asciiDotMax = ref(8)
/** 网格占用：最大波点直径 / 单元格边长；1 = 最亮处波点相切 */
const asciiOccupancy = ref(0.92)
const asciiDensity = ref(1.2)
const asciiSpeed = ref(1)
const asciiReactive = ref(true)
/** 圆角（px）。默认 24 = 组件默认值，配置台从这里起步，片段才能省略该属性 */
const asciiRadius = ref(24)
const asciiSizeMode = ref<AsciiSizeMode>('auto')
const asciiWidth = ref(360)
const asciiHeight = ref(340)
const asciiPaletteName = ref<AsciiPaletteName>('theme')
const asciiPalette = computed(() => {
  if (asciiPaletteName.value === 'warm') return ['#ff6b6b', '#feca57', '#ff9f43']
  if (asciiPaletteName.value === 'cool') return ['#48dbfb', '#54a0ff', '#5f27cd']
  return undefined
})
// 留空 = 用组件内置默认（随蒙版取「字符画」/「波点画」）
const asciiAriaLabel = ref('')

const asciiMaskOptions: { label: string; value: AsciiMaskName }[] = [
  { label: '字符画', value: 'ascii' },
  { label: '波点', value: 'dots' },
  { label: '粒子人像', value: 'particles' },
]
const asciiSizeOptions: { label: string; value: AsciiSizeMode }[] = [
  { label: '自适应', value: 'auto' },
  { label: '固定尺寸', value: 'fixed' },
]
const asciiPaletteOptions: { label: string; value: AsciiPaletteName }[] = [
  { label: '主题默认', value: 'theme' },
  { label: '暖色', value: 'warm' },
  { label: '冷色', value: 'cool' },
]

/** 配置台的 96px 标签栏——参数名偏长（含 prop 名）时统一到这一档 */
const labelWidth = '96px'

// ---- 实时代码片段 ----
const snippet = computed(() => {
  // src 是必填项，其它属性只在偏离内置默认时才写出来
  const attrs: string[] = ['src="/images/poster.jpeg"']
  if (asciiMask.value !== 'ascii') attrs.push(`mask="${asciiMask.value}"`)
  // 点径与网格占用对波点和粒子都生效（粒子的散开半径按网格步长取倍数）
  if (asciiMask.value !== 'ascii') {
    if (asciiDotMin.value !== 1) attrs.push(`:dot-min="${asciiDotMin.value.toFixed(1)}"`)
    if (asciiDotMax.value !== 8) attrs.push(`:dot-max="${asciiDotMax.value.toFixed(1)}"`)
    if (asciiOccupancy.value !== 0.92) attrs.push(`:occupancy="${asciiOccupancy.value.toFixed(2)}"`)
  }
  if (asciiDensity.value !== 1) attrs.push(`:density="${asciiDensity.value.toFixed(1)}"`)
  if (asciiSpeed.value !== 1) attrs.push(`:speed="${asciiSpeed.value.toFixed(1)}"`)
  if (asciiReactive.value) attrs.push('reactive')
  if (asciiRadius.value !== 24) attrs.push(`:radius="${asciiRadius.value}"`)
  // 自适应模式的价值就在「不传尺寸」：只有固定模式才把 width / height 写进片段
  if (asciiSizeMode.value === 'fixed') {
    attrs.push(`:width="${asciiWidth.value}"`, `:height="${asciiHeight.value}"`)
  }
  if (asciiPalette.value) {
    attrs.push(`:palette="[${asciiPalette.value.map(color => `'${color}'`).join(', ')}]"`)
  }
  if (asciiAriaLabel.value.trim()) attrs.push(`aria-label="${asciiAriaLabel.value}"`)
  return `<NeumorphismAsciiArt\n  ${attrs.join('\n  ')}\n/>`
})
</script>

<template>
  <div class="demo-block">
    <h4 class="demo-label">调参面板（左侧实时预览，右侧调整全部参数）</h4>
    <!-- 画布自带底色，预览台背景切换对它没有意义，故关掉切换器 -->
    <DemoPlayground :snippet="snippet" :stage-switch="false">
      <!--
        限宽居中：示例图是竖图（176×220，宽高比 0.8），自适应模式下高度 = 宽度 ÷ 0.8，
        不限宽会把预览顶到半屏高。
      -->
      <div style="width: 100%; max-width: 400px">
        <NeumorphismAsciiArt
          :src="artImage"
          :mask="asciiMask"
          :dot-min="asciiDotMin"
          :dot-max="asciiDotMax"
          :occupancy="asciiOccupancy"
          :density="asciiDensity"
          :speed="asciiSpeed"
          :reactive="asciiReactive"
          :radius="asciiRadius"
          :width="asciiSizeMode === 'fixed' ? asciiWidth : undefined"
          :height="asciiSizeMode === 'fixed' ? asciiHeight : undefined"
          :palette="asciiPalette"
          :aria-label="asciiAriaLabel"
        />
      </div>

      <template #spec>
        mask=<b>{{ asciiMask }}</b> ·
        <template v-if="asciiMask !== 'ascii'">
          dot=<b>{{ asciiDotMin.toFixed(1) }}–{{ asciiDotMax.toFixed(1) }}px</b> · occupancy=<b>{{
            asciiOccupancy.toFixed(2)
          }}</b>
          ·
        </template>
        density=<b>{{ asciiDensity.toFixed(1) }}</b> · speed=<b>{{ asciiSpeed.toFixed(1) }}</b> ·
        reactive=<b>{{ asciiReactive ? 'on' : 'off' }}</b> · radius=<b>{{ asciiRadius }}px</b>
      </template>

      <template #hint>
        <template v-if="asciiMask === 'particles' && !asciiReactive">
          粒子人像的「悬停散开露照片」需要「指针交互」；现在关着，只显示静止的网点人像
        </template>
        <template v-else>
          {{
            asciiSizeMode === 'auto'
              ? '当前为自适应：高度按原图宽高比自动定高'
              : `当前固定 ${asciiWidth}×${asciiHeight}px`
          }}
        </template>
      </template>

      <template #config>
        <DemoField label="蒙版 mask" :label-width="labelWidth">
          <NeumorphismSegmented v-model="asciiMask" :options="asciiMaskOptions" :size="26" />
        </DemoField>

        <!-- 点阵专属：直径与网格占用；字符画下不显示（调了也不生效） -->
        <template v-if="asciiMask !== 'ascii'">
          <DemoField
            label="点径 dotMin"
            :value="`${asciiDotMin.toFixed(1)}px`"
            :label-width="labelWidth"
            grow
          >
            <NeumorphismSlider v-model="asciiDotMin" :min="0" :max="6" :step="0.5" :size="6" />
          </DemoField>

          <DemoField
            label="点径 dotMax"
            :value="`${asciiDotMax.toFixed(1)}px`"
            :label-width="labelWidth"
            grow
          >
            <NeumorphismSlider v-model="asciiDotMax" :min="2" :max="24" :step="0.5" :size="6" />
          </DemoField>

          <DemoField
            label="网格占用"
            :value="asciiOccupancy.toFixed(2)"
            :label-width="labelWidth"
            grow
          >
            <NeumorphismSlider
              v-model="asciiOccupancy"
              :min="0.2"
              :max="1.2"
              :step="0.02"
              :size="6"
            />
          </DemoField>
        </template>

        <DemoField
          label="密度 density"
          :value="asciiDensity.toFixed(1)"
          :label-width="labelWidth"
          grow
        >
          <NeumorphismSlider v-model="asciiDensity" :min="0.5" :max="3" :step="0.1" :size="6" />
        </DemoField>

        <DemoField label="速度 speed" :value="asciiSpeed.toFixed(1)" :label-width="labelWidth" grow>
          <NeumorphismSlider v-model="asciiSpeed" :min="0" :max="3" :step="0.1" :size="6" />
        </DemoField>

        <DemoField label="指针交互" :label-width="labelWidth">
          <NeumorphismSwitch v-model="asciiReactive" :size="24" />
        </DemoField>

        <DemoField label="圆角 radius" :value="`${asciiRadius}px`" :label-width="labelWidth" grow>
          <NeumorphismSlider v-model="asciiRadius" :min="0" :max="64" :step="2" :size="6" />
        </DemoField>

        <DemoField label="尺寸模式" :label-width="labelWidth">
          <NeumorphismSegmented v-model="asciiSizeMode" :options="asciiSizeOptions" :size="26" />
        </DemoField>

        <!-- 固定尺寸才需要宽高：自适应时这两个滑块调了也不生效，索性不显示 -->
        <template v-if="asciiSizeMode === 'fixed'">
          <DemoField label="宽度 width" :value="`${asciiWidth}px`" :label-width="labelWidth" grow>
            <NeumorphismSlider v-model="asciiWidth" :min="240" :max="720" :step="10" :size="6" />
          </DemoField>

          <DemoField label="高度 height" :value="`${asciiHeight}px`" :label-width="labelWidth" grow>
            <NeumorphismSlider v-model="asciiHeight" :min="200" :max="600" :step="10" :size="6" />
          </DemoField>
        </template>

        <DemoField label="配色 palette" :label-width="labelWidth">
          <NeumorphismSegmented
            v-model="asciiPaletteName"
            :options="asciiPaletteOptions"
            :size="26"
          />
        </DemoField>

        <DemoField label="ariaLabel（空=默认）" :label-width="labelWidth" grow>
          <NeumorphismInput v-model="asciiAriaLabel" :size="36" />
        </DemoField>
      </template>
    </DemoPlayground>
  </div>
</template>
