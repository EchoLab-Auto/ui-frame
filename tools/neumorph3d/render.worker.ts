/// <reference lib="webworker" />
/**
 * 渲染 Worker。
 *
 * ## 为什么必须开线程
 *
 * `render()` 是 CPU 参考渲染：每个像素要发射 `samples²` 条阴影射线 + 若干 AO 射线，
 * 一帧几百毫秒到一两秒。放主线程会让滑杆拖不动（每个 input 事件都卡住）。
 * 丢进 Worker 后主线程只负责画 canvas 与画曲线 —— 交互始终跟手。
 *
 * ## 为什么直接调底层而非 `report.ts` 的封装
 *
 * `renderTruth()` / `renderCss()` 把模型、像素尺寸、光照档位都写死在面板那张卡上，
 * 而交互台要自由改 `radius` / `height` / `edge` / 分辨率。所以这里自己组装
 * `RenderSpec` 与 `CssCardSpec`，只借用它们的**常量表**（阴影层、卡片尺寸）。
 *
 * ## 阴影表按背板明暗切换
 *
 * CSS 那一侧的 `box-shadow` 用的是主题 token（暗/亮两套）。背板色被改成浅色时
 * 必须同步换成亮色阴影表，否则会拿 `rgba(255,255,255,.14)` 去画在白底上 ——
 * 那正是"CSS 方案在亮色主题下也不一样"的原因，交互台必须如实复现。
 */

import {
  renderCssCard,
  type CssCardSpec,
  type ShadowLayer,
} from '../../src/analysis/neumorph3d/css-shadow'
import { sRgbLuminance, parseHex } from '../../src/analysis/neumorph3d/color'
import type { HeightModel } from '../../src/analysis/neumorph3d/geometry'
import { luminanceAt } from '../../src/analysis/neumorph3d/metrics'
import { render } from '../../src/analysis/neumorph3d/render'
import { CARD, DARK, LIGHT_THEME } from '../../src/analysis/neumorph3d/report'
import {
  PROFILE_COUNT,
  PROFILE_FROM,
  PROFILE_TO,
  type PanelPixels,
  type RenderReply,
  type RenderRequest,
  type Softness,
} from './types'

const ctx = self as unknown as DedicatedWorkerGlobalScope

/** 画面边距（px）：够放下 20px 模糊的阴影尾巴。与 `report.ts` 同口径。 */
const MARGIN = 36

/** 暗色还是亮色主题：按背板亮度分成两半。 */
function isLightBackdrop(backdrop: string): boolean {
  const { rgb } = parseHex(backdrop)
  return sRgbLuminance(rgb[0], rgb[1], rgb[2]) > 128
}

/** 取当前主题的 `elevation: 2` 三层阴影（与 `NeumorphismCard` 一致）。 */
function outerLayers(light: boolean): ShadowLayer[] {
  return light ? LIGHT_THEME.outer : DARK.outer
}

/** 把 `RenderResult` 裁成只含像素与几何的传输体。 */
function toPanel(
  srgb: Uint8ClampedArray,
  width: number,
  height: number,
  view: { width: number; height: number }
): PanelPixels {
  return { width, height, view, srgb }
}

/** 指标采样用的最小面板形状（`luminanceAt` 只需要这些字段）。 */
interface SamplerPanel {
  width: number
  height: number
  view: { width: number; height: number }
  srgb: Uint8ClampedArray
}

/**
 * 剖面指标：沿左边缘中点扫描，取五个数。
 *
 * 采样范围随 `edge` 自适应：`edge` 大时（如 30px）固定在 −14..16 会看不到末端暗线。
 * 峰值只在轮廓内侧找（CSS 的峰值在轮廓外，那里会被判为"无内侧亮带"，这也是结论之一）。
 */
function measure(panel: SamplerPanel, edge: number): Softness {
  const reach = Math.max(edge * 1.6, 18)
  const samples: { d: number; v: number }[] = []
  const steps = Math.max(80, Math.round(reach * 8))
  for (let i = 0; i <= steps; i += 1) {
    const d = -reach + (2 * reach * i) / steps
    samples.push({ d, v: luminanceAt(panel, -CARD.width / 2 + d, 0) })
  }
  const at = (target: number): number => {
    let best = samples[0]
    for (const s of samples) {
      if (Math.abs(s.d - target) < Math.abs(best.d - target)) best = s
    }
    return best.v
  }
  // 注意符号：d > 0 = 轮廓**内侧**（`heightAt` 的约定），所以最内侧 = +reach，最外侧 = −reach。
  const top = at(reach - 2)
  const plane = at(-reach + 2)
  // 峰值窗口故意**跨到轮廓外侧**（−8px）：CSS 的亮带天生漂在外面，
  // 只看内侧会把它的真实峰值切掉，反而读不出"两者分居轮廓两侧"这个结论。
  let peak = Number.NEGATIVE_INFINITY
  let peakAt = 0
  for (const s of samples) {
    if (s.d >= -8 && s.d <= Math.max(edge, 2) && s.v > peak) {
      peak = s.v
      peakAt = s.d
    }
  }
  if (!Number.isFinite(peak)) {
    peak = top
    peakAt = 0
  }
  const wallWindow = samples.filter(s => s.d >= edge - 1.5 && s.d <= edge + 1.5)
  const wall = wallWindow.reduce((m, s) => Math.min(m, s.v), Number.POSITIVE_INFINITY)
  let maxGrad = 0
  let maxGradAt = 0
  for (let i = 1; i < samples.length; i += 1) {
    const stepPx = samples[i].d - samples[i - 1].d
    const g = Math.abs(samples[i].v - samples[i - 1].v) / stepPx
    if (g > maxGrad) {
      maxGrad = g
      maxGradAt = samples[i].d
    }
  }
  return {
    plane,
    top,
    peak,
    peakAt,
    wall,
    gain: peak - top,
    drop: top - wall,
    maxGrad,
    maxGradAt,
  }
}

/** 沿左边缘中点的固定步长剖面（给折线图用）。 */
function profileOf(panel: SamplerPanel): number[] {
  const out: number[] = []
  for (let i = 0; i < PROFILE_COUNT; i += 1) {
    const d = PROFILE_FROM + ((PROFILE_TO - PROFILE_FROM) * i) / (PROFILE_COUNT - 1)
    out.push(luminanceAt(panel, -CARD.width / 2 + d, 0))
  }
  return out
}

/** 真值 vs CSS 的亮度均方根误差。 */
function rmseOf(a: SamplerPanel, b: SamplerPanel): number {
  const n = Math.min(a.width * a.height, b.width * b.height)
  let acc = 0
  for (let i = 0; i < n; i += 1) {
    const at = i * 4
    const la = 0.2126 * a.srgb[at] + 0.7152 * a.srgb[at + 1] + 0.0722 * a.srgb[at + 2]
    const lb = 0.2126 * b.srgb[at] + 0.7152 * b.srgb[at + 1] + 0.0722 * b.srgb[at + 2]
    acc += (la - lb) ** 2
  }
  return Math.sqrt(acc / Math.max(1, n))
}

function run(id: number, params: RenderRequest['params']): RenderReply {
  const shape = { width: CARD.width, height: CARD.height, radius: params.radius }
  const view = { width: CARD.width + MARGIN * 2, height: CARD.height + MARGIN * 2 }
  const height = Math.max(8, Math.round((params.pixelWidth * view.height) / view.width))
  const pixels = { width: Math.round(params.pixelWidth), height }

  const model: HeightModel = {
    shape,
    profile: params.profile,
    height: params.height,
    edge: params.edge,
  }

  const started = performance.now()
  const truth = render({
    model,
    light: {
      azimuth: params.azimuth,
      elevation: params.elevation,
      distance: params.lightDistance,
      width: params.lightSize,
      height: params.lightSize,
      samples: params.supersample > 1 ? 5 : 4,
    },
    material: {
      albedo: params.albedo,
      backdrop: params.backdrop,
      specular: params.specular,
      shininess: params.shininess,
    },
    keyFraction: params.keyFraction,
    ambientSide: params.ambientSide,
    aoStrength: params.aoStrength,
    pixels,
    view,
    supersample: params.supersample,
    seed: params.seed,
    // 预览分辨率下栅格取 1px 就够；再细只是让耗时翻倍
    fieldStep: 1,
  })

  const cssSpec: CssCardSpec = {
    shape,
    view,
    pixels,
    backdrop: params.backdrop,
    surface: params.albedo,
    outer: outerLayers(isLightBackdrop(params.backdrop)),
    inset: [],
  }
  const css = renderCssCard(cssSpec)
  const elapsedMs = performance.now() - started

  const truthPanel = toPanel(truth.srgb, truth.width, truth.height, view)
  const cssPanel = toPanel(css.srgb, css.width, css.height, view)

  return {
    id,
    truth: truthPanel,
    css: cssPanel,
    rmse: rmseOf(truthPanel, cssPanel),
    truthMetrics: measure(truthPanel, params.edge),
    cssMetrics: measure(cssPanel, params.edge),
    truthProfile: profileOf(truthPanel),
    cssProfile: profileOf(cssPanel),
    profileDistances: Array.from(
      { length: PROFILE_COUNT },
      (_, i) => PROFILE_FROM + ((PROFILE_TO - PROFILE_FROM) * i) / (PROFILE_COUNT - 1)
    ),
    elapsedMs,
  }
}

ctx.onmessage = (event: MessageEvent<RenderRequest>) => {
  const { id, params } = event.data
  try {
    ctx.postMessage(run(id, params))
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    ctx.postMessage({ id, message })
  }
}
