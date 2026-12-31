<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'

// 部分浏览器只暴露带前缀的语音识别接口。
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: (event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void
  onerror: (event: { error: string }) => void
  onend: () => void
  start(): void
  abort(): void
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition
  webkitSpeechRecognition?: new () => Recognition
}
const panels = ref<HTMLCanvasElement[]>([])
const mode = ref<'demo' | 'waiting' | 'live' | 'idle'>('idle')
const message = ref('')
const words = ref<string[]>([])
const sample = '把声音 变成 文字， 就像 一颗颗 星星 从 夜色 里 升起， 最后 落在 纸上。'.split(' ')
const cues = [520, 910, 1310, 1610, 2020, 2360, 2630, 2840, 3070, 3300, 3600, 3970, 4310]
let timer = 0
let frame = 0
let session = 0
let stream: MediaStream | undefined
let audio: AudioContext | undefined
let analyser: AnalyserNode | undefined
let recognition: Recognition | undefined

const samples = new Float32Array(1024)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let level = 0
let previous = 0
let center = 256
const font = '500 19px sans-serif'
const symbols = '01%&#+*{}?@;=><'
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const bell = (x: number) => Math.exp(-x * x)

// 首组字符约在 1.05s 落位，1.90s 稳定。两版共用字位和时钟。
const landing = 500
const resolved = 1350
const ink = document.createElement('canvas').getContext('2d')!
ink.font = font
function makeGlyph(char: string, start: number) {
  const seed = Math.floor(Math.random() * 10000)
  const points = Array.from({ length: 9 }, (_, i) => ({
    offset: (Math.random() - 0.5) * 98,
    drift: (Math.random() - 0.5) * 52,
    delay: i * 19,
    duration: 430 + Math.random() * 120,
    size: 0.62 + Math.random() * 0.56,
    phase: Math.random() * 6.28,
    from: 0,
    top: 0,
  }))
  return { char, start, seed, points, width: ink.measureText(char).width }
}
const glyphs: ReturnType<typeof makeGlyph>[] = []
function syncText(text: string, now: number) {
  const chars = Array.from(text)
  let i = 0
  while (i < chars.length && glyphs[i]?.char === chars[i]) i++
  glyphs.length = i
  const first = i
  for (; i < chars.length; i++)
    glyphs.push(makeGlyph(chars[i], now + Math.min(190, (i - first) * 22)))
}
function heightAt(x: number, t: number) {
  const u = x - center
  return (
    level *
    (64 * bell(u / 76) + 26 * bell(u / 146) + 15 * bell((u - 80 * Math.sin(t * 5)) / 42)) *
    (1 + 0.055 * Math.sin(x * 0.083 + t * 9))
  )
}
function paint(node: HTMLCanvasElement, now: number) {
  const ctx = node.getContext('2d')!
  const dots = node.dataset.variant === 'B'
  const t = now / 1000
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.clearRect(0, 0, 512, 156)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.font = 'bold 8px monospace'
  function particle(x: number, y: number, size: number, seed: number) {
    if (dots) {
      ctx.beginPath()
      ctx.arc(x, y, size * 2.15, 0, Math.PI * 2)
      ctx.fill()
    } else {
      const tick = Math.floor((now + (seed % 173)) / (90 + (seed % 80)))
      ctx.fillText(symbols[(seed + tick * 7) % symbols.length], x, y + 2.6 * size, 6 * size)
    }
  }
  // 底层保持密度，越靠近波峰越松散。每个粒子的相位固定，避免逐帧跳点。
  const step = dots ? 6 : 5
  for (let x = 14; x < 502; x += step) {
    const h = heightAt(x, t)
    for (let j = 0; j * step < h; j++) {
      const seed = (x * 37 + j * 103 + x * j * 17) % 8191
      const edge = (j * step) / h
      const phase = seed + t * (2 + (seed % 5))
      const sway = 0.4 + edge * edge * 2.4
      ctx.globalAlpha =
        clamp(h / 22) * clamp((h - j * step) / step) * (0.78 + 0.22 * Math.sin(phase))
      particle(
        x + sway * Math.sin(phase),
        154 - j * step + sway * Math.cos(phase * 0.83),
        0.93 + 0.17 * Math.cos(seed + t * 3),
        seed
      )
    }
  }
  // 离群粒子只在峰顶附近浮动，不随每个字一起被吸走。
  if (!reduced.matches && level > 0) {
    for (let i = 0; i < 32; i++) {
      const phase = t * (0.8 + (i % 7) * 0.11) + i * 2.39
      const u = phase % 1
      const x = center + Math.sin(i * 73) * 112 + 13 * Math.sin(phase * 3)
      const y = 154 - heightAt(x, t) + 5 - u * (18 + (i % 5) * 8) * level
      if (y < 63) continue
      ctx.globalAlpha = clamp(level * 2) * Math.sin(Math.PI * u) * (0.28 + (i % 4) * 0.14)
      particle(x, y, 0.58 + 0.35 * (1 - u), i * 83)
    }
  }
  ctx.textAlign = 'left'
  const lines = [[] as typeof glyphs]
  let width = 0
  for (const g of glyphs) {
    if (width + g.width > 415) {
      lines.push([])
      width = 0
    }
    lines[lines.length - 1].push(g)
    width += g.width
  }
  lines.slice(-2).forEach((line, row) => {
    let x = 19
    const y = 31 + row * 28
    for (const g of line) {
      const age = reduced.matches ? resolved : now - g.start
      if (age >= 0 && age < 800 && g.char.trim()) {
        ctx.textAlign = 'center'
        ctx.font = 'bold 10px monospace'
        g.points.forEach((pt, i) => {
          const u = clamp((age - pt.delay) / pt.duration)
          if (u === 0 || u === 1) return
          // 到发射时才取波峰坐标；之后即便波形改变也不牵动飞行轨迹。
          if (!pt.from) {
            pt.from = center + pt.offset
            pt.top = 158 - heightAt(pt.from, t)
          }
          const arc = Math.sin(Math.PI * u)
          const k = u * u * (3 - 2 * u)
          const tx = x + g.width * (0.5 + 0.35 * Math.sin(pt.phase))
          const px =
            pt.from + (tx - pt.from) * k + arc * (pt.drift + 5 * Math.sin(pt.phase + u * 8))
          const py = pt.top + (y - 8 - pt.top) * (1 - (1 - u) ** 2) + arc * (pt.drift * 0.35 - 5)
          ctx.globalAlpha = clamp(u * 6) * clamp((1 - u) * 4) * (0.62 + (i % 3) * 0.15)
          particle(px, py, pt.size * (1 - 0.32 * u), g.seed + i * 79)
        })
        ctx.textAlign = 'left'
      }
      // 先在最终字宽内快速跳码，逐渐减速、变暗，最后交叉淡入真字。
      const elapsed = age - landing
      const reveal = clamp((age - resolved + 100) / 100)
      if (elapsed >= 0 && reveal < 1 && g.char.trim()) {
        const tick = Math.floor(15 * Math.log1p(elapsed / 550) + (g.seed % 7) * 0.13)
        const index = (g.seed + tick * 7) % symbols.length
        const code = symbols[index] + symbols[(index * 3 + tick + 1) % symbols.length]
        ctx.font = 'bold 16px monospace'
        ctx.globalAlpha = clamp(elapsed / 100) * (1 - reveal) * (1 - 0.36 * clamp(elapsed / 720))
        ctx.fillText(code, x, y - 1, g.width)
      }
      if (reveal > 0) {
        ctx.font = font
        ctx.globalAlpha = 0.91 * reveal
        ctx.fillText(g.char, x, y)
      }
      x += g.width
    }
  })
  ctx.globalAlpha = 1
  if (!glyphs.length) {
    ctx.font = font
    ctx.fillStyle = '#777'
    ctx.fillText('说点什么…', 19, 31)
  }
}
function draw(now: number) {
  frame = requestAnimationFrame(draw)
  const text = words.value.join('')
  const live = mode.value === 'live' || mode.value === 'demo'
  if (
    !live &&
    level === 0 &&
    previous &&
    glyphs.map(g => g.char).join('') === text &&
    now - (glyphs.at(-1)?.start ?? 0) > resolved
  )
    return
  const t = now / 1000
  let volume = mode.value === 'demo' ? 0.69 + 0.18 * Math.sin(t * 8) + 0.13 * Math.cos(t * 15) : 0
  if (analyser) {
    analyser.getFloatTimeDomainData(samples)
    volume = clamp(Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length) * 12)
  }
  level += (volume - level) * (1 - Math.exp(-(now - previous) / 65))
  previous = now
  if (level < 0.004) level = 0
  center = 256 + 24 * Math.sin(t * 3) + 10 * Math.cos(t * 7)
  syncText(text, now)
  for (const node of panels.value) paint(node, now)
}
function stop(status = '已停止') {
  session++
  clearTimeout(timer)
  stream?.getTracks().forEach(track => track.stop())
  stream = undefined
  analyser = undefined
  void audio?.close()
  audio = undefined
  recognition?.abort()
  recognition = undefined
  mode.value = 'idle'
  message.value = status
}
function clearText() {
  stop('已清空')
  words.value = []
}
function demo() {
  stop('模拟演示')
  mode.value = 'demo'
  words.value = []
  const start = performance.now()
  function next() {
    const elapsed = performance.now() - start
    if (elapsed >= 6450) {
      demo()
      return
    }
    const count = cues.filter(v => v <= elapsed).length
    words.value = sample.slice(0, count)
    timer = window.setTimeout(next, (cues[count] ?? 6450) - elapsed)
  }
  next()
}
async function listen() {
  stop('等待麦克风授权')
  const id = session
  const browser = window as SpeechWindow
  const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition
  if (!navigator.mediaDevices?.getUserMedia || !Speech) {
    message.value = '实时识别需要支持语音识别的浏览器和 HTTPS 或 localhost'
    return
  }
  mode.value = 'waiting'
  try {
    const input = await navigator.mediaDevices.getUserMedia({ audio: true })
    if (id !== session) {
      input.getTracks().forEach(track => track.stop())
      return
    }
    stream = input
    audio = new AudioContext()
    analyser = audio.createAnalyser()
    analyser.fftSize = samples.length
    audio.createMediaStreamSource(input).connect(analyser)
    const speech = new Speech()
    recognition = speech
    speech.lang = 'zh-CN'
    speech.continuous = true
    speech.interimResults = true
    const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' })
    speech.onresult = event => {
      if (id !== session) return
      // 中间结果会修正前面的字，按完整结果更新，保留相同词的节点。
      const text = Array.from(event.results, r => r[0].transcript).join('')
      words.value = Array.from(segmenter.segment(text), s => s.segment)
    }
    speech.onerror = event => {
      if (id === session) stop(`语音识别失败：${event.error}`)
    }
    speech.onend = () => {
      if (id === session) stop()
    }
    speech.start()
    words.value = []
    mode.value = 'live'
    message.value = '正在听，请说普通话'
  } catch {
    if (id === session) stop('无法启动语音输入，请检查麦克风权限和浏览器支持')
  }
}
onMounted(() => {
  demo()
  frame = requestAnimationFrame(draw)
})
onBeforeUnmount(() => {
  stop()
  cancelAnimationFrame(frame)
})
</script>

<template>
  <section class="voice">
    <div class="stage">
      <article v-for="variant in ['A', 'B']" :key="variant">
        <h2>{{ variant }}</h2>
        <div class="field">
          <canvas
            ref="panels"
            :data-variant="variant"
            width="1024"
            height="312"
            :aria-label="variant === 'A' ? '字符波形' : '圆点波形'"
          />
          <button class="close" aria-label="清空" @click="clearText">×</button>
          <button
            class="record"
            :aria-label="mode === 'idle' ? '重播演示' : '停止'"
            @click="mode === 'idle' ? demo() : stop()"
          >
            <span :class="{ play: mode === 'idle' }" />
          </button>
        </div>
      </article>
      <footer>
        <button @click="demo">重播演示</button
        ><button :disabled="mode === 'waiting' || mode === 'live'" @click="listen">语音输入</button>
      </footer>
      <p role="status">{{ message }}</p>
      <small>语音输入可能将音频发送至浏览器识别服务。</small>
      <div class="sr">{{ words.join('') }}</div>
    </div>
  </section>
</template>
<style scoped>
.voice {
  background: #101010;
  color: #eee;
  display: flex;
  height: 100%;
  min-height: min(100%, 600px);
  overflow: auto;
  padding: 32px 14px;
  box-sizing: border-box;
}
.stage {
  width: min(100%, 560px);
  margin: auto;
  text-align: center;
}
article + article {
  margin-top: clamp(26px, 5vh, 54px);
}
h2 {
  display: grid;
  place-items: center;
  margin: 0 auto 14px;
  border-radius: 50%;
  width: 32px;
  height: 32px;
  background: white;
  color: #101010;
  font: bold 19px Arial;
}
.field {
  position: relative;
  background: #1a1a1a;
  border-radius: clamp(18px, 4vw, 28px);
  overflow: hidden;
}
canvas {
  display: block;
  width: 100%;
  height: auto;
}
button {
  color: inherit;
  border: none;
  background: transparent;
  cursor: pointer;
}
button:hover {
  color: white;
  background: #373737;
}
.close,
.record {
  position: absolute;
  right: 3%;
  display: grid;
  place-items: center;
  padding: 0;
  border-radius: 50%;
  aspect-ratio: 1;
}
.close {
  top: 4%;
  width: 6%;
  font: 20px Arial;
  color: #999;
}
.record {
  bottom: 12%;
  width: 9%;
  background: #353535;
}
.record span {
  background: white;
  width: 31%;
  aspect-ratio: 1;
  border-radius: 2px;
}
.play {
  clip-path: polygon(10% 0, 100% 50%, 10% 100%);
}
footer {
  margin: 36px 0 10px;
  display: flex;
  justify-content: center;
  gap: 12px;
}
footer button {
  background: #222;
  padding: 10px 18px;
  border-radius: 24px;
  font-size: 14px;
}
p,
small {
  color: #999;
  font-size: 12px;
  margin: 4px;
}
.sr {
  position: absolute;
  clip-path: inset(100%);
  width: 1px;
  height: 1px;
  overflow: hidden;
}
</style>
