// 视频号 POI 团购 · 软件技术与营销趋势 —— 手绘风格 three.js 讲解场景
// 纸上手绘城市地图 + 五个站点；时间线全部由旁白句子时间（captions.json）驱动。
import * as THREE from 'three';
import {createScreenLabels} from './three-layout.mjs';
import {assertLayoutFrame} from '../layout/layout.mjs';
import {createWorld, clamp, lerp, ease} from './world.js';
import * as S from './sketch.js';
import captions from '../audio/voice-v1/captions.json';

const T = captions.map(c => c.startSec);
const s = (i, off = 0) => T[i - 1] + off;      // 句子 i（从 1 开始）开始后 off 秒

function loadImage(src) {
  const img = new Image();
  img.src = src;
  return img.decode().then(() => img);
}

const TILT = 0.82;
const SIN_T = Math.sin(TILT), COS_T = Math.cos(TILT);

export async function setup({canvas, stage = canvas.parentElement, width, height, fps, frames, seed, fontFamily = 'CodeVideo'}) {
  const px = width / 1920;
  const W = createWorld({canvas, width, height});
  const {renderer, scene, camera} = W;
  const paper = S.makePaper(2048, 11);
  S.setPaper(paper);

  const imgs = {};
  await Promise.all(['aerial_city', 'city_sunset', 'storefront', 'filming', 'customers', 'qr_scan'].map(async n => {
    imgs[n] = await loadImage(`/assets/photos/${n}.jpg`);
  }));

  // ───────── 小工具 ─────────
  const tag = (str, w, h, o = {}) => W.card(w, h, (g, cw, ch) => {
    if (o.wash) { g.save(); g.fillStyle = o.wash; g.fillRect(0, 0, cw, ch); g.restore(); }
    if (o.icon) o.icon(g, cw, ch);
    S.label(g, str, cw / 2, ch / 2 + (o.dy ?? 0), {size: o.size ?? ch * 0.44, color: o.color ?? S.INK, hi: o.hi, maxW: cw * 0.88});
  }, {frame: o.frame ?? true, ppu: o.ppu ?? 150, frameColor: o.frameColor});

  const noteIcon = (g, cx, cy, s) => {
    S.wash(g, S.arcPts(cx - s * 0.12, cy + s * 0.28, s * 0.2, s * 0.15, 0, Math.PI * 2, 18), S.INK, 0.9);
    S.line(g, cx + s * 0.06, cy + s * 0.26, cx + s * 0.06, cy - s * 0.36, {w: Math.max(3, s * 0.07)});
    S.stroke(g, [[cx + s * 0.06, cy - s * 0.36], [cx + s * 0.34, cy - s * 0.26], [cx + s * 0.34, cy - s * 0.02]], {w: Math.max(3, s * 0.07)});
  };
  const bagIcon = (g, cx, cy, s, color = S.YELLOW) => {
    S.wash(g, [[cx - s * 0.32, cy - s * 0.12], [cx + s * 0.32, cy - s * 0.12], [cx + s * 0.36, cy + s * 0.4], [cx - s * 0.36, cy + s * 0.4]], color, 0.75);
    S.stroke(g, [[cx - s * 0.32, cy - s * 0.12], [cx + s * 0.32, cy - s * 0.12], [cx + s * 0.36, cy + s * 0.4], [cx - s * 0.36, cy + s * 0.4], [cx - s * 0.32, cy - s * 0.12]], {w: Math.max(3, s * 0.06)});
    S.stroke(g, S.arcPts(cx, cy - s * 0.12, s * 0.18, s * 0.22, Math.PI, Math.PI * 2, 12), {w: Math.max(3, s * 0.06)});
  };
  const storeIcon = (g, cx, cy, s, color = S.TEAL) => {
    S.wash(g, [[cx - s * 0.36, cy - s * 0.02], [cx + s * 0.36, cy - s * 0.02], [cx + s * 0.36, cy + s * 0.42], [cx - s * 0.36, cy + s * 0.42]], '#ffffff', 0.7);
    S.wash(g, [[cx - s * 0.44, cy - s * 0.34], [cx + s * 0.44, cy - s * 0.34], [cx + s * 0.36, cy - s * 0.02], [cx - s * 0.36, cy - s * 0.02]], color, 0.8);
    S.stroke(g, [[cx - s * 0.36, cy - s * 0.02], [cx - s * 0.36, cy + s * 0.42], [cx + s * 0.36, cy + s * 0.42], [cx + s * 0.36, cy - s * 0.02]], {w: Math.max(3, s * 0.06)});
    S.stroke(g, [[cx - s * 0.44, cy - s * 0.34], [cx + s * 0.44, cy - s * 0.34], [cx + s * 0.36, cy - s * 0.02], [cx - s * 0.36, cy - s * 0.02], [cx - s * 0.44, cy - s * 0.34]], {w: Math.max(3, s * 0.06)});
    S.rect(g, cx - s * 0.1, cy + s * 0.14, s * 0.2, s * 0.28, {w: 2.5, overshoot: 1});
  };
  const splitIcon = (g, cx, cy, s) => {
    S.coin(g, cx - s * 0.42, cy, s * 0.2);
    S.arrow(g, cx - s * 0.2, cy, cx + s * 0.12, cy - s * 0.26, {w: 3.5, head: s * 0.14});
    S.arrow(g, cx - s * 0.2, cy, cx + s * 0.12, cy + s * 0.26, {w: 3.5, head: s * 0.14});
    S.person(g, cx + s * 0.34, cy - s * 0.3, s * 0.42, S.TEAL);
    S.person(g, cx + s * 0.34, cy + s * 0.3, s * 0.42, S.ACCENT);
  };
  const ticketIcon = (g, cx, cy, w, h, color = S.ACCENT) => S.coupon(g, cx, cy, w, h, {color, fill: S.WASH.accent, text: ''});

  // ───────── 地面：纸 + 手绘城市地图 ─────────
  // The tiled ground uses a blotch-free paper so the repeat never shows; large soft
  // tone variation comes from one non-repeating overlay instead.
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
      g.fillStyle = grd;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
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
  const HZ = [-14.5, -1.6, 1.6, 14.5], VX = [-27, -4.2, 4.2, 27], RH = 0.75;
  const band = (x1, z1, x2, z2, y) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x2 - x1), Math.abs(z2 - z1)), new THREE.MeshBasicMaterial({color: '#e3dbca'}));
    m.rotation.x = -Math.PI / 2;
    m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    map.add(m);
  };
  const cuts = (from, to, centers) => {
    const out = [];
    let a = from;
    for (const c of centers) { if (c - RH > a) out.push([a, c - RH]); a = c + RH; }
    if (to > a) out.push([a, to]);
    return out;
  };
  const edges = [];
  for (const z of HZ) {
    band(-37, z - RH, 37, z + RH, 0.012);
    for (const k of [1, -1]) for (const [a, b] of cuts(-37, 37, VX)) edges.push([[a, 0.03, z + RH * k], [b, 0.03, z + RH * k]]);
  }
  for (const x of VX) {
    band(x - RH, -23, x + RH, 23, 0.0125);
    for (const k of [1, -1]) for (const [a, b] of cuts(-23, 23, HZ)) edges.push([[x + RH * k, 0.03, a], [x + RH * k, 0.03, b]]);
  }
  map.add(W.inkSegments(edges, {world: true, width: 0.07, color: '#b3a790'}));

  const rnd = S.rng(20261205);
  const washes = [S.WASH.gray, S.WASH.yellow, S.WASH.blue, S.WASH.green, S.WASH.teal, S.WASH.accent];
  const buildingSpots = [];
  const building = (x, z, w, d) => {
    const c = W.card(w, d, (g, cw, ch) => {
      S.wash(g, [[10, 10], [cw - 10, 12], [cw - 12, ch - 10], [12, ch - 12]], washes[Math.floor(rnd() * washes.length)], 0.9);
      S.rect(g, 10, 10, cw - 20, ch - 20, {w: 4, jitter: 2, overshoot: 6});
      S.line(g, cw * 0.3, 10, cw * 0.3, ch - 10, {w: 2, color: S.INK_SOFT, passes: 1});
      S.line(g, cw * 0.3, ch * 0.5, cw - 10, ch * 0.5, {w: 2, color: S.INK_SOFT, passes: 1});
    }, {frame: false, paper: false, ppu: 100});
    const holder = W.put(map, c, x, z, {tilt: 0, anchor: 'center', shadow: false});
    holder.rotation.y = (rnd() - 0.5) * 0.08;
    buildingSpots.push([x, z]);
  };
  for (const z of [-19.2, -16.6, 16.6, 19.2]) for (let x = -33; x <= 33; x += 5.4) {
    if (Math.abs(x) < 1) continue;
    building(x + (rnd() - 0.5) * 1.2, z + (rnd() - 0.5) * 0.5, 3.0 + rnd() * 1.4, 1.7 + rnd() * 0.5);
  }
  for (const x of [-31.5, -29.2, 29.2, 31.5]) for (let z = -11; z <= 11; z += 4.6) building(x + (rnd() - 0.5) * 0.4, z + (rnd() - 0.5) * 0.8, 1.9 + rnd() * 0.4, 2.6 + rnd() * 0.9);
  for (const x of [-22, -17, -12, 12, 17, 22]) building(x, 0, 3.2, 1.7);

  // 城市里的 POI 图钉：开场点亮，结尾再亮一批
  const pins = [];
  const pinAt = (x, z, t0, scale = 0.55) => {
    const p = W.pin3d(S.ACCENT, scale);
    p.position.set(x, 0.03, z);
    map.add(p);
    W.show(p, t0, 'drop', {from: 2.4, dur: 0.55});
    pins.push(p);
  };
  buildingSpots.filter((_, i) => i % 3 === 0).slice(0, 12).forEach(([x, z], i) => pinAt(x, z, 0.25 + i * 0.09));

  // ───────── 站点 1：趋势切换 ─────────
  const s1 = new THREE.Group();
  s1.position.set(-15.6, 0, -8);
  scene.add(s1);
  {
    const aerial = W.put(s1, W.photoCard(imgs.aerial_city, 6.6, 3.8, {cap: '城市里的每一家门店', capSize: 30}), -5.2, -2.6, {tilt: 0, anchor: 'center'});
    W.show(aerial, s(1, -0.5), 'pop');
    [[-7.6, -3.4], [-5.6, -1.9], [-4.0, -3.6], [-2.9, -2.2], [-6.6, -1.2]].forEach(([x, z], i) => {
      const p = W.pin3d(S.ACCENT, 0.5);
      p.position.set(x, 0.03, z);
      s1.add(p);
      W.show(p, s(1, 1.94 + i * 0.16), 'drop', {from: 2.2, dur: 0.5});
    });
    const sunset = W.put(s1, W.photoCard(imgs.city_sunset, 2.4, 3.4, {cap: '门店', capSize: 28}), -9.6, -1.4, {tilt: 0.8, rotY: 0.12});
    W.show(sunset, s(1, 0.3), 'pop');

    const dy = W.put(s1, W.card(3.0, 2.1, (g, cw, ch) => {
      g.save(); g.fillStyle = S.WASH.blue; g.fillRect(0, 0, cw, ch); g.restore();
      noteIcon(g, cw / 2, ch * 0.36, ch * 0.5);
      S.text(g, '抖音', cw / 2, ch * 0.76, {size: ch * 0.24});
    }), -6.6, 2.2, {tilt: TILT});
    W.show(dy, s(1, 4.16), 'pop');
    const mt = W.put(s1, W.card(3.0, 2.1, (g, cw, ch) => {
      g.save(); g.fillStyle = S.WASH.yellow; g.fillRect(0, 0, cw, ch); g.restore();
      bagIcon(g, cw / 2, ch * 0.36, ch * 0.5);
      S.text(g, '美团', cw / 2, ch * 0.76, {size: ch * 0.24});
    }), -3.0, 2.2, {tilt: TILT});
    W.show(mt, s(1, 4.75), 'pop');
    const wx = W.put(s1, W.card(4.4, 2.9, (g, cw, ch) => {
      g.save(); g.fillStyle = S.WASH.teal; g.fillRect(0, 0, cw, ch); g.restore();
      S.bubble(g, cw * 0.34, ch * 0.3, cw * 0.24, ch * 0.2, S.TEAL);
      S.bubble(g, cw * 0.52, ch * 0.42, cw * 0.24, ch * 0.2, S.TEAL);
      S.pin(g, cw * 0.78, ch * 0.34, ch * 0.46, S.ACCENT);
      S.label(g, '微信 · 视频号', cw / 2, ch * 0.68, {size: ch * 0.16, hi: S.YELLOW});
      S.text(g, 'POI 团购', cw / 2, ch * 0.86, {size: ch * 0.15, color: S.INK_SOFT});
    }), 2.6, 2.2, {tilt: TILT});
    W.show(wx, s(1, 5.68), 'pop');
    W.pulse(wx, s(1, 5.68) + 0.5, 0.1, 0.6);

    const turn = W.put(s1, W.card(2.0, 0.9, (g, cw, ch) => {
      S.arrow(g, cw * 0.1, ch * 0.6, cw * 0.9, ch * 0.6, {w: 7, color: S.ACCENT, head: 34, bend: -0.18});
      S.text(g, '转向', cw / 2, ch * 0.2, {size: ch * 0.3, color: S.ACCENT});
    }, {paper: false, frame: false}), -0.55, 2.9, {tilt: 0, anchor: 'center', shadow: false});
    W.show(turn, s(1, 5.9), 'pop');

    const cp = W.put(s1, W.card(2.4, 1.3, (g, cw, ch) => S.coupon(g, cw / 2, ch / 2, cw * 0.84, ch * 0.62, {text: '团购券'}), {frame: false}), 4.9, 1.5, {tilt: TILT, y: 1.75, rotY: -0.14});
    W.show(cp, s(2, 0.1), 'drop', {from: 3});
    W.shake(cp, s(2, 2.3), 0.12, 4, 0.7);
    const note = W.put(s1, tag('只是多了一个团购入口？', 4.8, 1.15, {size: 68, hi: S.YELLOW}), -4.8, 4.2, {tilt: 0.5});
    W.show(note, s(2, 2.55), 'pop');
    // 镜头右移后这张卡会落进字幕区，第二句说完就收掉
    W.hide(note, s(3) - 0.25, 0.3);
    // 这些标签在第二层特写里会从画面上沿露头，镜头离开时先收起来
    W.gap(note, 103.6, 174.4);
    W.gap(turn, 103.6, 174.4);

    const entrances = [['同城推荐', 7.7, -1.0], ['社交扩散', 8.6, 1.5], ['搜一搜 · 地图', 8.9, 3.0], ['社群 · 朋友圈', 5.6, 3.3]];
    entrances.forEach(([name, x, z], i) => {
      const t0 = s(3, [2.21, 2.9, 3.6, 4.3][i]);
      const c = W.put(s1, tag(name, 2.7, 0.95, {wash: S.WASH.teal, size: 58}), x, z, {tilt: 0.8, rotY: -0.06});
      W.show(c, t0, 'pop');
      W.gap(c, 103.6, 174.4);
      // 连线从团购券的边缘出发，止于标签内侧，不压住微信卡片上的文字
      const from = [[6.0, 2.5, 0.75], [6.1, 1.95, 1.4], [6.05, 1.8, 1.9], [5.6, 1.8, 1.92]][i];
      const to = [[6.35, 0.6, -0.9], [7.25, 0.6, 1.5], [7.55, 0.6, 3.0], [5.6, 0.72, 2.7]][i];
      const ln = W.inkLine([from, to], {width: 3.4, color: S.TEAL, dash: true, dashSize: 0.22, gapSize: 0.16});
      s1.add(ln);
      W.draw(ln, t0 - 0.1, 0.5);
      W.show(ln, t0 - 0.1, 'instant');
      W.gap(ln, 103.6, 174.4);
    });
    const big = W.put(s1, tag('一套全新的本地流量分发结构', 7.2, 1.3, {size: 70, hi: S.YELLOW}), 5.6, -3.5, {tilt: 0.75});
    W.show(big, s(3, 5.61), 'pop');
  }

  // ───────── 站点 2：流量结构（公域漏斗 vs 视频号分发网络）─────────
  const s2 = new THREE.Group();
  s2.position.set(15.6, 0, -8);
  scene.add(s2);
  {
    const title = W.put(s2, tag('公域逻辑：花钱买曝光', 5.4, 1.15, {size: 66, hi: S.WASH.blue}), -12.9, -3.2, {tilt: 0.8});
    W.show(title, s(4), 'pop');
    const funnel = W.funnel3d();
    funnel.position.set(-7.4, 0, -0.6);
    s2.add(funnel);
    W.show(funnel, s(4, 0.3), 'drop', {from: 5, dur: 0.8});
    const budget = W.put(s2, tag('投放预算', 2.6, 0.95, {size: 58, wash: S.WASH.yellow}), -12.9, -1.5, {tilt: 0.8});
    W.show(budget, s(4, 3.2), 'pop');
    for (let i = 0; i < 6; i++) {
      const c = W.coin3d(0.42);
      const x = -7.4 + (i % 3 - 1) * 0.75, z = -0.6 + (Math.floor(i / 3) - 0.5) * 0.7;
      c.position.set(x, 2.9, z);
      s2.add(c);
      const t0 = s(4, 3.59 + i * 0.22);
      W.show(c, t0, 'drop', {from: 3.4, dur: 0.55});
      W.move(c, t0 + 0.55, [x * 0.2 + -7.4 * 0.8, 1.5, z * 0.3 + -0.6 * 0.7], 0.4);
      W.scaleTo(c, t0 + 0.85, 0.05, 0.25);
      W.hide(c, t0 + 0.95, 0.2);
    }
    const algo = W.put(s2, tag('算法把人推给你的店', 4.8, 1.1, {size: 62}), -3.2, -3.6, {tilt: 0.8});
    W.show(algo, s(4, 5.22), 'pop');
    const store = W.put(s2, W.photoCard(imgs.storefront, 2.5, 3.5, {cap: '你的店', capSize: 28}), -7.4, 2.3, {tilt: 0.62});
    W.show(store, s(4, 5.0), 'pop');
    const sp = W.pin3d(S.ACCENT, 0.6);
    sp.position.set(-6.5, 0.9, 2.2);
    s2.add(sp);
    W.show(sp, s(4, 5.5), 'drop', {from: 2, dur: 0.5});
    const reach = W.put(s2, W.card(2.6, 1.0, (g, cw, ch) => {
      S.arrow(g, cw * 0.1, ch * 0.5, cw * 0.9, ch * 0.5, {w: 7, color: S.BLUE, head: 32});
    }, {paper: false, frame: false}), -4.6, 1.4, {tilt: 0, anchor: 'center', shadow: false, rotY: 0.5});
    W.show(reach, s(4, 5.4), 'pop');

    // 视频号分发网络
    const video = W.put(s2, W.photoCard(imgs.filming, 3.6, 2.2, {cap: '一条带门店点位的视频', capSize: 26}), 4.6, 0.5, {tilt: TILT});
    W.show(video, s(6), 'pop');
    W.pulse(video, s(8), 0.08, 0.6);
    const vp = W.pin3d(S.ACCENT, 0.6);
    vp.position.set(6.75, 1.2, -0.6);
    s2.add(vp);
    W.show(vp, s(6, 1.0), 'drop', {from: 2, dur: 0.5});
    const places = [['同城推荐', 1.0, -3.6, 0, 2.7], ['好友点赞 · 社交扩散', 8.4, -3.6, 1.56, 4.2], ['搜一搜 · 地图', 9.0, 1.9, 4.89, 2.7], ['社群 · 朋友圈', 0.2, 1.9, 8.42, 2.7]];
    places.forEach(([name, x, z, off, w], i) => {
      const t0 = s(7, off);
      const right = x > 4.6, low = z > 0;
      const c = W.put(s2, tag(name, w, 0.95, {wash: S.WASH.teal, size: 54}), x, z, {tilt: 0.8, rotY: right ? -0.05 : 0.05});
      W.show(c, t0, 'pop');
      // lines leave from the video card's corners and stop at the tag's inner edge
      const from = right ? [6.4, low ? 0.5 : 1.1, low ? 0.4 : -0.3] : [2.8, low ? 0.5 : 1.1, low ? 0.4 : -0.3];
      const to = [x + (right ? -w / 2 : w / 2), 0.45, z + 0.05];
      const ln = W.inkLine([from, to], {width: 3.4, color: S.TEAL});
      s2.add(ln);
      W.show(ln, t0 - 0.05, 'instant');
      W.draw(ln, t0 - 0.05, 0.5);
    });
    const pub = W.put(s2, tag('公域曝光', 2.2, 0.8, {wash: S.WASH.blue, size: 52, color: S.BLUE}), 1.2, -1.6, {tilt: 0.25});
    W.show(pub, s(8, 1.29), 'pop');
    const free = W.put(s2, tag('免费扩散', 2.2, 0.8, {wash: S.WASH.accent, size: 52, color: S.ACCENT}), 8.5, -1.6, {tilt: 0.25});
    W.show(free, s(8, 3.6), 'pop');
    [[10.0, -1.9], [10.9, -2.7], [10.6, -1.1]].forEach(([x, z], i) => {
      const p = W.pawn3d(S.ACCENT, 0.62);
      p.position.set(x, 0.03, z);
      s2.add(p);
      W.show(p, s(8, 3.75 + i * 0.18), 'drop', {from: 1.8, dur: 0.5});
    });
    const deal = W.put(s2, W.photoCard(imgs.customers, 3.3, 2.3, {cap: '成交 · 用户留在微信里', capSize: 26}), 4.6, 3.4, {tilt: 0.62});
    W.show(deal, s(9), 'pop');
    [[1.7, 2.5], [7.5, 2.6], [6.6, 1.2]].forEach(([x, z], i) => {
      const p = W.pawn3d(S.TEAL, 0.62);
      p.position.set(x, 0.03, z);
      s2.add(p);
      W.show(p, s(9, 0.25 + i * 0.15), 'drop', {from: 1.8, dur: 0.5});
      W.move(p, s(9, 1.43) + i * 0.12, [[2.5, 0.03, 3.6], [6.7, 0.03, 3.6], [4.6, 0.03, 2.7]][i], 0.9, {arc: 0.9});
    });
    const channel = W.put(s2, tag('只是流量渠道？', 3.4, 1.0, {size: 58, wash: S.WASH.gray}), -2.4, 3.3, {tilt: 0.5});
    W.show(channel, s(10), 'pop');
    const asset = W.put(s2, tag('流量 ＋ 资产', 5.2, 1.5, {size: 82, hi: S.YELLOW}), 4.6, -5.5, {tilt: 0.78});
    W.show(asset, s(10, 1.99), 'pop');
    W.pulse(asset, s(10, 2.4), 0.1, 0.6);
  }

  // ───────── 站点 3：技术底座（两层）─────────
  const s3 = new THREE.Group();
  s3.position.set(-15.6, 0, 8);
  scene.add(s3);
  const Y1 = 0.45, Y2 = 3.15;
  {
    for (let i = 0; i < 5; i++) {
      const c = W.put(s3, W.card(2.0, 1.2, (g, cw, ch) => S.coupon(g, cw / 2, ch / 2, cw * 0.86, ch * 0.66, {text: '团购'}), {frame: false}), -8.0 + (i % 2) * 0.5, 4.7 + i * 0.12, {tilt: 0.06, rotY: (i - 2) * 0.07, lift: 0.03 + i * 0.016});
      W.show(c, s(11, 0.2 + i * 0.75), 'drop', {from: 2.5, dur: 0.5});
    }
    const bad = W.put(s3, W.card(1.5, 1.5, (g, cw, ch) => S.cross(g, cw / 2, ch / 2, cw * 0.8, S.RED, 16), {frame: false, paper: false}), -5.4, 5.2, {tilt: 0.25, anchor: 'center'});
    W.show(bad, s(11, 2.27), 'pop');
    W.shake(bad, s(15), 0.2, 5, 0.8);

    const slab1 = W.slab(18, 6.4, Y1);
    slab1.position.set(0, 0, 0.6);
    s3.add(slab1);
    W.show(slab1, s(11, 5.23), 'drop', {from: 6, dur: 0.85});
    W.shake(slab1, s(15), 0.012, 4, 0.7);
    const t1 = W.put(s3, tag('第一层 · 点位与商品中台', 7.0, 1.25, {size: 68, hi: S.YELLOW}), 0, -2.2, {tilt: TILT, y: Y1 + 2.1});
    W.show(t1, s(12), 'pop');
    W.hide(t1, s(17) - 0.35, 0.3);

    const row = (z, y) => ({z, y});
    const r1 = row(-0.5, Y1), r2 = row(2.7, Y1);
    const a = W.put(s3, W.card(5.0, 2.3, (g, cw, ch) => {
      S.mapIcon(g, cw * 0.22, ch * 0.5, cw * 0.3, ch * 0.56, S.TEAL);
      S.pin(g, cw * 0.22, ch * 0.5, ch * 0.5, S.ACCENT);
      S.text(g, '门店 POI 认领', cw * 0.66, ch * 0.4, {size: ch * 0.2, maxW: cw * 0.52});
      S.text(g, '把店挂到地图上', cw * 0.66, ch * 0.68, {size: ch * 0.14, color: S.INK_SOFT, maxW: cw * 0.52});
    }), -5.8, r1.z, {tilt: TILT, y: r1.y});
    W.show(a, s(13), 'pop');
    const b = W.put(s3, W.card(5.0, 2.3, (g, cw, ch) => {
      S.pin(g, cw * 0.18, ch * 0.52, ch * 0.56, S.ACCENT);
      S.text(g, '点位与地址匹配', cw * 0.64, ch * 0.36, {size: ch * 0.2, maxW: cw * 0.52});
      S.rect(g, cw * 0.42, ch * 0.56, cw * 0.46, ch * 0.2, {w: 3, overshoot: 2, color: S.INK_SOFT});
      S.text(g, '桂林 · 某某路 12 号', cw * 0.65, ch * 0.66, {size: ch * 0.12, color: S.INK_SOFT, maxW: cw * 0.52});
    }), 0, r1.z, {tilt: TILT, y: r1.y});
    W.show(b, s(13, 2.67), 'pop');
    const c = W.put(s3, W.card(5.0, 2.3, (g, cw, ch) => {
      S.mapIcon(g, cw * 0.24, ch * 0.5, cw * 0.34, ch * 0.6, S.TEAL);
      [[0.14, 0.34], [0.3, 0.62], [0.36, 0.3], [0.2, 0.7]].forEach(([u, v]) => S.pin(g, cw * u, ch * v, ch * 0.24, S.ACCENT));
      S.text(g, '多门店 · 多城市', cw * 0.7, ch * 0.4, {size: ch * 0.19, maxW: cw * 0.52});
      S.text(g, '一个后台管全部', cw * 0.7, ch * 0.68, {size: ch * 0.14, color: S.INK_SOFT, maxW: cw * 0.52});
    }), 5.8, r1.z, {tilt: TILT, y: r1.y});
    W.show(c, s(13, 6.31), 'pop');

    const d = W.put(s3, W.card(5.0, 2.3, (g, cw, ch) => {
      [[0.12, 0.3], [0.32, 0.3], [0.12, 0.66], [0.32, 0.66]].forEach(([u, v]) => S.coupon(g, cw * u, ch * v, cw * 0.17, ch * 0.26, {text: ''}));
      S.text(g, '团购批量上下架', cw * 0.71, ch * 0.4, {size: ch * 0.19, maxW: cw * 0.5});
      S.text(g, '一次配好，多店复用', cw * 0.71, ch * 0.68, {size: ch * 0.13, color: S.INK_SOFT, maxW: cw * 0.5});
    }), -5.8, r2.z, {tilt: TILT, y: r2.y});
    W.show(d, s(14), 'pop');
    const e = W.put(s3, W.card(5.0, 2.3, (g, cw, ch) => {
      S.rect(g, cw * 0.08, ch * 0.26, cw * 0.3, ch * 0.48, {w: 3.5, overshoot: 2, color: S.TEAL, fill: S.WASH.teal});
      S.text(g, '128', cw * 0.23, ch * 0.5, {size: ch * 0.26, color: S.TEAL});
      S.arrow(g, cw * 0.4, ch * 0.5, cw * 0.5, ch * 0.5, {w: 5, head: 20, color: S.ACCENT});
      S.rect(g, cw * 0.52, ch * 0.26, cw * 0.3, ch * 0.48, {w: 3.5, overshoot: 2, color: S.ACCENT, fill: S.WASH.accent});
      S.text(g, '127', cw * 0.67, ch * 0.5, {size: ch * 0.26, color: S.ACCENT});
      S.text(g, '库存实时同步', cw / 2, ch * 0.86, {size: ch * 0.13, color: S.INK_SOFT, maxW: cw * 0.52});
    }), 0, r2.z, {tilt: TILT, y: r2.y});
    W.show(e, s(14, 2.95), 'pop');
    const f = W.put(s3, W.card(5.0, 2.3, (g, cw, ch) => {
      S.doc(g, cw * 0.2, ch * 0.5, cw * 0.24, ch * 0.6);
      S.stamp(g, cw * 0.375, ch * 0.64, '报白', {color: S.GREEN, size: ch * 0.15});
      S.text(g, '类目报白 · 资质', cw * 0.735, ch * 0.4, {size: ch * 0.18, maxW: cw * 0.49});
      S.text(g, '合规才能上架', cw * 0.735, ch * 0.68, {size: ch * 0.14, color: S.INK_SOFT, maxW: cw * 0.49});
    }), 5.8, r2.z, {tilt: TILT, y: r2.y});
    W.show(f, s(14, 4.47), 'pop');

    for (let i = 0; i < 9; i++) {
      const p = W.pin3d(S.ACCENT, 0.46);
      p.position.set(-8 + i * 2, Y1, 3.45);
      s3.add(p);
      W.show(p, s(15, 0.3 + i * 0.17), 'drop', {from: 2, dur: 0.45});
    }
    [['批量', -4.6, 0.3], ['模板化', -1.6, 2.49], ['可复制', 1.4, 3.47]].forEach(([name, x, off]) => {
      const c = W.put(s3, tag(name, 2.6, 1.25, {size: 72, hi: S.YELLOW}), x, 5.3, {tilt: 0.72});
      W.show(c, s(16, off), 'pop');
    });
    for (let i = 0; i < 4; i++) {
      const c = W.put(s3, W.card(1.45, 1.45, (g, cw, ch) => storeIcon(g, cw / 2, ch / 2, cw * 0.9), {frame: false}), 4.6 + i * 1.55, 5.3, {tilt: 0.72});
      W.show(c, s(16, 4.6 + i * 0.15), 'pop');
    }

    // 第二层
    const slab2 = W.slab(18, 6.4, 0.45, '#e9e2d0');
    slab2.position.set(0, 2.7, -3.4);
    s3.add(slab2);
    W.show(slab2, s(17), 'drop', {from: 6, dur: 0.85});
    for (const [x, z] of [[-8.6, -6.3], [8.6, -6.3], [-8.6, -0.5], [8.6, -0.5]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.7, 0.26), new THREE.MeshLambertMaterial({color: '#d9cfb8'}));
      post.position.set(x, 1.35, z);
      s3.add(post);
      W.show(post, s(17, 0.1), 'growY', {dur: 0.5});
    }

    const MX = [-6.6, -2.2, 2.2, 6.6];
    [['① 内容挂载', 0], ['② 分销分账', 1], ['③ 核销履约', 2], ['④ 数据归因', 3]].forEach(([name, i]) => {
      const c = W.put(s3, tag(name, 3.9, 0.9, {size: 60, hi: S.WASH.teal}), MX[i], -5.4, {tilt: TILT, y: Y2 + 3.05});
      W.show(c, s(18 + i), 'pop');
    });

    // ① 内容挂载
    const m1 = W.put(s3, W.photoCard(imgs.filming, 2.8, 1.7, {}), MX[0], -4.45, {tilt: TILT, y: Y2});
    W.show(m1, s(18, 0.5), 'pop');
    [['短视频', -1.35, -3.25, 1.93], ['直播', 0, -3.25, 2.87], ['图文', 1.35, -3.25, 3.68], ['朋友圈', -0.7, -2.55, 4.51], ['公众号', 0.7, -2.55, 5.4]].forEach(([name, dx, z, off]) => {
      const c = W.put(s3, tag(name, 1.25, 0.62, {size: 44, wash: S.WASH.teal}), MX[0] + dx, z, {tilt: 0.75, y: Y2});
      W.show(c, s(18, off), 'pop');
    });
    const m1n = W.put(s3, tag('一套素材 · 多端挂载', 3.6, 0.8, {size: 52, hi: S.YELLOW}), MX[0], -1.6, {tilt: 0.25, y: Y2});
    W.show(m1n, s(18, 6.41), 'pop');

    // ② 分销分账
    [['店员', -1.15, 2.19], ['达人', 0, 2.85], ['老客', 1.15, 3.52]].forEach(([name, dx, off]) => {
      const p = W.pawn3d(dx === 0 ? S.ACCENT : S.TEAL, 0.78);
      p.position.set(MX[1] + dx, Y2, -4.5);
      s3.add(p);
      W.show(p, s(19, off), 'drop', {from: 1.8, dur: 0.5});
      const c = W.put(s3, tag(name, 1.15, 0.62, {size: 44}), MX[1] + dx, -3.75, {tilt: 0.75, y: Y2});
      W.show(c, s(19, off + 0.1), 'pop');
    });
    const m2n = W.put(s3, tag('差异化佣金', 3.4, 0.7, {size: 54, hi: S.YELLOW}), MX[1], -3.0, {tilt: 0.25, y: Y2});
    W.show(m2n, s(19, 4.39), 'pop');
    for (let i = 0; i < 3; i++) {
      const cn = W.coin3d(0.36);
      cn.position.set(MX[1] - 0.9 + i * 0.9, Y2 + 0.06, -2.65);
      s3.add(cn);
      W.show(cn, s(19, 6.24 + i * 0.14), 'drop', {from: 1.6, dur: 0.45});
    }
    const m2s = W.put(s3, tag('按核销结果结算', 3.4, 0.8, {size: 52}), MX[1], -1.5, {tilt: 0.25, y: Y2});
    W.show(m2s, s(19, 6.5), 'pop');

    // ③ 核销履约
    const m3a = W.put(s3, W.photoCard(imgs.qr_scan, 2.5, 1.75, {}), MX[2] - 1.05, -4.45, {tilt: TILT, y: Y2});
    W.show(m3a, s(20, 0.5), 'pop');
    const m3b = W.put(s3, W.card(2.3, 1.4, (g, cw, ch) => {
      S.coupon(g, cw * 0.44, ch * 0.52, cw * 0.72, ch * 0.52, {text: '券码'});
      S.stamp(g, cw * 0.74, ch * 0.3, '已核销', {color: S.GREEN, size: ch * 0.19, rot: -0.2});
    }), MX[2] + 1.15, -4.45, {tilt: TILT, y: Y2});
    W.show(m3b, s(20, 2.27), 'pop');
    const m3c = W.put(s3, tag('撤销核销', 2.3, 0.72, {size: 48, wash: S.WASH.accent}), MX[2] + 1.15, -2.95, {tilt: 0.3, y: Y2});
    W.show(m3c, s(20, 3.6), 'pop');
    const m3d = W.put(s3, W.card(2.3, 1.15, (g, cw, ch) => {
      S.clock(g, cw * 0.2, ch * 0.5, ch * 0.28);
      S.text(g, '过期自动退', cw * 0.64, ch * 0.5, {size: ch * 0.24, maxW: cw * 0.5});
    }), MX[2] - 1.1, -1.6, {tilt: 0.75, y: Y2});
    W.show(m3d, s(20, 5.04), 'pop');
    const m3e = W.put(s3, W.card(2.2, 1.15, (g, cw, ch) => {
      S.doc(g, cw * 0.24, ch * 0.5, cw * 0.26, ch * 0.7);
      S.text(g, '售后单', cw * 0.66, ch * 0.5, {size: ch * 0.3});
    }), MX[2] + 1.2, -1.6, {tilt: 0.75, y: Y2});
    W.show(m3e, s(20, 6.48), 'pop');

    // ④ 数据归因
    const CH = 2.7, base = 0.55;
    const m4 = W.put(s3, W.card(3.9, CH, (g, cw, ch) => {
      S.text(g, '一条视频带来了什么', cw / 2, ch * 0.12, {size: ch * 0.12});
      S.line(g, cw * 0.12, ch * (1 - base / CH), cw * 0.9, ch * (1 - base / CH), {w: 4});
      S.line(g, cw * 0.12, ch * 0.22, cw * 0.12, ch * (1 - base / CH), {w: 4});
      ['曝光', '下单', '核销', '复购'].forEach((n, i) => S.text(g, n, cw * (0.25 + i * 0.18), ch * 0.93, {size: ch * 0.1, color: S.INK_SOFT}));
    }), MX[3], -4.2, {tilt: TILT, y: Y2});
    W.show(m4, s(21, 0.5), 'pop');
    const barH = [1.75, 1.2, 0.85, 0.55], barC = [S.BLUE, S.TEAL, S.ACCENT, S.YELLOW];
    barH.forEach((bh, i) => {
      const x = MX[3] + (0.25 + i * 0.18 - 0.5) * 3.9;
      const c = W.put(s3, W.card(0.62, bh, (g, cw, ch) => {
        S.wash(g, [[6, 6], [cw - 6, 6], [cw - 6, ch - 6], [6, ch - 6]], barC[i], 0.85);
        S.rect(g, 6, 6, cw - 12, ch - 12, {w: 3.5, overshoot: 2});
      }, {frame: false}), x, -4.2 - base * COS_T, {tilt: TILT, y: Y2 + base * SIN_T, lift: 0.04, shadow: false});
      W.show(c, s(21, [2.67, 5.31, 6.26, 7.13][i]), 'growY', {dur: 0.5});
    });

    const hard = W.put(s3, tag('商家自己做不动', 5.2, 1.0, {size: 62, wash: S.WASH.red}), -4.4, -0.4, {tilt: 0.25, y: Y2});
    W.show(hard, s(22, 1.57), 'pop');
    const pay = W.put(s3, tag('最愿意付费', 4.6, 1.0, {size: 70, hi: S.YELLOW}), 2.6, -0.4, {tilt: 0.25, y: Y2});
    W.show(pay, s(22, 3.69), 'pop');
    for (let i = 0; i < 3; i++) {
      const cn = W.coin3d(0.4);
      cn.position.set(6.0 + i * 0.95, Y2 + 0.06, -0.95);
      s3.add(cn);
      W.show(cn, s(22, 3.9 + i * 0.15), 'drop', {from: 1.6, dur: 0.45});
    }
  }

  // ───────── 站点 4：四条营收线 ─────────
  const s4 = new THREE.Group();
  s4.position.set(15.6, 0, 8);
  scene.add(s4);
  {
    const lines = [
      {x: -7.2, title: 'SaaS 订阅', icon: (g, cw, ch) => S.calendar(g, cw * 0.5, ch * 0.56, cw * 0.3, ch * 0.4, S.BLUE), sub: '按月 · 按门店', t: [s(24, 0), s(24, 1.88)], wash: S.WASH.blue},
      {x: -2.4, title: '核销技术服务费', icon: (g, cw, ch) => { ticketIcon(g, cw * 0.4, ch * 0.56, cw * 0.3, ch * 0.34); S.text(g, '%', cw * 0.7, ch * 0.56, {size: ch * 0.34, color: S.ACCENT}); }, sub: '按成交 / 核销抽点', t: [s(24, 3.17), s(24, 4.74)], wash: S.WASH.accent},
      {x: 2.4, title: '机构服务费', icon: (g, cw, ch) => splitIcon(g, cw * 0.5, ch * 0.58, cw * 0.44), sub: '官方分账 · 自动结算', t: [s(25, 0), s(25, 2.44)], wash: S.WASH.teal},
      {x: 7.2, title: '代运营 · 同城投流', icon: (g, cw, ch) => { S.megaphone(g, cw * 0.34, ch * 0.58, ch * 0.44); S.rocket(g, cw * 0.7, ch * 0.58, ch * 0.46); }, sub: '做内容 · 加热', t: [s(25, 6.26), s(25, 8.57)], wash: S.WASH.yellow},
    ];
    lines.forEach((L, i) => {
      const c = W.put(s4, W.card(4.0, 3.2, (g, cw, ch) => {
        g.save(); g.fillStyle = L.wash; g.fillRect(0, 0, cw, ch); g.restore();
        S.text(g, L.title, cw / 2, ch * 0.19, {size: ch * 0.17, maxW: cw * 0.88});
        L.icon(g, cw, ch);
      }), L.x, -1.4, {tilt: TILT});
      W.show(c, L.t[0], 'pop');
      W.pulse(c, L.t[0] + 0.45, 0.07, 0.5);
      const sub = W.put(s4, tag(L.sub, 3.5, 0.85, {size: 52, hi: S.YELLOW}), L.x, -0.75, {tilt: TILT, lift: 0.5});
      W.show(sub, L.t[1], 'drop', {from: 2.2, dur: 0.55});
      const cn = W.coin3d(0.34);
      cn.position.set(L.x + 1.7, 0.06, 0.9);
      s4.add(cn);
      W.show(cn, L.t[1] + 0.2, 'drop', {from: 1.6, dur: 0.45});
    });
    const light = W.put(s4, tag('轻：卖工具', 4.2, 1.4, {size: 72, wash: S.WASH.blue}), -5.4, 4.3, {tilt: 0.5});
    W.show(light, s(26), 'pop');
    const heavy = W.put(s4, tag('重：卖结果', 4.6, 1.4, {size: 72, wash: S.WASH.accent}), -0.5, 4.3, {tilt: 0.5});
    W.show(heavy, s(26, 2.28), 'pop');
    const both = W.put(s4, W.card(3.2, 1.4, (g, cw, ch) => S.stamp(g, cw / 2, ch / 2, '可以叠加', {color: S.ACCENT, size: ch * 0.36, rot: -0.06}), {frame: false}), 4.8, 4.3, {tilt: 0.5});
    W.show(both, s(26, 4.41), 'pop');
  }

  // ───────── 站点 5：窗口期（需求与供给的时间差）─────────
  const s5 = new THREE.Group();
  s5.position.set(0, 0, 1.2);
  scene.add(s5);
  {
    const CW = 12, CH = 6.4;
    const baseC = W.put(s5, W.card(CW, CH, (g, cw, ch) => {
      S.text(g, '需求起来了，供给还没跟上', cw / 2, ch * 0.13, {size: ch * 0.1});
      S.line(g, cw * 0.1, ch * 0.84, cw * 0.92, ch * 0.84, {w: 6});
      S.line(g, cw * 0.1, ch * 0.26, cw * 0.1, ch * 0.84, {w: 6});
      S.arrow(g, cw * 0.84, ch * 0.9, cw * 0.92, ch * 0.9, {w: 4, head: 16, color: S.INK_SOFT});
      S.text(g, '时间', cw * 0.78, ch * 0.92, {size: ch * 0.06, color: S.INK_SOFT});
      S.text(g, '量', cw * 0.06, ch * 0.24, {size: ch * 0.06, color: S.INK_SOFT});
    }), 0, 0, {tilt: TILT});
    W.show(baseC, s(28, -0.6), 'drop', {from: 6, dur: 0.85});

    const curve = (fn) => { const out = []; for (let i = 0; i <= 36; i++) { const u = i / 36; out.push([0.1 + u * 0.8, 0.84 - fn(u) * 0.56]); } return out; };
    const dPts = curve(u => 0.12 + 0.78 * Math.pow(u, 1.35) + 0.03 * Math.sin(u * 9));
    const sPts = curve(u => 0.06 + 0.2 * u + 0.02 * Math.sin(u * 7 + 1));
    const layer = (draw) => W.card(CW, CH, (g, cw, ch) => {
      const P = pts => pts.map(([u, v]) => [u * cw, v * ch]);
      draw(g, cw, ch, P);
    }, {frame: false, paper: false});
    const demand = W.put(s5, layer((g, cw, ch, P) => {
      const pts = P(dPts);
      S.stroke(g, pts, {w: 12, color: S.ACCENT, jitter: 1.2, passes: 1});
      S.label(g, '商家需求', cw * 0.74, ch * 0.3, {size: ch * 0.075, color: S.ACCENT, hi: S.WASH.accent});
    }), 0, 0, {tilt: TILT, lift: 0.03, shadow: false});
    W.show(demand, s(28, 1.93), 'instant');
    W.wipe(demand, s(28, 1.93), 1.3);
    const supply = W.put(s5, layer((g, cw, ch, P) => {
      const pts = P(sPts);
      S.stroke(g, pts, {w: 11, color: S.BLUE, jitter: 1.2, passes: 1});
      S.label(g, '成熟的工具供给', cw * 0.8, ch * 0.8, {size: ch * 0.058, color: S.BLUE, hi: S.WASH.blue});
    }), 0, 0, {tilt: TILT, lift: 0.06, shadow: false});
    W.show(supply, s(28, 4.41), 'instant');
    W.wipe(supply, s(28, 4.41), 1.3);
    const gap = W.put(s5, layer((g, cw, ch, P) => {
      const d = P(dPts), sp = P(sPts);
      const poly = [...d.slice(8), ...sp.slice(8).reverse()];
      g.save(); g.globalAlpha = 0.5; g.fillStyle = S.YELLOW; g.beginPath(); poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.restore();
      const i0 = 22, x = d[i0][0];
      S.arrow(g, x, (d[i0][1] + sp[i0][1]) / 2, x, d[i0][1] + 14, {w: 6, head: 26, color: S.INK});
      S.arrow(g, x, (d[i0][1] + sp[i0][1]) / 2, x, sp[i0][1] - 14, {w: 6, head: 26, color: S.INK});
      S.stamp(g, x + cw * 0.1, (d[i0][1] + sp[i0][1]) / 2, '机会', {color: S.ACCENT, size: ch * 0.1, rot: -0.08});
      S.text(g, '时间差', x - cw * 0.03, (d[i0][1] + sp[i0][1]) / 2, {size: ch * 0.06, color: S.INK_SOFT, align: 'right'});
    }), 0, 0, {tilt: TILT, lift: 0.09, shadow: false});
    W.show(gap, s(28, 6.68), 'instant');
    W.wipe(gap, s(28, 6.68), 0.9);
  }
  buildingSpots.filter((_, i) => i % 3 === 1).slice(0, 14).forEach(([x, z], i) => pinAt(x, z, s(29, 0.2 + i * 0.12), 0.62));

  // ───────── 相机时间线 ─────────
  const KEYS = [
    {t: 0.0, pos: [0, 50, 36], look: [0, 0, 2]},
    {t: 1.7, pos: [-18.2, 17.2, 5.4], look: [-18.2, 0.2, -7.4]},
    {t: 12.4, pos: [-17.8, 16.4, 4.8], look: [-17.8, 0.2, -7.6]},
    {t: 14.2, pos: [-12.6, 13.6, 2.4], look: [-12.6, 0.5, -7.4]},
    {t: 22.4, pos: [-12.2, 13.2, 2.2], look: [-12.2, 0.5, -7.4]},
    {t: 24.4, pos: [8.6, 16.0, 4.4], look: [8.6, 0.6, -8.0]},
    {t: 30.2, pos: [9.0, 15.4, 4.0], look: [9.0, 0.6, -8.0]},
    {t: 32.2, pos: [19.6, 16.0, 4.4], look: [19.6, 0.6, -8.0]},
    {t: 60.2, pos: [19.2, 15.4, 4.0], look: [19.2, 0.6, -8.0]},
    {t: 64.9, pos: [19.0, 15.2, 3.9], look: [19.0, 0.6, -8.0]},
    {t: 66.8, pos: [-15.6, 18.0, 21.0], look: [-15.6, 0.8, 9.0]},
    {t: 103.6, pos: [-15.0, 17.4, 20.4], look: [-15.0, 0.8, 9.0]},
    {t: 105.0, pos: [-15.6, 21.0, 12.6], look: [-15.6, 3.6, 4.6]},
    {t: 146.4, pos: [-15.6, 20.4, 12.2], look: [-15.6, 3.6, 4.6]},
    {t: 148.4, pos: [15.6, 18.0, 22.0], look: [15.6, 0.8, 9.2]},
    {t: 174.4, pos: [15.0, 17.4, 21.4], look: [15.0, 0.8, 9.2]},
    {t: 176.6, pos: [0, 21.5, 17.0], look: [0, 3.4, 0.4]},
    {t: 186.6, pos: [0, 20.6, 16.4], look: [0, 3.4, 0.4]},
    {t: 188.6, pos: [0, 52, 30], look: [0, 0, 0.5]},
    {t: 192.0, pos: [0, 50, 29], look: [0, 0, 0.5]},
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

  // ───────── 屏幕文字（章节条 / 片尾）─────────
  const labels = createScreenLabels({camera, canvas, container: stage, fontFamily, fontSize: 34 * px, padding: 14 * px,
    lineWidth: 2 * px, background: '#2b2a28', color: '#f4efe4', backgroundOpacity: 0.9, borderRadius: 10 * px});
  labels.addHud({id: 'chapter', text: '', position: [56 * px, 46 * px], fontSize: 36 * px});
  labels.addHud({id: 'topic', text: '视频号 POI 团购 · 软件技术与营销趋势', position: [width - 56 * px, 54 * px], align: 'right',
    fontSize: 26 * px, backgroundOpacity: 0, color: '#6b645a'});
  labels.addHud({id: 'endtitle', text: '', position: [width / 2, 96 * px], align: 'center', fontSize: 50 * px,
    background: '#e8622c', color: '#fffaf0', padding: 20 * px});
  labels.addHud({id: 'intro', text: '', position: [width / 2, height * 0.47], align: 'center', fontSize: 62 * px,
    background: '#2b2a28', color: '#f4efe4', padding: 30 * px});
  const chapters = [[0, '① 趋势切换'], [23.2, '② 流量结构'], [65.4, '③ 技术底座 · 点位与商品中台'], [104.1, '③ 技术底座 · 分发与履约'], [147.0, '④ 四条营收线'], [175.0, '⑤ 窗口期']];
  function setHud(t) {
    let text = '';
    for (const [t0, name] of chapters) if (t >= t0) text = name;
    labels.setText('chapter', text);
    labels.setText('topic', t < 176.6 ? '视频号 POI 团购 · 软件技术与营销趋势' : '');
    labels.setText('endtitle', t >= s(29) + 0.2 ? '把技术底座做扎实，吃到这波红利' : '');
    labels.setText('intro', t < 1.5 ? '视频号 POI 团购 · 软件技术与营销趋势' : '');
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
