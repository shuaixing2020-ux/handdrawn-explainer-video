#!/usr/bin/env python3
"""把逐句旁白 wav 合并成一条 narration.wav，并按采样位置生成字幕时间轴。

输入:
  audio/sentences.json   {"initialSilenceSec": 0.9,
                          "sentences": [{"text": "...", "file": "../audio/sentences/s01.wav", "pauseAfterSec": 0.3}, ...]}
                        （file 相对 sentences.json 所在目录；pauseAfterSec 省略时按 0.3 秒）
  逐句 wav              任意采样率/声道，脚本统一解码成 48kHz 立体声

输出（默认 audio/voice-v1/）:
  narration.wav          48kHz 立体声 PCM16
  captions.json          [{text, startSec, endSec, timingSource: "sentence-audio"}]
                         ← src/scene.js 和 make_subtitles.py 都读这个文件
  narration.json         {text, audioFile, captions}
  subtitle-timing.json   采样级时间轴 + 每句音频/文本 sha256

时间轴方法: sentence-audio-sample-clock（startSec = startSample / 48000），
也就是"每句从哪一帧采样开始"，不靠语音识别猜时间，句子边界精确到采样。

用法: python3 scripts/merge_narration.py [--sentences audio/sentences.json] [--out audio/voice-v1]
"""
import argparse
import hashlib
import json
import math
import os
import subprocess
import sys
import wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAMPLE_RATE = 48000
CHANNELS = 2
BYTES_PER_FRAME = CHANNELS * 2
DEFAULT_PAUSE = 0.3


def decode(path):
    """用 ffmpeg 把任意 wav 解码成 48kHz 立体声 s16le 原始字节。"""
    result = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-f", "s16le", "-acodec", "pcm_s16le",
         "-ac", str(CHANNELS), "-ar", str(SAMPLE_RATE), "-"],
        capture_output=True)
    if result.returncode != 0:
        sys.exit(f"解码失败: {path}\n{result.stderr.decode('utf-8', 'replace')}")
    return result.stdout


def main():
    parser = argparse.ArgumentParser(description="合并逐句旁白并生成字幕时间轴")
    parser.add_argument("--sentences", default=os.path.join(ROOT, "audio", "sentences.json"))
    parser.add_argument("--out", default=os.path.join(ROOT, "audio", "voice-v1"))
    args = parser.parse_args()

    if not os.path.isfile(args.sentences):
        sys.exit(f"找不到 {args.sentences}\n先写旁白：每句一条 text，file 指向逐句 wav，pauseAfterSec 是句后停顿秒数。")
    spec = json.load(open(args.sentences, encoding="utf-8"))
    sentences = spec.get("sentences") or []
    if not sentences:
        sys.exit("sentences.json 里没有 sentences")
    base = os.path.dirname(os.path.abspath(args.sentences))
    initial = float(spec.get("initialSilenceSec", 0.9))

    chunks = []          # (bytes, 句子信息)
    timeline = []
    cursor = int(round(initial * SAMPLE_RATE))
    chunks.append(b"\x00" * (cursor * BYTES_PER_FRAME))   # 开头静音
    for index, item in enumerate(sentences, start=1):
        path = item.get("file")
        if not path:
            sys.exit(f"第 {index} 句缺少 file 字段")
        path = path if os.path.isabs(path) else os.path.normpath(os.path.join(base, path))
        if not os.path.isfile(path):
            sys.exit(f"第 {index} 句的音频不存在: {path}\n逐句生成旁白后再运行本脚本。")
        raw = decode(path)
        frames = len(raw) // BYTES_PER_FRAME
        if frames == 0:
            sys.exit(f"第 {index} 句的音频是空的: {path}")
        start_sample, end_sample = cursor, cursor + frames
        timeline.append({
            "sentence": index,
            "file": os.path.relpath(path, os.path.dirname(os.path.abspath(args.out))),
            "audioSha256": hashlib.sha256(raw).hexdigest(),
            "textSha256": hashlib.sha256(item["text"].encode("utf-8")).hexdigest(),
            "startSample": start_sample,
            "endSample": end_sample,
            "sampleFrames": frames,
        })
        chunks.append(raw)
        pause = float(item.get("pauseAfterSec", DEFAULT_PAUSE))
        cursor = end_sample + int(round(pause * SAMPLE_RATE))
        chunks.append(b"\x00" * (int(round(pause * SAMPLE_RATE)) * BYTES_PER_FRAME))

    audio = b"".join(chunks)
    os.makedirs(args.out, exist_ok=True)
    wav_path = os.path.join(args.out, "narration.wav")
    with wave.open(wav_path, "wb") as handle:
        handle.setnchannels(CHANNELS)
        handle.setsampwidth(2)
        handle.setframerate(SAMPLE_RATE)
        handle.writeframes(audio)

    captions = [{
        "text": item["text"],
        "startSec": row["startSample"] / SAMPLE_RATE,
        "endSec": row["endSample"] / SAMPLE_RATE,
        "timingSource": "sentence-audio",
    } for item, row in zip(sentences, timeline)]
    json.dump(captions, open(os.path.join(args.out, "captions.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=2)
    json.dump({"text": "".join(item["text"] for item in sentences), "audioFile": "narration.wav", "captions": captions},
              open(os.path.join(args.out, "narration.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    duration = len(audio) / BYTES_PER_FRAME / SAMPLE_RATE
    json.dump({
        "schemaVersion": 1,
        "method": "sentence-audio-sample-clock",
        "sampleRate": SAMPLE_RATE,
        "sampleFrames": len(audio) // BYTES_PER_FRAME,
        "durationSec": duration,
        "audioSha256": hashlib.sha256(audio).hexdigest(),
        "speechContentVerified": False,
        "speechOnsetsDetected": False,
        "sentences": timeline,
    }, open(os.path.join(args.out, "subtitle-timing.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)

    fps = 24
    config_path = os.path.join(ROOT, "video-config.json")
    if os.path.isfile(config_path):
        fps = json.load(open(config_path, encoding="utf-8")).get("fps", fps)
    print(f"合并 {len(sentences)} 句 → {wav_path}")
    print(f"总时长 {duration:.3f}s（开头静音 {initial}s）")
    print(f"最后一句结束于 {captions[-1]['endSec']:.3f}s")
    print(f"video-config.json 的 frames 建议设为 {math.ceil((duration + 1.0) * fps)}（含 1 秒片尾留白，{fps}fps）")


if __name__ == "__main__":
    main()
