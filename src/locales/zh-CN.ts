import type { LocaleMessages } from './types'

export const zhCN: LocaleMessages = {
  // Badge
  badgeOnline: '在线',
  badgeUnread: '未读 {count}',
  badgeAvatar: '头像',

  // Skeleton
  skeletonLoading: '加载中',

  // ThemeToggle
  themeToggleLight: '亮色',
  themeToggleAuto: '自动',
  themeToggleDark: '暗色',
  themeToggleLabel: '主题切换',

  // Canvas
  canvasZoomOut: '缩小',
  canvasZoomIn: '放大',
  canvasZoomReset: '重置缩放',
  canvasResetView: '复位视图',
  canvasZoomFit: '适应屏幕',
  canvasFullscreen: '进入全屏',
  canvasExitFullscreen: '退出全屏',
  canvasLabel: '画布视口,方向键平移,加减键缩放,0 重置',
  artLabel: '动态效果画布',
  asciiArtLabel: '字符画',
  dotArtLabel: '波点画',
  particleArtLabel: '粒子人像',

  // GraphView
  graphLabel: '节点图：方向键切换节点，Enter 选中，加减键缩放，0 适应视图',
  graphZoomIn: '放大',
  graphZoomOut: '缩小',
  graphZoomFit: '适应视图',
  graphRelayout: '重新布局',

  // Tree
  treeExpandAll: '全部展开',
  treeCollapseAll: '全部折叠',
  treeSearchPlaceholder: '搜索...',
  treeEmpty: '暂无数据',
  treeClearSearch: '清除搜索',
  treeExpand: '展开',
  treeCollapse: '折叠',
  treeLabel: '树形导航',

  // Table
  tableLoading: '加载中...',
  tableEmpty: '暂无数据',

  // Select
  selectPlaceholder: '请选择',
  sliderThumb: '滑块',
  switchToggle: '开关',
  selectEmpty: '暂无选项',
  selectClear: '清除选择',
  selectListLabel: '选项列表',
  selectLoading: '加载中…',
  selectNoMatch: '无匹配选项',
  selectSearchLabel: '搜索选项',

  // Modal
  modalClose: '关闭',
  modalCancel: '取消',
  modalConfirm: '确认',

  // Drawer
  drawerClose: '关闭',

  // Pagination
  paginationPrev: '上一页',
  paginationNext: '下一页',
  paginationTotal: '共 {total} 条',
  paginationLabel: '分页导航',
  paginationPageLabel: '第 {page} 页',
  paginationJumper: '跳至 {input} 页',

  // Toast
  toastClose: '关闭通知',

  // Tabs
  tabsNavLabel: '标签导航',

  // Tag
  tagClose: '移除标签',

  // Alert
  alertClose: '关闭提示',

  // Layout
  layoutExpandSider: '展开侧边栏',
  layoutCollapseSider: '折叠侧边栏',
  layoutSiderLabel: '侧边导航',
  layoutSkipNav: '跳转到主内容',

  // Breadcrumb
  breadcrumbLabel: '面包屑导航',

  // Form validation
  formRequired: '必填字段',
  formMinLength: '最少 {min} 个字符',
  formMaxLength: '最多 {max} 个字符',
  formPattern: '格式不正确',
  formMin: '不能小于 {min}',
  formMax: '不能大于 {max}',
  formValidator: '验证失败',

  // Progress
  progressLabel: '进度 {percentage}%',
  progressIndeterminate: '进行中',

  // DatePicker
  datePickerPlaceholder: '请选择日期',
  datePickerClear: '清除日期',
  datePickerToday: '今天',
  datePickerPrevMonth: '上个月',
  datePickerNextMonth: '下个月',
  datePickerPrevYear: '上一年',
  datePickerNextYear: '下一年',
  datePickerMonth1: '一月',
  datePickerMonth2: '二月',
  datePickerMonth3: '三月',
  datePickerMonth4: '四月',
  datePickerMonth5: '五月',
  datePickerMonth6: '六月',
  datePickerMonth7: '七月',
  datePickerMonth8: '八月',
  datePickerMonth9: '九月',
  datePickerMonth10: '十月',
  datePickerMonth11: '十一月',
  datePickerMonth12: '十二月',

  // Upload
  uploadSelectFile: '点击或拖拽上传',
  uploadDropFile: '释放文件上传',
  uploadRemove: '移除',
  uploadPreview: '预览',

  // List
  listLoading: '加载中...',
  listEmpty: '暂无数据',
  listLabel: '列表',

  // Chart
  chartNoData: '暂无数据',
  chartLegend: '图例',
  chartTooltipValue: '值：{value}',
  chartTooltipPercentage: '占比：{percentage}%',
  chartOhlcOpen: '开盘',
  chartOhlcHigh: '最高',
  chartOhlcLow: '最低',
  chartOhlcClose: '收盘',
  chartVolume: '成交量',

  // Markdown
  markdownCodeCopied: '已复制!',
  markdownCodeCopy: '复制',
  markdownTocLabel: '文档目录',
  markdownTocToggle: '切换目录',
  markdownTocClose: '关闭目录',
  markdownTocExpand: '展开子标题',
  markdownTocCollapse: '折叠子标题',

  // Dropdown
  dropdownMenuLabel: '下拉菜单',

  // Slider
  sliderLabel: '滑块',

  // InputNumber
  inputNumberIncrement: '增加',
  inputNumberDecrement: '减少',

  // AutoComplete
  autoCompleteLoading: '加载中...',
  autoCompleteEmpty: '暂无匹配结果',

  // StatusDot
  statusDotOnline: '在线',
  statusDotOffline: '离线',
  statusDotBusy: '忙碌',
  statusDotConnecting: '连接中',

  // Spinner
  spinnerLoading: '加载中',

  // Segmented
  segmentedLabel: '分段选择',

  // Chat
  chatRoleUser: '用户',
  chatRoleAgent: 'Agent',
  chatRoleSystem: '系统',
  chatRoleTool: '工具',
  chatCopy: '复制',
  chatCopied: '已复制',
  chatToolRunning: '运行中',
  chatToolSucceeded: '成功',
  chatToolFailed: '失败',
  chatToolDetails: '详情 {count} 字符',
  chatToolCollapse: '收起详情',
  chatCollapse: '收起',
  chatReasoning: '推理过程（{count} 段）',
  chatBranchMerge: '分支合并',
  chatBranchStats: '{tools} 工具 · {reasonings} 推理',
  chatBranchEmpty: '（分支无详细活动记录）',
  chatSourceGroup: '群 {name}',
  chatJumpToBottom: '跳转到最新消息',
  chatEmpty: '（暂无消息）',
  chatInputPlaceholder: '输入消息，Enter 发送（Shift+Enter 换行）',
  chatSend: '发送',
  chatCancel: '取消任务',
}
