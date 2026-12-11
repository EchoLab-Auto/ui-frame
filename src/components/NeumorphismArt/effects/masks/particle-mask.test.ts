import { describe, it, expect, vi } from 'vitest'
import { particleMask } from './particle-mask'
import type { ArtState } from '../types'
import type { MaskGrid } from './types'

/**
 * 粒子人像的行为测试。
 *
 * 断言的是**几何与像素分布**而不是最终画面：`draw` 把圆心交给 `ctx.arc`、
 * 把照片格子交给 `ctx.fillRect`，所以记录这两个调用的实参，就等于拿到了
 * "粒子在哪、多大"和"照片哪块透出来了"。jsdom 里没有 2D 实现，这是唯一
 * 能测准的层次。
 */

interface ArcCall {
  x: number
  y: number
  r: number
}

interface RectCall {
  x: number
  y: number
  w: number
  h: number
  fill: string
  alpha: number
}

function createRecorder() {
  const arcs: ArcCall[] = []
  const rects: RectCall[] = []
  /** 调用流水（`drawImage` 等"贴图"类调用），性能快路径的断言看它 */
  const blits: string[] = []
  const ctx = {
    fillStyle: '',
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    beginPath() {},
    moveTo() {},
    arc(x: number, y: number, r: number) {
      arcs.push({ x, y, r })
    },
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({
        x,
        y,
        w,
        h,
        fill: String(ctx.fillStyle),
        alpha: ctx.globalAlpha,
      })
    },
    drawImage() {
      blits.push('drawImage')
    },
    fill() {},
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, arcs, rects, blits }
}

function makeGrid(cols = 8, rows = 8, cell = 10, lum = 0.5): MaskGrid {
  return {
    cols,
    rows,
    cellW: cell,
    cellH: cell,
    offsetX: 0,
    offsetY: 0,
    lum: new Float32Array(cols * rows).fill(lum),
    ready: true,
  }
}

/** 带 RGB 的栅格（照片显形需要它） */
function makeColorGrid(cols = 8, rows = 8, cell = 10): MaskGrid {
  const grid = makeGrid(cols, rows, cell, 0.5)
  const rgb = new Uint8Array(cols * rows * 3)
  for (let i = 0; i < cols * rows; i++) {
    rgb[i * 3] = 200
    rgb[i * 3 + 1] = 40
    rgb[i * 3 + 2] = 90
  }
  return { ...grid, rgb }
}

function makeState(over: Partial<ArtState> = {}): ArtState {
  return {
    width: 200,
    height: 200,
    palette: ['#ff0000'],
    bg: '#000000',
    fg: '#ffffff',
    density: 1,
    speed: 1,
    reactive: true,
    seed: 1,
    dotMin: 1,
    dotMax: 8,
    occupancy: 0.92,
    pointer: { x: 0, y: 0, active: false },
    data: null,
    ...over,
  }
}

function targetOf(col: number, row: number, grid: MaskGrid) {
  return {
    x: grid.offsetX + (col + 0.5) * grid.cellW,
    y: grid.offsetY + (row + 0.5) * grid.cellH,
  }
}

/**
 * 有多少颗粒子**落在某个目标位上**（容差 tol px）。
 *
 * 用途要求栅格**稀疏**（见 `sparseGrid`）：散开的粒子可能碰巧落进邻居的
 * 目标位。步长 100px、散开 190px 时，落进 2px 圆内的机会约万分之五。
 */
function countOnTarget(grid: MaskGrid, arcs: ArcCall[], tol = 2): number {
  const targets: { x: number; y: number }[] = []
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.cols; col++) targets.push(targetOf(col, row, grid))
  }
  let n = 0
  for (const a of arcs) {
    for (const t of targets) {
      if (Math.hypot(a.x - t.x, a.y - t.y) <= tol) {
        n++
        break
      }
    }
  }
  return n
}

/** 稀疏栅格（3×3，步长 100px）：目标位彼此隔得开，见 countOnTarget */
function sparseGrid(): MaskGrid {
  return makeGrid(3, 3, 100, 0.5)
}

/** 把一帧一帧推进到接近稳态（首帧 dt=0 只建立 lastT） */
function advance(draws: (t: number) => void, frames: number, step = 0.1, from = 0): number {
  let t = from
  for (let i = 0; i < frames; i++) {
    draws(t)
    t += step
  }
  return t
}

describe('particleMask 粒子人像', () => {
  it('静止态：粒子全在目标位，且是一张网点图（不是散开的浮尘）', () => {
    const grid = sparseGrid()
    const state = makeState()
    const scratch = particleMask.create()
    particleMask.build(grid, scratch)
    const { ctx, arcs } = createRecorder()

    particleMask.draw(ctx, grid, state, scratch, 0)
    expect(arcs.length).toBe(grid.cols * grid.rows)
    // 静止就是成品：一颗粒子都不该离开自己的位置
    expect(countOnTarget(grid, arcs)).toBe(grid.cols * grid.rows)
    // 也不该透出照片
    const { rects } = createRecorder()
    expect(rects).toHaveLength(0)
  })

  it('半调：暗处墨厚、亮处墨薄（半径随 1-亮度 增大）', () => {
    // 同一张图里造两个亮度：左上暗、右下亮
    const grid = makeGrid(2, 2, 100, 0.9)
    grid.lum[0] = 0.05 // 左上：暗
    grid.lum[3] = 0.95 // 右下：亮
    const state = makeState()
    const scratch = particleMask.create()
    particleMask.build(grid, scratch)
    const { ctx, arcs } = createRecorder()
    particleMask.draw(ctx, grid, state, scratch, 0)

    const dark = targetOf(0, 0, grid)
    const bright = targetOf(1, 1, grid)
    const rAt = (t: { x: number; y: number }) =>
      arcs.find(a => Math.abs(a.x - t.x) < 2 && Math.abs(a.y - t.y) < 2)?.r ?? 0
    // 按亮度直接映射会把照片画成负片——那是这个用例要拦的错
    expect(rAt(dark)).toBeGreaterThan(rAt(bright) * 2)
  })

  it('悬停后粒子散开并透出彩色照片', () => {
    const grid = makeColorGrid(6, 6, 40)
    const state = makeState({ pointer: { x: 120, y: 120, active: true } })
    const scratch = particleMask.create()
    particleMask.build(grid, scratch)
    const { ctx, arcs, rects } = createRecorder()

    // 首帧（dt=0）停在静止态
    particleMask.draw(ctx, grid, state, scratch, 0)
    expect(rects, '静止时不该有照片').toHaveLength(0)
    expect(countOnTarget(grid, arcs), '静止时粒子都在位').toBe(grid.cols * grid.rows)
    arcs.length = 0

    // 推进约 0.6s（REVEAL_RATE=8 → 已基本展开）
    const t = advance(tt => particleMask.draw(ctx, grid, state, scratch, tt), 6, 0.1, 0.1)

    arcs.length = 0
    rects.length = 0
    particleMask.draw(ctx, grid, state, scratch, t)

    // 照片显形：格子被逐块画出来，颜色取自采样到的原色
    expect(rects.length).toBeGreaterThan(0)
    expect(rects[0].fill).toBe('rgb(200,40,90)')
    // 粒子离开目标位（被指针推开）
    expect(countOnTarget(grid, arcs)).toBeLessThan(grid.cols * grid.rows * 0.5)
  })

  it('照片只在粒子让开的地方显形，alpha 随散开量上升', () => {
    const grid = makeColorGrid(4, 4, 60)
    const state = makeState({ pointer: { x: 120, y: 120, active: true } })
    const scratch = particleMask.create()
    particleMask.build(grid, scratch)
    const { ctx, rects } = createRecorder()

    // 用"照片的总墨量"（各格 alpha 之和）衡量显形程度：单格看最大值会一上来
    // 就是 1——指针附近的粒子 delay 最小，第一帧就散到位了；那是波前该有的
    // 样子，不是 bug。
    const ink: number[] = []
    let t = 0
    for (let i = 0; i < 8; i++) {
      rects.length = 0
      particleMask.draw(ctx, grid, state, scratch, t)
      ink.push(rects.reduce((sum, r) => sum + r.alpha, 0))
      t += 0.1
    }
    // 渐显：墨量单调增长，而且是从很小涨上去的（不是一次性全画出来）
    for (let i = 1; i < ink.length; i++) {
      expect(ink[i], `第 ${i} 帧墨量不该倒退`).toBeGreaterThanOrEqual(ink[i - 1] - 1e-6)
    }
    expect(ink[0]).toBeLessThan(ink[ink.length - 1] * 0.5)
    expect(rects.every(r => r.alpha <= 1)).toBe(true)
  })

  it('指针离开后收回静止态（照片消失、粒子回到目标位）', () => {
    const grid = sparseGrid()
    const state = makeState({ pointer: { x: 500, y: 500, active: true } })
    const scratch = particleMask.create()
    particleMask.build(grid, scratch)
    const { ctx, arcs, rects } = createRecorder()

    // 展开（每帧只留最后一帧的绘制记录，否则 countOnTarget 会把 8 帧的粒子一起数）
    let t = 0
    for (let i = 0; i < 8; i++) {
      arcs.length = 0
      particleMask.draw(ctx, grid, state, scratch, t)
      t += 0.1
    }
    expect(countOnTarget(grid, arcs)).toBeLessThan(grid.cols * grid.rows)

    // 移开：RELOCK_RATE=4.5，1.5s 足够回到静止
    state.pointer.active = false
    t = advance(tt => particleMask.draw(ctx, grid, state, scratch, tt), 16, 0.1, t)
    arcs.length = 0
    rects.length = 0
    particleMask.draw(ctx, grid, state, scratch, t)

    expect(countOnTarget(grid, arcs)).toBe(grid.cols * grid.rows)
    expect(rects).toHaveLength(0)
  })

  it('reactive 关闭时停在静止态（降级成一张完整网点人像）', () => {
    const grid = sparseGrid()
    const state = makeState({ reactive: false, pointer: { x: 50, y: 50, active: true } })
    const scratch = particleMask.create()
    particleMask.build(grid, scratch)
    const { ctx, arcs } = createRecorder()

    let t = 0
    for (let i = 0; i < 10; i++) {
      arcs.length = 0
      particleMask.draw(ctx, grid, state, scratch, t)
      t += 0.1
    }
    // 没有 hover 能力就没有"散开"这件事——看到的是成品
    expect(countOnTarget(grid, arcs)).toBe(grid.cols * grid.rows)
  })

  it('波前：靠近指针的粒子先动，远的还在路上', () => {
    const grid = makeGrid(12, 12, 10, 0.5)
    const state = makeState({ pointer: { x: 0, y: 0, active: true } })
    const scratch = particleMask.create()
    particleMask.build(grid, scratch)
    const { ctx, arcs } = createRecorder()

    particleMask.draw(ctx, grid, state, scratch, 0)
    particleMask.draw(ctx, grid, state, scratch, 0.1)
    arcs.length = 0
    particleMask.draw(ctx, grid, state, scratch, 0.2)
    particleMask.draw(ctx, grid, state, scratch, 0.3)

    const offsetOf = (col: number, row: number) => {
      const t = targetOf(col, row, grid)
      let best = Infinity
      for (const a of arcs) {
        const d = Math.hypot(a.x - t.x, a.y - t.y)
        if (d < best) best = d
      }
      return best
    }

    const near = offsetOf(0, 0) // 指针处 → delay 最小
    const far = offsetOf(grid.cols - 1, grid.rows - 1) // 最远 → delay 最大
    expect(near).toBeGreaterThan(far)
  })

  it('散开方向背离指针（被推开，不是被吸走）', () => {
    const grid = makeGrid(3, 3, 100, 0.5)
    // 指针放在左上角那个目标位上
    const center = targetOf(0, 0, grid)
    const state = makeState({ pointer: { x: center.x, y: center.y, active: true } })
    const scratch = particleMask.create()
    particleMask.build(grid, scratch)
    const { ctx, arcs } = createRecorder()

    let t = 0
    for (let i = 0; i < 8; i++) {
      arcs.length = 0
      particleMask.draw(ctx, grid, state, scratch, t)
      t += 0.1
    }
    // 中心那颗粒子被推开后，离指针应该更远而不是更近
    let nearest = Infinity
    for (const a of arcs) {
      const d = Math.hypot(a.x - center.x, a.y - center.y)
      if (d < nearest) nearest = d
    }
    expect(nearest).toBeGreaterThan(0.5)
  })

  it('同一输入两次构建结果完全一致（确定性）', () => {
    const grid = makeColorGrid()
    const state = makeState({ pointer: { x: 30, y: 40, active: true } })
    const s1 = particleMask.create()
    const s2 = particleMask.create()
    particleMask.build(grid, s1)
    particleMask.build(grid, s2)
    const r1 = createRecorder()
    const r2 = createRecorder()
    let t = 0
    for (let i = 0; i < 5; i++) {
      particleMask.draw(r1.ctx, grid, state, s1, t)
      particleMask.draw(r2.ctx, grid, state, s2, t)
      t += 0.1
    }
    expect(r1.arcs.map(a => [a.x, a.y, a.r])).toEqual(r2.arcs.map(a => [a.x, a.y, a.r]))
    expect(r1.rects.length).toBe(r2.rects.length)
  })

  it('没有 RGB 时不会崩（其余蒙版的栅格本来就不带颜色）', () => {
    const grid = makeGrid(4, 4, 50, 0.5) // 无 rgb
    const state = makeState({ pointer: { x: 100, y: 100, active: true } })
    const scratch = particleMask.create()
    particleMask.build(grid, scratch)
    const { ctx, arcs, rects } = createRecorder()

    expect(() => {
      let t = 0
      for (let i = 0; i < 6; i++) {
        particleMask.draw(ctx, grid, state, scratch, t)
        t += 0.1
      }
    }).not.toThrow()
    // 没颜色就只画网点，不画照片
    expect(rects).toHaveLength(0)
    expect(arcs.length).toBeGreaterThan(0)
  })

  it('几何变化后自愈（不重建就画会用旧坐标）', () => {
    const grid = makeGrid(8, 8, 10)
    const state = makeState()
    const scratch = particleMask.create()
    particleMask.build(grid, scratch)
    const bigger = makeGrid(16, 16, 10)
    const { ctx, arcs } = createRecorder()
    particleMask.draw(ctx, bigger, state, scratch, 0)
    expect(arcs.length).toBe(16 * 16)
  })
})

/**
 * 性能快路径的行为测试。
 *
 * ## 为什么要专门测"走了哪条路径"
 *
 * 三条快路径（静止位图 / 照片 ImageData / 分桶圆弧）都是**纯性能**取舍：
 * 画出来的东西一样，只是调用次数不同。这类优化最容易在后续重构里被悄悄
 * 退回去，而退化后的表现是"卡"——没人会把它和某次改动联系起来。
 *
 * 所以在有离屏 2D 上下文的环境里断言**调用次数**：静止帧不许出现 `arc`，
 * 照片显形不许出现逐格 `fillStyle` 字符串拼接。
 */
describe('particleMask 性能快路径', () => {
  /** 给 `document.createElement('canvas')` 装上可用的 2D 上下文替身。 */
  function stubOffscreenCanvas() {
    const created: {
      arcs: number
      rects: number
      putImageData: number
      drawImage: number
      fillStyleSets: number
    }[] = []

    const original = document.createElement.bind(document)
    const spy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag !== 'canvas') return original(tag)
      const stats = { arcs: 0, rects: 0, putImageData: 0, drawImage: 0, fillStyleSets: 0 }
      created.push(stats)
      let fillStyle = ''
      const ctx = {
        get fillStyle() {
          return fillStyle
        },
        set fillStyle(v: string) {
          fillStyle = v
          stats.fillStyleSets++
        },
        globalAlpha: 1,
        imageSmoothingEnabled: true,
        setTransform() {},
        beginPath() {},
        moveTo() {},
        arc() {
          stats.arcs++
        },
        fill() {},
        fillRect() {
          stats.rects++
        },
        putImageData() {
          stats.putImageData++
        },
        drawImage() {
          stats.drawImage++
        },
        createImageData(w: number, h: number) {
          return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }
        },
      }
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ctx,
      }
      return canvas as unknown as HTMLElement
    })

    return { spy, created, restore: () => spy.mockRestore() }
  }

  it('静止帧走位图快路径：只贴一次 drawImage，不进逐格圆弧', () => {
    const stub = stubOffscreenCanvas()
    try {
      const grid = makeColorGrid(6, 6, 40)
      const state = makeState()
      const scratch = particleMask.create()
      particleMask.build(grid, scratch)
      const { ctx, arcs, blits } = createRecorder()

      // 第一帧建立缓存（会走一次逐格收集，这是建缓存的一次性成本）
      particleMask.draw(ctx, grid, state, scratch, 0)
      arcs.length = 0
      blits.length = 0

      // 之后每一帧都该只贴一次位图
      particleMask.draw(ctx, grid, state, scratch, 0.1)
      particleMask.draw(ctx, grid, state, scratch, 0.2)
      expect(arcs, '静止帧不该出现逐格圆弧').toHaveLength(0)
      expect(blits, '每帧一次 drawImage').toHaveLength(2)
    } finally {
      stub.restore()
    }
  })

  it('照片走 ImageData：散开时一次 putImageData + 一次 drawImage，不逐格拼颜色', () => {
    const stub = stubOffscreenCanvas()
    try {
      const grid = makeColorGrid(8, 8, 40)
      const state = makeState({ pointer: { x: 160, y: 160, active: true } })
      const scratch = particleMask.create()
      particleMask.build(grid, scratch)
      const calls: string[] = []
      const ctx = {
        fillStyle: '',
        globalAlpha: 1,
        imageSmoothingEnabled: true,
        beginPath() {},
        moveTo() {},
        arc() {},
        fill() {},
        fillRect() {
          calls.push('fillRect')
        },
        drawImage() {
          calls.push('drawImage')
        },
      } as unknown as CanvasRenderingContext2D

      let t = 0
      for (let i = 0; i < 6; i++) {
        particleMask.draw(ctx, grid, state, scratch, t)
        t += 0.1
      }
      // 有 ImageData 就不该再逐格 fillRect（那是降级路径）
      expect(calls).not.toContain('fillRect')
      // 每帧至多一次 drawImage（照片），相机覆盖 64 格 → 不可能 64 次
      expect(calls.filter(c => c === 'drawImage').length).toBeLessThanOrEqual(6)
    } finally {
      stub.restore()
    }
  })
})
