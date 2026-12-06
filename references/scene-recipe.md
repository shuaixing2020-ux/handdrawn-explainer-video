# 场景写法（three.js 纸面世界）

模板里已经有一个能跑的最小场景：`assets/template/src/scene.js`（10 秒 / 240 帧 / 3 句旁白）。
**改场景就从复制它开始**；完整的长片样例见 `assets/example/scene.poi.js`（只读参考，39KB，含 6 个站点）。

场景入口固定是 `src/scene.js`，导出：

```js
export async function setup({canvas, stage = canvas.parentElement, width, height, fps, fontFamily = 'CodeVideo'})
// 返回 {renderFrame(frame), diagnostics(), dispose()}
```

渲染器每帧调用 `renderFrame(frame)`，再调用 `diagnostics()` 校验（丢上下文、画布尺寸、屏幕文字是否越界）。
`dispose()` 必须释放世界、屏幕文字和自建贴图，否则连续渲染多段会泄漏。

## 1. 世界 API（`createWorld`）

```js
const W = createWorld({canvas, width, height});
const {renderer, scene, camera} = W;   // camera FOV 32
```

| 分类 | API | 说明 |
|---|---|---|
| 画卡片 | `W.card(w, h, draw, {ppu = 150, frame, frameColor, paper})` | 返回 Group，`userData = {mesh, mat, w, h}` |
| 摆卡片 | `W.put(parent, obj, x, z, {tilt = 0.8, y, rotY, anchor = 'bottom', shadow, lift})` | 返回 holder，动画都作用在 holder 上 |
| 照片卡 | `W.photoCard(img, w, h, {cap, capSize, note, ppu})` | 图片必须是彩铅化过的 |
| 道具 | `W.pin3d(color, s)` `W.pawn3d(color, s)` `W.coin3d(r)` `W.slab(w, d, h, color)` `W.funnel3d(...)` | 颜色取调色板 |
| 线 | `W.inkLine(pts, {color, width, world, dash, dashSize, gapSize})` `W.inkSegments(pairs, {...})` `W.ringPts(...)` | 手绘墨线/虚线 |
| 贴图 | `W.texture(canvas)` | 把 2D canvas 变成贴图 |
| 入场 | `W.show(obj, t0, kind = 'pop', {dur, from, off, settle, settleDur, settleAmp, boil})` | kind: `pop` `drop` `rise` `grow` `growY` `slide` `instant`；默认落位后再晃两下、衰减到静止（`settle:false` 关掉） |
| 退场 | `W.hide(obj, t0, dur = 0.4)`、`W.gap(obj, t0, t1)`（时间段内隐藏） | |
| 强调 | `W.pulse` `W.spin` `W.shake` `W.move` `W.fade` `W.scaleTo` `W.float` | 见下 |
| 擦除 | `W.wipe(obj, t0, dur = 0.9, dir = 1)` | 用裁剪平面从左到右揭开卡片 |
| 推进 | `W.update(t)` | 每帧必须调用；boil 抖动默认关闭（`show(..., {boil:true})` 才开），场面稳定不糊 |
| 清理 | `W.dispose()` | |

#### 入场回弹（settle）

卡片落位后会做一次阻尼回弹：`rz` 扭一下、`rx` 前后倾一下、缩放轻微过冲，
幅度按 `exp(-4.6τ)·(1-τ)` 衰减，`settleDur`（默认 0.52 s，随整片倍率压缩）后完全静止。
所有时长类参数都由 `createWorld({speed})` 统一除以 `speed`，所以写场景时一律按 1× 的秒数写。

强调动画签名：

```js
W.pulse(obj, t0, amp = 0.14, dur = 0.5)
W.spin(obj, t0, turns = 1, dur = 0.6)
W.shake(obj, t0, amp = 0.09, times = 5, dur = 0.8)
W.move(obj, t0, to, dur = 0.8, {from, arc})
W.fade(obj, t0, from, to, dur = 0.5)
W.scaleTo(obj, t0, to, dur = 0.5, from = 1)
W.float(obj, t0, amp = 0.08, period = 3, phase = 0)
W.draw(lineObj, t0, dur = 0.6)   // 让 inkLine 逐段"画"出来
```

`W.ELEV`（0.94 rad）是让立卡的描边朝向镜头的标称仰角，渲染器用它做正交朝向。

## 2. 场景骨架（照抄最小示例）

```js
import * as THREE from 'three';
import {createScreenLabels} from './three-layout.mjs';
import {assertLayoutFrame} from '../layout/layout.mjs';
import {createWorld, clamp, lerp, ease} from './world.js';
import * as S from './sketch.js';
import captions from '../audio/voice-v1/captions.json';   // 旁白时间轴是唯一时间来源

const T = captions.map(c => c.startSec);
const s = (i, off = 0) => T[i - 1] + off;   // 第 i 句旁白开始后 off 秒
const TILT = 0.82;
```

顺序固定：**纸面地面 → 站点（Group）→ 卡片/道具 → 相机关键帧 → 屏幕文字 → renderFrame/diagnostics/dispose**。

### 地面

```js
S.setPaper(S.makePaper(2048, 11));                       // 卡片用的纸
const groundTex = new THREE.CanvasTexture(S.makePaper(2048, 23, {blotch: 0}));
groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
groundTex.repeat.set(7, 5);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 105), new THREE.MeshBasicMaterial({map: groundTex}));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
```

再叠一张不重复的云雾贴图（512×360，110 个径向斑，`y = 0.004`，`renderOrder = -2`），
然后是道路 band（`#e3dbca`，`y = 0.012`）和路沿 `W.inkSegments(edges, {world: true, width: 0.07, color: '#b3a790'})`。
**路沿线要在路口断开**，否则线会横穿路面。

### 站点

一个站点 = 一个 `THREE.Group()`，定位后 `scene.add`：

```js
const station = new THREE.Group();
station.position.set(0, 0, 0);
scene.add(station);
const card = W.put(station, W.card(3.0, 2.1, (g, cw, ch) => { /* 用 S.* 作画 */ }), -4.4, 0.4, {tilt: TILT});
W.show(card, s(2, 0.2), 'pop');
W.pulse(card, s(2, 0.7), 0.08, 0.5);
```

镜头在站点之间移动时，用 `W.gap(obj, t0, t1)` 把"只在别的镜头里出现"的标签收起来，
避免它们从画面边缘露头。

### 相机

```js
const KEYS = [
  {t: 0.0, pos: [0, 34, 24], look: [0, 0, 1]},
  {t: 1.6, pos: [0, 17.2, 12.0], look: [0, 0.5, 0.4]},
  {t: 9.2, pos: [0, 16.4, 11.4], look: [0, 0.5, 0.4]},
];
function updateCamera(t) {
  let i = 0;
  while (i < KEYS.length - 2 && t >= KEYS[i + 1].t) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const p = ease.inOut(clamp((t - a.t) / (b.t - a.t)));
  // 逐分量 lerp，再加 0.05–0.07 的正弦漂移
  camera.position.copy(camPos); camera.lookAt(camLook);
}
```

### 屏幕文字（HUD）

```js
const labels = createScreenLabels({camera, canvas, container: stage, fontFamily, fontSize: 34 * px, padding: 14 * px,
  lineWidth: 2 * px, background: '#2b2a28', color: '#f4efe4', backgroundOpacity: 0.9, borderRadius: 10 * px});
labels.addHud({id: 'chapter', text: '', position: [56 * px, 46 * px], fontSize: 36 * px});
labels.setText('chapter', t >= s(1) ? '① 示例章节' : '');
const state = labels.update();   // 每帧在 render 之后调用
```

每帧必须把可见标签的框交给 `assertLayoutFrame({frame, viewport: {width, height}, boxes})`，
否则渲染器的布局审计会失败。`px = width / 1920`。

### 收尾

```js
return {
  renderFrame(frame) { /* updateCamera → W.update → renderer.render → setHud → labels.update → assertLayoutFrame */ },
  diagnostics() { /* 返回 engine/drawCalls/triangles/frame/drawingBuffer/antialias/screenLabels/layoutFrames/layoutFramesChecked/layoutScope */ },
  dispose() { /* W.dispose(); labels.dispose(); 自建贴图 dispose */ },
};
```

`diagnostics()` 里要先判断 `renderer.getContext().isContextLost()`，丢了就抛 `[THREE_CONTEXT_LOST]`。

## 3. 写新场景的顺序

1. 先把旁白和时间轴定下来（`captions.json`），再写场景 —— 动画时间全部来自 `s(i, off)`。
2. 每个站点先摆"静帧"，渲染 3–5 帧看构图（`node scripts/render.mjs --out=out/try --frames=0-4`）。
3. 构图过了再挂动画；一次只改一个站点。
4. 改完跑 `npm test`（模板自带 69 项测试，验证渲染契约没被破坏）。

## 4. 常见坑

- 卡片落进底部 16%：镜头推近后卡片会往下走，用 `W.gap`/`W.hide` 收掉，或把站点整体往 `-z` 挪。
- 立卡穿地：平卡（`tilt < 0.3`）必须用 `anchor: 'center'` 并保留自动抬升，不要手动压 `y`。
- 文字被卡片上的图盖住：文字放在卡片高度的 0.68–0.86 处，图标放 0.3–0.45。
- 画面发灰：地面别加 `blotch`，也别把 `clearColor` 改成纸色。
- 改了 `backend-project.json` 的 `backend` 但没改 `package.json` 的 `codeVideoBackend` → `[BACKEND_DECLARATION_MISMATCH]`。

## 5. 图片：霸屏 → 落位（`heroPlace`）

适合资讯、新闻、产品截图：让观众先看清原图，再把图"放到纸上"归位。

```js
// 竖屏（默认）：海报顶部留 16:9 图片窗，图落进窗里
const hero = W.photoCard(img, IW * 0.885, IH * 0.885, {ppu: 220});   // 0.885 = photoCard 的纸白边补偿
scene.add(hero);
W.show(sheet, t0, 'instant');                                        // 海报与图同时出现，避免空纸
W.heroPlace(hero, {t0, x: wp.x, y: wp.y - IH / 2 * Math.sin(TILT), z: wp.z + IH / 2 * Math.cos(TILT),
  tilt: TILT, hold: 1.35, dur: 0.9, dist: 7, arc: 1.6, fit: 'cover'});

// 横屏 / 独立版式：图落位后再弹标题卡
W.heroPlace(hero, {t0: s(2, 0.18), x: -12.4, z: 0, tilt: 0.82, hold: 1.35, dur: 0.9, dist: 7, arc: 1.6});
```

行为按时间分三段：

| 阶段 | 时间 | 位姿 |
|---|---|---|
| 霸屏 | `t0` ~ `t0+hold` | 站在相机正前方 `dist` 处、正对镜头；`fit:'cover'` 取 `max(视口宽/卡宽, 视口高/卡高)` 整屏铺满，`fit:'width'` 只满宽 |
| 飞行 | `t0+hold` ~ `t0+hold+dur` | 位置抛物线插值、朝向四元数 slerp、缩放按指数收敛（视觉上是匀速缩小） |
| 落位 | 之后 | 世界坐标锁定，影子淡入；镜头再动也不跑位 |

要点：

- 卡位 `(x, z)` 是**底边**落点，函数内部按 `tilt` 反推卡面中心，不要再手动加高度。
- 竖屏起点用 `fit:'cover'` 才是真"霸屏"（16:9 原图会裁掉左右），缩到窗里时观众才看到全图；
  `fit:'width'` 起点只有一条满宽横幅，适合图不能裁的界面截图。
- **落位尺寸对不上窗口**：`photoCard` 自带纸白边，按窗口尺寸 `IW×IH` 建卡会大一圈、压住下方文字；
  传 `0.885×` 正好收进窗口。
- 海报沿 **x 轴**横排；沿 z 轴纵排时镜头会穿过前一张，前景糊成大块。
- `dist` 太近（< 4）时，镜头前方别的卡片或道具会插进画里；离得远（> 12）图片会变小、边角留空太多。
- 一段画面里有多个 hero 时，每个 hero 的 `t0` 至少相隔 `hold + dur + 0.6`，否则前一张还在飞、后一张就铺屏。
- 飞行期间不要给同一批元素挂别的 `pulse/move`，镜头也不要动；要到位的标题卡等图落位后再 `'pop'`。
- 落地那一下如果想让图"贴"得更实，可在落点加一张 `W.shadow`，`gap` 到落位时刻再 `fade` 进来（`heroPlace` 已自带）。
