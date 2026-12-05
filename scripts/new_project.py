#!/usr/bin/env python3
"""从技能自带模板新建一个手绘讲解视频工程。

用法:
  python3 scripts/new_project.py <目标目录> [--install] [--force]

做的事:
  1. 复制 assets/template（three 渲染模板 + 最小示例场景 + 字体 + 自带测试）到目标目录
  2. 把流水线脚本（本目录的 make_subtitles.py / compose.py / make_sketch.py /
     merge_narration.py / contact_sheet.py）拷进 <目标目录>/scripts/，工程自此自包含
  3. 把旁白参考音色拷到 <目标目录>/work/voice-ref/
  4. --install 时在目标目录执行 npm ci（需要联网，约 90MB）

建完工程后的顺序: 写旁白 → 逐句生成 wav → merge_narration.py → 改 src/scene.js →
render.mjs → make_subtitles.py → compose.py → contact_sheet.py 质检。
"""
import argparse
import os
import shutil
import subprocess
import sys

SKILL_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEMPLATE = os.path.join(SKILL_ROOT, "assets", "template")
PIPELINE_SCRIPTS = ["make_subtitles.py", "compose.py", "make_sketch.py", "merge_narration.py", "contact_sheet.py",
                    "build_voice.py", "voice_plan.py", "qc.py", "pipeline.sh"]
VOICE_REF = os.path.join(SKILL_ROOT, "assets", "voice", "reference-doubao-29s5-stereo.mp3")


def main():
    parser = argparse.ArgumentParser(description="新建手绘讲解视频工程")
    parser.add_argument("target", help="目标目录（不存在会创建）")
    parser.add_argument("--install", action="store_true", help="复制后执行 npm ci 安装渲染依赖")
    parser.add_argument("--force", action="store_true", help="目标目录非空时也继续（同名文件会被覆盖）")
    args = parser.parse_args()

    target = os.path.abspath(args.target)
    if os.path.exists(target) and os.listdir(target) and not args.force:
        sys.exit(f"目标目录已存在且非空: {target}\n确认要覆盖同名文件请加 --force")
    if not os.path.isdir(TEMPLATE):
        sys.exit(f"找不到模板目录: {TEMPLATE}")

    os.makedirs(target, exist_ok=True)
    shutil.copytree(TEMPLATE, target, dirs_exist_ok=True)

    scripts_dir = os.path.join(target, "scripts")
    os.makedirs(scripts_dir, exist_ok=True)
    for name in PIPELINE_SCRIPTS:
        src = os.path.join(SKILL_ROOT, "scripts", name)
        if not os.path.isfile(src):
            sys.exit(f"技能缺少流水线脚本: {src}")
        shutil.copy2(src, os.path.join(scripts_dir, name))

    if os.path.isfile(VOICE_REF):
        voice_dir = os.path.join(target, "work", "voice-ref")
        os.makedirs(voice_dir, exist_ok=True)
        shutil.copy2(VOICE_REF, os.path.join(voice_dir, os.path.basename(VOICE_REF)))

    photos = os.path.join(target, "public", "photos")
    os.makedirs(photos, exist_ok=True)
    open(os.path.join(photos, ".gitkeep"), "w").close()

    if args.install:
        print("执行 npm ci …")
        result = subprocess.run(["npm", "ci"], cwd=target)
        if result.returncode != 0:
            sys.exit("npm ci 失败，检查网络后重试：cd 到工程目录执行 npm ci")

    print(f"工程已建好: {target}")
    print("下一步:")
    print(f"  1) cd {target}" + ("" if args.install else " && npm ci"))
    print("  2) 直接试渲染最小示例（需设置 CODE_VIDEO_BROWSER_EXECUTABLE 指向本机 Chrome）:")
    print("     node scripts/render.mjs --out=out/demo --frames=0-239")
    print("  3) 写旁白 → 逐句生成 audio/sentences/sNN.wav + audio/sentences.json")
    print("     python3 scripts/merge_narration.py")
    print("  4) 按旁白时间改 src/scene.js（时间用 s(第几句, 偏移秒)），把 video-config.json 的 frames 改成")
    print("     ceil((旁白总时长 + 片尾留白) * fps)")
    print("  5) 渲染 → python3 scripts/make_subtitles.py → python3 scripts/compose.py → python3 scripts/contact_sheet.py")


if __name__ == "__main__":
    main()
