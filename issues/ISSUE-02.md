# ISSUE-02｜设计 Token 与手绘基础组件

## 做什么

把 UI 设计 Token 落成 app.wxss 变量 + core/theme/tokens.js；实现纸纹背景组件（Canvas 噪点平铺，透明度 6%~10%）；实现手绘基础组件替换原生控件：hd-button / hd-input / hd-dialog / hd-switch / hd-slider / color-swatches；手绘不完美线条用 Canvas 抖动路径或预生成九宫格边框图。

## 涉及文件 / 模块

app.wxss / core/theme/tokens.js / components/paper-bg / hd-button / hd-input / hd-dialog / hd-switch / hd-slider / color-swatches / 组件演示页

## 验收标准

① 演示页展示全部基础组件且符合规范（无纯黑、无直角、无硬阴影、无胶囊圆角）；② 按钮点击有水彩涟漪；③ 弹窗遮罩 rgba(58,55,52,0.4)；④ 开关/滑块/输入框均非系统默认样式；⑤ 色板只有预设色、无自由取色入口

## 依赖

01

---

- 优先级：**P0**｜里程碑：**M1**｜编号：ISSUE-02
- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`
