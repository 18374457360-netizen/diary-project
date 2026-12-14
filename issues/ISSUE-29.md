# ISSUE-29｜静默登录与密文备份上传

## 做什么

静默登录拿 openid（仅用于云备份归属，不收手机号昵称）；备份内容端侧 AES-256-GCM 加密后上传云存储，云端只存密文 + KDF 参数；备份元数据入 backups 集合；云数据库安全规则按 openid 隔离严禁设为 true；手动触发备份 + 关键操作后自动备份。

## 涉及文件 / 模块

cloudfunctions/init-user / backup-upload / core/crypto/aes.js / core/backup/pack.js / core/repo/backups.js / docs/db-security-rules.json

## 验收标准

① 未登录也能本地正常使用；② 备份文件在云存储中为密文（人工抽查无法解读）；③ 数据库权限按 openid 隔离、越权读取被拒绝；④ 备份记录含条目数与设备信息；⑤ 断网时备份失败有提示且不损坏本地数据

## 依赖

28

---

- 优先级：**P2**｜里程碑：**M6**｜编号：ISSUE-29
- 完整上下文见 `PRD.md` 与 `docs/开发任务拆分清单.md`
