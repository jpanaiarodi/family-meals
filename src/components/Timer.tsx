import { useEffect, useRef, useState } from 'react';

// A countdown for one recipe step. Beeps and buzzes when it's done (where the phone allows).
export function Timer({ minutes, big = false }: { minutes: number; big?: boolean }) {
  const [left, setLeft] = useState(minutes * 60);
  const [running, setRunning] = useState(false);
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => { setLeft(minutes * 60); setRunning(false); }, [minutes]);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => {
    if (left > 0 || !running) return;
    setRunning(false);
    try { navigator.vibrate?.([300, 150, 300]); } catch { /* not supported */ }
    try {
      const ctx = audio.current; if (!ctx) return;
      [0, 0.4, 0.8].forEach((t) => {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.frequency.value = 880; g.gain.value = 0.2; o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.25);
      });
    } catch { /* sound blocked */ }
  }, [left, running]);

  const start = () => {
    try { audio.current ??= new AudioContext(); } catch { /* no sound */ }
    if (left === 0) setLeft(minutes * 60);
    setRunning(true);
  };
  const mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, '0');
  const label = left === 0 ? 'Done!' : running ? `${mm}:${ss}` : left === minutes * 60 ? `${minutes} min` : `${mm}:${ss} paused`;
  return (
    <button type="button" className={`timer ${big ? 'big' : ''} ${running ? 'on' : ''} ${left === 0 ? 'done' : ''}`}
      onClick={running ? () => setRunning(false) : start}
      aria-label={running ? `Pause timer, ${mm} minutes ${ss} seconds left` : `Start ${minutes} minute timer`}>
      <span aria-hidden="true">⏱</span> <span aria-live="polite">{label}</span>
    </button>
  );
}
