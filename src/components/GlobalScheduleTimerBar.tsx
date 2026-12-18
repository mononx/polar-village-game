import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Clock, Pause } from 'lucide-react';
import { audioFX } from '../lib/audio';
import {
  evaluateScheduleAt,
  formatScheduleClockHHMM,
  formatScheduleCountdown,
  isScheduleCountdownUrgent,
  type GameScheduleState,
} from '../lib/gameSchedule';

export interface GlobalScheduleTimerBarProps {
  schedule: GameScheduleState | null;
  serverTimeOffsetMs?: number;
  twistUnlocked?: boolean;
  compactFloating?: boolean;
  embeddedInStickyHeader?: boolean;
}

export const GlobalScheduleTimerBar: React.FC<GlobalScheduleTimerBarProps> = ({
  schedule,
  serverTimeOffsetMs = 0,
  twistUnlocked = false,
  compactFloating = false,
  embeddedInStickyHeader = false,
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

  const isUrgent = isScheduleCountdownUrgent(evalRes);

  const labelText =
    evalRes.status === 'active' && evalRes.currentPhase
      ? evalRes.currentPhase.phaseName
      : (evalRes.status === 'upcoming' || evalRes.status === 'between') && evalRes.nextPhase
      ? `即將開始：${evalRes.nextPhase.phaseName}`
      : '本場活動已結束';

  const statusEyebrow = evalRes.isPaused
    ? '⏸ 已暫停計時'
    : isUrgent
    ? '⚠️ 最後衝刺（不足 3 分鐘）'
    : evalRes.status === 'active'
    ? '🟢 當前回合倒數'
    : evalRes.status === 'ended'
    ? '本場行程'
    : '⏳ 下一回合即將開始';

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
          className={`pointer-events-auto min-h-[38px] px-3 py-1 rounded-full border-2 backdrop-blur-md shadow-xl flex items-center gap-2 text-xs font-extrabold transition-transform active:scale-95 ${
            evalRes.isPaused
              ? 'bg-amber-950/95 border-amber-400/80 text-amber-100'
              : isUrgent
              ? 'bg-[#680c1d]/95 border-rose-300 text-white pv-urgent-banner'
              : twistUnlocked
              ? 'bg-[#190a1d]/95 border-rose-400/60 text-gold-200'
              : 'bg-[#071811]/95 border-gold-400/60 text-gold-200'
          }`}
        >
          {evalRes.isPaused ? (
            <Pause className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
          ) : isUrgent ? (
            <AlertTriangle className="w-3.5 h-3.5 text-rose-200 shrink-0 pv-urgent" aria-hidden="true" />
          ) : (
            <Clock className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
          )}
          <span className="max-w-[125px] truncate">{labelText}</span>
          <span className="font-mono tabular-nums text-sm font-black text-white">{shortCount}</span>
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
                        ? isUrgent
                          ? 'bg-rose-950/85 border-rose-300 text-white font-extrabold'
                          : 'bg-emerald-950/75 border-emerald-400/60 text-emerald-100 font-extrabold'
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

  const stickyPosClass = embeddedInStickyHeader
    ? 'relative w-full'
    : 'sticky top-[env(safe-area-inset-top)] z-30';

  // Standard collapsible high-contrast sticky banner across all normal pages
  if (minimized) {
    return (
      <div
        className={`${stickyPosClass} flex justify-end px-3 pt-1.5 pointer-events-none`}
      >
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            setMinimized(false);
          }}
          className={`pointer-events-auto min-h-[38px] px-3.5 py-1 rounded-full border-2 backdrop-blur-md shadow-xl flex items-center gap-2 text-xs font-extrabold ${
            evalRes.isPaused
              ? 'bg-amber-950/95 border-amber-400/75 text-amber-100'
              : isUrgent
              ? 'bg-[#680c1d]/95 border-rose-300 text-white pv-urgent-banner'
              : twistUnlocked
              ? 'bg-[#190a1d]/95 border-rose-400/55 text-gold-200'
              : 'bg-[#071811]/95 border-gold-400/55 text-gold-200'
          }`}
        >
          {isUrgent ? (
            <AlertTriangle className="w-3.5 h-3.5 text-rose-200 shrink-0 pv-urgent" aria-hidden="true" />
          ) : (
            <Clock className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
          )}
          <span className="max-w-[140px] truncate">{labelText}</span>
          <span className="font-mono tabular-nums text-sm font-black text-white">{shortCount}</span>
          <ChevronDown className="w-3.5 h-3.5 opacity-85" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="全場回合倒計時"
      className={`${stickyPosClass} w-full border-b-2 backdrop-blur-xl transition-colors duration-300 ${
        isUrgent
          ? 'bg-gradient-to-r from-[#5e0a1a]/95 via-[#881126]/95 to-[#540917]/95 border-rose-400 pv-urgent-banner'
          : evalRes.isPaused
          ? 'bg-gradient-to-r from-[#271804]/95 via-[#332005]/95 to-[#241604]/95 border-amber-400/75 shadow-[0_6px_22px_rgba(0,0,0,0.45)]'
          : twistUnlocked
          ? 'bg-[#120718]/95 border-rose-400/45 shadow-[0_6px_24px_rgba(0,0,0,0.48)]'
          : 'bg-[#05140e]/95 border-gold-400/45 shadow-[0_6px_24px_rgba(0,0,0,0.45)]'
      }`}
    >
      <div className="max-w-lg mx-auto px-3.5 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2.5">
          <button
            type="button"
            aria-expanded={drawerOpen}
            onClick={() => {
              audioFX.playTick();
              setDrawerOpen((v) => !v);
            }}
            className="min-w-0 flex-1 text-left space-y-0.5 py-0.5"
          >
            <div className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full shrink-0 ${
                  evalRes.isPaused
                    ? 'bg-amber-400'
                    : isUrgent
                    ? 'bg-rose-300 pv-live-dot'
                    : evalRes.status === 'active'
                    ? 'bg-emerald-400 pv-live-dot'
                    : 'bg-sky-400'
                }`}
              />
              <span
                className={`text-[10.5px] font-extrabold tracking-wide ${
                  isUrgent
                    ? 'text-rose-100'
                    : evalRes.isPaused
                    ? 'text-amber-200'
                    : 'text-[#b8d4c7]'
                }`}
              >
                {statusEyebrow}
              </span>
            </div>
            <div
              className={`truncate text-sm sm:text-base font-extrabold leading-tight ${
                isUrgent ? 'text-white' : 'text-gold-200'
              }`}
            >
              {labelText}
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className={`px-3 py-1.5 rounded-xl border-2 font-mono tabular-nums text-2xl sm:text-3xl font-black leading-none tracking-tight shadow-inner ${
                isUrgent
                  ? 'bg-black/60 border-rose-300 text-white'
                  : evalRes.isPaused
                  ? 'bg-black/55 border-amber-400/80 text-amber-200'
                  : 'bg-black/60 border-gold-400/65 text-white'
              }`}
            >
              {shortCount}
            </div>

            <div className="flex flex-col gap-1 shrink-0">
              <button
                type="button"
                aria-label={drawerOpen ? '收合時間表' : '展開全部回合時間表'}
                onClick={() => {
                  audioFX.playTick();
                  setDrawerOpen((v) => !v);
                }}
                className="w-7 h-6 rounded-md bg-white/10 border border-white/15 flex items-center justify-center text-gold-200 active:scale-95"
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
                className="w-7 h-5 rounded-md bg-white/10 border border-white/15 text-[9px] font-bold text-[#d4e7de] active:scale-95"
              >
                縮
              </button>
            </div>
          </div>
        </div>

        {evalRes.status === 'active' && (
          <div className="h-1.5 w-full rounded-full bg-black/50 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-300 ${
                evalRes.isPaused
                  ? 'bg-amber-400'
                  : isUrgent
                  ? 'bg-gradient-to-r from-rose-300 via-rose-400 to-amber-300'
                  : 'bg-gradient-to-r from-emerald-400 to-gold-300'
              }`}
              style={{ width: `${evalRes.progressPct.toFixed(1)}%` }}
            />
          </div>
        )}

        {drawerOpen && (
          <div className="pt-1.5 border-t border-white/15 space-y-1.5 max-h-56 overflow-y-auto pb-1">
            {schedule.phases.map((p, idx) => {
              const isCurrent = idx === evalRes.currentIndex;
              const isPast = p.endTime <= evalRes.effectiveNowMs;
              return (
                <div
                  key={p.phaseId}
                  className={`rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] border ${
                    isCurrent
                      ? isUrgent
                        ? 'bg-rose-950/85 border-rose-300 text-white font-extrabold'
                        : 'bg-emerald-950/75 border-emerald-400/55 text-emerald-100 font-extrabold'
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
            <div className="text-[10px] text-right text-[#cfe3da]/80 font-mono">
              {schedule.updatedBy ? `由 ${schedule.updatedBy} 同步｜` : ''}
              伺服器對時自動無縫切換
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
