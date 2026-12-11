/**
 * 新拟态三维参考渲染器 · 主循环
 *
 * 正交相机从 +z 俯视（UI 的视角就是正对屏幕，没有透视），逐像素求：
 *
 *   辐射亮度 = 反照率 · (主光 + 环境光) + 高光
 *
 * 每一项都来自真正的几何与遮挡（见 `geometry.ts` / `lighting.ts`），
 * 没有任何"画出来的高光"。这就是"参考真相"的含义 —— 它慢、但它是**对的**。
 *
 * ## 校准口径（与 CSS 逐像素可比的前提）
 *
 * 「无遮挡、朝上的平面」渲染结果精确等于反照率（见 `lighting.calibrate`）。
 * 所以同一张图里：背板像素 = `backdrop` 色值、卡片顶面像素 = `albedo` 色值，
 * 只有坡度、遮挡、高光处才偏离。于是"CSS 画歪了多少"可以直接相减。
 *
 * ## 性能
 *
 * 每个着色点要发射 `samples²` 条阴影射线 + `directions` 条 AO 射线，全都是高度场
 * 查表。为此做了两件事：高度场预计算成栅格（1px 步长）、远离形状的点**提前剔除**
 * （`sdf > reach` 时既不可能被遮挡，AO 也必为 1）。默认参数下 300×300 的画面
 * 在秒级完成，适合当"参考图生成器"，不适合当实时渲染。
 */
import { hexToLinear, linearToBytes, type LinearRgb } from './color'
import {
  buildHeightField,
  heightAt,
  normalAt,
  shapeCoverage,
  roundedRectSdf,
  type HeightModel,
} from './geometry'
import {
  ambientOcclusion,
  calibrate,
  lightVisibility,
  sampleLightPoints,
  type KeyLight,
  type OcclusionOptions,
} from './lighting'
import { dot, normalize, type Vec3 } from './types'

/** 材质：漫反射反照率 + 可选的微表面高光（软胶/塑料的"白边"就来自这一项） */
export interface Material {
  /** 卡片表面反照率（sRGB hex） */
  albedo: string
  /** 背板（页面底色）反照率（sRGB hex） */
  backdrop: string
  /**
   * 高光强度（0 = 纯漫反射）。新拟态的"白边"在物理上不是白色涂层，而是
   * 朝光侧的**镜面反射**：法线越好地对准半角方向，白色越亮。取 0.1~0.2 得到
   * 柔和的塑料感；取 0 则只剩明暗（会更像纸）。
   */
  specular?: number
  /** 高光锐度（Blinn-Phong 指数）：软胶 ≈ 6，塑料 ≈ 16，金属 ≈ 60 */
  shininess?: number
}

export interface RenderSpec {
  model: HeightModel
  light: KeyLight
  material: Material
  /** 主光在总辐照度中的占比（其余由环境光补足），默认 0.45 */
  keyFraction?: number
  /**
   * 环境光的**侧面相对亮度**（0..1，默认 0.5）。
   *
   * 环境光按半球模型给：`side + (1 − side) · n.z` —— 朝天（`n.z = 1`）恒为 1，
   * 侧面（`n.z = 0`）为 `side`。
   *
   * - `0.5`：纯上半球（只有天空，没有地面与墙面反弹）。侧面只拿到一半，
   *   平顶与侧壁之间于是有一道明显落差。
   * - **越大越柔和**：等价于"光从四面八方来"（真实房间有地面、墙，光源是大面积软箱）。
   *   侧面被抬高、落差收窄，且**不破坏标定**（朝天平面上该项恒为 1）。
   */
  ambientSide?: number
  /**
   * 环境光遮蔽的强度（0..1，默认 1）。
   *
   * `aoEffective = 1 − strength · (1 − ao)`：`1` = 纯几何 AO（暗部很暗），
   * 越小越"被间接光填平"。物理含义是**多次反弹**——真实房间里缝隙不会黑到底，
   * 因为墙面地面会把光反复弹进来；单次 AO 没有这一项，于是暗部偏死。
   *
   * 朝天平面 `ao = 1` 时该项恒为 1，所以**不影响标定**。
   * 想要"光更柔"，它与 `ambientSide` 是同一路（抬高暗部），但杠杆更大：
   * 侧壁与圆弧末端的暗部主要由 AO 压出来，调它才明显。
   */
  aoStrength?: number
  /** 输出像素尺寸 */
  pixels: { width: number; height: number }
  /** 画面覆盖的 CSS 尺寸；缺省 = 形状 + 边距 */
  view?: { width: number; height: number }
  /** 每像素每轴超采样数（1 = 关，2 = 4 样本） */
  supersample?: number
  /** 面光源抖动种子（固定 → 结果完全可复现） */
  seed?: number
  /** 高度场栅格步长（px，默认 1） */
  fieldStep?: number
  /** 遮挡查询参数（质量/速度旋钮） */
  occlusion?: OcclusionOptions
}

export interface RenderResult {
  width: number
  height: number
  /** 线性 HDR 辐射亮度（w·h·3） */
  linear: Float32Array
  /** sRGB 8bit RGBA（可直接出图） */
  srgb: Uint8ClampedArray
  /** 环境光遮蔽通道（0..1，w·h）—— 分析用 */
  ao: Float32Array
  /** 主光可见度通道（0..1，w·h）—— 分析用 */
  keyVis: Float32Array
  /** 本图覆盖的 CSS 尺寸与换算关系（像素 → CSS 的换算靠它） */
  view: { width: number; height: number }
  cssPerPixel: number
}

/** 画面覆盖范围：形状 + 边距（边距至少容纳阴影与高光的扩散）。 */
export function resolveView(spec: RenderSpec): { width: number; height: number } {
  if (spec.view) return spec.view
  const margin = Math.max(28, spec.model.height * 4)
  return {
    width: spec.model.shape.width + margin * 2,
    height: spec.model.shape.height + margin * 2,
  }
}

/**
 * 等距抽稀：把 `points` 压缩到最多 `max` 个（保持分布均匀、确定性）。
 * 用于"只需方向分布、不需高密度"的通道（如镜面高光）。
 */
function subsample<T>(points: T[], max: number): T[] {
  if (points.length <= max) return points
  const out: T[] = []
  for (let i = 0; i < max; i += 1) {
    out.push(points[Math.floor((i * points.length) / max)])
  }
  return out
}

/**
 * 渲染一张参考图。
 *
 * 返回值里同时给出 `linear`（HDR，供指标计算）与 `srgb`（供出图与 CSS 对比），
 * 两者不可互相推导（sRGB 已经夹到 0..1），所以都留着。
 */
export function render(spec: RenderSpec): RenderResult {
  const model = spec.model
  const view = resolveView(spec)
  const { width, height } = spec.pixels
  const ss = Math.max(1, Math.floor(spec.supersample ?? 2))
  const seed = spec.seed ?? 1
  const keyFraction = spec.keyFraction ?? 0.45
  const ambientSide = Math.max(0, Math.min(1, spec.ambientSide ?? 0.5))
  const aoStrength = Math.max(0, Math.min(1, spec.aoStrength ?? 1))
  const light = spec.light
  const material = spec.material

  const surface = hexToLinear(material.albedo)
  const backdrop = hexToLinear(material.backdrop)
  const specular = material.specular ?? 0
  const shininess = material.shininess ?? 12
  const cal = calibrate(light, keyFraction)
  const lightPoints = sampleLightPoints(light, seed)
  // 高光的"柔度"必须由**光源角半径**决定，而不是靠压低 shininess：
  // 宽瓣会把平面也一起提亮（`cos^n(33°)` 在 n=4 时还有 0.42），
  // 于是「平面 = 反照率」的标定崩掉、明暗层次被冲淡。物理上正确的做法是
  // 对光源各点的镜面反射求平均 —— 光源越大，高光越弥散而能量守恒。
  // 这里给镜面项单独用一个小样本集（≤9 点）控制耗时：它只需要方向分布，
  // 不需要像阴影那样密。
  const specularLights = subsample(lightPoints, 9)

  // 高度场：覆盖画面 + 一圈（遮挡查询会走到画面外）
  const pad = Math.max(24, model.edge * 3)
  const field = buildHeightField(
    model,
    {
      minX: -view.width / 2 - pad,
      minY: -view.height / 2 - pad,
      maxX: view.width / 2 + pad,
      maxY: view.height / 2 + pad,
    },
    spec.fieldStep ?? 1
  )

  // 提前剔除半径：超过它，该点既不可能被任何遮挡物挡住，AO 也必为 1
  const reach = Math.max(model.edge * 3.5, 36)
  const aoRadius = Math.max(24, model.edge * 2.5)
  const viewVertex: Vec3 = { x: 0, y: 0, z: 1 }

  const linear = new Float32Array(width * height * 3)
  const srgb = new Uint8ClampedArray(width * height * 4)
  const aoChannel = new Float32Array(width * height)
  const visChannel = new Float32Array(width * height)
  const cssPerPixel = view.width / width

  const samples = ss * ss
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      let r = 0
      let g = 0
      let b = 0
      let aoSum = 0
      let visSum = 0
      for (let sy = 0; sy < ss; sy += 1) {
        for (let sx = 0; sx < ss; sx += 1) {
          const x = (i + (sx + 0.5) / ss) * cssPerPixel - view.width / 2
          const y = (j + (sy + 0.5) / ss) * cssPerPixel - view.height / 2
          const z = heightAt(model, x, y)
          const normal = normalAt(model, x, y)
          const point: Vec3 = { x, y, z }

          // 反照率：形状内是卡片、形状外是背板（1px 抗锯齿过渡）
          const cover = shapeCoverage(model.shape, x, y)
          const albedo: LinearRgb = [
            backdrop[0] + (surface[0] - backdrop[0]) * cover,
            backdrop[1] + (surface[1] - backdrop[1]) * cover,
            backdrop[2] + (surface[2] - backdrop[2]) * cover,
          ]

          // 主光**方向**按平行光算（`cal.direction`），**柔度**才用面光源样本：
          // 距离 620px / 视野 357px 时，逐样本方向会让平面的 n·L 在画面里漂 ±5%，
          // 「平面像素 = 反照率」的标定就再也对不齐 —— 逐像素比较就失去意义。
          // 面光源仍然逐样本做遮挡，所以半影、软阴影一分不少。
          //
          // 提前剔除（`isolated`）只跳过**遮挡查询**，绝不跳过受光计算：
          // 早先这里把 key 一并置 0，远处平面就只剩环境光，整张图暗 30%
          // —— 「平面 = 反照率」那条测试当场把它抓出来了。
          const isolated = roundedRectSdf(model.shape, x, y) > reach
          const ndl = Math.max(0, dot(normal, cal.direction))
          const vis = isolated ? 1 : lightVisibility(field, point, lightPoints, spec.occlusion)
          const key = cal.key * ndl * vis
          let sheen = 0
          if (specular > 0 && ndl > 0) {
            let sum = 0
            for (const target of specularLights) {
              // 逐样本的半角向量：视线固定为 +z（正交俯视）
              const l = normalize({
                x: target.x - point.x,
                y: target.y - point.y,
                z: target.z - point.z,
              })
              const halfX = l.x + viewVertex.x
              const halfY = l.y + viewVertex.y
              const halfZ = l.z + viewVertex.z
              const halfInv = 1 / (Math.hypot(halfX, halfY, halfZ) || 1)
              const ndh = Math.max(
                0,
                (normal.x * halfX + normal.y * halfY + normal.z * halfZ) * halfInv
              )
              sum += ndh ** shininess
            }
            // 取平均：光源越大高光越弥散，总能量不随光源尺寸暴涨
            sheen = ((specular * cal.key) / specularLights.length) * sum * vis
          }
          const aoRaw = isolated
            ? 1
            : ambientOcclusion(field, point, { ...spec.occlusion, radius: aoRadius })
          // 间接反弹近似：把暗部按 aoStrength 往 1 抬（朝天平面 ao=1 时恒等）
          const ao = 1 - aoStrength * (1 - aoRaw)
          // 半球环境光：朝天恒为 1（保住标定），侧面 = ambientSide。越大越"包围"、越柔和。
          const ambient = cal.ambient * ao * (ambientSide + (1 - ambientSide) * normal.z)

          const irradiance = key + ambient
          r += albedo[0] * irradiance + sheen
          g += albedo[1] * irradiance + sheen
          b += albedo[2] * irradiance + sheen
          aoSum += ao
          visSum += vis
        }
      }
      const inv = 1 / samples
      const at = (j * width + i) * 3
      linear[at] = r * inv
      linear[at + 1] = g * inv
      linear[at + 2] = b * inv
      linearToBytes(linear[at], linear[at + 1], linear[at + 2], srgb, (j * width + i) * 4)
      aoChannel[j * width + i] = aoSum * inv
      visChannel[j * width + i] = visSum * inv
    }
  }

  return {
    width,
    height,
    linear,
    srgb,
    ao: aoChannel,
    keyVis: visChannel,
    view,
    cssPerPixel,
  }
}

/** 便捷：像素坐标 → 场景坐标（CSS px，原点在画面中心）。 */
export function pixelToScene(
  result: Pick<RenderResult, 'width' | 'height' | 'view' | 'cssPerPixel'>,
  px: number,
  py: number
): { x: number; y: number } {
  return {
    x: (px + 0.5) * result.cssPerPixel - result.view.width / 2,
    y: (py + 0.5) * result.cssPerPixel - result.view.height / 2,
  }
}
