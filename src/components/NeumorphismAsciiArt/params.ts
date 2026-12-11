/**
 * `NeumorphismAsciiArt` 的参数合理性检查。
 *
 * ## 为什么组件自己要做这件事
 *
 * 这几个参数都直接进**逐帧绘制成本**：`density` 决定栅格列数（平方级影响格子
 * 数）、`occupancy` 与 `dotMax` 一起决定网格步长、`speed` 决定动画速率。传错
 * 一个数量级不会报错——只会让页面卡到掉帧，或者让图案糊成一片。而这三种症状
 * 都长得像"组件本身很重"，不像"参数传错了"。
 *
 * 所以这里做两件事：
 *
 * 1. **夹到可用区间**（`clamp`）——绝不让绘制管线收到会在数学上退化的值
 *    （负半径、0 步长）；
 * 2. **把"你传了什么、实际用了什么、为什么改"讲清楚**——面板与示例把它显示
 *    出来，发现成本从"怀疑组件"降到"看一眼表格"。
 *
 * ## 为什么不直接抛错
 *
 * 参数属于"调参"而不是"编程错误"：设计师在面板上把滑块拖过头、运营在 CMS 里
 * 填了 `0`，都不该让整块图消失。夹住 + 明确告知，比崩掉有用。
 */

/** 参数的可用区间（`min`/`max` 是夹取边界，`note` 是给面板显示的取舍说明）。 */
export interface AsciiArtRange {
  min: number
  max: number
  /** 单位（`px` 等），仅用于显示 */
  unit?: string
  /** 为什么是这个区间 */
  note: string
}

const RANGES = {
  density: {
    min: 0.2,
    max: 4,
    note: '栅格精细度倍率。低于 0.2 只剩几列（看不出图案），高于 4 在 400px 宽上就有 2000+ 列，逐帧绘制会掉帧。',
  },
  dotMin: {
    min: 0,
    max: 16,
    unit: 'px',
    note: '暗部点径。0 = 暗部完全留白；超过 16px 时暗部会连成实心块，看不出网点。',
  },
  dotMax: {
    min: 0.5,
    max: 48,
    unit: 'px',
    note: '亮部点径。小于 0.5px 画不出来（低于半像素）；超过 48px 时一格只放得下一个点。',
  },
  occupancy: {
    min: 0.15,
    max: 1.6,
    note: '网格占用 = 最大点径 / 格边长。低于 0.15 网格极稀（点间大片空白），大于 1 允许相邻点轻微重叠。',
  },
  speed: {
    min: 0,
    max: 4,
    note: '动画速率倍率。0 = 冻结（仍有静态画面），大于 4 时呼吸与展开快到看不出过程。',
  },
  radius: {
    min: 0,
    max: 200,
    unit: 'px',
    note: '容器圆角。不能为负（CSS 不接受）；超过容器短边一半时浏览器会自动收，但组件不知道短边，故按 200 夹。',
  },
} as const satisfies Record<string, AsciiArtRange>

export type AsciiArtParamName = keyof typeof RANGES

/**
 * 参数区间表（对外形状是 `AsciiArtRange`，`unit` 可选）。
 *
 * 为什么要再导出一份宽化后的视图：`as const` 的联合类型里，没有 `unit` 的那几个
 * 成员上**根本没有这个属性**，于是 `range.unit` 在联合上取不到（TS2339）。面板
 * 要统一打印单位，就得有一份"unit 可选"的视图。
 */
export const ASCII_ART_RANGES: Record<AsciiArtParamName, AsciiArtRange> = RANGES

/** 一条参数问题。`level: 'error'` 表示该值已被改写，`warn` 表示语义可疑但按原样用。 */
export interface AsciiArtParamIssue {
  param: AsciiArtParamName | 'grid'
  level: 'error' | 'warn'
  /** 用户传了什么 */
  requested: number
  /** 实际用了什么 */
  effective: number
  /** 一句话说明（含建议区间） */
  message: string
}

/** 检查器接受的输入（只取需要检查的那几个，避免和组件 props 耦合）。 */
export interface AsciiArtParamInput {
  density?: number
  dotMin?: number
  dotMax?: number
  occupancy?: number
  speed?: number
  radius?: number
}

/** 夹取并检查的结果。 */
export interface AsciiArtParamReport {
  /** 实际生效的值（已夹到区间内） */
  effective: Required<AsciiArtParamInput>
  /** 被改写过或被判可疑的参数 */
  issues: AsciiArtParamIssue[]
}

/**
 * 成本估算的参考画布（800×600）与格子上限。
 *
 * 为什么按**格子数**而不是按像素宽度：逐格成本正比于 `cols × rows`，而 `cols`
 * 同时受 `density`、`dotMax`、`occupancy` 三个参数影响——单看任何一个都判断不出
 * 总成本。
 *
 * 为什么上限是 4 万格而不是更小：**静止态走位图缓存**（每帧只有一次
 * `drawImage`），逐格成本只在悬停展开那 0.4 秒里发生。4 万格在 800×600 上
 * 约等于 3.5px 步长，实测那一段动画能守住 60fps；再密就该提示了。
 */
const REFERENCE_PIXELS = 800 * 600
const GRID_CELL_BUDGET = 40000

function clampTo(
  name: AsciiArtParamName,
  value: number | undefined,
  issues: AsciiArtParamIssue[]
): number {
  const range = ASCII_ART_RANGES[name]
  const fallback = name === 'dotMax' ? 8 : name === 'occupancy' ? 0.92 : name === 'speed' ? 1 : 1
  // 非有限数（NaN / Infinity / 传了字符串被转成 NaN）一律回落到默认：它们会让
  // 下游的 `clamp()` 全部比较都为 false，结果是静默沿用上一个值 —— 最难查的那种。
  const raw = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  if (raw < range.min || raw > range.max) {
    issues.push({
      param: name,
      level: 'error',
      requested: raw,
      effective: Math.min(Math.max(raw, range.min), range.max),
      message: `${name} 超出合理区间 [${range.min}, ${range.max}]${range.unit ?? ''}，已夹取。${range.note}`,
    })
  }
  return Math.min(Math.max(raw, range.min), range.max)
}

/**
 * 夹取 + 交叉检查。
 *
 * 交叉检查只在**夹取之后**做：`dotMax < dotMin` 这类倒挂，多半是夹取之后的
 * 结果（例如 `dotMin=16` 而 `dotMax=2`），先夹再判才说得准。
 */
export function checkAsciiArtParams(input: AsciiArtParamInput = {}): AsciiArtParamReport {
  const issues: AsciiArtParamIssue[] = []

  const effective = {
    density: clampTo('density', input.density, issues),
    dotMin: clampTo('dotMin', input.dotMin, issues),
    dotMax: clampTo('dotMax', input.dotMax, issues),
    occupancy: clampTo('occupancy', input.occupancy, issues),
    speed: clampTo('speed', input.speed, issues),
    radius: clampTo('radius', input.radius, issues),
  }

  // 倒挂：点径上限小于下限。绘制侧会按"等大"处理（不报错、不空白），但那是
  // 兜底不是本意——用户多半调错了一个。
  if (effective.dotMax < effective.dotMin) {
    issues.push({
      param: 'dotMax',
      level: 'warn',
      requested: effective.dotMax,
      effective: effective.dotMax,
      message: `dotMax(${effective.dotMax}) 小于 dotMin(${effective.dotMin})：所有点会按同一尺寸画，网点层次消失。建议 dotMax ≥ dotMin。`,
    })
  }

  // 栅格规模：按参考画布（800×600）折算格子数，与 dotGeometry 的步长夹取一致。
  const pitch = Math.max(
    1.5,
    effective.dotMax / Math.max(effective.occupancy, 0.05) / effective.density
  )
  const cells = Math.round(REFERENCE_PIXELS / (pitch * pitch))
  if (cells > GRID_CELL_BUDGET) {
    issues.push({
      param: 'grid',
      level: 'warn',
      requested: cells,
      effective: GRID_CELL_BUDGET,
      message: `按当前参数，800×600 画布上约有 ${cells} 格（步长 ${pitch.toFixed(1)}px，舒适区 ${GRID_CELL_BUDGET} 格）。静止态有位图缓存不受影响，但悬停展开的那零点几秒会掉帧。调大 dotMax 或调小 density 都能降下来。`,
    })
  }

  return { effective, issues }
}

/** 一条问题的一句话摘要（面板与日志共用同一套措辞）。 */
export function describeIssue(issue: AsciiArtParamIssue): string {
  const head = issue.level === 'error' ? '已夹取' : '注意'
  return `[${head}] ${issue.message}`
}
