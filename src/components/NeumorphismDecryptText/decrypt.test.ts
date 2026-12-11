import { describe, it, expect } from 'vitest'
import { BLOCK_CHAR, DEFAULT_CHARSET, decryptFrame, localProgress, scrambleChar } from './decrypt'

describe('localProgress', () => {
  it('stagger=0 时每个字符进度相同', () => {
    expect(localProgress(0, 10, 0.4, 0)).toBeCloseTo(0.4)
    expect(localProgress(9, 10, 0.4, 0)).toBeCloseTo(0.4)
  })

  it('错峰让靠后的字符更晚开始', () => {
    const p = 0.3
    const first = localProgress(0, 5, p, 0.6)
    const last = localProgress(4, 5, p, 0.6)
    expect(first).toBeGreaterThan(last)
    expect(last).toBe(0)
  })

  it('最后一个字符恰好在进度 1 时落定（不会拖尾巴）', () => {
    expect(localProgress(9, 10, 1, 0.55)).toBe(1)
    expect(localProgress(9, 10, 0.999, 0.55)).toBeLessThan(1)
  })

  it('进度越界与 NaN 被夹住', () => {
    expect(localProgress(0, 1, 5)).toBe(1)
    expect(localProgress(0, 1, -2)).toBe(0)
    expect(localProgress(0, 1, Number.NaN)).toBe(0)
  })

  it('stagger 为非法值与 1 时不除零', () => {
    expect(localProgress(0, 4, 0.5, Number.NaN)).toBeCloseTo(0.5)
    // stagger=1：窗口被压成 0，退化成"到点瞬间完成"
    expect(localProgress(0, 4, 0.4, 1)).toBe(1)
    expect(localProgress(3, 4, 0.2, 1)).toBe(0)
    expect(localProgress(3, 4, 1, 1)).toBe(1)
  })
  it('count=1 时没有错峰可谈', () => {
    expect(localProgress(0, 1, 0.25, 0.8)).toBeCloseTo(0.25)
  })
})

describe('scrambleChar', () => {
  it('同样的格与步进永远是同一个字符（确定性）', () => {
    const a = scrambleChar(7, 2)
    for (let i = 0; i < 20; i++) expect(scrambleChar(7, 2)).toBe(a)
  })

  it('不同格/不同步进会换字（否则看起来像卡住）', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 12; i++) seen.add(scrambleChar(i, 0))
    expect(seen.size).toBeGreaterThan(3)
  })

  it('只在字符集内取字', () => {
    const charset = 'ab'
    for (let i = 0; i < 30; i++) {
      expect(charset).toContain(scrambleChar(i, i % 4, charset))
    }
  })

  it('字符集为空时回落默认集（返回空字符会让整格消失）', () => {
    expect(scrambleChar(3, 1, '')).toHaveLength(1)
    expect(DEFAULT_CHARSET).toContain(scrambleChar(3, 1, ''))
  })
})

describe('decryptFrame', () => {
  const text = 'HELLO WORLD'
  const opts = { text, stagger: 0, blockRatio: 0.4 }

  it('进度 0 时全是实心块（除了空格）', () => {
    const cells = decryptFrame({ ...opts, progress: 0 })
    expect(cells).toHaveLength(text.length)
    cells.forEach((cell, i) => {
      if (text[i] === ' ') {
        expect(cell.phase).toBe('settled')
        expect(cell.ch).toBe(' ')
      } else {
        expect(cell.phase).toBe('block')
        expect(cell.ch).toBe(BLOCK_CHAR)
      }
    })
  })

  it('进度 1 时全是真字符', () => {
    const cells = decryptFrame({ ...opts, progress: 1 })
    expect(cells.map(c => c.ch).join('')).toBe(text)
    expect(cells.every(c => c.phase === 'settled')).toBe(true)
  })

  it('中间进度落在解析段，且字符来自字符集', () => {
    const cells = decryptFrame({ ...opts, progress: 0.6 })
    const scrambling = cells.filter(c => c.phase === 'scramble')
    expect(scrambling.length).toBeGreaterThan(0)
    for (const cell of scrambling) {
      expect(DEFAULT_CHARSET).toContain(cell.ch)
    }
  })

  it('blockRatio=0 时跳过实心块，直接从乱码开始', () => {
    const cells = decryptFrame({ text: 'ABCD', progress: 0.01, stagger: 0, blockRatio: 0 })
    expect(cells.every(c => c.phase === 'scramble')).toBe(true)
  })

  it('空格/换行保持原样，不会长出实心块', () => {
    const cells = decryptFrame({ text: 'A B\nC', progress: 0, stagger: 0 })
    expect(cells[1].ch).toBe(' ')
    expect(cells[3].phase).toBe('settled')
    expect(cells[3].ch).toBe('\n')
  })

  it('同一进度重复调用结果一致（组件每帧重算的前提）', () => {
    const a = decryptFrame({ ...opts, progress: 0.55 })
    const b = decryptFrame({ ...opts, progress: 0.55 })
    expect(a).toEqual(b)
  })

  it('空文本不炸', () => {
    expect(decryptFrame({ text: '', progress: 0.5 })).toEqual([])
  })

  it('非法参数不产生 NaN 进度', () => {
    const cells = decryptFrame({
      text: 'AB',
      progress: Number.NaN,
      stagger: Number.POSITIVE_INFINITY,
      blockRatio: Number.NaN,
    })
    expect(cells.every(c => c.phase === 'block' || c.phase === 'settled')).toBe(true)
  })
})
