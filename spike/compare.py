#!/usr/bin/env python3
"""生成 原图 | 蒙版 | 贴纸(棋盘格底) 三联对比图，用于人工评估抠图质量。"""
import sys, os, glob
import numpy as np
from PIL import Image, ImageDraw

indir, outdir = sys.argv[1], sys.argv[2]
os.makedirs(outdir, exist_ok=True)

def checker(w, h, cell=12):
    im = Image.new("RGB", (w, h), "#FFFFFF")
    d = ImageDraw.Draw(im)
    for y in range(0, h, cell):
        for x in range(0, w, cell):
            if (x // cell + y // cell) % 2:
                d.rectangle([x, y, x + cell - 1, y + cell - 1], fill="#D8D2C8")
    return im

files = sorted(glob.glob(os.path.join(indir, "*_sticker.png")))
for p in files:
    stem = os.path.basename(p).replace("_sticker.png", "")
    orig_path = None
    for ext in (".JPEG", ".jpg", ".png"):
        c = os.path.join(os.path.dirname(indir), "..", "testdata", stem + ext)
        if os.path.exists(c):
            orig_path = c; break
    if not orig_path:
        continue
    orig = Image.open(orig_path).convert("RGB")
    st = Image.open(p).convert("RGBA")
    W, H = orig.size
    # 统一缩放到 300 高
    scale = 300 / H
    tw = int(W * scale)
    o = orig.resize((tw, 300), Image.LANCZOS)
    s = st.resize((tw, 300), Image.LANCZOS)
    mask = Image.fromarray(np.asarray(s.split()[3])).convert("RGB")
    bg = checker(tw, 300)
    bg.paste(s, (0, 0), s)
    canvas = Image.new("RGB", (tw * 3 + 40, 340), "#F8F5EE")
    for i, im in enumerate([o, mask, bg]):
        canvas.paste(im, (i * (tw + 20), 20))
    canvas.save(os.path.join(outdir, f"{stem}_compare.png"))
    print("  ", stem, f"{W}x{H}")
