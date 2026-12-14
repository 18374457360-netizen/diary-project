# ISSUE-20｜风格包引擎与 3 套预设

## 做什么

风格包解析器（styleId + styleOverrides + pageOverrides 合并）；主题层与内容层彻底分离，换风格只改外观不动内容与元素位置；首期 3 套预设（韩系 ins / 像素风 / 日系 y2k）；风格选择页；风格作用范围仅限内页，外围 UI 恒定水彩风。

## 涉及文件 / 模块

core/style/resolve.js / core/style/presets/*.js / pkg-decor/style-picker/* / components/page-renderer

## 验收标准

① 切换风格后文字内容、图片位置、贴纸位置一律不变只有外观变；② 3 套预设视觉差异明显且内容可读；③ 风格可来回切换；④ 外围按钮弹窗不随风格变化

## 依赖

06, 18

---

- 优先级：**P1**｜里程碑：**M4**｜编号：ISSUE-20
- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`
