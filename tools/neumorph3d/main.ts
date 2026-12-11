/**
 * 新拟态三维渲染器 · 交互台主程序。
 *
 * 分工：
 * - **Worker** 负责 `render()`（CPU 参考渲染，慢）与 `renderCssCard()`（剪影仿真），
 *   以及需要像素级采样的剖面指标；
 * - **主线程**只做三件事：读控件、画 canvas、画曲线（曲线靠解析式，很便宜，能立刻响应）。
 *
 * ## 调度（这是整个页面唯一有难度的地方）
 *
 * 滑杆拖动会以每秒上百次的频率触发 `input`。这里用三层保护：
 * 1. **只有一条请求在飞**（`inFlight`）：Worker 单线程，多投只会排队、让延迟雪崩；
 * 2. **最新覆盖**（`pending` 只保留最后一次参数）：拖动过程中中间帧没有价值；
 * 3. **拖动时降分辨率**（`draft`）：松手（`change`）或按钮类操作才跑用户选的质量档。
 *
 * 结果按 `id` 丢弃过期帧 —— 否则慢帧晚到会把新帧覆盖掉，画面"倒带"。
 */

import { CARD } from '../../src/analysis/neumorph3d/report'
import {
  heightAt,
  sectionCurvature,
  type HeightProfile,
} from '../../src/analysis/neumorph3d/geometry'
import { drawCurvature, drawProfile, drawSection, sampleSpan } from './plot'
import type { PanelPixels, RenderParams, RenderReply } from './types'

// ── 常量 ───────────────────────────────────────────────────────────────

type Quality = 'draft' | 'normal' | 'fine'

/** 三档预览质量：像素宽度 + 每像素每轴超采样数。 */
const QUALITY: Record<Quality, { width: number; ss: number }> = {
  draft: { width: 150, ss: 1 },
  normal: { width: 220, ss: 1 },
  fine: { width: 320, ss: 2 },
}

/**
 * 默认参数（= 面板现状的柔光档口径）。
 *
 * `profile: 'arc'` + `height 12 / edge 6`：用户上一轮指定的「圆弧半径 = 高度一半」。
 * 想切到推荐方案就点 `clothoid` 并把 `edge` 拉到 12（hint 会提示）。
 */
const DEFAULTS = {
  profile: 'arc' as HeightProfile,
  height: 12,
  edge: 6,
  radius: 20,
  keyFraction: 0.35,
  ambientSide: 0.9,
  aoStrength: 0.35,
  specular: 0.045,
  shininess: 28,
  albedo: '#1c1c1c',
  backdrop: '#1c1c1c',
  azimuth: 225,
  elevation: 38,
  lightSize: 300,
  lightDistance: 620,
}

/** 光照档位预设（与 `src/analysis/neumorph3d/report.ts` 的 GRADE_* 同源取值）。 */
const GRADES = {
  hard: { keyFraction: 0.45, ambientSide: 0.5, aoStrength: 1, specular: 0.05, shininess: 24 },
  soft: { keyFraction: 0.35, ambientSide: 0.9, aoStrength: 0.35, specular: 0.045, shininess: 28 },
}

// ── DOM 取用 ───────────────────────────────────────────────────────────

function node<T extends Element>(id: string): T {
  const found = document.getElementById(id)
  if (!found) throw new Error(`缺少元素 #${id}`)
  return found as unknown as T
}

const ui = {
  profile: node<HTMLSelectElement>('profile'),
  height: node<HTMLInputElement>('height'),
  edge: node<HTMLInputElement>('edge'),
  radius: node<HTMLInputElement>('radius'),
  kf: node<HTMLInputElement>('kf'),
  ambientSide: node<HTMLInputElement>('as'),
  ao: node<HTMLInputElement>('ao'),
  spec: node<HTMLInputElement>('spec'),
  shin: node<HTMLInputElement>('shin'),
  albedo: node<HTMLInputElement>('albedo'),
  backdrop: node<HTMLInputElement>('backdrop'),
  azimuth: node<HTMLInputElement>('az'),
  elevation: node<HTMLInputElement>('el'),
  lightSize: node<HTMLInputElement>('size'),
  lightDistance: node<HTMLInputElement>('dist'),
  quality: node<HTMLSelectElement>('quality'),
  showDiff: node<HTMLInputElement>('show-diff'),
  canvasTruth: node<HTMLCanvasElement>('canvas-truth'),
  canvasCss: node<HTMLCanvasElement>('canvas-css'),
  canvasDiff: node<HTMLCanvasElement>('canvas-diff'),
  figDiff: node<HTMLElement>('fig-diff'),
  status: node<HTMLElement>('status'),
  metrics: node<HTMLTableElement>('metrics'),
  geomHint: node<HTMLElement>('geom-hint'),
  chartSection: node<SVGSVGElement>('chart-section'),
  chartCurve: node<SVGSVGElement>('chart-curve'),
  chartLum: node<SVGSVGElement>('chart-lum'),
}

/** 滑杆旁的数字显示（缺 id 时静默跳过 —— 它只是显示，缺了不该炸掉页面）。 */
const outputs: Record<string, HTMLElement | null> = {
  height: document.getElementById('height-out'),
  edge: document.getElementById('edge-out'),
  radius: document.getElementById('radius-out'),
  kf: document.getElementById('kf-out'),
  ambientSide: document.getElementById('as-out'),
  ao: document.getElementById('ao-out'),
  az: document.getElementById('az-out'),
  el: document.getElementById('el-out'),
  lightSize: document.getElementById('size-out'),
  lightDistance: document.getElementById('dist-out'),
  spec: document.getElementById('spec-out'),
  shin: document.getElementById('shin-out'),
  albedo: document.getElementById('albedo-out'),
  backdrop: document.getElementById('backdrop-out'),
}

// ── 状态 ───────────────────────────────────────────────────────────────

const worker = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' })

let nextId = 0
let lastSentId = 0
let inFlight = false
let pending: RenderParams | null = null
/** 上一次成功渲染用的质量档（拖动结束后要按用户选择重跑一帧）。 */
let settleTimer: number | null = null

// ── 读控件 ─────────────────────────────────────────────────────────────

function currentQuality(): { width: number; ss: number } {
  return QUALITY[(ui.quality.value as Quality) ?? 'normal'] ?? QUALITY.normal
}

/** 读全部控件 → 渲染参数。`width`/`ss` 允许被调用方覆盖（拖动时降档）。 */
function readParams(override?: { width: number; ss: number }): RenderParams {
  const q = override ?? currentQuality()
  return {
    profile: ui.profile.value as HeightProfile,
    height: Number(ui.height.value),
    edge: Number(ui.edge.value),
    radius: Number(ui.radius.value),
    keyFraction: Number(ui.kf.value),
    ambientSide: Number(ui.ambientSide.value),
    aoStrength: Number(ui.ao.value),
    specular: Number(ui.spec.value),
    shininess: Number(ui.shin.value),
    albedo: ui.albedo.value,
    backdrop: ui.backdrop.value,
    azimuth: Number(ui.azimuth.value),
    elevation: Number(ui.elevation.value),
    lightSize: Number(ui.lightSize.value),
    lightDistance: Number(ui.lightDistance.value),
    pixelWidth: q.width,
    supersample: q.ss,
    seed: 7,
  }
}

/** 把数值同步到 `<output>`（滑杆旁边那个数字）。 */
function syncOutputs(): void {
  const set = (key: string, text: string) => {
    const target = outputs[key]
    if (target) target.textContent = text
  }
  set('height', ui.height.value)
  set('edge', ui.edge.value)
  set('radius', ui.radius.value)
  set('kf', Number(ui.kf.value).toFixed(2))
  set('ambientSide', Number(ui.ambientSide.value).toFixed(2))
  set('ao', Number(ui.ao.value).toFixed(2))
  set('az', `${ui.azimuth.value}°`)
  set('el', `${ui.elevation.value}°`)
  set('lightSize', ui.lightSize.value)
  set('lightDistance', ui.lightDistance.value)
  set('spec', Number(ui.spec.value).toFixed(3))
  set('shin', ui.shin.value)
  set('albedo', ui.albedo.value)
  set('backdrop', ui.backdrop.value)
}

// ── 几何提示（把"当前配置意味着什么"直接写在界面上） ─────────────────

function updateGeomHint(): void {
  const profile = ui.profile.value as HeightProfile
  const h = Number(ui.height.value)
  const r = Number(ui.edge.value)
  let text = ''
  if (profile === 'arc') {
    if (h > r) {
      text = `h > r：圆弧扫满 90° 只升到 ${r}px，余下 ${h - r}px 由竖直侧面补齐 —— 侧壁与平顶必然是直角。想要零直角边，把 r 拉到 ${h}。`
    } else if (h === r) {
      text = `h = r：圆弧正好 90° 并到达顶面，没有竖直侧壁、没有直角边。`
    } else {
      text = `h < r：圆弧中途收平（扫角 < 90°），没有侧壁；圆弧半径大于凸起高度。`
    }
  } else if (profile === 'clothoid') {
    const aspect = r / h
    if (aspect >= 1.04) {
      text = `宽高比 ${aspect.toFixed(2)} ≥ 1.04：clothoid 免压缩 —— 曲率连续、全程同号（无拐点）。`
    } else {
      const squeeze = 1.04 / aspect
      text = `宽高比 ${aspect.toFixed(2)} < 1.04：clothoid 自身做不到，需横向压缩 ${squeeze.toFixed(2)}×（曲率放大约 ${(squeeze * squeeze).toFixed(1)}×）。把 r 拉到 ≥ ${Math.ceil(h * 1.04)} 可免压缩。`
    }
  } else if (profile === 'speed') {
    text = '五次曲线：两端曲率连续，但中段二阶导变号（有拐点）—— 有一段是下凹的，观感像"被吸上去"。'
  } else if (profile === 'fillet') {
    text = '顶部倒圆 + 侧壁落地：这是机加工倒角，不是新拟态（圆角长错了地方）。'
  } else {
    text = '整体隆起、没有平顶：适合完全圆润的软按钮，不适合卡片。'
  }
  ui.geomHint.textContent = text
}

// ── 曲线（主线程，解析式） ─────────────────────────────────────────────

function redrawCharts(): void {
  const model = {
    shape: { ...CARD, radius: Number(ui.radius.value) },
    profile: ui.profile.value as HeightProfile,
    height: Number(ui.height.value),
    edge: Number(ui.edge.value),
  }
  const left = -CARD.width / 2
  const span = sampleSpan(model.edge)
  drawSection(ui.chartSection, span, d => heightAt(model, left + d, 0))
  drawCurvature(ui.chartCurve, span, d => sectionCurvature(model, d))
}

// ── canvas ─────────────────────────────────────────────────────────────

function paint(canvas: HTMLCanvasElement, panel: PanelPixels): void {
  canvas.width = panel.width
  canvas.height = panel.height
  const context = canvas.getContext('2d')
  if (!context) return
  // 拷贝一份：跨线程传来的 `Uint8ClampedArray` 的 buffer 类型是 `ArrayBufferLike`，
  // 而 `ImageData` 的构造签名要求 `ArrayBuffer`（TS 5.7 起严格区分）
  context.putImageData(
    new ImageData(new Uint8ClampedArray(panel.srgb), panel.width, panel.height),
    0,
    0
  )
}

/**
 * 误差图：真值与 CSS 的亮度差 → 热图（黑底、越红差越大）。
 *
 * 为什么不用 signed 差（红/蓝双向）：这里要看的是"**哪里不一样**"，
 * 而不是"哪边更亮"。单向强度图更容易读出两张图的轮廓差异。
 */
function paintDiff(canvas: HTMLCanvasElement, truth: PanelPixels, css: PanelPixels): void {
  const width = Math.min(truth.width, css.width)
  const height = Math.min(truth.height, css.height)
  const out = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i += 1) {
    const at = i * 4
    const la = 0.2126 * truth.srgb[at] + 0.7152 * truth.srgb[at + 1] + 0.0722 * truth.srgb[at + 2]
    const lb = 0.2126 * css.srgb[at] + 0.7152 * css.srgb[at + 1] + 0.0722 * css.srgb[at + 2]
    const t = Math.min(1, Math.abs(la - lb) / 10)
    out[at] = 22 + 233 * t
    out[at + 1] = 24 + 40 * (1 - Math.abs(t - 0.5) * 2)
    out[at + 2] = 24 + 30 * (1 - t)
    out[at + 3] = 255
  }
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return
  context.putImageData(new ImageData(out, width, height), 0, 0)
}

// ── 指标表 ─────────────────────────────────────────────────────────────

function fillMetrics(reply: RenderReply, params: RenderParams): void {
  const t = reply.truthMetrics
  const c = reply.cssMetrics
  const rows: { name: string; truth: string; css: string; note: string }[] = [
    {
      name: '平顶亮度',
      truth: t.top.toFixed(0),
      css: c.top.toFixed(0),
      note: '反照率；两者应相同（标定看守）',
    },
    {
      name: '远处平面',
      truth: t.plane.toFixed(0),
      css: c.plane.toFixed(0),
      note: '应接近背板色；差值是平面上那点高光（把高光强度拨 0 应归零）',
    },
    {
      name: '亮带增益',
      truth: t.gain.toFixed(1),
      css: c.gain.toFixed(1),
      note: '峰值 − 平顶；>0 才读得出"鼓起来"',
    },
    {
      name: '暗部落差',
      truth: t.drop.toFixed(1),
      css: c.drop.toFixed(1),
      note: '平顶 − 最暗；越大越"硬"',
    },
    {
      name: '最大梯度',
      truth: t.maxGrad.toFixed(1),
      css: c.maxGrad.toFixed(1),
      note: '级/px；越小越柔',
    },
    {
      name: '亮带位置',
      truth: `${t.peakAt > 0 ? '+' : ''}${t.peakAt.toFixed(1)}px`,
      css: `${c.peakAt > 0 ? '+' : ''}${c.peakAt.toFixed(1)}px`,
      note: '正 = 轮廓内侧、负 = 外侧；CSS 天生在外侧',
    },
  ]
  const tbody = ui.metrics.querySelector('tbody')
  if (!tbody) return
  tbody.replaceChildren()
  for (const row of rows) {
    const tr = document.createElement('tr')
    for (const [text, cls] of [
      [row.name, 'name'],
      [row.truth, 'truth'],
      [row.css, 'css'],
      [row.note, 'note'],
    ] as const) {
      const td = document.createElement('td')
      td.textContent = text
      td.className = cls
      tr.append(td)
    }
    tbody.append(tr)
  }
  const rmseRow = document.createElement('tr')
  const cells: [string, string][] = [
    ['与真值 RMSE', 'name'],
    ['—', 'truth'],
    [reply.rmse.toFixed(2), 'css'],
    [`CSS 偏离参考真相 ${reply.rmse.toFixed(1)} 级（亮度）`, 'note'],
  ]
  for (const [text, cls] of cells) {
    const td = document.createElement('td')
    td.textContent = text
    td.className = cls
    rmseRow.append(td)
  }
  tbody.append(rmseRow)

  ui.status.textContent =
    `${reply.truth.width}×${reply.truth.height}px · ${reply.elapsedMs.toFixed(0)}ms · ` +
    `曲率峰值 ${curvaturePeak(params).toFixed(3)} · ` +
    `平面 ${t.plane.toFixed(0)} / 平顶 ${t.top.toFixed(0)} · ` +
    `CSS 偏离真值 ${reply.rmse.toFixed(1)} 级`
}

/** 曲率峰值（主线程能直接算，不必等 Worker）。 */
function curvaturePeak(params: RenderParams): number {
  const model = {
    shape: { ...CARD, radius: params.radius },
    profile: params.profile,
    height: params.height,
    edge: params.edge,
  }
  let peak = 0
  const steps = 200
  for (let i = 0; i <= steps; i += 1) {
    peak = Math.max(peak, sectionCurvature(model, (params.edge * i) / steps))
  }
  return peak
}

// ── 调度 ───────────────────────────────────────────────────────────────

function send(params: RenderParams): void {
  const id = ++nextId
  lastSentId = id
  inFlight = true
  worker.postMessage({ id, params })
}

/** 请求一帧：忙时只记下最新参数，等手上这帧回来再发。 */
function request(params: RenderParams): void {
  pending = params
  if (inFlight) return
  const next = pending
  pending = null
  send(next)
}

/** 拖动中：草稿档（快），只画 canvas 与剖面，不动几何提示。 */
function onInput(): void {
  syncOutputs()
  updateGeomHint()
  redrawCharts()
  // 拖动中一律草稿档：这一帧只用于"跟手"，精度留给松手后的 settle 帧
  request(readParams({ width: QUALITY.draft.width, ss: 1 }))
  scheduleSettle()
}

/** 松手/点按钮后按用户选择的质量档再跑一帧（草稿帧只是临时替身）。 */
function scheduleSettle(): void {
  if (settleTimer !== null) window.clearTimeout(settleTimer)
  settleTimer = window.setTimeout(() => {
    settleTimer = null
    request(readParams())
  }, 260)
}

worker.onmessage = (event: MessageEvent<RenderReply | { id: number; message: string }>) => {
  inFlight = false
  const data = event.data
  if ('message' in data) {
    ui.status.textContent = `渲染失败：${data.message}`
    if (pending) {
      const next = pending
      pending = null
      send(next)
    }
    return
  }
  // 过期帧（期间参数又变了）直接丢：否则慢帧晚到会把新画面覆盖掉
  if (data.id !== lastSentId) {
    if (pending) {
      const next = pending
      pending = null
      send(next)
    }
    return
  }
  paint(ui.canvasTruth, data.truth)
  paint(ui.canvasCss, data.css)
  paintDiff(ui.canvasDiff, data.truth, data.css)
  drawProfile(ui.chartLum, data.profileDistances, data.truthProfile, data.cssProfile)
  fillMetrics(data, readParams())
  if (pending) {
    const next = pending
    pending = null
    send(next)
  }
}

worker.onerror = event => {
  inFlight = false
  ui.status.textContent = `Worker 出错：${event.message}`
}

// ── 交互绑定 ───────────────────────────────────────────────────────────

const sliders = [
  ui.height,
  ui.edge,
  ui.radius,
  ui.kf,
  ui.ambientSide,
  ui.ao,
  ui.spec,
  ui.shin,
  ui.azimuth,
  ui.elevation,
  ui.lightSize,
  ui.lightDistance,
]
for (const input of sliders) {
  input.addEventListener('input', onInput)
  // 键盘操作/点击轨道也会触发 change；它代表"这次调整结束"
  input.addEventListener('change', () => scheduleSettle())
}
for (const input of [ui.albedo, ui.backdrop]) {
  input.addEventListener('input', onInput)
  input.addEventListener('change', () => scheduleSettle())
}
ui.profile.addEventListener('change', () => {
  onInput()
  scheduleSettle()
})
ui.quality.addEventListener('change', () => request(readParams()))
ui.showDiff.addEventListener('change', () => {
  ui.figDiff.style.display = ui.showDiff.checked ? '' : 'none'
  if (ui.showDiff.checked) request(readParams())
})

/** 档位按钮：把三个滑杆设成预设值，并同步"选中"外观。 */
function applyGrade(name: keyof typeof GRADES): void {
  const grade = GRADES[name]
  ui.kf.value = String(grade.keyFraction)
  ui.ambientSide.value = String(grade.ambientSide)
  ui.ao.value = String(grade.aoStrength)
  ui.spec.value = String(grade.specular)
  ui.shin.value = String(grade.shininess)
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-grade]')) {
    button.classList.toggle('on', button.dataset.grade === name)
  }
  syncOutputs()
  request(readParams())
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-grade]')) {
  button.addEventListener('click', () => applyGrade(button.dataset.grade as keyof typeof GRADES))
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-az]')) {
  button.addEventListener('click', () => {
    ui.azimuth.value = button.dataset.az ?? '225'
    syncOutputs()
    request(readParams())
  })
}

/** 重置：逐项写回默认值（不能靠 form.reset —— 页面里没有 form）。 */
function reset(): void {
  ui.profile.value = DEFAULTS.profile
  ui.height.value = String(DEFAULTS.height)
  ui.edge.value = String(DEFAULTS.edge)
  ui.radius.value = String(DEFAULTS.radius)
  ui.kf.value = String(DEFAULTS.keyFraction)
  ui.ambientSide.value = String(DEFAULTS.ambientSide)
  ui.ao.value = String(DEFAULTS.aoStrength)
  ui.spec.value = String(DEFAULTS.specular)
  ui.shin.value = String(DEFAULTS.shininess)
  ui.albedo.value = DEFAULTS.albedo
  ui.backdrop.value = DEFAULTS.backdrop
  ui.azimuth.value = String(DEFAULTS.azimuth)
  ui.elevation.value = String(DEFAULTS.elevation)
  ui.lightSize.value = String(DEFAULTS.lightSize)
  ui.lightDistance.value = String(DEFAULTS.lightDistance)
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-grade]')) {
    button.classList.toggle('on', button.dataset.grade === 'soft')
  }
  syncOutputs()
  updateGeomHint()
  redrawCharts()
  request(readParams())
}

node<HTMLButtonElement>('btn-reset').addEventListener('click', reset)

node<HTMLButtonElement>('btn-copy').addEventListener('click', async () => {
  const params = readParams()
  const text = JSON.stringify(params, null, 2)
  try {
    await navigator.clipboard.writeText(text)
    ui.status.textContent = '参数已复制到剪贴板'
  } catch {
    // file:// 或未授权时 clipboard 会拒绝 —— 退回到选中文本，让用户自己复制
    ui.status.textContent = `复制失败，参数如下：${text.replace(/\s+/g, ' ')}`
  }
})

/**
 * 导出 PNG：把三块画布横向拼成一张（真值 | CSS | 误差）。
 *
 * 为什么拼接而不是各自下载：这三张图必须**同尺度并排**才有意义，
 * 分开下载再手动对齐是给自己找麻烦。
 */
node<HTMLButtonElement>('btn-save').addEventListener('click', () => {
  const panels = [ui.canvasTruth, ui.canvasCss]
  if (ui.showDiff.checked) panels.push(ui.canvasDiff)
  const gap = 12
  const width = panels.reduce((sum, c) => sum + c.width, 0) + gap * (panels.length - 1)
  const height = Math.max(...panels.map(c => c.height))
  const out = document.createElement('canvas')
  out.width = width
  out.height = height
  const context = out.getContext('2d')
  if (!context) return
  context.fillStyle = '#0d0d0d'
  context.fillRect(0, 0, width, height)
  let x = 0
  for (const panel of panels) {
    context.drawImage(panel, x, 0)
    x += panel.width + gap
  }
  const link = document.createElement('a')
  link.download = `neumorph3d-${ui.profile.value}-h${ui.height.value}-r${ui.edge.value}.png`
  link.href = out.toDataURL('image/png')
  link.click()
  ui.status.textContent = `已导出 ${width}×${height}px`
})

// ── 启动 ───────────────────────────────────────────────────────────────

syncOutputs()
updateGeomHint()
redrawCharts()
ui.figDiff.style.display = ui.showDiff.checked ? '' : 'none'
request(readParams())
