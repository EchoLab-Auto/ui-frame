---
prodoc: true
id: comp-ascii-art
title: 'NeumorphismAsciiArt（图片蒙版）'
x: 1709
y: 1805
group: 使用
---

# NeumorphismAsciiArt

> 图片蒙版组件——把一张图按亮度重绘成点阵。**字符画只是其中一种蒙版**：`mask` 决定「每格画什么」，目前有字符画（`ascii`）、波点（`dots`）与粒子人像（`particles`）。三者共用同一条采样管线（contain 适配 / 直方图拉伸 / 呼吸 / 指针交互），所以换蒙版时只有图案变。源码：`src/components/NeumorphismAsciiArt/` 与 `src/components/NeumorphismArt/effects/masks/`。

```vue
<!-- 字符画（默认） -->
<NeumorphismAsciiArt src="/images/mona-lisa.jpeg" :density="1.2" reactive :height="340" />

<!-- 波点：点径 1→8px，网格占用 0.92 -->
<NeumorphismAsciiArt src="/images/mona-lisa.jpeg" mask="dots" :dot-min="1" :dot-max="8" />

<!-- 粒子人像：默认锁成一团浮尘，鼠标进入按距离排队归位 -->
<NeumorphismAsciiArt src="/images/mona-lisa.jpeg" mask="particles" reactive />
```

> **命名说明**：组件名沿用 `NeumorphismAsciiArt`（首次发布时只有字符画），行为已泛化为图片蒙版；`mask` 的默认值仍是 `ascii`，旧代码无需改动。
>
> **命名说明 2**：本库不支持 `NeumorphismArt.Ascii` 式二级命名（Vue 模板无法解析点号组件名）；「主组件 + 子组件」一律注册为扁平全名（如 `NeumorphismRadioGroup` / `NeumorphismFormItem`），本组件遵循同一惯例。

---

## 可配置项

### Props

| 名称        | 类型                               | 默认值                                                      | 说明                                                           |
| ----------- | ---------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------- |
| `src`       | `string`                           | **必填**                                                    | 图片地址（URL / 打包导入的资源路径）                           |
| `mask`      | `'ascii' \| 'dots' \| 'particles'` | `'ascii'`                                                   | 图片蒙版：字符画 / 波点                                        |
| `dotMin`    | `number`                           | `1`                                                         | 波点蒙版：暗部波点直径（px）                                   |
| `dotMax`    | `number`                           | `8`                                                         | 波点蒙版：亮部波点直径（px）                                   |
| `occupancy` | `number`                           | `0.92`                                                      | 波点蒙版：网格占用（最大波点直径 / 单元格边长）                |
| `density`   | `number`                           | `1`                                                         | 精细度倍率（字符画 = 字符栅格密度；波点 = 网格与点径同比缩放） |
| `width`     | `string \| number`                 | `'100%'`                                                    | 容器宽度                                                       |
| `height`    | `string \| number`                 | —（自适应）                                                 | 容器高度；留空按图片宽高比自动定高                             |
| `radius`    | `number`                           | `24`                                                        | 容器圆角半径（px，直接写像素值；`0` 为直角）                   |
| `reactive`  | `boolean`                          | `false`                                                     | 指针交互：指针附近笔画提亮放大 / 波点增大                      |
| `speed`     | `number`                           | `1`                                                         | 呼吸流光速度倍率                                               |
| `palette`   | `string[]`                         | 主题 token                                                  | 自定义配色；缺省用 `--nm-primary-color` 等                     |
| `ariaLabel` | `string`                           | locale `asciiArtLabel` / `dotArtLabel` / `particleArtLabel` | 无障碍名称（`role="img"`），随 `mask` 取默认值                 |

### Slots

| 名称 | 说明                             |
| ---- | -------------------------------- |
| 默认 | 覆盖层内容（如图注，不响应指针） |

---

## 蒙版

蒙版只决定「每格画什么」，采样与动态全部共用：

| 蒙版        | 每格画什么                               | 主要参数                                       |
| ----------- | ---------------------------------------- | ---------------------------------------------- |
| `ascii`     | 字符梯度 ` .·:-=+*#%@`（十级）           | `density` 决定字符栅格密度                     |
| `dots`      | 波点（半调网点），直径随亮度连续变化     | `dotMin` / `dotMax` / `occupancy`              |
| `particles` | 粒子（圆点）——两态之间按指针距离排队归位 | `dotMin` / `dotMax` / `occupancy` + `reactive` |

### 粒子人像（`particles`）

静止时是一张**单色网点照片**（半调），悬停时粒子从指针处向外散开，露出压在下面的
**彩色原图**；移开再收回。

| 状态     | 观感                             | 实现                                                                       |
| -------- | -------------------------------- | -------------------------------------------------------------------------- |
| 静止     | 单色网点人像：暗处墨厚、亮处墨薄 | 粒子停在栅格目标位，半径 ∝ `1 - 亮度`，墨色取文字色                        |
| 悬停中   | 粒子从指针处**向外荡开**         | 方向 = 背离指针；散开量按「到指针的距离」排队（近的先动），smoothstep 起止 |
| 已散开   | 照片从缝隙里透出来               | 逐格用采样到的 RGB 画小方块，alpha 随该格散开量上升；粒子同时缩小、变淡    |
| 指针离开 | 撤回静止态                       | 展开进度指数回落，粒子逆序归位                                             |

要点：

- **静止态就是成品**，不是等待态。把人像散成一团噪点"等你来聚拢"并不能让人看出
  这是张脸——那是坏掉的噪点图。所以静止必须能直接看。
- **必须同开 `reactive`**：效果本身是"悬停才发生"的，关掉（或触屏、系统要求减少
  动态）时停在静止态，也就是那张完整的网点照片。
- **照片画在画布上，不是 DOM 叠层**：逐格填方块。DOM 叠层要靠 canvas 透明才能露出
  来，而渲染管线会先铺背景色；改成透明会丢掉"切主题时底色跟着变"这件事。
- **点大小按 `1 - 亮度`**：半调是"墨"的逻辑，越暗墨越厚。按亮度直接映射会把照片
  画成负片。
- **进快出慢**：展开约 0.4s、收回约 0.65s（按原片实测：`0.5→0.9s` 迅速升、
  `1.9→2.5s` 缓慢回落）。对称曲线看着像抖动，不像"被推开又合上"。
- **参数复用波点那一套**：点径、网格占用、密度对"点阵图"的语义完全相同，不另起
  名字——散开距离取网格步长的 1.9 倍，所以调密度时扩散范围跟着变。
- **性能**：静止态是每帧全量重画（几千颗），按「半径 8 档 × 透明度 4 档」合并路径，
  每桶一次 `beginPath` / `fill`；照片方块只在散开区域画，与粒子共用同一趟遍历。

```vue
<!-- 默认：点径 1→8px，网点很实，散开后照片清晰 -->
<NeumorphismAsciiArt src="/portrait.jpg" mask="particles" reactive height="420" />

<!-- 细点、稀疏：网点更透气，散开后像一层雾散开 -->
<NeumorphismAsciiArt
  src="/portrait.jpg"
  mask="particles"
  :dot-min="0.5"
  :dot-max="3"
  :occupancy="0.55"
  reactive
  height="420"
/>
```

## 效果与机制

- **共用采样管线**：图片 → 亮度栅格（保持原图比例 contain + 居中）→ 蒙版逐格绘制；换蒙版不改变采样结果。
- **保持原图比例**：栅格按图片宽高比适配画布并居中，字符画把等宽字体的高宽比（1.15）计入换算，图片零形变。
- **直方图拉伸**：采样亮度按图片自身 `[min, max]` 归一化，中间调图片也能用满整个梯度（深底 → 留白，高光 → 主色密笔画 / 大波点）。
- **动态**：亮度随时间轻微呼吸（相位按位置错开形成缓慢流光）；高亮格用主色、其余用文字色按透明度分层。
- **指针交互**：`reactive` 时指针 120px 内提亮——字符画放大字形，波点则升档变大（同批绘制，不额外增加状态切换）；粒子人像则是整幅的「散开露照片」状态机（见上）。触屏与 reduced-motion 自动禁用——对粒子人像来说，禁用意味着停在静止的网点人像。
- **批量绘制**：两种蒙版都按 32 档亮度归位后分档下笔，canvas 状态切换从「逐格」降为「每档」；字符画另有基准字体每帧只设一次的性能契约（`effects/image-mask.test.ts` 锁定）。
- **滚动不影响播放**：滚动时呼吸流光照常走，与静止同速；只有滚出视口才停摆（`IntersectionObserver`，提前 80px 恢复），回到视口时相位接着原来的时间轴，不会跳回起点。
- **reduced-motion**：不启动动画循环，只渲染一帧静态图。
- **容器尺寸**：`width` 默认撑满父级；`height` 显式传入即拉伸为该尺寸，留空时容器按图片原始宽高比自适应（图片加载完成前为 240px 占位）。

---

## 预设与常用组合

```vue
<!-- 基础字符画（高度按原图比例自适应） -->
<NeumorphismAsciiArt src="/images/photo.jpeg" />

<!-- 固定尺寸拉伸 -->
<NeumorphismAsciiArt src="/images/photo.jpeg" :width="320" :height="400" />

<!-- 高密度 + 指针交互 -->
<NeumorphismAsciiArt src="/images/photo.jpeg" :density="1.5" reactive />

<!-- 波点蒙版 -->
<NeumorphismAsciiArt src="/images/photo.jpeg" mask="dots" :dot-max="10" :occupancy="0.85" />

<!-- 覆盖图注 -->
<NeumorphismAsciiArt src="/images/photo.jpeg">
  <figcaption>蒙娜丽莎</figcaption>
</NeumorphismAsciiArt>
```

---

## 深入

- [NeumorphismArt](./art.md) — 试验性动态效果画布（`effect="ascii"` 复用本组件的蒙版管线）
- [组件总览](../components.md) — 返回全组件分类目录
- [API 参考](../api.md) — 完整 Props/Slots 签名
