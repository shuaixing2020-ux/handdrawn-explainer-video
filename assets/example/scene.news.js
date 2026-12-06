// 参考样例：每日 AI 资讯短片（竖屏 1080×1920 · 6 条 · 50 秒左右）
//
// 竖屏结构（一屏一件事）：
//   ① 片头卡在 (0,0)，镜头近景正对，2 秒后隐去；
//   ② 每条一张竖版"资讯海报"（3.3×5.6），顶部留 16:9 图片窗；
//   ③ 照片先整屏铺满（fit:'cover'，竖屏会裁左右），hold 后沿抛物线缩进图片窗；
//   ④ 海报与照片同一时刻出现（W.show(sheet, tIn)），避免镜头到位却是空画面；
//   ⑤ 片尾卡接在最后一张右侧，镜头推进去说"关注我"。
//
// 时间全部挂在 audio/voice-v1/captions.json 上，改文案只需重跑 merge_narration.py。
// 图片放 public/news/<key>.jpg，场景里写 /assets/news/<key>.jpg。
import * as THREE from 'three';
import {createScreenLabels} from './three-layout.mjs';
import {assertLayoutFrame} from '../layout/layout.mjs';
import {createWorld, clamp, lerp, ease} from './world.js';
import * as S from './sketch.js';
import captions from '../audio/voice-v1/captions.json';

const T = captions.map(c => c.startSec);
const SPEED = 1;
const s = (i, off = 0) => T[i - 1] + off / SPEED;
const TILT = 0.95;
const CW = 3.3, CH = 5.6;          // 海报（竖）
const PADW = CW * 0.045;
const IW = CW - PADW * 2, IH = IW * 9 / 16;   // 照片窗（16:9，与海报上的占位框等大）

function loadImage(src) {
  const img = new Image();
  img.src = src;
  return img.decode().then(() => img);
}

const ITEMS = [
  {key: '01_ascend', cat: '① 重大发布', color: S.ACCENT, lines: ['星辰', 'Xing4.1-Preview'],
   stat: '285B 总参 / 17B 激活', sub: '1M 上下文', note: '8192 张昇腾 NPU 全流程国产训练 · 中国电信'},
  {key: '02_minicpm5', cat: '① 重大发布', color: S.ACCENT, lines: ['MiniCPM5', '15B-A2.5B'],
   stat: '15B 总参 / 2.5B 激活', sub: '首个原生端侧智能体基座', note: '手机约 52 tokens/s · 面壁 + OpenBMB'},
  {key: '03_devin', cat: '② 行业与商业', color: S.BLUE, lines: ['Cognition 融资', '30 亿美元'],
   stat: '投后估值 780 亿美元', sub: '年化收入 9 亿 → 14 亿美元', note: 'Devin 母公司 · 新一轮由 Founders Fund 领投'},
  {key: '04_neon', cat: '② 行业与商业', color: S.BLUE, lines: ['Gemini 4 Neon', '抢走 14 个点'],
   stat: 'T3 Code 调用 1% → 15%', sub: 'Claude 同期 75% → 61%', note: '上线仅两周 · 编程场景先失守'},
  {key: '05_trae', cat: '③ 工具与应用', color: S.TEAL, lines: ['扣子改名', 'TRAE 轻量版'],
   stat: '12 月 11 日切换品牌', sub: '功能 / 数据 / API 不变', note: 'coze.cn → lite.trae.cn · 字节'},
  {key: '06_hyprover', cat: '③ 工具与应用', color: S.TEAL, lines: ['腾讯开源', 'HyProver'],
   stat: 'Hy4 数学证明 20.7%', sub: '开放全部思维链轨迹', note: '65 年 Hammer 几何难题给出否定答案'},
];

const XS = ITEMS.map((_, i) => i * 4.3);

export async function setup({canvas, stage = canvas.parentElement, width, height, fps, fontFamily = 'CodeVideo'}) {
  const px = width / 1080;
  const W = createWorld({canvas, width, height, speed: SPEED});
  const {renderer, scene, camera} = W;
  S.setPaper(S.makePaper(2048, 11));

  const imgs = {};
  await Promise.all(ITEMS.map(async it => { imgs[it.key] = await loadImage(`/assets/news/${it.key}.jpg`); }));

  // ───────── 纸面地面 ─────────
  const groundTex = new THREE.CanvasTexture(S.makePaper(2048, 23, {blotch: 0}));
  groundTex.colorSpace = THREE.SRGBColorSpace;
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.repeat.set(7, 12);
  groundTex.anisotropy = 8;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 160), new THREE.MeshBasicMaterial({map: groundTex}));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 512; cloudCanvas.height = 900;
  {
    const g = cloudCanvas.getContext('2d');
    const r = S.rng(1206);
    for (let i = 0; i < 160; i++) {
      const x = r() * 512, y = r() * 900, rad = 30 + r() * 95;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, r() < 0.5 ? 'rgba(120,100,70,0.05)' : 'rgba(255,255,255,0.12)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }
  const cloudTex = new THREE.CanvasTexture(cloudCanvas);
  cloudTex.colorSpace = THREE.SRGBColorSpace;
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(140, 160), new THREE.MeshBasicMaterial({map: cloudTex, transparent: true, depthWrite: false}));
  clouds.rotation.x = -Math.PI / 2;
  clouds.position.y = 0.004;
  clouds.renderOrder = -2;
  scene.add(clouds);

  const warm = new THREE.Mesh(new THREE.PlaneGeometry(140, 160), new THREE.MeshBasicMaterial({color: '#e0c295', transparent: true, opacity: 0.16, depthWrite: false}));
  warm.rotation.x = -Math.PI / 2;
  warm.position.y = 0.003;
  warm.renderOrder = -3;
  scene.add(warm);

  // 一条边框，串起六张海报
  scene.add(W.inkSegments([[[-4.0, 0.014, 1.05], [23.0, 0.014, 1.05]],
    [[-4.0, 0.014, 1.05], [-4.0, 0.014, -1.0]], [[23.0, 0.014, 1.05], [23.0, 0.014, -1.0]]],
    {world: true, width: 0.05, color: '#c3b49a'}));

  // ───────── 海报卡 ─────────
  const posterCard = (it) => W.card(CW, CH, (g, cw, ch) => {
    g.save(); g.fillStyle = '#f8f3e7'; g.fillRect(0, 0, cw, ch); g.restore();
    const pad = Math.round(cw * 0.045);
    const iw = cw - pad * 2, ih = iw * 9 / 16;
    // 图片窗：占位框，照片落进来正好盖住
    S.wash(g, [[pad, pad], [pad + iw, pad], [pad + iw, pad + ih], [pad, pad + ih]], it.color, 0.08);
    S.rect(g, pad, pad, iw, ih, {w: 2.6, jitter: 2, color: '#c9bda6', passes: 1, overshoot: 3});
    S.text(g, it.cat, pad, pad + ih + 78, {size: 30, color: it.color, align: 'left'});
    S.text(g, it.lines[0], pad, pad + ih + 196, {size: 66, color: S.INK, align: 'left'});
    S.text(g, it.lines[1], pad, pad + ih + 286, {size: 58, color: S.INK, align: 'left'});
    S.text(g, it.stat, pad, pad + ih + 404, {size: 40, color: it.color, align: 'left'});
    S.text(g, it.sub, pad, pad + ih + 470, {size: 31, color: S.INK_SOFT, align: 'left'});
    S.rect(g, pad, ch - 168, cw - pad * 2, 2.2, {w: 2, color: '#d8cdb6', passes: 1, overshoot: 2});
    S.text(g, it.note, pad, ch - 104, {size: 26, color: S.INK_SOFT, align: 'left'});
    S.text(g, 'AI 日报 2026.12.06–07', cw - pad, ch - 26, {size: 22, color: '#a89c85', align: 'right'});
  }, {ppu: 210});

  // ───────── 六张海报 + 照片霸屏落位 ─────────
  const padW = PADW;
  const imgH = IH;
  ITEMS.forEach((it, i) => {
    const sheet = W.put(scene, posterCard(it), XS[i], 0, {tilt: TILT});
    const anchor = new THREE.Object3D();
    anchor.position.set(0, CH - padW - imgH / 2, 0.02);
    sheet.add(anchor);
    sheet.updateMatrixWorld(true);
    const wp = new THREE.Vector3();
    anchor.getWorldPosition(wp);

    const tIn = s(2 + i, i === 0 ? -0.45 : -0.75);
    const hold = i === 0 ? 1.5 : 1.35;
    W.show(sheet, tIn, 'instant');
    const hero = W.photoCard(imgs[it.key], IW * 0.885, IH * 0.885, {ppu: 220});
    scene.add(hero);
    W.heroPlace(hero, {
      t0: tIn,
      x: wp.x,
      y: wp.y - (IH / 2) * Math.sin(TILT),
      z: wp.z + (IH / 2) * Math.cos(TILT),
      tilt: TILT, hold, dur: 0.9, dist: 7, arc: 1.6, fit: 'cover', fill: 0.855,
    });
  });

  // ───────── 片头卡（竖版封面） ─────────
  const intro = W.put(scene, W.card(3.0, 4.6, (g, cw, ch) => {
    g.save(); g.fillStyle = '#f8f3e7'; g.fillRect(0, 0, cw, ch); g.restore();
    const pad = Math.round(cw * 0.055);
    S.text(g, '2026.12.06–07', cw * 0.5, ch * 0.13, {size: 34, color: S.INK_SOFT});
    S.text(g, 'AI 日报', cw * 0.5, ch * 0.38, {size: 150, color: S.INK});
    S.rect(g, pad, ch * 0.50, cw - pad * 2, 2.4, {w: 2, color: '#d8cdb6', passes: 1, overshoot: 2});
    S.text(g, '今天 · 六条', cw * 0.5, ch * 0.60, {size: 62, color: S.ACCENT});
    S.text(g, '一分钟看完 AI 大事', cw * 0.5, ch * 0.71, {size: 34, color: S.INK_SOFT});
    S.text(g, '重大发布 / 行业与商业 / 工具与应用', cw * 0.5, ch * 0.87, {size: 26, color: '#a89c85'});
  }, {ppu: 200}), 0, 0, {tilt: 1.02});
  W.show(intro, s(1, 0.15), 'pop');
  W.hide(intro, s(2, -0.55), 0.4);

  // ───────── 片尾卡 ─────────
  const XO = XS[5] + 4.3;
  const outro = W.put(scene, W.card(3.0, 4.6, (g, cw, ch) => {
    g.save(); g.fillStyle = '#f8f3e7'; g.fillRect(0, 0, cw, ch); g.restore();
    const pad = Math.round(cw * 0.055);
    S.text(g, 'AI 日报 · 2026.12.06–07', cw * 0.5, ch * 0.13, {size: 26, color: S.INK_SOFT});
    S.text(g, '关注我', cw * 0.5, ch * 0.36, {size: 140, color: S.INK});
    S.rect(g, pad, ch * 0.47, cw - pad * 2, 2.4, {w: 2, color: '#d8cdb6', passes: 1, overshoot: 2});
    S.text(g, '每天 AI 最新简讯', cw * 0.5, ch * 0.575, {size: 58, color: S.ACCENT});
    S.text(g, '向您汇报', cw * 0.5, ch * 0.665, {size: 58, color: S.ACCENT});
    S.text(g, '明早见', cw * 0.5, ch * 0.84, {size: 30, color: '#a89c85'});
  }, {ppu: 200}), XO, 0, {tilt: TILT});
  W.show(outro, s(8, -2.1), 'instant');

  // ───────── 相机 ─────────
  const shot = (x) => ({pos: [x, 9.0, 11.9], look: [x, 2.95, 0]});
  const KEYS = [
    {t: 0.0, pos: [0, 4.5, 10.9], look: [0, 2.0, 0]},
    {t: 1.6, pos: [0, 4.65, 10.5], look: [0, 2.0, 0]},
    {t: s(2, -0.45), pos: [0, 4.55, 10.8], look: [0, 2.0, 0]},
    {t: s(2, 1.15), ...shot(XS[0])},
  ];
  ITEMS.forEach((_, i) => {
    if (i > 0) KEYS.push({t: s(2 + i, -0.55), ...shot(XS[i])});
    if (i === 0) KEYS.push({t: s(2, 3.2), pos: [0, 8.7, 11.4], look: [0, 2.95, 0]});
    if (i < ITEMS.length - 1) KEYS.push({t: s(3 + i, -1.55), ...shot(XS[i])});
  });
  KEYS.push({t: s(8, -2.6), ...shot(XS[5])});
  KEYS.push({t: s(8, -1.3), pos: [XO, 8.9, 12.2], look: [XO, 2.85, 0]});
  KEYS.push({t: s(8, 2.6), pos: [XO, 8.5, 11.3], look: [XO, 2.8, 0]});
  KEYS.sort((a, b) => a.t - b.t);

  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  function updateCamera(t) {
    let i = 0;
    while (i < KEYS.length - 2 && t >= KEYS[i + 1].t) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const p = ease.inOut(clamp((t - a.t) / Math.max(0.001, b.t - a.t)));
    for (let k = 0; k < 3; k++) {
      camPos.setComponent(k, lerp(a.pos[k], b.pos[k], p));
      camLook.setComponent(k, lerp(a.look[k], b.look[k], p));
    }
    camPos.x += 0.05 * Math.sin(t * 0.61);
    camPos.y += 0.04 * Math.sin(t * 0.83 + 1.2);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  // ───────── 屏幕文字 ─────────
  const labels = createScreenLabels({camera, canvas, container: stage, fontFamily, fontSize: 28 * px, padding: 12 * px,
    lineWidth: 2 * px, background: '#2b2a28', color: '#f4efe4', backgroundOpacity: 0.9, borderRadius: 9 * px});
  labels.addHud({id: 'brand', text: '', position: [48 * px, 92 * px], fontSize: 28 * px});

  function setHud(t) {
    labels.setText('brand', 'AI 日报 · 2026.12.06–07');
  }

  let lastLayout = null, lastFrame = 0, frameCount = 0;
  return {
    renderFrame(frame) {
      lastFrame = frame;
      const t = frame / fps;
      updateCamera(t);
      W.update(t);
      renderer.render(scene, camera);
      setHud(t);
      const state = labels.update();
      lastLayout = {frame, viewport: {width, height}, boxes: state.labels.filter(item => item.visible).map(item => ({id: item.id, ...item.labelBox}))};
      assertLayoutFrame(lastLayout);
      frameCount++;
    },
    diagnostics() {
      if (renderer.getContext().isContextLost()) throw new Error('[THREE_CONTEXT_LOST] WebGL context was lost.');
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      return {engine: 'three', drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
        frame: lastFrame, drawingBuffer: {width: size.x, height: size.y}, antialias: renderer.getContext().getContextAttributes().antialias,
        screenLabels: labels.diagnostics(), layoutFrames: lastLayout ? [lastLayout] : [], layoutFramesChecked: frameCount,
        layoutScope: 'declared-labels-checked-each-render-call'};
    },
    dispose() {
      W.dispose();
      labels.dispose();
      groundTex.dispose(); ground.geometry.dispose(); ground.material.dispose();
      cloudTex.dispose(); clouds.geometry.dispose(); clouds.material.dispose();
      warm.geometry.dispose(); warm.material.dispose();
    },
  };
}
