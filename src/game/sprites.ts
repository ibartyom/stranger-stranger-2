import { humanSet, LOOKS, abo, zombie, fatZombie, scarecrow, bigAbo, colossus, ghostify, flipH, scaled, human, Cv, sil } from './art';

const hs: Record<string, Cv[][]> = {};
export const humanSprites = (id: string): Cv[][] => hs[id] || (hs[id] = humanSet(LOOKS[id]));
const gs: Record<string, Cv[][]> = {};
export const ghostSprites = (id: string): Cv[][] => gs[id] || (gs[id] = humanSprites(id).map((r) => r.map(ghostify)));

const ms: Record<string, Cv[][]> = {};
export function mobSprites(kind: string): Cv[][] {
  if (ms[kind]) return ms[kind];
  const S: Cv[][] = [[], [], [], []];
  const mk = (f: (d: number, fr: number) => Cv) => { for (const d of [0, 1, 2]) for (const fr of [0, 1, 2]) S[d][fr] = f(d, fr); S[3] = S[2].map(flipH); };
  if (kind === 'club' || kind === 'archer' || kind === 'shaman') mk((d, fr) => abo(kind, d, fr));
  else if (kind === 'zombie') mk((d, fr) => zombie(d, fr));
  else if (kind === 'fat') mk((d, fr) => fatZombie(d, fr));
  else if (kind === 'chiefAbo') mk((d, fr) => bigAbo('chief', d, fr));
  else if (kind === 'digger') mk((d, fr) => bigAbo('digger', d, fr));
  else if (kind === 'scarecrow') { const a = scarecrow(false), b = scarecrow(true); for (let d = 0; d < 4; d++) S[d] = [a, b, b]; }
  else if (kind === 'colossus') { const a = colossus(0); for (let d = 0; d < 4; d++) S[d] = [a, a, a]; }
  return (ms[kind] = S);
}
const rage: Cv[] = [];
export const colossusSprite = (r: number) => rage[r] || (rage[r] = colossus(r));

// бой: враги смотрят влево (dir=2), агенты — вправо
const bs: Record<string, Cv> = {};
export function enemyBattleImg(spr: string, frame = 0): Cv {
  const k = spr + frame;
  if (bs[k]) return bs[k];
  let base: Cv;
  if (spr === 'scarecrow') base = mobSprites('scarecrow')[2][frame ? 1 : 0];
  else if (spr === 'colossus') base = colossusSprite(frame);
  else {
    const map: Record<string, string> = { abo_club: 'club', abo_archer: 'archer', abo_shaman: 'shaman', zombie: 'zombie', fat: 'fat', chief: 'chiefAbo', digger: 'digger' };
    base = mobSprites(map[spr])[2][frame ? 1 : 0];
  }
  return (bs[k] = scaled(base, spr === 'colossus' ? 2 : 3));
}
const ps: Record<string, Cv> = {};
export function agentBattleImg(idx: number, pose: string, step = 0): Cv {
  const k = idx + pose + step;
  if (ps[k]) return ps[k];
  const look = LOOKS[idx ? 'capri' : 'norris'];
  const base = flipH(human(look, 2, pose === 'run' ? 1 + step : 0, pose === 'run' ? '' : pose === 'idle' ? '' : pose));
  return (ps[k] = scaled(base, 3));
}
const wh: WeakMap<Cv, Cv> = new WeakMap();
export const whiteOf = (c: Cv): Cv => { let w = wh.get(c); if (!w) { w = sil(c, '#ffffff'); wh.set(c, w); } return w; };
const oc: Record<string, WeakMap<Cv, Cv>> = {};
export const colorOf = (c: Cv, col: string): Cv => { const m = oc[col] || (oc[col] = new WeakMap()); let w = m.get(c); if (!w) { w = sil(c, col); m.set(c, w); } return w; };
