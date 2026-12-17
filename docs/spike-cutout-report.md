# ISSUE-23｜抠图模型选型与基准测试（Spike 报告）

> 状态：**部分完成**（本地基准 + 平台事实已闭环；**真机实测未完成**）
> 日期：2026-12-17
> 结论摘要：选定 **U²-Net 轻量版（u2netp.onnx，4.36 MB，Apache-2.0）**；**模型无法放进分包**，必须运行时下载到 `USER_DATA_PATH`；int8 量化不可用；真机耗时与内存数据待补。

---

## 1. 结论（先看这里）

| 验收项 | 结论 |
|---|---|
| ② 选定模型与许可 | ✅ **u2netp.onnx**（U²-Net 轻量版），上游 Apache-2.0，可商用、需保留许可声明 |
| ④ 模型体积能否放进分包 | ❌ **不能**。4.36 MB > 单分包 2 MB 上限，且量化到 2 MB 以内的两条路都走不通（见 §4） |
| ③ 低端机降级方案 | ⚠️ 已给出策略草案（§6），但**未经真机验证**，需实测后定稿 |
| ① 机型 × 体积 × 耗时 × 内存 × 质量 实测表 | ❌ **未完成**。仅有 Mac 本地 CPU 基准，真机数据缺失（见 §5、§7） |

**对 ISSUE-01（脚手架与分包）的反向影响**：抠图模型**不能**作为静态资源打进任何分包。分包方案必须预留「模型运行时下载 + 本地缓存」通道，且模型存放域名需在 `project.config.json` / 小程序后台配置 `downloadFile` 合法域名。**这一条必须在 ISSUE-01 开工前确认。**

**对 ISSUE-24（抠图推理链路接入）的反向影响**：ISSUE-24 当前写的是「WASM 推理（Worker 内运行）」，涉及文件含 `core/cutout/wasm-loader.js`。**该技术路线需修订**：

| 项 | ISSUE-24 现写法 | Spike 结论 |
|---|---|---|
| 推理方式 | WASM（ONNX → wasm） | **不需要转 WASM**。`wx.createInferenceSession` 直接加载 `.onnx` |
| 模型格式 | `.wasm` / `.wasm.br` | **`.onnx`** |
| 加载位置 | 代码包内（`pkg-cutout/models/`） | **`USER_DATA_PATH`**（运行时下载） |
| 文件 | `core/cutout/wasm-loader.js` | 改为模型下载与缓存模块（如 `core/cutout/model-loader.js`） |
| 基础库 | 受 WASM 约束（待核实） | **≥ 2.30.0** |

> 补充说明：本 Spike 未验证 WASM 路线，也未验证 Worker 内运行。`wx.createInferenceSession` 是平台原生推理接口，是否需要额外 Worker 隔离、其对主线程的影响，均需在真机实测中确认（见 §7）。

---

## 2. 平台事实（已核实官方文档）

| 事实 | 值 | 来源 |
|---|---|---|
| `wx.createInferenceSession` 起始基础库 | **2.30.0** | [官方文档](https://developers.weixin.qq.com/miniprogram/dev/api/ai/inference/wx.createInferenceSession.html) |
| 支持的模型格式 | 仅 `.onnx` | 同上 |
| 支持的模型路径 | **代码包路径** 与 **本地文件系统路径**（`wx.env.USER_DATA_PATH`） | 同上 |
| `precisionLevel` | 0~4，默认 4；0/1 用 fp16 存储与计算，2 用 fp16 存储 fp32 计算，3/4 全 fp32 | 同上 |
| `allowNPU` | 仅 iOS 有效 | 同上 |
| `allowQuantize` | 是否生成量化模型，默认 false | 同上 |
| 单个分包 / 主包体积上限 | **2 MB** | [分包加载](https://developers.weixin.qq.com/miniprogram/dev/framework/subpackages.html) |
| 整个小程序所有分包上限 | **30 MB**（服务商代开发 20 MB） | 同上 |

> ⚠️ 平台限制与 API 参数以微信官方最新文档为准，上表为 2026-12-17 核实结果。

**推论**：4.36 MB 的模型既不能进主包也不能进单个分包。唯一可行路径是**首次使用时 `wx.downloadFile` 下载到 `USER_DATA_PATH`，之后从本地文件系统路径加载**。官方文档示例代码本身就用 `${wx.env.USER_DATA_PATH}/MNIST.onnx` 这种写法，说明这是官方预期的用法。

---

## 3. 模型与许可

| 项 | 值 |
|---|---|
| 模型文件 | `u2netp.onnx` |
| 字节数 | 4,574,861（4.363 MB） |
| SHA256 | `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8` |
| 获取方式 | `danielgatis/rembg` 仓库 Release `v0.0.0` 的 `Models` 资产（该资产未提供官方 digest，故本地自行计算并记录 SHA256） |
| 上游算法 | U²-Net（xuebinqin/U-2-Net），轻量版 u2netp |
| 上游许可 | **Apache License 2.0**（已核对仓库 LICENSE 原文） |
| 分发仓库许可 | rembg 为 MIT（仅作为模型分发渠道） |
| 输入 | `[1, 3, 320, 320]` float32，NCHW；输入名 `input.1` |
| 输出 | 7 路输出，主输出 `1959`（d0），`[1, 1, 320, 320]` |
| 预处理 | 按像素最大值归一化 → ImageNet mean/std 标准化（与 rembg 一致） |

**许可义务**：Apache-2.0 允许商用与再分发，条件是随分发保留版权与许可声明、修改过的文件需标注变更。落地时需在「关于」页或随包 `LICENSE` 中保留 U²-Net 版权声明。

**未纳入候选的原因**：

| 候选 | 体积 | 排除原因 |
|---|---|---|
| `u2net.onnx` | 176 MB | 体积远超端侧可接受范围 |
| `silueta.onnx` | 44 MB | 同上 |
| `mobile_sam.encoder.onnx` | 28 MB | 需提示点交互，不符合「一键粗抠」的产品定义；体积也偏大 |
| `isnet-general-use.onnx` | 179 MB | 体积过大 |

---

## 4. 量化实验：能否把模型压进 2 MB 分包

在 Mac 上用 onnxruntime 1.16.3（Python 3.9.6）做动态量化，对比 fp32 基准的蒙版 IoU：

| 版本 | 体积 | 会话创建 | 单张推理中位 | 与 fp32 蒙版 IoU | 结论 |
|---|---|---|---|---|---|
| fp32（原始） | 4.363 MB | 127.7 ms | **550.7 ms** | — | 质量可靠，基准 |
| fp16 | 2.264 MB | 155.4 ms | 561.0 ms | 0.983 ~ 0.999（均值 0.996） | 质量几乎无损，但**仍超 2 MB**，且更慢 |
| int8（动态量化） | 1.261 MB | 237.8 ms | 751.0 ms | **0.135 ~ 0.570（均值 0.290）** | **不可用**：前景占比 99.6%~100%，等于没抠；且更慢 |

**结论：量化这条路走不通。**

- int8 动态量化后蒙版几乎全白（前景占比 0.996~1.000），完全丧失分割能力，同时推理还慢了约 36%。
- fp16 质量可用但 2.264 MB 依然超过单分包 2 MB 上限。
- 因此**不能靠量化把模型塞进分包**，必须运行时下载。

> 附带结论：fp32 与 fp16 推理耗时几乎相同（550.7 vs 561.0 ms），说明**体积不是耗时瓶颈**，算力才是。低端机降级应从输入分辨率或模型降级入手，而非继续压缩体积。

---

## 5. 本地基准（Mac，单线程 CPU）

> ⚠️ **这不是真机数据**。单线程设置是为了模拟手机单核最坏情况，但 Mac CPU 与手机 SoC 的单核性能不可直接换算，真机耗时通常显著高于此值（低端机可能 2~5 倍）。**不可作为验收依据。**

测试图 6 张（覆盖动物、植物、器物、人物），每张预热 2 次后计时 10 次：

| 测试图 | 原始尺寸 | 中位耗时 | P95 | 前景占比 |
|---|---|---|---|---|
| n01440764_tench（鱼） | 500×375 | 550.9 ms | 553.9 ms | 18.9% |
| n02123045_tabby（猫） | 335×500 | 550.7 ms | 551.8 ms | 13.5% |
| n07734744_mushroom（蘑菇） | 500×480 | 550.8 ms | 551.8 ms | 25.8% |
| n07747607_orange（橙子） | 332×500 | 550.8 ms | 552.4 ms | 33.2% |
| n07930864_cup（杯子） | 500×352 | 550.7 ms | 551.6 ms | 56.8% |
| person（人物） | 640×440 | 550.5 ms | 551.8 ms | 25.3% |

耗时与图像内容几乎无关（固定 320×320 输入），符合预期。

**质量人工评估**（样张见 `spike/results/fp32_compare/`）：

- 主体边缘干净，主体与背景对比明显时效果好。
- 杯子把手孔洞被正确镂空（说明不是简单的矩形裁切）。
- 复杂背景（如毛发细节、半透明区域）边缘偏硬，符合「粗抠即可」的产品定位。

---

## 6. 低端机降级策略（草案，待真机验证）

按优先级从高到低，逐级降级：

| 级别 | 触发条件 | 策略 |
|---|---|---|
| L0 | 默认 | fp32 模型 + `precisionLevel: 4`，320×320 输入 |
| L1 | 单张推理 > 1.5 s | 降到 `precisionLevel: 2`（fp16 存储 + fp32 计算） |
| L2 | 仍 > 3 s | 降到 `precisionLevel: 0`（全 fp16 + 近似计算） |
| L3 | 仍不可接受或加载失败 | **放弃自动抠图**，只提供手动擦除/恢复画笔（PRD 已要求该能力） |

**通用兜底**（不依赖真机数据，现在就能定）：

1. `wx.createInferenceSession` 不存在（基础库 < 2.30.0）→ 直接走 L3，不尝试加载。
2. 模型下载失败 / 会话 `onError` → 走 L3，并给出「重试下载」入口。
3. 推理超时（设 8 s 硬上限）→ 中止并走 L3，避免卡死 UI。
4. 推理必须在异步流程中跑，UI 给出明确进度态；**不得阻塞主线程**（对应 E-09：会话用完必须 `session.destroy()`，页面 `onUnload` 时清理）。

---

## 7. 未完成项（阻塞验收）

| # | 缺口 | 阻塞原因 | 需要什么 |
|---|---|---|---|
| 1 | **真机实测数据表**（机型 × 体积 × 加载耗时 × 推理耗时 × 内存峰值 × 质量评分） | 无真机；Spike 小程序工程无法在模拟器启动 | 3~5 台真机（高/中/低端 + iOS/Android），或至少先在模拟器跑通 |
| 2 | **模拟器冒烟验证**：`createInferenceSession` 实际可用性、代码包路径与 `USER_DATA_PATH` 两条加载路径、`precisionLevel` 对耗时的影响 | 工程 `appid` 为 `touristappid`，开发者工具 CLI 报错 `不存在此 AppID (code 10)` | **一个真实 AppID**（个人主体测试号即可） |
| 3 | 模型下载域名 | 运行时下载需要 HTTPS 合法域名 | 确认是否已有可用域名；个人主体小程序能否配置 `downloadFile` 合法域名需实测 |
| 4 | 内存峰值 | 未测 | 真机实测时用开发者工具的性能面板采集 |

**Spike 小程序工程已就绪**（`spike/miniprogram/`），补上 AppID 后即可直接跑：

- `pages/cutout/cutout.js` 覆盖 5 项测试：代码包路径加载、`USER_DATA_PATH` 加载、fp16 模型、端到端推理（含预处理/后处理/透明底贴纸）、`precisionLevel` 0/2/4 对比。
- 结论汇总在 `app.globalData.report`，并以 `[SPIKE_REPORT]` 前缀打到 console，便于自动化脚本抓取。
- `spike/automation/` 已装好 `miniprogram-automator`，待 AppID 就绪后写驱动脚本。

---

## 8. 复现方式

```bash
cd spike

# 1. 本地基准（需 onnxruntime + Pillow + numpy）
python3 bench.py models/u2netp.onnx results/fp32 10

# 2. 量化对比
python3 quantize.py models/u2netp.onnx models/u2netp_int8.onnx
python3 bench.py models/u2netp_int8.onnx results/int8 10

# 3. 生成 原图 | 蒙版 | 贴纸 三联对比图
python3 compare.py results/fp32 results/fp32_compare
```

模型文件未入库（见 `.gitignore`），需自行下载并校验 SHA256：

```bash
curl -L -o models/u2netp.onnx \
  https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx
shasum -a 256 models/u2netp.onnx
# 期望：309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8
```

---

## 9. 目录说明

```
spike/
├── cutout_core.py          # 预处理 / 后处理 / 贴纸合成参考实现（可一一对应移植到 JS + Canvas）
├── bench.py                # 单线程基准 + 质量样张
├── quantize.py             # 动态 int8 量化
├── compare.py              # 三联对比图生成
├── testdata/               # 6 张测试图
├── models/                 # u2netp / fp16 / int8（不入库）
├── results/                # bench.json + 贴纸样张 + 对比图
├── miniprogram/            # Spike 小程序工程（待 AppID）
└── automation/             # miniprogram-automator（node_modules 不入库）
```

---

## 10. 下一步

1. **用户提供真实 AppID** → 在模拟器跑通 `spike/miniprogram`，拿到 `precisionLevel` 与两条加载路径的实测结论。
2. **真机实测** → 补齐验收标准①的数据表，定稿 §6 降级阈值。
3. **回写 ISSUE-01** → 把「模型不进分包、运行时下载 + 本地缓存」写进脚手架方案，并确认下载域名。
4. **修订 ISSUE-24** → 把「WASM 推理」改为「`wx.createInferenceSession` 加载 `.onnx`」，模型加载位置改为 `USER_DATA_PATH`（见 §1）。
5. 上述完成后本 Issue 方可关闭。当前**不应关闭**。
