#!/usr/bin/env python3
"""把照片处理成暖色纸上的彩铅素描，让照片能自然地落进手绘场景（photoCard 用）。

做法: CLAHE 提对比 → 颜色减淡 → 铅笔线层（dodge）→ 叠纸色和颗粒 → 轻微暗角。
参数是上一支成片验证过的默认值，改动会偏离画风，先看 references/art-style.md。

用法:
  python3 scripts/make_sketch.py <源目录> <输出目录>            # 处理源目录里所有 jpg/jpeg/png
  python3 scripts/make_sketch.py <源目录> <输出目录> --map a.jpg=b.jpg --map c.jpg=d.jpg
  python3 scripts/make_sketch.py <源目录> <输出目录> --max-side 1400 --sigma 9 --sat 0.42 --mix 0.78

依赖: numpy、opencv-python、Pillow（pip install numpy opencv-python pillow）
"""
import argparse
import os
import sys

try:
    import cv2
    import numpy as np
    from PIL import Image
except ImportError as error:
    sys.exit(f"缺少依赖: {error}\n安装: pip install numpy opencv-python pillow")

PAPER = np.array([244, 239, 228], dtype=np.float32) / 255.0   # 与 src/sketch.js 的 PAPER 一致


def sketch(path, out, max_side=1400, sigma=9.0, sat=0.42, sketch_mix=0.78):
    image = cv2.imread(path, cv2.IMREAD_COLOR)
    if image is None:
        sys.exit(f"读不出图片: {path}")
    height, width = image.shape[:2]
    scale = max_side / max(height, width)
    if scale < 1:
        image = cv2.resize(image, (int(width * scale), int(height * scale)), interpolation=cv2.INTER_AREA)
    rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    gray = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8)).apply(gray).astype(np.float32) / 255.0
    inv = 1.0 - gray
    blur = cv2.GaussianBlur(inv, (0, 0), sigma)
    dodge = np.clip(gray / np.maximum(1.0 - blur, 1e-3), 0, 1)          # 铅笔线
    lines = np.clip((dodge - 0.55) / 0.45, 0, 1) ** 1.25                # 收紧线层
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    hsv[..., 1] *= sat
    hsv[..., 2] = np.clip(hsv[..., 2] * 1.08 + 0.06, 0, 1)
    tint = cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB)
    base = tint * (1 - sketch_mix) + (tint * lines[..., None]) * sketch_mix
    base = base * 0.92 + 0.08 * lines[..., None]
    rng = np.random.default_rng(7)
    grain = rng.normal(0, 0.012, base.shape[:2]).astype(np.float32)
    result = np.clip(base * PAPER + grain[..., None], 0, 1)
    hh, ww = result.shape[:2]
    yy, xx = np.mgrid[0:hh, 0:ww]
    distance = np.sqrt(((xx - ww / 2) / (ww / 2)) ** 2 + ((yy - hh / 2) / (hh / 2)) ** 2)
    vignette = np.clip(1.0 - 0.16 * np.clip(distance - 0.55, 0, 1) ** 1.5 * 2.2, 0.72, 1)
    result = np.clip(result * vignette[..., None], 0, 1)
    Image.fromarray((result * 255).astype(np.uint8)).save(out, quality=92)
    print(out, result.shape[1], "x", result.shape[0])


def main():
    parser = argparse.ArgumentParser(description="照片 → 暖纸彩铅素描")
    parser.add_argument("src")
    parser.add_argument("dst")
    parser.add_argument("--map", action="append", default=[], metavar="源=目标", help="只处理指定文件，可重复")
    parser.add_argument("--max-side", type=int, default=1400)
    parser.add_argument("--sigma", type=float, default=9.0)
    parser.add_argument("--sat", type=float, default=0.42)
    parser.add_argument("--mix", type=float, default=0.78)
    args = parser.parse_args()

    os.makedirs(args.dst, exist_ok=True)
    if args.map:
        jobs = []
        for pair in args.map:
            if "=" not in pair:
                sys.exit(f"--map 需要 源=目标 的形式: {pair}")
            source, target = pair.split("=", 1)
            jobs.append((source, target))
    else:
        names = sorted(n for n in os.listdir(args.src) if n.lower().endswith((".jpg", ".jpeg", ".png")))
        if not names:
            sys.exit(f"{args.src} 里没有 jpg/jpeg/png")
        jobs = [(name, name) for name in names]

    for source, target in jobs:
        sketch(os.path.join(args.src, source), os.path.join(args.dst, target),
               args.max_side, args.sigma, args.sat, args.mix)


if __name__ == "__main__":
    main()
