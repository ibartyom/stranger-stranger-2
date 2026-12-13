let AC: AudioContext | null = null;
let master: GainNode | null = null;
export function initAudio() {
  try {
    if (!AC) {
      AC = new (window.AudioContext || (window as any).webkitAudioContext)();
      master = AC.createGain();
      master.gain.value = 0.7;
      master.connect(AC.destination);
    }
    if (AC.state === 'suspended') AC.resume();
  } catch { /* no audio */ }
}
function tone(f: number, d: number, type: OscillatorType = 'square', v = 0.04, f2?: number, delay = 0) {
  if (!AC || !master) return;
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d);
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + d + 0.03);
}
function noise(d: number, v = 0.08, hp = 500) {
  if (!AC || !master) return;
  const n = Math.floor(AC.sampleRate * d), b = AC.createBuffer(1, n, AC.sampleRate), a = b.getChannelData(0);
  for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = AC.createBufferSource(); s.buffer = b;
  const f = AC.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
  const g = AC.createGain(); g.gain.value = v;
  s.connect(f); f.connect(g); g.connect(master); s.start();
}
const SFX: Record<string, () => void> = {
  blip: () => tone(420 + Math.random() * 120, 0.04, 'square', 0.018),
  step: () => noise(0.04, 0.012, 2200),
  hit: () => { noise(0.14, 0.1, 300); tone(170, 0.1, 'square', 0.05, 60); },
  shot: () => { noise(0.2, 0.12, 700); tone(900, 0.14, 'sawtooth', 0.04, 90); },
  swing: () => noise(0.1, 0.05, 1200),
  ui: () => tone(660, 0.05, 'square', 0.03),
  click: () => tone(900, 0.03, 'square', 0.02),
  card: () => { noise(0.05, 0.05, 2500); tone(500, 0.05, 'triangle', 0.03); },
  heal: () => { tone(520, 0.1, 'triangle', 0.06); tone(780, 0.14, 'triangle', 0.06, undefined, 0.09); },
  revive: () => { [400, 520, 680, 880].forEach((f, i) => tone(f, 0.2, 'triangle', 0.06, undefined, i * 0.08)); },
  boom: () => { noise(0.6, 0.16, 90); tone(90, 0.45, 'sine', 0.12, 30); },
  roar: () => { noise(0.9, 0.14, 70); tone(75, 0.9, 'sawtooth', 0.08, 38); },
  thud: () => { noise(0.2, 0.12, 60); tone(70, 0.2, 'sine', 0.12, 35); },
  crow: () => { tone(700, 0.08, 'sawtooth', 0.03, 400); tone(650, 0.1, 'sawtooth', 0.03, 380, 0.1); },
  splash: () => noise(0.18, 0.05, 1500),
  roll: () => noise(0.16, 0.04, 900),
  alert: () => { tone(880, 0.06, 'square', 0.03); tone(1180, 0.08, 'square', 0.03, undefined, 0.06); },
  pick: () => { tone(660, 0.08, 'square', 0.04); tone(990, 0.1, 'square', 0.04, undefined, 0.07); },
  win: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, 'square', 0.04, undefined, i * 0.1)); },
  lose: () => { [400, 330, 262, 196].forEach((f, i) => tone(f, 0.3, 'sawtooth', 0.04, undefined, i * 0.18)); },
  straw: () => noise(0.12, 0.06, 3000),
  zap: () => tone(1300, 0.4, 'sawtooth', 0.025, 280),
  magic: () => { tone(600, 0.3, 'sine', 0.05, 1200); tone(900, 0.3, 'triangle', 0.03, 300); },
};
export function sfx(n: string) { try { SFX[n]?.(); } catch { /* ignore */ } }
