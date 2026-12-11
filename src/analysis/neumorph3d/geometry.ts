/**
 * 新拟态三维参考渲染器 · 几何内核
 *
 * ## 为什么需要它
 *
 * CSS 的新拟态是**用二维手段假装光照**：把元素的剪影（圆角矩形）偏移一点、模糊一下，
 * 涂成深色当影子、涂成白色当高光。这套办法只用到「形状」，没有用到「法线」——
 * 于是它能表达「这里有个凸起」，却无法表达「这个凸起的哪个朝向受光最多」。
 * 直边附近两者差别不大；**圆角处差别是结构性的**（见 `metrics.ts` 的角部指标）。
 *
 * 本模块给出可计算的三维表面：圆角矩形轮廓 → 高度场 `z = h(x, y)`。
 * 有了 z，法线、接触阴影、软阴影、环境光遮蔽都能算，才谈得上"参考真相"。
 *
 * ## 坐标约定
 *
 * 与屏幕一致：x 向右、y 向下、z 朝向观察者（正上方）。长度单位统一为 CSS px。
 * 高度场以形状中心为原点 —— 这样光源方位角、法线方向、弧线采样角都在同一套坐标里。
 */

import { clothoidCurvatureAt, clothoidHeight } from './clothoid'
import type { Vec3 } from './types'

/** 圆角矩形（与 CSS `border-radius` 同口径：半径自动钳到短边一半） */
export interface RoundedRectShape {
  /** 盒宽（px，border-box） */
  width: number
  /** 盒���（px） */
  height: number
  /** 圆角半径（px） */
  radius: number
}

/**
 * 边缘的截面形状。
 *
 * ```
 *   speed（连续曲率，推荐）              arc（标准圆角）           fillet（机加工倒角）
 *
 *        ┌────────┐                    ┌────────┐                ╱──────────╲
 *        │  平顶  │                    │  平顶  │               ╱   平顶     ╲
 *    ╭───┘        └───╮             ╱            ╲  侧壁       ┌─┘              └─┐
 *   ╭─╯  曲率 0→峰→0   ╰─╮         ╱  半径 r 的   ╲           │  竖直侧壁直接落地 │
 *  ════════════════════════       ╱   90° 圆弧     ╲          ══════════════════════
 *   曲率连续（C2）                  曲率跳变 0→1/r
 *   无侧壁、无直角                   要侧壁才有平顶
 * ```
 *
 * - `speed`（**推荐**）：**连续曲率曲线**（五次多项式 `smootherstep`）。
 *   `z(d) = h · S(d/r)`，`S(u) = 6u⁵ − 15u⁴ + 10u³`。
 *   两端的一阶导与二阶导都为 0 —— 即在基准面与平顶处**曲率也是 0**，
 *   与两个平面曲率连续（C2）。所以：
 *   - 轮廓处与基准面相切（曲率同为 0，接缝处没有任何"折"）；
 *   - 顶面处与平顶相切（曲率同为 0，**没有直角台阶、也不需要竖直侧面**）；
 *   - `height` 与 `edge` 因此**完全独立**，`r = h/2` 也能做到光顺。
 *   这正是 Apple 式"连续曲率圆角"在截面上的对应物：观感上没有"圆角开始/结束"的接缝。
 * - `arc`：标准圆角（半径 = `edge` 的 90° 圆弧）。曲率在两端从 0 跳到 `1/r`，
 *   所以接缝处会看到一条轻微的"折"。`h > r` 时还要靠竖直侧面补高度，
 *   而竖直面与平顶必然是直角。
 * - `fillet`：圆角长在顶面、侧面竖直落地 —— 与 `arc` 互补。
 *   观感"像贴上去的板"通常就是错用了它。
 * - `gel`：整块平滑隆起、没有平顶（两侧都相切）。适合完全圆润的软按钮。
 */
export type HeightProfile = 'clothoid' | 'speed' | 'arc' | 'gel' | 'fillet'

/** 高度场模型 */
export interface HeightModel {
  shape: RoundedRectShape
  profile: HeightProfile
  /**
   * 凸起高度（px）。
   *
   * - `speed`：弧线终点高度，与 `edge` 独立。
   * - `arc`：常见配置 `height = 2 × edge`（圆角占下半、侧面占上半）。
   */
  height: number
  /**
   * 过渡带的**水平尺寸（px）**。
   *
   * - `speed`：整条连续曲率曲线的水平跨度（`d ∈ [0, edge]` 内从 0 升到 `height`）。
   * - `arc`：底部圆角半径。`edge ≥ height` 时没有竖直侧面。
   * - `fillet`：顶部倒角的水平跨度。
   * - `gel`：整段隆起的水平跨度。
   */
  edge: number
  /** 极性：+1 凸起（raised），-1 凹陷（pressed / inset，法线自动反向） */
  polarity?: 1 | -1
}
/** 圆角矩形的有符号距离（px）：内部为负、边界为 0、外部为正。以中心为原点。 */
export function roundedRectSdf(shape: RoundedRectShape, x: number, y: number): number {
  const halfW = shape.width / 2
  const halfH = shape.height / 2
  const r = Math.max(0, Math.min(shape.radius, halfW, halfH))
  const qx = Math.abs(x) - (halfW - r)
  const qy = Math.abs(y) - (halfH - r)
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0))
  const inside = Math.min(Math.max(qx, qy), 0)
  return outside + inside - r
}
/** `smoothstep`，并把 t 夹到 [0, 1]（越界返回端点值，不做外推）。 */
export function smoothstep01(t: number): number {
  const u = t <= 0 ? 0 : t >= 1 ? 1 : t
  return u * u * (3 - 2 * u)
}

/**
 * 连续曲率凸台（`speed`）截面：**一条两端曲率都为 0 的曲线 + 平面**。
 *
 * `z(d) = h · S(d / r)`，其中 `S(u) = 6u⁵ − 15u⁴ + 10u³`（`smootherstep`）。
 *
 * 为什么它比标准圆角"好看"，数学上只有一句话：**两端的二阶导都是 0**。
 *
 * | | `arc`（标准圆角） | `speed`（连续曲率） |
 * | --- | --- | --- |
 * | 轮廓处曲率 | 从 0 **跳到** `1/r` | 连续为 0 |
 * | 顶面处曲率 | 从 `1/r` **跳到** 0（或接竖直侧壁） | 连续为 0 |
 * | 曲率剖面 | 方波 | 平滑的钟形 |
 * | `h` 与 `r` | 必须满足 `h ≤ r` 才无侧壁 | **完全独立**，怎么配都光顺 |
 *
 * 曲率不连续的地方，人眼会读成"折"或"脏边"（这是视觉系统对二阶不连续的敏感），
 * 这正是标准圆角在暗色低对比下显得"硬、不好看"的原因。
 *
 * 代价：同样的 `r` 下，五次曲线的最大坡度是圆弧的约 1.9 倍（`S'` 峰值 1.875），
 * 所以想要同样"鼓"的形状，`edge` 要比圆弧半径取得大一些。
 */
export function speedHeight(d: number, height: number, edge: number): number {
  const h = Math.abs(height)
  const e = Math.max(edge, 1e-6)
  if (d <= 0) return 0
  if (d >= e) return h
  const u = d / e
  // 6u⁵ − 15u⁴ + 10u³：一阶与二阶导在 u = 0 和 u = 1 处同时为 0
  return h * u * u * u * (u * (u * 6 - 15) + 10)
}

/**
 * 圆弧凸台（`arc`）截面：**底部 90° 圆弧 + （必要时）竖直侧面 + 平顶**。
 *
 * 参数：`d` = 从轮廓向内的水平距离（px），`h` = 凸起高度，`r` = 圆弧半径。
 *
 * - **圆弧段**（`d ∈ [0, r]`）：圆心在轮廓点正上方 `r` 处，
 *   `z(d) = r − √(r² − d²)`。`d = 0` 处切线水平 → 与基准面**相切**；
 *   `d = r` 处切线竖直 → 圆弧扫满 **90°**，此时高度为 `r`。
 * - `h ≤ r`：圆弧还没转到竖直就到顶，弧在 `z = h` 处收住，越过即平顶。
 * - `h > r`：圆弧扫满 90° 后高度只到 `r`，余下 `h − r` 由**竖直侧面**补齐
 *   （`d = r` 处高度由 `r` 跳到 `h`），其上为平顶。竖直面与平顶的交线必然是直角。
 *
 * 曲率在 `d = 0` 与 `d = r` 两处都是**跳变**（0 ↔ `1/r`）—— 这是它看起来比
 * [`speedHeight`] "硬"的根本原因。
 */
export function arcHeight(d: number, height: number, radius: number): number {
  const h = Math.abs(height)
  const r = Math.max(1e-6, radius)
  if (d <= 0) return 0
  if (h <= r) {
    const k = r - h
    const dEnd = Math.sqrt(Math.max(0, r * r - k * k))
    if (d >= dEnd) return h
    return r - Math.sqrt(Math.max(0, r * r - d * d))
  }
  if (d >= r) return h
  return r - Math.sqrt(Math.max(0, r * r - d * d))
}

/**
 * 高度场：给定平面坐标，返回该点的高度（px）。
 *
 * 先由轮廓 SDF 求「离边界多远」（`d`，px，向内为正），再按截面公式给高度：
 * - `d ≤ 0`（轮廓上或外侧）→ 0，即回到基准面；
 * - `speed`：见 [`speedHeight`]（连续曲率，两端曲率为 0）；
 * - `arc`：见 [`arcHeight`]（底部 90° 圆弧 + 竖直侧面 + 平顶）；
 * - `gel`：`h · smoothstep(d/edge)` —— 两端斜率都为 0（曲率不为 0）；
 * - `fillet`：`h · √(1 − (1 − u)²)`（`u = min(d/edge, 1)`）—— 顶部四分之一圆，
 *   顶端斜率 0、边界处斜率无穷（竖直侧壁直接落地，形成接触线）。
 */
export function heightAt(model: HeightModel, x: number, y: number): number {
  const edge = Math.max(model.edge, 1e-6)
  const sign = model.polarity ?? 1
  const d = -roundedRectSdf(model.shape, x, y)
  if (d <= 0) return 0
  if (model.profile === 'clothoid') return sign * clothoidHeight(d, model.height, edge)
  if (model.profile === 'speed') return sign * speedHeight(d, model.height, edge)
  if (model.profile === 'arc') return sign * arcHeight(d, model.height, edge)
  const u = Math.min(d / edge, 1)
  if (model.profile === 'gel') return sign * model.height * smoothstep01(u)
  return sign * model.height * Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u)))
}

/**
 * 截面曲率的**解析值**（1/px）—— 分析专用。
 *
 * 为什么不用 [`curvatureAt`] 的差分：在 `d = 0` 与 `d = r` 这两处，标准圆弧的曲率
 * 本来就**跳变**，任何跨过跳变点的差分都会给出一个介于两者之间的假值
 * （于是"曲率不连续"这个结论反而被抹平了）。解析式把两段分别算清楚：
 *
 * - `arc`：圆弧段恒为 `1/r`（这是圆的定义），平面段为 0 —— 两端都是跳变。
 * - `speed`：`κ = (h/r²)·|S''(u)| / (1 + (h/r·S'(u))²)^{3/2}`，
 *   在 `u = 0` 与 `u = 1` 处 `S'' = 0` ⇒ 曲率为 0，与两侧平面连续。
 * - `gel` / `fillet`：同法用各自的 z(d) 求一二阶导。
 */
export function sectionCurvature(model: HeightModel, d: number): number {
  const h = Math.abs(model.height)
  const r = Math.max(model.edge, 1e-6)
  if (d <= 0 || d >= r) return 0
  const u = d / r
  let d1 = 0
  let d2 = 0
  if (model.profile === 'clothoid') {
    return clothoidCurvatureAt(d, model.height, r)
  }
  if (model.profile === 'speed') {
    // S' = 30u⁴ − 60u³ + 30u²，S'' = 120u³ − 180u² + 60u
    d1 = (h / r) * (30 * u ** 4 - 60 * u ** 3 + 30 * u ** 2)
    d2 = (h / (r * r)) * (120 * u ** 3 - 180 * u ** 2 + 60 * u)
  } else if (model.profile === 'arc') {
    const rr = Math.min(r, h)
    if (d >= rr) return 0
    // 圆弧段恒为 1/rr（直接返回，避免 d → r 时的数值爆炸）
    return 1 / rr
  } else if (model.profile === 'gel') {
    // smoothstep: S = 3u² − 2u³
    d1 = (h / r) * (6 * u - 6 * u * u)
    d2 = (h / (r * r)) * (6 - 12 * u)
  } else {
    // fillet: z = h·√(1 − (1−u)²) → 半圆
    const rr = Math.min(r, h)
    if (d >= rr) return 0
    return 1 / rr
  }
  return Math.abs(d2) / Math.pow(1 + d1 * d1, 1.5)
}

/**
 * 截面曲率 `κ = |z''| / (1 + z'^2)^{3/2}`（1/px）。
 *
 * 分析用：把"曲率是否连续"从审美判断变成一条可画的曲线。
 * 用中心差分算 z 的一二阶导 —— 解析式要按 profile 分四支写，而差分只要 4 次
 * `heightAt`，且在 0.05px 步长下误差可以忽略（端点处从单侧取差分，见下）。
 */
export function curvatureAt(model: HeightModel, x: number, y: number, eps = 0.05): number {
  const z0 = heightAt(model, x, y)
  const zl = heightAt(model, x - eps, y)
  const zr = heightAt(model, x + eps, y)
  const zll = heightAt(model, x - 2 * eps, y)
  const zrr = heightAt(model, x + 2 * eps, y)
  const d1 = (zr - zl) / (2 * eps)
  const d2 = (zrr - 2 * z0 + zll) / (4 * eps * eps)
  return Math.abs(d2) / Math.pow(1 + d1 * d1, 1.5)
}

/**
 * 用中心差分求梯度而不是解析求导：解析式要为每种截面各写一遍、还要处理半径被钳制
 * 的分段情况，差分只需 4 次 `heightAt`。步长取 0.2px —— 对过渡带截断误差在 1e-3 量级。
 *
 * 三处需要"故意"保持的效应：
 * - `fillet` 在边界处斜率无穷 → 差分把法线压成近水平（竖直侧壁不朝天，
 *   几乎不接收天光）：这正是接触阴影的物理来源。
 * - `arc` 在圆弧顶端（切线竖直）接平顶（切线水平）→ 差分会给出约 1px 宽的过渡带。
 * - `speed` 两端曲率都为 0，法线连续变化，**没有**那个 1px 过渡带 —— 这正是它更光顺的原因。
 */
export function normalAt(model: HeightModel, x: number, y: number, eps = 0.2): Vec3 {
  const dx = (heightAt(model, x + eps, y) - heightAt(model, x - eps, y)) / (2 * eps)
  const dy = (heightAt(model, x, y + eps) - heightAt(model, x, y - eps)) / (2 * eps)
  const inv = 1 / Math.hypot(dx, dy, 1)
  return { x: -dx * inv, y: -dy * inv, z: inv }
}

/** 高度场栅格（预计算 + 双线性采样）：遮挡测试要几十万次查表，不能每次都算 SDF。 */
export interface HeightField {
  data: Float32Array
  cols: number
  rows: number
  /** 栅格间距（px） */
  step: number
  /** 栅格左上角的世界坐标 */
  minX: number
  minY: number
  /** 场内的最大高度（px，含极性）—— 用于快速剔除 */
  peak: number
  /** 双线性采样（越界取边缘值：远处就是平面，不需要精确外推） */
  sample(x: number, y: number): number
}

/**
 * 构建高度场栅格。
 *
 * `step` 直接决定遮挡判定的精度：取 1px 时，16px 过渡带的坡度误差约 1/16，
 * 足以让阴影边界平滑、又不会把渲染拖到分钟级。
 */
export function buildHeightField(
  model: HeightModel,
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  step = 1
): HeightField {
  const cols = Math.max(2, Math.ceil((bounds.maxX - bounds.minX) / step) + 1)
  const rows = Math.max(2, Math.ceil((bounds.maxY - bounds.minY) / step) + 1)
  const data = new Float32Array(cols * rows)
  let peak = 0
  for (let j = 0; j < rows; j += 1) {
    const y = bounds.minY + j * step
    for (let i = 0; i < cols; i += 1) {
      const z = heightAt(model, bounds.minX + i * step, y)
      data[j * cols + i] = z
      if (Math.abs(z) > Math.abs(peak)) peak = z
    }
  }
  const sample = (x: number, y: number): number => {
    const gx = (x - bounds.minX) / step
    const gy = (y - bounds.minY) / step
    const i0 = Math.max(0, Math.min(cols - 1, Math.floor(gx)))
    const j0 = Math.max(0, Math.min(rows - 1, Math.floor(gy)))
    const i1 = Math.min(cols - 1, i0 + 1)
    const j1 = Math.min(rows - 1, j0 + 1)
    const fx = Math.max(0, Math.min(1, gx - i0))
    const fy = Math.max(0, Math.min(1, gy - j0))
    const top = data[j0 * cols + i0] * (1 - fx) + data[j0 * cols + i1] * fx
    const bottom = data[j1 * cols + i0] * (1 - fx) + data[j1 * cols + i1] * fx
    return top * (1 - fy) + bottom * fy
  }
  return { data, cols, rows, step, minX: bounds.minX, minY: bounds.minY, peak, sample }
}

/** 形状覆盖掩膜（1 = 内部，0 = 外部，边缘 1px 抗锯齿）—— 用于区分卡片与背板的反照率。 */
export function shapeCoverage(shape: RoundedRectShape, x: number, y: number): number {
  const d = roundedRectSdf(shape, x, y)
  return Math.max(0, Math.min(1, 0.5 - d))
}
