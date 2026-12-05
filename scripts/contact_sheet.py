#!/usr/bin/env python3
"""抽帧拼联系表做目视质检（看字幕有没有压画面、转场有没有穿帮）。

用法:
  # 从成片按时间点抽帧
  python3 scripts/contact_sheet.py --video out/composed.mp4 --out out/qa/sheet.jpg --times 2,8.5,30,120
  # 从帧目录等间隔抽帧
  python3 scripts/contact_sheet.py --frames out/final/frames --out out/qa/sheet.jpg --every 240
  # 只看底部 22%（检查字幕带）
  python3 scripts/contact_sheet.py --video out/composed.mp4 --out out/qa/bottom.jpg --times 2,8.5 --bottom

参数:
  --times   逗号分隔的秒数（--video 时用）
  --every   每隔多少帧抽一帧（--frames 时用，默认按总帧数均分 12 张）
  --count   抽多少张（--frames 且不给 --every 时默认 12）
  --cols    每行几张，默认 4
  --width   单格宽度，默认 480
  --bottom  只保留每格底部 22% 的画面
  --crop    只保留每格的某个区域 "x,y,w,h"（像素，基于原始画面）
"""
import argparse
import glob
import json
import os
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = os.path.join(ROOT, "public", "fonts", "NotoSansSC-Regular.otf")


def grab_video(video, seconds, tmp):
    path = os.path.join(tmp, f"t{seconds:09.3f}.png")
    result = subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{seconds:.3f}", "-i", video,
                             "-frames:v", "1", path], capture_output=True)
    if result.returncode != 0 or not os.path.isfile(path):
        sys.exit(f"抽帧失败 t={seconds}s: {result.stderr.decode('utf-8', 'replace')}")
    return path, f"{seconds:.2f}s"


def main():
    parser = argparse.ArgumentParser(description="抽帧拼联系表")
    parser.add_argument("--video")
    parser.add_argument("--frames")
    parser.add_argument("--out", default=os.path.join(ROOT, "out", "qa", "sheet.jpg"))
    parser.add_argument("--times")
    parser.add_argument("--every", type=int, default=0)
    parser.add_argument("--count", type=int, default=12)
    parser.add_argument("--cols", type=int, default=4)
    parser.add_argument("--width", type=int, default=480)
    parser.add_argument("--bottom", action="store_true")
    parser.add_argument("--crop")
    args = parser.parse_args()

    if bool(args.video) == bool(args.frames):
        sys.exit("--video 和 --frames 二选一")

    items = []   # (图片路径, 标签)
    tmp = tempfile.mkdtemp(prefix="contact-sheet-")
    if args.video:
        if not os.path.isfile(args.video):
            sys.exit(f"找不到视频: {args.video}")
        if not args.times:
            sys.exit("--video 需要 --times，例如 --times 2,8.5,30")
        for value in args.times.split(","):
            seconds = float(value)
            items.append(grab_video(args.video, seconds, tmp))
    else:
        files = sorted(glob.glob(os.path.join(args.frames, "frame-*.png")))
        if not files:
            sys.exit(f"{args.frames} 里没有 frame-*.png")
        fps = 24
        config_path = os.path.join(ROOT, "video-config.json")
        if os.path.isfile(config_path):
            fps = json.load(open(config_path, encoding="utf-8")).get("fps", 24)
        total = len(files)
        if args.every > 0:
            picks = list(range(0, total, args.every))
        else:
            picks = [min(total - 1, round(i * (total - 1) / max(1, args.count - 1))) for i in range(args.count)]
        for index in picks:
            number = int(os.path.basename(files[index])[6:12])
            items.append((files[index], f"f{number} / {number / fps:.2f}s"))

    cells = []
    for path, label in items:
        image = Image.open(path).convert("RGB")
        if args.crop:
            x, y, w, h = (int(v) for v in args.crop.split(","))
            image = image.crop((x, y, x + w, y + h))
        if args.bottom:
            image = image.crop((0, int(image.height * 0.78), image.width, image.height))
        height = round(image.height * args.width / image.width)
        cells.append((image.resize((args.width, height), Image.LANCZOS), label))

    cols = max(1, args.cols)
    rows = (len(cells) + cols - 1) // cols
    cell_h = max(cell.height for cell, _ in cells)
    label_h = 26
    sheet = Image.new("RGB", (cols * args.width, rows * (cell_h + label_h)), "#1b1b1b")
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype(FONT, 18)
    except OSError:
        font = ImageFont.load_default()
    for index, (cell, label) in enumerate(cells):
        x = (index % cols) * args.width
        y = (index // cols) * (cell_h + label_h)
        sheet.paste(cell, (x, y))
        draw.text((x + 6, y + cell_h + 3), label, font=font, fill="#f4efe4")

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    sheet.save(args.out, quality=88)
    print(f"{len(cells)} 格 → {args.out}  ({sheet.width}x{sheet.height})")


if __name__ == "__main__":
    main()
