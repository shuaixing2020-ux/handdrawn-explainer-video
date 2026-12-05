#!/usr/bin/env python3
"""把 audio/voice-v1/captions.json 渲染成可烧录的字幕条 PNG，并导出 SRT/ASS 旁挂字幕。

用法: python3 scripts/make_subtitles.py [输出目录=out/subs]
- 字体: public/fonts/NotoSansSC-Regular.otf（内部家族名 Noto Sans CJK SC）
- 样式: 白字 + 深色描边 + 柔和投影，底部 6% 安全区（文字底边不超过画面高度 94%）
- 每条字幕输出一张 画面宽xH 的透明 PNG 条，位置写入 positions.json
"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAPTIONS = os.environ.get("CAPTIONS_JSON") or os.path.join(ROOT, "audio", "voice-v1", "captions.json")
FONT = os.path.join(ROOT, "public", "fonts", "NotoSansSC-Regular.otf")

with open(os.path.join(ROOT, "video-config.json"), encoding="utf-8") as fh:
    _CFG = json.load(fh)
WIDTH = int(_CFG["width"])
HEIGHT = int(_CFG["height"])
_PORTRAIT = HEIGHT > WIDTH
FONT_SIZE = 66 if _PORTRAIT else 46       # 竖屏按手机阅读放大
LINE_GAP = 10 if _PORTRAIT else 8        # 行间额外间距
MAX_TEXT_WIDTH = int(WIDTH * 0.875)      # 单行最大宽度（约 87.5% 画面宽）
BOTTOM_LIMIT = int(HEIGHT * 0.94)        # 文字底边上限
PAD = 12                # 条内上下留白（容纳描边与投影）
STROKE = 5
FILL = (255, 255, 255, 255)
STROKE_FILL = (18, 20, 24, 255)
SHADOW = (0, 0, 0, 110)

BREAK_AFTER = "，、；：。？！,.;:?!）)》」』"
NO_START = "，、；：。？！,.;:?!）)》」』"


def wrap(text, font, max_width):
    """贪心换行：每行都不超过 max_width；优先断在标点后，其次按宽度硬断。

    旧实现只在"两段都放得下"时采用标点断点，否则退化成一个超长的尾行，
    竖屏放大字号后就会顶出画面。这里逐行切，保证每一行都受宽度约束。
    """
    lines = []
    rest = text.strip()
    while rest:
        if font.getlength(rest) <= max_width:
            lines.append(rest)
            break
        lo, hi = 1, len(rest)
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if font.getlength(rest[:mid]) <= max_width:
                lo = mid
            else:
                hi = mid - 1
        cut = max(1, lo)
        # 在能放下的范围内，尽量断在标点后（后半段找，避免行太短）
        best = -1
        for i in range(max(1, int(cut * 0.55)), cut + 1):
            if rest[i - 1] in BREAK_AFTER:
                best = i
        if best > 0:
            cut = best
        # 别让下一行以标点开头
        while cut > 2 and cut < len(rest) and rest[cut] in NO_START:
            cut -= 1
        lines.append(rest[:cut].rstrip())
        rest = rest[cut:].lstrip()
    return lines


def render_strip(lines, font):
    ascent, descent = font.getmetrics()
    line_height = ascent + descent
    block_height = line_height * len(lines) + LINE_GAP * (len(lines) - 1)
    strip_height = block_height + PAD * 2
    strip = Image.new("RGBA", (WIDTH, strip_height), (0, 0, 0, 0))

    def draw(target, fill, stroke_width=0, stroke_fill=None):
        pen = ImageDraw.Draw(target)
        y = PAD
        for line in lines:
            width = font.getlength(line)
            x = (WIDTH - width) / 2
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
    captions = json.load(open(CAPTIONS, encoding="utf-8"))
    font = ImageFont.truetype(FONT, FONT_SIZE)
    max_lines = 3 if _PORTRAIT else 2       # 行数上限，超了就把这条的字号降一档

    positions = []
    for index, caption in enumerate(captions, start=1):
        font = ImageFont.truetype(FONT, FONT_SIZE)   # 每条都从基准字号开始，避免被上一条带小
        lines = wrap(caption["text"], font, MAX_TEXT_WIDTH)
        if len(lines) > max_lines:
            size = FONT_SIZE
            while size > 44:
                size -= 2
                trial = ImageFont.truetype(FONT, size)
                trial_lines = wrap(caption["text"], trial, MAX_TEXT_WIDTH)
                if len(trial_lines) <= max_lines:
                    font, lines = trial, trial_lines
                    break
        strip, block_height = render_strip(lines, font)
        name = f"sub-{index:02d}.png"
        # 字体 ascent/descent 和真实笔画下沿能差 5~10px，按 ascent 定位会让字压到 94% 线下面。
        # 先裁掉底部空白，再用真实墨迹下沿反推 y，保证条底(含内边距)正好落在安全区。
        ink = strip.split()[-1].getbbox()
        if ink and ink[3] + 6 < strip.height:
            strip = strip.crop((0, 0, strip.width, ink[3] + 6))
        strip.save(os.path.join(out_dir, name))
        y = BOTTOM_LIMIT - strip.height   # 条的左上角 y：整条（含墨迹）落在 94% 线以上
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

    json.dump({"width": WIDTH, "height": HEIGHT, "fontSize": FONT_SIZE,
               "bottomLimit": BOTTOM_LIMIT, "strips": positions},
              open(os.path.join(out_dir, "positions.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=2)

    srt = []
    for index, caption in enumerate(captions, start=1):
        srt.append(f"{index}\n{srt_time(caption['startSec'])} --> {srt_time(caption['endSec'])}\n{caption['text']}\n")
    open(os.path.join(out_dir, "captions.srt"), "w", encoding="utf-8").write("\n".join(srt))

    ass = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {WIDTH}", f"PlayResY: {HEIGHT}", "WrapStyle: 2", "ScaledBorderAndShadow: yes", "",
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
