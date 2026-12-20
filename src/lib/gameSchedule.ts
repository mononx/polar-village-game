import { TIMELINE_STEPS } from '../data/handbook';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureCommandAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError,
  isRecentStaffSignOut,
} from './liveSync';

export const GAME_SCHEDULE_PATH = 'gameSystem/schedule';
export const LOCAL_SCHEDULE_FALLBACK_KEY = 'polar_game_schedule_local_v1';
export const LOCAL_SCHEDULE_EVENT = 'polar-local-schedule-change';

export interface SchedulePhase {
  phaseId: string;
  phaseName: string;
  startTime: number;
  endTime: number;
}

export interface GameScheduleState {
  phases: SchedulePhase[];
  isPaused: boolean;
  pausedAt: number | null;
  updatedAtMs: number;
  updatedBy?: string;
}

export interface ScheduleEvaluation {
  status: 'empty' | 'upcoming' | 'active' | 'between' | 'ended';
  effectiveNowMs: number;
  isPaused: boolean;
  currentPhase: SchedulePhase | null;
  currentIndex: number;
  nextPhase: SchedulePhase | null;
  remainingMs: number;
  progressPct: number;
}

export const URGENT_COUNTDOWN_THRESHOLD_MS = 180_000;

export function isScheduleCountdownUrgent(evalRes: ScheduleEvaluation): boolean {
  return (
    evalRes.status === 'active' &&
    !evalRes.isPaused &&
    evalRes.remainingMs > 0 &&
    evalRes.remainingMs < URGENT_COUNTDOWN_THRESHOLD_MS
  );
}

const SPOILER_FREE_STEP_NAMES: Record<string, string> = {
  'r1-day': '第一回合・日間探索',
  'r1-dusk': '第一回合・黃昏暗拍',
  'r1-night': '第一回合・夜晚巡邏',
  'r2-day': '第二回合・日間探索',
  'r2-dusk': '第二回合・黃昏暗拍',
  'r2-night': '第二回合・夜晚巡邏',
  twist: '中場集結（15 分鐘休整）',
  'r3-day': '第三回合・日間',
  'r3-dusk': '第三回合・黃昏暗拍',
  'r3-night': '第三回合・夜晚',
  'r4-final1': '第四回合・日間衝刺',
  'r4-final2': '第四回合・最後決戰',
};

function sanitizePhase(fallbackId: string, raw: unknown): SchedulePhase | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const phaseId =
    typeof obj.phaseId === 'string' && obj.phaseId.trim()
      ? obj.phaseId.trim().slice(0, 48)
      : fallbackId.slice(0, 48);
  const phaseName =
    typeof obj.phaseName === 'string' ? obj.phaseName.trim().slice(0, 80) : '';
  if (!phaseId || !phaseName) return null;

  const startTime = typeof obj.startTime === 'number' ? obj.startTime : Number(obj.startTime);
  const endTime = typeof obj.endTime === 'number' ? obj.endTime : Number(obj.endTime);
  if (
    !Number.isFinite(startTime) ||
    !Number.isFinite(endTime) ||
    startTime < 0 ||
    endTime <= startTime
  ) {
    return null;
  }

  return {
    phaseId,
    phaseName,
    startTime: Math.floor(startTime),
    endTime: Math.floor(endTime),
  };
}

export function parseGameSchedule(raw: unknown): GameScheduleState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const phases: SchedulePhase[] = [];
  if (Array.isArray(obj.phases)) {
    obj.phases.forEach((item, idx) => {
      const parsed = sanitizePhase(`phase_${idx + 1}`, item);
      if (parsed) phases.push(parsed);
    });
  } else if (obj.phases && typeof obj.phases === 'object') {
    for (const [key, item] of Object.entries(obj.phases as Record<string, unknown>)) {
      const parsed = sanitizePhase(key, item);
      if (parsed) phases.push(parsed);
    }
  }

  phases.sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);

  const isPaused = Boolean(obj.isPaused);
  const pausedRaw =
    obj.pausedAt === null || obj.pausedAt === undefined
      ? null
      : typeof obj.pausedAt === 'number'
      ? obj.pausedAt
      : Number(obj.pausedAt);
  const pausedAt =
    isPaused && pausedRaw !== null && Number.isFinite(pausedRaw) && pausedRaw >= 0
      ? Math.floor(pausedRaw)
      : null;

  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : 0;
  const updatedBy =
    typeof obj.updatedBy === 'string' && obj.updatedBy.trim()
      ? obj.updatedBy.trim().slice(0, 32)
      : undefined;

  return {
    phases,
    isPaused: Boolean(isPaused && pausedAt !== null),
    pausedAt,
    updatedAtMs,
    ...(updatedBy ? { updatedBy } : {}),
  };
}

export function evaluateScheduleAt(
  schedule: GameScheduleState | null | undefined,
  serverNowMs: number,
): ScheduleEvaluation {
  const safeNow = Number.isFinite(serverNowMs) ? Math.floor(serverNowMs) : 0;
  if (!schedule || schedule.phases.length === 0) {
    return {
      status: 'empty',
      effectiveNowMs: safeNow,
      isPaused: false,
      currentPhase: null,
      currentIndex: -1,
      nextPhase: null,
      remainingMs: 0,
      progressPct: 0,
    };
  }

  const isPaused = Boolean(
    schedule.isPaused && typeof schedule.pausedAt === 'number' && Number.isFinite(schedule.pausedAt),
  );
  const effectiveNowMs =
    isPaused && schedule.pausedAt !== null ? Math.floor(schedule.pausedAt) : safeNow;

  for (let i = 0; i < schedule.phases.length; i += 1) {
    const p = schedule.phases[i];
    if (effectiveNowMs >= p.startTime && effectiveNowMs < p.endTime) {
      const remainingMs = Math.max(0, p.endTime - effectiveNowMs);
      const totalMs = Math.max(1, p.endTime - p.startTime);
      const progressPct = Math.min(100, Math.max(0, ((effectiveNowMs - p.startTime) / totalMs) * 100));
      return {
        status: 'active',
        effectiveNowMs,
        isPaused,
        currentPhase: p,
        currentIndex: i,
        nextPhase: schedule.phases[i + 1] ?? null,
        remainingMs,
        progressPct,
      };
    }
  }

  const nextIdx = schedule.phases.findIndex((p) => effectiveNowMs < p.startTime);
  if (nextIdx >= 0) {
    const nextPhase = schedule.phases[nextIdx];
    return {
      status: nextIdx === 0 ? 'upcoming' : 'between',
      effectiveNowMs,
      isPaused,
      currentPhase: null,
      currentIndex: -1,
      nextPhase,
      remainingMs: Math.max(0, nextPhase.startTime - effectiveNowMs),
      progressPct: 0,
    };
  }

  return {
    status: 'ended',
    effectiveNowMs,
    isPaused,
    currentPhase: null,
    currentIndex: -1,
    nextPhase: null,
    remainingMs: 0,
    progressPct: 100,
  };
}

export function shiftCurrentAndFuturePhases(
  schedule: GameScheduleState,
  deltaMinutes: number,
  serverNowMs: number,
): GameScheduleState {
  const deltaMs = Math.round((Number.isFinite(deltaMinutes) ? deltaMinutes : 0) * 60_000);
  const safeNow = Math.max(0, Math.floor(Number.isFinite(serverNowMs) ? serverNowMs : 0));
  if (deltaMs === 0 || schedule.phases.length === 0) {
    return { ...schedule, updatedAtMs: safeNow };
  }

  const refNowMs =
    schedule.isPaused && typeof schedule.pausedAt === 'number' && Number.isFinite(schedule.pausedAt)
      ? Math.floor(schedule.pausedAt)
      : safeNow;

  const activeIdx = schedule.phases.findIndex(
    (p) => refNowMs >= p.startTime && refNowMs < p.endTime,
  );

  if (activeIdx >= 0) {
    const activePhase = schedule.phases[activeIdx];
    const minEnd = Math.max(activePhase.startTime + 10_000, refNowMs + 5_000);
    const nextEnd = Math.max(minEnd, activePhase.endTime + deltaMs);
    const appliedDeltaMs = nextEnd - activePhase.endTime;

    const nextPhases = schedule.phases.map((p, idx) => {
      if (idx < activeIdx) return { ...p };
      if (idx === activeIdx) {
        return { ...p, endTime: nextEnd };
      }
      return {
        ...p,
        startTime: p.startTime + appliedDeltaMs,
        endTime: p.endTime + appliedDeltaMs,
      };
    });

    return {
      ...schedule,
      phases: nextPhases,
      updatedAtMs: safeNow,
    };
  }

  const firstFutureIdx = schedule.phases.findIndex((p) => p.startTime >= refNowMs);
  if (firstFutureIdx < 0) {
    return { ...schedule, updatedAtMs: safeNow };
  }

  const firstFuture = schedule.phases[firstFutureIdx];
  const appliedDeltaMs =
    deltaMs < 0 ? Math.max(deltaMs, refNowMs - firstFuture.startTime) : deltaMs;

  const nextPhases = schedule.phases.map((p, idx) => {
    if (idx < firstFutureIdx) return { ...p };
    return {
      ...p,
      startTime: p.startTime + appliedDeltaMs,
      endTime: p.endTime + appliedDeltaMs,
    };
  });

  return {
    ...schedule,
    phases: nextPhases,
    updatedAtMs: safeNow,
  };
}

export function pauseSchedule(
  schedule: GameScheduleState,
  serverNowMs: number,
): GameScheduleState {
  const safeNow = Math.max(0, Math.floor(Number.isFinite(serverNowMs) ? serverNowMs : 0));
  if (schedule.isPaused && typeof schedule.pausedAt === 'number') {
    return schedule;
  }
  return {
    ...schedule,
    isPaused: true,
    pausedAt: safeNow,
    updatedAtMs: safeNow,
  };
}

export function resumeSchedule(
  schedule: GameScheduleState,
  serverNowMs: number,
): GameScheduleState {
  const safeNow = Math.max(0, Math.floor(Number.isFinite(serverNowMs) ? serverNowMs : 0));
  if (!schedule.isPaused || schedule.pausedAt === null || !Number.isFinite(schedule.pausedAt)) {
    return schedule;
  }

  const pauseOrigin = Math.floor(schedule.pausedAt);
  const pauseDurationMs = Math.max(0, safeNow - pauseOrigin);

  const nextPhases = schedule.phases.map((p) => {
    if (p.endTime <= pauseOrigin) {
      return { ...p };
    }
    if (p.startTime <= pauseOrigin && pauseOrigin < p.endTime) {
      return {
        ...p,
        endTime: p.endTime + pauseDurationMs,
      };
    }
    return {
      ...p,
      startTime: p.startTime + pauseDurationMs,
      endTime: p.endTime + pauseDurationMs,
    };
  });

  return {
    ...schedule,
    phases: nextPhases,
    isPaused: false,
    pausedAt: null,
    updatedAtMs: safeNow,
  };
}

export function buildDefaultScheduleFromTimeline(
  startTimeMs: number,
  extendedDay40 = false,
): SchedulePhase[] {
  let cursor = Math.max(0, Math.floor(Number.isFinite(startTimeMs) ? startTimeMs : 0));
  return TIMELINE_STEPS.map((step) => {
    const mins =
      extendedDay40 && step.extendedDayMinutes
        ? step.extendedDayMinutes
        : step.defaultMinutes;
    const durationMs = Math.max(60_000, mins * 60_000);
    const phase: SchedulePhase = {
      phaseId: step.id,
      phaseName: SPOILER_FREE_STEP_NAMES[step.id] ?? `${step.roundLabel}・${step.phaseKind}`,
      startTime: cursor,
      endTime: cursor + durationMs,
    };
    cursor += durationMs;
    return phase;
  });
}

export function formatScheduleCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil((Number.isFinite(remainingMs) ? remainingMs : 0) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatScheduleClockHHMM(tsMs: number): string {
  if (!Number.isFinite(tsMs) || tsMs <= 0) return '--:--';
  const d = new Date(tsMs);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function readLocalScheduleCache(): GameScheduleState | null {
  try {
    const raw = localStorage.getItem(LOCAL_SCHEDULE_FALLBACK_KEY);
    if (!raw) return null;
    return parseGameSchedule(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeLocalScheduleCache(state: GameScheduleState | null): void {
  try {
    if (!state || state.phases.length === 0) {
      localStorage.removeItem(LOCAL_SCHEDULE_FALLBACK_KEY);
    } else {
      localStorage.setItem(LOCAL_SCHEDULE_FALLBACK_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(LOCAL_SCHEDULE_EVENT));
    } catch {
      // ignore
    }
  }
}

export function subscribeGameSchedule(callbacks: {
  onData: (schedule: GameScheduleState | null) => void;
  onError?: (err: string) => void;
}): () => void {
  const cached = readLocalScheduleCache();
  if (cached) {
    callbacks.onData(cached);
  }

  if (!isLiveSyncConfigured()) {
    if (typeof window === 'undefined') return () => {};
    const onLocal = () => callbacks.onData(readLocalScheduleCache());
    window.addEventListener(LOCAL_SCHEDULE_EVENT, onLocal);
    window.addEventListener('storage', onLocal);
    return () => {
      window.removeEventListener(LOCAL_SCHEDULE_EVENT, onLocal);
      window.removeEventListener('storage', onLocal);
    };
  }

  let disposed = false;
  let unsubscribe: (() => void) | null = null;

  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;
      unsubscribe = onValue(
        ref(db, GAME_SCHEDULE_PATH),
        (snap) => {
          if (disposed) return;
          const parsed = parseGameSchedule(snap.val());
          writeLocalScheduleCache(parsed);
          callbacks.onData(parsed);
        },
        (err) => {
          if (!disposed) {
            if (isFirebasePermissionDeniedError(err) && isRecentStaffSignOut()) return;
            callbacks.onError?.(formatLiveSyncErrorZh(err));
          }
        },
      );
    })
    .catch((err) => {
      if (!disposed) {
        if (isFirebasePermissionDeniedError(err) && isRecentStaffSignOut()) return;
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      }
    });

  return () => {
    disposed = true;
    try {
      unsubscribe?.();
    } catch {
      // ignore
    }
  };
}

export async function saveGameScheduleInCloud(
  schedule: GameScheduleState,
  updatedBy?: string,
): Promise<{ ok: true; schedule: GameScheduleState } | { ok: false; error: string }> {
  const cleanPhases = schedule.phases
    .map((p, idx) => sanitizePhase(p.phaseId || `phase_${idx + 1}`, p))
    .filter((p): p is SchedulePhase => p !== null)
    .sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);

  const cleanBy = updatedBy?.trim().slice(0, 32);
  const cleanState: GameScheduleState = {
    phases: cleanPhases,
    isPaused: Boolean(schedule.isPaused && schedule.pausedAt !== null),
    pausedAt:
      schedule.isPaused && typeof schedule.pausedAt === 'number' && Number.isFinite(schedule.pausedAt)
        ? Math.floor(schedule.pausedAt)
        : null,
    updatedAtMs: Math.max(0, Math.floor(schedule.updatedAtMs)),
    ...(cleanBy ? { updatedBy: cleanBy } : {}),
  };

  if (!isLiveSyncConfigured()) {
    writeLocalScheduleCache(cleanState);
    return { ok: true, schedule: cleanState };
  }

  const staffAuth = await ensureCommandAuthReady();
  if (!staffAuth.ok) {
    return { ok: false, error: '請先登入總控帳號後再同步全場回合時間表' };
  }

  try {
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const payload: Record<string, unknown> = {
      isPaused: cleanState.isPaused,
      pausedAt: cleanState.pausedAt,
      updatedAtMs: cleanState.updatedAtMs,
      phases: cleanState.phases,
    };
    if (cleanState.updatedBy) {
      payload.updatedBy = cleanState.updatedBy;
    }

    await set(ref(db, GAME_SCHEDULE_PATH), payload);
    writeLocalScheduleCache(cleanState);
    return { ok: true, schedule: cleanState };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function clearGameScheduleInCloud(
  serverNowMs: number,
  updatedBy?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await saveGameScheduleInCloud(
    {
      phases: [],
      isPaused: false,
      pausedAt: null,
      updatedAtMs: Math.max(0, Math.floor(serverNowMs)),
    },
    updatedBy,
  );
  if (!res.ok) return res;
  return { ok: true };
}
