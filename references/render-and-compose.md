# 渲染与合成

## 1. 环境

| 需要 | 说明 |
|---|---|
| Node ≥ 20 | 渲染器用 `puppeteer-core` + `esbuild` |
| 本机 Chrome/Chromium | 必须设 `CODE_VIDEO_BROWSER_EXECUTABLE` 指向可执行文件的**绝对路径**（macOS：`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`）。不设会报 `[BROWSER_NOT_FOUND]`，不会自动下载浏览器 |
| ffmpeg / ffprobe | 合成与探测；不需要 libass |
| Python 3 + Pillow | 字幕条、联系表、合并旁白 |
| Python 3 + numpy + opencv-python | 仅 `make_sketch.py`（照片彩铅化）需要 |

工程建好后先装依赖：`npm ci`（约 90MB）。
`npm test` 跑模板自带的 69 项测试，改了渲染契约相关的文件后要跑一遍。

## 2. 渲染帧

```bash
export CODE_VIDEO_BROWSER_EXECUTABLE="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
node scripts/render.mjs --out=out/final --frames=0-239
```

- `--frames=A-B` 是**闭区间**，文件名保留全局帧号（`frame-000000.png` 起）。
- `--out` 已存在会报 `[OUTPUT_EXISTS]`，换目录或加 `--overwrite`。
- `render-profile.json` 是 `{"mode": "final"}` 时要求短边 ≥ 1080。
- 改几个帧看效果：`node scripts/preview.mjs 24,240,600 out/preview`（任意帧列表）。
- **不要用平台带 audit 的入口脚本**（会 `BUNDLE_DIGEST_MISMATCH`），直接 `node scripts/render.mjs`。

### 长片并行渲染

4–8 核机器上按段并行，再合并（帧名已带全局编号，合并不会错位）：

```bash
for i in 0 1 2 3 4 5; do
  a=$((i*768)); b=$((a+767)); [ $b -gt 4607 ] && b=4607
  node scripts/render.mjs --out=out/seg$i --frames=$a-$b &
done; wait
mkdir -p out/final/frames
for i in 0 1 2 3 4 5; do ln -f out/seg$i/frames/*.png out/final/frames/; done
ls out/final/frames | wc -l    # 必须等于 video-config.json 的 frames
```

合并后**必须核对帧数连续无缺号**，缺一帧成片就会卡顿或错位。

## 3. 字幕与合成

```bash
python3 scripts/make_subtitles.py                      # → out/subs
python3 scripts/compose.py --frames out/final/frames --output out/composed.mp4
```

- `compose.py` 用 ffmpeg 把帧序列 + 字幕条（按时间 `enable='between(t,...)'`）+ 旁白合成为
  H.264 + AAC 48kHz 立体声，`-movflags +faststart`，同目录写 `<output>.render-result.json`。
- 局部试合成：`--start 240 --count 240 --output out/test.mp4`。
- 只想看画面：`--audio none` 输出无声预览（`deliveryReady` 会是 false，不能交付）。
- 缺旁白/字幕/起始帧时会直接报错并告诉你该先跑哪一步。

## 4. 质检

```bash
python3 scripts/contact_sheet.py --video out/composed.mp4 --out out/qa/sheet.jpg --times 2,8.5,30,120
python3 scripts/contact_sheet.py --video out/composed.mp4 --out out/qa/bottom.jpg --times 2,8.5 --bottom
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate,sample_rate,channels -of json out/composed.mp4
ffmpeg -hide_banner -i out/composed.mp4 -af ebur128=peak=true -f null -   # 响度
```

交付前至少确认：

1. 分辨率/帧率/时长符合 `video-config.json`，帧数不缺号。
2. 每句字幕都出现，且没有压住画面元素（看 `--bottom` 联系表）。
3. 响度在 −16 LUFS 左右、真峰值 < 0 dBFS。
4. 抽查转场和片尾；旁白逐句回听核对。

## 5. 已知坑

| 现象 | 原因 / 处理 |
|---|---|
| `[BUNDLE_DIGEST_MISMATCH]` | 用了带 audit 的平台入口脚本；改用 `node scripts/render.mjs` |
| `[BACKEND_DECLARATION_MISMATCH]` | `backend-project.json` 的 `backend` 必须和 `package.json` 的 `codeVideoBackend`（`three`）一致 |
| `[OUTPUT_EXISTS]` | `--out` 目录已存在；换目录或 `--overwrite` |
| `[BROWSER_NOT_FOUND]` | 没设 `CODE_VIDEO_BROWSER_EXECUTABLE` 或路径不是绝对路径 |
| 帧里字体是默认字体 | `public/fonts/` 里的字体没被服务到；静态资源只把 `public/` 映射到 `/assets/...` |
| ffmpeg 报 `No such filter: subtitles` | 构建不带 libass；字幕走 Pillow 条 + overlay（本技能已如此） |
| 打包后中文文件名乱码 | 用 `zip` 打包会写成非 UTF-8；用 Python `zipfile` 打包 |
