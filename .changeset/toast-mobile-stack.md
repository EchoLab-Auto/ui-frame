---
'@echolab-auto/ui-frame': patch
---

**NeumorphismToastProvider：移动端多条消息叠成一摞**

- 窄屏（`nm-screen-below-md`，< 768px）容器改成 grid 同格叠放：最新一条完整显示在最前，
  更早的每一层向下错开 8px、横向缩 4%，只露一条边。390 宽实测 4 条消息：容器高
  350 → 104（再加 24px 露边）。
- 每条 `.nm-toast` 带内联 `--nm-toast-depth`（0 = 最新）：顶部方位向下露边、底部方位向上；
  z-index 随深度递减。
- 窄屏离场改为原位淡出（不再横向 `translateX(30px)` 滑出）。
- 列宽用 `auto`：`minmax(0, 1fr)` 在 `left: 50%` 的收缩宽度计算里会塌成可用宽度的一半
  （top-center 容器 348 → 195）。
