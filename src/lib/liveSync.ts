import { getFirebaseConfig, isLiveSyncConfigured } from './firebaseConfig';
import { sanitizeLiveClock, type LiveClockState } from './gameClock';
import {
  calculatePlayerScore,
  type PlayerScoreResult,
  type TeamFaction,
} from './scoring';

export type LiveConnectionStatus = 'unconfigured' | 'connecting' | 'connected' | 'offline';
export type StaffCloudRole = 'none' | 'jailer' | 'staff' | 'command';

export interface CloudLiveState {
  twistUnlocked: boolean;
  twistUpdatedAtMs: number;
  clock: LiveClockState | null;
  updatedAtMs: number;
  updatedBy?: string;
  resetEpochMs?: number;
}

export interface LiveAuthUser {
  uid: string;
  email: string;
  isAnonymous?: boolean;
}

export interface TwistSyncDecision {
  action: 'unlock' | 'relock' | 'noop';
  triggerReveal: boolean;
}

export interface LiveSyncCallbacks {
  onState: (state: CloudLiveState | null) => void;
  onStatus: (status: LiveConnectionStatus) => void;
  onServerTimeOffset?: (offsetMs: number) => void;
  onError?: (error: string | null) => void;
}

export const LIVE_STATE_PATH = 'liveState';
export const DUSK_AUCTIONS_PATH = 'duskAuctions';
export const PLAYER_SCORES_PATH = 'playerScores';
export const SCORE_REVIEWS_PATH = 'scoreReviews';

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
  const resetEpochMs =
    typeof obj.resetEpochMs === 'number' && Number.isFinite(obj.resetEpochMs) && obj.resetEpochMs > 0
      ? Math.floor(obj.resetEpochMs)
      : undefined;

  return {
    twistUnlocked: obj.twistUnlocked,
    twistUpdatedAtMs,
    clock,
    updatedAtMs,
    ...(updatedBy ? { updatedBy } : {}),
    ...(resetEpochMs ? { resetEpochMs } : {}),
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

export function getStaffCloudRole(
  user: LiveAuthUser | null,
  commandEmail = getFirebaseConfig().defaultStaffEmail,
  jailerEmail = getFirebaseConfig().defaultJailerEmail ?? 'jailer@polar-village.hk',
  editorEmail = getFirebaseConfig().defaultEditorEmail ?? 'editor@polar-village.hk',
): StaffCloudRole {
  if (!user || user.isAnonymous === true) return 'none';
  const cleanEmail = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
  if (!cleanEmail) return 'none';
  if (cleanEmail === commandEmail.trim().toLowerCase()) return 'command';
  if (jailerEmail.trim() && cleanEmail === jailerEmail.trim().toLowerCase()) return 'jailer';
  if (editorEmail.trim() && cleanEmail === editorEmail.trim().toLowerCase()) return 'none';
  return 'staff';
}

export function canUserOperateJailer(user: LiveAuthUser | null): boolean {
  const role = getStaffCloudRole(user);
  return role === 'jailer' || role === 'command';
}

export function canUserForceJail(user: LiveAuthUser | null): boolean {
  const role = getStaffCloudRole(user);
  return role === 'command' || role === 'staff' || role === 'jailer';
}

export function canStaffCollaborate(params: {
  syncConfigured: boolean;
  cloudRole: StaffCloudRole;
}): boolean {
  return !params.syncConfigured || params.cloudRole === 'command' || params.cloudRole === 'staff';
}

export type LiveSyncErrorCategory = 'offline' | 'auth' | 'permission' | 'config' | 'unknown';

export interface LiveSyncDiagnostic {
  category: LiveSyncErrorCategory;
  title: string;
  message: string;
  code?: string;
}

export function isFirebasePermissionDeniedError(err: unknown): boolean {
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
  const upper = `${rawCode} ${rawMessage}`.toUpperCase();
  return upper.includes('PERMISSION_DENIED') || upper.includes('PERMISSION DENIED');
}

export function classifyLiveSyncError(err: unknown): LiveSyncDiagnostic {
  const rawCode =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code.trim()
      : '';
  const rawMessage =
    err instanceof Error
      ? err.message
      : err && typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string'
      ? (err as { message: string }).message
      : String(err ?? '');

  const combined = `${rawCode} ${rawMessage}`;
  const lower = combined.toLowerCase();

  if (
    rawCode === 'auth/invalid-credential' ||
    rawCode === 'auth/wrong-password' ||
    rawCode === 'auth/user-not-found' ||
    combined.includes('INVALID_LOGIN_CREDENTIALS')
  ) {
    return {
      category: 'auth',
      title: '雲端帳號驗證失敗',
      message: '雲端帳號或密碼不正確，請向總控確認後重試',
      ...(rawCode ? { code: rawCode } : {}),
    };
  }
  if (rawCode === 'auth/invalid-email') {
    return {
      category: 'auth',
      title: '電郵格式不正確',
      message: '電郵格式不正確，請檢查後重試',
      ...(rawCode ? { code: rawCode } : {}),
    };
  }
  if (rawCode === 'auth/too-many-requests') {
    return {
      category: 'auth',
      title: '嘗試次數過多',
      message: '嘗試次數過多，請稍候再登入雲端帳號',
      ...(rawCode ? { code: rawCode } : {}),
    };
  }
  if (rawCode === 'auth/operation-not-allowed' || rawCode === 'auth/admin-restricted-operation') {
    return {
      category: 'config',
      title: 'Firebase 登入方式未啟用',
      message: 'Firebase 尚未啟用匿名登入或電郵密碼登入，請至 Firebase Console → Authentication → Sign-in method 開啟',
      code: rawCode,
    };
  }
  if (rawCode === 'auth/unauthorized-domain') {
    return {
      category: 'config',
      title: '網站網域未授權',
      message: '目前網站網域尚未加入 Firebase Authentication 授權網域（Authorized domains），請於 Firebase Console 新增目前網域',
      code: rawCode,
    };
  }
  if (
    rawCode === 'auth/invalid-api-key' ||
    rawCode === 'auth/api-key-not-valid' ||
    rawCode === 'auth/app-not-authorized' ||
    rawCode === 'auth/configuration-not-found' ||
    lower.includes('api-key-not-valid') ||
    lower.includes('not configured')
  ) {
    return {
      category: 'config',
      title: 'Firebase 設定異常',
      message: 'Firebase 專案設定（API Key／資料庫網址）無效或未完成設定，請檢查部署環境變數',
      ...(rawCode ? { code: rawCode } : {}),
    };
  }
  if (isFirebasePermissionDeniedError(err)) {
    return {
      category: 'permission',
      title: '權限被拒或規則未發布',
      message:
        '權限被拒（沒有讀取或寫入權限）：請確認已登入對應的工作人員／總控帳號，並已於 Firebase Console 發布最新安全規則（FIREBASE_SETUP.md）',
      ...(rawCode ? { code: rawCode } : {}),
    };
  }
  if (
    rawCode === 'auth/network-request-failed' ||
    lower.includes('unavailable') ||
    lower.includes('disconnected') ||
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('failed to fetch') ||
    lower.includes('err_internet_disconnected') ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return {
      category: 'offline',
      title: '網路訊號不穩或已離線',
      message: '網路訊號不穩或已離線，暫時未能連線至雲端伺服器（恢復連線後將自動重新同步）',
      ...(rawCode ? { code: rawCode } : {}),
    };
  }

  const safeCode = /^[a-zA-Z0-9/_-]{2,48}$/.test(rawCode) ? rawCode : '';
  return {
    category: 'unknown',
    title: '雲端同步操作失敗',
    message: safeCode
      ? `雲端同步操作失敗（${safeCode}），請稍候重試或改用備用廣播連結`
      : '雲端同步操作失敗，請稍候重試或改用備用廣播連結',
    ...(safeCode ? { code: safeCode } : {}),
  };
}

export function formatLiveSyncErrorZh(err: unknown): string {
  return classifyLiveSyncError(err).message;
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
    appPromise = import('firebase/app')
      .then(({ getApps, initializeApp }) => {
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
      })
      .catch((err) => {
        appPromise = null;
        throw err;
      });
  }
  return appPromise;
}

export async function getFirebaseAuthLazy(): Promise<FirebaseAuthType> {
  if (!authPromise) {
    authPromise = Promise.all([getFirebaseAppLazy(), import('firebase/auth')])
      .then(async ([app, { getAuth }]) => {
        const auth = getAuth(app);
        if (typeof auth.authStateReady === 'function') {
          await auth.authStateReady();
        }
        return auth;
      })
      .catch((err) => {
        authPromise = null;
        throw err;
      });
  }
  return authPromise;
}

export async function getFirebaseDatabaseLazy(): Promise<FirebaseDatabaseType> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const app = await getFirebaseAppLazy();
      // Ensure Firebase Auth is initialized and persisted user tokens are warmed BEFORE getDatabase(app),
      // so RTDB's internal AuthTokenProvider does not open an unauthenticated WebSocket on cold start.
      try {
        const auth = await getFirebaseAuthLazy();
        if (auth.currentUser) {
          await auth.currentUser.getIdToken().catch(() => {});
        }
      } catch {
        // Non-fatal so unauthenticated public listeners can still attempt connection
      }
      const { getDatabase } = await import('firebase/database');
      return getDatabase(app);
    })().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

const activeStaffCleanups = new Set<() => void>();
let staffSignOutInProgress = false;
let lastStaffSignOutAtMs = 0;
let pendingStaffSignOutPromise: Promise<void> | null = null;

export function isStaffSignOutInProgress(): boolean {
  return staffSignOutInProgress;
}

export function isRecentStaffSignOut(windowMs = 1800): boolean {
  if (staffSignOutInProgress) return true;
  if (lastStaffSignOutAtMs <= 0) return false;
  return Date.now() - lastStaffSignOutAtMs < windowMs;
}

export async function waitForStaffSignOutIdle(): Promise<void> {
  if (pendingStaffSignOutPromise) {
    await pendingStaffSignOutPromise.catch(() => {});
  }
}

export function registerStaffRtdbCleanup(detach: () => void): () => void {
  activeStaffCleanups.add(detach);
  return () => {
    activeStaffCleanups.delete(detach);
  };
}

export async function ensureStaffAuthReady(options?: {
  allowedRoles?: readonly StaffCloudRole[];
}): Promise<
  | { ok: true; user: LiveAuthUser; role: StaffCloudRole }
  | { ok: false }
> {
  if (!isLiveSyncConfigured() || staffSignOutInProgress) {
    return { ok: false };
  }
  const allowedRoles = options?.allowedRoles ?? ['command', 'staff'];
  try {
    const auth = await getFirebaseAuthLazy();
    if (staffSignOutInProgress) {
      return { ok: false };
    }
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (staffSignOutInProgress) {
      return { ok: false };
    }
    const fbUser = auth.currentUser;
    const cleanEmail = typeof fbUser?.email === 'string' ? fbUser.email.trim() : '';
    if (!fbUser || fbUser.isAnonymous || !cleanEmail) {
      return { ok: false };
    }
    const user: LiveAuthUser = {
      uid: fbUser.uid,
      email: cleanEmail,
      isAnonymous: false,
    };
    const role = getStaffCloudRole(user);
    if (!allowedRoles.includes(role)) {
      return { ok: false };
    }
    await fbUser.getIdToken().catch(() => {});
    if (staffSignOutInProgress) {
      return { ok: false };
    }
    return {
      ok: true,
      user,
      role,
    };
  } catch {
    return { ok: false };
  }
}

export async function ensureCommandAuthReady(): Promise<
  | { ok: true; user: LiveAuthUser; role: StaffCloudRole }
  | { ok: false }
> {
  return ensureStaffAuthReady({ allowedRoles: ['command'] });
}

export async function ensureJailerOrCommandAuthReady(): Promise<
  | { ok: true; user: LiveAuthUser; role: StaffCloudRole }
  | { ok: false }
> {
  return ensureStaffAuthReady({ allowedRoles: ['command', 'jailer'] });
}

export async function ensureJailerOnlyAuthReady(): Promise<
  | { ok: true; user: LiveAuthUser; role: StaffCloudRole }
  | { ok: false }
> {
  return ensureStaffAuthReady({ allowedRoles: ['jailer'] });
}

export async function ensureAnyManagementAuthReady(): Promise<
  | { ok: true; user: LiveAuthUser; role: StaffCloudRole }
  | { ok: false }
> {
  return ensureStaffAuthReady({ allowedRoles: ['command', 'staff', 'jailer'] });
}

export async function ensureEditorOrCommandAuthReady(): Promise<
  | { ok: true; user: LiveAuthUser }
  | { ok: false }
> {
  if (!isLiveSyncConfigured() || staffSignOutInProgress) {
    return { ok: false };
  }
  try {
    const auth = await getFirebaseAuthLazy();
    if (staffSignOutInProgress) return { ok: false };
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (staffSignOutInProgress) return { ok: false };
    const fbUser = auth.currentUser;
    const cleanEmail = typeof fbUser?.email === 'string' ? fbUser.email.trim() : '';
    if (!fbUser || fbUser.isAnonymous || !cleanEmail) {
      return { ok: false };
    }
    const cfg = getFirebaseConfig();
    const lowerEmail = cleanEmail.toLowerCase();
    const commandEmail = cfg.defaultStaffEmail.trim().toLowerCase();
    const editorEmail = (cfg.defaultEditorEmail ?? 'editor@polar-village.hk').trim().toLowerCase();
    if (lowerEmail !== commandEmail && (!editorEmail || lowerEmail !== editorEmail)) {
      return { ok: false };
    }
    await fbUser.getIdToken().catch(() => {});
    if (staffSignOutInProgress) return { ok: false };
    return {
      ok: true,
      user: {
        uid: fbUser.uid,
        email: cleanEmail,
        isAnonymous: false,
      },
    };
  } catch {
    return { ok: false };
  }
}

export interface StaffRtdbNodeBinding {
  path: string;
  onSnapshot: (snap: import('firebase/database').DataSnapshot) => void;
  onError?: (err: unknown) => void;
}

export function subscribeStaffRtdbNodes(
  bindings: StaffRtdbNodeBinding[],
  onError?: (err: string) => void,
  options?: { allowedRoles?: readonly StaffCloudRole[] },
): () => void {
  if (!isLiveSyncConfigured() || bindings.length === 0) {
    return () => {};
  }

  const allowedRoles = options?.allowedRoles ?? ['command', 'staff'];
  let disposed = false;
  let unsubscribeAuth: (() => void) | null = null;
  let attachedUid: string | null = null;
  let erroredOut = false;
  const nodeCleanups: Array<() => void> = [];

  const detachNodes = () => {
    while (nodeCleanups.length > 0) {
      try {
        nodeCleanups.pop()?.();
      } catch {
        // ignore
      }
    }
    attachedUid = null;
    erroredOut = false;
  };

  const unregisterCleanup = registerStaffRtdbCleanup(detachNodes);

  const attachNodes = (
    auth: FirebaseAuthType,
    db: FirebaseDatabaseType,
    onValueFn: (typeof import('firebase/database'))['onValue'],
    refFn: (typeof import('firebase/database'))['ref'],
    fbUser: NonNullable<FirebaseAuthType['currentUser']>,
  ) => {
    if (disposed || staffSignOutInProgress) return;
    for (const binding of bindings) {
      let nodeDisposed = false;
      let receivedData = false;
      let retryCount = 0;
      let retryTimer: ReturnType<typeof setTimeout> | null = null;
      let currentUnsub: (() => void) | null = null;

      const clearRetry = () => {
        if (retryTimer !== null) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
      };

      const attachOne = () => {
        if (disposed || nodeDisposed || staffSignOutInProgress) return;
        try {
          currentUnsub?.();
        } catch {
          // ignore
        }
        currentUnsub = onValueFn(
          refFn(db, binding.path),
          (snap) => {
            if (disposed || nodeDisposed || staffSignOutInProgress) return;
            receivedData = true;
            retryCount = 0;
            clearRetry();
            binding.onSnapshot(snap);
          },
          (err) => {
            if (
              disposed ||
              nodeDisposed ||
              staffSignOutInProgress ||
              !auth.currentUser ||
              auth.currentUser.isAnonymous
            ) {
              nodeDisposed = true;
              clearRetry();
              try {
                currentUnsub?.();
              } catch {
                // ignore
              }
              return;
            }
            if (!receivedData && isFirebasePermissionDeniedError(err) && retryCount < 2) {
              const delayMs = retryCount === 0 ? 350 : 900;
              retryCount += 1;
              clearRetry();
              retryTimer = setTimeout(() => {
                retryTimer = null;
                if (
                  disposed ||
                  nodeDisposed ||
                  staffSignOutInProgress ||
                  !auth.currentUser ||
                  auth.currentUser.isAnonymous
                ) {
                  return;
                }
                void fbUser
                  .getIdToken()
                  .catch(() => {})
                  .finally(() => {
                    if (
                      !disposed &&
                      !nodeDisposed &&
                      !staffSignOutInProgress &&
                      auth.currentUser?.uid === fbUser.uid
                    ) {
                      attachOne();
                    }
                  });
              }, delayMs);
              return;
            }
            erroredOut = true;
            binding.onError?.(err);
            onError?.(formatLiveSyncErrorZh(err));
          },
        );
      };

      nodeCleanups.push(() => {
        nodeDisposed = true;
        clearRetry();
        try {
          currentUnsub?.();
        } catch {
          // ignore
        }
      });

      attachOne();
    }
  };

  void Promise.all([
    getFirebaseAuthLazy(),
    getFirebaseDatabaseLazy(),
    import('firebase/auth'),
    import('firebase/database'),
  ])
    .then(([auth, db, { onIdTokenChanged }, { onValue, ref }]) => {
      if (disposed) return;
      let generation = 0;

      unsubscribeAuth = onIdTokenChanged(auth, (fbUser) => {
        if (disposed) return;
        const cleanEmail = typeof fbUser?.email === 'string' ? fbUser.email.trim() : '';
        if (!fbUser || fbUser.isAnonymous || !cleanEmail || staffSignOutInProgress) {
          generation += 1;
          detachNodes();
          return;
        }
        const role = getStaffCloudRole({
          uid: fbUser.uid,
          email: cleanEmail,
          isAnonymous: false,
        });
        if (!allowedRoles.includes(role)) {
          generation += 1;
          detachNodes();
          return;
        }
        if (attachedUid === fbUser.uid && !erroredOut) {
          return;
        }
        const myGen = ++generation;
        detachNodes();
        attachedUid = fbUser.uid;
        erroredOut = false;
        void fbUser
          .getIdToken()
          .catch(() => {})
          .finally(() => {
            if (disposed || generation !== myGen || staffSignOutInProgress) return;
            attachNodes(auth, db, onValue, ref, fbUser);
          });
      });
    })
    .catch((err) => {
      if (!disposed && !isRecentStaffSignOut()) {
        onError?.(formatLiveSyncErrorZh(err));
      }
    });

  return () => {
    disposed = true;
    unregisterCleanup();
    try {
      unsubscribeAuth?.();
    } catch {
      // ignore
    }
    detachNodes();
  };
}

export interface AuthedRtdbValueOptions {
  path: string | ((uid: string) => string);
  ensureAuth: () => Promise<
    | { ok: true; uid: string }
    | { ok: false; error: string; reason?: string }
  >;
  onPermissionDeniedRecover?: () => Promise<void> | void;
  onSnapshot: (snap: import('firebase/database').DataSnapshot) => void;
  onError?: (err: unknown) => void;
  onAuthFailure?: (res: { error: string; reason?: string }) => void;
  retryOnInitialPermissionDenied?: boolean;
}

/**
 * Races a Firebase promise against a hard timeout so half-open mobile WebSockets
 * never leave UI actions spinning indefinitely.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 10000,
  timeoutMessage = 'network: 雲端連線逾時，請檢查網路訊號後重試',
): Promise<T> {
  const safeMs = Math.max(500, Math.floor(Number.isFinite(timeoutMs) ? timeoutMs : 10000));
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(timeoutMessage));
        }, safeMs);
      }),
    ]);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }
}

let pendingReconnectPromise: Promise<void> | null = null;
let lastReconnectAtMs = 0;

/**
 * Forces Firebase RTDB to tear down a potentially half-open mobile WebSocket
 * and establish a fresh connection (`goOffline` → short pause → `goOnline`).
 */
export async function forceReconnectRtdb(force = false): Promise<void> {
  if (!isLiveSyncConfigured()) return;
  const now = Date.now();
  if (!force && now - lastReconnectAtMs < 2000) {
    return pendingReconnectPromise ?? undefined;
  }
  if (pendingReconnectPromise) return pendingReconnectPromise;

  lastReconnectAtMs = now;
  pendingReconnectPromise = (async () => {
    try {
      const [db, { goOffline, goOnline }] = await Promise.all([
        getFirebaseDatabaseLazy(),
        import('firebase/database'),
      ]);
      goOffline(db);
      await new Promise<void>((resolve) => setTimeout(resolve, 150));
      goOnline(db);
    } catch {
      // Non-fatal: Firebase SDK continues its own reconnect loop
    } finally {
      pendingReconnectPromise = null;
    }
  })();

  return pendingReconnectPromise;
}

export function subscribeAuthedRtdbValue(options: AuthedRtdbValueOptions): () => void {
  if (!isLiveSyncConfigured()) {
    return () => {};
  }

  let disposed = false;
  let unsubValue: (() => void) | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let authRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let authRetryAttempt = 0;
  let onlineHandler: (() => void) | null = null;
  let visibilityHandler: (() => void) | null = null;

  const clearRetryTimer = () => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const clearAuthRetryTimer = () => {
    if (authRetryTimer !== null) {
      clearTimeout(authRetryTimer);
      authRetryTimer = null;
    }
  };

  const clearOnlineListener = () => {
    if (onlineHandler && typeof window !== 'undefined') {
      window.removeEventListener('online', onlineHandler);
      onlineHandler = null;
    }
    if (visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', visibilityHandler);
      visibilityHandler = null;
    }
  };

  const start = () => {
    if (disposed) return;
    clearAuthRetryTimer();
    void (async () => {
      await waitForStaffSignOutIdle();
      if (disposed) return;
      const authRes = await options.ensureAuth();
      if (disposed) return;
      if (!authRes.ok) {
        if (options.onAuthFailure) {
          options.onAuthFailure(authRes);
        } else {
          options.onError?.(new Error(authRes.error));
        }
        if (authRes.reason === 'network') {
          authRetryAttempt += 1;
          const backoffMs = Math.min(20000, 3000 * Math.pow(2, Math.min(3, authRetryAttempt - 1)));
          clearAuthRetryTimer();
          authRetryTimer = setTimeout(() => {
            authRetryTimer = null;
            if (!disposed) start();
          }, backoffMs);

          if (typeof window !== 'undefined') {
            clearOnlineListener();
            onlineHandler = () => {
              clearOnlineListener();
              if (!disposed) {
                authRetryAttempt = 0;
                start();
              }
            };
            window.addEventListener('online', onlineHandler);
          }
          if (typeof document !== 'undefined') {
            visibilityHandler = () => {
              if (document.visibilityState === 'visible' && !disposed) {
                clearOnlineListener();
                authRetryAttempt = 0;
                start();
              }
            };
            document.addEventListener('visibilitychange', visibilityHandler);
          }
        }
        return;
      }
      authRetryAttempt = 0;
      clearOnlineListener();

      const targetPath =
        typeof options.path === 'function' ? options.path(authRes.uid) : options.path;
      const [auth, db, { onValue, ref }] = await Promise.all([
        getFirebaseAuthLazy(),
        getFirebaseDatabaseLazy(),
        import('firebase/database'),
      ]);
      if (disposed) return;

      await auth.currentUser?.getIdToken().catch(() => {});
      if (disposed) return;

      let receivedData = false;
      let retryCount = 0;

      const attach = () => {
        if (disposed) return;
        try {
          unsubValue?.();
        } catch {
          // ignore
        }
        unsubValue = onValue(
          ref(db, targetPath),
          (snap) => {
            if (disposed) return;
            receivedData = true;
            retryCount = 0;
            clearRetryTimer();
            options.onSnapshot(snap);
          },
          (err) => {
            if (disposed || staffSignOutInProgress) return;
            const shouldRetry =
              options.retryOnInitialPermissionDenied !== false &&
              isFirebasePermissionDeniedError(err) &&
              retryCount < 3 &&
              (retryCount < 2 || (!receivedData && isRecentStaffSignOut()));
            if (shouldRetry) {
              retryCount += 1;
              const delayMs = retryCount === 1 ? 350 : 900;
              clearRetryTimer();
              retryTimer = setTimeout(() => {
                retryTimer = null;
                if (disposed || staffSignOutInProgress) return;
                void (async () => {
                  try {
                    await options.onPermissionDeniedRecover?.();
                  } catch {
                    // ignore recovery errors and let retry proceed
                  }
                  if (disposed || staffSignOutInProgress) return;
                  if (auth.currentUser) {
                    await auth.currentUser.getIdToken(true).catch(() => {});
                  }
                  if (!disposed && !staffSignOutInProgress) {
                    attach();
                  }
                })();
              }, delayMs);
              return;
            }
            if (isFirebasePermissionDeniedError(err) && isRecentStaffSignOut()) {
              return;
            }
            options.onError?.(err);
          },
        );
      };

      attach();
    })().catch((err) => {
      if (!disposed && !isRecentStaffSignOut()) {
        options.onError?.(err);
      }
    });
  };

  start();

  return () => {
    disposed = true;
    clearRetryTimer();
    clearAuthRetryTimer();
    clearOnlineListener();
    try {
      unsubValue?.();
    } catch {
      // ignore
    }
  };
}

export async function runTransactionWithLiveSeed(
  targetRef: import('firebase/database').DatabaseReference,
  transactionUpdate: (currentData: unknown) => unknown,
  options?: { applyLocally?: boolean; seedTimeoutMs?: number },
): Promise<import('firebase/database').TransactionResult> {
  const { onValue, runTransaction } = await import('firebase/database');
  const timeoutMs = Math.max(1500, options?.seedTimeoutMs ?? 12000);
  let unsubSeed: () => void = () => {};
  let timer: ReturnType<typeof setTimeout> | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (err?: unknown) => {
        if (settled) return;
        settled = true;
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        if (err !== undefined) {
          reject(err);
        } else {
          resolve();
        }
      };

      timer = setTimeout(() => {
        finish(new Error('network: 雲端資料讀取逾時，請檢查網路連線後重試'));
      }, timeoutMs);

      unsubSeed = onValue(
        targetRef,
        () => {
          finish();
        },
        (err) => {
          finish(err);
        },
      );
    });

    return await runTransaction(targetRef, transactionUpdate, {
      applyLocally: options?.applyLocally ?? true,
    });
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    try {
      unsubSeed();
    } catch {
      // ignore
    }
  }
}

export function subscribeLiveState(callbacks: LiveSyncCallbacks): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onStatus('unconfigured');
    callbacks.onError?.(null);
    return () => {};
  }

  let disposed = false;
  let hasConnectedOnce = false;
  let isConnected = false;
  let liveStateError: string | null = null;
  let connectGraceTimer: ReturnType<typeof setTimeout> | null = null;
  const unsubscribers: Array<() => void> = [];

  const clearGraceTimer = () => {
    if (connectGraceTimer !== null) {
      clearTimeout(connectGraceTimer);
      connectGraceTimer = null;
    }
  };

  const initiallyOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (initiallyOffline) {
    callbacks.onStatus('offline');
    callbacks.onError?.('目前裝置已離線，恢復網路後將自動連線並同步');
  } else {
    callbacks.onStatus('connecting');
    callbacks.onError?.(null);
    connectGraceTimer = setTimeout(() => {
      connectGraceTimer = null;
      if (disposed || hasConnectedOnce) return;
      callbacks.onStatus('offline');
      if (!liveStateError) {
        callbacks.onError?.('暫時未能連線至雲端資料庫，請檢查網路訊號或 Firebase 設定（系統會持續自動重連）');
      }
    }, 6000);
  }

  if (typeof window !== 'undefined') {
    let lastHiddenAtMs = 0;
    const onOffline = () => {
      if (disposed) return;
      isConnected = false;
      clearGraceTimer();
      callbacks.onStatus('offline');
      if (!liveStateError) {
        callbacks.onError?.('目前裝置已離線，恢復網路後將自動連線並同步');
      }
    };
    const onOnline = () => {
      if (disposed || isConnected) return;
      callbacks.onStatus('connecting');
      if (!liveStateError) {
        callbacks.onError?.(null);
      }
      void forceReconnectRtdb();
    };
    const onVisibilityOrPageShow = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        lastHiddenAtMs = Date.now();
        return;
      }
      const hiddenDurationMs = lastHiddenAtMs > 0 ? Date.now() - lastHiddenAtMs : 0;
      lastHiddenAtMs = 0;
      const networkAvailable = typeof navigator === 'undefined' || navigator.onLine !== false;
      if (networkAvailable && (!isConnected || hiddenDurationMs >= 15000)) {
        if (!isConnected) {
          callbacks.onStatus('connecting');
        }
        void forceReconnectRtdb();
      }
    };
    const watchdogId = window.setInterval(() => {
      if (disposed || isConnected) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      void forceReconnectRtdb();
    }, 15000);

    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    window.addEventListener('pageshow', onVisibilityOrPageShow);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityOrPageShow);
    }
    unsubscribers.push(() => {
      window.clearInterval(watchdogId);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pageshow', onVisibilityOrPageShow);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityOrPageShow);
      }
    });
  }

  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;

      const unsubConnected = onValue(ref(db, '.info/connected'), (snap) => {
        if (disposed) return;
        const connected = snap.val() === true;
        isConnected = connected;
        if (connected) {
          hasConnectedOnce = true;
          clearGraceTimer();
          callbacks.onStatus('connected');
          callbacks.onError?.(liveStateError);
          return;
        }
        if (hasConnectedOnce) {
          callbacks.onStatus('offline');
          callbacks.onError?.(liveStateError ?? '與雲端資料庫連線中斷，正在嘗試自動重連…');
        } else if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          clearGraceTimer();
          callbacks.onStatus('offline');
          callbacks.onError?.(liveStateError ?? '目前裝置已離線，恢復網路後將自動連線並同步');
        }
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
          liveStateError = null;
          callbacks.onError?.(null);
          callbacks.onState(parseCloudLiveState(snap.val()));
        },
        (err) => {
          if (disposed) return;
          if (isFirebasePermissionDeniedError(err) && isRecentStaffSignOut()) {
            return;
          }
          liveStateError = formatLiveSyncErrorZh(err);
          callbacks.onError?.(liveStateError);
          if (!hasConnectedOnce) {
            clearGraceTimer();
            callbacks.onStatus('offline');
          }
        },
      );
      unsubscribers.push(unsubState);
    })
    .catch((err) => {
      if (!disposed) {
        if (isFirebasePermissionDeniedError(err) && isRecentStaffSignOut()) {
          return;
        }
        clearGraceTimer();
        callbacks.onStatus('offline');
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      }
    });

  return () => {
    disposed = true;
    clearGraceTimer();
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
        const cleanEmail = typeof fbUser?.email === 'string' ? fbUser.email.trim() : '';
        if (fbUser && !fbUser.isAnonymous && cleanEmail) {
          onUser({
            uid: fbUser.uid,
            email: cleanEmail,
            isAnonymous: false,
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
    await cred.user.getIdToken().catch(() => {});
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
  if (pendingStaffSignOutPromise) {
    return pendingStaffSignOutPromise;
  }
  staffSignOutInProgress = true;
  // Synchronously detach all active staff RTDB listeners BEFORE calling Firebase signOut()
  // so no live listener emits PERMISSION_DENIED during the auth transition.
  for (const detach of Array.from(activeStaffCleanups)) {
    try {
      detach();
    } catch {
      // ignore
    }
  }
  if (!isLiveSyncConfigured()) {
    lastStaffSignOutAtMs = Date.now();
    staffSignOutInProgress = false;
    return;
  }
  pendingStaffSignOutPromise = (async () => {
    try {
      const [auth, { signOut }] = await Promise.all([getFirebaseAuthLazy(), import('firebase/auth')]);
      await signOut(auth);
      if (typeof auth.authStateReady === 'function') {
        await auth.authStateReady();
      }
    } catch {
      // ignore
    } finally {
      lastStaffSignOutAtMs = Date.now();
      staffSignOutInProgress = false;
      pendingStaffSignOutPromise = null;
    }
  })();
  return pendingStaffSignOutPromise;
}

export async function publishCloudLiveState(
  nextState: CloudLiveState,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再同步到全場' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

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
    if (
      typeof nextState.resetEpochMs === 'number' &&
      Number.isFinite(nextState.resetEpochMs) &&
      nextState.resetEpochMs > 0
    ) {
      payload.resetEpochMs = Math.floor(nextState.resetEpochMs);
    }

    await update(ref(db, LIVE_STATE_PATH), payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

function clampInt(val: unknown, min: number, max: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.min(max, Math.floor(num)));
}

function sanitizeUpdatedBy(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, 32) : undefined;
}

export type DuskNightKey = 'n1' | 'n2' | 'n3';

export const DEFAULT_DUSK_BEDS_PER_HOUSE = 3;
export const MIN_DUSK_BEDS = 0;
export const MAX_DUSK_BEDS = 20;

export interface CloudDuskHouse {
  attendance: number;
  minBid: number;
  beds?: number;
  updatedAtMs: number;
  updatedBy?: string;
}

export interface CloudDuskNight {
  bedsPerHouse: number;
  bedsUpdatedAtMs?: number;
  bedsUpdatedBy?: string;
  houses: Partial<Record<1 | 2 | 3 | 4 | 5, CloudDuskHouse>>;
}

export type CloudDuskAuctions = Partial<Record<DuskNightKey, CloudDuskNight>>;

const VALID_NIGHT_KEYS: readonly DuskNightKey[] = ['n1', 'n2', 'n3'];
const HOUSE_IDS = [1, 2, 3, 4, 5] as const;

export function parseCloudDuskAuctions(raw: unknown): CloudDuskAuctions | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rootObj = raw as Record<string, unknown>;
  const result: CloudDuskAuctions = {};
  let hasAnyNight = false;

  for (const nk of VALID_NIGHT_KEYS) {
    const rawNight = rootObj[nk];
    if (!rawNight || typeof rawNight !== 'object' || Array.isArray(rawNight)) continue;
    const nightObj = rawNight as Record<string, unknown>;
    const bedsPerHouse =
      typeof nightObj.bedsPerHouse === 'number' && Number.isFinite(nightObj.bedsPerHouse)
        ? clampInt(nightObj.bedsPerHouse, MIN_DUSK_BEDS, MAX_DUSK_BEDS)
        : DEFAULT_DUSK_BEDS_PER_HOUSE;
    const bedsUpdatedAtMs =
      typeof nightObj.bedsUpdatedAtMs === 'number' && Number.isFinite(nightObj.bedsUpdatedAtMs)
        ? Math.max(0, Math.floor(nightObj.bedsUpdatedAtMs))
        : undefined;
    const bedsUpdatedBy = sanitizeUpdatedBy(nightObj.bedsUpdatedBy);

    const houses: Partial<Record<1 | 2 | 3 | 4 | 5, CloudDuskHouse>> = {};
    const rawHouses = nightObj.houses;
    const isHouseCollection = Boolean(rawHouses && typeof rawHouses === 'object');

    for (const hid of HOUSE_IDS) {
      const hRaw = isHouseCollection
        ? Array.isArray(rawHouses)
          ? rawHouses[hid]
          : (rawHouses as Record<string, unknown>)[String(hid)]
        : undefined;
      if (!hRaw || typeof hRaw !== 'object' || Array.isArray(hRaw)) continue;
      const hObj = hRaw as Record<string, unknown>;
      const updatedBy = sanitizeUpdatedBy(hObj.updatedBy);
      const hasCustomBeds = typeof hObj.beds === 'number' && Number.isFinite(hObj.beds);
      houses[hid] = {
        attendance: clampInt(hObj.attendance, 0, 99),
        minBid: clampInt(hObj.minBid, 0, 999),
        ...(hasCustomBeds ? { beds: clampInt(hObj.beds, MIN_DUSK_BEDS, MAX_DUSK_BEDS) } : {}),
        updatedAtMs:
          typeof hObj.updatedAtMs === 'number' && Number.isFinite(hObj.updatedAtMs)
            ? Math.max(0, Math.floor(hObj.updatedAtMs))
            : 0,
        ...(updatedBy ? { updatedBy } : {}),
      };
    }

    hasAnyNight = true;
    result[nk] = {
      bedsPerHouse,
      ...(bedsUpdatedAtMs !== undefined ? { bedsUpdatedAtMs } : {}),
      ...(bedsUpdatedBy ? { bedsUpdatedBy } : {}),
      houses,
    };
  }

  return hasAnyNight ? result : null;
}

export function subscribeDuskAuctions(callbacks: {
  onData: (data: CloudDuskAuctions | null) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onData(null);
    return () => {};
  }

  return subscribeStaffRtdbNodes(
    [
      {
        path: DUSK_AUCTIONS_PATH,
        onSnapshot: (snap) => {
          callbacks.onData(parseCloudDuskAuctions(snap.val()));
        },
      },
    ],
    callbacks.onError,
    { allowedRoles: ['command', 'staff', 'jailer'] },
  );
}

export async function publishDuskHouseUpdate(params: {
  nightKey: DuskNightKey;
  houseId: 1 | 2 | 3 | 4 | 5;
  attendance: number;
  minBid: number;
  beds?: number;
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const staffAuth = await ensureAnyManagementAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再同步煙囪屋數據' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const cleanUpdatedBy = sanitizeUpdatedBy(params.updatedBy);
    const payload: Record<string, unknown> = {
      attendance: clampInt(params.attendance, 0, 99),
      minBid: clampInt(params.minBid, 0, 999),
      updatedAtMs: Math.max(0, Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now())),
    };
    if (params.beds !== undefined) {
      payload.beds = clampInt(params.beds, MIN_DUSK_BEDS, MAX_DUSK_BEDS);
    }
    if (cleanUpdatedBy) {
      payload.updatedBy = cleanUpdatedBy;
    }

    await update(ref(db, `${DUSK_AUCTIONS_PATH}/${params.nightKey}/houses/${params.houseId}`), payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function publishDuskBedsUpdate(params: {
  nightKey: DuskNightKey;
  bedsPerHouse: number;
  clearPerHouseOverrides?: boolean;
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const staffAuth = await ensureAnyManagementAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再同步床位設定' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const cleanUpdatedBy = sanitizeUpdatedBy(params.updatedBy);
    const safeBeds = clampInt(params.bedsPerHouse, MIN_DUSK_BEDS, MAX_DUSK_BEDS);
    const payload: Record<string, unknown> = {
      bedsPerHouse: safeBeds,
      bedsUpdatedAtMs: Math.max(
        0,
        Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now()),
      ),
    };
    if (cleanUpdatedBy) {
      payload.bedsUpdatedBy = cleanUpdatedBy;
    }
    if (params.clearPerHouseOverrides !== false) {
      for (const hid of HOUSE_IDS) {
        payload[`houses/${hid}/beds`] = null;
      }
    }

    await update(ref(db, `${DUSK_AUCTIONS_PATH}/${params.nightKey}`), payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function resetCloudDuskNight(params: {
  nightKey: DuskNightKey;
  bedsPerHouse: number;
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const staffAuth = await ensureStaffAuthReady({ allowedRoles: ['command', 'staff'] });
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入關主或總控雲端帳號後再清空本晚雲端紀錄' };
    }
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const cleanUpdatedBy = sanitizeUpdatedBy(params.updatedBy);
    const nowMs = Math.max(0, Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now()));
    const safeBeds = clampInt(params.bedsPerHouse, MIN_DUSK_BEDS, MAX_DUSK_BEDS);
    const houses: Record<string, Record<string, unknown>> = {};
    for (const hid of HOUSE_IDS) {
      houses[String(hid)] = {
        attendance: 0,
        minBid: 0,
        updatedAtMs: 0,
      };
    }

    const payload: Record<string, unknown> = {
      bedsPerHouse: safeBeds,
      bedsUpdatedAtMs: nowMs,
      ...(cleanUpdatedBy ? { bedsUpdatedBy: cleanUpdatedBy } : {}),
      houses,
    };

    await set(ref(db, `${DUSK_AUCTIONS_PATH}/${params.nightKey}`), payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function clearAllDuskAuctionsInCloud(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  if (!isLiveSyncConfigured()) {
    return { ok: true };
  }
  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空煙囪屋拍賣紀錄' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await remove(ref(db, DUSK_AUCTIONS_PATH));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export type OfficialWinnerMode = 'auto' | 'red' | 'blue';

export interface CloudPlayerScore {
  playerId: string;
  playerName: string;
  playerGroup: string;
  faction: TeamFaction;
  teamWon: boolean;
  boardedSled: boolean;
  honorStickers: number;
  remainingCoins: number;
  premiumGifts: number;
  lostLoreFragments: number;
  coalCards: number;
  updatedAtMs: number;
}

export interface CloudScoreReview {
  verified: boolean;
  wokeSanta: boolean;
  redNoseFromRed: boolean;
  redNoseFromBlue: boolean;
  updatedAtMs: number;
  updatedBy?: string;
}

export interface CloudScoreReviewsState {
  officialWinner: OfficialWinnerMode;
  metaUpdatedAtMs?: number;
  metaUpdatedBy?: string;
  players: Record<string, CloudScoreReview>;
}

export interface EvaluatedPlayerScore {
  entry: CloudPlayerScore;
  review: CloudScoreReview | null;
  effectiveFaction: TeamFaction;
  effectiveTeamWon: boolean;
  effectiveBoardedSled: boolean;
  score: PlayerScoreResult;
  verified: boolean;
}

const PLAYER_SCORE_ID_RE = /^pv_[a-zA-Z0-9_-]{9,33}$/;

export function isValidPlayerScoreId(id: string): boolean {
  return typeof id === 'string' && PLAYER_SCORE_ID_RE.test(id);
}

export function sanitizePlayerScoreSubmission(
  raw: Omit<CloudPlayerScore, 'playerId' | 'updatedAtMs'> & {
    updatedAtMs?: number;
    playerId?: string;
  },
): Omit<CloudPlayerScore, 'playerId'> | null {
  const playerName = typeof raw.playerName === 'string' ? raw.playerName.trim().slice(0, 32) : '';
  if (!playerName) return null;

  const playerGroup = typeof raw.playerGroup === 'string' ? raw.playerGroup.trim().slice(0, 24) : '';
  const faction: TeamFaction = raw.faction === 'blue' ? 'blue' : 'red';
  const boardedSled = faction === 'red' ? Boolean(raw.boardedSled) : false;
  const updatedAtMs =
    typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
      ? Math.max(0, Math.floor(raw.updatedAtMs))
      : Date.now();

  return {
    playerName,
    playerGroup,
    faction,
    teamWon: Boolean(raw.teamWon),
    boardedSled,
    honorStickers: clampInt(raw.honorStickers, 0, 999),
    remainingCoins: clampInt(raw.remainingCoins, 0, 999),
    premiumGifts: clampInt(raw.premiumGifts, 0, 999),
    lostLoreFragments: clampInt(raw.lostLoreFragments, 0, 99),
    coalCards: clampInt(raw.coalCards, 0, 99),
    updatedAtMs,
  };
}

export function parseCloudPlayerScores(raw: unknown): CloudPlayerScore[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const entries = Object.entries(raw as Record<string, unknown>);
  const out: CloudPlayerScore[] = [];

  for (const [playerId, val] of entries) {
    if (!isValidPlayerScoreId(playerId)) continue;
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;
    const sanitized = sanitizePlayerScoreSubmission({
      playerName: typeof obj.playerName === 'string' ? obj.playerName : '',
      playerGroup: typeof obj.playerGroup === 'string' ? obj.playerGroup : '',
      faction: obj.faction === 'blue' ? 'blue' : 'red',
      teamWon: Boolean(obj.teamWon),
      boardedSled: Boolean(obj.boardedSled),
      honorStickers: typeof obj.honorStickers === 'number' ? obj.honorStickers : Number(obj.honorStickers),
      remainingCoins: typeof obj.remainingCoins === 'number' ? obj.remainingCoins : Number(obj.remainingCoins),
      premiumGifts: typeof obj.premiumGifts === 'number' ? obj.premiumGifts : Number(obj.premiumGifts),
      lostLoreFragments:
        typeof obj.lostLoreFragments === 'number' ? obj.lostLoreFragments : Number(obj.lostLoreFragments),
      coalCards: typeof obj.coalCards === 'number' ? obj.coalCards : Number(obj.coalCards),
      updatedAtMs: typeof obj.updatedAtMs === 'number' ? obj.updatedAtMs : 0,
    });
    if (!sanitized) continue;
    out.push({
      playerId,
      ...sanitized,
    });
  }

  return out;
}

export function parseCloudScoreReviews(raw: unknown): CloudScoreReviewsState {
  const empty: CloudScoreReviewsState = { officialWinner: 'auto', players: {} };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return empty;
  const obj = raw as Record<string, unknown>;

  const officialWinner: OfficialWinnerMode =
    obj.officialWinner === 'red' || obj.officialWinner === 'blue' ? obj.officialWinner : 'auto';
  const metaUpdatedAtMs =
    typeof obj.metaUpdatedAtMs === 'number' && Number.isFinite(obj.metaUpdatedAtMs)
      ? Math.max(0, Math.floor(obj.metaUpdatedAtMs))
      : undefined;
  const metaUpdatedBy = sanitizeUpdatedBy(obj.metaUpdatedBy);

  const players: Record<string, CloudScoreReview> = {};
  const rawPlayers =
    obj.players && typeof obj.players === 'object' && !Array.isArray(obj.players)
      ? (obj.players as Record<string, unknown>)
      : {};

  for (const [playerId, revRaw] of Object.entries(rawPlayers)) {
    if (!isValidPlayerScoreId(playerId)) continue;
    if (!revRaw || typeof revRaw !== 'object' || Array.isArray(revRaw)) continue;
    const revObj = revRaw as Record<string, unknown>;
    const redNoseFromRed = Boolean(revObj.redNoseFromRed);
    const redNoseFromBlue = !redNoseFromRed && Boolean(revObj.redNoseFromBlue);
    const updatedBy = sanitizeUpdatedBy(revObj.updatedBy);
    players[playerId] = {
      verified: Boolean(revObj.verified),
      wokeSanta: Boolean(revObj.wokeSanta),
      redNoseFromRed,
      redNoseFromBlue,
      updatedAtMs:
        typeof revObj.updatedAtMs === 'number' && Number.isFinite(revObj.updatedAtMs)
          ? Math.max(0, Math.floor(revObj.updatedAtMs))
          : 0,
      ...(updatedBy ? { updatedBy } : {}),
    };
  }

  return {
    officialWinner,
    ...(metaUpdatedAtMs !== undefined ? { metaUpdatedAtMs } : {}),
    ...(metaUpdatedBy ? { metaUpdatedBy } : {}),
    players,
  };
}

export function evaluateSubmittedPlayerScore(
  entry: CloudPlayerScore,
  review: CloudScoreReview | undefined,
  officialWinner: OfficialWinnerMode,
): EvaluatedPlayerScore {
  const redNoseFromRed = Boolean(review?.redNoseFromRed);
  const redNoseFromBlue = !redNoseFromRed && Boolean(review?.redNoseFromBlue);
  const effectiveFaction: TeamFaction = redNoseFromRed ? 'blue' : entry.faction;
  const effectiveTeamWon =
    officialWinner === 'auto' ? entry.teamWon : effectiveFaction === officialWinner;
  const effectiveBoardedSled = effectiveFaction === 'red' ? entry.boardedSled : false;

  const score = calculatePlayerScore({
    faction: effectiveFaction,
    teamWon: effectiveTeamWon,
    boardedSled: effectiveBoardedSled,
    honorStickers: entry.honorStickers,
    remainingCoins: entry.remainingCoins,
    premiumGifts: entry.premiumGifts,
    lostLoreFragments: entry.lostLoreFragments,
    coalCards: entry.coalCards,
    wokeSanta: Boolean(review?.wokeSanta),
    redNoseFromRed,
    redNoseFromBlue,
  });

  return {
    entry,
    review: review ?? null,
    effectiveFaction,
    effectiveTeamWon,
    effectiveBoardedSled,
    score,
    verified: Boolean(review?.verified),
  };
}

export function sortEvaluatedPlayerScores(list: EvaluatedPlayerScore[]): EvaluatedPlayerScore[] {
  return [...list].sort((a, b) => {
    if (a.score.eligibleForMainRanking !== b.score.eligibleForMainRanking) {
      return a.score.eligibleForMainRanking ? -1 : 1;
    }
    if (b.score.finalScore !== a.score.finalScore) {
      return b.score.finalScore - a.score.finalScore;
    }
    if (b.score.rawScore !== a.score.rawScore) {
      return b.score.rawScore - a.score.rawScore;
    }
    if (a.entry.updatedAtMs !== b.entry.updatedAtMs) {
      return a.entry.updatedAtMs - b.entry.updatedAtMs;
    }
    return a.entry.playerName.localeCompare(b.entry.playerName, 'zh-Hant');
  });
}

export function subscribePlayerScoresAndReviews(callbacks: {
  onScores: (scores: CloudPlayerScore[]) => void;
  onReviews: (reviews: CloudScoreReviewsState) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onScores([]);
    callbacks.onReviews({ officialWinner: 'auto', players: {} });
    return () => {};
  }

  return subscribeStaffRtdbNodes(
    [
      {
        path: PLAYER_SCORES_PATH,
        onSnapshot: (snap) => {
          callbacks.onScores(parseCloudPlayerScores(snap.val()));
        },
      },
      {
        path: SCORE_REVIEWS_PATH,
        onSnapshot: (snap) => {
          callbacks.onReviews(parseCloudScoreReviews(snap.val()));
        },
      },
    ],
    callbacks.onError,
  );
}

export async function updateScoreReviewInCloud(params: {
  playerId: string;
  review: CloudScoreReview;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  if (!isValidPlayerScoreId(params.playerId)) {
    return { ok: false, error: '玩家識別碼格式無效' };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再核實分數' };
    }
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const redNoseFromRed = Boolean(params.review.redNoseFromRed);
    const redNoseFromBlue = !redNoseFromRed && Boolean(params.review.redNoseFromBlue);
    const cleanUpdatedBy = sanitizeUpdatedBy(params.review.updatedBy);
    const payload: Record<string, unknown> = {
      verified: Boolean(params.review.verified),
      wokeSanta: Boolean(params.review.wokeSanta),
      redNoseFromRed,
      redNoseFromBlue,
      updatedAtMs: Math.max(
        0,
        Math.floor(Number.isFinite(params.review.updatedAtMs) ? params.review.updatedAtMs : Date.now()),
      ),
    };
    if (cleanUpdatedBy) {
      payload.updatedBy = cleanUpdatedBy;
    }

    await set(ref(db, `${SCORE_REVIEWS_PATH}/players/${params.playerId}`), payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function updateOfficialWinnerInCloud(params: {
  officialWinner: OfficialWinnerMode;
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再切換勝方判定' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const cleanUpdatedBy = sanitizeUpdatedBy(params.updatedBy);
    const payload: Record<string, unknown> = {
      officialWinner:
        params.officialWinner === 'red' || params.officialWinner === 'blue' ? params.officialWinner : 'auto',
      metaUpdatedAtMs: Math.max(
        0,
        Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now()),
      ),
    };
    if (cleanUpdatedBy) {
      payload.metaUpdatedBy = cleanUpdatedBy;
    }

    await update(ref(db, SCORE_REVIEWS_PATH), payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function deletePlayerScoreInCloud(
  playerId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  if (!isValidPlayerScoreId(playerId)) {
    return { ok: false, error: '玩家識別碼格式無效' };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    await update(ref(db), {
      [`${PLAYER_SCORES_PATH}/${playerId}`]: null,
      [`${SCORE_REVIEWS_PATH}/players/${playerId}`]: null,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function clearAllPlayerScoresInCloud(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空全部雲端分數' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    await Promise.all([remove(ref(db, PLAYER_SCORES_PATH)), remove(ref(db, SCORE_REVIEWS_PATH))]);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
