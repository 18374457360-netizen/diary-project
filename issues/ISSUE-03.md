# ISSUE-03｜中文手写字体加载

## 做什么

把站酷快乐体（1.4MB，OFL 1.1）放入独立资源分包或云存储；封装 font-loader 用 wx.loadFontFace 注册字体族，失败 fallback 系统无衬线；实现封面/标题文字占位策略避免首屏闪烁；OFL 授权文本随包分发。

## 涉及文件 / 模块

assets/fonts/* / core/theme/font-loader.js / components/font-text / app.js

## 验收标准

① 封面标题与日期标签显示为站酷快乐体，正文仍为系统无衬线；② 断网/加载失败时降级为系统字体且不报错不白屏；③ 冷启动首屏无明显字体跳变；④ 包内含 OFL-ZCOOLKuaiLe.txt

## 依赖

01

---

- 优先级：**P1**｜里程碑：**M1**｜编号：ISSUE-03
- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`
