/**
 * 新拟态三维参考渲染器（analysis only）
 *
 * 用途：把「新拟态表面」当成真实几何渲染出来，作为**参考真相**；再把 CSS
 * `box-shadow` 的等价实现用同一套像素网格算一遍，两者对比，把"自然不自然"
 * 压缩成可测量的指标。结论见 `document/develop/neumorph-geometry.md`。
 *
 * ⚠️ 这里**不是**组件代码：不导出到包入口（`src/index.ts` 不引用本目录），
 * 不进 bundle，只在开发期与测试里使用。`src/analysis/**` 的唯一产物是
 * 结论与参数口径，不是运行时依赖。
 *
 * 目录：
 * - `geometry.ts`  圆角矩形 SDF → 高度场 → 法线
 * - `lighting.ts`  面光源采样、软阴影、环境光遮蔽、光照标定
 * - `render.ts`    正交俯视的参考渲染主循环
 * - `css-shadow.ts` `box-shadow` 规范级复刻（剪影+偏移+模糊+合成）
 * - `metrics.ts`   弧线采样、角部超额、RMSE
 * - `report.ts`    真实面板参数的整套对照场景
 * - `random.ts`    确定性 PRNG（渲染可复现）
 * - `color.ts`     sRGB ↔ 线性 的显式边界
 * - `types.ts`     小工具类型与向量运算
 */

export { mulberry32 } from './random'

export {
  hexToLinear,
  linearToBytes,
  linearToSrgb,
  parseHex,
  sRgbLuminance,
  srgbToLinear,
  type LinearRgb,
  type SrgbRgb,
} from './color'

export { cross, dot, normalize, type Vec2, type Vec3 } from './types'

export {
  arcHeight,
  curvatureAt,
  sectionCurvature,
  speedHeight,
  buildHeightField,
  heightAt,
  normalAt,
  roundedRectSdf,
  shapeCoverage,
  smoothstep01,
  type HeightField,
  type HeightModel,
  type HeightProfile,
  type RoundedRectShape,
} from './geometry'

export {
  ambientOcclusion,
  averageNdotL,
  calibrate,
  keyDirection,
  lightVisibility,
  sampleLightPoints,
  type KeyLight,
  type LightCalibration,
  type OcclusionOptions,
} from './lighting'

export {
  pixelToScene,
  render,
  resolveView,
  type Material,
  type RenderResult,
  type RenderSpec,
} from './render'

export {
  blurMask,
  gaussianKernel,
  insetShadowAlpha,
  rasterizeMask,
  renderCssCard,
  shadowAlpha,
  shiftMask,
  type CssCardSpec,
  type CssView,
  type ShadowLayer,
} from './css-shadow'

export {
  arcProfile,
  cornerArc,
  cornerExcess,
  lineProfile,
  luminanceAt,
  maxAbsDiff,
  mean,
  median,
  peak,
  peakAngle,
  rmse,
  sceneToPixel,
  type Point,
  type Sampler,
} from './metrics'

export {
  ARC,
  CLOTHOID,
  CLOTHOID_WIDE,
  SPEED,
  SPEED_WIDE,
  buildReport,
  centerLuminance,
  CARD,
  DARK,
  DARK_RAISED,
  edgeBandLuminance,
  edgeProfile,
  GRADE_HARD,
  GRADE_SOFT,
  LIGHT_RAISED,
  LIGHT_THEME,
  measure,
  renderCss,
  renderTruth,
  softness,
  type LightGrade,
  type SoftnessMetrics,
  sweepHighlight,
  type Panel,
  type PanelMetrics,
  type Report,
  type ThemeColors,
} from './report'
