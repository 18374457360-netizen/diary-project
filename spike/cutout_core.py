#!/usr/bin/env python3
"""
U²-Net(p) 抠图核心流程参考实现 —— 与小程序端将要实现的逻辑一一对应。
预处理 / 推理 / 后处理三段，便于移植到 JS + Canvas。
"""
import numpy as np
from PIL import Image

SIZE = 320
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(3, 1, 1)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(3, 1, 1)


def preprocess(img: Image.Image) -> np.ndarray:
    """RGB 图 -> [1,3,320,320] float32 NCHW。rembg 的标准做法：先按 max 归一化再标准化。"""
    im = img.convert("RGB").resize((SIZE, SIZE), Image.BILINEAR)
    arr = np.asarray(im, dtype=np.float32)
    arr = arr / max(arr.max(), 1e-6)
    arr = arr.transpose(2, 0, 1)
    arr = (arr - MEAN) / STD
    return arr[None, ...].astype(np.float32)


def postprocess(d0: np.ndarray, w: int, h: int) -> np.ndarray:
    """d0 [1,1,320,320] -> 0..1 蒙版，缩放回原图尺寸。"""
    m = d0[0, 0]
    m = (m - m.min()) / max(m.max() - m.min(), 1e-6)
    m = (m * 255).astype(np.uint8)
    return np.asarray(Image.fromarray(m).resize((w, h), Image.BILINEAR))


def make_sticker(img: Image.Image, mask: np.ndarray) -> Image.Image:
    """原图 + 蒙版 -> 透明底 RGBA 贴纸。"""
    rgba = img.convert("RGBA")
    rgba.putalpha(Image.fromarray(mask))
    return rgba
