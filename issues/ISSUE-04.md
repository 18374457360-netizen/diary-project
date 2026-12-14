# ISSUE-04｜本地数据层与仓储

## 做什么

按数据结构推导版实现本地仓储：entries（唯一键 openid+date、文字流 blocks、elements、styleId + styleOverrides、stats、软删除、乐观锁 version）、books、stickers（烘焙版+原始版+参数）、styles；提供 CRUD、唯一键去重、乐观锁冲突处理、统计冗余字段维护。

## 涉及文件 / 模块

core/repo/entries.js / books.js / stickers.js / styles.js / storage.js / index.js / core/repo/__tests__/*

## 验收标准

① 单测：同一天重复写入只产生一条记录；并发写入触发乐观锁冲突并正确拒绝；② stats 与实际 elements 一致；③ 软删除后不进正常查询但可从回收站查出；④ 100 条记录 + 50 张图片元数据读写耗时给出实测数字

## 依赖

01

---

- 优先级：**P0**｜里程碑：**M1**｜编号：ISSUE-04
- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`
