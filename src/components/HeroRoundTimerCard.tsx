import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Moon,
  Pause,
  Sun,
  Sunset,
  Zap,
} from 'lucide-react';
import type { TimelineStep } from '../data/handbook';
import { audioFX } from '../lib/audio';
import type { LiveClockState } from '../lib/gameClock';
import {
  formatScheduleClockHHMM,
  formatScheduleCountdown,
  resolvePlayerTimerDisplay,
  type GameScheduleState,
} from '../lib/gameSchedule';
import type { LiveConnectionStatus } from '../lib/liveSync';
import { getTimerVisualTheme, type TimerThemeIconKey } from './timerTheme';

export interface HeroRoundTimerCardProps {
  schedule: GameScheduleState | null;
  liveClock: LiveClockState | null;
  liveStatus?: LiveConnectionStatus;
  serverTimeOffsetMs?: number;
  twistUnlocked: boolean;
  timelineSteps: TimelineStep[];
}

function renderThemeIcon(iconKey: TimerThemeIconKey, className: string) {
  switch (iconKey) {
    case 'alert':
      return <AlertTriangle className={className} aria-hidden="true" />;
    case 'pause':
      return <Pause className={className} aria-hidden="true" />;
    case 'clock':
      return <Clock className={className} aria-hidden="true" />;
    case 'sunset':
      return <Sunset className={className} aria-hidden="true" />;
    case 'moon':
      return <Moon className={className} aria-hidden="true" />;
    case 'zap':
      return <Zap className={className} aria-hidden="true" />;
    case 'sun':
    default:
      return <Sun className={className} aria-hidden="true" />;
  }
}

export const HeroRoundTimerCard: React.FC<HeroRoundTimerCardProps> = ({
  schedule,
  liveClock,
  liveStatus = 'unconfigured',
  serverTimeOffsetMs = 0,
  twistUnlocked,
  timelineSteps,
}) => {
  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  const [serverNowMs, setServerNowMs] = useState<number>(
    () => Date.now() + serverTimeOffsetRef.current,
  );
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);

  const shouldTick = Boolean(
    (schedule && schedule.phases.length > 0 && !schedule.isPaused) || liveClock?.running,
  );

  useEffect(() => {
    setServerNowMs(Date.now() + serverTimeOffsetRef.current);
  }, [serverTimeOffsetMs, schedule, liveClock]);

  useEffect(() => {
    if (!schedule?.phases.length && !liveClock) return;
    const syncTick = () => {
      setServerNowMs(Date.now() + serverTimeOffsetRef.current);
    };
    syncTick();
    if (!shouldTick) return;
    const id = window.setInterval(syncTick, 1000);
    return () => window.clearInterval(id);
  }, [schedule, liveClock, shouldTick]);

  const timer = useMemo(
    () =>
      resolvePlayerTimerDisplay({
        schedule,
        liveClock,
        serverNowMs,
        twistUnlocked,
        timelineSteps,
      }),
    [schedule, liveClock, serverNowMs, twistUnlocked, timelineSteps],
  );

  if (!timer) {
    return null;
  }

  const theme = getTimerVisualTheme(timer);
  const countdownText = timer.isTimeUp ? '00:00' : formatScheduleCountdown(timer.remainingMs);
  const hasTimetable = Boolean(timer.schedulePhases && timer.schedulePhases.length > 0);
  const roundedPct = Math.round(timer.progressPct);

  const statusTextLeft = timer.isTimeUp
    ? timer.status === 'ended'
      ? '本場活動已結束'
      : '⏰ 時間已到'
    : timer.isPaused
    ? '⏸ 等待總控恢復'
    : timer.status === 'active'
    ? `已進行 ${roundedPct}%`
    : '準備中';

  return (
    <section
      aria-label="現場回合計時器"
      className={`rounded-2xl border-2 p-4 space-y-3 transition-colors duration-300 ${theme.surfaceClass} ${theme.urgentPulseClass}`}
    >
      {/* Top Meta Row */}
      <div className="flex items-center justify-between gap-2">
        <div
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/40 border border-white/20 text-[11px] font-extrabold tracking-wide ${theme.eyebrowClass}`}
        >
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full shrink-0 ${
              liveStatus === 'offline' ? 'bg-amber-300' : theme.dotClass
            }`}
          />
          {renderThemeIcon(theme.iconKey, 'w-3.5 h-3.5 shrink-0')}
          <span>{theme.eyebrowText}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {timer.clockWindow && (
            <span className="px-2 py-0.5 rounded-full bg-black/40 border border-white/20 font-mono tabular-nums text-[10.5px] font-bold text-white/95">
              {timer.clockWindow}
            </span>
          )}
          {hasTimetable && (
            <button
              type="button"
              aria-expanded={drawerOpen}
              onClick={() => {
                audioFX.playTick();
                setDrawerOpen((v) => !v);
              }}
              className="min-h-[28px] px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-[10.5px] font-extrabold text-white inline-flex items-center gap-1 active:scale-95 transition-transform"
            >
              <span>時間表</span>
              {drawerOpen ? (
                <ChevronUp className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3 h-3 shrink-0" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Center Hero Title + Giant Countdown Digits */}
      <div className="text-center space-y-2 py-0.5">
        <div
          className={`font-serif text-base sm:text-lg font-extrabold leading-snug tracking-wide ${theme.titleClass}`}
        >
          {timer.phaseName}
        </div>
        <div
          className={`inline-flex items-center justify-center px-5 py-2 rounded-2xl border-2 shadow-inner ${theme.digitBoxClass}`}
        >
          <span
            className="font-mono text-[46px] sm:text-[52px] leading-none font-black tabular-nums tracking-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]"
            aria-label={`剩餘時間 ${countdownText}`}
          >
            {countdownText}
          </span>
        </div>
      </div>

      {/* Progress Bar + Captions */}
      <div className="space-y-1.5">
        <div className="h-2.5 w-full rounded-full bg-black/45 overflow-hidden border border-white/15">
          <div
            className={`h-full rounded-full transition-[width] duration-300 ${theme.progressClass}`}
            style={{ width: `${Math.min(100, Math.max(0, timer.progressPct)).toFixed(1)}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
          <span className="font-mono tabular-nums text-white/90 shrink-0">{statusTextLeft}</span>
          {timer.nextPhaseName && (
            <span className="truncate text-white/90 text-right">
              下一階段：{timer.nextPhaseName}
              {timer.nextPhaseClock ? `（${timer.nextPhaseClock}）` : ''}
            </span>
          )}
        </div>
      </div>

      {/* Optional Expandable Full Schedule Drawer */}
      {drawerOpen && hasTimetable && timer.schedulePhases && (
        <div className="pt-2 border-t border-white/20 space-y-1.5 max-h-52 overflow-y-auto pb-0.5">
          {timer.schedulePhases.map((p, idx) => {
            const isCurrent = idx === timer.scheduleCurrentIndex;
            const isPast = p.endTime <= timer.effectiveNowMs;
            return (
              <div
                key={p.phaseId}
                className={`rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] border ${
                  isCurrent
                    ? timer.isUrgent
                      ? 'bg-rose-950/90 border-rose-200 text-white font-extrabold'
                      : 'bg-white/20 border-white/45 text-white font-extrabold'
                    : isPast
                    ? 'bg-black/25 border-white/10 text-white/55 opacity-70'
                    : 'bg-black/35 border-white/15 text-white/90'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono text-[10px] text-gold-200 shrink-0">{idx + 1}.</span>
                  <span className="truncate">{p.phaseName}</span>
                </div>
                <span className="font-mono tabular-nums text-[10.5px] shrink-0">
                  {formatScheduleClockHHMM(p.startTime)}–{formatScheduleClockHHMM(p.endTime)}
                </span>
              </div>
            );
          })}
          <div className="text-[10px] text-right text-white/75 font-mono">
            {timer.updatedBy ? `由 ${timer.updatedBy} 同步｜` : ''}
            伺服器對時自動切換
          </div>
        </div>
      )}
    </section>
  );
};
