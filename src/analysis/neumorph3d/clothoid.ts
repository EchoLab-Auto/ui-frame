/**
 * 连续曲率圆角：**曲率本身连续、且全程同号**的那条曲线。
 *
 * ## 为什么不能用 smootherstep
 *
 * `6u⁵ − 15u⁴ + 10u³` 这类多项式插值（[`geometry.ts`] 的 `speed`）确实做到两端
 * 一阶、二阶导都为 0，但它有一个致命缺陷：**二阶导在中点变号**。
 * 二阶导变号 = 曲线有一个**拐点** = 从"上凸"翻成"下凹"。
 *
 * 一个从平面鼓起来的凸台，任何一段都不该是下凹的 —— 那一段会把光反射到
 * 完全不同的方向，观感像"被吸上去"，而不是"鼓出来"。实测数据佐证：
 * smootherstep 的曲率峰值是圆弧的 6 倍（`r = h/2` 时），而圆角带的亮增量
 * 反而更小 —— 形太薄。
 *
 * ## 那正确的曲线是什么
 *
 * 公路与铁轨的**缓和曲线**（clothoid / Euler spiral）：曲率沿弧长**线性**变化。
 * 把它拼成三段——曲率 0→峰值、恒定、峰值→0——就得到一条：
 *
 * - 起点曲率 0（与基准面曲率连续，无接缝）；
 * - 终点曲率 0（与竖直侧壁曲率连续，无接缝）；
 * - **全程曲率非负**（没有拐点）。
 *
 * ## 一条躲不掉的拓扑约束
 *
 * 从水平面出发、单调升到高度 `h`，若两端都要"切线水平"（分别接基准面与平顶），
 * 且全程没有拐点，那么 `z′(0) = z′(1) = 0` 且 `z″ ≥ 0` ⇒ `z′ ≡ 0` ⇒ 高度恒为 0。
 * **数学上不可能。** 所以必然二选一：
 *
 * 1. 允许拐点（smootherstep 的路线）—— 曲线"软"但形薄、中段反弯；
 * 2. 允许末端切线竖直（clothoid 的路线）—— 形饱满、无拐点，但顶端要接一段
 *    竖直侧面，而侧面与平顶相交必然是直角。
 *
 * 本模块走第 2 条：把"不连续"从**曲率**（看得见的脏边）挪到**顶点**（几何必然的直角），
 * 再用柔光把那道直角的两侧压到 5 级以内。
 */

/** 曲线上的一个采样点（归一化：高度 1、起点在原点、向右为正） */
export interface CurvePoint {
  /** 水平距离（高度归一化为 1 时的比例） */
  x: number
  /** 高度（0..1） */
  z: number
  /** 切线角（弧度，0 = 水平，π/2 = 竖直） */
  theta: number
  /** 曲率（1/单位长度） */
  kappa: number
}

/**
 * 曲率分布：**非对称三段**（前缓和 → 恒定 → 后缓和）。
 *
 * 为什么必须非对称：曲率分布若前后对称，`∫cos θ ds` 与 `∫sin θ ds` 恰好相等 ——
 * 也就是曲线宽高比恒为 1:1，`edge/h` 无法调节。把前缓和段取得比后缓和长
 * （`front > rear`），曲线多停留在小角度区间，水平跨度就大于高度。
 *
 * 参数：`front` / `rear` 是前后缓和段各自占全长的比例，中间为恒定曲率段。
 * 总转角 = `κmax·(1 − (front + rear)/4) = π/2`。
 */
export function traceClothoid(front: number, rear: number, steps = 512): CurvePoint[] {
  const f = Math.max(0.01, Math.min(0.95, front))
  const r = Math.max(0.01, Math.min(0.95, rear))
  const kMax = Math.PI / 2 / (1 - (f + r) / 4)
  const kappaAt = (s: number): number => {
    if (s <= 0 || s >= 1) return 0
    if (s < f) return (kMax * s) / f
    if (s > 1 - r) return (kMax * (1 - s)) / r
    return kMax
  }
  const pts: CurvePoint[] = []
  let x = 0
  let z = 0
  let theta = 0
  const ds = 1 / steps
  for (let i = 0; i <= steps; i += 1) {
    const s = i * ds
    pts.push({ x, z, theta, kappa: kappaAt(s) })
    const kMid = kappaAt(s + ds / 2)
    const thetaMid = theta + (kMid * ds) / 2
    x += Math.cos(thetaMid) * ds
    z += Math.sin(thetaMid) * ds
    theta += kMid * ds
  }
  // 归一化：高度缩到 1（等比例缩放，保持曲率形状）
  const h = pts[pts.length - 1].z || 1
  return pts.map(p => ({ ...p, x: p.x / h, z: p.z / h, kappa: p.kappa * h }))
}

/** 前后缓和段的固定分配比（前 : 后 = 3 : 1，让水平跨度可以大于高度） */
const FRONT_SHARE = 0.75

/** 单个比例的曲线表缓存（同一形状会被每个像素查到，不能重积分）。 */
const TRACE_CACHE = new Map<number, CurvePoint[]>()

/** 按总缓和量 `total` 取曲线（前 75% / 后 25% 分配）。 */
function traceCached(total: number): CurvePoint[] {
  const key = Math.round(total * 1000) / 1000
  let hit = TRACE_CACHE.get(key)
  if (!hit) {
    const f = key * FRONT_SHARE * 2
    const r = key * (1 - FRONT_SHARE) * 2
    hit = traceClothoid(f, r)
    TRACE_CACHE.set(key, hit)
  }
  return hit
}

/** 曲线的宽高比（高度归一化为 1 时的水平跨度）。 */
export function clothoidAspect(total: number): number {
  const pts = traceCached(total)
  return pts[pts.length - 1].x
}

/**
 * 反解总缓和量，使曲线宽高比等于 `edge / height`。
 *
 * 为什么必须反解：clothoid 只能**等比例**缩放（各向异性缩放会改变曲率、
 * 破坏连续性）。所以"高度"与"水平跨度"不是独立的两个参数 ——
 * 给定比例后由缓和段占比唯一决定形状。
 */
export function solveBlend(aspect: number): number {
  const target = Math.max(0.2, aspect)
  let lo = 0.02
  let hi = 0.95
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2
    if (clothoidAspect(mid) < target) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/**
 * 连续曲率凸台的高度场：`d` = 从轮廓向内的水平距离（px），返回高度（px）。
 *
 * ## 一个绕不开的比例下限
 *
 * clothoid 只能等比例缩放，而"从水平出发、到竖直收尾"的曲线，宽高比**最小约 1.03**
 * （前后对称时恰好 1.0）。也就是说 `edge ≥ height` 是它的硬性前提 ——
 * `edge = h/2` 在几何上做不到。
 *
 * 折中：目标比例更"瘦"时，取最小比例的曲线再**横向压缩**。压缩是各向异性缩放，
 * 会放大曲率数值，但**不破坏连续性**（连续函数缩放后仍连续），也不会引入拐点。
 * 所以这条路的性质（曲率连续、无拐点）在任何比例下都成立，只是峰值曲率会变高。
 */
export function clothoidHeight(d: number, height: number, edge: number): number {
  const h = Math.abs(height)
  const e = Math.max(edge, 1e-6)
  if (d <= 0) return 0
  if (d >= e) return h
  const aspect = e / h
  // 曲线自身能在不压缩的前提下做到的最小比例
  const MIN_ASPECT = 1.04
  const blend = solveBlend(Math.max(aspect, MIN_ASPECT))
  const pts = traceCached(blend)
  const curveAspect = pts[pts.length - 1].x || 1
  // 把目标水平位置映射到曲线坐标（aspect 更小时相当于横向压缩）
  const targetX = (d / h) * (curveAspect / aspect)
  if (targetX <= 0) return 0
  if (targetX >= curveAspect) return h
  let lo = 0
  let hi = pts.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (pts[mid].x < targetX) lo = mid
    else hi = mid
  }
  const p0 = pts[lo]
  const p1 = pts[hi]
  const span = p1.x - p0.x || 1
  const t = (targetX - p0.x) / span
  return h * (p0.z + (p1.z - p0.z) * t)
}

/** 曲线在归一化空间里的曲率 `κ(x)`（高度归一化为 1 时）。分析用。 */
export function clothoidCurvatureAt(d: number, height: number, edge: number): number {
  const h = Math.abs(height)
  const e = Math.max(edge, 1e-6)
  if (d <= 0 || d >= e) return 0
  const aspect = e / h
  const MIN_ASPECT = 1.04
  const blend = solveBlend(Math.max(aspect, MIN_ASPECT))
  const pts = traceCached(blend)
  const curveAspect = pts[pts.length - 1].x || 1
  const targetX = (d / h) * (curveAspect / aspect)
  if (targetX <= 0 || targetX >= curveAspect) return 0
  let lo = 0
  for (let i = 1; i < pts.length; i += 1) {
    if (pts[i].x >= targetX) {
      lo = i - 1
      break
    }
  }
  // 曲率随换算：曲线 κ 是"高度=1"空间的，乘回 1/h 得到真实空间；
  // 横向压缩 aspect/curveAspect 倍，曲率再乘其平方（曲线 y=f(kx) 的曲率缩放）。
  const k = pts[lo].kappa
  const squeeze = curveAspect / aspect
  return (k / h) * squeeze * squeeze
}
