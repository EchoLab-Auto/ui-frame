import { describe, it, expect } from 'vitest'
import { OUTSIDE_CLICK_IGNORE_ATTR, isOutsideClickIgnored } from './outsideClick'

describe('isOutsideClickIgnored', () => {
  it('treats null / undefined targets as not ignored', () => {
    expect(isOutsideClickIgnored(null)).toBe(false)
    expect(isOutsideClickIgnored(undefined)).toBe(false)
  })

  it('returns false for an element outside any ignore subtree', () => {
    document.body.innerHTML = '<div id="plain"><span id="inner">x</span></div>'
    expect(isOutsideClickIgnored(document.getElementById('inner'))).toBe(false)
  })

  it('returns true for the marked element itself and its descendants', () => {
    document.body.innerHTML = `
      <div ${OUTSIDE_CLICK_IGNORE_ATTR} id="ball"><button id="btn"><span id="txt">截屏</span></button></div>
      <div id="outside">elsewhere</div>
    `
    expect(isOutsideClickIgnored(document.getElementById('ball'))).toBe(true)
    expect(isOutsideClickIgnored(document.getElementById('btn'))).toBe(true)
    expect(isOutsideClickIgnored(document.getElementById('txt'))).toBe(true)
    expect(isOutsideClickIgnored(document.getElementById('outside'))).toBe(false)
  })

  it('walks up from a text node target', () => {
    document.body.innerHTML = `<div ${OUTSIDE_CLICK_IGNORE_ATTR}><span id="t">文字</span></div>`
    const text = document.getElementById('t')?.firstChild ?? null
    expect(text).not.toBeNull()
    expect(isOutsideClickIgnored(text)).toBe(true)
  })

  it('does not treat the document itself as ignored', () => {
    document.body.innerHTML = `<div ${OUTSIDE_CLICK_IGNORE_ATTR}>x</div>`
    expect(isOutsideClickIgnored(document)).toBe(false)
  })
})
