---
'@echolab-auto/ui-frame': patch
---

`NeumorphismPopover` 支持「浮层里再开的浮层」：新增 `provideZDepth()`（`useZIndex` 同处导出）—— 浮层 slot 子树里的浮层每嵌套一层 +`Z_STRIDE`，`NeumorphismSelect` 的下拉（基础 100）压过外层 popover（300）不再被盖住（此前只剩漏出底边的一截、点不到）；同时浮层内的点击判定把 teleport 出去的 `.nm-select__dropdown` / `.nm-autocomplete__dropdown` / `.nm-menu__submenu` 视作内部，点选项不会先把浮层关掉。
