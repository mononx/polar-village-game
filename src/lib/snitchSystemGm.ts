import { getOfficialVillagerSerialsByFaction } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureStaffAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  subscribeStaffRtdbNodes,
} from './liveSync';
import { getAllOfficialCardSerials } from './playerConfig';
import { isValidCardSerialFormat, normalizeCardSerial } from './playerIdentity';
import {
  LOCAL_SNITCH_EVENT,
  SNITCH_SYSTEM_ROOT,
  clampSnitchTargetCount,
  claimSnitchRewardInCloud,
  parseSnitchConfig,
  parseSnitchExposure,
  parseSnitchSubmission,
  readLocalSnitchStore,
  sanitizeSnitchFaction,
  writeLocalSnitchStore,
  type SnitchConfig,
  type SnitchExposureRecord,
  type SnitchFaction,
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
    const parsed = parseSnitchExposure(k, v);
    if (parsed) {
      map[parsed.cardSerial] = parsed;
    }
  }
  return map;
}

export function subscribeGmSnitchOverview(callbacks: {
  onConfig: (config: SnitchConfig) => void;
  onFactions: (entries: GmFactionEntry[]) => void;
  onSubmissions: (subs: SnitchSubmissionRecord[]) => void;
  onExposures?: (exposures: Record<string, SnitchExposureRecord>) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const store = readLocalSnitchStore();
      callbacks.onConfig(store.config);
      const factionsList: GmFactionEntry[] = Object.entries(store.factions)
        .filter(([k]) => isValidCardSerialFormat(k))
        .map(([cardSerial, faction]) => ({
          cardSerial,
          playerName: store.rosterNames[cardSerial] || `村民 ${cardSerial}`,
          faction,
          updatedAtMs: store.config.updatedAtMs,
        }));
      factionsList.sort((a, b) => a.cardSerial.localeCompare(b.cardSerial, undefined, { numeric: true }));
      callbacks.onFactions(factionsList);

      const subs = Object.values(store.submissions).filter(Boolean);
      subs.sort((a, b) => b.submittedAtMs - a.submittedAtMs);
      callbacks.onSubmissions(subs);
      callbacks.onExposures?.(store.exposures ?? {});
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
          callbacks.onConfig(parseSnitchConfig(snap.val()));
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
          list.sort((a, b) => {
            const priority = (s: SnitchSubmissionRecord['reportStatus']) =>
              s === 'won_unclaimed' ? 0 : s === 'won_claimed' ? 1 : 2;
            const diff = priority(a.reportStatus) - priority(b.reportStatus);
            if (diff !== 0) return diff;
            return b.submittedAtMs - a.submittedAtMs;
          });
          callbacks.onSubmissions(list);
        },
      },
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
    ],
    callbacks.onError,
  );
}

export async function updateSnitchRequiredCountInCloud(
  requiredCount: number,
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const count = clampSnitchTargetCount(requiredCount);
  const ts = Math.max(1, Math.floor(nowMs));

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    store.config = { requiredCount: count, updatedAtMs: ts };
    writeLocalSnitchStore(store);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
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
    if (!store.config.updatedAtMs) {
      store.config = { requiredCount: store.config.requiredCount || 5, updatedAtMs: ts };
    }
    writeLocalSnitchStore(store);
    return { ok: true, count: entries.length };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再同步官方陣營名單' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const cfgSnap = await get(ref(db, `${SNITCH_SYSTEM_ROOT}/config`)).catch(() => null);
    const existingCfg = parseSnitchConfig(cfgSnap?.val());

    const patch: Record<string, unknown> = {
      config: {
        requiredCount: existingCfg.requiredCount,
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
    const staffAuth = await ensureStaffAuthReady();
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

export async function gmRedeemSnitchRewardInCloud(
  cardSerial: string,
  actorTag: string,
  nowMs = Date.now(),
) {
  return claimSnitchRewardInCloud({ cardSerial, redeemedBy: actorTag, nowMs });
}

export async function resetPlayerSnitchInCloud(
  cardSerial: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(serial)) return { ok: false, error: '無效村民證編號' };

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    delete store.submissions[serial];
    writeLocalSnitchStore(store);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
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
    store.submissions = {};
    store.exposures = {};
    writeLocalSnitchStore(store);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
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
