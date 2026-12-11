import { describe, it, expect } from 'vitest'
import { ASCII_ART_RANGES, checkAsciiArtParams, describeIssue } from './params'

/**
 * 参数检查器的行为测试。
 *
 * 两类断言各占一半：
 * 1. **夹取边界**——每个参数都必须在区间内生效（负半径、0 步长这类值会让绘制
 *    管线在数学上退化，不能放过去）；
 * 2. **不要把好参数误报**——默认值、边界值、面板滑块能拖到的值都必须零告警。
 *    误报比漏报更伤：面板上常亮一条黄条，用户就会学会无视所有黄条。
 */
describe('checkAsciiArtParams', () => {
  it('默认值全部合理，零告警', () => {
    const report = checkAsciiArtParams({ density: 1, dotMin: 1, dotMax: 8, occupancy: 0.92 })
    expect(report.issues).toHaveLength(0)
    expect(report.effective).toMatchObject({ density: 1, dotMin: 1, dotMax: 8, occupancy: 0.92 })
  })

  it('区间两端的边界值本身合法', () => {
    // 取边界值时要连带把"会与之比较的伙伴参数"放到不冲突的位置：`dotMax` 的下限
    // 0.5 若配上默认 dotMin=1 会触发倒挂告警，那不是边界值本身的问题。
    const companions: Record<string, Record<string, number>> = {
      dotMax: { dotMin: 0 },
      dotMin: { dotMax: 48 },
    }
    for (const [name, range] of Object.entries(ASCII_ART_RANGES)) {
      for (const edge of [range.min, range.max]) {
        const report = checkAsciiArtParams({ ...companions[name], [name]: edge })
        const mine = report.issues.filter(i => i.param === name)
        expect(mine, `${name}=${edge} 不该告警`).toHaveLength(0)
        expect(report.effective[name as keyof typeof report.effective]).toBe(edge)
      }
    }
  })

  it('越界值被夹到区间内，并给出 requested / effective / 原因', () => {
    const report = checkAsciiArtParams({ density: 99, dotMax: 0.1, occupancy: 0 })
    const byParam = Object.fromEntries(report.issues.map(i => [i.param, i]))

    expect(byParam.density.level).toBe('error')
    expect(byParam.density.requested).toBe(99)
    expect(byParam.density.effective).toBe(ASCII_ART_RANGES.density.max)
    // 原因要能自己解释清楚（含区间），不能只说"非法"
    expect(byParam.density.message).toContain('density')
    expect(byParam.density.message).toContain(String(ASCII_ART_RANGES.density.max))

    expect(report.effective.density).toBe(ASCII_ART_RANGES.density.max)
    expect(report.effective.dotMax).toBe(ASCII_ART_RANGES.dotMax.min)
    expect(report.effective.occupancy).toBe(ASCII_ART_RANGES.occupancy.min)
  })

  it('NaN / Infinity / 缺省一律回落到默认，不会静默沿用上一个值', () => {
    const report = checkAsciiArtParams({
      density: NaN,
      dotMax: Infinity,
      occupancy: -Infinity,
    })
    for (const v of Object.values(report.effective)) {
      expect(Number.isFinite(v)).toBe(true)
    }
    expect(report.effective.density).toBe(1)
    expect(report.effective.dotMax).toBe(8)
    expect(report.effective.occupancy).toBe(0.92)
  })

  it('负圆角被夹到 0（CSS 不接受负值）', () => {
    const report = checkAsciiArtParams({ radius: -12 })
    expect(report.effective.radius).toBe(0)
    expect(report.issues.some(i => i.param === 'radius' && i.level === 'error')).toBe(true)
  })

  it('dotMax < dotMin 判为可疑但不改写（绘制侧按等大处理）', () => {
    const report = checkAsciiArtParams({ dotMin: 12, dotMax: 2 })
    const issue = report.issues.find(i => i.param === 'dotMax' && i.level === 'warn')
    expect(issue).toBeDefined()
    // 不改写：用户可能就是想要"全部等大"的纯色块效果
    expect(report.effective.dotMin).toBe(12)
    expect(report.effective.dotMax).toBe(2)
    expect(issue!.message).toContain('dotMin')
  })

  it('栅格过密时给出成本告警（并给出可操作的降法）', () => {
    // density 拉满 + 点很小的组合：每百万像素上十万格
    const report = checkAsciiArtParams({ density: 4, dotMax: 0.5, occupancy: 1.6 })
    const grid = report.issues.find(i => i.param === 'grid')
    expect(grid).toBeDefined()
    expect(grid!.level).toBe('warn')
    expect(grid!.message).toContain('density')
  })

  it('典型面板参数不触发成本告警', () => {
    // 默认与"细点稀疏"两种常见玩法都该安静
    expect(checkAsciiArtParams({}).issues.filter(i => i.param === 'grid')).toHaveLength(0)
    expect(
      checkAsciiArtParams({ density: 1.2, dotMin: 0.5, dotMax: 3, occupancy: 0.55 }).issues.filter(
        i => i.param === 'grid'
      )
    ).toHaveLength(0)
  })

  it('describeIssue 带上等级前缀（面板与日志共用同一套措辞）', () => {
    const report = checkAsciiArtParams({ density: 100 })
    expect(describeIssue(report.issues[0])).toMatch(/^\[已夹取\] /)
  })
})
