// =========================================================================
//  Сигналинг «Списки БСХ» — same-origin HTTP long-poll + WebRTC DataChannel.
//  Всё идёт через тот же сервер, что отдаёт страницу: без ключей, без
//  внешних сервисов и без WebSocket (только HTTP + P2P WebRTC).
//  Запасной канал для статики/аутсайда — облако PeerJS (см. net.ts).
// =========================================================================

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const ORIGIN = (typeof location !== 'undefined' && location.origin && location.origin !== 'null') ? location.origin : '';
const BASE = ORIGIN + '/signal';

async function jfetch(path: string, opts: { post?: unknown; ms?: number } = {}): Promise<any> {
  try {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), opts.ms ?? 4000);
    const init: RequestInit = opts.post !== undefined
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(opts.post), signal: ac.signal, cache: 'no-store' }
      : { signal: ac.signal, cache: 'no-store' };
    const r = await fetch(BASE + path, init);
    clearTimeout(t);
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

export interface SigRoomInfo { id: string; slot: number; title: string; players: number; host?: string; uid?: string }

export async function fetchSigRooms(): Promise<SigRoomInfo[] | null> {
  const d = await jfetch('/rooms', { ms: 3000 });
  return d && Array.isArray(d.rooms) ? (d.rooms as SigRoomInfo[]) : null;
}

// ---------------------------------------------------------------- WebRTC ---
type LinkEvent = 'open' | 'data' | 'close';
const ICE: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

/** DataChannel-мост с интерфейсом, совместимым с peerjs DataConnection. */
export class RtcLink {
  open = false;
  readonly pc: RTCPeerConnection;
  private dc: RTCDataChannel | null = null;
  private hs: Partial<Record<LinkEvent, ((d?: any) => void)[]>> = {};
  private iceQ: any[] = [];
  private dead = false;
  private discT: ReturnType<typeof setTimeout> | null = null;
  constructor(private out: (m: any) => void) {
    this.pc = new RTCPeerConnection({ iceServers: ICE });
    this.pc.onicecandidate = (e) => { if (e.candidate) this.out({ t: 'ice', c: e.candidate.toJSON() }); };
    this.pc.onconnectionstatechange = () => {
      const st = this.pc.connectionState;
      if (st === 'disconnected') { if (!this.discT) this.discT = setTimeout(() => this.kill(), 6000); }
      else if (this.discT) { clearTimeout(this.discT); this.discT = null; }
      if (st === 'failed' || st === 'closed') this.kill();
    };
    this.pc.ondatachannel = (e) => this.attach(e.channel);
  }
  on(ev: LinkEvent, cb: (d?: any) => void) {
    if (!this.hs[ev]) this.hs[ev] = [];
    this.hs[ev]!.push(cb);
    return this;
  }
  private emit(ev: LinkEvent, d?: any) {
    for (const f of this.hs[ev] || []) try { f(d); } catch { /* */ }
  }
  private attach(dc: RTCDataChannel) {
    if (this.dc || this.dead) { try { dc.close(); } catch { /* */ } return; }
    this.dc = dc;
    dc.binaryType = 'arraybuffer';
    dc.onopen = () => {
      if (this.dead) { try { dc.close(); } catch { /* */ } return; }
      this.open = true;
      this.emit('open');
    };
    dc.onmessage = (e) => {
      try { this.emit('data', JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data))); } catch { /* */ }
    };
    dc.onclose = () => this.kill();
    dc.onerror = () => this.kill();
  }
  /** Гость: создаёт DataChannel и шлёт offer (ice кандидаты уходят через out). */
  async startAsOfferer(): Promise<void> {
    const dc = this.pc.createDataChannel('m');
    this.attach(dc);
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    this.out({ t: 'offer', sdp: offer.sdp });
  }
  /** Хост: принимает offer, отвечает answer. */
  async acceptOffer(sdp: string): Promise<void> {
    await this.pc.setRemoteDescription({ type: 'offer', sdp });
    await this.flushIce();
    const ans = await this.pc.createAnswer();
    await this.pc.setLocalDescription(ans);
    this.out({ t: 'answer', sdp: ans.sdp });
  }
  /** Гость: принимает answer. */
  async acceptAnswer(sdp: string): Promise<void> {
    await this.pc.setRemoteDescription({ type: 'answer', sdp });
    await this.flushIce();
  }
  /** Кандидат: буферизуется, пока remoteDescription не установлен. */
  async addIce(c: any): Promise<void> {
    if (!c) return;
    if (!this.pc.remoteDescription) { if (this.iceQ.length < 32) this.iceQ.push(c); return; }
    try { await this.pc.addIceCandidate(c); } catch { /* */ }
  }
  private async flushIce() {
    const q = this.iceQ.splice(0);
    for (const c of q) try { await this.pc.addIceCandidate(c); } catch { /* */ }
  }
  send(m: any) {
    if (this.dc && this.dc.readyState === 'open') try { this.dc.send(JSON.stringify(m)); } catch { /* */ }
  }
  close() { this.kill(); }
  private kill() {
    if (this.dead) return;
    this.dead = true;
    this.open = false;
    if (this.discT) { clearTimeout(this.discT); this.discT = null; }
    try { this.dc?.close(); } catch { /* */ }
    try { this.pc.close(); } catch { /* */ }
    this.emit('close');
  }
}

// ----------------------------------------------------------------- ХОСТ ----
export interface SigHostCtl { id: string; slot: number; title: string; close(): void }

export function sigHostStart(o: {
  uid: string;
  hostName: string;
  titleFor: (slot: number) => string;
  canAccept: () => boolean;
  onLink: (link: RtcLink, from: string) => void;
}): Promise<SigHostCtl | null> {
  return new Promise((resolve) => {
    let stopped = false;
    let id = '';
    let slot = -1;
    let title = '';
    const links = new Map<string, RtcLink>();
    const early = new Map<string, any[]>(); // ice, пришедшие раньше offer

    const register = async (withId: boolean) => {
      const b: any = { kind: 'host', uid: o.uid, host: o.hostName };
      if (withId && id) { b.id = id; b.title = title; b.players = o.canAccept() ? 1 : 2; }
      const d = await jfetch('/register', { post: b, ms: 3000 });
      if (stopped || !d || !d.id) return false;
      id = d.id;
      if (typeof d.slot === 'number' && d.slot !== slot) { slot = d.slot; title = o.titleFor(slot); }
      return true;
    };

    const boot = async () => {
      if (!(await register(false))) { resolve(null); return; }
      const ctl: SigHostCtl = {
        get id() { return id; },
        get slot() { return slot; },
        get title() { return title; },
        close: () => {
          stopped = true;
          void jfetch('/leave', { post: { id }, ms: 2000 });
          for (const l of [...links.values()]) l.close();
          links.clear();
          early.clear();
        },
      };
      resolve(ctl);

      // heartbeat: комната остаётся в «Списках БСХ»
      void (async () => {
        while (!stopped) {
          await sleep(1000);
          if (stopped) return;
          await register(true);
        }
      })();

      // long-poll: офферы и кандидаты от гостей
      void (async () => {
        while (!stopped) {
          const d = await jfetch('/poll?peer=' + encodeURIComponent(id) + '&wait=8000', { ms: 13000 });
          if (stopped) return;
          if (!d) { await sleep(1200); continue; }
          if (d.gone) {
            // сервер перезапустился — пробуем вернуться под новым id
            if (!(await register(true))) await sleep(2500);
            continue;
          }
          for (const msg of d.msgs || []) {
            if (stopped) return;
            const from = msg && msg.from;
            const data = msg && msg.data;
            if (!from || !data) continue;
            try {
              if (data.t === 'offer') {
                if (links.has(from)) continue;
                if (!o.canAccept()) {
                  void jfetch('/message', { post: { to: from, from: id, data: { t: 'full' } }, ms: 3000 });
                  continue;
                }
                const link = new RtcLink((m) => { void jfetch('/message', { post: { to: from, from: id, data: m }, ms: 3000 }); });
                links.set(from, link);
                link.on('close', () => { links.delete(from); early.delete(from); });
                const buffered = early.get(from);
                if (buffered) { early.delete(from); for (const c of buffered) void link.addIce(c); }
                o.onLink(link, from);
                await link.acceptOffer(data.sdp);
              } else if (data.t === 'ice') {
                const l = links.get(from);
                if (l) await l.addIce(data.c);
                else {
                  const arr = early.get(from) || [];
                  if (arr.length < 16) arr.push(data.c);
                  early.set(from, arr);
                }
              }
            } catch { /* битый пакет — пропускаем */ }
          }
        }
      })();
    };
    void boot();
  });
}

// ----------------------------------------------------------------- ГОСТЬ ---
export interface SigGuestCtl { send(m: any): void; close(): void }

export function sigJoin(roomId: string, cb: { onMsg: (m: any) => void; onClose: () => void }): Promise<SigGuestCtl | null> {
  return new Promise((resolve) => {
    let joined = false;   // результат join уже решён
    let stopped = false;  // все циклы остановлены
    let opened = false;
    let link: RtcLink | null = null;
    let myId = '';

    const halt = () => { stopped = true; };
    const leave = () => { if (myId) void jfetch('/leave', { post: { id: myId }, ms: 2000 }); };
    const fail = () => {
      if (joined || stopped) return;
      joined = true;
      halt();
      leave();
      try { link?.close(); } catch { /* */ }
      resolve(null);
    };
    const closedAfterJoin = () => {
      if (!opened || stopped) return;
      halt();
      leave();
      cb.onClose();
    };
    const out = (m: any) => {
      if (!myId) return;
      void (async () => {
        const d = await jfetch('/message', { post: { to: roomId, from: myId, data: m }, ms: 3000 });
        if (d && d.gone) fail(); // хост успел уйти
      })();
    };

    const boot = async () => {
      const reg = await jfetch('/register', { post: { kind: 'guest' }, ms: 3500 });
      if (!reg || !reg.id) { fail(); return; }
      myId = reg.id;
      link = new RtcLink(out);
      link.on('open', () => {
        if (stopped) { link?.close(); return; }
        opened = true;
        if (joined) { link?.close(); return; }
        joined = true;
        const lk = link!;
        lk.on('data', (m) => { if (!stopped) cb.onMsg(m); });
        lk.on('close', () => { if (opened && !stopped) closedAfterJoin(); });
        resolve({
          send: (m) => lk.send(m),
          close: () => { if (stopped) return; halt(); leave(); lk.close(); },
        });
      });
      link.on('close', () => { if (!joined) fail(); });

      // опрос ответа/кандидатов — стартуем до оферта, чтобы ничего не пропустить.
      // После открытия DataChannel опрос не нужен: жизнь соединения и уход
      // хоста контролируются самим WebRTC (не выкидываем гостя из-за сбоя HTTP).
      void (async () => {
        while (!stopped) {
          const d = await jfetch('/poll?peer=' + encodeURIComponent(myId) + '&wait=8000', { ms: 13000 });
          if (stopped || opened) return;
          if (!d) { await sleep(1200); continue; }
          if (d.gone) { if (opened) closedAfterJoin(); else fail(); return; }
          for (const msg of d.msgs || []) {
            const data = msg && msg.data;
            if (!data || !link || stopped) continue;
            try {
              if (data.t === 'answer' && !opened) await link.acceptAnswer(data.sdp);
              else if (data.t === 'ice') await link.addIce(data.c);
              else if (data.t === 'full') { fail(); return; }
            } catch { /* */ }
          }
        }
      })();

      try { await link.startAsOfferer(); } catch { fail(); return; }
      setTimeout(() => { if (!joined && !stopped) fail(); }, 15000);
    };
    void boot();
  });
}
