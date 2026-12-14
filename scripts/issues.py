#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
手账小程序 Issue 导入工具

用法：
  python3 scripts/issues.py export          # 导出为 issues/ISSUE-XX.md（人工审阅用）
  python3 scripts/issues.py create          # 通过 GitHub API 批量创建（需 GITHUB_TOKEN 环境变量）
  python3 scripts/issues.py create --dry    # 只打印将要创建的标题，不调用 API

依赖：仅标准库（urllib）。Token 从环境变量读取，绝不写入代码或仓库。
"""
import json
import os
import sys
import urllib.error
import urllib.request

OWNER = "18374457360-netizen"
REPO = "diary-project"
OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "issues")

# id, 标题, 优先级, 里程碑, 依赖, 做什么, 涉及文件, 验收标准
ISSUES = [
    ("01", "项目脚手架与分包骨架", "P0", "M1", "无",
     "初始化微信原生小程序工程；建立目录结构（主包 3 页 + 4 个分包）；配置 app.json（分包、preloadRule、lazyCodeLoading）；sitemap.json 全部 disallow；project.config.json 区分测试/正式环境；.gitignore 排除 project.private.config.json。",
     "app.js / app.json / app.wxss / sitemap.json / project.config.json / .gitignore / miniprogram 全目录骨架 / cloudfunctions 骨架",
     "① 开发者工具可编译运行，主包 3 页可互跳；② 4 个分包页面可从主包进入；③ 主包体积 < 1.5MB；④ git status 干净、无敏感文件入库",
     ),
    ("02", "设计 Token 与手绘基础组件", "P0", "M1", "01",
     "把 UI 设计 Token 落成 app.wxss 变量 + core/theme/tokens.js；实现纸纹背景组件（Canvas 噪点平铺，透明度 6%~10%）；实现手绘基础组件替换原生控件：hd-button / hd-input / hd-dialog / hd-switch / hd-slider / color-swatches；手绘不完美线条用 Canvas 抖动路径或预生成九宫格边框图。",
     "app.wxss / core/theme/tokens.js / components/paper-bg / hd-button / hd-input / hd-dialog / hd-switch / hd-slider / color-swatches / 组件演示页",
     "① 演示页展示全部基础组件且符合规范（无纯黑、无直角、无硬阴影、无胶囊圆角）；② 按钮点击有水彩涟漪；③ 弹窗遮罩 rgba(58,55,52,0.4)；④ 开关/滑块/输入框均非系统默认样式；⑤ 色板只有预设色、无自由取色入口",
     ),
    ("03", "中文手写字体加载", "P1", "M1", "01",
     "把站酷快乐体（1.4MB，OFL 1.1）放入独立资源分包或云存储；封装 font-loader 用 wx.loadFontFace 注册字体族，失败 fallback 系统无衬线；实现封面/标题文字占位策略避免首屏闪烁；OFL 授权文本随包分发。",
     "assets/fonts/* / core/theme/font-loader.js / components/font-text / app.js",
     "① 封面标题与日期标签显示为站酷快乐体，正文仍为系统无衬线；② 断网/加载失败时降级为系统字体且不报错不白屏；③ 冷启动首屏无明显字体跳变；④ 包内含 OFL-ZCOOLKuaiLe.txt",
     ),
    ("04", "本地数据层与仓储", "P0", "M1", "01",
     "按数据结构推导版实现本地仓储：entries（唯一键 openid+date、文字流 blocks、elements、styleId + styleOverrides、stats、软删除、乐观锁 version）、books、stickers（烘焙版+原始版+参数）、styles；提供 CRUD、唯一键去重、乐观锁冲突处理、统计冗余字段维护。",
     "core/repo/entries.js / books.js / stickers.js / styles.js / storage.js / index.js / core/repo/__tests__/*",
     "① 单测：同一天重复写入只产生一条记录；并发写入触发乐观锁冲突并正确拒绝；② stats 与实际 elements 一致；③ 软删除后不进正常查询但可从回收站查出；④ 100 条记录 + 50 张图片元数据读写耗时给出实测数字",
     ),
    ("05", "布局引擎 v1：文字流分页与跨页", "P0", "M1", "04",
     "实现纯函数 layout(entry, style, pageSpec) → LayoutResult：逐段落逐行测量按页填充、输出每页 textRange；长文字连续多组双页续排无页数上限；文字不足一页保留留白；标点避头尾、段落末行不落单字；有内容日期至少一面；无内容日期不生成页不显示日期；带 engineVersion。页规格常量：每页宽 360rpx、默认 TN 1:1.9。",
     "core/layout/measure.js / paginate.js / place.js / index.js / constants.js / core/layout/__tests__/* / pages/debug-layout（可视化调试页）",
     "① 单测：10 字/行 × 13 行 ≈ 130 字/页容量计算正确；② 调试页输入 500/3000/20000 字，页数与 textRange 连续无缺口无重叠；③ 段落末行不出现单字；④ 文字不足一页时留白保留；⑤ 删掉中间一段后重排，后续页正确前移；⑥ 同一输入输出稳定可复现",
     ),
    ("06", "书页渲染器（双页并排）", "P0", "M2", "02, 05",
     "实现 page-spread（双页容器 + 书脊装订线）与 page-renderer（纸色 + 纸纹 + 5 类背景 + 文字区间渲染 + 元素渲染）。文字可跨中缝连续渲染；图片/视频/语音/贴纸/文本框一律渲染在单页 32rpx 留白以内。",
     "components/page-spread / page-renderer / element-image / element-video / element-audio / element-sticker / element-textbox",
     "① 一组双页正确渲染，左页文字续到右页、中缝处连续；② 5 种背景（方格/横线/牛皮纸/纯色/渐变）可切换；③ 四周 32rpx 留白、内容不贴边；④ 文字/元素/背景三层叠放顺序正确；⑤ 纸纹透明度 6%~10% 不抢内容",
     ),
    ("07", "月度书架：封面与统计", "P1", "M2", "04, 06",
     "首页书架页：按年月自动生成手账本，一本一月；实体书本样式封面（24rpx 圆角）底部固定标注 XXXX年XX月；封面展示当月日记数与图片/视频/语音数量；按时间倒序、最新月份置顶；无内容空月份不展示；点击封面进入本月手账册。",
     "pages/shelf/* / core/repo/books.js / core/repo/entries.js（按月聚合）/ components/book-cover",
     "① 造 3 个月测试数据，书架按倒序展示 3 本；② 封面统计与实际 entries 聚合一致；③ 空月份不出现；④ 点击封面跳转到对应月份手账册",
     ),
    ("08", "书架空态与封面自定义", "P1", "M2", "07",
     "① 空态：新用户首次打开展示一本空日记本（非空列表），可选背景色与网格形态，或用默认；② 长按封面 → 更换封面模板、编辑封面标题（手写字体）；③ 封面自定义：模板版式（代码绘制）+ 预设色板 + 手写标题 + 装饰贴纸 + 可上传 1 张照片作底图。",
     "pages/shelf/* / components/book-cover / components/cover-editor / assets/covers/*",
     "① 清空数据后首页显示一本空日记本而非空白页；② 空态下可切换背景色与网格形态并持久化；③ 长按可改标题/换模板/改配色，保存后书架即时刷新；④ 封面标题使用手写字体",
     ),
    ("09", "手账册阅览：翻页与页边点击", "P0", "M2", "06",
     "月度手账册页：加载本月有内容日期 → 引擎生成页序列 → 双页成组展示；左右滑动/点击页边翻页（先做无动画版）；只渲染当前跨页 ±2 页其余虚拟化；单页点击操作菜单（编辑/删除/导出入口），文字页不支持单页删除需引导到文字流编辑，媒体与贴纸支持单页删除。",
     "pages/book/* / components/page-spread / components/flip-book（初版无动画）/ core/layout/index.js",
     "① 翻页顺序正确、无内容日期不占页；② 100+ 页月份滑动流畅并给出帧率/耗时实测；③ 文字页点删除时提示「文字请在编辑页按段落删除」；④ 媒体/贴纸删除后页序列正确重排；⑤ 内存中只保留 ±2 跨页渲染节点",
     ),
    ("10", "3D 翻页动画（可关闭）", "P1", "M2", "09",
     "实现全真书本 3D 翻页：书页弯曲模拟厚纸张、暖调柔和阴影（禁冷色重阴影）、时长 400–550ms；设置页提供关闭翻页动画开关，关闭后退化为瞬切。",
     "components/flip-book / pages/book / core/theme/settings.js",
     "① 动画时长与阴影符合规范；② 关闭开关后翻页瞬切且设置持久化；③ 动画过程中文字/图片不闪烁不错位；④ 中低端机型不卡顿并给出实测机型与帧率",
     ),
    ("11", "日历跳转", "P2", "M2", "09",
     "手账册内日历面板：按月展示、有内容日期打点；点击有内容日期跳到该日期首页；点击无内容日期提示「这天没有记录」并提供补写入口（跳新增页并预填日期）。",
     "components/calendar-panel / pages/book / pkg-editor/entry-edit",
     "① 日历只标记有内容的日期；② 点击有内容日期正确跳页；③ 点击无内容日期出现提示与补写入口，补写后该日期出现在标记中",
     ),
    ("12", "记录编辑：文字流与样式", "P0", "M3", "04, 05",
     "新增/编辑页核心：文字流编辑（分段、换行）；段落级样式（字号、行间距、字间距、对齐、字体颜色仅限预设色板）；心情标签选择（预设枚举）；日期选择（同日期进入即编辑已有记录，一天一条）；保存写回 entries 并触发重排；软上限 2 万字/日超出提示不硬拦。",
     "pkg-editor/entry-edit/* / components/text-flow-editor / color-swatches / mood-picker / core/repo/entries.js",
     "① 同一天再次进入是编辑已有内容、不会新建第二条；② 样式修改保存后在手账册正确渲染；③ 颜色只能从色板选；④ 输入 5000 字不卡顿且页数正确增加；⑤ 2 万字时出现软上限提示",
     ),
    ("13", "图片录入与多图拼贴", "P1", "M3", "12",
     "相册批量上传（wx.chooseMedia）+ 相机拍照；压缩与缩略图生成（WebP）；原图与缩略图落本地并写入 elements；一页可多图拼贴；单条 ≤50 张/日；文字流排完后图片从下一页开始。",
     "pkg-editor/entry-edit/* / components/media-picker / core/media/image.js / core/repo/entries.js / core/layout/place.js",
     "① 一次选 9 张全部录入并生成缩略图；② 图片落在文字之后的独立页、一页可多图；③ 图片不被中缝切开；④ 超过 50 张时阻止并提示；⑤ 4000×3000 大图录入不卡顿、缩略图加载快",
     ),
    ("14", "语音录入与播放卡片", "P1", "M3", "12",
     "长按录音（wx.getRecorderManager）；试听、重录、删除；录音后生成归一化振幅数组 waveform，渲染手绘风格波形 + 时长的播放卡片；卡片固定单页不可跨页；单条 ≤10 条/日、每条 ≤5 分钟。",
     "pkg-editor/entry-edit/* / components/element-audio / components/voice-recorder / core/media/audio.js",
     "① 长按录音→停止→生成卡片→可播放；② 重录后旧文件被清理；③ 卡片在页内完整显示不跨中缝；④ 超 5 分钟自动停止并提示；⑤ 卡片样式符合水彩手绘规范",
     ),
    ("15", "视频录入与播放卡片", "P1", "M3", "12",
     "相册短视频上传 + 相机录像；自动生成视频封面帧；卡片内播放不跳出页面；卡片强制单页完整展示；单条 ≤3 段/日、每段 ≤60 秒 ≤50MB、自动压 720p；翻页时自动暂停。",
     "pkg-editor/entry-edit/* / components/element-video / core/media/video.js",
     "① 录入后自动生成封面帧；② 卡片内可播放/暂停/拖进度；③ 卡片不跨中缝不超出留白；④ 超时长或超大小时阻止并提示；⑤ 翻页时自动暂停",
     ),
    ("16", "手动自由排版与页内吸附", "P0", "M3", "06, 13",
     "手动模式：全元素拖拽/缩放/旋转/调层级；文字仍是流式段落可整块移动但不可拖过中缝；图片与贴纸必须完整落在一面内（不跨两面、不压中缝、不骑缝），拖过中缝自动缩放或裁切回页内；贴纸可任意缩放与裁切但边界强制页内，最小 40rpx、最大不超过单页可用宽度；单页图+贴纸 ≤30 超出阻止；拖拽带回弹阻尼；pageHint 记录用户指定页序号。",
     "pkg-editor/entry-edit（手动模式）/ components/draggable-element / core/layout/place.js / core/layout/clamp.js",
     "① 元素拖到中缝被拦回页内、不跨页不骑缝；② 缩放被限制在 40rpx 与页宽之间；③ 贴纸裁切后边界完整不露残缺；④ 放第 31 个元素被阻止并提示；⑤ 层级调整生效；⑥ 手动摆放保存后刷新不丢失；⑦ 拖拽有回弹手感非瞬移",
     ),
    ("17", "图片文字批注", "P2", "M3", "13",
     "单张图片叠加多段文字批注；可调大小、颜色（预设色板）、位置、透明度、旋转；批注跟随图片移动缩放；保留原图，批注独立保存可反复修改；批注用手写字体、颜色柔和、支持半透明。",
     "pkg-editor/image-annotate/* / components/element-image / core/repo/entries.js",
     "① 一张图加 3 段批注保存后正确显示；② 修改批注后原图未被改动；③ 批注随图片缩放移动保持相对位置；④ 批注颜色仅限色板；⑤ 删除批注不影响图片本身",
     ),
    ("18", "素材库框架与代码绘制类素材", "P1", "M4", "02, 16",
     "素材中心页 + 素材选择器。分类：页面背景（方格/横线/牛皮纸/纯色/渐变信纸）、版式素材（气泡文本框/拍立得边框/圆角蒙版）、装饰素材（分割线/丝带/日期贴纸）、边框。全部用 Canvas/SVG 路径代码绘制（零授权零体积）。素材仅美化不打断日记主体结构。",
     "pkg-decor/material-center/* / components/material-picker / core/assets/draw/*.js / assets/",
     "① 5 类背景、3 类版式、3 类装饰素材全部可选用并正确渲染；② 选中后落到当前页并遵守页内吸附；③ 代码绘制素材不增加包体积（对比前后包大小）；④ 素材清单与授权清单文件一致",
     ),
    ("19", "系统贴纸素材与授权清单", "P2", "M4", "18",
     "系统贴纸插画（唯一需要外部素材的一类）：CC0 素材库筛选 + AI 生成混用；统一改色为淡水彩低饱和风格；维护 ASSETS-LICENSE.md（素材名、来源 URL、授权类型、下载日期、协议页截图存档）；AI 生成素材在关于页标注来源、不宣称手绘。",
     "assets/stickers/* / ASSETS-LICENSE.md / pkg-decor/material-center/* / pkg-settings/about/*",
     "① 首期系统贴纸 ≥40 个覆盖手账常见主题；② 每个素材在授权清单中可追溯；③ 贴纸风格与水彩手绘体系一致（低饱和、线条松弛、非写实照片风）；④ 关于页有素材来源与 AI 生成声明",
     ),
    ("20", "风格包引擎与 3 套预设", "P1", "M4", "06, 18",
     "风格包解析器（styleId + styleOverrides + pageOverrides 合并）；主题层与内容层彻底分离，换风格只改外观不动内容与元素位置；首期 3 套预设（韩系 ins / 像素风 / 日系 y2k）；风格选择页；风格作用范围仅限内页，外围 UI 恒定水彩风。",
     "core/style/resolve.js / core/style/presets/*.js / pkg-decor/style-picker/* / components/page-renderer",
     "① 切换风格后文字内容、图片位置、贴纸位置一律不变只有外观变；② 3 套预设视觉差异明显且内容可读；③ 风格可来回切换；④ 外围按钮弹窗不随风格变化",
     ),
    ("21", "参考图仿风格（端侧提参）", "P2", "M4", "20",
     "用户给参考图 → 端侧 Canvas 缩图 → k-means 提取主色板 → 判亮度/饱和度 → 映射最近字体/边框/版式模板 → 生成自定义风格包存入 styles（source: reference）。不生成新图、不上云、无 AI 标识义务。",
     "pkg-decor/style-picker/* / core/style/extract-palette.js / core/style/map-template.js / core/repo/styles.js",
     "① 上传参考图后 2 秒内生成风格包并可预览；② 生成风格配色与参考图主色一致（给出主色对比）；③ 全程无网络请求（断网可生成）；④ 风格包可保存/再编辑/删除",
     ),
    ("22", "风格二次编辑", "P2", "M4", "20",
     "风格编辑页：配色板（预设色板内）、背景类型与网格尺寸、字体组合、边框样式、贴纸风格、版式留白与对齐、装饰密度；保存为用户自定义风格包；实时预览。",
     "pkg-decor/style-edit/* / core/style/resolve.js / core/repo/styles.js",
     "① 各维度可调且实时预览；② 保存后可在风格列表中选用；③ 自定义风格包随备份走；④ 编辑不影响已有内容",
     ),
    ("23", "抠图模型选型与真机基准测试（Spike）", "P0", "M5", "01",
     "不写业务代码，只做技术验证。候选轻量显著性分割模型（U²-Net 轻量版、MobileSAM 等，许可逐款核实）；转 WASM；在 3~5 台真机（高/中/低端 + iOS/Android）测模型体积、首帧加载耗时、单张推理耗时、内存峰值、主体边缘质量；输出选型结论与低端机降级策略。",
     "docs/spike-cutout-report.md / pkg-cutout/models/（候选模型）/ scripts/convert-model.*",
     "① 报告含实测数据表（机型 × 体积 × 耗时 × 内存 × 质量评分）；② 明确选定模型与版本及许可证明；③ 给出低端机降级方案；④ 确认模型体积能放进分包",
     ),
    ("24", "抠图推理链路接入", "P1", "M5", "23",
     "图片编辑页底部工具栏独立按钮「一键抠图」→ 读取当前图片 → WASM 推理（Worker 内）→ 输出透明底 PNG + 蒙版；不修改不替换原图；全程无网络请求；失败/超时给明确提示与重试；仅用户主动点击时执行，无后台扫描。",
     "pkg-cutout/cutout/* / core/cutout/infer.js / core/cutout/wasm-loader.js / pkg-editor/image-annotate（入口按钮）",
     "① 点击后生成透明底贴纸且原图未被改动；② 断网状态下抠图正常完成；③ 人物/宠物/美食/物品/植物各测 2 张均有效；④ 低端机超时有降级提示；⑤ 推理有进度反馈不白屏",
     ),
    ("25", "抠图二次编辑与烘焙", "P1", "M5", "24",
     "抠图结果编辑页：擦除/恢复画笔（可调笔刷大小）、边缘羽化、白边/黑边/彩色描边粗细、投影阴影开关与深浅、透明度、水平翻转、自由缩放/旋转/裁切；结果烘焙成 PNG，同时保留原始透明底 PNG + 编辑参数；贴纸阴影 rgba(58,55,52,0.15) 小偏移。",
     "pkg-cutout/cutout/* / core/cutout/bake.js / core/cutout/brush.js / components/brush-canvas",
     "① 画笔可擦除多余背景、可恢复误删主体；② 羽化/描边/阴影/透明度/翻转/缩放/裁切全部生效且实时预览；③ 保存后贴纸库同时存在烘焙版、原始版、参数；④ 重新编辑基于原始版+参数不丢质量；⑤ 贴纸风格符合规范",
     ),
    ("26", "我的贴纸库", "P1", "M5", "25",
     "保存自制贴纸到我的贴纸库；贴纸库管理页（列表、预览、删除、容量提示 ≤200 张、单张 ≤1024px PNG ≤2MB）；任意手账页面手动排版中调取复用；贴纸严格单页不跨页；仅作装饰不参与主体排版；删除进回收站。",
     "pkg-decor/sticker-lib/* / core/repo/stickers.js / components/element-sticker / pkg-editor/entry-edit",
     "① 抠图保存后贴纸出现在库中；② 任意日期排版页都能调取并放置；③ 放置时遵守页内吸附不跨页；④ 满 200 张时阻止新增并提示；⑤ 删除后进回收站可恢复",
     ),
    ("27", "单页导出与水印", "P2", "M6", "06, 16",
     "单页导出高清图：Canvas 重绘整页（背景/纸纹/文字区间/所有元素/贴纸/批注）；含视频语音的页导出静态占位（视频封面帧+时长角标 / 语音波形卡片+时长）并弹窗提示；带水印右下角「手账本 · 日期」透明度 40% 不可关闭；保存到相册；分辨率 2x 宽 1080px。",
     "core/export/render-page.js / core/export/watermark.js / pages/book（导出入口）/ pkg-editor/entry-edit",
     "① 导出图与页面视觉一致（含贴纸、批注、纸纹）；② 含视频/语音的页导出为静态占位且有弹窗提示；③ 水印存在且位置透明度符合设定；④ 成功保存到相册；⑤ 导出有进度提示不卡死",
     ),
    ("28", "密码、恢复码与生物解锁", "P1", "M6", "04",
     "首次进入设置密码 → 端侧 KDF（PBKDF2-SHA256，210000 次）派生主密钥；注册生成 12 位恢复码并强制确认保存；users 只存 KDF 盐、KDF 参数、密码校验值、恢复码哈希，不存密码与密钥；指纹面容走 wx.startSoterAuthentication；后台返回延时自动上锁；忘记密码且无恢复码 = 数据永久不可恢复须明示。",
     "pages/lock/* / pkg-settings/settings/* / core/crypto/kdf.js / recovery.js / verifier.js / core/repo/users.js",
     "① 设置密码后冷启动需解锁；② 恢复码可解锁并重设密码；③ 无恢复码忘记密码时明确提示数据不可恢复（不做后门）；④ 指纹面容可用且失败可回退密码；⑤ 后台 30 秒后返回需重新解锁；⑥ 数据库中无密码明文无密钥",
     ),
    ("29", "静默登录与密文备份上传", "P2", "M6", "28",
     "静默登录拿 openid（仅用于云备份归属，不收手机号昵称）；备份内容端侧 AES-256-GCM 加密后上传云存储，云端只存密文 + KDF 参数；备份元数据入 backups 集合；云数据库安全规则按 openid 隔离严禁设为 true；手动触发备份 + 关键操作后自动备份。",
     "cloudfunctions/init-user / backup-upload / core/crypto/aes.js / core/backup/pack.js / core/repo/backups.js / docs/db-security-rules.json",
     "① 未登录也能本地正常使用；② 备份文件在云存储中为密文（人工抽查无法解读）；③ 数据库权限按 openid 隔离、越权读取被拒绝；④ 备份记录含条目数与设备信息；⑤ 断网时备份失败有提示且不损坏本地数据",
     ),
    ("30", "备份恢复流程", "P2", "M6", "29",
     "备份列表（时间、设备、条目数、大小）；选择备份 → 输入密码或恢复码解密 → 恢复到本地；恢复前冲突处理（覆盖/合并/取消）；恢复失败回滚不破坏现有本地数据；换机引导流程。",
     "pkg-settings/backup/* / core/backup/unpack.js / merge.js / cloudfunctions/backup-download",
     "① 加密备份→清空本地→恢复后数据完整一致（含贴纸、风格包、封面）；② 错误密码解密失败且不破坏本地数据；③ 恢复前有覆盖确认；④ 恢复有进度与失败回滚",
     ),
    ("31", "回收站", "P2", "M6", "04, 12",
     "软删除（deleted + deletedAt）；回收站页列出误删的日记与贴纸；支持恢复与彻底删除；保留 30 天占存储可手动清空；云函数定时任务物理清理超期数据。",
     "pkg-settings/recycle/* / core/repo/entries.js / stickers.js / cloudfunctions/recycle-clean",
     "① 删除的日记/贴纸出现在回收站；② 恢复后回到原日期或贴纸库；③ 彻底删除后不可恢复；④ 超 30 天条目被定时任务清理；⑤ 回收站占用空间有显示",
     ),
    ("32", "设置页、权限与关于页", "P2", "M6", "28",
     "设置页：密码与解锁设置、备份入口、回收站入口、权限管理（相册/相机/麦克风/写入相册的授权状态与引导）、翻页动画开关、水印说明；关于页：版本、素材来源与授权声明、AI 生成素材标注；关闭转发入口；配置用户隐私保护指引与隐私弹窗授权流程。",
     "pkg-settings/settings/* / pkg-settings/about/* / app.js / docs/privacy-guide.md",
     "① 各设置项可用且持久化；② 权限被拒时有引导页；③ 转发菜单无分享内容；④ 隐私保护指引已配置、隐私接口调用前有授权弹窗；⑤ 关于页含素材来源与 AI 生成声明",
     ),
    ("33", "性能与机型兼容", "P1", "M7", "09, 16",
     "手账册长页虚拟化验证与调优；纸纹平铺渲染开销优化；大图与缩略图策略（WebP、按需尺寸）；setData 只传变化字段并合并多次更新；定时器与事件监听清理；高/中/低端机型 + iOS/Android 兼容测试；翻页动画低端机降级。",
     "全项目（重点 pages/book、components/page-renderer、core/layout）",
     "① 给出优化前后对比指标（首屏耗时、翻页帧率、内存峰值）；② 5 台测试机全部主流程通过；③ 100 页月份翻页无明显卡顿；④ 无内存泄漏（反复进出页面内存不持续增长）",
     ),
    ("34", "提审准备与体验版验收", "P1", "M7", "全部",
     "类目与资质核对（工具类，涉及相机/麦克风/视频播放）；隐私保护指引与权限说明文案定稿；提审 checklist（含 AppID 与后端环境一致性核对）；体验版完整走查 13 个页面主流程；确认无社交入口；包体积检查；准备审核说明文案。",
     "docs/release-checklist.md / docs/privacy-guide.md / 全项目",
     "① checklist 全部勾选通过；② 体验版走通「建记录→排版→翻页→抠图→导出」主流程；③ 包体积达标；④ 无分享入口；⑤ 被驳回时按档案提审节点记录逐条整改",
     ),
]


def body_of(it):
    _id, title, pri, ms, deps, what, files, acc = it
    return (
        "## 做什么\n\n{what}\n\n"
        "## 涉及文件 / 模块\n\n{files}\n\n"
        "## 验收标准\n\n{acc}\n\n"
        "## 依赖\n\n{deps}\n\n"
        "---\n\n"
        "- 优先级：**{pri}**｜里程碑：**{ms}**｜编号：ISSUE-{_id}\n"
        "- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`\n"
    ).format(what=what, files=files, acc=acc, deps=deps, pri=pri, ms=ms, _id=_id)


def labels_of(it):
    _id, title, pri, ms, deps, *_ = it
    return [pri, ms]


def export_md():
    out = os.path.abspath(OUT_DIR)
    os.makedirs(out, exist_ok=True)
    for it in ISSUES:
        _id, title = it[0], it[1]
        path = os.path.join(out, "ISSUE-%s.md" % _id)
        with open(path, "w", encoding="utf-8") as f:
            f.write("# ISSUE-%s｜%s\n\n" % (_id, title))
            f.write(body_of(it))
    print("已导出 %d 个 Issue 到 %s" % (len(ISSUES), out))


def create(dry=False):
    token = os.environ.get("GITHUB_TOKEN")
    if not token and not dry:
        sys.exit("缺少环境变量 GITHUB_TOKEN（需要 repo 权限的 Personal Access Token）")
    url = "https://api.github.com/repos/%s/%s/issues" % (OWNER, REPO)
    for it in ISSUES:
        _id, title = it[0], it[1]
        full_title = "ISSUE-%s｜%s" % (_id, title)
        if dry:
            print("[dry] %s" % full_title)
            continue
        payload = json.dumps({
            "title": full_title,
            "body": body_of(it),
            "labels": labels_of(it),
        }).encode("utf-8")
        req = urllib.request.Request(url, data=payload, method="POST")
        req.add_header("Authorization", "Bearer %s" % token)
        req.add_header("Accept", "application/vnd.github+json")
        req.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(req) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                print("✅ #%s %s" % (data.get("number"), full_title))
        except urllib.error.HTTPError as e:
            print("❌ %s -> HTTP %s %s" % (full_title, e.code, e.read().decode("utf-8")[:200]))


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "export"
    if mode == "export":
        export_md()
    elif mode == "create":
        create(dry="--dry" in sys.argv)
    else:
        sys.exit("用法：python3 scripts/issues.py [export|create [--dry]]")
