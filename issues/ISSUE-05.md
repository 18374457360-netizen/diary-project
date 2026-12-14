# ISSUE-05｜布局引擎 v1：文字流分页与跨页

## 做什么

实现纯函数 layout(entry, style, pageSpec) → LayoutResult：逐段落逐行测量按页填充、输出每页 textRange；长文字连续多组双页续排无页数上限；文字不足一页保留留白；标点避头尾、段落末行不落单字；有内容日期至少一面；无内容日期不生成页不显示日期；带 engineVersion。页规格常量：每页宽 360rpx、默认 TN 1:1.9。

## 涉及文件 / 模块

core/layout/measure.js / paginate.js / place.js / index.js / constants.js / core/layout/__tests__/* / pages/debug-layout（可视化调试页）

## 验收标准

① 单测：10 字/行 × 13 行 ≈ 130 字/页容量计算正确；② 调试页输入 500/3000/20000 字，页数与 textRange 连续无缺口无重叠；③ 段落末行不出现单字；④ 文字不足一页时留白保留；⑤ 删掉中间一段后重排，后续页正确前移；⑥ 同一输入输出稳定可复现

## 依赖

04

---

- 优先级：**P0**｜里程碑：**M1**｜编号：ISSUE-05
- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`
