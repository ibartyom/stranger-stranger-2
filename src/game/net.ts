import Peer, { DataConnection } from 'peerjs';

// Предсказуемые ID слотов: клиенты проверяют их «пингом» и находят активные комнаты без своего сервера
export const SLOTS = [
  { slot: 'alpha', title: 'Зона 12' }, { slot: 'beta', title: 'Зона 12-Б' }, { slot: 'gamma', title: 'Зона 12-В' },
  { slot: 'delta', title: 'Зона 12-Г' }, { slot: 'epsilon', title: 'Зона 12-Д' }, { slot: 'zeta', title: 'Зона 12-Е' },
];
export const slotId = (s: string) => `bsh-zone-12-${s}`;
export interface Room { slot: string; id: string; title: string; players: number }

export function scanRooms(onUpdate: (r: Room[]) => void): () => void {
  let stopped = false, peer: Peer | null = null, timer: any = null;
  try { peer = new Peer(); } catch { onUpdate([]); return () => { }; }
  let open = false;
  peer.on('open', () => { open = true; pass(); });
  peer.on('error', () => { /* peer-unavailable и прочее — игнорируем */ });
  const pass = () => {
    if (stopped || !peer || !open) return;
    const found: Room[] = []; let pending = SLOTS.length;
    const done = () => { if (--pending === 0 && !stopped) { onUpdate(found.slice()); timer = setTimeout(pass, 3500); } };
    for (const s of SLOTS) {
      let finished = false;
      const fin = () => { if (!finished) { finished = true; done(); } };
      try {
        const c = peer.connect(slotId(s.slot), { reliable: true });
        const to = setTimeout(() => { try { c.close(); } catch { /* */ } fin(); }, 3000);
        c.on('open', () => { c.send({ t: 'info' }); });
        c.on('data', (d: any) => { if (d && d.t === 'info') { if (d.players < 2) found.push({ slot: s.slot, id: slotId(s.slot), title: d.title || s.title, players: d.players }); clearTimeout(to); try { c.close(); } catch { /* */ } fin(); } });
        c.on('error', () => { clearTimeout(to); fin(); });
        c.on('close', () => { clearTimeout(to); fin(); });
      } catch { fin(); }
    }
  };
  return () => { stopped = true; clearTimeout(timer); try { peer?.destroy(); } catch { /* */ } };
}

export interface HostHandle { peer: Peer; title: string; send: (m: any) => void; hasGuest: () => boolean; close: () => void }
export function hostRoom(h: { onGuest: () => void; onLeave: () => void; onMsg: (m: any) => void }): Promise<HostHandle | null> {
  return new Promise((resolve) => {
    let idx = 0, resolved = false, guest: DataConnection | null = null;
    const tryNext = () => {
      if (idx >= SLOTS.length) { if (!resolved) { resolved = true; resolve(null); } return; }
      const s = SLOTS[idx++];
      let peer: Peer;
      try { peer = new Peer(slotId(s.slot)); } catch { tryNext(); return; }
      const to = setTimeout(() => { if (!resolved) { try { peer.destroy(); } catch { /* */ } resolved = true; resolve(null); } }, 9000);
      peer.on('error', (e: any) => { if (resolved) return; if (e && e.type === 'unavailable-id') { clearTimeout(to); try { peer.destroy(); } catch { /* */ } tryNext(); } else if (e && (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error')) { clearTimeout(to); resolved = true; resolve(null); } });
      peer.on('open', () => {
        clearTimeout(to); resolved = true;
        peer.on('connection', (c) => {
          c.on('data', (d: any) => {
            if (!d) return;
            if (d.t === 'info') { c.send({ t: 'info', players: guest ? 2 : 1, title: s.title }); return; }
            if (d.t === 'join') {
              if (guest) { c.send({ t: 'full' }); return; }
              guest = c; c.send({ t: 'welcome' }); h.onGuest(); return;
            }
            if (c === guest) h.onMsg(d);
          });
          c.on('close', () => { if (c === guest) { guest = null; h.onLeave(); } });
          c.on('error', () => { if (c === guest) { guest = null; h.onLeave(); } });
        });
        resolve({
          peer, title: s.title,
          send: (m) => { try { if (guest && guest.open) guest.send(m); } catch { /* */ } },
          hasGuest: () => !!guest,
          close: () => { try { peer.destroy(); } catch { /* */ } },
        });
      });
    };
    tryNext();
  });
}

export interface GuestHandle { send: (m: any) => void; close: () => void }
export function joinRoom(id: string, h: { onMsg: (m: any) => void; onClose: () => void }): Promise<GuestHandle | null> {
  return new Promise((resolve) => {
    let peer: Peer; let done = false;
    try { peer = new Peer(); } catch { resolve(null); return; }
    const fail = () => { if (!done) { done = true; try { peer.destroy(); } catch { /* */ } resolve(null); } };
    const to = setTimeout(fail, 9000);
    peer.on('error', () => { if (!done) { clearTimeout(to); fail(); } else h.onClose(); });
    peer.on('open', () => {
      const c = peer.connect(id, { reliable: true });
      c.on('open', () => c.send({ t: 'join' }));
      c.on('data', (d: any) => {
        if (!d) return;
        if (d.t === 'welcome' && !done) { done = true; clearTimeout(to); resolve({ send: (m) => { try { if (c.open) c.send(m); } catch { /* */ } }, close: () => { try { peer.destroy(); } catch { /* */ } } }); return; }
        if (d.t === 'full') { clearTimeout(to); fail(); return; }
        h.onMsg(d);
      });
      c.on('close', () => { if (done) h.onClose(); else { clearTimeout(to); fail(); } });
      c.on('error', () => { if (!done) { clearTimeout(to); fail(); } });
    });
  });
}
