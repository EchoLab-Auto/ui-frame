---
'@echolab-auto/ui-frame': minor
---

`NeumorphismCard` 新增 `motion`（默认关闭）：卡面上浮起一层**彩色 ASCII 字符波**，用字形的疏密表达亮度（暗处留白、亮处 `#` / `@`），波形由两道正交正弦 + 一道斜向扫描带叠成，指针划过会带起涟漪。

- 取值 `true` / `'ascii'`；未开或未识别的值一律当关闭（不静默半开），新增导出类型 `CardMotion`。
- 分层是硬约束：canvas 铺满整张卡（含 header / footer）、`pointer-events: none`，内容整体抬到它上面一层——字符波是**表面纹理**而不是前景装饰，压在文字上会直接吃掉可读性。`position: relative` 只在开启时加，避免给所有卡片凭空建立定位上下文。
- 调度与降级都由 `useCardAsciiMotion` 负责：`prefers-reduced-motion: reduce` 时只画一帧静止画面、不启动循环；滚出视口即停 rAF；`ResizeObserver` 跟盒子尺寸重建网格；DPR 上限 2；30fps 空闲节流（字符波是慢速底纹，与 60fps 观感无差）。
- 逐帧绘制按亮度分 6 档**批量** `fillText`（每帧最多 6 次 `fillStyle` 切换），不逐格改样式；配色每帧从宿主计算样式读 `--nm-primary-color` / `--nm-text-placeholder`，主题切换时重读（canvas 拿不到 CSS 变量继承）。
- **收场不「关灯」**：关闭时先把画布淡出（最后一帧渐隐，480ms）再摘元素；淡出期间重新开启原地接回同一个画布。`prefers-reduced-motion` 下过渡被压成 0，等价立即消失。
- 浓淡可调：卡片根节点上的 `--nm-card-motion-opacity`（缺省 `1`）整体缩放透明度，文字密集的场景可压到 `0.5`，不必新增组件 API。
- 示例页 `Card` 配置台新增「动态 motion」开关（实时代码片段同步）；用户文档 `document/user/components/card.md` 同步。

默认关闭，存量用法零行为变化。
