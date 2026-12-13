export const VW = 384, VH = 216, TS = 16;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rr = (a: number, b: number) => a + Math.random() * (b - a);
export const ri = (a: number, b: number) => Math.floor(rr(a, b + 1));
export const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash2 = (x: number, y: number, s = 0) => {
  let h = (x * 374761393 + y * 668265263 + s * 144665) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
export const easeIn = (t: number) => t * t;
export const easeIO = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

// Палитра: нуар + красный акцент + мягкая природа
export const C = {
  k: '#0b0a10', n1: '#1d1b26', n2: '#34323f', n3: '#55536a', n4: '#8c8aa0', n5: '#c4c2d2', n6: '#efeff6', w: '#ffffff',
  red: '#e8262b', red2: '#a3161e', red3: '#ff7a6a', blood: '#6e0d16',
  g0: '#2c3f33', g1: '#44634a', g2: '#6a8f5c', g3: '#98b87a',
  w0: '#9a7430', w1: '#cfa13e', w2: '#ecc968', w3: '#fff0a8',
  d0: '#4a3b2e', d1: '#6d5842', d2: '#8f765a', d3: '#b09878',
  a0: '#27465e', a1: '#3b6a8c', a2: '#6a9ebb', a3: '#a9d2e2',
  s0: '#f0cfae', s1: '#d0a07c', s2: '#9c6a4c', s3: '#6a4330',
  wd0: '#3a2a22', wd1: '#5e4636', wd2: '#8a6a4c', wd3: '#b08e66',
  pu: '#6a4a8a', pu2: '#8a68ac', gn: '#8dff7a',
};
export const ck = (a: string, b: string) => (x: number, y: number) => ((x + y) & 1 ? a : b);
