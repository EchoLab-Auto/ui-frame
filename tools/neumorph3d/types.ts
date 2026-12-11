/**
 * 交互台与渲染 Worker 之间的消息契约。
 *
 * 单独成文件是为了让两个入口（`main.ts` / `render.worker.ts`）共用同一份类型 ——
 * 参数有 16 个，靠肉眼对齐两处 interface 迟早会漂。
 */

import type { HeightProfile } from '../../src/analysis/neumorph3d/geometry'

/** 一帧渲染需要的全部参数（= 面板上所有控件）。 */
export interface RenderParams {
  /** 截面形状 */
  profile: HeightProfile
  /** 凸起高度（px） */
  height: number
  /** 过渡跨度（px；`arc` 下同时是圆弧半径） */
  edge: number
  /** 卡片轮廓圆角（px） */
  radius: number
  /** 主光在总辐照度中的占比 */
  keyFraction: number
  /** 环境光在侧面上的相对亮度（1 = 完全包围） */
  ambientSide: number
  /** 遮蔽强度（1 = 单次几何 AO） */
  aoStrength: number
  /** 高光强度 */
  specular: number
  /** 高光锐度（Blinn-Phong 指数） */
  shininess: number
  /** 卡片反照率（`#rrggbb`） */
  albedo: string
  /** 背板反照率（`#rrggbb`） */
  backdrop: string
  /** 主光方位角（度；225 = 屏幕左上） */
  azimuth: number
  /** 主光仰角（度） */
  elevation: number
  /** 面光源尺寸（px） */
  lightSize: number
  /** 光源距离（px） */
  lightDistance: number
  /** 预览像素宽度（高度按画面比例推导） */
  pixelWidth: number
  /** 每像素每轴超采样数 */
  supersample: number
  /** 面光源抖动种子（固定 → 结果可复现） */
  seed: number
}

/** 一块像素 + 它覆盖的 CSS 尺寸（供指标换算）。 */
export interface PanelPixels {
  width: number
  height: number
  view: { width: number; height: number }
  /** sRGB 8bit RGBA */
  srgb: Uint8ClampedArray
}

/** 剖面/指标（都在 Worker 里算 —— 需要像素级双线性采样）。 */
export interface Softness {
  /** 远处平面亮度（校准看守值：应贴着反照率） */
  plane: number
  /** 平顶亮度 */
  top: number
  /** 亮带峰值与位置（负 = 轮廓内侧） */
  peak: number
  peakAt: number
  /** 最暗处（圆弧末端/侧壁）亮度 */
  wall: number
  /** 亮带增益 = peak − top */
  gain: number
  /** 暗部落差 = top − wall */
  drop: number
  /** 剖面最大亮度梯度（sRGB 级/px）与位置 */
  maxGrad: number
  maxGradAt: number
}

export interface RenderReply {
  /** 请求序号（主线程用它丢弃过期结果） */
  id: number
  truth: PanelPixels
  css: PanelPixels
  /** 真值 vs CSS 的亮度均方根误差 */
  rmse: number
  truthMetrics: Softness
  cssMetrics: Softness
  /** 沿左边缘中点的亮度剖面（负 = 卡片内部） */
  truthProfile: number[]
  cssProfile: number[]
  /** 剖面采样距离序列（px） */
  profileDistances: number[]
  /** 渲染耗时（真值 + CSS，毫秒） */
  elapsedMs: number
}

export interface RenderRequest {
  id: number
  params: RenderParams
}

/** Worker 侧错误回报（参数非法时不至于静默失败）。 */
export interface RenderError {
  id: number
  message: string
}

/** 剖面采样范围（px，相对轮廓）。 */
export const PROFILE_FROM = -18
export const PROFILE_TO = 26
export const PROFILE_COUNT = 89
