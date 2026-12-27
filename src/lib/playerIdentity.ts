import { isValidOfficialCardSerial } from '../data/cards';
import { TWIST_ACK_STORAGE_KEY } from '../data/twistRevealCopy';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureStaffAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseAuthLazy,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError,
  signOutStaffCloud,
  waitForStaffSignOutIdle,
  withTimeout,
} from './liveSync';
import {
  CARD_SERIAL_RE,
  OFFICIAL_CARD_RANGE_LABEL,
  toPlayerProfileKey,
} from './playerConfig';

export const PLAYER_IDENTITY_STORAGE_KEY = 'polar_player_clue_identity_v1';
export const PLAYER_BINDINGS_ROOT = 'playerBindings';
export const PLAYERS_ROOT = 'players';
export const LOCAL_PLAYERS_STORAGE_KEY = 'polar_players_local_v1';
export const PLAYER_BIND_CLIENT_REV = 2;

export const NAME_MISMATCH_ERROR_MSG = '此編號已被其他名字綁定，請檢查輸入是否正確';

export interface PlayerIdentity {
  cardSerial: string;
  playerName: string;
}

export interface PlayerProfileRecord {
  playerId: string;
  playerNumber: string;
  playerName: string;
  ownerUid: string;
  boundAtMs: number;
  updatedAtMs: number;
}

export function toHalfWidthAscii(raw: string): string {
  return raw.replace(/\u3000/g, ' ').replace(/[\uFF01-\uFF5E]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
  );
}

/**
 * Normalizes player names for tolerant comparison (ignores case, full-width ASCII,
 * and repeated whitespace) so players re-entering after a refresh/device switch
 * are not locked out by minor capitalization or spacing differences.
 */
export function normalizeComparablePlayerName(raw: string): string {
  return toHalfWidthAscii(raw).trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizeCardSerial(raw: string): string {
  const half = toHalfWidthAscii(raw).trim().toUpperCase();
  if (!half) return '';
  const stripped = half
    .replace(/^(?:PV[-_\s]*|PLAYER[-_\s]*|#\s*)/, '')
    .replace(/號$/, '')
    .trim();
  if (/^0*[1-9]\d*$/.test(stripped)) {
    return String(Number(stripped));
  }
  return stripped;
}

export function isValidCardSerialFormat(serial: string): boolean {
  return CARD_SERIAL_RE.test(normalizeCardSerial(serial));
}

export function isOfficialPlayerIdentity(serial: string, playerName: string): boolean {
  const norm = normalizeCardSerial(serial);
  const cleanName = playerName.trim();
  return Boolean(cleanName && CARD_SERIAL_RE.test(norm) && isValidOfficialCardSerial(norm));
}

export function loadPlayerIdentity(): PlayerIdentity | null {
  try {
    const raw = localStorage.getItem(PLAYER_IDENTITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlayerIdentity>;
    const serial = typeof parsed.cardSerial === 'string' ? normalizeCardSerial(parsed.cardSerial) : '';
    const name = typeof parsed.playerName === 'string' ? parsed.playerName.trim().slice(0, 32) : '';
    if (!CARD_SERIAL_RE.test(serial) || !isValidOfficialCardSerial(serial) || !name) {
      return null;
    }
    return { cardSerial: serial, playerName: name };
  } catch {
    return null;
  }
}

export const PLAYER_IDENTITY_EVENT = 'polar-identity-change';
export const PLAYER_IDENTITY_BOUND_AT_KEY = 'polar_player_identity_bound_at_ms_v1';

export function loadPlayerIdentityBoundAtMs(): number {
  try {
    const raw = localStorage.getItem(PLAYER_IDENTITY_BOUND_AT_KEY);
    if (!raw) return 0;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export function savePlayerIdentity(identity: PlayerIdentity): void {
  const serial = normalizeCardSerial(identity.cardSerial);
  const name = identity.playerName.trim().slice(0, 32);
  if (!CARD_SERIAL_RE.test(serial) || !isValidOfficialCardSerial(serial) || !name) return;
  try {
    localStorage.setItem(
      PLAYER_IDENTITY_STORAGE_KEY,
      JSON.stringify({ cardSerial: serial, playerName: name }),
    );
    localStorage.setItem(PLAYER_IDENTITY_BOUND_AT_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(PLAYER_IDENTITY_EVENT));
    } catch {
      // ignore
    }
  }
}

export function clearPlayerIdentity(): void {
  try {
    localStorage.removeItem(PLAYER_IDENTITY_STORAGE_KEY);
    localStorage.removeItem(PLAYER_IDENTITY_BOUND_AT_KEY);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(PLAYER_IDENTITY_EVENT));
    } catch {
      // ignore
    }
  }
}

export type CloudAuthResult =
  | { ok: true; uid: string; isAnonymous: boolean }
  | { ok: false; reason: 'unconfigured' | 'auth_disabled' | 'network'; error: string };

let pendingAuthPromise: Promise<CloudAuthResult> | null = null;
const syncedOwnerUidByCard = new Map<string, string>();
const syncedRosterNameByCard = new Map<string, string>();
const pendingOwnerSyncByCard = new Map<string, Promise<void>>();

const SNITCH_ROSTER_PATH = 'snitchSystem/roster';
const LOCAL_SNITCH_KEY = 'polar_snitch_local_v1';
const LOCAL_SNITCH_EVT = 'polar-local-snitch-change';

function syncLocalSnitchRosterName(cardSerial: string, playerName: string | null): void {
  try {
    const raw = localStorage.getItem(LOCAL_SNITCH_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const store = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    const rawRoster = store.rosterNames;
    const rosterNames: Record<string, string> =
      rawRoster && typeof rawRoster === 'object' && !Array.isArray(rawRoster)
        ? { ...(rawRoster as Record<string, string>) }
        : {};
    if (playerName && playerName.trim()) {
      rosterNames[cardSerial] = playerName.trim().slice(0, 32);
    } else {
      delete rosterNames[cardSerial];
    }
    store.rosterNames = rosterNames;
    localStorage.setItem(LOCAL_SNITCH_KEY, JSON.stringify(store));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(LOCAL_SNITCH_EVT));
    } catch {
      // ignore
    }
  }
}

async function syncCloudSnitchRosterName(cardSerial: string, playerName: string): Promise<void> {
  const cleanName = playerName.trim().slice(0, 32);
  if (!cleanName) return;
  if (syncedRosterNameByCard.get(cardSerial) === cleanName) return;
  try {
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, `${SNITCH_ROSTER_PATH}/${cardSerial}`), {
      cardSerial,
      playerName: cleanName,
    });
    syncedRosterNameByCard.set(cardSerial, cleanName);
  } catch {
    // Non-fatal: GM/staff auto-backfill syncs roster if rules are not yet published
  }
}

export const LAST_RESET_EPOCH_KEY = 'polar_last_reset_epoch_ms_v1';

export function resetSyncedPlayerOwnerCache(): void {
  syncedOwnerUidByCard.clear();
  syncedRosterNameByCard.clear();
  pendingOwnerSyncByCard.clear();
}

/**
 * Clears local player binding, owner sync cache, prize cache, and cached clue lists on this browser.
 */
export function clearAllLocalPlayerCaches(): void {
  resetSyncedPlayerOwnerCache();
  clearPlayerIdentity();
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith('polar_player_clues_cache_v1_') ||
          k.startsWith('polar_prize_cache_v1_'))
      ) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
    localStorage.removeItem(TWIST_ACK_STORAGE_KEY);
    localStorage.removeItem('polar_clue_outbox_v1');
  } catch {
    // ignore storage errors
  }
}

export async function ensurePlayerCloudAuth(): Promise<CloudAuthResult> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, reason: 'unconfigured', error: '尚未設定 Firebase 雲端資料庫' };
  }
  if (pendingAuthPromise) return pendingAuthPromise;

  pendingAuthPromise = (async (): Promise<CloudAuthResult> => {
    try {
      await waitForStaffSignOutIdle();
      const [auth, { browserLocalPersistence, setPersistence, signInAnonymously }] = await Promise.all([
        getFirebaseAuthLazy(),
        import('firebase/auth'),
      ]);
      if (typeof auth.authStateReady === 'function') {
        await auth.authStateReady();
      }
      if (auth.currentUser) {
        await auth.currentUser.getIdToken().catch(() => {});
        return {
          ok: true,
          uid: auth.currentUser.uid,
          isAnonymous: Boolean(auth.currentUser.isAnonymous),
        };
      }
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch {
        // fallback to session persistence in restricted browsers
      }
      const cred = await signInAnonymously(auth);
      await cred.user.getIdToken(true).catch(() => {});
      return {
        ok: true,
        uid: cred.user.uid,
        isAnonymous: Boolean(cred.user.isAnonymous),
      };
    } catch (err) {
      const rawCode =
        err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
          ? (err as { code: string }).code
          : '';
      if (
        rawCode === 'auth/operation-not-allowed' ||
        rawCode === 'auth/admin-restricted-operation'
      ) {
        return {
          ok: false,
          reason: 'auth_disabled',
          error: '請通知總控於 Firebase Console → Authentication → Sign-in method 啟用「匿名登入（Anonymous）」。',
        };
      }
      if (rawCode === 'auth/unauthorized-domain') {
        return {
          ok: false,
          reason: 'auth_disabled',
          error: formatLiveSyncErrorZh(err),
        };
      }
      return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
    } finally {
      pendingAuthPromise = null;
    }
  })();

  return pendingAuthPromise;
}

/**
 * Re-binds the locally saved PlayerIdentity to the current anonymous auth.uid
 * whenever a GM/staff sign-out produced a fresh anonymous UID, preventing
 * PERMISSION_DENIED on player-owned RTDB paths (`players/player_<N>/ownerUid`).
 */
export async function ensureSavedPlayerOwnerSynced(
  cardSerial?: string,
  knownAuth?: { uid: string; isAnonymous: boolean },
): Promise<void> {
  if (!isLiveSyncConfigured()) return;
  const saved = loadPlayerIdentity();
  if (!saved) return;
  if (cardSerial && normalizeCardSerial(cardSerial) !== saved.cardSerial) return;

  let activeAuth = knownAuth ?? null;
  if (!activeAuth) {
    const authRes = await ensurePlayerCloudAuth();
    if (!authRes.ok) return;
    activeAuth = { uid: authRes.uid, isAnonymous: authRes.isAnonymous };
  }
  if (!activeAuth.isAnonymous || !activeAuth.uid) return;
  if (syncedOwnerUidByCard.get(saved.cardSerial) === activeAuth.uid) return;

  const existingPending = pendingOwnerSyncByCard.get(saved.cardSerial);
  if (existingPending) {
    await existingPending;
    return;
  }

  const uid = activeAuth.uid;
  const serial = saved.cardSerial;
  const savedName = saved.playerName;

  const task = (async () => {
    try {
      const [db, { get, ref }] = await Promise.all([
        getFirebaseDatabaseLazy(),
        import('firebase/database'),
      ]);
      const snap = await get(ref(db, `${PLAYERS_ROOT}/${toPlayerProfileKey(serial)}`)).catch(
        () => null,
      );
      if (!snap) return;
      if (!snap.exists()) {
        // Cloud binding was deleted by GM reset or manual unbind — clear stale local identity instead of resurrecting it
        syncedOwnerUidByCard.delete(serial);
        clearPlayerIdentity();
        return;
      }
      if (snap && snap.exists()) {
        const val = snap.val() as { ownerUid?: unknown; playerName?: unknown } | null;
        const ownerUid = val && typeof val.ownerUid === 'string' ? val.ownerUid : '';
        const existingName =
          val && typeof val.playerName === 'string' ? val.playerName.trim() : '';
        if (ownerUid === uid) {
          syncedOwnerUidByCard.set(serial, uid);
          void syncCloudSnitchRosterName(serial, existingName || savedName);
          return;
        }
        if (
          existingName &&
          normalizeComparablePlayerName(existingName) !== normalizeComparablePlayerName(savedName)
        ) {
          clearPlayerIdentity();
          return;
        }
      }
      const bindRes = await bindPlayerCardInCloud({
        cardSerial: serial,
        playerName: savedName,
      });
      if (bindRes.ok) {
        syncedOwnerUidByCard.set(serial, uid);
      } else if (bindRes.reason === 'name_mismatch') {
        clearPlayerIdentity();
      }
    } catch {
      // Non-fatal: downstream listener retry will attempt recovery if needed
    } finally {
      pendingOwnerSyncByCard.delete(serial);
    }
  })();

  pendingOwnerSyncByCard.set(serial, task);
  await task;
}

export async function ensurePlayerAuthWithOwnerSync(
  cardSerial?: string,
): Promise<CloudAuthResult> {
  const authRes = await ensurePlayerCloudAuth();
  if (authRes.ok && authRes.isAnonymous) {
    await ensureSavedPlayerOwnerSynced(cardSerial, authRes).catch(() => {});
  }
  return authRes;
}

/**
 * Cleanly transitions from a signed-in GM / staff / jailer cloud session back to
 * player mode: resets cached owner sync, detaches all staff listeners, signs out,
 * awaits authStateReady(), re-establishes anonymous player authentication, and
 * re-syncs saved player ownerUid before resuming player reads.
 */
export async function switchFromStaffToPlayerCloud(): Promise<void> {
  resetSyncedPlayerOwnerCache();
  await signOutStaffCloud();
  if (!isLiveSyncConfigured()) return;
  const authRes = await ensurePlayerCloudAuth().catch(() => null);
  if (authRes && authRes.ok && authRes.isAnonymous) {
    await ensureSavedPlayerOwnerSynced(undefined, authRes).catch(() => {});
  }
}

function readLocalPlayersStore(): Record<string, PlayerProfileRecord> {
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
      if (!CARD_SERIAL_RE.test(num) || !name) continue;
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

function writeLocalPlayersStore(map: Record<string, PlayerProfileRecord>): void {
  try {
    localStorage.setItem(LOCAL_PLAYERS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export async function bindPlayerCardInCloud(params: {
  cardSerial: string;
  playerName: string;
  nowMs?: number;
}): Promise<
  | { ok: true; uid: string; playerId: string; reentered: boolean }
  | {
      ok: false;
      reason:
        | 'unconfigured'
        | 'invalid_identity'
        | 'name_mismatch'
        | 'bound_other_device'
        | 'auth_disabled'
        | 'network';
      error: string;
    }
> {
  const normSerial = normalizeCardSerial(params.cardSerial);
  const cleanName = params.playerName.trim().slice(0, 32);
  if (!CARD_SERIAL_RE.test(normSerial) || !isValidOfficialCardSerial(normSerial) || !cleanName) {
    return {
      ok: false,
      reason: 'invalid_identity',
      error: `請輸入有效的玩家數字編號（${OFFICIAL_CARD_RANGE_LABEL}）與姓名`,
    };
  }

  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );
  const playerId = toPlayerProfileKey(normSerial);

  if (!isLiveSyncConfigured()) {
    const store = readLocalPlayersStore();
    const existing = store[playerId];
    if (!existing) {
      store[playerId] = {
        playerId,
        playerNumber: normSerial,
        playerName: cleanName,
        ownerUid: 'local',
        boundAtMs: nowMs,
        updatedAtMs: nowMs,
      };
      writeLocalPlayersStore(store);
      syncLocalSnitchRosterName(normSerial, cleanName);
      return { ok: true, uid: 'local', playerId, reentered: false };
    }
    if (
      normalizeComparablePlayerName(existing.playerName) !== normalizeComparablePlayerName(cleanName)
    ) {
      return {
        ok: false,
        reason: 'name_mismatch',
        error: NAME_MISMATCH_ERROR_MSG,
      };
    }
    const finalName = existing.playerName.trim();
    store[playerId] = {
      ...existing,
      playerName: finalName,
      updatedAtMs: nowMs,
    };
    writeLocalPlayersStore(store);
    syncLocalSnitchRosterName(normSerial, finalName);
    return { ok: true, uid: existing.ownerUid || 'local', playerId, reentered: true };
  }

  const authRes = await ensurePlayerCloudAuth();
  if (!authRes.ok) {
    return authRes;
  }

  try {
    const [db, { get, ref, runTransaction }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const playerRef = ref(db, `${PLAYERS_ROOT}/${playerId}`);

    try {
      const existingSnap = await withTimeout(
        get(playerRef),
        8000,
        'network: 網路訊號不穩，讀取玩家資料逾時，請稍候重試。',
      );
      if (existingSnap.exists()) {
        const val = existingSnap.val() as { playerName?: unknown } | null;
        const existingName = val && typeof val.playerName === 'string' ? val.playerName.trim() : '';
        if (
          existingName &&
          normalizeComparablePlayerName(existingName) !== normalizeComparablePlayerName(cleanName)
        ) {
          return {
            ok: false,
            reason: 'name_mismatch',
            error: NAME_MISMATCH_ERROR_MSG,
          };
        }
      }
    } catch {
      // Proceed to transaction check if initial read was transient or skipped
    }

    let existedInTx = false;
    const tx = await withTimeout(
      runTransaction(playerRef, (current) => {
        if (current === null || typeof current !== 'object') {
          existedInTx = false;
          return {
            playerId,
            playerNumber: normSerial,
            playerName: cleanName,
            ownerUid: authRes.uid,
            boundAtMs: nowMs,
            updatedAtMs: nowMs,
            clientRev: PLAYER_BIND_CLIENT_REV,
          };
        }
        const currObj = current as { playerName?: unknown; boundAtMs?: unknown };
        const existingName =
          typeof currObj.playerName === 'string' ? currObj.playerName.trim() : '';
        if (
          existingName &&
          normalizeComparablePlayerName(existingName) !== normalizeComparablePlayerName(cleanName)
        ) {
          return undefined; // Abort transaction when registered name does not match
        }
        existedInTx = Boolean(existingName);
        return {
          playerId,
          playerNumber: normSerial,
          playerName: existingName || cleanName,
          ownerUid: authRes.uid,
          boundAtMs:
            typeof currObj.boundAtMs === 'number' && Number.isFinite(currObj.boundAtMs)
              ? currObj.boundAtMs
              : nowMs,
          updatedAtMs: nowMs,
          clientRev: PLAYER_BIND_CLIENT_REV,
        };
      }),
      10000,
      'network: 網路訊號不穩，綁定請求逾時，請移步訊號較佳處重試。',
    );

    if (!tx.committed) {
      return {
        ok: false,
        reason: 'name_mismatch',
        error: NAME_MISMATCH_ERROR_MSG,
      };
    }

    const committedVal = tx.snapshot.val() as { playerName?: unknown } | null;
    const finalName =
      committedVal && typeof committedVal.playerName === 'string' && committedVal.playerName.trim()
        ? committedVal.playerName.trim().slice(0, 32)
        : cleanName;
    await syncCloudSnitchRosterName(normSerial, finalName);

    return { ok: true, uid: authRes.uid, playerId, reentered: existedInTx };
  } catch (err) {
    if (isFirebasePermissionDeniedError(err)) {
      try {
        const [db, { get, ref }] = await Promise.all([
          getFirebaseDatabaseLazy(),
          import('firebase/database'),
        ]);
        const snap = await withTimeout(get(ref(db, `${PLAYERS_ROOT}/${playerId}`)), 6000);
        if (snap.exists()) {
          const val = snap.val() as { playerName?: unknown } | null;
          const existingName = val && typeof val.playerName === 'string' ? val.playerName.trim() : '';
          if (
            existingName &&
            normalizeComparablePlayerName(existingName) !== normalizeComparablePlayerName(cleanName)
          ) {
            return {
              ok: false,
              reason: 'name_mismatch',
              error: NAME_MISMATCH_ERROR_MSG,
            };
          }
        }
      } catch {
        // ignore follow-up read error
      }
      return {
        ok: false,
        reason: 'network',
        error: '雲端玩家檔案寫入未獲授權，請確認安全規則已發布最新版本或檢查網路後重試。',
      };
    }
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }
}

export async function resetPlayerCardBindingInCloud(
  cardSerial: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const normSerial = normalizeCardSerial(cardSerial);
  if (!CARD_SERIAL_RE.test(normSerial)) {
    return { ok: false, error: '玩家數字編號格式無效' };
  }
  const playerId = toPlayerProfileKey(normSerial);

  syncedRosterNameByCard.delete(normSerial);
  if (!isLiveSyncConfigured()) {
    const store = readLocalPlayersStore();
    delete store[playerId];
    writeLocalPlayersStore(store);
    syncLocalSnitchRosterName(normSerial, null);
    return { ok: true };
  }
  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再解除玩家綁定' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const padded = normSerial.padStart(2, '0');
    const legacyRemovals: Array<Promise<unknown>> = [
      remove(ref(db, `${SNITCH_ROSTER_PATH}/${normSerial}`)).catch(() => {}),
      remove(ref(db, `${PLAYERS_ROOT}/${normSerial}`)).catch(() => {}),
      remove(ref(db, `${PLAYERS_ROOT}/PV-${padded}`)).catch(() => {}),
      remove(ref(db, `${PLAYER_BINDINGS_ROOT}/${normSerial}`)).catch(() => {}),
      remove(ref(db, `${PLAYER_BINDINGS_ROOT}/PV-${padded}`)).catch(() => {}),
    ];
    if (padded !== normSerial) {
      legacyRemovals.push(
        remove(ref(db, `${PLAYERS_ROOT}/player_${padded}`)).catch(() => {}),
        remove(ref(db, `${PLAYERS_ROOT}/${padded}`)).catch(() => {}),
      );
    }
    await Promise.all([
      remove(ref(db, `${PLAYERS_ROOT}/${playerId}`)),
      ...legacyRemovals,
    ]);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

/**
 * Clears all player number/name bindings (`players` and `playerBindings`) for pre-launch reset.
 */
export async function clearAllPlayerBindingsInCloud(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  if (!isLiveSyncConfigured()) {
    writeLocalPlayersStore({});
    return { ok: true };
  }
  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空玩家綁定紀錄' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await Promise.all([
      remove(ref(db, PLAYERS_ROOT)),
      remove(ref(db, PLAYER_BINDINGS_ROOT)).catch(() => {}),
    ]);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function renderQrDataUrl(text: string, width = 220): Promise<string> {
  // @ts-expect-error qrcode has no bundled declaration file
  const mod = (await import('qrcode')) as unknown as {
    default?: { toDataURL: (t: string, opts?: Record<string, unknown>) => Promise<string> };
    toDataURL?: (t: string, opts?: Record<string, unknown>) => Promise<string>;
  };
  const qr = mod.default ?? mod;
  if (!qr.toDataURL) {
    throw new Error('QR generator unavailable');
  }
  return qr.toDataURL(text, {
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#141118',
      light: '#fff9eb',
    },
  });
}
