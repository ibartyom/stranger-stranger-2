// Общее мутабельное состояние игры (читается игровым циклом без ререндеров React)
export const mkPlayer = (i: number) => ({
  i, name: i ? 'Капри' : 'Норрис', x: 0, y: 0, px: 0, py: 0, dir: 0, moving: false, ft: 0, roll: 0, rx: 0, ry: 1,
  hp: 70, maxhp: 70, ghost: false, grabbed: -1, hurt: 0, bot: false, tp: 0, vx: 0, tie: 0, tieV: 0, shield: 0, lastDust: 0, z: 0,
});

export const S: any = {
  map: 'lobby', mode: 'map', clock: 0, flags: {} as Record<string, any>, dead: {} as Record<string, number>,
  players: [mkPlayer(0), mkPlayer(1)], mobs: [] as any[], tents: [] as any[], busy: {} as Record<string, number>,
  bat: null as any, guest: false, over: false, ending: 0,
};

export const L: any = {
  me: 0, role: 'off', cam: { x: 0, y: 0 }, fade: 1, fadeTo: 0, shake: 0, flash: 0, parts: [] as any[], marker: null as any,
  path: [] as any[], keys: {} as Record<string, boolean>, mouse: { x: 0, y: 0, down: false, wx: 0, wy: 0 }, t: 0,
  bubbles: {} as Record<string, any>, outbox: [] as any[], dlg: null as any, hint: '', toast: null as any, banner: null as any,
  net: null as any, mapId: '', pending: null as any, started: false, rollCd: 0, swingCd: 0, ambient: null as any,
  netMsg: '', lastSnapAt: 0, cps: 0, dlgGrant: null as any, titleT: 0, endStage: 0, bossFx: 0, pause: false,
};

export const H: Record<string, (...a: any[]) => any> = {};

// ---- UI store (React подписывается на снимки) ----
let snap: any = { v: 0 };
const subs = new Set<() => void>();
export const uiStore = {
  subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
  get() { return snap; },
};
export function setUI(n: any) { snap = n; subs.forEach((f) => f()); }

// ---- события-эффекты: обрабатываются локально и (на хосте) рассылаются напарнику ----
export const FXH: Record<string, (e: any) => void> = {};
export function fx(e: any) {
  if (L.role === 'host') L.outbox.push(e);
  FXH[e.k]?.(e);
}
export function resetLocal() {
  L.parts.length = 0; L.path = []; L.marker = null; L.dlg = null; L.bubbles = {}; L.outbox.length = 0; L.toast = null; L.banner = null;
  L.fade = 1; L.fadeTo = 0; L.shake = 0; L.flash = 0; L.pending = null; L.endStage = 0; L.mapId = ''; L.bossFx = 0;
}
