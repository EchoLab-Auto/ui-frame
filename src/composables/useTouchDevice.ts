import { ref, onMounted, onBeforeUnmount } from 'vue'

/**
 * 检测触摸设备与移动端视口。
 *
 * ## 为什么初值要**同步**求出来（2026-11 修复）
 *
 * 旧实现把两个 ref 都初始化成 `false`，真值要等 `onMounted` 才写入。后果：
 *
 * 1. **首帧画的是桌面版**，挂载后跳成手机版 —— 示例站实测在 375px 下会先
 *    闪一下五栏顶栏 + 220px 常驻侧栏，再跳成抽屉形态。
 * 2. 更麻烦的是**跨组件不一致**：每个调用方各拿一份 `ref`，各自的
 *    `onMounted` 在不同时机跑。挂在 setup 靠后的组件（如 `ChatView`）读到的
 *    仍是 `false`，于是出现「A 已经按手机渲染、B 还是桌面」的中间态。
 *    面板仓为这个坑写过两段事故复盘（`ChatView.vue` 的键盘监听、
 *    `App.vue` 的 toast 位置），都是绕开而不是修掉根因。
 * 3. `matchMedia('(pointer: coarse)')` 更是完全没在挂载前求值。
 *
 * 现在改为「模块加载时若在浏览器环境就先求一次值」：首帧就是正确形态，
 * `onMounted` 里只负责挂监听。`typeof window` 守卫保证 SSR / 构建期安全。
 */
const supportsMatchMedia = typeof window !== 'undefined' && !!window.matchMedia

/** 是否为粗指针（触屏）。模块级初值 = 首个组件的首帧就能读到正确值。 */
const initialTouch = supportsMatchMedia ? window.matchMedia('(pointer: coarse)').matches : false

/** 是否窄视口（< 768，与 `nm-screen-md` 断点同源）。 */
const initialMobile = typeof window !== 'undefined' ? window.innerWidth < 768 : false

export function useTouchDevice() {
  const isTouch = ref(initialTouch)
  const isMobile = ref(initialMobile)

  let resizeTimer: ReturnType<typeof globalThis.setTimeout> | undefined

  function updateMobile() {
    isMobile.value = window.innerWidth < 768
  }

  function handleResize() {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(updateMobile, 100)
  }

  function handleTouchStart() {
    isTouch.value = true
  }

  let mq: MediaQueryList | undefined
  let mqHandler: ((e: MediaQueryListEvent) => void) | undefined

  onMounted(() => {
    // Primary detection via pointer capability + live updates
    if (window.matchMedia) {
      mq = window.matchMedia('(pointer: coarse)')
      isTouch.value = mq.matches
      mqHandler = (e: MediaQueryListEvent) => {
        isTouch.value = e.matches
      }
      mq.addEventListener('change', mqHandler)
    }

    // Fallback: detect first touch interaction
    window.addEventListener('touchstart', handleTouchStart, { once: true, passive: true })

    // 挂载时再对齐一次（等于把「模块加载 → 挂载」这段时间里可能发生的
    // 窗口变化补上；不做成"首次赋值"是因为初值已经同步求过了）
    updateMobile()
    window.addEventListener('resize', handleResize, { passive: true })
  })

  onBeforeUnmount(() => {
    if (mq && mqHandler) mq.removeEventListener('change', mqHandler)
    window.removeEventListener('touchstart', handleTouchStart)
    window.removeEventListener('resize', handleResize)
    clearTimeout(resizeTimer)
  })

  return { isTouch, isMobile }
}
