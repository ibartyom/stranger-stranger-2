import { useEffect, useRef, useState } from 'react';
import { scanRooms, Room } from '../game/net';
import { loadSupa, saveSupa, supabKeyCheck } from '../game/supab';
import { hasSave } from '../game/engine';
import { CARDS, CARD_ORDER, CONTROLS_HELP } from '../game/story';
import { cardIcon } from '../game/portraits';
import { buildArt, ART, scaled } from '../game/art';
import { mobSprites, humanSprites } from '../game/sprites';
import { initAudio } from '../game/audio';

function CardIcon({ id }: { id: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const g = ref.current!.getContext('2d')!; g.imageSmoothingEnabled = false; g.drawImage(cardIcon(id), 0, 0); }, [id]);
  return <canvas ref={ref} width={24} height={28} />;
}
function Controls({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-box px-text" onClick={(e) => e.stopPropagation()}>
        <h3>УПРАВЛЕНИЕ</h3>
        {CONTROLS_HELP.map(([k, v]) => <div key={k}><b>{k}</b> — {v}</div>)}
        <h3 style={{ marginTop: '1.6em' }}>КАРТЫ</h3>
        <div style={{ fontSize: '.8em', color: '#8c8aa0' }}>На картах нет подписей — вот что означают значки.</div>
        <div className="cards-legend">
          {CARD_ORDER.map((id) => <div key={id}><CardIcon id={id} /><span><b>{CARDS[id].n}</b><br />{CARDS[id].desc}{CARDS[id].cd ? ` КД: ${CARDS[id].cd}.` : ''}</span></div>)}
        </div>
        <div style={{ marginTop: '1.6em', textAlign: 'center', color: '#8c8aa0' }}>[ клик — закрыть ]</div>
      </div>
    </div>
  );
}
function MenuArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    buildArt(); const cv = ref.current!, g = cv.getContext('2d')!; let raf = 0; const t0 = performance.now();
    const sc = mobSprites('scarecrow')[0][0], nor = humanSprites('norris')[3][0], cap = humanSprites('capri')[3][0];
    const loop = () => {
      const t = (performance.now() - t0) / 1000; g.imageSmoothingEnabled = false; g.clearRect(0, 0, cv.width, cv.height);
      for (let x = 0; x < cv.width; x += 4) { const h = 20 + ((x * 7) % 11) + Math.sin(t * 1.6 + x * 0.2) * 2; g.fillStyle = x % 8 ? '#3a3320' : '#4a4028'; g.fillRect(x, cv.height - h, 2, h); g.fillStyle = '#6a5a30'; g.fillRect(x - 1, cv.height - h - 2, 3, 4); }
      g.save(); g.translate(150, cv.height - 18); g.rotate(Math.sin(t * 1.3) * 0.07); g.drawImage(sc, -11, -28, 22, 30); g.restore();
      const f = ART.crowFly[Math.floor(t * 8) % 2]; const cx = (t * 22) % (cv.width + 40) - 20; g.drawImage(f, cx, 20 + Math.sin(t * 2) * 5);
      g.drawImage(nor, 230, cv.height - 28); g.drawImage(cap, 246, cv.height - 28);
      raf = requestAnimationFrame(loop);
    };
    loop(); return () => cancelAnimationFrame(raf);
  }, []);
  void scaled;
  return <canvas ref={ref} className="menu-art" width={320} height={90} style={{ width: '100%', height: '40vh' }} />;
}

export default function Menu({ onStart, msg }: { onStart: (k: any) => void; msg: string }) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [netSt, setNetSt] = useState<{ sig: boolean | null; peerjs: boolean | null; supab: boolean | null }>({ sig: null, peerjs: null, supab: null });
  const [keys, setKeys] = useState(false);
  const [netOpen, setNetOpen] = useState(false);
  const [suUrl, setSuUrl] = useState(() => loadSupa()?.url || '');
  const [suKey, setSuKey] = useState(() => loadSupa()?.key || '');
  const [keyChk, setKeyChk] = useState('');
  useEffect(() => { const stop = scanRooms(setRooms, setNetSt); return stop; }, []);
  const save = hasSave();
  return (
    <div className="menu" onPointerDown={initAudio}>
      <MenuArt />
      <div className="menu-left">
        <div className="menu-title px-text">STRANGER,<br />STRANGER… 2<small>БЮРО СТРАННОЙ ХЕРНИ · ЗОНА 12</small></div>
        <div>
          <button className="menu-btn" onClick={() => onStart({ kind: 'new' })}>Новая игра</button>
          <button className="menu-btn" disabled={!save} onClick={() => save && onStart({ kind: 'cont' })}>Продолжить</button>
          <button className="menu-btn" onClick={() => setKeys(true)}>Управление</button>
          <button className="menu-btn" onClick={() => setNetOpen(true)}>Сеть</button>
        </div>
        <div className="menu-msg px-text">{msg}</div>
      </div>
      <div className="menu-right">
        <h2 className="px-text">Списки БСХ</h2>
        <div className="empty px-text">супабейз {netSt.supab === null ? '—' : netSt.supab ? '✓' : '✗'} · локальный {netSt.sig === null ? '…' : netSt.sig ? '✓' : '✗'} · облако {netSt.peerjs === null ? '…' : netSt.peerjs ? '✓' : '✗'} · комнат: {rooms.length}</div>
        {rooms.length === 0 ? <div className="empty px-text">Тут пока пусто</div> : rooms.map((r) => (
          <button key={r.id} className="room px-text" onClick={() => onStart({ kind: 'join', id: r.id, ch: r.ch, pid: r.pid })}>{r.title}<small>{r.host ? r.host + ' · ' : ''}агентов: {r.players}/2 · присоединиться</small></button>
        ))}
      </div>
      {keys && <Controls onClose={() => setKeys(false)} />}
      {netOpen && (
        <div className="modal" onClick={() => setNetOpen(false)}>
          <div className="modal-box px-text" onClick={(e) => e.stopPropagation()}>
            <h3>СЕТЬ · КОМНАТЫ БСХ</h3>
            <div style={{ fontSize: '.85em', color: '#8c8aa0', lineHeight: 1.6 }}>
              Канал списка комнат через Supabase Realtime. Вставьте <b>обе</b> переменные —
              одинаковые у обоих игроков. Ключ публичный (anon), БД не нужна.
            </div>
            <div style={{ marginTop: '1em', textAlign: 'left' }}>
              <div><b>SUPABASE_URL</b></div>
              <input value={suUrl} onChange={(e) => setSuUrl(e.target.value)} placeholder="https://xxxx.supabase.co"
                style={{ width: '100%', background: '#14131c', border: '1px solid #3a3752', color: '#e8e6f5', padding: '.45em', margin: '.25em 0 .8em', font: 'inherit' }} />
              <div><b>SUPABASE_ANON_KEY</b></div>
              <input value={suKey} onChange={(e) => setSuKey(e.target.value)} placeholder="eyJhbGciOiJIUzI1NiIs..."
                style={{ width: '100%', background: '#14131c', border: '1px solid #3a3752', color: '#e8e6f5', padding: '.45em', margin: '.25em 0 1em', font: 'inherit' }} />
              <div style={{ textAlign: 'center' }}>
                <button className="menu-btn" onClick={() => { saveSupa({ url: suUrl.trim(), key: suKey.trim() }); location.reload(); }}>Сохранить</button>{' '}
                <button className="menu-btn" onClick={() => { setKeyChk('проверяю…'); void supabKeyCheck({ url: suUrl.trim(), key: suKey.trim() }).then((r) => setKeyChk(r.ok ? '✓ ключ принят' : '✗ ' + r.err)); }}>Проверить ключ</button>
              </div>
              {keyChk && <div style={{ marginTop: '.6em', color: keyChk.startsWith('✓') ? '#7ddc7d' : keyChk.startsWith('✗') ? '#e07a7a' : '#8c8aa0', fontSize: '.9em' }}>{keyChk}</div>}
            </div>
            <div style={{ marginTop: '1.2em', textAlign: 'center', color: '#8c8aa0' }}>[ клик — закрыть ]</div>
          </div>
        </div>
      )}
    </div>
  );
}
