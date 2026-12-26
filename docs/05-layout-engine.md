# ISSUE-05｜布局引擎 v1：核心结论与可复用经验

> 状态：**已完成**（提交 `3244912`，2026-12-26）
> 结论摘要：纯函数 `layout(entry, style, pageSpec) → LayoutResult` 已落地，不依赖 `wx.*` 与 Canvas，Node 中可直接单测；**172 项单测全绿**；TN 规格 **130 字/页**（10 字/行 × 13 行），500 / 3000 / 20000 字 → **4 / 24 / 154 页**，`textRange` 无缺口无重叠；单次 `layout(20000 字)` ≈ **6.7 ms**。
> 完整过程记录见 Issue #5 评论；本文只留核心结论与可复用经验。

---

## 1. 页规格与容量推导（常量，改动前先看这里）

| 项 | TN（默认） | A5（备选） | 来源 |
|---|---|---|---|
| 页宽 / 页高 | 360 / 684 rpx | 360 / 509 rpx | PRD 9.4，比例 1:1.9 / 1:1.414 |
| 留白 marginX / marginY | 32 / 40 rpx | 32 / 40 rpx | PRD 9.4 |
| 文本区 | 296 × 604 rpx | 296 × 429 rpx | 宽高各减两倍留白 |
| 正文字号 / 行高 | 28 rpx / 1.6 | 28 rpx / 1.6 | PRD 9.3 |
| 每行字数 | ⌊296 ÷ 28⌋ = **10** | **10** | 10.57 向下取整 |
| 每页行数 | ⌊604 ÷ 44.8⌋ = **13** | ⌊429 ÷ 44.8⌋ = **9** | 行高 = 28 × 1.6 = 44.8 |
| 每页容量 | **130 字** | **90 字** | 与 PRD「A5 ≈90 字/页」吻合 |

**行高必须取 1.6，不能取 1.8**：PRD 9.3 写 1.6，6.3 的 `defaultStyle` 示例写 1.8，两者冲突。只有 1.6 能让「13 行 ≈ 130 字/页」成立，1.8 只有 11 行。已按 1.6 定稿。

A5 的 90 字/页与 PRD 独立给出的数值吻合，交叉验证了 marginX 32 / marginY 40 这组常量是对的。

## 2. 六条不变量（写成单测断言，改引擎时必须保持）

1. **`textRange` 链连续**：相邻文字页 `page[i].blockEnd/offsetEnd === page[i+1].blockStart/offsetStart`，无缺口、无重叠。
2. **行是原子单位**：一行文字不会被拆到两页；段落可跨页。
3. **标点避头尾**：禁首字符不出现在行首，禁尾字符不出现在行尾。
4. **段落末行不落单字**：末行仅 1 字且段落 ≥2 行时触发回退。
5. **留白保留**：文字不足一页不填充、不拉伸、不新增页。
6. **可复现**：同一输入两次调用输出深度相等，不修改入参；空 entry → `pages: []`，有内容 → 至少 1 页。

## 3. 关键技术决策（可复用经验）

| # | 决策 | 理由 |
|---|---|---|
| D1 | **字宽表用 em 相对值 + 分类表，不依赖 Canvas** | Canvas `measureText` 在 Node / 模拟器 / 真机三端结果不一致，会让分页不可复现。字宽表是经验拟合，偏差约 ±5%，跨端一致优先于像素精确 |
| D2 | **引擎是排版的唯一权威**，除 `textRange` 外额外输出逐行 `lines[]` | 字宽表有 ±5% 偏差。若渲染层自行折行，引擎算出的页与实际渲染会错行；按行渲染则偏差只表现为右侧留白不均，不会错行或跨页错位 |
| D3 | **按高度预算填页**，而不是按「每页 13 行」计数 | 段落可有独立 fontSize / lineHeight，页容量必须用剩余高度累加 |
| D4 | **避头尾用「推字下行」**，不用悬挂标点 | 悬挂标点会压进 32rpx 留白，违反 PRD 9.4「内容不顶到书页边缘」 |
| D5 | **媒体页 `textRange: null`**，排在全部文字页之后 | 规则 4「文字跨页后媒体全部另起新页」；同时让「文字页 textRange 连续」这条不变量保持干净 |
| D6 | **元素收敛优先级：完整落在页内 > 等比 > 最小边长 40rpx** | 规则 8「元素必须完整落在一面内」是硬要求；抬回 40rpx 必然越界 |
| D7 | **`spreads` 奇数页末组右位为 `null` 占位** | 不伪造空白页，符合规则 6「无内容不占位」 |
| D8 | **2 万字软上限不硬拦**，只在 `warnings` 里给 `TEXT_SOFT_MAX` | 硬拦会打断用户输入；软上限只提示不阻断 |

## 4. 踩坑记录

1. **缩放后强制抬回最小边长会越界** —— 10000×10 的极端比例等比缩到 296 宽后高只剩 0.296rpx，抬回 40rpx 必然溢出安全区。改为优先级「完整落在页内 > 等比 > 最小边长」。最小边长只在**缩放前**作用于输入。
2. **旋转元素必须按 AABB 校验越界**，不能拿未旋转的 box 判断，否则旋转后四角会压出安全区。
3. **pageHint 指定的中间空页要保留序号** —— 用户显式指定的页不能被后续自动装箱的页挤掉位置。
4. **硬换行末行的单字不修** —— 软断行末行单字从上一行借 1 字；硬换行是用户显式意图，保留原样。
5. **测试期望算错两处**（391 字实为 4 页；极端比例实为 250:1 而非 1000:1）—— 写断言前先用容量公式手算一遍，别凭直觉估。

## 5. 接口速查

```js
const { layout, needsRelayout } = require('./core/layout/index.js');

const result = layout(entry, style, 'TN'); // pageSpec: 'TN' | 'A5' | 覆盖对象
```

**LayoutResult 字段**

| 字段 | 说明 |
|---|---|
| `engineVersion` | `layout_v1`。字宽表或算法任一变化都必须递增 |
| `pages[]` | `kind: 'text' \| 'media'`；文字页有 `textRange` / `lines[]` / `usedHeight`，媒体页有 `elements` / `boxes` |
| `pages[i].lines[]` | 逐行渲染数据，含页内绝对坐标与完整样式 |
| `pages[i].boxes[]` | 媒体页元素盒（已收敛到安全区内，`adjusted` 标记是否被调整） |
| `spreads[]` | 两两成组的 `pageKey` 对，末组可能右位为 `null` |
| `warnings[]` | `TEXT_SOFT_MAX` / `ELEMENT_PAGE_OVERFLOW` / `ELEMENT_ADJUSTED` / `ORPHAN_UNRESOLVED` / `KINSOKU_UNRESOLVED` |
| `stats` | `textLength` / `coveredLength` / `lineCount` / `textPageCount` / `mediaPageCount` / `pageCount` / `elementCount` |

`needsRelayout(cached, engineVersion, pageSpec)` 用于判断缓存的 LayoutResult 是否失效（引擎版本或书页规格变化）。

## 6. ⚠️ 对 ISSUE-06 的接口约定

渲染层必须按 `pages[i].lines[]` **逐行 `nowrap` 渲染，不要自行折行** —— 引擎是排版唯一权威。

- 每行已带页内绝对坐标与完整样式，渲染层只负责摆放。
- 媒体页读 `boxes[]`，不读 `textRange`。
- 缓存失效用 `needsRelayout()`，不要自己比较版本号。
- `textRange` 按 PRD 6.5 保留，仅用于渲染，**不作为操作锚点**。

## 7. 与原 Issue 描述的偏离

- **`pages/debug-layout` 未实现**，改为 `tools/layout-report.js`（Node CLI）。原因：本轮约束为不碰 WXML；验收②的 500/3000/20000 字已由 `layout.test.js` 精确断言 + CLI 报告双重覆盖。可视化调试页建议并入 ISSUE-06 一并做。
- **`place.js` 本轮为最小版** —— 只做落页分配 + 页内边界收敛 + 单页 30 上限（纯函数）。拖拽 / 回弹 / 层级等交互全部留给 ISSUE-16。

## 8. 复现方式

```bash
cd miniprogram
node core/layout/__tests__/measure.test.js    # 33
node core/layout/__tests__/paginate.test.js   # 45
node core/layout/__tests__/place.test.js      # 42
node core/layout/__tests__/layout.test.js     # 52
node tools/layout-report.js                   # 500 / 3000 / 20000 字验收报告
```

测试沿用 `core/repo/__tests__` 的写法：原生 `assert` + 自建 `test()`，直接 `node xxx.test.js`，不引入 jest 等依赖。
