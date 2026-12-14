# ISSUE-28｜密码、恢复码与生物解锁

## 做什么

首次进入设置密码 → 端侧 KDF（PBKDF2-SHA256，210000 次）派生主密钥；注册生成 12 位恢复码并强制确认保存；users 只存 KDF 盐、KDF 参数、密码校验值、恢复码哈希，不存密码与密钥；指纹面容走 wx.startSoterAuthentication；后台返回延时自动上锁；忘记密码且无恢复码 = 数据永久不可恢复须明示。

## 涉及文件 / 模块

pages/lock/* / pkg-settings/settings/* / core/crypto/kdf.js / recovery.js / verifier.js / core/repo/users.js

## 验收标准

① 设置密码后冷启动需解锁；② 恢复码可解锁并重设密码；③ 无恢复码忘记密码时明确提示数据不可恢复（不做后门）；④ 指纹面容可用且失败可回退密码；⑤ 后台 30 秒后返回需重新解锁；⑥ 数据库中无密码明文无密钥

## 依赖

04

---

- 优先级：**P1**｜里程碑：**M6**｜编号：ISSUE-28
- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`
