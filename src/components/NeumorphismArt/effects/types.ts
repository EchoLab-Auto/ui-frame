/**
 * NeumorphismArt 效果模块的公共类型与工具。
 * 效果实现为「无渲染环境依赖」的纯逻辑：init 初始化实体、render 逐帧绘制，
 * 核心计算保持纯函数，便于脱离 canvas 单测。
 */

export type ArtEffectName = 'pixel-field' | 'particles' | 'waves' | 'goo' | 'ascii'

/**
 * 图片蒙版：把图片按亮度重绘成点阵时「每格画什么」。
 * - `ascii`：字符梯度（` .·:-=+*#%@`）
 * - `dots`：波点（半调网点，直径随亮度变化）
 * - `particles`：粒子人像（粒子在「锁住 / 解锁」两态间按指针距离排队归位）
 *
 * 注意 `particles` 与 `ArtEffectName` 里的 `'particles'` **不是一回事**：
 * 后者是没有图片输入的独立粒子场动画，前者是「图片 → 粒子点阵」的一个蒙版。
 * 两者处在不同层（effect 表 vs mask 表），从不互换。
 */
export type ArtMaskName = 'ascii' | 'dots' | 'particles'

export interface ArtPointer {
  x: number
  y: number
  active: boolean
}

export interface ArtState {
  /** 画布 CSS 尺寸（px） */
  width: number
  height: number
  /** 已解析的配色（来自 palette prop 或主题 token） */
  palette: string[]
  /** 画布背景色（主题 token） */
  bg: string
  /** 前景/文字色（主题 token，字符画等使用） */
  fg: string
  /** 图片资源地址（图片类效果使用，如字符画 / 波点） */
  src?: string
  /**
   * 图片蒙版（`ascii` 效果内部生效）。缺省 `ascii`：
   * `ascii` = 字符画，`dots` = 波点。
   */
  mask?: ArtMaskName
  /** 波点蒙版：暗部波点直径（px，density=1 时的值） */
  dotMin?: number
  /** 波点蒙版：亮部波点直径（px，density=1 时的值） */
  dotMax?: number
  /** 波点蒙版：网格占用（最大波点直径 / 单元格边长）；1 = 最亮处波点相切 */
  occupancy?: number
  /** 密度倍率（像素格数 / 粒子数 / 波浪层数 / 色团数；波点蒙版为整体精细度倍率） */
  density: number
  /** 速度倍率 */
  speed: number
  /** 是否响应指针 */
  reactive: boolean
  /** 初始化随机种子（确定性图案） */
  seed: number
  pointer: ArtPointer
  /** 效果私有数据（init 写入，render 读取） */
  data: unknown
}

export interface ArtEffect {
  init(state: ArtState): void
  /** 异步资源加载（图片等）；渲染循环在 prepare 完成后才启动 */
  prepare?(state: ArtState): Promise<void>
  render(ctx: CanvasRenderingContext2D, state: ArtState, t: number): void
}

/** 确定性伪随机数（LCG），固定 seed 可复现同一图案 */
export function createRng(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0xffffffff
  }
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}
