#!/usr/bin/env bash
# 一条命令从逐句旁白跑到成片 + 质检。
#
#   scripts/pipeline.sh              # 全流程（4 段并行）
#   SEG=6 scripts/pipeline.sh        # 6 段并行
#   SKIP_VOICE=1 scripts/pipeline.sh # 旁白已合过，只重渲重合
#   SKIP_RENDER=1 scripts/pipeline.sh# 只重做字幕与合成（帧已存在）
#   PREVIEW=1 scripts/pipeline.sh    # 只抽 8 帧看构图，不渲全片
set -euo pipefail
cd "$(dirname "$0")/.."

SEG=${SEG:-4}
VOICE=${VOICE:-audio/voice-v2}
OUT=${OUT:-out/final.mp4}

: "${CODE_VIDEO_BROWSER_EXECUTABLE:=/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
export CODE_VIDEO_BROWSER_EXECUTABLE

FRAMES=$(python3 -c "import json;print(json.load(open('video-config.json'))['frames'])")
FPS=$(python3 -c "import json;print(json.load(open('video-config.json'))['fps'])")
echo "→ 画幅 $(python3 -c "import json;c=json.load(open('video-config.json'));print(c['width'],'x',c['height'])")  ${FRAMES} 帧 @ ${FPS}fps"

if [ "${PREVIEW:-0}" = "1" ]; then
  LIST=$(python3 -c "import json;f=json.load(open('video-config.json'))['frames'];print(','.join(str(round(f*(i+0.5)/8)) for i in range(8)))")
  node scripts/preview.mjs "$LIST" out/preview
  echo "→ 预览帧在 out/preview/，看完再跑全量"
  exit 0
fi

if [ "${SKIP_VOICE:-0}" != "1" ]; then
  echo "→ 合成旁白"
  python3 scripts/build_voice.py --out "$VOICE"
fi

echo "→ 字幕"
CAPTIONS_JSON="$PWD/$VOICE/captions.json" python3 scripts/make_subtitles.py

if [ "${SKIP_RENDER:-0}" != "1" ]; then
  echo "→ 渲染 ${FRAMES} 帧，${SEG} 段并行"
  rm -rf out/seg*
  PER=$(( (FRAMES + SEG - 1) / SEG ))
  for ((i=0; i<SEG; i++)); do
    A=$(( i * PER )); B=$(( A + PER - 1 ))
    [ "$B" -ge "$FRAMES" ] && B=$(( FRAMES - 1 ))
    node scripts/render.mjs --out="out/seg$i" --frames="$A-$B" > "out/seg$i.log" 2>&1 &
  done
  wait
  rm -rf out/final/frames && mkdir -p out/final/frames
  for ((i=0; i<SEG; i++)); do ln -f out/seg$i/frames/*.png out/final/frames/ 2>/dev/null || true; done
  GOT=$(ls out/final/frames | wc -l | tr -d ' ')
  echo "→ 合并完成 ${GOT} 帧"
  # 渲染偶尔会提前退出（Chrome 没回收）或被杀掉；帧不齐就别合成，也别清 out/seg*，方便续渲
  if [ "$GOT" != "$FRAMES" ]; then
    echo "！帧数 ${GOT}/${FRAMES}，已停止：可 SEG=$SEG 重跑，或只补渲缺的段"
    for ((i=0; i<SEG; i++)); do echo "   seg$i $(ls out/seg$i/frames 2>/dev/null | wc -l | tr -d ' ')"; done
    exit 1
  fi
fi

echo "→ 合成"
python3 scripts/compose.py --frames out/final/frames --audio "$VOICE/narration.wav" --output "$OUT"

echo "→ 质检"
if ! python3 scripts/qc.py --video "$OUT" --frames out/final/frames --subs out/subs; then
  echo "！质检未通过，保留 out/seg* 与 out/final/frames（改完可 SKIP_RENDER=1 重跑）"
  exit 1
fi

echo "→ 清理渲染帧（约 $(du -sh out/final/frames 2>/dev/null | cut -f1)）"
rm -rf out/seg* out/final/frames
echo "完成：$OUT"
