// 参考 _crisjav 的三卡转场：https://xhslink.com/o/suYiHl0kfC
// 以原片的设计像素排版。每个状态只栅格化一次，动画帧不做文字测量。
export const cards = [
  { x: 110, y: 104, w: 448, h: 512, delay: 0, hue: 24, spread: -126 },
  { x: 584, y: 104, w: 582, h: 392, delay: 230, hue: 350, spread: 38 },
  { x: 584, y: 520, w: 582, h: 96, delay: 920, hue: 200, spread: 60 },
]

export function drawCard(index: number, done: boolean) {
  const { w, h } = cards[index]
  const canvas = document.createElement('canvas')
  canvas.width = w * 2
  canvas.height = h * 2
  const ctx = canvas.getContext('2d')!
  ctx.scale(2, 2)
  const white = '#fafafa'
  const gray = '#a3a3a3'
  const green = '#50d877'
  function box(x: number, y: number, width: number, height: number, r: number, color: string) {
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, r)
    ctx.fillStyle = color
    ctx.fill()
  }
  function text(
    label: string,
    x: number,
    y: number,
    color = white,
    align: CanvasTextAlign = 'left',
    size = 21
  ) {
    ctx.font = `${size}px "Termsyn 6x11", monospace`
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    ctx.fillText(label, x, y)
  }
  function metric(value: string, unit: string, y: number) {
    const offset = (w - value.length * 30 - unit.length * 11 - 10) / 2
    text(value, offset, y, white, 'left', 55)
    text(unit, offset + value.length * 30 + 10, y + 10, gray)
  }
  function rows(items: string[][], top: number) {
    box(24, top, w - 48, items.length * 62, 16, '#262626')
    items.forEach(([label, value], i) => {
      const y = top + i * 62
      if (i) box(24, y, w - 48, 1, 0, '#363636')
      text(label, 48, y + 31, gray)
      text(value, w - 48, y + 31, white, 'right')
    })
  }
  function button(label: string, width = w - 60) {
    const x = w - 30 - width
    const y = h - (index === 2 ? 78 : 94)
    box(x, y, width, 64, 32, done ? '#383838' : white)
    text(label, x + width / 2, y + 32, done ? white : '#121212', 'center', 22)
  }

  box(0, 0, w, h, 32, '#191919')
  if (index === 0) {
    if (done) {
      // 和条码一样保留方形像素之间的细缝。
      for (let y = -5; y <= 5; y++) {
        for (let x = -5; x <= 5; x++) {
          const tick = Math.abs(y - (2 - Math.abs(x + 1))) < 1.1 && Math.abs(x) <= 3
          if (x * x + y * y < 30 && !tick) box(222 + x * 5, 60 + y * 5, 4, 4, 0, green)
        }
      }
      text('Boarding pass · Ana Ribeiro', 224, 117, gray, 'center')
      metric('08:05', 'boarding', 159)
      box(24, 204, 400, 184, 16, '#262626')
      ;[
        ['Gate', 'B12'],
        ['Seat', '14A'],
        ['Group', '3'],
      ].forEach(([key, value], i) => {
        const align = (['left', 'center', 'right'] as const)[i]
        text(key, 44 + i * 180, 233, gray, align)
        text(value, 44 + i * 180, 262, white, align, 23)
      })
      for (let j = 0; j < 12; j++) {
        for (let i = 0; i < 72; i++) {
          const edge = i < 8 || i > 63
          if (
            edge
              ? '1111010010100111'[i < 8 ? i : i - 56] === '1'
              : Math.sin(i * 71 + Math.floor(j / 3) * 93 + i * i) > -0.08
          ) {
            box(44 + i * 5, 301 + j * 5, 4.3, 4.3, 0, white)
          }
        }
      }
    } else {
      ctx.fillStyle = white
      ctx.fill(
        new Path2D(
          'M220 62V45Q224 34 228 45V62L250 77V83L228 76V88L234 93V96L224 93L214 96V93L220 88V76L198 83V77Z'
        )
      )
      text('TP 209 · Lisbon to New York', 224, 123, gray, 'center')
      metric('08:40', 'departure', 163)
      rows(
        [
          ['Passenger', 'Ana Ribeiro'],
          ['Seat', '14A · Window'],
          ['Bags', '1 cabin · 1 checked'],
        ],
        206
      )
    }
    button(done ? 'Add to Wallet' : 'Confirm check-in')
  } else if (index === 1) {
    if (done) box(30, 36, 9, 9, 1, green)
    text(done ? 'Live in production' : 'Deploy to production', done ? 52 : 30, 40)
    text('acme-web', w - 30, 40, gray, 'right')
    metric('2.5.0', done ? 'is live' : '12 commits', 103)
    rows(
      done
        ? [
            ['Users on 2.5.0', '100%'],
            ['Rollback', '2.4.3, one click'],
          ]
        : [
            ['Changes', '12 commits from main'],
            ['Checks', '8 of 8 passed'],
          ],
      150
    )
    button(done ? 'Open site' : 'Deploy 2.5.0')
  } else {
    // 本地绘制头像，不依赖外部图片或视频。
    for (let i = 0; i < 4; i++) {
      const x = 53 + i * 25
      const skin = ['#dbab89', '#b36e4c', '#ffd9ae', '#f0b59a'][i]
      ctx.save()
      box(x - 30, 18, 60, 60, 30, '#191919')
      box(x - 27, 21, 54, 54, 27, ['#8d8077', '#dfb88b', '#738593', '#ccafa5'][i])
      ctx.clip()
      box(x - 19, 24, 38, 50, 18, '#241d1c')
      box(x - 24, 60, 48, 32, 16, ['#93adb6', '#45332f', '#ddd3be', '#443438'][i])
      box(x - 5, 50, 10, 15, 5, skin)
      box(x - 12, 32, 24, 27, 12, skin)
      box(x - 6, 43, 2, 2, 1, '#26201e')
      box(x + 4, 43, 2, 2, 1, '#26201e')
      box(x - 3, 51, 6, 1.5, 1, '#a45d51')
      ctx.restore()
    }
    text(done ? "You're in" : 'Design review', 173, 34)
    text(done ? 'Added to your calendar' : 'Today · 14:00 – 14:30', 173, 63, gray, 'left', 18)
    button(done ? 'Leave' : 'Join', 106)
  }
  return canvas
}
