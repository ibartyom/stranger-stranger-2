import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { initEngine, stopEngine, startHost, startGuest, dialogAdvance, dialogChoose, overChoice, pauseResume, pauseSaveExit } from '../game/engine';
import { netLastError } from '../game/net';
import { uiStore, setUI, L } from '../game/state';
import { getPortrait } from '../game/portraits';
import { sfx } from '../game/audio';
import { Hud } from './Hud';

export type StartKind = { kind: 'new' } | { kind: 'cont' } | { kind: 'join'; id: string; ch?: 'sig' | 'peerjs' | 'supab'; pid?: string };

function Portrait({ id, talking }: { id: string; talking: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [blink, setBlink] = useState(false);
  useEffect(() => { let t: any; const loop = () => { setBlink(true); setTimeout(() => setBlink(false), 140); t = setTimeout(loop, 2600 + Math.random() * 2400); }; t = setTimeout(loop, 1800); return () => clearTimeout(t); }, [id]);
  useEffect(() => {
    const cv = ref.current; if (!cv) return; const p = getPortrait(id, blink); const g = cv.getContext('2d')!; g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cv.width, cv.height); if (p) g.drawImage(p, 0, 0);
  }, [id, blink]);
  return <div className={'dlg-por' + (talking ? ' talk' : '')}><canvas ref={ref} width={66} height={86} /></div>;
}

function Dialog({ d }: { d: any }) {
  const [shown, setShown] = useState(0);
  const full = d.text.length;
  useEffect(() => {
    setShown(0); L.dlgTyping = true; L.dlgSkip = false; let n = 0;
    const iv = setInterval(() => {
      if (L.dlgSkip) { n = full; L.dlgSkip = false; } else { n += 1; if (n % 3 === 0 && d.text[n] && d.text[n] !== ' ') sfx('blip'); }
      setShown(Math.min(n, full));
      if (n >= full) { L.dlgTyping = false; clearInterval(iv); }
    }, 22);
    return () => { clearInterval(iv); L.dlgTyping = false; };
  }, [d.key]);
  const done = shown >= full;
  const sel = d.sel ?? 0;
  const onClick = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).classList.contains('opt')) return;
    if (!done) { L.dlgSkip = true; return; }
    if (!d.opts.length) dialogAdvance();
  };
  const opts = done && d.opts.length ? (
    <div>{d.opts.map((o: string, i: number) => <button key={i} className={'opt' + (i === sel ? ' sel' : '')} onClick={() => dialogChoose(i)}>{i + 1}. {o}</button>)}</div>
  ) : null;
  const cls = d.w === 'norris' || d.w === 'capri' ? 'agent' : d.w === 'colossus' || d.w === 'chiefAbo' || d.w === 'digger' ? 'boss' : '';
  if (d.sys) {
    return (
      <div className="dbox" onPointerDown={onClick}>
        <div className="dlg-line px-text">{d.text.slice(0, shown)}{done && !d.opts.length && <span className="dlg-arrow"> ▼</span>}</div>
        {opts}
      </div>
    );
  }
  return (
    <div className="dlg" onPointerDown={onClick}>
      <Portrait id={d.w} talking={!done} />
      <div className="dlg-txt">
        <div className={'dlg-name ' + cls}>{d.name}</div>
        <div className="dlg-line px-text">{d.text.slice(0, shown)}{done && !d.opts.length && <span className="dlg-arrow"> ▼</span>}</div>
        {opts}
      </div>
    </div>
  );
}

const fmt = (s: number) => { const m = Math.floor(s / 60), c = s % 60; return `${m} мин. ${c} сек.`; };
function Ending({ ui }: { ui: any }) {
  return (
    <div className="credits">
      <div className="credits-scroll px-text">
        <h3>ЗОНА 12 ЗАКРЫТА</h3>
        <div>{ui.endKeep ? 'Росток Первого Колоса отправился в Бюро и занял подоконник Лили. Он тихо шуршит, когда никто не слышит. Лили говорит, что это «тихая фикусная терапия». Шеф пока не в курсе.' : 'Поле горело до рассвета. Колосья пели что-то вроде колыбельной — а потом стало тихо. В отчёте Шеф вычеркнул слово «аномалия» и написал «семейное недоразумение».'}</div>
        <h3>ИТОГ</h3>
        <div className="time">Время прохождения: {fmt(ui.clock)}</div>
        <h3>STRANGER, STRANGER… 2</h3>
        <div>Бюро Странной Херни<br />Агенты: Норрис и Капри</div>
        <h3>В РОЛЯХ</h3>
        <div>Шеф Бдительный · Лили · Тимофей<br />Зинаида Петровна · Ванька и Лидия Андреевна<br />Анатолич и Вовчик · Семён · Фёдор<br />Призрак-бухгалтер · Агафья<br />Рогатый Череп · Могильщик Хаггард<br />Первый Колос</div>
        <h3>БЛАГОДАРИМ ПШЕНИЦУ</h3>
        <div>За то, что слушала.</div>
        <h3>КОНЕЦ</h3>
      </div>
      <button className="ovbtn" style={{ position: 'absolute', right: 'calc(var(--u) * 5)', bottom: 'calc(var(--u) * 5)', zIndex: 5 }} onClick={() => overChoice('menu')}>В меню</button>
    </div>
  );
}

export default function GameView({ start, onExit }: { start: StartKind; onExit: (m?: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const ui: any = useSyncExternalStore(uiStore.subscribe, uiStore.get);
  const [u, setU] = useState(2);
  useEffect(() => { const f = () => setU(Math.min(innerWidth, (innerHeight * 16) / 9) / 384); f(); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  useEffect(() => {
    setUI({}); let alive = true;
    initEngine(ref.current!, (m) => { if (alive) onExit(m); });
    (async () => {
      if (start.kind === 'join') { const ok = await startGuest(start.id, start.ch, start.pid); if (!ok && alive) onExit('Не удалось подключиться: ' + (netLastError() || 'комната занята или недоступна')); }
      else await startHost(start.kind === 'cont');
    })();
    return () => { alive = false; stopEngine(); setUI({}); };
  }, []);
  const ready = ui.screen === 'game' && ui.loaded;
  return (
    <div className="stage-wrap">
      <div className="stage" style={{ width: 384 * u, height: 216 * u, ['--u' as any]: u + 'px' }}>
        <canvas ref={ref} width={384} height={216} onContextMenu={(e) => e.preventDefault()} />
        {ready && ui.mode !== 'battle' && !ui.ending && <Hud ui={ui} />}
        {ready && ui.mode === 'battle' && <BattleHud ui={ui} />}
        {ready && ui.dlg && ui.mode === 'map' && <Dialog d={ui.dlg} />}
        {ready && ui.hint && !ui.dlg && <div className="hint px-text">{ui.hint}</div>}
        {ready && ui.toast && <div key={ui.toast.id} className="toast px-text">{ui.toast.s}</div>}
        {ready && ui.pause && (
          <div className="modal">
            <div className="modal-box px-text" onClick={(e) => e.stopPropagation()}>
              <h3>ПАУЗА</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '.55em', alignItems: 'center', marginTop: '1em' }}>
                <button className="menu-btn" onClick={pauseResume}>Продолжить</button>
                <button className="menu-btn" onClick={pauseSaveExit}>{ui.role === 'host' ? 'Сохранить и выйти' : 'Выйти в меню'}</button>
              </div>
              <div style={{ marginTop: '1.2em', textAlign: 'center', color: '#8c8aa0' }}>[ ESC — продолжить ]</div>
            </div>
          </div>
        )}
        {ready && ui.banner && ui.mode === 'map' && !ui.dlg && <div key={ui.banner.id} className="banner px-text"><small>ЗОНА 12</small>{[...ui.banner.s].map((c: string, i: number) => <span key={i} style={{ animationDelay: i * 0.04 + 's' }}>{c === ' ' ? '\u00a0' : c}</span>)}</div>}
        {ready && ui.over && (
          <div className="overlay">
            <h2>ОБА АГЕНТА — ПРИЗРАКИ</h2>
            <p>Зона 12 тихо вздыхает. Бюро оформит это как «производственное недоразумение».</p>
            {ui.role === 'host' ? <button className="ovbtn" onClick={() => overChoice('load')}>Загрузить последний чекпоинт</button> : <p>Ждём решения напарника…</p>}
            <button className="ovbtn" onClick={() => overChoice('menu')}>Выйти в меню</button>
          </div>
        )}
        {ready && ui.ending > 0 && <Ending ui={ui} />}
        {!ready && <div className="connecting px-text"><span>{start.kind === 'join' ? 'Подключение к Зоне 12…' : 'Загрузка…'}</span></div>}
      </div>
    </div>
  );
}

function BattleHud({ ui }: { ui: any }) {
  return <div className="net px-text">{ui.partner ? <><b>●</b> напарник онлайн</> : <>напарник: ИИ</>}</div>;
}
