export { default } from './NeumorphismDecryptText.vue'
export type { NeumorphismDecryptTextProps } from './NeumorphismDecryptText.vue'

// 纯逻辑一并导出：父组件要自己驱动进度（例如跟滚动联动）、或用同一套算法
// 渲染到 canvas 时，不必再把组件拆一遍。
export {
  BLOCK_CHAR,
  DEFAULT_BLOCK_RATIO,
  DEFAULT_CHARSET,
  DEFAULT_DURATION,
  DEFAULT_STAGGER,
  decryptFrame,
  localProgress,
  scrambleChar,
} from './decrypt'
export type { DecryptCell, DecryptFrameOptions, DecryptPhase } from './decrypt'
