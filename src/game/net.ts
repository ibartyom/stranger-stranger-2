import Peer, { DataConnection } from 'peerjs';

// ---------------------------------------------------------------------------
// Discovery комнат «Списки БСХ» — гибридный (Вариант А):
//  1) PeerJS Hub: пул из 10 фиксированных ID слотов (bsh2-room-slot-0..9).
//     Хост занимает первый свободный слот и отвечает на PING_INFO метаданными.
//     Клиенты в главном меню опрашивают слоты каждые 2 секунды.
//  2) BroadcastChannel: дублирование для мгновенной работы в соседних
//     вкладках одного браузера (комната появляется без ожидания опроса).
// Весь игровой трафик идёт напрямую по PeerJS (WebRTC), как и раньше.
// ---------------------------------------------------------------------------

export const SLOTS = [
  { slot: '0', title: 'Зона 12' }, { slot: '1', title: 'Зона 12-Б' }, { slot: '2', title: 'Зона 12-В' },
  { slot: '3', title: 'Зона 12-Г' }, { slot: '4', title: 'Зона 12-Д' }, { slot: '5', title: 'Зона 12-Е' },
  { slot: '6', title: 'Зона 12-Ж' }, { slot: '7', title: 'Зона 12-З' }, { slot: '8', title: 'Зона 12-И' },
  { slot: '9', title: 'Зона 12-К' },
];
export const slotId = (s: string) => `bsh2-room-slot-${s}`;
export const HOST_NAME = 'Агент Норрис';
export interface Room { slot: string; id: string; title: string; players: number; host?: string }

const BC_NAME = 'bsh2-rooms';
const BC_TTL = 3500; // комната считается живой, если heartbeat свежее 3.5 с

interface BcMsg { kind: 'room' | 'bye'; id: string; slot?: string; title?: string; players?: number; host?: string; ts: number }
function openBC(): BroadcastChannel | null {
  try { return typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(BC_NAME) : null; } catch { return null; }
}

// ============================ СКАНИРОВАНИЕ ============================
export function scanRooms(onUpdate: (r: Room[]) => void): () => void {
  let stopped = false;
  let peer: Peer | null = null;
  let peerOpen = false;
  let timer: any = null;
  let recreateTimer: any = null;
  const bcRooms = new Map<string, { room: Room; ts: number }>();
  const bc = openBC();
  let lastSig = '';

  const emit = () => {
    if (stopped) return;
    const now = Date.now();
    for (const [id, v] of bcRooms) if (now - v.ts > BC_TTL) bcRooms.delete(id);
    const merged = new Map<string, Room>();
    for (const v of bcRooms.values()) merged.set(v.room.id, v.room);
    for (const r of peerRooms) if (!merged.has(r.id)) merged.set(r.id, r);
    const list = [...merged.values()].sort((a, b) => a.slot.localeCompare(b.slot, undefined, { numeric: true }));
    const sig = JSON.stringify(list);
    if (sig !== lastSig) { lastSig = sig; onUpdate(list); }
  };

  let peerRooms: Room[] = [];
  if (bc) bc.onmessage = (e: MessageEvent) => {
    const d = e.data as BcMsg;
    if (!d || !d.id) return;
    if (d.kind === 'bye') { bcRooms.delete(d.id); emit(); return; }
    if (d.kind === 'room') {
      bcRooms.set(d.id, { room: { slot: d.slot || '', id: d.id, title: d.title || 'Зона 12', players: d.players ?? 1, host: d.host }, ts: Date.now() });
      emit();
    }
  };

  const makePeer = () => {
    if (stopped) return;
    try { peer = new Peer(); } catch { peer = null; return; }
    peer.on('open', () => { peerOpen = true; pass(); });
    peer.on('disconnected', () => { try { peer?.reconnect(); } catch { /* */ } });
    peer.on('error', (e: any) => {
      // Сеть/брокер недоступны — пересоздаём сканер позже (самовосстановление).
      // BroadcastChannel при этом продолжает отдавать комнаты вкладок.
      if (stopped) return;
      if (e && (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' || e.type === 'unavailable-id')) {
        peerOpen = false;
        try { peer?.destroy(); } catch { /* */ }
        peer = null;
        clearTimeout(recreateTimer);
        recreateTimer = setTimeout(makePeer, 2500);
      }
    });
  };

  const pass = () => {
    if (stopped || !peer || !peerOpen) return;
    const found: Room[] = [];
    let pending = SLOTS.length;
    const done = () => {
      if (--pending === 0 && !stopped) {
        peerRooms = found.slice();
        emit();
        timer = setTimeout(pass, 2000); // опрос каждые 2 секунды
      }
    };
    SLOTS.forEach((s, idx) => {
      let finished = false;
      const fin = () => { if (!finished) { finished = true; done(); } };
      // лёгкий стаггер, чтобы не долбить брокер десятью коннектами сразу
      setTimeout(() => {
        if (stopped || !peer || !peerOpen) { fin(); return; }
        let c: DataConnection;
        try { c = peer.connect(slotId(s.slot), { reliable: true }); }
        catch { fin(); return; }
        const to = setTimeout(() => { try { c.close(); } catch { /* */ } fin(); }, 1500);
        c.on('open', () => { try { c.send({ t: 'info' }); } catch { /* */ } });
        c.on('data', (d: any) => {
          if (d && d.t === 'info') {
            if ((d.players ?? 1) < 2) found.push({ slot: s.slot, id: slotId(s.slot), title: d.title || s.title, players: d.players ?? 1, host: d.host });
            clearTimeout(to); try { c.close(); } catch { /* */ } fin();
          }
        });
        c.on('error', () => { clearTimeout(to); fin(); });
        c.on('close', () => { clearTimeout(to); fin(); });
      }, idx * 120);
    });
  };

  makePeer();
  // периодическая перерисовка: чистит протухшие BC-комнаты и подстраховывает опрос
  const tick = setInterval(emit, 1000);

  return () => {
    stopped = true;
    clearTimeout(timer); clearTimeout(recreateTimer); clearInterval(tick);
    try { peer?.destroy(); } catch { /* */ }
    try { bc?.close(); } catch { /* */ }
  };
}

// ============================ ХОСТ ============================
export interface HostHandle { peer: Peer; title: string; send: (m: any) => void; hasGuest: () => boolean; close: () => void }
export function hostRoom(h: { onGuest: () => void; onLeave: () => void; onMsg: (m: any) => void }): Promise<HostHandle | null> {
  return new Promise((resolve) => {
    let idx = 0, resolved = false, guest: DataConnection | null = null;
    let bc: BroadcastChannel | null = null;
    let bcTimer: any = null;
    let curSlot = SLOTS[0];

    const broadcast = () => {
      if (!bc) return;
      const msg: BcMsg = { kind: 'room', id: slotId(curSlot.slot), slot: curSlot.slot, title: curSlot.title, players: guest ? 2 : 1, host: HOST_NAME, ts: Date.now() };
      try { bc.postMessage(msg); } catch { /* */ }
    };
    const stopBc = () => { clearInterval(bcTimer); bcTimer = null; try { bc?.close(); } catch { /* */ } bc = null; };

    const tryNext = () => {
      if (resolved) return;
      if (idx >= SLOTS.length) { resolved = true; resolve(null); return; }
      const s = SLOTS[idx++];
      curSlot = s;
      let peer: Peer;
      try { peer = new Peer(slotId(s.slot)); } catch { tryNext(); return; }
      let settled = false;
      // Таймаут СЛОТА (а не всей операции): не занялся за 6 с — пробуем следующий слот.
      const to = setTimeout(() => {
        if (settled || resolved) return;
        settled = true;
        try { peer.destroy(); } catch { /* */ }
        tryNext();
      }, 6000);
      peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* */ } });
      peer.on('error', (e: any) => {
        if (resolved) return; // после открытия ошибки пира не должны ронять комнату
        if (settled) return;
        const type = e && e.type;
        if (type === 'unavailable-id') { settled = true; clearTimeout(to); try { peer.destroy(); } catch { /* */ } tryNext(); }
        else if (type === 'network' || type === 'server-error' || type === 'socket-error') { settled = true; clearTimeout(to); try { peer.destroy(); } catch { /* */ } tryNext(); }
        else if (type === 'invalid-id') { settled = true; clearTimeout(to); try { peer.destroy(); } catch { /* */ } tryNext(); }
      });
      peer.on('open', () => {
        if (settled || resolved) return;
        settled = true; clearTimeout(to); resolved = true;
        bc = openBC();
        if (bc) { broadcast(); bcTimer = setInterval(broadcast, 1000); }
        peer.on('connection', (c) => {
          c.on('data', (d: any) => {
            if (!d) return;
            if (d.t === 'info') { try { c.send({ t: 'info', players: guest ? 2 : 1, title: s.title, host: HOST_NAME }); } catch { /* */ } return; }
            if (d.t === 'join') {
              if (guest) { try { c.send({ t: 'full' }); } catch { /* */ } return; }
              guest = c; try { c.send({ t: 'welcome' }); } catch { /* */ } broadcast(); h.onGuest(); return;
            }
            if (c === guest) h.onMsg(d);
          });
          c.on('close', () => { if (c === guest) { guest = null; broadcast(); h.onLeave(); } });
          c.on('error', () => { if (c === guest) { guest = null; broadcast(); h.onLeave(); } });
        });
        resolve({
          peer, title: s.title,
          send: (m) => { try { if (guest && guest.open) guest.send(m); } catch { /* */ } },
          hasGuest: () => !!guest,
          close: () => {
            try { bc?.postMessage({ kind: 'bye', id: slotId(s.slot), ts: Date.now() } as BcMsg); } catch { /* */ }
            stopBc();
            try { peer.destroy(); } catch { /* */ }
          },
        });
      });
    };
    tryNext();
  });
}

// ============================ ГОСТЬ ============================
export interface GuestHandle { send: (m: any) => void; close: () => void }
export function joinRoom(id: string, h: { onMsg: (m: any) => void; onClose: () => void }): Promise<GuestHandle | null> {
  return new Promise((resolve) => {
    let peer: Peer; let done = false; let conn: DataConnection | null = null;
    try { peer = new Peer(); } catch { resolve(null); return; }
    const fail = () => { if (!done) { done = true; try { peer.destroy(); } catch { /* */ } resolve(null); } };
    const to = setTimeout(fail, 10000);
    peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* */ } });
    peer.on('error', () => {
      if (!done) { clearTimeout(to); fail(); }
      // После подключения — только если реально порвалось соединение.
      // Транзиентные ошибки брокера не должны выкидывать гостя в меню.
      else if (conn && !conn.open) h.onClose();
    });
    peer.on('open', () => {
      const c = peer.connect(id, { reliable: true });
      conn = c;
      c.on('open', () => { try { c.send({ t: 'join' }); } catch { /* */ } });
      c.on('data', (d: any) => {
        if (!d) return;
        if (d.t === 'welcome' && !done) { done = true; clearTimeout(to); resolve({ send: (m) => { try { if (c.open) c.send(m); } catch { /* */ } }, close: () => { try { peer.destroy(); } catch { /* */ } } }); return; }
        if (d.t === 'full') { clearTimeout(to); fail(); return; }
        if (done) h.onMsg(d);
      });
      c.on('close', () => { if (done) h.onClose(); else { clearTimeout(to); fail(); } });
      c.on('error', () => { if (!done) { clearTimeout(to); fail(); } });
    });
  });
}
