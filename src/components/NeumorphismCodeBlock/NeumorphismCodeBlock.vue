<script setup lang="ts">
import { computed } from 'vue'
import { useLocale } from '@/composables/useLocale'
import { useClipboard } from '@/composables/useClipboard'
import { highlightCode } from './highlight'

/**
 * 代码块——语言标签 + 行数 + 行号 + 一键复制，内置零依赖的 `highlightCode` 正则高亮。
 *
 * 通用组件（不限于文档场景）：`MarkdownRenderer` 的 fenced 代码块就是挂它渲染的；
 * 任何要展示一段带语法着色源码的地方都可以直接用它。
 * 源码：`src/components/NeumorphismCodeBlock/`。
 */
export interface NeumorphismCodeBlockProps {
  /** 源代码原文 */
  code: string
  /** 语言标记（fence 标识，如 ts / bash；text 与 plain 不高亮） */
  lang?: string
  /** 是否显示行号（默认 true） */
  showLineNumbers?: boolean
}

const props = withDefaults(defineProps<NeumorphismCodeBlockProps>(), {
  lang: 'text',
  showLineNumbers: true,
})

const { t } = useLocale()
const { copied, copy } = useClipboard({ resetDelay: 1500 })

const language = computed(() => props.lang || 'text')
const highlighted = computed(() => highlightCode(props.code, props.lang))
const lineCount = computed(() => props.code.split('\n').length)

// locale 键名沿用 markdownCode*（历史上只有文档模块用它）——改键名会破坏
// 消费方按 key 写的 locale 覆盖，不值得为名字一致性付这个代价。
const copyLabel = computed(() => (copied.value ? t('markdownCodeCopied') : t('markdownCodeCopy')))
</script>

<template>
  <div class="nm-code-block">
    <div class="nm-code-block__header">
      <span class="nm-code-block__lang">{{ language }}</span>
      <span class="nm-code-block__lines">{{ lineCount }} lines</span>
      <button
        type="button"
        class="nm-code-block__copy"
        :class="{ 'nm-code-block__copy--copied': copied }"
        :aria-label="copyLabel"
        @click="copy(code)"
      >
        {{ copyLabel }}
      </button>
    </div>
    <div class="nm-code-block__body">
      <div v-if="showLineNumbers" class="nm-code-block__line-numbers" aria-hidden="true">
        <span v-for="n in lineCount" :key="n" class="nm-code-block__line-num">{{ n }}</span>
      </div>
      <pre
        class="nm-code-block__pre"
      ><code :class="`language-${language}`" v-html="highlighted" /></pre>
    </div>
  </div>
</template>

<style scoped lang="scss">
.nm-code-block {
  margin: 0 0 var(--nm-spacing-20) 0;
  border-radius: var(--nm-border-radius-lg);
  overflow: hidden;
  background-color: var(--nm-surface-color);
  border: 1px solid var(--nm-border-subtle);
}

.nm-code-block__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--nm-spacing-10) var(--nm-spacing-20);
  border-bottom: 1px solid var(--nm-border-subtle);
}

.nm-code-block__lang {
  font-size: var(--nm-font-xs);
  font-weight: 700;
  color: var(--nm-primary-color);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  font-family: var(--nm-font-mono);
}

.nm-code-block__lines {
  font-size: var(--nm-font-xs);
  color: var(--nm-text-placeholder);
  font-family: var(--nm-font-mono);
  margin-left: auto;
  margin-right: var(--nm-spacing-12);
}

.nm-code-block__copy {
  padding: var(--nm-spacing-xs) var(--nm-spacing-10);
  border: none;
  border-radius: var(--nm-border-radius-sm);
  font-size: var(--nm-font-xs);
  font-weight: 500;
  color: var(--nm-text-secondary);
  background-color: var(--nm-surface-color);
  cursor: pointer;
  transition:
    color 0.2s ease,
    background-color 0.2s ease;
}

@media (hover: hover) {
  .nm-code-block__copy:hover {
    color: var(--nm-primary-color);
  }
}

.nm-code-block__copy--copied {
  background-color: var(--nm-primary-color);
  color: var(--nm-text-on-primary);
}

.nm-code-block__copy:focus-visible {
  outline: 2px solid var(--nm-primary-color);
  outline-offset: 2px;
  border-radius: var(--nm-border-radius-sm);
}

.nm-code-block__body {
  display: flex;
  overflow-x: auto;
}

.nm-code-block__line-numbers {
  display: flex;
  flex-direction: column;
  padding: var(--nm-spacing-14) 0 var(--nm-spacing-14) var(--nm-spacing-14);
  flex-shrink: 0;
  user-select: none;
  border-right: 1px solid var(--nm-border-subtle);
}

.nm-code-block__line-num {
  font-size: var(--nm-font-sm);
  line-height: 1.65;
  color: var(--nm-text-placeholder);
  font-family: var(--nm-font-mono);
  text-align: right;
  padding-right: var(--nm-spacing-14);
  min-width: 28px;
}

.nm-code-block__pre {
  flex: 1;
  margin: 0;
  padding: var(--nm-spacing-14) var(--nm-spacing-20);
  background: transparent;
  overflow-x: auto;
  box-shadow: none;

  code {
    display: block;
    font-size: var(--nm-font-md);
    line-height: 1.65;
    font-family: var(--nm-font-mono);
    background: transparent;
    padding: 0;
    box-shadow: none;
  }
}

// token-* 由 highlightCode 的字符串产物（v-html）使用，scoped 选择器命中不到 → deep
:deep(.token-comment) {
  color: var(--nm-code-comment);
  font-style: italic;
}
:deep(.token-string) {
  color: var(--nm-code-string);
}
:deep(.token-keyword) {
  color: var(--nm-code-keyword);
  font-weight: 600;
}
:deep(.token-function) {
  color: var(--nm-code-function);
}
:deep(.token-number) {
  color: var(--nm-code-number);
}
:deep(.token-type) {
  color: var(--nm-code-type);
}
:deep(.token-operator) {
  color: var(--nm-code-operator);
}
:deep(.token-punctuation) {
  color: var(--nm-code-punctuation);
}

@media (prefers-reduced-motion: reduce) {
  .nm-code-block__copy {
    transition: none;
  }
}
</style>
