#!/usr/bin/env python3
"""把 audio/voice-v1/captions.json 渲染成可烧录的字幕条 PNG，并导出 SRT/ASS 旁挂字幕。

用法: python3 scripts/make_subtitles.py [输出目录=out/subs]

- 字体: public/fonts/NotoSansSC-Regular.otf（内部家族名 Noto Sans CJK SC）
- 样式: 白字 + 深色描边 + 柔和投影，底部安全区（文字底边不超过画面高度 94%）
- 每条字幕输出一张 画面宽 x H 的透明 PNG 条，位置写入 positions.json
- 画面尺寸取自 video-config.json

为什么不用 ffmpeg 的 subtitles/ass 滤镜: 很多 ffmpeg 构建不带 libass，
用 Pillow 画字幕条再由 compose.py 叠加，任何 ffmpeg 都能跑。
"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAPTIONS = os.path.join(ROOT, "audio", "voice-v1", "captions.json")
FONT = os.path.join(ROOT, "public", "fonts", "NotoSansSC-Regular.otf")
CONFIG = os.path.join(ROOT, "video-config.json")

FONT_SIZE = 46
LINE_GAP = 8            # 行间额外间距
MAX_TEXT_WIDTH = 1680   # 单行最大宽度（1920 画面下约 87.5%）
PAD = 12                # 条内上下留白（容纳描边与投影）
STROKE = 5
FILL = (255, 255, 255, 255)
STROKE_FILL = (18, 20, 24, 255)
SHADOW = (0, 0, 0, 110)

BREAK_AFTER = "，、；：。？！,.;:?!）)》」』"
NO_START = "，、；：。？！,.;:?!）)》」』"


def wrap(text, font, max_width):
    """优先在标点后断行，其次按宽度断行；避免行首标点与拆分英文单词。"""
    if font.getlength(text) <= max_width:
        return [text]

    def line_ok(candidate):
        return font.getlength(candidate) <= max_width

    candidates = [i + 1 for i, ch in enumerate(text[:-1]) if ch in BREAK_AFTER]
    best = None
    for index in candidates:
        head, tail = text[:index], text[index:]
        if not head or not tail or tail[0] in NO_START:
            continue
        if not (line_ok(head) and line_ok(tail)):
            continue
        score = abs(font.getlength(head) - font.getlength(tail))
        if best is None or score < best[0]:
            best = (score, [head, tail])
    if best:
        return best[1]

    cut = len(text)
    while cut > 1 and font.getlength(text[:cut]) > max_width:
        cut -= 1
    if cut < len(text) and text[cut].isascii() and text[cut - 1].isascii():
        while cut > 1 and text[cut - 1].isascii() and not text[cut - 1].isspace():
            cut -= 1
        if cut <= 1:
            cut = len(text)
            while cut > 1 and font.getlength(text[:cut]) > max_width:
                cut -= 1
    return [text[:cut], text[cut:]]


def render_strip(lines, font, width):
    ascent, descent = font.getmetrics()
    line_height = ascent + descent
    block_height = line_height * len(lines) + LINE_GAP * (len(lines) - 1)
    strip_height = block_height + PAD * 2
    strip = Image.new("RGBA", (width, strip_height), (0, 0, 0, 0))

    def draw(target, fill, stroke_width=0, stroke_fill=None):
        pen = ImageDraw.Draw(target)
        y = PAD
        for line in lines:
            line_width = font.getlength(line)
            x = (width - line_width) / 2
            pen.text((x, y), line, font=font, fill=fill,
                     stroke_width=stroke_width, stroke_fill=stroke_fill)
            y += line_height + LINE_GAP

    shadow = Image.new("RGBA", strip.size, (0, 0, 0, 0))
    draw(shadow, SHADOW, stroke_width=STROKE, stroke_fill=SHADOW)
    shadow = shadow.filter(ImageFilter.GaussianBlur(6))
    strip.alpha_composite(shadow, (0, 3))
    draw(strip, FILL, stroke_width=STROKE, stroke_fill=STROKE_FILL)
    return strip, block_height


def srt_time(seconds):
    ms = int(round(seconds * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def ass_time(seconds):
    cs = int(round(seconds * 100))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def main():
    out_dir = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "out", "subs"))
    os.makedirs(out_dir, exist_ok=True)
    if not os.path.isfile(CAPTIONS):
        sys.exit(f"找不到 {CAPTIONS}\n先有旁白时间轴：逐句生成 wav 后运行 python3 scripts/merge_narration.py")
    if not os.path.isfile(FONT):
        sys.exit(f"找不到字体 {FONT}")
    width, height = 1920, 1080
    if os.path.isfile(CONFIG):
        config = json.load(open(CONFIG, encoding="utf-8"))
        width, height = config.get("width", width), config.get("height", height)
    max_text_width = min(MAX_TEXT_WIDTH, int(width * 0.875))
    bottom_limit = int(height * 0.94)

    captions = json.load(open(CAPTIONS, encoding="utf-8"))
    font = ImageFont.truetype(FONT, FONT_SIZE)

    positions = []
    for index, caption in enumerate(captions, start=1):
        lines = wrap(caption["text"], font, max_text_width)
        strip, block_height = render_strip(lines, font, width)
        name = f"sub-{index:02d}.png"
        strip.save(os.path.join(out_dir, name))
        y = bottom_limit - block_height - PAD   # 条的左上角 y，使文字底边落在 94% 线
        positions.append({
            "index": index,
            "file": name,
            "y": y,
            "height": strip.height,
            "startSec": caption["startSec"],
            "endSec": caption["endSec"],
            "lines": lines,
        })
        print(f"{name}  y={y}  lines={len(lines)}  {caption['startSec']:.2f}-{caption['endSec']:.2f}s  {caption['text'][:24]}")

    json.dump({"width": width, "height": height, "fontSize": FONT_SIZE,
               "bottomLimit": bottom_limit, "strips": positions},
              open(os.path.join(out_dir, "positions.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=2)

    srt = []
    for index, caption in enumerate(captions, start=1):
        srt.append(f"{index}\n{srt_time(caption['startSec'])} --> {srt_time(caption['endSec'])}\n{caption['text']}\n")
    open(os.path.join(out_dir, "captions.srt"), "w", encoding="utf-8").write("\n".join(srt))

    ass = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {width}", f"PlayResY: {height}", "WrapStyle: 2", "ScaledBorderAndShadow: yes", "",
           "[V4+ Styles]",
           "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
           "Style: Default,Noto Sans CJK SC,46,&H00FFFFFF,&H00FFFFFF,&H00181412,&H78000000,0,0,0,0,100,100,0,0,1,5,2,2,120,120,65,1", "",
           "[Events]",
           "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
    for caption in captions:
        ass.append(f"Dialogue: 0,{ass_time(caption['startSec'])},{ass_time(caption['endSec'])},Default,,0,0,0,,{caption['text']}")
    open(os.path.join(out_dir, "captions.ass"), "w", encoding="utf-8").write("\n".join(ass) + "\n")
    print(f"\n共 {len(captions)} 条 → {out_dir}")


if __name__ == "__main__":
    main()
