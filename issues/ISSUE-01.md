# ISSUE-01｜项目脚手架与分包骨架

## 做什么

初始化微信原生小程序工程；建立目录结构（主包 3 页 + 4 个分包）；配置 app.json（分包、preloadRule、lazyCodeLoading）；sitemap.json 全部 disallow；project.config.json 区分测试/正式环境；.gitignore 排除 project.private.config.json。

## 涉及文件 / 模块

app.js / app.json / app.wxss / sitemap.json / project.config.json / .gitignore / miniprogram 全目录骨架 / cloudfunctions 骨架

## 验收标准

① 开发者工具可编译运行，主包 3 页可互跳；② 4 个分包页面可从主包进入；③ 主包体积 < 1.5MB；④ git status 干净、无敏感文件入库

## 依赖

无

---

- 优先级：**P0**｜里程碑：**M1**｜编号：ISSUE-01
- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`
