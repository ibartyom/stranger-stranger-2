import { S, L, H, FXH, fx, mkPlayer, setUI, resetLocal } from './state';
import { VW, VH, clamp, dist, rr, pick } from './util';
import { getMap, tileSolid, astar, WMap } from './world';
import { T, buildArt } from './art';
import { dialogFor, objDialog, SPEAKERS, SCENARIOS, CARDS, STAGE } from './story';
import { drawWorld, loadLocalMap, updateWorldFx, tentTip, dust, emit, curMap } from './render';
import { drawBattle, battleClientTick, battleAct, battlePointer, startBattle, hostBattleTick, tickWaits, sleep } from './battle';
import { hostRoom, joinRoom, HostHandle, GuestHandle } from './net';
import { initAudio, sfx } from './audio';

const SAVE_KEY = 'bsh_zone12_save_v2';
let cv: HTMLCanvasElement, ctx: CanvasRenderingContext2D, raf = 0, last = 0, running = false, cbExit: (m?: string) => void = () => { };
let hostNet: HostHandle | null = null, guestNet: GuestHandle | null = null;
let snapT = 0, inT = 0, tentId = 1, grace = 0, sessionId = 0;
const DIRV = [[0, 1], [0, -1], [-1, 0], [1, 0]];
const dirFrom = (dx: number, dy: number) => (Math.abs(dx) > Math.abs(dy) + 0.05 ? (dx < 0 ? 2 : 3) : dy < 0 ? 1 : 0);

export const hasSave = () => { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } };

// ====================== ЗАПУСК / ОСТАНОВКА ======================
export function initEngine(canvas: HTMLCanvasElement, onExit: (m?: string) => void) {
  buildArt();
  cv = canvas; ctx = cv.getContext('2d')!; ctx.imageSmoothingEnabled = false; cbExit = onExit;
  addEventListener('keydown', onKey); addEventListener('keyup', onKeyUp);
  cv.addEventListener('pointerdown', onPtrDown); addEventListener('pointermove', onPtrMove); addEventListener('pointerup', onPtrUp);
  running = true; last = performance.now(); raf = requestAnimationFrame(frame);
}
export function stopEngine() {
  running = false; cancelAnimationFrame(raf); sessionId++;
  removeEventListener('keydown', onKey); removeEventListener('keyup', onKeyUp); removeEventListener('pointermove', onPtrMove); removeEventListener('pointerup', onPtrUp);
  cv?.removeEventListener('pointerdown', onPtrDown);
  hostNet?.close(); guestNet?.close(); hostNet = null; guestNet = null;
  L.role = 'off';
}
function resetSession() {
  sessionId++;
  S.map = 'lobby'; S.mode = 'map'; S.clock = 0; S.flags = {}; S.dead = {}; S.mobs = []; S.tents = []; S.busy = {}; S.bat = null; S.guest = false; S.over = false; S.ending = 0; S.trans = false;
  S.players[0] = mkPlayer(0); S.players[1] = mkPlayer(1);
  resetLocal(); L.keys = {}; L.lastSnapAt = 0; L.lastTp = -1; L.pause = false; hostNet?.close(); guestNet?.close(); hostNet = null; guestNet = null; grace = 0;
}
export function leaveGame() { hostNet?.close(); guestNet?.close(); hostNet = null; guestNet = null; sessionId++; L.role = 'off'; }
export function pauseResume() { L.pause = false; }
export function pauseSaveExit() {
  L.pause = false;
  if (L.role === 'host') { try { saveCP(); } catch { /* */ } }
  leaveGame();
  cbExit('');
}

export async function startHost(cont: boolean): Promise<void> {
  initAudio(); resetSession(); L.role = 'host'; L.me = 0; S.players[1].bot = true;
  const sv = cont ? readSave() : null;
  if (sv) { S.flags = sv.flags; S.dead = sv.dead; S.clock = sv.clock; S.players.forEach((p: any, i: number) => { p.hp = sv.hp[i]; p.ghost = !!sv.ghost[i]; }); enterMap(sv.map, sv.spawn); }
  else enterMap('lobby', 'start');
  L.me = 0; L.fade = 1; L.fadeTo = 0;
  const sid = sessionId;
  hostRoom({
    onGuest: () => { if (sid !== sessionId) return; S.guest = true; S.players[1].bot = false; const p0 = S.players[0], p1 = S.players[1]; p1.x = p0.x + 12; p1.y = p0.y; p1.px = p1.x; p1.py = p1.y; p1.tp++; fx({ k: 'toast', s: 'Напарник подключился: Агент Капри' }); sfx('pick'); hostSend(buildSnap()); },
    onLeave: () => { if (sid !== sessionId) return; S.guest = false; S.busy = {}; S.players[1].bot = true; fx({ k: 'toast', s: 'Напарник покинул Зону. Капри теперь идёт за вами сама.' }); },
    onMsg: (d) => hostOnMsg(d),
  }).then((h) => { if (sid !== sessionId) { h?.close(); return; } hostNet = h; L.netMsg = h ? 'Комната «' + h.title + '» открыта' : 'Офлайн: комната не создана'; });
}
export async function startGuest(roomId: string, ch?: 'sig' | 'peerjs' | 'supab', pid?: string): Promise<boolean> {
  initAudio(); resetSession(); L.role = 'guest'; L.me = 1; S.guest = true; S.players[0].bot = false;
  const sid = sessionId;
  const g = await joinRoom(roomId, { onMsg: (d) => { if (sid === sessionId) guestOnMsg(d); }, onClose: () => { if (sid === sessionId) { cbExit('Напарник покинул Зону 12.'); } } }, ch, pid);
  if (!g || sid !== sessionId) { L.role = 'off'; return false; }
  guestNet = g; L.fade = 1; L.fadeTo = 0; L.mapId = ''; return true;
}

// ====================== СОХРАНЕНИЯ ======================
function readSave(): any { try { const s = localStorage.getItem(SAVE_KEY); return s ? JSON.parse(s) : null; } catch { return null; } }
function saveCP() {
  if (L.role !== 'host') return;
  try {
    const p = S.players[0];
    localStorage.setItem(SAVE_KEY, JSON.stringify({ map: S.map, spawn: [Math.floor(p.x / 16), Math.floor(p.y / 16), p.dir], flags: S.flags, dead: S.dead, clock: S.clock, hp: [S.players[0].hp, S.players[1].hp], ghost: [S.players[0].ghost, S.players[1].ghost] }));
  } catch { /* ignore */ }
}

// ====================== ХОСТ: КАРТЫ И МОБЫ ======================
function freeNear(m: WMap, tx: number, ty: number): [number, number] {
  for (let r = 0; r < 4; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if (!tileSolid(m, tx + dx, ty + dy, S.flags)) return [tx + dx, ty + dy];
  return [tx, ty];
}
function enterMap(id: string, spawn: string | number[]) {
  const m = getMap(id); const sp = (typeof spawn === 'string' ? m.spawns[spawn] : spawn) as number[] || [2, 2, 0];
  const [tx, ty] = freeNear(m, sp[0], sp[1]);
  S.map = id; S.tents = []; S.busy = {}; S.trans = false;
  const p0 = S.players[0], p1 = S.players[1];
  p0.x = tx * 16 + 8; p0.y = ty * 16 + 14; p0.dir = sp[2] || 0; p0.roll = 0; p0.grabbed = -1; p0.px = p0.x; p0.py = p0.y; p0.tp++;
  let found: [number, number] = [tx, ty];
  outer: for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0]]) if (!tileSolid(m, tx + dx, ty + dy, S.flags)) { found = [tx + dx, ty + dy]; break outer; }
  p1.x = found[0] * 16 + 8; p1.y = found[1] * 16 + 14; p1.dir = p0.dir; p1.roll = 0; p1.grabbed = -1; p1.px = p1.x; p1.py = p1.y; p1.tp++;
  S.mobs = m.mobs.filter((d) => !S.dead[d.id] && (!d.when || d.when(S.flags))).map((d) => ({ id: d.id, kind: d.kind, x: d.tx * 16 + 8, y: d.ty * 16 + 14, hx: d.tx, hy: d.ty, dir: 0, st: 'idle', alert: 0, moving: false, ft: 0, ph: Math.random() * 6, grp: d.grp || [d.kind], boss: !!d.boss, dlg: d.dlg, path: [], tmr: rr(0.5, 2), repath: 0, cd: rr(1, 3), near: false, talked: false }));
  grace = 1.5;
  fx({ k: 'banner', s: m.title });
  saveCP();
}
const MSPEED: Record<string, number> = { club: 40, archer: 36, shaman: 32, zombie: 24, fat: 18 };
function livePlayers() { return S.players.filter((p: any) => !p.ghost); }
function los(m: WMap, ax: number, ay: number, bx: number, by: number) {
  const d = dist(ax, ay, bx, by), n = Math.ceil(d / 8);
  for (let i = 1; i < n; i++) { const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n; const t = m.t[Math.floor(y / 16) * m.w + Math.floor(x / 16)]; if (t === T.WALL || t === T.VOID) return false; }
  return true;
}
function hostUpdateMobs(dt: number) {
  const m = getMap(S.map), lp = livePlayers(); if (!lp.length) return;
  if (grace > 0) { grace -= dt; }
  const anyDlg = Object.keys(S.busy).length > 0;
  for (const mb of [...S.mobs]) {
    let np = lp[0], d = 1e9; for (const p of lp) { const dd = dist(p.x, p.y, mb.x, mb.y); if (dd < d) { d = dd; np = p; } }
    if (mb.boss) {
      if (d > 90) mb.talked = false;
      if (d < 44 && !mb.talked && !anyDlg && grace <= 0 && S.mode === 'map') { mb.talked = true; mb.dir = Math.abs(np.x - mb.x) > Math.abs(np.y - mb.y) ? (np.x < mb.x ? 2 : 3) : np.y < mb.y ? 1 : 0; hostGrantDialog(np.i, mb.dlg); }
      continue;
    }
    if (anyDlg || grace > 0) { mb.moving = false; continue; }
    if (mb.kind === 'scarecrow') {
      mb.near = d < 84; mb.cd -= dt;
      const has = S.tents.some((t: any) => t.owner === mb.id);
      if (!has && mb.cd <= 0 && d < 76) spawnTent(mb, np, m);
      if (d < 12) { startMobBattle(mb); return; }
      continue;
    }
    // бродячие мобы
    if (mb.alert > 0) { mb.alert -= dt; mb.moving = false; if (mb.alert <= 0) mb.st = 'chase'; continue; }
    const sp = MSPEED[mb.kind] || 30;
    if (mb.st === 'idle') {
      mb.tmr -= dt;
      if (!mb.path.length && mb.tmr <= 0) { const tx = mb.hx + Math.floor(rr(-3, 4)), ty = mb.hy + Math.floor(rr(-3, 4)); if (!tileSolid(m, tx, ty, S.flags)) { const p = astar(m, S.flags, Math.floor(mb.x / 16), Math.floor(mb.y / 16), tx, ty); if (p) mb.path = p.slice(0, 8); } mb.tmr = rr(1.5, 3.5); }
      mobStep(mb, dt, sp * 0.5);
      if (d < 96 && los(m, mb.x, mb.y - 4, np.x, np.y - 4)) { mb.alert = 0.6; mb.path = []; mb.st = 'alert'; mb.dir = dirFrom(np.x - mb.x, np.y - mb.y); fx({ k: 'sfx', n: 'alert' }); }
    } else if (mb.st === 'chase' || mb.st === 'alert') {
      mb.st = 'chase'; mb.repath -= dt;
      if (mb.repath <= 0) { mb.repath = 0.4; const p = astar(m, S.flags, Math.floor(mb.x / 16), Math.floor(mb.y / 16), Math.floor(np.x / 16), Math.floor(np.y / 16)); if (p) mb.path = p; }
      mobStep(mb, dt, sp);
      if (d < 13) { startMobBattle(mb); return; }
      if (d > 190) { mb.st = 'idle'; mb.path = []; }
    }
  }
}
function mobStep(mb: any, dt: number, sp: number) {
  if (!mb.path.length) { mb.moving = false; return; }
  const n = mb.path[0], tx = n.x * 16 + 8, ty = n.y * 16 + 14, dx = tx - mb.x, dy = ty - mb.y, d = Math.hypot(dx, dy), s = sp * dt;
  if (d <= s) { mb.x = tx; mb.y = ty; mb.path.shift(); } else { mb.x += (dx / d) * s; mb.y += (dy / d) * s; }
  mb.dir = dirFrom(dx, dy); mb.moving = true; mb.ft += dt * (sp > 30 ? 8 : 5);
}
function startMobBattle(mb: any) {
  if (S.mode !== 'map') return;
  const m = getMap(S.map);
  fx({ k: 'sfx', n: 'alert' }); fx({ k: 'shake', a: 3 });
  startBattle({ enemies: mb.grp.slice(0, 3), arena: m.arena, mobIds: [mb.id], onWin: [], id: '' });
}
H.afterBattle = (ids: string[], onWin: string[], scn: string) => {
  for (const id of ids) {
    const mb = S.mobs.find((x: any) => x.id === id);
    if (mb && mb.kind === 'scarecrow') S.flags.scareKilled = (S.flags.scareKilled || 0) + 1;
    S.dead[id] = 1; S.mobs = S.mobs.filter((x: any) => x.id !== id);
  }
  grace = 2.2;
  for (const c of onWin) doCmd(c, 0);
  if (S.flags.scareKilled === 2 && ids.some((i) => i.startsWith('field:sc'))) fx({ k: 'toast', s: 'Пугал у амбара больше нет. Ключ можно взять.' });
  if (scn === 'colossus') { setTimeout(() => { hostGrantDialog(0, 'colossusEnd'); }, 600); }
  saveCP();
};
H.sendAct = (a: any) => sendAct(a);

// ---------- щупальца ----------
function spawnTent(sc: any, p: any, m: WMap) {
  const ptx = Math.floor(p.x / 16), pty = Math.floor(p.y / 16), cand: number[][] = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { if (!dx && !dy) continue; const x = ptx + dx, y = pty + dy; if (m.t[y * m.w + x] === T.WHEAT && !tileSolid(m, x, y, S.flags) && !S.mobs.some((o: any) => Math.floor(o.x / 16) === x && Math.floor(o.y / 16) === y)) cand.push([x, y]); }
  if (!cand.length) { sc.cd = 1; return; }
  const [cx, cy] = pick(cand);
  S.tents.push({ id: tentId++, owner: sc.id, ax: cx * 16 + 8, ay: cy * 16 + 13, tx: p.x, ty: p.y, st: 'tele', t: 0, hp: 3, kind: Math.random() < 0.4 ? 'grab' : 'slam', pi: p.i, grab: -1, flash: 0, tick: 0 });
  sc.cd = rr(3.2, 5);
}
function hurtMap(p: any, dmg: number) {
  if (p.ghost) return;
  p.hp = Math.max(0, p.hp - dmg); fx({ k: 'hurt', i: p.i }); fx({ k: 'sfx', n: 'hit' });
  if (p.hp <= 0) { p.ghost = true; p.grabbed = -1; fx({ k: 'toast', s: 'Агент ' + p.name + ' стал призраком! Нужна карта «Реанимация» или костёр.' }); checkOver(); }
}
function checkOver() { if (S.players.every((p: any) => p.ghost)) { S.over = true; S.mode = 'over'; fx({ k: 'sfx', n: 'lose' }); } }
function hostUpdateTents(dt: number) {
  for (let i = S.tents.length - 1; i >= 0; i--) {
    const t = S.tents[i], p = S.players[t.pi]; t.t += dt; if (t.flash > 0) t.flash -= dt;
    const remove = () => { for (const q of S.players) if (q.grabbed === t.id) q.grabbed = -1; S.tents.splice(i, 1); };
    if (t.st === 'tele') { if (t.t < 0.55 && !p.ghost) { t.tx = p.x; t.ty = p.y; } if (t.t >= 0.95) { t.st = 'rise'; t.t = 0; fx({ k: 'sfx', n: 'swing' }); } }
    else if (t.st === 'rise') { if (t.t >= 0.34) { t.st = 'strike'; t.t = 0; } }
    else if (t.st === 'strike') {
      if (t.t >= 0.14) {
        fx({ k: 'dust', x: t.tx, y: t.ty, n: 8, big: 1 }); fx({ k: 'shake', a: 2 }); fx({ k: 'sfx', n: 'thud' });
        let hit = false;
        for (const q of S.players) if (!q.ghost && q.roll <= 0.02 && dist(q.x, q.y - 3, t.tx, t.ty) < 14 && q.grabbed < 0) {
          hit = true;
          if (t.kind === 'grab') { q.grabbed = t.id; t.grab = q.i; t.st = 'hold'; t.t = 0; t.tick = 0; fx({ k: 'toast', s: 'Щупальце схватило ' + q.name + '! Бейте пробелом!' }); break; }
          hurtMap(q, 9);
        } else if (!q.ghost && q.roll > 0.02 && dist(q.x, q.y, t.tx, t.ty) < 18) fx({ k: 'sfx', n: 'roll' });
        if (t.st === 'strike') { t.st = 'rest'; t.t = 0; } void hit;
      }
    }
    else if (t.st === 'rest') { if (t.t >= 0.9) { t.st = 'retract'; t.t = 0; } }
    else if (t.st === 'hold') {
      const q = S.players[t.grab]; if (!q || q.grabbed !== t.id) { t.st = 'retract'; t.t = 0; continue; }
      q.x = t.tx; q.y = t.ty; t.tick += dt;
      if (t.tick >= 0.9) { t.tick = 0; hurtMap(q, 3); }
      if (t.t >= 3.4 || q.ghost) { q.grabbed = -1; t.st = 'retract'; t.t = 0; }
    }
    else if (t.st === 'retract') { if (t.t >= 0.4) remove(); }
  }
}
function hostChop(idx: number, id: number) {
  const t = S.tents.find((x: any) => x.id === id), p = S.players[idx]; if (!t || !p || t.st === 'tele' || t.st === 'retract') return;
  const tip = tentTip(t); if (dist(p.x, p.y - 8, tip.x, tip.y) > 46 && dist(p.x, p.y, t.ax, t.ay) > 40) return;
  t.hp--; t.flash = 0.15; fx({ k: 'sfx', n: 'hit' }); fx({ k: 'straw', x: tip.x, y: tip.y + 6, n: 7 });
  if (t.hp <= 0) { fx({ k: 'tentdie', x: tip.x, y: tip.y + 8 }); for (const q of S.players) if (q.grabbed === t.id) q.grabbed = -1; S.tents = S.tents.filter((x: any) => x !== t); fx({ k: 'dust', x: t.ax, y: t.ay, n: 6 }); }
}

// ====================== КОМАНДЫ СЮЖЕТА ======================
function doCmd(c: string, idx: number) {
  const [k, ...r] = c.split(':'), arg = r.join(':');
  switch (k) {
    case 'flag': S.flags[arg] = 1; break;
    case 'inc': S.flags[arg] = (S.flags[arg] || 0) + 1; break;
    case 'toast': fx({ k: 'toast', s: arg }); break;
    case 'card': S.flags['card_' + arg] = 1; fx({ k: 'sfx', n: 'pick' }); break;
    case 'rest': {
      for (const p of S.players) { if (p.ghost) { p.ghost = false; p.hp = Math.round(p.maxhp * 0.6); } else p.hp = p.maxhp; p.shield = 0; }
      fx({ k: 'sfx', n: 'heal' }); fx({ k: 'toast', s: 'Силы восстановлены. Прогресс сохранён.' }); saveCP(); break;
    }
    case 'fight': {
      const sc: any = SCENARIOS[arg]; if (!sc) break;
      const mid: Record<string, string> = { chief: 'forest:chief', digger: 'grave:digger', colossus: 'cellar:boss' };
      S.busy = {}; startBattle({ ...sc, mobIds: [mid[arg]] }); break;
    }
    case 'ending': S.ending = 1; S.mode = 'end'; saveCP(); break;
  }
  void idx;
}

// ====================== ДИАЛОГИ ======================
function hostGrantDialog(idx: number, id: string) {
  S.busy[id] = idx;
  if (idx === 0) beginDialog(id); else hostSend({ t: 'grant', id });
}
function hostInteract(idx: number, id: string) {
  if (S.mode !== 'map' || S.trans) return;
  const lines = dialogFor(id, S.flags) || objDialog(id, S.flags); if (!lines) return;
  const m = getMap(S.map), isNpc = m.npcs.some((n) => n.id === id);
  if (isNpc) {
    if (S.busy[id] !== undefined && S.busy[id] !== idx) { fx({ k: 'bubble', id, s: pick(['Минутку, я разговариваю.', 'Я сейчас занят разговором.', 'Не перебивай — у меня беседа.']) }); return; }
    S.busy[id] = idx;
  }
  if (idx === 0) beginDialog(id); else hostSend({ t: 'grant', id });
}
function beginDialog(id: string) {
  const lines = dialogFor(id, S.flags) || objDialog(id, S.flags); if (!lines || L.dlg) return;
  L.dlg = { id, lines, i: -1, sel: 0, deferred: [] }; L.path = []; L.marker = null; L.pending = null;
  dlgGo(0);
}
function dlgGo(i: number) {
  const d = L.dlg; if (!d) return;
  if (i < 0 || i >= d.lines.length) { endDialog(); return; }
  d.i = i; d.sel = 0; const line = d.lines[i];
  if (line.d && line.d.length) runCmds(line.d);
}
function runCmds(cs: string[]) {
  const now: string[] = [];
  for (const c of cs) { if (c.startsWith('fight:') || c === 'ending') L.dlg.deferred.push(c); else now.push(c); }
  if (!now.length) return;
  if (L.role === 'host') now.forEach((c) => doCmd(c, L.me)); else guestSend({ t: 'act', a: { a: 'cmds', c: now } });
}
function endDialog() {
  const d = L.dlg; if (!d) return; L.dlg = null;
  if (L.role === 'host') { delete S.busy[d.id]; const mb = S.mobs.find((m: any) => m.dlg === d.id); void mb; d.deferred.forEach((c: string) => doCmd(c, L.me)); }
  else { guestSend({ t: 'act', a: { a: 'dlgEnd', id: d.id } }); if (d.deferred.length) guestSend({ t: 'act', a: { a: 'cmds', c: d.deferred } }); }
}
const findIdx = (id: string) => (L.dlg ? L.dlg.lines.findIndex((l: any) => l.id === id) : -1);
export function dialogAdvance() {
  const d = L.dlg; if (!d) return; const line = d.lines[d.i]; if (!line || (line.o && line.o.length)) return;
  sfx('click');
  if (line.g) { if (line.g === 'end') { endDialog(); return; } const j = findIdx(line.g); dlgGo(j); return; }
  dlgGo(d.i + 1);
}
export function dialogChoose(k: number) {
  const d = L.dlg; if (!d) return; const line = d.lines[d.i]; if (!line || !line.o) return; const o = line.o[k]; if (!o) return;
  sfx('ui'); if (o[2]) runCmds(o[2]);
  if (o[1]) { dlgGo(o[1] === 'end' ? -1 : findIdx(o[1])); return; }
  dlgGo(d.i + 1);
}
export function overChoice(c: 'load' | 'menu') {
  if (c === 'menu') { cbExit(); return; }
  if (L.role !== 'host') return;
  const sv = readSave(); S.over = false; S.mode = 'map'; S.bat = null;
  S.players.forEach((p: any) => { p.ghost = false; p.hp = p.maxhp; p.shield = 0; });
  if (sv) { S.flags = sv.flags; S.dead = sv.dead; enterMap(sv.map, sv.spawn); } else enterMap('lobby', 'start');
  fx({ k: 'fade', to: 0 }); L.fade = 1;
}
const textFor = (t: string | string[], who: string, owner: number) => {
  if (typeof t === 'string') return t;
  const idx = who === 'capri' ? 1 : who === 'norris' ? 0 : who === 'me' ? owner : who === 'pal' ? 1 - owner : 0; return t[idx] ?? t[0];
};
function dlgView() {
  const d = L.dlg; if (!d) return null; const line = d.lines[d.i]; if (!line) return null;
  let w = line.w; if (w === 'me') w = L.me ? 'capri' : 'norris'; if (w === 'pal') w = L.me ? 'norris' : 'capri';
  return { w, name: SPEAKERS[w] ?? '', text: textFor(line.t, w, L.me), opts: (line.o || []).map((o: any) => textFor(o[0], 'me', L.me)), key: d.id + ':' + d.i, sys: w === 'sys', sel: d.sel };
}

// ====================== СЕТЬ ======================
function hostSend(m: any) { hostNet?.send(m); }
function guestSend(m: any) { guestNet?.send(m); }
function sendAct(a: any) { if (L.role === 'host') hostAct(0, a); else guestSend({ t: 'act', a }); }
function buildSnap() {
  return {
    t: 'snap', map: S.map, mode: S.mode, clock: S.clock, flags: S.flags, busy: S.busy, over: S.over, ending: S.ending, trans: S.trans, bat: S.bat,
    players: S.players.map((p: any) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, dir: p.dir, moving: p.moving, roll: p.roll, rx: p.rx, hp: p.hp, maxhp: p.maxhp, ghost: p.ghost, grabbed: p.grabbed, tp: p.tp, shield: p.shield, bot: p.bot })),
    mobs: S.mobs.map((m: any) => ({ id: m.id, kind: m.kind, x: Math.round(m.x), y: Math.round(m.y), dir: m.dir, st: m.st, alert: m.alert > 0 ? 1 : 0, moving: m.moving, grp: m.grp, boss: m.boss, near: m.near, ph: m.ph })),
    tents: S.tents,
    ev: L.outbox.splice(0),
  };
}
function applySnap(d: any) {
  if (d.map !== S.map || L.mapId !== d.map) { S.map = d.map; }
  S.mode = d.mode; S.clock = d.clock; S.flags = d.flags; S.busy = d.busy; S.over = d.over; S.ending = d.ending; S.trans = d.trans; S.bat = d.bat; S.tents = d.tents;
  const old: Record<string, any> = {}; for (const m of S.mobs) old[m.id] = m;
  S.mobs = d.mobs.map((m: any) => { const o = old[m.id]; return { ...m, ft: o ? o.ft + (m.moving ? 0.1 : 0) : 0, hx: 0, hy: 0 }; });
  d.players.forEach((q: any, i: number) => {
    const p = S.players[i];
    p.hp = q.hp; p.maxhp = q.maxhp; p.ghost = q.ghost; p.grabbed = q.grabbed; p.shield = q.shield; p.bot = q.bot;
    if (i !== L.me) { p.x = q.x; p.y = q.y; p.dir = q.dir; p.moving = q.moving; p.roll = q.roll; p.rx = q.rx; }
    else { if (q.tp !== L.lastTp) { p.x = q.x; p.y = q.y; p.px = p.x; p.py = p.y; L.lastTp = q.tp; p.roll = 0; } if (q.grabbed >= 0) { p.x = q.x; p.y = q.y; } }
    if (q.tp !== p.tp && i !== L.me) { p.px = q.x; p.py = q.y; }
    p.tp = q.tp;
  });
  for (const e of d.ev) FXH[e.k]?.(e);
}
function guestOnMsg(d: any) {
  if (d.t === 'snap') { applySnap(d); L.lastSnapAt = performance.now(); }
  else if (d.t === 'grant') beginDialog(d.id);
}
function hostOnMsg(d: any) {
  if (d.t === 'in') {
    const p = S.players[1], q = d.p; if (p.grabbed >= 0) { p.roll = q.roll; return; }
    p.x = q.x; p.y = q.y; p.dir = q.dir; p.moving = q.moving; p.roll = q.roll; p.rx = q.rx; p.ghost = p.ghost;
  } else if (d.t === 'act') hostAct(1, d.a);
}
function hostAct(idx: number, a: any) {
  switch (a.a) {
    case 'interact': hostInteract(idx, a.id); break;
    case 'cmds': for (const c of a.c) doCmd(c, idx); break;
    case 'dlgEnd': delete S.busy[a.id]; break;
    case 'exit': {
      // Не переносим партнёра, пока кто-то (хост или гость) в диалоге — иначе диалог повиснет на старой карте.
      if (Object.keys(S.busy).length) break;
      const m = getMap(S.map), ex = m.exits.find((e) => e.to === a.to && e.spawn === a.spawn); if (ex && (!ex.need || !ex.need(S.flags)) && (!ex.when || ex.when(S.flags))) hostExit(a.to, a.spawn); break;
    }
    case 'chop': hostChop(idx, a.id); break;
    case 'card': battleAct(idx, a); break;
  }
}
async function hostExit(to: string, spawn: string) {
  if (S.trans || S.mode !== 'map') return; S.trans = true; const sid = sessionId;
  fx({ k: 'fade', to: 1 }); await sleep(0.5); if (sid !== sessionId) return;
  enterMap(to, spawn); fx({ k: 'fade', to: 0 });
}

// ====================== ВВОД ======================
function toCanvas(e: PointerEvent): [number, number] { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) * VW) / r.width, ((e.clientY - r.top) * VH) / r.height]; }
function onKey(e: KeyboardEvent) {
  if (!running || L.role === 'off') return; initAudio();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (!e.repeat) L.keys[e.code] = true;
  if (L.dlg) {
    if (e.repeat && !['ArrowUp', 'ArrowDown'].includes(e.code)) return;
    const line = L.dlg.lines[L.dlg.i];
    if (L.dlgTyping) { if (['KeyE', 'Enter', 'Space'].includes(e.code)) L.dlgSkip = true; return; }
    if (['KeyE', 'Enter', 'Space'].includes(e.code)) { if (line.o && line.o.length) dialogChoose(L.dlg.sel); else dialogAdvance(); }
    else if (e.code.startsWith('Digit')) dialogChoose(+e.code.slice(5) - 1);
    else if (e.code === 'ArrowUp' || e.code === 'KeyW') L.dlg.sel = (L.dlg.sel - 1 + (line.o?.length || 1)) % (line.o?.length || 1);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') L.dlg.sel = (L.dlg.sel + 1) % (line.o?.length || 1);
    return;
  }
  if (e.repeat) return;
  if (L.pause) { if (e.code === 'Escape') L.pause = false; return; }
  if (e.code === 'Escape') { if (S.mode === 'map' && !S.trans) L.pause = true; return; }
  if (S.mode !== 'map') return;
  if (e.code === 'KeyE') tryInteract();
  if (e.code === 'KeyC') tryRoll();
  if (e.code === 'Space') tryChop();
}
function onKeyUp(e: KeyboardEvent) { L.keys[e.code] = false; }
function onPtrDown(e: PointerEvent) {
  initAudio(); if (L.role === 'off') return; const [x, y] = toCanvas(e);
  if (S.mode === 'battle') { battlePointer('down', x, y); return; }
  if (S.mode !== 'map' || L.dlg || L.fade > 0.6) return;
  const p = S.players[L.me]; if (p.grabbed >= 0) { tryChop(); return; }
  const wx = x + L.cam.x, wy = y + L.cam.y;
  // щупальце?
  for (const t of S.tents) { if (t.st === 'tele') continue; const tip = tentTip(t); if (dist(wx, wy, tip.x, tip.y) < 20 && dist(p.px, p.py - 8, tip.x, tip.y) < 56) { tryChop(t.id); return; } }
  L.marker = { x: wx, y: wy, t: 0 };
  // интерактивный объект?
  const cands = interactables();
  let best: any = null, bd = 1e9;
  for (const c of cands) { const inRect = c.rect && wx >= c.rect[0] && wx <= c.rect[2] && wy >= c.rect[1] && wy <= c.rect[3]; const d = dist(wx, wy, c.x, c.y); if ((inRect || d < 14) && d < bd) { bd = d; best = c; } }
  if (best) { L.pending = best; const [tx, ty] = freeTileNear(Math.floor(best.x / 16), Math.floor((best.y + 8) / 16), p); goTo(tx, ty); return; }
  L.pending = null;
  let tx = Math.floor(wx / 16), ty = Math.floor(wy / 16); const m: WMap = L.m;
  if (tileSolid(m, tx, ty, S.flags)) { [tx, ty] = freeTileNear(tx, ty, p); }
  goTo(tx, ty);
}
function onPtrMove(e: PointerEvent) { if (S.mode === 'battle' && L.role !== 'off') { const [x, y] = toCanvas(e); battlePointer('move', x, y); } }
function onPtrUp(e: PointerEvent) { if (S.mode === 'battle' && L.role !== 'off') { const [x, y] = toCanvas(e); battlePointer('up', x, y); } }
function freeTileNear(tx: number, ty: number, p: any): [number, number] {
  const m: WMap = L.m; let best: [number, number] = [tx, ty], bd = 1e9;
  for (let r = 0; r <= 3; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) { const x = tx + dx, y = ty + dy; if (!tileSolid(m, x, y, S.flags)) { const d = dist(x * 16 + 8, y * 16 + 8, p.x, p.y) + r * 30; if (d < bd) { bd = d; best = [x, y]; } } }
  return best;
}
function goTo(tx: number, ty: number) {
  const p = S.players[L.me], m: WMap = L.m; if (p.ghost) { L.path = [{ x: tx, y: ty, fly: 1 }]; return; }
  let sx = Math.floor(p.x / 16), sy = Math.floor(p.y / 16);
  if (tileSolid(m, sx, sy, S.flags)) { [sx, sy] = freeNear(m, sx, sy); }
  if (sx === tx && sy === ty) { L.path = [{ x: tx, y: ty }]; return; }
  const path = astar(m, S.flags, sx, sy, tx, ty); L.path = path || [];
}
function interactables(): any[] {
  const m: WMap = L.m, F = S.flags, out: any[] = [];
  for (const n of m.npcs) { if (n.when && !n.when(F)) continue; out.push({ id: n.id, x: n.x, y: n.y - 8, ir: 30, label: n.label, rect: [n.x - 8, n.y - 22, n.x + 8, n.y] }); }
  for (const o of m.objs) { if (!o.act) continue; if (o.when && !o.when(F)) continue; out.push({ id: o.act, x: o.x, y: o.y - 6, ir: o.ir || 26, label: o.label || 'Осмотреть', rect: o.img.width > 2 ? [o.x - o.img.width / 2, o.y - o.img.height, o.x + o.img.width / 2, o.y] : null }); }
  return out;
}
function nearestInteract(): any {
  const p = S.players[L.me]; let best: any = null, bd = 1e9;
  for (const c of interactables()) { const d = dist(p.x, p.y - 6, c.x, c.y); if (d < c.ir && d < bd) { bd = d; best = c; } }
  return best;
}
function tryInteract() {
  if (L.dlg || S.mode !== 'map' || S.trans) return; const c = nearestInteract(); if (!c) return;
  L.path = []; L.marker = null; L.pending = null;
  const p = S.players[L.me]; p.dir = dirFrom(c.x - p.x, c.y - p.y);
  if (L.role === 'host') hostInteract(0, c.id); else guestSend({ t: 'act', a: { a: 'interact', id: c.id } });
}
function tryRoll() {
  const p = S.players[L.me]; if (p.roll > 0 || L.rollCd > 0 || p.grabbed >= 0 || L.dlg || p.ghost) return;
  let ix = (L.keys.KeyD || L.keys.ArrowRight ? 1 : 0) - (L.keys.KeyA || L.keys.ArrowLeft ? 1 : 0), iy = (L.keys.KeyS || L.keys.ArrowDown ? 1 : 0) - (L.keys.KeyW || L.keys.ArrowUp ? 1 : 0);
  if (!ix && !iy) { if (L.path.length) { const n = L.path[0]; ix = n.x * 16 + 8 - p.x; iy = n.y * 16 + 14 - p.y; } else { const v = DIRV[p.dir]; ix = v[0]; iy = v[1]; } }
  const l = Math.hypot(ix, iy) || 1; p.rx = ix / l; p.ry = iy / l; p.roll = 0.4; L.rollCd = 0.75; p.dir = dirFrom(ix, iy); L.path = []; L.pending = null; L.marker = null; sfx('roll'); dust(p.x, p.y, 6, true);
}
function tryChop(forceId?: number) {
  if (L.swingCd > 0) return; const p = S.players[L.me]; L.swingCd = 0.28; sfx('swing');
  let tid = forceId ?? -1, bd = 1e9;
  if (tid < 0) for (const t of S.tents) { if (t.st === 'tele') continue; const tip = tentTip(t), d = Math.min(dist(p.px, p.py - 8, tip.x, tip.y), dist(p.px, p.py, t.ax, t.ay) + 6); if (d < 44 && d < bd) { bd = d; tid = t.id; } }
  const v = DIRV[p.dir]; emit(5, () => ({ x: p.px + v[0] * 10, y: p.py - 8 + v[1] * 6, z: 4, vx: v[0] * 60 + rr(-20, 20), vy: v[1] * 40 + rr(-10, 10), vz: rr(0, 20), gz: -60, life: 0.18, c: '#fff', s: 1 }));
  if (tid >= 0) sendAct({ a: 'chop', id: tid });
}

// ====================== ЛОКАЛЬНЫЙ ТИК ======================
function collides(m: WMap, x: number, y: number): boolean {
  for (const [dx, dy] of [[-4, -3], [4, -3], [-4, 0], [4, 0]]) if (tileSolid(m, Math.floor((x + dx) / 16), Math.floor((y + dy) / 16), S.flags)) return true;
  return false;
}
function tryMove(p: any, dx: number, dy: number, m: WMap, free = false) {
  if (free) { p.x = clamp(p.x + dx, 8, m.w * 16 - 8); p.y = clamp(p.y + dy, 10, m.h * 16 - 2); return; }
  if (dx && !collides(m, p.x + dx, p.y)) p.x += dx; if (dy && !collides(m, p.x, p.y + dy)) p.y += dy;
}
function stepPlayer(p: any, dt: number, ix: number, iy: number, m: WMap) {
  p.moving = false; if (p.hurt > 0) { /* визуально */ }
  const ghost = p.ghost;
  if (p.roll > 0) { p.roll = Math.max(0, p.roll - dt); const sp = 128; tryMove(p, p.rx * sp * dt, p.ry * sp * dt, m, ghost); p.moving = true; p.ft += dt * 14; if (Math.random() < dt * 24) dust(p.x, p.y, 2, true); return; }
  if (ix || iy) {
    const l = Math.hypot(ix, iy); ix /= l; iy /= l; const sp = ghost ? 72 : 66;
    tryMove(p, ix * sp * dt, iy * sp * dt, m, ghost); p.dir = dirFrom(ix, iy); p.moving = true; p.vx = ix * sp;
  } else if (p === S.players[L.me] && L.path.length) {
    const n = L.path[0], tx = n.fly ? n.x * 16 + 8 : n.x * 16 + 8, ty = n.x !== undefined && n.fly ? n.y * 16 + 8 : n.y * 16 + 14, dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy), sp = ghost ? 72 : 66, s = sp * dt;
    if (d <= s) { tryMove(p, dx, dy, m, ghost); L.path.shift(); } else { const ox = p.x, oy = p.y; tryMove(p, (dx / d) * s, (dy / d) * s, m, ghost); if (Math.abs(p.x - ox) + Math.abs(p.y - oy) < 0.01) L.path.shift(); }
    p.dir = dirFrom(dx, dy); p.moving = true; p.vx = (dx / (d || 1)) * sp;
  } else p.vx = 0;
  if (p.moving) { const f0 = Math.floor(p.ft); p.ft += dt * 7; if (Math.floor(p.ft) !== f0 && Math.floor(p.ft) % 2 === 0 && !ghost) { if (p === S.players[L.me]) sfx('step'); dust(p.x, p.y, 1); } }
}
function botStep(dt: number, m: WMap) {
  const b = S.players[1], t = S.players[0];
  b.moving = false; b.vx = 0; if (b.roll > 0) b.roll = 0;
  if (S.mode !== 'map' || S.trans || b.grabbed >= 0) return;
  const d = dist(b.x, b.y, t.x, t.y);
  if (b.ghost) { if (d > 26) { const dx = t.x - b.x, dy = t.y - b.y; tryMove(b, (dx / d) * 64 * dt, (dy / d) * 64 * dt, m, true); b.dir = dirFrom(dx, dy); b.moving = true; b.ft += dt * 7; } return; }
  L.botRe = (L.botRe || 0) - dt;
  if (d > 36 && (L.botRe <= 0 || !L.botPath?.length)) { L.botRe = 0.5; const p = astar(m, S.flags, Math.floor(b.x / 16), Math.floor(b.y / 16), Math.floor(t.x / 16), Math.floor(t.y / 16)); L.botPath = p ? p.slice(0, -1) : []; }
  if (d <= 30) { L.botPath = []; return; }
  if (L.botPath && L.botPath.length) {
    const n = L.botPath[0], tx = n.x * 16 + 8, ty = n.y * 16 + 14, dx = tx - b.x, dy = ty - b.y, dd = Math.hypot(dx, dy), s = (d > 90 ? 82 : 60) * dt;
    if (dd <= s) { b.x = tx; b.y = ty; L.botPath.shift(); } else { b.x += (dx / dd) * s; b.y += (dy / dd) * s; }
    b.dir = dirFrom(dx, dy); b.moving = true; b.vx = (dx / (dd || 1)) * 60; b.ft += dt * 7;
  }
}
function localTick(dt: number) {
  const m: WMap = L.m; if (!m) return;
  if (L.rollCd > 0) L.rollCd -= dt; if (L.swingCd > 0) L.swingCd -= dt;
  const me = S.players[L.me], other = S.players[1 - L.me];
  const canMove = S.mode === 'map' && !L.dlg && !S.trans && L.fade < 0.7 && me.grabbed < 0;
  if (canMove) {
    const ix = (L.keys.KeyD || L.keys.ArrowRight ? 1 : 0) - (L.keys.KeyA || L.keys.ArrowLeft ? 1 : 0), iy = (L.keys.KeyS || L.keys.ArrowDown ? 1 : 0) - (L.keys.KeyW || L.keys.ArrowUp ? 1 : 0);
    if (ix || iy) { L.path = []; L.marker = null; L.pending = null; }
    stepPlayer(me, dt, ix, iy, m);
    if (me.ghost) { const d = dist(me.x, me.y, other.x, other.y); if (d > 120 && !other.ghost) { me.x += ((other.x - me.x) / d) * 30 * dt; me.y += ((other.y - me.y) / d) * 30 * dt; } }
    if (L.marker && !L.path.length && !me.moving && L.marker.t > 0.3) L.marker = null;
    if (L.pending && !L.path.length && !me.moving) { const c = L.pending; L.pending = null; if (dist(me.x, me.y - 6, c.x, c.y) < c.ir + 10) { me.dir = dirFrom(c.x - me.x, c.y - me.y); if (L.role === 'host') hostInteract(0, c.id); else guestSend({ t: 'act', a: { a: 'interact', id: c.id } }); L.marker = null; } }
  } else { me.moving = false; if (me.grabbed >= 0) { L.path = []; me.ft += dt * 3; } }
  me.px = me.x; me.py = me.y;
  // партнёр
  if (L.role === 'host') {
    if (S.players[1].bot) botStep(dt, m); else if (S.players[1].moving) S.players[1].ft += dt * 7;
  } else { if (other.moving) other.ft += dt * (other.roll > 0 ? 14 : 7); }
  if (other.bot || L.role === 'guest' || S.guest) { const d = dist(other.px, other.py, other.x, other.y); if (d > 70) { other.px = other.x; other.py = other.y; } else { const k = Math.min(1, dt * (L.role === 'host' && other.bot ? 30 : 14)); other.px += (other.x - other.px) * k; other.py += (other.y - other.py) * k; } }
  else { other.px = other.x; other.py = other.y; }
  // галстуки
  for (const p of S.players) { const tgt = clamp(-(p.vx || 0) * 0.04, -1.8, 1.8) + (p.moving && (p.dir === 0 || p.dir === 1) ? Math.sin(p.ft * 3.2) * 0.55 : 0); p.tieV += ((tgt - p.tie) * 110 - p.tieV * 7) * dt; p.tie = clamp(p.tie + p.tieV * dt, -2.6, 2.6); if (!p.moving) p.vx = 0; }
  // выходы
  if (canMove && !me.ghost) {
    L.exitCd = (L.exitCd || 0) - dt; const tx = Math.floor(me.x / 16), ty = Math.floor(me.y / 16);
    if (L.exitCd <= 0) for (const ex of m.exits) {
      if (ex.when && !ex.when(S.flags)) continue;
      if (tx >= ex.x && tx < ex.x + ex.w && ty >= ex.y && ty < ex.y + ex.h) {
        const msg = ex.need ? ex.need(S.flags) : null;
        if (msg) { L.exitCd = 2.5; fx0('toast', msg); L.path = []; const [ntx, nty] = freeNear(m, Math.floor(clamp(tx + (ex.y === 0 ? 0 : 0), 1, m.w - 2)), Math.floor(ty + (ty < m.h / 2 ? 2 : -2))); me.x = ntx * 16 + 8; me.y = nty * 16 + 14; }
        else { L.exitCd = 1.5; L.path = []; if (L.role === 'host') hostExit(ex.to, ex.spawn); else guestSend({ t: 'act', a: { a: 'exit', to: ex.to, spawn: ex.spawn } }); }
        break;
      }
    }
  }
  // камера
  const vw = VW, vh = VH, mw = m.w * 16, mh = m.h * 16;
  let cx = me.px - vw / 2, cy = me.py - 8 - vh / 2;
  cx = mw <= vw ? (mw - vw) / 2 : clamp(cx, 0, mw - vw); cy = mh <= vh ? (mh - vh) / 2 : clamp(cy, 0, mh - vh);
  const k = L.camSnap ? 1 : Math.min(1, dt * 8); L.cam.x += (cx - L.cam.x) * k; L.cam.y += (cy - L.cam.y) * k; L.camSnap = false;
  // подсказка
  if (canMove) { const c = nearestInteract(); L.hint = c ? '[E] ' + c.label : ''; } else L.hint = '';
  if (L.dlg || S.mode !== 'map') L.hint = '';
}
const fx0 = (k: string, s: string) => FXH[k]?.({ k, s });
FXH.banner = (e) => { L.banner = { s: e.s, t: 3.6, id: (L.banner?.id || 0) + 1 }; };
void CARDS;

// ====================== ХОСТ ТИК ======================
function hostTick(dt: number) {
  if (S.mode === 'map' || S.mode === 'battle') S.clock += dt;
  if (S.mode === 'map' && !S.trans) { hostUpdateMobs(dt); hostUpdateTents(dt); }
  else if (S.mode === 'battle') hostBattleTick(dt);
  // тики по сетке (30 раз/с — плавно, без лишних ререндеров React)
  snapT -= dt;
  if (S.guest && snapT <= 0) { snapT = 1 / 30; hostSend(buildSnap()); } else if (!S.guest) L.outbox.length = 0;
}
function guestTick(dt: number) {
  inT -= dt;
  if (inT <= 0) { inT = 1 / 30; const p = S.players[L.me]; guestSend({ t: 'in', p: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, dir: p.dir, moving: p.moving, roll: p.roll, rx: p.rx } }); }
}

// ====================== UI ======================
let lastSig = '';
function syncUI() {
  const b = S.bat, me = L.me;
  const snap = {
    screen: 'game', mode: S.mode, me, role: L.role, hp: S.players.map((p: any) => Math.round(p.hp)), max: S.players.map((p: any) => p.maxhp), ghost: S.players.map((p: any) => p.ghost),
    names: S.players.map((p: any) => p.name), clock: Math.floor(S.clock), hint: L.hint, dlg: dlgView(), toast: L.toast ? { s: L.toast.s, id: L.toast.id } : null, banner: L.banner ? { s: L.banner.s, id: L.banner.id } : null,
    over: S.mode === 'over', ending: S.ending, endKeep: !!S.flags.endKeep, partner: S.guest, bot: S.players[1].bot, deck: b ? (b.hands[me] || []).filter(Boolean).length : 5, inBattle: !!b, netMsg: L.netMsg,
    map: getMap(S.map).name, loaded: L.mapId === S.map, stage: STAGE(S.flags), pause: !!L.pause,
  };
  const sig = JSON.stringify(snap); if (sig === lastSig) return; lastSig = sig; setUI(snap);
}

// ====================== КАДР ======================
function frame(now: number) {
  if (!running) return;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  raf = requestAnimationFrame(frame);
  if (L.role === 'off' || (L.role === 'guest' && !L.lastSnapAt)) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, VW, VH); if (L.role === 'guest') syncUI(); return; }
  try {
    if (L.pause) {
      if (L.m) { if (S.bat && S.mode === 'battle') drawBattle(ctx); else drawWorld(ctx); }
      syncUI();
      return;
    }
    L.t += dt; tickWaits(dt);
    if (L.role === 'host') hostTick(dt); else if (L.role === 'guest') { if (S.mode === 'map' || S.mode === 'battle') { /* часы приходят в снапшотах */ } guestTick(dt); }
    if (L.mapId !== S.map && S.map) { loadLocalMap(S.map); L.camSnap = true; if (L.role === 'guest') { L.fade = 1; L.fadeTo = 0; const m = getMap(S.map); L.banner = { s: m.title, t: 3.6, id: (L.banner?.id || 0) + 1 }; } }
    if (L.m) {
      // плавный fade
      if (L.fade < L.fadeTo) L.fade = Math.min(L.fadeTo, L.fade + dt * 3); else if (L.fade > L.fadeTo) L.fade = Math.max(L.fadeTo, L.fade - dt * 2.4);
      if (S.mode !== 'battle' || !S.bat) { localTick(dt); } else { L.hint = ''; const me = S.players[L.me]; me.px = me.x; me.py = me.y; }
      if (S.mode === 'battle' && L.dlg) { L.dlg = null; }
      battleClientTick(dt); updateWorldFx(dt);
      if (L.banner) { L.banner.t -= dt; if (L.banner.t <= 0) L.banner = null; }
      if (S.bat && S.mode === 'battle') drawBattle(ctx); else drawWorld(ctx);
    }
    syncUI();
  } catch (err) { console.error(err); }
}
void VH; void curMap; void rr;
