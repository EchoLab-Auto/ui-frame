---
'@echolab-auto/ui-frame': patch
---

`NeumorphismTextarea` 的 autoResize 在元素隐藏时（`display:none`，例如 `v-show` 切换的页面）不再把内联高度写成 `0px`：测不到高度（scrollHeight=0）时把内联高度还原为空、回落到 `rows` 的默认高度，并用 `ResizeObserver` 在元素重新可见（宽度从 0 恢复）时重测。

修掉的问题：移动端聊天页（`v-show` 控制显示）首次打开时，输入框高度 0px，placeholder 只露出半行笔画。
