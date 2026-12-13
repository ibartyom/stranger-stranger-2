import { S, L, FXH } from './state';
import { VW, VH, C, clamp, rr, pick, hash2, dist, rng } from './util';
import { getMap, WMap, WObj } from './world';
import { ART, T, tileImg, wheatImg, tuftImg, LOOKS, Cv, spr } from './art';
import { humanSprites, ghostSprites, mobSprites, colorOf } from './sprites';
import { sfx } from './audio';

export const curMap = (): WMap => L.m;
const FONT = '"Press Start 2P", "Courier New", monospace';
export function drawText(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, col = '#fff', align: CanvasTextAlign = 'left', size = 8, outline = '#000') {
  ctx.font = `${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'top';
  ctx.fillStyle = outline; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.fillText(s, x + a, y + b);
  ctx.fillStyle = col; ctx.fillText(s, x, y);
}
export function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string) {
  ctx.fillStyle = col; x = Math.round(x); y = Math.round(y);
  for (let dy = -r; dy <= r; dy++) { const w = Math.floor(Math.sqrt(r * r + 0.5 - dy * dy)); ctx.fillRect(x - w, y + dy, 2 * w + 1, 1); }
}
export function pixRing(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string) {
  ctx.fillStyle = col; cx = Math.round(cx); cy = Math.round(cy);
  let x = r, y = 0, e = 1 - r;
  while (x >= y) { for (const [a, b] of [[x, y], [y, x], [-x, y], [-y, x], [x, -y], [y, -x], [-x, -y], [-y, -x]]) ctx.fillRect(cx + a, cy + b, 1, 1); y++; if (e < 0) e += 2 * y + 1; else { x--; e += 2 * (y - x) + 1; } }
}

// ---------- локальная загрузка карты ----------
export function loadLocalMap(id: string) {
  L.mapId = id; L.m = getMap(id); const m: WMap = L.m;
  L.wb = new Float32Array(m.w * m.h * 2); L.wshake = new Float32Array(m.w * m.h);
  L.parts.length = 0; L.path = []; L.marker = null;
  const R = rng(id.length * 99 + 7);
  const A: any = { flies: [], fire: [], bats: [], fish: [], clouds: [], crows: {}, fishT: 1, batT: 3 };
  const rp = () => ({ x: R() * m.w * 16, y: R() * m.h * 16 });
  for (let i = 0; i < (m.amb.flies || 0); i++) { const p = rp(); A.flies.push({ cx: p.x, cy: p.y, a: R() * 6, r: 5 + R() * 14, sp: 2 + R() * 3, ph: R() * 9 }); }
  for (let i = 0; i < (m.amb.fireflies || 0); i++) { const p = rp(); A.fire.push({ cx: p.x, cy: p.y, a: R() * 6, r: 8 + R() * 22, sp: 0.4 + R() * 0.8, ph: R() * 9 }); }
  if (m.amb.clouds) for (let i = 0; i < 6; i++) A.clouds.push({ x: R() * m.w * 16, y: R() * m.h * 16, s: 0.7 + R() * 1.1, v: 5 + R() * 6 });
  L.ambient = A;
  if (!ART.cloud) ART.cloud = spr(80, 34, (P) => { for (let i = 0; i < 5; i++) P.e(16 + i * 12, 17 + Math.sin(i * 1.7) * 4, 14 - Math.abs(i - 2) * 2.5, 9 - Math.abs(i - 2), (x: number, y: number) => ((x + y) % 2 ? 'rgba(0,0,0,.5)' : 'rgba(0,0,0,.28)')); });
}

// ---------- эффекты (события) ----------
export function emit(n: number, f: (i: number) => any) { for (let i = 0; i < n; i++) { const p = Object.assign({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, gz: 0, life: 1, c: '#fff', s: 1, fade: 1, drag: 0 }, f(i)); p.max = p.life; L.parts.push(p); } if (L.parts.length > 900) L.parts.splice(0, L.parts.length - 900); }
export function dust(x: number, y: number, n = 3, big = false) {
  emit(n, () => ({ x: x + rr(-3, 3), y: y + rr(-1, 1), z: rr(0, 2), vx: rr(-14, 14), vy: rr(-6, 4), vz: rr(8, 22), gz: -30, life: rr(0.25, 0.55), c: pick(['#b8a888', '#d8ccb0', '#8a7e68']), s: big ? 2 : 1, drag: 2 }));
}
export function straw(x: number, y: number, n = 16) { emit(n, () => ({ x, y, z: rr(4, 20), vx: rr(-60, 60), vy: rr(-30, 30), vz: rr(20, 90), gz: -220, life: rr(0.5, 1.2), c: pick([C.w1, C.w2, C.w3, C.w0]), s: pick([1, 2, 2]) })); }
export function sparks(x: number, y: number, c = '#fff', n = 10) { emit(n, () => ({ x, y, z: 10, vx: rr(-80, 80), vy: rr(-40, 40), vz: rr(20, 90), gz: -240, life: rr(0.2, 0.5), c, s: 1 })); }
export function splash(x: number, y: number) { emit(1, () => ({ x, y, ring: 1, r: 1, life: 0.6, c: '#d8f0ff' })); emit(7, () => ({ x, y, z: 0, vx: rr(-24, 24), vy: rr(-8, 8), vz: rr(30, 70), gz: -200, life: rr(0.3, 0.6), c: '#bfe6ff' })); }
FXH.dust = (e) => dust(e.x, e.y, e.n || 4, !!e.big);
FXH.straw = (e) => { straw(e.x, e.y, e.n || 16); sfx('straw'); };
FXH.sparks = (e) => sparks(e.x, e.y, e.c, e.n);
FXH.sfx = (e) => sfx(e.n);
FXH.shake = (e) => { L.shake = Math.max(L.shake, e.a); };
FXH.flash = (e) => { L.flash = Math.max(L.flash, e.a); };
FXH.toast = (e) => { L.toast = { s: e.s, t: 3.2, id: (L.toast?.id || 0) + 1 }; };
FXH.bubble = (e) => { L.bubbles[e.id] = { s: e.s, t: 2.4 }; };
FXH.fade = (e) => { L.fadeTo = e.to; };
FXH.hurt = (e) => { const p = S.players[e.i]; p.hurt = 0.35; emit(8, () => ({ x: p.px || p.x, y: (p.py || p.y) - 8, z: 6, vx: rr(-50, 50), vy: rr(-20, 20), vz: rr(20, 70), gz: -200, life: rr(0.3, 0.6), c: C.red, s: 2 })); if (e.i === L.me) { L.shake = Math.max(L.shake, 3); L.flash = Math.max(L.flash, 0.25); } };
FXH.tentdie = (e) => { straw(e.x, e.y - 8, 26); };

// ---------- щупальце ----------
export function tentPoints(t: any): { x: number; y: number; r: number }[] {
  let tipx = t.ax, tipy = t.ay, tipz = 0, arch = 20, len = 1;
  const k = t.t;
  if (t.st === 'tele') { len = 0.02; }
  else if (t.st === 'rise') { const e = Math.min(1, k / 0.35); tipx = t.ax + (t.tx - t.ax) * 0.3 * e; tipy = t.ay + (t.ty - t.ay) * 0.3 * e; tipz = 12 + 34 * e; arch = 6; len = e; }
  else if (t.st === 'strike') { const e = Math.min(1, k / 0.14); tipx = t.tx; tipy = t.ty; tipz = 46 * (1 - e * e); arch = 26 * (1 - e); }
  else if (t.st === 'rest') { tipx = t.tx; tipy = t.ty; tipz = 2 + Math.sin(L.t * 12) * 0.8; arch = 24; }
  else if (t.st === 'hold') { tipx = t.tx; tipy = t.ty; tipz = 16 + Math.sin(L.t * 6) * 2; arch = 22; }
  else if (t.st === 'retract') { const e = Math.max(0, 1 - k / 0.4); tipx = t.ax + (t.tx - t.ax) * e; tipy = t.ay + (t.ty - t.ay) * e; tipz = 2 * e; arch = 18 * e; len = e; }
  const pts: { x: number; y: number; r: number }[] = [];
  const N = 12, cx = (t.ax + tipx) / 2, cy = (t.ay + tipy) / 2, cz = arch + Math.max(tipz, 0) * 0.5 + 6;
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * len, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
    const x = a * t.ax + b * cx + c * tipx, y = a * t.ay + b * cy + c * tipy, z = b * cz + c * tipz;
    const wob = Math.sin(L.t * 7 + i * 0.7) * 0.6 * Math.sin(u * Math.PI);
    pts.push({ x: x + wob, y: y - z, r: 4.2 - 2 * (i / N) });
  }
  return pts;
}
export const tentTip = (t: any) => { const p = tentPoints(t); return p[p.length - 1]; };
function drawTent(ctx: CanvasRenderingContext2D, t: any) {
  if (t.st === 'tele') return;
  const pts = tentPoints(t);
  for (const p of pts) disc(ctx, p.x, p.y, Math.round(p.r) + 1, '#1a1208');
  pts.forEach((p, i) => { disc(ctx, p.x, p.y, Math.round(p.r), i % 3 === 0 ? C.w0 : i % 2 ? C.w1 : C.d3); if (i % 3 === 1) { ctx.fillStyle = C.w3; ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 1, 1); } });
  const tip = pts[pts.length - 1];
  for (let i = -2; i <= 2; i++) { ctx.fillStyle = C.w2; ctx.fillRect(Math.round(tip.x + i * 1.4), Math.round(tip.y - 3 - Math.abs(i) * -0.8 - 2), 1, 4); }
  ctx.fillStyle = C.red; ctx.fillRect(Math.round(tip.x) - 1, Math.round(tip.y), 2, 2);
  if (t.flash > 0) { ctx.fillStyle = 'rgba(255,255,255,.7)'; for (const p of pts) ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 3, 3); }
  const g = pts[0];
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(Math.round(g.x) - 6, Math.round(t.ay) + 1, 12, 2);
}

// ---------- персонажи ----------
function shadowEll(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  ctx.fillStyle = 'rgba(0,0,0,.32)'; x = Math.round(x); y = Math.round(y);
  ctx.fillRect(x - (w >> 1) + 1, y - 1, w - 2, 1); ctx.fillRect(x - (w >> 1), y, w, 2); ctx.fillRect(x - (w >> 1) + 1, y + 2, w - 2, 1);
}
function drawTie(ctx: CanvasRenderingContext2D, look: string, dir: number, ox: number, oy: number, ang: number) {
  const c = LOOKS[look]?.tie; if (!c || dir === 1) return;
  const f = (x: number, y: number, col: string) => { ctx.fillStyle = col; ctx.fillRect(x, y, 1, 1); };
  const s1 = Math.round(ang * 0.4), s2 = Math.round(ang * 0.8), s3 = Math.round(ang);
  if (dir === 0) { f(ox + 8, oy + 10, c); f(ox + 9, oy + 10, c); f(ox + 8 + s1, oy + 11, c); f(ox + 9 + s1, oy + 11, C.blood); f(ox + 8 + s2, oy + 12, C.blood); f(ox + 9 + s2, oy + 12, c); f(ox + 8 + s3, oy + 13, c); }
  else { const fl = dir === 3, pp = (x: number, y: number, col: string) => f(fl ? ox + 17 - x : ox + x, oy + y, col); const sg = fl ? -1 : 1; pp(6, 10, c); pp(5 + Math.round(sg * ang * 0.4), 11, c); pp(5 + Math.round(sg * ang * 0.8), 12, C.blood); pp(5 + Math.round(sg * ang * 1.2), 13, c); }
}
const WALK = [0, 1, 0, 2];
function drawHuman(ctx: CanvasRenderingContext2D, look: string, x: number, y: number, dir: number, moving: boolean, ft: number, tie: number, ghost: boolean, ph: number, rot = 0, z = 0) {
  const set = ghost ? ghostSprites(look) : humanSprites(look);
  const fr = moving ? WALK[Math.floor(ft) % 4] : 0;
  const img = set[dir][fr];
  const bob = ghost ? Math.sin(L.t * 3 + ph) * 2 - 6 : 0;
  const br = !moving && !ghost ? Math.floor(L.t / 0.7 + ph) % 2 : 0;
  const ox = Math.round(x) - 9, oy = Math.round(y) - 21 + Math.round(bob) - Math.round(z);
  if (ghost) ctx.globalAlpha = 0.72 + Math.sin(L.t * 4) * 0.12; else shadowEll(ctx, x, y - 1, 10);
  if (rot) { ctx.save(); ctx.translate(Math.round(x), Math.round(y) - 9); ctx.rotate(rot); ctx.drawImage(img, -9, -12); ctx.restore(); }
  else if (br) { ctx.drawImage(img, 0, 10, 18, 12, ox, oy + 11, 18, 12); ctx.drawImage(img, 0, 0, 18, 10, ox, oy + 1, 18, 10); }
  else ctx.drawImage(img, ox, oy);
  if (!ghost && !rot) drawTie(ctx, look, dir, ox, oy + (br ? 1 : fr > 0 ? -1 : 0), tie);
  ctx.globalAlpha = 1;
}

// ---------- свет ----------
const lightC = document.createElement('canvas'); lightC.width = VW; lightC.height = VH;
const lg = lightC.getContext('2d')!;
const DIRA = [Math.PI / 2, -Math.PI / 2, Math.PI, 0];

function lightSources(m: WMap): { x: number; y: number }[] {
  const src: { x: number; y: number }[] = [];
  for (const p of S.players) if (!p.ghost) src.push({ x: p.px, y: p.py - 8 });
  for (const l of m.lights) if (l.x > L.cam.x - 100 && l.x < L.cam.x + VW + 100 && l.y > L.cam.y - 100 && l.y < L.cam.y + VH + 100) src.push(l);
  return src;
}
function castShadow(ctx: CanvasRenderingContext2D, img: Cv, x: number, y: number, src: { x: number; y: number }[], m: WMap) {
  if (img.height < 22) return;
  let dx = 0.75, dy = 0.4, k = 0.55;
  if (m.dark > 0.15 || m.indoor) {
    let best: any = null, bd = 1e9;
    for (const s of src) { const d = dist(x, y - 6, s.x, s.y); if (d < bd) { bd = d; best = s; } }
    if (!best || bd > 130 || bd < 4) return;
    const dd = Math.hypot(x - best.x, y - best.y) || 1; dx = (x - best.x) / dd; dy = (y - best.y) / dd; k = clamp(1 - bd / 150, 0.18, 0.9);
  }
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.transform(1, 0, -dx * k, -dy * k * 0.5, 0, 0); ctx.globalAlpha = m.dark > 0.15 ? 0.45 : 0.28;
  ctx.drawImage(colorOf(img, '#000'), -img.width / 2, -img.height); ctx.restore();
}

// ---------- главный рендер мира ----------
export function drawWorld(ctx: CanvasRenderingContext2D) {
  const m: WMap = L.m; if (!m) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, VW, VH); return; }
  const F = S.flags, t = L.t, W = m.w;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, VW, VH);
  const sx = L.shake > 0 ? Math.round((Math.random() - 0.5) * L.shake * 2) : 0, sy = L.shake > 0 ? Math.round((Math.random() - 0.5) * L.shake * 2) : 0;
  const cx = Math.round(L.cam.x), cy = Math.round(L.cam.y);
  ctx.setTransform(1, 0, 0, 1, -cx + sx, -cy + sy);
  const x0 = Math.max(0, Math.floor(cx / 16) - 1), y0 = Math.max(0, Math.floor(cy / 16) - 1), x1 = Math.min(m.w - 1, Math.floor((cx + VW) / 16) + 1), y1 = Math.min(m.h - 1, Math.floor((cy + VH) / 16) + 2);
  // тайлы
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const tt = m.t[y * W + x]; if (tt === T.VOID) continue;
    if (tt === T.WATER) { drawWater(ctx, m, x, y, t); continue; }
    if (tt === T.WALL) { const below = y + 1 < m.h ? m.t[(y + 1) * W + x] : T.WALL; ctx.drawImage(tileImg(tt, x, y, below !== T.WALL && below !== T.VOID), x * 16, y * 16); continue; }
    ctx.drawImage(tileImg(tt === T.WHEAT ? T.WHEAT : tt, x, y), x * 16, y * 16);
    if ((tt === T.GRASS || tt === T.FGROUND) && m.amb.tufts !== false && hash2(x, y, 77) < 0.28) { const sw = Math.round(Math.sin(t * 1.8 + x * 0.9 + y * 0.4) * 1.2); const tf = tuftImg(); ctx.drawImage(tf, x * 16 + 3 + (hash2(x, y, 5) * 6 | 0) + sw, y * 16 + 8 + (hash2(x, y, 6) * 5 | 0)); }
  }
  for (const d of m.dec) if (!d.when || d.when(F)) ctx.drawImage(d.img, d.x, d.y);
  // подсветка клеток выходов: пульсирующая рамка + стрелка по краю карты
  for (const ex of m.exits) {
    if (ex.when && !ex.when(F)) continue;
    const X = ex.x * 16, Y = ex.y * 16, EW = ex.w * 16, EH = ex.h * 16;
    const pulse = 0.28 + Math.sin(t * 3 + ex.x * 1.7 + ex.y) * 0.12;
    ctx.globalAlpha = pulse * 0.5; ctx.fillStyle = C.red; ctx.fillRect(X, Y, EW, EH);
    ctx.globalAlpha = 0.45 + Math.sin(t * 3 + ex.x * 1.7 + ex.y) * 0.2; ctx.strokeStyle = C.red; ctx.lineWidth = 1;
    ctx.strokeRect(X + 0.5, Y + 0.5, EW - 1, EH - 1);
    ctx.globalAlpha = 1;
    const cx = X + EW / 2, cy = Y + EH / 2, bob = Math.round(Math.sin(t * 4) * 1.5);
    let dx = 0, dy = 0;
    if (ex.y === 0) dy = -1; else if (ex.y + ex.h >= m.h) dy = 1; else if (ex.x === 0) dx = -1; else if (ex.x + ex.w >= m.w) dx = 1;
    if (dx || dy) {
      const px = Math.round(cx + dx * 4 + bob * dx), py = Math.round(cy + dy * 4 + bob * dy);
      ctx.fillStyle = '#0b0a10'; ctx.beginPath();
      ctx.moveTo(px + dx * 5, py + dy * 5); ctx.lineTo(px - dy * 4 - dx * 2, py + dx * 4 - dy * 2); ctx.lineTo(px + dy * 4 - dx * 2, py - dx * 4 - dy * 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffe066'; ctx.beginPath();
      ctx.moveTo(px + dx * 4, py + dy * 4); ctx.lineTo(px - dy * 3 - dx * 1, py + dx * 3 - dy * 1); ctx.lineTo(px + dy * 3 - dx * 1, py - dx * 3 - dy * 1); ctx.closePath(); ctx.fill();
    }
  }
  // след метки клика
  drawMarker(ctx);
  // опасные зоны щупалец
  for (const tn of S.tents) if (tn.st === 'tele') { const a = 0.5 + Math.sin(t * 16) * 0.3; for (let i = 0; i < 2; i++) { ctx.globalAlpha = a - i * 0.2; pixRing(ctx, tn.tx, tn.ty, 6 + i * 3 - Math.floor((tn.t / 0.9) * 3), C.red); } ctx.globalAlpha = 1; ctx.fillStyle = C.red; ctx.fillRect(Math.round(tn.tx) - 1, Math.round(tn.ty), 3, 1); ctx.fillRect(Math.round(tn.tx), Math.round(tn.ty) - 1, 1, 3); }
  // динамический список
  const src = lightSources(m);
  const dl: { y: number; f: () => void }[] = [];
  const inView = (x: number, y: number, mx = 70) => x > cx - mx && x < cx + VW + mx && y > cy - 10 && y < cy + VH + 90;
  for (const o of m.objs) {
    if (o.when && !o.when(F)) continue; if (!inView(o.x, o.y)) continue;
    dl.push({ y: o.y, f: () => drawObj(ctx, o, F, src, m) });
  }
  for (const n of m.npcs) {
    if (n.when && !n.when(F)) continue; if (!inView(n.x, n.y)) continue;
    dl.push({ y: n.y, f: () => {
      const bsy = S.busy[n.id] !== undefined;
      const ph = n.x * 0.01;
      drawHuman(ctx, n.look, n.x, n.y, n.dir, false, 0, Math.sin(t * 1.6 + ph) * 0.7, !!n.ghost, ph);
      if (n.ghost) { ctx.globalAlpha = 0.3; }
      ctx.globalAlpha = 1;
      const bb = L.bubbles[n.id];
      if (bb) bubble(ctx, n.x, n.y - 30, bb.s); else if (bsy) bubble(ctx, n.x, n.y - 30, '...');
    } });
  }
  S.players.forEach((p: any, i: number) => {
    if (!inView(p.px, p.py)) return;
    dl.push({ y: p.py + (p.ghost ? 40 : 0), f: () => drawPlayer(ctx, p, i) });
  });
  for (const mb of S.mobs) { if (!inView(mb.x, mb.y)) continue; dl.push({ y: mb.y, f: () => drawMob(ctx, mb, src, m) }); }
  for (const tn of S.tents) dl.push({ y: tn.ty + 1, f: () => drawTent(ctx, tn) });
  // вороны, пока сидят
  if (L.ambient) for (const k in L.ambient.crows) for (const c of L.ambient.crows[k]) { if (c.st === 'perch') dl.push({ y: c.y + 1, f: () => ctx.drawImage(ART.crowPerch, Math.round(c.x - 5), Math.round(c.y - 9 + (Math.sin(t * 3 + c.ph) > 0.92 ? 1 : 0))) }); }
  dl.sort((a, b) => a.y - b.y);
  // слияние с рядами пшеницы
  let di = 0;
  if (m.hasWheat) {
    updWheatBend(m, x0, y0, x1, y1);
    for (let y = y0; y <= y1; y++) {
      const lim = (y + 1) * 16;
      while (di < dl.length && dl[di].y < lim) dl[di++].f();
      for (let x = x0; x <= x1; x++) if (m.t[y * W + x] === T.WHEAT) drawWheat(ctx, m, x, y, t);
    }
  }
  while (di < dl.length) dl[di++].f();
  // летающие существа и частицы
  drawAmbient(ctx, m);
  drawParts(ctx);
  // тени облаков
  if (m.amb.clouds && L.ambient) { ctx.globalAlpha = 0.5; for (const c of L.ambient.clouds) { ctx.drawImage(ART.cloud, Math.round(c.x), Math.round(c.y), 80 * c.s * 1.6, 34 * c.s * 1.6); } ctx.globalAlpha = 1; }
  // туман
  if (m.amb.fog) { ctx.fillStyle = '#dfe6ee'; for (let i = 0; i < 14; i++) { const fx = ((hash2(i, 1, 4) * m.w * 16 + t * (3 + (i % 4))) % (m.w * 16 + 120)) - 60, fy = hash2(i, 2, 4) * m.h * 16; ctx.globalAlpha = 0.045; ctx.fillRect(Math.round(fx), Math.round(fy), 90, 6); ctx.fillRect(Math.round(fx + 10), Math.round(fy + 6), 70, 5); } ctx.globalAlpha = 1; }
  // свет
  if (m.dark > 0) drawLighting(ctx, m, src);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawPartnerArrow(ctx);
  if (L.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${Math.min(1, L.flash)})`; ctx.fillRect(0, 0, VW, VH); }
  const hp = S.players[L.me];
  if (hp && hp.hurt > 0) { ctx.fillStyle = `rgba(232,38,43,${hp.hurt * 0.4})`; ctx.fillRect(0, 0, VW, 6); ctx.fillRect(0, VH - 6, VW, 6); ctx.fillRect(0, 0, 6, VH); ctx.fillRect(VW - 6, 0, 6, VH); }
  if (L.fade > 0.01) { ctx.fillStyle = `rgba(0,0,0,${L.fade})`; ctx.fillRect(0, 0, VW, VH); }
}

function bubble(ctx: CanvasRenderingContext2D, x: number, y: number, s: string) {
  ctx.font = `6px ${FONT}`; const w = Math.min(150, ctx.measureText(s).width + 8);
  const bx = Math.round(x - w / 2), by = Math.round(y - 10);
  ctx.fillStyle = '#0b0a10'; ctx.fillRect(bx - 1, by - 1, w + 2, 13); ctx.fillStyle = '#efeff6'; ctx.fillRect(bx, by, w, 11); ctx.fillStyle = '#0b0a10'; ctx.fillRect(Math.round(x) - 2, by + 11, 4, 2); ctx.fillStyle = '#efeff6'; ctx.fillRect(Math.round(x) - 1, by + 11, 2, 1);
  ctx.font = `6px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = '#0b0a10'; ctx.fillText(s.length > 24 ? s.slice(0, 24) : s, Math.round(x), by + 3);
}

function drawWater(ctx: CanvasRenderingContext2D, m: WMap, x: number, y: number, t: number) {
  const X = x * 16, Y = y * 16;
  ctx.fillStyle = ((x + y) & 1) ? C.a1 : '#3a6488'; ctx.fillRect(X, Y, 16, 16);
  ctx.fillStyle = C.a2; const o = Math.sin(t * 0.9 + x * 1.3 + y * 0.7) * 3;
  ctx.fillRect(X + 3 + o, Y + 4, 5, 1); ctx.fillRect(X + 8 - o, Y + 11, 5, 1);
  ctx.fillStyle = C.a3; ctx.fillRect(X + 6 + o * 1.5, Y + 8, 2, 1);
  const nb = (dx: number, dy: number) => { const q = m.t[(y + dy) * m.w + x + dx]; return q !== T.WATER && q !== T.DOCK; };
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  if (y > 0 && nb(0, -1)) ctx.fillRect(X, Y, 16, 1); if (y < m.h - 1 && nb(0, 1)) ctx.fillRect(X, Y + 15, 16, 1);
  if (x > 0 && nb(-1, 0)) ctx.fillRect(X, Y, 1, 16); if (x < m.w - 1 && nb(1, 0)) ctx.fillRect(X + 15, Y, 1, 16);
}
function drawMarker(ctx: CanvasRenderingContext2D) {
  const mk = L.marker; if (!mk) return;
  const t = mk.t;
  for (let i = 0; i < 3; i++) {
    const u = (t * 1.8 + i / 3) % 1, r = Math.round(11 - u * 9);
    ctx.globalAlpha = 0.25 + u * 0.75; pixRing(ctx, mk.x, mk.y, Math.max(1, r), i === 1 ? '#ffffff' : C.red);
  }
  ctx.globalAlpha = 1; ctx.fillStyle = C.red; const p = Math.floor(t * 6) % 2;
  ctx.fillRect(Math.round(mk.x) - 1, Math.round(mk.y), 3, 1); ctx.fillRect(Math.round(mk.x), Math.round(mk.y) - 1, 1, 3);
  ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(mk.x), Math.round(mk.y), 1, 1);
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + t * 2, rr2 = 8 + p; ctx.fillStyle = C.red3; ctx.fillRect(Math.round(mk.x + Math.cos(a) * rr2), Math.round(mk.y + Math.sin(a) * rr2 * 0.7), 1, 1); }
}
function drawObj(ctx: CanvasRenderingContext2D, o: WObj, F: any, src: any[], m: WMap) {
  const img = o.open && F[o.open] && o.alt ? o.alt : o.img;
  if (o.sh) shadowEll(ctx, o.x, o.y - 2, o.sh);
  if (!o.noSil && img.height >= 22 && !(o.open && F[o.open])) castShadow(ctx, img, o.x, o.y, src, m);
  let sway = 0;
  if (o.act === undefined && img.height > 40 && img.width > 28 && m.id === 'forest') sway = Math.round(Math.sin(L.t * 1.2 + o.x * 0.05) * 0.8);
  ctx.drawImage(img, Math.round(o.x - img.width / 2) + sway, Math.round(o.y - img.height));
  if (o.anim === 'fire') drawFire(ctx, o.x, o.y - 5);
  if (o.anim === 'candle') { const f = Math.floor(L.t * 9) % 2; ctx.fillStyle = C.w2; ctx.fillRect(Math.round(o.x) - 1, Math.round(o.y - 12 - f), 2, 3); ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(o.x) - 1, Math.round(o.y - 11 - f), 1, 1); }
}
function drawFire(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const t = L.t * 12;
  for (let i = 0; i < 3; i++) {
    const h = 8 + Math.sin(t + i * 2) * 3 - Math.abs(i - 1) * 2, w = 5 - Math.abs(i - 1) * 1.5, fx = x + (i - 1) * 3;
    ctx.fillStyle = C.red2; ctx.fillRect(Math.round(fx - w / 2), Math.round(y - h), Math.round(w), Math.round(h));
    ctx.fillStyle = C.red; ctx.fillRect(Math.round(fx - w / 2 + 1), Math.round(y - h + 2), Math.max(1, Math.round(w - 2)), Math.round(h - 2));
    ctx.fillStyle = C.w2; ctx.fillRect(Math.round(fx - 1), Math.round(y - h * 0.5), 2, Math.round(h * 0.5));
  }
  if (Math.random() < 0.15) emit(1, () => ({ x: x + rr(-4, 4), y, z: rr(4, 10), vx: rr(-6, 6), vy: 0, vz: rr(15, 35), gz: 6, life: rr(0.5, 1), c: pick([C.w2, C.red3]), s: 1 }));
}
function drawPlayer(ctx: CanvasRenderingContext2D, p: any, i: number) {
  const look = i ? 'capri' : 'norris';
  const humanPlayer = i === L.me || (i === 1 ? S.guest : true);
  const x = p.px, y = p.py;
  if (!p.ghost) {
    ctx.strokeStyle = 'transparent';
    const col = i === L.me ? '#7dffb0' : humanPlayer ? '#ffe066' : '#9a9ab0';
    ctx.globalAlpha = 0.9; ctx.fillStyle = col;
    for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.283; ctx.fillRect(Math.round(x + Math.cos(a) * 8), Math.round(y + Math.sin(a) * 3), 1, 1); }
    ctx.globalAlpha = 1;
  }
  let rot = 0;
  if (p.roll > 0) rot = (1 - p.roll / 0.4) * Math.PI * 2 * (p.rx >= 0 ? 1 : -1);
  const dir = p.dir;
  drawHuman(ctx, look, x, y - (p.roll > 0 ? 0 : 0), dir, p.moving && p.grabbed < 0, p.ft, p.tie, p.ghost, i * 2, rot, p.grabbed >= 0 ? 16 : 0);
  if (p.hurt > 0 && Math.floor(L.t * 30) % 2) { ctx.globalAlpha = 0.6; ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(x) - 5, Math.round(y) - 18, 10, 14); ctx.globalAlpha = 1; }
  if (i !== L.me) drawText(ctx, p.name.toUpperCase(), Math.round(x), Math.round(y) - 31 + (p.ghost ? -6 : 0), '#ffe066', 'center', 5);
  if (p.grabbed >= 0) drawText(ctx, '!', Math.round(x), Math.round(y) - 40, C.red, 'center', 8);
}
function drawMob(ctx: CanvasRenderingContext2D, mb: any, src: any[], m: WMap) {
  const set = mobSprites(mb.kind);
  const awake = mb.st === 'alert' || mb.st === 'chase' || mb.near;
  const mvf = mb.moving ? Math.floor(mb.ft) % 2 + 1 : 0;
  const grp: string[] = mb.grp && mb.grp.length > 1 ? mb.grp : [mb.kind];
  const drawOne = (kind: string, x: number, y: number, fr: number) => {
    const s2 = mobSprites(kind), img = (kind === 'scarecrow' ? s2[0][awake ? 1 : 0] : s2[mb.dir][fr]);
    const w = img.width, h = img.height;
    shadowEll(ctx, x, y - 1, Math.min(26, w - 4));
    if (kind === 'scarecrow') castShadow(ctx, img, x, y, src, m);
    ctx.save();
    if (kind === 'scarecrow') { ctx.translate(Math.round(x), Math.round(y)); ctx.rotate(Math.sin(L.t * 1.3 + mb.ph) * 0.08 + (awake ? Math.sin(L.t * 22) * 0.03 : 0)); ctx.drawImage(img, -w / 2, -h + 2); }
    else if (mb.moving || true) { const bob = mb.moving ? 0 : Math.floor(L.t / 0.6 + mb.ph) % 2; ctx.drawImage(img, Math.round(x - w / 2), Math.round(y - h + 1 + bob)); }
    ctx.restore();
  };
  for (let i = grp.length - 1; i >= 1; i--) { const a = i === 1 ? -11 : 11; drawOne(grp[i], mb.x + a, mb.y + 3 - (i - 1), mvf); }
  drawOne(mb.kind, mb.x, mb.y, mvf);
  if (mb.st === 'alert') { ctx.fillStyle = '#000'; ctx.fillRect(Math.round(mb.x) - 3, Math.round(mb.y) - 38, 7, 11); ctx.fillStyle = C.red; ctx.fillRect(Math.round(mb.x) - 1, Math.round(mb.y) - 37, 3, 6); ctx.fillRect(Math.round(mb.x) - 1, Math.round(mb.y) - 29, 3, 2); }
  if (mb.boss) { const bob = Math.sin(L.t * 3) * 1; ctx.fillStyle = C.red; ctx.fillRect(Math.round(mb.x) - 2, Math.round(mb.y - (mb.kind === 'colossus' ? 76 : 44) + bob), 5, 2); }
}
// ---------- пшеница ----------
function updWheatBend(m: WMap, x0: number, y0: number, x1: number, y1: number) {
  const ents: { x: number; y: number; r: number }[] = [];
  for (const p of S.players) if (!p.ghost) ents.push({ x: p.px, y: p.py - 2, r: 15 });
  for (const mb of S.mobs) ents.push({ x: mb.x, y: mb.y - 2, r: mb.kind === 'fat' ? 18 : 13 });
  for (const tn of S.tents) if (tn.st !== 'tele') ents.push({ x: tn.tx, y: tn.ty, r: 13 });
  const dt = L.dt || 0.016, W = m.w;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * W + x; if (m.t[i] !== T.WHEAT) continue;
    const cx = x * 16 + 8, cy = y * 16 + 12; let bx = 0, fl = 0;
    for (const e of ents) { const dx = cx - e.x, dy = cy - e.y, d = Math.hypot(dx, dy); if (d < e.r) { const k = 1 - d / e.r; bx += (dx / (d || 1)) * k * 7; fl += k; } }
    const b = L.wb[i * 2], f = L.wb[i * 2 + 1];
    const rate = Math.abs(bx) > Math.abs(b) || fl > f ? 14 : 2.2;
    L.wb[i * 2] = b + (bx - b) * Math.min(1, dt * rate); L.wb[i * 2 + 1] = f + (Math.min(1, fl) - f) * Math.min(1, dt * rate);
  }
}
function drawWheat(ctx: CanvasRenderingContext2D, m: WMap, x: number, y: number, t: number) {
  const i = y * m.w + x, img = wheatImg(Math.floor(hash2(x, y, 9) * 4));
  const gust = Math.sin(t * 0.6 + x * 0.12 - y * 0.05) * 0.8;
  const sway = Math.sin(t * 1.9 + x * 0.8 + y * 0.35) * 1.1 + gust + (L.wshake[i] > 0 ? Math.sin(t * 50) * 1.5 : 0);
  const b = sway + L.wb[i * 2], fl = L.wb[i * 2 + 1];
  const X = x * 16, Y = y * 16 + 4;
  const s1 = Math.round(b), s2 = Math.round(b * 0.45), drop = Math.round(fl * 4);
  ctx.drawImage(img, 0, 16, 16, 8, X, Y + 11, 16, 5);
  ctx.drawImage(img, 0, 8, 16, 8, X + s2, Y + 6 + Math.round(drop * 0.5), 16, 5);
  ctx.drawImage(img, 0, 0, 16, 8, X + s1, Y + 1 + drop, 16, 5);
}
// ---------- воздух ----------
function drawAmbient(ctx: CanvasRenderingContext2D, m: WMap) {
  const A = L.ambient; if (!A) return; const t = L.t;
  for (const f of A.flies) { const x = f.cx + Math.cos(f.a) * f.r + Math.sin(t * 9 + f.ph) * 1.5, y = f.cy + Math.sin(f.a * 1.3) * f.r * 0.6 + Math.cos(t * 7 + f.ph) * 1.5; ctx.fillStyle = '#1d1b26'; ctx.fillRect(Math.round(x), Math.round(y), 1, 1); if (Math.floor(t * 30 + f.ph) % 2) { ctx.fillStyle = 'rgba(200,200,210,.6)'; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 1, 1); } }
  for (const b of A.bats) { const fr = Math.floor(t * 12 + b.ph) % 3; ctx.drawImage(ART.bat[fr], Math.round(b.x), Math.round(b.y + Math.sin(t * 5 + b.ph) * 2)); }
  for (const c of Object.values(A.crows) as any[][]) for (const cr of c) if (cr.st !== 'perch') { const fr = Math.floor(t * 14 + cr.ph) % 2; ctx.save(); ctx.translate(Math.round(cr.x), Math.round(cr.y)); if (cr.vx < 0) ctx.scale(-1, 1); ctx.drawImage(ART.crowFly[fr], -6, -4); ctx.restore(); }
  for (const f of A.fish) { const k = f.t / f.dur, z = Math.sin(k * Math.PI) * 15; ctx.save(); ctx.translate(Math.round(f.x + f.vx * f.t), Math.round(f.y - z)); ctx.rotate((k - 0.5) * 2.4 * f.dirx); ctx.drawImage(ART.fish, -5, -8); ctx.restore(); }
  void m;
}
function drawParts(ctx: CanvasRenderingContext2D) {
  for (const p of L.parts) {
    const a = p.fade ? clamp(p.life / p.max, 0, 1) : 1;
    ctx.globalAlpha = a;
    if (p.ring) { pixRing(ctx, p.x, p.y, Math.round(p.r), p.c); continue; }
    ctx.fillStyle = p.c; ctx.fillRect(Math.round(p.x), Math.round(p.y - p.z), p.s, p.s);
  }
  ctx.globalAlpha = 1;
}
function drawLighting(ctx: CanvasRenderingContext2D, m: WMap, src: any[]) {
  lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'source-over'; lg.globalAlpha = 1;
  lg.fillStyle = `rgba(6,6,16,${m.dark})`; lg.fillRect(0, 0, VW, VH);
  lg.globalCompositeOperation = 'destination-out'; lg.fillStyle = '#000';
  const ox = -Math.round(L.cam.x), oy = -Math.round(L.cam.y), now = performance.now();
  const circ = (x: number, y: number, r: number, a = 0.3) => { for (let k = 0; k < 4; k++) { lg.globalAlpha = a; lg.beginPath(); lg.arc(x + ox, y + oy, r * (1 - k * 0.2), 0, 6.3); lg.fill(); } };
  for (const l of m.lights) { if (l.x + l.r < L.cam.x || l.x - l.r > L.cam.x + VW || l.y + l.r < L.cam.y || l.y - l.r > L.cam.y + VH) continue; const fk = l.fl ? 1 + Math.sin(now * 0.011 + l.x) * 0.05 + (Math.sin(now * 0.05 + l.y) > 0.97 ? -0.12 : 0) : 1; circ(l.x, l.y, l.r * fk); }
  for (const p of S.players) {
    if (p.ghost) { circ(p.px, p.py - 8, 22, 0.25); continue; }
    circ(p.px, p.py - 8, 30);
    const a = DIRA[p.dir], px = p.px + ox, py = p.py - 8 + oy;
    for (let k = 0; k < 3; k++) { lg.globalAlpha = 0.34; lg.beginPath(); lg.moveTo(px, py); lg.arc(px, py, 118 - k * 14, a - (0.55 - k * 0.1), a + (0.55 - k * 0.1)); lg.closePath(); lg.fill(); }
  }
  lg.globalAlpha = 1; lg.globalCompositeOperation = 'source-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(lightC, 0, 0);
  // цветные отсветы
  ctx.globalCompositeOperation = 'lighter';
  const cam = L.cam;
  const glow = (x: number, y: number, r: number, col: string, a: number) => { const sx = x - cam.x, sy = y - cam.y; if (sx < -r || sx > VW + r || sy < -r || sy > VH + r) return; for (let k = 0; k < 4; k++) { ctx.globalAlpha = a * (0.4 + k * 0.2); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(Math.round(sx), Math.round(sy), r * (1 - k * 0.22), 0, 6.3); ctx.fill(); } };
  for (const l of m.lights) { if (l.col === 'red') glow(l.x, l.y, l.r * 0.7, '#a01020', 0.09 + Math.sin(now * 0.004) * 0.03); else if (l.fl) glow(l.x, l.y, l.r * 0.45, '#9a5a1a', 0.07); }
  for (const mb of S.mobs) if (mb.boss || mb.st === 'alert' || mb.st === 'chase') glow(mb.x, mb.y - 10, mb.boss ? 54 : 26, '#a01020', mb.boss ? 0.1 : 0.06);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  void src;
}
function drawPartnerArrow(ctx: CanvasRenderingContext2D) {
  const o = S.players[1 - L.me]; if (!o || S.mode !== 'map') return;
  const sx = o.px - L.cam.x, sy = o.py - 10 - L.cam.y;
  if (sx > 6 && sx < VW - 6 && sy > 6 && sy < VH - 6) return;
  const cx = VW / 2, cy = VH / 2, dx = sx - cx, dy = sy - cy, a = Math.atan2(dy, dx);
  const kx = (VW / 2 - 16) / Math.abs(dx || 1e-3), ky = (VH / 2 - 16) / Math.abs(dy || 1e-3), k = Math.min(kx, ky);
  const ex = Math.round(cx + dx * k), ey = Math.round(cy + dy * k);
  const pulse = 0.7 + Math.sin(L.t * 4) * 0.2;
  ctx.save(); ctx.translate(ex, ey); ctx.rotate(a); ctx.globalAlpha = pulse;
  ctx.fillStyle = '#0b0a10'; ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-5, -7); ctx.lineTo(-2, 0); ctx.lineTo(-5, 7); ctx.closePath(); ctx.fill();
  ctx.fillStyle = o.ghost ? '#aac8e6' : '#ffe066'; ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-3, -5); ctx.lineTo(-1, 0); ctx.lineTo(-3, 5); ctx.closePath(); ctx.fill();
  ctx.restore(); ctx.globalAlpha = 1;
  drawText(ctx, o.name[0], Math.round(ex - Math.cos(a) * 13), Math.round(ey - Math.sin(a) * 13) - 3, '#fff', 'center', 6);
}

// ---------- обновление визуальных систем ----------
export function updateWorldFx(dt: number) {
  L.dt = dt;
  const A = L.ambient, m: WMap = L.m; if (!m) return;
  for (let i = L.parts.length - 1; i >= 0; i--) {
    const p = L.parts[i]; p.life -= dt; if (p.life <= 0) { L.parts.splice(i, 1); continue; }
    if (p.ring) { p.r += dt * 18; continue; }
    const d = Math.max(0, 1 - p.drag * dt); p.vx *= d; p.vy *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz += (p.gz || 0) * dt; p.vy += (p.g || 0) * dt;
    if (p.gz && p.z < 0) { p.z = 0; p.vz = 0; p.vx *= 0.5; }
  }
  if (L.marker) { L.marker.t += dt; }
  if (L.flash > 0) L.flash = Math.max(0, L.flash - dt * 2.5);
  if (L.shake > 0) L.shake = Math.max(0, L.shake - dt * 14);
  for (const p of S.players) if (p.hurt > 0) p.hurt = Math.max(0, p.hurt - dt);
  for (const k in L.bubbles) { L.bubbles[k].t -= dt; if (L.bubbles[k].t <= 0) delete L.bubbles[k]; }
  if (L.toast) { L.toast.t -= dt; if (L.toast.t <= 0) L.toast = null; }
  if (L.wshake) for (let i = 0; i < L.wshake.length; i++) if (L.wshake[i] > 0) L.wshake[i] -= dt;
  for (const tn of S.tents) { if (tn.flash > 0) tn.flash -= dt; if (tn.st === 'tele' && m.hasWheat) { const i = Math.floor(tn.ay / 16) * m.w + Math.floor(tn.ax / 16); if (L.wshake) L.wshake[i] = 0.2; } }
  if (!A) return;
  for (const f of A.flies) f.a += f.sp * dt * 0.7;
  for (const f of A.fire) f.a += f.sp * dt;
  for (const c of A.clouds) { c.x += c.v * dt; if (c.x > m.w * 16 + 40) c.x = -140; }
  // летучие мыши
  A.batT -= dt;
  if ((m.amb.bats || 0) > 0 && A.batT <= 0 && A.bats.length < (m.amb.bats || 0)) { A.batT = rr(3, 8); const dir = Math.random() < 0.5 ? 1 : -1; A.bats.push({ x: dir > 0 ? L.cam.x - 20 : L.cam.x + VW + 20, y: L.cam.y + rr(10, VH - 60), vx: dir * rr(30, 60), vy: rr(-8, 8), ph: Math.random() * 9 }); }
  for (let i = A.bats.length - 1; i >= 0; i--) { const b = A.bats[i]; b.x += b.vx * dt; b.y += b.vy * dt + Math.sin(L.t * 3 + b.ph) * 0.4; if (b.x < L.cam.x - 60 || b.x > L.cam.x + VW + 60) A.bats.splice(i, 1); }
  // рыболюди
  if (m.amb.fish) {
    A.fishT -= dt;
    if (A.fishT <= 0) {
      A.fishT = rr(1.2, 3.2);
      for (let k = 0; k < 8; k++) { const x = 7 + Math.floor(Math.random() * 26), y = 6 + Math.floor(Math.random() * 13); if (m.t[y * m.w + x] === T.WATER && Math.abs(x * 16 - L.cam.x - VW / 2) < VW) { const dirx = Math.random() < 0.5 ? 1 : -1; A.fish.push({ x: x * 16 + 8, y: y * 16 + 10, t: 0, dur: rr(0.8, 1.1), vx: dirx * rr(8, 18), dirx }); splash(x * 16 + 8, y * 16 + 10); if (Math.abs(x * 16 - L.cam.x - VW / 2) < 200) sfx('splash'); break; } }
    }
    for (let i = A.fish.length - 1; i >= 0; i--) { const f = A.fish[i]; f.t += dt; if (f.t >= f.dur) { splash(f.x + f.vx * f.dur, f.y); A.fish.splice(i, 1); } }
  }
  // вороны на пугалах
  const near = (x: number, y: number) => S.players.some((p: any) => !p.ghost && dist(p.px, p.py, x, y) < 62);
  const seen = new Set<string>();
  for (const mb of S.mobs) {
    if (mb.kind !== 'scarecrow') continue; seen.add(mb.id);
    let cs = A.crows[mb.id];
    if (!cs) { cs = A.crows[mb.id] = [0, 1].map((k) => ({ st: 'perch', x: mb.x + (k ? 9 : -9), y: mb.y - 25 + (k ? 3 : 0), hx: mb.x + (k ? 9 : -9), hy: mb.y - 25 + (k ? 3 : 0), vx: 0, vy: 0, t: 0, ph: k * 3 + Math.random() * 4, away: 0 })); }
    const nr = near(mb.x, mb.y);
    for (const c of cs) {
      if (c.st === 'perch') { if (nr) { c.st = 'away'; c.t = 0; c.away = rr(2.5, 4); const a = rr(-Math.PI, 0); c.vx = Math.cos(a) * rr(40, 70); c.vy = Math.sin(a) * rr(30, 55) - 10; sfx('crow'); if (Math.abs(mb.x - L.cam.x - VW / 2) < 200) { /* карканье */ } } }
      else if (c.st === 'away') { c.t += dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vy += Math.sin(L.t * 3 + c.ph) * 20 * dt; if (c.t > c.away && !nr) c.st = 'back'; }
      else if (c.st === 'back') { const dx = c.hx - c.x, dy = c.hy - c.y, d = Math.hypot(dx, dy); c.vx = (dx / d) * 40; c.vy = (dy / d) * 40; c.x += c.vx * dt; c.y += c.vy * dt; if (d < 3) { c.st = 'perch'; c.x = c.hx; c.y = c.hy; } if (nr) { c.st = 'away'; c.t = 0; c.away = rr(2, 3.5); const a = rr(-Math.PI, 0); c.vx = Math.cos(a) * 50; c.vy = Math.sin(a) * 40 - 10; sfx('crow'); } }
    }
  }
  for (const k in A.crows) if (!seen.has(k)) delete A.crows[k];
  void pick;
}
export function aimDir(a: number) { return a; }
