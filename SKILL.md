---
name: handdrawn-explainer-video
description: 做「暖纸手绘」风格的讲解视频：three.js 纸面场景 + 逐句旁白 + 烧录字幕，从文案到成片一条龙。当用户要制作讲解、科普、产品介绍、培训类视频，且想要手绘、纸感、彩铅、马克笔、插画风格，或要改文案重出片、换站点、加旁白、调整字幕时使用。
---

# 手绘讲解视频

成片形态：1920×1080（横屏）或 1080×1920（竖屏 · 移动端）/ 24fps 的 MP4。
画面是暖色纸面上的墨线 + 马克笔淡彩，3D 只提供层次、投影和镜头运动；配逐句旁白和烧录字幕。
改 `video-config.json` 的宽高即可换画幅，字幕字号和单行宽度会跟着画幅走；
竖屏构图要把内容沿画面纵向重排（一屏一件事、底部留 16% 给字幕），不要让横屏的横向排布直接压窄。

## 动手前先读

| 文件 | 内容 | 什么时候读 |
|---|---|---|
| `references/art-style.md` | **画风规范**：调色板、线条、纸、卡片、文字、安全区、禁忌 | 写任何场景之前 |
| `references/scene-recipe.md` | 世界 API、场景骨架、相机、屏幕文字、常见坑 | 写/改 `src/scene.js` 时 |
| `references/narration-and-captions.md` | 旁白写法、逐句生成、时间轴、字幕 | 写文案和做音频时 |
| `references/render-and-compose.md` | 环境要求、渲染、合成、质检、已知坑 | 渲染和出片时 |

## 流程

### 0. 建工程

```bash
python3 scripts/new_project.py <目标目录> --install
cd <目标目录>
export CODE_VIDEO_BROWSER_EXECUTABLE="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
node scripts/render.mjs --out=out/demo --frames=0-239    # 先跑通模板自带的 10 秒示例
```

示例跑通（`out/demo/frames` 有 240 帧）再动自己的内容。

### 1. 旁白 → 时间轴

写旁白（一句一个意思，12–28 字）→ 逐句生成 `audio/sentences/sNN.wav` +
`audio/sentences.json` → `python3 scripts/merge_narration.py`。
产物 `audio/voice-v1/captions.json` 是**唯一**的时间来源。

### 2. 写场景

改 `src/scene.js`：纸面地面 → 站点 → 卡片/道具 → 相机关键帧 → 屏幕文字。
动画时间用 `s(第几句, 偏移秒)` 挂在旁白句子上；画风按 `references/art-style.md`。
完整长片样例见 `assets/example/scene.poi.js`。

先摆静帧、渲染几帧看构图，再挂动画；改完跑 `npm test`。

### 3. 渲染

`video-config.json` 的 `frames` 设为 `ceil((旁白总时长 + 1 秒) * fps)`，然后
`node scripts/render.mjs --out=out/final --frames=0-<frames-1>`。
长片按段并行渲染再合并，合并后核对帧数不缺号（见 `references/render-and-compose.md`）。

### 4. 字幕与合成

```bash
python3 scripts/make_subtitles.py
python3 scripts/compose.py --frames out/final/frames --output out/composed.mp4
```

### 5. 质检交付

联系表抽查（`contact_sheet.py`，含 `--bottom` 看字幕带）、ffprobe 规格、响度、旁白回听。
交付：MP4 + SRT + 一页交付说明（规格、已知瑕疵、改文案重出片的步骤）。

## 改文案重出片

1. 改 `audio/sentences.json` 里对应句子的 `text`，只重新生成这几句的 wav。
2. `python3 scripts/merge_narration.py` → 时间轴更新。
3. 句数/时间变了：改 `video-config.json` 的 `frames`，重渲受影响的时间段
   （`--frames=A-B` 可只渲一段，帧号是全局的），再合并。
4. `make_subtitles.py` → `compose.py` → 质检。

## 换音色 / 改语速

旁白要"统一一个音色"又要"整片 1.5×"时，别逐句手动调，按这条走：

1. **先定一个种子句**，用 `text_to_audio_plus` 生成第 1 句（描述里写清"女性/男性、年龄、语气、无背景音乐"）。
2. 拿到它的 URL 后，其余每一句都用 `audio_to_audio_plus`，`prompt` 里写 `女性(@音频1)："..."`、
   `audio_reference_url_list: [种子句 URL]`——音色靠参考锁住，逐句生成才能精确对齐字幕。
3. 按句序存成 `audio/voice-v2/raw/sNN.wav`，然后：

```bash
python3 scripts/build_voice.py --target 128.0          # 锁总时长（原片长 ÷ 倍率）
python3 scripts/build_voice.py --speed 1.5            # 或只锁语速倍率
```

`build_voice.py` 会裁掉每句头尾静音、按 `sentences.json` 的停顿拼接，并把 `atempo` 反解到目标总时长，
输出 `narration.wav` + `captions.json`。`captions.json` 换成新目录后：

- `src/scene.js` 的 `captions` 导入路径改过去，`SPEED` 改成同一个倍率；
- `make_subtitles.py` 支持 `CAPTIONS_JSON=<路径> python3 scripts/make_subtitles.py`；
- `compose.py` 传 `--audio audio/voice-v2/narration.wav`。

`speed` 一改，`s(i, off)` 的偏移和所有动画时长（`world.js` 里统一乘 `K = 1/speed`）一起压缩，
所以场景里所有秒数**一律按 1× 写**，不要手工换算。

## 省时间、省额度

一条 60 秒片子的成本，八成花在两件事上：反复生成旁白、反复抽帧看图。按下面四条压：

1. **音色锁定，只补改动句**
   第 1 句用 `text_to_audio_plus` 定音色 → 其余句一律 `audio_to_audio_plus` 带同一参考音频。
   改文案时先跑 `python3 scripts/voice_plan.py`：它按 `sha1(音色+文本)` 对比 `raw/manifest.json`，
   只列出需要重生成的句子。生成完 `voice_plan.py --write 3,7,12` 登记，下次不会重复生成同样的句子。
   换音色只改 `--voice` 标识，全部句子自动失效——不会出现"一半男声一半女声"。

2. **一条命令跑到底**
   `bash scripts/pipeline.sh`：合旁白 → 出字幕 → 分段并行渲染 → 合并 → 合成 → 质检 → 删帧。
   `PREVIEW=1` 只抽 8 帧看构图；`SKIP_VOICE=1` / `SKIP_RENDER=1` 跳过已完成段。
   改一个页面时用 `node scripts/render.mjs --frames=A-B` 只重渲那一小段，不要全片重来。

3. **看图只看一张**
   `scripts/qc.py` 自动跑规格 / 缺帧 / 字幕安全区 / 响度，并拼一张 9 格联系表。
   模型只需要读 `out/qc/sheet.jpg` 这一张，不用逐段抽帧——这一步能省掉大部分图片 token。

4. **文案进文件，不进对话**
   旁白、分镜、改动全部写进 `audio/sentences.json` 和 `src/scene.js`；
   对话里只传"第几句、改什么"，避免长文本在上下文里来回。

## 画风红线

- 只用 `art-style.md` 里的 9 个颜色和 7 个 WASH 底色；一屏最多 3 种底色。
- 线条保持"两遍重描"（`passes: 2`），不要矢量感。
- 照片必须先 `scripts/make_sketch.py` 彩铅化再进场景，不贴原图。
- 画面元素压在高度 84% 以上，底部 16% 留给字幕。
- 3D 道具只用 `pin3d` / `pawn3d` / `coin3d` / `slab` / `funnel3d`，不加金属高光材质。

## 目录

```
SKILL.md
references/            画风规范、场景写法、旁白与字幕、渲染与合成、照片彩铅参考图
scripts/               new_project.py（建工程） merge_narration.py make_sketch.py
                       make_subtitles.py compose.py contact_sheet.py
assets/template/       three 渲染模板 + 最小示例场景 + 字体 + 69 项测试（new_project.py 复制它）
assets/example/        一支完整长片的场景与字幕（只读参考）
assets/voice/          旁白参考音色（29.5 秒，48kHz 立体声）
```
