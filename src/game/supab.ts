// =========================================================================
//  Канал «Списки БСХ» через Supabase Realtime (broadcast).
//  Нужны две переменные в настройках (localStorage): SUPABASE_URL и
//  SUPABASE_ANON_KEY — одинаковые у обоих игроков. Ключи публичные (anon),
//  серверной БД не требуется — только каналы realtime.
// =========================================================================
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { RtcLink, type SigGuestCtl } from './sig';

const LS_KEY = 'bsh2_supabase';
export interface SupaCfg { url: string; key: string }

export function loadSupa(): SupaCfg | null {
  try {
    const s = localStorage.getItem(LS_KEY);
    if (!s) return null;
    const c = JSON.parse(s);
    return c && typeof c.url === 'string' && typeof c.key === 'string' && c.url && c.key ? c : null;
  } catch { return null; }
}
export function saveSupa(c: SupaCfg | null): void {
  try { c && c.url && c.key ? localStorage.setItem(LS_KEY, JSON.stringify(c)) : localStorage.removeItem(LS_KEY); } catch { /* */ }
}

let cli: SupabaseClient | null = null;
let cliSig = '';
export function supaClient(): SupabaseClient | null {
  const cfg = loadSupa();
  if (!cfg) return null;
  const s = cfg.url.trim() + '|' + cfg.key.trim();
  if (cli && cliSig === s) return cli;
  try {
    cli = createClient(cfg.url.trim(), cfg.key.trim(), { realtime: { params: { eventsPerSecond: 50 } } });
    cliSig = s;
    return cli;
  } catch { return null; }
}

const LIST_CH = 'bsh2-list';
let lastSupabErr = '';
export function supabLastErr(): string { return lastSupabErr; }
const rnd = () => Math.random().toString(36).slice(2, 8);

// ----------------------------------------------------------------- ХОСТ ----
export interface SupaHostCtl { id: string; title: string; close(): void }

export function supabHostStart(o: {
  uid: string;
  hostName: string;
  titleFor: (slot: number) => string;
  canAccept: () => boolean;
  onLink: (link: RtcLink, from: string) => void;
  peerId?: () => string | undefined;
}): Promise<SupaHostCtl | null> {
  return new Promise((resolve) => {
    const supa = supaClient();
    if (!supa) { resolve(null); return; }
    let stopped = false;
    const id = 'bsh2-h-' + o.uid;             // канал сигналинга комнаты
    const slot = Math.floor(Math.random() * 10);
    const links = new Map<string, RtcLink>();
    const early = new Map<string, any[]>();
    let announceTimer: ReturnType<typeof setInterval> | null = null;

    const boot = async () => {
      const list = supa.channel(LIST_CH);
      const sig = supa.channel(id);
      sig.on('broadcast', { event: 'sig' }, ({ payload }: any) => {
        if (stopped || !payload) return;
        const from = payload.from, data = payload.data;
        if (!from || !data) return;
        void (async () => {
          try {
            if (data.t === 'offer') {
              if (links.has(from)) return;
              if (!o.canAccept()) { void sig.send({ type: 'broadcast', event: 'sig', payload: { from: id, data: { t: 'full' } } }); return; }
              const link = new RtcLink((m) => { void sig.send({ type: 'broadcast', event: 'sig', payload: { from: id, data: m } }); });
              links.set(from, link);
              link.on('close', () => { links.delete(from); early.delete(from); });
              setTimeout(() => { if (!link.open) link.close(); }, 12000); // висящий оффер без ответа
              const buf = early.get(from);
              if (buf) { early.delete(from); for (const c of buf) void link.addIce(c); }
              o.onLink(link, from);
              await link.acceptOffer(data.sdp);
            } else if (data.t === 'ice') {
              const l = links.get(from);
              if (l) await l.addIce(data.c);
              else { const arr = early.get(from) || []; if (arr.length < 16) arr.push(data.c); early.set(from, arr); }
            }
          } catch { /* */ }
        })();
      });

      const st1 = await new Promise<string>((res) => list.subscribe((s) => res(s), 8000));
      if (st1 !== 'SUBSCRIBED' || stopped) { void list.unsubscribe(); resolve(null); return; }
      const st2 = await new Promise<string>((res) => sig.subscribe((s) => res(s), 8000));
      if (st2 !== 'SUBSCRIBED' || stopped) { void list.unsubscribe(); void sig.unsubscribe(); resolve(null); return; }
      if (stopped) { void list.unsubscribe(); void sig.unsubscribe(); resolve(null); return; }

      const ctl: SupaHostCtl = {
        id,
        get title() { return o.titleFor(slot); },
        close: () => {
          if (stopped) return;
          stopped = true;
          if (announceTimer) clearInterval(announceTimer);
          try { void list.send({ type: 'broadcast', event: 'gone', payload: { uid: o.uid } }); } catch { /* */ }
          setTimeout(() => { void list.unsubscribe(); void sig.unsubscribe(); }, 150);
          for (const l of [...links.values()]) l.close();
          links.clear(); early.clear();
        },
      };
      resolve(ctl);

      const announce = () => {
        if (stopped) return;
        try {
          void list.send({ type: 'broadcast', event: 'room', payload: { id, slot, title: o.titleFor(slot), players: o.canAccept() ? 1 : 2, host: o.hostName, uid: o.uid, pid: o.peerId ? o.peerId() : undefined } });
        } catch { /* */ }
      };
      announce();
      announceTimer = setInterval(announce, 1000);
    };
    void boot();
  });
}

// ----------------------------------------------------------------- ГОСТЬ ---
export function supabJoin(roomId: string, cb: { onMsg: (m: any) => void; onClose: () => void }): Promise<SigGuestCtl | null> {
  return new Promise((resolve) => {
    const supa = supaClient();
    if (!supa) { resolve(null); return; }
    let joined = false, stopped = false, opened = false;
    let link: RtcLink | null = null;
    const myId = 'g-' + rnd();
    const ch = supa.channel(roomId);

    const halt = () => { stopped = true; };
    const fail = (reason: string) => {
      if (joined || stopped) return;
      joined = true; halt();
      lastSupabErr = reason;
      if (retryT) clearInterval(retryT);
      try { link?.close(); } catch { /* */ }
      void ch.unsubscribe();
      resolve(null);
    };
    let retryT: ReturnType<typeof setInterval> | null = null;
    let lastOffer: any = null;
    const closedAfterJoin = () => {
      if (!opened || stopped) return;
      halt(); void ch.unsubscribe();
      cb.onClose();
    };

    ch.on('broadcast', { event: 'sig' }, ({ payload }: any) => {
      if (stopped || !payload) return;
      const data = payload.data;
      if (!data || !link) return;
      void (async () => {
        try {
          if (data.t === 'answer' && !opened) await link!.acceptAnswer(data.sdp);
          else if (data.t === 'ice') await link!.addIce(data.c);
          else if (data.t === 'full') fail('комната уже занята');
        } catch { /* */ }
      })();
    });

    const boot = async () => {
      const st = await new Promise<string>((res) => ch.subscribe((s) => res(s), 8000));
      if (st !== 'SUBSCRIBED') { lastSupabErr = 'канал не подписался (' + st + ')'; resolve(null); return; }
      if (stopped) { void ch.unsubscribe(); return; }
      link = new RtcLink((m) => {
        if (m && m.t === 'offer') lastOffer = m;
        void ch.send({ type: 'broadcast', event: 'sig', payload: { from: myId, data: m } });
      });
      link.on('open', () => {
        if (stopped) { link?.close(); return; }
        opened = true;
        if (joined) { link?.close(); return; }
        joined = true;
        const lk = link!;
        lk.on('data', (m) => { if (!stopped) cb.onMsg(m); });
        lk.on('close', () => { if (opened && !stopped) closedAfterJoin(); });
        if (retryT) { clearInterval(retryT); retryT = null; }
        lastSupabErr = '';
        resolve({
          send: (m) => lk.send(m),
          close: () => { if (stopped) return; halt(); if (retryT) clearInterval(retryT); void ch.unsubscribe(); lk.close(); },
        });
      });
      link.on('close', () => { if (!joined) fail('P2P-соединение сброшено'); });
      try { await link.startAsOfferer(); } catch { fail('оффер не отправился'); return; }
      // ретрай оффера: пока нет ответа — повторяем каждые 3 с
      retryT = setInterval(() => { if (!opened && !stopped && lastOffer) void ch.send({ type: 'broadcast', event: 'sig', payload: { from: myId, data: lastOffer } }); }, 3000);
      setTimeout(() => { if (!joined && !stopped) fail('нет ответа от хоста'); }, 9000);
    };
    void boot();
  });
}
