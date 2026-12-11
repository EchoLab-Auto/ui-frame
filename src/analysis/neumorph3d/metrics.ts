/**
 * 新拟态三维参考渲染器 · 指标
 *
 * "自然不自然"必须落到数字上，否则只是审美争吵。这里有三个刻意的选择：
 *
 * 1. **用 sRGB 亮度**（`0.2126R + 0.7152G + 0.0722B`）而不是某个通道：面板实际是
 *    灰阶，但 R/G/B 通道在色偏时会给出不同的曲线，亮度才是"亮不亮"的答案。
 * 2. **沿圆角弧线采样**（`cornerArc`）：直边上 CSS 与物理几乎一致，差异全部集中在
 *    圆角。沿弧线扫一遍，就能看出"高光是不是跟着形状走"。
 * 3. **角部超额**（`cornerExcess`）= 对角线处亮度 ÷ 两条直边处亮度：
 *    - 物理渲染 ≈ 0.9~1.0（凸角离光源更远、法线也更斜，不会比直边亮）
 *    - 剪影模型 > 1.2（两条边的模糊尾巴在角上相加，凭空多出一块亮斑）
 *    一个数就把"方形光晕"钉死，且与主题、色值无关。
 */

export interface Sampler {
  width: number
  height: number
  /** sRGB 8bit RGBA */
  srgb: Uint8ClampedArray
  /** 画面覆盖的 CSS 尺寸（与渲染时一致） */
  view: { width: number; height: number }
}

export interface Point {
  x: number
  y: number
}

const cssPerPixel = (s: Sampler) => s.view.width / s.width

/** 场景坐标（CSS px，原点在画面中心）→ 像素坐标（含半像素偏移）。 */
export function sceneToPixel(s: Sampler, x: number, y: number): Point {
  const cpp = cssPerPixel(s)
  const cppY = s.view.height / s.height
  return { x: x / cpp + s.view.width / (2 * cpp), y: y / cppY + s.view.height / (2 * cppY) }
}

/** 双线性采样 sRGB 亮度（0..255）。 */
export function luminanceAt(s: Sampler, x: number, y: number): number {
  const p = sceneToPixel(s, x, y)
  const px = Math.max(0, Math.min(s.width - 1, p.x - 0.5))
  const py = Math.max(0, Math.min(s.height - 1, p.y - 0.5))
  const x0 = Math.floor(px)
  const y0 = Math.floor(py)
  const x1 = Math.min(s.width - 1, x0 + 1)
  const y1 = Math.min(s.height - 1, y0 + 1)
  const fx = px - x0
  const fy = py - y0
  const lum = (i: number, j: number) => {
    const at = (j * s.width + i) * 4
    return 0.2126 * s.srgb[at] + 0.7152 * s.srgb[at + 1] + 0.0722 * s.srgb[at + 2]
  }
  const top = lum(x0, y0) * (1 - fx) + lum(x1, y0) * fx
  const bottom = lum(x0, y1) * (1 - fx) + lum(x1, y1) * fx
  return top * (1 - fy) + bottom * fy
}

/** 沿任意线段采样（含端点）。 */
export function lineProfile(s: Sampler, from: Point, to: Point, count = 32): number[] {
  const out: number[] = []
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0 : i / (count - 1)
    out.push(luminanceAt(s, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t))
  }
  return out
}

/**
 * 沿**左上圆角**的弧线采样，弧线相对轮廓外扩 `distance`（CSS px，负值向内）。
 *
 * 圆心 = 圆角圆心，角度 180° = 正左（贴着左边），270° = 正上（贴着上边），
 * 225° = 对角线（正对圆角的"尖"）。这三处的亮度关系就是"高光跟不跟形状走"的判据。
 */
export function cornerArc(
  shape: { width: number; height: number; radius: number },
  distance: number,
  count = 33,
  fromDeg = 180,
  toDeg = 270
): Point[] {
  const r = Math.max(0, Math.min(shape.radius, shape.width / 2, shape.height / 2))
  const cx = -shape.width / 2 + r
  const cy = -shape.height / 2 + r
  const radius = r + distance
  const out: Point[] = []
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0 : i / (count - 1)
    const deg = fromDeg + (toDeg - fromDeg) * t
    const rad = (deg * Math.PI) / 180
    out.push({ x: cx + Math.cos(rad) * radius, y: cy + Math.sin(rad) * radius })
  }
  return out
}

/** 沿弧线采样亮度。 */
export function arcProfile(
  s: Sampler,
  shape: { width: number; height: number; radius: number },
  distance: number,
  count = 33
): number[] {
  return cornerArc(shape, distance, count).map(p => luminanceAt(s, p.x, p.y))
}

/** 均值 */
export function mean(values: number[]): number {
  if (!values.length) return 0
  return values.reduce((a, b) => a + b, 0) / values.length
}

/** 中位值 */
export function median(values: number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** 峰值 */
export function peak(values: number[]): number {
  return values.reduce((a, b) => (b > a ? b : a), -Infinity)
}

/**
 * 角部超额：对角线处亮度 ÷ 两条直边处亮度（取两端若干点的均值，避开端点噪声）。
 *
 * - 三维真相：≈ 0.9~1.05（凸角接收的光比直边少）
 * - 剪影模型：> 1.15（两条边的模糊尾巴在角上叠加）
 */
export function cornerExcess(arc: number[]): number {
  if (arc.length < 9) return 1
  const edgeSpan = Math.max(1, Math.round(arc.length * 0.12))
  const left = mean(arc.slice(0, edgeSpan))
  const right = mean(arc.slice(arc.length - edgeSpan))
  const diagonal = arc[Math.floor(arc.length / 2)]
  const reference = (left + right) / 2
  return reference === 0 ? 1 : diagonal / reference
}

/** 峰值所在角度（度）：把采样下标按 180°→270° 的弧线参数换算回去。 */
export function peakAngle(arc: number[]): number {
  if (!arc.length) return -1
  let best = 0
  for (let i = 1; i < arc.length; i += 1) if (arc[i] > arc[best]) best = i
  return 180 + (best / Math.max(1, arc.length - 1)) * 90
}

/** 两张同尺寸图之间的均方根误差（sRGB 亮度，0..255 单位）。 */
export function rmse(a: Sampler, b: Sampler): number {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error(`尺寸不一致：${a.width}×${a.height} vs ${b.width}×${b.height}`)
  }
  const n = a.width * a.height
  let acc = 0
  for (let i = 0; i < n; i += 1) {
    const at = i * 4
    const la = 0.2126 * a.srgb[at] + 0.7152 * a.srgb[at + 1] + 0.0722 * a.srgb[at + 2]
    const lb = 0.2126 * b.srgb[at] + 0.7152 * b.srgb[at + 1] + 0.0722 * b.srgb[at + 2]
    acc += (la - lb) ** 2
  }
  return Math.sqrt(acc / n)
}

/** 最大绝对误差（sRGB 亮度） */
export function maxAbsDiff(a: Sampler, b: Sampler): number {
  let worst = 0
  const n = a.width * a.height
  for (let i = 0; i < n; i += 1) {
    const at = i * 4
    const la = 0.2126 * a.srgb[at] + 0.7152 * a.srgb[at + 1] + 0.0722 * a.srgb[at + 2]
    const lb = 0.2126 * b.srgb[at] + 0.7152 * b.srgb[at + 1] + 0.0722 * b.srgb[at + 2]
    worst = Math.max(worst, Math.abs(la - lb))
  }
  return worst
}
