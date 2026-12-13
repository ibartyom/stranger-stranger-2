import { useEffect, useRef, useState } from 'react';
import { getPortrait } from '../game/portraits';

function Digit({ v }: { v: number }) {
  const [st, setSt] = useState({ cur: v, old: v, key: 0 });
  useEffect(() => { if (v !== st.cur) setSt((p) => ({ cur: v, old: p.cur, key: p.key + 1 })); }, [v]);
  return (
    <div className="digit">
      {st.key === 0 ? <span>{st.cur}</span> : (
        <>
          <span key={'o' + st.key} className="out">{st.old}</span>
          <span key={'n' + st.key} className="in">{st.cur}</span>
        </>
      )}
    </div>
  );
}
export function Timer({ sec }: { sec: number }) {
  const m = Math.min(99, Math.floor(sec / 60)), s = sec % 60;
  return (
    <div className="timer px-text">
      <Digit v={Math.floor(m / 10)} /><Digit v={m % 10} /><span className="lbl">м.</span>
      <Digit v={Math.floor(s / 10)} /><Digit v={s % 10} /><span className="lbl">с.</span>
    </div>
  );
}

function Face({ id, ghost, small }: { id: string; ghost: boolean; small?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, g = cv.getContext('2d')!, S = 32; g.imageSmoothingEnabled = false; g.clearRect(0, 0, S, S);
    const p = getPortrait(id, false)!;
    // пиксельный круг
    const mask = (r: number) => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const dx = x + 0.5 - S / 2, dy = y + 0.5 - S / 2; if (dx * dx + dy * dy <= r * r) g.fillRect(x, y, 1, 1); } };
    g.fillStyle = '#0b0a10'; mask(16); g.fillStyle = ghost ? '#8c8aa0' : '#efeff6'; mask(15); g.fillStyle = '#e8262b'; mask(13.6); g.fillStyle = '#2a2a36'; mask(12.6);
    g.save(); g.beginPath(); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const dx = x + 0.5 - S / 2, dy = y + 0.5 - S / 2; if (dx * dx + dy * dy <= 12.6 * 12.6) g.rect(x, y, 1, 1); } g.clip();
    g.drawImage(p, 0, 4, 66, 66, -10, -6, 56, 56);
    if (ghost) { g.fillStyle = 'rgba(140,170,210,.55)'; g.fillRect(0, 0, S, S); }
    g.restore();
  }, [id, ghost]);
  return <canvas ref={ref} width={32} height={32} className={'hud-face' + (small ? ' small' : '')} />;
}

function DeckIcon({ n }: { n: number }) { return <div className="deck"><i /><i /><i /><b>{n}</b></div>; }

export function Hud({ ui }: { ui: any }) {
  const me = ui.me, o = 1 - me, ids = ['norris', 'capri'];
  const bar = (i: number, small = false) => (
    <div className={'hpbar' + (small ? ' small' : '') + (ui.ghost[i] ? ' ghost' : '')}><i style={{ width: (ui.max[i] ? (ui.hp[i] / ui.max[i]) * 100 : 0) + '%' }} /></div>
  );
  return (
    <>
      <div className="hud">
        <div className="hud-agent">
          <Face id={ids[me]} ghost={ui.ghost[me]} />
          <div className="hud-info">
            <div className="hp-row px-text">{bar(me)}<DeckIcon n={5} /></div>
            <div className="hp-num px-text">{ui.ghost[me] ? 'ПРИЗРАК' : `${ui.hp[me]} / ${ui.max[me]}`}</div>
          </div>
        </div>
        <Timer sec={ui.clock} />
        <div className="hud-agent" style={{ opacity: 0.9 }}>
          <Face id={ids[o]} ghost={ui.ghost[o]} small />
          <div className="hud-info">{bar(o, true)}<div className="hp-num px-text" style={{ fontSize: 'calc(var(--u) * 2.8)' }}>{ui.names[o]}{ui.partner ? '' : ' · ИИ'}</div></div>
        </div>
        <div className="maploc px-text">{ui.map}</div>
      </div>
      <div className="net px-text">{ui.partner ? <><b>●</b> напарник онлайн</> : <>напарник: ИИ</>}<br />{ui.netMsg}</div>
    </>
  );
}
