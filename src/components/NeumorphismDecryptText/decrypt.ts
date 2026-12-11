/**
 * 「文字解析落地」的纯逻辑层。
 *
 * ## 这个效果在做什么
 *
 * 源效果来自一条动效设计作品：整屏黑底白字，元素开始是一根**实心亮块**，
 * 在 0.3 秒内逐字解析成真正的字符。从视频帧上量出来的证据很干净——
 * 同一块区域第 0 帧亮度均值 233.8、标准差 49.4（近乎实心），十帧后均值跌到
 * 132、标准差反而涨到 86.7：**亮度在降、细节在增**。所以它不是淡入，是
 * "整块"碎成"字符"。
 *
 * 因此这里的状态机只有三档：
 *
 * | 阶段 | 长什么样 | 用在哪 |
 * | --- | --- | --- |
 * | `block` | 实心块 `█`，占满字格 | 尚未开始解析 |
 * | `scramble` | 乱码字符，随机但**确定性** | 正在解析 |
 * | `settled` | 真字符 | 解析完成 |
 *
 * ## 为什么乱码是确定性哈希而不是 Math.random
 *
 * 组件每帧重算一次，若用 `Math.random()`，同一格每帧换字：看起来是"雪花噪点"，
 * 而不是"逐字沉淀"——噪点太碎就读不出"正在解析"的信息。更要命的是这种输出
 * 没法写断言。改成 `(字符下标, 解析步进)` 的哈希之后，同一个格子在同一进度上
 * 永远给同一个字符，测试可以直接钉住结果。
 */

/** 实心块：几何上占满一个字格，视觉上就是"还没解析的那一格" */
export const BLOCK_CHAR = '█'

/**
 * 默认乱码字符集。
 *
 * 只挑等宽字体里**接近满格**的符号（尖括号、方括号、运算符、数字）。空心符号
 * （如 `.` `'`）在解析期会把行看起来"变细"，反而像掉字。
 */
export const DEFAULT_CHARSET = '!<>-_\\/[]{}=+*^?#%$&@01'

/** 默认动画时长（ms）。0.9s 是实测观感的分界：再短看不清解析，再长显得拖沓 */
export const DEFAULT_DURATION = 900

/** 默认错峰系数：0.55 意味着最后一个字在总时长的 55% 处才开始解析 */
export const DEFAULT_STAGGER = 0.55

/** 默认实心段占比：每格生命周期的前 35% 是实心块 */
export const DEFAULT_BLOCK_RATIO = 0.35

/** 一格在某一时刻的形态 */
export type DecryptPhase = 'block' | 'scramble' | 'settled'

/** 一格要渲染成什么 */
export interface DecryptCell {
  /** 要显示的字符 */
  ch: string
  /** 处于哪个阶段（样式与配色都按它分档） */
  phase: DecryptPhase
}

export interface DecryptFrameOptions {
  /** 原文 */
  text: string
  /** 全局进度（0~1）；越界与 NaN 都会被夹住 */
  progress: number
  /** 错峰系数（0~1），0 = 全部同时解析 */
  stagger?: number
  /** 实心段占比（0~1），0 = 完全跳过实心块 */
  blockRatio?: number
  /** 乱码字符集 */
  charset?: string
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0
  return v < 0 ? 0 : v > 1 ? 1 : v
}

/** 非有限数一律回落默认值：NaN 会让所有比较都为 false，静默沿用上一帧 */
function ratioOr(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp01(value) : fallback
}

/**
 * 第 `index` 个字符的局部进度。
 *
 * 错峰的算法是"起点右移、窗口压缩"，而不是"窗口右移"：总时长固定为 1，
 * 第 i 个字符从 `stagger·i/(n-1)` 开始，用剩下 `1-stagger` 的时间解析完。
 * 这样**最后一个字符恰好在进度 1 时落定**——否则一串文字总会拖一条尾巴，
 * 父组件就没法用进度 1 判断"这一段演完了"。
 */
export function localProgress(
  index: number,
  count: number,
  progress: number,
  stagger = DEFAULT_STAGGER
): number {
  const p = clamp01(progress)
  const s = ratioOr(stagger, 0)
  if (count <= 1 || s === 0) return p
  const start = (s * index) / (count - 1)
  const span = 1 - s
  // stagger = 1 时窗口被压成 0：只能退化成"到点瞬间出现"，否则除零
  if (span <= 1e-6) return p >= start ? 1 : 0
  return clamp01((p - start) / span)
}

/**
 * 确定性乱码字符。
 *
 * `step` 是解析步进（局部进度分档后的整数），用来让同一格在解析过程中**换几次
 * 字**，而不是从头到尾一个字——后者看起来像卡住了。
 */
export function scrambleChar(index: number, step: number, charset = DEFAULT_CHARSET): string {
  const set = charset && charset.length > 0 ? charset : DEFAULT_CHARSET
  // 用 imul 而不是 `*`：JS 的乘法会把 32 位整数升成 double，位移前的截断就不可
  // 复现，同一格在不同引擎上会算出不同字符。
  let h = Math.imul(index + 1, 374761393) + Math.imul(step + 1, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h = h ^ (h >>> 16)
  return set[Math.abs(h) % set.length]
}

/**
 * 算出某一进度下每一格的样子。
 *
 * 空格/换行/制表符**不参与解析**：它们没有字形，塞 `█` 会在词与词之间凭空长出
 * 一条实心块。让它们原样留着，实心块就是"断成词"的，反而更像终端。
 */
export function decryptFrame(options: DecryptFrameOptions): DecryptCell[] {
  const text = options.text ?? ''
  const progress = clamp01(options.progress)
  const stagger = ratioOr(options.stagger, DEFAULT_STAGGER)
  const blockRatio = ratioOr(options.blockRatio, DEFAULT_BLOCK_RATIO)
  const charset = options.charset && options.charset.length > 0 ? options.charset : DEFAULT_CHARSET
  /** 解析期分几档换字：4 档在 60fps 下每档约 2~3 帧，看得出"在换"又不闪 */
  const SCRAMBLE_STEPS = 4

  const cells: DecryptCell[] = []
  for (let i = 0; i < text.length; i++) {
    const real = text[i]
    if (real === ' ' || real === '\n' || real === '\t' || real === '\r') {
      cells.push({ ch: real, phase: 'settled' })
      continue
    }
    const q = localProgress(i, text.length, progress, stagger)
    if (q >= 1) {
      cells.push({ ch: real, phase: 'settled' })
      continue
    }
    if (q < blockRatio) {
      cells.push({ ch: BLOCK_CHAR, phase: 'block' })
      continue
    }
    // 局部进度映射到档位；用 floor 保证 q 刚进解析段时是第 0 档
    const span = 1 - blockRatio
    const t = span <= 1e-6 ? 1 : (q - blockRatio) / span
    const step = Math.min(SCRAMBLE_STEPS - 1, Math.floor(t * SCRAMBLE_STEPS))
    cells.push({ ch: scrambleChar(i, step, charset), phase: 'scramble' })
  }
  return cells
}
