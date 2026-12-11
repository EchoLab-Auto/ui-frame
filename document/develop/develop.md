---
prodoc: true
id: develop
title: '开发指南'
x: 40
y: 400
group: 开发
link:
  [
    'design-philosophy | 设计理念',
    'meta-design-specification | 元 UI 设计规范',
    'design-patterns | 设计模式',
    'neumorph-geometry | 新拟物几何与光照',
    'develop-pipeline | 开发流程',
    'documentation-guide | 文档规范',
    'ci-pipeline | CI 流程',
    'readme-specification | README 规范',
    'known-issues | 已知问题与改进建议',
  ]
---

# 开发指南

> 本文档是 `document/develop/` 的入口索引，面向参与 `@echolab-auto/ui-frame` 开发的开发者（含 AI Agent），汇总所有开发前必读文件的职责与快速参考。开发任何功能前，请按以下顺序阅读。

---

## 文件索引

| 文件                                                           | 职责                               | 必读时机           |
| -------------------------------------------------------------- | ---------------------------------- | ------------------ |
| [design-philosophy.md](./design-philosophy.md)                 | 六条核心设计原则                   | **任何修改前**     |
| [meta-design-specification.md](./meta-design-specification.md) | 元 UI 设计规范：不绑实现的判断标准 | 设计与评审前       |
| [design-patterns.md](./design-patterns.md)                     | 源码中使用的具体设计模式           | 新增组件/功能前    |
| [develop-pipeline.md](./develop-pipeline.md)                   | 从编码到提交的完整验证流程         | 理解规范后开始编码 |
| [documentation-guide.md](./documentation-guide.md)             | 文档分层结构与撰写规范             | 需要写/改文档时    |
| [ci-pipeline.md](./ci-pipeline.md)                             | CI 流程设计与验证链路              | 提交前/开 PR 前    |
| [readme-specification.md](./readme-specification.md)           | 项目 README 的内容结构与标准       | 修改 README 时     |
| [ci-design.md](./ci-design.md)                                 | CI/CD 架构设计说明                 | 需要改 CI 时       |

---

## 设计理念一句话总结

**用物理直觉指导视觉，用逻辑分离支撑扩展，用级联配置平衡灵活，用 Token 系统贯通主题，用协议通信解耦组合。**

展开为六条原则：

1. **物理隐喻优先** — 凸起/凹陷/elevation 必须有物理对应
2. **Headless 与 UI 解耦** — 逻辑写在 composable，组件只做视觉
3. **级联配置体系** — 显式 prop > 全局配置 > 硬编码默认值
4. **Token 驱动的主题** — 视觉参数用 CSS 变量，不硬编码
5. **协议化组件通信** — 复杂组合用类型化 Provide/Inject
6. **无障碍是基本要求** — 键盘、ARIA、焦点管理、reduced-motion

详细阐述与示例见 [design-philosophy.md](./design-philosophy.md)。

## 设计模式速查

源码层面的具体模式与实现对应关系见 [design-patterns.md](./design-patterns.md)。常用模式包括：

- **Headless UI 分离** — 逻辑在 `composables/`，UI 在 `.vue`
- **级联配置** — `显式 prop > 全局配置 > 硬编码默认值`
- **类型化 Provide/Inject** — `injectionKeys.ts` 定义组件间协议
- **Plugin 注册 + 组件覆盖** — `app.use()` 与 `ComponentRegistry`
- **Design Token** — `src/styles/tokens.scss` 中的 CSS 变量
- **Barrel Export** — 各模块 `index.ts` 统一导出

---

## 开发 Pipeline 速查

### 完整流程

```
前置检查 → 开发阶段（架构合规 + 编码 + 测试） → 人类闭环（UI 修改时） → 提交前验证 → CI 验证
```

详细步骤与命令见 [develop-pipeline.md](./develop-pipeline.md)。

### 最小验证集（Quick Check）

```bash
npm run typecheck && npm test && npm run lint
```

修改了构建相关时追加：

```bash
npm run build && npm run example:build
```

### 提交信息格式

```
<type>(<scope>): <subject>
```

`type`: feat / fix / docs / style / refactor / perf / test / build / ci / chore / revert

---

## 文档分层速查

```
document/
├── project.md         # 文档群图根入口
│
├── user/              # 使用层 — "怎么用"（面向使用者）
│   ├── user.md        # 使用指南：教程式，按场景阅读
│   ├── api.md         # API 参考：参考手册式，按模块名检索
│   ├── components.md  # 组件总览：分类说明、关键 props 与亮点
│   ├── animation.md   # 动画效果：阴影模型、缓动与全局动效
│   ├── interaction.md # 交互效果：键盘、焦点、弹出层与反馈
│   └── agent-guide.md # Agent 构建指南，组件目录 + 模式 + 决策
│
└── develop/           # 开发层 — "该怎么写"（面向开发者）
    ├── develop.md     # 本文件：开发入口索引
    ├── design-philosophy.md
    ├── meta-design-specification.md  # 元 UI 设计规范
    ├── design-patterns.md
    ├── develop-pipeline.md
    ├── documentation-guide.md
    ├── readme-specification.md
    ├── ci-pipeline.md
    └── ci-design.md   # CI/CD 架构设计说明
```

文档群遵循 [ProDoc 标准](https://github.com/EchoLab-Auto/DocRenderer)：每篇文档开头有框架参数区（id/title/x/y/link/group），可用 `echo-prodoc view ./document` 渲染为文档图画布。

详细规范见 [documentation-guide.md](./documentation-guide.md)。

---

## 示例站点结构

`examples/` 是可交互的演示站点（`npm run example` → `http://localhost:5173/ui-frame/components`）。组件总览页按「一个组件一个演示文件」组织，页面外壳与演示内容分离：

```
examples/
├── demo/                  # 演示共用原语
│   ├── DemoCard.vue       #   卡片外壳：锚点 + 标题 + 徽标 + 正文插槽
│   ├── DemoPlayground.vue #   展示 + 配置台：左预览 / 右参数 / 实时片段
│   ├── DemoField.vue      #   配置台的一行参数：标签 + 控件 + 读数
│   └── DemoPresets.vue    #   可点击的变体一览（点击载入回配置台）
├── styles/demo.scss       # 演示专用类（全局，main.ts 引入一次）
└── pages/
    ├── ComponentsPage.vue # 只做外壳：侧栏 / scroll-spy / 分类区块 / 页脚
    └── demos/
        ├── index.ts       # 注册表：锚点 id / 侧栏标签 / 卡片标题 / 徽标 / 是否整行
        └── XxxDemo.vue    # 单个组件的演示内容（不含卡片外壳）
```

约定：

- **加一个演示** = 写 `demos/XxxDemo.vue` + 在 `demos/index.ts` 登记一行。侧栏、锚点、卡片标题都从注册表派生，不需要在三个地方各改一遍。
- 演示文件只有 `<script setup>` + `<template>`，不写 `<style>`；需要的类补进 `styles/demo.scss`（演示页不做 CSS 隔离，没有同名冲突的风险，一份样式胜过 40 份拷贝）。
- 有可调 props 的组件统一走 `DemoPlayground`：左侧实时预览、右侧参数表单、底部自动生成的代码片段——片段必须能直接粘贴使用。
- 玻璃 / 半透明 / 模糊这类材质演示要把预览背景切到 `gradient`（`DemoPlayground` 自带平面/彩色切换器），否则看不出效果。

---

## 检查清单汇总

---

## 检查清单汇总

### 提交前检查

```
□ 类型检查通过（npm run typecheck）
□ Lint 检查零错误（npm run lint）
□ 全量测试通过（npm test）
□ 库构建成功（npm run build）
□ 示例构建成功（npm run example:build，如相关）
□ commit message 符合 Conventional Commits 规范
```

### 新增组件检查

```
□ 创建 composable（逻辑层）+ 测试
□ 创建 composable（逻辑层）+ 测试
□ 创建 Vue 组件（视觉层）
□ 导出到 src/index.ts
□ 更新示例站点（`examples/pages/demos/` 新增 `XxxDemo.vue` + 注册表登记）
□ 运行完整 pipeline
```

### 修改主题/样式检查

```
□ CSS 变量命名符合 Token 规范
□ 验证亮色/暗色双主题
□ 检查 prefers-reduced-motion 支持
□ 确认无障碍属性（ARIA、焦点管理）
```

### 文档撰写检查

```
□ 新增/修改的模块是否已在 API 文档中记录？
□ 新增/修改的使用场景是否已在用户指南中示例？
□ 所有代码示例是否包含正确的导入语句？
□ 类型定义是否与源码导出保持一致？
□ 是否使用了正确的文档分层？
□ 是否存在与另一份文档的重复内容？
□ 是否遵循了格式规范？
```

### README 检查

```
□ 标题是否为 npm 包名 @echolab-auto/ui-frame？
□ 一句话描述是否准确传达项目定位？
□ 特性列表是否包含新拟态、主题切换、TypeScript、无障碍？
□ 安装命令是否正确？
□ 快速开始示例是否可直接复制运行？
□ 是否提供了完整文档的链接？
□ 是否声明了 License？
□ 内容是否面向外部使用者，无内部实现细节？
```

---

## CI 验证清单（PR 合并前自动执行）

| 阶段     | 命令                    | 失败后果              |
| -------- | ----------------------- | --------------------- |
| 安装     | `npm ci`                | 依赖锁定冲突          |
| 类型     | `npm run typecheck`     | TS 类型错误           |
| **Lint** | **`npm run lint`**      | **代码格式/风格错误** |
| 测试     | `npm run test:coverage` | 测试失败或覆盖率不足  |
| 库构建   | `npm run build`         | 构建产物缺失          |
| 示例构建 | `npm run example:build` | 示例站点损坏          |
| 产物校验 | 5 个关键文件存在检查    | 产物不完整            |

详细 CI 架构说明见 [ci-design.md](./ci-design.md)。
