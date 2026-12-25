import { getOfficialVillagerSerialsByFaction } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureAnyManagementAuthReady,
  ensureCommandAuthReady,
  ensureJailerOrCommandAuthReady,
  ensureStaffAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  runTransactionWithLiveSeed,
  subscribeStaffRtdbNodes,
} from './liveSync';
import {
  MAX_PLAYER_COUNT,
  OFFICIAL_PLAYER_COUNT,
  clampPlayerCount,
  computeDynamicFactionCounts,
  getAllOfficialCardSerials,
  isCanonicalCardSerialKey,
  toPlayerProfileKey,
} from './playerConfig';
import {
  LOCAL_PLAYERS_STORAGE_KEY,
  isValidCardSerialFormat,
  normalizeCardSerial,
} from './playerIdentity';
import {
  DEFAULT_SNITCH_TARGET_COUNT,
  JAIL_BAIL_REQUIRED_COINS,
  JAIL_BASE_MINUTES,
  LOCAL_SNITCH_EVENT,
  SNITCH_SYSTEM_ROOT,
  computeJailSentenceMinutes,
  getJailDisplayEndAtMs,
  getJailEndAtMs,
  isJailManualReleaseOnly,
  isJailRecordActive,
  isJailTimerPendingStart,
  parseSnitchAttempt,
  parseSnitchConfig,
  parseSnitchExposure,
  parseSnitchRoster,
  parseSnitchSubmission,
  readLocalSnitchStore,
  resolveCurrentPhaseIsDaytimeInCloud,
  sanitizeGmStoredFaction,
  writeLocalSnitchStore,
  type GmStoredFaction,
  type SnitchAttemptRecord,
  type SnitchConfig,
  type SnitchExposureRecord,
  type SnitchFaction,
  type SnitchRosterEntry,
  type SnitchSubmissionRecord,
} from './snitchSystem';

export interface GmFactionEntry {
  cardSerial: string;
  playerName: string;
  faction: GmStoredFaction;
  updatedAtMs: number;
}

function cryptoRandomFloat(): number {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    c.getRandomValues(buf);
    return buf[0] / 0x100000000;
  }
  return Math.random();
}

export function buildRandomizedFactionMap(options?: {
  playerCount?: number;
  existingNames?: Record<string, string>;
  nowMs?: number;
  rng?: () => number;
}): GmFactionEntry[] {
  const { totalPlayers, blueCount, redCount } = computeDynamicFactionCounts(
    options?.playerCount ?? OFFICIAL_PLAYER_COUNT,
  );
  const existingNames = options?.existingNames ?? {};
  const nowMs = Math.max(1, Math.floor(Number.isFinite(options?.nowMs) ? (options?.nowMs as number) : Date.now()));
  const rng = options?.rng ?? cryptoRandomFloat;

  const pool: SnitchFaction[] = [
    ...Array.from({ length: blueCount }, (): SnitchFaction => 'blue'),
    ...Array.from({ length: redCount }, (): SnitchFaction => 'red'),
  ];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const raw = rng();
    const r = Number.isFinite(raw) ? Math.min(0.999999999, Math.max(0, raw)) : 0;
    const j = Math.floor(r * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  return getAllOfficialCardSerials(totalPlayers).map((cardSerial, idx) => ({
    cardSerial,
    playerName: existingNames[cardSerial]?.trim() || `村民 ${cardSerial}`,
    faction: pool[idx],
    updatedAtMs: nowMs,
  }));
}

export function buildOfficialDefaultFactionMap(
  existingNames: Record<string, string> = {},
  nowMs = Date.now(),
  playerCount = OFFICIAL_PLAYER_COUNT,
): GmFactionEntry[] {
  const safeCount = clampPlayerCount(playerCount);
  const redSet = new Set(getOfficialVillagerSerialsByFaction('red', safeCount));
  return getAllOfficialCardSerials(safeCount).map((cardSerial) => ({
    cardSerial,
    playerName: existingNames[cardSerial]?.trim() || `村民 ${cardSerial}`,
    faction: redSet.has(cardSerial) ? 'red' : 'blue',
    updatedAtMs: nowMs,
  }));
}

export function parseAllSnitchExposures(raw: unknown): Record<string, SnitchExposureRecord> {
  if (!raw || typeof raw !== 'object') return {};
  const map: Record<string, SnitchExposureRecord> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === null || v === undefined) continue;
    if (!isCanonicalCardSerialKey(k)) continue;
    const parsed = parseSnitchExposure(k, v);
    if (parsed) {
      map[parsed.cardSerial] = parsed;
    }
  }
  return map;
}

export function parseAllSnitchAttempts(raw: unknown): SnitchAttemptRecord[] {
  if (!raw || typeof raw !== 'object') return [];
  const list: SnitchAttemptRecord[] = [];
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === null || v === undefined) continue;
    const parsed = parseSnitchAttempt(k, v);
    if (parsed) {
      list.push(parsed);
    }
  }
  list.sort((a, b) => b.submittedAtMs - a.submittedAtMs || Number(a.cardSerial) - Number(b.cardSerial));
  return list;
}

export function parsePlayerNamesMap(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const obj = v as Record<string, unknown>;
    const num = normalizeCardSerial(
      typeof obj.playerNumber === 'string' ? obj.playerNumber : k,
    );
    const name = typeof obj.playerName === 'string' ? obj.playerName.trim().slice(0, 32) : '';
    if (isValidCardSerialFormat(num) && name) {
      out[num] = name;
    }
  }
  return out;
}

function readLocalPlayerNamesMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LOCAL_PLAYERS_STORAGE_KEY);
    if (!raw) return {};
    return parsePlayerNamesMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function subscribeGmSnitchOverview(callbacks: {
  onConfig: (config: SnitchConfig) => void;
  onRawRequiredCount?: (rawCount: number | null) => void;
  onFactions: (entries: GmFactionEntry[]) => void;
  onSubmissions: (subs: SnitchSubmissionRecord[]) => void;
  onAttempts?: (attempts: SnitchAttemptRecord[]) => void;
  onExposures?: (exposures: Record<string, SnitchExposureRecord>) => void;
  onPlayerNames?: (names: Record<string, string>) => void;
  onRoster?: (roster: SnitchRosterEntry[]) => void;
  onError?: (err: string) => void;
  /** Set false for frontline staff (`staff@polar-village.hk`) so GM-only `gmFactions` is never read. */
  includeFactions?: boolean;
}): () => void {
  const includeFactions = callbacks.includeFactions !== false;
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const store = readLocalSnitchStore();
      const playerNames = readLocalPlayerNamesMap();
      callbacks.onRawRequiredCount?.(store.config.requiredCount);
      callbacks.onConfig(store.config);
      if (includeFactions) {
        const factionsList: GmFactionEntry[] = Object.entries(store.factions)
          .filter(([k]) => isValidCardSerialFormat(k))
          .map(([cardSerial, faction]) => ({
            cardSerial,
            playerName: playerNames[cardSerial] || store.rosterNames[cardSerial] || `村民 ${cardSerial}`,
            faction,
            updatedAtMs: store.config.updatedAtMs,
          }));
        factionsList.sort((a, b) => a.cardSerial.localeCompare(b.cardSerial, undefined, { numeric: true }));
        callbacks.onFactions(factionsList);
      } else {
        callbacks.onFactions([]);
      }

      const subs = Object.values(store.submissions).filter(Boolean);
      subs.sort((a, b) => b.submittedAtMs - a.submittedAtMs);
      callbacks.onSubmissions(subs);

      const attempts = Object.values(store.attempts ?? {}).filter(Boolean);
      attempts.sort((a, b) => b.submittedAtMs - a.submittedAtMs);
      callbacks.onAttempts?.(attempts);

      callbacks.onExposures?.(store.exposures ?? {});
      callbacks.onPlayerNames?.(playerNames);
      callbacks.onRoster?.(parseSnitchRoster(store.rosterNames, store.config.playerCount));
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

  if (!includeFactions) {
    callbacks.onFactions([]);
  }

  return subscribeStaffRtdbNodes(
    [
      {
        path: `${SNITCH_SYSTEM_ROOT}/config`,
        onSnapshot: (snap) => {
          const val = snap.val() as { requiredCount?: unknown } | null;
          callbacks.onRawRequiredCount?.(
            typeof val?.requiredCount === 'number' ? val.requiredCount : null,
          );
          callbacks.onConfig(parseSnitchConfig(val));
        },
      },
      ...(includeFactions
        ? [
            {
              path: `${SNITCH_SYSTEM_ROOT}/gmFactions`,
              onSnapshot: (snap: import('firebase/database').DataSnapshot) => {
                const raw = snap.val();
                const list: GmFactionEntry[] = [];
                if (raw && typeof raw === 'object') {
                  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
                    if (v === null || v === undefined) continue;
                    // Skip legacy alias keys (e.g. `PV-01`) to avoid duplicate faction rows.
                    if (!isCanonicalCardSerialKey(k)) continue;
                    const serial = normalizeCardSerial(k);
                    if (!isValidCardSerialFormat(serial) || typeof v !== 'object' || Array.isArray(v)) continue;
                    const obj = v as Record<string, unknown>;
                    const faction = sanitizeGmStoredFaction(obj.faction);
                    if (!faction) continue;
                    const playerName =
                      typeof obj.playerName === 'string' && obj.playerName.trim()
                        ? obj.playerName.trim().slice(0, 32)
                        : `村民 ${serial}`;
                    const updatedAtMs =
                      typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
                        ? Math.floor(obj.updatedAtMs)
                        : 0;
                    list.push({ cardSerial: serial, playerName, faction, updatedAtMs });
                  }
                }
                list.sort((a, b) => a.cardSerial.localeCompare(b.cardSerial, undefined, { numeric: true }));
                callbacks.onFactions(list);
              },
            },
          ]
        : []),
      {
        path: `${SNITCH_SYSTEM_ROOT}/submissions`,
        onSnapshot: (snap) => {
          const raw = snap.val();
          const list: SnitchSubmissionRecord[] = [];
          if (raw && typeof raw === 'object') {
            for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
              if (v === null || v === undefined) continue;
              const parsed = parseSnitchSubmission(k, v);
              if (parsed) list.push(parsed);
            }
          }
          list.sort((a, b) => b.submittedAtMs - a.submittedAtMs);
          callbacks.onSubmissions(list);
        },
      },
      ...(callbacks.onAttempts
        ? [
            {
              path: `${SNITCH_SYSTEM_ROOT}/attempts`,
              onSnapshot: (snap: import('firebase/database').DataSnapshot) => {
                callbacks.onAttempts?.(parseAllSnitchAttempts(snap.val()));
              },
            },
          ]
        : []),
      ...(callbacks.onExposures
        ? [
            {
              path: `${SNITCH_SYSTEM_ROOT}/exposures`,
              onSnapshot: (snap: import('firebase/database').DataSnapshot) => {
                callbacks.onExposures?.(parseAllSnitchExposures(snap.val()));
              },
            },
          ]
        : []),
      ...(callbacks.onPlayerNames
        ? [
            {
              path: 'players',
              onSnapshot: (snap: import('firebase/database').DataSnapshot) => {
                callbacks.onPlayerNames?.(parsePlayerNamesMap(snap.val()));
              },
            },
          ]
        : []),
      ...(callbacks.onRoster
        ? [
            {
              path: `${SNITCH_SYSTEM_ROOT}/roster`,
              onSnapshot: (snap: import('firebase/database').DataSnapshot) => {
                callbacks.onRoster?.(parseSnitchRoster(snap.val()));
              },
            },
          ]
        : []),
    ],
    callbacks.onError,
    { allowedRoles: includeFactions ? ['command'] : ['command', 'staff'] },
  );
}

/**
 * Least-privilege subscription for the Jailer (`獄卒`) console.
 * Reads ONLY `exposures`, `roster`, and `players` — NEVER accesses `gmFactions` or `attempts`.
 */
export function subscribeJailerOverview(callbacks: {
  onConfig?: (config: SnitchConfig) => void;
  onExposures: (exposures: Record<string, SnitchExposureRecord>) => void;
  onRoster: (roster: SnitchRosterEntry[]) => void;
  onPlayerNames: (names: Record<string, string>) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const store = readLocalSnitchStore();
      callbacks.onConfig?.(store.config);
      callbacks.onExposures(store.exposures ?? {});
      callbacks.onRoster(parseSnitchRoster(store.rosterNames, store.config.playerCount));
      callbacks.onPlayerNames(readLocalPlayerNamesMap());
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

  let latestPlayerCount: number | undefined;
  let latestRosterRaw: unknown = undefined;
  const emitRoster = () => {
    callbacks.onRoster(parseSnitchRoster(latestRosterRaw, latestPlayerCount));
  };

  return subscribeStaffRtdbNodes(
    [
      {
        path: `${SNITCH_SYSTEM_ROOT}/config`,
        onSnapshot: (snap) => {
          const parsed = parseSnitchConfig(snap.val());
          latestPlayerCount = parsed.playerCount;
          callbacks.onConfig?.(parsed);
          if (latestRosterRaw !== undefined) emitRoster();
        },
      },
      {
        path: `${SNITCH_SYSTEM_ROOT}/exposures`,
        onSnapshot: (snap) => {
          callbacks.onExposures(parseAllSnitchExposures(snap.val()));
        },
      },
      {
        path: `${SNITCH_SYSTEM_ROOT}/roster`,
        onSnapshot: (snap) => {
          latestRosterRaw = snap.val();
          emitRoster();
        },
      },
      {
        path: 'players',
        onSnapshot: (snap) => {
          callbacks.onPlayerNames(parsePlayerNamesMap(snap.val()));
        },
      },
    ],
    callbacks.onError,
    { allowedRoles: ['command', 'staff', 'jailer'] },
  );
}

/**
 * Releases a jailed player (`isJailed: false`, records `releasedAtMs` & `releasedBy`)
 * WITHOUT resetting `exposedCount`, `exposedBy`, or `jailCount`.
 * Allowed for Jailer (`jailer@polar-village.hk`) and Command GM (`gm@polar-village.hk`); frontline Staff (`staff@polar-village.hk`) cannot release.
 */
export async function releaseJailedPlayerInCloud(
  cardSerial: string,
  releasedBy: string,
  nowMs = Date.now(),
): Promise<{ ok: true; record: SnitchExposureRecord } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(serial)) {
    return { ok: false, error: '無效玩家編號' };
  }
  const actor = releasedBy.trim().slice(0, 32) || '獄卒';
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    const cur = store.exposures[serial];
    if (!cur) {
      return { ok: false, error: '找不到該玩家的監禁紀錄' };
    }
    const next: SnitchExposureRecord = {
      ...cur,
      isJailed: false,
      isExposedPunished: false,
      releasedAtMs: ts,
      releasedBy: actor,
      updatedAtMs: ts,
    };
    store.exposures[serial] = next;
    writeLocalSnitchStore(store);
    return { ok: true, record: next };
  }

  try {
    const auth = await ensureJailerOrCommandAuthReady();
    if (!auth.ok) {
      return { ok: false, error: '僅限獄卒（jailer@polar-village.hk）或總控（gm@polar-village.hk）帳號可解除坐監，一般關主無權釋放' };
    }
    const [db, { ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const expRef = ref(db, `${SNITCH_SYSTEM_ROOT}/exposures/${serial}`);
    let missing = false;
    const tx = await runTransactionWithLiveSeed(expRef, (currentRaw) => {
      const current = parseSnitchExposure(serial, currentRaw);
      if (!current) {
        missing = true;
        return undefined;
      }
      return {
        cardSerial: current.cardSerial,
        playerId: current.playerId,
        exposedCount: current.exposedCount,
        isJailed: false,
        jailCount: current.jailCount,
        ...(current.jailedAtMs !== undefined ? { jailedAtMs: current.jailedAtMs } : {}),
        ...(current.jailedBy ? { jailedBy: current.jailedBy } : {}),
        ...(current.jailTimerStartedAtMs !== undefined
          ? { jailTimerStartedAtMs: current.jailTimerStartedAtMs }
          : {}),
        ...(current.jailEndAtMs !== undefined ? { jailEndAtMs: current.jailEndAtMs } : {}),
        ...(current.jailManualEndAtMs !== undefined
          ? { jailManualEndAtMs: current.jailManualEndAtMs }
          : {}),
        ...(current.bailPaidCoins !== undefined ? { bailPaidCoins: current.bailPaidCoins } : {}),
        ...(current.jailPenaltyMinutes !== undefined ? { jailPenaltyMinutes: current.jailPenaltyMinutes } : {}),
        releasedAtMs: ts,
        releasedBy: actor,
        isExposedPunished: false,
        ...(Object.keys(current.exposedBy).length > 0 ? { exposedBy: current.exposedBy } : {}),
        ...(current.lastBy ? { lastBy: current.lastBy } : {}),
        updatedAtMs: ts,
      };
    });
    if (!tx.committed) {
      return { ok: false, error: missing ? '找不到該玩家的監禁紀錄' : '未能更新釋放狀態，請確認權限' };
    }
    const parsed = parseSnitchExposure(serial, tx.snapshot.val());
    if (!parsed) {
      return { ok: false, error: '讀取釋放後狀態失敗' };
    }
    return { ok: true, record: parsed };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

/**
 * Forces a player directly into jail (`isJailed: true`, records `jailedAtMs` & `jailedBy`,
 * increments `jailCount`, resets `jailPenaltyMinutes: 0`, and wipes stale prior-round timer/bail fields)
 * WITHOUT modifying `exposedCount` or `exposedBy`.
 * - Daytime (`day` / `final1` / `final2`): starts an immediate 10-minute manual-release-only countdown
 *   (`jailTimerStartedAtMs` + `jailManualEndAtMs`, omitting `jailEndAtMs` so RTDB & UI remain locked past `00:00`).
 * - Non-daytime (`dusk` / `night` / `twist`): enters Stage 1 two-stage pending lock (no countdown until Jailer/GM starts).
 * Accessible to ALL management accounts (`gm`, `staff`, `jailer`).
 */
export async function forceJailPlayerInCloud(
  cardSerial: string,
  jailedBy: string,
  nowMs = Date.now(),
  options?: { isDaytime?: boolean },
): Promise<{ ok: true; record: SnitchExposureRecord } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(serial)) {
    return { ok: false, error: '無效玩家編號' };
  }
  const actor = jailedBy.trim().slice(0, 32) || '管理人員強制收押';
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));
  const isDaytime = await resolveCurrentPhaseIsDaytimeInCloud(ts, options?.isDaytime);
  const manualEndMs = isDaytime ? ts + JAIL_BASE_MINUTES * 60 * 1000 : undefined;

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    const cur = store.exposures[serial];
    if (cur && isJailRecordActive(cur, ts)) {
      return { ok: false, error: '該玩家目前已經在坐監中' };
    }
    const next: SnitchExposureRecord = {
      cardSerial: serial,
      playerId: toPlayerProfileKey(serial),
      exposedCount: cur?.exposedCount ?? 0,
      isJailed: true,
      jailCount: (cur?.jailCount ?? 0) + 1,
      jailedAtMs: ts,
      jailedBy: actor,
      ...(isDaytime ? { jailTimerStartedAtMs: ts } : {}),
      ...(manualEndMs !== undefined ? { jailManualEndAtMs: manualEndMs } : {}),
      jailPenaltyMinutes: 0,
      ...(cur?.releasedAtMs !== undefined ? { releasedAtMs: cur.releasedAtMs } : {}),
      ...(cur?.releasedBy ? { releasedBy: cur.releasedBy } : {}),
      isExposedPunished: true,
      exposedBy: cur?.exposedBy ? { ...cur.exposedBy } : {},
      ...(cur?.lastBy ? { lastBy: cur.lastBy } : {}),
      updatedAtMs: ts,
    };
    store.exposures[serial] = next;
    writeLocalSnitchStore(store);
    return { ok: true, record: next };
  }

  try {
    const auth = await ensureAnyManagementAuthReady();
    if (!auth.ok) {
      return { ok: false, error: '請先登入總控、關主或獄卒雲端帳號後再強制坐監' };
    }
    const [db, { ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const expRef = ref(db, `${SNITCH_SYSTEM_ROOT}/exposures/${serial}`);
    let alreadyJailed = false;
    const tx = await runTransactionWithLiveSeed(expRef, (currentRaw) => {
      const current = parseSnitchExposure(serial, currentRaw);
      if (current && isJailRecordActive(current, ts)) {
        alreadyJailed = true;
        return undefined;
      }
      return {
        cardSerial: serial,
        playerId: toPlayerProfileKey(serial),
        exposedCount: current?.exposedCount ?? 0,
        isJailed: true,
        jailCount: (current?.jailCount ?? 0) + 1,
        jailedAtMs: ts,
        jailedBy: actor,
        ...(isDaytime ? { jailTimerStartedAtMs: ts } : {}),
        ...(manualEndMs !== undefined ? { jailManualEndAtMs: manualEndMs } : {}),
        jailPenaltyMinutes: 0,
        ...(current?.releasedAtMs !== undefined ? { releasedAtMs: current.releasedAtMs } : {}),
        ...(current?.releasedBy ? { releasedBy: current.releasedBy } : {}),
        isExposedPunished: true,
        ...(current && Object.keys(current.exposedBy).length > 0
          ? { exposedBy: current.exposedBy }
          : {}),
        ...(current?.lastBy ? { lastBy: current.lastBy } : {}),
        updatedAtMs: ts,
      };
    });
    if (!tx.committed) {
      return {
        ok: false,
        error: alreadyJailed ? '該玩家目前已經在坐監中' : '未能執行強制收押，請確認權限或安全規則',
      };
    }
    const parsed = parseSnitchExposure(serial, tx.snapshot.val());
    if (!parsed) {
      return { ok: false, error: '讀取收押後狀態失敗' };
    }
    return { ok: true, record: parsed };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export type JailTimeUpdateAction =
  | { type: 'startTimer' }
  | { type: 'setBail'; paidCoins: number }
  | { type: 'addMinutes'; deltaMinutes: number };

function computeUpdatedJailRecord(
  current: SnitchExposureRecord,
  action: JailTimeUpdateAction,
  ts: number,
): SnitchExposureRecord {
  const baseJailedAtMs = current.jailedAtMs ?? ts;
  const currentAutoEndMs = getJailEndAtMs(current);
  const currentManualEndMs = isJailManualReleaseOnly(current)
    ? getJailDisplayEndAtMs(current)
    : undefined;
  let nextBailPaid = current.bailPaidCoins;
  let nextPenaltyMinutes = Math.max(0, current.jailPenaltyMinutes ?? 0);
  let nextTimerStartedAtMs = current.jailTimerStartedAtMs;
  let nextEndMs = currentAutoEndMs;
  let nextManualEndMs = currentManualEndMs;

  if (action.type === 'startTimer') {
    const totalMinutes = JAIL_BASE_MINUTES + nextPenaltyMinutes;
    nextTimerStartedAtMs = ts;
    nextEndMs = ts + totalMinutes * 60 * 1000;
    nextManualEndMs = undefined;
  } else if (action.type === 'setBail') {
    const safePaid = Math.max(
      0,
      Math.min(JAIL_BAIL_REQUIRED_COINS, Math.floor(Number.isFinite(action.paidCoins) ? action.paidCoins : 0)),
    );
    const calc = computeJailSentenceMinutes(safePaid);
    nextBailPaid = calc.paidCoins;
    nextPenaltyMinutes = calc.bailPenaltyMinutes;
    if (currentAutoEndMs !== undefined) {
      const timerStartMs =
        current.jailTimerStartedAtMs ??
        Math.max(
          1,
          currentAutoEndMs - (JAIL_BASE_MINUTES + Math.max(0, current.jailPenaltyMinutes ?? 0)) * 60 * 1000,
        );
      nextTimerStartedAtMs = timerStartMs;
      nextEndMs = timerStartMs + calc.totalMinutes * 60 * 1000;
      nextManualEndMs = undefined;
    } else if (currentManualEndMs !== undefined) {
      const timerStartMs =
        current.jailTimerStartedAtMs ??
        Math.max(
          1,
          currentManualEndMs - (JAIL_BASE_MINUTES + Math.max(0, current.jailPenaltyMinutes ?? 0)) * 60 * 1000,
        );
      nextTimerStartedAtMs = timerStartMs;
      nextEndMs = undefined;
      nextManualEndMs = timerStartMs + calc.totalMinutes * 60 * 1000;
    } else {
      nextTimerStartedAtMs = undefined;
      nextEndMs = undefined;
      nextManualEndMs = undefined;
    }
  } else {
    const delta = Math.trunc(Number.isFinite(action.deltaMinutes) ? action.deltaMinutes : 0);
    if (currentAutoEndMs !== undefined) {
      const timerStartMs =
        current.jailTimerStartedAtMs ??
        Math.max(
          1,
          currentAutoEndMs - (JAIL_BASE_MINUTES + Math.max(0, current.jailPenaltyMinutes ?? 0)) * 60 * 1000,
        );
      const baseEndMs = timerStartMs + JAIL_BASE_MINUTES * 60 * 1000;
      const minEndMs = timerStartMs + 60 * 1000;
      const maxEndMs = timerStartMs + 180 * 60 * 1000;
      nextTimerStartedAtMs = timerStartMs;
      nextEndMs = Math.max(minEndMs, Math.min(maxEndMs, currentAutoEndMs + delta * 60 * 1000));
      nextManualEndMs = undefined;
      nextPenaltyMinutes = Math.max(0, Math.round((nextEndMs - baseEndMs) / 60_000));
    } else if (currentManualEndMs !== undefined) {
      const timerStartMs =
        current.jailTimerStartedAtMs ??
        Math.max(
          1,
          currentManualEndMs - (JAIL_BASE_MINUTES + Math.max(0, current.jailPenaltyMinutes ?? 0)) * 60 * 1000,
        );
      const baseEndMs = timerStartMs + JAIL_BASE_MINUTES * 60 * 1000;
      const minEndMs = timerStartMs + 60 * 1000;
      const maxEndMs = timerStartMs + 180 * 60 * 1000;
      nextTimerStartedAtMs = timerStartMs;
      nextEndMs = undefined;
      nextManualEndMs = Math.max(minEndMs, Math.min(maxEndMs, currentManualEndMs + delta * 60 * 1000));
      nextPenaltyMinutes = Math.max(0, Math.round((nextManualEndMs - baseEndMs) / 60_000));
    } else {
      nextPenaltyMinutes = Math.max(0, Math.min(170, nextPenaltyMinutes + delta));
      nextTimerStartedAtMs = undefined;
      nextEndMs = undefined;
      nextManualEndMs = undefined;
    }
  }

  return {
    cardSerial: current.cardSerial,
    playerId: current.playerId,
    exposedCount: current.exposedCount,
    isJailed: true,
    jailCount: current.jailCount,
    jailedAtMs: baseJailedAtMs,
    ...(current.jailedBy ? { jailedBy: current.jailedBy } : {}),
    ...(nextTimerStartedAtMs !== undefined ? { jailTimerStartedAtMs: nextTimerStartedAtMs } : {}),
    ...(nextEndMs !== undefined ? { jailEndAtMs: nextEndMs } : {}),
    ...(nextManualEndMs !== undefined ? { jailManualEndAtMs: nextManualEndMs } : {}),
    ...(nextBailPaid !== undefined ? { bailPaidCoins: nextBailPaid } : {}),
    jailPenaltyMinutes: nextPenaltyMinutes,
    ...(current.releasedAtMs !== undefined ? { releasedAtMs: current.releasedAtMs } : {}),
    ...(current.releasedBy ? { releasedBy: current.releasedBy } : {}),
    isExposedPunished: true,
    exposedBy: current.exposedBy ? { ...current.exposedBy } : {},
    ...(current.lastBy ? { lastBy: current.lastBy } : {}),
    updatedAtMs: ts,
  };
}

/**
 * Starts a jailed player's countdown timer (`startTimer`, Jailer/Command GM only),
 * updates their $5 gingerbread coin bail settlement (`setBail`, each missing $1 adds +1 minute),
 * or manually adds/subtracts minutes (`addMinutes`).
 * Does NOT release the player.
 */
export async function updateJailBailOrExtendInCloud(
  cardSerial: string,
  action: JailTimeUpdateAction,
  nowMs = Date.now(),
): Promise<{ ok: true; record: SnitchExposureRecord } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(serial)) {
    return { ok: false, error: '無效玩家編號' };
  }
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    const cur = store.exposures[serial];
    if (!cur || !isJailRecordActive(cur, ts)) {
      return { ok: false, error: '該玩家目前未在坐監中' };
    }
    if (action.type === 'startTimer' && getJailDisplayEndAtMs(cur) !== undefined) {
      return { ok: false, error: '該玩家的坐監倒數已經啟動' };
    }
    const next = computeUpdatedJailRecord(cur, action, ts);
    store.exposures[serial] = next;
    writeLocalSnitchStore(store);
    return { ok: true, record: next };
  }

  try {
    if (action.type === 'startTimer') {
      const auth = await ensureJailerOrCommandAuthReady();
      if (!auth.ok) {
        return {
          ok: false,
          error: '僅限獄卒（jailer@polar-village.hk）或總控（gm@polar-village.hk）帳號可啟動坐監倒數',
        };
      }
    } else {
      const auth = await ensureAnyManagementAuthReady();
      if (!auth.ok) {
        return { ok: false, error: '請先登入總控、關主或獄卒雲端帳號後再調整刑期' };
      }
    }
    const [db, { ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const expRef = ref(db, `${SNITCH_SYSTEM_ROOT}/exposures/${serial}`);
    let notJailed = false;
    let alreadyStarted = false;
    const tx = await runTransactionWithLiveSeed(expRef, (currentRaw) => {
      const current = parseSnitchExposure(serial, currentRaw);
      if (!current || !isJailRecordActive(current, ts)) {
        notJailed = true;
        return undefined;
      }
      if (action.type === 'startTimer' && getJailDisplayEndAtMs(current) !== undefined) {
        alreadyStarted = true;
        return undefined;
      }
      const next = computeUpdatedJailRecord(current, action, ts);
      return {
        cardSerial: next.cardSerial,
        playerId: next.playerId,
        exposedCount: next.exposedCount,
        isJailed: true,
        jailCount: next.jailCount,
        ...(next.jailedAtMs !== undefined ? { jailedAtMs: next.jailedAtMs } : {}),
        ...(next.jailedBy ? { jailedBy: next.jailedBy } : {}),
        ...(next.jailTimerStartedAtMs !== undefined
          ? { jailTimerStartedAtMs: next.jailTimerStartedAtMs }
          : {}),
        ...(next.jailEndAtMs !== undefined ? { jailEndAtMs: next.jailEndAtMs } : {}),
        ...(next.jailManualEndAtMs !== undefined
          ? { jailManualEndAtMs: next.jailManualEndAtMs }
          : {}),
        ...(next.bailPaidCoins !== undefined ? { bailPaidCoins: next.bailPaidCoins } : {}),
        jailPenaltyMinutes: next.jailPenaltyMinutes ?? 0,
        ...(next.releasedAtMs !== undefined ? { releasedAtMs: next.releasedAtMs } : {}),
        ...(next.releasedBy ? { releasedBy: next.releasedBy } : {}),
        isExposedPunished: true,
        ...(Object.keys(next.exposedBy).length > 0 ? { exposedBy: next.exposedBy } : {}),
        ...(next.lastBy ? { lastBy: next.lastBy } : {}),
        updatedAtMs: ts,
      };
    });
    if (!tx.committed) {
      return {
        ok: false,
        error: alreadyStarted
          ? '該玩家的坐監倒數已經啟動'
          : notJailed
          ? '該玩家目前未在坐監中'
          : '未能更新坐監計時，請確認權限或網路連線',
      };
    }
    const parsed = parseSnitchExposure(serial, tx.snapshot.val());
    if (!parsed) {
      return { ok: false, error: '讀取更新後坐監狀態失敗' };
    }
    return { ok: true, record: parsed };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

/**
 * Batch-starts countdown timers for every actively jailed player currently in Stage 1 (no auto or manual countdown running).
 * Strictly restricted to Jailer (`jailer@polar-village.hk`) and Command GM (`gm@polar-village.hk`).
 */
export async function startAllPendingJailTimersInCloud(
  nowMs = Date.now(),
): Promise<{ ok: true; startedCount: number; startedSerials: string[] } | { ok: false; error: string }> {
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    const pending = Object.values(store.exposures)
      .filter((rec) => isJailTimerPendingStart(rec))
      .sort((a, b) => Number(a.cardSerial) - Number(b.cardSerial));
    const startedSerials: string[] = [];
    for (const rec of pending) {
      store.exposures[rec.cardSerial] = computeUpdatedJailRecord(rec, { type: 'startTimer' }, ts);
      startedSerials.push(rec.cardSerial);
    }
    if (startedSerials.length > 0) {
      writeLocalSnitchStore(store);
    }
    return { ok: true, startedCount: startedSerials.length, startedSerials };
  }

  try {
    const auth = await ensureJailerOrCommandAuthReady();
    if (!auth.ok) {
      return {
        ok: false,
        error: '僅限獄卒（jailer@polar-village.hk）或總控（gm@polar-village.hk）帳號可批次啟動坐監倒數',
      };
    }
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const snap = await get(ref(db, `${SNITCH_SYSTEM_ROOT}/exposures`));
    const all = parseAllSnitchExposures(snap.val());
    const pending = Object.values(all)
      .filter((rec) => isJailTimerPendingStart(rec))
      .sort((a, b) => Number(a.cardSerial) - Number(b.cardSerial));
    if (pending.length === 0) {
      return { ok: true, startedCount: 0, startedSerials: [] };
    }
    const results = await Promise.all(
      pending.map((rec) =>
        updateJailBailOrExtendInCloud(rec.cardSerial, { type: 'startTimer' }, ts).then((res) => ({
          serial: rec.cardSerial,
          res,
        })),
      ),
    );
    const startedSerials: string[] = [];
    let firstHardError = '';
    for (const item of results) {
      if (item.res.ok) {
        startedSerials.push(item.serial);
      } else if (item.res.error !== '該玩家的坐監倒數已經啟動' && !firstHardError) {
        firstHardError = item.res.error;
      }
    }
    if (startedSerials.length === 0 && firstHardError) {
      return { ok: false, error: firstHardError };
    }
    return { ok: true, startedCount: startedSerials.length, startedSerials };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function updateSnitchRequiredCountInCloud(
  _requiredCount: number = DEFAULT_SNITCH_TARGET_COUNT,
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const count = DEFAULT_SNITCH_TARGET_COUNT;
  const ts = Math.max(1, Math.floor(nowMs));

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    store.config = {
      ...store.config,
      requiredCount: count,
      playerCount: clampPlayerCount(store.config.playerCount),
      updatedAtMs: ts,
    };
    writeLocalSnitchStore(store);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再設定陣營指認人數上限' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, `${SNITCH_SYSTEM_ROOT}/config`), {
      requiredCount: count,
      updatedAtMs: ts,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function randomizeAndSyncFactionsToCloud(params?: {
  playerCount?: number;
  existingNames?: Record<string, string>;
  nowMs?: number;
  rng?: () => number;
}): Promise<
  | { ok: true; count: number; blueCount: number; redCount: number; entries: GmFactionEntry[] }
  | { ok: false; error: string }
> {
  const { totalPlayers, blueCount, redCount } = computeDynamicFactionCounts(
    params?.playerCount ?? OFFICIAL_PLAYER_COUNT,
  );
  const ts = Math.max(
    1,
    Math.floor(Number.isFinite(params?.nowMs) ? (params?.nowMs as number) : Date.now()),
  );
  const entries = buildRandomizedFactionMap({
    playerCount: totalPlayers,
    existingNames: params?.existingNames,
    nowMs: ts,
    rng: params?.rng,
  });

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    const nextFactions: Record<string, GmStoredFaction> = {};
    for (const e of entries) {
      nextFactions[e.cardSerial] = e.faction;
      store.rosterNames[e.cardSerial] = e.playerName;
    }
    for (let n = totalPlayers + 1; n <= MAX_PLAYER_COUNT; n += 1) {
      delete store.rosterNames[String(n)];
    }
    store.factions = nextFactions;
    store.config = {
      requiredCount: DEFAULT_SNITCH_TARGET_COUNT,
      playerCount: totalPlayers,
      randomizedAtMs: ts,
      updatedAtMs: ts,
    };
    writeLocalSnitchStore(store);
    return { ok: true, count: entries.length, blueCount, redCount, entries };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再隨機派發陣營名單' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const patch: Record<string, unknown> = {
      config: {
        requiredCount: DEFAULT_SNITCH_TARGET_COUNT,
        playerCount: totalPlayers,
        randomizedAtMs: ts,
        updatedAtMs: ts,
      },
    };
    for (const e of entries) {
      patch[`gmFactions/${e.cardSerial}`] = {
        cardSerial: e.cardSerial,
        playerName: e.playerName,
        faction: e.faction,
        updatedAtMs: ts,
      };
      patch[`roster/${e.cardSerial}`] = {
        cardSerial: e.cardSerial,
        playerName: e.playerName,
      };
    }
    for (let n = totalPlayers + 1; n <= MAX_PLAYER_COUNT; n += 1) {
      const k = String(n);
      patch[`gmFactions/${k}`] = null;
      patch[`roster/${k}`] = null;
    }
    await update(ref(db, SNITCH_SYSTEM_ROOT), patch);
    return { ok: true, count: entries.length, blueCount, redCount, entries };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function updatePlayerCountPreservingFactionsInCloud(params: {
  playerCount: number;
  existingFactions?: GmFactionEntry[];
  existingNames?: Record<string, string>;
  nowMs?: number;
  rng?: () => number;
}): Promise<
  | {
      ok: true;
      playerCount: number;
      blueCount: number;
      redCount: number;
      addedCount: number;
      removedCount: number;
    }
  | { ok: false; error: string }
> {
  const { totalPlayers, blueCount, redCount } = computeDynamicFactionCounts(params.playerCount);
  const ts = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );
  const rng = params.rng ?? cryptoRandomFloat;
  const existingNames = params.existingNames ?? {};

  const computeMerged = (
    currentMap: Record<string, GmStoredFaction>,
    currentNames: Record<string, string>,
  ) => {
    const kept: Record<string, GmStoredFaction> = {};
    let keptBlue = 0;
    let keptRed = 0;
    let removedCount = 0;

    for (const [serial, fac] of Object.entries(currentMap)) {
      const num = Number(serial);
      if (Number.isInteger(num) && num >= 1 && num <= totalPlayers) {
        kept[serial] = fac;
        if (fac === 'blue') keptBlue += 1;
        else if (fac === 'red') keptRed += 1;
      } else {
        removedCount += 1;
      }
    }

    const missingSerials: string[] = [];
    for (let n = 1; n <= totalPlayers; n += 1) {
      const serial = String(n);
      if (!kept[serial]) missingSerials.push(serial);
    }

    const blueNeed = Math.max(0, blueCount - keptBlue);
    const redNeed = Math.max(0, redCount - keptRed);
    const fillPool: SnitchFaction[] = [];
    for (let i = 0; i < Math.min(blueNeed, missingSerials.length); i += 1) {
      fillPool.push('blue');
    }
    for (let i = 0; i < Math.min(redNeed, missingSerials.length - fillPool.length); i += 1) {
      fillPool.push('red');
    }
    while (fillPool.length < missingSerials.length) {
      fillPool.push(keptBlue + fillPool.filter((f) => f === 'blue').length < blueCount ? 'blue' : 'red');
    }
    for (let i = fillPool.length - 1; i > 0; i -= 1) {
      const raw = rng();
      const r = Number.isFinite(raw) ? Math.min(0.999999999, Math.max(0, raw)) : 0;
      const j = Math.floor(r * (i + 1));
      const tmp = fillPool[i];
      fillPool[i] = fillPool[j];
      fillPool[j] = tmp;
    }

    const addedEntries: GmFactionEntry[] = missingSerials.map((cardSerial, idx) => ({
      cardSerial,
      playerName: currentNames[cardSerial]?.trim() || `村民 ${cardSerial}`,
      faction: fillPool[idx],
      updatedAtMs: ts,
    }));

    let finalBlue = keptBlue;
    let finalRed = keptRed;
    for (const e of addedEntries) {
      if (e.faction === 'blue') finalBlue += 1;
      else if (e.faction === 'red') finalRed += 1;
    }
    return { kept, addedEntries, removedCount, finalBlue, finalRed };
  };

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    const mergedNames = { ...store.rosterNames, ...existingNames };
    const { kept, addedEntries, removedCount, finalBlue, finalRed } = computeMerged(
      store.factions,
      mergedNames,
    );
    const nextFactions: Record<string, GmStoredFaction> = { ...kept };
    for (const e of addedEntries) {
      nextFactions[e.cardSerial] = e.faction;
      store.rosterNames[e.cardSerial] = e.playerName;
    }
    for (let n = totalPlayers + 1; n <= MAX_PLAYER_COUNT; n += 1) {
      delete store.rosterNames[String(n)];
    }
    store.factions = nextFactions;
    store.config = {
      ...store.config,
      requiredCount: DEFAULT_SNITCH_TARGET_COUNT,
      playerCount: totalPlayers,
      updatedAtMs: ts,
    };
    writeLocalSnitchStore(store);
    return {
      ok: true,
      playerCount: totalPlayers,
      blueCount: finalBlue,
      redCount: finalRed,
      addedCount: addedEntries.length,
      removedCount,
    };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再調整人數設定' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const currentMap: Record<string, GmStoredFaction> = {};
    const mergedNames: Record<string, string> = { ...existingNames };
    for (const e of params.existingFactions ?? []) {
      currentMap[e.cardSerial] = e.faction;
      if (!mergedNames[e.cardSerial]?.trim() && e.playerName.trim()) {
        mergedNames[e.cardSerial] = e.playerName.trim();
      }
    }

    const { addedEntries, removedCount, finalBlue, finalRed } = computeMerged(
      currentMap,
      mergedNames,
    );
    const patch: Record<string, unknown> = {
      'config/requiredCount': DEFAULT_SNITCH_TARGET_COUNT,
      'config/playerCount': totalPlayers,
      'config/updatedAtMs': ts,
    };
    for (const e of addedEntries) {
      patch[`gmFactions/${e.cardSerial}`] = {
        cardSerial: e.cardSerial,
        playerName: e.playerName,
        faction: e.faction,
        updatedAtMs: ts,
      };
      patch[`roster/${e.cardSerial}`] = {
        cardSerial: e.cardSerial,
        playerName: e.playerName,
      };
    }
    for (let n = totalPlayers + 1; n <= MAX_PLAYER_COUNT; n += 1) {
      const k = String(n);
      patch[`gmFactions/${k}`] = null;
      patch[`roster/${k}`] = null;
    }
    await update(ref(db, SNITCH_SYSTEM_ROOT), patch);
    return {
      ok: true,
      playerCount: totalPlayers,
      blueCount: finalBlue,
      redCount: finalRed,
      addedCount: addedEntries.length,
      removedCount,
    };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function syncOfficialFactionsToCloud(
  existingNames: Record<string, string> = {},
  nowMs = Date.now(),
  playerCount = OFFICIAL_PLAYER_COUNT,
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const res = await randomizeAndSyncFactionsToCloud({
    playerCount,
    existingNames,
    nowMs,
  });
  if (!res.ok) return res;
  return { ok: true, count: res.count };
}

export async function savePlayerFactionInCloud(
  cardSerial: string,
  playerName: string,
  faction: GmStoredFaction,
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(serial)) return { ok: false, error: '無效村民證編號' };
  const cleanName = playerName.trim().slice(0, 32) || `村民 ${serial}`;
  const ts = Math.max(1, Math.floor(nowMs));

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    store.factions[serial] = faction;
    store.rosterNames[serial] = cleanName;
    writeLocalSnitchStore(store);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再更新玩家陣營' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, SNITCH_SYSTEM_ROOT), {
      [`gmFactions/${serial}`]: {
        cardSerial: serial,
        playerName: cleanName,
        faction,
        updatedAtMs: ts,
      },
      [`roster/${serial}`]: {
        cardSerial: serial,
        playerName: cleanName,
      },
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function resetPlayerSnitchInCloud(
  cardSerial: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(serial)) return { ok: false, error: '無效村民證編號' };

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    delete store.attempts[serial];
    delete store.submissions[serial];
    writeLocalSnitchStore(store);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再重設玩家陣營指認狀態' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, SNITCH_SYSTEM_ROOT), {
      [`attempts/${serial}`]: null,
      [`submissions/${serial}`]: null,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export function buildResetGmFactionsPatch(
  rawFactions: unknown,
  nowMs = Date.now(),
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (!rawFactions || typeof rawFactions !== 'object') return patch;
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));
  for (const [k, v] of Object.entries(rawFactions as Record<string, unknown>)) {
    if (!isCanonicalCardSerialKey(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
    const serial = normalizeCardSerial(k);
    const faction = sanitizeGmStoredFaction((v as Record<string, unknown>).faction);
    if (isValidCardSerialFormat(serial) && faction) {
      patch[`gmFactions/${serial}`] = {
        cardSerial: serial,
        playerName: `村民 ${serial}`,
        faction,
        updatedAtMs: ts,
      };
    }
  }
  return patch;
}

export async function clearAllSnitchSubmissionsInCloud(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    store.attempts = {};
    store.submissions = {};
    store.exposures = {};
    store.rosterNames = {};
    writeLocalSnitchStore(store);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空全部陣營指認紀錄' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const patch: Record<string, unknown> = {
      attempts: null,
      submissions: null,
      exposures: null,
      roster: null,
    };
    const gmFactionsSnap = await get(ref(db, `${SNITCH_SYSTEM_ROOT}/gmFactions`));
    Object.assign(patch, buildResetGmFactionsPatch(gmFactionsSnap.val(), Date.now()));
    await update(ref(db, SNITCH_SYSTEM_ROOT), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function syncBoundNamesToSnitchRosterInCloud(
  namesByCard: Record<string, string>,
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const entries: Array<{ cardSerial: string; playerName: string }> = [];
  for (const [rawSerial, rawName] of Object.entries(namesByCard)) {
    if (!isCanonicalCardSerialKey(rawSerial)) continue;
    const cardSerial = normalizeCardSerial(rawSerial);
    const playerName = typeof rawName === 'string' ? rawName.trim().slice(0, 32) : '';
    if (!isValidCardSerialFormat(cardSerial) || !playerName) continue;
    entries.push({ cardSerial, playerName });
  }
  if (entries.length === 0) {
    return { ok: true, count: 0 };
  }

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    for (const entry of entries) {
      store.rosterNames[entry.cardSerial] = entry.playerName;
    }
    writeLocalSnitchStore(store);
    return { ok: true, count: entries.length };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控或關主雲端帳號後再同步名單' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const patch: Record<string, { cardSerial: string; playerName: string }> = {};
    for (const entry of entries) {
      patch[entry.cardSerial] = entry;
    }
    await update(ref(db, `${SNITCH_SYSTEM_ROOT}/roster`), patch);
    return { ok: true, count: entries.length };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
