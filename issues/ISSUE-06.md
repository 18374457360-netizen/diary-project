# ISSUE-06｜书页渲染器（双页并排）

## 做什么

实现 page-spread（双页容器 + 书脊装订线）与 page-renderer（纸色 + 纸纹 + 5 类背景 + 文字区间渲染 + 元素渲染）。文字可跨中缝连续渲染；图片/视频/语音/贴纸/文本框一律渲染在单页 32rpx 留白以内。

## 涉及文件 / 模块

components/page-spread / page-renderer / element-image / element-video / element-audio / element-sticker / element-textbox

## 验收标准

① 一组双页正确渲染，左页文字续到右页、中缝处连续；② 5 种背景（方格/横线/牛皮纸/纯色/渐变）可切换；③ 四周 32rpx 留白、内容不贴边；④ 文字/元素/背景三层叠放顺序正确；⑤ 纸纹透明度 6%~10% 不抢内容

## 依赖

02, 05

---

- 优先级：**P0**｜里程碑：**M2**｜编号：ISSUE-06
- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`
