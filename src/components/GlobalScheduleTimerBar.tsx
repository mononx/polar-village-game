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
  X,
  Zap,
} from 'lucide-react';
import { useSiteCopy } from '../context/SiteCopyContext';
import { audioFX } from '../lib/audio';
import type { LiveClockState } from '../lib/gameClock';
import {
  evaluateScheduleAt,
  evaluateTimerMilestoneCue,
  formatScheduleClockHHMM,
  formatScheduleCountdown,
  isScheduleCountdownUrgent,
  resolvePlayerTimerDisplay,
  type GameScheduleState,
  type ResolvedPlayerTimer,
  type TimerMilestoneCue,
} from '../lib/gameSchedule';
import { resolveTimelineSteps } from '../lib/siteCopy';
import { getTimerVisualTheme, type TimerThemeIconKey } from './timerTheme';

export interface GlobalScheduleTimerBarProps {
  schedule: GameScheduleState | null;
  liveClock?: LiveClockState | null;
  serverTimeOffsetMs?: number;
  twistUnlocked?: boolean;
  compactFloating?: boolean;
  embeddedInStickyHeader?: boolean;
  hideUntilScrolled?: boolean;
  enableMilestoneAlerts?: boolean;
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

export const GlobalScheduleTimerBar: React.FC<GlobalScheduleTimerBarProps> = ({
  schedule,
  liveClock = null,
  serverTimeOffsetMs = 0,
  twistUnlocked = false,
  compactFloating = false,
  embeddedInStickyHeader = false,
  hideUntilScrolled = false,
  enableMilestoneAlerts = false,
}) => {
  const { publicState } = useSiteCopy();
  const timelineSteps = useMemo(() => resolveTimelineSteps(publicState), [publicState]);

  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  const [serverNowMs, setServerNowMs] = useState<number>(
    () => Date.now() + serverTimeOffsetRef.current,
  );
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [scrolledPastHero, setScrolledPastHero] = useState<boolean>(false);
  const [activeCue, setActiveCue] = useState<TimerMilestoneCue | null>(null);

  const prevTimerRef = useRef<ResolvedPlayerTimer | null>(null);
  const firedMilestoneKeysRef = useRef<Set<string>>(new Set());
  const cueTimerRef = useRef<number | null>(null);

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
    const timerId = window.setInterval(syncTick, 1000);
    return () => window.clearInterval(timerId);
  }, [schedule, liveClock, shouldTick]);

  useEffect(() => {
    if (!hideUntilScrolled) {
      setScrolledPastHero(true);
      return;
    }
    const checkScroll = () => {
      setScrolledPastHero(window.scrollY > 150);
    };
    checkScroll();
    window.addEventListener('scroll', checkScroll, { passive: true });
    return () => window.removeEventListener('scroll', checkScroll);
  }, [hideUntilScrolled]);

  const scheduleEval = useMemo(
    () => evaluateScheduleAt(schedule, serverNowMs),
    [schedule, serverNowMs],
  );
  const scheduleIsUrgent = isScheduleCountdownUrgent(scheduleEval);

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

  useEffect(() => {
    if (!enableMilestoneAlerts) {
      prevTimerRef.current = timer;
      return;
    }
    const cue = evaluateTimerMilestoneCue(prevTimerRef.current, timer);
    prevTimerRef.current = timer;
    if (!cue || firedMilestoneKeysRef.current.has(cue.key)) return;

    firedMilestoneKeysRef.current.add(cue.key);
    setActiveCue(cue);
    try {
      audioFX.playWarningTick();
      navigator.vibrate?.(cue.vibratePattern);
    } catch {
      // ignore autoplay / vibration restrictions
    }
    if (cueTimerRef.current !== null) {
      window.clearTimeout(cueTimerRef.current);
    }
    cueTimerRef.current = window.setTimeout(() => {
      setActiveCue(null);
      cueTimerRef.current = null;
    }, 6000);
  }, [timer, enableMilestoneAlerts]);

  useEffect(() => {
    return () => {
      if (cueTimerRef.current !== null) {
        window.clearTimeout(cueTimerRef.current);
        cueTimerRef.current = null;
      }
    };
  }, []);

  if (!timer) {
    return null;
  }

  const effectiveTimer: ResolvedPlayerTimer =
    timer.source === 'schedule' ? { ...timer, isUrgent: scheduleIsUrgent } : timer;
  const theme = getTimerVisualTheme(effectiveTimer);
  const urgentPulseClass = effectiveTimer.isUrgent
    ? theme.urgentPulseClass || 'pv-urgent-banner'
    : '';
  const shortCount = effectiveTimer.isTimeUp
    ? '00:00'
    : formatScheduleCountdown(effectiveTimer.remainingMs);
  const hasTimetable = Boolean(
    effectiveTimer.schedulePhases && effectiveTimer.schedulePhases.length > 0,
  );

  const dismissCue = () => {
    setActiveCue(null);
    if (cueTimerRef.current !== null) {
      window.clearTimeout(cueTimerRef.current);
      cueTimerRef.current = null;
    }
  };

  const cueBannerClass =
    activeCue?.severity === 'critical'
      ? 'bg-gradient-to-r from-[#8b0f24] via-[#be123c] to-[#8b0f24] border-rose-200 text-white'
      : activeCue?.severity === 'warn'
      ? 'bg-gradient-to-r from-[#78350f] via-[#b45309] to-[#78350f] border-amber-200 text-amber-50'
      : 'bg-gradient-to-r from-[#0c4a6e] via-[#0369a1] to-[#0c4a6e] border-sky-200 text-sky-50';

  const milestoneToast = activeCue ? (
    <div
      role="alert"
      className={`pointer-events-auto border-b-2 px-3 py-2 shadow-2xl backdrop-blur-md pv-pop-in ${cueBannerClass}`}
    >
      <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
        <span className="text-xs font-extrabold leading-snug">{activeCue.message}</span>
        <button
          type="button"
          onClick={dismissCue}
          aria-label="關閉倒數提醒"
          className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center shrink-0 active:scale-95"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  ) : null;

  // Fullscreen puzzle compact floating widget
  if (compactFloating) {
    return (
      <div className="fixed top-[calc(env(safe-area-inset-top)+0.45rem)] right-3 z-30 flex flex-col items-end gap-1.5 pointer-events-none">
        <button
          type="button"
          aria-expanded={hasTimetable ? drawerOpen : undefined}
          onClick={() => {
            if (!hasTimetable) return;
            audioFX.playTick();
            setDrawerOpen((v) => !v);
          }}
          className={`pointer-events-auto min-h-[40px] px-3.5 py-1.5 rounded-full border-2 backdrop-blur-md flex items-center gap-2 text-xs font-extrabold transition-transform active:scale-95 ${theme.floatingClass} ${urgentPulseClass}`}
        >
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full shrink-0 ${theme.dotClass}`}
          />
          {renderThemeIcon(theme.iconKey, 'w-3.5 h-3.5 shrink-0')}
          <span className="max-w-[125px] truncate">{effectiveTimer.phaseName}</span>
          <span className="font-mono tabular-nums text-sm font-black text-white">
            {shortCount}
          </span>
        </button>

        {activeCue && (
          <div
            role="alert"
            className={`pointer-events-auto max-w-[calc(100vw-1.5rem)] rounded-2xl border-2 px-3 py-2 shadow-2xl flex items-center gap-2 text-[11px] font-extrabold pv-pop-in ${cueBannerClass}`}
          >
            <span className="leading-snug">{activeCue.message}</span>
            <button
              type="button"
              onClick={dismissCue}
              aria-label="關閉倒數提醒"
              className="w-6 h-6 rounded-md bg-white/15 flex items-center justify-center shrink-0"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        )}

        {drawerOpen && hasTimetable && effectiveTimer.schedulePhases && (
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
              {effectiveTimer.schedulePhases.map((p, idx) => {
                const isCurrent = idx === effectiveTimer.scheduleCurrentIndex;
                const isPast = p.endTime <= effectiveTimer.effectiveNowMs;
                return (
                  <div
                    key={p.phaseId}
                    className={`rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] border ${
                      isCurrent
                        ? effectiveTimer.isUrgent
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

  // On HomePage before scrolling past HeroRoundTimerCard, hide duplicate sticky bar while keeping alerts live
  if (hideUntilScrolled && !scrolledPastHero) {
    return activeCue ? (
      <div className={stickyPosClass}>{milestoneToast}</div>
    ) : null;
  }

  // Always-visible high-contrast sticky banner across all standard pages
  return (
    <div className={`${stickyPosClass} w-full`}>
      <div
        role="region"
        aria-label="全場回合倒計時"
        className={`w-full border-b-2 backdrop-blur-xl transition-colors duration-300 ${theme.surfaceClass} ${urgentPulseClass}`}
      >
        <div className="max-w-lg mx-auto px-3.5 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2.5">
            <button
              type="button"
              aria-expanded={hasTimetable ? drawerOpen : undefined}
              onClick={() => {
                if (!hasTimetable) return;
                audioFX.playTick();
                setDrawerOpen((v) => !v);
              }}
              className={`min-w-0 flex-1 text-left space-y-0.5 py-0.5 ${
                hasTimetable ? 'cursor-pointer' : 'cursor-default'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-full shrink-0 ${theme.dotClass}`}
                />
                {renderThemeIcon(theme.iconKey, 'w-3.5 h-3.5 shrink-0 text-white/95')}
                <span
                  className={`text-[10.5px] font-extrabold tracking-wide truncate ${theme.eyebrowClass}`}
                >
                  {theme.eyebrowText}
                </span>
              </div>
              <div
                className={`truncate text-[14.5px] sm:text-base font-extrabold leading-tight ${theme.titleClass}`}
              >
                {effectiveTimer.phaseName}
              </div>
              {effectiveTimer.nextPhaseName && (
                <div className="truncate text-[10px] font-bold text-white/80">
                  下一階段：{effectiveTimer.nextPhaseName}
                  {effectiveTimer.nextPhaseClock ? `（${effectiveTimer.nextPhaseClock}）` : ''}
                </div>
              )}
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <div
                className={`px-3.5 py-1.5 rounded-xl border-2 font-mono tabular-nums text-[26px] sm:text-3xl font-black leading-none tracking-tight shadow-lg ${theme.digitBoxClass}`}
              >
                {shortCount}
              </div>

              {hasTimetable && (
                <button
                  type="button"
                  aria-label={drawerOpen ? '收合時間表' : '展開全部回合時間表'}
                  onClick={() => {
                    audioFX.playTick();
                    setDrawerOpen((v) => !v);
                  }}
                  className="w-8 h-9 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white active:scale-95"
                >
                  {drawerOpen ? (
                    <ChevronUp className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          </div>

          {effectiveTimer.status === 'active' && (
            <div className="h-2 w-full rounded-full bg-black/50 overflow-hidden border border-white/15">
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${theme.progressClass}`}
                style={{
                  width: `${Math.min(100, Math.max(0, effectiveTimer.progressPct)).toFixed(1)}%`,
                }}
              />
            </div>
          )}

          {drawerOpen && hasTimetable && effectiveTimer.schedulePhases && (
            <div className="pt-1.5 border-t border-white/20 space-y-1.5 max-h-56 overflow-y-auto pb-1">
              {effectiveTimer.schedulePhases.map((p, idx) => {
                const isCurrent = idx === effectiveTimer.scheduleCurrentIndex;
                const isPast = p.endTime <= effectiveTimer.effectiveNowMs;
                return (
                  <div
                    key={p.phaseId}
                    className={`rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] border ${
                      isCurrent
                        ? effectiveTimer.isUrgent
                          ? 'bg-rose-950/90 border-rose-200 text-white font-extrabold'
                          : 'bg-white/20 border-white/45 text-white font-extrabold'
                        : isPast
                        ? 'bg-black/25 border-white/10 text-white/55 opacity-70'
                        : 'bg-black/35 border-white/15 text-white/90'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[10px] text-gold-200 shrink-0">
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
              <div className="text-[10px] text-right text-white/75 font-mono">
                {effectiveTimer.updatedBy ? `由 ${effectiveTimer.updatedBy} 同步｜` : ''}
                伺服器對時自動無縫切換
              </div>
            </div>
          )}
        </div>
      </div>
      {milestoneToast}
    </div>
  );
};
