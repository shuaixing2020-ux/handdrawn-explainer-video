// 2D canvas hand-drawn primitives. Everything here draws onto a 2D context that later
// becomes a texture, so the 3D scene reads as ink and marker on paper.

export const INK = '#2b2a28';
export const INK_SOFT = '#6b645a';
export const PAPER = '#f4efe4';
export const ACCENT = '#e8622c';   // 橙：POI、机会、社交扩散
export const TEAL = '#2f7f79';     // 青：微信生态、私域
export const BLUE = '#5b7c99';     // 蓝灰：公域
export const YELLOW = '#f2c14e';   // 黄：高亮、金币
export const RED = '#d1483f';
export const GREEN = '#6f9a5b';
export const WASH = {              // 半透明马克笔底色
  accent: 'rgba(232,98,44,0.20)', teal: 'rgba(47,127,121,0.20)', blue: 'rgba(91,124,153,0.22)',
  yellow: 'rgba(242,193,78,0.42)', red: 'rgba(209,72,63,0.18)', green: 'rgba(111,154,91,0.24)', gray: 'rgba(120,110,95,0.14)',
};

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makePaper(size = 2048, seed = 11, o = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = PAPER;
  g.fillRect(0, 0, size, size);
  const r = rng(seed);
  for (let i = 0; i < Math.round(300 * (o.blotch ?? 1)); i++) {
    const x = r() * size, y = r() * size, rad = 40 + r() * 240;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, r() < 0.5 ? 'rgba(120,100,70,0.035)' : 'rgba(255,255,255,0.07)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  g.lineWidth = 1;
  for (let i = 0; i < 3200; i++) {
    const x = r() * size, y = r() * size, len = 6 + r() * 28, a = r() * Math.PI;
    g.strokeStyle = r() < 0.5 ? 'rgba(90,75,50,0.07)' : 'rgba(255,255,255,0.12)';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 11;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  return c;
}

let paperCanvas = null;
export function setPaper(canvas) { paperCanvas = canvas; }
export function paperFill(g, w, h, seed = 1) {
  const r = rng(seed * 977 + 13);
  const sx = Math.floor(r() * (paperCanvas.width - w));
  const sy = Math.floor(r() * (paperCanvas.height - h));
  g.drawImage(paperCanvas, sx, sy, w, h, 0, 0, w, h);
}

export function stroke(g, pts, o = {}) {
  const { color = INK, w = 4, jitter = 1.5, passes = 2, r = Math.random, alpha = 1, dash = null } = o;
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = color;
  if (dash) g.setLineDash(dash);
  for (let p = 0; p < passes; p++) {
    g.lineWidth = w * (p === 0 ? 1 : 0.5);
    g.globalAlpha = alpha * (p === 0 ? 1 : 0.5);
    g.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const jx = (r() - 0.5) * 2 * jitter, jy = (r() - 0.5) * 2 * jitter;
      if (i === 0) g.moveTo(pts[i][0] + jx, pts[i][1] + jy);
      else g.lineTo(pts[i][0] + jx, pts[i][1] + jy);
    }
    g.stroke();
  }
  g.restore();
}

export const line = (g, x1, y1, x2, y2, o) => stroke(g, [[x1, y1], [x2, y2]], o);

export function arcPts(cx, cy, rx, ry, a0, a1, n = 30) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
}

export function quadPts(x1, y1, x2, y2, bend = 0, n = 18) {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const dx = x2 - x1, dy = y2 - y1;
  const cx = mx - dy * bend, cy = my + dx * bend;
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2]);
  }
  return out;
}

export function circle(g, cx, cy, r, o = {}) {
  const { loops = 2, r: rnd = Math.random, ...rest } = o;
  for (let i = 0; i < loops; i++) {
    const a0 = rnd() * Math.PI * 2;
    const k = 1 + (rnd() - 0.5) * 0.05;
    stroke(g, arcPts(cx, cy, r * k, r * (2 - k), a0, a0 + Math.PI * 2 * 1.05, 34), { ...rest, jitter: (rest.jitter ?? 1.4) * 0.6 });
  }
}

export function wash(g, pts, color, alpha = 1) {
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
  g.restore();
}

export function rect(g, x, y, w, h, o = {}) {
  const { fill = null, overshoot = 5, fillAlpha = 0.9, ...rest } = o;
  if (fill) {
    const j = 3;
    wash(g, [[x + j, y + j], [x + w - j, y - j * 0.5], [x + w + j, y + h - j], [x - j, y + h + j]], fill, fillAlpha);
  }
  const e = overshoot;
  line(g, x - e, y, x + w + e, y, rest);
  line(g, x + w, y - e, x + w, y + h + e, rest);
  line(g, x + w + e, y + h, x - e, y + h, rest);
  line(g, x, y + h + e, x, y - e, rest);
}

export function arrow(g, x1, y1, x2, y2, o = {}) {
  const { head = 24, bend = 0, ...rest } = o;
  const pts = bend ? quadPts(x1, y1, x2, y2, bend) : [[x1, y1], [x2, y2]];
  stroke(g, pts, rest);
  const [ax, ay] = pts[pts.length - 1], [bx, by] = pts[pts.length - 2];
  const a = Math.atan2(ay - by, ax - bx);
  line(g, ax, ay, ax - Math.cos(a - 0.45) * head, ay - Math.sin(a - 0.45) * head, rest);
  line(g, ax, ay, ax - Math.cos(a + 0.45) * head, ay - Math.sin(a + 0.45) * head, rest);
}

export function hatch(g, x, y, w, h, o = {}) {
  const { gap = 14, angle = -0.9, ...rest } = o;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const len = Math.hypot(w, h), cx = x + w / 2, cy = y + h / 2;
  for (let d = -len / 2; d < len / 2; d += gap) {
    const ox = Math.cos(angle + Math.PI / 2) * d, oy = Math.sin(angle + Math.PI / 2) * d;
    line(g, cx + ox - (Math.cos(angle) * len) / 2, cy + oy - (Math.sin(angle) * len) / 2,
      cx + ox + (Math.cos(angle) * len) / 2, cy + oy + (Math.sin(angle) * len) / 2, { ...rest, jitter: 1, passes: 1 });
  }
  g.restore();
}

export function text(g, str, x, y, o = {}) {
  const { size: size0 = 48, color = INK, align = 'center', baseline = 'middle', font = 'CodeVideo', rot = 0, alpha = 1, maxW = null } = o;
  let size = size0;
  if (maxW) {
    const tw = measure(g, str, size, font);
    if (tw > maxW) size = Math.max(8, Math.floor((size * maxW) / tw));
  }
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.font = `${size}px "${font}"`;
  g.fillStyle = color;
  g.globalAlpha = alpha;
  g.textAlign = align;
  g.textBaseline = baseline;
  g.fillText(str, 0, 0);
  g.restore();
}

export function measure(g, str, size, font = 'CodeVideo') {
  g.save();
  g.font = `${size}px "${font}"`;
  const w = g.measureText(str).width;
  g.restore();
  return w;
}

export function marker(g, x, y, w, h, color = YELLOW, alpha = 0.55) {
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, w, h, h * 0.35);
  g.fill();
  g.restore();
}

// label with an optional highlighter stroke behind it
export function label(g, str, x, y, o = {}) {
  const { size: size0 = 48, color = INK, hi = null, rot = 0, align = 'center', maxW = null } = o;
  let size = size0;
  if (maxW) {
    const tw = measure(g, str, size);
    if (tw > maxW) size = Math.max(8, Math.floor((size * maxW) / tw));
  }
  const w = measure(g, str, size);
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  if (hi) marker(g, align === 'center' ? -w / 2 - 10 : -10, -size * 0.52, w + 20, size * 1.04, hi);
  text(g, str, 0, 0, { size, color, align });
  g.restore();
}

// ───────── icons (all drawn around cx,cy with a nominal size s) ─────────
export function pin(g, cx, cy, s, color = ACCENT) {
  const r = s * 0.34;
  wash(g, arcPts(cx, cy - s * 0.28, r, r, 0, Math.PI * 2, 24), color, 0.9);
  wash(g, [[cx - r * 0.78, cy - s * 0.1], [cx + r * 0.78, cy - s * 0.1], [cx, cy + s * 0.55]], color, 0.9);
  circle(g, cx, cy - s * 0.28, r, { w: Math.max(2, s * 0.045), jitter: 1 });
  line(g, cx - r * 0.8, cy - s * 0.1, cx, cy + s * 0.55, { w: Math.max(2, s * 0.045) });
  line(g, cx + r * 0.8, cy - s * 0.1, cx, cy + s * 0.55, { w: Math.max(2, s * 0.045) });
  circle(g, cx, cy - s * 0.28, r * 0.36, { w: Math.max(2, s * 0.04), color: PAPER, loops: 1 });
}

export function coupon(g, cx, cy, w, h, o = {}) {
  const { color = ACCENT, fill = WASH.accent, text: t = '团购' } = o;
  const x = cx - w / 2, y = cy - h / 2;
  wash(g, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, 1);
  rect(g, x, y, w, h, { w: Math.max(3, h * 0.05), color, overshoot: 3 });
  stroke(g, arcPts(x, cy, h * 0.16, h * 0.16, -Math.PI / 2, Math.PI / 2, 10), { w: Math.max(2, h * 0.04), color });
  stroke(g, arcPts(x + w, cy, h * 0.16, h * 0.16, Math.PI / 2, Math.PI * 1.5, 10), { w: Math.max(2, h * 0.04), color });
  for (let i = 0; i < 4; i++) line(g, x + w * 0.62, y + h * (0.2 + i * 0.2), x + w * 0.62, y + h * (0.3 + i * 0.2), { w: 2, color, dash: [6, 6], passes: 1 });
  if (t) text(g, t, cx - w * 0.14, cy, { size: h * 0.46, color: INK });
}

export function phone(g, cx, cy, w, h) {
  const x = cx - w / 2, y = cy - h / 2, r = w * 0.14;
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = '#3a3835';
  g.fill();
  g.restore();
  g.save();
  g.beginPath();
  g.roundRect(x + w * 0.07, y + h * 0.06, w * 0.86, h * 0.84, r * 0.6);
  g.clip();
  g.fillStyle = PAPER;
  g.fillRect(x, y, w, h);
  g.restore();
  stroke(g, arcPts(cx, y + h * 0.045, w * 0.16, h * 0.012, 0, Math.PI * 2, 12), { w: 3, color: PAPER, passes: 1 });
}

export function person(g, cx, cy, s, color = TEAL) {
  circle(g, cx, cy - s * 0.3, s * 0.2, { w: Math.max(2, s * 0.05) });
  wash(g, arcPts(cx, cy - s * 0.3, s * 0.2, s * 0.2, 0, Math.PI * 2, 18), color, 0.75);
  const pts = quadPts(cx - s * 0.42, cy + s * 0.5, cx + s * 0.42, cy + s * 0.5, 0, 2);
  stroke(g, [...quadPts(cx - s * 0.42, cy + s * 0.5, cx - s * 0.3, cy + s * 0.02, 0, 2), ...quadPts(cx - s * 0.3, cy + s * 0.02, cx + s * 0.3, cy + s * 0.02, 0, 2), ...quadPts(cx + s * 0.3, cy + s * 0.02, cx + s * 0.42, cy + s * 0.5, 0, 2)], { w: Math.max(2, s * 0.05) });
  wash(g, [[cx - s * 0.42, cy + s * 0.5], [cx - s * 0.3, cy + s * 0.02], [cx + s * 0.3, cy + s * 0.02], [cx + s * 0.42, cy + s * 0.5]], color, 0.75);
  void pts;
}

export function coin(g, cx, cy, r, label = '¥') {
  wash(g, arcPts(cx, cy, r, r, 0, Math.PI * 2, 26), YELLOW, 0.95);
  circle(g, cx, cy, r, { w: Math.max(2, r * 0.11) });
  circle(g, cx, cy, r * 0.68, { w: Math.max(1.5, r * 0.06), color: INK_SOFT, loops: 1 });
  text(g, label, cx, cy + r * 0.04, { size: r * 1.05, color: INK });
}

export function magnifier(g, cx, cy, s, color = BLUE) {
  circle(g, cx - s * 0.08, cy - s * 0.08, s * 0.3, { w: Math.max(3, s * 0.07), color });
  wash(g, arcPts(cx - s * 0.08, cy - s * 0.08, s * 0.3, s * 0.3, 0, Math.PI * 2, 20), WASH.blue, 1);
  line(g, cx + s * 0.14, cy + s * 0.14, cx + s * 0.42, cy + s * 0.42, { w: Math.max(4, s * 0.1), color });
}

export function mapIcon(g, cx, cy, w, h, color = TEAL) {
  const x = cx - w / 2, y = cy - h / 2;
  wash(g, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], WASH.teal, 1);
  rect(g, x, y, w, h, { w: Math.max(2.5, h * 0.05), color, overshoot: 3 });
  line(g, x + w * 0.33, y, x + w * 0.33, y + h, { w: 2, color, passes: 1 });
  line(g, x + w * 0.66, y, x + w * 0.66, y + h, { w: 2, color, passes: 1 });
  stroke(g, [[x, y + h * 0.62], [x + w * 0.33, y + h * 0.4], [x + w * 0.66, y + h * 0.7], [x + w, y + h * 0.45]], { w: 3, color: INK_SOFT, dash: [8, 7], passes: 1 });
}

export function bubble(g, cx, cy, w, h, color = TEAL, fill = WASH.teal) {
  const x = cx - w / 2, y = cy - h / 2;
  wash(g, [[x, y], [x + w, y], [x + w, y + h], [x + w * 0.3, y + h], [x + w * 0.16, y + h * 1.28], [x + w * 0.14, y + h], [x, y + h]], fill, 1);
  stroke(g, [[x, y], [x + w, y], [x + w, y + h], [x + w * 0.3, y + h], [x + w * 0.16, y + h * 1.28], [x + w * 0.14, y + h], [x, y + h], [x, y]], { w: Math.max(2.5, h * 0.06), color });
  for (let i = 0; i < 3; i++) circle(g, x + w * (0.28 + i * 0.22), y + h * 0.5, h * 0.07, { w: 2, color, loops: 1 });
}

export function heart(g, cx, cy, s, color = ACCENT) {
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    pts.push([cx + (x / 17) * s * 0.5, cy + (y / 17) * s * 0.5]);
  }
  wash(g, pts, color, 0.85);
  stroke(g, pts, { w: Math.max(2, s * 0.05), passes: 1 });
}

export function calendar(g, cx, cy, w, h, color = BLUE) {
  const x = cx - w / 2, y = cy - h / 2;
  wash(g, [[x, y + h * 0.2], [x + w, y + h * 0.2], [x + w, y + h], [x, y + h]], WASH.blue, 1);
  rect(g, x, y + h * 0.2, w, h * 0.8, { w: Math.max(2.5, h * 0.05), color, overshoot: 3 });
  line(g, x, y + h * 0.42, x + w, y + h * 0.42, { w: 3, color });
  line(g, x + w * 0.28, y + h * 0.06, x + w * 0.28, y + h * 0.3, { w: 4, color });
  line(g, x + w * 0.72, y + h * 0.06, x + w * 0.72, y + h * 0.3, { w: 4, color });
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) circle(g, x + w * (0.25 + i * 0.25), y + h * (0.58 + j * 0.22), h * 0.035, { w: 2, color: INK_SOFT, loops: 1 });
}

export function megaphone(g, cx, cy, s, color = ACCENT) {
  wash(g, [[cx - s * 0.42, cy - s * 0.12], [cx + s * 0.2, cy - s * 0.38], [cx + s * 0.2, cy + s * 0.38], [cx - s * 0.42, cy + s * 0.12]], color, 0.8);
  stroke(g, [[cx - s * 0.42, cy - s * 0.12], [cx + s * 0.2, cy - s * 0.38], [cx + s * 0.2, cy + s * 0.38], [cx - s * 0.42, cy + s * 0.12], [cx - s * 0.42, cy - s * 0.12]], { w: Math.max(2.5, s * 0.05) });
  stroke(g, arcPts(cx + s * 0.24, cy, s * 0.16, s * 0.3, -0.9, 0.9, 10), { w: 3, color });
  stroke(g, arcPts(cx + s * 0.24, cy, s * 0.3, s * 0.48, -0.8, 0.8, 12), { w: 3, color });
  line(g, cx - s * 0.3, cy + s * 0.12, cx - s * 0.22, cy + s * 0.42, { w: Math.max(3, s * 0.06) });
}

export function rocket(g, cx, cy, s, color = ACCENT) {
  const body = [[cx, cy - s * 0.5], [cx + s * 0.2, cy - s * 0.1], [cx + s * 0.18, cy + s * 0.3], [cx - s * 0.18, cy + s * 0.3], [cx - s * 0.2, cy - s * 0.1]];
  wash(g, body, color, 0.85);
  stroke(g, [...body, body[0]], { w: Math.max(2.5, s * 0.05) });
  circle(g, cx, cy - s * 0.1, s * 0.08, { w: 2.5, color: PAPER, loops: 1 });
  stroke(g, [[cx - s * 0.18, cy + s * 0.12], [cx - s * 0.36, cy + s * 0.38], [cx - s * 0.18, cy + s * 0.3]], { w: 3 });
  stroke(g, [[cx + s * 0.18, cy + s * 0.12], [cx + s * 0.36, cy + s * 0.38], [cx + s * 0.18, cy + s * 0.3]], { w: 3 });
  stroke(g, [[cx - s * 0.1, cy + s * 0.34], [cx, cy + s * 0.56], [cx + s * 0.1, cy + s * 0.34]], { w: 3, color: YELLOW });
}

export function check(g, cx, cy, s, color = GREEN, w = 7) {
  stroke(g, [[cx - s * 0.4, cy], [cx - s * 0.1, cy + s * 0.32], [cx + s * 0.45, cy - s * 0.38]], { w, color, jitter: 1.2 });
}

export function cross(g, cx, cy, s, color = RED, w = 7) {
  line(g, cx - s * 0.36, cy - s * 0.36, cx + s * 0.36, cy + s * 0.36, { w, color });
  line(g, cx + s * 0.36, cy - s * 0.36, cx - s * 0.36, cy + s * 0.36, { w, color });
}

export function clock(g, cx, cy, r, color = INK) {
  wash(g, arcPts(cx, cy, r, r, 0, Math.PI * 2, 26), WASH.yellow, 1);
  circle(g, cx, cy, r, { w: Math.max(2.5, r * 0.09), color });
  line(g, cx, cy, cx, cy - r * 0.6, { w: Math.max(3, r * 0.1), color });
  line(g, cx, cy, cx + r * 0.42, cy + r * 0.14, { w: Math.max(3, r * 0.1), color });
}

export function doc(g, cx, cy, w, h, color = INK_SOFT) {
  const x = cx - w / 2, y = cy - h / 2;
  wash(g, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], '#ffffff', 0.6);
  rect(g, x, y, w, h, { w: Math.max(2.5, h * 0.045), color, overshoot: 3 });
  for (let i = 0; i < 4; i++) line(g, x + w * 0.16, y + h * (0.22 + i * 0.19), x + w * (i === 3 ? 0.6 : 0.84), y + h * (0.22 + i * 0.19), { w: 2.5, color, passes: 1 });
}

export function funnel(g, cx, cy, w, h, color = BLUE) {
  const pts = [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w * 0.1, cy + h * 0.2], [cx + w * 0.1, cy + h / 2], [cx - w * 0.1, cy + h / 2], [cx - w * 0.1, cy + h * 0.2]];
  wash(g, pts, WASH.blue, 1);
  stroke(g, [...pts, pts[0]], { w: Math.max(3, h * 0.04), color });
}

export function bars(g, x, y, w, h, values, colors, labels) {
  const n = values.length, bw = w / (n * 1.35);
  line(g, x, y + h, x + w, y + h, { w: 4 });
  line(g, x, y, x, y + h, { w: 4 });
  for (let i = 0; i < n; i++) {
    const bh = h * values[i];
    const bx = x + (w / n) * i + (w / n - bw) / 2;
    wash(g, [[bx, y + h - bh], [bx + bw, y + h - bh], [bx + bw, y + h], [bx, y + h]], colors[i], 0.85);
    rect(g, bx, y + h - bh, bw, bh, { w: 3, overshoot: 2 });
    if (labels) text(g, labels[i], bx + bw / 2, y + h + h * 0.13, { size: Math.max(18, h * 0.13), color: INK });
  }
}

export function qr(g, cx, cy, s, r = Math.random) {
  const n = 9, cell = s / n, x0 = cx - s / 2, y0 = cy - s / 2;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const corner = (i < 3 && j < 3) || (i < 3 && j >= n - 3) || (i >= n - 3 && j < 3);
    if (corner || r() < 0.48) {
      g.fillStyle = INK;
      g.fillRect(x0 + j * cell + 1, y0 + i * cell + 1, cell - 2, cell - 2);
    }
  }
  rect(g, x0, y0, s, s, { w: 3, overshoot: 3 });
}

export function stamp(g, cx, cy, str, o = {}) {
  const { color = ACCENT, size = 46, rot = -0.12, pad = 18 } = o;
  const w = measure(g, str, size) + pad * 2, h = size * 1.5;
  g.save();
  g.translate(cx, cy);
  g.rotate(rot);
  wash(g, [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], '#ffffff', 0.35);
  rect(g, -w / 2, -h / 2, w, h, { w: 5, color, overshoot: 4 });
  rect(g, -w / 2 + 8, -h / 2 + 8, w - 16, h - 16, { w: 2, color, overshoot: 2, passes: 1 });
  text(g, str, 0, 2, { size, color });
  g.restore();
}

export function photo(g, img, x, y, w, h, o = {}) {
  // draw a photo inside a hand-drawn frame; keeps the source aspect by cropping
  const { border = 14, rot = 0, cap = null, capSize = 30 } = o;
  g.save();
  g.translate(x + w / 2, y + h / 2);
  g.rotate(rot);
  g.fillStyle = '#fbf8f1';
  g.fillRect(-w / 2 - border, -h / 2 - border, w + border * 2, h + border * 2 + (cap ? capSize * 1.5 : 0));
  const ir = img.width / img.height, fr = w / h;
  let sw = img.width, sh = img.height, sx = 0, sy = 0;
  if (ir > fr) { sw = img.height * fr; sx = (img.width - sw) / 2; } else { sh = img.width / fr; sy = (img.height - sh) / 2; }
  g.drawImage(img, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
  rect(g, -w / 2, -h / 2, w, h, { w: 4, overshoot: 3 });
  rect(g, -w / 2 - border, -h / 2 - border, w + border * 2, h + border * 2 + (cap ? capSize * 1.5 : 0), { w: 3, overshoot: 4, color: INK_SOFT });
  if (cap) text(g, cap, 0, h / 2 + border + capSize * 0.8, { size: capSize, color: INK });
  g.restore();
}
