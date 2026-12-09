import { TIMELINE_STEPS, type TimelineStep } from '../data/handbook';

const CLOCK_STORAGE_KEY = 'polar_village_live_clock_v1';

export interface LiveClockState {
  stepIdx: number;
  extendedDay40: boolean; // false = 30m 標準版, true = 40m 會議待議版
  running: boolean;
  /** Remaining seconds captured when last paused or started */
  baseRemainingSec: number;
  /** Wall-clock timestamp (ms) when running started; null if paused */
  startedAtMs: number | null;
}

export function getStepDurationSec(step: TimelineStep, extendedDay40: boolean): number {
  const mins = extendedDay40 && step.extendedDayMinutes ? step.extendedDayMinutes : step.defaultMinutes;
  return mins * 60;
}

export function createInitialClockState(): LiveClockState {
  return {
    stepIdx: 0,
    extendedDay40: false,
    running: false,
    baseRemainingSec: getStepDurationSec(TIMELINE_STEPS[0], false),
    startedAtMs: null,
  };
}

export function loadLiveClock(): LiveClockState {
  try {
    const raw = localStorage.getItem(CLOCK_STORAGE_KEY);
    if (!raw) return createInitialClockState();
    const parsed = JSON.parse(raw) as Partial<LiveClockState>;
    const stepIdx =
      typeof parsed.stepIdx === 'number' && parsed.stepIdx >= 0 && parsed.stepIdx < TIMELINE_STEPS.length
        ? parsed.stepIdx
        : 0;
    const extendedDay40 = Boolean(parsed.extendedDay40);
    const defaultSec = getStepDurationSec(TIMELINE_STEPS[stepIdx], extendedDay40);
    return {
      stepIdx,
      extendedDay40,
      running: Boolean(parsed.running),
      baseRemainingSec: typeof parsed.baseRemainingSec === 'number' ? Math.max(0, parsed.baseRemainingSec) : defaultSec,
      startedAtMs: typeof parsed.startedAtMs === 'number' ? parsed.startedAtMs : null,
    };
  } catch {
    return createInitialClockState();
  }
}

export function saveLiveClock(state: LiveClockState): void {
  try {
    localStorage.setItem(CLOCK_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function computeRemainingSec(state: LiveClockState, nowMs = Date.now()): number {
  if (!state.running || state.startedAtMs === null) {
    return Math.max(0, Math.round(state.baseRemainingSec));
  }
  const elapsedSec = Math.max(0, (nowMs - state.startedAtMs) / 1000);
  return Math.max(0, Math.ceil(state.baseRemainingSec - elapsedSec));
}
