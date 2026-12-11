/**
 * 新拟态三维参考渲染器 · 分析报告
 *
 * 一个函数给出全套对照图与指标，`scripts/neumorph3d-report.mjs` 负责落成 PNG。
 * 这里只做纯计算（不碰 fs / DOM），所以它既能被脚本调用、也能被测试调用。
 *
 * ## 场景是怎么定的
 *
 * 尺寸、色值、阴影参数**全部取自面板真实代码**，不是拍脑袋的示意值：
 *
 * - 卡片：285×240，`border-radius: 20px`（截图里那张 Shell 卡的实际 CSS 尺寸）；
 * - 暗色：背板 `#1c1c1c`、卡片 `#1c1c1c`（同色！这是问题的前提）、
 *   高光 `-4px -4px 12px rgba(255,255,255,.14)`、投影 `8px 8px 20px rgba(0,0,0,.5)`
 *   —— 即 `NeumorphismCard` 的 `elevation: 2`；
 * - 亮色：背板/卡片 `#e0e0e0`、高光 `rgba(255,255,255,.8)`、投影 `rgba(0,0,0,.15)`。
 *
 * ## 两种"画法"
 *
 * - `render()`：三维真相（高度场 + 面光源 + AO + 微表面高光）。
 * - `renderCssCard()`：浏览器实际会画出来的东西（剪影偏移 + 模糊）。
 *
 * 指标（`metrics.ts`）把两者的差异压缩成几个数：`cornerExcess` 就是"方形光晕"的
 * 直接度量，与色值无关。
 */

import { renderCssCard, type CssCardSpec, type ShadowLayer } from './css-shadow'
import { type HeightModel, type RoundedRectShape } from './geometry'
import type { KeyLight } from './lighting'
import {
  arcProfile,
  cornerExcess,
  luminanceAt,
  mean,
  peakAngle,
  rmse,
  type Sampler,
} from './metrics'
import { render } from './render'

/** 被测卡片（= 截图里那张卡） */
export const CARD: RoundedRectShape = { width: 285, height: 240, radius: 20 }

/** 画面覆盖范围：卡片 + 36px 边距（够放下 20px 模糊的阴影尾巴） */
const VIEW = { width: CARD.width + 72, height: CARD.height + 72 }

/**
 * 光照档位（"硬"与"柔"）。
 *
 * 方位/仰角/距离固定 —— 那是**光从哪来**，不该为柔度让步；柔度是另外四个旋钮：
 *
 * | 旋钮 | 作用 | 硬 → 柔 |
 * | --- | --- | --- |
 * | `keyFraction` | 主光在总辐照度里的占比 | 0.45 → 0.32（更多漫射） |
 * | `ambientSide` | 环境光在侧面上的相对亮度（0.5 = 纯上半球） | 0.5 → 0.9（光更"包围"） |
 * | `aoStrength` | 遮蔽强度（1 = 纯几何 AO；越小越接近多次反弹） | 1 → 0.35（暗部被填平） |
 * | `光源尺寸` | 面光源的角半径 → 高光弥散 | 220 → 700 |
 *
 * 四个一起调才是"光变柔"；只降主光会整体变暗，只削高光会丢掉立体感。
 * 数值来自对同一场景的扫描（平面亮度必须仍是 30，即标定不能破）。
 */
export interface LightGrade {
  id: 'hard' | 'soft'
  label: string
  keyFraction: number
  ambientSide: number
  aoStrength: number
  specular: number
  shininess: number
  light: KeyLight
}

const LIGHT_AXIS = { azimuth: 225, elevation: 38, distance: 620, samples: 5 } as const

/** 现状（面板当前观感）：窄瓣高光、纯上半球环境光、满强度 AO、小面光源。 */
export const GRADE_HARD: LightGrade = {
  id: 'hard',
  label: '硬（现状）',
  keyFraction: 0.45,
  ambientSide: 0.5,
  aoStrength: 1,
  specular: 0.05,
  shininess: 24,
  light: { ...LIGHT_AXIS, width: 220, height: 220 },
}

/**
 * 柔和档：光更包围、暗部被间接光填平、高光更弥散。
 *
 * 为什么不是"越柔越好"：把 `specular` 压到 0.03、`aoStrength` 压到 0.3，
 * 落差还能再降到 7、梯度再降到 10，但圆角带的亮增量也一起归零 ——
 * 观感从"软胶凸起"退化成"一块没有起伏��板"。所以这里选的是
 * **对比降三成、亮带仍留 2 级** 的位置。
 */
export const GRADE_SOFT: LightGrade = {
  id: 'soft',
  label: '柔',
  keyFraction: 0.35,
  ambientSide: 0.9,
  aoStrength: 0.35,
  specular: 0.045,
  shininess: 28,
  light: { ...LIGHT_AXIS, width: 300, height: 300 },
}

/**
 * 三维模型：`arc`（凸台）—— **底部 90° 圆角 + 平顶**，圆角永远与基准面相切。
 *
 * 参数口径（2026-11 用户指定）：**圆弧半径 = 凸台高度的一半**。
 * `edge` = 圆角半径 6px、`height` = 凸起 12px，于是：
 * - 圆弧（半径 6）从轮廓点起步、与基准面相切，扫满 90° 后高度到 6px、切线竖直；
 * - 余下 6px 由**竖直侧面**补齐（`d = 6px` 处），其上为平顶。
 *
 * 注意一个几何必然：只要 `h > r`，圆弧末端就已经竖直，再往上只能是竖直面，
 * 而平顶是水平的 —— 两者相交必然是直角。想要完全没有这条直角边，只能取 `r = h`。
 */
export const ARC: HeightModel = {
  shape: CARD,
  profile: 'arc',
  height: 12,
  edge: 6,
}

/**
 * 三维模型：`speed`（**连续曲率**）—— 用五次曲线代替标准圆弧。
 *
 * `z(d) = h · S(d / r)`，`S(u) = 6u⁵ − 15u⁴ + 10u³`。两端二阶导都是 0，
 * 所以在基准面与平顶处**曲率都连续为 0** —— 没有"圆弧开始/结束"的接缝，
 * 也就没有 `arc` 那条被眼睛读成"硬"的曲率跳变。
 *
 * 主用配置 `edge = 6px`（= h/2，沿用之前指定的比例）；对照配置见 [`SPEED_WIDE`]。
 * 注意五次曲线的最大坡度是圆弧的约 1.9 倍，所以同样的 `edge` 下它更"陡"——
 * 想要同等柔和度，`edge` 应当取到 `h` 附近（见 `SPEED_WIDE`）。
 */
export const SPEED: HeightModel = {
  shape: CARD,
  profile: 'speed',
  height: 12,
  edge: 6,
}

/**
 * 三维模型：`clothoid`（**连续曲率 + 无拐点**，推荐）。
 *
 * 曲率沿弧长按下图变化：`0 → 峰值 → （恒定） → 峰值 → 0`。两端曲率为 0，
 * 所以与基准面、与竖直侧壁都曲率连续；全程同号，所以**没有拐点**（不反弯）。
 *
 * 与 [`SPEED`] 的区别：smootherstep 的两端也连续，但中段二阶导变号（有拐点），
 * 观感"被吸上去"且形薄（曲率峰值 1.07 vs clothoid 0.36）。clothoid 是真正对的那条。
 *
 * `edge = 6px = h/2`：clothoid 自身比例下限约 1.04，这里横向压缩 2 倍
 * （曲率放大 4 倍），形状仍连续、无拐点。要完全免压缩，见 [`CLOTHOID_WIDE`]。
 */
export const CLOTHOID: HeightModel = {
  shape: CARD,
  profile: 'clothoid',
  height: 12,
  edge: 6,
}

/** clothoid 的免压缩配置（`edge = h`）：曲率峰值只有 0.089，四条曲线里最柔。 */
export const CLOTHOID_WIDE: HeightModel = {
  shape: CARD,
  profile: 'clothoid',
  height: 12,
  edge: 12,
}

/** 连续曲率的宽配置（`edge = h`）：曲率峰值低一半，观感更柔。 */
export const SPEED_WIDE: HeightModel = {
  shape: CARD,
  profile: 'speed',
  height: 12,
  edge: 12,
}

/** 暗色主题的实际阴影（`NeumorphismCard` elevation 2 + 暗色 token） */
const DARK_OUTER: ShadowLayer[] = [
  { offsetX: 0, offsetY: 2, blur: 4, spread: 0, color: '#00000080' },
  { offsetX: 8, offsetY: 8, blur: 20, spread: 0, color: '#00000080' },
  { offsetX: -4, offsetY: -4, blur: 12, spread: 0, color: '#ffffff24' },
]

/** 亮色主题的实际阴影 */
const LIGHT_OUTER: ShadowLayer[] = [
  { offsetX: 0, offsetY: 2, blur: 4, spread: 0, color: '#00000026' },
  { offsetX: 8, offsetY: 8, blur: 20, spread: 0, color: '#00000026' },
  { offsetX: -4, offsetY: -4, blur: 12, spread: 0, color: '#ffffffcc' },
]

export interface ThemeColors {
  backdrop: string
  surface: string
  outer: ShadowLayer[]
}

export const DARK: ThemeColors = { backdrop: '#1c1c1c', surface: '#1c1c1c', outer: DARK_OUTER }
/** 参考方案：卡片底色抬一档（`--nm-surface-raised`），其余不动 */
export const DARK_RAISED: ThemeColors = { ...DARK, surface: '#2a2a2a' }
export const LIGHT_THEME: ThemeColors = {
  backdrop: '#e0e0e0',
  surface: '#e0e0e0',
  outer: LIGHT_OUTER,
}
export const LIGHT_RAISED: ThemeColors = { ...LIGHT_THEME, surface: '#e5e5e5' }

export interface Panel extends Sampler {
  id: string
  label: string
}

export interface PanelMetrics {
  /** 角部超额（1 = 与直边同亮；>1.15 = 角上凭空多出一块） */
  cornerExcess: number
  /** 峰值所在角度（225 = 正对角；180/270 = 两条直边） */
  peakAngle: number
  /** 弧线上三个关键点的亮度 */
  atLeftEdge: number
  atDiagonal: number
  atTopEdge: number
  /** 与三维真相的均方根误差（sRGB 亮度） */
  rmseVsTruth: number
}

export interface Report {
  shape: RoundedRectShape
  view: { width: number; height: number }
  panels: Panel[]
  metrics: Record<string, PanelMetrics>
}

const scalePixels = (scale: number) => ({
  width: Math.round(VIEW.width * scale),
  height: Math.round(VIEW.height * scale),
})

/**
 * 渲染「三维真相」。
 *
 * `shininess` 固定 24（哑光表面：平面朝上时半角方向偏 33°，`cos^24 ≈ 0.015`，
 * 几乎不反射；只有斜面才亮）。**不要为了"柔"去压低它**：宽瓣会把平面也一起提亮，
 * 参考图整体发白、标定失效 —— 柔和应当由光源尺寸 + 主光占比 + 环境光均匀度来做。
 */
export function renderTruth(
  theme: ThemeColors,
  scale = 2,
  grade: LightGrade = GRADE_SOFT,
  model: HeightModel = CLOTHOID
): Panel {
  const result = render({
    model,
    light: grade.light,
    material: {
      albedo: theme.surface,
      backdrop: theme.backdrop,
      specular: grade.specular,
      shininess: grade.shininess,
    },
    keyFraction: grade.keyFraction,
    ambientSide: grade.ambientSide,
    aoStrength: grade.aoStrength,
    pixels: scalePixels(scale),
    view: VIEW,
    supersample: 2,
    seed: 7,
  })
  return {
    id: 'truth',
    label: '三维真相',
    width: result.width,
    height: result.height,
    view: VIEW,
    srgb: result.srgb,
  }
}

/** 渲染「CSS 方案」。 */
export function renderCss(theme: ThemeColors, scale = 2): Panel {
  const spec: CssCardSpec = {
    shape: CARD,
    view: VIEW,
    pixels: scalePixels(scale),
    backdrop: theme.backdrop,
    surface: theme.surface,
    outer: theme.outer,
    inset: [],
  }
  const out = renderCssCard(spec)
  return {
    id: 'css',
    label: 'CSS 方案',
    width: out.width,
    height: out.height,
    view: VIEW,
    srgb: out.srgb,
  }
}

/** 单个面板的角部指标（弧线取轮廓外 6px —— 阴影/光晕最明显的那一圈）。 */
export function measure(panel: Panel, truth: Panel): PanelMetrics {
  const arc = arcProfile(panel, CARD, 6, 33)
  return {
    cornerExcess: cornerExcess(arc),
    peakAngle: peakAngle(arc),
    atLeftEdge: arc[0],
    atDiagonal: arc[Math.floor(arc.length / 2)],
    atTopEdge: arc[arc.length - 1],
    rmseVsTruth: rmse(panel, truth),
  }
}

/**
 * 跨左边缘的径向剖面（经过卡片左边缘中点，沿 −x 方向）。
 *
 * `distance` 以轮廓为 0：**正值在外侧、负值在卡片内部**。
 * 返回 `peakDistance` = 亮度峰值的位置 —— 这是本次分析最锋利的一个判据：
 *
 * - **三维真相**：峰值在**表面内侧**（负值，落在倒角上）。因为亮的是斜面本身。
 * - **CSS 剪影**：峰值在**轮廓外侧**（正值，`|offset|` 附近）。因为它画的是"影子"，
 *   只是把白色影子往左上挪了 4px —— 高光天生与形状脱开。
 *
 * 这条差异与色值、主题都无关，是两种画法的结构性差别。
 */
export function edgeProfile(
  panel: Panel,
  fromInset = -28,
  toOutside = 28,
  count = 57
): { distance: number[]; luminance: number[]; peakDistance: number } {
  const distance: number[] = []
  const luminance: number[] = []
  for (let i = 0; i < count; i += 1) {
    const d = fromInset + ((toOutside - fromInset) * i) / (count - 1)
    distance.push(d)
    luminance.push(luminanceAt(panel, -CARD.width / 2 - d, 0))
  }
  let best = 0
  for (let i = 1; i < luminance.length; i += 1) if (luminance[i] > luminance[best]) best = i
  return { distance, luminance, peakDistance: distance[best] }
}

/**
 * 高光扫掠实验：固定偏移（-4, -4），只改模糊半径，看角部超额怎么变。
 *
 * 这是"为什么会出方形"的**因果证据**：模糊半径小于约 2×偏移时，两条直边的
 * 模糊尾巴在圆角处还没来得及互相融合，就直接相加 —— 角上出现一块强度约等于
 * 单边之和的亮斑，而它的外边界是两条直线的硬相交（直角）。
 */
export function sweepHighlight(
  theme: ThemeColors = DARK,
  offsets: number[] = [4, 6, 8, 12, 16, 24]
): { blur: number; cornerExcess: number; diagonal: number; edge: number }[] {
  return offsets.map(blur => {
    const spec: CssCardSpec = {
      shape: CARD,
      view: VIEW,
      pixels: { width: Math.round(VIEW.width), height: Math.round(VIEW.height) },
      backdrop: theme.backdrop,
      surface: theme.surface,
      outer: [{ offsetX: -4, offsetY: -4, blur, spread: 0, color: '#ffffff24' }],
      inset: [],
    }
    const out = renderCssCard(spec)
    const panel: Panel = {
      id: `sweep-${blur}`,
      label: `${blur}px`,
      width: out.width,
      height: out.height,
      view: VIEW,
      srgb: out.srgb,
    }
    const arc = arcProfile(panel, CARD, 6, 33)
    return {
      blur,
      cornerExcess: cornerExcess(arc),
      diagonal: arc[Math.floor(arc.length / 2)],
      edge: (arc[0] + arc[arc.length - 1]) / 2,
    }
  })
}

/** 组装整份报告。 */
export function buildReport(scale = 2): Report {
  const cssDark = renderCss(DARK, scale)
  const cssDarkRaised = renderCss(DARK_RAISED, scale)
  const cssLight = renderCss(LIGHT_THEME, scale)
  const truthHard = renderTruth(DARK, scale, GRADE_HARD)
  const truthSoft = renderTruth(DARK, scale, GRADE_SOFT)
  const truthArc = renderTruth(DARK, scale, GRADE_SOFT, ARC)
  const truthClothWide = renderTruth(DARK, scale, GRADE_SOFT, CLOTHOID_WIDE)
  const truthRaised = renderTruth(DARK_RAISED, scale, GRADE_SOFT)
  const truthLight = renderTruth(LIGHT_THEME, scale, GRADE_SOFT)

  const panels: Panel[] = [
    { ...cssDark, id: 'css-dark', label: 'CSS · 暗色（现状）' },
    { ...truthHard, id: 'truth-hard', label: '三维 · 暗色（硬光）' },
    { ...truthSoft, id: 'truth-soft', label: '三维 · 暗色（柔光，连续曲率 h/2）' },
    { ...truthArc, id: 'truth-arc', label: '三维 · 暗色（柔光，标准圆弧 h/2）' },
    { ...truthClothWide, id: 'truth-speed-wide', label: '三维 · 暗色（柔光，clothoid r=h）' },
    { ...cssDarkRaised, id: 'css-dark-raised', label: 'CSS · 暗色 + 卡片抬一档' },
    { ...truthRaised, id: 'truth-dark-raised', label: '三维 · 暗色 + 卡片抬一档' },
    { ...cssLight, id: 'css-light', label: 'CSS · 亮色（现状）' },
    { ...truthLight, id: 'truth-light', label: '三维 · 亮色' },
  ]

  const byId = Object.fromEntries(panels.map(p => [p.id, p]))
  const metrics: Record<string, PanelMetrics> = {
    'css-dark': measure(byId['css-dark'], byId['truth-soft']),
    'truth-hard': measure(byId['truth-hard'], byId['truth-hard']),
    'truth-soft': measure(byId['truth-soft'], byId['truth-soft']),
    'truth-arc': measure(byId['truth-arc'], byId['truth-arc']),
    'truth-speed-wide': measure(byId['truth-speed-wide'], byId['truth-speed-wide']),
    'css-dark-raised': measure(byId['css-dark-raised'], byId['truth-dark-raised']),
    'truth-dark-raised': measure(byId['truth-dark-raised'], byId['truth-dark-raised']),
    'css-light': measure(byId['css-light'], byId['truth-light']),
    'truth-light': measure(byId['truth-light'], byId['truth-light']),
  }

  return { shape: CARD, view: VIEW, panels, metrics }
}

/**
 * 柔度的量化：沿左边缘中点的径向剖面，取三个数。
 *
 * - `gain`：圆角带峰值相对平顶的增量（越大越"亮得跳"）
 * - `drop`：平顶相对圆弧末端暗线（最小亮度）的落差（越大越"暗得死"）
 * - `maxGrad`：剖面的最大亮度梯度（sRGB 级/px）—— **这是"锐不锐"的直接度量**
 *
 * 三个数都下降，就是"光变柔"的机械定义；比"看起来柔一点"可回归。
 */
export interface SoftnessMetrics {
  /** 远处平面亮度（校准口径的看守值：必须仍等于反照率） */
  plane: number
  /** 平顶亮度 */
  top: number
  /** 圆角带峰值与位置 */
  peak: number
  peakAt: number
  /** 圆弧末端暗线亮度 */
  wall: number
  gain: number
  drop: number
  /** 剖面最大亮度梯度（sRGB 级/px）与位置 */
  maxGrad: number
  maxGradAt: number
}

export function softness(panel: Panel, model: HeightModel = SPEED): SoftnessMetrics {
  const step = 0.5
  const samples: { d: number; v: number }[] = []
  for (let d = -14; d <= 16; d += step)
    samples.push({ d, v: luminanceAt(panel, -CARD.width / 2 + d, 0) })
  const at = (target: number) => {
    let best = samples[0]
    for (const s of samples) if (Math.abs(s.d - target) < Math.abs(best.d - target)) best = s
    return best.v
  }
  const top = at(14)
  let peak = -1
  let peakAt = 0
  for (const s of samples) {
    if (s.d >= 0.5 && s.d <= model.edge && s.v > peak) {
      peak = s.v
      peakAt = s.d
    }
  }
  const wallWindow = samples.filter(s => s.d >= model.edge - 1.5 && s.d <= model.edge + 1.5)
  const wall = wallWindow.reduce((m, s) => Math.min(m, s.v), Infinity)
  let maxGrad = 0
  let maxGradAt = 0
  for (let i = 1; i < samples.length; i += 1) {
    const g = Math.abs(samples[i].v - samples[i - 1].v) / step
    if (g > maxGrad) {
      maxGrad = g
      maxGradAt = samples[i].d
    }
  }
  return {
    plane: at(-12),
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

/** 卡片正中心的亮度（"顶面亮不亮"，用于验证底面校准）。 */
export function centerLuminance(panel: Panel): number {
  return luminanceAt(panel, 0, 0)
}

/** 直边外 6px 的亮度均值（对照角部用）。 */
export function edgeBandLuminance(panel: Panel): number {
  const left = luminanceAt(panel, -CARD.width / 2 - 6, 0)
  const top = luminanceAt(panel, 0, -CARD.height / 2 - 6)
  return mean([left, top])
}
