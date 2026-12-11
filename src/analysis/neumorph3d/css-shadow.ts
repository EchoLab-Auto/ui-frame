/**
 * 新拟态三维参考渲染器 · CSS 侧的「等价实现」
 *
 * 要和三维真相比较，光有真相不够 —— 必须把 **CSS 实际画出来的东西** 也用同一套
 * 像素网格算出来。本模块就是 `box-shadow` 的规范级复刻：
 *
 *   剪影（圆角矩形，可扩散） → 偏移 → 高斯模糊（σ = blur / 2） → 上色 → alpha 合成
 *
 * 三条规范细节，错一条就会得出"CSS 其实没问题"的错误结论：
 *
 * 1. **模糊半径是 2σ**：规范定义 `blur-radius` 为「模糊后边界从 100% 到 0% 的
 *    距离」，等价于标准差 σ = b/2。直接把 b 当 σ 用，阴影会硬一倍。
 * 2. **合成发生在 sRGB（非线性）空间**：浏览器就是这样算的。搬到线性空间做
 *    alpha 混合会系统性偏亮，正好抵消掉我们要测量的那个误差。
 * 3. **外阴影画在元素背后、不受元素裁剪；内阴影画在元素内、被裁剪**：
 *    内阴影是"反剪影 + 偏移 + 模糊"再与元素自身轮廓取交集。
 *
 * ## 它要回答的问题
 *
 * 这套办法只有「形状」，没有「法线」：沿一条直边，无论上边还是左边，阴影强度
 * 完全一样；到了圆角，两条边的模糊尾巴会**相加** —— 于是圆角外侧出现一个
 * 亮斑/暗斑峰值，而它的外边界是两条直线的硬相交。这就是「方形光晕」的成因，
 * 也是本模块存在的理由（`metrics.cornerExcess` 把它量化成一个数）。
 */

import { parseHex } from './color'
import { roundedRectSdf, type RoundedRectShape } from './geometry'

/** 一条 `box-shadow`（语义与 CSS 一致） */
export interface ShadowLayer {
  /** 水平偏移（CSS px，正向右） */
  offsetX: number
  /** 垂直偏移（CSS px，正向下） */
  offsetY: number
  /** 模糊半径（CSS px；内部换算为 σ = blur / 2） */
  blur: number
  /** 扩散（CSS px，正值放大剪影） */
  spread: number
  /** 颜色（`#rrggbb` / `#rrggbbaa`） */
  color: string
}

export interface CssView {
  /** 画面覆盖的 CSS 尺寸 */
  view: { width: number; height: number }
  /** 输出像素尺寸 */
  pixels: { width: number; height: number }
}

export interface CssCardSpec extends CssView {
  shape: RoundedRectShape
  /** 背板色（页面底色，sRGB hex） */
  backdrop: string
  /** 卡片表面色（sRGB hex） */
  surface: string
  /** 外阴影：数组顺序 = CSS 声明顺序（先声明的在下层） */
  outer: ShadowLayer[]
  /** 内阴影（画在表面之上） */
  inset: ShadowLayer[]
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/** 像素中心 → 场景坐标（CSS px，原点在画面中心） */
function sceneAt(spec: CssView, px: number, py: number) {
  const cpp = spec.view.width / spec.pixels.width
  const cppY = spec.view.height / spec.pixels.height
  return { x: (px + 0.5) * cpp - spec.view.width / 2, y: (py + 0.5) * cppY - spec.view.height / 2 }
}

/** 光栅化圆角矩形剪影（1 = 内部，0 = 外部，边缘按 1 物理像素抗锯齿）。 */
export function rasterizeMask(shape: RoundedRectShape, spec: CssView, inflate = 0): Float32Array {
  const { width, height } = spec.pixels
  const cpp = spec.view.width / width
  const out = new Float32Array(width * height)
  const inflated: RoundedRectShape = {
    width: shape.width + inflate * 2,
    height: shape.height + inflate * 2,
    radius: Math.max(0, shape.radius + inflate),
  }
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const { x, y } = sceneAt(spec, i, j)
      const d = roundedRectSdf(inflated, x, y)
      out[j * width + i] = clamp01(0.5 - d / cpp)
    }
  }
  return out
}

/** 一维高斯核（截断到 3σ，归一化）。σ ≤ 0 时退化为 delta。 */
export function gaussianKernel(sigma: number): Float32Array {
  if (!(sigma > 0)) return Float32Array.from([1])
  const radius = Math.max(1, Math.ceil(sigma * 3))
  const size = radius * 2 + 1
  const kernel = new Float32Array(size)
  let sum = 0
  for (let i = 0; i < size; i += 1) {
    const d = i - radius
    const w = Math.exp(-(d * d) / (2 * sigma * sigma))
    kernel[i] = w
    sum += w
  }
  for (let i = 0; i < size; i += 1) kernel[i] /= sum
  return kernel
}

/** 可分离高斯模糊（先横后纵，边缘取夹边界值）。 */
export function blurMask(
  mask: Float32Array,
  width: number,
  height: number,
  sigma: number
): Float32Array {
  const kernel = gaussianKernel(sigma)
  if (kernel.length === 1) return mask.slice()
  const radius = (kernel.length - 1) / 2
  const tmp = new Float32Array(width * height)
  const out = new Float32Array(width * height)
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      let acc = 0
      for (let k = -radius; k <= radius; k += 1) {
        const x = Math.max(0, Math.min(width - 1, i + k))
        acc += mask[j * width + x] * kernel[k + radius]
      }
      tmp[j * width + i] = acc
    }
  }
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      let acc = 0
      for (let k = -radius; k <= radius; k += 1) {
        const y = Math.max(0, Math.min(height - 1, j + k))
        acc += tmp[y * width + i] * kernel[k + radius]
      }
      out[j * width + i] = acc
    }
  }
  return out
}

/** 亚像素平移（双线性；阴影偏移常常是 4px 这种整数，但缩放下会变成小数）。 */
export function shiftMask(
  mask: Float32Array,
  width: number,
  height: number,
  dx: number,
  dy: number
): Float32Array {
  if (dx === 0 && dy === 0) return mask.slice()
  const out = new Float32Array(width * height)
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const sx = i - dx
      const sy = j - dy
      const x0 = Math.floor(sx)
      const y0 = Math.floor(sy)
      const fx = sx - x0
      const fy = sy - y0
      const at = (x: number, y: number) =>
        mask[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))]
      const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx
      const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx
      out[j * width + i] = top * (1 - fy) + bottom * fy
    }
  }
  return out
}

/** 单条阴影的 alpha 图（已含颜色 alpha；不含颜色本身）。 */
export function shadowAlpha(
  layer: ShadowLayer,
  spec: CssView,
  shape: RoundedRectShape
): Float32Array {
  const { width, height } = spec.pixels
  const pxPerCss = width / spec.view.width
  const mask = rasterizeMask(shape, spec, layer.spread)
  const shifted = shiftMask(mask, width, height, layer.offsetX * pxPerCss, layer.offsetY * pxPerCss)
  const blurred = blurMask(shifted, width, height, (layer.blur / 2) * pxPerCss)
  const { alpha } = parseHex(layer.color)
  for (let i = 0; i < blurred.length; i += 1) blurred[i] *= alpha
  return blurred
}

/** 内阴影的 alpha 图：反剪影 → 偏移 → 模糊 → 与自身轮廓取交集。 */
export function insetShadowAlpha(
  layer: ShadowLayer,
  spec: CssView,
  shape: RoundedRectShape
): Float32Array {
  const { width, height } = spec.pixels
  const pxPerCss = width / spec.view.width
  const mask = rasterizeMask(shape, spec, 0)
  const inverse = new Float32Array(width * height)
  for (let i = 0; i < inverse.length; i += 1) inverse[i] = 1 - mask[i]
  const shifted = shiftMask(
    inverse,
    width,
    height,
    -layer.offsetX * pxPerCss,
    -layer.offsetY * pxPerCss
  )
  const blurred = blurMask(shifted, width, height, (layer.blur / 2) * pxPerCss)
  const { alpha } = parseHex(layer.color)
  for (let i = 0; i < blurred.length; i += 1) blurred[i] *= alpha * mask[i]
  return blurred
}

/**
 * 渲染「纯 CSS 方案」的卡片。
 *
 * 返回 sRGB 8bit RGBA —— 与 `render()` 的输出同一坐标、同一尺度，可直接逐像素相减。
 * 合成全程在 sRGB 空间（见文件头第 2 条）。
 */
export function renderCssCard(spec: CssCardSpec): {
  width: number
  height: number
  srgb: Uint8ClampedArray
} {
  const { width, height } = spec.pixels
  const srgb = new Uint8ClampedArray(width * height * 4)
  const backdrop = parseHex(spec.backdrop).rgb
  const surface = parseHex(spec.surface).rgb
  const buf = new Float32Array(width * height * 3)
  for (let i = 0; i < width * height; i += 1) {
    buf[i * 3] = backdrop[0]
    buf[i * 3 + 1] = backdrop[1]
    buf[i * 3 + 2] = backdrop[2]
  }
  const composite = (alpha: Float32Array, color: readonly [number, number, number]) => {
    for (let i = 0; i < width * height; i += 1) {
      const a = alpha[i]
      if (a <= 0) continue
      buf[i * 3] += (color[0] - buf[i * 3]) * a
      buf[i * 3 + 1] += (color[1] - buf[i * 3 + 1]) * a
      buf[i * 3 + 2] += (color[2] - buf[i * 3 + 2]) * a
    }
  }
  // 1. 外阴影（先声明的在下层）
  for (const layer of spec.outer) {
    composite(shadowAlpha(layer, spec, spec.shape), parseHex(layer.color).rgb)
  }
  // 2. 卡片表面
  const mask = rasterizeMask(spec.shape, spec, 0)
  composite(mask, surface)
  // 3. 内阴影（画在表面之上）
  for (const layer of spec.inset) {
    composite(insetShadowAlpha(layer, spec, spec.shape), parseHex(layer.color).rgb)
  }

  for (let i = 0; i < width * height; i += 1) {
    srgb[i * 4] = Math.round(clamp01(buf[i * 3]) * 255)
    srgb[i * 4 + 1] = Math.round(clamp01(buf[i * 3 + 1]) * 255)
    srgb[i * 4 + 2] = Math.round(clamp01(buf[i * 3 + 2]) * 255)
    srgb[i * 4 + 3] = 255
  }
  return { width, height, srgb }
}
