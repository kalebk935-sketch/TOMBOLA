import { useEffect, useState } from 'react';

export function useRemaining(until: string | Date | null) {
  const [ms, setMs] = useState(() => (until ? new Date(until).getTime() - Date.now() : 0));
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => setMs(new Date(until).getTime() - Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  return Math.max(0, ms);
}

export function Countdown({ until }: { until: string }) {
  const ms = useRemaining(until);
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
  const urgent = ms < 120_000;
  return (
    <div role="timer" aria-live="polite" className={`font-display text-5xl font-bold tabular-nums ${urgent ? 'text-alert' : 'text-ink'}`}>
      {ms === 0 ? 'Expiré' : `${m}:${String(s).padStart(2, '0')}`}
    </div>
  );
}
