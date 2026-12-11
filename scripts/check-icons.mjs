#!/usr/bin/env node

/**
 * 图标规范守卫（2026-10 图标统一）。
 *
 * 规则来源：`document/develop/design-philosophy.md` §8「图标体系」。
 * 校验项：
 *   1. 图标注册表（`src/icons/registry.ts`）自身合法——每条几何要么是 path
 *      （`d` 只含 SVG path 语法字符），要么是 `rect` / `circle`（数值合法）；
 *   1b. 同一组几何不许挂在两个语义名下；
 *   1c. 文档里写的语义图标**数量与名单**必须与注册表一致（见规则 4）；
 *   2. 组件不得再**新建**第二套图标尺寸档：`<svg>` 显式 `width`/`height`
 *      属性须 ∈ {12,14,16,18,20,24,32}；`stroke-width` ∈ {0.5,1,1.5,2,2.5,3}；
 *   3. 组件模板里不得用 emoji / 符号字符充当图标（内容表达除外）。
 *
 * 豁免：`*.test.ts` / `*.stories.ts`（夹具与断言里写内联几何是合理的）。
 *
 * 注意这里**没有** `src/composites/doc/**`：那条豁免曾经写在注释里，但代码从
 * 未实现（`SKIP_DIRS` 只有 `src/locales`），而且早就没有需要豁免的东西了——
 * `DocTreeIcon.vue` 2026-10 起就不持有 path（改成"文档域语义 → 注册表语义"的
 * 映射表）。过期注释比没有注释更贵：它让下一个读它的人以为那里有存量要迁。
 *
 * 用法：node scripts/check-icons.mjs   （退出码 1 = 有违例）
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'fs'
import { dirname, join, relative, resolve } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')
const srcDir = resolve(root, 'src')

/** §8 图标尺寸枚举档（--nm-icon-size-* 值域）。 */
const ICON_SIZE_ALLOWED = new Set([12, 14, 16, 18, 20, 24, 32])
/** §8 描边线宽六档。 */
const STROKE_ALLOWED = new Set([0.5, 1, 1.5, 2, 2.5, 3])
/** 豁免目录：locales（语言包文案，非图标）。 */
const SKIP_DIRS = [join('src', 'locales')]
/** emoji / 图形符号（不含箭头→↔等排版符号，它们在文案里合法）。 */
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u

const findings = []

/** 当前行是否处在「图标类」样式块内（向上找最近的 `{` 所在选择器）。 */
function isInIconBlock(lines, index) {
  for (let k = index; k >= Math.max(0, index - 8); k--) {
    const line = lines[k]
    if (/\}\s*$/.test(line) && k !== index) break
    if (
      /^\s*[.&][\w-]*(icon|ico)[\w-]*[^{]*\{/.test(line) ||
      (/\bicon\b/.test(line) && /\{/.test(line))
    ) {
      return true
    }
  }
  return false
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const stat = statSync(full)
    if (stat.isDirectory()) walk(full, out)
    else if (/\.(vue|ts)$/.test(name)) out.push(full)
  }
  return out
}

const rel = file => relative(root, file)

// ── 规则 1：注册表自身 ─────────────────────────────────────────────
const registryPath = resolve(srcDir, 'icons/registry.ts')
const registry = readFileSync(registryPath, 'utf-8')
// 注释先剥掉：类型定义与 `@example` 里的 `{ rect: {…} }` 不是几何，
// 留着会让计数和查重都多算。
const registryCode = registry.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
const pathLiterals = [...registryCode.matchAll(/'(M[^']{5,})'/g)].map(m => m[1])
// 原生元素几何（`{ rect: {…} }` / `{ circle: {…} }`）——2026-12 起允许，
// 免得把圆角矩形和圆手工转成 path（转换一次错一次的典型）。
const rectLiterals = [...registryCode.matchAll(/rect:\s*\{([^}]*)\}/g)].map(m => m[1])
const circleLiterals = [...registryCode.matchAll(/circle:\s*\{([^}]*)\}/g)].map(m => m[1])
if (pathLiterals.length + rectLiterals.length + circleLiterals.length === 0) {
  findings.push(`${rel(registryPath)}  注册表未解析到任何几何（格式变了？同步更新本脚本）`)
}
for (const d of pathLiterals) {
  if (!/^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\-\s]+$/.test(d)) {
    findings.push(`${rel(registryPath)}  path 含非 SVG 语法字符：${d.slice(0, 40)}`)
  }
}
/** 取 `{ x: 3, y: 3, … }` 里的数字字段 */
function numField(body, key) {
  const m = body.match(new RegExp(`\\b${key}\\s*:\\s*(-?[\\d.]+)`))
  return m ? Number(m[1]) : undefined
}
for (const body of rectLiterals) {
  for (const key of ['x', 'y', 'width', 'height']) {
    if (numField(body, key) === undefined) {
      findings.push(`${rel(registryPath)}  rect 缺少 ${key}（${body.trim().slice(0, 40)}）`)
    }
  }
  if ((numField(body, 'width') ?? 0) <= 0 || (numField(body, 'height') ?? 0) <= 0) {
    findings.push(
      `${rel(registryPath)}  rect 的 width/height 必须为正（${body.trim().slice(0, 40)}）`
    )
  }
  for (const key of ['rx', 'ry']) {
    const v = numField(body, key)
    if (v !== undefined && v < 0) {
      findings.push(`${rel(registryPath)}  rect 的 ${key} 不能为负（${body.trim().slice(0, 40)}）`)
    }
  }
}
for (const body of circleLiterals) {
  for (const key of ['cx', 'cy', 'r']) {
    if (numField(body, key) === undefined) {
      findings.push(`${rel(registryPath)}  circle 缺少 ${key}（${body.trim().slice(0, 40)}）`)
    }
  }
  if ((numField(body, 'r') ?? 0) <= 0) {
    findings.push(`${rel(registryPath)}  circle 的 r 必须为正（${body.trim().slice(0, 40)}）`)
  }
}

// ── 规则 1b：同一组几何不许挂在两个语义名下 ────────────────────────
//
// 为什么需要它：加语义时最容易犯的不是语法错，而是**没发现已经有了**。实测
// `cube` 是照着"实例/容器"新加的，而 `install` 早就是同一个立方体的逐字拷贝
// ——三条 path 完全一致。这种重复不会报错、不会显示异常，只是让注册表里多出
// 一个可选的等价物，谁选了哪个都"对"，于是同一个图标在不同页面叫不同名字。
//
// 判据：把每条语义的 d 序列拼成签名，签名相同即重复。`part` 不影响签名
// （它只决定渲染时的属性，不决定几何）。
// 解析：按"顶格缩进两格的语义名"切块，而不是靠配对的 `},` ——
// 单行条目（`close: { paths: ['…', '…'] },`）与多行条目要一起覆盖。
const semanticSigs = new Map()
const blocks = [...registry.matchAll(/^ {2}'?([a-z][a-z0-9-]*)'?:\s*\{/gm)]
const blockStarts = [...registryCode.matchAll(/^ {2}'?([a-z][a-z0-9-]*)'?:\s*\{/gm)].map(m => ({
  name: m[1],
  index: m.index,
}))
blocks.length = 0
blocks.push(...blockStarts)
for (let i = 0; i < blocks.length; i++) {
  const name = blocks[i].name
  const from = blocks[i].index
  const to = i + 1 < blocks.length ? blocks[i + 1].index : registryCode.length
  const body = registryCode.slice(from, to)
  const ds = [...body.matchAll(/'(M[^']+)'/g)].map(x => x[1])
  // rect / circle 也要进签名——否则这类图标整体退出查重，重复几何就漏了
  const rs = [...body.matchAll(/rect:\s*\{([^}]*)\}/g)].map(x => `rect:${x[1].replace(/\s+/g, '')}`)
  const cs = [...body.matchAll(/circle:\s*\{([^}]*)\}/g)].map(
    x => `circle:${x[1].replace(/\s+/g, '')}`
  )
  const geoms = [...ds, ...rs, ...cs]
  if (geoms.length === 0) continue
  const sig = geoms.join('|')
  const seen = semanticSigs.get(sig)
  if (seen) {
    findings.push(
      `${rel(registryPath)}  「${name}」与「${seen}」的几何完全相同——` +
        `同一张图不该有两个语义名，留一个（或让它们真的不同）`
    )
  } else {
    semanticSigs.set(sig, name)
  }
}

// ── 规则 2/3：组件模板 ────────────────────────────────────────────
for (const file of walk(srcDir)) {
  const r = rel(file)
  if (SKIP_DIRS.some(skip => r.startsWith(skip))) continue
  if (/\.(test|stories)\.ts$/.test(r)) continue
  if (!file.endsWith('.vue')) continue

  const lines = readFileSync(file, 'utf-8').split('\n')
  let inTemplate = false
  let svgOpen = false

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    const where = `${r}:${i + 1}`
    if (/<template[^>]*>/.test(raw)) inTemplate = true
    if (/<\/template>/.test(raw)) inTemplate = false

    // stroke-width：
    //  • 模板区——SVG 属性，必须是图标档位；
    //  • 样式区——只对**图标类**（类名含 icon）校验；图表连线 / 坐标轴 /
    //    流程图边等数据可视化线条属 §8 豁免，允许任意细线（如 1.6）。
    const sw = raw.match(/stroke-width\s*[:=]\s*["']?([\d.]+)/)
    if (sw && !STROKE_ALLOWED.has(Number(sw[1]))) {
      const inTemplateAttr = inTemplate && /stroke-width\s*=/.test(raw)
      const inIconBlock = /stroke-width\s*:/.test(raw) && isInIconBlock(lines, i)
      if (inTemplateAttr || inIconBlock) {
        findings.push(`${where}  图标线宽 ${sw[1]} 不在档位 {0.5,1,1.5,2,2.5,3}`)
      }
    }
    // 百分比尺寸（会随容器缩放 → 落不到枚举档）。
    // 只针对 **SVG 图标容器**（类名含 `__icon`）：装饰性 CSS 圆点
    // （如 Switch 的 thumb-dot）本就应随容器等比，不属此规则。
    for (let k = i; k >= Math.max(0, i - 4); k--) {
      if (/^\s*\.nm-[\w-]*__icon[\w-]*\s*\{/.test(lines[k])) {
        const m = raw.match(/width:\s*([\d.]+)%/)
        if (m) {
          findings.push(`${where}  图标尺寸用百分比 ${m[1]}%（应改 --nm-icon-size-* 枚举档）`)
        }
        break
      }
      if (/\}/.test(lines[k])) break
    }

    if (!inTemplate) continue
    const stripped = raw.trim()

    // <svg> 显式 width/height（多行开标签状态机；排除 stroke-width 的 width）
    if (/^<svg(\s|>|$)/.test(stripped)) {
      svgOpen = !stripped.endsWith('>')
      for (const m of stripped.matchAll(/(?<![-\w])(width|height)="(\d+)"/g)) {
        if (!ICON_SIZE_ALLOWED.has(Number(m[2]))) {
          findings.push(`${where}  图标尺寸 ${m[2]}px 不在档位 {12,14,16,18,20,24,32}`)
        }
      }
    } else if (svgOpen && /^(>|\/>)$/.test(stripped)) {
      svgOpen = false
    } else if (svgOpen) {
      const m = stripped.match(/^(width|height)="(\d+)"/)
      if (m && !ICON_SIZE_ALLOWED.has(Number(m[2]))) {
        findings.push(`${where}  图标尺寸 ${m[2]}px 不在档位 {12,14,16,18,20,24,32}`)
      }
    }

    // emoji 当图标（跳过注释行；只在"类名像图标"的元素上判，避免误伤正文）
    if (/^\/\/|^\*|^<!--|^\/\*/.test(stripped)) continue
    if (
      /class="[^"]*(icon|ico|mark|caret|grip|badge|dot)[^"]*"[^>]*>\s*[^<\s]{1,3}\s*</.test(raw)
    ) {
      const inner = raw.replace(/<[^>]+>/g, '')
      if (EMOJI_RE.test(inner)) {
        findings.push(`${where}  emoji/符号充当控件图标（改用 NeumorphismIcon）：${inner.trim()}`)
      }
    }
  }
}

// ── 规则 4：文档声明的"N 个语义"与图标目录名单 ────────────────────
//
// 为什么需要它：`document/user/components/icon.md` 写着"79 个语义名"，而注册
// 表早已是 92 —— 少了 13 条，且那 13 条一条都没进目录表。数字写进文档的那一刻
// 就开始漂，与其要求每次加图标都记得改四处文案，不如让脚本报。
const iconNames = blocks.map(b => b.name)
const ICON_DOC = resolve(root, 'document/user/components/icon.md')
if (existsSync(ICON_DOC)) {
  const doc = readFileSync(ICON_DOC, 'utf-8')
  // 4a. "N 个语义名" / "图标目录（N 个）" / "// N" 这三种写法里的数字
  for (const m of doc.matchAll(/(\d+)\s*个语义/g)) {
    if (Number(m[1]) !== iconNames.length) {
      findings.push(`${rel(ICON_DOC)}  声称 ${m[1]} 个语义，注册表实际 ${iconNames.length} 个`)
    }
  }
  // 示例代码里的 `console.log(ICON_NAMES.length) // 79`
  for (const m of doc.matchAll(/ICON_NAMES\.length\)?\s*\/\/\s*(\d+)/g)) {
    if (Number(m[1]) !== iconNames.length) {
      findings.push(
        `${rel(ICON_DOC)}  示例注释写 ${m[1]} 个语义，注册表实际 ${iconNames.length} 个`
      )
    }
  }
  for (const m of doc.matchAll(/##\s*图标目录（(\d+)\s*个）/g)) {
    if (Number(m[1]) !== iconNames.length) {
      findings.push(
        `${rel(ICON_DOC)}  图标目录标题写 ${m[1]} 个，注册表实际 ${iconNames.length} 个`
      )
    }
  }
  // 4b. 目录表列出的名单必须与注册表逐一对齐（漏写的会被点出来）
  const tableStart = doc.indexOf('## 图标目录')
  const tableEnd = doc.indexOf('## 自定义图标')
  if (tableStart >= 0 && tableEnd > tableStart) {
    const listed = [...doc.slice(tableStart, tableEnd).matchAll(/`([a-z][a-z0-9-]*)`/g)].map(
      m => m[1]
    )
    const missing = iconNames.filter(n => !listed.includes(n))
    const extra = listed.filter(n => !iconNames.includes(n))
    if (missing.length > 0) {
      findings.push(`${rel(ICON_DOC)}  图标目录漏了 ${missing.length} 个：${missing.join(' ')}`)
    }
    if (extra.length > 0) {
      findings.push(`${rel(ICON_DOC)}  图标目录多出 ${extra.length} 个：${extra.join(' ')}`)
    }
  }
}

if (findings.length > 0) {
  console.error(`\n发现 ${findings.length} 处图标规范违例：`)
  for (const f of findings) console.error(`  ✗ ${f}`)
  process.exit(1)
}

console.log(
  `✓ check:icons — ${iconNames.length} 个语义（${pathLiterals.length} 条 path、` +
    `${rectLiterals.length} 个 rect、${circleLiterals.length} 个 circle）合法；` +
    `文档名单对齐；组件图标尺寸/线宽/emoji 检查通过`
)
