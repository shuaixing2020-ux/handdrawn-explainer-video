// 参考样例：每日 AI 资讯短片（6 条 · 45–60 秒）
// 每条旁白对应一张资讯图：图先铺满整屏（霸屏），再缩小落到纸面卡位，随后标题卡 pop 出来。
// 时间全部挂在 audio/voice-v1/captions.json 上，改文案只需重跑 merge_narration.py。
// 图片放 public/news/<key>.jpg，场景里写 /assets/news/<key>.jpg。
// AI 日报 · 2026.12.06–07 —— 六条资讯
// 时间线全部来自 audio/voice-v1/captions.json：每句旁白对应一张资讯图，
// 图先铺满整屏（霸屏），再缩小落到纸面卡位，然后在旁边升起标题卡。
import * as THREE from 'three';
import {createScreenLabels} from './three-layout.mjs';
import {assertLayoutFrame} from '../layout/layout.mjs';
import {createWorld, clamp, lerp, ease} from './world.js';
import * as S from './sketch.js';
import captions from '../audio/voice-v1/captions.json';

const T = captions.map(c => c.startSec);
const SPEED = 1;
const s = (i, off = 0) => T[i - 1] + off / SPEED;
const TILT = 0.82;

function loadImage(src) {
  const img = new Image();
  img.src = src;
  return img.decode().then(() => img);
}

const ITEMS = [
  {key: '01_ascend', cat: '① 重大发布', color: S.ACCENT, title: '星辰 Xing4.1-Preview',
   sub: '中国电信 · 285B MoE / 17B 激活 / 1M 上下文', note: '8192 张昇腾 NPU 全流程国产训练'},
  {key: '02_minicpm5', cat: '① 重大发布', color: S.ACCENT, title: 'MiniCPM5-15B-A2.5B',
   sub: '面壁智能 + OpenBMB · 15B 总参 / 2.5B 激活', note: '端侧智能体，手机约 52 tokens/s'},
  {key: '03_devin', cat: '② 行业与商业', color: S.BLUE, title: 'Cognition 融 30 亿美元',
   sub: 'Devin 母公司 · 投后估值 780 亿美元', note: '年化收入 9 亿 → 14 亿美元'},
  {key: '04_neon', cat: '② 行业与商业', color: S.BLUE, title: 'Gemini 4 Neon 抢份额',
   sub: 'T3 Code 调用占比 1% → 15%', note: 'Claude 同期 75% → 61%，正好 −14 个点'},
  {key: '05_trae', cat: '③ 工具与应用', color: S.TEAL, title: '扣子 → TRAE 轻量版',
   sub: '字节 · 12 月 11 日换名', note: '功能、数据、API 不动；coze.cn → lite.trae.cn'},
  {key: '06_hyprover', cat: '③ 工具与应用', color: S.TEAL, title: '腾讯开源 HyProver',
   sub: '开放 Hy4 全部数学思维链轨迹', note: '65 年 Hammer 几何问题给出否定答案'},
];

const X = [-12.4, -7.4, -2.5, 2.5, 7.4, 12.4];
const CW = 4.35, CH = 2.45;

export async function setup({canvas, stage = canvas.parentElement, width, height, fps, fontFamily = 'CodeVideo'}) {
  const px = width / 1920;
  const W = createWorld({canvas, width, height, speed: SPEED});
  const {renderer, scene, camera} = W;
  S.setPaper(S.makePaper(2048, 11));

  const imgs = {};
  await Promise.all(ITEMS.map(async it => { imgs[it.key] = await loadImage(`/assets/news/${it.key}.jpg`); }));

  // ───────── 纸面地面 ─────────
  const groundTex = new THREE.CanvasTexture(S.makePaper(2048, 23, {blotch: 0}));
  groundTex.colorSpace = THREE.SRGBColorSpace;
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.repeat.set(9, 6);
  groundTex.anisotropy = 8;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 105), new THREE.MeshBasicMaterial({map: groundTex}));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 512; cloudCanvas.height = 360;
  {
    const g = cloudCanvas.getContext('2d');
    const r = S.rng(1206);
    for (let i = 0; i < 120; i++) {
      const x = r() * 512, y = r() * 360, rad = 26 + r() * 90;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, r() < 0.5 ? 'rgba(120,100,70,0.06)' : 'rgba(255,255,255,0.12)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }
  const cloudTex = new THREE.CanvasTexture(cloudCanvas);
  cloudTex.colorSpace = THREE.SRGBColorSpace;
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(150, 105), new THREE.MeshBasicMaterial({map: cloudTex, transparent: true, depthWrite: false}));
  clouds.rotation.x = -Math.PI / 2;
  clouds.position.y = 0.004;
  clouds.renderOrder = -2;
  scene.add(clouds);

  // 暖色薄叠 + 落脚线：让纸面偏暖，并给六张图一条共同的基线
  const warm = new THREE.Mesh(new THREE.PlaneGeometry(150, 105), new THREE.MeshBasicMaterial({color: '#e0c295', transparent: true, opacity: 0.16, depthWrite: false}));
  warm.rotation.x = -Math.PI / 2;
  warm.position.y = 0.003;
  warm.renderOrder = -3;
  scene.add(warm);
  scene.add(W.inkSegments([
    [[-16.6, 0.014, 0.42], [16.6, 0.014, 0.42]],
  ], {world: true, width: 0.05, color: '#c3b49a'}));

  // ───────── 标题卡 ─────────
  const itemCard = (it) => W.card(CW, 1.32, (g, cw, ch) => {
    g.save(); g.fillStyle = '#f8f3e7'; g.fillRect(0, 0, cw, ch); g.restore();
    S.wash(g, [[0, 0], [30, 0], [30, ch], [0, ch]], it.color, 0.85);
    S.text(g, it.cat, 48, ch * 0.16, {size: 22, color: it.color, align: 'left'});
    S.text(g, it.title, 48, ch * 0.43, {size: 40, color: S.INK, align: 'left', maxW: cw - 84});
    S.text(g, it.sub, 48, ch * 0.66, {size: 23, color: S.INK_SOFT, align: 'left', maxW: cw - 84});
    S.text(g, it.note, 48, ch * 0.85, {size: 21, color: S.INK_SOFT, align: 'left', maxW: cw - 84});
  }, {ppu: 200});

  // ───────── 六张图：霸屏 → 落位 ─────────
  ITEMS.forEach((it, i) => {
    const tIn = s(2 + i, 0.18);
    const hold = i === 0 ? 2.0 : 1.35;
    const hero = W.photoCard(imgs[it.key], CW, CH, {ppu: 240});
    scene.add(hero);
    W.heroPlace(hero, {t0: tIn, x: X[i], z: 0, tilt: TILT, hold, dur: 0.9, dist: 7, arc: 1.6});
    // 落位后标题卡从纸面升起
    const card = W.put(scene, itemCard(it), X[i], 1.8, {tilt: 0.28});
    W.show(card, tIn + hold + 0.95, 'pop', {dur: 0.45});
  });

  // ───────── 片头 / 片尾卡 ─────────
  const intro = W.put(scene, W.card(8.6, 1.4, (g, cw, ch) => {
    S.text(g, 'AI 日报', cw * 0.5, ch * 0.35, {size: 82, color: S.INK});
    S.text(g, '2026.12.06–07 · 今天看六条', cw * 0.5, ch * 0.74, {size: 38, color: S.INK_SOFT});
  }, {ppu: 160}), 0, -2.6, {tilt: 0.7});
  W.show(intro, s(1, 0.15), 'pop');
  W.hide(intro, s(2, -0.2), 0.5);


  // ───────── 相机 ─────────
  const KEYS = [
    {t: 0.0, pos: [0, 9.4, 11.8], look: [0, 0.9, 0.1]},
    {t: 1.4, pos: [0, 9.9, 12.5], look: [0, 0.9, 0.1]},
    {t: s(2, -1.6), pos: [0, 9.4, 11.9], look: [0, 1.0, 0.2]},
  ];
  const shot = (x) => ({pos: [x, 7.0, 8.2], look: [x, 0.95, 0.3]});
  X.forEach((x, i) => {
    KEYS.push({t: s(2 + i, -0.55), ...shot(x)});
    if (i === 0) KEYS.push({t: s(2, 3.2), pos: [x, 6.6, 7.7], look: [x, 1.0, 0.3]});
    if (i < X.length - 1) KEYS.push({t: s(3 + i, -1.55), ...shot(x)});
  });
  KEYS.push({t: s(8, -1.1), pos: [0, 12.6, 16.8], look: [0, 1.05, 0.2]});
  KEYS.push({t: s(8, 4.0), pos: [0, 12.2, 16.4], look: [0, 1.05, 0.2]});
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
    camPos.x += 0.06 * Math.sin(t * 0.61);
    camPos.y += 0.05 * Math.sin(t * 0.83 + 1.2);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  // ───────── 屏幕文字 ─────────
  const labels = createScreenLabels({camera, canvas, container: stage, fontFamily, fontSize: 34 * px, padding: 14 * px,
    lineWidth: 2 * px, background: '#2b2a28', color: '#f4efe4', backgroundOpacity: 0.9, borderRadius: 10 * px});
  labels.addHud({id: 'brand', text: '', position: [56 * px, 46 * px], fontSize: 34 * px});
  labels.addHud({id: 'topic', text: '', position: [width - 56 * px, 54 * px], align: 'right',
    fontSize: 26 * px, backgroundOpacity: 0, color: '#4a443c'});

  labels.addHud({id: 'outro', text: '', position: [width / 2, height * 0.17], align: 'center', fontSize: 46 * px,
    background: '#2b2a28', color: '#f4efe4', padding: 26 * px});
  function setHud(t) {
    labels.setText('brand', 'AI 日报 · 2026.12.06–07');
    let topic = '';
    for (let i = 0; i < ITEMS.length; i++) if (t >= s(2 + i, -0.4)) topic = ITEMS[i].cat;
    labels.setText('topic', t >= s(2, -0.4) ? topic : '');
    labels.setText('outro', t >= s(8, 0.4) ? '来源见片尾说明 · 明早十点继续' : '');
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
