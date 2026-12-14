#!/usr/bin/env node
//! 示例站（examples/）的**移动端几何断言**：无头 Chrome + CDP 在真视口下量。
//!
//! ## 为什么需要它
//!
//! 示例站是本库的"活文档"，但它一直只在桌面浏览器里被看过：`examples/` 里
//! 唯一的响应式规则是 `@media (min-width: 768px)`（App.vue），也就是
//! **没有一条为窄屏写的规则**。手机上的问题靠看模拟器截图判断不出来
//! （`env(safe-area-inset-*)` 恒为 0、`100vh` ≠ 可见高度、DPR 亚像素差异
//! 都只在真机出现），而且最严重的一条根本不是"难看"而是"卡死"。
//!
//! 做法与面板仓的 `mobile-layout-check.mjs` 同一套：CDP `Emulation.*`
//! 注入真实视口 / DPR / 安全区，然后在页面里注入探针求几何，把
//! 「看得见 / 够得着 / 能滚动」变成可断言的数字。
//!
//! ## 2026-11 首轮实测抓到的四类问题（本脚本就是它们的回归防线）
//!
//! 1. **整页不能滚**：根 `.showcase-root` 是 `100vh + overflow:hidden`，
//!    而 Layout 在窄屏主动 `height:auto; min-height:100vh` → 内容 7948px
//!    被塞进 812px 的裁切框，`scrollHeight === innerHeight`。
//! 2. **顶栏溢出后被裁掉**：主题切换实测 `left: 498`（视口 375），
//!    5 个链接被压成 42px 宽、92px 高（中文竖排）。因为根 `overflow:hidden`，
//!    `scrollWidth` 仍是 375 —— 不是"能横滑"，是彻底够不到。
//! 3. **侧栏导航不存在**：`show-header=false` 的页面没有抽屉入口，
//!    且 `#sider` 插槽恒收到 `collapsed: true`（`v-if="!collapsed"` → 不渲染）。
//! 4. **`/components` 在 375px 卡死 renderer**：`NeumorphismScrollbar` 的
//!    dots 点阵按 `clientHeight` 生成「每像素一条 gradient」，窄屏下容器
//!    不自己滚（`overflow-y: visible`）→ clientHeight = 整篇高度 → 数万条
//!    渐变 → CDP 全部超时、标签页无响应。
//!
//! 用法：
//!   npm run example                 # 另开一个终端起示例站（默认 5173）
//!   BASE=http://127.0.0.1:5299 node scripts/check-example-mobile.mjs
//!   CHROME=/path/to/chrome node scripts/check-example-mobile.mjs
//!   ONLY=doc node scripts/check-example-mobile.mjs   # 只跑某条路由
//!   加 --strict：找不到浏览器时视为失败（CI 用）
//!
//! 退出码：0 = 全过（或跳过），1 = 有失败。

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

const BASE = (process.env.BASE || 'http://127.0.0.1:5299').replace(/\/$/, '')
const STRICT = process.argv.includes('--strict')
const PORT = Number(process.env.CDP_PORT || 9433)
const ONLY = process.env.ONLY || ''

/** 依次尝试常见 Chrome 位置（Playwright 的缓存目录也认，便于本机复用）。 */
function findChrome() {
  if (process.env.CHROME) return process.env.CHROME
  const home = process.env.HOME || ''
  const cands = [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    `${home}/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome`,
    `${home}/.cache/ms-playwright/chromium-1223/chrome-linux64/chrome`,
  ]
  return cands.find(p => p && existsSync(p)) || null
}

/**
 * 视口矩阵。
 *
 * 320 是最小现实宽度（iPhone SE 1st gen / 老安卓），375/390/402 覆盖主流
 * iPhone，768 是库自己的 `md` 断点（`$nm-breakpoint-md`）—— 这一档必须
 * **桌面形态**（sider 常驻、顶栏五链接），否则说明断点方向写反了。
 *
 * 安全区取灵动岛机型（top 62 / bottom 34）：顶栏与浮动按钮必须让开这两条。
 */
const VIEWPORTS = [
  {
    name: '320×640 (最小)',
    width: 320,
    height: 640,
    dpr: 2,
    safe: { top: 0, bottom: 0, left: 0, right: 0 },
  },
  {
    name: '375×812 (iPhone 主参考)',
    width: 375,
    height: 812,
    dpr: 2,
    safe: { top: 47, bottom: 34, left: 0, right: 0 },
  },
  {
    name: '390×844 (iPhone 12/13/14)',
    width: 390,
    height: 844,
    dpr: 3,
    safe: { top: 47, bottom: 34, left: 0, right: 0 },
  },
  {
    name: '402×874 (iPhone 16 Pro)',
    width: 402,
    height: 874,
    dpr: 3,
    safe: { top: 62, bottom: 34, left: 0, right: 0 },
  },
  {
    name: '768×1024 (md 断点：必须是桌面形态)',
    width: 768,
    height: 1024,
    dpr: 2,
    safe: { top: 0, bottom: 0, left: 0, right: 0 },
  },
  // 1280 是"正常笔记本"，放在这里当**回归哨兵**：移动端改动最容易的副作用
  // 就是把桌面压坏（比如把窄屏规则写成了无条件规则）。它必须和改造前一模一样。
  {
    name: '1280×800 (桌面回归哨兵)',
    width: 1280,
    height: 800,
    dpr: 1,
    safe: { top: 0, bottom: 0, left: 0, right: 0 },
  },
]

const ROUTES = [
  { path: '/components', name: '组件总览' },
  { path: '/layout', name: '排版系统' },
  { path: '/doc', name: '文档组件' },
  { path: '/chat', name: '聊天组件' },
  { path: '/color-gamut', name: '色彩能力' },
]

/**
 * 页面内探针（静态）。**不改页面状态**，只读几何。
 *
 * ⚠️ 性能：示例站首屏 ~6700 个元素。第一版对每个元素都调 `getComputedStyle`
 * （`visible()` 里那个），探针跑十几秒，CDP 直接超时 —— 所以越界元素分两段筛：
 * 先按 rect 收集（一次布局后是缓存命中，便宜），再只保留最外层，最后一小撮
 * 才查计算样式。
 */
const PROBE = `(() => {
  const vw = innerWidth
  const vh = innerHeight
  const de = document.documentElement

  const vis = (el) => {
    if (!el) return false
    const s = getComputedStyle(el)
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }
  const rect = (el) => {
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { top: +r.top.toFixed(1), left: +r.left.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1), width: +r.width.toFixed(1), height: +r.height.toFixed(1) }
  }

  // ---- 横向溢出（页面级）----
  const overflowX = de.scrollWidth - vw

  // ---- 越界元素（去掉"在横向滚动容器内部"的合法越界）----
  const csCache = new WeakMap()
  const csOf = (el) => {
    let v = csCache.get(el)
    if (!v) { v = getComputedStyle(el); csCache.set(el, v) }
    return v
  }
  const inScroller = (el) => {
    let p = el.parentElement
    let depth = 0
    while (p && depth++ < 16) {
      const s = csOf(p)
      if ((s.overflowX === 'auto' || s.overflowX === 'scroll') && p.scrollWidth > p.clientWidth) return true
      p = p.parentElement
    }
    return false
  }
  const over = []
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0 || r.right <= vw + 1) continue
    over.push([el, r])
    if (over.length > 4000) break
  }
  const overSet = new Set(over.map(([el]) => el))
  const offenders = []
  for (const [el, r] of over) {
    if (el.parentElement && overSet.has(el.parentElement)) continue
    if (inScroller(el)) continue
    offenders.push({
      tag: el.tagName.toLowerCase(),
      cls: (typeof el.className === 'string' ? el.className : '').slice(0, 60),
      right: +r.right.toFixed(1),
      width: +r.width.toFixed(1),
    })
    if (offenders.length >= 5) break
  }

  // ---- 顶栏 ----
  const topBar = document.querySelector('.top-bar')
  const navLinks = [...document.querySelectorAll('.top-nav-link')]
  const navVisible = navLinks.filter(vis)

  // ---- 侧栏 / 抽屉 ----
  const sider = document.querySelector('.nm-layout__sider')
  const mainLayout = document.querySelector('.nm-layout')

  // ---- 入口按钮 ----
  const navToggle = document.querySelector('[data-example-nav-toggle]')
  const tocToggle = document.querySelector('[data-example-toc-toggle]')

  // ---- 触摸目标（顶栏 + 抽屉导航里的可点元素）----
  const smallTargets = []
  for (const el of document.querySelectorAll('.top-bar a, .top-bar button, .sider-nav .nav-link, .drawer-nav__item')) {
    if (!vis(el)) continue
    const r = el.getBoundingClientRect()
    if (r.height < 40) {
      smallTargets.push({
        cls: (typeof el.className === 'string' ? el.className : el.tagName).slice(0, 48),
        h: +r.height.toFixed(1),
      })
      if (smallTargets.length >= 5) break
    }
  }

  // ---- 「内容够不够得着」的两种合法形态 ----
  // 窄屏：文档自己滚（App.vue 在窄屏让位，根不再锁 100dvh）。
  // 桌面：文档不滚，滚动发生在 .nm-layout__content（固定视口布局）。
  // 只要**其中一条**成立，内容就是可达的；两条都不成立才是"被裁死"。
  const innerScrollers = [...document.querySelectorAll('.nm-layout__content, .gamut-page, .layout-page')]
  const innerScrollable = innerScrollers.some(e => e.scrollHeight > e.clientHeight + 8)
  const docScrollable = de.scrollHeight > vh + 8

  // 「被裁死」的精确判据：外壳是 overflow:hidden，而内容比它高。
  // 只看 scrollHeight 相等会误判 —— 内容本来就比视口短（如 /chat 在
  // 1024 高下整屏放得下）时 scrollHeight === clientHeight 是**正常**的。
  // 真正的病灶是"内容更高却被 hidden 裁掉"。
  const clippedBy = (el) => {
    if (!el) return false
    const s = getComputedStyle(el)
    if (s.overflowY !== 'hidden') return false
    return el.scrollHeight > el.clientHeight + 1
  }
  const shellRoot = document.querySelector('.showcase-root')
  const shellMain = document.querySelector('.page-content')
  const clipped = clippedBy(shellRoot) || clippedBy(shellMain)

  return {
    vw, vh,
    overflowX,
    offenders,
    docScrollH: de.scrollHeight,
    innerScrollable,
    docScrollable,
    clipped,
    clippedDetail: {
      root: clippedBy(shellRoot),
      main: clippedBy(shellMain),
      rootScrollH: shellRoot ? shellRoot.scrollHeight : null,
      rootClientH: shellRoot ? shellRoot.clientHeight : null,
    },
    contentReachable: docScrollable || innerScrollable,
    topBar: rect(topBar),
    navCount: navLinks.length,
    navVisibleCount: navVisible.length,
    navLastRight: navVisible.length ? +navVisible[navVisible.length - 1].getBoundingClientRect().right.toFixed(1) : null,
    hamburgerVisible: vis(navToggle),
    tocToggleVisible: vis(tocToggle),
    tocToggleRect: rect(tocToggle),
    siderClasses: sider ? sider.className : null,
    layoutClasses: mainLayout ? mainLayout.className : null,
    siderCount: document.querySelectorAll('.nm-layout__sider').length,
    siderNavCount: document.querySelectorAll('.sider-nav .nav-link').length,
    smallTargets,
  }
})()`

/** 打开抽屉后：抽屉是否真的滑进来、里面有没有内容。 */
const DRAWER_PROBE = `(() => {
  const vw = innerWidth
  const sider = document.querySelector('.nm-layout__sider')
  const links = [...document.querySelectorAll('.sider-nav .nav-link')]
  const visibleLinks = links.filter(e => {
    const s = getComputedStyle(e)
    if (s.visibility === 'hidden' || s.display === 'none') return false
    const r = e.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  })
  const overlay = document.querySelector('.nm-layout__drawer-overlay')
  return {
    opened: sider ? sider.classList.contains('nm-layout__sider--open') : false,
    siderLeft: sider ? +sider.getBoundingClientRect().left.toFixed(1) : null,
    siderWidth: sider ? +sider.getBoundingClientRect().width.toFixed(1) : null,
    siderVisibility: sider ? getComputedStyle(sider).visibility : null,
    linkCount: links.length,
    visibleLinkCount: visibleLinks.length,
    overlayVisible: overlay ? getComputedStyle(overlay).display !== 'none' : false,
    ariaExpanded: document.querySelector('[data-example-toc-toggle]')?.getAttribute('aria-expanded') ?? null,
    firstLinkInsideViewport: visibleLinks[0]
      ? (() => { const r = visibleLinks[0].getBoundingClientRect(); return r.left >= -1 && r.right <= vw + 1 })()
      : null,
    firstLinkHeight: visibleLinks[0] ? +visibleLinks[0].getBoundingClientRect().height.toFixed(1) : null,
  }
})()`

const checks = []
const check = (name, ok, detail) => checks.push({ name, ok, detail })

const chrome = findChrome()
if (!chrome) {
  console.log('⚠️  未找到 Chrome/Chromium，跳过（设 CHROME=<path> 或加 --strict 使其失败）')
  process.exit(STRICT ? 1 : 0)
}
if (typeof WebSocket === 'undefined') {
  console.log('⚠️  当前 Node 无内置 WebSocket（需 ≥ 21），跳过')
  process.exit(STRICT ? 1 : 0)
}

/** 极简 CDP：单页、无第三方依赖（只用 Node 内置 WebSocket）。 */
async function connect() {
  const proc = spawn(
    chrome,
    [
      '--headless=new',
      `--remote-debugging-port=${PORT}`,
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--hide-scrollbars',
      'about:blank',
    ],
    { stdio: 'ignore' }
  )
  for (let i = 0; i < 60; i++) {
    await new Promise(r => setTimeout(r, 200))
    try {
      await fetch(`http://127.0.0.1:${PORT}/json/version`)
      break
    } catch {
      /* 还没起来 */
    }
  }
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
  const page = list.find(t => t.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((res, rej) => {
    ws.onopen = res
    ws.onerror = rej
  })
  let id = 0
  const pending = new Map()
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) rej(new Error(msg.error.message))
      else res(msg.result)
    }
  })
  // 每条 CDP 调用都带超时：`Runtime.evaluate` 在页面卡死时会永不返回，
  // 没有超时会把整轮静静挂住（这是第一版在 `/components` 上踩到的）。
  const send = (method, params = {}, timeoutMs = 20000) =>
    new Promise((res, rej) => {
      const mid = ++id
      const timer = setTimeout(() => {
        pending.delete(mid)
        rej(new Error(`CDP 超时（${timeoutMs}ms）：${method}`))
      }, timeoutMs)
      pending.set(mid, {
        res: v => {
          clearTimeout(timer)
          res(v)
        },
        rej: e => {
          clearTimeout(timer)
          rej(e)
        },
      })
      ws.send(JSON.stringify({ id: mid, method, params }))
    })
  return {
    send,
    stop: () => {
      try {
        ws.close()
      } catch {
        /* */
      }
      proc.kill()
    },
  }
}

const { send, stop } = await connect()
const evaluate = async expression => {
  const out = await send('Runtime.evaluate', { expression, returnByValue: true })
  if (out.exceptionDetails) throw new Error('采集失败：' + out.exceptionDetails.text)
  return out.result.value
}

try {
  await send('Page.enable')
  await send('Runtime.enable')

  for (const vp of VIEWPORTS) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: vp.width,
      height: vp.height,
      deviceScaleFactor: vp.dpr,
      mobile: vp.width < 768,
    })
    await send('Emulation.setTouchEmulationEnabled', { enabled: vp.width < 768, maxTouchPoints: 5 })
    await send('Emulation.setSafeAreaInsetsOverride', { insets: vp.safe }).catch(() => {})

    for (const route of ROUTES) {
      if (ONLY && !route.path.includes(ONLY)) continue
      await send('Page.navigate', { url: `${BASE}/#${route.path}` })
      await new Promise(r => setTimeout(r, 2600))
      const m = await evaluate(PROBE)
      const tag = `[${vp.name}] ${route.name}`
      const mobile = vp.width < 768
      if (process.env.VERBOSE) console.error('· ' + tag)

      // 1) 不许横向溢出（手机上"用不了"的头号症状）
      check(
        `${tag} 无横向溢出`,
        m.overflowX <= 1,
        `scrollWidth - innerWidth = ${m.overflowX}${m.offenders.length ? '；超出元素：' + JSON.stringify(m.offenders) : ''}`
      )

      // 2) 内容必须够得着。
      //    ⚠️ 这条是 2026-11 最严重问题的回归防线：根容器 `100vh +
      //    overflow:hidden` 会让手机停在第一屏永远滚不动。两种合法形态：
      //    窄屏 = 文档自己滚；桌面 = `.nm-layout__content` 内部滚。
      //    两条都不成立就是"被裁死"。
      //    「被裁死」= 外壳 overflow:hidden 且内容更高（不是"scrollHeight
      //    等于 innerHeight"，那在内容本来就更短时是正常的）。
      check(
        `${tag} 内容没被裁死`,
        !m.clipped,
        `rootScrollH=${m.clippedDetail.rootScrollH} / rootClientH=${m.clippedDetail.rootClientH}` +
          `（overflow:hidden 把更高的内容裁掉了 = 手机永远停在第一屏）`
      )
      //    窄屏下还要求"确实能滚"：内容比视口长时必须滚得动。
      if (mobile) {
        check(
          `${tag} 文档可纵向滚动（窄屏）`,
          m.docScrollable,
          `document.scrollHeight=${m.docScrollH} vs innerHeight=${m.vh}`
        )
      }

      // 3) 顶栏在视口内
      check(
        `${tag} 顶栏不超出视口`,
        !m.topBar || (m.topBar.right <= vp.width + 1 && m.topBar.height > 0),
        `topBar=${JSON.stringify(m.topBar)} vw=${vp.width}`
      )

      if (mobile) {
        // 4) 窄屏：导航必须有入口（顶栏汉堡，或页内目录按钮）
        check(
          `${tag} 有可见的导航入口`,
          m.hamburgerVisible || m.tocToggleVisible,
          `hamburger=${m.hamburgerVisible} tocToggle=${m.tocToggleVisible}`
        )

        // 5) 窄屏：浮动的目录按钮必须完整在视口内（含安全区让位）
        if (m.tocToggleVisible && m.tocToggleRect) {
          check(
            `${tag} 目录按钮在视口内`,
            m.tocToggleRect.right <= vp.width + 1 && m.tocToggleRect.bottom <= vp.height + 1,
            `rect=${JSON.stringify(m.tocToggleRect)} vw=${vp.width} vh=${vp.height}`
          )
        }

        // 6) 触摸目标 ≥ 40（iOS HIG 44，行内链接给一点容差）
        check(
          `${tag} 顶栏/导航触摸目标 ≥40px`,
          m.smallTargets.length === 0,
          JSON.stringify(m.smallTargets)
        )

        // 7) 有页内目录的页面：点开后抽屉里必须**有内容**（历史 bug：空的）
        if (m.tocToggleVisible) {
          await evaluate(
            `(() => { const b = document.querySelector('[data-example-toc-toggle]'); if (b) b.click(); return true })()`
          )
          await new Promise(r => setTimeout(r, 700))
          const d = await evaluate(DRAWER_PROBE)
          check(
            `${tag} 目录抽屉能打开`,
            d.opened && d.siderLeft !== null && d.siderLeft > -1,
            `opened=${d.opened} left=${d.siderLeft} visibility=${d.siderVisibility}`
          )
          check(
            `${tag} 目录抽屉不是空的`,
            d.visibleLinkCount > 0,
            `links=${d.linkCount} visible=${d.visibleLinkCount}（0 = 抽屉拉开却没渲染导航，v-if="!collapsed" 的坑）`
          )
          check(
            `${tag} 目录抽屉内容在视口内`,
            d.firstLinkInsideViewport !== false,
            `firstLinkInside=${d.firstLinkInsideViewport} width=${d.siderWidth}`
          )
          check(
            `${tag} 目录抽屉项触摸目标 ≥40px`,
            (d.firstLinkHeight ?? 0) >= 40,
            `height=${d.firstLinkHeight}`
          )
          // 关掉，别影响下一条路由
          await evaluate(
            `(() => { const o = document.querySelector('.nm-layout__drawer-overlay'); if (o) o.click(); return true })()`
          )
          await new Promise(r => setTimeout(r, 500))
        }

        // 8) 顶栏汉堡打开的导航抽屉里也要有内容
        if (m.hamburgerVisible) {
          await evaluate(
            `(() => { const b = document.querySelector('[data-example-nav-toggle]'); if (b) b.click(); return true })()`
          )
          await new Promise(r => setTimeout(r, 700))
          const nav = await evaluate(`(() => {
            const items = [...document.querySelectorAll('.drawer-nav__item')]
            const vis = items.filter(e => {
              const r = e.getBoundingClientRect()
              const s = getComputedStyle(e)
              return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'
            })
            return { total: items.length, visible: vis.length, h: vis[0] ? +vis[0].getBoundingClientRect().height.toFixed(1) : 0 }
          })()`)
          check(`${tag} 顶栏导航抽屉有全部 5 项`, nav.visible === 5, `visible=${nav.visible}/5`)
          check(`${tag} 顶栏导航抽屉项触摸目标 ≥40px`, nav.h >= 40, `height=${nav.h}`)
          await send('Input.dispatchKeyEvent', {
            type: 'keyDown',
            key: 'Escape',
            code: 'Escape',
            windowsVirtualKeyCode: 27,
          })
          await send('Input.dispatchKeyEvent', {
            type: 'keyUp',
            key: 'Escape',
            code: 'Escape',
            windowsVirtualKeyCode: 27,
          })
          await new Promise(r => setTimeout(r, 500))
        }
      } else {
        // 9) ≥768px 必须回到桌面形态：顶栏恢复横向导航，sider 不是抽屉
        check(
          `${tag} 桌面形态：顶栏 5 个链接可见`,
          m.navVisibleCount === 5,
          `navVisible=${m.navVisibleCount}/5`
        )
        check(
          `${tag} 桌面形态：sider 不是抽屉`,
          !m.siderClasses || !m.siderClasses.includes('--drawer'),
          `siderClasses=${m.siderClasses}`
        )
        check(
          `${tag} 桌面形态：无汉堡/目录浮动按钮`,
          !m.hamburgerVisible && !m.tocToggleVisible,
          `hamburger=${m.hamburgerVisible} toc=${m.tocToggleVisible}`
        )
      }
    }
  }
} finally {
  stop()
}

const failed = checks.filter(c => !c.ok)
for (const c of checks) {
  console.log(`${c.ok ? '✓' : '✗'} ${c.name}${c.ok ? '' : '\n    → ' + c.detail}`)
}
console.log(`\n${checks.length - failed.length}/${checks.length} 通过，${failed.length} 项失败`)
process.exit(failed.length ? 1 : 0)
