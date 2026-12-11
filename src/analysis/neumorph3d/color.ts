/**
 * 颜色空间的显式边界 —— 参考渲染器里最容易出错、也最容易被糊弄过去的地方。
 *
 * 三种值同时在用，混了就得到「看起来差不多但数字全错」的结果：
 *
 * 1. **sRGB 8bit**：CSS 抄过来的色值（`#1c1c1c`）、以及最终出图的像素。
 * 2. **sRGB 浮点（0..1）**：CSS 仿真的合成空间。浏览器做 alpha 合成就是在
 *    这个（非线性）空间里加减的，所以 `box-shadow` 的仿真必须在这里算，搬到
 *    线性空间去合成会算出偏亮的假象。
 * 3. **线性 RGB 浮点**：物理渲染唯一正确的空间 —— 辐照度×反照率的乘加、光源
 *    求和、高光都只在线性空间有意义。
 *
 * 校准口径（贯穿整个渲染器）：**「无遮挡、朝上的平面」渲染结果必须精确等于它的
 * 反照率**。所以反照率以 sRGB hex 传入 → 转成线性 → 渲染 → 再编码回 sRGB，
 * 平面像素就回到原始 hex；只有在有坡度、有遮挡、有高光的地方才会偏离。
 */

/** 线性 RGB（0..1，可 >1：HDR 辐射亮度） */
export type LinearRgb = readonly [number, number, number]

/** sRGB 浮点（0..1，非线性） */
export type SrgbRgb = readonly [number, number, number]

/** sRGB 传输函数的逆：0..1 的编码值 → 线性。 */
export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** sRGB 传输函数：线性 → 0..1 的编码值。 */
export function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055
}

/** 解析 `#rgb` / `#rrggbb` / `#rrggbbaa`，返回 sRGB 浮点 + alpha。 */
export function parseHex(value: string): { rgb: SrgbRgb; alpha: number } {
  const hex = value.trim().replace(/^#/, '')
  const expand = (s: string) => parseInt(s.length === 1 ? s + s : s, 16) / 255
  if (hex.length === 3 || hex.length === 4) {
    return {
      rgb: [expand(hex[0]), expand(hex[1]), expand(hex[2])],
      alpha: hex.length === 4 ? expand(hex[3]) : 1,
    }
  }
  if (hex.length === 6 || hex.length === 8) {
    return {
      rgb: [expand(hex.slice(0, 2)), expand(hex.slice(2, 4)), expand(hex.slice(4, 6))],
      alpha: hex.length === 8 ? expand(hex.slice(6, 8)) : 1,
    }
  }
  throw new Error(`不支持的色值：${value}`)
}

/** `#rrggbb` → 线性 RGB。 */
export function hexToLinear(value: string): LinearRgb {
  const { rgb } = parseHex(value)
  return [srgbToLinear(rgb[0]), srgbToLinear(rgb[1]), srgbToLinear(rgb[2])]
}

/** 线性 RGB → sRGB 8bit（越界夹到 0..255，不做色调映射）。 */
export function linearToBytes(r: number, g: number, b: number, out: Uint8ClampedArray, at: number) {
  out[at] = Math.round(linearToSrgb(Math.max(0, Math.min(1, r))) * 255)
  out[at + 1] = Math.round(linearToSrgb(Math.max(0, Math.min(1, g))) * 255)
  out[at + 2] = Math.round(linearToSrgb(Math.max(0, Math.min(1, b))) * 255)
  out[at + 3] = 255
}

/** 感知亮度（sRGB 加权，0..255）—— 指标一律用它，不直接用某个通道。 */
export function sRgbLuminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
