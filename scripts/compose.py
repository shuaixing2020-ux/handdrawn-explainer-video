#!/usr/bin/env python3
"""把渲染帧 + 旁白 + 字幕条合成为成片（ffmpeg，不依赖 libass）。

用法:
  python3 scripts/compose.py --frames out/final/frames --output out/composed.mp4
  python3 scripts/compose.py --frames out/seg1/frames --start 0 --count 240 --output out/test.mp4   # 局部试合成
  python3 scripts/compose.py --frames out/final/frames --audio none --output out/silent.mp4          # 无旁白预览

字幕条由 scripts/make_subtitles.py 生成（out/subs/*.png + positions.json）。
输出同目录写 <output>.render-result.json 记录实际探测结果。
"""
import argparse
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--frames", default=os.path.join(ROOT, "out", "final", "frames"))
    parser.add_argument("--subs", default=os.path.join(ROOT, "out", "subs"))
    parser.add_argument("--audio", default=os.path.join(ROOT, "audio", "voice-v1", "narration.wav"),
                        help="旁白 wav；写 none 则输出无声预览")
    parser.add_argument("--output", default=os.path.join(ROOT, "out", "composed.mp4"))
    parser.add_argument("--start", type=int, default=0, help="起始帧号（局部合成用）")
    parser.add_argument("--count", type=int, default=0, help="帧数，0 表示到最后一帧")
    parser.add_argument("--crf", type=int, default=16)
    parser.add_argument("--preset", default="medium")
    args = parser.parse_args()

    config_path = os.path.join(ROOT, "video-config.json")
    if not os.path.isfile(config_path):
        sys.exit(f"找不到 {config_path}")
    config = json.load(open(config_path, encoding="utf-8"))
    positions_path = os.path.join(args.subs, "positions.json")
    if not os.path.isfile(positions_path):
        sys.exit(f"找不到 {positions_path}\n先运行: python3 scripts/make_subtitles.py {args.subs}")
    silent = args.audio.strip().lower() == "none"
    if not silent and not os.path.isfile(args.audio):
        sys.exit(f"找不到旁白: {args.audio}\n"
                 "先逐句生成 audio/sentences/sNN.wav 并写好 audio/sentences.json，再运行:\n"
                 "  python3 scripts/merge_narration.py\n"
                 "只想看画面可以加 --audio none 输出无声预览。")
    first_frame = os.path.join(args.frames, f"frame-{args.start:06d}.png")
    if not os.path.isfile(first_frame):
        sys.exit(f"找不到起始帧 {first_frame}\n先渲染: node scripts/render.mjs --out=<目录> --frames=0-{config['frames'] - 1}")

    positions = json.load(open(positions_path, encoding="utf-8"))
    strips = positions["strips"]
    fps = config["fps"]
    total = config["frames"]
    start = args.start
    count = args.count or (total - start)
    end = start + count - 1
    t_offset = start / fps

    inputs = ["-framerate", str(fps), "-start_number", str(start),
              "-i", os.path.join(args.frames, "frame-%06d.png")]
    for strip in strips:
        inputs += ["-loop", "1", "-framerate", str(fps), "-i", os.path.join(args.subs, strip["file"])]
    audio_index = len(strips) + 1
    if not silent:
        inputs += ["-i", args.audio]

    # 只保留落在本段时间范围内的字幕
    chain = []
    current = "0:v"
    used = 0
    for index, strip in enumerate(strips, start=1):
        begin = strip["startSec"] - t_offset
        finish = strip["endSec"] - t_offset
        if finish <= 0 or begin >= count / fps:
            continue
        label = f"v{used + 1}"
        chain.append(
            f"[{current}][{index}:v]overlay=0:{strip['y']}:enable='between(t,{begin:.4f},{finish:.4f})'[{label}]"
        )
        current = label
        used += 1
    if not chain:
        chain = ["[0:v]null[v1]"]
        current = "v1"

    command = ["ffmpeg", "-hide_banner", "-loglevel", "warning", "-y",
               *inputs,
               "-filter_complex", ";".join(chain),
               "-map", f"[{current}]"]
    if not silent:
        command += ["-map", f"{audio_index}:a"]
    command += ["-frames:v", str(count),
                "-c:v", "libx264", "-preset", args.preset, "-crf", str(args.crf),
                "-pix_fmt", "yuv420p", "-r", str(fps)]
    if not silent:
        command += ["-c:a", "aac", "-b:a", "192k", "-ar", "48000"]
    command += ["-t", f"{count / fps:.4f}", "-movflags", "+faststart", args.output]

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    print("ffmpeg 输入数:", len(strips) + (1 if silent else 2), "字幕叠加层:", used, "帧:", f"{start}-{end}")
    result = subprocess.run(command)
    if result.returncode != 0:
        sys.exit(f"ffmpeg 失败，退出码 {result.returncode}")

    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames,sample_rate,channels",
         "-of", "json", args.output], capture_output=True, text=True, check=True)
    info = json.loads(probe.stdout)
    video = next(s for s in info["streams"] if s["codec_type"] == "video")
    audio = next((s for s in info["streams"] if s["codec_type"] == "audio"), None)
    receipt = {
        "output": os.path.abspath(args.output),
        "frames": count,
        "frameRange": [start, end],
        "durationSec": float(info["format"]["duration"]),
        "sizeBytes": int(info["format"]["size"]),
        "video": {k: video.get(k) for k in ("codec_name", "width", "height", "r_frame_rate", "nb_frames")},
        "audio": {k: audio.get(k) for k in ("codec_name", "sample_rate", "channels")} if audio else None,
        "subtitleStrips": used,
        "captionsTotal": len(strips),
        "deliveryChecks": {
            "hasAudio": audio is not None,
            "hasBurnedCaptions": used > 0,
            "resolution": f"{video.get('width')}x{video.get('height')}",
            "fps": video.get("r_frame_rate"),
        },
    }
    receipt["deliveryReady"] = all([receipt["deliveryChecks"]["hasAudio"],
                                    receipt["deliveryChecks"]["hasBurnedCaptions"]])
    path = os.path.splitext(args.output)[0] + ".render-result.json"
    json.dump(receipt, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(json.dumps(receipt, ensure_ascii=False, indent=2))
    if not receipt["deliveryReady"]:
        print("\n注意: 缺旁白或字幕，本文件只是预览，不能交付。")


if __name__ == "__main__":
    main()
