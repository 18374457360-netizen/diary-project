# ISSUE-21｜参考图仿风格（端侧提参）

## 做什么

用户给参考图 → 端侧 Canvas 缩图 → k-means 提取主色板 → 判亮度/饱和度 → 映射最近字体/边框/版式模板 → 生成自定义风格包存入 styles（source: reference）。不生成新图、不上云、无 AI 标识义务。

## 涉及文件 / 模块

pkg-decor/style-picker/* / core/style/extract-palette.js / core/style/map-template.js / core/repo/styles.js

## 验收标准

① 上传参考图后 2 秒内生成风格包并可预览；② 生成风格配色与参考图主色一致（给出主色对比）；③ 全程无网络请求（断网可生成）；④ 风格包可保存/再编辑/删除

## 依赖

20

---

- 优先级：**P2**｜里程碑：**M4**｜编号：ISSUE-21
- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`
