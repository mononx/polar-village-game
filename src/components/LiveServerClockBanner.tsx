import React, { useEffect, useRef, useState } from 'react';

export interface LiveServerClockBannerProps {
  serverTimeOffsetMs?: number;
  label?: string;
  variant?: 'activated' | 'completed' | 'default';
  className?: string;
}

function formatServerClockHMS(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '--:--:--';
  return new Date(ms).toTimeString().slice(0, 8);
}

export const LiveServerClockBanner: React.FC<LiveServerClockBannerProps> = ({
  serverTimeOffsetMs = 0,
  label = 'LIVE · 伺服器即時時鐘（防截圖驗證）',
  variant = 'default',
  className = '',
}) => {
  const offsetRef = useRef<number>(serverTimeOffsetMs);
  offsetRef.current = serverTimeOffsetMs;

  const [clockMs, setClockMs] = useState<number>(() => Date.now() + offsetRef.current);

  useEffect(() => {
    setClockMs(Date.now() + offsetRef.current);
    const id = window.setInterval(() => {
      setClockMs(Date.now() + offsetRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [serverTimeOffsetMs]);

  const themeClass =
    variant === 'completed'
      ? 'bg-emerald-950/95 border-emerald-400/80 shadow-[0_8px_24px_rgba(16,185,129,0.22)]'
      : variant === 'activated'
      ? 'bg-[#1a1103]/95 border-amber-400/85 shadow-[0_8px_24px_rgba(245,158,11,0.24)]'
      : 'bg-[#040d0a]/95 border-gold-400/65 shadow-[0_8px_22px_rgba(0,0,0,0.45)]';

  const labelTextClass =
    variant === 'completed'
      ? 'text-emerald-200'
      : variant === 'activated'
      ? 'text-amber-200'
      : 'text-gold-200';

  return (
    <div
      role="timer"
      aria-live="off"
      className={`rounded-2xl border-2 px-4 py-3 text-center space-y-1 ${themeClass} ${className}`.trim()}
    >
      <div className={`inline-flex items-center justify-center gap-2 text-[11px] font-extrabold tracking-wide ${labelTextClass}`}>
        <span
          aria-hidden="true"
          className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-emerald-300/40 pv-live-dot shrink-0"
        />
        <span>{label}</span>
      </div>
      <div className="font-mono tabular-nums text-3xl sm:text-4xl font-black tracking-[0.14em] text-white leading-none drop-shadow">
        {formatServerClockHMS(clockMs)}
      </div>
    </div>
  );
};
