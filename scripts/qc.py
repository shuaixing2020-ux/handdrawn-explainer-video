#!/usr/bin/env python3
"""一次跑完质检：规格、帧数、字幕安全区、响度，并拼一张联系表。

用法:
  python3 scripts/qc.py --video out/final.mp4
  python3 scripts/qc.py --video out/final.mp4 --frames out/final/frames --subs out/subs

输出:
  out/qc/sheet.jpg     9 格联系表（只看这一张图就够，不用逐帧抽）
  终端 PASS / WARN 清单，最后一行 VERDICT
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                          "stream=width,height,r_frame_rate,codec_name:format=duration,size",
                          "-of", "json", path], capture_output=True, text=True).stdout
    data = json.loads(out)
    v = next((s for s in data["streams"] if s.get("width")), {})
    num, den = (v.get("r_frame_rate", "0/1").split("/") + ["1"])[:2]
    return {"width": v.get("width"), "height": v.get("height"),
            "fps": float(num) / float(den or 1), "codec": v.get("codec_name"),
            "duration": float(data["format"]["duration"]), "size": int(data["format"]["size"])}


def loudness(path):
    res = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128",
                          "-f", "null", "-"], capture_output=True, text=True).stderr
    m = re.findall(r"I:\s+(-?\d+\.\d+) LUFS", res)
    return float(m[-1]) if m else None


def contact_sheet(video, out_path, count=9, width=300):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    info = probe(video)
    total = info["duration"]
    frames = []
    for i in range(count):
        t = total * (i + 0.5) / count
        tmp = f"/tmp/_qc_{i}.png"
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-ss", f"{t:.2f}",
                        "-i", video, "-frames:v", "1", tmp, "-y"], check=True)
        frames.append((t, Image.open(tmp).convert("RGB")))
    ar = info["height"] / info["width"]
    w, h = width, int(width * ar)
    cols = 5
    rows = (count + cols - 1) // cols
    sheet = Image.new("RGB", (cols * w + (cols - 1) * 6, rows * h + (rows - 1) * 6), "white")
    for i, (t, im) in enumerate(frames):
        im = im.resize((w, h))
        ImageDraw.Draw(im).text((5, 5), f"{t:.1f}s", fill="red")
        sheet.paste(im, ((i % cols) * (w + 6), (i // cols) * (h + 6)))
    sheet.save(out_path, quality=86)
    return out_path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", default=os.path.join(ROOT, "out", "final.mp4"))
    ap.add_argument("--frames", default=None, help="帧目录，给了就核对帧号连续")
    ap.add_argument("--subs", default=os.path.join(ROOT, "out", "subs"))
    ap.add_argument("--config", default=os.path.join(ROOT, "video-config.json"))
    ap.add_argument("--out", default=os.path.join(ROOT, "out", "qc"))
    args = ap.parse_args()

    problems, notes = [], []
    cfg = json.load(open(args.config, encoding="utf-8"))
    info = probe(args.video)

    if (info["width"], info["height"]) != (cfg["width"], cfg["height"]):
        problems.append(f"画幅 {info['width']}x{info['height']} ≠ 配置 {cfg['width']}x{cfg['height']}")
    expect = cfg["frames"] / cfg["fps"]
    if abs(info["duration"] - expect) > 0.12:
        problems.append(f"时长 {info['duration']:.2f}s 与配置不符（{expect:.2f}s）")

    if args.frames and os.path.isdir(args.frames):
        names = [f for f in os.listdir(args.frames) if f.startswith("frame-")]
        nums = sorted(int(n[6:12]) for n in names)
        missing = [i for i in range(cfg["frames"]) if i not in set(nums)]
        if missing:
            problems.append(f"缺帧 {len(missing)} 张，首个 {missing[0]}")
        else:
            notes.append(f"帧数 {len(nums)} 连续无缺号")

    pos_path = os.path.join(args.subs, "positions.json")
    if os.path.isfile(pos_path):
        pos = json.load(open(pos_path, encoding="utf-8"))
        strips = pos["strips"]
        limit = pos.get("bottomLimit", int(cfg["height"] * 0.94))
        # 字幕条 PNG 自带透明内边距，直接用 y+height 会误报 8~16px；
        # 先量 PNG 里真正有笔画的下沿，量不到再退回条高。
        over = []
        for s in strips:
            bottom = s["y"] + s["height"]
            png = os.path.join(args.subs, s.get("file") or f"sub-{s['index']:02d}.png")
            if os.path.isfile(png):
                ink = Image.open(png).convert("RGBA").split()[-1].getbbox()
                if ink:
                    bottom = s["y"] + ink[3]
            if bottom > limit + 2 or s["y"] < 0:
                over.append(s)
        if over:
            problems.append(f"{len(over)} 条字幕超出安全区：{[s['index'] for s in over][:5]}")
        else:
            notes.append(f"字幕 {len(strips)} 条都在安全区内")

    lu = loudness(args.video)
    if lu is not None:
        notes.append(f"响度 {lu:.1f} LUFS")
        if lu > -9 or lu < -24:
            problems.append(f"响度 {lu:.1f} LUFS 偏离常见区间（-16 ± 4）")

    sheet = contact_sheet(args.video, os.path.join(args.out, "sheet.jpg"))
    notes.append(f"联系表 {sheet}")
    notes.append(f"{info['width']}x{info['height']} {info['fps']:.0f}fps {info['duration']:.2f}s "
                 f"{info['size'] / 1048576:.1f}MB {info['codec']}")

    for n in notes:
        print("PASS  " + n)
    for p in problems:
        print("WARN  " + p)
    print("VERDICT " + ("FAIL" if problems else "OK"))
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
