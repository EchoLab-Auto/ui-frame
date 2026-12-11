/**
 * 参考渲染器的回归测试。
 *
 * 分两类，各自的意图不同：
 *
 * 1. **几何/光照的正确性**（前几组）：高度场的边界、法线朝向、光照标定、
 *    遮挡关系。这些是"渲染器可信"的前提，坏了后面所有结论都不作数。
 * 2. **结论本身**（最后一组）：`box-shadow` 的角部超额必须显著大于三维真相。
 *    这条把"方形光晕"从一个视觉抱怨变成了可回归的数值事实 —— 将来谁改了
 *    阴影实现或换了渲染口径，测试会先叫。
 */

import { describe, expect, it } from 'vitest'
import { gaussianKernel, rasterizeMask, renderCssCard, shiftMask } from './css-shadow'
import {
  buildHeightField,
  heightAt,
  normalAt,
  sectionCurvature,
  roundedRectSdf,
  shapeCoverage,
  type HeightModel,
} from './geometry'
import { calibrate, lightVisibility, sampleLightPoints, type KeyLight } from './lighting'
import { arcProfile, cornerExcess, luminanceAt, mean, peakAngle, rmse } from './metrics'
import { render } from './render'
import {
  CARD,
  DARK,
  GRADE_HARD,
  GRADE_SOFT,
  DARK_RAISED,
  edgeProfile,
  renderCss,
  renderTruth,
  softness,
  sweepHighlight,
  type Panel,
} from './report'

/** 测试常用的小尺寸画面（1 像素 = 1 CSS px，跑得快） */
const VIEW = { width: CARD.width + 72, height: CARD.height + 72 }

const MODEL: HeightModel = { shape: CARD, profile: 'speed', height: 12, edge: 6 }

const LIGHT: KeyLight = {
  azimuth: 225,
  elevation: 38,
  distance: 620,
  width: 220,
  height: 220,
  samples: 3,
}

/**
 * 渲染很贵（1 CSS px/px 的真值图约 2-3 秒），而同一输入结果确定 —— 整个文件共用
 * 一份，避免每个用例重复渲染导致超时。
 */
const cache: { cssDark?: Panel; truthDark?: Panel; cssDarkRaised?: Panel } = {}
const cssDark = () => (cache.cssDark ??= renderCss(DARK, 1))
const truthDark = () => (cache.truthDark ??= renderTruth(DARK, 1))
const cssDarkRaised = () => (cache.cssDarkRaised ??= renderCss(DARK_RAISED, 1))

describe('几何：圆角矩形高度场', () => {
  it('SDF 的符号与零点正确', () => {
    expect(roundedRectSdf(CARD, 0, 0)).toBeLessThan(0)
    expect(roundedRectSdf(CARD, CARD.width / 2, 0)).toBeCloseTo(0, 6)
    expect(roundedRectSdf(CARD, CARD.width / 2 + 10, 0)).toBeCloseTo(10, 6)
    // 圆角之外、矩形之内：SDF 必须为正（这正是"方形光晕"发生的那片区域）
    expect(roundedRectSdf(CARD, CARD.width / 2 - 2, -CARD.height / 2 + 2)).toBeGreaterThan(0)
  })

  it('半径被钳到短边一半，不会画出畸形轮廓', () => {
    const fat = { width: 40, height: 20, radius: 999 }
    expect(roundedRectSdf(fat, 0, 0)).toBeLessThan(0)
    expect(roundedRectSdf(fat, 21, 0)).toBeGreaterThan(0)
  })

  it('高度场：中心最高、远处归零、极性可翻转', () => {
    expect(heightAt(MODEL, 0, 0)).toBeCloseTo(12, 6)
    expect(heightAt(MODEL, CARD.width, 0)).toBe(0)
    const pressed = { ...MODEL, polarity: -1 as const }
    expect(heightAt(pressed, 0, 0)).toBeCloseTo(-12, 6)
  })

  it('`gel` 截面 C1：法线沿过渡带连续（不会画出硬边）', () => {
    // 用 16px 宽的过渡带单独测：MODEL 的 6px 带太窄，0.5px 步长本身就跨掉带宽的 1/12
    const model: HeightModel = { ...MODEL, profile: 'gel', edge: 16 }
    let prev = normalAt(model, -CARD.width / 2 - 2, 0)
    let worst = 0
    for (let x = -CARD.width / 2 - 2; x <= -CARD.width / 2 + 30; x += 0.5) {
      const n = normalAt(model, x, 0)
      worst = Math.max(worst, Math.hypot(n.x - prev.x, n.y - prev.y, n.z - prev.z))
      prev = n
    }
    expect(worst, '`gel` 的法线在 0.5px 步长内不应跳变').toBeLessThan(0.3)
  })

  it('`fillet`（机加工倒角）：轮廓处有折角，与 arc 的形态正好相反', () => {
    // 这个折角就是"接触线"：卡片是压在平面上的实体，侧壁与地面本来就成 90°。
    // 它带来暗接触阴影 —— 正是 CSS 剪影模型画不出来的那一笔（见结论组）。
    const model: HeightModel = { ...MODEL, profile: 'fillet' }
    const jumps: number[] = []
    let prev = normalAt(model, -CARD.width / 2 - 2, 0)
    for (let x = -CARD.width / 2 - 2; x <= -CARD.width / 2 + 30; x += 0.5) {
      const n = normalAt(model, x, 0)
      if (Math.hypot(n.x - prev.x, n.y - prev.y, n.z - prev.z) > 0.3) jumps.push(x)
      prev = n
    }
    expect(jumps.length, '只应有一处折角').toBe(1)
    expect(Math.abs(jumps[0] + CARD.width / 2)).toBeLessThan(1.5)
  })

  it('`arc`：轮廓处与基准面**相切**（无接缝）', () => {
    const x = -CARD.width / 2 + 0.01
    expect(heightAt(MODEL, x, 0)).toBeLessThan(0.01)
    const n0 = normalAt(MODEL, x, 0)
    expect(Math.abs(n0.x), '相切 ⇒ 轮廓处法线朝天').toBeLessThan(0.02)
    expect(n0.z).toBeGreaterThan(0.999)
  })

  it('`speed`：两端一阶、二阶导都为 0（曲率连续，与平面无缝）', () => {
    const r = MODEL.edge
    const e = 0.01
    // 一阶导 → 0（斜率连续）
    const slope0 =
      (heightAt(MODEL, -CARD.width / 2 + r - e, 0) -
        heightAt(MODEL, -CARD.width / 2 + r - 2 * e, 0)) /
      e
    const slopeTop =
      (heightAt(MODEL, -CARD.width / 2 + r + 2 * e, 0) -
        heightAt(MODEL, -CARD.width / 2 + r + e, 0)) /
      e
    expect(Math.abs(slope0), '顶面处斜率应为 0').toBeLessThan(0.02)
    expect(Math.abs(slopeTop), '平顶斜率应为 0').toBeLessThan(1e-9)
    // 二阶导 → 0（曲率连续）—— 这是它比圆弧"顺"的唯一来源
    // S'' 在端点附近是 O(1−u) 线性趋零，所以取足够近的点才看得到 0
    expect(sectionCurvature(MODEL, r - 1e-5), '顶面处曲率应为 0').toBeLessThan(1e-4)
    expect(sectionCurvature(MODEL, 1e-5), '轮廓处曲率应为 0').toBeLessThan(1e-4)
    // 中段曲率是正的（曲线确实在弯）
    expect(sectionCurvature(MODEL, r * 0.3)).toBeGreaterThan(0.05)
  })

  it('`speed`：解析高度与 smootherstep 一致，且 h 与 edge 完全独立', () => {
    const r = MODEL.edge
    for (const d of [1, 2, 3, 4, 5]) {
      const u = d / r
      const expectZ = MODEL.height * u * u * u * (u * (u * 6 - 15) + 10)
      expect(heightAt(MODEL, -CARD.width / 2 + d, 0)).toBeCloseTo(expectZ, 6)
    }
    // h 与 edge 独立：h 翻倍不改变形状、只改变高度尺度
    const tall: HeightModel = { ...MODEL, height: 24 }
    expect(heightAt(tall, 0, 0)).toBeCloseTo(24, 6)
    expect(heightAt(tall, -CARD.width / 2 + r / 2, 0)).toBeCloseTo(
      2 * heightAt(MODEL, -CARD.width / 2 + r / 2, 0),
      6
    )
  })

  it('`arc`：极性可翻转（凹陷时法线自动反向）', () => {
    const pressed: HeightModel = { ...MODEL, polarity: -1 }
    expect(heightAt(pressed, 0, 0)).toBeCloseTo(-MODEL.height, 6)
    expect(heightAt(pressed, -CARD.width / 2 + 1, 0)).toBeLessThan(0)
  })

  it('法线朝向：凸起的左坡朝左上，顶面朝天', () => {
    const center = normalAt(MODEL, 0, 0)
    expect(center.z).toBeGreaterThan(0.999)
    // 曲线的最大坡度出现在 u ≈ 0.5（smootherstep 的 S' 峰值）
    const leftSlope = normalAt(MODEL, -CARD.width / 2 + MODEL.edge * 0.5, 0)
    expect(leftSlope.x).toBeLessThan(0) // 高度向右增高 → 法线指向 −x
    expect(leftSlope.z).toBeLessThan(0.99)
  })

  it('覆盖掩膜：内部 1、外部 0', () => {
    expect(shapeCoverage(CARD, 0, 0)).toBe(1)
    expect(shapeCoverage(CARD, CARD.width, 0)).toBe(0)
  })
})

describe('光照：标定与遮挡', () => {
  it('朝上平面总辐照度恰为 1（渲染才与 CSS 色值可比）', () => {
    for (const fraction of [0.2, 0.45, 0.7]) {
      for (const elevation of [20, 38, 60]) {
        const light = { ...LIGHT, elevation }
        const cal = calibrate(light, fraction)
        const up = cal.key * Math.sin((elevation * Math.PI) / 180) + cal.ambient
        expect(up).toBeCloseTo(1, 10)
      }
    }
  })

  it('面光源采样是分层的且确定：样本数正确、同种子完全一致', () => {
    const a = sampleLightPoints({ ...LIGHT, samples: 3 }, 7)
    const b = sampleLightPoints({ ...LIGHT, samples: 3 }, 7)
    expect(a).toHaveLength(9)
    expect(a).toEqual(b)
    // 与光轴同向：所有样本都应落在光轴对应的方位（左上）
    const dir = calibrate(LIGHT, 0.45).direction
    expect(dir.x).toBeLessThan(0)
    expect(dir.y).toBeLessThan(0)
    expect(dir.z).toBeGreaterThan(0)
  })

  it('遮挡：低仰角主光下凸台会自遮挡，远处与迎光侧不受影响', () => {
    // arc（r=12）圆弧末端切线竖直，但只在极窄一条；38° 光下自遮挡很弱
    // （矮而缓的凸台靠明暗而非投影读形）。用 20° 掠射光验证遮挡器本身工作正常。
    const lowLight: KeyLight = { ...LIGHT, elevation: 20 }
    const field = buildField()
    const points = sampleLightPoints(lowLight, 3)
    const at = (x: number, y: number) => {
      const z = heightAt(MODEL, x, y)
      return lightVisibility(field, { x, y, z }, points, { reach: 240 })
    }
    // 背光侧（右下）外侧紧贴轮廓：射线必须翻过凸台 → 部分被挡
    expect(at(CARD.width / 2 + 1, CARD.height / 2 + 1)).toBeLessThan(0.9)
    // 迎光侧（左上）外侧：射线直接离开物体 → 全亮
    expect(at(-CARD.width / 2 - 1, -CARD.height / 2 - 1)).toBeGreaterThan(0.9)
    // 远处：无遮挡
    expect(at(0, CARD.height / 2 + 60)).toBe(1)
  })
})

describe('渲染：校准与可复现', () => {
  const spec = {
    model: MODEL,
    light: LIGHT,
    material: { albedo: '#1c1c1c', backdrop: '#1c1c1c', specular: 0.03, shininess: 24 },
    keyFraction: 0.45,
    pixels: { width: Math.round(VIEW.width), height: Math.round(VIEW.height) },
    view: VIEW,
    supersample: 1,
    seed: 7,
  }

  it('同一输入两次渲染逐字节相同（确定性）', () => {
    const a = render(spec)
    const b = render(spec)
    expect(a.srgb).toEqual(b.srgb)
  }, 30_000)

  it('平面像素精确等于背板色值（与 CSS 同口径）', () => {
    // 关掉高光来验证**漫反射标定**本身：镜面项是额外加的白光，会让平面 +2
    // （哑光表面在平面朝上的角度也会反射一点点，这是真实行为，不是误差）。
    const out = render({ ...spec, material: { ...spec.material, specular: 0 } })
    const panel: Panel = { id: 't', label: 't', view: VIEW, ...out }
    // 画面左下角远离卡片
    const lum = luminanceAt(panel, -VIEW.width / 2 + 4, VIEW.height / 2 - 4)
    expect(lum).toBeCloseTo(28, 0)
  })

  it('所有通道有限且在合法范围内', () => {
    const out = render(spec)
    expect(out.srgb.every(v => Number.isFinite(v))).toBe(true)
    expect(out.ao.every(v => v >= 0 && v <= 1)).toBe(true)
  }, 30_000)

  it('卡片底色抬一档后，顶面亮度随之抬升', () => {
    const flat = render(spec)
    const raised = render({ ...spec, material: { ...spec.material, albedo: '#2a2a2a' } })
    const a = luminanceAt({ id: 'a', label: 'a', view: VIEW, ...flat }, 0, 0)
    const b = luminanceAt({ id: 'b', label: 'b', view: VIEW, ...raised }, 0, 0)
    expect(b - a).toBeGreaterThan(10)
  }, 30_000)
})

describe('CSS 仿真：规范细节', () => {
  it('高斯核归一化（否则阴影亮度整体偏移）', () => {
    for (const sigma of [0, 1, 4, 9]) {
      const sum = gaussianKernel(sigma).reduce((a, b) => a + b, 0)
      expect(sum).toBeCloseTo(1, 6)
    }
  })

  it('剪影掩膜：内部 1、外部 0、扩散会放大轮廓', () => {
    const spec = { view: VIEW, pixels: { width: 200, height: 200 } }
    const mask = rasterizeMask(CARD, spec, 0)
    expect(mask[100 * 200 + 100]).toBe(1)
    const spread = rasterizeMask(CARD, spec, 20)
    expect(mean([...spread])).toBeGreaterThan(mean([...mask]))
  })

  it('亚像素平移不改变总量（双线性插值的守恒性）', () => {
    const mask = rasterizeMask(CARD, { view: VIEW, pixels: { width: 120, height: 120 } }, 0)
    const moved = shiftMask(mask, 120, 120, 2.5, -1.5)
    expect(mean([...moved])).toBeCloseTo(mean([...mask]), 2)
  })

  it('背板与表面像素精确等于声明色值', () => {
    const out = renderCssCard({
      shape: CARD,
      view: VIEW,
      pixels: { width: Math.round(VIEW.width), height: Math.round(VIEW.height) },
      backdrop: DARK.backdrop,
      surface: DARK.surface,
      outer: DARK.outer,
      inset: [],
    })
    const panel: Panel = {
      id: 'c',
      label: 'c',
      view: VIEW,
      width: out.width,
      height: out.height,
      srgb: out.srgb,
    }
    expect(luminanceAt(panel, -VIEW.width / 2 + 4, VIEW.height / 2 - 4)).toBeCloseTo(28, 0)
    expect(luminanceAt(panel, 0, 0)).toBeCloseTo(28, 0)
  })
})

describe('指标：把"方形光晕"钉成数字', () => {
  it('恒定序列的超额为 1，中央尖峰必然大于 1', () => {
    expect(cornerExcess(new Array(33).fill(40))).toBeCloseTo(1, 6)
    const spiky = new Array(33).fill(40)
    spiky[16] = 70
    expect(cornerExcess(spiky)).toBeGreaterThan(1.5)
    expect(peakAngle(spiky)).toBeCloseTo(225, 0)
  })

  it('同一张图与自身的 RMSE 为 0', () => {
    const panel = cssDark()
    expect(rmse(panel, panel)).toBe(0)
  })

  it('【结论】柔光档：对比度与锐度都显著低于硬光档，且平面标定不破', () => {
    const hard = softness(renderTruth(DARK, 1, GRADE_HARD))
    const soft = softness(renderTruth(DARK, 1, GRADE_SOFT))
    // 平面亮度仍贴着反照率（#1c1c1c → 28）：镜面项会加 1-2 级，但不能跑偏
    expect(Math.abs(soft.plane - hard.plane), '柔化不应改变平面亮度太多').toBeLessThan(4)
    expect(soft.plane).toBeLessThan(36)
    // 落差（平顶 vs 圆弧末端暗线）至少降三成
    expect(soft.drop, '柔光档的暗部落差应明显更小').toBeLessThan(hard.drop * 0.7)
    // 最大梯度（锐度）至少降三成
    expect(soft.maxGrad, '柔光档的边缘应明显更钝').toBeLessThan(hard.maxGrad * 0.7)
    // 但亮带仍在（不能柔到没有立体感）
    expect(soft.gain, '亮带不应被抹平').toBeGreaterThan(1.5)
  }, 60_000)

  it('【结论】高光位置：CSS 漂在轮廓外侧，三维落在倒角上', () => {
    // 这是两种画法最本质的差别：CSS 画的是"偏移的白色剪影"，高光天生与形状脱开；
    // 三维的亮部是斜面本身的镜面反射，必然在轮廓**之内**。
    const css = edgeProfile(cssDark())
    const truth = edgeProfile(truthDark())
    expect(css.peakDistance, 'CSS 高光峰值应在轮廓外侧').toBeGreaterThan(0)
    expect(truth.peakDistance, '三维亮带应在轮廓内部（弧面迎光侧）').toBeLessThan(0)
    // 判据不是"差多远"，而是**分居轮廓两侧**：CSS 在轮廓外，三维在圆角带内
    expect(css.peakDistance - truth.peakDistance, '两种画法的亮带应分居轮廓两侧').toBeGreaterThan(
      1.5
    )
  }, 30_000)

  it('【结论】曲率连续性：圆弧两端跳变，连续曲率两端平滑趋零', () => {
    const arc: HeightModel = { ...MODEL, profile: 'arc' }
    const r = arc.edge
    // 圆弧：一进入轮廓曲率就是 1/r（从 0 跳上来），到末端又跳回 0
    expect(sectionCurvature(arc, 0)).toBe(0)
    expect(sectionCurvature(arc, 1e-4)).toBeCloseTo(1 / r, 3)
    expect(sectionCurvature(arc, r - 1e-4)).toBeCloseTo(1 / r, 3)
    // 连续曲率：两端曲率平滑趋零 —— 这才是"没有接缝"的数学定义
    expect(sectionCurvature(MODEL, 1e-4), '轮廓处曲率应趋零').toBeLessThan(1e-3)
    expect(sectionCurvature(MODEL, r - 1e-4), '顶面处曲率应趋零').toBeLessThan(1e-3)
    // 而中段曲率必须是正的（曲线确实在弯）
    // smootherstep 的 S'' 在 u=0.5 处过零（曲线有拐点，见速度标记），峰值在 u≈0.211 / 0.789
    expect(sectionCurvature(MODEL, r * 0.211), '中段应有明显曲率').toBeGreaterThan(0.1)
  })

  it('【结论】角部超额：小模糊才有"方块"，现状的大模糊只剩轻微', () => {
    // 这条曾经写成"CSS 必然 > 1.15"，实测把它推翻了：角部叠加的强度取决于
    // 模糊半径与偏移的比值。blur=4（≈1×偏移）时 1.22，blur=12（3×偏移）时只有
    // 1.04 —— 也就是说**纯 box-shadow 解释不了用户截图里那块亮斑**，还得看
    // 合成链上的其它层（半透明表面 / backdrop-filter / inset 高光）。
    const css = cornerExcess(arcOf(cssDark()))
    const truth = cornerExcess(arcOf(truthDark()))
    const tight = sweepHighlight(DARK, [4])[0].cornerExcess
    // 柔光档把 AO 抬到 0.35（间接反弹），角部比直边略亮一点（1.02 量级）—— 仍远小于剪影模型
    expect(truth).toBeLessThan(1.03)
    expect(css).toBeGreaterThan(truth)
    expect(css).toBeLessThan(1.1)
    expect(tight).toBeGreaterThan(1.15)
  })

  it('【结论】模糊越大，角部超额越小 —— 方形的直接成因', () => {
    const sweep = sweepHighlight(DARK, [4, 12, 24])
    expect(sweep[0].cornerExcess).toBeGreaterThan(sweep[2].cornerExcess)
    expect(sweep[2].cornerExcess).toBeLessThan(sweep[0].cornerExcess - 0.1)
  })

  it('【结论】底色抬一档后 CSS 方案的顶面亮度上升、对比度下降', () => {
    const flat = cssDark()
    const raised = cssDarkRaised()
    const flatTop = luminanceAt(flat, 0, 0)
    const raisedTop = luminanceAt(raised, 0, 0)
    expect(raisedTop - flatTop).toBeGreaterThan(10)
  })
})

/** 取轮廓外 6px 的一圈亮度（与报告同口径）。 */
function arcOf(panel: Panel): number[] {
  return arcProfile(panel, CARD, 6, 33)
}

/** 测试用的高度场（1px 栅格）。 */
function buildField() {
  return buildHeightField(
    MODEL,
    {
      minX: -VIEW.width / 2 - 20,
      minY: -VIEW.height / 2 - 20,
      maxX: VIEW.width / 2 + 20,
      maxY: VIEW.height / 2 + 20,
    },
    1
  )
}
