import { getOfficialVillagerSerialsByFaction } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureAnyManagementAuthReady,
  ensureCommandAuthReady,
  ensureJailerOnlyAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  runTransactionWithLiveSeed,
  subscribeStaffRtdbNodes,
} from './liveSync';
import { getAllOfficialCardSerials, isCanonicalCardSerialKey, toPlayerProfileKey } from './playerConfig';
import {
  LOCAL_PLAYERS_STORAGE_KEY,
  isValidCardSerialFormat,
  normalizeCardSerial,
} from './playerIdentity';
import {
  DEFAULT_SNITCH_TARGET_COUNT,
  LOCAL_SNITCH_EVENT,
  SNITCH_SYSTEM_ROOT,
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

export function buildOfficialDefaultFactionMap(
  existingNames: Record<string, string> = {},
  nowMs = Date.now(),
): GmFactionEntry[] {
  const redSet = new Set(getOfficialVillagerSerialsByFaction('red'));
  return getAllOfficialCardSerials().map((cardSerial) => ({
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
  onExposures: (exposures: Record<string, SnitchExposureRecord>) => void;
  onRoster: (roster: SnitchRosterEntry[]) => void;
  onPlayerNames: (names: Record<string, string>) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const store = readLocalSnitchStore();
      callbacks.onExposures(store.exposures ?? {});
      callbacks.onRoster(parseSnitchRoster(store.rosterNames));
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

  return subscribeStaffRtdbNodes(
    [
      {
        path: `${SNITCH_SYSTEM_ROOT}/exposures`,
        onSnapshot: (snap) => {
          callbacks.onExposures(parseAllSnitchExposures(snap.val()));
        },
      },
      {
        path: `${SNITCH_SYSTEM_ROOT}/roster`,
        onSnapshot: (snap) => {
          callbacks.onRoster(parseSnitchRoster(snap.val()));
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
 * STRICTLY restricted to Jailer (`jailer@polar-village.hk`) — Command GM and Staff cannot release.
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
    const auth = await ensureJailerOnlyAuthReady();
    if (!auth.ok) {
      return { ok: false, error: '僅限獄卒帳號（jailer@polar-village.hk）可解除坐監，總控與一般關主無權釋放' };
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
 * Forces a player directly into jail (`isJailed: true`, records `jailedAtMs` & `jailedBy`, increments `jailCount`)
 * WITHOUT modifying `exposedCount` or `exposedBy`. Works even for players with 0 exposures.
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

export async function updateSnitchRequiredCountInCloud(
  _requiredCount: number = DEFAULT_SNITCH_TARGET_COUNT,
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const count = DEFAULT_SNITCH_TARGET_COUNT;
  const ts = Math.max(1, Math.floor(nowMs));

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    store.config = { requiredCount: count, updatedAtMs: ts };
    writeLocalSnitchStore(store);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再設定篤灰人數上限' };
    }
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, `${SNITCH_SYSTEM_ROOT}/config`), {
      requiredCount: count,
      updatedAtMs: ts,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function syncOfficialFactionsToCloud(
  existingNames: Record<string, string> = {},
  nowMs = Date.now(),
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const ts = Math.max(1, Math.floor(nowMs));
  const entries = buildOfficialDefaultFactionMap(existingNames, ts);

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    for (const e of entries) {
      store.factions[e.cardSerial] = e.faction;
      store.rosterNames[e.cardSerial] = e.playerName;
    }
    store.config = {
      requiredCount: DEFAULT_SNITCH_TARGET_COUNT,
      updatedAtMs: ts,
    };
    writeLocalSnitchStore(store);
    return { ok: true, count: entries.length };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再同步官方陣營名單' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const patch: Record<string, unknown> = {
      config: {
        requiredCount: DEFAULT_SNITCH_TARGET_COUNT,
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
    await update(ref(db, SNITCH_SYSTEM_ROOT), patch);
    return { ok: true, count: entries.length };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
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
      return { ok: false, error: '請先登入總控雲端帳號後再重設玩家篤灰狀態' };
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

export async function clearAllSnitchSubmissionsInCloud(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    store.attempts = {};
    store.submissions = {};
    store.exposures = {};
    writeLocalSnitchStore(store);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空全部篤灰紀錄' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, SNITCH_SYSTEM_ROOT), {
      attempts: null,
      submissions: null,
      exposures: null,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
