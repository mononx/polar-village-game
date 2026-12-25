import { isValidOfficialCardSerial } from '../data/cards';
import {
  LOCAL_ANNOUNCEMENTS_EVENT,
  LOCAL_ANNOUNCEMENTS_FALLBACK_KEY,
} from './announcements';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureCommandAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError,
  isRecentStaffSignOut,
} from './liveSync';
import {
  CLUE_CACHE_KEY_PREFIX,
  PERSONAL_PLOT_ROOT,
  computeClueVaultKey,
  isValidMissionId,
  parsePlayerCluesList,
  readLocalCachedClues,
  saveLocalCachedClues,
  type PlayerUnlockedClue,
} from './personalPlot';
import { MAX_PLAYER_COUNT, OFFICIAL_CARD_RANGE_LABEL, toPlayerProfileKey } from './playerConfig';
import {
  LOCAL_PLAYERS_STORAGE_KEY,
  PLAYERS_ROOT,
  clearPlayerIdentity,
  isValidCardSerialFormat,
  loadPlayerIdentity,
  normalizeCardSerial,
  resetPlayerCardBindingInCloud,
  type PlayerProfileRecord,
} from './playerIdentity';
import {
  LOCAL_RIDDLES_EVENT,
  LOCAL_RIDDLES_FALLBACK_KEY,
  SECRET_RIDDLES_ROOT,
  parseAllRiddleClaims,
  type SecretRiddleClaimRecord,
} from './secretRiddles';
import {
  JAIL_BASE_MINUTES,
  SNITCH_SYSTEM_ROOT,
  isJailRecordActive,
  parseSnitchExposure,
  readLocalSnitchStore,
  resolveCurrentPhaseIsDaytimeInCloud,
  sanitizeGmStoredFaction,
  writeLocalSnitchStore,
  type SnitchExposureRecord,
} from './snitchSystem';

export const DEV_CONFIG_PATH = 'gameSystem/devConfig';
export const LOCAL_DEV_CONFIG_KEY = 'polar_dev_config_local_v1';
export const LOCAL_DEV_CONFIG_EVENT = 'polar-dev-config-change';
export const GOD_MODE_ACTOR_LABEL = '總控開發者模式';

export interface DevConfigState {
  showT000: boolean;
  updatedAtMs: number;
  updatedBy?: string;
}

export const DEFAULT_DEV_CONFIG: DevConfigState = {
  showT000: true,
  updatedAtMs: 0,
};

export interface PlayerGodModeSnapshot {
  cardSerial: string;
  playerId: string;
  profile: PlayerProfileRecord | null;
  exposure: SnitchExposureRecord | null;
  snitchStatus: 'unused' | 'used';
  clues: PlayerUnlockedClue[];
  riddleClaims: SecretRiddleClaimRecord[];
}

export function parseDevConfig(raw: unknown): DevConfigState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_DEV_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const showT000 = obj.showT000 !== false;
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : 0;
  const updatedBy =
    typeof obj.updatedBy === 'string' && obj.updatedBy.trim()
      ? obj.updatedBy.trim().slice(0, 32)
      : undefined;
  return {
    showT000,
    updatedAtMs,
    ...(updatedBy ? { updatedBy } : {}),
  };
}

function readLocalDevConfig(): DevConfigState {
  try {
    const raw = localStorage.getItem(LOCAL_DEV_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_DEV_CONFIG };
    return parseDevConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_DEV_CONFIG };
  }
}

function writeLocalDevConfig(next: DevConfigState): void {
  try {
    localStorage.setItem(LOCAL_DEV_CONFIG_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(LOCAL_DEV_CONFIG_EVENT));
    } catch {
      // ignore
    }
  }
}

export function subscribeDevConfig(callbacks: {
  onConfig: (config: DevConfigState) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onConfig(readLocalDevConfig());
    if (typeof window === 'undefined') return () => {};
    const onLocal = () => callbacks.onConfig(readLocalDevConfig());
    window.addEventListener(LOCAL_DEV_CONFIG_EVENT, onLocal);
    window.addEventListener('storage', onLocal);
    return () => {
      window.removeEventListener(LOCAL_DEV_CONFIG_EVENT, onLocal);
      window.removeEventListener('storage', onLocal);
    };
  }

  let disposed = false;
  let unsub: (() => void) | null = null;

  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;
      unsub = onValue(
        ref(db, DEV_CONFIG_PATH),
        (snap) => {
          if (disposed) return;
          callbacks.onConfig(parseDevConfig(snap.val()));
        },
        (err) => {
          if (disposed) return;
          if (isFirebasePermissionDeniedError(err) && isRecentStaffSignOut()) return;
          callbacks.onConfig({ ...DEFAULT_DEV_CONFIG });
          callbacks.onError?.(formatLiveSyncErrorZh(err));
        },
      );
    })
    .catch((err) => {
      if (!disposed) {
        callbacks.onConfig({ ...DEFAULT_DEV_CONFIG });
        if (!(isFirebasePermissionDeniedError(err) && isRecentStaffSignOut())) {
          callbacks.onError?.(formatLiveSyncErrorZh(err));
        }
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

export async function setShowT000InCloud(
  showT000: boolean,
  nowMs = Date.now(),
  updatedBy = '總控 GM',
): Promise<{ ok: true; config: DevConfigState } | { ok: false; error: string }> {
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));
  const next: DevConfigState = {
    showT000: Boolean(showT000),
    updatedAtMs: ts,
    updatedBy: updatedBy.trim().slice(0, 32) || '總控 GM',
  };

  if (!isLiveSyncConfigured()) {
    writeLocalDevConfig(next);
    return { ok: true, config: next };
  }

  const auth = await ensureCommandAuthReady();
  if (!auth.ok) {
    return { ok: false, error: '僅限總控帳號（gm@polar-village.hk）可切換 T000 測試開關' };
  }

  try {
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, DEV_CONFIG_PATH), next);
    return { ok: true, config: next };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export function normalizeGodModeMissionId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[^a-z]+/, 'm_')
    .slice(0, 32);
  if (isValidMissionId(cleaned)) return cleaned;
  const fallback = `gm_${cleaned || 'clue'}`.replace(/[^a-z0-9_-]/g, '_').slice(0, 32);
  return fallback.length >= 3 ? fallback : 'gm_clue';
}

function parseLocalProfileMap(): Record<string, PlayerProfileRecord> {
  try {
    const raw = localStorage.getItem(LOCAL_PLAYERS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, PlayerProfileRecord> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const obj = v as Record<string, unknown>;
      const num = normalizeCardSerial(typeof obj.playerNumber === 'string' ? obj.playerNumber : k);
      const name = typeof obj.playerName === 'string' ? obj.playerName.trim().slice(0, 32) : '';
      if (!isValidCardSerialFormat(num) || !name) continue;
      const playerId = toPlayerProfileKey(num);
      out[playerId] = {
        playerId,
        playerNumber: num,
        playerName: name,
        ownerUid: typeof obj.ownerUid === 'string' ? obj.ownerUid : 'local',
        boundAtMs: typeof obj.boundAtMs === 'number' && Number.isFinite(obj.boundAtMs) ? obj.boundAtMs : 0,
        updatedAtMs: typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs) ? obj.updatedAtMs : 0,
      };
    }
    return out;
  } catch {
    return {};
  }
}

function readLocalRiddleClaimsRaw(): Record<string, Record<string, unknown>> {
  try {
    const raw = localStorage.getItem(LOCAL_RIDDLES_FALLBACK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { claims?: unknown };
    if (!parsed.claims || typeof parsed.claims !== 'object' || Array.isArray(parsed.claims)) {
      return {};
    }
    return parsed.claims as Record<string, Record<string, unknown>>;
  } catch {
    return {};
  }
}

function deleteLocalRiddleClaims(cardSerial: string, riddleId?: string): void {
  try {
    const raw = localStorage.getItem(LOCAL_RIDDLES_FALLBACK_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { gmList?: unknown; claims?: Record<string, Record<string, unknown>> };
    if (!parsed.claims || typeof parsed.claims !== 'object') return;
    if (riddleId) {
      const cleanRiddle = riddleId.trim().toLowerCase();
      if (parsed.claims[cardSerial]) {
        delete parsed.claims[cardSerial][cleanRiddle];
        if (Object.keys(parsed.claims[cardSerial]).length === 0) {
          delete parsed.claims[cardSerial];
        }
      }
    } else {
      delete parsed.claims[cardSerial];
    }
    localStorage.setItem(LOCAL_RIDDLES_FALLBACK_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(LOCAL_RIDDLES_EVENT));
    } catch {
      // ignore
    }
  }
}

export async function fetchPlayerDebugStateInCloud(
  cardSerial: string,
): Promise<{ ok: true; snapshot: PlayerGodModeSnapshot } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(serial) || !isValidOfficialCardSerial(serial)) {
    return { ok: false, error: `請輸入有效的玩家數字編號（${OFFICIAL_CARD_RANGE_LABEL}）` };
  }
  const playerId = toPlayerProfileKey(serial);

  if (!isLiveSyncConfigured()) {
    const profiles = parseLocalProfileMap();
    const snitchStore = readLocalSnitchStore();
    const snitchUsed = Boolean(snitchStore.submissions[serial] || snitchStore.attempts[serial]);
    const claimsRaw = readLocalRiddleClaimsRaw();
    const playerClaims = claimsRaw[serial] ? parseAllRiddleClaims({ [serial]: claimsRaw[serial] }) : [];
    return {
      ok: true,
      snapshot: {
        cardSerial: serial,
        playerId,
        profile: profiles[playerId] ?? null,
        exposure: snitchStore.exposures[serial] ?? null,
        snitchStatus: snitchUsed ? 'used' : 'unused',
        clues: readLocalCachedClues(serial),
        riddleClaims: playerClaims,
      },
    };
  }

  const auth = await ensureCommandAuthReady();
  if (!auth.ok) {
    return { ok: false, error: '僅限總控帳號（gm@polar-village.hk）可讀取玩家除錯快照' };
  }

  try {
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const [profileSnap, exposureSnap, attemptSnap, submissionSnap, cluesSnap, claimsSnap] =
      await Promise.all([
        get(ref(db, `${PLAYERS_ROOT}/${playerId}`)),
        get(ref(db, `${SNITCH_SYSTEM_ROOT}/exposures/${serial}`)),
        get(ref(db, `${SNITCH_SYSTEM_ROOT}/attempts/${serial}`)),
        get(ref(db, `${SNITCH_SYSTEM_ROOT}/submissions/${serial}`)),
        get(ref(db, `${PERSONAL_PLOT_ROOT}/unlocks/${serial}/clues`)),
        get(ref(db, `${SECRET_RIDDLES_ROOT}/claims/${serial}`)),
      ]);

    let profile: PlayerProfileRecord | null = null;
    if (profileSnap.exists()) {
      const val = profileSnap.val() as Record<string, unknown>;
      if (val && typeof val === 'object') {
        profile = {
          playerId,
          playerNumber: serial,
          playerName: typeof val.playerName === 'string' ? val.playerName : serial,
          ownerUid: typeof val.ownerUid === 'string' ? val.ownerUid : '',
          boundAtMs: typeof val.boundAtMs === 'number' ? val.boundAtMs : 0,
          updatedAtMs: typeof val.updatedAtMs === 'number' ? val.updatedAtMs : 0,
        };
      }
    }

    const exposure = exposureSnap.exists() ? parseSnitchExposure(serial, exposureSnap.val()) : null;
    const snitchStatus: 'unused' | 'used' =
      submissionSnap.exists() || attemptSnap.exists() ? 'used' : 'unused';
    const clues = cluesSnap.exists() ? parsePlayerCluesList(cluesSnap.val()) : [];
    const riddleClaims = claimsSnap.exists()
      ? parseAllRiddleClaims({ [serial]: claimsSnap.val() })
      : [];

    return {
      ok: true,
      snapshot: {
        cardSerial: serial,
        playerId,
        profile,
        exposure,
        snitchStatus,
        clues,
        riddleClaims,
      },
    };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function gmGrantPlayerClueInCloud(params: {
  cardSerial: string;
  missionId: string;
  missionTitle: string;
  clueTitle: string;
  clueBody: string;
  clueTag?: string;
  unlockedRound?: 1 | 2 | 3 | 4;
  nowMs?: number;
}): Promise<{ ok: true; clue: PlayerUnlockedClue } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(params.cardSerial);
  if (!isValidCardSerialFormat(serial) || !isValidOfficialCardSerial(serial)) {
    return { ok: false, error: `無效玩家編號（${OFFICIAL_CARD_RANGE_LABEL}）` };
  }
  const missionId = normalizeGodModeMissionId(params.missionId);
  const clueTitle = params.clueTitle.trim().slice(0, 80);
  const clueBody = params.clueBody.trim().slice(0, 2000);
  if (!clueTitle || !clueBody) {
    return { ok: false, error: '請填寫線索標題與線索內容' };
  }
  const ts = Math.max(1, Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()));
  const clue: PlayerUnlockedClue = {
    missionId,
    missionTitle: params.missionTitle.trim().slice(0, 80) || missionId.toUpperCase(),
    clueTitle,
    clueBody,
    clueTag: params.clueTag?.trim().slice(0, 24) || '總控補發',
    unlockedAtMs: ts,
    unlockedRound: params.unlockedRound ?? 1,
    vaultKey: computeClueVaultKey(missionId, 'GM_GOD_MODE', serial),
  };

  if (!isLiveSyncConfigured()) {
    const existing = readLocalCachedClues(serial).filter((c) => c.missionId !== missionId);
    saveLocalCachedClues(serial, [clue, ...existing]);
    return { ok: true, clue };
  }

  const auth = await ensureCommandAuthReady();
  if (!auth.ok) {
    return { ok: false, error: '僅限總控帳號（gm@polar-village.hk）可手動補發線索' };
  }

  try {
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, `${PERSONAL_PLOT_ROOT}/unlocks/${serial}/clues/${missionId}`), clue);
    const existing = readLocalCachedClues(serial).filter((c) => c.missionId !== missionId);
    saveLocalCachedClues(serial, [clue, ...existing]);
    return { ok: true, clue };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function gmRemovePlayerClueInCloud(
  cardSerial: string,
  missionId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(serial) || !isValidOfficialCardSerial(serial)) {
    return { ok: false, error: `無效玩家編號（${OFFICIAL_CARD_RANGE_LABEL}）` };
  }
  const cleanMissionId = missionId.trim().toLowerCase();
  if (!isValidMissionId(cleanMissionId)) {
    return { ok: false, error: '線索任務 ID 格式無效' };
  }

  if (!isLiveSyncConfigured()) {
    const next = readLocalCachedClues(serial).filter((c) => c.missionId !== cleanMissionId);
    saveLocalCachedClues(serial, next);
    return { ok: true };
  }

  const auth = await ensureCommandAuthReady();
  if (!auth.ok) {
    return { ok: false, error: '僅限總控帳號（gm@polar-village.hk）可移除線索' };
  }

  try {
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await remove(ref(db, `${PERSONAL_PLOT_ROOT}/unlocks/${serial}/clues/${cleanMissionId}`));
    const next = readLocalCachedClues(serial).filter((c) => c.missionId !== cleanMissionId);
    saveLocalCachedClues(serial, next);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function gmSetPlayerExposureAndJailInCloud(params: {
  cardSerial: string;
  exposedCount: number;
  isJailed: boolean;
  clearExposedBy?: boolean;
  isDaytime?: boolean;
  nowMs?: number;
}): Promise<{ ok: true; record: SnitchExposureRecord } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(params.cardSerial);
  if (!isValidCardSerialFormat(serial) || !isValidOfficialCardSerial(serial)) {
    return { ok: false, error: `無效玩家編號（${OFFICIAL_CARD_RANGE_LABEL}）` };
  }
  const playerId = toPlayerProfileKey(serial);
  const ts = Math.max(1, Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()));
  const clampedCount = Math.min(
    MAX_PLAYER_COUNT,
    Math.max(0, Math.floor(Number.isFinite(params.exposedCount) ? params.exposedCount : 0)),
  );
  const targetJailed = Boolean(params.isJailed);
  const isDaytime = targetJailed
    ? await resolveCurrentPhaseIsDaytimeInCloud(ts, params.isDaytime)
    : false;
  const manualEndMs = isDaytime ? ts + JAIL_BASE_MINUTES * 60 * 1000 : undefined;

  const buildNext = (cur: SnitchExposureRecord | null): SnitchExposureRecord => {
    const wasJailed = Boolean(cur && isJailRecordActive(cur, ts));
    const nextJailCount =
      targetJailed && !wasJailed
        ? Math.min(MAX_PLAYER_COUNT, (cur?.jailCount ?? 0) + 1)
        : cur?.jailCount ?? (targetJailed ? 1 : 0);
    let exposedBy: Record<string, true> = {};
    if (!params.clearExposedBy && clampedCount > 0 && cur?.exposedBy) {
      const entries = Object.entries(cur.exposedBy).filter(([, v]) => v === true);
      for (const [k] of entries.slice(0, clampedCount)) {
        exposedBy[k] = true;
      }
    }
    return {
      cardSerial: serial,
      playerId,
      exposedCount: clampedCount,
      isJailed: targetJailed,
      jailCount: nextJailCount,
      isExposedPunished: targetJailed,
      exposedBy,
      ...(targetJailed
        ? !wasJailed
          ? {
              jailedAtMs: ts,
              jailedBy: GOD_MODE_ACTOR_LABEL,
              ...(isDaytime ? { jailTimerStartedAtMs: ts } : {}),
              ...(manualEndMs !== undefined ? { jailManualEndAtMs: manualEndMs } : {}),
              jailPenaltyMinutes: 0,
              ...(cur?.releasedAtMs !== undefined ? { releasedAtMs: cur.releasedAtMs } : {}),
              ...(cur?.releasedBy ? { releasedBy: cur.releasedBy } : {}),
            }
          : {
              jailedAtMs: cur?.jailedAtMs ?? ts,
              jailedBy: cur?.jailedBy ?? GOD_MODE_ACTOR_LABEL,
              ...(cur?.jailTimerStartedAtMs !== undefined
                ? { jailTimerStartedAtMs: cur.jailTimerStartedAtMs }
                : {}),
              ...(cur?.jailEndAtMs !== undefined ? { jailEndAtMs: cur.jailEndAtMs } : {}),
              ...(cur?.jailManualEndAtMs !== undefined
                ? { jailManualEndAtMs: cur.jailManualEndAtMs }
                : {}),
              ...(cur?.bailPaidCoins !== undefined ? { bailPaidCoins: cur.bailPaidCoins } : {}),
              ...(cur?.jailPenaltyMinutes !== undefined
                ? { jailPenaltyMinutes: cur.jailPenaltyMinutes }
                : {}),
              ...(cur?.releasedAtMs !== undefined ? { releasedAtMs: cur.releasedAtMs } : {}),
              ...(cur?.releasedBy ? { releasedBy: cur.releasedBy } : {}),
            }
        : {
            ...(cur?.jailedAtMs ? { jailedAtMs: cur.jailedAtMs } : {}),
            ...(cur?.jailedBy ? { jailedBy: cur.jailedBy } : {}),
            ...(cur?.jailTimerStartedAtMs !== undefined
              ? { jailTimerStartedAtMs: cur.jailTimerStartedAtMs }
              : {}),
            ...(cur?.jailEndAtMs !== undefined ? { jailEndAtMs: cur.jailEndAtMs } : {}),
            ...(cur?.jailManualEndAtMs !== undefined
              ? { jailManualEndAtMs: cur.jailManualEndAtMs }
              : {}),
            ...(cur?.bailPaidCoins !== undefined ? { bailPaidCoins: cur.bailPaidCoins } : {}),
            ...(cur?.jailPenaltyMinutes !== undefined
              ? { jailPenaltyMinutes: cur.jailPenaltyMinutes }
              : {}),
            releasedAtMs: ts,
            releasedBy: GOD_MODE_ACTOR_LABEL,
          }),
      updatedAtMs: ts,
    };
  };

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    const next = buildNext(store.exposures[serial] ?? null);
    store.exposures[serial] = next;
    writeLocalSnitchStore(store);
    return { ok: true, record: next };
  }

  const auth = await ensureCommandAuthReady();
  if (!auth.ok) {
    return { ok: false, error: '僅限總控帳號（gm@polar-village.hk）可執行開發者強制修復' };
  }

  try {
    const [db, { get, ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const expRef = ref(db, `${SNITCH_SYSTEM_ROOT}/exposures/${serial}`);
    const curSnap = await get(expRef);
    const cur = curSnap.exists() ? parseSnitchExposure(serial, curSnap.val()) : null;
    const next = buildNext(cur);
    await set(expRef, next);
    return { ok: true, record: next };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function gmClearPlayerRiddleClaimsInCloud(
  cardSerial: string,
  riddleId?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(serial) || !isValidOfficialCardSerial(serial)) {
    return { ok: false, error: `無效玩家編號（${OFFICIAL_CARD_RANGE_LABEL}）` };
  }
  const cleanRiddleId = riddleId ? riddleId.trim().toLowerCase() : undefined;

  if (!isLiveSyncConfigured()) {
    deleteLocalRiddleClaims(serial, cleanRiddleId);
    return { ok: true };
  }

  const auth = await ensureCommandAuthReady();
  if (!auth.ok) {
    return { ok: false, error: '僅限總控帳號（gm@polar-village.hk）可清除暗號領取紀錄' };
  }

  try {
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const path = cleanRiddleId
      ? `${SECRET_RIDDLES_ROOT}/claims/${serial}/${cleanRiddleId}`
      : `${SECRET_RIDDLES_ROOT}/claims/${serial}`;
    await remove(ref(db, path));
    deleteLocalRiddleClaims(serial, cleanRiddleId);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function gmForceUnbindPlayerInCloud(
  cardSerial: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(serial) || !isValidOfficialCardSerial(serial)) {
    return { ok: false, error: `無效玩家編號（${OFFICIAL_CARD_RANGE_LABEL}）` };
  }

  const res = await resetPlayerCardBindingInCloud(serial);
  if (!res.ok) return res;

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    if (store.rosterNames[serial]) {
      delete store.rosterNames[serial];
      writeLocalSnitchStore(store);
    }
  } else {
    try {
      const auth = await ensureCommandAuthReady();
      if (auth.ok) {
        const [db, { get, ref, remove, update }] = await Promise.all([
          getFirebaseDatabaseLazy(),
          import('firebase/database'),
        ]);
        await Promise.all([
          remove(ref(db, `${PERSONAL_PLOT_ROOT}/unlocks/${serial}/profile`)).catch(() => {}),
          remove(ref(db, `${SNITCH_SYSTEM_ROOT}/roster/${serial}`)).catch(() => {}),
        ]);
        const facSnap = await get(ref(db, `${SNITCH_SYSTEM_ROOT}/gmFactions/${serial}`)).catch(() => null);
        if (facSnap && facSnap.exists()) {
          const val = facSnap.val() as Record<string, unknown> | null;
          const faction = sanitizeGmStoredFaction(val?.faction);
          if (faction) {
            await update(ref(db, `${SNITCH_SYSTEM_ROOT}/gmFactions/${serial}`), {
              playerName: `村民 ${serial}`,
              updatedAtMs: Date.now(),
            }).catch(() => {});
          }
        }
      }
    } catch {
      // Non-fatal cleanup of legacy profile/roster/gmFactions cached name nodes
    }
  }

  if (loadPlayerIdentity()?.cardSerial === serial) {
    clearPlayerIdentity();
  }
  return { ok: true };
}

export function sanitizeRtdbInspectPath(
  raw: string,
): { ok: true; path: string } | { ok: false; error: string } {
  const trimmed = raw.trim().replace(/^\/+|\/+$/g, '');
  if (!trimmed) {
    return { ok: false, error: '請輸入具體資料庫路徑（禁止直接讀寫根節點 /）' };
  }
  if (trimmed.includes('..') || /[.#$[\]]/.test(trimmed)) {
    return { ok: false, error: '路徑不可包含 .. 或 . # $ [ ] 等非法字元' };
  }
  const normalized = trimmed.replace(/\/+/g, '/');
  return { ok: true, path: normalized };
}

function getAtPath(obj: unknown, parts: string[]): unknown {
  let curr: unknown = obj;
  for (const p of parts) {
    if (curr === null || curr === undefined || typeof curr !== 'object') return null;
    curr = (curr as Record<string, unknown>)[p];
  }
  return curr === undefined ? null : curr;
}

function readLocalNamespaceSnapshot(path: string): { found: true; value: unknown } | { found: false } {
  const parts = path.split('/');
  const root = parts[0];
  const rest = parts.slice(1);

  const readJson = (key: string): unknown => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as unknown) : null;
    } catch {
      return null;
    }
  };

  if (root === 'gameSystem' && rest[0] === 'devConfig') {
    return { found: true, value: getAtPath(readLocalDevConfig(), rest.slice(1)) };
  }
  if (root === 'snitchSystem') {
    return { found: true, value: getAtPath(readLocalSnitchStore(), rest) };
  }
  if (root === 'secretRiddles') {
    return { found: true, value: getAtPath(readJson(LOCAL_RIDDLES_FALLBACK_KEY), rest) };
  }
  if (root === 'announcements') {
    return { found: true, value: getAtPath(readJson(LOCAL_ANNOUNCEMENTS_FALLBACK_KEY), rest) };
  }
  if (root === 'players') {
    return { found: true, value: getAtPath(readJson(LOCAL_PLAYERS_STORAGE_KEY), rest) };
  }
  if (root === 'personalPlot' && rest[0] === 'unlocks' && rest[1]) {
    const clues = readJson(`${CLUE_CACHE_KEY_PREFIX}${rest[1]}`);
    if (rest[2] === 'clues') {
      return { found: true, value: getAtPath(clues, rest.slice(3)) };
    }
    return { found: true, value: { clues } };
  }
  if (root === 'localStorage' && rest[0]) {
    return { found: true, value: readJson(rest[0]) };
  }
  return { found: false };
}

export async function gmReadRawPathInCloud(
  rawPath: string,
): Promise<{ ok: true; path: string; exists: boolean; value: unknown } | { ok: false; error: string }> {
  const checked = sanitizeRtdbInspectPath(rawPath);
  if (!checked.ok) return checked;

  if (!isLiveSyncConfigured()) {
    const localHit = readLocalNamespaceSnapshot(checked.path);
    if (!localHit.found) {
      return {
        ok: true,
        path: checked.path,
        exists: false,
        value: null,
      };
    }
    return {
      ok: true,
      path: checked.path,
      exists: localHit.value !== null && localHit.value !== undefined,
      value: localHit.value,
    };
  }

  const auth = await ensureCommandAuthReady();
  if (!auth.ok) {
    return { ok: false, error: '僅限總控帳號（gm@polar-village.hk）可使用即時資料檢視器' };
  }

  try {
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const snap = await get(ref(db, checked.path));
    return {
      ok: true,
      path: checked.path,
      exists: snap.exists(),
      value: snap.exists() ? snap.val() : null,
    };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function gmWriteRawPathInCloud(
  rawPath: string,
  rawJsonText: string,
): Promise<{ ok: true; path: string; value: unknown } | { ok: false; error: string }> {
  const checked = sanitizeRtdbInspectPath(rawPath);
  if (!checked.ok) return checked;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    return { ok: false, error: 'JSON 格式錯誤，請檢查引號、逗號與括號（若要刪除節點請填 null）' };
  }

  if (!isLiveSyncConfigured()) {
    try {
      if (checked.path === DEV_CONFIG_PATH) {
        if (parsed === null) {
          writeLocalDevConfig({ ...DEFAULT_DEV_CONFIG });
        } else {
          writeLocalDevConfig(parseDevConfig(parsed));
        }
        return { ok: true, path: checked.path, value: parsed };
      }
      if (checked.path === 'announcements' || checked.path.startsWith('localStorage/')) {
        const key =
          checked.path === 'announcements'
            ? LOCAL_ANNOUNCEMENTS_FALLBACK_KEY
            : checked.path.slice('localStorage/'.length);
        if (parsed === null) {
          localStorage.removeItem(key);
        } else {
          localStorage.setItem(key, JSON.stringify(parsed));
        }
        if (checked.path === 'announcements' && typeof window !== 'undefined') {
          window.dispatchEvent(new Event(LOCAL_ANNOUNCEMENTS_EVENT));
        }
        return { ok: true, path: checked.path, value: parsed };
      }
      return {
        ok: false,
        error: '單機模式僅支援覆寫 gameSystem/devConfig、announcements 或 localStorage/<key>；連接 Firebase 後可寫入任意路徑。',
      };
    } catch (err) {
      return { ok: false, error: formatLiveSyncErrorZh(err) };
    }
  }

  const auth = await ensureCommandAuthReady();
  if (!auth.ok) {
    return { ok: false, error: '僅限總控帳號（gm@polar-village.hk）可強制寫入資料庫節點' };
  }

  try {
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, checked.path), parsed);
    return { ok: true, path: checked.path, value: parsed };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
