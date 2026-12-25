import { getOfficialVillagerSerialsByFaction } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureAnyManagementAuthReady,
  ensureCommandAuthReady,
  ensureJailerOrCommandAuthReady,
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
  getJailEndAtMs,
  parseSnitchAttempt,
  parseSnitchConfig,
  parseSnitchExposure,
  parseSnitchRoster,
  parseSnitchSubmission,
  readLocalSnitchStore,
  sanitizeSnitchFaction,
  writeLocalSnitchStore,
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
  faction: SnitchFaction;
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
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const store = readLocalSnitchStore();
      const playerNames = readLocalPlayerNamesMap();
      callbacks.onRawRequiredCount?.(store.config.requiredCount);
      callbacks.onConfig(store.config);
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

      const subs = Object.values(store.submissions).filter(Boolean);
      subs.sort((a, b) => b.submittedAtMs - a.submittedAtMs);
      callbacks.onSubmissions(subs);

      const attempts = Object.values(store.attempts ?? {}).filter(Boolean);
      attempts.sort((a, b) => b.submittedAtMs - a.submittedAtMs);
      callbacks.onAttempts?.(attempts);

      callbacks.onExposures?.(store.exposures ?? {});
      callbacks.onPlayerNames?.(playerNames);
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
      {
        path: `${SNITCH_SYSTEM_ROOT}/gmFactions`,
        onSnapshot: (snap) => {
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
              const faction = sanitizeSnitchFaction(obj.faction);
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
    ],
    callbacks.onError,
    { allowedRoles: ['command'] },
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
        ...(current.jailEndAtMs !== undefined ? { jailEndAtMs: current.jailEndAtMs } : {}),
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
 * Forces a player directly into jail (`isJailed: true`, records `jailedAtMs` & `jailedBy`, increments `jailCount`,
 * sets base 10-minute `jailEndAtMs`) WITHOUT modifying `exposedCount` or `exposedBy`.
 * Accessible to ALL management accounts (`gm`, `staff`, `jailer`).
 */
export async function forceJailPlayerInCloud(
  cardSerial: string,
  jailedBy: string,
  nowMs = Date.now(),
): Promise<{ ok: true; record: SnitchExposureRecord } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(serial)) {
    return { ok: false, error: '無效玩家編號' };
  }
  const actor = jailedBy.trim().slice(0, 32) || '管理人員強制收押';
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));
  const baseEndMs = ts + JAIL_BASE_MINUTES * 60 * 1000;

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    const cur = store.exposures[serial];
    if (cur?.isJailed) {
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
      jailEndAtMs: baseEndMs,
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
      if (current?.isJailed) {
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
        jailEndAtMs: baseEndMs,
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
  | { type: 'setBail'; paidCoins: number }
  | { type: 'addMinutes'; deltaMinutes: number };

function computeUpdatedJailRecord(
  current: SnitchExposureRecord,
  action: JailTimeUpdateAction,
  ts: number,
): SnitchExposureRecord {
  const baseStartMs = current.jailedAtMs ?? ts;
  const baseEndMs = baseStartMs + JAIL_BASE_MINUTES * 60 * 1000;
  let nextEndMs = getJailEndAtMs(current) ?? baseEndMs;
  let nextBailPaid = current.bailPaidCoins;
  let nextPenaltyMinutes = current.jailPenaltyMinutes ?? 0;

  if (action.type === 'setBail') {
    const safePaid = Math.max(
      0,
      Math.min(JAIL_BAIL_REQUIRED_COINS, Math.floor(Number.isFinite(action.paidCoins) ? action.paidCoins : 0)),
    );
    const calc = computeJailSentenceMinutes(safePaid);
    nextBailPaid = calc.paidCoins;
    nextPenaltyMinutes = calc.bailPenaltyMinutes;
    nextEndMs = baseStartMs + calc.totalMinutes * 60 * 1000;
  } else {
    const delta = Math.trunc(Number.isFinite(action.deltaMinutes) ? action.deltaMinutes : 0);
    const minEndMs = baseStartMs + 60 * 1000;
    const maxEndMs = baseStartMs + 180 * 60 * 1000;
    nextEndMs = Math.max(minEndMs, Math.min(maxEndMs, nextEndMs + delta * 60 * 1000));
    nextPenaltyMinutes = Math.max(0, Math.round((nextEndMs - baseEndMs) / 60_000));
  }

  return {
    ...current,
    jailedAtMs: baseStartMs,
    jailEndAtMs: nextEndMs,
    ...(nextBailPaid !== undefined ? { bailPaidCoins: nextBailPaid } : {}),
    jailPenaltyMinutes: nextPenaltyMinutes,
    updatedAtMs: ts,
  };
}

/**
 * Updates a jailed player's $5 gingerbread coin bail settlement (each missing $1 adds +1 minute)
 * or manually adds/subtracts minutes on their active jail timer.
 * Accessible to ALL management accounts (`gm`, `staff`, `jailer`). Does NOT release the player.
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
    if (!cur || !cur.isJailed) {
      return { ok: false, error: '該玩家目前未在坐監中' };
    }
    const next = computeUpdatedJailRecord(cur, action, ts);
    store.exposures[serial] = next;
    writeLocalSnitchStore(store);
    return { ok: true, record: next };
  }

  try {
    const auth = await ensureAnyManagementAuthReady();
    if (!auth.ok) {
      return { ok: false, error: '請先登入總控、關主或獄卒雲端帳號後再調整刑期' };
    }
    const [db, { ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const expRef = ref(db, `${SNITCH_SYSTEM_ROOT}/exposures/${serial}`);
    let notJailed = false;
    const tx = await runTransactionWithLiveSeed(expRef, (currentRaw) => {
      const current = parseSnitchExposure(serial, currentRaw);
      if (!current || !current.isJailed) {
        notJailed = true;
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
        ...(next.jailEndAtMs !== undefined ? { jailEndAtMs: next.jailEndAtMs } : {}),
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
        error: notJailed ? '該玩家目前未在坐監中' : '未能更新坐監計時，請確認權限或網路連線',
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
    const nextFactions: Record<string, SnitchFaction> = {};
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
    currentMap: Record<string, SnitchFaction>,
    currentNames: Record<string, string>,
  ) => {
    const kept: Record<string, SnitchFaction> = {};
    let keptBlue = 0;
    let keptRed = 0;
    let removedCount = 0;

    for (const [serial, fac] of Object.entries(currentMap)) {
      const num = Number(serial);
      if (Number.isInteger(num) && num >= 1 && num <= totalPlayers) {
        kept[serial] = fac;
        if (fac === 'blue') keptBlue += 1;
        else keptRed += 1;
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
      else finalRed += 1;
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
    const nextFactions: Record<string, SnitchFaction> = { ...kept };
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

    const currentMap: Record<string, SnitchFaction> = {};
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
  faction: SnitchFaction,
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
    const faction = sanitizeSnitchFaction((v as Record<string, unknown>).faction);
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
