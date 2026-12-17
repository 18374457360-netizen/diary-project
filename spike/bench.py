#!/usr/bin/env python3
"""本地 CPU 基准 + 产出质量样张。用法: python3 bench.py <model.onnx> <outdir> [runs]"""
import sys, os, time, glob, json
import numpy as np
import onnxruntime as ort
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cutout_core import preprocess, postprocess, make_sticker

model_path, outdir = sys.argv[1], sys.argv[2]
runs = int(sys.argv[3]) if len(sys.argv) > 3 else 10
os.makedirs(outdir, exist_ok=True)

so = ort.SessionOptions()
so.log_severity_level = 3
so.intra_op_num_threads = 1          # 单线程，模拟手机端单核最坏情况
t0 = time.perf_counter()
sess = ort.InferenceSession(model_path, so, providers=["CPUExecutionProvider"])
load_ms = (time.perf_counter() - t0) * 1000

iname = sess.get_inputs()[0].name
onames = [o.name for o in sess.get_outputs()]
print(f"模型: {os.path.basename(model_path)}  {os.path.getsize(model_path)/1024/1024:.2f} MB")
print(f"会话创建耗时: {load_ms:.0f} ms（单线程）")
print(f"输入名: {iname} | 输出数: {len(onames)} | 主输出: {onames[0]}\n")

imgs = sorted(glob.glob(os.path.join(os.path.dirname(model_path), "..", "testdata", "*")))
imgs = [p for p in imgs if p.lower().endswith((".jpg", ".jpeg", ".png"))]
results = []

for p in imgs:
    img = Image.open(p)
    w, h = img.size
    x = preprocess(img)

    # 预热 2 次后计时
    for _ in range(2):
        sess.run([onames[0]], {iname: x})
    ts = []
    for _ in range(runs):
        t = time.perf_counter()
        out = sess.run([onames[0]], {iname: x})
        ts.append((time.perf_counter() - t) * 1000)
    ts = np.array(ts)

    mask = postprocess(out[0], w, h)
    sticker = make_sticker(img, mask)
    stem = os.path.splitext(os.path.basename(p))[0]
    sticker.save(os.path.join(outdir, f"{stem}_sticker.png"))

    # 前景占比：蒙版 > 128 的像素比例，用于判断是否抠到了主体
    fg = float((mask > 128).mean())
    results.append({
        "file": os.path.basename(p), "orig": [w, h],
        "median_ms": round(float(np.median(ts)), 1),
        "p95_ms": round(float(np.percentile(ts, 95)), 1),
        "min_ms": round(float(ts.min()), 1),
        "fg_ratio": round(fg, 3),
    })
    print(f"  {os.path.basename(p):32} 中位 {np.median(ts):7.1f} ms | P95 {np.percentile(ts,95):7.1f} ms | 前景占比 {fg*100:5.1f}%")

print(f"\n单张中位耗时（单线程 CPU）: {np.median([r['median_ms'] for r in results]):.1f} ms")
json.dump({"model": os.path.basename(model_path), "size_mb": round(os.path.getsize(model_path)/1024/1024, 3),
           "session_load_ms": round(load_ms, 1), "runs": runs, "threads": 1, "results": results},
          open(os.path.join(outdir, "bench.json"), "w"), ensure_ascii=False, indent=2)
print(f"结果已写入 {outdir}/bench.json")
