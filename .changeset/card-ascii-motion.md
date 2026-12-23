---
'@echolab-auto/ui-frame': minor
---

`NeumorphismCard` 的卡面动效改为**按需触发**：新增暴露方法 `playMotion()`，调用一次即在卡面播放一次 ASCII 字符扫掠（自下而上，波前最亮最密、身后拖一条衰减尾迹、48ms 噪声抖动、圆角一圈稍滞后），播完自动摘掉画布。`motion` prop 与 `CardMotion` 类型已删除——什么时候播由调用方决定（悬停 / 点击 / 内容变化……）。

- 效果移植自示例页 `AsciiMotionDemo`：6px 格子、10 级字形（`.:+x*=#%@`）预栅格化成亮度模板后整帧 `putImageData`，不逐格 `fillText`；时间尺度按卡片高度缩放（500px 高的卡约 1.9 秒扫完，0.6~2 倍封顶）；色相取自 `--nm-primary-color`（读不到退回示例第一张的橙色）。
- 播放中再调一次从 0 重来；`prefers-reduced-motion: reduce` 时 `playMotion()` 什么都不做；量不到尺寸（`display:none`）时不播、也不把画布留在 DOM 里。
- 删掉上一版常驻底纹的全部实现：`motion` prop / `CardMotion` 类型、rAF 常驻循环（ResizeObserver / IntersectionObserver / 指针涟漪 / 淡出计时器 / `--nm-card-motion-opacity`）。`useCardAsciiMotion` 改写为一次性扫掠引擎。
- 示例页 Card 配置台的「播放 ASCII 动效」按钮改为直接调 `cardRef.playMotion()`；示例页的 `/ascii-motion` 独立演示页（`AsciiMotionDemo.vue` / `asciiMotion.ts` / `motionCards.ts`）与对应路由、目录条目一并删除。
