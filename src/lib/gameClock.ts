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

export function sanitizeLiveClock(raw: unknown): LiveClockState | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Partial<LiveClockState>;
  if (
    typeof parsed.stepIdx !== 'number' ||
    !Number.isInteger(parsed.stepIdx) ||
    parsed.stepIdx < 0 ||
    parsed.stepIdx >= TIMELINE_STEPS.length
  ) {
    return null;
  }
  const stepIdx = parsed.stepIdx;
  const extendedDay40 = Boolean(parsed.extendedDay40);
  const defaultSec = getStepDurationSec(TIMELINE_STEPS[stepIdx], extendedDay40);
  const baseRemainingSec =
    typeof parsed.baseRemainingSec === 'number' && Number.isFinite(parsed.baseRemainingSec)
      ? Math.max(0, parsed.baseRemainingSec)
      : defaultSec;
  const rawRunning = Boolean(parsed.running);
  const startedAtMs =
    rawRunning && typeof parsed.startedAtMs === 'number' && Number.isFinite(parsed.startedAtMs)
      ? parsed.startedAtMs
      : null;
  const running = rawRunning && startedAtMs !== null;

  return {
    stepIdx,
    extendedDay40,
    running,
    baseRemainingSec,
    startedAtMs,
  };
}

export function loadLiveClock(): LiveClockState {
  try {
    const raw = localStorage.getItem(CLOCK_STORAGE_KEY);
    if (!raw) return createInitialClockState();
    const parsed = JSON.parse(raw) as unknown;
    return sanitizeLiveClock(parsed) ?? createInitialClockState();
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
