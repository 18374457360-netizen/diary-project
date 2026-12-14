# ISSUE-13｜图片录入与多图拼贴

## 做什么

相册批量上传（wx.chooseMedia）+ 相机拍照；压缩与缩略图生成（WebP）；原图与缩略图落本地并写入 elements；一页可多图拼贴；单条 ≤50 张/日；文字流排完后图片从下一页开始。

## 涉及文件 / 模块

pkg-editor/entry-edit/* / components/media-picker / core/media/image.js / core/repo/entries.js / core/layout/place.js

## 验收标准

① 一次选 9 张全部录入并生成缩略图；② 图片落在文字之后的独立页、一页可多图；③ 图片不被中缝切开；④ 超过 50 张时阻止并提示；⑤ 4000×3000 大图录入不卡顿、缩略图加载快

## 依赖

12

---

- 优先级：**P1**｜里程碑：**M3**｜编号：ISSUE-13
- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`
