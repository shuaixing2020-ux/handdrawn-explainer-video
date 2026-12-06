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

## 图片进片：找图 → 下载 → 霸屏 → 落位

需要「先看一眼原图」的内容（资讯、新闻、产品截图、界面）走这条，**不彩铅化**。

1. **找图**：`image_search` 搜「主体 + 型号 + 场景」，优先横图 16:9、短边 ≥ 700px；同一件事只留最清楚的一张。
2. **下载**：存到 `public/news/<主题>.jpg`。路径规则：场景里写 `/assets/news/x.jpg`，文件放 `public/news/x.jpg`
   —— 渲染服务把 `/assets/` 映射到 `public/`，放成 `public/assets/news/x.jpg` 会 404。
3. **进片**：`photoCard` 建卡 + `heroPlace` 挂动画，两行：

```js
const hero = W.photoCard(img, 4.35, 2.45, {ppu: 240});
scene.add(hero);
W.heroPlace(hero, {t0: s(2, 0.18), x: -12.4, z: 0, tilt: 0.82, hold: 1.35, dur: 0.9, dist: 7, arc: 1.6});
```

语义：`t0` 起这张图以「打印稿」姿态铺满整屏（始终正对镜头、按画幅算缩放），`hold` 秒后沿抛物线缩到 `(x,z)` 的纸面卡位；
落位那一刻影子淡入、图与世界坐标锁定，之后镜头怎么推拉都不跑位。

| 参数 | 默认 | 说明 |
|---|---|---|
| `t0` | 0 | 开始霸屏的时间，用 `s(第几句, 偏移)` |
| `hold` | 1.4 | 霸屏停留秒数；旁白报关键数字时留 1.5–2.2 |
| `dur` | 0.9 | 落位飞行秒数，短于 0.6 看不出「缩小」，长于 1.4 会拖 |
| `dist` | 7 | 霸屏时离相机的距离；小于 4 会被近处道具和卡片插进来 |
| `fill` | 1.0 | 铺满系数，>1 更满、<1 留边 |
| `arc` | 1.5 | 抛物线高度，0 就是直线飞 |
| `x / y / z` | 0 | 卡位，底边落在 (x, z) 上 |
| `tilt / rotY` | 0.82 / 0 | 落位后的倾角与朝向，与 `W.put` 同义 |

4. **标题卡跟上**：图落位后再 `W.show(card, t0 + hold + 0.95, 'pop', {dur: 0.45})`。
   不要用 `'rise'` —— 卡片平放时「从地底升起」会先露出一条白边，很难看。
5. **机位必须停**：图在飞的 1–2 秒里镜头不能动。每条资讯给「到位 + 保持」两个关键帧，
   保持到下一句前 1.5 秒再走，否则会出现「半张图 + 半屏空白」的过渡帧。

## 每日资讯视频配方

一到两分钟、6 条资讯的固定结构，完整代码见 `assets/example/scene.news.js`：

- 片头：纸面标题卡（`AI 日报 + 日期`）1.5 秒，随后淡出。
- 每条：旁白一句（20–30 字，只说事实）→ 图霸屏 1.4–2 秒 → 落位 → 标题卡升起（分类 / 标题 / 关键数字 / 一句解释）。
- 片尾：镜头拉开看一整排打印稿，屏幕文字给「来源见片尾 · 明天继续」。
- 六条 = 六次霸屏，全片 45–60 秒；六张图落在同一排的固定卡位上，机位沿线平移。

文案纪律：

- 每条都能点开一个来源（官方博客 > 权威媒体 > 聚合站），不写「据传」。
- 时间窗口写清楚（说「过去 24 小时」就必须是 24 小时内），旧闻不要混进来。
- 旁白不念型号英文（TTS 会把 `Xing4.1` 念成字母串）：品牌和参数放标题卡，旁白说人话。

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
- 照片必须先 `scripts/make_sketch.py` 彩铅化再进场景，不贴原图。**例外**：资讯截图、产品界面这类要看清原样的图，
  用 `W.photoCard` 原图 + 纸白边 + 暖调直接进片，不彩铅化；但它必须走 `heroPlace` 的打印稿动效，不能平铺当背景。
- 画面元素压在高度 84% 以上，底部 16% 留给字幕。
- 3D 道具只用 `pin3d` / `pawn3d` / `coin3d` / `slab` / `funnel3d`，不加金属高光材质。

## 目录

```
SKILL.md
references/            画风规范、场景写法、旁白与字幕、渲染与合成、照片彩铅参考图
scripts/               new_project.py（建工程） voice_plan.py（只列改动句） build_voice.py（统一音色/变速）
                       merge_narration.py（拼旁白+时间轴） make_sketch.py（照片彩铅化）
                       make_subtitles.py（字幕条+SRT） compose.py（合成） contact_sheet.py（抽帧拼图）
                       qc.py（一键质检） pipeline.sh（一条命令跑完全流程）
assets/template/       three 渲染模板 + 最小示例场景 + 字体 + 69 项测试（new_project.py 复制它）
assets/example/        scene.poi.js 完整长片（192s）+ scene.news.js 资讯短片（六条 · 霸屏落位）
assets/voice/          旁白参考音色（29.5 秒，48kHz 立体声）
```
