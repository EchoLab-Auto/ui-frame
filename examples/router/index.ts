import { createRouter, createWebHashHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    redirect: '/components',
  },
  {
    path: '/components',
    name: 'Components',
    component: () => import('../pages/ComponentsPage.vue'),
  },
  {
    path: '/ascii-motion',
    name: 'AsciiMotion',
    component: () => import('../pages/demos/AsciiMotionDemo.vue'),
  },
  {
    path: '/layout',
    name: 'Layout',
    component: () => import('../pages/LayoutPage.vue'),
  },
  {
    path: '/doc',
    name: 'Doc',
    component: () => import('../pages/DocPage.vue'),
  },
  {
    path: '/chat',
    name: 'Chat',
    component: () => import('../pages/ChatPage.vue'),
  },
  {
    path: '/color-gamut',
    name: 'ColorGamut',
    component: () => import('../pages/ColorGamutPage.vue'),
  },
]

/**
 * 示例站用的是 **hash 路由**，不是 history 路由。
 *
 * 原因在部署形态上，不在偏好上：示例站会被放进面板静态目录的 `ui-frame/`
 * 子目录里，而那个静态服务**只服务文件、不把目录请求解析成 index**
 * （`resolve_served` 明确拒绝目录，见 echo-web-server 的 static_files.rs）。
 * 于是能打开的入口只有 `…/ui-frame/index.html` 这一个文件路径；history 路由
 * 在这里会拿 `index.html` 当路径去匹配，一条路由都对不上 —— 整页只剩顶栏。
 * 换成 history 更深一层的麻烦是刷新：`…/ui-frame/components` 不存在对应文件，
 * 会掉进面板自己的 SPA 兜底，看到的是面板而不是示例站。
 *
 * hash 路由把"路由状态"整个塞进 `#` 后面，静态服务器永远只看到同一个文件，
 * 刷新、深链、前进后退全都正常，也不需要服务端配合 rewrite。
 */
export default createRouter({
  history: createWebHashHistory(),
  routes,
})
