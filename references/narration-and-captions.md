# 旁白与字幕

时间轴只有一份：`audio/voice-v1/captions.json`。场景动画（`s(i, off)`）、字幕条、SRT/ASS 全部读它，
所以**先定旁白，再写场景**。

## 1. 写旁白

- 一句一个意思，12–28 个字；超过 30 字字幕会折两行，再长就会挤占画面。
- 标点就是断句点：句内用逗号，句末用句号。字幕优先在标点后折行。
- 数字、英文缩写先想好读法：字母缩写（POI、API、KPI）会被逐字母读；
  能当单词读的（SaaS、App）会被整词读。不确定就换成中文说法。
- 写完先念一遍：拗口的地方 TTS 也会读错。

## 2. 逐句生成音频（本技能不自带 TTS）

用环境里可用的语音合成能力，**逐句**生成，保持同一个音色：

- 参考音色：`assets/voice/reference-doubao-29s5-stereo.mp3`（29.5 秒，48kHz 立体声；
  服务要求 WAV/MP3、2–30 秒）。用它做音色复刻/参考，保持全片同一个人声。
- 输出：每句一个 WAV，放到 `audio/sentences/s01.wav`、`s02.wav`……（采样率/声道不限，
  `merge_narration.py` 会统一转 48kHz 立体声）。
- 逐句生成的好处：句间停顿可控，句子边界精确到采样，改一句只重生成一句。

然后写 `audio/sentences.json`：

```json
{
  "initialSilenceSec": 0.9,
  "sentences": [
    {"text": "先看一个现象：竞争重点正在从抖音、美团，转向微信。", "file": "../audio/sentences/s01.wav", "pauseAfterSec": 0.3},
    {"text": "真正值得注意的是，它背后是一套全新的分发结构。", "file": "../audio/sentences/s02.wav", "pauseAfterSec": 0.8}
  ]
}
```

- `initialSilenceSec`：片头留白（0.6–1.0 秒），给片头标题和镜头落位。
- `pauseAfterSec`：句后停顿。普通句 0.3，段落之间 0.8，最后一句 0。
- `file` 相对 `sentences.json` 所在目录。

## 3. 合并成时间轴

```bash
python3 scripts/merge_narration.py
```

产出（都在 `audio/voice-v1/`）：

| 文件 | 内容 |
|---|---|
| `narration.wav` | 48kHz 立体声合并轨 |
| `captions.json` | `[{text, startSec, endSec, timingSource: "sentence-audio"}]` |
| `narration.json` | `{text, audioFile, captions}` |
| `subtitle-timing.json` | 采样级时间轴（`startSample`/`endSample`）+ 每句 sha256 |

时间轴方法是 `sentence-audio-sample-clock`：`startSec = startSample / 48000`，
不靠语音识别猜边界，所以句子起点精确。

脚本最后会打印建议的 `frames`（旁白总时长 + 1 秒片尾留白），把它写进 `video-config.json`。

## 4. 字幕

```bash
python3 scripts/make_subtitles.py            # → out/subs/sub-NN.png + positions.json + captions.srt + captions.ass
```

- 字幕文本**就是旁白原文**，不要另写一套短文案（会跟读音对不上）。
- 样式固定：白字 + 深描边 5px `#121418` + 模糊投影，Noto Sans CJK SC 46px，
  单行最大宽 1680px，优先在标点后断行，文字底边 ≤ 画面高度 94%。
- 每条字幕是一张透明 PNG 条，`compose.py` 按 `positions.json` 的 `y` 叠加。
- `captions.srt` 可作为旁挂字幕一起交付。

为什么不用 ffmpeg 的 `subtitles`/`ass` 滤镜：很多 ffmpeg 构建不带 libass
（macOS 的 homebrew ffmpeg 就没有），用 Pillow 画条再 overlay 任何 ffmpeg 都能跑。

## 5. 回听核对

合成后抽查旁白：把 `narration.wav` 送语音识别，逐句比对文本。
重点听英文缩写和同音词（上一支片子里"订阅"被识别成"定院"，属识别误差，但值得人工听一遍）。
