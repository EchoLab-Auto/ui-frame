/**
 * 新拟态三维参考渲染器 · 光照与遮挡
 *
 * ## 两条光照通道
 *
 * 1. **主光（面光源）**：新拟态的"塑料/软胶"质感来自**大面积的柔和主光**，不是点光。
 *    面光源的角半径决定了阴影的软硬（`tan(角半径) ≈ 光源半径 / 距离`），也决定了
 *    高光是一条"宽而亮"的弧线，而不是一个小亮点。
 * 2. **环境光（半球天光）**：暗色主题下它是"背面也能看清轮廓"的唯一原因。
 *    它按法线朝天程度加权，并被环境光遮蔽（AO）压暗 —— 凹陷处、缝隙处变暗的
 *    那点信息，靠的就是这一项。
 *
 * ## 为什么阴影必须"走三维"
 *
 * CSS 的阴影是「剪影偏移+模糊」，它与表面朝向无关：一条水平边和一条垂直边得到的
 * 阴影强度完全一样。真实世界里两者强度由 `n·L` 决定，在 45° 角上还会**互相叠加**
 * 出一个可预测的峰值。本模块的遮挡查询就是拿真实几何去求这个峰值 —— 于是"是否自然"
 * 变成了可测量的距离，而不是审美争论。
 */

import type { HeightField } from './geometry'
import { mulberry32 } from './random'
import { cross, dot, normalize, type Vec3 } from './types'

/** 主光：一块矩形面光源 */
export interface KeyLight {
  /**
   * 方位角（度）。屏幕坐标下：0 = 右（+x）、90 = 下（+y）、180 = 左、
   * 270 = 上；因此 225 = **左上**（新拟态的默认光向）。
   */
  azimuth: number
  /** 仰角（度）：0 = 与平面平行，90 = 正上方 */
  elevation: number
  /** 光源中心到场景原点的距离（px）—— 与尺寸一起决定柔度 */
  distance: number
  /** 面光源的宽/高（px，垂直于光轴的平面上） */
  width: number
  height: number
  /** 每轴分层采样数（n×n 个样本近似面积分；n=6 → 36 条射线） */
  samples: number
}

/** 主光的单位方向向量（从表面指向光源）。 */
export function keyDirection(light: KeyLight): Vec3 {
  const az = (light.azimuth * Math.PI) / 180
  const el = (light.elevation * Math.PI) / 180
  return normalize({
    x: Math.cos(el) * Math.cos(az),
    y: Math.cos(el) * Math.sin(az),
    z: Math.sin(el),
  })
}

/**
 * 面光源采样点（世界坐标）。
 *
 * 分层采样 + 抖动的理由：纯规则网格会在软阴影里留下可见的条带（等间距的
 * 半影台阶，肉眼读作"脏"）；纯随机又会出噪点。分层抖动两者都避免，且**确定性**
 * （`seed` 固定 → 结果固定）。
 */
export function sampleLightPoints(light: KeyLight, seed = 1): Vec3[] {
  const dir = keyDirection(light)
  const center = { x: dir.x * light.distance, y: dir.y * light.distance, z: dir.z * light.distance }
  // 光源平面的一组正交基：辅助轴取 z，除非光轴与 z 平行（正上方光源）
  const helper: Vec3 = Math.abs(dir.z) > 0.999 ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 }
  const u = normalize(cross(helper, dir))
  const v = cross(dir, u)
  const n = Math.max(1, Math.floor(light.samples))
  const rand = mulberry32(seed)
  const points: Vec3[] = []
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const su = ((i + rand()) / n - 0.5) * light.width
      const sv = ((j + rand()) / n - 0.5) * light.height
      points.push({
        x: center.x + u.x * su + v.x * sv,
        y: center.y + u.y * su + v.y * sv,
        z: center.z + u.z * su + v.z * sv,
      })
    }
  }
  return points
}

/**
 * 沿射线检测是否被高度场挡住。
 *
 * 两个非它不可的设计：
 *
 * 1. **必须限距**。光源在 600px 外，若把整条射线均分，步长会到 ~40px ——
 *    12px 高的凸起被整段跳过，阴影凭空消失（这条最初就写错了，靠测试抓出来）。
 *    这里只走到 `maxDistance`（场景内几何的最大跨度），超出的部分不可能有遮挡。
 * 2. **步长按几何级数增长**。近处要细（接触阴影、半影都发生在离表面几十像素内），
 *    远处可以粗。`step0 · 1.4^k` 用 ~14 次查表覆盖 220px，而等距走法要 70+ 次。
 */
function occluded(
  field: HeightField,
  origin: Vec3,
  target: Vec3,
  bias: number,
  maxDistance: number
): boolean {
  const dx = target.x - origin.x
  const dy = target.y - origin.y
  const dz = target.z - origin.z
  const distance = Math.hypot(dx, dy, dz) || 1
  const travel = Math.min(distance, maxDistance)
  let s = 1.2
  while (s <= travel) {
    const t = s / distance
    const rayZ = origin.z + dz * t
    if (rayZ > 0 && field.sample(origin.x + dx * t, origin.y + dy * t) > rayZ + bias) return true
    s *= 1.4
  }
  return false
}

/** 遮挡查询参数 */
export interface OcclusionOptions {
  /**
   * 阴影射线的最远距离（px）。超出这个范围的几何不可能挡住光，也就不必再查表。
   * 缺省 220（够覆盖 300px 量级卡片的最长跨度）。
   */
  reach?: number
  /**
   * 抬升偏置（px）：避免"自己挡自己"的自阴影噪点。
   * 缺省 0.35 —— 小于半个像素栅格，又足以吃掉浮点误差。
   */
  bias?: number
  /** AO 采样方向数（缺省 12） */
  directions?: number
  /** AO 采样半径（px，缺省 36） */
  radius?: number
  /** AO 射线的分段数（缺省 10） */
  aoSteps?: number
}

/**
 * 主光可见度（0..1）：对该点逐一测试面光源样本，返回未被遮挡的比例。
 *
 * 面光源 + 二进制遮挡 = 半影。样本越多半影越平滑（36 个样本时，16px 过渡带的
 * 半影里最多能看到 6 级台阶，肉眼已不可辨）。
 */
export function lightVisibility(
  field: HeightField,
  point: Vec3,
  lightPoints: Vec3[],
  options: OcclusionOptions = {}
): number {
  const bias = options.bias ?? 0.35
  const reach = options.reach ?? 220
  let visible = 0
  for (const target of lightPoints) {
    if (!occluded(field, point, target, bias, reach)) visible += 1
  }
  return visible / Math.max(1, lightPoints.length)
}

/**
 * 环境光遮蔽（0..1）：余弦加权的半球采样，二进制约占。
 *
 * 朝向一致性比精度更重要：AO 只需要"凹陷处比平面暗"，它和主光阴影一起构成
 * 暗部层次。方向数 12 + 半径 3 倍过渡带，是"看得出层次、又在几秒内跑完"的平衡点。
 */
export function ambientOcclusion(
  field: HeightField,
  point: Vec3,
  options: OcclusionOptions = {}
): number {
  const directions = options.directions ?? 12
  const radius = options.radius ?? 36
  const bias = options.bias ?? 0.3
  let visible = 0
  for (let k = 0; k < directions; k += 1) {
    // 余弦加权半球采样：r = √u1、z = √(1−u1)；方位用黄金角散开（低差异、确定性）
    const u1 = (k + 0.5) / directions
    const phi = k * 2.399963229728653
    const r = Math.sqrt(u1)
    const target: Vec3 = {
      x: point.x + Math.cos(phi) * r * radius,
      y: point.y + Math.sin(phi) * r * radius,
      z: point.z + Math.sqrt(Math.max(0, 1 - u1)) * radius,
    }
    if (!occluded(field, point, target, bias, radius * 1.2)) visible += 1
  }
  return visible / directions
}

/**
 * 光照标定（贯穿整个渲染器的口径）。
 *
 * 约束：**无遮挡、朝上的平面，总辐照度必须恰为 1**，于是「平面像素 = 反照率」，
 * 渲染结果才能和 CSS 色值逐像素比较。由此反解主光强度：
 *
 *   key + ambient = 1
 *   key · sin(仰角) = keyFraction         (朝上平面拿到的主光份额)
 *   ambient = 1 − keyFraction
 *
 * 于是 `key = keyFraction / sin(elevation)`。仰角很低时该值发散 —— 那本来也是真的：
 * 掠射光要照亮同样的亮面，需要更强的光源。
 */
export interface LightCalibration {
  /** 主光辐照度系数 */
  key: number
  /** 环境光辐照度系数 */
  ambient: number
  /** 主光方向（单位向量） */
  direction: Vec3
}

export function calibrate(light: KeyLight, keyFraction: number): LightCalibration {
  const sinEl = Math.max(0.08, Math.sin((light.elevation * Math.PI) / 180))
  const fraction = Math.max(0, Math.min(0.95, keyFraction))
  return {
    key: fraction / sinEl,
    ambient: 1 - fraction,
    direction: keyDirection(light),
  }
}

/** 面光源在给定点上的平均 `n·L`（未遮挡）—— 供诊断通道使用。 */
export function averageNdotL(normal: Vec3, point: Vec3, lightPoints: Vec3[]): number {
  let sum = 0
  for (const target of lightPoints) {
    const l = normalize({
      x: target.x - point.x,
      y: target.y - point.y,
      z: target.z - point.z,
    })
    sum += Math.max(0, dot(normal, l))
  }
  return sum / Math.max(1, lightPoints.length)
}
