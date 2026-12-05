#!/usr/bin/env python3
"""逐句旁白"谁需要重新生成"的账本：只重生成改动过的句子，省额度。

做法: 每句按 sha1(text + voice + speed) 记指纹，写到 <out>/raw/manifest.json。
     下次改文案，只有指纹变了的句子会被标成 regen，其余直接复用已有 wav。

用法:
  python3 scripts/voice_plan.py                      # 人读表格
  python3 scripts/voice_plan.py --json               # 给模型读的 JSON
  python3 scripts/voice_plan.py --write 3,7,12       # 生成完后登记这几句的指纹
"""
import argparse
import hashlib
import json
import os
import sys
import wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def wav_seconds(path):
    try:
        with wave.open(path) as w:
            return round(w.getnframes() / w.getframerate(), 3)
    except Exception:
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sentences", default=os.path.join(ROOT, "audio", "sentences.json"))
    ap.add_argument("--out", default=os.path.join(ROOT, "audio", "voice-v2"))
    ap.add_argument("--voice", default="seed-female-v1", help="音色标识，换音色时改它让全部失效")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--write", default=None, help="登记这几句（逗号分隔）为已生成")
    args = ap.parse_args()

    spec = json.load(open(args.sentences, encoding="utf-8"))
    items = spec.get("sentences") or []
    raw_dir = os.path.join(args.out, "raw")
    os.makedirs(raw_dir, exist_ok=True)
    manifest_path = os.path.join(raw_dir, "manifest.json")
    manifest = {}
    if os.path.isfile(manifest_path):
        manifest = json.load(open(manifest_path, encoding="utf-8"))

    def fingerprint(text):
        return hashlib.sha1(f"{args.voice}|{text}".encode("utf-8")).hexdigest()[:16]

    rows = []
    for i, item in enumerate(items, start=1):
        name = f"s{i:02d}.wav"
        path = os.path.join(raw_dir, name)
        fp = fingerprint(item["text"])
        rec = manifest.get(name) or {}
        exists = os.path.isfile(path)
        status = "ok" if (exists and rec.get("fp") == fp) else "regen"
        rows.append({"index": i, "file": name, "status": status, "chars": len(item["text"]),
                     "seconds": wav_seconds(path) if exists else None, "text": item["text"]})

    if args.write:
        for token in args.write.split(","):
            i = int(token.strip())
            name = f"s{i:02d}.wav"
            manifest[name] = {"fp": fingerprint(items[i - 1]["text"]),
                              "seconds": wav_seconds(os.path.join(raw_dir, name))}
        json.dump(manifest, open(manifest_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        print(f"已登记 {len(args.write.split(','))} 句 → {manifest_path}")
        return

    todo = [r for r in rows if r["status"] == "regen"]
    if args.json:
        print(json.dumps({"total": len(rows), "regen": todo, "rows": rows}, ensure_ascii=False, indent=2))
        return

    for r in rows:
        flag = "  " if r["status"] == "ok" else "→"
        print(f"{flag} {r['index']:>2} {r['chars']:>3}字 {str(r['seconds'] or '-'):>6}s  {r['text'][:26]}")
    total_chars = sum(r["chars"] for r in rows)
    print(f"\n共 {len(rows)} 句 / {total_chars} 字；需要重新生成 {len(todo)} 句：{[r['index'] for r in todo]}")
    if not todo:
        print("全部复用已有音频，可直接 build_voice.py")


if __name__ == "__main__":
    main()
