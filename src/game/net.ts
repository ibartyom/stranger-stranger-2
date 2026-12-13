import Peer, { DataConnection } from 'peerjs';
import { fetchSigRooms, sigHostStart, sigJoin, type SigHostCtl } from './sig';
import { loadSupa, supaClient, supabHostStart, supabJoin, supabLastErr, type SupaHostCtl } from './supab';

// ---------------------------------------------------------------------------
// Discovery комнат «Списки БСХ» — три канала, дедупликация по uid:
//  1) «сигнал» — same-origin HTTP long-poll через сам адрес игры (см. sig.ts
//     и signal.server.ts). Без ключей и внешних сервисов: комната появляется
//     у всех, кто открывает ту же страницу, обновление каждые 2 с.
//  2) PeerJS Hub — прежний пул из 10 слотов bsh2-room-slot-0..9 (облако)
//     как запасной канал для статики/аутсайда.
//  3) BroadcastChannel — мгновенно в соседних вкладках одного браузера.
// Игровой трафик идёт напрямую по WebRTC DataChannel.
// ---------------------------------------------------------------------------

export const SLOTS = [
  { slot: '0', title: 'Зона 12' }, { slot: '1', title: 'Зона 12-Б' }, { slot: '2', title: 'Зона 12-В' },
  { slot: '3', title: 'Зона 12-Г' }, { slot: '4', title: 'Зона 12-Д' }, { slot: '5', title: 'Зона 12-Е' },
  { slot: '6', title: 'Зона 12-Ж' }, { slot: '7', title: 'Зона 12-З' }, { slot: '8', title: 'Зона 12-И' },
  { slot: '9', title: 'Зона 12-К' },
];
export const slotId = (s: string) => `bsh2-room-slot-${s}`;
export const HOST_NAME = 'Агент Норрис';
export type ChKind = 'sig' | 'peerjs' | 'supab';
export interface Room { slot: string; id: string; title: string; players: number; host?: string; ch: ChKind; uid?: string; pid?: string }

const BC_NAME = 'bsh2-rooms';
const BC_TTL = 3500; // комната считается живой, если heartbeat свежее 3.5 с

interface BcMsg { kind: 'room' | 'bye'; id: string; ch?: ChKind; uid?: string; slot?: string; title?: string; players?: number; host?: string; pid?: string; ts: number }
function openBC(): BroadcastChannel | null {
  try { return typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(BC_NAME) : null; } catch { return null; }
}

export interface NetStatus { sig: boolean | null; peerjs: boolean | null; supab: boolean | null }

// ============================ СКАНИРОВАНИЕ ============================
export function scanRooms(onUpdate: (r: Room[]) => void, onStatus?: (s: NetStatus) => void): () => void {
  let stopped = false;
  let peer: Peer | null = null;
  let peerOpen = false;
  let timer: any = null;
  let recreateTimer: any = null;
  let sigTimer: any = null;
  const bcRooms = new Map<string, { room: Room; ts: number }>();
  const bc = openBC();
  let lastSigStr = '';
  let sigRooms: Room[] = [];
  let peerRooms: Room[] = [];
  let stSig: boolean | null = null;
  let stPeer: boolean | null = null;
  let stSupa: boolean | null = loadSupa() ? null : null; // null = не задан / ещё не пробовали
  if (!loadSupa()) stSupa = null;

  const pushSt = () => { if (!stopped && onStatus) onStatus({ sig: stSig, peerjs: stPeer, supab: stSupa }); };
  const setSig = (v: boolean | null) => { if (stSig !== v) { stSig = v; pushSt(); } };
  const setPeer = (v: boolean | null) => { if (stPeer !== v) { stPeer = v; pushSt(); } };
  const setSupab = (v: boolean | null) => { if (stSupa !== v) { stSupa = v; pushSt(); } };

  const key = (r: Room) => r.uid || r.id;
  const emit = () => {
    if (stopped) return;
    const now = Date.now();
    for (const [k, v] of bcRooms) if (now - v.ts > BC_TTL) bcRooms.delete(k);
    if (supaRooms.length) { supaRooms = supaRooms.filter((r) => now - (supaTs.get(key(r)) || 0) <= BC_TTL); }
    const merged = new Map<string, Room>();
    const pref: Record<string, number> = { supab: 3, sig: 2, peerjs: 1 };
    const put = (r: Room) => {
      if (r.players > 1) return; // занятые комнаты не показываем
      const k = key(r);
      const cur = merged.get(k);
      if (!cur) merged.set(k, r);
      else if ((pref[r.ch] || 0) > (pref[cur.ch] || 0)) merged.set(k, r); // лучший канал для подключения
    };
    for (const v of bcRooms.values()) put(v.room);
    for (const r of peerRooms) put(r);
    for (const r of sigRooms) put(r);
    for (const r of supaRooms) put(r);
    const list = [...merged.values()].sort((a, b) => a.slot.localeCompare(b.slot, undefined, { numeric: true }));
    const s = JSON.stringify(list);
    if (s !== lastSigStr) { lastSigStr = s; onUpdate(list); }
  };

  if (bc) bc.onmessage = (e: MessageEvent) => {
    const d = e.data as BcMsg;
    if (!d || !d.id) return;
    const k = d.uid || d.id;
    if (d.kind === 'bye') { bcRooms.delete(k); emit(); return; }
    if (d.kind === 'room') {
      bcRooms.set(k, { room: { slot: d.slot || '', id: d.id, title: d.title || 'Зона 12', players: d.players ?? 1, host: d.host, ch: d.ch || 'peerjs', uid: d.uid, pid: d.pid }, ts: Date.now() });
      emit();
    }
  };

  // --- канал Supabase: список комнат через Realtime broadcast ---
  let supaRooms: Room[] = [];
  const supaTs = new Map<string, number>();
  let supaCh: { unsubscribe(): void } | null = null;
  const supa = supaClient();
  if (supa && loadSupa()) {
    const c = supa.channel('bsh2-list');
    c.on('broadcast', { event: 'room' }, ({ payload }: any) => {
      if (stopped || !payload || !payload.id) return;
      const k = String(payload.uid || payload.id);
      supaTs.set(k, Date.now());
      const room: Room = { slot: String(payload.slot ?? 0), id: String(payload.id), title: String(payload.title || 'Зона 12'), players: Number(payload.players ?? 1), host: payload.host, ch: 'supab', uid: payload.uid, pid: payload.pid };
      supaRooms = [...supaRooms.filter((r) => key(r) !== k), room];
      setSupab(true);
      emit();
    });
    c.on('broadcast', { event: 'gone' }, ({ payload }: any) => {
      if (stopped || !payload || !payload.uid) return;
      supaRooms = supaRooms.filter((r) => r.uid !== payload.uid);
      emit();
    });
    c.subscribe((st) => {
      if (stopped) return;
      if (st === 'SUBSCRIBED') setSupab(true);
      else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') setSupab(false);
    });
    supaCh = c;
  } else {
    stSupa = null; // не задано в настройках
  }

  // --- канал «сигнал»: HTTP long-poll через адрес игры ---
  const sigPass = async () => {
    if (stopped) return;
    const list = await fetchSigRooms();
    if (stopped) return;
    if (list === null) {
      setSig(false);
      if (sigRooms.length) { sigRooms = []; emit(); }
    } else {
      setSig(true);
      sigRooms = list.map((r) => ({ slot: String(r.slot), id: r.id, title: r.title, players: r.players, host: r.host, ch: 'sig' as const, uid: r.uid }));
      emit();
    }
    sigTimer = setTimeout(sigPass, 2000);
  };

  // --- канал PeerJS: опрос 10 фиксированных слотов облака ---
  const makePeer = () => {
    if (stopped) return;
    try { peer = new Peer(); } catch { peer = null; return; }
    peer.on('open', () => { peerOpen = true; setPeer(true); pass(); });
    peer.on('disconnected', () => { try { peer?.reconnect(); } catch { /* */ } });
    peer.on('error', (e: any) => {
      if (stopped) return;
      if (e && (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' || e.type === 'unavailable-id')) {
        peerOpen = false;
        setPeer(false);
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
        timer = setTimeout(pass, 2000);
      }
    };
    SLOTS.forEach((s, idx) => {
      let finished = false;
      const fin = () => { if (!finished) { finished = true; done(); } };
      setTimeout(() => {
        if (stopped || !peer || !peerOpen) { fin(); return; }
        let c: DataConnection;
        try { c = peer.connect(slotId(s.slot), { reliable: true }); }
        catch { fin(); return; }
        const to = setTimeout(() => { try { c.close(); } catch { /* */ } fin(); }, 1500);
        c.on('open', () => { try { c.send({ t: 'info' }); } catch { /* */ } });
        c.on('data', (d: any) => {
          if (d && d.t === 'info') {
            if ((d.players ?? 1) < 2) found.push({ slot: s.slot, id: slotId(s.slot), title: d.title || s.title, players: d.players ?? 1, host: d.host, ch: 'peerjs', uid: d.uid });
            clearTimeout(to); try { c.close(); } catch { /* */ } fin();
          }
        });
        c.on('error', () => { clearTimeout(to); fin(); });
        c.on('close', () => { clearTimeout(to); fin(); });
      }, idx * 120);
    });
  };

  void sigPass();
  makePeer();
  const tick = setInterval(emit, 1000);

  return () => {
    stopped = true;
    clearTimeout(timer); clearTimeout(recreateTimer); clearTimeout(sigTimer); clearInterval(tick);
    try { peer?.destroy(); } catch { /* */ }
    try { bc?.close(); } catch { /* */ }
    try { supaCh?.unsubscribe(); } catch { /* */ }
  };
}

// ============================ ХОСТ ============================
export interface HostHandle { title: string; send: (m: any) => void; hasGuest: () => boolean; close: () => void }

/** Единый интерфейс соединения с гостем: peerjs DataConnection или RtcLink. */
interface Conn { send(m: any): void; close(): void; open: boolean; on(ev: string, cb: (d?: any) => void): unknown }

export function hostRoom(h: { onGuest: () => void; onLeave: () => void; onMsg: (m: any) => void }): Promise<HostHandle | null> {
  return new Promise((resolve) => {
    const uid = Math.random().toString(36).slice(2, 10);
    let stopped = false;
    let resolved = false;
    let sigOk = false, sigDone = false, pjOk = false, pjDone = false, supaOk = false, supaDone = false;
    let active: Conn | null = null;
    let title = '';
    let sigCtl: SigHostCtl | null = null; // живые геттеры: id/slot/title обновляются при перерегистрации
    let supaCtl: SupaHostCtl | null = null;
    let pjInfo: { id: string; slot: string; title: string } | null = null;
    let sigClose: (() => void) | null = null;
    let pjClose: (() => void) | null = null;
    let supaClose: (() => void) | null = null;
    let bc: BroadcastChannel | null = null;
    let bcTimer: any = null;

    const announce = () => {
      if (!bc || stopped) return;
      const info = supaCtl ? { id: supaCtl.id, slot: '0', title: supaCtl.title, ch: 'supab' as ChKind }
        : sigCtl ? { id: sigCtl.id, slot: String(sigCtl.slot), title: sigCtl.title, ch: 'sig' as ChKind }
          : pjInfo ? { id: pjInfo.id, slot: pjInfo.slot, title: pjInfo.title, ch: 'peerjs' as ChKind } : null;
      if (!info) return;
      try {
        bc.postMessage({ kind: 'room', id: info.id, ch: info.ch, uid, slot: info.slot, title: info.title, players: active ? 2 : 1, host: HOST_NAME, pid: pjInfo ? pjInfo.id : undefined, ts: Date.now() } as BcMsg);
      } catch { /* */ }
    };

    const bindConn = (c: Conn, onReady?: () => void): boolean => {
      if (active || stopped) return false;
      active = c;
      const drop = () => { if (active === c) { active = null; h.onLeave(); announce(); } };
      c.on('close', drop);
      c.on('error', drop);
      if (onReady) onReady();
      h.onGuest();
      announce();
      return true;
    };

    const mkHandle = (): HostHandle => ({
      title,
      send: (m) => { try { if (active) active.send(m); } catch { /* */ } },
      hasGuest: () => !!active && active.open,
      close: () => {
        stopped = true;
        if (bcTimer) { clearInterval(bcTimer); bcTimer = null; }
        if (bc) {
          try { const byeId = sigCtl ? sigCtl.id : pjInfo ? pjInfo.id : ''; if (byeId) bc.postMessage({ kind: 'bye', id: byeId, uid, ts: Date.now() } as BcMsg); } catch { /* */ }
          try { bc.close(); } catch { /* */ }
          bc = null;
        }
        if (sigClose) { try { sigClose(); } catch { /* */ } sigClose = null; }
        if (supaClose) { try { supaClose(); } catch { /* */ } supaClose = null; }
        if (pjClose) { try { pjClose(); } catch { /* */ } pjClose = null; }
        const a = active; active = null; try { a?.close(); } catch { /* */ }
      },
    });

    const tryResolve = () => {
      if (resolved || stopped) return;
      if (sigOk || supaOk || pjOk) { resolved = true; resolve(mkHandle()); return; }
      if (sigDone && supaDone && pjDone) {
        resolved = true;
        stopped = true;
        if (bcTimer) { clearInterval(bcTimer); bcTimer = null; }
        try { bc?.close(); } catch { /* */ }
        bc = null;
        resolve(null);
      }
    };

    // --- канал «сигнал» (same-origin) ---
    void (async () => {
      const ctl = await sigHostStart({
        uid,
        hostName: HOST_NAME,
        titleFor: (slot) => (SLOTS[slot] ? SLOTS[slot].title : 'Зона 12'),
        canAccept: () => !active && !stopped,
        onLink: (link) => {
          link.on('open', () => {
            const ok = bindConn(link, () => { link.on('data', (m) => { if (active === link) h.onMsg(m); }); });
            if (!ok) link.close();
          });
        },
      });
      if (stopped) { if (ctl) ctl.close(); return; }
      if (ctl) {
        sigCtl = ctl;
        sigClose = () => ctl.close();
        if (!title) title = ctl.title;
        sigOk = true;
      }
      sigDone = true;
      tryResolve();
    })();

    // --- канал Supabase (если задан в настройках) ---
    const hasSupa = !!loadSupa() && !!supaClient();
    if (hasSupa) {
      void (async () => {
        const ctl = await supabHostStart({
          uid,
          hostName: HOST_NAME,
          titleFor: (slot) => (SLOTS[slot] ? SLOTS[slot].title : 'Зона 12'),
          canAccept: () => !active && !stopped,
          peerId: () => (pjInfo ? pjInfo.id : undefined),
          onLink: (link) => {
            link.on('open', () => {
              const ok = bindConn(link, () => { link.on('data', (m) => { if (active === link) h.onMsg(m); }); });
              if (!ok) link.close();
            });
          },
        });
        if (stopped) { if (ctl) ctl.close(); return; }
        if (ctl) { supaCtl = ctl; supaClose = () => ctl.close(); if (!title) title = ctl.title; supaOk = true; }
        supaDone = true;
        tryResolve();
      })();
    } else {
      supaDone = true;
    }

    // --- канал PeerJS (облако, запасной) ---
    const pjTryNext = (idx: number) => {
      if (stopped) return;
      if (idx >= SLOTS.length) { pjDone = true; tryResolve(); return; }
      const s = SLOTS[idx];
      let peer: Peer;
      try { peer = new Peer(slotId(s.slot)); } catch { pjTryNext(idx + 1); return; }
      let settled = false;
      const to = setTimeout(() => {
        if (settled || stopped) return;
        settled = true;
        try { peer.destroy(); } catch { /* */ }
        pjTryNext(idx + 1);
      }, 6000);
      const advance = () => {
        if (settled || stopped) return;
        settled = true;
        clearTimeout(to);
        try { peer.destroy(); } catch { /* */ }
        pjTryNext(idx + 1);
      };
      peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* */ } });
      peer.on('error', (e: any) => {
        if (stopped || settled) return;
        const type = e && e.type;
        if (type === 'unavailable-id' || type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'invalid-id') advance();
      });
      peer.on('open', () => {
        if (stopped) { try { peer.destroy(); } catch { /* */ } return; }
        if (settled) { try { peer.destroy(); } catch { /* */ } return; }
        settled = true;
        clearTimeout(to);
        pjInfo = { id: slotId(s.slot), slot: s.slot, title: s.title };
        pjClose = () => { try { peer.destroy(); } catch { /* */ } };
        if (!title) title = s.title;
        pjOk = true;
        peer.on('connection', (c: DataConnection) => {
          c.on('data', (d: any) => {
            if (!d) return;
            if (d.t === 'info') { try { c.send({ t: 'info', players: active ? 2 : 1, title: s.title, host: HOST_NAME, uid }); } catch { /* */ } return; }
            if (d.t === 'join') {
              const cc = c as unknown as Conn;
              const ok = bindConn(cc, () => { try { c.send({ t: 'welcome' }); } catch { /* */ } });
              if (!ok) { try { c.send({ t: 'full' }); } catch { /* */ } }
              announce();
              return;
            }
            if (active === (c as unknown as Conn)) h.onMsg(d);
          });
        });
        tryResolve();
      });
    };
    pjTryNext(0);
    tryResolve();

    bc = openBC();
    if (bc) bcTimer = setInterval(announce, 1000);
  });
}

// ============================ ГОСТЬ ============================
export interface GuestHandle { send: (m: any) => void; close: () => void }

let lastJoinErr = '';
export function netLastError(): string { return lastJoinErr; }

/** Подключение: запускает ВСЕ доступные пути параллельно, побеждает первый живой. */
export async function joinRoom(id: string, h: { onMsg: (m: any) => void; onClose: () => void }, ch?: ChKind, pid?: string): Promise<GuestHandle | null> {
  lastJoinErr = '';
  const paths: { tag: () => string; run: (hh: { onMsg: (m: any) => void; onClose: () => void }) => Promise<GuestHandle | null> }[] = [];
  if (ch === 'supab') paths.push({ tag: () => supabLastErr() || 'supab-канал', run: (hh) => supabJoin(id, hh) });
  else if (ch === 'sig') paths.push({ tag: () => 'локальный сигнал', run: (hh) => sigJoin(id, hh) });
  else paths.push({ tag: () => 'облако PeerJS', run: (hh) => joinPeerjs(id, hh) });
  // параллельный запасной путь — PeerJS-слот хоста (если он есть в объявлении комнаты)
  const pj = pid && pid !== id ? pid : '';
  if (pj) paths.push({ tag: () => 'облако PeerJS', run: (hh) => joinPeerjs(pj, hh) });

  return new Promise<GuestHandle | null>((resolve) => {
    let winner: GuestHandle | null = null;
    let failed = 0;
    const errs: string[] = [];
    for (const pth of paths) {
      let won = false;
      const hh = {
        onMsg: (m: any) => { if (won) h.onMsg(m); },
        onClose: () => { if (won) h.onClose(); },
      };
      void pth.run(hh).then((g) => {
        if (winner) { try { g?.close(); } catch { /* проигравший — закрываем */ } return; }
        if (g) { winner = g; won = true; resolve(g); return; }
        failed++;
        errs.push(pth.tag());
        if (failed >= paths.length) { lastJoinErr = errs.join(' · '); resolve(null); }
      });
    }
  });
}

function joinPeerjs(id: string, h: { onMsg: (m: any) => void; onClose: () => void }): Promise<GuestHandle | null> {
  return new Promise((resolve) => {
    let peer: Peer; let done = false; let conn: DataConnection | null = null;
    try { peer = new Peer(); } catch { resolve(null); return; }
    const fail = () => { if (!done) { done = true; try { peer.destroy(); } catch { /* */ } resolve(null); } };
    const to = setTimeout(fail, 10000);
    peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* */ } });
    peer.on('error', () => {
      if (!done) { clearTimeout(to); fail(); }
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
