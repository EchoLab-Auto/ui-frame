#!/usr/bin/env node
/**
 * 新拟态参考渲染器 · 出图与指标脚本
 *
 * 用法：
 *   node scripts/neumorph3d-report.mjs [输出目录]     # 缺省 /tmp/neumorph3d
 *
 * 为什么用 esbuild 打包再 import：`src/analysis/neumorph3d/*` 是 TypeScript，
 * 而**这一层刻意不做成运行时依赖**（不进 bundle、不进 npm 产物）。esbuild 由
 * Vite 自带（`node_modules/vite/node_modules/esbuild`），所以脚本零新增依赖、
 * 也不需要联网。
 *
 * 产物：
 *   - `<out>/*.png`    各面板图（sRGB，与面板像素同尺度）
 *   - stdout           指标表（角部超额、弧线剖面、高光扫掠）
 */

import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const outDir = process.argv[2] ? resolve(process.argv[2]) : '/tmp/neumorph3d'
mkdirSync(outDir, { recursive: true })

// ── 1. 打包分析模块（纯 TS → ESM） ────────────────────────────────────────
const esbuild = join(root, 'node_modules/vite/node_modules/esbuild/bin/esbuild')
const bundlePath = join(outDir, 'bundle.mjs')
execFileSync(
  esbuild,
  [
    join(root, 'src/analysis/neumorph3d/index.ts'),
    '--bundle',
    '--format=esm',
    '--platform=neutral',
    `--outfile=${bundlePath}`,
    '--log-level=warning',
  ],
  { stdio: 'inherit' }
)
const mod = await import(bundlePath)

// ── 2. PNG 编码（zlib + filter 0，够用：这些图只有几 MB 以内的尺寸） ──────
const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0 // filter: none
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(
      raw,
      y * (width * 4 + 1) + 1
    )
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ── 3. 出图 + 指标 ───────────────────────────────────────────────────────
const fmt = (v, digits = 2) => Number(v).toFixed(digits)
const report = mod.buildReport(2)

for (const panel of report.panels) {
  const file = join(outDir, `${panel.id}.png`)
  writeFileSync(file, encodePng(panel.width, panel.height, panel.srgb))
  console.log(`png  ${panel.id.padEnd(18)} ${panel.width}×${panel.height}  → ${file}`)
}

console.log('\n面板指标（角部弧线取轮廓外 6px，33 个采样点）')
console.log('id                  角部超额  峰值角度  左边/对角/上边      与三维真相RMSE')
for (const [id, m] of Object.entries(report.metrics)) {
  console.log(
    `${id.padEnd(19)} ${fmt(m.cornerExcess, 3).padStart(8)} ${fmt(m.peakAngle, 1).padStart(9)}  ` +
      `${fmt(m.atLeftEdge, 1).padStart(5)}/${fmt(m.atDiagonal, 1).padStart(5)}/${fmt(m.atTopEdge, 1).padStart(5)}  ` +
      `${fmt(m.rmseVsTruth, 2).padStart(10)}`
  )
}

// 弧线剖面（最能说明问题的一组数）
console.log('\n弧线剖面（180° = 左边 → 270° = 上边；对角线在正中）')
const SHAPE = mod.CARD
for (const id of ['css-dark', 'truth-hard', 'truth-soft']) {
  const panel = report.panels.find(p => p.id === id)
  const arc = mod.arcProfile(panel, SHAPE, 6, 17)
  console.log(`${id.padEnd(18)} ${arc.map(v => fmt(v, 0).padStart(3)).join(' ')}`)
}

console.log('\n高光扫掠：只改模糊半径（偏移固定 -4,-4）')
console.log('blur   角部超额   对角亮度   直边亮度')
for (const row of mod.sweepHighlight(mod.DARK, [4, 6, 8, 12, 16, 24, 32])) {
  console.log(
    `${String(row.blur).padStart(4)}  ${fmt(row.cornerExcess, 3).padStart(8)}  ` +
      `${fmt(row.diagonal, 1).padStart(8)}  ${fmt(row.edge, 1).padStart(8)}`
  )
}

console.log('\n跨左边缘径向剖面（0 = 轮廓；负=卡片内部，正=外侧）')
for (const id of ['css-dark', 'truth-hard', 'truth-soft', 'truth-dark-raised']) {
  const panel = report.panels.find(p => p.id === id)
  const prof = mod.edgeProfile(panel, -28, 28, 57)
  const peakLum = Math.max(...prof.luminance)
  console.log(
    `${id.padEnd(18)} 峰值位置 ${fmt(prof.peakDistance, 1).padStart(6)}px  峰值 ${fmt(peakLum, 1)}  ` +
      `剖面 ${prof.luminance
        .filter((_, i) => i % 4 === 0)
        .map(v => fmt(v, 0).padStart(3))
        .join(' ')}`
  )
}

const ARC = mod.ARC
console.log(
  `\n截面特征（arc：高度 ${ARC.height}px / 底部圆弧半径 ${ARC.edge}px = h/2，圆弧 90° 与基准面相切，竖直侧面 ${ARC.height - ARC.edge}px）`
)
for (const id of ['truth-hard', 'truth-soft', 'truth-dark-raised']) {
  const panel = report.panels.find(p => p.id === id)
  const prof = mod.edgeProfile(panel, -30, 30, 121)
  const at = target => {
    let best = 0
    for (let i = 0; i < prof.distance.length; i += 1) {
      if (Math.abs(prof.distance[i] - target) < Math.abs(prof.distance[best] - target)) best = i
    }
    return prof.luminance[best]
  }
  const bandDistances = [-1, -2, -3, -4, -5]
  const band = bandDistances.map(at)
  const bandPeak = Math.max(...band)
  console.log(
    `${id.padEnd(18)} 平顶 ${fmt(at(-20), 1)}  圆角带峰值 ${fmt(bandPeak, 1)}@` +
      `${bandDistances[band.indexOf(bandPeak)]}px  侧壁 ${fmt(at(-ARC.edge), 1)}  ` +
      `轮廓 ${fmt(at(0), 1)}  外侧2px ${fmt(at(2), 1)}`
  )
}

console.log('\n柔度指标（沿左边缘中点剖面；落差与梯度越小越柔）')
console.log('panel                平面 平顶 峰值@pos  增益  暗线  落差 最大梯度@pos')
for (const id of ['truth-hard', 'truth-soft', 'truth-dark-raised']) {
  const panel = report.panels.find(p => p.id === id)
  const m = mod.softness(panel)
  console.log(
    `${id.padEnd(19)} ${String(m.plane).padStart(4)} ${String(m.top).padStart(4)} ` +
      `${(fmt(m.peak, 1) + '@' + fmt(m.peakAt, 1)).padStart(9)} ${fmt(m.gain, 1).padStart(5)} ` +
      `${String(m.wall).padStart(5)} ${fmt(m.drop, 1).padStart(5)} ` +
      `${(fmt(m.maxGrad, 1) + '@' + fmt(m.maxGradAt, 1)).padStart(12)}`
  )
}

console.log('\n校验（校准口径）：')
for (const id of ['css-dark', 'truth-soft']) {
  const panel = report.panels.find(p => p.id === id)
  console.log(
    `${id.padEnd(11)} 顶面中心 ${fmt(mod.centerLuminance(panel), 1)}  ` +
      `直边外6px ${fmt(mod.edgeBandLuminance(panel), 1)}`
  )
}
console.log(`\n输出目录：${outDir}`)
