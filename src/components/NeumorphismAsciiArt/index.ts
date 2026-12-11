export { default } from './NeumorphismAsciiArt.vue'
export type {
  NeumorphismAsciiArtProps,
  AsciiArtMask,
  AsciiArtRadius,
} from './NeumorphismAsciiArt.vue'

// 参数合理性检查（2026-12）：面板与示例要把"请求值 / 生效值 / 原因"摆出来，
// 所以检查器必须可从组件入口拿到——藏进 .vue 内部就只能靠标签上的怪现象猜。
export { ASCII_ART_RANGES, checkAsciiArtParams, describeIssue } from './params'
export type {
  AsciiArtParamName,
  AsciiArtParamInput,
  AsciiArtParamIssue,
  AsciiArtParamReport,
  AsciiArtRange,
} from './params'
