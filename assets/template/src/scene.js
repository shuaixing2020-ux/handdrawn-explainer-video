// 手绘纸感讲解视频 · 最小示例场景（10 秒 / 240 帧）
// 换成你自己的内容时，保留这里的骨架：纸面地面 → 站点 → 卡片/道具 → 相机关键帧 → 屏幕文字。
// 所有动画时间都挂在旁白句子上：s(第几句, 偏移秒)，时间来自 audio/voice-v1/captions.json。
import * as THREE from 'three';
import {createScreenLabels} from './three-layout.mjs';
import {assertLayoutFrame} from '../layout/layout.mjs';
import {createWorld, clamp, lerp, ease} from './world.js';
import * as S from './sketch.js';
import captions from '../audio/voice-v1/captions.json';

const T = captions.map(c => c.startSec);
// SPEED：整片播放倍率。旁白若已按 1.5× 生成，这里改成 1.5，
// 句子内偏移（s 的第二参数）与所有动画时长会同步压缩，编排不用逐条重写。
const SPEED = 1;
const s = (i, off = 0) => T[i - 1] + off / SPEED;   // 第 i 句旁白开始后 off 秒（1× 基准）
const TILT = 0.82;                            // 立卡倾角：0 = 平铺在纸上，0.8 左右 = 立起来面向镜头

export async function setup({canvas, stage = canvas.parentElement, width, height, fps, fontFamily = 'CodeVideo'}) {
  const px = width / 1920;
  const W = createWorld({canvas, width, height, speed: SPEED});
  const {renderer, scene, camera} = W;
  S.setPaper(S.makePaper(2048, 11));

  // 小工具：带底色和文字的标签卡
  const tag = (str, w, h, o = {}) => W.card(w, h, (g, cw, ch) => {
    if (o.wash) { g.save(); g.fillStyle = o.wash; g.fillRect(0, 0, cw, ch); g.restore(); }
    if (o.icon) o.icon(g, cw, ch);
    S.label(g, str, cw / 2, ch / 2 + (o.dy ?? 0), {size: o.size ?? ch * 0.44, color: o.color ?? S.INK, hi: o.hi, maxW: cw * 0.88});
  }, {frame: o.frame ?? true, ppu: o.ppu ?? 150});

  // ───────── 地面：纸 + 手绘街区 ─────────
  // 平铺地面用无 blotch 的纸，避免看出重复；大块明暗由一张不重复的云雾贴图叠上去。
  const groundTex = new THREE.CanvasTexture(S.makePaper(2048, 23, {blotch: 0}));
  groundTex.colorSpace = THREE.SRGBColorSpace;
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.repeat.set(7, 5);
  groundTex.anisotropy = 8;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 105), new THREE.MeshBasicMaterial({map: groundTex}));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 512; cloudCanvas.height = 360;
  {
    const g = cloudCanvas.getContext('2d');
    const r = S.rng(77);
    for (let i = 0; i < 110; i++) {
      const x = r() * 512, y = r() * 360, rad = 26 + r() * 80;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, r() < 0.55 ? 'rgba(120,100,70,0.075)' : 'rgba(255,255,255,0.13)');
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

  const map = new THREE.Group();
  scene.add(map);
  const RH = 0.75, HZ = [-8.5, 6.5], VX = [-11, 11];
  const band = (x1, z1, x2, z2, y) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x2 - x1), Math.abs(z2 - z1)), new THREE.MeshBasicMaterial({color: '#e3dbca'}));
    m.rotation.x = -Math.PI / 2;
    m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    map.add(m);
  };
  for (const z of HZ) band(-37, z - RH, 37, z + RH, 0.012);
  for (const x of VX) band(x - RH, -23, x + RH, 23, 0.0125);
  // 路面边线：在路口处断开，避免线条穿过路面
  const cuts = (from, to, centers) => {
    const out = []; let a = from;
    for (const c of centers) { if (c - RH > a) out.push([a, c - RH]); a = c + RH; }
    if (to > a) out.push([a, to]);
    return out;
  };
  const edges = [];
  for (const z of HZ) for (const k of [1, -1]) for (const [a, b] of cuts(-37, 37, VX)) edges.push([[a, 0.03, z + RH * k], [b, 0.03, z + RH * k]]);
  for (const x of VX) for (const k of [1, -1]) for (const [a, b] of cuts(-23, 23, HZ)) edges.push([[x + RH * k, 0.03, a], [x + RH * k, 0.03, b]]);
  map.add(W.inkSegments(edges, {world: true, width: 0.07, color: '#b3a790'}));

  const rnd = S.rng(20261206);
  const washes = [S.WASH.gray, S.WASH.yellow, S.WASH.blue, S.WASH.green, S.WASH.teal, S.WASH.accent];
  const building = (x, z, w, d) => {
    const c = W.card(w, d, (g, cw, ch) => {
      S.wash(g, [[10, 10], [cw - 10, 12], [cw - 12, ch - 10], [12, ch - 12]], washes[Math.floor(rnd() * washes.length)], 0.9);
      S.rect(g, 10, 10, cw - 20, ch - 20, {w: 4, jitter: 2, overshoot: 6});
      S.line(g, cw * 0.3, 10, cw * 0.3, ch - 10, {w: 2, color: S.INK_SOFT, passes: 1});
      S.line(g, cw * 0.3, ch * 0.5, cw - 10, ch * 0.5, {w: 2, color: S.INK_SOFT, passes: 1});
    }, {frame: false, paper: false, ppu: 100});
    const holder = W.put(map, c, x, z, {tilt: 0, anchor: 'center', shadow: false});
    holder.rotation.y = (rnd() - 0.5) * 0.08;
  };
  for (const z of [-12.6, -10.4, 9.4, 11.6]) for (let x = -30; x <= 30; x += 5.4) {
    if (Math.abs(Math.abs(x) - 11) < 2) continue;
    building(x + (rnd() - 0.5) * 1.2, z + (rnd() - 0.5) * 0.5, 3.0 + rnd() * 1.4, 1.7 + rnd() * 0.5);
  }

  // ───────── 站点：卡片、图钉、金币 ─────────
  const station = new THREE.Group();
  station.position.set(0, 0, 0);
  scene.add(station);

  const title = W.put(station, tag('手绘讲解视频 · 最小示例', 7.4, 1.3, {size: 70, hi: S.YELLOW}), 0, -3.4, {tilt: 0.75});
  W.show(title, s(1, 1.0), 'pop');

  // 图钉：立在标题卡两侧
  for (const [x, t0] of [[-5.4, s(1, 1.5)], [5.4, s(1, 1.8)]]) {
    const pin = W.pin3d(S.ACCENT, 0.7);
    pin.position.set(x, 0.03, -2.4);
    station.add(pin);
    W.show(pin, t0, 'drop', {from: 2.4, dur: 0.55});
  }

  const cards = [
    {x: -4.4, wash: S.WASH.blue, icon: (g, cw, ch) => S.calendar(g, cw / 2, ch * 0.38, cw * 0.34, ch * 0.44, S.BLUE), text: '数据', t: s(2, 0.2)},
    {x: 0, wash: S.WASH.yellow, icon: (g, cw, ch) => S.coupon(g, cw / 2, ch * 0.38, cw * 0.62, ch * 0.36, {text: '券'}), text: '卡券', t: s(2, 1.0)},
    {x: 4.4, wash: S.WASH.teal, icon: (g, cw, ch) => S.person(g, cw / 2, ch * 0.4, ch * 0.5, S.TEAL), text: '用户', t: s(2, 1.8)},
  ];
  for (const c of cards) {
    const card = W.put(station, W.card(3.0, 2.1, (g, cw, ch) => {
      g.save(); g.fillStyle = c.wash; g.fillRect(0, 0, cw, ch); g.restore();
      c.icon(g, cw, ch);
      S.text(g, c.text, cw / 2, ch * 0.78, {size: ch * 0.22});
    }), c.x, 0.4, {tilt: TILT});
    W.show(card, c.t, 'pop');
    W.pulse(card, c.t + 0.5, 0.08, 0.5);
  }

  for (const [x, t0] of [[-4.6, s(3, 0.3)], [4.6, s(3, 0.7)]]) {
    const coin = W.coin3d(0.5);
    coin.position.set(x, 0.06, 3.2);
    station.add(coin);
    W.show(coin, t0, 'drop', {from: 2.6, dur: 0.6});
    W.spin(coin, t0 + 0.6, 1, 0.8);
  }
  const closing = W.put(station, tag('换成你的文案和站点', 5.6, 1.1, {size: 62, hi: S.YELLOW}), 0, 3.3, {tilt: 0.5});
  W.show(closing, s(3, 1.1), 'pop');

  // ───────── 相机时间线 ─────────
  const KEYS = [
    {t: 0.0, pos: [0, 34, 24], look: [0, 0, 1]},
    {t: 1.6, pos: [0, 17.2, 12.0], look: [0, 0.5, 0.4]},
    {t: 9.2, pos: [0, 16.4, 11.4], look: [0, 0.5, 0.4]},
    {t: 10.0, pos: [0, 16.4, 11.4], look: [0, 0.5, 0.4]},
  ];
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  function updateCamera(t) {
    let i = 0;
    while (i < KEYS.length - 2 && t >= KEYS[i + 1].t) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const p = ease.inOut(clamp((t - a.t) / (b.t - a.t)));
    for (let k = 0; k < 3; k++) {
      camPos.setComponent(k, lerp(a.pos[k], b.pos[k], p));
      camLook.setComponent(k, lerp(a.look[k], b.look[k], p));
    }
    camPos.x += 0.07 * Math.sin(t * 0.63);
    camPos.y += 0.05 * Math.sin(t * 0.81 + 1.3);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  // ───────── 屏幕文字（章节条 / 主题 / 片头片尾）─────────
  const labels = createScreenLabels({camera, canvas, container: stage, fontFamily, fontSize: 34 * px, padding: 14 * px,
    lineWidth: 2 * px, background: '#2b2a28', color: '#f4efe4', backgroundOpacity: 0.9, borderRadius: 10 * px});
  labels.addHud({id: 'chapter', text: '', position: [56 * px, 46 * px], fontSize: 36 * px});
  labels.addHud({id: 'topic', text: '手绘讲解视频 · 最小示例', position: [width - 56 * px, 54 * px], align: 'right',
    fontSize: 26 * px, backgroundOpacity: 0, color: '#6b645a'});
  labels.addHud({id: 'intro', text: '', position: [width / 2, height * 0.47], align: 'center', fontSize: 62 * px,
    background: '#2b2a28', color: '#f4efe4', padding: 30 * px});
  function setHud(t) {
    labels.setText('chapter', t >= s(1) ? '① 示例章节' : '');
    labels.setText('intro', t < 0.9 ? '手绘讲解视频 · 最小示例' : '');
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
      groundTex.dispose();
      ground.geometry.dispose();
      ground.material.dispose();
      cloudTex.dispose();
      clouds.geometry.dispose();
      clouds.material.dispose();
    },
  };
}
