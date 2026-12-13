import { ART, T, Cv, spr, outline, isSolidTile, buildArt } from './art';
import { hash2, rng, C } from './util';

export interface WNpc { id: string; look: string; x: number; y: number; dir: number; label: string; when?: (F: any) => boolean; ghost?: boolean }
export interface WObj { id?: string; img: Cv; alt?: Cv; x: number; y: number; sol: number[][]; act?: string; label?: string; ir?: number; sh?: number; when?: (F: any) => boolean; open?: string; light?: { r: number; fl?: number; dy?: number; col?: string }; shadow?: boolean; anim?: string; sway?: number; noSil?: boolean }
export interface WExit { x: number; y: number; w: number; h: number; to: string; spawn: string; need?: (F: any) => string | null; when?: (F: any) => boolean }
export interface WMob { id: string; kind: string; tx: number; ty: number; grp?: string[]; boss?: string; dlg?: string; when?: (F: any) => boolean }
export interface WMap {
  id: string; name: string; w: number; h: number; t: Uint8Array; objs: WObj[]; npcs: WNpc[]; mobs: WMob[]; exits: WExit[]; lights: { x: number; y: number; r: number; fl?: number; col?: string }[];
  dark: number; spawns: Record<string, [number, number, number]>; arena: string; dec: { img: Cv; x: number; y: number; when?: (F: any) => boolean }[]; solid: Uint8Array;
  amb: { flies?: number; bats?: number; fish?: boolean; clouds?: boolean; tufts?: boolean; fog?: boolean; fireflies?: number; sun?: boolean };
  title: string; indoor?: boolean; wheat: number[]; hasWheat: boolean; free: Uint8Array;
}

function nm(id: string, name: string, w: number, h: number, fill: number, arena: string, dark = 0, title = ''): WMap {
  return { id, name, w, h, t: new Uint8Array(w * h).fill(fill), objs: [], npcs: [], mobs: [], exits: [], lights: [], dark, spawns: {}, arena, dec: [], solid: new Uint8Array(w * h), amb: {}, title, wheat: [], hasWheat: false, free: new Uint8Array(w * h) };
}
const setT = (m: WMap, x: number, y: number, t: number) => { if (x >= 0 && y >= 0 && x < m.w && y < m.h) m.t[y * m.w + x] = t; };
const getT = (m: WMap, x: number, y: number) => (x < 0 || y < 0 || x >= m.w || y >= m.h ? T.VOID : m.t[y * m.w + x]);
const rect = (m: WMap, x: number, y: number, w: number, h: number, t: number) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) setT(m, x + i, y + j, t); };
const frame = (m: WMap, t: number) => { rect(m, 0, 0, m.w, 1, t); rect(m, 0, m.h - 1, m.w, 1, t); rect(m, 0, 0, 1, m.h, t); rect(m, m.w - 1, 0, 1, m.h, t); };
function road(m: WMap, pts: number[][], w: number, t = T.DIRT) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
    for (let k = 0; k <= n; k++) { const x = Math.round(x1 + ((x2 - x1) * k) / (n || 1)), y = Math.round(y1 + ((y2 - y1) * k) / (n || 1)); for (let a = 0; a < w; a++) for (let b = 0; b < w; b++) { setT(m, x + a - Math.floor(w / 2), y + b - Math.floor(w / 2), t); m.free[Math.max(0, Math.min(m.h - 1, y + b - Math.floor(w / 2))) * m.w + Math.max(0, Math.min(m.w - 1, x + a - Math.floor(w / 2)))] = 1; } }
  }
}
function clearing(m: WMap, cx: number, cy: number, rx: number, ry: number, t = -1) {
  for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++) { const dx = (x - cx) / rx, dy = (y - cy) / ry; if (dx * dx + dy * dy <= 1 && x > 0 && y > 0 && x < m.w - 1 && y < m.h - 1) { m.free[y * m.w + x] = 1; if (t >= 0) setT(m, x, y, t); } }
}
function obj(m: WMap, img: Cv, tx: number, ty: number, o: Partial<WObj> & { dx?: number } = {}): WObj {
  const ob: WObj = { img, x: tx * 16 + 8 + (o.dx || 0), y: ty * 16 + 16, sol: o.sol === undefined ? [[tx, ty]] : o.sol, ...o } as WObj;
  m.objs.push(ob);
  for (const c of ob.sol) if (c[0] >= 0 && c[1] >= 0 && c[0] < m.w && c[1] < m.h && !ob.open && !ob.when) m.solid[c[1] * m.w + c[0]] = 1;
  if (ob.light) m.lights.push({ x: ob.x, y: ob.y - (ob.light.dy ?? 14), r: ob.light.r, fl: ob.light.fl ?? 1, col: ob.light.col });
  return ob;
}
const npc = (m: WMap, id: string, look: string, tx: number, ty: number, dir = 0, label = 'Поговорить', extra: Partial<WNpc> = {}) => { m.npcs.push({ id, look, x: tx * 16 + 8, y: ty * 16 + 14, dir, label, ...extra }); m.solid[ty * m.w + tx] = 1; };
const mob = (m: WMap, kind: string, tx: number, ty: number, grp?: string[], extra: Partial<WMob> = {}) => { m.mobs.push({ id: m.id + ':' + m.mobs.length, kind, tx, ty, grp: grp || [kind], ...extra }); };
const hz = (x: number, y: number, s = 0) => hash2(x, y, s);

let houseImg: Cv;
function extraArt() {
  houseImg = outline(spr(96, 84, (P) => {
    P.r(6, 30, 84, 54, '#6a6a7a'); for (let y = 32; y < 84; y += 5) P.r(6, y, 84, 1, '#5a5a6a'); P.r(6, 30, 3, 54, '#8a8a9a'); P.r(87, 30, 3, 54, '#3a3a48');
    P.poly([[0, 32], [48, 2], [96, 32]], '#2c2a36'); P.l(0, 32, 48, 2, '#55536a'); P.l(96, 32, 48, 2, '#1d1b26'); for (let i = 0; i < 5; i++) P.l(10 + i * 7, 30 - i * 2, 48, 6 + i * 4, '#1d1b26');
    P.r(66, 6, 8, 18, '#34323f'); P.r(66, 6, 8, 2, '#55536a'); P.poly([[22, 22], [30, 14], [34, 24], [26, 30]], '#0b0a10');
    for (const x of [14, 66]) { P.r(x, 40, 16, 16, '#0b0a10'); P.r(x + 1, 41, 14, 14, '#2a3a4a'); P.r(x + 7, 41, 2, 14, '#0b0a10'); P.r(x, 47, 16, 2, '#0b0a10'); P.p(x + 4, 44, C.red); P.p(x + 11, 51, C.red); P.r(x - 1, 56, 18, 2, '#4a4a5a'); }
    P.r(38, 46, 20, 38, '#1d1b26'); P.r(39, 47, 18, 37, '#3a2a22'); P.r(47, 47, 2, 37, '#1d1b26'); P.e(54, 66, 1.4, 1.4, C.w1); P.r(34, 42, 28, 4, '#55536a'); P.r(36, 36, 24, 6, '#1d1b26'); P.r(37, 37, 22, 4, '#8a1a22'); P.p(48, 38, C.red);
    P.r(22, 66, 8, 18, '#3a5a3a'); for (let i = 0; i < 20; i++) P.p(8 + (i * 13) % 80, 60 + (i * 7) % 22, '#46704a');
  }), '#0b0a10');
}

// ---------------- ЛОББИ ----------------
function lobby(): WMap {
  const m = nm('lobby', 'Бюро Странной Херни', 28, 15, T.TILE, 'lobby', 0, 'Бюро Странной Херни');
  m.indoor = true; rect(m, 0, 0, 28, 2, T.WALL); rect(m, 0, 14, 28, 1, T.WALL); rect(m, 0, 0, 1, 15, T.WALL); rect(m, 27, 0, 1, 15, T.WALL);
  rect(m, 12, 14, 4, 1, T.CARPET); // дверной проём на юг (выход в «Зону 12») — иначе стена блокирует переход
  rect(m, 11, 5, 6, 9, T.CARPET); rect(m, 12, 4, 4, 1, T.CARPET);
  const d = (img: Cv, x: number, y: number) => m.dec.push({ img, x, y });
  d(ART.window, 28, 6); d(ART.poster, 62, 8); d(ART.board, 84, 4); d(ART.clock, 126, 8); d(ART.logo, 152, 5); d(ART.window, 214, 6); d(ART.poster, 246, 8); d(ART.window, 280, 6); d(ART.painting, 340, 4); d(ART.window, 372 - 20, 6);
  m.exits.push({ x: 12, y: 14, w: 4, h: 1, to: 'field', spawn: 'fromLobby', need: (F) => (F.briefed ? null : 'Сначала нужно выслушать Шефа.') });
  obj(m, ART.desk, 21, 5, { dx: 16, sol: [[20, 5], [21, 5], [22, 5], [23, 5]] });
  obj(m, ART.couch, 3, 4, { dx: 8, sol: [[3, 4], [4, 4]], act: undefined });
  obj(m, ART.coffee, 8, 3, { act: 'coffee', label: 'Выпить кофе', ir: 24, sh: 14 });
  obj(m, ART.plant, 1, 3, { act: 'plant', ir: 20, sh: 12 }); obj(m, ART.plant, 26, 3, { sh: 12 }); obj(m, ART.plant, 1, 12, { sh: 12 }); obj(m, ART.plant, 26, 12, { sh: 12 });
  npc(m, 'chief', 'chief', 14, 6, 0, 'Поговорить с Шефом'); npc(m, 'lili', 'lili', 21, 4, 0, 'Поговорить с Лили');
  m.lights.push({ x: 14 * 16, y: 5 * 16, r: 120, fl: 0 }, { x: 22 * 16, y: 4 * 16, r: 60, fl: 0 });
  m.spawns = { start: [14, 11, 0], fromField: [13, 13, 1] };
  m.amb = { flies: 3 };
  return m;
}

// ---------------- ПОЛЯ ----------------
function field(): WMap {
  const m = nm('field', 'Поля Зоны 12', 64, 46, T.GRASS, 'field', 0, 'Зона 12 — Поля');
  m.hasWheat = true;
  const W = (x: number, y: number, w: number, h: number) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const edge = i === x || j === y || i === x + w - 1 || j === y + h - 1; if (!edge || hz(i, j, 3) > 0.25) setT(m, i, j, T.WHEAT); } };
  W(2, 14, 26, 21); W(34, 14, 20, 21); W(2, 41, 58, 4); W(2, 2, 18, 11); W(42, 2, 12, 11); W(60, 10, 3, 27); W(34, 3, 8, 9);
  road(m, [[0, 38], [57, 38], [57, 2]], 3); road(m, [[31, 38], [31, 10]], 3); road(m, [[25, 10], [40, 10]], 3);
  clearing(m, 31, 8, 11, 6, T.GRASS);
  frame(m, T.FENCE); rect(m, 0, 37, 1, 3, T.GRASS); rect(m, 56, 0, 3, 1, T.DIRT);
  for (let y = 1; y < 45; y++) m.free[y * 64] = 1;
  m.exits.push({ x: 0, y: 37, w: 1, h: 3, to: 'lobby', spawn: 'fromField' });
  m.exits.push({ x: 56, y: 0, w: 3, h: 2, to: 'forest', spawn: 'fromField', need: (F) => (F.gateOpen ? null : 'Ворота заперты. Ключ — в амбаре.') });
  obj(m, ART.van, 2, 36, { dx: 20, sol: [[1, 36], [2, 36], [3, 36], [1, 35], [2, 35], [3, 35]], act: 'van', label: 'Осмотреть фургон', ir: 34, sh: 50 });
  obj(m, ART.haystack, 12, 36, { act: 'haybed', label: 'Передохнуть', ir: 26, sh: 22 });
  obj(m, ART.farmhouse, 25, 9, { dx: 8, sol: [[23, 8], [24, 8], [25, 8], [26, 8], [27, 8], [23, 9], [24, 9], [25, 9], [26, 9], [27, 9]], sh: 70 });
  obj(m, ART.barn, 37, 9, { dx: 8, sol: [[35, 8], [36, 8], [37, 8], [38, 8], [39, 8], [35, 9], [36, 9], [37, 9], [38, 9], [39, 9]], sh: 80 });
  obj(m, ART.tractor, 30, 5, { act: 'tractor', label: 'Осмотреть трактор', ir: 24, sh: 30 });
  m.objs.push({ id: 'barn', img: ART.barn, x: 37 * 16 + 8, y: 10 * 16 + 4, sol: [], act: 'barn', label: 'Амбар', ir: 28, noSil: true, shadow: false } as any); m.objs[m.objs.length - 1].img = spr(1, 1, () => { });
  obj(m, ART.gate[0], 57, 2, { alt: ART.gate[1], open: 'gateOpen', sol: [[56, 2], [57, 2], [58, 2]], act: 'gate', label: 'Ворота', ir: 30, sh: 0 });
  [[44, 36], [18, 39], [49, 40], [6, 34], [58, 12]].forEach(([x, y], i) => obj(m, ART.rock[i % 2], x, y, { sh: 14 }));
  [[10, 38], [27, 36], [45, 40]].forEach(([x, y]) => obj(m, ART.bush, x, y, { sol: [], sh: 14 }));
  npc(m, 'farmer', 'farmer', 29, 8, 0, 'Поговорить с фермером'); npc(m, 'zina', 'zina', 22, 36, 0, 'Поговорить'); npc(m, 'vanya', 'vanya', 8, 36, 0, 'Поговорить');
  const sc: number[][] = [[10, 20], [19, 27], [23, 17], [9, 9], [41, 22], [47, 30], [50, 8], [36, 15], [40, 15], [44, 11], [14, 32]];
  sc.forEach(([x, y], i) => mob(m, 'scarecrow', x, y, ['scarecrow'], { id: 'field:sc' + i }));
  mob(m, 'club', 52, 20, ['club', 'archer'], { id: 'field:scout' });
  m.spawns = { fromLobby: [4, 38, 3], fromForest: [57, 4, 0] };
  m.amb = { flies: 8, clouds: true, tufts: true, sun: true };
  return m;
}

// ---------------- ЛЕС ----------------
function forest(): WMap {
  const m = nm('forest', 'Дремучий лес', 56, 44, T.FGROUND, 'forest', 0.5, 'Дремучий лес');
  road(m, [[28, 43], [28, 24]], 3); road(m, [[28, 24], [28, 0]], 3); road(m, [[28, 24], [55, 24]], 3);
  clearing(m, 28, 23, 6, 5); clearing(m, 46, 23, 8, 7); clearing(m, 15, 33, 4, 3); clearing(m, 14, 12, 4, 3); clearing(m, 40, 36, 3, 3);
  road(m, [[15, 33], [28, 36]], 2); road(m, [[14, 12], [28, 14]], 2); road(m, [[40, 36], [29, 36]], 2);
  m.exits.push({ x: 27, y: 43, w: 3, h: 1, to: 'field', spawn: 'fromForest' });
  m.exits.push({ x: 27, y: 0, w: 3, h: 1, to: 'lake', spawn: 'fromForest' });
  m.exits.push({ x: 55, y: 23, w: 1, h: 3, to: 'grave', spawn: 'fromForest', need: (F) => (F.chiefDown ? null : 'Тропа перегорожена костяным частоколом.') });
  // деревья
  for (let y = 0; y < 44; y++) for (let x = 0; x < 56; x++) {
    if (m.free[y * 56 + x] || getT(m, x, y) !== T.FGROUND) continue;
    const edge = x < 2 || y < 2 || x > 53 || y > 41;
    if ((edge && hz(x, y, 1) < 0.9) || hz(x, y, 2) < 0.34) {
      const k = hz(x, y, 3), img = k < 0.4 ? ART.tree[Math.floor(hz(x, y, 4) * 3)] : k < 0.75 ? ART.pine[Math.floor(hz(x, y, 5) * 2)] : ART.tree[2];
      obj(m, img, x, y, { sh: 20, dx: (hz(x, y, 6) - 0.5) * 6 });
    } else if (hz(x, y, 7) < 0.06) obj(m, ART.bush, x, y, { sol: [], sh: 12 });
  }
  obj(m, ART.campfire, 28, 25, { act: 'fire_forest', label: 'Посидеть у костра', ir: 26, sh: 20, anim: 'fire', light: { r: 78, fl: 1, dy: 4 } });
  npc(m, 'hermit', 'hermit', 26, 23, 0, 'Поговорить с отшельником'); npc(m, 'wood', 'wood', 16, 33, 0, 'Поговорить');
  // лагерь
  obj(m, ART.tent, 42, 20, { sh: 40, dx: 0 }); obj(m, ART.tent, 50, 21, { sh: 40 }); obj(m, ART.tent, 43, 28, { sh: 40 }); obj(m, ART.totem, 47, 19, { act: 'totem', label: 'Осмотреть тотем', ir: 22, sh: 14 });
  obj(m, ART.campfire, 46, 25, { anim: 'fire', sh: 20, light: { r: 84, fl: 1, dy: 4 }, sol: [[46, 25]] }); obj(m, ART.skullpole, 49, 27, { act: 'skullpole', label: 'Осмотреть', ir: 20, sh: 8 });
  for (let k = 0; k < 5; k++) obj(m, ART.palisade, 52, 21 + k, { open: 'chiefDown', sh: 16 });
  m.objs.filter((o) => o.img === ART.palisade).forEach((o) => { o.alt = spr(1, 1, () => { }); });
  mob(m, 'chiefAbo', 47, 23, ['chiefAbo'], { id: 'forest:chief', boss: 'chiefAbo', dlg: 'chiefAbo' });
  mob(m, 'club', 20, 12, ['club', 'archer']); mob(m, 'club', 36, 36, ['club', 'club']); mob(m, 'archer', 16, 25, ['archer', 'club', 'shaman']); mob(m, 'shaman', 49, 29, ['shaman', 'club']); mob(m, 'club', 40, 16, ['club', 'archer']);
  m.spawns = { fromField: [28, 41, 1], fromLake: [28, 2, 0], fromGrave: [53, 23, 2] };
  m.amb = { fireflies: 26, bats: 3, tufts: false, fog: true };
  return m;
}

// ---------------- ОЗЕРО ----------------
function lake(): WMap {
  const m = nm('lake', 'Озеро Тишина', 40, 30, T.GRASS, 'lake', 0.3, 'Озеро Тишина');
  for (let y = 5; y < 20; y++) for (let x = 6; x < 34; x++) { const dx = (x - 20) / 14.5, dy = (y - 12) / 7.6; if (dx * dx + dy * dy < 1) setT(m, x, y, T.WATER); }
  for (let y = 3; y < 23; y++) for (let x = 3; x < 38; x++) { if (getT(m, x, y) === T.GRASS) { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (getT(m, x + a, y + b) === T.WATER) { setT(m, x, y, T.SAND); a = 3; break; } } }
  rect(m, 19, 14, 2, 9, T.DOCK); rect(m, 17, 12, 6, 3, T.DOCK);
  road(m, [[20, 29], [20, 22]], 3); frame(m, T.FENCE); rect(m, 19, 29, 3, 1, T.DIRT);
  m.exits.push({ x: 19, y: 29, w: 3, h: 1, to: 'forest', spawn: 'fromLake' });
  for (let i = 0; i < 40; i++) { const x = 1 + Math.floor(hz(i, 1, 9) * 38), y = 1 + Math.floor(hz(i, 2, 9) * 28); if (getT(m, x, y) === T.GRASS && !(x > 17 && x < 23 && y > 20)) obj(m, i % 3 ? ART.pine[i % 2] : ART.tree[i % 3], x, y, { sh: 18 }); }
  for (let i = 0; i < 12; i++) { const x = 8 + Math.floor(hz(i, 3, 9) * 24), y = 4 + Math.floor(hz(i, 4, 9) * 16); if (getT(m, x, y) === T.SAND) obj(m, ART.reeds, x, y, { sol: [], sh: 0 }); }
  obj(m, ART.lamp, 22, 17, { img: ART.lamp, sh: 8, light: { r: 80, fl: 0, dy: 28 }, sol: [[22, 17]] });
  m.t[17 * 40 + 22] = T.DOCK;
  obj(m, ART.boat, 24, 13, { dx: 4, sol: [[24, 13]], act: 'boat', label: 'Осмотреть лодку', ir: 26, sh: 0 });
  obj(m, ART.campfire, 16, 24, { act: 'fire_lake', label: 'Погреться', ir: 24, anim: 'fire', sh: 18, light: { r: 70, fl: 1, dy: 4 } });
  obj(m, ART.crate, 6, 24, { act: 'cooler', label: 'Открыть ящик', ir: 24, sh: 14 }); obj(m, ART.rock[0], 4, 24, { sh: 12 }); obj(m, ART.rock[1], 5, 22, { sh: 12 });
  npc(m, 'fisher', 'fisher', 20, 12, 0, 'Поговорить с рыбаком');
  m.spawns = { fromForest: [20, 27, 1] };
  m.amb = { flies: 6, fish: true, clouds: true, fireflies: 8 };
  return m;
}

// ---------------- КЛАДБИЩЕ ----------------
function grave(): WMap {
  const m = nm('grave', 'Старое кладбище', 46, 36, T.VOID, 'grave', 0.58, 'Старое кладбище');
  rect(m, 0, 14, 46, 22, T.GSOIL); rect(m, 30, 1, 16, 13, T.GRASS);
  for (let y = 14; y < 36; y++) for (let x = 0; x < 46; x++) if (hz(x, y, 11) < 0.14) setT(m, x, y, T.GRASS);
  rect(m, 0, 14, 46, 1, T.IRON); rect(m, 0, 35, 46, 1, T.IRON); rect(m, 0, 14, 1, 22, T.IRON); rect(m, 45, 14, 1, 22, T.IRON); rect(m, 0, 28, 1, 3, T.GSOIL);
  rect(m, 30, 0, 16, 1, T.IRON); rect(m, 30, 0, 1, 14, T.IRON); rect(m, 45, 0, 1, 14, T.IRON);
  rect(m, 36, 14, 3, 1, T.DIRT);
  road(m, [[1, 29], [22, 29], [22, 18]], 2); road(m, [[22, 29], [40, 29]], 2); road(m, [[37, 14], [37, 8]], 2); road(m, [[37, 8], [37, 3]], 2);
  m.exits.push({ x: 0, y: 28, w: 1, h: 3, to: 'forest', spawn: 'fromGrave' });
  m.exits.push({ x: 36, y: 5, w: 3, h: 1, to: 'house1', spawn: 'fromGrave', need: (F) => (F.houseKey ? null : 'Дверь заперта ржавым замком. Ключ у озёрного рыбака.') });
  obj(m, ART.irongate[0], 37, 14, { alt: ART.irongate[1], open: 'diggerDown', sol: [[36, 14], [37, 14], [38, 14]], act: 'irongate', label: 'Железные ворота', ir: 30, sh: 0 });
  obj(m, houseImg, 37, 5, { dx: 0, sol: [[33, 4], [34, 4], [35, 4], [33, 5], [34, 5], [35, 5], [39, 4], [40, 4], [41, 4], [39, 5], [40, 5], [41, 5], [36, 4], [37, 4], [38, 4]], act: 'house', label: 'Осмотреть дом', ir: 40, sh: 90 });
  obj(m, ART.crypt, 14, 18, { dx: 0, sol: [[12, 17], [13, 17], [14, 17], [15, 17], [16, 17], [12, 18], [13, 18], [14, 18], [15, 18], [16, 18]], act: 'crypt', label: 'Осмотреть склеп', ir: 40, sh: 56 });
  obj(m, ART.hut, 5, 25, { sol: [[4, 24], [5, 24], [6, 24], [4, 25], [5, 25], [6, 25]], sh: 36 });
  obj(m, ART.campfire, 8, 28, { act: 'fire_grave', label: 'Погреться', ir: 26, anim: 'fire', sh: 18, light: { r: 80, fl: 1, dy: 4 } });
  npc(m, 'watch', 'watch', 6, 27, 0, 'Поговорить со сторожем'); npc(m, 'clerk', 'clerk', 30, 24, 0, 'Поговорить', { ghost: true });
  let gi = 0;
  for (let y = 17; y < 34; y += 2) for (let x = 3; x < 44; x += 2) {
    const free = m.t[y * 46 + x] === T.GSOIL || m.t[y * 46 + x] === T.GRASS;
    if (!free || m.free[y * 46 + x] || hz(x, y, 21) > 0.32) continue;
    if (x >= 3 && x <= 11 && y >= 23 && y <= 30) continue; if (x >= 11 && x <= 18 && y <= 21) continue; if (Math.abs(x - 22) < 2 && y < 30) continue;
    obj(m, ART.grave[Math.floor(hz(x, y, 22) * 4)], x, y, { act: 'grave' + gi++, label: 'Прочесть надпись', ir: 20, sh: 14 });
  }
  for (let i = 0; i < 14; i++) { const x = 2 + Math.floor(hz(i, 5, 31) * 42), y = 15 + Math.floor(hz(i, 6, 31) * 19); if (!m.free[y * 46 + x] && !m.solid[y * 46 + x] && (m.t[y * 46 + x] === T.GSOIL || m.t[y * 46 + x] === T.GRASS)) obj(m, ART.dead, x, y, { sh: 22 }); }
  for (let i = 0; i < 10; i++) { const x = 31 + Math.floor(hz(i, 7, 31) * 13), y = 1 + Math.floor(hz(i, 8, 31) * 10); if (!m.free[y * 46 + x] && !m.solid[y * 46 + x] && getT(m, x, y) === T.GRASS && Math.abs(x - 37) > 3) obj(m, ART.dead, x, y, { sh: 22 }); }
  for (const [x, y] of [[20, 25], [24, 32], [34, 20], [10, 33]]) obj(m, ART.lamp, x, y, { sh: 8, light: { r: 60, fl: 1, dy: 28 } });
  mob(m, 'digger', 14, 20, ['digger'], { id: 'grave:digger', boss: 'digger', dlg: 'digger' });
  mob(m, 'zombie', 26, 22, ['zombie', 'zombie']); mob(m, 'zombie', 34, 30, ['zombie', 'fat']); mob(m, 'fat', 40, 22, ['fat']); mob(m, 'zombie', 18, 32, ['zombie']); mob(m, 'zombie', 28, 18, ['zombie', 'zombie']); mob(m, 'fat', 10, 21, ['fat', 'zombie']);
  m.spawns = { fromForest: [2, 29, 3], fromHouse: [37, 7, 0] };
  m.amb = { flies: 10, bats: 5, fireflies: 0, fog: true, tufts: true };
  return m;
}

// ---------------- ДОМ ----------------
function houseBase(id: string, name: string, w: number, h: number, dark: number, floor = T.WOOD): WMap {
  const m = nm(id, name, w, h, floor, 'house', dark, name); m.indoor = true;
  rect(m, 0, 0, w, 2, T.WALL); rect(m, 0, h - 1, w, 1, T.WALL); rect(m, 0, 0, 1, h, T.WALL); rect(m, w - 1, 0, 1, h, T.WALL);
  return m;
}
function house1(): WMap {
  const m = houseBase('house1', 'Дом Жнецовых — этаж 1', 28, 16, 0.62);
  rect(m, 12, 11, 4, 5, T.CARPET); rect(m, 11, 2, 6, 2, T.STAIR); rect(m, 22, 11, 3, 3, T.STAIR);
  rect(m, 10, 2, 1, 9, T.WALL); rect(m, 17, 2, 1, 9, T.WALL); rect(m, 10, 7, 1, 1, T.WOOD); rect(m, 17, 7, 1, 1, T.WOOD);
  m.exits.push({ x: 12, y: 15, w: 4, h: 1, to: 'grave', spawn: 'fromHouse' });
  m.exits.push({ x: 12, y: 2, w: 4, h: 2, to: 'house2', spawn: 'fromHouse' });
  m.exits.push({ x: 22, y: 11, w: 3, h: 3, to: 'cellar', spawn: 'fromHouse', need: (F) => (F.cellarKey ? null : 'Дверь в подпол заперта. Нужен ключ с ручкой-колосом.') });
  m.exits.push({ x: 20, y: 2, w: 2, h: 1, to: 'secret', spawn: 'fromHouse', when: (F) => !!F.secretOpen });
  const d = (img: Cv, x: number, y: number) => m.dec.push({ img, x, y });
  d(ART.windowN, 40, 6); d(ART.painting, 84, 4); d(ART.windowN, 140, 6); d(ART.windowN, 296, 6); d(ART.painting, 340, 4); d(ART.clock, 400, 8);
  obj(m, ART.stove, 2, 3, { act: 'stove', label: 'Осмотреть печь', ir: 22, sh: 14 }); obj(m, ART.table, 5, 5, { dx: 8, sol: [[5, 5], [6, 5]], sh: 24 }); obj(m, ART.chair, 4, 6, { sh: 10 }); obj(m, ART.chair, 8, 6, { sh: 10 });
  m.objs.push({ id: 'note', img: ART.paper, x: 6 * 16 + 8, y: 5 * 16 + 10, sol: [], act: 'note', label: 'Прочитать записку', ir: 22 } as any);
  obj(m, ART.crate, 2, 8, { sh: 14 }); obj(m, ART.barrel, 8, 9, { sh: 12 });
  obj(m, ART.bookcase, 19, 2, { dx: 0, sol: [[18, 2], [19, 2]], sh: 0 }); obj(m, ART.bookcase, 24, 2, { sol: [[24, 2]], sh: 0 });
  obj(m, ART.bookcase, 21, 2, { act: 'bookcase', label: 'Осмотреть шкаф', ir: 24, when: (F) => !F.secretOpen, sol: [[21, 2]], sh: 0 });
  obj(m, ART.table, 20, 7, { dx: 8, sol: [[20, 7], [21, 7]], sh: 24 }); obj(m, ART.chair, 19, 8, { sh: 10 });
  obj(m, ART.candle, 6, 5, { sol: [], light: { r: 52, fl: 1, dy: 6 }, sh: 0, anim: 'candle', img: ART.candle, y: 5 * 16 + 8 } as any);
  m.objs[m.objs.length - 1].x = 5 * 16 + 8; m.objs[m.objs.length - 1].y = 5 * 16 + 6;
  m.lights.push({ x: 14 * 16, y: 13 * 16, r: 70, fl: 1 }, { x: 23 * 16, y: 11 * 16, r: 50, fl: 1 });
  m.spawns = { fromGrave: [13, 14, 1], fromAttic: [13, 5, 0], fromCellar: [21, 12, 2], fromSecret: [21, 4, 0] };
  m.amb = { bats: 1, flies: 3 };
  return m;
}
function house2(): WMap {
  const m = houseBase('house2', 'Дом Жнецовых — чердак', 22, 14, 0.66);
  rect(m, 2, 2, 4, 2, T.STAIR); rect(m, 8, 6, 8, 5, T.CARPET);
  m.exits.push({ x: 2, y: 2, w: 4, h: 2, to: 'house1', spawn: 'fromAttic' });
  const d = (img: Cv, x: number, y: number) => m.dec.push({ img, x, y });
  d(ART.windowN, 150, 6); d(ART.windowN, 260, 6);
  obj(m, ART.bed, 17, 4, { dx: 4, sol: [[16, 4], [17, 4]], act: 'bed', label: 'Осмотреть кровать', ir: 24, sh: 28 });
  obj(m, ART.mirror, 12, 3, { act: 'mirror', label: 'Посмотреть в зеркало', ir: 24, sh: 12, sol: [[12, 3]] });
  obj(m, ART.chest, 3, 9, { act: 'atticchest', label: 'Открыть сундук', ir: 24, sh: 16 });
  obj(m, ART.table, 10, 8, { dx: 8, sol: [[10, 8], [11, 8]], sh: 24, act: 'diary', label: 'Читать дневник', ir: 26 });
  obj(m, ART.crate, 19, 10, { sh: 14 }); obj(m, ART.barrel, 18, 11, { sh: 12 }); obj(m, ART.crate, 2, 11, { sh: 14 });
  obj(m, ART.candle, 11, 7, { sol: [], light: { r: 60, fl: 1, dy: 6 }, anim: 'candle', img: ART.candle } as any);
  npc(m, 'lady', 'lady', 14, 9, 0, 'Поговорить с призраком', { ghost: true });
  m.lights.push({ x: 160, y: 120, r: 70, fl: 1 });
  m.spawns = { fromHouse: [3, 4, 0] };
  m.amb = { bats: 2, flies: 2 };
  return m;
}
function cellar(): WMap {
  const m = nm('cellar', 'Подпол', 30, 18, T.CELLAR, 'cellar', 0.8, 'Подпол'); m.indoor = true;
  rect(m, 0, 0, 30, 2, T.WALL); rect(m, 0, 17, 30, 1, T.WALL); rect(m, 0, 0, 1, 18, T.WALL); rect(m, 29, 0, 1, 18, T.WALL);
  rect(m, 2, 13, 4, 3, T.STAIR);
  m.exits.push({ x: 2, y: 13, w: 4, h: 3, to: 'house1', spawn: 'fromCellar' });
  for (let i = 0; i < 7; i++) obj(m, ART.roots, 3 + i * 4, 2, { dx: 0, sol: [[3 + i * 4, 2]], sh: 0 });
  obj(m, ART.altar, 14, 14, { dx: 8, sol: [[14, 13], [15, 13]], act: 'altar', label: 'Осмотреть алтарь', ir: 28, sh: 30, light: { r: 90, fl: 1, dy: 20, col: 'red' } });
  for (const [x, y] of [[8, 6], [21, 6], [8, 11], [22, 11]]) obj(m, ART.rock[(x + y) % 2], x, y, { sh: 14 });
  mob(m, 'colossus', 15, 6, ['colossus'], { id: 'cellar:boss', boss: 'colossus', dlg: 'colossus' });
  m.lights.push({ x: 15 * 16, y: 6 * 16, r: 120, fl: 1, col: 'red' }, { x: 4 * 16, y: 14 * 16, r: 64, fl: 0 });
  m.spawns = { fromHouse: [4, 12, 0] };
  m.amb = { bats: 2, flies: 4 };
  return m;
}
function secret(): WMap {
  const m = houseBase('secret', 'Тайная комната', 12, 9, 0.7, T.STONE);
  rect(m, 5, 8, 2, 1, T.STONE); // дверной проём на юг — иначе стена блокирует выход
  m.exits.push({ x: 5, y: 8, w: 2, h: 1, to: 'house1', spawn: 'fromSecret' });
  obj(m, ART.chest, 6, 3, { act: 'secretchest', label: 'Открыть сундук', ir: 26, sh: 16, light: { r: 40, fl: 1, dy: 6, col: 'red' } });
  obj(m, ART.candle, 3, 3, { sol: [], light: { r: 56, fl: 1, dy: 6 }, anim: 'candle', img: ART.candle } as any); obj(m, ART.candle, 9, 3, { sol: [], light: { r: 56, fl: 1, dy: 6 }, anim: 'candle', img: ART.candle } as any);
  m.spawns = { fromHouse: [6, 6, 1] };
  m.amb = { flies: 3 };
  return m;
}

const MAPS: Record<string, () => WMap> = { lobby, field, forest, lake, grave, house1, house2, cellar, secret };
const cache: Record<string, WMap> = {};
export function getMap(id: string): WMap {
  if (!cache[id]) { buildArt(); if (!houseImg) extraArt(); cache[id] = MAPS[id](); }
  return cache[id];
}
export function tileSolid(m: WMap, x: number, y: number, F: any): boolean {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return true;
  const i = y * m.w + x;
  if (isSolidTile(m.t[i])) return true;
  if (m.solid[i]) return true;
  const dyn: WObj[] = (m as any)._dyn || ((m as any)._dyn = m.objs.filter((o) => o.open || o.when));
  for (const o of dyn) { if ((o.open && !F[o.open]) || (o.when && o.when(F))) for (const c of o.sol) if (c[0] === x && c[1] === y) return true; }
  return false;
}
// A*
export function astar(m: WMap, F: any, sx: number, sy: number, gx: number, gy: number): { x: number; y: number }[] | null {
  if (tileSolid(m, gx, gy, F)) return null;
  const W = m.w, N = W * m.h, id = (x: number, y: number) => y * W + x;
  const g = new Float32Array(N).fill(1e9), par = new Int32Array(N).fill(-1), cl = new Uint8Array(N);
  const hf = (x: number, y: number) => { const dx = Math.abs(x - gx), dy = Math.abs(y - gy); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  const open: number[][] = [[hf(sx, sy), sx, sy]]; g[id(sx, sy)] = 0; let it = 0;
  while (open.length && it++ < 6000) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
    const cur = open.splice(bi, 1)[0], x = cur[1], y = cur[2];
    if (x === gx && y === gy) { const out: { x: number; y: number }[] = []; let c = id(x, y); while (c !== id(sx, sy)) { out.push({ x: c % W, y: Math.floor(c / W) }); c = par[c]; } return out.reverse(); }
    if (cl[id(x, y)]) continue; cl[id(x, y)] = 1;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue; const nx = x + dx, ny = y + dy;
      if (tileSolid(m, nx, ny, F)) continue;
      if (dx && dy && (tileSolid(m, x + dx, y, F) || tileSolid(m, x, y + dy, F))) continue;
      const nc = g[id(x, y)] + (dx && dy ? 1.414 : 1);
      if (nc < g[id(nx, ny)]) { g[id(nx, ny)] = nc; par[id(nx, ny)] = id(x, y); open.push([nc + hf(nx, ny), nx, ny]); }
    }
  }
  return null;
}
void rng;
