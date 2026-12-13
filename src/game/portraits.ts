import { C } from './util';
import { spr, outline, Cv, Pt } from './art';

export interface PSpec {
  skin: string[]; hair?: string[]; hs?: string; hat?: string; hatc?: string[]; glass?: string; beard?: string; stache?: string;
  brow?: string; mouth?: string; suit: string[]; shirt: string; tie?: string; mask?: string; bags?: boolean; scar?: boolean; wide?: boolean;
  lipstick?: boolean; eye?: string; ghost?: boolean; cheeks?: boolean; collar?: string;
}
const SK = [C.s0, C.s1, C.s2];
export const PSPECS: Record<string, PSpec> = {
  norris: { skin: SK, hair: ['#2a2430', '#4a4458'], hs: 'short', suit: [C.n2, C.n1, C.k], shirt: C.n6, tie: C.red, brow: '#1a1620', mouth: 'flat', bags: true },
  capri: { skin: SK, hair: ['#17141c', C.red2], hs: 'bob', suit: [C.n5, C.n4, C.n3], shirt: C.n1, tie: C.red, glass: 'sun', mouth: 'smirk', lipstick: true, brow: '#17141c' },
  chief: { skin: [C.s1, C.s2, C.s3], hair: [C.n5, C.n6], hs: 'bald', suit: [C.n1, C.k, C.k], shirt: C.n5, tie: C.red2, stache: C.n5, brow: C.n5, mouth: 'frown', bags: true, wide: true },
  lili: { skin: SK, hair: ['#5a3a2a', '#7a5a46'], hs: 'bun', suit: [C.n4, C.n3, C.n2], shirt: C.n6, glass: 'round', mouth: 'smile', lipstick: true, brow: '#3a2a1e' },
  farmer: { skin: [C.s1, C.s2, C.s3], hair: ['#6a5a40', C.d3], hs: 'short', hat: 'straw', hatc: [C.w2, C.w1], beard: '#8a7a5a', suit: ['#5a6a8a', '#3e4a66', '#2c3650'], shirt: '#b09060', mouth: 'frown', brow: '#6a5a40', wide: true, bags: true },
  zina: { skin: SK, hair: [C.n5, C.n4], hs: 'bun', hat: 'scarf', hatc: [C.red2, C.red3], suit: ['#7a4a52', '#5a3038', '#3a1e24'], shirt: C.n5, mouth: 'smirk', brow: C.n4, cheeks: true },
  vanya: { skin: SK, hair: ['#8a6a3a', '#a88a54'], hs: 'short', hat: 'cap', hatc: [C.red2, C.blood], suit: ['#7a8a5a', '#566a3e', '#3a4a2a'], shirt: C.n6, mouth: 'open', brow: '#8a6a3a', cheeks: true },
  hermit: { skin: [C.s1, C.s2, C.s3], hair: [C.n5, C.n6], hs: 'long', hat: 'mush', hatc: [C.red, C.red2], beard: C.n6, suit: ['#7a6a4a', '#5a4a32', '#3a2e1e'], shirt: C.d2, mouth: 'smile', brow: C.n6, wide: true },
  wood: { skin: [C.s1, C.s2, C.s3], hair: ['#3a2a22', '#5a463a'], hs: 'short', hat: 'beanie', hatc: [C.n3, C.n2], beard: '#3a2a22', suit: ['#8a3a3a', '#5e2424', '#3a1414'], shirt: C.n4, mouth: 'frown', brow: '#3a2a22', bags: true },
  fisher: { skin: [C.s1, C.s2, C.s3], hair: [C.n4, C.n5], hs: 'short', hat: 'cap', hatc: ['#d8b84a', '#a88a2a'], beard: C.n5, suit: ['#d8b84a', '#a88a2a', '#7a6018'], shirt: C.n5, mouth: 'smile', brow: C.n5, cheeks: true },
  watch: { skin: SK, hair: [C.n4, C.n5], hs: 'short', hat: 'peak', hatc: ['#4a4e5a', '#34363f'], stache: C.n4, suit: ['#4a4e5a', '#34363f', '#22242a'], shirt: C.n5, mouth: 'flat', brow: C.n4, bags: true, wide: true },
  clerk: { skin: [C.n5, C.n4, C.n3], hair: [C.n3, C.n4], hs: 'slick', glass: 'round', suit: [C.n4, C.n3, C.n2], shirt: C.n6, tie: C.red, mouth: 'flat', brow: C.n3, ghost: true },
  lady: { skin: SK, hair: ['#3a3a4a', C.n4], hs: 'long', suit: ['#5a7a6a', '#3e5a4c', '#26382e'], shirt: C.n6, mouth: 'smile', lipstick: true, brow: '#3a3a4a' },
  chiefAbo: { skin: ['#8a5a40', '#6a4030', '#4a2a20'], suit: ['#8a8a98', '#5a5a6a', '#3a3a48'], shirt: '#d8d0c0', mask: 'deer', mouth: 'flat', wide: true },
  shaman: { skin: ['#8a5a40', '#6a4030', '#4a2a20'], suit: [C.g1, C.g0, '#1c2a20'], shirt: '#d8d0c0', mask: 'skull', mouth: 'flat' },
  digger: { skin: ['#aeb09a', '#8a8c76', '#5a5c4a'], hair: ['#2a2a22', '#3a3a30'], hs: 'none', hat: 'fedora', hatc: ['#17151c', '#2c2a36'], suit: ['#2c2a36', '#1c1a24', '#0b0a10'], shirt: C.n4, mouth: 'frown', brow: '#2a2a22', bags: true, scar: true, eye: C.red },
  colossus: { skin: [C.d3, C.d2, C.d1], suit: [C.d0, '#2a2018', C.k], shirt: C.d2, mask: 'colossus', mouth: 'flat' },
};

export function portrait(s: PSpec, blink: boolean): Cv {
  const c = spr(64, 84, (P: Pt) => {
    const sk = s.skin, su = s.suit, w = s.wide ? 3 : 0;
    // торс
    P.poly([[6 - w, 84], [8 - w, 68], [20, 60], [44, 60], [56 + w, 68], [58 + w, 84]], su[0]);
    P.poly([[44, 62], [56 + w, 68], [58 + w, 84], [46, 84]], su[1]);
    P.l(21, 64, 16, 84, su[1]); P.l(43, 64, 48, 84, su[2]); P.l(8 - w, 72, 6 - w, 84, su[2]);
    // шея и рубашка
    P.r(26, 50, 12, 14, sk[1]); P.r(26, 50, 5, 14, sk[0]); P.r(26, 54, 12, 2, sk[2]);
    P.poly([[24, 62], [32, 76], [40, 62], [36, 58], [28, 58]], s.shirt);
    P.l(24, 62, 32, 76, su[2]); P.l(40, 62, 32, 76, su[2]);
    P.poly([[18, 60], [24, 62], [30, 78], [22, 74]], su[1]); P.poly([[46, 60], [40, 62], [34, 78], [42, 74]], su[1]);
    if (s.tie) { P.poly([[30, 63], [34, 63], [33, 68], [31, 68]], s.tie); P.poly([[31, 68], [33, 68], [35, 82], [32, 84], [29, 82]], s.tie); P.l(31, 70, 31, 82, C.blood); }
    // голова
    if (s.mask === 'colossus') {
      P.e(32, 34, 17, 20, (x, y) => (x < 24 ? C.d2 : y > 44 ? C.d1 : C.d3));
      for (let i = 0; i < 8; i++) P.l(18 + i * 4, 18, 17 + i * 4.5, 52, C.d1);
      P.e(32, 32, 8, 7, '#17151c'); P.e(32, 32, 6, 5, C.red); P.e(32, 32, 2.5, 4, '#fff0e0'); P.p(32, 32, '#111'); P.e(30, 30, 1.5, 1.5, C.red3);
      for (let i = 0; i < 9; i++) { const a = -Math.PI * (0.05 + 0.9 * (i / 8)); P.l(32 + Math.cos(a) * 14, 24 + Math.sin(a) * 16, 32 + Math.cos(a) * 28, 22 + Math.sin(a) * 26, C.w1); P.e(32 + Math.cos(a) * 28, 22 + Math.sin(a) * 26, 2, 3, C.w2); }
      P.l(22, 46, 42, 46, '#2a2018'); for (let x = 22; x <= 42; x += 3) P.l(x, 43, x, 49, '#2a2018'); return;
    }
    P.e(16, 36, 3, 5, sk[1]); P.e(48, 36, 3, 5, sk[1]); P.p(16, 36, sk[2]); P.p(48, 36, sk[2]);
    P.e(32, 34, 15, 19, (x, y) => { const d = (x - 28) / 15 + (y - 34) / 40; return d > 0.55 ? sk[1] : d > 0.3 ? ((x + y) & 1 ? sk[1] : sk[0]) : sk[0]; });
    P.poly([[19, 44], [45, 44], [40, 54], [32, 56], [24, 54]], (x, y) => (x > 38 ? sk[1] : sk[0]));
    if (s.ghost) { P.e(32, 34, 15, 19, (x, y) => ((x + y) % 4 === 0 ? 'rgba(120,150,190,.0)' : null)); }
    if (s.mask === 'deer' || s.mask === 'skull') {
      const bone = '#e8e0d0', bone2 = '#b8ae9a';
      P.e(32, 28, 16, 17, (x, y) => (x > 38 ? bone2 : bone));
      if (s.mask === 'deer') { P.poly([[26, 36], [38, 36], [36, 56], [28, 56]], bone); P.poly([[26, 56], [38, 56], [36, 60], [28, 60]], bone2); P.r(29, 52, 6, 2, '#111'); }
      else { P.r(22, 40, 20, 8, bone); for (let x = 23; x < 42; x += 3) P.r(x, 44, 2, 4, '#111'); P.r(29, 36, 6, 4, '#111'); }
      P.e(25, 28, 5, 5, '#111'); P.e(39, 28, 5, 5, '#111'); P.e(25, 28, 2, 2, blink ? '#111' : C.red); P.e(39, 28, 2, 2, blink ? '#111' : C.red); P.p(24, 27, C.red3);
      P.l(32, 14, 32, 22, bone2); P.l(20, 20, 24, 24, bone2); P.l(44, 20, 40, 24, bone2);
      if (s.mask === 'deer') { for (const sd of [-1, 1]) { const x0 = 32 + sd * 12; P.cap(x0, 14, 32 + sd * 20, 0, 2, '#6a3e2a'); P.cap(32 + sd * 20, 0, 32 + sd * 30, -2, 1.5, '#6a3e2a'); P.cap(32 + sd * 20, 0, 32 + sd * 24, -8, 1.3, '#6a3e2a'); P.cap(32 + sd * 24, 6, 32 + sd * 32, 8, 1.2, '#6a3e2a'); } }
      else { P.poly([[10, 40], [32, 4], [54, 40], [46, 36], [32, 14], [18, 36]], C.g0); P.l(32, 4, 32, 12, C.g3); }
      P.r(24, 60, 16, 3, '#d8d0c0'); for (let x = 24; x < 40; x += 2) P.p(x, 62, C.red2);
      return;
    }
    const brow = s.brow || '#222', eyeY = 33;
    for (const ex of [24, 40]) {
      if (s.glass === 'sun') { P.e(ex, eyeY, 7, 5, '#0b0a10'); P.l(ex - 5, eyeY - 3, ex - 1, eyeY - 5, C.n5); P.l(ex - 3, eyeY - 1, ex, eyeY - 3, C.n3); continue; }
      if (!blink) { P.e(ex, eyeY, 5, 3.6, C.n6); P.e(ex + 1, eyeY, 2.6, 3.2, s.eye || '#2a2430'); P.e(ex + 1, eyeY, 1.2, 1.4, '#000'); P.p(ex + 2, eyeY - 2, '#fff'); P.p(ex, eyeY - 1, '#fff8'); P.l(ex - 5, eyeY - 3, ex + 5, eyeY - 4, '#17151c'); }
      else { P.l(ex - 5, eyeY, ex + 5, eyeY, '#17151c'); P.l(ex - 4, eyeY + 1, ex + 4, eyeY + 1, sk[1]); }
      if (s.bags) P.l(ex - 4, eyeY + 4, ex + 4, eyeY + 4, sk[2]);
    }
    if (s.glass === 'round') { for (const ex of [24, 40]) { P.e(ex, eyeY, 8, 6.5, (x, y) => ((x + y) % 5 === 0 ? 'rgba(255,255,255,.35)' : null)); for (let a = 0; a < 40; a++) P.p(ex + Math.cos(a / 6.37) * 8, eyeY + Math.sin(a / 6.37) * 6.5, '#17151c'); } P.l(31, 32, 33, 32, '#17151c'); P.l(16, 31, 12, 28, '#17151c'); P.l(48, 31, 52, 28, '#17151c'); }
    if (s.glass === 'sun') { P.l(31, eyeY - 1, 33, eyeY - 1, '#0b0a10'); P.l(17, eyeY - 2, 13, eyeY - 5, '#0b0a10'); P.l(47, eyeY - 2, 51, eyeY - 5, '#0b0a10'); }
    if (s.glass !== 'sun') { P.cap(19, 27, 29, 26, 1.2, brow); P.cap(35, 26, 45, 27, 1.2, brow); }
    P.l(32, 35, 31, 43, sk[1]); P.l(30, 44, 34, 44, sk[1]); P.p(33, 42, sk[0]); P.p(31, 44, sk[2]);
    if (s.cheeks) { P.e(21, 42, 3, 2, 'rgba(232,38,43,.25)'); P.e(43, 42, 3, 2, 'rgba(232,38,43,.25)'); }
    const my = 49;
    if (s.beard) { P.poly([[17, 40], [47, 40], [44, 54], [32, 61], [20, 54]], s.beard); P.r(26, my - 1, 12, 3, sk[1]); P.l(27, my, 37, my, '#3a2a22'); if (s.mouth === 'smile') P.l(27, my + 1, 37, my + 1, '#7a3030'); P.poly([[26, 40], [38, 40], [36, 44], [28, 44]], s.beard); }
    else {
      if (s.mouth === 'smirk') { P.l(26, my, 36, my, '#3a1e1e'); P.l(36, my, 40, my - 3, '#3a1e1e'); P.p(25, my - 1, '#3a1e1e'); if (s.lipstick) P.l(27, my + 1, 36, my + 1, C.red); }
      else if (s.mouth === 'smile') { P.l(26, my - 1, 28, my + 1, '#3a1e1e'); P.l(28, my + 1, 36, my + 1, '#3a1e1e'); P.l(36, my + 1, 38, my - 1, '#3a1e1e'); if (s.lipstick) P.l(29, my + 2, 35, my + 2, C.red); }
      else if (s.mouth === 'frown') { P.l(26, my + 1, 30, my, '#3a1e1e'); P.l(30, my, 34, my, '#3a1e1e'); P.l(34, my, 38, my + 1, '#3a1e1e'); P.l(29, my + 4, 35, my + 4, sk[1]); }
      else if (s.mouth === 'open') { P.e(32, my + 1, 4, 3, '#3a1e1e'); P.r(29, my - 1, 6, 1, C.n6); P.e(32, my + 3, 2.5, 1.2, C.red3); }
      else { P.l(27, my, 37, my, '#3a1e1e'); P.l(29, my + 4, 35, my + 4, sk[1]); }
    }
    if (s.stache) { P.poly([[22, 44], [32, 46], [42, 44], [40, 50], [32, 48], [24, 50]], s.stache); }
    if (s.scar) { P.l(36, 26, 42, 40, '#7a3030'); P.l(35, 28, 41, 28, '#7a3030'); P.l(36, 33, 42, 33, '#7a3030'); }
    // волосы
    const hr = s.hair || [C.k, C.n2], hs = s.hs || 'none';
    if (hs === 'short') { P.poly([[17, 34], [16, 22], [22, 12], [32, 9], [44, 12], [49, 22], [47, 34], [44, 24], [32, 20], [22, 25]], hr[0]); P.l(22, 14, 40, 12, hr[1]); P.l(26, 18, 36, 16, hr[1]); }
    if (hs === 'slick') { P.poly([[17, 34], [16, 20], [24, 10], [34, 8], [46, 14], [49, 24], [47, 34], [44, 22], [32, 17], [22, 22]], hr[0]); P.l(24, 12, 40, 12, hr[1]); P.l(22, 17, 36, 14, hr[1]); }
    if (hs === 'bob') { P.poly([[14, 52], [14, 22], [22, 10], [34, 8], [46, 12], [51, 24], [51, 52], [46, 46], [46, 28], [32, 18], [22, 28], [20, 46]], hr[0]); P.l(22, 12, 42, 12, hr[1]); P.l(14, 30, 14, 50, hr[1]); P.l(51, 30, 51, 50, C.red2); P.l(24, 14, 30, 22, C.red2); }
    if (hs === 'bun') { P.e(32, 6, 6, 5, hr[0]); P.poly([[17, 34], [16, 22], [22, 12], [32, 10], [44, 12], [49, 22], [47, 34], [44, 24], [32, 19], [22, 24]], hr[0]); P.l(26, 12, 38, 12, hr[1]); P.l(28, 5, 36, 5, hr[1]); }
    if (hs === 'long') { P.poly([[13, 60], [14, 22], [22, 10], [32, 8], [44, 10], [50, 22], [51, 60], [46, 50], [46, 28], [32, 18], [20, 28], [19, 50]], hr[0]); P.l(14, 24, 13, 58, hr[1]); P.l(51, 24, 51, 58, hr[1]); P.l(22, 12, 42, 11, hr[1]); }
    if (hs === 'bald') { P.l(26, 18, 34, 15, 'rgba(255,255,255,.5)'); P.l(30, 20, 36, 18, 'rgba(255,255,255,.35)'); P.poly([[15, 36], [16, 32], [19, 30], [18, 38]], hr[0]); P.poly([[49, 36], [48, 32], [45, 30], [46, 38]], hr[0]); }
    const hc = s.hatc || [C.wd2, C.wd1];
    if (s.hat === 'straw') { P.e(32, 18, 30, 5, hc[1]); P.e(32, 16, 28, 4, hc[0]); P.e(32, 10, 15, 10, hc[0]); P.l(18, 16, 46, 16, C.red2); P.l(8, 18, 56, 18, hc[1]); for (let x = 12; x < 54; x += 4) P.p(x, 15, hc[1]); }
    if (s.hat === 'cap') { P.poly([[16, 24], [18, 10], [32, 5], [46, 10], [48, 24], [34, 20]], hc[0]); P.poly([[18, 22], [34, 18], [38, 28], [14, 26]], hc[1]); P.l(20, 10, 44, 10, 'rgba(255,255,255,.3)'); }
    if (s.hat === 'peak') { P.poly([[16, 22], [18, 8], [32, 4], [46, 8], [48, 22]], hc[0]); P.r(16, 20, 32, 4, '#111'); P.e(32, 21, 4, 3, C.red); P.poly([[14, 24], [50, 24], [48, 28], [16, 28]], '#111'); }
    if (s.hat === 'mush') { P.e(32, 14, 31, 11, hc[0]); P.e(32, 8, 24, 8, hc[0]); P.l(4, 18, 60, 18, hc[1]); for (const [x, y, r] of [[16, 8, 4], [30, 3, 3], [44, 9, 4], [24, 14, 2.5], [40, 15, 2.5], [8, 16, 2]]) P.e(x, y, r, r * 0.8, C.n6); }
    if (s.hat === 'beanie') { P.poly([[15, 26], [16, 12], [32, 5], [48, 12], [49, 26]], hc[0]); P.r(15, 20, 34, 6, hc[1]); for (let x = 16; x < 48; x += 3) P.l(x, 20, x, 26, hc[0]); P.e(32, 4, 3, 3, hc[1]); }
    if (s.hat === 'scarf') { P.poly([[13, 40], [14, 20], [24, 8], [40, 8], [50, 20], [51, 40], [46, 30], [44, 22], [32, 18], [20, 22], [18, 30]], hc[0]); for (let i = 0; i < 12; i++) P.p(16 + (i * 5) % 32, 12 + (i * 3) % 14, hc[1]); P.poly([[12, 38], [20, 54], [16, 58], [10, 46]], hc[0]); }
    if (s.hat === 'fedora') { P.e(32, 18, 26, 5, hc[0]); P.poly([[20, 16], [22, 4], [42, 4], [44, 16]], hc[0]); P.l(20, 14, 44, 14, C.red2); P.l(8, 18, 56, 18, hc[1]); }
  });
  return outline(c, '#0b0a10', 1);
}

const pcache: Record<string, Cv> = {};
export function getPortrait(id: string, blink: boolean): Cv | null {
  const s = PSPECS[id]; if (!s) return null;
  const k = id + (blink ? 'b' : 'a');
  if (!pcache[k]) pcache[k] = portrait(s, blink);
  return pcache[k];
}
// кружок для HUD (лицо)
export function faceCircle(id: string, size = 40): Cv {
  const p = getPortrait(id, false)!;
  const c = document.createElement('canvas'); c.width = size; c.height = size; const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
  g.fillStyle = '#2a2a36'; g.fillRect(0, 0, size, size);
  const k = size / 40; g.drawImage(p, 0, 0, 64, 64, -4 * k, -2 * k, 64 * 0.72 * k * 1.1, 64 * 0.72 * k * 1.1);
  return c;
}

// ---------- ИКОНКИ КАРТ ----------
export function cardIcon(id: string): Cv {
  const R = C.red, R2 = C.red2, B = C.blood;
  return spr(24, 28, (P) => {
    switch (id) {
      case 'punch': P.r(6, 8, 12, 10, R); P.r(6, 8, 12, 2, '#ff9a8a'); for (let i = 0; i < 4; i++) P.r(7 + i * 3, 6, 2, 3, R); P.r(5, 12, 2, 5, R2); P.r(8, 18, 9, 5, R2); P.r(8, 20, 9, 1, B); P.r(18, 11, 3, 3, R2); break;
      case 'shot': P.r(3, 11, 15, 5, R); P.r(3, 11, 15, 1, '#ff9a8a'); P.r(14, 16, 4, 6, R2); P.r(18, 12, 3, 3, R); for (let i = 0; i < 3; i++) P.p(21 + i, 13, R); P.e(8, 8, 2, 2, R); break;
      case 'hook': P.cap(5, 20, 12, 6, 2.5, R); P.cap(12, 6, 19, 14, 2.5, R); P.cap(19, 14, 15, 21, 2, R2); P.p(4, 22, R2); P.p(20, 5, R); P.p(21, 6, R); break;
      case 'sweep': for (let a = 0; a < 14; a++) { const t = -0.5 + a * 0.28; P.e(12 + Math.cos(t) * 8, 14 + Math.sin(t) * 8, 2.5 - a * 0.1, 2.5 - a * 0.1, a % 2 ? R : R2); } P.l(7, 21, 12, 14, R); break;
      case 'guard': P.poly([[4, 5], [20, 5], [20, 14], [12, 24], [4, 14]], R); P.poly([[7, 8], [17, 8], [17, 13], [12, 20], [7, 13]], '#f3e8e0'); P.l(12, 8, 12, 20, R2); P.l(7, 12, 17, 12, R2); break;
      case 'coffee': P.r(5, 11, 11, 10, R); P.r(5, 11, 11, 2, '#ff9a8a'); P.cap(16, 14, 20, 15, 2, R); P.cap(20, 15, 17, 19, 1.5, R2); P.r(4, 22, 13, 2, B); for (let i = 0; i < 3; i++) P.l(7 + i * 3, 9 - i % 2, 8 + i * 3, 4, R2); break;
      case 'aim': for (let a = 0; a < 40; a++) P.p(12 + Math.cos(a / 6.37) * 9, 14 + Math.sin(a / 6.37) * 9, R); P.l(12, 2, 12, 9, R); P.l(12, 19, 12, 26, R); P.l(0, 14, 7, 14, R); P.l(17, 14, 24, 14, R); P.e(12, 14, 1.6, 1.6, R2); break;
      case 'burst': for (let i = 0; i < 3; i++) { P.r(4, 6 + i * 7, 12, 3, R); P.r(16, 6 + i * 7, 4, 3, R2); P.p(3, 7 + i * 7, '#ff9a8a'); P.l(20, 7 + i * 7, 23, 7 + i * 7, R); } break;
      case 'smoke': P.e(8, 18, 5, 4, R2); P.e(14, 16, 6, 5, R); P.e(11, 11, 5, 4.5, R2); P.e(17, 20, 4, 3, R); P.p(9, 8, '#ff9a8a'); P.p(12, 10, '#ff9a8a'); break;
      case 'bandage': P.r(9, 4, 6, 20, R); P.r(3, 10, 18, 8, R); P.r(10, 5, 2, 18, '#f3e8e0'); P.r(4, 12, 16, 2, '#f3e8e0'); break;
      case 'medkit': P.r(3, 8, 18, 15, R); P.r(3, 8, 18, 2, '#ff9a8a'); P.r(8, 4, 8, 4, R2); P.r(10, 11, 4, 9, '#f3e8e0'); P.r(7, 14, 10, 3, '#f3e8e0'); break;
      case 'revive': P.e(12, 14, 6, 6, R); P.r(11, 20, 2, 5, R); P.l(12, 8, 12, 2, R); P.l(5, 10, 0, 4, R2); P.l(19, 10, 24, 4, R2); P.l(5, 12, 0, 8, R2); P.l(19, 12, 24, 8, R2); P.p(10, 12, '#f3e8e0'); P.p(14, 12, '#f3e8e0'); break;
      case 'reap': P.cap(6, 24, 17, 5, 1.2, B); P.cap(17, 5, 22, 10, 1.8, R); P.cap(22, 10, 13, 13, 1.5, R); P.cap(8, 13, 17, 6, 1, R2); P.p(20, 9, '#ff9a8a'); break;
      case 'rally': P.r(10, 3, 3, 21, R); P.poly([[13, 3], [22, 7], [13, 12]], R2); P.r(7, 23, 9, 3, B); break;
      default: P.e(12, 14, 6, 6, R);
    }
  });
}
export function intentIcon(k: string): Cv {
  return spr(11, 11, (P) => {
    const R = C.red, W = '#fff';
    if (k === 'atk') { P.l(2, 9, 9, 2, W); P.l(3, 9, 9, 3, R); P.l(1, 6, 5, 10, W); P.p(9, 1, R); }
    else if (k === 'all') { P.l(1, 9, 5, 2, W); P.l(5, 9, 9, 2, W); P.l(3, 9, 7, 2, R); P.p(5, 1, R); }
    else if (k === 'heal') { P.r(4, 1, 3, 9, '#9dff8a'); P.r(1, 4, 9, 3, '#9dff8a'); }
    else if (k === 'shield') { P.poly([[1, 1], [10, 1], [10, 6], [5.5, 10], [1, 6]], C.a2); P.r(3, 3, 5, 3, W); }
    else if (k === 'ult') { P.e(5.5, 5, 4, 4, W); P.r(3, 8, 5, 2, W); P.r(3, 4, 2, 2, '#111'); P.r(6, 4, 2, 2, '#111'); P.p(5, 7, '#111'); P.p(5, 3, R); }
    else if (k === 'buff') { P.l(5, 9, 5, 1, R); P.l(2, 4, 5, 1, R); P.l(8, 4, 5, 1, R); }
    else { P.e(5.5, 5.5, 4, 4, R); P.p(5, 5, W); }
  });
}
