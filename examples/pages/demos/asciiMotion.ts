import { cards, drawCard } from './motionCards'

export const duration = 2920
const clamp = (value: number) => Math.max(0, Math.min(1, value))

// 一个格子 6×6，预先把字形转成亮度模板，避免每帧调用上万次 fillText。
function glyphMasks() {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 6
  const ctx = tile.getContext('2d', { willReadFrequently: true })!
  ctx.font = 'bold 7px monospace'
  ctx.textAlign = 'center'
  return Array.from('.:+x*=#%@', char => {
    ctx.clearRect(0, 0, 6, 6)
    ctx.fillText(char, 3, 5)
    const data = ctx.getImageData(0, 0, 6, 6).data
    return Float32Array.from({ length: 36 }, (_, i) => data[i * 4 + 3] / 255)
  })
}

function createWave(index: number, masks: Float32Array[]) {
  const { w, h, hue, spread, delay } = cards[index]
  const before = drawCard(index, false)
  const after = drawCard(index, true)
  const layer = document.createElement('canvas')
  const pad = 12
  const cols = Math.ceil((w + pad * 2) / 6)
  const rows = Math.ceil((h + pad * 2) / 6)
  layer.width = cols * 6
  layer.height = rows * 6
  const ink = layer.getContext('2d')!
  const image = ink.createImageData(layer.width, layer.height)
  const pixels = image.data
  const trail = index === 2 ? 470 : 760

  // 先从按钮处向上扩散，靠两侧和圆角的格子滞后，最后留下一圈余辉。
  const cells = Array.from({ length: cols * rows }, (_, i) => {
    const x = i % cols
    const y = Math.floor(i / cols)
    const u = (x + 0.5) / cols
    const v = (y + 0.5) / rows
    const dx = Math.max(0, Math.abs(x * 6 + 3 - pad - w / 2) - w / 2 + 32)
    const dy = Math.max(0, Math.abs(y * 6 + 3 - pad - h / 2) - h / 2 + 32)
    const distance = Math.hypot(dx, dy) - 32
    const edge = clamp(1 + distance / 38) ** 2
    const phase = 18 * Math.sin(u * 9 + v * 3) + 12 * Math.cos(v * 11 - u * 6)
    const peak =
      index === 2 ? 130 + (1 - u) * 480 : 385 + (1 - v) * 505 + edge * 110 + (2 * u - 1) ** 4 * 80
    const tone = hue + u * spread + 18 * v + phase * 0.45
    const channel = (shift: number) => clamp(Math.abs(((tone + shift + 720) % 360) / 60 - 3) - 1)
    return {
      offset: (y * 6 * layer.width + x * 6) * 4,
      peak: peak + phase,
      tail: trail + edge * 390,
      opacity: clamp(1 - distance / pad),
      seed: Math.imul(i + 1, 2654435761) >>> 16,
      r: channel(0),
      g: channel(240),
      b: channel(120),
    }
  })

  return (ctx: CanvasRenderingContext2D, time: number) => {
    const t = time - delay
    const change = index === 2 ? 320 : 625
    const progress = clamp((t - change + 240) / 480)
    const dip = Math.sin(progress * Math.PI)
    ctx.save()
    ctx.translate(w / 2, h / 2 + 14 * dip)
    ctx.scale(1 - dip * 0.028, 1 - dip * 0.028)
    ctx.translate(-w / 2, -h / 2)
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(0, 0, w, h, 32)
    ctx.clip()
    ctx.fillStyle = '#191919'
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = 1 - clamp((t - change + 390) / 390) ** 2
    if (ctx.globalAlpha > 0) ctx.drawImage(before, 0, 0, w, h)
    ctx.globalAlpha = clamp((t - change) / 430)
    if (ctx.globalAlpha > 0) ctx.drawImage(after, 0, 0, w, h)
    ctx.restore()

    if (t > 0 && t < (index === 2 ? 1490 : 2280)) {
      pixels.fill(0)
      const tick = Math.floor(t / 48)
      for (const cell of cells) {
        const age = t - cell.peak
        const strength =
          cell.opacity * (age < 0 ? clamp(1 + age / 265) ** 2 : clamp(1 - age / cell.tail) ** 4)
        if (strength < 0.003) continue
        const noise = Math.imul(cell.seed ^ tick, 1597334677) >>> 16
        const glyph = masks[Math.min(masks.length - 1, Math.floor(strength * 5 + (noise % 5)))]
        const alpha = Math.min(1, strength * 1.65) * 255
        const light = 0.7 + (noise % 41) * 0.01
        for (let row = 0; row < 6; row++) {
          let p = cell.offset + row * layer.width * 4
          for (let col = 0; col < 6; col++) {
            const mark = glyph[row * 6 + col]
            const base = 13 + mark * 124
            const color = (26 + mark * 217) * light
            pixels[p++] = base + color * cell.r
            pixels[p++] = base + color * cell.g
            pixels[p++] = base + color * cell.b
            pixels[p++] = alpha
          }
        }
      }
      ink.putImageData(image, 0, 0)
      ctx.drawImage(layer, -pad, -pad)
    }
    ctx.restore()
  }
}

export function createMotion(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  const masks = glyphMasks()
  const waves = cards.map((_, i) => createWave(i, masks))
  return (time: number, narrow: boolean) => {
    const width = narrow ? 640 : 1276
    const height = narrow ? 1240 : 720
    if (canvas.width !== width * 2) {
      canvas.width = width * 2
      canvas.height = height * 2
    }
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.fillStyle = '#0b0b0b'
    ctx.fillRect(0, 0, width, height)
    waves.forEach((paint, i) => {
      const card = cards[i]
      ctx.save()
      if (narrow) {
        ctx.translate(29, [28, 716, 1132][i])
        ctx.scale(582 / card.w, 582 / card.w)
      } else ctx.translate(card.x, card.y)
      paint(ctx, time)
      ctx.restore()
    })
  }
}
