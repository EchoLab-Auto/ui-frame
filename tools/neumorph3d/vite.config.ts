import { defineConfig } from 'vite'
import { resolve } from 'path'

/**
 * 新拟态三维渲染器的交互页（`npm run tools:neumorph3d`）。
 *
 * 为什么单独一份 vite 配置、而不是塞进 `examples/`：
 * - `examples/` 是**组件库的演示站**（挂 vue-router、引整包、发布到 Pages）；
 *   这个工具只依赖 `src/analysis/neumorph3d/`（纯 TS、无 Vue），
 *   混进去会把"分析工具"和"组件演示"的边界搅浑；
 * - 它需要独立 root：`tools/neumorph3d` 自己就是站点根，
 *   产物不进 `dist-example`、不影响库构建。
 *
 * Worker：页面把渲染放进 Web Worker（`render.worker.ts`）。Vite 对
 * `new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' })`
 * 有原生支持（dev 与 build 都走它），所以不需要额外插件。
 */
export default defineConfig({
  root: __dirname,
  // 相对基址：产物可以直接用 `file://` 之外的任意静态服务器托管
  base: './',
  resolve: {
    alias: {
      // 与主库同口径：`@` 指向 src，方便 worker 直接 import 分析模块
      '@': resolve(__dirname, '../../src'),
    },
  },
  server: {
    // 绑 IPv4：不少环境里 `localhost` 只解析到 ::1，而浏览器/curl 走 127.0.0.1 会连不上。
    // 需要从别的机器访问时用 `VITE_HOST=0.0.0.0 npm run tools:neumorph3d`。
    host: process.env.VITE_HOST ?? '127.0.0.1',
    port: 5199,
    open: false,
  },
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
  },
})
