import { C, hash2, rng, ck } from './util';

export type Cv = HTMLCanvasElement;
type Col = string | ((x: number, y: number) => string | null) | null | undefined;

export class Pt {
  c: Cv; g: CanvasRenderingContext2D;
  constructor(public w: number, public h: number) {
    this.c = document.createElement('canvas'); this.c.width = w; this.c.height = h;
    this.g = this.c.getContext('2d')!; this.g.imageSmoothingEnabled = false;
  }
  p(x: number, y: number, col: Col) {
    if (!col) return; const c = typeof col === 'function' ? col(x, y) : col; if (!c) return;
    this.g.fillStyle = c; this.g.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
  r(x: number, y: number, w: number, h: number, col: Col) {
    if (!col) return;
    if (typeof col === 'function') { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.p(x + i, y + j, col); }
    else { this.g.fillStyle = col; this.g.fillRect(Math.round(x), Math.round(y), w, h); }
  }
  e(cx: number, cy: number, rx: number, ry: number, col: Col) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry; if (dx * dx + dy * dy <= 1) this.p(x, y, col);
    }
  }
  l(x1: number, y1: number, x2: number, y2: number, col: Col) {
    x1 = Math.round(x1); y1 = Math.round(y1); x2 = Math.round(x2); y2 = Math.round(y2);
    const dx = Math.abs(x2 - x1), dy = -Math.abs(y2 - y1), sx = x1 < x2 ? 1 : -1, sy = y1 < y2 ? 1 : -1; let e = dx + dy;
    for (let n = 0; n < 999; n++) { this.p(x1, y1, col); if (x1 === x2 && y1 === y2) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x1 += sx; } if (e2 <= dx) { e += dx; y1 += sy; } }
  }
  cap(x1: number, y1: number, x2: number, y2: number, rad: number, col: Col) {
    const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy || 1;
    for (let y = Math.floor(Math.min(y1, y2) - rad); y <= Math.ceil(Math.max(y1, y2) + rad); y++) for (let x = Math.floor(Math.min(x1, x2) - rad); x <= Math.ceil(Math.max(x1, x2) + rad); x++) {
      const px = x + 0.5, py = y + 0.5; let t = ((px - x1) * dx + (py - y1) * dy) / L; t = Math.max(0, Math.min(1, t));
      const qx = x1 + t * dx - px, qy = y1 + t * dy - py; if (qx * qx + qy * qy <= rad * rad) this.p(x, y, col);
    }
  }
  poly(pts: number[][], col: Col) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const q of pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) {
      const px = x + 0.5, py = y + 0.5; let ins = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > py) !== (b[1] > py) && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0]) ins = !ins; }
      if (ins) this.p(x, y, col);
    }
  }
}
export function spr(w: number, h: number, fn: (P: Pt) => void): Cv { const P = new Pt(w, h); fn(P); return P.c; }
export function flipH(c: Cv): Cv { const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const g = o.getContext('2d')!; g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(c, 0, 0); return o; }
export function sil(c: Cv, col: string): Cv { const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const g = o.getContext('2d')!; g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, o.width, o.height); return o; }
export function outline(c: Cv, col: string, pad = 1): Cv {
  const o = document.createElement('canvas'); o.width = c.width + pad * 2; o.height = c.height + pad * 2; const g = o.getContext('2d')!; const s = sil(c, col);
  for (let a = -pad; a <= pad; a++) for (let b = -pad; b <= pad; b++) if ((a || b) && (a === 0 || b === 0)) g.drawImage(s, pad + a, pad + b);
  g.drawImage(c, pad, pad); return o;
}
export function scaled(c: Cv, k: number): Cv { const o = document.createElement('canvas'); o.width = Math.round(c.width * k); o.height = Math.round(c.height * k); const g = o.getContext('2d')!; g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, o.width, o.height); return o; }
export function ghostify(c: Cv): Cv {
  const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const g = o.getContext('2d')!;
  g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(170,200,230,.7)'; g.fillRect(0, 0, o.width, o.height);
  g.globalCompositeOperation = 'destination-out'; for (let y = 0; y < o.height; y += 2) g.fillRect(0, y, o.width, 1); return o;
}
const OL = '#0b0a10';

export const T = { VOID: 0, GRASS: 1, DIRT: 2, WHEAT: 3, WATER: 4, WOOD: 5, WALL: 6, STONE: 7, FGROUND: 8, GSOIL: 9, STAIR: 10, FENCE: 11, CARPET: 12, SAND: 13, PIT: 14, DOCK: 15, TILE: 16, IRON: 17, CELLAR: 18 };
export const isSolidTile = (t: number) => t === 0 || t === 6 || t === 4 || t === 11 || t === 17 || t === 14;

// ======================= ЛЮДИ =======================
export interface Look {
  skin: string[]; hair: string[]; hs: string; suit: string[]; shirt: string; tie?: string | null; pants: string[]; shoe: string;
  glass?: string; beard?: string; hat?: string; hatc?: string[]; wide?: boolean; apron?: string;
}
export function human(Lk: Look, dir: number, fr: number, pose = ''): Cv {
  const c = spr(16, 20, (P) => {
    const sk = Lk.skin, hr = Lk.hair, su = Lk.suit, pa = Lk.pants, w = Lk.wide ? 1 : 0;
    const by = fr > 0 ? -1 : 0, al = fr === 1 ? -1 : fr === 2 ? 1 : 0;
    const lift = (i: number) => ((fr === 1 && i === 0) || (fr === 2 && i === 1) ? 1 : 0);
    if (dir < 2) {
      for (let i = 0; i < 2; i++) {
        const x0 = 5 - w + i * (3 + w), ln = 3 - lift(i);
        P.r(x0, 15, 3, ln, pa[0]); P.r(x0 + (i ? 2 : 0), 15, 1, ln, pa[1]); P.r(x0, 15 + ln, 3, 1, Lk.shoe); P.r(x0, 16 + ln, 3, 1, '#17151c');
      }
    } else if (fr === 0 || pose) {
      P.r(6, 15, 4, 3, pa[0]); P.r(8, 15, 1, 3, pa[1]); P.r(5, 18, 6, 1, Lk.shoe); P.r(5, 19, 6, 1, '#17151c');
    } else {
      const a = fr === 1 ? -1 : 1;
      P.r(5 + a * 2, 15, 3, 3, pa[0]); P.r(4 + a * 2, 18, 5, 1, Lk.shoe); P.r(4 + a * 2, 19, 5, 1, '#17151c');
      P.r(8 - a * 2, 15, 3, 2, pa[1]); P.r(8 - a * 2, 17, 4, 1, Lk.shoe); P.r(8 - a * 2, 18, 4, 1, '#17151c');
    }
    const hat = () => {
      const hc = Lk.hatc || [C.wd2, C.wd1];
      if (Lk.hat === 'straw') { P.r(2, 2 + by, 12, 1, hc[0]); P.r(4, 0 + by, 8, 3, hc[0]); P.r(4, 2 + by, 8, 1, hc[1]); P.r(3, 3 + by, 10, 1, hc[1]); }
      else if (Lk.hat === 'cap') { P.r(4, 1 + by, 8, 2, hc[0]); P.r(4, 0 + by, 7, 1, hc[0]); if (dir === 0) P.r(4, 3 + by, 8, 1, hc[1]); else if (dir >= 2) P.r(2, 3 + by, 5, 1, hc[1]); }
      else if (Lk.hat === 'peak') { P.r(4, 0 + by, 8, 3, hc[0]); P.r(4, 2 + by, 8, 1, hc[1]); if (dir === 0) P.r(4, 3 + by, 8, 1, '#111'); else if (dir >= 2) P.r(2, 3 + by, 6, 1, '#111'); P.p(7, 1 + by, C.red); }
      else if (Lk.hat === 'mush') { P.e(8, 2 + by, 7.5, 3, hc[0]); P.r(1, 3 + by, 14, 1, hc[1]); P.p(5, 1 + by, C.n6); P.p(9, 0 + by, C.n6); P.p(11, 2 + by, C.n6); P.p(3, 2 + by, C.n6); }
      else if (Lk.hat === 'beanie') { P.r(4, 0 + by, 8, 3, hc[0]); P.r(4, 2 + by, 8, 1, hc[1]); P.p(8, -1 + by, hc[1]); }
      else if (Lk.hat === 'fedora') { P.r(3, 2 + by, 10, 1, hc[0]); P.r(5, 0 + by, 6, 3, hc[0]); P.r(5, 2 + by, 6, 1, C.red2); }
      else if (Lk.hat === 'scarf') { P.r(4, 1 + by, 8, 3, hc[0]); P.p(4, 4 + by, hc[0]); P.p(11, 4 + by, hc[0]); P.p(6, 2 + by, hc[1]); P.p(9, 3 + by, hc[1]); }
    };
    if (dir === 0) {
      P.r(2 - w, 9 + by + al, 2, 5, su[0]); P.r(12 + w, 9 + by - al, 2, 5, su[0]); P.r(2 - w, 9 + by + al, 1, 5, su[1]); P.r(13 + w, 9 + by - al, 1, 5, su[1]);
      P.r(2 - w, 14 + by + al, 2, 1, sk[0]); P.r(12 + w, 14 + by - al, 2, 1, sk[0]);
      P.r(4 - w, 8 + by, 8 + 2 * w, 7, su[0]); P.r(4 - w, 8 + by, 1, 7, su[1]); P.r(11 + w, 8 + by, 1, 7, su[1]); P.r(4 - w, 14 + by, 8 + 2 * w, 1, su[2]);
      P.r(7, 8 + by, 2, 5, Lk.shirt); P.p(6, 8 + by, Lk.shirt); P.p(9, 8 + by, Lk.shirt); P.p(6, 10 + by, su[2]); P.p(9, 10 + by, su[2]); P.p(6, 9 + by, su[1]); P.p(9, 9 + by, su[1]);
      if (Lk.apron) { P.r(5, 11 + by, 6, 4, Lk.apron); P.p(5, 11 + by, su[1]); }
      P.r(5, 2 + by, 6, 6, sk[0]); P.r(5, 7 + by, 6, 1, sk[1]); P.p(4, 4 + by, sk[1]); P.p(11, 4 + by, sk[1]); P.p(4, 5 + by, sk[1]); P.p(11, 5 + by, sk[1]);
      P.p(6, 5 + by, '#111'); P.p(9, 5 + by, '#111'); P.p(6, 4 + by, sk[1]); P.p(9, 4 + by, sk[1]);
      if (Lk.beard) { P.r(5, 6 + by, 6, 2, Lk.beard); P.p(7, 6 + by, sk[1]); P.p(8, 6 + by, sk[1]); P.r(7, 7 + by, 2, 1, sk[1]); } else { P.r(7, 7 + by, 2, 1, sk[2] || sk[1]); }
      const hs = Lk.hs;
      if (hs !== 'bald') { P.r(5, 1 + by, 6, 2, hr[0]); P.r(4, 2 + by, 8, 1, hr[0]); P.p(4, 3 + by, hr[0]); P.p(11, 3 + by, hr[0]); P.p(7, 1 + by, hr[1]); P.p(9, 2 + by, hr[1]); }
      if (hs === 'short') { P.p(5, 3 + by, hr[0]); P.p(10, 3 + by, hr[0]); P.p(6, 3 + by, hr[1]); }
      if (hs === 'slick') { P.r(6, 0 + by, 5, 1, hr[0]); P.p(8, 1 + by, hr[1]); P.p(5, 3 + by, hr[0]); }
      if (hs === 'long') { P.r(4, 3 + by, 1, 6, hr[0]); P.r(11, 3 + by, 1, 6, hr[0]); P.p(5, 3 + by, hr[0]); P.p(10, 3 + by, hr[0]); P.p(4, 8 + by, hr[1]); }
      if (hs === 'bob') { P.r(4, 3 + by, 1, 4, hr[0]); P.r(11, 3 + by, 1, 4, hr[0]); P.r(5, 3 + by, 3, 1, hr[0]); P.p(10, 3 + by, hr[0]); P.p(9, 3 + by, C.red); }
      if (hs === 'bun') { P.e(8, 0 + by, 2, 1.5, hr[0]); P.p(5, 3 + by, hr[0]); P.p(10, 3 + by, hr[0]); }
      if (Lk.glass === 'round') { P.r(5, 4 + by, 2, 2, C.n6); P.r(9, 4 + by, 2, 2, C.n6); P.p(6, 5 + by, '#111'); P.p(9, 5 + by, '#111'); P.r(5, 4 + by, 2, 1, '#111'); P.r(9, 4 + by, 2, 1, '#111'); P.p(5, 5 + by, '#111'); P.p(10, 5 + by, '#111'); }
      if (Lk.glass === 'sun') { P.r(5, 4 + by, 6, 2, '#111'); P.p(6, 4 + by, C.n4); P.p(9, 4 + by, C.n4); }
      hat();
    } else if (dir === 1) {
      P.r(2 - w, 9 + by + al, 2, 5, su[0]); P.r(12 + w, 9 + by - al, 2, 5, su[0]); P.r(2 - w, 14 + by + al, 2, 1, sk[0]); P.r(12 + w, 14 + by - al, 2, 1, sk[0]);
      P.r(4 - w, 8 + by, 8 + 2 * w, 7, su[0]); P.r(4 - w, 8 + by, 1, 7, su[1]); P.r(11 + w, 8 + by, 1, 7, su[1]); P.r(4 - w, 14 + by, 8 + 2 * w, 1, su[2]); P.r(8, 9 + by, 1, 5, su[1]);
      P.r(5, 2 + by, 6, 6, hr[0]); P.r(4, 3 + by, 8, 4, hr[0]); P.r(5, 1 + by, 6, 1, hr[0]); P.p(6, 3 + by, hr[1]); P.p(9, 4 + by, hr[1]); P.r(6, 7 + by, 4, 1, sk[1]);
      if (Lk.hs === 'bald') { P.r(5, 2 + by, 6, 6, sk[0]); P.r(5, 7 + by, 6, 1, sk[1]); P.p(6, 3 + by, C.n6); }
      if (Lk.hs === 'long') { P.r(4, 3 + by, 8, 7, hr[0]); P.p(6, 7 + by, hr[1]); }
      if (Lk.hs === 'bun') P.e(8, 0 + by, 2, 1.5, hr[0]);
      hat();
    } else {
      P.r(8, 9 + by - al, 2, 5, su[1]); P.r(8, 14 + by - al, 2, 1, sk[0]);
      P.r(5, 8 + by, 6 + w, 7, su[0]); P.r(5, 8 + by, 1, 7, su[1]); P.r(5, 14 + by, 6 + w, 1, su[2]); P.r(5, 8 + by, 1, 4, Lk.shirt);
      if (Lk.apron) P.r(5, 11 + by, 2, 4, Lk.apron);
      if (pose === 'punch') { P.r(0, 10 + by, 6, 2, su[0]); P.r(0, 10 + by, 6, 1, su[1]); P.r(0, 10 + by, 2, 2, sk[0]); }
      else if (pose === 'gun') { P.r(2, 10 + by, 4, 2, su[0]); P.r(1, 10 + by, 1, 2, sk[0]); P.r(-1 < 0 ? 0 : 0, 9 + by, 3, 2, '#17151c'); P.p(0, 9 + by, C.n5); P.p(2, 11 + by, '#17151c'); }
      else if (pose === 'cast') { P.r(4, 6 + by, 2, 4, su[0]); P.r(3, 5 + by, 2, 2, sk[0]); }
      else { P.r(6 + al, 9 + by, 2, 5, su[0]); P.r(6 + al, 9 + by, 1, 5, su[2]); P.r(6 + al, 14 + by, 2, 1, sk[0]); }
      P.r(5, 2 + by, 5, 6, sk[0]); P.p(4, 5 + by, sk[0]); P.p(4, 6 + by, sk[1]); P.r(5, 7 + by, 5, 1, sk[1]); P.p(6, 5 + by, '#111'); P.p(9, 4 + by, sk[1]);
      if (Lk.beard) { P.r(5, 6 + by, 4, 2, Lk.beard); P.p(4, 6 + by, Lk.beard); }
      P.r(5, 1 + by, 6, 2, hr[0]); P.r(8, 3 + by, 3, 4, hr[0]); P.p(6, 1 + by, hr[1]); P.p(9, 2 + by, hr[1]); P.p(5, 3 + by, hr[0]);
      if (Lk.hs === 'bald') { P.r(5, 1 + by, 6, 2, sk[0]); P.r(8, 3 + by, 3, 4, sk[1]); P.p(7, 1 + by, C.n6); }
      if (Lk.hs === 'long') { P.r(9, 3 + by, 3, 7, hr[0]); P.p(10, 8 + by, hr[1]); }
      if (Lk.hs === 'bob') { P.r(8, 3 + by, 3, 5, hr[0]); P.p(6, 2 + by, C.red); }
      if (Lk.hs === 'bun') { P.e(10, 0 + by, 2, 1.5, hr[0]); }
      if (Lk.glass === 'round') { P.r(4, 4 + by, 3, 3, C.n6); P.r(5, 5 + by, 1, 1, '#111'); P.r(4, 4 + by, 3, 1, '#111'); P.r(7, 5 + by, 3, 1, '#111'); }
      if (Lk.glass === 'sun') { P.r(4, 4 + by, 4, 2, '#111'); P.r(7, 4 + by, 3, 1, '#111'); }
      hat();
    }
  });
  return outline(c, OL);
}
export function humanSet(Lk: Look): Cv[][] {
  const S: Cv[][] = [[], [], [], []];
  for (const d of [0, 1, 2]) for (const f of [0, 1, 2]) S[d][f] = human(Lk, d, f);
  S[3] = S[2].map(flipH); return S;
}
const SUITK = [C.n2, C.n1, C.k], SUITL = [C.n5, C.n4, C.n3];
export const LOOKS: Record<string, Look> = {
  norris: { skin: [C.s0, C.s1, C.s2], hair: ['#2a2430', '#4a4458'], hs: 'short', suit: SUITK, shirt: C.n6, tie: C.red, pants: [C.n2, C.n1], shoe: '#222' },
  capri: { skin: [C.s0, C.s1, C.s2], hair: ['#17141c', C.red2], hs: 'bob', suit: SUITL, shirt: C.n1, tie: C.red, pants: [C.n4, C.n3], shoe: C.k, glass: 'sun' },
  chief: { skin: [C.s1, C.s2, C.s3], hair: [C.n5, C.n6], hs: 'bald', suit: [C.n1, C.k, C.k], shirt: C.n5, tie: C.red2, pants: [C.n1, C.k], shoe: C.k, wide: true, beard: C.n5 },
  lili: { skin: [C.s0, C.s1, C.s2], hair: ['#5a3a2a', '#7a5a46'], hs: 'bun', suit: [C.n4, C.n3, C.n2], shirt: C.n6, tie: null, pants: [C.n2, C.n1], shoe: C.k, glass: 'round' },
  farmer: { skin: [C.s1, C.s2, C.s3], hair: ['#6a5a40', C.d3], hs: 'short', suit: ['#5a6a8a', '#3e4a66', '#2c3650'], shirt: '#b09060', tie: null, pants: ['#5a6a8a', '#3e4a66'], shoe: C.wd0, hat: 'straw', hatc: [C.w2, C.w1], beard: '#8a7a5a', wide: true },
  zina: { skin: [C.s0, C.s1, C.s2], hair: [C.n5, C.n4], hs: 'bun', suit: ['#7a4a52', '#5a3038', '#3a1e24'], shirt: C.n5, tie: null, pants: ['#5a3038', '#3a1e24'], shoe: C.wd0, hat: 'scarf', hatc: [C.red2, C.red3] },
  vanya: { skin: [C.s0, C.s1, C.s2], hair: ['#8a6a3a', '#a88a54'], hs: 'short', suit: ['#7a8a5a', '#566a3e', '#3a4a2a'], shirt: C.n6, tie: null, pants: ['#3b4a66', '#2a3650'], shoe: C.wd1, hat: 'cap', hatc: [C.red2, C.blood] },
  hermit: { skin: [C.s1, C.s2, C.s3], hair: [C.n5, C.n6], hs: 'long', suit: ['#7a6a4a', '#5a4a32', '#3a2e1e'], shirt: C.d2, tie: null, pants: ['#5a4a32', '#3a2e1e'], shoe: C.wd0, hat: 'mush', hatc: [C.red, C.red2], beard: C.n6, wide: true },
  wood: { skin: [C.s1, C.s2, C.s3], hair: ['#3a2a22', '#5a463a'], hs: 'short', suit: ['#8a3a3a', '#5e2424', '#3a1414'], shirt: C.n4, tie: null, pants: ['#3a3a4a', '#2a2a36'], shoe: C.wd0, hat: 'beanie', hatc: [C.n3, C.n2], beard: '#3a2a22' },
  fisher: { skin: [C.s1, C.s2, C.s3], hair: [C.n4, C.n5], hs: 'short', suit: ['#d8b84a', '#a88a2a', '#7a6018'], shirt: C.n5, tie: null, pants: ['#3b5a4a', '#2a4034'], shoe: C.wd0, hat: 'cap', hatc: ['#d8b84a', '#a88a2a'], beard: C.n5 },
  watch: { skin: [C.s0, C.s1, C.s2], hair: [C.n4, C.n5], hs: 'short', suit: ['#4a4e5a', '#34363f', '#22242a'], shirt: C.n5, tie: null, pants: ['#34363f', '#22242a'], shoe: C.k, hat: 'peak', hatc: ['#4a4e5a', '#34363f'], beard: C.n4, wide: true },
  clerk: { skin: [C.n5, C.n4, C.n3], hair: [C.n3, C.n4], hs: 'short', suit: [C.n4, C.n3, C.n2], shirt: C.n6, tie: C.red, pants: [C.n3, C.n2], shoe: C.n2, glass: 'round' },
  lady: { skin: [C.s0, C.s1, C.s2], hair: ['#3a3a4a', C.n4], hs: 'long', suit: ['#5a7a6a', '#3e5a4c', '#26382e'], shirt: C.n6, tie: null, pants: ['#3e5a4c', '#26382e'], shoe: C.wd0 },
};

// ======================= МОБЫ =======================
function skullMask(P: Pt, dir: number, by: number, deer: boolean, big = 0) {
  const bone = '#e8e0d0', bone2 = '#b8ae9a', ant = '#6a3e2a', ant2 = '#8a5a3c';
  if (dir === 0) {
    P.r(4, 1 + by, 8, 7, bone); P.r(4, 1 + by, 1, 7, bone2); P.r(11, 1 + by, 1, 7, bone2); P.r(5, 8 + by, 6, 1, bone2);
    P.r(5, 4 + by, 2, 2, '#111'); P.r(9, 4 + by, 2, 2, '#111'); P.p(6, 4 + by, C.red); P.p(9, 4 + by, C.red);
    if (deer) { P.r(7, 6 + by, 2, 3, bone2); P.p(7, 8 + by, '#111'); P.p(8, 8 + by, '#111'); } else { P.p(7, 6 + by, '#111'); P.p(8, 6 + by, '#111'); for (let x = 5; x < 11; x += 2) P.p(x, 8 + by, '#111'); }
    if (deer) { P.l(4, 1 + by, 2, -3 + by, ant); P.l(2, -3 + by, 0, -3 + by, ant); P.l(3, -1 + by, 1, -1 + by, ant2); P.l(11, 1 + by, 13, -3 + by, ant); P.l(13, -3 + by, 15, -3 + by, ant); P.l(12, -1 + by, 14, -1 + by, ant2); }
    else { P.p(6, 1 + by, bone2); P.p(9, 1 + by, bone2); P.r(7, 0 + by, 2, 1, '#5a3a2a'); }
  } else if (dir === 1) {
    P.r(4, 1 + by, 8, 7, bone); P.r(4, 1 + by, 8, 1, bone2); P.l(8, 2 + by, 8, 7 + by, bone2); P.r(6, 8 + by, 4, 1, '#3a2a22');
    if (deer) { P.l(4, 1 + by, 2, -3 + by, ant); P.l(2, -3 + by, 0, -3 + by, ant); P.l(11, 1 + by, 13, -3 + by, ant); P.l(13, -3 + by, 15, -3 + by, ant); }
  } else {
    P.r(5, 1 + by, 7, 7, bone); P.r(11, 1 + by, 1, 7, bone2); P.r(5, 7 + by, 7, 1, bone2); P.r(6, 3 + by, 2, 2, '#111'); P.p(6, 3 + by, C.red);
    if (deer) { P.r(1, 5 + by, 5, 3, bone); P.r(1, 7 + by, 5, 1, bone2); P.p(1, 6 + by, '#111'); P.l(9, 1 + by, 12, -3 + by, ant); P.l(12, -3 + by, 15, -3 + by, ant); P.l(10, -1 + by, 8, -3 + by, ant2); P.l(7, 1 + by, 5, -2 + by, ant); }
    else { P.r(3, 6 + by, 3, 2, bone); P.p(3, 7 + by, '#111'); P.p(4, 7 + by, '#111'); P.p(5, 4 + by, '#111'); }
  }
  void big;
}
function aboBody(P: Pt, dir: number, fr: number, cloth: string, cloth2: string, by: number) {
  const sk = '#8a5a40', sk2 = '#6a4030';
  const lift = (i: number) => ((fr === 1 && i === 0) || (fr === 2 && i === 1) ? 1 : 0);
  if (dir < 2) for (let i = 0; i < 2; i++) { const x0 = 5 + i * 3, ln = 3 - lift(i); P.r(x0, 15, 3, ln, sk); P.r(x0 + (i ? 2 : 0), 15, 1, ln, sk2); P.r(x0, 15 + ln, 3, 1, '#3a2a22'); P.r(x0, 14 + ln, 3, 1, '#d8d0c0'); }
  else { const a = fr === 1 ? -1 : fr === 2 ? 1 : 0; P.r(6 + a, 15, 3, 3, sk); P.r(7 - a, 15, 3, 3, sk2); P.r(5 + a, 18, 4, 1, '#3a2a22'); P.r(7 - a, 18, 4, 1, '#3a2a22'); }
  P.r(4, 8 + by, 8, 6, sk); P.r(4, 8 + by, 1, 6, sk2); P.r(11, 8 + by, 1, 6, sk2);
  P.r(4, 12 + by, 8, 3, cloth); P.r(4, 12 + by, 8, 1, cloth2); for (let x = 4; x < 12; x += 2) P.p(x, 14 + by, cloth2);
  P.l(5, 8 + by, 10, 12 + by, '#d8d0c0');
}
export function abo(kind: string, dir: number, fr: number, pose = ''): Cv {
  const c = spr(16, 20, (P) => {
    const by = fr > 0 ? -1 : 0;
    const cl = kind === 'club' ? [C.pu, C.pu2] : kind === 'archer' ? [C.a1, C.a2] : [C.g1, C.g3];
    aboBody(P, dir, fr, cl[0], cl[1], by);
    const sk = '#8a5a40';
    if (dir < 2) { P.r(2, 9 + by, 2, 4, sk); P.r(12, 9 + by, 2, 4, sk); }
    else P.r(7, 9 + by, 2, 4, sk);
    skullMask(P, dir, by - 0, kind === 'archer' || kind === 'shaman');
    const wx = dir === 2 ? 1 : dir === 3 ? 12 : 13;
    if (kind === 'club') {
      if (dir < 2) { P.r(13, 4 + by, 2, 9, C.wd1); P.r(12, 2 + by, 4, 4, C.wd2); P.p(13, 3 + by, C.n5); P.p(15, 5 + by, C.n5); }
      else { P.r(wx - 1, 2 + by, 3, 3, C.wd2); P.r(wx, 5 + by, 1, 8, C.wd1); }
      if (pose === 'atk') P.r(0, 6, 4, 2, C.wd2);
    } else if (kind === 'archer') {
      P.l(14, 3 + by, 14, 14 + by, C.wd1); P.l(14, 3 + by, 12, 8 + by, C.wd1); P.l(12, 8 + by, 14, 14 + by, C.wd1); P.l(14, 3 + by, 14, 14 + by, C.n5);
      if (dir >= 2) { P.l(1, 9 + by, 15, 9 + by, C.wd2); P.p(0, 9 + by, C.red); }
    } else {
      P.r(13, 2 + by, 1, 13, C.wd1); P.e(13.5, 1.5 + by, 2, 2, '#9cff7a'); P.p(13, 1 + by, C.red); P.p(14, 2 + by, C.red);
    }
  });
  return outline(c, OL);
}
export function zombie(dir: number, fr: number): Cv {
  const c = spr(16, 20, (P) => {
    const by = fr > 0 ? -1 : 0, sk = '#6a5a2a', sk2 = '#4a3e1e', br = '#e8708a', gs = '#6a9a3a';
    const lift = (i: number) => ((fr === 1 && i === 0) || (fr === 2 && i === 1) ? 1 : 0);
    if (dir < 2) for (let i = 0; i < 2; i++) { const x0 = 5 + i * 3, ln = 3 - lift(i); P.r(x0, 15, 3, ln, sk2); P.r(x0, 15 + ln, 3, 2, '#2a2016'); }
    else { const a = fr === 1 ? -1 : 1; P.r(5 + (fr ? a : 0), 15, 3, 4, sk2); P.r(8 - (fr ? a : 0), 15, 3, 4, sk); }
    P.r(4, 8 + by, 8, 7, sk); P.r(4, 8 + by, 1, 7, sk2); P.r(11, 8 + by, 1, 7, sk2); P.r(4, 11 + by, 8, 1, sk2); P.p(6, 13 + by, sk2);
    for (let x = 4; x < 12; x++) P.p(x, 14 + by, x % 2 ? gs : '#4a7a24'); for (let x = 4; x < 12; x += 2) P.p(x, 15 + by, gs);
    if (dir < 2) { P.r(2, 9 + by, 2, 7, sk); P.r(12, 9 + by, 2, 7, sk); P.r(2, 15 + by, 2, 1, '#8a7a3a'); P.r(12, 15 + by, 2, 1, '#8a7a3a'); }
    else { P.r(1, 9 + by, 6, 2, sk); P.r(0, 9 + by, 2, 2, '#8a7a3a'); }
    P.r(4, 1 + by, 8, 7, sk); P.r(4, 1 + by, 1, 7, sk2); P.r(11, 1 + by, 1, 7, sk2);
    P.r(5, 0 + by, 5, 3, br); P.r(6, 0 + by, 2, 1, '#ffb0c0'); P.p(8, 1 + by, '#b84a62'); P.p(10, 1 + by, '#b84a62'); P.p(6, 2 + by, '#b84a62');
    if (dir === 0) { P.p(5, 4 + by, C.n6); P.p(10, 4 + by, C.n6); P.r(7, 5 + by, 3, 2, '#111'); P.p(8, 7 + by, C.red); }
    else if (dir === 2) { P.p(5, 4 + by, C.n6); P.r(5, 6 + by, 2, 2, '#111'); }
    else P.r(5, 4 + by, 6, 3, sk2);
  });
  return outline(c, OL);
}
export function fatZombie(dir: number, fr: number): Cv {
  const c = spr(25, 25, (P) => {
    const by = fr > 0 ? -1 : 0, sk = '#6a5428', sk2 = '#4a3a1c', belly = '#8a7436', gs = '#6a9a3a', br = '#c85a3a';
    P.r(7, 20, 4, 4 - (fr === 1 ? 1 : 0), sk2); P.r(14, 20, 4, 4 - (fr === 2 ? 1 : 0), sk2); P.r(6, 23 - (fr === 1 ? 1 : 0), 6, 2, '#2a2016'); P.r(13, 23 - (fr === 2 ? 1 : 0), 6, 2, '#2a2016');
    P.e(12.5, 15 + by, 10.5, 7.5, sk2); P.e(12.5, 14.5 + by, 9.5, 6.5, sk); P.e(12.5, 16 + by, 6.5, 4.5, belly); P.p(12, 14 + by, sk2); P.l(10, 18 + by, 15, 18 + by, sk2);
    for (let x = 5; x < 20; x++) P.p(x, 21 + by, x % 2 ? gs : '#4a7a24'); for (let x = 6; x < 19; x += 2) P.p(x, 22 + by, gs);
    P.e(3.5, 14 + by, 3, 5, sk); P.e(21.5, 14 + by, 3, 5, sk); P.e(3.5, 19 + by, 2, 2, '#8a7a3a'); P.e(21.5, 19 + by, 2, 2, '#8a7a3a');
    P.e(12.5, 6 + by, 6, 5.5, sk); P.r(7, 5 + by, 1, 4, sk2); P.r(17, 5 + by, 1, 4, sk2);
    P.r(8, 1 + by, 8, 3, br); P.r(9, 1 + by, 3, 1, '#e88a6a'); P.p(14, 2 + by, '#8a3420');
    if (dir !== 1) { P.r(9, 5 + by, 2, 2, C.n6); P.r(14, 5 + by, 2, 2, C.n6); P.p(10, 6 + by, '#111'); P.p(15, 6 + by, '#111'); P.r(11, 8 + by, 4, 3, '#111'); P.r(12, 10 + by, 2, 1, C.red); }
  });
  return outline(c, OL);
}
export function scarecrow(awake: boolean): Cv {
  const c = spr(22, 30, (P) => {
    P.r(10, 8, 2, 22, C.wd1); P.r(10, 8, 1, 22, C.wd2);
    P.r(1, 11, 20, 2, C.wd1); P.r(1, 11, 20, 1, C.wd2);
    // сено на руках
    for (const hx of [0, 19]) { for (let i = 0; i < 4; i++) P.l(hx + 1, 12, hx - 1 + i, 17 + (i % 2), i % 2 ? C.w1 : C.w2); }
    P.r(5, 12, 12, 11, '#5a5a6e'); P.r(5, 12, 12, 1, '#3c3c4c'); P.r(5, 12, 2, 11, '#444458'); P.r(15, 12, 2, 11, '#444458');
    P.r(9, 12, 4, 5, '#c8c0a8'); P.r(10, 13, 2, 8, C.red2); P.p(8, 19, C.w2); P.r(7, 16, 3, 3, C.d2); P.r(13, 18, 3, 3, C.d1);
    for (let x = 5; x < 17; x++) { P.l(x, 23, x + ((x * 7) % 3) - 1, 26 + (x % 3), x % 2 ? C.w1 : C.w2); }
    P.e(11, 7, 5, 5, C.d3); P.r(6, 7, 10, 3, C.d3); P.e(11, 8, 4, 3, C.d2);
    for (const x of [8, 13]) { P.r(x, 5, 2, 2, awake ? C.red : '#111'); if (awake) P.p(x, 4, C.red3); }
    P.l(8, 10, 14, 10, '#111'); for (let x = 8; x <= 14; x += 2) P.l(x, 9, x, 11, '#111');
    P.r(4, 3, 14, 2, '#2c2a36'); P.r(7, -1 < 0 ? 0 : 0, 8, 4, '#2c2a36'); P.r(7, 3, 8, 1, C.red2);
    P.l(5, 8, 3, 11, C.w1); P.l(17, 8, 19, 11, C.w1);
  });
  return outline(c, OL);
}
export function bigAbo(kind: 'chief' | 'digger', dir: number, fr: number): Cv {
  const c = spr(28, 30, (P) => {
    const by = fr > 0 ? -1 : 0;
    if (kind === 'chief') {
      const sk = '#7a4a34', sk2 = '#5a3424', fur = '#8a8a98', fur2 = '#5a5a6a', bone = '#e8e0d0', ant = '#6a3e2a';
      P.r(7, 24, 5, 5 - (fr === 1 ? 1 : 0), sk); P.r(16, 24, 5, 5 - (fr === 2 ? 1 : 0), sk); P.r(6, 28 - (fr === 1 ? 1 : 0), 7, 1, '#2a1e18'); P.r(15, 28 - (fr === 2 ? 1 : 0), 7, 1, '#2a1e18');
      P.r(6, 14 + by, 16, 11, sk); P.r(6, 14 + by, 2, 11, sk2); P.r(20, 14 + by, 2, 11, sk2);
      P.poly([[3, 12 + by], [25, 12 + by], [23, 19 + by], [5, 19 + by]], fur); for (let x = 4; x < 24; x += 2) P.l(x, 14 + by, x - 1, 19 + by, fur2);
      P.r(6, 21 + by, 16, 4, C.pu); P.r(6, 21 + by, 16, 1, C.pu2); P.r(11, 15 + by, 6, 1, bone); for (let x = 10; x < 18; x += 2) P.p(x, 17 + by, bone);
      P.r(1, 15 + by, 5, 8, sk); P.r(22, 15 + by, 5, 8, sk);
      P.e(14, 7 + by, 7, 7, bone); P.r(7, 10 + by, 14, 3, bone); P.r(9, 4 + by, 10, 3, '#cfc6b2');
      P.r(9, 5 + by, 3, 3, '#111'); P.r(16, 5 + by, 3, 3, '#111'); P.p(10, 6 + by, C.red); P.p(17, 6 + by, C.red); P.r(13, 8 + by, 2, 3, '#111'); for (let x = 10; x < 19; x += 2) P.p(x, 12 + by, '#111');
      P.cap(8, 3 + by, 3, -2 + by, 1.2, ant); P.cap(3, -2 + by, 0, 3 + by, 1, ant); P.cap(5, 0 + by, 7, -3 + by, 1, ant); P.cap(20, 3 + by, 25, -2 + by, 1.2, ant); P.cap(25, -2 + by, 27, 3 + by, 1, ant); P.cap(23, 0 + by, 21, -3 + by, 1, ant);
      P.r(25, 4 + by, 3, 16, C.wd1); P.e(26.5, 4 + by, 3.5, 4, C.wd2); P.p(25, 2 + by, C.n5); P.p(28 - 1, 6 + by, C.n5); P.p(24, 5 + by, C.red);
    } else {
      const sk = '#8a8a72', sk2 = '#5a5a4a', coat = '#2c2a36', coat2 = '#1c1a24';
      P.r(8, 24, 4, 5 - (fr === 1 ? 1 : 0), coat2); P.r(16, 24, 4, 5 - (fr === 2 ? 1 : 0), coat2); P.r(7, 28 - (fr === 1 ? 1 : 0), 6, 1, '#111'); P.r(15, 28 - (fr === 2 ? 1 : 0), 6, 1, '#111');
      P.r(6, 12 + by, 16, 14, coat); P.r(6, 12 + by, 2, 14, coat2); P.r(20, 12 + by, 2, 14, coat2); P.r(13, 12 + by, 2, 14, C.n3); for (const y of [15, 19, 23]) P.p(14, y + by, C.w1);
      for (let x = 6; x < 22; x += 3) P.l(x, 26 + by, x - 1, 28, coat);
      P.r(3, 13 + by, 4, 9, coat); P.r(21, 13 + by, 4, 9, coat); P.r(3, 22 + by, 4, 2, sk); P.r(21, 22 + by, 4, 2, sk);
      P.r(10, 3 + by, 9, 9, sk); P.r(10, 3 + by, 1, 9, sk2); P.r(9, 7 + by, 11, 2, sk2); P.r(11, 6 + by, 2, 2, C.red); P.r(16, 6 + by, 2, 2, C.red); P.p(11, 6 + by, C.red3); P.r(12, 10 + by, 5, 1, '#111'); P.l(12, 9 + by, 16, 9 + by, C.n6);
      P.r(7, 3 + by, 15, 2, '#17151c'); P.r(10, -0 + 0, 9, 4 + by, '#17151c'); P.r(10, 2 + by, 9, 1, C.red2);
      P.r(25, 0 + by, 1, 24, C.wd1); P.poly([[23, 22 + by], [28, 22 + by], [27, 28 + by], [24, 28 + by]], C.n4); P.r(23, 22 + by, 5, 1, C.n6);
    }
  });
  return outline(c, OL);
}
export function colossus(rage: number): Cv {
  const c = spr(64, 72, (P) => {
    const r = rng(5);
    // корни
    for (let i = 0; i < 9; i++) { const x = 10 + i * 5.5; P.cap(x, 60, x + (r() - 0.5) * 14, 70, 1.5, C.d0); }
    // тело
    P.e(32, 46, 19, 22, (x, y) => (((x + y * 2) % 7 === 0) ? C.w0 : (x < 22 ? C.d0 : x > 42 ? C.d1 : C.d0)));
    P.e(32, 44, 14, 18, (x, y) => ((y + x) % 5 === 0 ? '#2a2018' : '#1c1814'));
    for (let i = 0; i < 6; i++) { const y = 32 + i * 5; P.l(22, y, 42, y, '#3a3028'); P.l(24, y + 1, 40, y + 1, C.d1); }
    if (rage > 0) { for (let i = 0; i < 5 + rage * 3; i++) { const x = 20 + r() * 24, y = 34 + r() * 24; P.l(x, y, x + (r() - 0.5) * 8, y + 5 + r() * 5, C.red); P.p(x, y, C.red3); } }
    // руки-щупальца из колосьев
    for (const s of [-1, 1]) {
      P.cap(32 + s * 16, 36, 32 + s * 26, 46, 4, C.w0); P.cap(32 + s * 26, 46, 32 + s * 28, 58, 3.5, C.w1); P.cap(32 + s * 28, 58, 32 + s * 24, 66, 3, C.w2);
      for (let k = 0; k < 6; k++) P.l(32 + s * 24, 66, 32 + s * (20 + k * 2.4), 70, k % 2 ? C.w3 : C.w2);
      for (let k = 0; k < 5; k++) P.p(32 + s * (17 + k * 2.2), 38 + k * 4, C.w3);
    }
    // шея, голова-мешок
    P.e(32, 22, 11, 11, (x, y) => (x < 26 ? C.d2 : y > 28 ? C.d1 : C.d3));
    for (let i = 0; i < 5; i++) P.l(26 + i * 3, 12, 25 + i * 3.5, 31, C.d1);
    P.l(24, 28, 40, 28, '#2a2018'); for (let x = 25; x < 40; x += 2) P.l(x, 26, x, 30, '#2a2018');
    // глаз
    P.e(32, 20, 5, 4.5, '#17151c'); P.e(32, 20, 3.5, 3.2, C.red); P.e(32, 20, 1.6, 2.4, '#fff0e0'); P.p(32, 20, '#111'); P.e(31, 18.5, 1, 1, C.red3);
    P.l(27, 14, 37, 15, '#111');
    // корона колосьев
    for (let i = 0; i < 11; i++) {
      const a = -Math.PI * (0.1 + 0.8 * (i / 10)), L = 18 + (i % 2) * 6, x1 = 32 + Math.cos(a) * 11, y1 = 14 + Math.sin(a) * 9, x2 = 32 + Math.cos(a) * L, y2 = 14 + Math.sin(a) * (L - 3);
      P.l(x1, y1, x2, y2, C.w1); P.e(x2, y2, 1.4, 2.2, C.w2); P.p(x2, y2 - 1, C.w3);
    }
    if (rage > 1) { P.e(32, 6, 2, 2, C.red); P.l(32, 9, 32, 4, C.red2); }
    // воротник-тряпьё
    P.poly([[16, 34], [48, 34], [44, 40], [20, 40]], '#c8c0a8'); for (let x = 18; x < 46; x += 4) P.l(x, 40, x + 1, 43, '#c8c0a8'); P.r(30, 36, 4, 12, C.red2);
  });
  return outline(c, OL);
}

// ======================= ПРОП-СПРАЙТЫ =======================
export const ART: Record<string, any> = {};
const shade = (a: string, b: string) => ck(a, b);

function bld() {
  // деревья
  const tree = (v: number) => spr(44, 60, (P) => {
    const r = rng(v * 11 + 3);
    P.e(22, 56, 9, 3, 'rgba(0,0,0,.3)'); P.cap(22, 56, 22, 34, 3.8, C.wd0); P.cap(21, 56, 21, 34, 1.6, C.wd1);
    P.cap(16, 58, 11, 56, 2, C.wd0); P.cap(28, 58, 33, 56, 2, C.wd0);
    for (let i = 0; i < 9; i++) { const x = 22 + (r() - 0.5) * 30, y = 20 + r() * 22, rad = 7 + r() * 5; P.e(x, y, rad, rad * 0.8, (px, py) => ((px - x) / rad + (py - y) / rad > 0.5 ? C.g0 : (px + py) % 4 === 0 ? C.g2 : C.g1)); }
    for (let i = 0; i < 26; i++) P.p(8 + r() * 28, 10 + r() * 28, C.g3);
    for (let i = 0; i < 20; i++) P.p(8 + r() * 28, 14 + r() * 28, '#1a281e');
  });
  ART.tree = [tree(1), tree(2), tree(3)];
  ART.pine = [0, 1].map((v) => spr(30, 60, (P) => {
    P.cap(15, 58, 15, 40, 2.5, C.wd0); P.e(15, 59, 6, 2, 'rgba(0,0,0,.3)');
    for (let i = 0; i < 5; i++) { const y = 46 - i * 9, w = 14 - i * 2.2; P.poly([[15, y - 12], [15 - w, y], [15 + w, y]], (x, yy) => (x < 15 ? C.g0 : (x + yy) % 3 === 0 ? C.g2 : C.g1)); P.l(15 - w, y, 15 + w, y, '#16241a'); }
    if (v) for (let i = 0; i < 12; i++) P.p(6 + (i * 7) % 18, 12 + (i * 11) % 30, C.n6);
  }));
  ART.dead = spr(36, 52, (P) => {
    P.cap(18, 50, 18, 20, 3, C.n2); P.cap(17, 50, 17, 20, 1.2, C.n3); P.cap(18, 32, 5, 14, 1.6, C.n2); P.cap(18, 26, 31, 8, 1.6, C.n2); P.cap(11, 20, 5, 22, 1, C.n2); P.cap(25, 16, 30, 22, 1, C.n2); P.cap(18, 20, 14, 4, 1.3, C.n2); P.cap(5, 14, 2, 8, 1, C.n2);
    P.e(18, 51, 8, 2, 'rgba(0,0,0,.3)');
  });
  ART.grave = [0, 1, 2, 3].map((k) => spr(18, 24, (P) => {
    P.e(9, 21, 8, 2.5, 'rgba(0,0,0,.28)'); P.e(9, 20, 6, 2, C.g1);
    if (k === 0) { P.r(8, 4, 2, 16, C.n4); P.r(4, 8, 10, 2, C.n4); P.r(9, 4, 1, 16, C.n3); P.p(8, 4, C.n6); P.p(4, 8, C.n6); }
    else if (k === 1) { P.r(4, 8, 10, 12, C.n4); P.e(9, 8, 5, 3.5, C.n4); P.r(13, 8, 1, 12, C.n3); P.r(4, 8, 1, 12, C.n5); P.r(6, 12, 6, 1, C.n3); P.r(6, 14, 6, 1, C.n3); P.r(8, 16, 2, 1, C.n3); P.p(7, 8, C.n6); }
    else if (k === 2) { P.r(3, 11, 12, 9, C.n4); P.r(3, 10, 12, 1, C.n5); P.r(14, 11, 1, 9, C.n3); P.r(5, 13, 7, 1, C.n3); P.r(5, 15, 5, 1, C.n3); }
    else { P.poly([[5, 20], [6, 6], [9, 2], [12, 6], [13, 20]], C.n4); P.r(12, 6, 1, 14, C.n3); P.r(8, 8, 2, 1, C.n3); P.p(8, 3, C.n6); P.p(6, 6, C.n5); P.p(10, 6, C.red); }
    for (let i = 0; i < 4; i++) P.p(3 + i * 4, 19 + (i % 2), C.g2);
  }));
  ART.crypt = outline(spr(60, 52, (P) => {
    P.r(4, 18, 52, 32, C.n4); P.r(4, 18, 52, 3, C.n5); P.r(4, 18, 3, 32, C.n5); P.r(53, 18, 3, 32, C.n3);
    P.poly([[0, 20], [30, 2], [60, 20]], C.n3); P.l(0, 20, 30, 2, C.n5); P.l(60, 20, 30, 2, C.n2); P.r(24, 8, 12, 4, C.n2); P.e(30, 14, 4, 4, C.k); P.l(26, 14, 34, 14, C.red); P.l(30, 10, 30, 18, C.red);
    for (let y = 22; y < 50; y += 5) for (let x = 6 + ((y / 5) % 2) * 4; x < 54; x += 8) P.r(x, y, 6, 1, C.n3);
    P.r(22, 30, 16, 20, C.k); P.r(22, 30, 16, 2, C.n2); P.r(30, 32, 1, 18, C.n2); P.p(28, 40, C.red); P.p(32, 40, C.red);
    P.r(8, 36, 8, 14, C.n3); P.r(44, 36, 8, 14, C.n3); P.e(12, 34, 4, 3, C.n3); P.e(48, 34, 4, 3, C.n3);
  }), OL);
  ART.hut = outline(spr(40, 36, (P) => {
    P.r(4, 14, 32, 22, C.wd1); for (let x = 4; x < 36; x += 4) P.r(x, 14, 1, 22, C.wd0); P.poly([[0, 16], [20, 2], [40, 16]], C.n2); P.l(0, 16, 20, 2, C.n4); P.r(6, 22, 8, 8, '#e8d890'); P.r(6, 22, 8, 8, ck('#e8d890', '#f6ecb0')); P.r(6, 25, 8, 1, C.wd0); P.r(10, 22, 1, 8, C.wd0); P.r(22, 20, 10, 16, C.wd0); P.r(23, 21, 8, 14, C.wd1); P.p(29, 28, C.w2);
  }), OL);
  ART.farmhouse = outline(spr(76, 64, (P) => {
    P.r(4, 26, 68, 38, '#c8bfa4'); for (let y = 28; y < 64; y += 4) P.r(4, y, 68, 1, '#b0a688'); P.r(4, 26, 3, 38, '#e0d8c0'); P.r(69, 26, 3, 38, '#8a8068');
    P.poly([[0, 28], [38, 2], [76, 28]], C.red2); for (let i = 0; i < 6; i++) P.l(4 + i * 6, 27 - i * 2, 38, 4 + i * 3, C.blood); P.l(0, 28, 38, 2, C.red); P.l(76, 28, 38, 2, C.blood); P.r(52, 8, 8, 14, C.n3); P.r(52, 8, 8, 2, C.n4);
    for (const x of [12, 48]) { P.r(x, 36, 14, 12, C.n6); P.r(x, 36, 14, 12, C.a2); P.r(x + 6, 36, 2, 12, C.n6); P.r(x, 41, 14, 2, C.n6); P.r(x - 1, 48, 16, 2, C.wd2); }
    P.r(30, 38, 14, 26, C.wd1); P.r(31, 39, 12, 25, C.wd2); P.r(37, 39, 1, 25, C.wd0); P.p(34, 52, C.w2); P.p(40, 52, C.w2);
  }), OL);
  ART.barn = outline(spr(84, 66, (P) => {
    P.r(2, 24, 80, 42, C.red2); for (let x = 2; x < 82; x += 5) P.r(x, 24, 1, 42, C.blood);
    P.poly([[0, 26], [42, 0], [84, 26]], C.red2); P.l(0, 26, 42, 0, C.n6); P.l(84, 26, 42, 0, C.n5); for (let x = 8; x < 78; x += 5) P.l(x, 26 - Math.abs(42 - x) * 0.6 + 5, x, 26, C.blood);
    P.r(24, 30, 36, 36, C.red); P.r(24, 30, 36, 36, ck(C.red, C.red2)); P.r(24, 30, 36, 2, C.n6); P.r(24, 64, 36, 2, C.n6); P.r(24, 30, 2, 36, C.n6); P.r(58, 30, 2, 36, C.n6); P.l(24, 32, 58, 64, C.n6); P.l(58, 32, 24, 64, C.n6); P.r(41, 30, 2, 36, C.n6);
    P.r(36, 8, 12, 10, C.k); P.r(36, 8, 12, 1, C.n6);
  }), OL);
  ART.haystack = outline(spr(24, 20, (P) => {
    P.e(12, 14, 11, 6, C.w0); P.e(12, 10, 9, 8, (x, y) => ((x + y * 2) % 5 === 0 ? C.w3 : (x < 10 ? C.w1 : C.w2))); P.l(6, 6, 18, 6, C.w0); P.l(5, 11, 19, 11, C.w0);
  }), OL);
  ART.van = outline(spr(56, 32, (P) => {
    P.r(2, 6, 52, 20, C.n6); P.r(2, 6, 52, 2, C.w); P.r(2, 22, 52, 4, C.n3); P.r(38, 8, 16, 10, C.n1); P.r(39, 9, 14, 8, C.a2); P.l(40, 16, 44, 10, C.n6);
    P.r(5, 10, 30, 10, C.n2); P.r(7, 12, 8, 6, C.k); P.r(18, 12, 14, 2, C.red); P.r(18, 16, 10, 1, C.n5); P.r(2, 19, 52, 2, C.red);
    P.e(13, 27, 5, 5, C.k); P.e(13, 27, 2.4, 2.4, C.n4); P.e(43, 27, 5, 5, C.k); P.e(43, 27, 2.4, 2.4, C.n4); P.r(52, 20, 3, 3, C.w3); P.r(1, 12, 2, 3, C.red);
  }), OL);
  ART.tractor = outline(spr(40, 28, (P) => {
    P.r(10, 10, 24, 8, C.red2); P.r(24, 2, 10, 10, C.n2); P.r(25, 3, 8, 6, C.a2); P.r(4, 12, 8, 4, C.red); P.e(11, 22, 7, 6, C.k); P.e(11, 22, 3, 3, C.n3); P.e(31, 23, 5, 5, C.k); P.e(31, 23, 2, 2, C.n3); P.r(8, 6, 2, 8, C.n4);
    for (let i = 0; i < 6; i++) P.p(8 + i * 5, 17, C.d2);
  }), OL);
  ART.lamp = spr(12, 40, (P) => {
    P.r(5, 8, 2, 30, C.n2); P.r(6, 8, 1, 30, C.n3); P.r(3, 37, 6, 3, C.n2); P.r(2, 2, 8, 7, C.n1); P.r(3, 3, 6, 5, '#f8f0c8'); P.r(3, 3, 6, 2, C.w); P.r(1, 1, 10, 2, C.n2); P.r(3, 0, 6, 1, C.n3);
  });
  ART.rock = [0, 1].map((v) => spr(18, 14, (P) => { P.e(9, 10, 8, 4, 'rgba(0,0,0,.25)'); P.e(9, 8, 7, 5, (x, y) => ((x - 9) / 7 + (y - 8) / 5 > 0.4 ? C.n3 : (x + y) % 5 === 0 ? C.n5 : C.n4)); if (v) P.e(5, 7, 3, 3, C.n3); P.p(10, 4, C.n6); }));
  ART.bush = spr(18, 14, (P) => { P.e(9, 10, 8, 3, 'rgba(0,0,0,.25)'); for (let i = 0; i < 4; i++) P.e(5 + i * 3, 8, 4, 4, (x, y) => ((x + y) % 3 === 0 ? C.g2 : C.g1)); for (let i = 0; i < 5; i++) P.p(3 + i * 3, 4 + (i % 2) * 2, C.g3); });
  ART.reeds = spr(14, 18, (P) => { for (let i = 0; i < 5; i++) { const x = 2 + i * 2.5; P.l(x, 17, x + (i % 2 ? 1 : -1), 4 + (i % 3) * 2, C.g2); if (i % 2) P.r(x, 3 + (i % 3), 2, 4, C.d1); } });
  ART.tent = outline(spr(48, 40, (P) => {
    P.poly([[2, 38], [24, 2], [46, 38]], C.d1); P.poly([[24, 2], [46, 38], [24, 38]], C.d0); P.l(2, 38, 24, 2, C.d3); for (let i = 0; i < 6; i++) P.l(8 + i * 6, 38 - i * 2, 24, 2 + i, '#3a2a1e');
    P.poly([[19, 38], [24, 18], [29, 38]], C.k); P.cap(24, 2, 24, -4, 1, C.wd1); P.r(10, 20, 4, 4, C.red); P.r(34, 24, 4, 4, C.pu); P.l(16, 14, 32, 14, C.n5);
  }), OL);
  ART.totem = outline(spr(16, 44, (P) => {
    P.r(5, 4, 6, 38, C.wd1); P.r(5, 4, 2, 38, C.wd2); for (let i = 0; i < 3; i++) { const y = 6 + i * 11; P.r(3, y, 10, 8, i === 1 ? C.red2 : C.wd2); P.r(5, y + 2, 2, 2, '#111'); P.r(9, y + 2, 2, 2, '#111'); P.r(6, y + 5, 4, 1, '#111'); }
    P.l(2, 6, 0, 0, C.n5); P.l(14, 6, 16, 0, C.n5);
  }), OL);
  ART.palisade = outline(spr(16, 28, (P) => {
    for (let i = 0; i < 4; i++) { const x = i * 4; P.r(x, 6 + (i % 2) * 2, 3, 22, C.wd2); P.r(x, 6 + (i % 2) * 2, 1, 22, C.wd3); P.poly([[x, 6 + (i % 2) * 2], [x + 1.5, 1 + (i % 2) * 2], [x + 3, 6 + (i % 2) * 2]], C.wd2); }
    P.r(0, 12, 16, 2, C.wd0); P.r(0, 21, 16, 2, C.wd0); P.e(8, 8, 3, 3, '#e8e0d0'); P.p(7, 8, '#111'); P.p(9, 8, '#111');
  }), OL);
  ART.skullpole = outline(spr(10, 28, (P) => { P.r(4, 8, 2, 20, C.wd1); P.e(5, 6, 4, 4, '#e8e0d0'); P.p(3, 6, '#111'); P.p(6, 6, '#111'); P.r(4, 9, 3, 1, '#111'); }), OL);
  ART.gate = [0, 1].map((open) => outline(spr(52, 30, (P) => {
    P.r(0, 2, 5, 28, C.wd1); P.r(47, 2, 5, 28, C.wd1); P.r(0, 2, 2, 28, C.wd2); P.r(47, 2, 2, 28, C.wd2);
    if (!open) { P.r(5, 8, 42, 18, C.wd2); for (let x = 6; x < 46; x += 6) P.r(x, 8, 1, 18, C.wd0); P.l(5, 9, 46, 25, C.wd0); P.l(5, 25, 46, 9, C.wd0); P.r(5, 8, 42, 2, C.wd1); P.r(5, 24, 42, 2, C.wd1); P.r(22, 14, 8, 6, C.n3); P.r(24, 16, 4, 4, C.k); P.r(23, 13, 6, 1, C.n5); }
    else { P.r(5, 8, 6, 18, C.wd2); P.r(41, 8, 6, 18, C.wd2); P.r(5, 8, 6, 2, C.wd1); P.r(41, 8, 6, 2, C.wd1); }
    P.r(0, 0, 52, 3, C.wd0);
  }), OL));
  ART.irongate = [0, 1].map((open) => outline(spr(52, 36, (P) => {
    P.r(0, 0, 6, 36, C.n3); P.r(46, 0, 6, 36, C.n3); P.e(3, 0, 4, 4, C.n4); P.e(49, 0, 4, 4, C.n4); P.r(0, 0, 2, 36, C.n4);
    if (!open) { for (let x = 7; x < 46; x += 4) { P.r(x, 6, 1, 28, C.n2); P.poly([[x - 1, 6], [x + 0.5, 1], [x + 2, 6]], C.n2); } P.r(6, 14, 40, 2, C.n2); P.r(6, 26, 40, 2, C.n2); P.e(26, 20, 6, 6, C.n1); P.e(26, 20, 4, 4, C.red2); P.p(26, 20, C.red3); }
    else { for (let x = 7; x < 14; x += 4) P.r(x, 6, 1, 28, C.n2); for (let x = 38; x < 46; x += 4) P.r(x, 6, 1, 28, C.n2); }
  }), OL));
  ART.campfire = spr(20, 12, (P) => { P.e(10, 8, 9, 3, 'rgba(0,0,0,.3)'); for (let i = 0; i < 8; i++) P.e(10 + Math.cos(i * 0.8) * 7, 8 + Math.sin(i * 0.8) * 2.6, 2, 1.6, C.n3); P.cap(5, 9, 15, 6, 1.4, C.wd1); P.cap(15, 9, 5, 6, 1.4, C.wd0); });
  ART.boat = outline(spr(34, 16, (P) => { P.poly([[0, 4], [34, 4], [28, 14], [6, 14]], C.wd1); P.r(0, 4, 34, 2, C.wd3); P.r(8, 8, 18, 1, C.wd0); P.cap(14, 2, 30, -4, 0.7, C.wd2); }), OL);
  // интерьер
  ART.desk = outline(spr(64, 30, (P) => {
    P.r(0, 6, 64, 10, C.wd2); P.r(0, 6, 64, 2, C.wd3); P.r(0, 16, 64, 14, C.wd1); P.r(0, 16, 64, 2, C.wd0); for (let x = 4; x < 60; x += 14) { P.r(x, 20, 10, 8, C.wd0); P.r(x + 4, 23, 2, 1, C.w2); }
    P.r(8, 0, 12, 8, C.n2); P.r(9, 1, 10, 6, '#b8d8c0'); P.r(12, 8, 6, 1, C.n2); P.r(40, 3, 8, 4, C.n6); P.r(52, 2, 4, 5, C.red); P.r(53, 1, 2, 1, C.n6); P.r(28, 4, 6, 3, C.n4);
  }), OL);
  ART.plant = outline(spr(18, 30, (P) => {
    P.r(4, 20, 10, 9, C.n3); P.r(3, 19, 12, 2, C.n4); P.r(4, 27, 10, 2, C.n2); for (const [x2, y2] of [[3, 4], [15, 5], [9, 1], [2, 11], [16, 11], [6, 8], [12, 8]]) { P.cap(9, 19, x2, y2, 1.2, C.g1); P.e(x2, y2, 3, 2, C.g2); }
  }), OL);
  ART.couch = outline(spr(40, 24, (P) => {
    P.r(1, 3, 38, 11, C.n3); P.r(1, 3, 38, 2, C.n4); P.r(0, 10, 5, 13, C.n2); P.r(35, 10, 5, 13, C.n2); P.r(5, 12, 30, 8, C.n4); P.r(5, 12, 30, 1, C.n5); P.r(19, 12, 1, 8, C.n3); P.r(9, 5, 7, 5, C.red2); P.r(24, 5, 7, 5, C.n5);
  }), OL);
  ART.coffee = outline(spr(16, 30, (P) => { P.r(1, 2, 14, 26, C.n2); P.r(1, 2, 14, 3, C.n3); P.r(3, 6, 10, 8, C.k); P.r(4, 7, 8, 3, C.red); P.r(5, 16, 6, 2, C.n1); P.r(4, 19, 8, 6, C.k); P.r(6, 21, 4, 4, C.n6); P.r(0, 27, 16, 2, C.n1); }), OL);
  ART.bookcase = outline(spr(28, 36, (P) => {
    P.r(0, 0, 28, 36, C.wd1); P.r(1, 1, 26, 34, C.wd0); const cols = [C.red2, C.n4, C.a1, C.d2, C.g1, C.n5, C.pu];
    for (let s = 0; s < 4; s++) { const y = 2 + s * 8; P.r(1, y + 6, 26, 2, C.wd2); for (let x = 2; x < 26;) { const w = 2 + ((x * 7 + s) % 3), h = 4 + ((x + s) % 3); P.r(x, y + 6 - h, w, h, cols[(x + s * 3) % cols.length]); x += w + 1; } }
  }), OL);
  ART.bed = outline(spr(28, 24, (P) => { P.r(0, 4, 28, 18, C.wd1); P.r(1, 8, 26, 12, C.n5); P.r(1, 8, 26, 2, C.n6); P.r(1, 11, 8, 6, C.n6); P.r(10, 12, 17, 8, C.red2); P.r(0, 2, 3, 22, C.wd0); P.r(25, 2, 3, 22, C.wd0); }), OL);
  ART.table = outline(spr(28, 22, (P) => { P.r(0, 4, 28, 6, C.wd2); P.r(0, 4, 28, 1, C.wd3); P.r(2, 10, 3, 11, C.wd0); P.r(23, 10, 3, 11, C.wd0); P.r(10, 2, 3, 3, C.n6); P.r(16, 3, 4, 2, C.n5); }), OL);
  ART.stove = outline(spr(18, 26, (P) => { P.r(1, 4, 16, 20, C.n2); P.r(1, 4, 16, 3, C.n3); P.r(4, 11, 10, 8, C.k); P.r(5, 13, 8, 4, C.red2); P.p(7, 14, C.w2); P.r(7, 0, 4, 5, C.n3); P.r(3, 8, 2, 1, C.n5); P.r(13, 8, 2, 1, C.n5); }), OL);
  ART.mirror = outline(spr(18, 32, (P) => { P.r(1, 1, 16, 28, C.wd1); P.r(3, 3, 12, 24, C.n5); P.l(4, 24, 13, 6, C.n6); P.l(6, 25, 14, 10, C.n6); P.r(2, 29, 14, 2, C.wd0); P.r(8, 12, 2, 6, C.red); }), OL);
  ART.chest = outline(spr(18, 16, (P) => { P.r(1, 5, 16, 9, C.wd1); P.r(1, 2, 16, 5, C.wd2); P.r(1, 7, 16, 1, C.n3); P.r(8, 6, 2, 4, C.w1); P.r(1, 2, 16, 1, C.wd3); P.r(0, 12, 18, 2, C.wd0); }), OL);
  ART.crate = outline(spr(18, 20, (P) => { P.r(1, 2, 16, 16, C.wd2); P.r(3, 4, 12, 12, C.wd1); P.l(3, 4, 14, 15, C.wd2); P.l(14, 4, 3, 15, C.wd2); P.r(1, 2, 16, 2, C.wd3); }), OL);
  ART.barrel = outline(spr(14, 22, (P) => { P.r(1, 3, 12, 17, C.wd1); P.e(7, 3, 6, 2.2, C.wd2); P.r(1, 7, 12, 2, C.n3); P.r(1, 14, 12, 2, C.n3); P.r(2, 4, 2, 15, C.wd2); P.e(7, 20, 6, 1.8, C.wd0); }), OL);
  ART.chair = outline(spr(12, 16, (P) => { P.r(2, 1, 8, 6, C.wd1); P.r(2, 7, 8, 3, C.wd2); P.r(2, 10, 1, 5, C.wd0); P.r(9, 10, 1, 5, C.wd0); }), OL);
  ART.candle = spr(8, 12, (P) => { P.r(2, 5, 4, 6, C.n6); P.r(1, 10, 6, 2, C.n3); P.r(3, 3, 1, 2, C.k); });
  ART.roots = outline(spr(40, 44, (P) => { const r = rng(9); for (let i = 0; i < 7; i++) P.cap(20 + (r() - 0.5) * 6, 0, 20 + (r() - 0.5) * 34, 40, 2 - i * 0.15, i % 2 ? C.d0 : C.d1); for (let i = 0; i < 12; i++) P.p(8 + r() * 24, r() * 40, C.red); }), OL);
  ART.altar = outline(spr(40, 30, (P) => { P.r(2, 10, 36, 18, C.n2); P.r(2, 10, 36, 3, C.n4); P.r(4, 28, 32, 2, C.k); P.l(20, 12, 20, 26, C.red); P.l(13, 18, 27, 18, C.red); P.e(20, 5, 4, 4, C.red2); P.p(20, 4, C.red3); }), OL);
  ART.grain = spr(10, 8, (P) => { P.e(5, 5, 4, 2.5, C.w1); P.p(5, 3, C.w3); });
  ART.paper = spr(10, 8, (P) => { P.r(1, 1, 8, 6, C.n6); P.l(2, 3, 7, 3, C.n3); P.l(2, 5, 6, 5, C.n3); P.p(7, 5, C.red); });
  // вороны
  ART.crowPerch = outline(spr(8, 8, (P) => { P.e(4, 4, 3, 2.5, C.k); P.e(6, 2, 1.6, 1.6, C.k); P.p(7, 2, C.w2); P.p(6, 1, C.n5); P.l(1, 5, 0, 7, C.k); P.l(3, 6, 3, 7, C.n3); }), 'rgba(255,255,255,.0)');
  ART.crowFly = [0, 1].map((f) => spr(12, 8, (P) => { P.e(6, 4, 2.6, 1.6, C.k); P.p(9, 3, C.k); P.p(10, 3, C.w2); if (f) { P.l(5, 4, 1, 1, C.k); P.l(7, 4, 11, 1, C.k); } else { P.l(5, 4, 1, 6, C.k); P.l(7, 4, 11, 6, C.k); } }));
  ART.bat = [0, 1, 2].map((f) => spr(11, 7, (P) => { P.e(5.5, 3.5, 1.6, 1.8, '#2a2438'); P.p(4, 1, '#2a2438'); P.p(7, 1, '#2a2438'); P.p(4, 3, C.red); P.p(7, 3, C.red); const w = [[-1, 0], [1, 2], [2, 4]][f]; P.l(4, 3, 0, 3 + w[0] - 1, '#3a3450'); P.l(4, 4, 0, 4 + w[1], '#2a2438'); P.l(7, 3, 11, 3 + w[0] - 1, '#3a3450'); P.l(7, 4, 11, 4 + w[1], '#2a2438'); }));
  ART.fish = outline(spr(10, 16, (P) => { P.e(5, 8, 3.5, 6, (x, y) => (y > 9 ? '#8aa0a8' : '#5a7a84')); P.e(5, 3, 3, 3, '#5a7a84'); P.p(3, 3, C.w3); P.p(7, 3, C.w3); P.r(4, 5, 3, 1, '#111'); P.l(5, 13, 2, 16, '#3a5a64'); P.l(5, 13, 8, 16, '#3a5a64'); P.l(2, 7, 0, 10, '#3a5a64'); P.l(8, 7, 10, 10, '#3a5a64'); P.l(5, 0, 5, 3, C.red2); }), OL);
  // стенные декоры
  ART.window = spr(20, 22, (P) => { P.r(0, 0, 20, 22, C.n2); P.r(2, 2, 16, 18, C.n3); P.r(3, 3, 14, 16, '#7ab0cc'); P.r(3, 3, 14, 5, '#b8dcea'); P.r(9, 3, 2, 16, C.n2); P.r(3, 10, 14, 1, C.n2); P.l(4, 17, 8, 12, C.n6); });
  ART.windowN = spr(20, 22, (P) => { P.r(0, 0, 20, 22, C.n1); P.r(2, 2, 16, 18, C.n2); P.r(3, 3, 14, 16, '#16202e'); P.r(9, 3, 2, 16, C.n1); P.r(3, 10, 14, 1, C.n1); P.p(5, 6, C.n6); P.p(14, 5, C.n6); P.e(13, 8, 2, 2, C.n5); });
  ART.poster = spr(14, 18, (P) => { P.r(0, 0, 14, 18, C.n6); P.r(1, 1, 12, 16, C.n5); P.e(7, 7, 4, 4, C.k); P.p(5, 6, C.red); P.p(9, 6, C.red); P.r(4, 12, 6, 1, C.k); P.r(3, 14, 8, 1, C.n3); });
  ART.logo = spr(40, 18, (P) => { P.r(0, 0, 40, 18, C.k); P.r(1, 1, 38, 16, C.n1); P.e(10, 9, 6, 6, C.n6); P.e(10, 9, 3.5, 3.5, C.k); P.e(10, 9, 1.5, 1.5, C.red); const M: any = { Б: ['###', '#..', '##.', '#.#', '##.'], С: ['###', '#..', '#..', '#..', '###'], Х: ['#.#', '#.#', '.#.', '#.#', '#.#'] }; [...'БСХ'].forEach((ch, i) => M[ch].forEach((row: string, j: number) => [...row].forEach((v, k) => { if (v === '#') P.p(20 + i * 5 + k, 6 + j, C.n6); }))); });
  ART.board = spr(40, 26, (P) => { P.r(0, 0, 40, 26, C.wd1); P.r(2, 2, 36, 22, '#d8d2bc'); for (let i = 0; i < 7; i++) { P.p(6 + (i * 5) % 28, 5 + (i * 7) % 16, C.red); } P.l(8, 6, 20, 14, C.red2); P.l(20, 14, 33, 8, C.red2); P.l(20, 14, 26, 21, C.red2); P.r(15, 17, 8, 4, C.n3); });
  ART.clock = spr(14, 14, (P) => { P.e(7, 7, 6.5, 6.5, C.k); P.e(7, 7, 5.5, 5.5, C.n6); P.l(7, 7, 7, 3, C.k); P.l(7, 7, 10, 8, C.red); });
  ART.painting = spr(20, 24, (P) => { P.r(0, 0, 20, 24, C.wd2); P.r(2, 2, 16, 20, C.n2); P.e(10, 10, 5, 6, C.n5); P.r(5, 16, 10, 6, C.n1); P.p(8, 9, C.k); P.p(12, 9, C.k); P.r(9, 13, 2, 1, C.red2); });
}
let built = false;
export function buildArt() { if (built) return; built = true; bld(); }

// ======================= ТАЙЛЫ =======================
const tcache: Record<string, Cv> = {};
export function tileImg(t: number, x: number, y: number, face = false): Cv {
  const v = Math.floor(hash2(x, y, t) * 4);
  const key = t + ':' + v + ':' + (face ? 1 : 0);
  if (tcache[key]) return tcache[key];
  const r = rng(v * 31 + t * 7);
  const c = spr(16, 16, (P) => {
    const sp = (n: number, cols: string[]) => { for (let i = 0; i < n; i++) P.p(r() * 16, r() * 16, cols[Math.floor(r() * cols.length)]); };
    switch (t) {
      case T.GRASS: P.r(0, 0, 16, 16, '#7a9a68'); sp(22, ['#88a875', '#6a8a5a', '#8cae7a']); for (let i = 0; i < 4; i++) { const px = r() * 14, py = r() * 13; P.p(px, py, '#a8c890'); P.p(px, py + 1, '#5a7a4c'); } break;
      case T.DIRT: P.r(0, 0, 16, 16, '#a89070'); sp(26, ['#b8a080', '#98805e', '#c4aa88']); for (let i = 0; i < 3; i++) P.r(r() * 12, r() * 14, 3, 1, '#8a7252'); break;
      case T.WHEAT: P.r(0, 0, 16, 16, '#9a8458'); sp(20, ['#8a7448', '#aa9468', '#7a6640']); break;
      case T.WOOD: P.r(0, 0, 16, 16, C.wd2); P.r(0, 3, 16, 1, C.wd1); P.r(0, 7, 16, 1, C.wd1); P.r(0, 11, 16, 1, C.wd1); P.r(0, 15, 16, 1, C.wd1); P.r((v * 5) % 12 + 2, 0, 1, 3, C.wd1); P.r((v * 7) % 12 + 2, 8, 1, 3, C.wd1); sp(10, [C.wd3, C.wd1]); break;
      case T.STONE: P.r(0, 0, 16, 16, '#8a8a98'); P.r(0, 7, 16, 1, '#6a6a78'); P.r(7, 0, 1, 8, '#6a6a78'); P.r(12, 8, 1, 8, '#6a6a78'); P.r(0, 0, 16, 1, '#a4a4b2'); sp(14, ['#9a9aa8', '#7a7a88']); break;
      case T.FGROUND: P.r(0, 0, 16, 16, '#3a4a3a'); sp(30, ['#2e3c2e', '#46584a', '#4a5a3e']); for (let i = 0; i < 2; i++) { P.p(r() * 15, r() * 15, '#6a5a3a'); } break;
      case T.GSOIL: P.r(0, 0, 16, 16, '#5a5e58'); sp(28, ['#4a4e48', '#6c706a', '#444842']); P.p(r() * 14, r() * 14, '#7a8a6a'); break;
      case T.CELLAR: P.r(0, 0, 16, 16, '#3a342e'); sp(26, ['#2a2420', '#4a423a', '#5a3a30']); if (v === 0) P.l(2, 10, 12, 14, '#2a1410'); break;
      case T.SAND: P.r(0, 0, 16, 16, '#c8b890'); sp(22, ['#d4c4a0', '#b8a880', '#e0d0b0']); break;
      case T.TILE: P.r(0, 0, 16, 16, ((x + y) & 1) ? '#d8d8e2' : '#a8a8b8'); P.r(0, 0, 16, 1, 'rgba(255,255,255,.4)'); P.r(0, 0, 1, 16, 'rgba(255,255,255,.3)'); P.r(0, 15, 16, 1, 'rgba(0,0,0,.18)'); break;
      case T.CARPET: P.r(0, 0, 16, 16, C.red2); P.r(0, 0, 16, 1, C.red); P.r(0, 15, 16, 1, C.blood); sp(8, [C.red, C.blood]); if (x % 3 === 0) { P.r(7, 7, 2, 2, C.n6); } break;
      case T.DOCK: P.r(0, 0, 16, 16, C.wd2); for (let k = 0; k < 16; k += 4) { P.r(0, k, 16, 1, C.wd0); P.r(0, k + 1, 16, 1, C.wd3); } P.p(2, 2, C.n3); P.p(13, 2, C.n3); P.p(2, 10, C.n3); P.p(13, 10, C.n3); break;
      case T.STAIR: P.r(0, 0, 16, 16, C.wd1); for (let k = 0; k < 16; k += 4) { P.r(0, k, 16, 2, C.wd3); P.r(0, k + 2, 16, 2, C.wd0); } P.r(0, 0, 2, 16, C.wd0); P.r(14, 0, 2, 16, C.wd0); break;
      case T.PIT: P.r(0, 0, 16, 16, '#050408'); break;
      case T.FENCE: P.r(0, 0, 16, 16, '#7a9a68'); sp(10, ['#88a875', '#6a8a5a']); P.r(0, 6, 16, 2, C.wd1); P.r(0, 11, 16, 2, C.wd1); for (let k = 1; k < 16; k += 5) { P.r(k, 2, 3, 13, C.wd3); P.r(k + 2, 2, 1, 13, C.wd2); P.p(k + 1, 1, C.wd3); } break;
      case T.IRON: P.r(0, 0, 16, 16, '#5a5e58'); sp(10, ['#4a4e48', '#6c706a']); P.r(0, 8, 16, 1, C.n2); P.r(0, 13, 16, 1, C.n2); for (let k = 1; k < 16; k += 4) { P.r(k, 3, 1, 12, C.n1); P.poly([[k - 1, 4], [k + 0.5, 0], [k + 2, 4]], C.n1); P.p(k, 1, C.n4); } break;
      case T.WALL:
        if (face) { P.r(0, 0, 16, 16, '#9c9cae'); P.r(0, 0, 16, 2, '#c8c8d8'); for (let k = 3; k < 16; k += 5) { P.r(0, k, 16, 1, '#7c7c8e'); P.r(((k / 5) | 0) % 2 ? 4 : 10, k - 5 < 0 ? 0 : k - 5, 1, 5, '#7c7c8e'); } P.r(0, 14, 16, 2, '#5a5a6c'); sp(8, ['#aaaabc', '#8a8a9c']); }
        else { P.r(0, 0, 16, 16, '#2e2e3a'); sp(10, ['#383846', '#262632']); }
        break;
      default: P.r(0, 0, 16, 16, C.k);
    }
  });
  tcache[key] = c; return c;
}
// пшеница: нижняя часть статична, верхняя гнётся
const wcache: Cv[] = [];
export function wheatImg(v: number): Cv {
  if (wcache[v]) return wcache[v];
  const r = rng(v * 13 + 5);
  const c = spr(16, 24, (P) => {
    for (let i = 0; i < 7; i++) {
      const x = 1 + i * 2 + (r() * 2 | 0), top = 1 + (r() * 6 | 0), lean = (r() - 0.5) * 2.4;
      for (let y = 23; y > top + 3; y--) { const xx = x + lean * ((23 - y) / 22); P.p(xx, y, y > 19 ? C.w0 : (i % 2 ? C.w1 : C.w0)); }
      const hx = x + lean * ((23 - top) / 22);
      for (let k = 0; k < 6; k++) { P.p(hx + (k % 2 ? 1 : 0), top + k * 0.9, k % 2 ? C.w2 : C.w1); }
      P.p(hx, top - 1, C.w3); P.p(hx + 1, top + 1, C.w3);
      P.p(hx - 1, top + 2, C.w1);
    }
  });
  wcache[v] = c; return c;
}
export function tuftImg(): Cv { if (!ART.tuft) ART.tuft = spr(5, 5, (P) => { P.l(0, 4, 1, 0, '#6a8a5a'); P.l(2, 4, 2, 0, '#8cae7a'); P.l(4, 4, 3, 1, '#6a8a5a'); }); return ART.tuft; }
