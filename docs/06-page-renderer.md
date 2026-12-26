# ISSUE-06｜书页渲染器（双页并排）：核心结论与可复用经验

> 状态：**已完成**（代码已提交；视觉验收待模拟器 / 真机）
> 结论摘要：新增纯函数渲染层 `core/render/`（背景 / 元素 / 双页视图，143 项单测）+ 7 个渲染组件（32 项静态契约测试）；全项目 **353/353 单测全绿**；**未改动任何既有文件**。
> 完整过程记录见 Issue #6 评论；本文只留核心结论与可复用经验。

---

## 1. 架构：为什么多一层 `core/render/`

WXML 无法在 Node 里渲染，直接写组件就失去 TDD 能力。所以拆成两层：

| 层 | 位置 | 职责 | 可测性 |
|---|---|---|---|
| 视图层 | `core/render/*.js` | 背景描述符、元素视图、层序、行样式、双页组装、跨中缝连续性校验 | 纯函数，Node 直接单测（143 项） |
| 摆放层 | `components/*` | 只把视图摆出来，不做任何计算 | 静态契约测试（32 项） |

**硬约束**：7 个渲染组件的 `.js` 里**不得出现 `wx.*`** —— 逻辑全部在 `core/render/`，组件只做摆放。这条已写进契约测试。

## 2. 层序（验收④）

```
背景（纸色 → 纸纹 → 图案） < 文字 < 元素
LAYER_Z = { bg: 0, text: 1, element: 2 }
```

- 三层 z 值来自视图的 `page.layers[]`，**不在 WXSS 里写死**，避免两处各改一次。
- 元素层内部按 `zIndex` **稳定升序**（同 zIndex 保持原顺序），由 `sortByZIndex` 保证。
- 元素层容器有 z-index → 形成独立层叠上下文，元素自身 z-index 只在层内生效，不会串到文字层。

## 3. 关键技术决策（可复用经验）

| # | 决策 | 理由 |
|---|---|---|
| D1 | **行样式只写 `left/top/height/line-height/font-size/color/letter-spacing` + `white-space:nowrap`** | 引擎是排版唯一权威，渲染层绝不自行折行（ISSUE-05 约定） |
| D2 | **行样式不写 `width`** | 字宽表有 ±5% 偏差，写死宽度会裁掉文字；不写宽度只会在行尾留白不均 |
| D3 | **行样式不写 `text-align`** | x 已由引擎按对齐方式算好，再写一次会打架 |
| D4 | **背景图案用 CSS 渐变绘制**（方格 / 横线 / 牛皮纸纤维 / 渐变），不用图片 | 零素材、零授权、零体积（PRD 3.x 明确要求代码绘制） |
| D5 | **横线背景 `insetTop = marginY`** | 横线必须对齐正文首行，不能顶到页边；其余 4 类 `insetTop = 0` |
| D6 | **纸纹透明度钳制到 [6, 10]**，默认 8 | 验收⑤；外部传什么都进不了 6~10 之外 |
| D7 | **背景线条 alpha ≤ 0.12**，禁纯黑 | 不抢内容 + 禁用清单；已写成单测断言（扫描 CSS 里所有 rgba alpha） |
| D8 | **奇数页末组右位为 `null`，不渲染 page-renderer** | 规则 6「无内容不占位」，不伪造空白页；只保留空槽位让版式不塌 |
| D9 | **不支持的元素类型走占位**（`frame` / `divider` / `dateStamp`） | 本轮只做 5 类元素，未知类型必须降级而不是崩 |
| D10 | **payload 走白名单** | 只有 `fileId / thumbFileId / coverFileId / stickerId / text / bubbleStyle / naturalW / naturalH / duration / size / feather / waveform / annotations / stroke / shadow` 会进视图，脏字段不外泄 |

## 4. 踩坑记录

1. **测试别要求 WXML 出现字面量** —— 我第一版断言「书脊 WXSS 里必须出现 `dashed`」，但虚线来自视图常量 `SPINE.style`（单一事实来源）。正确断言是「边框线型绑定到 `spread.spine.style`」且「不得出现 `solid`」。
2. **非法颜色要区分「非法」与「未给」** —— `color: null` 等同未给（用默认色、**不打 fallback**）；`'red'` / `'#12'` / `123` 才算非法（打 fallback）。混在一起会让 fallback 标记失去意义。
3. **纯黑要显式拦** —— 只校验「是不是十六进制色」不够，`#000000` 是合法色值但违反禁用清单，必须单独判 `isPureBlack`。
4. **语音波形条不要写 `wx:key="*this"`** —— 条高值会重复；本轮直接省略 `wx:key`（条数固定 24，性能影响可忽略），避免重复 key 警告。

## 5. 接口速查

```js
const render = require('./core/render/index.js');

const spreads = render.renderSpreads(layoutResult, entry, { textureOpacity: 8 });
// spreads[i].left / .right  → 交给 <page-spread spread="{{spreads[i]}}" />
```

| 字段 | 说明 |
|---|---|
| `spreads[i].pageWidth / pageHeight / spine` | 页尺寸与书脊（20rpx 炭灰虚线），组件不写死 |
| `spreads[i].left / right` | 单页视图；奇数页末组右位为 `null` |
| `spreads[i].continuity` | `{ continuous, leftEnd, rightStart, note }`；右页非文字页时 `continuous = null` |
| `page.layers[]` | `[{key:'bg',z:0},{key:'text',z:1},{key:'element',z:2}]` |
| `page.bg / bgCss / bgInsetTop` | 背景描述符、内联 CSS、顶部偏移 |
| `page.textureOpacity` | 纸纹透明度（已钳制 6~10） |
| `page.lines[]` | 逐行视图：`key / text / style / geometry / globalStart / globalEnd` |
| `page.elements[]` | 元素视图：`component / placeholder / style / geometry / crop / payload` |
| `page.contentBox` | 文本区（留白盒），用于校验内容不贴边 |

`render.RENDER_VERSION = 'render_v1'`：视图结构或层序变化时必须递增。

## 6. 5 类背景

| type | 标签 | 绘制方式 | 备注 |
|---|---|---|---|
| `grid` | 方格 | 两层 `linear-gradient` + `background-size` | `gridSize` 默认 32，钳制 [16, 64] |
| `line` | 横线 | `repeating-linear-gradient` | `lineGap` 默认 44.8（28rpx × 1.6），钳制 [24, 96]，`insetTop = marginY` |
| `kraft` | 牛皮纸 | 底色 `#D9BFA0` + 45° 纤维纹理 | |
| `plain` | 纯色 | 只有底色 | |
| `gradient` | 渐变 | `linear-gradient(angle, from, to)` | `to` 默认 `#E6EEF2`，`angle` 默认 135，钳制 [0, 360] |

未知 type / 非法 color 一律兜底为 `plain` + 纸色 `#F8F5EE`，并打 `fallback` / `fallbackReason`，**绝不抛错阻塞渲染**。

## 7. 遗留与下一步

- **视觉验收未做**：本轮只有 Node 单测 + 静态契约测试，5 类背景观感、纸纹强度、中缝虚线效果需模拟器 / 真机确认（ISSUE-33 性能与观感）。
- **贴纸为占位**：`stickers` 集合的真实图片地址（`bakedFileId`）未接入，`element-sticker` 只画虚线占位块；`crop` 已透传到视图但未做裁切渲染。
- **未支持类型**：`frame` / `divider` / `dateStamp` 走占位。
- **`gridSize` / `lineGap` 暂用默认值**：布局引擎的 `resolveBg` 只透传 `type` / `color`，风格包的网格尺寸要等 ISSUE-20 风格包引擎接入。
- **长内容需虚拟化**：20000 字 = 154 页 = 77 组双页，一次性全量渲染会卡；翻页与虚拟列表属 ISSUE-09 / ISSUE-10。
- **日期标签未渲染**：页视图带 `date`，但本轮不画日期标签（无内容日期不显示日期的规则由布局层保证）。

## 8. 复现方式

```bash
cd miniprogram
node core/render/__tests__/background.test.js   # 34
node core/render/__tests__/elements.test.js     # 33
node core/render/__tests__/spread.test.js       # 38
node core/render/__tests__/index.test.js        # 6
node core/render/__tests__/components.test.js   # 32
```
