// =========================================================================
//  bsh2-signal — vite-плагин: HTTP long-poll сигналинг для «Список БСХ».
//  Работает через тот же сервер, что отдаёт страницу (dev и preview):
//  без ключей, без внешних сервисов и без WebSocket — только HTTP.
//  Реестр комнат живёт в памяти процесса vite.
// =========================================================================
import type { Plugin } from 'vite';

interface Waiter { res: any; timer: ReturnType<typeof setTimeout> }
interface RoomMeta { slot: number; title?: string; host?: string; uid?: string; players: number; ts: number }
interface SigPeer { id: string; kind: 'host' | 'guest'; lastSeen: number; room?: RoomMeta; queue: any[]; waiters: Waiter[] }

const ROOM_TTL = 3500;      // комната «живая», если heartbeat моложе 3.5 с
const PEER_TTL = 60000;     // пир вычищается, если о нём не слышали 60 с
const SLOTS = 10;           // пул слотов 0..9 (как у PeerJS-канала)
const MAX_QUEUE = 64;

export function createSignalHandler() {
  const peers = new Map<string, SigPeer>();
  const rnd = () => Math.random().toString(36).slice(2, 9);

  const json = (res: any, code: number, obj: unknown) => {
    res.statusCode = code;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.end(JSON.stringify(obj));
  };
  const body = (req: any) => new Promise<string>((resolve) => {
    let s = '';
    req.on('data', (c: Buffer) => { if (s.length < 100000) s += c.toString(); });
    req.on('end', () => resolve(s));
    req.on('error', () => resolve(s));
  });
  const dropWaiters = (p: SigPeer, code: number, obj: unknown) => {
    for (const w of p.waiters.splice(0)) { clearTimeout(w.timer); try { json(w.res, code, obj); } catch { /* соединение уже закрыто */ } }
  };
  const sweep = () => {
    const now = Date.now();
    for (const [id, p] of peers) {
      if (now - p.lastSeen > PEER_TTL) { peers.delete(id); dropWaiters(p, 410, { gone: 1 }); }
    }
  };
  const deliver = (p: SigPeer, msg: any) => {
    const w = p.waiters.shift();
    if (w) { clearTimeout(w.timer); try { json(w.res, 200, { msgs: [msg] }); } catch { /* */ } return; }
    p.queue.push(msg);
    if (p.queue.length > MAX_QUEUE) p.queue.shift();
  };

  return function handler(req: any, res: any, next: () => void) {
    let u: URL;
    try { u = new URL(req.url || '/', 'http://local'); } catch { next(); return; }
    if (!u.pathname.startsWith('/signal/')) { next(); return; }
    sweep();
    const method = req.method || 'GET';
    const path = u.pathname;
    if (method === 'OPTIONS') {
      res.statusCode = 204;
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.end();
      return;
    }
    const run = async () => {
      // --- список активных комнат ---
      if (method === 'GET' && path === '/signal/rooms') {
        const now = Date.now();
        const rooms: any[] = [];
        for (const p of peers.values()) {
          const r = p.room;
          if (p.kind === 'host' && r && now - r.ts < ROOM_TTL) {
            rooms.push({ id: p.id, slot: r.slot, title: r.title || 'Зона 12', players: r.players, host: r.host, uid: r.uid });
          }
        }
        rooms.sort((a, b) => a.slot - b.slot);
        json(res, 200, { rooms });
        return;
      }
      // --- регистрация хоста (со слотом) или гостя (для приёма ответа) ---
      if (method === 'POST' && path === '/signal/register') {
        const b = JSON.parse((await body(req)) || '{}');
        if (b.kind === 'host') {
          let p = typeof b.id === 'string' ? peers.get(b.id) : undefined;
          if (p && p.kind !== 'host') p = undefined;
          if (!p) {
            const used = new Set<number>();
            const now = Date.now();
            for (const x of peers.values()) if (x.kind === 'host' && x.room && now - x.room.ts < ROOM_TTL) used.add(x.room.slot);
            let slot = -1;
            for (let i = 0; i < SLOTS; i++) if (!used.has(i)) { slot = i; break; }
            if (slot < 0) { json(res, 409, { err: 'full' }); return; }
            p = { id: 's' + slot + '-' + rnd(), kind: 'host', lastSeen: Date.now(), queue: [], waiters: [], room: { slot, players: 1, ts: Date.now() } };
            peers.set(p.id, p);
          }
          const r = p.room!;
          p.lastSeen = Date.now();
          r.ts = Date.now();
          if (typeof b.players === 'number') r.players = b.players;
          if (typeof b.title === 'string') r.title = b.title;
          if (typeof b.host === 'string') r.host = b.host;
          if (typeof b.uid === 'string') r.uid = b.uid;
          json(res, 200, { id: p.id, slot: r.slot });
          return;
        }
        const g: SigPeer = { id: 'g-' + rnd(), kind: 'guest', lastSeen: Date.now(), queue: [], waiters: [] };
        peers.set(g.id, g);
        json(res, 200, { id: g.id });
        return;
      }
      // --- уход из игры ---
      if (method === 'POST' && path === '/signal/leave') {
        const b = JSON.parse((await body(req)) || '{}');
        const p = typeof b.id === 'string' ? peers.get(b.id) : undefined;
        if (p) { peers.delete(p.id); dropWaiters(p, 410, { gone: 1 }); }
        json(res, 200, { ok: 1 });
        return;
      }
      // --- доставка сигнального сообщения конкретному пиру ---
      if (method === 'POST' && path === '/signal/message') {
        const b = JSON.parse((await body(req)) || '{}');
        const to = typeof b.to === 'string' ? peers.get(b.to) : undefined;
        if (!to) { json(res, 200, { ok: 0, gone: 1 }); return; }
        to.lastSeen = Date.now();
        deliver(to, { from: b.from, data: b.data });
        json(res, 200, { ok: 1 });
        return;
      }
      // --- long-poll: ждём входящие сообщения (offer/answer/candidate) ---
      if (method === 'GET' && path === '/signal/poll') {
        const id = u.searchParams.get('peer') || '';
        const p = peers.get(id);
        if (!p) { json(res, 410, { gone: 1 }); return; }
        p.lastSeen = Date.now();
        if (p.queue.length) { json(res, 200, { msgs: p.queue.splice(0) }); return; }
        const wait = Math.min(Math.max(Number(u.searchParams.get('wait')) || 8000, 500), 10000);
        const w: Waiter = { res, timer: setTimeout(() => {
          const i = p.waiters.indexOf(w);
          if (i >= 0) p.waiters.splice(i, 1);
          try { json(res, 200, { msgs: [] }); } catch { /* */ }
        }, wait) };
        p.waiters.push(w);
        req.on('close', () => {
          clearTimeout(w.timer);
          const i = p.waiters.indexOf(w);
          if (i >= 0) p.waiters.splice(i, 1);
        });
        return;
      }
      json(res, 404, { err: 'route' });
    };
    void run().catch(() => { try { json(res, 500, { err: 'sig' }); } catch { /* */ } });
  };
}

export function signalPlugin(): Plugin {
  const handler = createSignalHandler();
  return {
    name: 'bsh2-signal',
    configureServer(server) { server.middlewares.use(handler); },
    configurePreviewServer(server) { server.middlewares.use(handler); },
  };
}
