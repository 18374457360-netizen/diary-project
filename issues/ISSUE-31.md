# ISSUE-31｜回收站

## 做什么

软删除（deleted + deletedAt）；回收站页列出误删的日记与贴纸；支持恢复与彻底删除；保留 30 天占存储可手动清空；云函数定时任务物理清理超期数据。

## 涉及文件 / 模块

pkg-settings/recycle/* / core/repo/entries.js / stickers.js / cloudfunctions/recycle-clean

## 验收标准

① 删除的日记/贴纸出现在回收站；② 恢复后回到原日期或贴纸库；③ 彻底删除后不可恢复；④ 超 30 天条目被定时任务清理；⑤ 回收站占用空间有显示

## 依赖

04, 12

---

- 优先级：**P2**｜里程碑：**M6**｜编号：ISSUE-31
- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`
