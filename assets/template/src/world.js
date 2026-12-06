// three.js building blocks for the hand-drawn world: paper cards, pins, slabs, coins,
// ink lines and a tiny keyframe system that turns the timeline into motion.
import * as THREE from 'three';
import {Line2} from 'three/addons/lines/Line2.js';
import {LineGeometry} from 'three/addons/lines/LineGeometry.js';
import {LineSegments2} from 'three/addons/lines/LineSegments2.js';
import {LineSegmentsGeometry} from 'three/addons/lines/LineSegmentsGeometry.js';
import {LineMaterial} from 'three/addons/lines/LineMaterial.js';
import * as S from './sketch.js';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = {
  lin: t => t,
  out: t => 1 - Math.pow(1 - t, 3),
  in: t => t * t * t,
  inOut: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  back: t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  bounce: t => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};

function hashRng(seed) {
  let a = (Math.imul(seed | 0, 2654435761) + 0x9E3779B9) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ELEV = 0.94;               // nominal camera elevation (rad) used to face outlines toward the lens

export function createWorld({canvas, width, height, speed = 1}) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true});
  renderer.debug.checkShaderErrors = true;
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    throw new Error(`[THREE_SHADER_ERROR] ${gl.getProgramInfoLog(program) || ''}\n${gl.getShaderInfoLog(vertex) || ''}\n${gl.getShaderInfoLog(fragment) || ''}`);
  };
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor('#efe8da');
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, width / height, 1, 400);
  scene.add(new THREE.HemisphereLight('#fffaf0', '#cbbfa9', 2.2));
  const sun = new THREE.DirectionalLight('#fff6e6', 1.7);
  sun.position.set(-9, 22, 14);
  scene.add(sun);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const disposables = new Set();
  const animated = [];

  function texture(canvasSource) {
    const t = new THREE.CanvasTexture(canvasSource);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, maxAniso);
    disposables.add(t);
    renderer.initTexture(t);
    return t;
  }

  const blobTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(58,44,26,0.60)');
    grd.addColorStop(0.55, 'rgba(58,44,26,0.26)');
    grd.addColorStop(1, 'rgba(58,44,26,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    return texture(c);
  })();

  function shadow(w, d, opacity = 0.5) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({map: blobTex, transparent: true, opacity, depthWrite: false}));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.014;
    m.renderOrder = -1;
    disposables.add(m.material); disposables.add(m.geometry);
    return m;
  }

  function inkLine(pts, o = {}) {
    const geo = new LineGeometry();
    geo.setPositions(pts.flat());
    const mat = new LineMaterial({
      color: new THREE.Color(o.color ?? S.INK), linewidth: o.width ?? 3, worldUnits: !!o.world,
      dashed: !!o.dash, dashSize: o.dashSize ?? 0.3, gapSize: o.gap ?? 0.2, transparent: true, opacity: o.opacity ?? 1,
    });
    mat.resolution.set(width, height);
    const l = new Line2(geo, mat);
    l.computeLineDistances();
    l.userData.segments = pts.length - 1;
    disposables.add(geo); disposables.add(mat);
    return l;
  }

  function inkSegments(pairs, o = {}) {
    const geo = new LineSegmentsGeometry();
    geo.setPositions(pairs.flat(2));
    const mat = new LineMaterial({
      color: new THREE.Color(o.color ?? S.INK), linewidth: o.width ?? 3, worldUnits: !!o.world,
      transparent: true, opacity: o.opacity ?? 1,
    });
    mat.resolution.set(width, height);
    const l = new LineSegments2(geo, mat);
    l.computeLineDistances();
    disposables.add(geo); disposables.add(mat);
    return l;
  }

  function ringPts(rx, ry, a0 = 0, a1 = Math.PI * 2, n = 32, cx = 0, cy = 0, z = 0) {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, z]);
    }
    return out;
  }

  // ───────── cards ─────────
  function card(w, h, draw, o = {}) {
    const ppu = o.ppu ?? 150;
    const cw = Math.max(8, Math.round(w * ppu)), ch = Math.max(8, Math.round(h * ppu));
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const g = c.getContext('2d');
    const paper = o.paper !== false;
    if (paper) S.paperFill(g, cw, ch, cw * 31 + ch * 7 + 3);
    if (o.frame !== false) S.rect(g, 9, 9, cw - 18, ch - 18, {w: 5, jitter: 2.2, color: o.frameColor ?? S.INK});
    draw(g, cw, ch);
    const mat = new THREE.MeshBasicMaterial({map: texture(c), transparent: true, alphaTest: paper ? 0 : 0.04});
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    disposables.add(mat); disposables.add(mesh.geometry);
    const grp = new THREE.Group();
    grp.add(mesh);
    grp.userData = {mesh, mat, w, h};
    c.width = c.height = 0;   // the texture is uploaded already; free the backing store
    return grp;
  }

  // Put a card into the world. Returns the container that animations drive.
  function put(parent, obj, x, z, o = {}) {
    const {tilt = 0.8, y = 0, rotY = 0, anchor = 'bottom', shadow: sh = 'auto', lift = 0} = o;
    const u = obj.userData;
    // Cards lying almost flat must clear the ground (and the road bands) even while the
    // boil jitter tilts them, otherwise the ground plane cuts one side off.
    const flat = tilt < 0.3;
    const lf = Math.max(lift, flat ? 0.024 + u.w * 0.005 : 0);
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.rotation.y = rotY;
    obj.rotation.x = -Math.PI / 2 + tilt;
    obj.position.set(0, lf * Math.cos(tilt), lf * Math.sin(tilt));
    const centerOffset = anchor === 'bottom' ? u.h / 2 : 0;
    u.mesh.position.y = centerOffset;
    holder.add(obj);
    if (sh !== false) {
      const standing = tilt > 0.3;
      const s = sh === 'auto' ? (standing ? [u.w * 1.12, 1.0, 0.5] : [u.w * 1.06, u.h * 1.06, 0.32]) : sh;
      const sm = shadow(s[0], s[1], s[2]);
      const zc = anchor === 'bottom' && !standing ? -u.h / 2 : 0;
      sm.position.set(standing ? 0 : 0.08, 0.014, (standing ? 0.18 : 0.08) + zc);
      holder.add(sm);
      holder.userData.shadowMesh = sm;
    }
    parent.add(holder);
    holder.userData = {...holder.userData, mesh: u.mesh, mat: u.mat, w: u.w, h: u.h, flat};
    return holder;
  }

  function photoCard(img, w, h, o = {}) {
    const capSize = o.capSize ?? 30;
    return card(w, h, (g, cw, ch) => {
      S.photo(g, img, 16, 16, cw - 32, ch - 32 - (o.cap ? capSize * 1.5 : 0), {border: 6, cap: o.cap, capSize});
      if (o.note) S.text(g, o.note, cw / 2, ch - 22, {size: 26, color: S.INK_SOFT});
    }, {frame: false, ppu: o.ppu ?? 150});
  }

  // ───────── 3D props ─────────
  function pin3d(color = S.ACCENT, s = 1) {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({color});
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42 * s, 22, 14), mat);
    head.position.y = 1.25 * s;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.3 * s, 0.95 * s, 18), mat);
    tip.rotation.x = Math.PI;
    tip.position.y = 0.5 * s;
    g.add(head, tip);
    const bb = new THREE.Group();
    bb.position.y = 1.25 * s;
    bb.rotation.x = -ELEV;
    const ce = Math.cos(ELEV), se = Math.sin(ELEV);
    bb.add(inkLine(ringPts(0.44 * s, 0.44 * s, 0, Math.PI * 2, 30), {width: 3}));
    const baseY = -0.275 * s * ce, apexY = -1.22 * s * ce;
    bb.add(inkLine([[-0.3 * s, baseY, 0], [0, apexY, 0], [0.3 * s, baseY, 0]], {width: 3}));
    g.add(bb);
    const sm = shadow(1.0 * s, 0.55 * s, 0.45);
    sm.position.z = 0.05 * s;
    g.add(sm);
    disposables.add(mat); disposables.add(head.geometry); disposables.add(tip.geometry);
    return g;
  }

  function pawn3d(color = S.TEAL, s = 1) {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({color});
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3 * s, 18, 12), mat);
    head.position.y = 1.0 * s;
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.42 * s, 1.0 * s, 20), mat);
    body.position.y = 0.5 * s;
    g.add(head, body);
    const bb = new THREE.Group();
    bb.position.y = 1.0 * s;
    bb.rotation.x = -ELEV;
    const ce = Math.cos(ELEV), se = Math.sin(ELEV);
    bb.add(inkLine(ringPts(0.31 * s, 0.31 * s, 0, Math.PI * 2, 26), {width: 3}));
    const by = -1.0 * s * ce;
    bb.add(inkLine([[-0.1 * s, -0.1 * s, 0], [-0.41 * s, by, 0]], {width: 3}));
    bb.add(inkLine([[0.1 * s, -0.1 * s, 0], [0.41 * s, by, 0]], {width: 3}));
    bb.add(inkLine(ringPts(0.41 * s, 0.41 * s * se, Math.PI, Math.PI * 2, 16, 0, by), {width: 3}));
    g.add(bb);
    const sm = shadow(1.0 * s, 0.55 * s, 0.4);
    sm.position.z = 0.05 * s;
    g.add(sm);
    disposables.add(mat); disposables.add(head.geometry); disposables.add(body.geometry);
    return g;
  }

  function coin3d(r = 0.42) {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({color: S.YELLOW});
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.1, 28), mat);
    g.add(m);
    g.add(inkLine(ringPts(r * 1.03, r * 1.03, 0, Math.PI * 2, 28, 0, 0.055), {width: 3}));
    g.add(inkLine(ringPts(r * 0.66, r * 0.66, 0, Math.PI * 2, 22, 0, 0.056), {width: 2, color: S.INK_SOFT}));
    disposables.add(mat); disposables.add(m.geometry);
    return g;
  }

  function slab(w, d, h, color = '#efe6d2', o = {}) {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({color});
    const box = new THREE.Mesh(new THREE.BoxGeometry(w * 0.985, h, d * 0.985), mat);
    box.position.y = h / 2;
    g.add(box);
    const x = w / 2, z = d / 2, y0 = 0.01, y1 = h + 0.005;
    const edge = (a, b) => inkLine([a, b], {width: o.lineWidth ?? 3.2, color: o.lineColor ?? S.INK});
    g.add(edge([-x, y1, -z], [x, y1, -z]), edge([x, y1, -z], [x, y1, z]), edge([x, y1, z], [-x, y1, z]), edge([-x, y1, z], [-x, y1, -z]));
    g.add(edge([-x, y0, z], [-x, y1, z]), edge([x, y0, z], [x, y1, z]), edge([-x, y0, -z], [-x, y1, -z]), edge([x, y0, -z], [x, y1, -z]));
    g.add(edge([-x, y0, z], [x, y0, z]), edge([x, y0, z], [x, y0, -z]), edge([x, y0, -z], [-x, y0, -z]), edge([-x, y0, -z], [-x, y0, z]));
    disposables.add(mat); disposables.add(box.geometry);
    return g;
  }

  function funnel3d(rTop = 2.2, rBot = 0.5, h = 2.6, neck = 0.7, color = '#c6d3df') {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({color, side: THREE.DoubleSide});
    const profile = [new THREE.Vector2(rBot, 0), new THREE.Vector2(rBot, neck), new THREE.Vector2(rTop, h)];
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 44), mat);
    g.add(mesh);
    const rim = [];
    for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2; rim.push([Math.cos(a) * rTop, h + 0.01, Math.sin(a) * rTop]); }
    g.add(inkLine(rim, {width: 3.4}));
    const inner = [];
    for (let i = 0; i <= 30; i++) { const a = Math.PI + (i / 30) * Math.PI; inner.push([Math.cos(a) * rTop * 0.9, h - 0.25, Math.sin(a) * rTop * 0.9]); }
    g.add(inkLine(inner, {width: 2.4, color: S.INK_SOFT}));
    g.add(inkLine([[-rTop, h, 0], [-rBot, neck, 0], [-rBot, 0, 0], [rBot, 0, 0], [rBot, neck, 0], [rTop, h, 0]], {width: 3.4}));
    disposables.add(mat); disposables.add(mesh.geometry);
    return g;
  }

  // ───────── animation ─────────
  function register(obj, boil = false) {
    if (obj.userData.reg) return;
    obj.userData.reg = true;
    obj.userData.base = {p: obj.position.clone(), r: obj.rotation.clone(), s: obj.scale.clone()};
    obj.userData.tIn = -1;
    obj.userData.anims = [];
    obj.userData.boil = boil;
    obj.userData.boilSeed = animated.length * 17 + 3;
    obj.userData.mats = [];
    obj.traverse(o => { if (o.material) { obj.userData.mats.push({m: o.material, o: o.material.opacity}); } });
    obj.userData.lastOpacity = 1;
    animated.push(obj);
  }

  // 整片播放倍率：所有"秒"为单位的动画时长同步压缩，
  // 等价于先把 1× 版本渲好再整体加速（video-config.json 的 speed 字段）。
  const SPEED = Number(speed) > 0 ? Number(speed) : 1;
  const K = 1 / SPEED;

  function show(obj, t0, kind = 'pop', o = {}) {
    register(obj, o.boil === true);      // 手绘线条的持续抖动默认关闭：落位后要真的静止
    const u = obj.userData;
    u.tIn = t0;
    u.inKind = kind;
    u.inDur = (o.dur ?? (kind === 'pop' ? 0.5 : kind === 'drop' ? 0.75 : kind === 'grow' ? 0.6 : 0.55)) * K;
    u.inFrom = o.from ?? 4;
    u.inOff = o.off ?? [0, 0, 1];
    // 入场结束后的一记阻尼回弹：晃两下、衰减到零，然后完全静止
    u.settle = kind !== 'instant' && o.settle !== false;
    u.settleDur = (o.settleDur ?? 0.52) * K;
    u.settleAmp = o.settleAmp ?? 1;
    return obj;
  }

  function hide(obj, t0, dur = 0.4) {
    register(obj);
    obj.userData.tOut = t0;
    obj.userData.tOutDur = dur * K;
    return obj;
  }

  function anim(obj, a) {
    register(obj);
    if (a.dur) a = {...a, dur: a.dur * K};
    obj.userData.anims.push(a);
    obj.userData.anims.sort((x, y) => x.t0 - y.t0);
    return obj;
  }

  const draw = (lineObj, t0, dur = 0.6) => anim(lineObj, {kind: 'draw', t0, dur, geo: lineObj.geometry, segments: lineObj.userData.segments});
  const pulse = (obj, t0, amp = 0.14, dur = 0.5) => anim(obj, {kind: 'pulse', t0, dur, amp});
  const spin = (obj, t0, turns = 1, dur = 0.6) => anim(obj, {kind: 'spin', t0, dur, turns});
  const shake = (obj, t0, amp = 0.09, times = 5, dur = 0.8) => anim(obj, {kind: 'shake', t0, dur, amp, times});
  const move = (obj, t0, to, dur = 0.8, o = {}) => anim(obj, {kind: 'move', t0, dur, from: o.from ?? null, to, arc: o.arc ?? 0});
  const fade = (obj, t0, from, to, dur = 0.5) => anim(obj, {kind: 'fade', t0, dur, from, to});
  const scaleTo = (obj, t0, to, dur = 0.5, from = 1) => anim(obj, {kind: 'scale', t0, dur, from, to});
  const float = (obj, t0, amp = 0.08, period = 3, phase = 0) => anim(obj, {kind: 'float', t0, dur: 0, amp, period, phase});
  const gap = (obj, t0, t1) => anim(obj, {kind: 'gap', t0, t1});

  function wipe(obj, t0, dur = 0.9, dir = 1) {
    // reveal a card left→right (dir=1) or right→left (dir=-1) with a clipping plane;
    // three.js keeps the half-space where normal·p + constant >= 0.
    register(obj);
    const u = obj.userData;
    u.mesh.updateWorldMatrix(true, false);
    const pos = new THREE.Vector3();
    u.mesh.getWorldPosition(pos);
    const half = u.w / 2 + 0.05;
    const plane = new THREE.Plane(new THREE.Vector3(-dir, 0, 0), dir > 0 ? pos.x - half : -(pos.x + half));
    u.mat.clippingPlanes = [plane];
    u.mat.needsUpdate = true;
    anim(obj, {kind: 'wipe', t0, dur, plane, c0: dir > 0 ? pos.x - half : -(pos.x + half), c1: dir > 0 ? pos.x + half : -(pos.x - half)});
    return obj;
  }

  // ───────── 资讯图卡：先霸屏，再落位 ─────────
  //   const hero = W.photoCard(img, 4.35, 2.45, {ppu: 240});
  //   scene.add(hero);
  //   W.heroPlace(hero, {t0: s(2, 0.18), x: -3.2, z: 0, tilt: TILT, hold: 1.4, dur: 0.9});
  // t0 起这张图以"打印稿"姿态铺满整屏（相机朝向的广告牌，按画幅算缩放），
  // hold 秒后沿抛物线缩到 (x, z) 的纸面卡位；落位后与世界坐标锁定，镜头再动也不跑位。
  // 影子在落位瞬间淡入，图在飞行中不给影子——所以看起来是"贴"到纸上的。
  function heroPlace(obj, o = {}) {
    register(obj, false);
    const u = obj.userData;
    const tilt = o.tilt ?? 0.82;
    const slot = {x: o.x ?? 0, y: o.y ?? 0, z: o.z ?? 0, rotY: o.rotY ?? 0};
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + tilt, 0, 0));
    q.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, slot.rotY, 0)));
    u.hero = {
      hold: (o.hold ?? 1.4) * K,
      dur: (o.dur ?? 0.9) * K,
      dist: o.dist ?? 7,
      fill: o.fill ?? 1.0,
      arc: o.arc ?? 1.5,
      quat: q,
      // 卡面中心：从"底边落在 (x,z)"反推，本地 +y 在旋转后指向 (0, sin(tilt), -cos(tilt))
      pos: new THREE.Vector3(slot.x, slot.y + (u.h / 2) * Math.sin(tilt), slot.z - (u.h / 2) * Math.cos(tilt)),
    };
    u.tIn = o.t0 ?? 0;
    const sm = shadow(u.w * 1.05, 0.62, 0.4);
    sm.position.set(slot.x, 0.016, slot.z - 0.55);
    scene.add(sm);
    register(sm);
    const arrive = u.tIn + u.hero.hold + u.hero.dur * 0.55;
    gap(sm, 0, arrive);
    fade(sm, arrive, 0, 1, 0.45 * K);
    return obj;
  }

  function update(t) {
    const boilStep = Math.floor(t * 6);
    for (const obj of animated) {
      const u = obj.userData;
      const visible = t >= u.tIn && !(u.tOut !== undefined && t >= u.tOut + u.tOutDur);
      obj.visible = visible;
      if (!visible) continue;
      if (u.hero) {
        const h = u.hero, t0 = u.tIn;
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const fillPos = camera.position.clone().addScaledVector(dir, h.dist);
        const vh = 2 * h.dist * Math.tan((camera.fov * Math.PI / 180) / 2);
        const vw = vh * (width / height);
        const fillScale = Math.max(vw / u.w, vh / u.h) * h.fill;
        const p = clamp((t - t0 - h.hold) / h.dur);
        if (p <= 0) {
          obj.position.copy(fillPos);
          obj.quaternion.copy(camera.quaternion);
          obj.scale.setScalar(fillScale);
        } else if (p < 1) {
          const k = ease.inOut(p);
          obj.position.lerpVectors(fillPos, h.pos, k);
          obj.position.y += Math.sin(Math.PI * k) * h.arc;
          obj.quaternion.copy(camera.quaternion).slerp(h.quat, k);
          obj.scale.setScalar(fillScale * Math.pow(1 / fillScale, k));
        } else {
          obj.position.copy(h.pos);
          obj.quaternion.copy(h.quat);
          obj.scale.setScalar(1);
        }
        const op = clamp((t - t0) / (0.24 * K));
        if (op !== u.lastOpacity) {
          for (const it of u.mats) it.m.opacity = it.o * op;
          u.lastOpacity = op;
        }
        continue;
      }
      const b = u.base;
      let px = b.p.x, py = b.p.y, pz = b.p.z;
      let sx = b.s.x, sy = b.s.y, sz = b.s.z;
      let rx = b.r.x, ry = b.r.y, rz = b.r.z;
      let opacity = 1;
      if (t < u.tIn + u.inDur) {
        const p = clamp((t - u.tIn) / u.inDur);
        if (u.inKind === 'pop') { const k = Math.max(0.001, ease.back(p)); sx *= k; sy *= k; sz *= k; opacity *= clamp(p / 0.3); }
        else if (u.inKind === 'drop') py += u.inFrom * (1 - ease.bounce(p));
        else if (u.inKind === 'rise') py -= u.inFrom * (1 - ease.out(p));
        else if (u.inKind === 'grow') { const k = Math.max(0.001, ease.out(p)); sx *= k; sz *= k; }
        else if (u.inKind === 'growY') { sy *= Math.max(0.001, ease.back(p)); }
        else if (u.inKind === 'slide') { const k = 1 - ease.out(p); px += u.inOff[0] * k; py += u.inOff[1] * k; pz += u.inOff[2] * k; opacity = p; }
      }
      if (u.settle) {
        const st = t - (u.tIn + u.inDur);
        if (st > 0 && st < u.settleDur) {
          const tau = st / u.settleDur;
          const damp = Math.exp(-4.6 * tau) * (1 - tau) * u.settleAmp;
          const w = Math.sin(2 * Math.PI * 2.1 * tau);
          rz += 0.05 * damp * w;
          rx += 0.038 * damp * Math.cos(2 * Math.PI * 2.1 * tau);
          const k = 1 + 0.03 * damp * Math.cos(2 * Math.PI * 2.1 * tau);
          sx *= k; sy *= k; sz *= k;
        }
      }
      if (u.tOut !== undefined && t > u.tOut) {
        const p = clamp((t - u.tOut) / u.tOutDur);
        const k = Math.max(0.001, 1 - ease.in(p));
        sx *= k; sy *= k; sz *= k; opacity *= 1 - p;
      }
      let pos = [px, py, pz];
      for (const a of u.anims) {
        if (t < a.t0) break;
        const p = a.dur ? clamp((t - a.t0) / a.dur) : 1;
        switch (a.kind) {
          case 'draw': a.geo.instanceCount = Math.max(1, Math.round(ease.out(p) * a.segments)); break;
          case 'wipe': a.plane.constant = lerp(a.c0, a.c1, ease.inOut(p)); break;
          case 'pulse': { const k = 1 + a.amp * Math.sin(Math.PI * p); sx *= k; sy *= k; sz *= k; break; }
          case 'spin': ry += a.turns * Math.PI * 2 * ease.out(p); break;
          case 'shake': rz += a.amp * Math.sin(p * Math.PI * a.times) * (1 - p); break;
          case 'scale': { const k = lerp(a.from, a.to, ease.inOut(p)); sx *= k; sy *= k; sz *= k; break; }
          case 'fade': opacity *= lerp(a.from, a.to, p); break;
          case 'float': py += a.amp * Math.sin(((t - a.t0) / a.period) * Math.PI * 2 + a.phase); break;
          case 'gap': if (t >= a.t0 && t < a.t1) { sx *= 0.001; sy *= 0.001; sz *= 0.001; } break;
          case 'move': {
            const k = ease.inOut(p);
            const from = a.from ?? pos;
            pos = [lerp(from[0], a.to[0], k), lerp(from[1], a.to[1], k), lerp(from[2], a.to[2], k)];
            if (a.arc) pos[1] += Math.sin(Math.PI * k) * a.arc;
            break;
          }
          default: break;
        }
      }
      if (u.boil) {
        const r = hashRng(boilStep * 131 + u.boilSeed);
        pos[0] += (r() - 0.5) * 0.028;
        pos[2] += (r() - 0.5) * 0.028;
        rz += (r() - 0.5) * (u.flat ? 0.005 : 0.014);
      }
      obj.position.set(pos[0], pos[1], pos[2]);
      obj.rotation.set(rx, ry, rz);
      obj.scale.set(sx, sy, sz);
      if (opacity !== u.lastOpacity) {
        for (const it of u.mats) it.m.opacity = it.o * opacity;
        u.lastOpacity = opacity;
      }
    }
  }

  function dispose() {
    for (const d of disposables) d.dispose?.();
    renderer.dispose();
  }

  return {renderer, scene, camera, texture, shadow, inkLine, inkSegments, ringPts, card, put, photoCard, pin3d, pawn3d, coin3d, slab, funnel3d,
    show, hide, anim, draw, pulse, spin, shake, move, fade, scaleTo, float, gap, wipe, heroPlace, update, dispose, ELEV};
}
