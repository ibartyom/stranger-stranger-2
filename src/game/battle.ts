import { S, L, FXH, fx, H } from './state';
import { VW, VH, C, clamp, lerp, rr, ri, pick, rng, easeOut, easeIn, easeIO } from './util';
import { spr, Cv, scaled } from './art';
import { agentBattleImg, enemyBattleImg, whiteOf, colorOf } from './sprites';
import { cardIcon, intentIcon } from './portraits';
import { CARDS, ENEMIES, STAGE, Scn, EAct } from './story';
import { drawText, disc, pixRing } from './render';
import { sfx } from './audio';
import { ghostify } from './art';

// ====================== МИНИ-ТВИНЫ / ОЖИДАНИЯ ======================
const sleeps: { t: number; res: () => void }[] = [];
const tws: { o: any; from: any; to: any; t: number; dur: number; ez: (t: number) => number; res: () => void }[] = [];
export const sleep = (s: number) => new Promise<void>((res) => sleeps.push({ t: s, res }));
export function tw(o: any, to: any, dur: number, ez: (t: number) => number = easeIO): Promise<void> {
  return new Promise((res) => { const from: any = {}; for (const k in to) from[k] = o[k] ?? 0; tws.push({ o, from, to, t: 0, dur, ez, res }); });
}
export function tickWaits(dt: number) {
  for (let i = sleeps.length - 1; i >= 0; i--) { sleeps[i].t -= dt; if (sleeps[i].t <= 0) { const r = sleeps[i].res; sleeps.splice(i, 1); r(); } }
  for (let i = tws.length - 1; i >= 0; i--) { const w = tws[i]; w.t += dt; const u = clamp(w.t / w.dur, 0, 1), e = w.ez(u); for (const k in w.to) w.o[k] = lerp(w.from[k], w.to[k], e); if (u >= 1) { tws.splice(i, 1); w.res(); } }
}
const lin = (t: number) => t;

// ====================== ЛОКАЛЬНОЕ ВИЗУАЛЬНОЕ СОСТОЯНИЕ ======================
export const BV: any = { act: {}, floats: [], parts: [], proj: [], rings: [], slashes: [], t: 0, drag: null, hover: -1, uid: -1, aim: null, tracer: null, mflash: 0, known: 0, gen: 0, msg: '', bgKey: '', cardAnim: [], banner: null, hint: null };
const PP = [[96, 136], [62, 160]];
const NPOS: number[][][] = [[[290, 152]], [[262, 132], [306, 160]], [[236, 128], [288, 146], [244, 166]], [[232, 126], [286, 144], [338, 128], [250, 166]]];
const BPOS = [[296, 154], [232, 166], [238, 128], [340, 128]];
const EXTRA = [[338, 128], [222, 148], [250, 170]];
const B = () => S.bat;
const act = (id: string) => BV.act[id] || (BV.act[id] = { ox: 0, oy: 0, flash: 0, pose: 'idle', lean: 0, hop: 0, alpha: 1, sx: 1, sy: 1, dead: 0, step: 0, glow: 0 });
export function home(id: string): { x: number; y: number } {
  if (id[0] === 'p') { const p = PP[+id[1]]; return { x: p[0], y: p[1] }; }
  const i = +id.slice(1), b = B(); const tbl = b.boss ? BPOS : NPOS[Math.min(b.n0, 4) - 1] || NPOS[3];
  const q = tbl[i] || EXTRA[(i - tbl.length) % EXTRA.length]; return { x: q[0], y: q[1] };
}
function eimg(i: number, frame = 0): Cv { const e = B().en[i]; return enemyBattleImg(ENEMIES[e.kind].spr, e.kind === 'colossus' ? B().en[i].ph || 0 : frame); }
function size(id: string): { w: number; h: number } { if (id[0] === 'p') return { w: 54, h: 66 }; const im = eimg(+id.slice(1)); return { w: im.width, h: im.height }; }

// ====================== ХОСТ: ЛОГИКА БОЯ ======================
const rollD = (d: [number, number]) => ri(d[0], d[1]);
const alive = (i: number) => !S.players[i].ghost;
const livePl = () => [0, 1].filter(alive);
const liveEn = () => B().en.map((e: any, i: number) => (e.dead ? -1 : i)).filter((i: number) => i >= 0);
let uidc = 1;

export function startBattle(scn: any) {
  const en = scn.enemies.map((k: string, i: number) => mkEnemy(k, i));
  S.bat = { uid: uidc++ + Math.floor(Math.random() * 1e6), scn: scn.id || '', arena: scn.arena || 'field', boss: !!scn.boss, round: 1, phase: 'intro', n0: en.length, en, pl: [{ acted: false, buff: 0, used: -1 }, { acted: false, buff: 0, used: -1 }], hands: [[], []], cds: [{}, {}], smoke: 0, mobIds: scn.mobIds || [], onWin: scn.onWin || [], busy: false, msg: '' };
  S.mode = 'battle'; S.busy = {}; S.tents = []; S.players.forEach((p: any) => { p.grabbed = -1; p.roll = 0; });
  for (const i of [0, 1]) { dealHand(i, true); S.bat.pl[i].acted = false; }
  pickIntents();
  (async () => { await sleep(1.6); if (!S.bat) return; S.bat.phase = 'players'; S.bat.t0 = L.t; botSchedule(); })();
}
function mkEnemy(k: string, i: number) {
  const d = ENEMIES[k], cds: any = {};
  for (const a of d.acts) if (a.ult || a.cd >= 3) cds[a.id] = Math.max(1, Math.ceil(a.cd / 2));
  return { id: i, kind: k, hp: d.hp, max: d.hp, cds, intent: null, shield: 0, buff: 0, dead: false, ph: 0 };
}
function pool(pi: number): string[] {
  const F = S.flags, st = STAGE(F), out: string[] = [];
  const partnerGhost = S.players[1 - pi].ghost;
  for (const id in CARDS) {
    const c = CARDS[id]; if (id === 'punch' || id === 'shot') continue;
    if (c.own !== undefined && c.own !== pi) continue;
    if (id === 'reap') { if (!F.card_reap) continue; }
    else if (id === 'revive') { if (!partnerGhost) continue; }
    else if (st < c.min && !F['card_' + id]) continue;
    out.push(id);
  }
  return out;
}
function dealHand(pi: number, fresh: boolean) {
  const b = B(), h: string[] = fresh ? [pi ? 'shot' : 'punch', '', '', '', ''] : b.hands[pi];
  const pl = pool(pi);
  for (let s = 1; s < 5; s++) {
    if (h[s]) continue;
    const cand = pl.filter((id) => !h.includes(id)); if (!cand.length) { h[s] = ''; continue; }
    let tot = 0; for (const id of cand) tot += CARDS[id].w;
    let r = Math.random() * tot, ch = cand[0]; for (const id of cand) { r -= CARDS[id].w; if (r <= 0) { ch = id; break; } }
    h[s] = ch;
  }
  // страховка: призрак рядом — гарантируем реанимацию через пару раундов
  if (S.players[1 - pi].ghost && b.round >= 2 && !h.includes('revive')) { const s = 1 + ri(0, 3); h[s] = 'revive'; }
  b.hands[pi] = h;
}
function phaseOf(e: any) { if (e.kind !== 'colossus') return 0; const r = e.hp / e.max; return r > 0.66 ? 0 : r > 0.33 ? 1 : 2; }
function pickIntent(e: any) {
  const d = ENEMIES[e.kind], b = B(); const ph = phaseOf(e);
  const ok = (a: EAct) => (e.cds[a.id] || 0) <= 0 && (a.min || 0) <= ph && !(a.t === 'heal' && !b.en.some((x: any) => !x.dead && x.hp < x.max * 0.75)) && !(a.t === 'summon' && liveEn().length >= 4) && !(a.t === 'guard' && e.shield > 0) && !(a.t === 'buff' && e.buff >= 9);
  const av = d.acts.filter(ok); if (!av.length) { e.intent = { id: d.acts[0].id, tgt: 0 }; return; }
  const ult = av.find((a) => a.ult);
  let a: EAct;
  if (ult && Math.random() < 0.85) a = ult; else { let tot = 0; for (const x of av) tot += x.w; let r = Math.random() * tot; a = av[0]; for (const x of av) { r -= x.w; if (r <= 0) { a = x; break; } } }
  const lp = livePl(); let tgt = lp.length ? lp[Math.floor(Math.random() * lp.length)] : 0;
  if (lp.length === 2 && Math.random() < 0.35) tgt = S.players[0].hp < S.players[1].hp ? 0 : 1;
  e.intent = { id: a.id, tgt };
}
function pickIntents() { for (const e of B().en) if (!e.dead) pickIntent(e); }

export function battleAct(pi: number, a: any) {
  const b = B(); if (!b || S.mode !== 'battle') return;
  if (a.a === 'card') playCard(pi, a.slot, a.tgt);
}
function validTarget(card: any, tid: string, pi: number): boolean {
  const b = B(); const isE = tid[0] === 'e', idx = +tid.slice(1);
  if (isE) { if (!b.en[idx] || b.en[idx].dead) return false; return ['atk', 'aoe', 'multi', 'smoke'].includes(card.t); }
  if (!S.players[idx]) return false;
  const g = S.players[idx].ghost;
  if (card.t === 'revive') return g && idx !== pi;
  if (g) return false;
  if (card.t === 'heal' || card.t === 'shield' || card.t === 'rally') return true;
  if (card.t === 'buff') return idx === pi;
  return false;
}
export const cardTargetOk = validTarget;
async function playCard(pi: number, slot: number, tid: string) {
  const b = B(); if (!b || b.phase !== 'players' || b.busy || b.pl[pi].acted || S.players[pi].ghost) return;
  const id = b.hands[pi][slot]; const card = CARDS[id]; if (!card || (b.cds[pi][id] || 0) > 0) return;
  if (!validTarget(card, tid, pi)) return;
  b.busy = true; b.pl[pi].acted = true; b.pl[pi].used = slot;
  const aid = 'p' + pi, me = S.players[pi];
  let mult = 1; if (b.pl[pi].buff) { mult = 1 + b.pl[pi].buff; b.pl[pi].buff = 0; fx({ k: 'b_float', t: aid, s: 'x' + mult.toFixed(1), c: '#ffe066' }); }
  const dmg = (d: [number, number]) => { const crit = Math.random() < 0.1; let v = Math.round(rollD(d) * mult * (crit ? 1.5 : 1)); return { v, crit }; };
  const gun = ['shot', 'aim', 'burst'].includes(id);
  switch (card.t) {
    case 'atk': {
      const e = b.en[+tid.slice(1)];
      fx({ k: 'b_move', a: aid, kind: gun ? 'shot' : id === 'hook' ? 'hook' : 'melee', tg: tid, pi });
      await sleep(gun ? 0.66 : 0.44);
      const { v, crit } = dmg(card.d!); hitEnemy(e, v, crit, aid, gun ? 'shot' : 'punch');
      await sleep(0.55); break;
    }
    case 'aoe': {
      fx({ k: 'b_move', a: aid, kind: id === 'reap' ? 'reap' : 'sweep', tg: tid, pi });
      await sleep(id === 'reap' ? 0.8 : 0.55);
      for (const i of liveEn()) { const { v, crit } = dmg(card.d!); hitEnemy(b.en[i], v, crit, aid, 'slash'); }
      if (id === 'reap') { const h = 10; me.hp = Math.min(me.maxhp, me.hp + h); fx({ k: 'b_heal', t: aid, v: h }); }
      await sleep(0.7); break;
    }
    case 'multi': {
      fx({ k: 'b_move', a: aid, kind: 'burst', tg: tid, pi });
      await sleep(0.45);
      for (let n = 0; n < (card.hits || 3); n++) { const li = liveEn(); if (!li.length) break; const e = b.en[pick(li)]; const { v, crit } = dmg(card.d!); fx({ k: 'b_shot', a: aid, tg: 'e' + e.id }); hitEnemy(e, v, crit, aid, 'shot'); await sleep(0.2); }
      await sleep(0.5); break;
    }
    case 'heal': {
      const ti = +tid.slice(1), t = S.players[ti], v = rollD(card.v!);
      fx({ k: 'b_move', a: aid, kind: 'cast', tg: tid, pi }); await sleep(0.5);
      t.hp = Math.min(t.maxhp, t.hp + v); fx({ k: 'b_heal', t: tid, v }); await sleep(0.7); break;
    }
    case 'shield': {
      const ti = +tid.slice(1), v = rollD(card.v!);
      fx({ k: 'b_move', a: aid, kind: 'cast', tg: tid, pi }); await sleep(0.5);
      S.players[ti].shield = (S.players[ti].shield || 0) + v; fx({ k: 'b_shield', t: tid, v }); await sleep(0.6); break;
    }
    case 'rally': {
      fx({ k: 'b_move', a: aid, kind: 'cast', tg: tid, pi }); await sleep(0.5);
      for (const i of livePl()) { const v = rollD(card.v!); S.players[i].hp = Math.min(S.players[i].maxhp, S.players[i].hp + v); S.players[i].shield = (S.players[i].shield || 0) + v; fx({ k: 'b_heal', t: 'p' + i, v }); fx({ k: 'b_shield', t: 'p' + i, v }); }
      await sleep(0.7); break;
    }
    case 'buff': { fx({ k: 'b_move', a: aid, kind: 'cast', tg: tid, pi }); await sleep(0.5); b.pl[pi].buff = 0.6; fx({ k: 'b_buff', t: aid }); await sleep(0.5); break; }
    case 'smoke': { fx({ k: 'b_move', a: aid, kind: 'cast', tg: tid, pi }); await sleep(0.5); b.smoke = 1; fx({ k: 'b_smoke' }); await sleep(0.7); break; }
    case 'revive': {
      const ti = +tid.slice(1), t = S.players[ti];
      fx({ k: 'b_move', a: aid, kind: 'cast', tg: tid, pi }); await sleep(0.6);
      t.ghost = false; t.hp = Math.round(t.maxhp * 0.4); fx({ k: 'b_revive', t: tid }); await sleep(0.9); break;
    }
  }
  b.cds[pi][id] = card.cd;
  b.busy = false;
  if (!b.en.some((e: any) => !e.dead)) { winBattle(); return; }
  afterAct();
}
function afterAct() {
  const b = B(); if (!b || b.phase !== 'players') return;
  const need = livePl().filter((i) => !b.pl[i].acted);
  if (!need.length) enemyPhase(); else botSchedule();
}
function hitEnemy(e: any, v: number, crit: boolean, from: string, style: string) {
  const b = B();
  if (e.shield > 0) { const ab = Math.min(e.shield, v); e.shield -= ab; v -= ab; fx({ k: 'b_float', t: 'e' + e.id, s: 'щит', c: '#a9d2e2' }); }
  e.hp = Math.max(0, e.hp - v);
  const kill = e.hp <= 0; if (kill) e.dead = true;
  fx({ k: 'b_hit', t: 'e' + e.id, d: v, crit, from, style, kill });
  if (e.kind === 'colossus') { const np = phaseOf(e); if (np !== e.ph) { e.ph = np; e.hp = Math.max(1, e.hp); fx({ k: 'b_phase', t: 'e' + e.id, ph: np }); } }
  void b;
}
function hurtPlayer(pi: number, v: number, from: string, style: string) {
  const p = S.players[pi]; if (p.ghost) return;
  if (p.shield > 0) { const ab = Math.min(p.shield, v); p.shield -= ab; v -= ab; }
  p.hp = Math.max(0, p.hp - v);
  const kill = p.hp <= 0; if (kill) { p.ghost = true; p.shield = 0; }
  fx({ k: 'b_hit', t: 'p' + pi, d: v, crit: false, from, style, kill });
  if (kill) fx({ k: 'b_die', t: 'p' + pi });
}
const VIS: Record<string, string> = { club: 'melee', smash: 'melee', slam: 'melee', bite: 'melee', shovel: 'melee', bury: 'bury', lash: 'melee', tent: 'melee', arrow: 'range', zap: 'range', volley: 'rangeAll', belch: 'blast', dust: 'blast', spore: 'blast', charge: 'charge', harvest: 'ult', twin: 'melee' };
async function enemyPhase() {
  const b = B(); if (!b) return; b.phase = 'enemies'; b.busy = true;
  await sleep(0.5);
  for (const e of [...b.en]) {
    if (e.dead || !B()) continue;
    const n = e.kind === 'colossus' && phaseOf(e) >= 2 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      if (e.dead || !livePl().length) break;
      if (k > 0) pickIntent(e);
      await enemyAct(e); await sleep(0.3);
      if (!livePl().length) break;
    }
  }
  if (!B()) return;
  if (!livePl().length) { loseBattle(); return; }
  // конец раунда
  for (const e of b.en) { for (const k in e.cds) if (e.cds[k] > 0) e.cds[k]--; }
  for (const pi of [0, 1]) { for (const k in b.cds[pi]) if (b.cds[pi][k] > 0) b.cds[pi][k]--; S.players[pi].shield = 0; }
  b.smoke = 0; b.round++;
  for (const pi of [0, 1]) { const u = b.pl[pi].used; if (u >= 0) b.hands[pi][u] = ''; b.pl[pi].used = -1; b.pl[pi].acted = false; dealHand(pi, false); }
  // призраки не ходят
  pickIntents();
  b.busy = false; b.phase = 'players'; b.t0 = L.t; fx({ k: 'b_round', r: b.round });
  botSchedule();
}
async function enemyAct(e: any) {
  const b = B(), d = ENEMIES[e.kind]; const a = d.acts.find((x) => x.id === e.intent?.id) || d.acts[0];
  const eid = 'e' + e.id; e.shield = 0;
  const ph = phaseOf(e), mulPh = e.kind === 'colossus' && ph >= 2 ? 1.2 : 1;
  const lp = livePl(); let tgt = e.intent?.tgt ?? lp[0]; if (!lp.includes(tgt)) tgt = pick(lp);
  const miss = () => Math.random() < (b.smoke ? 0.5 : 0.08);
  const dmg = () => Math.round((rollD(a.d || [3, 5]) + e.buff) * mulPh);
  e.cds[a.id] = a.cd;
  const vis = VIS[a.id] || 'melee';
  if (a.t === 'hit') {
    fx({ k: 'b_move', a: eid, kind: vis, tg: 'p' + tgt, act: a.id });
    await sleep(vis === 'range' ? 0.7 : vis === 'bury' ? 1.0 : 0.62);
    if (miss()) fx({ k: 'b_float', t: 'p' + tgt, s: 'мимо', c: '#c4c2d2' }); else hurtPlayer(tgt, dmg(), eid, vis === 'range' ? 'arrow' : 'claw');
    await sleep(0.55);
  } else if (a.t === 'multi') {
    for (let n = 0; n < 2; n++) { const l2 = livePl(); if (!l2.length) break; const t2 = pick(l2); fx({ k: 'b_move', a: eid, kind: 'melee', tg: 'p' + t2, act: a.id }); await sleep(0.62); if (miss()) fx({ k: 'b_float', t: 'p' + t2, s: 'мимо', c: '#c4c2d2' }); else hurtPlayer(t2, dmg(), eid, 'claw'); await sleep(0.4); }
  } else if (a.t === 'all') {
    fx({ k: 'b_move', a: eid, kind: vis === 'ult' ? 'ult' : vis, tg: 'p' + tgt, act: a.id });
    await sleep(vis === 'ult' ? 1.5 : vis === 'charge' ? 0.7 : 0.9);
    for (const i of livePl()) { if (miss()) fx({ k: 'b_float', t: 'p' + i, s: 'мимо', c: '#c4c2d2' }); else hurtPlayer(i, dmg(), eid, 'blast'); }
    await sleep(0.7);
  } else if (a.t === 'heal') {
    const cand = b.en.filter((x: any) => !x.dead).sort((x: any, y: any) => x.hp / x.max - y.hp / y.max)[0] || e;
    fx({ k: 'b_move', a: eid, kind: 'enemyHeal', tg: 'e' + cand.id }); await sleep(0.7);
    const v = rollD(a.d!); cand.hp = Math.min(cand.max, cand.hp + v); fx({ k: 'b_heal', t: 'e' + cand.id, v }); await sleep(0.6);
  } else if (a.t === 'guard') {
    fx({ k: 'b_move', a: eid, kind: 'enemySelf', tg: eid }); await sleep(0.7); e.shield = 22; fx({ k: 'b_shield', t: eid, v: 22 }); await sleep(0.5);
  } else if (a.t === 'buff') {
    fx({ k: 'b_move', a: eid, kind: 'enemySelf', tg: eid }); await sleep(0.7); for (const x of b.en) if (!x.dead) x.buff = Math.min(9, x.buff + 3); fx({ k: 'b_buff', t: eid }); fx({ k: 'b_float', t: eid, s: 'ярость', c: C.red }); await sleep(0.5);
  } else if (a.t === 'summon') {
    fx({ k: 'b_move', a: eid, kind: 'enemySelf', tg: eid }); await sleep(0.7);
    if (b.en.length < 6) { const ne = mkEnemy(a.sum || 'zombie', b.en.length); b.en.push(ne); pickIntent(ne); fx({ k: 'b_spawn', i: ne.id }); }
    await sleep(0.7);
  }
  if (b.en[e.id] && !e.dead && e.kind !== 'colossus') void 0;
}
async function winBattle() {
  const b = B(); if (!b) return; b.phase = 'win'; b.busy = true;
  fx({ k: 'b_end', win: 1 });
  await sleep(2.2);
  for (const pi of livePl()) { const p = S.players[pi]; const h = Math.round(p.maxhp * 0.2); p.hp = Math.min(p.maxhp, p.hp + h); }
  S.players.forEach((p: any) => { p.shield = 0; });
  const ids: string[] = b.mobIds || [], onWin = b.onWin || [], scn = b.scn;
  S.bat = null; S.mode = 'map';
  H.afterBattle(ids, onWin, scn);
}
async function loseBattle() {
  const b = B(); if (!b) return; b.phase = 'lose'; b.busy = true; fx({ k: 'b_end', win: 0 });
  await sleep(2.2); S.bat = null; S.mode = 'over'; S.over = true;
}
// бот-напарник
let botTimer = 0;
function botSchedule() { botTimer = rr(1.3, 2.6); }
export function hostBattleTick(dt: number) {
  const b = B(); if (!b || b.phase !== 'players' || b.busy) return;
  botTimer -= dt; if (botTimer > 0) return;
  for (const pi of livePl()) {
    if (!S.players[pi].bot || b.pl[pi].acted) continue;
    const hand = b.hands[pi], me = S.players[pi], other = S.players[1 - pi];
    const can = (s: number) => hand[s] && !(b.cds[pi][hand[s]] > 0);
    let best: { slot: number; tgt: string; sc: number } | null = null;
    const enm = liveEn().sort((x, y) => b.en[x].hp - b.en[y].hp);
    for (let s = 0; s < 5; s++) {
      if (!can(s)) continue; const c = CARDS[hand[s]]; let sc = 1, tgt = '';
      if (c.t === 'revive' && other.ghost) { sc = 100; tgt = 'p' + (1 - pi); }
      else if (c.t === 'heal') { const wh = other.hp < me.hp && !other.ghost ? 1 - pi : pi; const t = S.players[wh]; const miss = 1 - t.hp / t.maxhp; sc = miss > 0.35 ? 30 + miss * 50 : 0; tgt = 'p' + wh; }
      else if (c.t === 'shield' || c.t === 'rally') { sc = 8 + (c.t === 'rally' ? 6 : 0); tgt = 'p' + (other.ghost ? pi : 1 - pi); }
      else if (c.t === 'buff') { sc = 6; tgt = 'p' + pi; }
      else if (c.t === 'smoke') { sc = 4 + liveEn().length; tgt = 'e' + enm[0]; }
      else if (c.t === 'aoe') { sc = 12 + enm.length * 6; tgt = 'e' + enm[0]; }
      else if (c.t === 'multi') { sc = 14; tgt = 'e' + enm[0]; }
      else { sc = 8 + (c.d ? c.d[1] : 5); tgt = 'e' + enm[0]; }
      if (!validTarget(c, tgt, pi)) continue;
      if (!best || sc > best.sc) best = { slot: s, tgt, sc };
    }
    if (best && best.sc > 0) { playCard(pi, best.slot, best.tgt); return; }
    // иначе базовая
    playCard(pi, 0, 'e' + enm[0]); return;
  }
}

// ====================== КЛИЕНТ: СОБЫТИЯ И АНИМАЦИИ ======================
const tposOf = (id: string) => { const h = home(id), s = size(id); return { x: h.x, y: h.y - s.h * 0.5, hx: h.x, hy: h.y, w: s.w, h: s.h }; };
function floatTxt(id: string, s: string, c = '#fff', big = false) { const t = tposOf(id); BV.floats.push({ x: t.x + rr(-6, 6), y: t.y - t.h * 0.3, s, c, t: 0, big }); }
function bpart(n: number, f: (i: number) => any) { for (let i = 0; i < n; i++) BV.parts.push(Object.assign({ x: 0, y: 0, vx: 0, vy: 0, g: 300, life: 0.6, c: '#fff', s: 1, max: 0 }, f(i))); BV.parts.forEach((p: any) => { if (!p.max) p.max = p.life; }); }
const gunPos = (id: string) => { const h = home(id), a = act(id); return { x: h.x + a.ox + 26, y: h.y + a.oy - 30 }; };

async function animMelee(aid: string, tid: string, kind: string) {
  const A = act(aid), a0 = home(aid), t0 = home(tid), isP = aid[0] === 'p';
  const aw = size(aid).w, tw_ = size(tid).w;
  const gx = isP ? t0.x - tw_ / 2 - aw / 2 + 10 : t0.x + tw_ / 2 + aw / 2 - 10, gy = t0.y + (isP ? 0 : 2);
  const gen = BV.gen;
  const wind = kind === 'bury' ? 0.5 : 0.1;
  if (!isP) { // замах-приседание перед прыжком
    await Promise.all([tw(A, { sy: 0.86, sx: 1.1 }, 0.14), tw(A, { lean: isP ? 0 : 0.12 }, 0.14)]);
  }
  A.pose = 'run'; sfx('roll');
  const dur = 0.26;
  await Promise.all([tw(A, { ox: gx - a0.x, oy: gy - a0.y, sx: 1, sy: 1 }, dur, easeOut), tw(A, { hop: 1 }, dur, lin)]); A.hop = 0;
  if (gen !== BV.gen) return;
  A.pose = kind === 'hook' ? 'punch' : 'punch';
  await tw(A, { lean: isP ? -0.18 : 0.2, ox: A.ox + (isP ? -5 : 5) }, wind);
  sfx('swing');
  if (kind === 'bury') { await tw(A, { oy: A.oy - 26 }, 0.2); await tw(A, { oy: A.oy + 26, lean: isP ? 0.25 : -0.25 }, 0.1, easeIn); }
  else await tw(A, { lean: isP ? 0.3 : -0.3, ox: A.ox + (isP ? 14 : -14) }, 0.06, easeIn);
  BV.slashes.push({ x: t0.x, y: t0.y - size(tid).h * 0.45, t: 0, a: isP ? -0.6 : 0.6, w: kind === 'hook' ? 22 : 16 });
  await sleep(0.2);
  A.pose = 'run';
  await Promise.all([tw(A, { ox: 0, oy: 0, lean: 0 }, 0.26), tw(A, { hop: 1 }, 0.26, lin)]); A.hop = 0; A.pose = 'idle';
}
async function animShot(aid: string, tid: string, n = 1) {
  const A = act(aid), t = tposOf(tid), isP = aid[0] === 'p';
  if (isP) {
    A.pose = 'cast'; sfx('click'); await sleep(0.26); A.pose = 'gun';
    BV.aim = { a: aid, tx: t.x, ty: t.y };
    await sleep(n > 1 ? 0.12 : 0.32); BV.aim = null;
    const g = gunPos(aid); BV.mflash = 0.09; sfx('shot'); BV.tracer = { x0: g.x, y0: g.y, x1: t.x, y1: t.y, t: 0.1 };
    A.ox = -4; tw(A, { ox: 0 }, 0.18, easeOut); L.shake = Math.max(L.shake, 1.5);
    bpart(6, () => ({ x: g.x + 3, y: g.y, vx: rr(20, 70), vy: rr(-30, 10), life: 0.25, c: '#ffe9a0', g: 100 }));
    await sleep(n > 1 ? 0.1 : 0.4); if (n === 1) { A.pose = 'cast'; await sleep(0.2); A.pose = 'idle'; }
  }
}
function animRange(aid: string, tid: string, all = false) {
  const A = act(aid), g = home(aid), t = tposOf(tid), eimgw = size(aid);
  (async () => {
    await tw(A, { lean: 0.2, ox: 6 }, 0.35); sfx('swing');
    const targets = all ? [0, 1].filter((i) => !S.players[i].ghost).map((i) => 'p' + i) : [tid];
    for (const tg of targets) { const tp = tposOf(tg); BV.proj.push({ x: g.x - eimgw.w * 0.3, y: g.y - eimgw.h * 0.55, tx: tp.x, ty: tp.y, t: 0, dur: 0.3, kind: B().en[+aid.slice(1)]?.kind === 'shaman' ? 'orb' : 'arrow' }); }
    await tw(A, { lean: -0.1, ox: -4 }, 0.08, easeIn); await sleep(0.3); await tw(A, { lean: 0, ox: 0 }, 0.2);
  })();
  void t;
}
function animSelfAura(aid: string) { const A = act(aid); (async () => { await tw(A, { sx: 0.9, sy: 1.12, glow: 1 }, 0.3); await tw(A, { sx: 1.08, sy: 0.92 }, 0.12); await tw(A, { sx: 1, sy: 1, glow: 0 }, 0.3); })(); }
FXH.b_move = async (e: any) => {
  if (!S.bat) return; const aid = e.a;
  try {
    switch (e.kind) {
      case 'melee': case 'hook': case 'bury': await animMelee(aid, e.tg, e.kind); break;
      case 'shot': await animShot(aid, e.tg); break;
      case 'burst': { const A = act(aid); A.pose = 'cast'; await sleep(0.2); A.pose = 'gun'; await sleep(0.2); await sleep(0.9); A.pose = 'idle'; break; }
      case 'sweep': case 'reap': {
        const A = act(aid), h = home(aid); A.pose = 'run';
        await Promise.all([tw(A, { ox: 90 - h.x + 150, oy: 0 }, 0.3, easeOut), tw(A, { hop: 1 }, 0.3, lin)]); A.hop = 0; A.pose = 'punch'; sfx('swing');
        for (let i = 0; i < 3; i++) { await tw(A, { lean: i % 2 ? 0.3 : -0.3 }, 0.1); BV.slashes.push({ x: 290, y: 120 + i * 12, t: 0, a: i % 2 ? 0.5 : -0.5, w: 36 }); }
        if (e.kind === 'reap') { BV.rings.push({ x: 290, y: 150, r: 4, c: C.red }); }
        await sleep(0.2); A.pose = 'run'; await Promise.all([tw(A, { ox: 0, oy: 0, lean: 0 }, 0.3), tw(A, { hop: 1 }, 0.3, lin)]); A.hop = 0; A.pose = 'idle'; break;
      }
      case 'cast': {
        const A = act(aid); A.pose = 'cast'; sfx('magic'); const t = tposOf(e.tg);
        BV.rings.push({ x: t.hx, y: t.hy - 4, r: 3, c: '#9dff8a', flat: 1 });
        bpart(14, () => ({ x: t.hx + rr(-12, 12), y: t.hy - rr(0, 30), vx: rr(-6, 6), vy: rr(-40, -15), g: 0, life: rr(0.5, 0.9), c: '#9dff8a', s: 2 }));
        await sleep(0.6); A.pose = 'idle'; break;
      }
      case 'range': animRange(aid, e.tg); break;
      case 'rangeAll': animRange(aid, e.tg, true); break;
      case 'blast': { const A = act(aid); await tw(A, { sx: 1.12, sy: 0.88, lean: -0.08 }, 0.35); sfx('roar'); L.shake = Math.max(L.shake, 4); const h = home(aid); BV.rings.push({ x: h.x - 30, y: h.y - 4, r: 4, c: '#c4d8b0', flat: 1, spd: 150 }); await tw(A, { sx: 1, sy: 1, lean: 0.1 }, 0.1); await sleep(0.4); await tw(A, { lean: 0 }, 0.2); break; }
      case 'charge': { const A = act(aid), h = home(aid); await tw(A, { sx: 1.1, sy: 0.9, ox: 12 }, 0.3); sfx('roar'); await tw(A, { ox: 70 - h.x + 40, sx: 1, sy: 1 }, 0.22, easeIn); L.shake = 6; BV.rings.push({ x: 90, y: 150, r: 4, c: '#fff', flat: 1, spd: 120 }); sfx('boom'); await sleep(0.3); await tw(A, { ox: 0 }, 0.35); break; }
      case 'ult': {
        const A = act(aid); sfx('roar'); BV.banner = { s: 'ЖАТВА', t: 1.5 }; await tw(A, { oy: -14, sx: 1.08, sy: 1.12, glow: 1 }, 0.5); L.flash = 0.5; L.shake = 8; sfx('boom');
        for (let i = 0; i < 6; i++) BV.slashes.push({ x: 70 + i * 40, y: 100 + (i % 2) * 30, t: -i * 0.06, a: -0.8, w: 60, red: 1 });
        await tw(A, { oy: 0, sx: 1, sy: 1, glow: 0 }, 0.3, easeIn); break;
      }
      case 'enemySelf': animSelfAura(aid); break;
      case 'enemyHeal': { const A = act(aid); await tw(A, { lean: -0.12 }, 0.25); sfx('magic'); const t = tposOf(e.tg); bpart(18, () => ({ x: t.hx + rr(-14, 14), y: t.hy - rr(0, t.h), vx: rr(-8, 8), vy: rr(-50, -20), g: 0, life: rr(0.5, 1), c: pick(['#9dff8a', C.red]), s: 2 })); BV.proj.push({ x: home(aid).x, y: home(aid).y - 40, tx: t.x, ty: t.y, t: 0, dur: 0.35, kind: 'orb' }); await tw(A, { lean: 0 }, 0.3); break; }
    }
  } catch { /* ignore */ }
};
FXH.b_shot = (e: any) => { const g = gunPos(e.a), t = tposOf(e.tg); BV.mflash = 0.08; sfx('shot'); BV.tracer = { x0: g.x, y0: g.y, x1: t.x, y1: t.y, t: 0.08 }; L.shake = Math.max(L.shake, 1); };
FXH.b_hit = (e: any) => {
  const t = tposOf(e.t), A = act(e.t); const isP = e.t[0] === 'p';
  A.flash = 0.2; A.ox += isP ? -9 : 9; tw(A, { ox: 0 }, 0.4, easeOut);
  floatTxt(e.t, (e.d > 0 ? '-' : '') + (e.d > 0 ? e.d : 'блок'), e.crit ? '#ffe066' : isP ? '#ff9a8a' : '#ffffff', e.crit);
  sfx('hit'); L.shake = Math.max(L.shake, e.crit ? 5 : 3);
  bpart(10, () => ({ x: t.x, y: t.y, vx: rr(-80, 80) * (isP ? -1 : 1) * 0.6, vy: rr(-100, 20), life: rr(0.25, 0.5), c: pick(isP ? [C.red, '#fff'] : ['#fff', C.w2, C.red]), s: ri(1, 2) }));
  if (e.style === 'punch' || e.style === 'claw') bpart(1, () => ({ x: t.x, y: t.y, vx: 0, vy: 0, g: 0, life: 0.18, c: '#fff', s: 0, ring: 1, r: 3 }));
  if (e.kill) {
    if (isP) { A.dead = 1; sfx('lose'); } else { A.dead = 1; sfx('boom'); }
    if (!isP) {
      const im = eimg(+e.t.slice(1)), s = size(e.t);
      bpart(26, () => ({ x: t.hx + rr(-s.w / 2, s.w / 2), y: t.hy - rr(0, s.h), vx: rr(-120, 120), vy: rr(-160, -20), life: rr(0.5, 1.1), c: pick(['#fff', C.n4, C.n3, C.red2, C.d1]), s: ri(2, 4) }));
      A.deathT = 0; void im;
    } else { bpart(18, () => ({ x: t.hx, y: t.hy - 20, vx: rr(-50, 50), vy: rr(-90, -20), g: 0, life: rr(0.6, 1.2), c: '#aac8e6', s: 2 })); }
  }
};
FXH.b_heal = (e: any) => { floatTxt(e.t, '+' + e.v, '#9dff8a', true); sfx('heal'); const t = tposOf(e.t); bpart(14, () => ({ x: t.hx + rr(-12, 12), y: t.hy - rr(0, t.h), vx: 0, vy: rr(-45, -20), g: 0, life: rr(0.5, 0.9), c: '#9dff8a', s: 2 })); act(e.t).glow = 1; tw(act(e.t), { glow: 0 }, 0.8); };
FXH.b_shield = (e: any) => { floatTxt(e.t, '+щит', '#a9d2e2'); const t = tposOf(e.t); BV.rings.push({ x: t.hx, y: t.hy - 6, r: 6, c: '#a9d2e2', flat: 1 }); act(e.t).shieldT = 1; sfx('card'); };
FXH.b_buff = (e: any) => { const t = tposOf(e.t); bpart(12, () => ({ x: t.hx + rr(-10, 10), y: t.hy - 6, vx: 0, vy: rr(-60, -30), g: 0, life: 0.8, c: C.red, s: 2 })); sfx('magic'); act(e.t).glow = 1; tw(act(e.t), { glow: 0 }, 0.8); };
FXH.b_smoke = () => { for (let i = 0; i < 30; i++) bpart(1, () => ({ x: rr(210, 350), y: rr(110, 170), vx: rr(-6, 6), vy: rr(-14, -2), g: 0, life: rr(1.2, 2.2), c: pick(['#8c8aa0', '#55536a', '#c4c2d2']), s: ri(5, 9), soft: 1 })); sfx('splash'); };
FXH.b_float = (e: any) => floatTxt(e.t, e.s, e.c);
FXH.b_revive = (e: any) => { const A = act(e.t); A.dead = 0; A.alpha = 1; const t = tposOf(e.t); BV.rings.push({ x: t.hx, y: t.hy - 4, r: 3, c: '#fff', flat: 1 }); BV.rings.push({ x: t.hx, y: t.hy - 4, r: 1, c: C.red, flat: 1, spd: 60 }); sfx('revive'); L.flash = 0.35; bpart(24, () => ({ x: t.hx + rr(-10, 10), y: t.hy - rr(0, 40), vx: 0, vy: rr(-80, -30), g: 0, life: rr(0.6, 1.1), c: pick(['#fff', '#ffe066']), s: 2 })); };
FXH.b_die = () => { };
FXH.b_spawn = (e: any) => { const A = act('e' + e.i); A.alpha = 0; tw(A, { alpha: 1 }, 0.6); sfx('magic'); };
FXH.b_phase = (e: any) => { const A = act(e.t); BV.banner = { s: e.ph === 1 ? 'ФАЗА II' : 'ФАЗА III', t: 1.8 }; L.flash = 0.6; L.shake = 9; sfx('roar'); A.glow = 1; tw(A, { glow: 0 }, 1.2); };
FXH.b_round = () => { sfx('click'); };
FXH.b_end = (e: any) => { BV.banner = { s: e.win ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ', t: 2.2, win: e.win }; sfx(e.win ? 'win' : 'lose'); };

// ====================== КЛИЕНТ: ТИК ======================
export function battleClientTick(dt: number) {
  const b = B(); if (!b) { if (BV.uid !== -1) { BV.uid = -1; BV.gen++; } return; }
  if (BV.uid !== b.uid) { BV.uid = b.uid; BV.act = {}; BV.floats = []; BV.parts = []; BV.proj = []; BV.rings = []; BV.slashes = []; BV.drag = null; BV.banner = null; BV.gen++; BV.known = b.en.length; BV.cardAnim = []; BV.msg = ''; for (let i = 0; i < b.en.length; i++) { const A = act('e' + i); A.ox = 180; tw(A, { ox: 0 }, 0.6 + i * 0.1, easeOut); } act('p0').ox = -140; act('p1').ox = -140; tw(act('p0'), { ox: 0 }, 0.6, easeOut); tw(act('p1'), { ox: 0 }, 0.8, easeOut); }
  BV.t += dt;
  for (const k in BV.act) { const A = BV.act[k]; if (A.flash > 0) A.flash -= dt; if (A.dead && k[0] === 'e') { A.deathT = (A.deathT || 0) + dt; } A.step += dt; }
  // убитые, но потерявшие событие
  b.en.forEach((e: any, i: number) => { if (e.dead) act('e' + i).dead = 1; });
  S.players.forEach((p: any, i: number) => { const A = act('p' + i); A.dead = p.ghost ? 1 : 0; });
  if (b.en.length > BV.known) { BV.known = b.en.length; }
  for (let i = BV.floats.length - 1; i >= 0; i--) { const f = BV.floats[i]; f.t += dt; if (f.t > 1.2) BV.floats.splice(i, 1); }
  for (let i = BV.parts.length - 1; i >= 0; i--) { const p = BV.parts[i]; p.life -= dt; if (p.life <= 0) { BV.parts.splice(i, 1); continue; } if (p.ring) { p.r += dt * 60; continue; } p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  for (let i = BV.proj.length - 1; i >= 0; i--) { const p = BV.proj[i]; p.t += dt; if (p.t >= p.dur) BV.proj.splice(i, 1); }
  for (let i = BV.rings.length - 1; i >= 0; i--) { const r = BV.rings[i]; r.r += dt * (r.spd || 90); if (r.r > (r.flat ? 60 : 100)) BV.rings.splice(i, 1); }
  for (let i = BV.slashes.length - 1; i >= 0; i--) { const s = BV.slashes[i]; s.t += dt; if (s.t > 0.28) BV.slashes.splice(i, 1); }
  if (BV.mflash > 0) BV.mflash -= dt; if (BV.tracer) { BV.tracer.t -= dt; if (BV.tracer.t <= 0) BV.tracer = null; }
  if (BV.banner) { BV.banner.t -= dt; if (BV.banner.t <= 0) BV.banner = null; }
  for (let i = BV.cardAnim.length - 1; i >= 0; i--) { BV.cardAnim[i].t += dt; if (BV.cardAnim[i].t > 0.5) BV.cardAnim.splice(i, 1); }
  if (BV.drag && BV.drag.ret) { BV.drag.ret.t += dt / 0.22; if (BV.drag.ret.t >= 1) BV.drag = null; }
}

// ====================== ВВОД ======================
const CW = 38, CH = 54;
function cardLayout(n: number, hover: number) {
  const out: { x: number; y: number; r: number; lift: number }[] = [];
  const hidden = S.bat && S.bat.phase !== 'players' ? 26 : 0;
  for (let i = 0; i < n; i++) {
    const o = i - (n - 1) / 2; const lift = i === hover ? 20 : 0;
    out.push({ x: VW / 2 + o * 31 + (hover >= 0 && i !== hover ? (i < hover ? -3 : 3) : 0), y: VH - 4 - lift + o * o * 2.2 + hidden, r: i === hover ? 0 : o * 0.09, lift });
  }
  return out;
}
function cardAt(x: number, y: number): number {
  const b = B(); if (!b) return -1; const hand = b.hands[L.me]; if (!hand) return -1;
  const lay = cardLayout(hand.length, BV.hover);
  for (let i = hand.length - 1; i >= 0; i--) { if (!hand[i]) continue; const c = lay[i]; if (Math.abs(x - c.x) < (i === BV.hover ? 19 : 15.5) && y > c.y - CH + 6 && y < VH + 4) { if (i === BV.hover) return i; } }
  let best = -1, bd = 1e9;
  for (let i = 0; i < hand.length; i++) { if (!hand[i]) continue; const c = lay[i]; if (y > VH - 60 && Math.abs(x - c.x) < 16) { const d = Math.abs(x - c.x); if (d < bd) { bd = d; best = i; } } }
  return best;
}
export function tgtAt(x: number, y: number): string | null {
  const b = B(); if (!b) return null;
  const list: { id: string; y: number; r: number[] }[] = [];
  b.en.forEach((e: any, i: number) => { if (e.dead) return; const h = home('e' + i), s = size('e' + i); list.push({ id: 'e' + i, y: h.y, r: [h.x - s.w / 2 - 4, h.y - s.h - 4, h.x + s.w / 2 + 4, h.y + 4] }); });
  S.players.forEach((_: any, i: number) => { const h = home('p' + i); list.push({ id: 'p' + i, y: h.y, r: [h.x - 22, h.y - 66, h.x + 22, h.y + 4] }); });
  list.sort((a, c) => c.y - a.y);
  for (const q of list) if (x >= q.r[0] && x <= q.r[2] && y >= q.r[1] && y <= q.r[3]) return q.id;
  return null;
}
export function battlePointer(kind: 'down' | 'move' | 'up', x: number, y: number) {
  const b = B(); if (!b || S.mode !== 'battle') return;
  const me = L.me, can = b.phase === 'players' && !b.pl[me].acted && !S.players[me].ghost && !b.busy;
  if (kind === 'move') {
    BV.mouse = { x, y };
    if (BV.drag && !BV.drag.ret) { BV.drag.x = x; BV.drag.y = y; BV.drag.tgt = tgtAt(x, y); }
    else if (!BV.drag) BV.hover = cardAt(x, y);
    return;
  }
  if (kind === 'down') {
    if (!can) return; const i = cardAt(x, y); if (i < 0) return;
    const id = b.hands[me][i]; if (!id) return; const cd = b.cds[me][id] || 0;
    if (cd > 0) { sfx('click'); return; }
    BV.drag = { slot: i, x, y, id, tgt: null }; sfx('card');
    return;
  }
  if (kind === 'up' && BV.drag && !BV.drag.ret) {
    const d = BV.drag, tid = tgtAt(x, y), card = CARDS[d.id];
    if (tid && validTarget(card, tid, me)) {
      sfx('ui'); BV.cardAnim.push({ id: d.id, x, y, t: 0, tx: tposOf(tid).x, ty: tposOf(tid).y });
      BV.drag = null; BV.hover = -1;
      if (L.role === 'host') battleAct(me, { a: 'card', slot: d.slot, tgt: tid }); else H.sendAct({ a: 'card', slot: d.slot, tgt: tid });
    } else { d.ret = { t: 0, x, y }; }
  }
}

// ====================== АРЕНЫ ======================
const arenaCache: Record<string, Cv> = {};
function arena(type: string): Cv {
  if (arenaCache[type]) return arenaCache[type];
  const R = rng(type.length * 31 + 5);
  const horizon = 104;
  const pal: Record<string, any> = {
    field: { sky: ['#a8c8dc', '#e8e4d0'], gnd: ['#a68a4c', '#7a6234'], far: '#8aa08a', mid: '#c8a850' },
    forest: { sky: ['#1c2c3a', '#46605c'], gnd: ['#2c3a2c', '#1a2418'], far: '#17241c', mid: '#0f1a14' },
    grave: { sky: ['#1a1a2c', '#5a4a6a'], gnd: ['#3a3e3a', '#222622'], far: '#2a2a3a', mid: '#1c1c28' },
    house: { sky: ['#1a1620', '#2a2430'], gnd: ['#5a4636', '#2e2218'], far: '#3a2e34', mid: '#241c22' },
    cellar: { sky: ['#0a0608', '#2a0c14'], gnd: ['#2e2420', '#14100e'], far: '#2a0c14', mid: '#1a0a0e' },
    lake: { sky: ['#6a8aa8', '#e8d8b8'], gnd: ['#8a7a58', '#5e5038'], far: '#4a6a7a', mid: '#3a5a6a' },
    lobby: { sky: ['#2c2c3a', '#55536a'], gnd: ['#8c8aa0', '#55536a'], far: '#34323f', mid: '#2c2a36' },
  };
  const p = pal[type] || pal.field;
  const hexC = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mix = (a: string, b: string, t: number) => { const A = hexC(a), Bc = hexC(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, Bc[i], t)))})`; };
  const c = spr(VW, VH, (P) => {
    for (let y = 0; y < horizon; y += 3) P.r(0, y, VW, 3, mix(p.sky[0], p.sky[1], y / horizon));
    for (let y = horizon; y < VH; y += 3) P.r(0, y, VW, 3, mix(p.gnd[0], p.gnd[1], (y - horizon) / (VH - horizon)));
    if (type === 'field' || type === 'lake') { P.e(300, 36, 20, 20, '#fff6c0'); P.e(300, 36, 15, 15, '#fffbe0'); for (let i = 0; i < 7; i++) P.e(30 + i * 52 + R() * 14, 20 + R() * 40, 18 + R() * 12, 5, 'rgba(255,255,255,.55)'); }
    else if (type === 'cellar') { P.e(192, 40, 44, 44, '#2a0810'); P.e(192, 40, 36, 36, '#4a0e18'); P.e(192, 40, 28, 28, '#7a1420'); for (let i = 0; i < 40; i++) P.p(R() * VW, R() * 60, '#8a2030'); }
    else if (type === 'house') { for (let i = 0; i < 3; i++) { P.r(40 + i * 120, 12, 36, 60, '#0b0a10'); P.r(43 + i * 120, 15, 30, 54, '#2a3a4a'); P.r(57 + i * 120, 15, 2, 54, '#0b0a10'); P.r(43 + i * 120, 40, 30, 2, '#0b0a10'); } }
    else { P.e(290, 34, 14, 14, '#e8e8f0'); P.e(285, 30, 3, 3, '#c4c2d2'); for (let i = 0; i < 60; i++) P.p(R() * VW, R() * 80, R() < 0.3 ? '#fff' : '#8c8aa0'); }
    // дальний план
    if (type === 'field' || type === 'lake') { P.poly([[0, 100], [50, 84], [110, 96], [170, 80], [240, 94], [300, 82], [384, 96], [384, horizon], [0, horizon]], p.far); for (let i = 0; i < 12; i++) P.r(R() * VW, 92 + R() * 10, 40, 1, 'rgba(255,255,255,.2)'); }
    if (type === 'forest') { for (let i = 0; i < 22; i++) { const x = i * 18 + R() * 8, h = 40 + R() * 50, w = 6 + R() * 4; P.r(x, horizon - h, w, h, i % 2 ? p.far : p.mid); P.e(x + w / 2, horizon - h, 11 + R() * 5, 14, i % 2 ? '#14221a' : '#0c160f'); } }
    if (type === 'grave') { P.poly([[0, 96], [60, 70], [130, 90], [200, 64], [270, 88], [330, 72], [384, 92], [384, horizon], [0, horizon]], p.far); for (let i = 0; i < 14; i++) { const x = 8 + i * 28 + R() * 10, h = 14 + R() * 10; P.r(x, horizon - h, 8, h, '#1a1a26'); P.e(x + 4, horizon - h, 4, 3, '#1a1a26'); if (i % 4 === 0) { P.r(x + 3, horizon - h - 12, 2, 12, '#1a1a26'); P.r(x, horizon - h - 8, 8, 2, '#1a1a26'); } } for (let i = 0; i < 4; i++) { const x = 40 + i * 90; P.cap(x, horizon, x, 40, 2, '#0f0f18'); P.cap(x, 60, x + 14, 44, 1, '#0f0f18'); P.cap(x, 70, x - 12, 52, 1, '#0f0f18'); } }
    if (type === 'house') { P.r(0, horizon - 6, VW, 6, '#1c1418'); P.r(0, 0, VW, 6, '#1c1418'); P.r(0, horizon - 2, VW, 2, '#0b0a10'); }
    if (type === 'cellar') { for (let i = 0; i < 16; i++) { const x = i * 26 + R() * 10; P.cap(x, 0, x + (R() - 0.5) * 30, 70 + R() * 30, 2 + R() * 2, '#1c0c08'); } }
    // средний план
    if (type === 'field') { for (let x = 0; x < VW; x += 3) { const h = 14 + Math.sin(x * 0.2) * 3 + R() * 4; P.r(x, horizon - h + 8, 2, h, R() < 0.5 ? '#c8a850' : '#b8943c'); P.p(x, horizon - h + 7, '#f0d878'); } }
    if (type === 'lake') { P.r(0, 96, VW, 12, '#4a7a9a'); for (let i = 0; i < 30; i++) P.r(R() * VW, 98 + R() * 8, 8, 1, '#a9d2e2'); }
    // земля
    for (let i = 0; i < 90; i++) P.r(R() * VW, horizon + 4 + R() * (VH - horizon - 8), 2 + R() * 6, 1, 'rgba(0,0,0,.2)');
    for (let i = 1; i < 8; i++) P.r(0, Math.round(horizon + i * i * 1.5), VW, 1, 'rgba(0,0,0,.12)');
    if (type === 'house') for (let i = -8; i <= 8; i++) P.l(192 + i * 10, horizon, 192 + i * 46, VH, 'rgba(0,0,0,.25)');
    if (type === 'cellar') for (let i = 0; i < 18; i++) { const x = R() * VW; P.l(x, horizon + 4 + R() * 40, x + (R() - 0.5) * 60, VH, '#1a0808'); }
    if (type === 'field') for (let i = 0; i < 50; i++) { const x = R() * VW, y = horizon + 6 + R() * 70; P.l(x, y, x + 1, y - 5, '#c8a850'); P.p(x + 1, y - 6, '#f0d878'); }
    if (type === 'forest') for (let i = 0; i < 40; i++) { const x = R() * VW, y = horizon + 6 + R() * 70; P.l(x, y, x - 1, y - 4, '#3a5a3a'); P.l(x + 1, y, x + 2, y - 3, '#4a6a48'); }
    if (type === 'grave') for (let i = 0; i < 6; i++) { const x = 30 + R() * 330, y = horizon + 18 + R() * 40; P.r(x, y - 8, 8, 8, '#4a4e4a'); P.e(x + 4, y - 8, 4, 3, '#4a4e4a'); }
  });
  return (arenaCache[type] = c);
}
function drawForeground(ctx: CanvasRenderingContext2D, type: string, t: number) {
  const y0 = 176;
  if (type === 'field') {
    for (let x = -4; x < VW + 4; x += 7) { const h = 18 + ((x * 7) % 9), sw = Math.round(Math.sin(t * 2 + x * 0.3) * 2); ctx.fillStyle = '#a68236'; ctx.fillRect(x + sw, y0 - h, 2, h); ctx.fillStyle = '#d6b050'; ctx.fillRect(x + 1 + sw, y0 - h + 2, 1, h - 2); ctx.fillStyle = '#f0d878'; ctx.fillRect(x + sw - 1, y0 - h - 2, 3, 4); ctx.fillStyle = '#c8a040'; ctx.fillRect(x + sw, y0 - h - 3, 1, 2); }
    ctx.fillStyle = 'rgba(40,30,10,.5)'; ctx.fillRect(0, y0 - 1, VW, 3);
  } else if (type === 'forest' || type === 'lake') {
    for (let x = -4; x < VW + 4; x += 9) { const h = 12 + ((x * 5) % 8), sw = Math.round(Math.sin(t * 1.6 + x) * 2); ctx.fillStyle = '#1a2c1c'; ctx.fillRect(x + sw, y0 - h, 2, h); ctx.fillStyle = '#2e4a30'; ctx.fillRect(x + 2 + sw, y0 - h + 3, 2, h - 3); ctx.fillStyle = '#3e6040'; ctx.fillRect(x - 2 + sw, y0 - h + 5, 2, h - 5); }
  } else if (type === 'grave') {
    ctx.fillStyle = '#dfe6ee'; for (let i = 0; i < 7; i++) { const x = ((i * 70 + t * (8 + i * 2)) % (VW + 100)) - 50; ctx.globalAlpha = 0.09; ctx.fillRect(Math.round(x), y0 - 12 - (i % 3) * 6, 80, 8); ctx.fillRect(Math.round(x) + 10, y0 - 6 - (i % 3) * 6, 60, 6); } ctx.globalAlpha = 1;
  } else if (type === 'cellar') {
    for (let x = 0; x < VW; x += 11) { const h = 10 + ((x * 3) % 10); ctx.fillStyle = '#1a0a08'; ctx.fillRect(x, y0 - h + Math.round(Math.sin(t + x) * 1), 3, h); }
    ctx.fillStyle = C.red; ctx.globalAlpha = 0.07 + Math.sin(t * 2) * 0.03; ctx.fillRect(0, 110, VW, 60); ctx.globalAlpha = 1;
  } else if (type === 'house') { ctx.fillStyle = '#0b0a10'; ctx.fillRect(0, y0 - 2, VW, 4); }
}

// ====================== РЕНДЕР ======================
function drawOutlineOf(ctx: CanvasRenderingContext2D, im: Cv, x: number, y: number, col: string, k: number) {
  const o = colorOf(im, col); for (const [a, b] of [[k, 0], [-k, 0], [0, k], [0, -k]]) ctx.drawImage(o, x + a, y + b);
}
function playerImg(i: number, A: any): Cv {
  const pose = A.pose === 'run' ? 'run' : A.pose;
  const step = Math.floor(BV.t * 9) % 2;
  const im = agentBattleImg(i, pose === 'idle' ? 'idle' : pose, step);
  return S.players[i].ghost ? ghostImgOf(i, im) : im;
}
const gcache = new Map<Cv, Cv>(); function ghostImgOf(_i: number, im: Cv) { let g = gcache.get(im); if (!g) { g = ghostify(im); gcache.set(im, g); } return g; }

export function drawBattle(ctx: CanvasRenderingContext2D) {
  const b = B(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, VW, VH);
  if (!b) return;
  const sx = L.shake > 0 ? Math.round((Math.random() - 0.5) * L.shake * 2) : 0, sy = L.shake > 0 ? Math.round((Math.random() - 0.5) * L.shake * 2) : 0;
  ctx.setTransform(1, 0, 0, 1, sx, sy);
  ctx.drawImage(arena(b.arena), 0, 0);
  const t = BV.t, me = L.me;
  const drag = BV.drag && !BV.drag.ret ? BV.drag : null, dcard = drag ? CARDS[drag.id] : null;
  const hl = (id: string): string | null => {
    if (!drag || !dcard) return null; const tg = drag.tgt;
    if (id[0] === 'e') { if (!tg || tg[0] !== 'e' || !validTarget(dcard, tg, me)) return null; if (['aoe', 'multi', 'smoke'].includes(dcard.t)) return C.red; return tg === id ? C.red : null; }
    if (!tg || tg[0] !== 'p' || !validTarget(dcard, tg, me)) return null;
    if (dcard.t === 'rally') return '#7dff7a'; return tg === id ? '#7dff7a' : null;
  };
  // актёры
  const list: { y: number; f: () => void }[] = [];
  b.en.forEach((e: any, i: number) => {
    const id = 'e' + i, A = act(id); if (e.dead && A.deathT > 0.9) return;
    const h = home(id);
    list.push({ y: h.y, f: () => {
      const im = eimg(i, Math.floor(t * 2 + i) % 2), w = im.width, hh = im.height;
      const alpha = e.dead ? clamp(1 - A.deathT / 0.8, 0, 1) : A.alpha; if (alpha <= 0) return;
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(Math.round(h.x + A.ox - w * 0.4), Math.round(h.y - 1), Math.round(w * 0.8), 3);
      const hop = Math.sin(A.hop * Math.PI) * 14, idleB = e.dead ? 0 : Math.sin(t * 2 + i) * 1.2;
      ctx.save(); ctx.globalAlpha = alpha; ctx.translate(Math.round(h.x + A.ox), Math.round(h.y + A.oy - hop + idleB)); ctx.rotate(A.lean + (e.dead ? A.deathT * 0.6 : 0)); ctx.scale(A.sx * (1 + A.glow * 0.04), A.sy * (1 + A.glow * 0.04));
      const hlc = hl(id); if (hlc) drawOutlineOf(ctx, im, -w / 2, -hh + 1, hlc, 2);
      ctx.drawImage(im, -w / 2, -hh + 1);
      if (A.flash > 0 || e.dead) { ctx.globalAlpha = (e.dead ? Math.max(0, 0.9 - A.deathT) : Math.min(1, A.flash * 6)) * alpha; ctx.drawImage(whiteOf(im), -w / 2, -hh + 1); }
      if (A.glow > 0) { ctx.globalAlpha = A.glow * 0.5; ctx.drawImage(colorOf(im, C.red), -w / 2, -hh + 1); }
      ctx.restore(); ctx.globalAlpha = 1;
      if (e.dead) return;
      // полоска HP + шит
      const bw = Math.max(26, Math.min(48, w * 0.7)), bx = Math.round(h.x - bw / 2), by = Math.round(h.y - hh - 12);
      ctx.fillStyle = '#000'; ctx.fillRect(bx - 1, by - 1, bw + 2, 5); ctx.fillStyle = '#34323f'; ctx.fillRect(bx, by, bw, 3); ctx.fillStyle = C.red; ctx.fillRect(bx, by, Math.round(bw * e.hp / e.max), 3); ctx.fillStyle = '#ff9a8a'; ctx.fillRect(bx, by, Math.round(bw * e.hp / e.max), 1);
      if (e.shield > 0) { ctx.fillStyle = '#a9d2e2'; ctx.fillRect(bx, by + 4, Math.min(bw, e.shield * 1.5), 1); }
      // намерение
      if (e.intent && b.phase === 'players') {
        const d = ENEMIES[e.kind], a = d.acts.find((x) => x.id === e.intent.id), ik = !a ? 'atk' : a.ult ? 'ult' : a.t === 'hit' || a.t === 'multi' ? 'atk' : a.t === 'all' ? 'all' : a.t === 'heal' ? 'heal' : a.t === 'guard' ? 'shield' : 'buff';
        const ix = Math.round(h.x - 6), iy = by - 14 + Math.round(Math.sin(t * 4) * 1);
        ctx.fillStyle = '#000'; ctx.fillRect(ix - 1, iy - 1, 13, 13); ctx.fillStyle = ik === 'ult' ? C.red2 : '#34323f'; ctx.fillRect(ix, iy, 11, 11); ctx.drawImage(intentIcon(ik), ix, iy);
        if (d.boss) { const ult = d.acts.find((x) => x.ult); if (ult) { const cd = e.cds[ult.id] || 0; drawText(ctx, cd > 0 ? 'ЖАТВА ' + cd : '!', ix + 15, iy + 2, cd > 0 ? '#c4c2d2' : C.red, 'left', 6); } }
      }
    } });
  });
  S.players.forEach((p: any, i: number) => {
    const id = 'p' + i, A = act(id), h = home(id);
    list.push({ y: h.y, f: () => {
      const im = playerImg(i, A), w = im.width, hh = im.height, ghost = p.ghost;
      if (!ghost) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(Math.round(h.x + A.ox - 18), Math.round(h.y - 1), 36, 3); }
      const hop = Math.sin(A.hop * Math.PI) * 14, bob = ghost ? Math.sin(t * 3 + i) * 3 - 14 : Math.sin(t * 2.2 + i) * 1;
      ctx.save(); ctx.globalAlpha = ghost ? 0.7 : 1; ctx.translate(Math.round(h.x + A.ox), Math.round(h.y + A.oy - hop + bob)); ctx.rotate(A.lean); ctx.scale(A.sx, A.sy);
      const hlc = hl(id); if (hlc) drawOutlineOf(ctx, im, -w / 2, -hh + 1, hlc, 2);
      ctx.drawImage(im, -w / 2, -hh + 1);
      if (A.flash > 0) { ctx.globalAlpha = Math.min(1, A.flash * 6); ctx.drawImage(whiteOf(im), -w / 2, -hh + 1); }
      if (A.glow > 0) { ctx.globalAlpha = A.glow * 0.5; ctx.drawImage(colorOf(im, '#9dff8a'), -w / 2, -hh + 1); }
      ctx.restore(); ctx.globalAlpha = 1;
      if (p.shield > 0) { ctx.strokeStyle = '#a9d2e2'; ctx.globalAlpha = 0.6 + Math.sin(t * 6) * 0.2; ctx.beginPath(); ctx.ellipse(Math.round(h.x + A.ox), Math.round(h.y - 30), 26, 36, 0, 0, 6.3); ctx.stroke(); ctx.globalAlpha = 1; }
      // метка и HP
      const bx = Math.round(h.x - 20), by = Math.round(h.y + 5);
      ctx.fillStyle = '#000'; ctx.fillRect(bx - 1, by - 1, 42, 5); ctx.fillStyle = '#34323f'; ctx.fillRect(bx, by, 40, 3); ctx.fillStyle = ghost ? '#55536a' : p.hp / p.maxhp > 0.3 ? C.red : '#ff3a2a'; ctx.fillRect(bx, by, Math.round(40 * p.hp / p.maxhp), 3); ctx.fillStyle = '#ff9a8a'; ctx.fillRect(bx, by, Math.round(40 * p.hp / p.maxhp), 1);
      if (p.shield > 0) { ctx.fillStyle = '#a9d2e2'; ctx.fillRect(bx, by + 4, Math.min(40, p.shield * 2), 1); }
      drawText(ctx, i === me ? 'ВЫ' : p.name.toUpperCase(), Math.round(h.x), by + 6, i === me ? '#7dffb0' : '#ffe066', 'center', 6);
      if (b.pl[i].acted && b.phase === 'players') drawText(ctx, 'ГОТОВ', Math.round(h.x), Math.round(h.y - hh - 6 + bob), '#9dff8a', 'center', 6);
      if (b.pl[i].buff) drawText(ctx, '▲', Math.round(h.x), Math.round(h.y - hh - 14), '#ffe066', 'center', 8);
    } });
  });
  list.sort((a, c) => a.y - c.y); for (const d of list) d.f();
  // эффекты
  for (const s of BV.slashes) { if (s.t < 0) continue; const k = s.t / 0.28; ctx.globalAlpha = 1 - k; for (let i = -1; i <= 1; i++) { const ax = s.x + Math.cos(s.a) * s.w * (k - 0.5) + i * 4, ay = s.y + Math.sin(s.a) * s.w * (k - 0.5) + i * 3; pxLine(ctx, ax - Math.cos(s.a + 0.7) * s.w * 0.5, ay - Math.sin(s.a + 0.7) * s.w * 0.5, ax + Math.cos(s.a + 0.7) * s.w * 0.5, ay + Math.sin(s.a + 0.7) * s.w * 0.5, s.red ? C.red : i === 0 ? '#fff' : C.n5, i === 0 ? 2 : 1); } ctx.globalAlpha = 1; }
  for (const r of BV.rings) { ctx.globalAlpha = clamp(1 - r.r / (r.flat ? 60 : 100), 0, 1); if (r.flat) { ctx.strokeStyle = r.c; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(Math.round(r.x), Math.round(r.y), r.r, r.r * 0.35, 0, 0, 6.3); ctx.stroke(); } else pixRing(ctx, r.x, r.y, Math.round(r.r), r.c); ctx.globalAlpha = 1; }
  for (const p of BV.proj) { const k = p.t / p.dur, x = lerp(p.x, p.tx, k), y = lerp(p.y, p.ty, k) - Math.sin(k * Math.PI) * 14; if (p.kind === 'arrow') { const a = Math.atan2(p.ty - p.y, p.tx - p.x); pxLine(ctx, x, y, x - Math.cos(a) * 9, y - Math.sin(a) * 9 * 0.8, '#8a5a3c', 1); ctx.fillStyle = '#e8e8f0'; ctx.fillRect(Math.round(x), Math.round(y), 2, 2); ctx.fillStyle = C.red; ctx.fillRect(Math.round(x - Math.cos(a) * 9), Math.round(y - Math.sin(a) * 7), 2, 2); } else { disc(ctx, x, y, 3, '#9dff8a'); disc(ctx, x, y, 1, C.red); } }
  if (BV.aim) { const g = gunPos(BV.aim.a); ctx.globalAlpha = 0.7; for (let i = 0; i <= 16; i += 2) { const k = i / 16; ctx.fillStyle = C.red; ctx.fillRect(Math.round(lerp(g.x, BV.aim.tx, k)), Math.round(lerp(g.y, BV.aim.ty, k)), 1, 1); } ctx.globalAlpha = 1; const c = Math.floor(t * 8) % 2 ? 5 : 6; ctx.fillStyle = C.red; ctx.fillRect(BV.aim.tx - c, BV.aim.ty, c - 2, 1); ctx.fillRect(BV.aim.tx + 2, BV.aim.ty, c - 2, 1); ctx.fillRect(BV.aim.tx, BV.aim.ty - c, 1, c - 2); ctx.fillRect(BV.aim.tx, BV.aim.ty + 2, 1, c - 2); }
  if (BV.tracer) pxLine(ctx, BV.tracer.x0, BV.tracer.y0, BV.tracer.x1, BV.tracer.y1, '#fff6a0', 1);
  if (BV.mflash > 0) { const g = gunPos(S.bat ? 'p' + (L.me) : 'p0'); void g; for (const pi of [0, 1]) { if (act('p' + pi).pose === 'gun') { const gp = gunPos('p' + pi); ctx.fillStyle = '#fff6a0'; ctx.fillRect(Math.round(gp.x), Math.round(gp.y) - 3, 7, 7); ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(gp.x) + 2, Math.round(gp.y) - 1, 4, 3); } } }
  for (const p of BV.parts) { ctx.globalAlpha = clamp(p.life / p.max, 0, 1) * (p.soft ? 0.5 : 1); if (p.ring) { pixRing(ctx, p.x, p.y, Math.round(p.r), p.c); continue; } ctx.fillStyle = p.c; if (p.soft) disc(ctx, p.x, p.y, Math.round(p.s * (1 + (1 - p.life / p.max))), p.c); else ctx.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s); }
  ctx.globalAlpha = 1;
  drawForeground(ctx, b.arena, t);
  for (const f of BV.floats) { ctx.globalAlpha = clamp(1.2 - f.t, 0, 1); drawText(ctx, f.s, Math.round(f.x), Math.round(f.y - f.t * 24), f.c, 'center', f.big ? 12 : 8); } ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawBattleHud(ctx, b);
  if (b.phase === 'intro') { const k = clamp(1 - BV.t / 1.4, 0, 1); ctx.fillStyle = `rgba(0,0,0,${k})`; ctx.fillRect(0, 0, VW, VH); }
  if (L.fade > 0.01) { ctx.fillStyle = `rgba(0,0,0,${L.fade})`; ctx.fillRect(0, 0, VW, VH); }
  if (L.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${Math.min(1, L.flash)})`; ctx.fillRect(0, 0, VW, VH); }
}
function pxLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, col: string, w: number) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy; ctx.fillStyle = col;
  for (let n = 0; n < 500; n++) { ctx.fillRect(x0, y0, w, w); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
}
const cardCache: Record<string, Cv> = {};
function cardFace(id: string): Cv {
  if (cardCache[id]) return cardCache[id];
  const card = CARDS[id], stripe = card.t === 'heal' || card.t === 'revive' || card.t === 'rally' ? '#5aaa5a' : card.t === 'shield' || card.t === 'buff' || card.t === 'smoke' ? '#5a8ab8' : C.red;
  const c = spr(CW, CH, (P) => {
    P.r(1, 0, CW - 2, CH, '#0b0a10'); P.r(0, 1, CW, CH - 2, '#0b0a10');
    P.r(2, 1, CW - 4, CH - 2, '#e8e8f0'); P.r(1, 2, CW - 2, CH - 4, '#e8e8f0');
    P.r(2, 1, CW - 4, 1, '#ffffff'); P.r(1, 2, 1, CH - 4, '#ffffff'); P.r(CW - 2, 2, 1, CH - 4, '#c4c2d2'); P.r(2, CH - 2, CW - 4, 1, '#c4c2d2');
    P.r(3, 3, CW - 6, CH - 6, '#f6f6fa'); P.r(3, CH - 8, CW - 6, 5, '#e0e0ea');
    for (let i = 0; i < 18; i++) P.p(4 + ((i * 37) % (CW - 8)), 4 + ((i * 53) % (CH - 10)), '#e4e0ea');
    P.p(2, 2, '#e8c898'); P.p(CW - 3, 2, '#e8c898'); P.p(2, CH - 3, '#d8b888'); P.p(CW - 3, CH - 3, '#d8b888');
    P.r(6, CH - 6, CW - 12, 2, stripe);
  });
  const g = c.getContext('2d')!; const ic = cardIcon(id); g.drawImage(ic, 7, 10, 24, 28); g.drawImage(ic, 7, 10, 24, 28);
  return (cardCache[id] = c);
}
function drawCard(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, rot: number, cd: number, dim: boolean, scale = 1) {
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.rotate(rot); ctx.scale(scale, scale);
  const im = cardFace(id); ctx.drawImage(im, -CW / 2, -CH);
  if (cd > 0) { ctx.fillStyle = 'rgba(10,8,16,.72)'; ctx.fillRect(-CW / 2 + 1, -CH + 1, CW - 2, CH - 2); drawText(ctx, String(cd), 0, -CH / 2 - 6, '#fff', 'center', 14); }
  else if (dim) { ctx.fillStyle = 'rgba(10,8,16,.45)'; ctx.fillRect(-CW / 2 + 1, -CH + 1, CW - 2, CH - 2); }
  ctx.restore();
}
function drawBattleHud(ctx: CanvasRenderingContext2D, b: any) {
  const me = L.me, mp = S.players[me];
  drawText(ctx, 'РАУНД ' + b.round, 6, 5, '#e8e8f0', 'left', 6);
  let msg = '';
  if (b.phase === 'players') msg = mp.ghost ? 'Вы — призрак. Ждите реанимации' : b.pl[me].acted ? 'Ждём напарника…' : b.busy ? '' : 'Ваш ход: тяните карту на цель';
  else if (b.phase === 'enemies') msg = 'Ход врагов'; else if (b.phase === 'intro') msg = '';
  if (msg) drawText(ctx, msg, VW / 2, 5, '#ffffff', 'center', 6);
  // колода/рука
  const hand = b.hands[me] || [], hov = BV.drag ? -1 : BV.hover;
  const lay = cardLayout(hand.length, hov);
  const can = b.phase === 'players' && !b.pl[me].acted && !mp.ghost && !b.busy;
  // стопка
  for (let k = 0; k < 3; k++) { ctx.fillStyle = '#0b0a10'; ctx.fillRect(8 + k, VH - 40 - k, 26, 36); ctx.fillStyle = k === 2 ? '#c4c2d2' : '#8c8aa0'; ctx.fillRect(9 + k, VH - 39 - k, 24, 34); }
  ctx.fillStyle = C.red; ctx.fillRect(14, VH - 44, 12, 22); ctx.fillStyle = '#e8e8f0'; ctx.fillRect(19, VH - 40, 2, 14); ctx.fillRect(16, VH - 34, 8, 2);
  const order = hand.map((_: any, i: number) => i).sort((a: number, c: number) => (a === hov ? 1 : 0) - (c === hov ? 1 : 0));
  for (const i of order) {
    const id = hand[i]; if (!id) continue; if (BV.drag && !BV.drag.ret && BV.drag.slot === i) continue;
    const cd = b.cds[me][id] || 0, l = lay[i], dr = BV.drag && BV.drag.slot === i && BV.drag.ret;
    if (dr) { const u = easeOut(BV.drag.ret.t); drawCard(ctx, id, lerp(BV.drag.ret.x, l.x, u), lerp(BV.drag.ret.y, l.y, u), lerp(0, l.r, u), cd, false); continue; }
    drawCard(ctx, id, l.x, l.y, l.r, cd, !(b.phase === 'players' && !b.pl[me].acted && !mp.ghost) && !cd);
  }
  if (BV.drag && !BV.drag.ret) { const d = BV.drag; drawCard(ctx, d.id, d.x, d.y + CH * 0.5, Math.sin(BV.t * 6) * 0.05, 0, false, 1.1); }
  else if (BV.drag && BV.drag.ret) { /* возврат */ const d = BV.drag, u = easeOut(Math.min(1, d.ret.t)), l = lay[d.slot]; if (l) drawCard(ctx, d.id, lerp(d.ret.x, l.x, u), lerp(d.ret.y + CH * 0.5, l.y, u), lerp(0, l.r, u), 0, false); }
  for (const a of BV.cardAnim) { const k = a.t / 0.4; if (k > 1) continue; ctx.globalAlpha = 1 - k; drawCard(ctx, a.id, lerp(a.x, a.tx, easeOut(k)), lerp(a.y, a.ty, easeOut(k)), k * 1.5, 0, false, 1 - k * 0.5); ctx.globalAlpha = 1; }
  // напарник
  const o = S.players[1 - me];
  ctx.fillStyle = 'rgba(11,10,16,.7)'; ctx.fillRect(VW - 84, VH - 22, 80, 18);
  drawText(ctx, o.name.toUpperCase(), VW - 80, VH - 20, '#ffe066', 'left', 6);
  ctx.fillStyle = '#34323f'; ctx.fillRect(VW - 80, VH - 11, 70, 3); ctx.fillStyle = o.ghost ? '#55536a' : C.red; ctx.fillRect(VW - 80, VH - 11, Math.round(70 * o.hp / o.maxhp), 3);
  if (b.phase === 'players') drawText(ctx, o.ghost ? '☠' : b.pl[1 - me].acted ? 'готов' : '…', VW - 12, VH - 20, '#9dff8a', 'right', 6);
  if (BV.banner) { const k = clamp(BV.banner.t / 0.4, 0, 1); ctx.globalAlpha = Math.min(1, k * 2); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 70, VW, 36); drawText(ctx, BV.banner.s, VW / 2, 80, BV.banner.win === 1 ? '#ffe066' : C.red, 'center', 16); ctx.globalAlpha = 1; }
  void ri; void scaled;
}
