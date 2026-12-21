# 微信小程序工程

生活多媒体手账本小程序（微信原生）。

## 目录结构

```
miniprogram/
├── app.js / app.json / app.wxss / sitemap.json
├── project.config.json            # 公共配置（appid 留空）
├── project.private.config.json    # 本地私有（不入库，填真实 AppID）
├── pages/                         # 主包（3 页，冷启动必经）
│   ├── shelf/                     # 首页 · 月度书架
│   ├── book/                      # 月度手账册 · 阅览
│   └── lock/                      # 解锁页（必须在主包）
├── pkg-editor/                    # 分包：录入与编辑
├── pkg-decor/                     # 分包：风格与素材
├── pkg-cutout/                    # 分包：抠图
├── pkg-settings/                  # 分包：设置与安全（含组件演示页）
├── components/                    # 公共组件
├── core/                          # 纯逻辑（无 UI，可单测）
│   ├── layout/                    # 布局引擎
│   ├── repo/                      # 本地仓储
│   ├── crypto/                    # KDF / AES-GCM / 恢复码
│   ├── style/                     # 风格包解析
│   └── theme/                     # 设计 Token
├── assets/                        # 字体 / 贴纸 / 封面
└── tools/                         # 自动化验收脚本
```

## 本地配置

仓库为公开仓库，AppID 不入库。在 `project.private.config.json` 填入真实 AppID：

```json
{ "appid": "<你的 AppID>" }
```

依据微信官方文档，`project.private.config.json` 中的相同设置优先级高于 `project.config.json`。

## 单测

仓储层与布局引擎为纯逻辑，可在 Node 下直接跑：

```bash
node core/repo/__tests__/repo.test.js
```

## 自动化验收

需先在开发者工具开启「设置 → 安全设置 → 服务端口」。

```bash
cd tools && npm i && node verify-mvp.js
```
