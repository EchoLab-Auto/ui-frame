import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import NeumorphismDecryptText from './NeumorphismDecryptText.vue'
import { BLOCK_CHAR, DEFAULT_CHARSET } from './decrypt'
import { createMatchMediaMock } from '@/__test-utils__/test-helpers'

/**
 * 手动驱动的 rAF：组件按时间戳推进进度，测试要能"拨表"而不是等真实时间。
 * 每次 `pump` 把积累的回调按给定时间戳跑一轮。
 */
let pending: FrameRequestCallback[] = []
let clock = 0

function pump(dt: number) {
  clock += dt
  const batch = pending
  pending = []
  batch.forEach(cb => cb(clock))
}

beforeEach(() => {
  pending = []
  clock = 0
  window.matchMedia = vi.fn().mockImplementation(createMatchMediaMock(false))
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
    pending.push(cb)
    return pending.length
  })
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
    pending = []
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

function trackText(wrapper: ReturnType<typeof mount>): string {
  // 必须用 textContent：`Wrapper.text()` 会 trim，空格那一格会变成空串，
  // 于是"空格是否被保留"这条断言就永远查不出来
  return wrapper
    .findAll('.nm-decrypt-text__cell')
    .map(c => c.element.textContent ?? '')
    .join('')
}

describe('NeumorphismDecryptText', () => {
  it('autoplay 关闭时直接呈现原文', async () => {
    const wrapper = mount(NeumorphismDecryptText, {
      props: { text: 'HELLO', autoplay: false },
    })
    await nextTick()
    expect(trackText(wrapper)).toBe('HELLO')
    expect(wrapper.findAll('.nm-decrypt-text__cell--settled')).toHaveLength(5)
  })

  it('挂载后从实心块开始，随时间解析成原文', async () => {
    const wrapper = mount(NeumorphismDecryptText, {
      props: { text: 'ABCD', duration: 100, stagger: 0, blockRatio: 0.4 },
    })
    // onMounted 已经排了第一帧
    expect(pending).toHaveLength(1)
    pump(0)
    await nextTick()
    expect(trackText(wrapper)).toBe(BLOCK_CHAR.repeat(4))

    pump(60)
    await nextTick()
    const mid = trackText(wrapper)
    expect(mid).not.toBe('ABCD')
    expect(mid).not.toBe(BLOCK_CHAR.repeat(4))
    for (const ch of mid) expect(DEFAULT_CHARSET + BLOCK_CHAR).toContain(ch)

    pump(60)
    await nextTick()
    expect(trackText(wrapper)).toBe('ABCD')
  })

  it('解析完成时 emit settled，且不再排帧', async () => {
    const wrapper = mount(NeumorphismDecryptText, {
      props: { text: 'AB', duration: 50 },
    })
    pump(0)
    pump(60)
    await nextTick()
    expect(wrapper.emitted('settled')).toHaveLength(1)
    expect(pending).toHaveLength(0)
  })

  it('duration=0 时不播动画，直接落地', async () => {
    const wrapper = mount(NeumorphismDecryptText, {
      props: { text: 'AB', duration: 0 },
    })
    await nextTick()
    expect(trackText(wrapper)).toBe('AB')
    expect(wrapper.emitted('settled')).toHaveLength(1)
  })

  it('prefers-reduced-motion 时跳过动画', async () => {
    window.matchMedia = vi.fn().mockImplementation(createMatchMediaMock(true))
    const wrapper = mount(NeumorphismDecryptText, {
      props: { text: 'AB', duration: 500 },
    })
    await nextTick()
    expect(trackText(wrapper)).toBe('AB')
    expect(pending).toHaveLength(0)
  })

  it('delay 到时才开始推进', async () => {
    vi.useFakeTimers()
    try {
      const wrapper = mount(NeumorphismDecryptText, {
        props: { text: 'AB', duration: 100, delay: 300 },
      })
      await nextTick()
      expect(pending).toHaveLength(0)
      vi.advanceTimersByTime(300)
      expect(pending).toHaveLength(1)
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('空格不参与解析，词间不会长出实心块', async () => {
    const wrapper = mount(NeumorphismDecryptText, {
      props: { text: 'A B', duration: 100, stagger: 0, blockRatio: 0.5 },
    })
    pump(0)
    await nextTick()
    expect(trackText(wrapper)).toBe(`${BLOCK_CHAR} ${BLOCK_CHAR}`)
  })

  it('无障碍：视觉层 aria-hidden，读屏拿到原文', async () => {
    const wrapper = mount(NeumorphismDecryptText, {
      props: { text: '真实文案', duration: 100 },
    })
    await nextTick()
    expect(wrapper.find('.nm-decrypt-text__track').attributes('aria-hidden')).toBe('true')
    expect(wrapper.find('.nm-decrypt-text__source').text()).toBe('真实文案')
  })

  it('replay() 从头再播一次', async () => {
    const wrapper = mount(NeumorphismDecryptText, {
      props: { text: 'AB', duration: 50, stagger: 0, blockRatio: 0.5 },
    })
    pump(0)
    pump(60)
    await nextTick()
    expect(trackText(wrapper)).toBe('AB')

    wrapper.vm.replay()
    await nextTick()
    expect(trackText(wrapper)).toBe(BLOCK_CHAR.repeat(2))
    pump(0)
    pump(60)
    await nextTick()
    expect(trackText(wrapper)).toBe('AB')
  })

  it('文本变更时重播（否则新文字直接可见，看起来像没生效）', async () => {
    const wrapper = mount(NeumorphismDecryptText, {
      props: { text: 'AB', duration: 100, stagger: 0, blockRatio: 0.5 },
    })
    pump(0)
    pump(120)
    await nextTick()
    expect(trackText(wrapper)).toBe('AB')

    await wrapper.setProps({ text: 'CD' })
    await nextTick()
    expect(trackText(wrapper)).toBe(BLOCK_CHAR.repeat(2))
  })

  it('非法时长回落默认值而不是卡住', async () => {
    const wrapper = mount(NeumorphismDecryptText, {
      props: { text: 'AB', duration: Number.NaN, stagger: 0, blockRatio: 0.5 },
    })
    pump(0)
    await nextTick()
    expect(trackText(wrapper)).toBe(BLOCK_CHAR.repeat(2))
    // 默认 900ms 走到一半还没落地
    pump(400)
    await nextTick()
    expect(trackText(wrapper)).not.toBe('AB')
  })

  it('tag 决定渲染标签', async () => {
    const wrapper = mount(NeumorphismDecryptText, {
      props: { text: 'AB', tag: 'h2', autoplay: false },
    })
    await nextTick()
    expect(wrapper.element.tagName).toBe('H2')
  })

  it('卸载后不再推进（防止卸载后仍触发 emit）', async () => {
    const wrapper = mount(NeumorphismDecryptText, {
      props: { text: 'AB', duration: 100 },
    })
    pump(0)
    wrapper.unmount()
    expect(pending).toHaveLength(0)
  })
})
