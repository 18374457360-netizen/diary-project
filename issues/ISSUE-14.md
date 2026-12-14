# ISSUE-14｜语音录入与播放卡片

## 做什么

长按录音（wx.getRecorderManager）；试听、重录、删除；录音后生成归一化振幅数组 waveform，渲染手绘风格波形 + 时长的播放卡片；卡片固定单页不可跨页；单条 ≤10 条/日、每条 ≤5 分钟。

## 涉及文件 / 模块

pkg-editor/entry-edit/* / components/element-audio / components/voice-recorder / core/media/audio.js

## 验收标准

① 长按录音→停止→生成卡片→可播放；② 重录后旧文件被清理；③ 卡片在页内完整显示不跨中缝；④ 超 5 分钟自动停止并提示；⑤ 卡片样式符合水彩手绘规范

## 依赖

12

---

- 优先级：**P1**｜里程碑：**M3**｜编号：ISSUE-14
- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`
