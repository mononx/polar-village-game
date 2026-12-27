import { TIMELINE_STEPS } from '../data/handbook';
import { isLiveSyncConfigured } from './firebaseConfig';
import { loadLiveClock } from './gameClock';
import {
  GAME_SCHEDULE_PATH,
  LOCAL_SCHEDULE_FALLBACK_KEY,
  evaluateScheduleAt,
  parseGameSchedule,
} from './gameSchedule';
import {
  LIVE_STATE_PATH,
  forceReconnectRtdb,
  formatLiveSyncErrorZh,
  getFirebaseAuthLazy,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError,
  isRecentStaffSignOut,
  isStaffSignOutInProgress,
  runTransactionWithLiveSeed,
  subscribeAuthedRtdbValue,
  withTimeout,
} from './liveSync';
import {
  OFFICIAL_PLAYER_COUNT,
  clampPlayerCount,
  getAllOfficialCardSerials,
  isCanonicalCardSerialKey,
  toPlayerProfileKey,
} from './playerConfig';
import {
  ensurePlayerAuthWithOwnerSync,
  ensurePlayerCloudAuth,
  ensureSavedPlayerOwnerSynced,
  isValidCardSerialFormat,
  normalizeCardSerial,
  resetSyncedPlayerOwnerCache,
} from './playerIdentity';

export const SNITCH_SYSTEM_ROOT = 'snitchSystem';
export const DEFAULT_SNITCH_TARGET_COUNT = 3;
export const MIN_SNITCH_TARGETS = 1;
export const MAX_SNITCH_TARGETS = 8;
export const JAIL_THRESHOLD = 5;
export const EXPOSE_PUNISHMENT_THRESHOLD = JAIL_THRESHOLD;
export const JAIL_BASE_MINUTES = 10;
export const JAIL_BAIL_REQUIRED_COINS = 5;
export const JAIL_PENALTY_MINUTES_PER_MISSING_COIN = 1;
export const LOCAL_SNITCH_FALLBACK_KEY = 'polar_snitch_local_v1';
export const LOCAL_SNITCH_EVENT = 'polar-local-snitch-change';

export type ReportStatus = 'unused' | 'used';
export type SnitchFaction = 'red' | 'blue';
/** Confidential GM faction vault value: 'neutral' means non-red/non-blue (immune to snitch exposure). */
export type GmStoredFaction = SnitchFaction | 'neutral';

export interface SnitchPick {
  targetCard: string;
  guessedFaction: SnitchFaction;
}

export interface SnitchConfig {
  requiredCount: number;
  playerCount: number;
  randomizedAtMs?: number;
  updatedAtMs: number;
}

export interface SnitchRosterEntry {
  cardSerial: string;
  playerName: string;
}

export interface SnitchSubmissionRecord {
  cardSerial: string;
  playerName: string;
  ownerUid: string;
  reportStatus: ReportStatus;
  requiredCount: number;
  submittedAtMs: number;
}

export interface SnitchAttemptRecord {
  cardSerial: string;
  playerName: string;
  ownerUid: string;
  requiredCount: number;
  picks: SnitchPick[];
  submittedAtMs: number;
}

export interface SnitchExposureRecord {
  cardSerial: string;
  playerId: string;
  exposedCount: number;
  isJailed: boolean;
  jailCount: number;
  jailedAtMs?: number;
  jailedBy?: string;
  jailTimerStartedAtMs?: number;
  jailEndAtMs?: number;
  /** Daytime snitch 10-minute countdown target (never auto-releases; RTDB rules lock when `jailEndAtMs` is absent). */
  jailManualEndAtMs?: number;
  bailPaidCoins?: number;
  jailPenaltyMinutes?: number;
  releasedAtMs?: number;
  releasedBy?: string;
  /** Synchronized mirror of `isJailed` kept for legacy hook consumers. */
  isExposedPunished: boolean;
  exposedBy: Record<string, true>;
  lastBy?: string;
  updatedAtMs: number;
}

export function computeJailSentenceMinutes(paidCoins: number, extraPenaltyMinutes = 0): {
  paidCoins: number;
  missingCoins: number;
  bailPenaltyMinutes: number;
  totalMinutes: number;
} {
  const safePaid = Math.max(
    0,
    Math.min(JAIL_BAIL_REQUIRED_COINS, Math.floor(Number.isFinite(paidCoins) ? paidCoins : 0)),
  );
  const missingCoins = JAIL_BAIL_REQUIRED_COINS - safePaid;
  const bailPenaltyMinutes = missingCoins * JAIL_PENALTY_MINUTES_PER_MISSING_COIN;
  const safeExtra = Math.max(0, Math.floor(Number.isFinite(extraPenaltyMinutes) ? extraPenaltyMinutes : 0));
  return {
    paidCoins: safePaid,
    missingCoins,
    bailPenaltyMinutes,
    totalMinutes: JAIL_BASE_MINUTES + bailPenaltyMinutes + safeExtra,
  };
}

export function getJailEndAtMs(
  rec: Pick<SnitchExposureRecord, 'jailEndAtMs'> | null | undefined,
): number | undefined {
  if (!rec) return undefined;
  if (typeof rec.jailEndAtMs === 'number' && Number.isFinite(rec.jailEndAtMs) && rec.jailEndAtMs > 0) {
    return Math.floor(rec.jailEndAtMs);
  }
  return undefined;
}

export function getJailDisplayEndAtMs(
  rec: Pick<SnitchExposureRecord, 'jailEndAtMs' | 'jailManualEndAtMs'> | null | undefined,
): number | undefined {
  if (!rec) return undefined;
  const autoEnd = getJailEndAtMs(rec);
  if (autoEnd !== undefined) return autoEnd;
  if (
    typeof rec.jailManualEndAtMs === 'number' &&
    Number.isFinite(rec.jailManualEndAtMs) &&
    rec.jailManualEndAtMs > 0
  ) {
    return Math.floor(rec.jailManualEndAtMs);
  }
  return undefined;
}

export function isJailManualReleaseOnly(
  rec: Pick<SnitchExposureRecord, 'jailEndAtMs' | 'jailManualEndAtMs'> | null | undefined,
): boolean {
  return Boolean(rec && getJailEndAtMs(rec) === undefined && getJailDisplayEndAtMs(rec) !== undefined);
}

export function isJailTimerPendingStart(
  rec: Pick<SnitchExposureRecord, 'isJailed' | 'jailEndAtMs' | 'jailManualEndAtMs'> | null | undefined,
): boolean {
  return Boolean(rec?.isJailed && getJailDisplayEndAtMs(rec) === undefined);
}

export function isCurrentPhaseDaytime(params: {
  phaseId?: string | null;
  phaseName?: string | null;
  liveStepIdx?: number | null;
}): boolean {
  const pid = (params.phaseId ?? '').trim().toLowerCase();
  if (pid) {
    const matchedStep = TIMELINE_STEPS.find((step) => step.id.toLowerCase() === pid);
    if (matchedStep) {
      return (
        matchedStep.phaseKind === 'day' ||
        matchedStep.phaseKind === 'final1' ||
        matchedStep.phaseKind === 'final2'
      );
    }
    if (pid.includes('night') || pid.includes('dusk') || pid.includes('twist')) return false;
    if (pid.includes('day') || pid.includes('final')) return true;
  }

  const pname = (params.phaseName ?? '').trim();
  if (pname) {
    if (
      pname.includes('夜') ||
      pname.includes('黃昏') ||
      pname.includes('中場') ||
      pname.includes('休整') ||
      pname.includes('反轉') ||
      pname.includes('真相')
    ) {
      return false;
    }
    if (pname.includes('日間') || pname.includes('決戰') || pname.includes('衝刺')) {
      return true;
    }
  }

  const idx = params.liveStepIdx;
  if (typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 && idx < TIMELINE_STEPS.length) {
    const kind = TIMELINE_STEPS[idx].phaseKind;
    return kind === 'day' || kind === 'final1' || kind === 'final2';
  }

  return true;
}

/**
 * Resolves whether the game is currently in a daytime phase (`day` / `final1` / `final2`)
 * vs non-daytime (`dusk` / `night` / `twist`) using live RTDB schedule/clock (or local fallback in offline mode).
 */
export async function resolveCurrentPhaseIsDaytimeInCloud(
  nowMs = Date.now(),
  fallbackIsDaytime?: boolean,
): Promise<boolean> {
  const safeNow = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));

  if (!isLiveSyncConfigured()) {
    if (typeof fallbackIsDaytime === 'boolean') {
      return fallbackIsDaytime;
    }
    try {
      const rawSched = localStorage.getItem(LOCAL_SCHEDULE_FALLBACK_KEY);
      const parsedSched = rawSched ? parseGameSchedule(JSON.parse(rawSched)) : null;
      const evalRes = parsedSched ? evaluateScheduleAt(parsedSched, safeNow) : null;
      const clock = loadLiveClock();
      return isCurrentPhaseDaytime({
        phaseId: evalRes?.currentPhase?.phaseId ?? null,
        phaseName: evalRes?.currentPhase?.phaseName ?? null,
        liveStepIdx: clock.stepIdx,
      });
    } catch {
      return true;
    }
  }

  let effectiveIsDaytime = fallbackIsDaytime ?? true;
  try {
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const [scheduleSnap, stepSnap] = await Promise.all([
      get(ref(db, GAME_SCHEDULE_PATH)).catch(() => null),
      get(ref(db, `${LIVE_STATE_PATH}/clock/stepIdx`)).catch(() => null),
    ]);
    const parsedSchedule = scheduleSnap ? parseGameSchedule(scheduleSnap.val()) : null;
    const evalRes = parsedSchedule ? evaluateScheduleAt(parsedSchedule, safeNow) : null;
    const rawStep = stepSnap?.val();
    const liveStepIdx =
      typeof rawStep === 'number' && Number.isInteger(rawStep) ? rawStep : null;
    if (evalRes?.currentPhase || liveStepIdx !== null) {
      effectiveIsDaytime = isCurrentPhaseDaytime({
        phaseId: evalRes?.currentPhase?.phaseId ?? null,
        phaseName: evalRes?.currentPhase?.phaseName ?? null,
        liveStepIdx,
      });
    }
  } catch {
    // keep fallbackIsDaytime
  }
  return effectiveIsDaytime;
}

export function isJailRecordActive(
  rec: Pick<SnitchExposureRecord, 'isJailed' | 'jailedAtMs' | 'jailEndAtMs'> | null | undefined,
  nowMs: number,
): boolean {
  if (!rec?.isJailed) return false;
  const endMs = getJailEndAtMs(rec);
  if (endMs === undefined) return true;
  return nowMs < endMs;
}

export function formatJailRemainingMMSS(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil((Number.isFinite(remainingMs) ? remainingMs : 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export type ExposePunishmentHandler = (playerId: string, record?: SnitchExposureRecord) => void;

const exposePunishmentHandlers = new Set<ExposePunishmentHandler>();

export function registerExposePunishmentHandler(handler: ExposePunishmentHandler): () => void {
  exposePunishmentHandlers.add(handler);
  return () => {
    exposePunishmentHandlers.delete(handler);
  };
}

/**
 * Extension hook triggered whenever a player enters jailed lockout state (`isJailed: true`).
 */
export function onTriggerExposePunishment(
  playerId: string,
  record?: SnitchExposureRecord,
): void {
  for (const handler of exposePunishmentHandlers) {
    try {
      handler(playerId, record);
    } catch {
      // Isolate caller hook exceptions from gameplay UI
    }
  }
}

export const DEFAULT_SNITCH_CONFIG: SnitchConfig = {
  requiredCount: DEFAULT_SNITCH_TARGET_COUNT,
  playerCount: OFFICIAL_PLAYER_COUNT,
  updatedAtMs: 0,
};

export function clampSnitchTargetCount(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_SNITCH_TARGET_COUNT;
  return Math.max(MIN_SNITCH_TARGETS, Math.min(MAX_SNITCH_TARGETS, Math.floor(n)));
}

export function sanitizeReportStatus(raw: unknown): ReportStatus {
  if (
    raw === 'used' ||
    raw === 'won_unclaimed' ||
    raw === 'won_claimed' ||
    raw === 'failed'
  ) {
    return 'used';
  }
  return 'unused';
}

export function sanitizeSnitchFaction(raw: unknown): SnitchFaction | null {
  if (raw === 'red' || raw === 'blue') return raw;
  return null;
}

export function sanitizeGmStoredFaction(raw: unknown): GmStoredFaction | null {
  if (raw === 'red' || raw === 'blue' || raw === 'neutral') return raw;
  return null;
}

export function parseSnitchConfig(raw: unknown): SnitchConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_SNITCH_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const playerCount = clampPlayerCount(obj.playerCount);
  const randomizedAtMs =
    typeof obj.randomizedAtMs === 'number' && Number.isFinite(obj.randomizedAtMs) && obj.randomizedAtMs > 0
      ? Math.floor(obj.randomizedAtMs)
      : undefined;
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : 0;
  return {
    requiredCount: DEFAULT_SNITCH_TARGET_COUNT,
    playerCount,
    ...(randomizedAtMs !== undefined ? { randomizedAtMs } : {}),
    updatedAtMs,
  };
}

export function buildDefaultSnitchRoster(playerCount = OFFICIAL_PLAYER_COUNT): SnitchRosterEntry[] {
  return getAllOfficialCardSerials(clampPlayerCount(playerCount)).map((cardSerial) => ({
    cardSerial,
    playerName: `村民 ${cardSerial}`,
  }));
}

export function parseSnitchRoster(raw: unknown, playerCount?: number): SnitchRosterEntry[] {
  if (!raw || typeof raw !== 'object') {
    return buildDefaultSnitchRoster(playerCount ?? OFFICIAL_PLAYER_COUNT);
  }
  const map = new Map<string, string>();
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === null || v === undefined) continue;
    // Skip legacy alias keys (e.g. `PV-01`) so they never overwrite canonical `1`.
    if (!isCanonicalCardSerialKey(k)) continue;
    const serial = normalizeCardSerial(k);
    if (!isValidCardSerialFormat(serial)) continue;
    let name = '';
    if (typeof v === 'string') {
      name = v.trim().slice(0, 32);
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      const obj = v as Record<string, unknown>;
      if (typeof obj.playerName === 'string') name = obj.playerName.trim().slice(0, 32);
    }
    if (name && !/^村民\s+PV-0*\d+$/i.test(name)) {
      map.set(serial, name);
    }
  }
  let effectiveCount = OFFICIAL_PLAYER_COUNT;
  if (playerCount !== undefined) {
    effectiveCount = clampPlayerCount(playerCount);
  } else if (map.size > 0) {
    const maxSerial = Math.max(...Array.from(map.keys()).map(Number));
    effectiveCount = clampPlayerCount(maxSerial);
  }
  return buildDefaultSnitchRoster(effectiveCount).map((entry) => ({
    cardSerial: entry.cardSerial,
    playerName: map.get(entry.cardSerial) || entry.playerName,
  }));
}

export function parseSnitchSubmission(
  fallbackCard: string,
  raw: unknown,
): SnitchSubmissionRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const cardSerial = normalizeCardSerial(
    typeof obj.cardSerial === 'string' && obj.cardSerial.trim() ? obj.cardSerial : fallbackCard,
  );
  if (!isValidCardSerialFormat(cardSerial)) return null;

  const reportStatus = sanitizeReportStatus(obj.reportStatus);
  const playerName =
    typeof obj.playerName === 'string' && obj.playerName.trim()
      ? obj.playerName.trim().slice(0, 32)
      : cardSerial;
  const ownerUid = typeof obj.ownerUid === 'string' ? obj.ownerUid.trim().slice(0, 64) : '';
  const requiredCount = clampSnitchTargetCount(obj.requiredCount);
  const submittedAtMs =
    typeof obj.submittedAtMs === 'number' && Number.isFinite(obj.submittedAtMs)
      ? Math.max(0, Math.floor(obj.submittedAtMs))
      : 0;

  return {
    cardSerial,
    playerName,
    ownerUid,
    reportStatus,
    requiredCount,
    submittedAtMs,
  };
}

export function parseSnitchAttempt(
  fallbackCard: string,
  raw: unknown,
): SnitchAttemptRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const cardSerial = normalizeCardSerial(
    typeof obj.cardSerial === 'string' && obj.cardSerial.trim() ? obj.cardSerial : fallbackCard,
  );
  if (!isValidCardSerialFormat(cardSerial)) return null;

  const picksRaw = obj.picks;
  const picks: SnitchPick[] = [];
  if (picksRaw && typeof picksRaw === 'object') {
    const entries = Array.isArray(picksRaw)
      ? picksRaw.map((v, idx) => [String(idx), v] as const)
      : Object.entries(picksRaw as Record<string, unknown>).sort(
          (a, b) => Number(a[0]) - Number(b[0]),
        );
    for (const [, val] of entries) {
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const pObj = val as Record<string, unknown>;
      const targetCard = normalizeCardSerial(
        typeof pObj.targetCard === 'string' ? pObj.targetCard : '',
      );
      const guessedFaction = sanitizeSnitchFaction(pObj.guessedFaction);
      if (!isValidCardSerialFormat(targetCard) || !guessedFaction) continue;
      picks.push({ targetCard, guessedFaction });
    }
  }

  const playerName =
    typeof obj.playerName === 'string' && obj.playerName.trim()
      ? obj.playerName.trim().slice(0, 32)
      : `村民 ${cardSerial}`;
  const ownerUid = typeof obj.ownerUid === 'string' ? obj.ownerUid.trim().slice(0, 64) : '';
  const requiredCount = clampSnitchTargetCount(obj.requiredCount ?? (picks.length || DEFAULT_SNITCH_TARGET_COUNT));
  const submittedAtMs =
    typeof obj.submittedAtMs === 'number' && Number.isFinite(obj.submittedAtMs)
      ? Math.max(0, Math.floor(obj.submittedAtMs))
      : 0;

  return {
    cardSerial,
    playerName,
    ownerUid,
    requiredCount,
    picks,
    submittedAtMs,
  };
}

const EXPOSURE_REPORTER_KEY_RE = /^player_([1-9]|[1-4][0-9]|50)$/;

/**
 * Parses an exposure record with STRICTLY DECOUPLED jail state.
 * Never derives `isJailed` from `exposedCount >= JAIL_THRESHOLD`, so releasing
 * a player (`isJailed: false`) never immediately re-jails them while count stays at 5.
 */
export function parseSnitchExposure(
  fallbackCard: string,
  raw: unknown,
): SnitchExposureRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const cardSerial = normalizeCardSerial(
    typeof obj.cardSerial === 'string' && obj.cardSerial.trim() ? obj.cardSerial : fallbackCard,
  );
  if (!isValidCardSerialFormat(cardSerial)) return null;

  const exposedBy: Record<string, true> = {};
  if (obj.exposedBy && typeof obj.exposedBy === 'object' && !Array.isArray(obj.exposedBy)) {
    for (const [k, v] of Object.entries(obj.exposedBy as Record<string, unknown>)) {
      if (v !== true) continue;
      if (EXPOSURE_REPORTER_KEY_RE.test(k)) {
        exposedBy[k] = true;
      } else {
        const norm = normalizeCardSerial(k);
        if (isValidCardSerialFormat(norm)) {
          exposedBy[toPlayerProfileKey(norm)] = true;
        }
      }
    }
  }

  const rawCount =
    typeof obj.exposedCount === 'number' && Number.isFinite(obj.exposedCount)
      ? Math.max(0, Math.floor(obj.exposedCount))
      : 0;
  const exposedCount = Math.max(Object.keys(exposedBy).length, rawCount);

  const jailedAtMs =
    typeof obj.jailedAtMs === 'number' && Number.isFinite(obj.jailedAtMs) && obj.jailedAtMs > 0
      ? Math.floor(obj.jailedAtMs)
      : undefined;
  const jailedBy =
    typeof obj.jailedBy === 'string' && obj.jailedBy.trim()
      ? obj.jailedBy.trim().slice(0, 32)
      : undefined;
  const jailTimerStartedAtMs =
    typeof obj.jailTimerStartedAtMs === 'number' &&
    Number.isFinite(obj.jailTimerStartedAtMs) &&
    obj.jailTimerStartedAtMs > 0
      ? Math.floor(obj.jailTimerStartedAtMs)
      : undefined;
  const jailEndAtMs =
    typeof obj.jailEndAtMs === 'number' && Number.isFinite(obj.jailEndAtMs) && obj.jailEndAtMs > 0
      ? Math.floor(obj.jailEndAtMs)
      : undefined;
  const jailManualEndAtMs =
    typeof obj.jailManualEndAtMs === 'number' &&
    Number.isFinite(obj.jailManualEndAtMs) &&
    obj.jailManualEndAtMs > 0
      ? Math.floor(obj.jailManualEndAtMs)
      : undefined;
  const bailPaidCoins =
    typeof obj.bailPaidCoins === 'number' && Number.isFinite(obj.bailPaidCoins) && obj.bailPaidCoins >= 0
      ? Math.min(JAIL_BAIL_REQUIRED_COINS, Math.floor(obj.bailPaidCoins))
      : undefined;
  const jailPenaltyMinutes =
    typeof obj.jailPenaltyMinutes === 'number' && Number.isFinite(obj.jailPenaltyMinutes) && obj.jailPenaltyMinutes >= 0
      ? Math.min(180, Math.floor(obj.jailPenaltyMinutes))
      : undefined;
  const releasedAtMs =
    typeof obj.releasedAtMs === 'number' && Number.isFinite(obj.releasedAtMs) && obj.releasedAtMs > 0
      ? Math.floor(obj.releasedAtMs)
      : undefined;
  const releasedBy =
    typeof obj.releasedBy === 'string' && obj.releasedBy.trim()
      ? obj.releasedBy.trim().slice(0, 32)
      : undefined;

  const isJailed =
    typeof obj.isJailed === 'boolean'
      ? obj.isJailed
      : releasedAtMs !== undefined
      ? false
      : Boolean(obj.isExposedPunished);

  const jailCount =
    typeof obj.jailCount === 'number' && Number.isFinite(obj.jailCount) && obj.jailCount >= 0
      ? Math.floor(obj.jailCount)
      : isJailed || releasedAtMs !== undefined
      ? 1
      : 0;

  const rawLastBy = typeof obj.lastBy === 'string' ? normalizeCardSerial(obj.lastBy) : '';
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : 0;

  return {
    cardSerial,
    playerId: toPlayerProfileKey(cardSerial),
    exposedCount,
    isJailed,
    jailCount,
    ...(jailedAtMs !== undefined ? { jailedAtMs } : {}),
    ...(jailedBy ? { jailedBy } : {}),
    ...(jailTimerStartedAtMs !== undefined ? { jailTimerStartedAtMs } : {}),
    ...(jailEndAtMs !== undefined ? { jailEndAtMs } : {}),
    ...(jailManualEndAtMs !== undefined ? { jailManualEndAtMs } : {}),
    ...(bailPaidCoins !== undefined ? { bailPaidCoins } : {}),
    ...(jailPenaltyMinutes !== undefined ? { jailPenaltyMinutes } : {}),
    ...(releasedAtMs !== undefined ? { releasedAtMs } : {}),
    ...(releasedBy ? { releasedBy } : {}),
    isExposedPunished: isJailed,
    exposedBy,
    ...(isValidCardSerialFormat(rawLastBy) ? { lastBy: rawLastBy } : {}),
    updatedAtMs,
  };
}

export function applyExposureIncrement(
  current: SnitchExposureRecord | null,
  params: {
    targetCard: string;
    reporterCard: string;
    nowMs: number;
    threshold?: number;
    isDaytime?: boolean;
  },
): { next: SnitchExposureRecord; changed: boolean } {
  const targetCard = normalizeCardSerial(params.targetCard);
  const reporterCard = normalizeCardSerial(params.reporterCard);
  const targetId = toPlayerProfileKey(targetCard);
  if (!isValidCardSerialFormat(targetCard) || !isValidCardSerialFormat(reporterCard)) {
    return {
      next: current ?? {
        cardSerial: targetCard,
        playerId: targetId,
        exposedCount: 0,
        isJailed: false,
        jailCount: 0,
        isExposedPunished: false,
        exposedBy: {},
        updatedAtMs: 0,
      },
      changed: false,
    };
  }

  const reporterKey = toPlayerProfileKey(reporterCard);
  const existingExposedBy = current?.exposedBy ? { ...current.exposedBy } : {};
  if (existingExposedBy[reporterKey] === true) {
    return { next: current!, changed: false };
  }

  const nextExposedBy: Record<string, true> = {
    ...existingExposedBy,
    [reporterKey]: true,
  };
  const prevCount = current?.exposedCount ?? 0;
  const nextCount = current
    ? Math.max(prevCount + 1, Object.keys(nextExposedBy).length)
    : Object.keys(nextExposedBy).length;
  const safeThreshold = Math.max(1, Math.floor(params.threshold ?? JAIL_THRESHOLD));
  const nowMs = Math.max(1, Math.floor(Number.isFinite(params.nowMs) ? params.nowMs : Date.now()));

  // Only enter jail when crossing a multiple of JAIL_THRESHOLD (e.g. 5, 10, 15...).
  // Released players stay free at counts 5..9 until crossing 10.
  const crossedThreshold =
    Math.floor(nextCount / safeThreshold) > Math.floor(prevCount / safeThreshold);
  const alreadyJailed = Boolean(current && isJailRecordActive(current, nowMs));
  const clearExpiredJail = Boolean(current?.isJailed && !alreadyJailed && !crossedThreshold);
  const shouldEnterJail = !alreadyJailed && crossedThreshold;
  const startManualCountdown = shouldEnterJail && (params.isDaytime ?? true);
  const nextIsJailed = alreadyJailed || shouldEnterJail;
  const nextJailCount = (current?.jailCount ?? 0) + (shouldEnterJail ? 1 : 0);
  const nextJailedAtMs = shouldEnterJail ? nowMs : current?.jailedAtMs;
  const nextJailedBy = alreadyJailed ? current?.jailedBy : undefined;
  const nextJailTimerStartedAtMs = shouldEnterJail
    ? startManualCountdown
      ? nowMs
      : undefined
    : clearExpiredJail
      ? undefined
      : current?.jailTimerStartedAtMs;
  const nextJailEndAtMs = shouldEnterJail || clearExpiredJail ? undefined : current?.jailEndAtMs;
  const nextJailManualEndAtMs = shouldEnterJail
    ? startManualCountdown
      ? nowMs + JAIL_BASE_MINUTES * 60 * 1000
      : undefined
    : clearExpiredJail
      ? undefined
      : current?.jailManualEndAtMs;
  const nextBailPaidCoins = shouldEnterJail || clearExpiredJail ? undefined : current?.bailPaidCoins;
  const nextJailPenaltyMinutes = shouldEnterJail
    ? 0
    : clearExpiredJail
      ? undefined
      : current?.jailPenaltyMinutes;
  const nextReleasedAtMs = clearExpiredJail ? nowMs : current?.releasedAtMs;
  const nextReleasedBy = clearExpiredJail ? '刑期屆滿自動釋放' : current?.releasedBy;

  return {
    next: {
      cardSerial: targetCard,
      playerId: targetId,
      exposedCount: nextCount,
      isJailed: nextIsJailed,
      jailCount: nextJailCount,
      ...(nextJailedAtMs !== undefined ? { jailedAtMs: nextJailedAtMs } : {}),
      ...(nextJailedBy ? { jailedBy: nextJailedBy } : {}),
      ...(nextJailTimerStartedAtMs !== undefined
        ? { jailTimerStartedAtMs: nextJailTimerStartedAtMs }
        : {}),
      ...(nextJailEndAtMs !== undefined ? { jailEndAtMs: nextJailEndAtMs } : {}),
      ...(nextJailManualEndAtMs !== undefined
        ? { jailManualEndAtMs: nextJailManualEndAtMs }
        : {}),
      ...(nextBailPaidCoins !== undefined ? { bailPaidCoins: nextBailPaidCoins } : {}),
      ...(nextJailPenaltyMinutes !== undefined ? { jailPenaltyMinutes: nextJailPenaltyMinutes } : {}),
      ...(nextReleasedAtMs !== undefined ? { releasedAtMs: nextReleasedAtMs } : {}),
      ...(nextReleasedBy ? { releasedBy: nextReleasedBy } : {}),
      isExposedPunished: nextIsJailed,
      exposedBy: nextExposedBy,
      lastBy: reporterCard,
      updatedAtMs: nowMs,
    },
    changed: true,
  };
}

export function validateSnitchPicksSelection(params: {
  picks: Array<{ targetCard: string; guessedFaction: string }>;
  requiredCount: number;
  selfCard?: string;
}): { ok: true; normalized: SnitchPick[] } | { ok: false; error: string } {
  const reqCount = clampSnitchTargetCount(params.requiredCount);
  if (params.picks.length !== reqCount) {
    return { ok: false, error: `必須完整選擇 ${reqCount} 位參加者與猜測陣營。` };
  }
  const selfNorm = params.selfCard ? normalizeCardSerial(params.selfCard) : '';
  const seen = new Set<string>();
  const normalized: SnitchPick[] = [];

  for (let i = 0; i < params.picks.length; i += 1) {
    const raw = params.picks[i];
    const targetCard = normalizeCardSerial(raw.targetCard);
    const guessedFaction = sanitizeSnitchFaction(raw.guessedFaction);
    if (!isValidCardSerialFormat(targetCard)) {
      return { ok: false, error: `第 ${i + 1} 組請選擇有效的參加者編號。` };
    }
    if (selfNorm && targetCard === selfNorm) {
      return { ok: false, error: `第 ${i + 1} 組不可選擇自己本人，請另選其他參加者。` };
    }
    if (seen.has(targetCard)) {
      return { ok: false, error: `參加者 ${targetCard} 重複被選取，每組必須為不同參加者。` };
    }
    if (!guessedFaction) {
      return { ok: false, error: `第 ${i + 1} 組（${targetCard}）請選擇猜測陣營。` };
    }
    seen.add(targetCard);
    normalized.push({ targetCard, guessedFaction });
  }

  return { ok: true, normalized };
}

export interface LocalSnitchStore {
  config: SnitchConfig;
  rosterNames: Record<string, string>;
  factions: Record<string, GmStoredFaction>;
  attempts: Record<string, SnitchAttemptRecord>;
  submissions: Record<string, SnitchSubmissionRecord>;
  exposures: Record<string, SnitchExposureRecord>;
}

export function readLocalSnitchStore(): LocalSnitchStore {
  const fallback: LocalSnitchStore = {
    config: { ...DEFAULT_SNITCH_CONFIG },
    rosterNames: {},
    factions: {},
    attempts: {},
    submissions: {},
    exposures: {},
  };
  try {
    const raw = localStorage.getItem(LOCAL_SNITCH_FALLBACK_KEY);
    if (!raw) return fallback;
    const obj = JSON.parse(raw) as Partial<LocalSnitchStore>;
    const attempts: Record<string, SnitchAttemptRecord> = {};
    if (obj.attempts && typeof obj.attempts === 'object') {
      for (const [k, v] of Object.entries(obj.attempts as Record<string, unknown>)) {
        const parsed = parseSnitchAttempt(k, v);
        if (parsed) attempts[parsed.cardSerial] = parsed;
      }
    }
    const submissions: Record<string, SnitchSubmissionRecord> = {};
    if (obj.submissions && typeof obj.submissions === 'object') {
      for (const [k, v] of Object.entries(obj.submissions as Record<string, unknown>)) {
        const parsed = parseSnitchSubmission(k, v);
        if (parsed) submissions[parsed.cardSerial] = parsed;
      }
    }
    const exposures: Record<string, SnitchExposureRecord> = {};
    if (obj.exposures && typeof obj.exposures === 'object') {
      for (const [k, v] of Object.entries(obj.exposures as Record<string, unknown>)) {
        const parsed = parseSnitchExposure(k, v);
        if (parsed) exposures[parsed.cardSerial] = parsed;
      }
    }
    return {
      config: parseSnitchConfig(obj.config),
      rosterNames:
        obj.rosterNames && typeof obj.rosterNames === 'object' ? (obj.rosterNames as Record<string, string>) : {},
      factions:
        obj.factions && typeof obj.factions === 'object' ? (obj.factions as Record<string, GmStoredFaction>) : {},
      attempts,
      submissions,
      exposures,
    };
  } catch {
    return fallback;
  }
}

export function writeLocalSnitchStore(next: LocalSnitchStore): void {
  try {
    localStorage.setItem(LOCAL_SNITCH_FALLBACK_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(LOCAL_SNITCH_EVENT));
    } catch {
      // ignore
    }
  }
}

export function isPlayerJailedInLocalStore(cardSerial: string, nowMs = Date.now()): boolean {
  const norm = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(norm)) return false;
  const rec = readLocalSnitchStore().exposures[norm];
  return Boolean(rec && isJailRecordActive(rec, nowMs));
}

export async function checkPlayerJailedInCloud(cardSerial: string, nowMs = Date.now()): Promise<boolean> {
  const norm = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(norm)) return false;
  if (!isLiveSyncConfigured()) {
    return isPlayerJailedInLocalStore(norm, nowMs);
  }
  if (isStaffSignOutInProgress()) return false;
  try {
    const auth = await getFirebaseAuthLazy();
    if (!auth.currentUser) {
      const authRes = await ensurePlayerCloudAuth();
      if (!authRes.ok) return false;
    }
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const snap = await get(ref(db, `${SNITCH_SYSTEM_ROOT}/exposures/${norm}`));
    const rec = parseSnitchExposure(norm, snap.val());
    return Boolean(rec && isJailRecordActive(rec, nowMs));
  } catch {
    return false;
  }
}

export function subscribeSnitchConfig(callbacks: {
  onConfig: (config: SnitchConfig) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => callbacks.onConfig(readLocalSnitchStore().config);
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_SNITCH_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_SNITCH_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  let disposed = false;
  let unsub: (() => void) | null = null;
  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;
      unsub = onValue(
        ref(db, `${SNITCH_SYSTEM_ROOT}/config`),
        (snap) => {
          if (!disposed) callbacks.onConfig(parseSnitchConfig(snap.val()));
        },
        (err) => {
          if (!disposed && !isRecentStaffSignOut()) {
            callbacks.onError?.(formatLiveSyncErrorZh(err));
          }
        },
      );
    })
    .catch((err) => {
      if (!disposed && !isRecentStaffSignOut()) {
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      }
    });

  return () => {
    disposed = true;
    try {
      unsub?.();
    } catch {
      // ignore
    }
  };
}

export function subscribeSnitchRoster(callbacks: {
  onRoster: (roster: SnitchRosterEntry[]) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => callbacks.onRoster(parseSnitchRoster(readLocalSnitchStore().rosterNames));
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_SNITCH_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_SNITCH_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  let disposed = false;
  let unsub: (() => void) | null = null;
  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;
      unsub = onValue(
        ref(db, `${SNITCH_SYSTEM_ROOT}/roster`),
        (snap) => {
          if (!disposed) callbacks.onRoster(parseSnitchRoster(snap.val()));
        },
        (err) => {
          if (!disposed && !isRecentStaffSignOut()) {
            callbacks.onError?.(formatLiveSyncErrorZh(err));
          }
        },
      );
    })
    .catch((err) => {
      if (!disposed && !isRecentStaffSignOut()) {
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      }
    });

  return () => {
    disposed = true;
    try {
      unsub?.();
    } catch {
      // ignore
    }
  };
}

export function subscribePlayerSnitchStatus(
  cardSerial: string,
  callbacks: {
    onStatus: (record: SnitchSubmissionRecord | null, hasAttemptOnly: boolean) => void;
    onError?: (err: string) => void;
  },
): () => void {
  const normCard = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(normCard)) {
    callbacks.onStatus(null, false);
    return () => {};
  }

  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const store = readLocalSnitchStore();
      const rec = store.submissions[normCard] ?? null;
      const hasAttempt = Boolean(store.attempts[normCard] && !rec);
      callbacks.onStatus(rec, hasAttempt);
    };
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_SNITCH_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_SNITCH_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  let disposed = false;
  let latestSubmission: SnitchSubmissionRecord | null = null;
  let hasAttempt = false;

  const emit = () => {
    if (disposed) return;
    callbacks.onStatus(latestSubmission, Boolean(hasAttempt && !latestSubmission));
  };

  const recoverOwner = async () => {
    resetSyncedPlayerOwnerCache();
    await ensureSavedPlayerOwnerSynced(normCard);
  };

  const unsubSub = subscribeAuthedRtdbValue({
    path: `${SNITCH_SYSTEM_ROOT}/submissions/${normCard}`,
    ensureAuth: () => ensurePlayerAuthWithOwnerSync(normCard),
    onPermissionDeniedRecover: recoverOwner,
    onSnapshot: (snap) => {
      if (disposed) return;
      latestSubmission = parseSnitchSubmission(normCard, snap.val());
      emit();
    },
    onAuthFailure: (res) => {
      if (!disposed) callbacks.onError?.(res.error);
    },
    onError: (err) => {
      if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
    },
  });

  const unsubAttempt = subscribeAuthedRtdbValue({
    path: `${SNITCH_SYSTEM_ROOT}/attempts/${normCard}`,
    ensureAuth: () => ensurePlayerAuthWithOwnerSync(normCard),
    onPermissionDeniedRecover: recoverOwner,
    onSnapshot: (snap) => {
      if (disposed) return;
      hasAttempt = snap.exists();
      emit();
    },
    onAuthFailure: () => {
      // Reported by primary subscription listener
    },
    onError: (err) => {
      if (!disposed && !isFirebasePermissionDeniedError(err)) {
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      }
    },
  });

  return () => {
    disposed = true;
    unsubSub();
    unsubAttempt();
  };
}

export function subscribePlayerExposureStatus(
  cardSerial: string,
  callbacks: {
    onExposure: (record: SnitchExposureRecord | null) => void;
    onError?: (err: string) => void;
  },
): () => void {
  const normCard = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(normCard)) {
    callbacks.onExposure(null);
    return () => {};
  }

  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const rec = readLocalSnitchStore().exposures[normCard] ?? null;
      callbacks.onExposure(rec);
    };
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_SNITCH_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_SNITCH_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  return subscribeAuthedRtdbValue({
    path: `${SNITCH_SYSTEM_ROOT}/exposures/${normCard}`,
    ensureAuth: ensurePlayerCloudAuth,
    onSnapshot: (snap) => {
      callbacks.onExposure(parseSnitchExposure(normCard, snap.val()));
    },
    onAuthFailure: (res) => {
      callbacks.onError?.(res.error);
    },
    onError: (err) => {
      callbacks.onError?.(formatLiveSyncErrorZh(err));
    },
  });
}

/**
 * Forces an RTDB reconnect and directly fetches the player's latest exposure/jail
 * record with a hard timeout, rescuing stuck lockouts after mobile WebSocket sleep.
 */
export async function refreshPlayerExposureStatusInCloud(
  cardSerial: string,
): Promise<
  | { ok: true; record: SnitchExposureRecord | null }
  | { ok: false; error: string }
> {
  const normCard = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(normCard)) {
    return { ok: false, error: '無效的玩家編號' };
  }
  if (!isLiveSyncConfigured()) {
    return { ok: true, record: readLocalSnitchStore().exposures[normCard] ?? null };
  }
  try {
    await forceReconnectRtdb(true);
    const authRes = await ensurePlayerCloudAuth();
    if (!authRes.ok) {
      return { ok: false, error: authRes.error };
    }
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const snap = await withTimeout(
      get(ref(db, `${SNITCH_SYSTEM_ROOT}/exposures/${normCard}`)),
      8000,
      'network: 檢查解鎖狀態逾時，請移步訊號較佳處重試',
    );
    return { ok: true, record: parseSnitchExposure(normCard, snap.val()) };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

/**
 * Pure 1-time identification submission with strict reporter secrecy.
 * Each pick is blindly verified independently against confidential `gmFactions`.
 * The return payload NEVER reveals how many or which picks matched.
 */
export async function submitSnitchAttemptInCloud(params: {
  cardSerial: string;
  playerName: string;
  picks: Array<{ targetCard: string; guessedFaction: string }>;
  requiredCount: number;
  isDaytime?: boolean;
  nowMs?: number;
}): Promise<
  | { ok: true; record: SnitchSubmissionRecord }
  | {
      ok: false;
      reason: 'invalid_selection' | 'already_used' | 'jailed' | 'auth_disabled' | 'network';
      error: string;
      existing?: SnitchSubmissionRecord | null;
    }
> {
  const normCard = normalizeCardSerial(params.cardSerial);
  const cleanName = params.playerName.trim().slice(0, 32) || normCard;
  if (!isValidCardSerialFormat(normCard)) {
    return { ok: false, reason: 'invalid_selection', error: '請先綁定有效玩家數字編號' };
  }

  const reqCount = clampSnitchTargetCount(params.requiredCount);
  const check = validateSnitchPicksSelection({
    picks: params.picks,
    requiredCount: reqCount,
    selfCard: normCard,
  });
  if (!check.ok) {
    return { ok: false, reason: 'invalid_selection', error: check.error };
  }

  const nowMs = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    if (isJailRecordActive(store.exposures[normCard], nowMs)) {
      return {
        ok: false,
        reason: 'jailed',
        error: '🚨 你目前正在坐監封鎖期間，無法使用陣營指認功能！',
      };
    }
    if (store.submissions[normCard] || store.attempts[normCard]) {
      return {
        ok: false,
        reason: 'already_used',
        error: '你已經使用過陣營指認機會，全場只限一次。',
        existing: store.submissions[normCard] ?? null,
      };
    }

    store.attempts[normCard] = {
      cardSerial: normCard,
      playerName: cleanName,
      ownerUid: 'local',
      requiredCount: reqCount,
      picks: check.normalized,
      submittedAtMs: nowMs,
    };

    const record: SnitchSubmissionRecord = {
      cardSerial: normCard,
      playerName: cleanName,
      ownerUid: 'local',
      reportStatus: 'used',
      requiredCount: reqCount,
      submittedAtMs: nowMs,
    };
    store.submissions[normCard] = record;

    // Evaluate EACH pick independently (no need for all 3 to match).
    for (const p of check.normalized) {
      const expected = store.factions[p.targetCard];
      if (expected === p.guessedFaction) {
        const expRes = applyExposureIncrement(store.exposures[p.targetCard] ?? null, {
          targetCard: p.targetCard,
          reporterCard: normCard,
          nowMs,
          isDaytime: params.isDaytime ?? true,
        });
        if (expRes.changed) {
          store.exposures[p.targetCard] = expRes.next;
        }
      }
    }

    writeLocalSnitchStore(store);
    return { ok: true, record };
  }

  const authRes = await ensurePlayerAuthWithOwnerSync(normCard);
  if (!authRes.ok) {
    return {
      ok: false,
      reason: authRes.reason === 'auth_disabled' ? 'auth_disabled' : 'network',
      error: authRes.error,
    };
  }

  try {
    const [db, { get, ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const myExpSnap = await get(ref(db, `${SNITCH_SYSTEM_ROOT}/exposures/${normCard}`)).catch(
      () => null,
    );
    if (myExpSnap && isJailRecordActive(parseSnitchExposure(normCard, myExpSnap.val()), nowMs)) {
      return {
        ok: false,
        reason: 'jailed',
        error: '🚨 你目前正在坐監封鎖期間，無法使用陣營指認功能！',
      };
    }

    const subRef = ref(db, `${SNITCH_SYSTEM_ROOT}/submissions/${normCard}`);
    const existingSnap = await get(subRef).catch(() => null);
    const existingParsed = existingSnap ? parseSnitchSubmission(normCard, existingSnap.val()) : null;
    if (existingParsed && existingParsed.reportStatus === 'used') {
      return {
        ok: false,
        reason: 'already_used',
        error: '你已經使用過陣營指認機會，全場只限一次。',
        existing: existingParsed,
      };
    }

    const attemptRef = ref(db, `${SNITCH_SYSTEM_ROOT}/attempts/${normCard}`);
    const picksObj: Record<string, SnitchPick> = {};
    const targetIndex: Record<string, string> = {};
    check.normalized.forEach((p, idx) => {
      const k = String(idx);
      picksObj[k] = p;
      targetIndex[p.targetCard] = k;
    });

    // Step 1: Lock choices immutably under attempts/$cardSerial
    try {
      await set(attemptRef, {
        cardSerial: normCard,
        playerName: cleanName,
        ownerUid: authRes.uid,
        requiredCount: reqCount,
        picks: picksObj,
        targetIndex,
        submittedAtMs: nowMs,
      });
    } catch (err) {
      if (isFirebasePermissionDeniedError(err)) {
        const afterExp = await get(ref(db, `${SNITCH_SYSTEM_ROOT}/exposures/${normCard}`)).catch(
          () => null,
        );
        if (afterExp && isJailRecordActive(parseSnitchExposure(normCard, afterExp.val()), nowMs)) {
          return {
            ok: false,
            reason: 'jailed',
            error: '🚨 你目前正在坐監封鎖期間，無法使用陣營指認功能！',
          };
        }
        const afterSnap = await get(subRef).catch(() => null);
        const afterParsed = afterSnap ? parseSnitchSubmission(normCard, afterSnap.val()) : null;
        return {
          ok: false,
          reason: 'already_used',
          error: '此編號已提交過陣營指認紀錄（全場僅限一次）。',
          existing: afterParsed,
        };
      }
      return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
    }

    // Step 2: Lock submission status as 'used' (single-use flag, zero win/loss leakage)
    await set(subRef, {
      cardSerial: normCard,
      playerName: cleanName,
      ownerUid: authRes.uid,
      reportStatus: 'used',
      requiredCount: reqCount,
      submittedAtMs: nowMs,
    });

    // Step 3: Independently attempt blind per-target exposure increment.
    // Determine live day vs night/dusk/twist from public schedule & clock nodes before writing exposure.
    const effectiveIsDaytime = await resolveCurrentPhaseIsDaytimeInCloud(nowMs, params.isDaytime);

    // Firebase RTDB rules verify each pick against confidential `gmFactions/$targetCard/faction`.
    // Mismatched picks fail with PERMISSION_DENIED and are silently swallowed for total secrecy.
    await Promise.allSettled(
      check.normalized.map((p) => {
        const expRef = ref(db, `${SNITCH_SYSTEM_ROOT}/exposures/${p.targetCard}`);
        return runTransactionWithLiveSeed(expRef, (currentRaw) => {
          const current = parseSnitchExposure(p.targetCard, currentRaw);
          const res = applyExposureIncrement(current, {
            targetCard: p.targetCard,
            reporterCard: normCard,
            nowMs,
            isDaytime: effectiveIsDaytime,
          });
          return res.changed ? res.next : undefined;
        }).catch(() => null);
      }),
    );

    const usedRecord: SnitchSubmissionRecord = {
      cardSerial: normCard,
      playerName: cleanName,
      ownerUid: authRes.uid,
      reportStatus: 'used',
      requiredCount: reqCount,
      submittedAtMs: nowMs,
    };
    return { ok: true, record: usedRecord };
  } catch (err) {
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }
}
