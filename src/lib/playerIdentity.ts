import { isValidOfficialCardSerial } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureStaffAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseAuthLazy,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError,
} from './liveSync';

export const PLAYER_IDENTITY_STORAGE_KEY = 'polar_player_clue_identity_v1';
export const PLAYER_BINDINGS_ROOT = 'playerBindings';

const CARD_SERIAL_RE = /^PV-(0[1-9]|[12][0-9]|30)$/;

export interface PlayerIdentity {
  cardSerial: string;
  playerName: string;
}

export function toHalfWidthAscii(raw: string): string {
  return raw.replace(/\u3000/g, ' ').replace(/[\uFF01-\uFF5E]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
  );
}

export function normalizeCardSerial(raw: string): string {
  return toHalfWidthAscii(raw).trim().toUpperCase();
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

export async function bindPlayerCardInCloud(params: {
  cardSerial: string;
  playerName: string;
  nowMs?: number;
}): Promise<
  | { ok: true; uid: string }
  | {
      ok: false;
      reason: 'unconfigured' | 'invalid_identity' | 'bound_other_device' | 'auth_disabled' | 'network';
      error: string;
    }
> {
  const normSerial = normalizeCardSerial(params.cardSerial);
  const cleanName = params.playerName.trim().slice(0, 32);
  if (!CARD_SERIAL_RE.test(normSerial) || !isValidOfficialCardSerial(normSerial) || !cleanName) {
    return { ok: false, reason: 'invalid_identity', error: '請輸入有效的村民證編號與姓名' };
  }
  if (!isLiveSyncConfigured()) {
    return { ok: false, reason: 'unconfigured', error: '尚未設定 Firebase 雲端資料庫' };
  }

  const authRes = await ensurePlayerCloudAuth();
  if (!authRes.ok) {
    return authRes;
  }

  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );

  try {
    const [db, { ref, runTransaction }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const bindingRef = ref(db, `${PLAYER_BINDINGS_ROOT}/${normSerial}`);
    const tx = await runTransaction(bindingRef, (current) => {
      if (current === null || typeof current !== 'object') {
        return {
          ownerUid: authRes.uid,
          playerName: cleanName,
          boundAtMs: nowMs,
          updatedAtMs: nowMs,
        };
      }
      const currObj = current as { ownerUid?: unknown; boundAtMs?: unknown };
      if (typeof currObj.ownerUid === 'string' && currObj.ownerUid && currObj.ownerUid !== authRes.uid) {
        return undefined; // Abort transaction without overwriting another device's binding
      }
      return {
        ownerUid: authRes.uid,
        playerName: cleanName,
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
        reason: 'bound_other_device',
        error: '此村民證編號已由另一部手機裝置綁定；如須更換手機，請聯絡總控於控場台解除原有裝置綁定。',
      };
    }

    return { ok: true, uid: authRes.uid };
  } catch (err) {
    if (isFirebasePermissionDeniedError(err)) {
      return {
        ok: false,
        reason: 'bound_other_device',
        error: '此村民證編號已被其他裝置鎖定或安全規則尚未發布，請聯絡總控協助處理。',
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
    return { ok: false, error: '村民證編號格式無效' };
  }
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再解除裝置綁定' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await remove(ref(db, `${PLAYER_BINDINGS_ROOT}/${normSerial}`));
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
