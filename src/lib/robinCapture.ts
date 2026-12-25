import { isValidOfficialCardSerial } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureCommandAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError,
  runTransactionWithLiveSeed,
  subscribeStaffRtdbNodes,
} from './liveSync';
import { isCanonicalCardSerialKey, toPlayerProfileKey } from './playerConfig';
import {
  LOCAL_PLAYERS_STORAGE_KEY,
  PLAYER_IDENTITY_EVENT,
  ensurePlayerAuthWithOwnerSync,
  isValidCardSerialFormat,
  loadPlayerIdentity,
  normalizeCardSerial,
} from './playerIdentity';
import {
  JAIL_BASE_MINUTES,
  LOCAL_SNITCH_EVENT,
  SNITCH_SYSTEM_ROOT,
  isJailRecordActive,
  parseSnitchExposure,
  readLocalSnitchStore,
  resolveCurrentPhaseIsDaytimeInCloud,
  subscribeSnitchConfig,
  writeLocalSnitchStore,
  type SnitchConfig,
  type SnitchExposureRecord,
} from './snitchSystem';

export const ROBIN_CARD_PATH = `${SNITCH_SYSTEM_ROOT}/robinCard`;
export const ROBIN_CAPTURE_ACTOR_LABEL = '隱藏捉人者收押';
export const LOCAL_ROBIN_CARD_KEY = 'polar_robin_card_local_v1';
export const LOCAL_ROBIN_EVENT = 'polar-robin-card-change';

function emitLocalRobinEvent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new Event(LOCAL_ROBIN_EVENT));
  } catch {
    // ignore
  }
}

export function readLocalRobinCard(): string | null {
  try {
    const raw = localStorage.getItem(LOCAL_ROBIN_CARD_KEY);
    if (!raw) return null;
    const norm = normalizeCardSerial(raw);
    return isValidCardSerialFormat(norm) ? norm : null;
  } catch {
    return null;
  }
}

export function writeLocalRobinCard(cardSerial: string | null): void {
  try {
    if (!cardSerial) {
      localStorage.removeItem(LOCAL_ROBIN_CARD_KEY);
    } else {
      const norm = normalizeCardSerial(cardSerial);
      if (isValidCardSerialFormat(norm)) {
        localStorage.setItem(LOCAL_ROBIN_CARD_KEY, norm);
      } else {
        localStorage.removeItem(LOCAL_ROBIN_CARD_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
  emitLocalRobinEvent();
}

function parsePlayerNamesMap(raw: unknown): Record<string, string> {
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

function parseExposuresMap(raw: unknown): Record<string, SnitchExposureRecord> {
  const map: Record<string, SnitchExposureRecord> = {};
  if (!raw || typeof raw !== 'object') return map;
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

export function subscribeGmRobinCard(callbacks: {
  onCard: (cardSerial: string | null) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => callbacks.onCard(readLocalRobinCard());
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_ROBIN_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_ROBIN_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  return subscribeStaffRtdbNodes(
    [
      {
        path: ROBIN_CARD_PATH,
        onSnapshot: (snap) => {
          const val = snap.val();
          if (typeof val === 'string' || typeof val === 'number') {
            const norm = normalizeCardSerial(String(val));
            callbacks.onCard(isValidCardSerialFormat(norm) ? norm : null);
          } else {
            callbacks.onCard(null);
          }
        },
      },
    ],
    callbacks.onError,
    { allowedRoles: ['command'] },
  );
}

export async function setGmRobinCardInCloud(
  cardSerial: string | null,
): Promise<{ ok: true; cardSerial: string | null } | { ok: false; error: string }> {
  const raw = cardSerial ? cardSerial.trim() : '';
  const norm = raw ? normalizeCardSerial(raw) : '';
  if (norm && (!isValidCardSerialFormat(norm) || !isValidOfficialCardSerial(norm))) {
    return { ok: false, error: '請選擇有效的玩家編號' };
  }
  const target = norm || null;

  if (!isLiveSyncConfigured()) {
    writeLocalRobinCard(target);
    return { ok: true, cardSerial: target };
  }

  try {
    const auth = await ensureCommandAuthReady();
    if (!auth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再指派紅毛羅賓權限' };
    }
    const [db, { ref, remove, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const targetRef = ref(db, ROBIN_CARD_PATH);
    if (!target) {
      await remove(targetRef);
    } else {
      await set(targetRef, target);
    }
    return { ok: true, cardSerial: target };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export function subscribeRobinCaptureSession(callbacks: {
  onAuthState: (state: 'checking' | 'authorized' | 'unauthorized') => void;
  onConfig: (cfg: SnitchConfig) => void;
  onPlayerNames: (names: Record<string, string>) => void;
  onExposures: (map: Record<string, SnitchExposureRecord>) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const store = readLocalSnitchStore();
      callbacks.onConfig(store.config);
      const assigned = readLocalRobinCard();
      const me = loadPlayerIdentity()?.cardSerial ?? '';
      if (assigned && me && assigned === me) {
        callbacks.onAuthState('authorized');
        callbacks.onPlayerNames(readLocalPlayerNamesMap());
        callbacks.onExposures(store.exposures ?? {});
      } else {
        callbacks.onAuthState('unauthorized');
        callbacks.onPlayerNames({});
        callbacks.onExposures({});
      }
    };
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_ROBIN_EVENT, emitLocal);
    window.addEventListener(LOCAL_SNITCH_EVENT, emitLocal);
    window.addEventListener(PLAYER_IDENTITY_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_ROBIN_EVENT, emitLocal);
      window.removeEventListener(LOCAL_SNITCH_EVENT, emitLocal);
      window.removeEventListener(PLAYER_IDENTITY_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  let disposed = false;
  const unsubs: Array<() => void> = [];

  const unsubCfg = subscribeSnitchConfig({
    onConfig: callbacks.onConfig,
  });
  unsubs.push(unsubCfg);

  callbacks.onAuthState('checking');

  void (async () => {
    const authRes = await ensurePlayerAuthWithOwnerSync();
    if (disposed) return;
    if (!authRes.ok) {
      callbacks.onAuthState('unauthorized');
      callbacks.onError?.(authRes.error);
      return;
    }

    const [db, { onValue, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    if (disposed) return;

    const unsubPlayers = onValue(
      ref(db, 'players'),
      (snap) => {
        if (disposed) return;
        callbacks.onAuthState('authorized');
        callbacks.onPlayerNames(parsePlayerNamesMap(snap.val()));
      },
      (err) => {
        if (disposed) return;
        if (isFirebasePermissionDeniedError(err)) {
          callbacks.onAuthState('unauthorized');
          callbacks.onPlayerNames({});
          callbacks.onExposures({});
          return;
        }
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      },
    );
    unsubs.push(unsubPlayers);

    const unsubExposures = onValue(
      ref(db, `${SNITCH_SYSTEM_ROOT}/exposures`),
      (snap) => {
        if (disposed) return;
        callbacks.onExposures(parseExposuresMap(snap.val()));
      },
      (err) => {
        if (disposed || isFirebasePermissionDeniedError(err)) return;
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      },
    );
    unsubs.push(unsubExposures);
  })().catch((err) => {
    if (!disposed) {
      callbacks.onAuthState('unauthorized');
      callbacks.onError?.(formatLiveSyncErrorZh(err));
    }
  });

  return () => {
    disposed = true;
    while (unsubs.length > 0) {
      const fn = unsubs.pop();
      try {
        fn?.();
      } catch {
        // ignore
      }
    }
  };
}

export async function robinCapturePlayerInCloud(
  targetCardSerial: string,
  nowMs = Date.now(),
  options?: { isDaytime?: boolean },
): Promise<{ ok: true; record: SnitchExposureRecord } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(targetCardSerial);
  if (!isValidCardSerialFormat(serial)) {
    return { ok: false, error: '無效玩家編號' };
  }
  const myCard = loadPlayerIdentity()?.cardSerial ?? '';
  if (myCard && myCard === serial) {
    return { ok: false, error: '不可對自己執行收押！' };
  }

  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));
  const isDaytime = await resolveCurrentPhaseIsDaytimeInCloud(ts, options?.isDaytime);
  const manualEndMs = isDaytime ? ts + JAIL_BASE_MINUTES * 60 * 1000 : undefined;

  if (!isLiveSyncConfigured()) {
    const assigned = readLocalRobinCard();
    if (!assigned || !myCard || assigned !== myCard) {
      return { ok: false, error: '尚未取得紅毛羅賓捉人權限' };
    }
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
      jailedBy: ROBIN_CAPTURE_ACTOR_LABEL,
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
    const authRes = await ensurePlayerAuthWithOwnerSync();
    if (!authRes.ok) {
      return { ok: false, error: authRes.error };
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
        jailedBy: ROBIN_CAPTURE_ACTOR_LABEL,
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
        error: alreadyJailed ? '該玩家目前已經在坐監中' : '未能執行收押，請確認總控是否已指派權限或已發佈最新安全規則',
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
