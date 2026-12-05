#!/usr/bin/env python3
"""把逐句旁白 WAV 合成整条旁白，并求统一的变速系数。

- 输入：<out>/raw/sNN.wav（顺序与 audio/sentences.json 一致）
- 处理：两端静音裁剪 → 统一 atempo → 按 pauseAfterSec 拼接
- 输出：<out>/narration.wav + captions.json + sentences.json

用法:
  python3 scripts/build_voice.py --speed 1.5            # 按倍率变速
  python3 scripts/build_voice.py --target 128.0         # 锁总时长（反解 atempo）
  python3 scripts/build_voice.py --speed 1.5 --target 128.0

管停顿的倍率始终用 --speed（默认 1），--target 只改语音部分的 atempo。
"""
import argparse
import json
import os
import subprocess
import wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEAD_BASE = 0.9      # 开场留白（1× 基准）
TAIL_BASE = 2.4      # 最后一句说完后的收尾留白（1× 基准）
SR = 48000


def run(cmd):
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def trim(src, dst):
    """峰值 -45dB 以下的头尾静音裁掉，前后各留 30/60ms 呼吸。"""
    af = ("silenceremove=start_periods=1:start_silence=0.03:start_threshold=-45dB:detection=peak,"
          "areverse,"
          "silenceremove=start_periods=1:start_silence=0.06:start_threshold=-45dB:detection=peak,"
          "areverse")
    run(["ffmpeg", "-y", "-i", src, "-af", af, "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", dst])


def tempo(src, dst, a):
    run(["ffmpeg", "-y", "-i", src, "-af", f"atempo={a:.5f}", "-ar", str(SR), "-ac", "2",
         "-c:a", "pcm_s16le", dst])


def dur(path):
    with wave.open(path) as w:
        return w.getnframes() / w.getframerate()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--speed", type=float, default=1.0, help="整片倍率，管停顿与收尾留白")
    ap.add_argument("--target", type=float, default=None, help="目标总时长（秒），给了就反解 atempo")
    ap.add_argument("--out", default=os.path.join(ROOT, "audio", "voice-v2"))
    ap.add_argument("--sentences", default=os.path.join(ROOT, "audio", "sentences.json"))
    args = ap.parse_args()

    speed = args.speed if args.speed > 0 else 1.0
    lead, tail = LEAD_BASE / speed, TAIL_BASE / speed
    spec = json.load(open(args.sentences, encoding="utf-8"))
    items = spec["sentences"]
    tmp = os.path.join(args.out, "trim")
    os.makedirs(tmp, exist_ok=True)
    os.makedirs(os.path.join(args.out, "fit"), exist_ok=True)

    trimmed, durs = [], []
    for i in range(1, len(items) + 1):
        src = os.path.join(args.out, "raw", f"s{i:02d}.wav")
        dst = os.path.join(tmp, f"s{i:02d}.wav")
        trim(src, dst)
        trimmed.append(dst)
        durs.append(dur(dst))

    pauses = [float(it.get("pauseAfterSec") or 0) / speed for it in items]
    gap_sum = lead + sum(pauses) + tail
    a = (sum(durs) / (args.target - gap_sum)) if args.target else speed
    print(f"语音合计 {sum(durs):.2f}s，间隙 {gap_sum:.2f}s，atempo={a:.4f}")

    fitted, fdurs = [], []
    for i, path in enumerate(trimmed, start=1):
        dst = os.path.join(args.out, "fit", f"s{i:02d}.wav")
        tempo(path, dst, a)
        fitted.append(dst)
        fdurs.append(dur(dst))

    out_wav = os.path.join(args.out, "narration.wav")
    captions = []
    t = lead
    with wave.open(out_wav, "wb") as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(SR)

        def silence(sec):
            frame = b"\x00\x00\x00\x00"
            for _ in range(max(1, int(round(sec * SR)))):
                out.writeframesraw(frame)

        silence(lead)
        for i, path in enumerate(fitted, start=1):
            with wave.open(path) as w:
                out.writeframesraw(w.readframes(w.getnframes()))
            captions.append({"text": items[i - 1]["text"], "startSec": round(t, 4),
                             "endSec": round(t + fdurs[i - 1], 4), "timingSource": "sentence-audio"})
            t += fdurs[i - 1]
            silence(pauses[i - 1])
            t += pauses[i - 1]
        silence(tail)
        total = t + tail

    json.dump(captions, open(os.path.join(args.out, "captions.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=2)
    json.dump({**spec, "speed": speed, "atempo": round(a, 4)},
              open(os.path.join(args.out, "sentences.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=2)
    print(f"narration.wav {total:.3f}s → {out_wav}")


if __name__ == "__main__":
    main()
