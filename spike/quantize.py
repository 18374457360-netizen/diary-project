#!/usr/bin/env python3
"""动态 int8 量化，检验能否压进 2MB 分包上限。用法: python3 quantize.py <in.onnx> <out.onnx>"""
import sys, os
from onnxruntime.quantization import quantize_dynamic, QuantType

src, dst = sys.argv[1], sys.argv[2]
quantize_dynamic(model_input=src, model_output=dst, weight_type=QuantType.QUInt8)
print(f"源: {os.path.getsize(src)/1024/1024:.2f} MB")
print(f"量化后: {os.path.getsize(dst)/1024/1024:.2f} MB")
print(f"压缩比: {os.path.getsize(src)/os.path.getsize(dst):.2f}x")
