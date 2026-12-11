import type { LocaleMessages } from './types'

export const enUS: LocaleMessages = {
  // Badge
  badgeOnline: 'Online',
  badgeUnread: 'Unread {count}',
  badgeAvatar: 'Avatar',

  // Skeleton
  skeletonLoading: 'Loading',

  // ThemeToggle
  themeToggleLight: 'Light',
  themeToggleAuto: 'Auto',
  themeToggleDark: 'Dark',
  themeToggleLabel: 'Theme toggle',

  // Canvas
  canvasZoomOut: 'Zoom out',
  canvasZoomIn: 'Zoom in',
  canvasZoomReset: 'Reset zoom',
  canvasResetView: 'Reset view',
  canvasZoomFit: 'Fit to screen',
  canvasFullscreen: 'Enter fullscreen',
  canvasExitFullscreen: 'Exit fullscreen',
  canvasLabel: 'Canvas viewport, arrow keys to pan, plus/minus to zoom, 0 to reset',
  artLabel: 'Generative art canvas',
  asciiArtLabel: 'ASCII art',
  dotArtLabel: 'Dot pattern',
  particleArtLabel: 'Particle portrait',

  // GraphView
  graphLabel: 'Node graph: arrow keys to move selection, Enter to select, +/- to zoom, 0 to fit',
  graphZoomIn: 'Zoom in',
  graphZoomOut: 'Zoom out',
  graphZoomFit: 'Fit to view',
  graphRelayout: 'Re-layout',

  // Tree
  treeExpandAll: 'Expand all',
  treeCollapseAll: 'Collapse all',
  treeSearchPlaceholder: 'Search...',
  treeEmpty: 'No data',
  treeClearSearch: 'Clear search',
  treeExpand: 'Expand',
  treeCollapse: 'Collapse',
  treeLabel: 'Tree navigation',

  // Table
  tableLoading: 'Loading...',
  tableEmpty: 'No data',

  // Select
  selectPlaceholder: 'Please select',
  sliderThumb: 'Slider',
  switchToggle: 'Toggle switch',
  selectEmpty: 'No options',
  selectClear: 'Clear selection',
  selectListLabel: 'Option list',
  selectLoading: 'Loading…',
  selectNoMatch: 'No matching options',
  selectSearchLabel: 'Search options',

  // Modal
  modalClose: 'Close',
  modalCancel: 'Cancel',
  modalConfirm: 'Confirm',

  // Drawer
  drawerClose: 'Close',

  // Pagination
  paginationPrev: 'Previous',
  paginationNext: 'Next',
  paginationTotal: 'Total {total}',
  paginationLabel: 'Pagination',
  paginationPageLabel: 'Page {page}',
  paginationJumper: 'Go to {input}',

  // Toast
  toastClose: 'Close notification',

  // Tabs
  tabsNavLabel: 'Tab navigation',

  // Tag
  tagClose: 'Remove tag',

  // Alert
  alertClose: 'Close alert',

  // Layout
  layoutExpandSider: 'Expand sidebar',
  layoutCollapseSider: 'Collapse sidebar',
  layoutSiderLabel: 'Side navigation',
  layoutSkipNav: 'Skip to main content',

  // Breadcrumb
  breadcrumbLabel: 'Breadcrumb navigation',

  // Form validation
  formRequired: 'Required field',
  formMinLength: 'Minimum {min} characters',
  formMaxLength: 'Maximum {max} characters',
  formPattern: 'Invalid format',
  formMin: 'Cannot be less than {min}',
  formMax: 'Cannot be greater than {max}',
  formValidator: 'Validation failed',

  // Progress
  progressLabel: 'Progress {percentage}%',
  progressIndeterminate: 'In progress',

  // DatePicker
  datePickerPlaceholder: 'Select date',
  datePickerClear: 'Clear date',
  datePickerToday: 'Today',
  datePickerPrevMonth: 'Previous month',
  datePickerNextMonth: 'Next month',
  datePickerPrevYear: 'Previous year',
  datePickerNextYear: 'Next year',
  datePickerMonth1: 'January',
  datePickerMonth2: 'February',
  datePickerMonth3: 'March',
  datePickerMonth4: 'April',
  datePickerMonth5: 'May',
  datePickerMonth6: 'June',
  datePickerMonth7: 'July',
  datePickerMonth8: 'August',
  datePickerMonth9: 'September',
  datePickerMonth10: 'October',
  datePickerMonth11: 'November',
  datePickerMonth12: 'December',

  // Upload
  uploadSelectFile: 'Click or drag to upload',
  uploadDropFile: 'Drop files here',
  uploadRemove: 'Remove',
  uploadPreview: 'Preview',

  // List
  listLoading: 'Loading...',
  listEmpty: 'No data',
  listLabel: 'List',

  // Chart
  chartNoData: 'No data',
  chartLegend: 'Legend',
  chartTooltipValue: 'Value: {value}',
  chartTooltipPercentage: 'Percentage: {percentage}%',
  chartOhlcOpen: 'Open',
  chartOhlcHigh: 'High',
  chartOhlcLow: 'Low',
  chartOhlcClose: 'Close',
  chartVolume: 'Volume',

  // Markdown
  markdownCodeCopied: 'Copied!',
  markdownCodeCopy: 'Copy',
  markdownTocLabel: 'Table of Contents',
  markdownTocToggle: 'Toggle table of contents',
  markdownTocClose: 'Close table of contents',
  markdownTocExpand: 'Expand sub-headings',
  markdownTocCollapse: 'Collapse sub-headings',

  // Dropdown
  dropdownMenuLabel: 'Menu',

  // Slider
  sliderLabel: 'Slider',

  // InputNumber
  inputNumberIncrement: 'Increase',
  inputNumberDecrement: 'Decrease',

  // AutoComplete
  autoCompleteLoading: 'Loading...',
  autoCompleteEmpty: 'No results',

  // StatusDot
  statusDotOnline: 'Online',
  statusDotOffline: 'Offline',
  statusDotBusy: 'Busy',
  statusDotConnecting: 'Connecting',

  // Spinner
  spinnerLoading: 'Loading',

  // Segmented
  segmentedLabel: 'Segmented options',

  // Chat
  chatRoleUser: 'User',
  chatRoleAgent: 'Agent',
  chatRoleSystem: 'System',
  chatRoleTool: 'Tool',
  chatCopy: 'Copy',
  chatCopied: 'Copied',
  chatToolRunning: 'Running',
  chatToolSucceeded: 'Succeeded',
  chatToolFailed: 'Failed',
  chatToolDetails: 'Details ({count} chars)',
  chatToolCollapse: 'Collapse details',
  chatCollapse: 'Collapse',
  chatReasoning: 'Reasoning ({count} parts)',
  chatBranchMerge: 'Branch merge',
  chatBranchStats: '{tools} tools · {reasonings} reasoning',
  chatBranchEmpty: '(No activity recorded for this branch)',
  chatSourceGroup: 'group {name}',
  chatJumpToBottom: 'Jump to latest messages',
  chatEmpty: '(No messages yet)',
  chatInputPlaceholder: 'Type a message — Enter to send, Shift+Enter for newline',
  chatSend: 'Send',
  chatCancel: 'Cancel task',
}
