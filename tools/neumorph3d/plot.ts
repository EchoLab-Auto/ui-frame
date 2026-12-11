/**
 * 三张曲线图的绘制（纯 SVG 拼接，无图表库）。
 *
 * 为什么手写而不用图表库：这里要画的是**两条同尺度曲线 + 几条参考线**，
 * 引一个图表库（体积、主题、交互）比为省这 100 行代码代价大得多；
 * 而且这些图要跟着滑杆每帧重画，直接拼 `path` 的 `d` 属性是最快的做法。
 *
 * 三张图共用同一套坐标约定：`viewBox` 固定 320×200，留出轴标签的边距。
 */

const W = 320
const H = 200
const PAD = { left: 40, right: 10, top: 12, bottom: 26 }

const COLOR = {
  grid: 'rgba(255,255,255,0.055)',
  axis: 'rgba(255,255,255,0.22)',
  label: 'rgba(255,255,255,0.42)',
  truth: '#7bb85f',
  css: '#e0614f',
  accent: '#4c9be8',
}

/** 创建 SVG 元素并批量设属性。 */
function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
  return node
}

function clear(svg: SVGSVGElement): void {
  svg.replaceChildren()
}

/** 线性映射工厂：数据区间 → 像素区间（y 轴翻转）。 */
function scale(d0: number, d1: number, p0: number, p1: number): (v: number) => number {
  const span = d1 - d0 === 0 ? 1 : d1 - d0
  return (v: number) => p0 + ((v - d0) / span) * (p1 - p0)
}

/** 网格 + 轴标签（x 用 5 格，y 用 4 格）。 */
function axes(
  svg: SVGSVGElement,
  xOf: (v: number) => number,
  yOf: (v: number) => number,
  xRange: [number, number],
  yRange: [number, number],
  formatX: (v: number) => string,
  formatY: (v: number) => string
): void {
  const [x0, x1] = xRange
  const [y0, y1] = yRange
  for (let i = 0; i <= 4; i += 1) {
    const value = y0 + ((y1 - y0) * i) / 4
    const y = yOf(value)
    svg.append(el('line', { x1: PAD.left, x2: W - PAD.right, y1: y, y2: y, stroke: COLOR.grid }))
    const label = el('text', {
      x: PAD.left - 6,
      y: y + 3.5,
      fill: COLOR.label,
      'font-size': 8.5,
      'text-anchor': 'end',
    })
    label.textContent = formatY(value)
    svg.append(label)
  }
  for (let i = 0; i <= 5; i += 1) {
    const value = x0 + ((x1 - x0) * i) / 5
    const x = xOf(value)
    svg.append(el('line', { x1: x, x2: x, y1: PAD.top, y2: H - PAD.bottom, stroke: COLOR.grid }))
    const label = el('text', {
      x,
      y: H - PAD.bottom + 11,
      fill: COLOR.label,
      'font-size': 8.5,
      'text-anchor': 'middle',
    })
    label.textContent = formatX(value)
    svg.append(label)
  }
}

/** 把一批点连成 path 的 `d`。 */
function pathOf(points: { x: number; y: number }[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
}

/** 采样区间（px）：比过渡跨度略宽，能看到「进入平面」的过渡。 */
export function sampleSpan(edge: number): number {
  return Math.max(edge * 1.5, 18)
}

/**
 * 截面曲线 z(d)。
 *
 * 只画**向内**的一半（d ≥ 0）：轮廓外侧高度恒为 0，占掉一半画布没有信息量。
 * 轮廓处画一条竖虚线（`d = 0`）当参考 —— "与基准面相切"就是在这里读出来的。
 */
export function drawSection(svg: SVGSVGElement, dMax: number, sample: (d: number) => number): void {
  clear(svg)
  const zMax = Math.max(2, sample(dMax))
  const xOf = scale(0, dMax, PAD.left, W - PAD.right)
  const yOf = scale(0, zMax * 1.12, H - PAD.bottom, PAD.top)
  axes(
    svg,
    xOf,
    yOf,
    [0, dMax],
    [0, zMax],
    v => v.toFixed(0),
    v => v.toFixed(1)
  )

  // d = 0 的参考线（轮廓 / 基准面交点）
  svg.append(
    el('line', {
      x1: xOf(0),
      x2: xOf(0),
      y1: PAD.top,
      y2: H - PAD.bottom,
      stroke: COLOR.axis,
      'stroke-dasharray': '2 3',
    })
  )

  const points: { x: number; y: number }[] = []
  const steps = 160
  for (let i = 0; i <= steps; i += 1) {
    const d = (dMax * i) / steps
    points.push({ x: xOf(d), y: yOf(sample(d)) })
  }
  svg.append(
    el('path', {
      d: pathOf(points),
      fill: 'none',
      stroke: COLOR.truth,
      'stroke-width': 2,
      'stroke-linejoin': 'round',
    })
  )
}

/**
 * 曲率曲线 κ(d)。
 *
 * 这张图是"顺不顺"的分水岭：圆弧在两端是**跳变**（几乎竖直的墙），
 * clothoid 是**从 0 平滑起来再平滑回去**。图上看得比文字更清楚。
 */
export function drawCurvature(
  svg: SVGSVGElement,
  dMax: number,
  sample: (d: number) => number
): void {
  clear(svg)
  let peak = 0
  const steps = 240
  const values: number[] = []
  for (let i = 0; i <= steps; i += 1) {
    const v = sample((dMax * i) / steps)
    values.push(v)
    if (v > peak) peak = v
  }
  const kMax = Math.max(peak * 1.15, 0.02)
  const xOf = scale(0, dMax, PAD.left, W - PAD.right)
  const yOf = scale(0, kMax, H - PAD.bottom, PAD.top)
  axes(
    svg,
    xOf,
    yOf,
    [0, dMax],
    [0, kMax],
    v => v.toFixed(0),
    v => (kMax >= 1 ? v.toFixed(1) : v.toFixed(kMax >= 0.1 ? 2 : 3))
  )
  const points = values.map((v, i) => ({ x: xOf((dMax * i) / steps), y: yOf(v) }))
  svg.append(
    el('path', {
      d: pathOf(points),
      fill: 'none',
      stroke: COLOR.accent,
      'stroke-width': 2,
      'stroke-linejoin': 'round',
    })
  )
}

/**
 * 亮度剖面：真值（绿）与 CSS（红）叠在一起。
 *
 * 两条曲线的**形状差异**就是全部结论：
 * 真值是"轮廓内一圈亮带、末端一圈暗线"，CSS 是"轮廓外一条亮带、卡片内部一片平"。
 */
export function drawProfile(
  svg: SVGSVGElement,
  distances: number[],
  truth: number[],
  css: number[]
): void {
  clear(svg)
  if (!distances.length || !truth.length) return
  const all = [...truth, ...css]
  const lo = Math.min(...all)
  const hi = Math.max(...all)
  const pad = Math.max(2, (hi - lo) * 0.15)
  const y0 = lo - pad
  const y1 = hi + pad
  const xOf = scale(distances[0], distances[distances.length - 1], PAD.left, W - PAD.right)
  const yOf = scale(y0, y1, H - PAD.bottom, PAD.top)
  axes(
    svg,
    xOf,
    yOf,
    [distances[0], distances[distances.length - 1]],
    [y0, y1],
    v => (v > 0 ? `+${v.toFixed(0)}` : v.toFixed(0)),
    v => v.toFixed(0)
  )

  // 轮廓（d = 0）参考线：左右两侧的语义在这里分开
  svg.append(
    el('line', {
      x1: xOf(0),
      x2: xOf(0),
      y1: PAD.top,
      y2: H - PAD.bottom,
      stroke: COLOR.axis,
      'stroke-dasharray': '2 3',
    })
  )
  const label = el('text', {
    x: xOf(0) - 3,
    y: PAD.top + 9,
    fill: COLOR.label,
    'font-size': 8.5,
    'text-anchor': 'end',
  })
  label.textContent = '轮廓'
  svg.append(label)

  const toPoints = (values: number[]) => values.map((v, i) => ({ x: xOf(distances[i]), y: yOf(v) }))

  svg.append(
    el('path', {
      d: pathOf(toPoints(css)),
      fill: 'none',
      stroke: COLOR.css,
      'stroke-width': 1.6,
      'stroke-linejoin': 'round',
    })
  )
  svg.append(
    el('path', {
      d: pathOf(toPoints(truth)),
      fill: 'none',
      stroke: COLOR.truth,
      'stroke-width': 2,
      'stroke-linejoin': 'round',
    })
  )
}
