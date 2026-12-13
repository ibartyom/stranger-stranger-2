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

/** Жёсткая проверка ключа: GET /rest/v1/ принимает только валидный ключ проекта.
 *  Дополнительно отвергает service_role («sb_secret_…») — в клиенте его нельзя. */
export async function supabKeyCheck(cfg?: SupaCfg): Promise<{ ok: boolean; err: string }> {
  const c = cfg && cfg.url && cfg.key ? cfg : loadSupa();
  if (!c) return { ok: false, err: 'ключи не заданы' };
  try {
    const part = c.key.split('.')[1] || '';
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    if (payload && payload.role === 'service_role') {
      return { ok: false, err: 'это СЕКРЕТНЫЙ ключ (service_role) — в клиенте нельзя, возьмите anon или publishable' };
    }
  } catch { /* не JWT (publishable) — это нормально, проверяем сетью */ }
  try {
    const res = await fetch(c.url.replace(/\/$/, '') + '/rest/v1/', {
      headers: { apikey: c.key, Authorization: 'Bearer ' + c.key },
    });
    if (res.ok) return { ok: true, err: '' };
    return { ok: false, err: 'сервер отклонил ключ (HTTP ' + res.status + ')' };
  } catch (e) {
    return { ok: false, err: 'нет связи с проектом: ' + (e as Error).message };
  }
}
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
    let reply: (to: string, data: any) => void = () => { /* заполняется в boot */ };

    // приём сигнальных сообщений из любой из двух тем
    const handleSig = (payload: any) => {
      if (stopped || !payload) return;
      if (payload.to && payload.to !== id) return;
      const from = payload.from, data = payload.data;
      if (!from || !data) return;
      void (async () => {
        try {
          if (data.t === 'offer') {
            if (links.has(from)) return;
            if (!o.canAccept()) { reply(from, { t: 'full' }); return; }
            const link = new RtcLink((m) => reply(from, m));
            links.set(from, link);
            link.on('close', () => { links.delete(from); early.delete(from); });
            setTimeout(() => { if (!link.open) link.close(); }, 12000);
            const buf = early.get(from);
            if (buf) { early.delete(from); for (const c of buf) void link.addIce(c); }
            o.onLink(link, from);
            await link.acceptOffer(data.sdp);
          } else if (data.t === 'ice') {
            const l = links.get(from);
            if (l) await l.addIce(data.c);
            else { const arr = early.get(from) || []; if (arr.length < 16) arr.push(data.c); early.set(from, arr); }
          }
        } catch { /* битый пакет */ }
      })();
    };

    const boot = async () => {
      const list = supa.channel(LIST_CH);
      const sig = supa.channel(id);
      // ответ гостю — в обе темы (тема комнаты + общий список), дубликаты отфильтруются
      reply = (to: string, data: any) => {
        const msg = { to, from: id, data };
        try { void sig.send({ type: 'broadcast', event: 'sig', payload: msg }); } catch { /* */ }
        try { void list.send({ type: 'broadcast', event: 'sig', payload: msg }); } catch { /* */ }
      };
      // приём: из темы комнаты и из общего списка (если to === id)
      sig.on('broadcast', { event: 'sig' }, ({ payload }: any) => handleSig(payload));
      list.on('broadcast', { event: 'sig' }, ({ payload }: any) => handleSig(payload));

      // подписка с авто-повтором при обрыве
      const subscribe = (ch: any) => new Promise<string>((res) => {
        let settled = false, tries = 0;
        const cb = (st: string) => {
          if (stopped) return;
          if (st === 'SUBSCRIBED') { if (!settled) { settled = true; res('SUBSCRIBED'); } return; }
          if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') {
            if (!settled && ++tries > 4) { settled = true; res(st); return; }
            if (!settled || true) setTimeout(() => { if (!stopped) { try { ch.subscribe(cb, 8000); } catch { /* */ } } }, 2000);
          }
        };
        void ch.subscribe(cb, 8000);
      });

      const st1 = await subscribe(list);
      if (st1 !== 'SUBSCRIBED' || stopped) { resolve(null); return; }
      const st2 = await subscribe(sig);
      if (st2 !== 'SUBSCRIBED' || stopped) { resolve(null); return; }

      const ctl: SupaHostCtl = {
        id,
        get title() { return o.titleFor(slot); },
        close: () => {
          if (stopped) return;
          stopped = true;
          if (announceTimer) clearInterval(announceTimer);
          try { void list.send({ type: 'broadcast', event: 'gone', payload: { uid: o.uid } }); } catch { /* */ }
          setTimeout(() => { try { void list.unsubscribe(); } catch { /* */ } try { void sig.unsubscribe(); } catch { /* */ } }, 150);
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
    const sig = supa.channel(roomId);   // тема комнаты
    const list = supa.channel(LIST_CH); // общий список — второй путь для offer/answer
    let retryT: ReturnType<typeof setInterval> | null = null;
    let lastOffer: any = null;

    const halt = () => { stopped = true; if (retryT) clearInterval(retryT); };
    const fail = (reason: string) => {
      if (joined || stopped) return;
      joined = true; halt();
      lastSupabErr = reason;
      try { link?.close(); } catch { /* */ }
      try { void sig.unsubscribe(); } catch { /* */ }
      try { void list.unsubscribe(); } catch { /* */ }
      resolve(null);
    };
    const closedAfterJoin = () => {
      if (!opened || stopped) return;
      halt();
      try { void sig.unsubscribe(); } catch { /* */ }
      try { void list.unsubscribe(); } catch { /* */ }
      cb.onClose();
    };

    // отправка в обе темы: тема комнаты + общий список (с to)
    const sendSig = (data: any) => {
      try { void sig.send({ type: 'broadcast', event: 'sig', payload: { to: roomId, from: myId, data } }); } catch { /* */ }
      try { void list.send({ type: 'broadcast', event: 'sig', payload: { to: roomId, from: myId, data } }); } catch { /* */ }
    };

    const onSig = (payload: any) => {
      if (stopped || !payload) return;
      if (payload.to && payload.to !== myId) return;
      const data = payload.data;
      if (!data || !link) return;
      void (async () => {
        try {
          if (data.t === 'answer' && !opened) await link!.acceptAnswer(data.sdp);
          else if (data.t === 'ice') await link!.addIce(data.c);
          else if (data.t === 'full') fail('комната уже занята');
        } catch { /* */ }
      })();
    };
    sig.on('broadcast', { event: 'sig' }, ({ payload }: any) => onSig(payload));
    list.on('broadcast', { event: 'sig' }, ({ payload }: any) => onSig(payload));

    const boot = async () => {
      const subscribe = (ch: any) => new Promise<string>((res) => {
        let settled = false;
        const cb = (st: string) => { if (!settled && !stopped && (st === 'SUBSCRIBED' || st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED')) { settled = true; res(st); } };
        void ch.subscribe(cb, 8000);
      });
      const st1 = await subscribe(sig);
      if (st1 !== 'SUBSCRIBED') {
        // вторая тема (общий список) — шанс, если тема комнаты недоступна
        const st2 = await subscribe(list);
        if (st2 !== 'SUBSCRIBED') { lastSupabErr = 'канал не подписался (' + st1 + ')'; resolve(null); return; }
      } else {
        void subscribe(list);
      }
      if (stopped) { try { void sig.unsubscribe(); } catch { /* */ } return; }

      link = new RtcLink((m) => {
        if (m && m.t === 'offer') lastOffer = m;
        sendSig(m);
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
          close: () => { if (stopped) return; halt(); try { void sig.unsubscribe(); } catch { /* */ } try { void list.unsubscribe(); } catch { /* */ } lk.close(); },
        });
      });
      link.on('close', () => { if (!joined) fail('P2P-соединение сброшено'); });
      try { await link.startAsOfferer(); } catch { fail('оффер не отправился'); return; }
      // ретрай оффера каждые 3 с, пока нет ответа
      retryT = setInterval(() => { if (!opened && !stopped && lastOffer) sendSig(lastOffer); }, 3000);
      setTimeout(() => { if (!joined && !stopped) fail('нет ответа от хоста'); }, 9000);
    };
    void boot();
  });
}
