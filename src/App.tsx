import { useCallback, useState } from 'react';
import Menu from './ui/Menu';
import GameView, { StartKind } from './ui/GameView';

export default function App() {
  const [start, setStart] = useState<StartKind | null>(null);
  const [msg, setMsg] = useState('');
  const onExit = useCallback((m?: string) => { setMsg(m || ''); setStart(null); }, []);
  if (start) return <GameView key={JSON.stringify(start) + Date.now()} start={start} onExit={onExit} />;
  return <Menu msg={msg} onStart={(k) => { setMsg(''); setStart(k); }} />;
}
