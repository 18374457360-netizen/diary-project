#!/usr/bin/env python3
"""读取 issues/*.md，批量创建为真正的 GitHub Issue。

与 scripts/issues.py 的区别：数据源是仓库里的 Markdown 文件本身，
而非脚本内置元组，便于 Markdown 更新后重新同步。

用法：
  python3 scripts/create_issues_from_md.py --dry     # 预览，不写远端
  python3 scripts/create_issues_from_md.py           # 正式创建

Token 来源（按优先级）：
  1. 环境变量 GITHUB_TOKEN
  2. macOS 钥匙串服务名 github-pat（需用户授权弹窗）
"""
import argparse
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

OWNER = "18374457360-netizen"
REPO = "diary-project"
API = "https://api.github.com"
REPO_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ISSUES_DIR = os.path.join(REPO_DIR, "issues")

# 标签配色沿用 UI 规范的淡水彩体系，避免高饱和
LABELS = {
    "P0": ("C87870", "阻塞级，必须先做"),
    "P1": ("D8A868", "核心体验"),
    "P2": ("87A8B8", "可后置"),
    "M1": ("C8C2B8", "里程碑 1｜地基可用"),
    "M2": ("C8C2B8", "里程碑 2｜阅览闭环"),
    "M3": ("C8C2B8", "里程碑 3｜录入闭环"),
    "M4": ("C8C2B8", "里程碑 4｜好看"),
    "M5": ("C8C2B8", "里程碑 5｜抠图"),
    "M6": ("C8C2B8", "里程碑 6｜安全与导出"),
    "M7": ("C8C2B8", "里程碑 7｜可提审"),
}


def get_token():
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        return token.strip()
    try:
        out = subprocess.run(
            ["security", "find-generic-password", "-s", "github-pat", "-w"],
            capture_output=True, text=True, timeout=120,
        )
        if out.returncode == 0 and out.stdout.strip():
            return out.stdout.strip()
    except subprocess.TimeoutExpired:
        sys.exit("钥匙串读取超时：请在 macOS 弹窗中点击「始终允许」后重试")
    except FileNotFoundError:
        pass
    sys.exit("未找到 Token：请设置 GITHUB_TOKEN 或在钥匙串中创建服务名为 github-pat 的条目")


def api(method, path, token, payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(f"{API}{path}", data=data, method=method)
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    req.add_header("User-Agent", "diary-project-issue-creator")
    if data:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            body = r.read().decode("utf-8")
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")
        raise RuntimeError(f"HTTP {e.code} {method} {path}: {detail[:300]}") from e


def parse_md(path):
    """解析 Issue Markdown：标题取 H1，正文去掉 H1，标签取末尾元信息行。"""
    with open(path, encoding="utf-8") as f:
        raw = f.read()

    lines = raw.splitlines()
    title = ""
    body_start = 0
    for i, line in enumerate(lines):
        if line.startswith("# "):
            title = line[2:].strip()
            body_start = i + 1
            break
    if not title:
        raise ValueError(f"{os.path.basename(path)}: 未找到 H1 标题")

    body = "\n".join(lines[body_start:]).strip()

    m = re.search(r"优先级：\*\*(\w+)\*\*｜里程碑：\*\*(M\d+)\*\*", raw)
    labels = [m.group(1), m.group(2)] if m else []

    m_id = re.match(r"ISSUE-(\d+)｜", title)
    issue_id = m_id.group(1) if m_id else os.path.basename(path).replace(".md", "")

    return {"id": issue_id, "title": title, "body": body, "labels": labels, "file": path}


def ensure_labels(token, dry=False):
    existing = {l["name"] for l in api("GET", f"/repos/{OWNER}/{REPO}/labels?per_page=100", token)}
    created = []
    for name, (color, desc) in LABELS.items():
        if name in existing:
            continue
        if dry:
            print(f"[dry] 将创建标签 {name} (#{color})")
            continue
        api("POST", f"/repos/{OWNER}/{REPO}/labels", token,
            {"name": name, "color": color, "description": desc})
        created.append(name)
    return created


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true", help="预览，不写远端")
    ap.add_argument("--token-file", help="从文件读取 Token（避免钥匙串弹窗）")
    args = ap.parse_args()

    if args.token_file:
        with open(args.token_file, encoding="utf-8") as f:
            os.environ["GITHUB_TOKEN"] = f.read().strip()

    files = sorted(
        (os.path.join(ISSUES_DIR, f) for f in os.listdir(ISSUES_DIR) if f.endswith(".md")),
        key=lambda p: int(re.search(r"(\d+)", os.path.basename(p)).group(1)),
    )
    if not files:
        sys.exit(f"未找到 Issue 文件：{ISSUES_DIR}")

    parsed = [parse_md(p) for p in files]
    print(f"解析到 {len(parsed)} 个 Issue 文件")

    if args.dry:
        for it in parsed:
            print(f"  [{it['id']}] {it['title']}  labels={it['labels']}  body={len(it['body'])}字")
        print("\n[dry] 未写远端。")
        return

    token = get_token()
    me = api("GET", "/user", token)
    print(f"认证身份：{me.get('login')}")

    created_labels = ensure_labels(token)
    print(f"标签：新建 {len(created_labels)} 个 {created_labels if created_labels else ''}")

    # 幂等：已存在的同名 Issue 跳过
    existing = api("GET", f"/repos/{OWNER}/{REPO}/issues?state=all&per_page=100", token)
    existing_titles = {i["title"] for i in existing}
    if existing_titles:
        print(f"远端已有 {len(existing_titles)} 个 Issue，将跳过同名项")

    ok, skip, fail = [], [], []
    for it in parsed:
        if it["title"] in existing_titles:
            skip.append(it["title"])
            print(f"⏭  已存在，跳过：{it['title']}")
            continue
        try:
            data = api("POST", f"/repos/{OWNER}/{REPO}/issues", token, {
                "title": it["title"], "body": it["body"], "labels": it["labels"],
            })
            ok.append((data["number"], it["title"]))
            print(f"✅ #{data['number']} {it['title']}")
        except RuntimeError as e:
            fail.append((it["title"], str(e)))
            print(f"❌ {it['title']}\n   {e}")

    print(f"\n完成：创建 {len(ok)}｜跳过 {len(skip)}｜失败 {len(fail)}")
    if ok:
        print(f"https://github.com/{OWNER}/{REPO}/issues")
    if fail:
        sys.exit(1)


if __name__ == "__main__":
    main()
