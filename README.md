# handdrawn-explainer-video

做「暖纸手绘」风格讲解视频的可复制 Skill：three.js 纸面场景 + 逐句旁白 + 烧录字幕，从文案到成片一条龙。

成片形态：默认 1080×1920（竖屏）/ 24fps 的 MP4，要横屏时改 video-config.json 为 1920×1080，画面是暖色纸面上的墨线 + 马克笔淡彩，3D 只提供层次、投影和镜头运动。

支持把**真实图片**嵌进片子：图片先铺满整屏（霸屏），再沿抛物线缩小落到纸面卡位（`W.heroPlace`），
适合资讯、新闻、产品截图这类"必须先看一眼原图"的内容。

## 快速开始

```bash
# 1) 建一个工程（复制渲染模板 + 流水线脚本，并安装依赖）
python3 scripts/new_project.py ~/my-video --install
cd ~/my-video

# 2) 跑通模板自带的 10 秒最小示例
export CODE_VIDEO_BROWSER_EXECUTABLE="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
node scripts/render.mjs --out=out/demo --frames=0-239

# 3) 写旁白 → 逐句生成 audio/sentences/sNN.wav + audio/sentences.json → 生成时间轴
python3 scripts/merge_narration.py

# 4) 改 src/scene.js（动画时间用 s(第几句, 偏移秒)），渲染 → 字幕 → 合成
node scripts/render.mjs --out=out/final --frames=0-239
python3 scripts/make_subtitles.py
python3 scripts/compose.py --frames out/final/frames --output out/composed.mp4

# 5) 质检
python3 scripts/contact_sheet.py --video out/composed.mp4 --out out/qa/sheet.jpg --times 2,5,8
```

## 目录

```
SKILL.md                 技能入口（先读它）
references/
  art-style.md           画风规范：调色板、线条、纸、卡片、文字、字幕、安全区、禁忌
  scene-recipe.md        场景写法与世界 API
  narration-and-captions.md  旁白、逐句生成、时间轴、字幕
  render-and-compose.md  环境、渲染、合成、质检、已知坑
  samples/               照片彩铅化参考图
scripts/
  new_project.py         从模板新建工程（可 --install 装依赖）
  merge_narration.py     逐句 wav → narration.wav + captions.json + 采样级时间轴
  make_sketch.py         照片 → 暖纸彩铅素描（进场景前必须先处理）
  make_subtitles.py      字幕条 PNG + SRT/ASS
  compose.py             帧 + 字幕条 + 旁白 → MP4（不依赖 libass）
  contact_sheet.py       抽帧联系表质检
  qc.py                  一键质检（规格 / 缺帧 / 字幕安全区 / 响度 + 9 格联系表）
  voice_plan.py          只列出需要重生成的句子（按 sha1 记账）
  build_voice.py         统一音色 / 变速 / 锁总时长
  pipeline.sh            一条命令跑完：旁白 → 字幕 → 渲染 → 合并 → 合成 → 质检
assets/
  template/              three 渲染模板 + 最小示例场景 + 字体 + 69 项测试
  example/               一支完整长片（192 秒、29 句）的场景与字幕，只读参考
  voice/                 旁白参考音色（29.5 秒，48kHz 立体声）
```

## 环境要求

- Node ≥ 20，本机 Chrome/Chromium（必须设 `CODE_VIDEO_BROWSER_EXECUTABLE` 为绝对路径）
- ffmpeg / ffprobe（不需要 libass）
- Python 3 + Pillow；`make_sketch.py` 另需 numpy + opencv-python

## 许可

- 代码与技能文档：MIT（见 `LICENSE`）。
- 字体 Noto Sans SC：SIL OFL 1.1。
- `assets/example/`、`assets/voice/` 仅作演示，不含商业再分发授权。

## 说明

- 渲染模板来自平台 three 模板（`code-video-20261113-r20`），**不要用带 audit 的平台入口脚本**
  （会 `BUNDLE_DIGEST_MISMATCH`），直接 `node scripts/render.mjs`。
- 字体是 Noto Sans CJK SC（SIL OFL 1.1，许可见 `assets/template/public/fonts/OFL.txt`）。
- 旁白需要外部语音合成能力逐句生成 WAV；技能提供参考音色、时间轴合并和字幕烧录。
- 画风改动的边界写在 `references/art-style.md`，越线就会不像同一支片子。
