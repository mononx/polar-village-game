import { getFirebaseConfig, isLiveSyncConfigured } from './firebaseConfig';
import { sanitizeLiveClock, type LiveClockState } from './gameClock';

export type LiveConnectionStatus = 'unconfigured' | 'connecting' | 'connected' | 'offline';

export interface CloudLiveState {
  twistUnlocked: boolean;
  twistUpdatedAtMs: number;
  clock: LiveClockState | null;
  updatedAtMs: number;
  updatedBy?: string;
}

export interface LiveAuthUser {
  uid: string;
  email: string;
}

export interface TwistSyncDecision {
  action: 'unlock' | 'relock' | 'noop';
  triggerReveal: boolean;
}

export interface LiveSyncCallbacks {
  onState: (state: CloudLiveState | null) => void;
  onStatus: (status: LiveConnectionStatus) => void;
  onServerTimeOffset?: (offsetMs: number) => void;
}

export const LIVE_STATE_PATH = 'liveState';

export function parseCloudLiveState(raw: unknown): CloudLiveState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.twistUnlocked !== 'boolean') return null;

  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs) ? obj.updatedAtMs : 0;
  const twistUpdatedAtMs =
    typeof obj.twistUpdatedAtMs === 'number' && Number.isFinite(obj.twistUpdatedAtMs)
      ? obj.twistUpdatedAtMs
      : updatedAtMs;
  const clock = sanitizeLiveClock(obj.clock);
  const updatedBy =
    typeof obj.updatedBy === 'string' && obj.updatedBy.trim()
      ? obj.updatedBy.trim().slice(0, 32)
      : undefined;

  return {
    twistUnlocked: obj.twistUnlocked,
    twistUpdatedAtMs,
    clock,
    updatedAtMs,
    ...(updatedBy ? { updatedBy } : {}),
  };
}

export function resolveTwistSyncDecision(params: {
  currentUnlocked: boolean;
  cloudState: CloudLiveState | null;
  localManualAwakenAtMs: number;
  isGmRoute: boolean;
}): TwistSyncDecision {
  const { currentUnlocked, cloudState, localManualAwakenAtMs, isGmRoute } = params;
  if (!cloudState) {
    return { action: 'noop', triggerReveal: false };
  }

  if (cloudState.twistUnlocked) {
    if (!currentUnlocked) {
      return { action: 'unlock', triggerReveal: !isGmRoute };
    }
    return { action: 'noop', triggerReveal: false };
  }

  if (currentUnlocked && cloudState.twistUpdatedAtMs > localManualAwakenAtMs) {
    return { action: 'relock', triggerReveal: false };
  }

  return { action: 'noop', triggerReveal: false };
}

export function canStaffControlLiveSync(params: {
  syncConfigured: boolean;
  isCloudAuthenticated: boolean;
}): boolean {
  return !params.syncConfigured || params.isCloudAuthenticated;
}

export function formatLiveSyncErrorZh(err: unknown): string {
  const rawCode =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const rawMessage =
    err instanceof Error
      ? err.message
      : err && typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string'
      ? (err as { message: string }).message
      : String(err ?? '');

  const combined = `${rawCode} ${rawMessage}`;

  if (
    rawCode === 'auth/invalid-credential' ||
    rawCode === 'auth/wrong-password' ||
    rawCode === 'auth/user-not-found' ||
    combined.includes('INVALID_LOGIN_CREDENTIALS')
  ) {
    return '雲端帳號或密碼不正確，請向總控確認後重試';
  }
  if (rawCode === 'auth/invalid-email') {
    return '電郵格式不正確，請檢查後重試';
  }
  if (rawCode === 'auth/too-many-requests') {
    return '嘗試次數過多，請稍候再登入雲端主控';
  }
  if (rawCode === 'auth/network-request-failed' || combined.toLowerCase().includes('network')) {
    return '網路訊號不穩，未能連線至雲端伺服器';
  }
  if (
    rawCode === 'PERMISSION_DENIED' ||
    combined.toUpperCase().includes('PERMISSION_DENIED') ||
    combined.toLowerCase().includes('permission_denied')
  ) {
    return '此帳號沒有全場寫入權限，請確認已以總控電郵登入並設定安全規則';
  }
  return '雲端同步操作失敗，請稍候重試或改用備用廣播連結';
}

type FirebaseAppType = import('firebase/app').FirebaseApp;
type FirebaseDatabaseType = import('firebase/database').Database;
type FirebaseAuthType = import('firebase/auth').Auth;

let appPromise: Promise<FirebaseAppType> | null = null;
let dbPromise: Promise<FirebaseDatabaseType> | null = null;
let authPromise: Promise<FirebaseAuthType> | null = null;

async function getFirebaseAppLazy(): Promise<FirebaseAppType> {
  if (!isLiveSyncConfigured()) {
    throw new Error('Firebase live sync is not configured');
  }
  if (!appPromise) {
    appPromise = import('firebase/app').then(({ getApps, initializeApp }) => {
      const cfg = getFirebaseConfig();
      const existing = getApps();
      if (existing.length > 0) return existing[0];
      return initializeApp({
        apiKey: cfg.apiKey,
        authDomain: cfg.authDomain,
        databaseURL: cfg.databaseURL,
        projectId: cfg.projectId,
        appId: cfg.appId,
      });
    });
  }
  return appPromise;
}

async function getFirebaseDatabaseLazy(): Promise<FirebaseDatabaseType> {
  if (!dbPromise) {
    dbPromise = Promise.all([getFirebaseAppLazy(), import('firebase/database')]).then(
      ([app, { getDatabase }]) => getDatabase(app),
    );
  }
  return dbPromise;
}

async function getFirebaseAuthLazy(): Promise<FirebaseAuthType> {
  if (!authPromise) {
    authPromise = Promise.all([getFirebaseAppLazy(), import('firebase/auth')]).then(([app, { getAuth }]) =>
      getAuth(app),
    );
  }
  return authPromise;
}

export function subscribeLiveState(callbacks: LiveSyncCallbacks): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onStatus('unconfigured');
    return () => {};
  }

  let disposed = false;
  const unsubscribers: Array<() => void> = [];
  callbacks.onStatus('connecting');

  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;

      const unsubConnected = onValue(ref(db, '.info/connected'), (snap) => {
        if (disposed) return;
        callbacks.onStatus(snap.val() === true ? 'connected' : 'offline');
      });
      unsubscribers.push(unsubConnected);

      if (callbacks.onServerTimeOffset) {
        const onOffset = callbacks.onServerTimeOffset;
        const unsubOffset = onValue(ref(db, '.info/serverTimeOffset'), (snap) => {
          if (disposed) return;
          const val = snap.val();
          onOffset(typeof val === 'number' && Number.isFinite(val) ? val : 0);
        });
        unsubscribers.push(unsubOffset);
      }

      const unsubState = onValue(
        ref(db, LIVE_STATE_PATH),
        (snap) => {
          if (disposed) return;
          callbacks.onState(parseCloudLiveState(snap.val()));
        },
        () => {
          if (disposed) return;
          callbacks.onStatus('offline');
        },
      );
      unsubscribers.push(unsubState);
    })
    .catch(() => {
      if (!disposed) {
        callbacks.onStatus('offline');
      }
    });

  return () => {
    disposed = true;
    while (unsubscribers.length > 0) {
      const fn = unsubscribers.pop();
      try {
        fn?.();
      } catch {
        // ignore unsubscribe errors
      }
    }
  };
}

export function subscribeStaffCloudAuth(onUser: (user: LiveAuthUser | null) => void): () => void {
  if (!isLiveSyncConfigured()) {
    onUser(null);
    return () => {};
  }

  let disposed = false;
  let unsubscribeAuth: (() => void) | null = null;

  void Promise.all([getFirebaseAuthLazy(), import('firebase/auth')])
    .then(([auth, { onAuthStateChanged }]) => {
      if (disposed) return;
      unsubscribeAuth = onAuthStateChanged(auth, (fbUser) => {
        if (disposed) return;
        if (fbUser) {
          onUser({
            uid: fbUser.uid,
            email: fbUser.email ?? '',
          });
        } else {
          onUser(null);
        }
      });
    })
    .catch(() => {
      if (!disposed) onUser(null);
    });

  return () => {
    disposed = true;
    try {
      unsubscribeAuth?.();
    } catch {
      // ignore
    }
  };
}

export async function signInStaffCloud(
  email: string,
  password: string,
): Promise<{ ok: true; user: LiveAuthUser } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  const cleanEmail = email.trim();
  if (!cleanEmail || !password) {
    return { ok: false, error: '請輸入總控電郵與密碼' };
  }

  try {
    const [auth, { browserLocalPersistence, setPersistence, signInWithEmailAndPassword }] = await Promise.all([
      getFirebaseAuthLazy(),
      import('firebase/auth'),
    ]);
    try {
      await setPersistence(auth, browserLocalPersistence);
    } catch {
      // Ignore persistence errors in restricted private browsing modes
    }
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    return {
      ok: true,
      user: {
        uid: cred.user.uid,
        email: cred.user.email ?? cleanEmail,
      },
    };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function signOutStaffCloud(): Promise<void> {
  if (!isLiveSyncConfigured()) return;
  try {
    const [auth, { signOut }] = await Promise.all([getFirebaseAuthLazy(), import('firebase/auth')]);
    await signOut(auth);
  } catch {
    // ignore
  }
}

export async function publishCloudLiveState(
  nextState: CloudLiveState,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const [db, auth, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    if (!auth.currentUser) {
      return { ok: false, error: '請先登入總控雲端帳號後再同步到全場' };
    }

    const sanitizedClock = nextState.clock
      ? {
          stepIdx: nextState.clock.stepIdx,
          extendedDay40: nextState.clock.extendedDay40,
          running: nextState.clock.running,
          baseRemainingSec: nextState.clock.baseRemainingSec,
          startedAtMs: nextState.clock.startedAtMs ?? null,
        }
      : null;

    const cleanUpdatedBy =
      typeof nextState.updatedBy === 'string' && nextState.updatedBy.trim()
        ? nextState.updatedBy.trim().slice(0, 32)
        : undefined;

    const payload: Record<string, unknown> = {
      twistUnlocked: Boolean(nextState.twistUnlocked),
      twistUpdatedAtMs: nextState.twistUpdatedAtMs,
      clock: sanitizedClock,
      updatedAtMs: nextState.updatedAtMs,
    };
    if (cleanUpdatedBy) {
      payload.updatedBy = cleanUpdatedBy;
    }

    await set(ref(db, LIVE_STATE_PATH), payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
