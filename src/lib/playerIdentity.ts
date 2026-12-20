import { isValidOfficialCardSerial } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureStaffAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseAuthLazy,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError,
  signOutStaffCloud,
  waitForStaffSignOutIdle,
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

export function savePlayerIdentity(identity: PlayerIdentity): void {
  const serial = normalizeCardSerial(identity.cardSerial);
  const name = identity.playerName.trim().slice(0, 32);
  if (!CARD_SERIAL_RE.test(serial) || !isValidOfficialCardSerial(serial) || !name) return;
  try {
    localStorage.setItem(
      PLAYER_IDENTITY_STORAGE_KEY,
      JSON.stringify({ cardSerial: serial, playerName: name }),
    );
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
      await cred.user.getIdToken().catch(() => {});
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
 * Cleanly transitions from a signed-in GM / staff / jailer cloud session back to
 * player mode: detaches all staff listeners, signs out, awaits authStateReady(),
 * and re-establishes anonymous player authentication before resuming player reads.
 */
export async function switchFromStaffToPlayerCloud(): Promise<void> {
  await signOutStaffCloud();
  if (!isLiveSyncConfigured()) return;
  await ensurePlayerCloudAuth().catch(() => {});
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
      return { ok: true, uid: 'local', playerId, reentered: false };
    }
    if (existing.playerName.trim() !== cleanName) {
      return {
        ok: false,
        reason: 'name_mismatch',
        error: NAME_MISMATCH_ERROR_MSG,
      };
    }
    store[playerId] = {
      ...existing,
      playerName: existing.playerName.trim(),
      updatedAtMs: nowMs,
    };
    writeLocalPlayersStore(store);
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
      const existingSnap = await get(playerRef);
      if (existingSnap.exists()) {
        const val = existingSnap.val() as { playerName?: unknown } | null;
        const existingName = val && typeof val.playerName === 'string' ? val.playerName.trim() : '';
        if (existingName && existingName !== cleanName) {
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
    const tx = await runTransaction(playerRef, (current) => {
      if (current === null || typeof current !== 'object') {
        existedInTx = false;
        return {
          playerId,
          playerNumber: normSerial,
          playerName: cleanName,
          ownerUid: authRes.uid,
          boundAtMs: nowMs,
          updatedAtMs: nowMs,
        };
      }
      const currObj = current as { playerName?: unknown; boundAtMs?: unknown };
      const existingName =
        typeof currObj.playerName === 'string' ? currObj.playerName.trim() : '';
      if (existingName && existingName !== cleanName) {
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
      };
    });

    if (!tx.committed) {
      return {
        ok: false,
        reason: 'name_mismatch',
        error: NAME_MISMATCH_ERROR_MSG,
      };
    }

    return { ok: true, uid: authRes.uid, playerId, reentered: existedInTx };
  } catch (err) {
    if (isFirebasePermissionDeniedError(err)) {
      try {
        const [db, { get, ref }] = await Promise.all([
          getFirebaseDatabaseLazy(),
          import('firebase/database'),
        ]);
        const snap = await get(ref(db, `${PLAYERS_ROOT}/${playerId}`));
        if (snap.exists()) {
          const val = snap.val() as { playerName?: unknown } | null;
          const existingName = val && typeof val.playerName === 'string' ? val.playerName.trim() : '';
          if (existingName && existingName !== cleanName) {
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

  if (!isLiveSyncConfigured()) {
    const store = readLocalPlayersStore();
    delete store[playerId];
    writeLocalPlayersStore(store);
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
    await Promise.all([
      remove(ref(db, `${PLAYERS_ROOT}/${playerId}`)),
      remove(ref(db, `${PLAYER_BINDINGS_ROOT}/${normSerial}`)).catch(() => {}),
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
