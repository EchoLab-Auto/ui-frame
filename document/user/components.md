---
prodoc: true
id: components
title: '组件总览'
x: 1317
y: 676
group: 使用
link:
  [
    'animation | 动画效果 | r>l',
    'interaction | 交互效果 | r>l',
    'comp-button | Button',
    'comp-switch | Switch | r>l',
    'comp-checkbox | Checkbox | r>_',
    'comp-radio | Radio',
    'comp-input | Input | r>l',
    'comp-textarea | Textarea | r>l',
    'comp-select | Select | r>l',
    'comp-art | Art | r>l',
    'comp-ascii-art | 字符画 | r>l',
    'comp-code-block | 代码块 | r>l',
    'comp-pixel-font | 像素字体 | r>l',
    'comp-graph-view | 节点图 | r>l',
    'comp-doc | 文档组件 | r>l',
    'comp-theme-toggle | ThemeToggle | r>_',
    'comp-segmented | Segmented | r>_',
    'comp-logo | Logo | r>_',
    'comp-input-number | InputNumber | r>_',
    'comp-slider | Slider | r>_',
    'comp-autocomplete | AutoComplete | r>_',
    'comp-date-picker | DatePicker | r>_',
    'comp-upload | Upload | r>_',
    'comp-form | Form | r>_',
    'comp-field | Field | r>_',
    'comp-card | Card | r>_',
    'comp-table | Table | r>_',
    'comp-list | List | r>_',
    'comp-virtual-list | VirtualList | r>_',
    'comp-tree | Tree | r>_',
    'comp-avatar | Avatar | r>_',
    'comp-badge | Badge | r>_',
    'comp-tag | Tag | r>_',
    'comp-progress | Progress | r>_',
    'comp-skeleton | Skeleton | r>_',
    'comp-empty | Empty | r>_',
    'comp-spinner | Spinner | r>_',
    'comp-status-dot | StatusDot | r>_',
    'comp-divider | Divider | r>_',
    'comp-collapse | Collapse | r>_',
    'comp-tabs | Tabs | r>_',
    'comp-breadcrumb | Breadcrumb | r>_',
    'comp-pagination | Pagination | r>_',
    'comp-menu | Menu | r>_',
    'comp-nav-menu | NavMenu | r>_',
    'comp-dropdown | Dropdown | r>_',
    'comp-steps | Steps | r>_',
    'comp-modal | Modal | r>_',
    'comp-drawer | Drawer | r>_',
    'comp-toast | ToastProvider | r>_',
    'comp-alert | Alert | r>_',
    'comp-tooltip | Tooltip | r>_',
    'comp-popover | Popover | r>_',
    'comp-layout | Layout | r>_',
    'comp-container | Container | r>_',
    'comp-grid | Row/Col | r>_',
    'comp-scrollbar | Scrollbar | r>_',
    'comp-chart-bar | ChartBar | r>_',
    'comp-chart-line | ChartLine | r>_',
    'comp-chart-pie | ChartPie | r>_',
    'comp-chart-candlestick | ChartCandlestick | r>_',
    'comp-theme-provider | ThemeProvider | r>_',
    'comp-icon | Icon | r>_',
    'comp-canvas | Canvas | r>_',
  ]
---

# 组件总览

> 本文档按功能分类介绍 `@echolab-auto/ui-frame` 的全部组件：每个组件的职责、关键 props 与特有亮点。完整的 Props/Events/Slots 表格见 [API 参考](./api.md)，动画与交互的通用机制见 [动画效果](./animation.md) 与 [交互效果](./interaction.md)。

主库全局注册 **67 个组件**（`app.use(NeumorphismUI)` 后全部可用）；Chat 聊天面板与 Doc 文档渲染为独立模块，经子路径 `@echolab-auto/ui-frame/chat`、`@echolab-auto/ui-frame/doc` 引入。

---

## 组件分类：基础组件与组合组件

本项目的组件按「是否消费领域数据契约」分为两类：

| 分类         | 定义                                                                                    | 判定标准                                                                                                                         | 代码位置                                                                      | 示例                                                                               |
| ------------ | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **基础组件** | 单一职责、自包含的 UI 原子/分子，是本库的最小可复用单元                                 | 仅靠 props / slots / events 通信；不消费任何领域数据契约；无外部副作用（不发网络请求、不读写宿主业务状态）；可与其他组件任意组合 | `src/components/`（主入口，`app.use(NeumorphismUI)` 全局注册 67 个）          | `NeumorphismButton`、`NeumorphismInput`、[`NeumorphismCard`](./components/card.md) |
| **组合组件** | 由若干基础组件 + headless composable 拼装而成，消费领域数据契约、交付一个完整场景的组件 | 消费领域数据契约（如 `ProDocNode` 文档树）；纯渲染层——不持业务状态、不发网络请求，用户意图经事件上交宿主持久化                   | `src/composites/`（doc 文档渲染，经子路径 `@echolab-auto/ui-frame/doc` 引入） | `DocViewer`、`DocEditor`、`MarkdownRenderer`                                       |

> **元组件**：领域模块内部拆出的纯 UI 原语（`DocTocNav`、`TocNodeItem` 等）——零领域类型、slot 驱动，性质上属于基础组件，随所在模块经子路径导出，可脱离组合组件自由组装（chat 模块 2026-10-13 起收敛为纯原子层）。代码块 `DocCodeBlock` 2026-12 已晋升为通用基础组件 [`NeumorphismCodeBlock`](./components/code-block.md)，不再属于 doc 模块。

代码层面同样按此分类组织：`src/components/` 只含基础组件，组合组件集中于 `src/composites/`；各 barrel 导出处以 `@category` JSDoc 标记，**doc 模块**额外导出 `componentCategories` 元数据（`composite` / `meta` 两个清单）。

**组合规则**：

- 依赖只能向下：组合组件依赖基础组件（含元组件）与 composable，基础组件互不嵌套业务语义
- 组合组件的状态外置：选中、编辑、拖拽等结果通过 `docLink` / `save` / `nodeMove` 等事件抛出，持久化永远是宿主的责任
- 两类组件共享同一套主题 token、台阶高度模型与全局配置级联，视觉与交互完全一致

**通用约定**：

- 多数组件的 `size` / `variant` / `bordered` 等 props 默认为 `undefined`，按「显式 prop > 全局配置 > 内置兜底值」级联生效
- 复杂组件均有对应的 headless composable（`useSelect` / `useTable` / `useChart` 等），可脱离 UI 复用逻辑
- 卡片类组件遵循统一**台阶高度模型**：`elevation` 正数凸起、负数凹陷、零值平齐

---

## 一、基础组件（67 个）

主库 `src/components/` 全局注册的全部组件，按功能分组如下。

### 基础按钮与触发

> [`NeumorphismButton` 有独立的详细文档](./components/button.md)——完整可配置项、七个预设变体（含玻璃三档）的交互动画详解与用法预设。

| 组件                                                     | 职责                      | 关键 props                                                                                                                              | 亮点                                                             |
| -------------------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| [`NeumorphismButton`](./components/button.md)            | 新拟态按钮                | `variant`（raised/pressed/primary/glow/glass/glass-raised/glass-pressed）、`size`、`shape`（rounded/pill/circle）、`loading`、`pressed` | loading 内置 spinner 并禁用点击；`aria-pressed`/`aria-busy` 完备 |
| [`NeumorphismThemeToggle`](./components/theme-toggle.md) | 亮/暗/自动三态主题切换    | `modelValue`（light/dark/auto）、`disableAuto`                                                                                          | 配合 ThemeProvider 使用                                          |
| [`NeumorphismSegmented`](./components/segmented.md)      | 分段选择器（单选选项条）  | `modelValue`、`options`、`size`                                                                                                         | 方向键键盘导航；文案走 locale                                    |
| [`NeumorphismLogo`](./components/logo.md)                | 动态像素 Logo（SVG 动画） | `mode`（pulse/liquid/wave/pointer）、`goo`、`autoplay`、`floating`                                                                      | `usePixelLogoAnimation` 驱动；pointer 模式跟随指针；gooey 滤镜   |

---

### 表单输入

| 组件                                                                  | 职责               | 关键 props                                                                                                   | 亮点                                                                                 |
| --------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| [`NeumorphismInput`](./components/input.md)                           | 单行文本输入       | `modelValue`、`type`、`error`、`floatingLabel`、`maxlength`                                                  | 浮动标签模式；`prefix`/`suffix` 插槽                                                 |
| [`NeumorphismTextarea`](./components/textarea.md)                     | 多行文本输入       | `modelValue`、`rows`、`autoResize`、`showCount`                                                              | 自动高度；字数统计                                                                   |
| [`NeumorphismInputNumber`](./components/input-number.md)              | 数字输入（± 步进） | `modelValue`、`min`/`max`、`step`、`precision`、`controls`                                                   | 键盘上下键步进；精度修正                                                             |
| [`NeumorphismSlider`](./components/slider.md)                         | 滑块（水平/垂直）  | `modelValue`、`min`/`max`、`step`、`vertical`、`showTooltip`、`showStops`                                    | 拖动中连续触发 `update:modelValue`，交互结束触发一次 `change`（对齐原生 range 语义） |
| [`NeumorphismSwitch`](./components/switch.md)                         | 开关切换           | `modelValue`、`variant`（default/power）、`activeText`/`inactiveText`、`activeColor`/`inactiveColor`、`size` | `thumb` 插槽自定义滑块；`variant="power"` 为电力开关（金属器件质感、整径扳动）       |
| [`NeumorphismCheckbox`](./components/checkbox.md)                     | 复选框             | `modelValue`、`label`、`indeterminate`                                                                       | 半选态支持                                                                           |
| [`NeumorphismRadio` / `NeumorphismRadioGroup`](./components/radio.md) | 单选按钮与单选组   | Radio：`value`、`label`；Group：`modelValue`、`direction`                                                    | `RadioGroupKey` 注入键公开，可自建子项接入协议                                       |
| [`NeumorphismAutoComplete`](./components/autocomplete.md)             | 输入联想           | `modelValue`、`options`、`searchFn`（异步搜索）、`debounce`（默认 300ms）、`loading`                         | 防抖异步搜索；浮层自动定位；方向键导航                                               |

---

### 选择器与上传

| 组件                                                   | 职责                  | 关键 props                                                                                                    | 亮点                                                     |
| ------------------------------------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| [`NeumorphismSelect`](./components/select.md)          | 下拉选择器            | `modelValue`、`options`、`multiple`、`filterable`、`clearable`、`collapseTags`、`variant`（default/outlined） | 多选标签折叠 +N；远程 loading；凹陷/描边连体两种视觉变体 |
| [`NeumorphismDatePicker`](./components/date-picker.md) | 日期选择器            | `modelValue`、`format`、`minDate`/`maxDate`、`firstDayOfWeek`                                                 | `useDatePicker` 生成日历网格；键盘导航；日期范围限制     |
| [`NeumorphismUpload`](./components/upload.md)          | 文件上传（点击/拖拽） | `modelValue`（文件列表）、`accept`、`maxSize`、`maxCount`、`drag`、`listType`（text/picture/picture-card）    | `useUpload` 状态机；超限触发 `exceed`；图片预览列表      |

---

### 表单体系

| 组件                                                                                                | 职责                       | 关键 props                                                                                | 亮点                                                                       |
| --------------------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [`NeumorphismForm`](./components/form.md) / [`NeumorphismFormItem`](./components/form.md)           | 表单容器与表单项           | Form：`model`、`rules`、`labelWidth`、`direction`；FormItem：`label`、`required`、`rules` | 校验逻辑在 `useFormValidation`；`FormKey` 注入键公开，支持自建字段接入校验 |
| [`NeumorphismFieldLabel`](./components/field.md) / [`NeumorphismFieldError`](./components/field.md) | 字段标签与错误提示原子组件 | `label`/`required`/`forId`；`message`                                                     | 错误提示带 `role="alert"`                                                  |

---

### 数据展示

| 组件                                                                                      | 职责                             | 关键 props                                                                                    | 亮点                                                                                                                                                    |
| ----------------------------------------------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`NeumorphismCard`](./components/card.md)                                                 | 卡片容器（台阶高度模型核心载体） | `elevation`（-4~4）、`radius`（px）、`hoverable`（bulge/sink）、`glass`；暴露 `playMotion()`  | 悬停 ±2 高度动效；玻璃拟态模式；`playMotion()` 按需播放 ASCII 字符扫掠（播完自摘画布，reduced-motion 不播）；`variant`/`depth` 已废弃，请用 `elevation` |
| [`NeumorphismCodeBlock`](./components/code-block.md)                                      | 代码块                           | `code`、`lang`、`showLineNumbers`                                                             | 自研 `highlightCode` 零依赖正则高亮（注释按语言族分发）；行号可关；一键复制（`useClipboard`）                                                           |
| [`NeumorphismTable`](./components/table.md)                                               | 数据表格                         | `data`、`columns`、`rowKey`、`selectable`、`selectedKeys`、`striped`                          | headless `useTable` 驱动排序/选择状态机；表头键盘可排序                                                                                                 |
| [`NeumorphismList`](./components/list.md)                                                 | 通用列表                         | `items`、`bordered`、`split`、`hoverable`                                                     | `header`/`footer`/`empty` 插槽齐全                                                                                                                      |
| [`NeumorphismVirtualList`](./components/virtual-list.md)                                  | 虚拟滚动长列表                   | `items`、`itemHeight`（默认 40）、`overscan`（默认 5）                                        | 窗口化渲染，只渲染可视区；`scrollTo` 方法                                                                                                               |
| [`NeumorphismTree`](./components/tree.md) / [`NeumorphismTreeNode`](./components/tree.md) | 树形控件                         | `data`、`selectedKeys`/`expandedKeys`（v-model）、`showSearch`、`multiple`                    | 搜索高亮过滤；键盘导航                                                                                                                                  |
| [`NeumorphismAvatar`](./components/avatar.md)                                             | 头像                             | `src`、`initials`、`icon`、`size`、`shape`                                                    | 图片/首字母/图标三态回退                                                                                                                                |
| [`NeumorphismBadge`](./components/badge.md)                                               | 角标/红点                        | `value`、`max`、`dot`、`showZero`                                                             | 超出 max 显示「max+」                                                                                                                                   |
| [`NeumorphismTag`](./components/tag.md)                                                   | 标签                             | `variant`（default/primary/success/warning/error/info）、`closable`                           | 六种语义色                                                                                                                                              |
| [`NeumorphismProgress`](./components/progress.md)                                         | 进度条（线性/环形）              | `modelValue`、`type`、`variant`、`effect`（pulse/flow/wave/stripes/sparkle）、`indeterminate` | 6 种动效；SVG 环形；不定态动画                                                                                                                          |
| [`NeumorphismSkeleton`](./components/skeleton.md)                                         | 骨架屏                           | `variant`（text/circle/rect）、`animation`（pulse/wave/none）、`count`                        | 两种占位动画                                                                                                                                            |
| [`NeumorphismEmpty`](./components/empty.md)                                               | 空状态占位                       | `image`、`description`、`size`                                                                | 自定义插图插槽                                                                                                                                          |
| [`NeumorphismSpinner`](./components/spinner.md)                                           | 加载指示器                       | `size`（档位或像素值）、`label`                                                               | 遵循 reduced-motion                                                                                                                                     |
| [`NeumorphismStatusDot`](./components/status-dot.md)                                      | 状态点                           | `status`（online/offline/busy/connecting）、`pulse`                                           | 呼吸脉冲动画                                                                                                                                            |
| [`NeumorphismDivider`](./components/divider.md)                                           | 分割线                           | `direction`、`align`、`dashed`、`inset`                                                       | 文案对齐                                                                                                                                                |
| [`NeumorphismCollapse`](./components/collapse.md)                                         | 折叠面板                         | `modelValue`、`accordion`、`items`                                                            | 手风琴互斥模式                                                                                                                                          |

---

### 导航

| 组件                                                  | 职责          | 关键 props                                                         | 亮点                                    |
| ----------------------------------------------------- | ------------- | ------------------------------------------------------------------ | --------------------------------------- |
| [`NeumorphismTabs`](./components/tabs.md)             | 标签页        | `modelValue`、`tabs`、`position`（top/left/right）                 | 方向键键盘导航                          |
| [`NeumorphismBreadcrumb`](./components/breadcrumb.md) | 面包屑        | `items`、`separator`                                               | 禁用项支持                              |
| [`NeumorphismPagination`](./components/pagination.md) | 分页器        | `modelValue`、`total`、`pageSize`、`showJumper`、`maxVisiblePages` | 页码窗口算法；跳页器                    |
| [`NeumorphismMenu`](./components/menu.md)             | 垂直/水平菜单 | `items`（含 children）、`mode`、`collapsed`、`theme`               | 子菜单展开/收起；折叠为仅图标           |
| [`NeumorphismNavMenu`](./components/nav-menu.md)      | 顶部导航菜单  | `items`、`showIndicator`                                           | 激活指示条/辉光                         |
| [`NeumorphismDropdown`](./components/dropdown.md)     | 下拉菜单      | `items`、`position`、`trigger`（click/hover/focus/manual）         | 复用 Popover 浮层定位体系               |
| [`NeumorphismSteps`](./components/steps.md)           | 步骤条        | `steps`、`current`（v-model）、`direction`、`center`               | 步骤状态机（wait/process/finish/error） |

---

### 反馈与浮层

| 组件                                                | 职责             | 关键 props                                                      | 亮点                                               |
| --------------------------------------------------- | ---------------- | --------------------------------------------------------------- | -------------------------------------------------- |
| [`NeumorphismModal`](./components/modal.md)         | 模态对话框       | `modelValue`、`title`、`size`、`maskClosable`、`destroyOnClose` | `useFocusStack` 处理嵌套弹层焦点；`useZIndex` 分层 |
| [`NeumorphismDrawer`](./components/drawer.md)       | 抽屉             | `modelValue`、`position`（left/right/top/bottom）、`width`      | 四向进出                                           |
| [`NeumorphismToastProvider`](./components/toast.md) | 全局消息提示容器 | `position`、`maxCount`                                          | 配合 `useToast`；最大堆叠数限制；teleport 到 body  |
| [`NeumorphismAlert`](./components/alert.md)         | 警告横幅         | `type`、`title`、`message`、`closable`、`duration`              | 内置类型图标；可自动关闭                           |
| [`NeumorphismTooltip`](./components/tooltip.md)     | 文字提示气泡     | `content`、`position`、`trigger`、`delay`                       | 悬停/点击/聚焦触发                                 |
| [`NeumorphismPopover`](./components/popover.md)     | 弹出面板         | `position`（含 auto）、`trigger`、`width`、`showArrow`          | `useFloatingPosition` 自动翻转定位                 |

---

### 布局

| 组件                                                                                | 职责                               | 关键 props                                                                  | 亮点                                    |
| ----------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------- | --------------------------------------- |
| [`NeumorphismLayout`](./components/layout.md)                                       | 页面框架（顶栏 + 侧边栏 + 内容区） | `showHeader`/`showSider`、`siderWidth`、`collapsible`、`mobileAutoCollapse` | 移动端自动折叠；skip-nav 无障碍跳转链接 |
| [`NeumorphismContainer`](./components/container.md)                                 | 内容容器                           | `mode`（fixed/fluid）、`noPadding`、`tag`                                   | 固定断点宽度或全宽                      |
| [`NeumorphismRow`](./components/grid.md) / [`NeumorphismCol`](./components/grid.md) | 24 格栅格                          | Row：`gutter`、`justify`、`align`；Col：`span`、`offset`、响应式 `xs`~`xxl` | `RowGutterKey` 注入键公开；6 档断点     |
| [`NeumorphismScrollbar`](./components/scrollbar.md)                                 | 自定义滚动条                       | `variant`（standard/primary/dots/glow）、`target`（目标容器选择器）         | 点阵/辉光装饰性变体                     |

---

### 图表

四个图表组件均为 SVG 渲染，共享 `series` / `width` / `height` / `showTooltip` / `showLegend` / `showGrid` / `showAxis` / `animate` 等 props 与 `title` 插槽，均支持全局配置 `chart` 段级联；交互逻辑在公开导出的 `useChart` / `useChartInteraction` 中。

| 组件                                                               | 职责        | 关键 props                                                                      | 亮点                                                                         |
| ------------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| [`NeumorphismChartBar`](./components/chart-bar.md)                 | 柱状图      | `series`、`yMin`/`yMax`                                                         | `bar-click` 事件；另有 OffscreenCanvas 渲染器 `createChartRenderer` 公开导出 |
| [`NeumorphismChartLine`](./components/chart-line.md)               | 折线图      | `curve`（linear/smooth/step）、`area`、`showPoints`                             | 平滑/阶梯曲线；面积填充                                                      |
| [`NeumorphismChartPie`](./components/chart-pie.md)                 | 饼图/环形图 | `data`、`innerRadius`（>0 即环形）、`padAngle`、`labelPosition`、`colorPalette` | `center` 环心插槽；圆角扇区                                                  |
| [`NeumorphismChartCandlestick`](./components/chart-candlestick.md) | K 线图      | `data`（OHLC）、`showVolume`、`showMA`、`maPeriods`、`upColor`/`downColor`      | 内置均线与成交量副图                                                         |

---

### 扩展与工具

| 组件                                                 | 职责                                 | 关键 props                                                                                                                            | 亮点                                                                            |
| ---------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [`ThemeProvider`](./components/theme-provider.md)    | 主题提供者                           | `defaultTheme`（light/dark/auto）、`storageKey`、`followSystem`                                                                       | 配套 `useTheme` / `getAntiFlickerScript`（防闪烁脚本）                          |
| [`NeumorphismIcon`](./components/icon.md)            | 线框图标（92 个语义名）              | `name`、`size`（七档或数字）、`strokeWidth`、`tone`、`spin`、`pulse`、`label`/`ariaLabel`                                             | 注册表单一事实源；线宽按尺寸档自动；语义色调取主题令牌；配套 `icons` 子路径导出 |
| [`NeumorphismAsciiArt`](./components/ascii-art.md)   | 图片蒙版（字符画 / 波点 / 粒子人像） | `src`、`mask`、`dotMin`、`dotMax`、`occupancy`、`density`、`reactive`、`speed`、`height`                                              | 保持原图比例；直方图拉伸；三种蒙版共用采样管线；粒子人像可锁住/解锁             |
| [`NeumorphismPixelFont`](./components/pixel-font.md) | 像素字体（termsyn 6x11）             | `text`、`scale`、`cursor`、`align`、`ariaLabel`                                                                                       | 内嵌位图字体 woff2；整数倍缩放像素保真；闪烁块光标                              |
| [`NeumorphismArt`](./components/art.md)              | 试验性动态效果画布                   | `effect`（pixel-field/particles/waves/goo/ascii）、`reactive`、`speed`、`density`、`seed`、`palette`、`src`                           | 5 种程序化效果；指针交互；DPR 适配；reduced-motion 静态帧                       |
| [`NeumorphismCanvas`](./components/canvas.md)        | 可缩放/平移画布                      | `modelValue`（缩放 v-model）、`minZoom`/`maxZoom`、`showGrid`、`gridVariant`（dots/lines）、`showControls`/`showFit`/`showFullscreen` | 空格+拖拽平移；Ctrl/Cmd+滚轮缩放；一键适配与全屏                                |

---

## 二、组合组件（子路径导出）

`src/composites/` 下的领域模块经子路径引入：Doc 为组合组件（消费数据契约），Chat 为纯元组件层（机制原语）；均为纯渲染层，不持业务状态、不发网络请求。

### Chat 聊天面板（原子组件模块）

`import { ChatComposer } from '@echolab-auto/ui-frame/chat'`。**纯原子层模块**（2026-10-13 起）：只保留单一职责原子（输入 / 折叠 / 复制），消息行、气泡壳、滚动托盘等组装形态属产品语义、由宿主以原子 + headless composable 自行组装（参考 `examples/pages/ChatPage.vue`）；纯渲染层，不持业务状态、不发网络请求。

| 组件             | 职责       | 亮点                                                                       |
| ---------------- | ---------- | -------------------------------------------------------------------------- |
| `ChatFold`       | 折叠块     | 凹陷井/凸起卡片两种形态；可禁用折叠退化为静态行                            |
| `ChatComposer`   | 输入发送栏 | **IME 组合中 Enter 不发送**；自动高度；可取消任务；玻璃托盘 + 4 档聚焦特效 |
| `ChatCopyButton` | 复制按钮   | `useClipboard` 驱动                                                        |

配套 headless composable：`useChatScroll`（吸底滚动）/ `useChatInput`（输入提交）。

---

### Doc 文档渲染

`import { MarkdownRenderer } from '@echolab-auto/ui-frame/doc'`。典型的**组合组件**模块：全部由主库基础组件拼装，消费 `ProDocNode` 文档树数据契约，纯渲染层。

> [`Doc 文档组件有独立的详细文档](./components/doc.md)——分层架构、五个组合组件的完整可配置项、prodoc-flow 流程图与数据契约用法。

| 组件                      | 职责                | 亮点                                                           |
| ------------------------- | ------------------- | -------------------------------------------------------------- |
| `DocViewer` / `DocEditor` | 文档查看器 / 编辑器 | 树导航 + Markdown 渲染；编辑保存事件                           |
| `MarkdownRenderer`        | Markdown 渲染器     | 目录 scroll-spy；内嵌 prodoc-flow 流程图；`docLink` 文档内跳转 |
| `MarkdownEditor`          | Markdown 编辑器     | 格式化工具栏；**自动保存**（默认 30s）                         |
| `DocFlowCanvas`           | 流程图画布          | 节点可拖拽，松手发 `nodeMove` 由宿主持久化                     |
| `DocTocNav`               | 目录导航            | scroll-spy 驱动高亮；多实例可共享折叠状态                      |

---

## 深入

- [动画效果](./animation.md) — 台阶高度模型、缓动曲线与全局动效
- [交互效果](./interaction.md) — 键盘、焦点、弹出层与反馈交互
- [API 参考](./api.md) — 每个组件的完整 Props/Events/Slots 表格
