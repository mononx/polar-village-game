import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Clock, Pause } from 'lucide-react';
import { audioFX } from '../lib/audio';
import {
  evaluateScheduleAt,
  formatScheduleClockHHMM,
  formatScheduleCountdown,
  type GameScheduleState,
} from '../lib/gameSchedule';

export interface GlobalScheduleTimerBarProps {
  schedule: GameScheduleState | null;
  serverTimeOffsetMs?: number;
  twistUnlocked?: boolean;
  compactFloating?: boolean;
}

export const GlobalScheduleTimerBar: React.FC<GlobalScheduleTimerBarProps> = ({
  schedule,
  serverTimeOffsetMs = 0,
  twistUnlocked = false,
  compactFloating = false,
}) => {
  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  const [serverNowMs, setServerNowMs] = useState<number>(
    () => Date.now() + serverTimeOffsetRef.current,
  );
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [minimized, setMinimized] = useState<boolean>(false);

  useEffect(() => {
    setServerNowMs(Date.now() + serverTimeOffsetRef.current);
  }, [serverTimeOffsetMs, schedule]);

  useEffect(() => {
    if (!schedule || schedule.phases.length === 0) return;
    const syncTick = () => {
      setServerNowMs(Date.now() + serverTimeOffsetRef.current);
    };
    syncTick();
    if (schedule.isPaused) return;
    const timer = window.setInterval(syncTick, 1000);
    return () => window.clearInterval(timer);
  }, [schedule]);

  const evalRes = useMemo(
    () => evaluateScheduleAt(schedule, serverNowMs),
    [schedule, serverNowMs],
  );

  if (!schedule || schedule.phases.length === 0 || evalRes.status === 'empty') {
    return null;
  }

  const labelText =
    evalRes.status === 'active' && evalRes.currentPhase
      ? evalRes.currentPhase.phaseName
      : (evalRes.status === 'upcoming' || evalRes.status === 'between') && evalRes.nextPhase
      ? `即將開始：${evalRes.nextPhase.phaseName}`
      : '本場活動已結束';

  const shortCount =
    evalRes.status === 'ended' ? '00:00' : formatScheduleCountdown(evalRes.remainingMs);

  // Fullscreen puzzle compact floating widget
  if (compactFloating) {
    return (
      <div className="fixed top-[calc(env(safe-area-inset-top)+0.45rem)] right-3 z-30 flex flex-col items-end gap-1.5 pointer-events-none">
        <button
          type="button"
          aria-expanded={drawerOpen}
          onClick={() => {
            audioFX.playTick();
            setDrawerOpen((v) => !v);
          }}
          className={`pointer-events-auto min-h-[34px] px-2.5 py-1 rounded-full border backdrop-blur-md shadow-lg flex items-center gap-1.5 text-[11px] font-bold transition-transform active:scale-95 ${
            evalRes.isPaused
              ? 'bg-amber-950/90 border-amber-400/70 text-amber-100'
              : twistUnlocked
              ? 'bg-[#190a1d]/90 border-rose-400/50 text-gold-200'
              : 'bg-[#071811]/90 border-gold-400/50 text-gold-200'
          }`}
        >
          {evalRes.isPaused ? (
            <Pause className="w-3 h-3 text-amber-300 shrink-0" aria-hidden="true" />
          ) : (
            <Clock className="w-3 h-3 text-emerald-300 shrink-0" aria-hidden="true" />
          )}
          <span className="max-w-[120px] truncate">{labelText}</span>
          <span className="font-mono tabular-nums font-extrabold text-white">{shortCount}</span>
        </button>

        {drawerOpen && (
          <div
            className={`pointer-events-auto w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border p-3 shadow-2xl backdrop-blur-xl text-xs space-y-2 ${
              twistUnlocked
                ? 'bg-[#120718]/95 border-rose-400/45 text-[#f3e7ef]'
                : 'bg-[#06150f]/95 border-gold-400/45 text-[#e4f1eb]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 font-extrabold text-gold-200">
              <span>全場多回合倒數時間表</span>
              <span className="font-mono text-[10px] text-[#9cb8ab]">伺服器時間對時</span>
            </div>
            <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
              {schedule.phases.map((p, idx) => {
                const isCurrent = idx === evalRes.currentIndex;
                const isPast = p.endTime <= evalRes.effectiveNowMs;
                return (
                  <div
                    key={p.phaseId}
                    className={`rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] border ${
                      isCurrent
                        ? 'bg-emerald-950/75 border-emerald-400/60 text-emerald-100 font-extrabold'
                        : isPast
                        ? 'bg-black/25 border-white/5 text-[#7d988c] opacity-65'
                        : 'bg-black/35 border-white/10 text-[#d7e8e0]'
                    }`}
                  >
                    <span className="truncate">{p.phaseName}</span>
                    <span className="font-mono tabular-nums shrink-0 text-[10px]">
                      {formatScheduleClockHHMM(p.startTime)}–{formatScheduleClockHHMM(p.endTime)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Standard collapsible sticky bar across all normal pages
  if (minimized) {
    return (
      <div className="sticky top-[env(safe-area-inset-top)] z-30 flex justify-end px-3 pt-1.5 pointer-events-none">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            setMinimized(false);
          }}
          className={`pointer-events-auto min-h-[34px] px-3 py-1 rounded-full border backdrop-blur-md shadow-lg flex items-center gap-1.5 text-[11px] font-bold ${
            evalRes.isPaused
              ? 'bg-amber-950/90 border-amber-400/65 text-amber-100'
              : twistUnlocked
              ? 'bg-[#190a1d]/92 border-rose-400/45 text-gold-200'
              : 'bg-[#071811]/92 border-gold-400/45 text-gold-200'
          }`}
        >
          <Clock className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
          <span className="max-w-[140px] truncate">{labelText}</span>
          <span className="font-mono tabular-nums font-extrabold text-white">{shortCount}</span>
          <ChevronDown className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="全場回合倒計時"
      className={`sticky top-[env(safe-area-inset-top)] z-30 w-full border-b backdrop-blur-xl ${
        twistUnlocked
          ? 'bg-[#120718]/92 border-rose-400/35 shadow-[0_6px_20px_rgba(0,0,0,0.42)]'
          : 'bg-[#06150f]/92 border-gold-500/30 shadow-[0_6px_20px_rgba(0,0,0,0.4)]'
      }`}
    >
      <div className="max-w-lg mx-auto px-3.5 py-2 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-expanded={drawerOpen}
            onClick={() => {
              audioFX.playTick();
              setDrawerOpen((v) => !v);
            }}
            className="min-w-0 flex-1 flex items-center gap-2 text-left py-0.5"
          >
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${
                evalRes.isPaused
                  ? 'bg-amber-400'
                  : evalRes.status === 'active'
                  ? 'bg-emerald-400 pv-live-dot'
                  : 'bg-sky-400'
              }`}
            />
            <span className="min-w-0 truncate text-xs font-extrabold text-gold-200">
              {labelText}
            </span>
            {evalRes.isPaused && (
              <span className="px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-400/60 text-[9.5px] font-extrabold text-amber-200 shrink-0">
                ⏸ 已暫停
              </span>
            )}
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`px-2.5 py-0.5 rounded-lg border font-mono tabular-nums text-xs font-extrabold ${
                evalRes.isPaused
                  ? 'bg-amber-950/80 border-amber-400/60 text-amber-200'
                  : 'bg-black/45 border-gold-400/45 text-white'
              }`}
            >
              {shortCount}
            </span>
            <button
              type="button"
              aria-label={drawerOpen ? '收合時間表' : '展開全部回合時間表'}
              onClick={() => {
                audioFX.playTick();
                setDrawerOpen((v) => !v);
              }}
              className="w-7 h-7 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-gold-200 active:scale-95"
            >
              {drawerOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              aria-label="縮細倒數列"
              onClick={() => {
                audioFX.playTick();
                setDrawerOpen(false);
                setMinimized(true);
              }}
              className="px-2 h-7 rounded-lg bg-white/5 border border-white/10 text-[10px] font-bold text-[#a9c4b8] active:scale-95"
            >
              收起
            </button>
          </div>
        </div>

        {evalRes.status === 'active' && (
          <div className="h-1 w-full rounded-full bg-black/40 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-300 ${
                evalRes.isPaused ? 'bg-amber-400' : 'bg-gradient-to-r from-emerald-400 to-gold-300'
              }`}
              style={{ width: `${evalRes.progressPct.toFixed(1)}%` }}
            />
          </div>
        )}

        {drawerOpen && (
          <div className="pt-1 border-t border-white/10 space-y-1.5 max-h-56 overflow-y-auto pb-1">
            {schedule.phases.map((p, idx) => {
              const isCurrent = idx === evalRes.currentIndex;
              const isPast = p.endTime <= evalRes.effectiveNowMs;
              return (
                <div
                  key={p.phaseId}
                  className={`rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] border ${
                    isCurrent
                      ? 'bg-emerald-950/75 border-emerald-400/55 text-emerald-100 font-extrabold'
                      : isPast
                      ? 'bg-black/25 border-white/5 text-[#7f9a8e] opacity-65'
                      : 'bg-black/35 border-white/10 text-[#d9eae2]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono text-[10px] text-gold-300 shrink-0">
                      {idx + 1}.
                    </span>
                    <span className="truncate">{p.phaseName}</span>
                  </div>
                  <span className="font-mono tabular-nums text-[10.5px] shrink-0">
                    {formatScheduleClockHHMM(p.startTime)}–{formatScheduleClockHHMM(p.endTime)}
                  </span>
                </div>
              );
            })}
            <div className="text-[10px] text-right text-[#8eab9f] font-mono">
              {schedule.updatedBy ? `由 ${schedule.updatedBy} 同步｜` : ''}
              伺服器對時自動無縫切換
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
