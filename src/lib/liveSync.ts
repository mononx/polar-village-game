import { getFirebaseConfig, isLiveSyncConfigured } from './firebaseConfig';
import { sanitizeLiveClock, type LiveClockState } from './gameClock';
import {
  calculatePlayerScore,
  type PlayerScoreResult,
  type TeamFaction,
} from './scoring';

export type LiveConnectionStatus = 'unconfigured' | 'connecting' | 'connected' | 'offline';
export type StaffCloudRole = 'none' | 'staff' | 'command';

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

export function getStaffCloudRole(
  user: LiveAuthUser | null,
  commandEmail = getFirebaseConfig().defaultStaffEmail,
): StaffCloudRole {
  if (!user) return 'none';
  return user.email.trim().toLowerCase() === commandEmail.trim().toLowerCase() ? 'command' : 'staff';
}

export function canStaffCollaborate(params: {
  syncConfigured: boolean;
  cloudRole: StaffCloudRole;
}): boolean {
  return !params.syncConfigured || params.cloudRole === 'command' || params.cloudRole === 'staff';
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
    return '嘗試次數過多，請稍候再登入雲端帳號';
  }
  if (rawCode === 'auth/network-request-failed' || combined.toLowerCase().includes('network')) {
    return '網路訊號不穩，未能連線至雲端伺服器';
  }
  if (
    rawCode === 'PERMISSION_DENIED' ||
    combined.toUpperCase().includes('PERMISSION_DENIED') ||
    combined.toLowerCase().includes('permission_denied')
  ) {
    return '此帳號沒有寫入權限，請確認已登入對應的工作人員／總控帳號並套用最新安全規則';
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

export async function getFirebaseDatabaseLazy(): Promise<FirebaseDatabaseType> {
  if (!dbPromise) {
    dbPromise = Promise.all([getFirebaseAppLazy(), import('firebase/database')]).then(
      ([app, { getDatabase }]) => getDatabase(app),
    );
  }
  return dbPromise;
}

export async function getFirebaseAuthLazy(): Promise<FirebaseAuthType> {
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

function clampInt(val: unknown, min: number, max: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.min(max, Math.floor(num)));
}

function sanitizeUpdatedBy(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, 32) : undefined;
}

export type DuskNightKey = 'n1' | 'n2' | 'n3';

export interface CloudDuskHouse {
  attendance: number;
  minBid: number;
  updatedAtMs: number;
  updatedBy?: string;
}

export interface CloudDuskNight {
  bedsPerHouse: 3 | 4;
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
    const bedsPerHouse: 3 | 4 = nightObj.bedsPerHouse === 3 ? 3 : 4;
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
      houses[hid] = {
        attendance: clampInt(hObj.attendance, 0, 99),
        minBid: clampInt(hObj.minBid, 0, 999),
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

  let disposed = false;
  let unsubscribe: (() => void) | null = null;

  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;
      unsubscribe = onValue(
        ref(db, DUSK_AUCTIONS_PATH),
        (snap) => {
          if (disposed) return;
          callbacks.onData(parseCloudDuskAuctions(snap.val()));
        },
        (err) => {
          if (disposed) return;
          callbacks.onError?.(formatLiveSyncErrorZh(err));
        },
      );
    })
    .catch((err) => {
      if (!disposed) {
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      }
    });

  return () => {
    disposed = true;
    try {
      unsubscribe?.();
    } catch {
      // ignore
    }
  };
}

export async function publishDuskHouseUpdate(params: {
  nightKey: DuskNightKey;
  houseId: 1 | 2 | 3 | 4 | 5;
  attendance: number;
  minBid: number;
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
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
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再同步煙囪屋數據' };
    }

    const cleanUpdatedBy = sanitizeUpdatedBy(params.updatedBy);
    const payload: Record<string, unknown> = {
      attendance: clampInt(params.attendance, 0, 99),
      minBid: clampInt(params.minBid, 0, 999),
      updatedAtMs: Math.max(0, Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now())),
    };
    if (cleanUpdatedBy) {
      payload.updatedBy = cleanUpdatedBy;
    }

    await set(ref(db, `${DUSK_AUCTIONS_PATH}/${params.nightKey}/houses/${params.houseId}`), payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function publishDuskBedsUpdate(params: {
  nightKey: DuskNightKey;
  bedsPerHouse: 3 | 4;
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const [db, auth, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    if (!auth.currentUser) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再同步床位設定' };
    }

    const cleanUpdatedBy = sanitizeUpdatedBy(params.updatedBy);
    const payload: Record<string, unknown> = {
      bedsPerHouse: params.bedsPerHouse === 3 ? 3 : 4,
      bedsUpdatedAtMs: Math.max(
        0,
        Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now()),
      ),
    };
    if (cleanUpdatedBy) {
      payload.bedsUpdatedBy = cleanUpdatedBy;
    }

    await update(ref(db, `${DUSK_AUCTIONS_PATH}/${params.nightKey}`), payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function resetCloudDuskNight(params: {
  nightKey: DuskNightKey;
  bedsPerHouse: 3 | 4;
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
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
      return { ok: false, error: '請先登入總控雲端帳號後再清空本晚雲端紀錄' };
    }

    const cleanUpdatedBy = sanitizeUpdatedBy(params.updatedBy);
    const nowMs = Math.max(0, Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now()));
    const houses: Record<string, Record<string, unknown>> = {};
    for (const hid of HOUSE_IDS) {
      houses[String(hid)] = {
        attendance: 0,
        minBid: 0,
        updatedAtMs: 0,
      };
    }

    const payload: Record<string, unknown> = {
      bedsPerHouse: params.bedsPerHouse === 3 ? 3 : 4,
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

const PLAYER_SCORE_ID_STORAGE_KEY = 'polar_player_score_id_v1';
const PLAYER_SCORE_ID_RE = /^pv_[a-zA-Z0-9_-]{9,33}$/;

export function isValidPlayerScoreId(id: string): boolean {
  return typeof id === 'string' && PLAYER_SCORE_ID_RE.test(id);
}

export function getOrCreatePlayerScoreId(): string {
  try {
    const saved = localStorage.getItem(PLAYER_SCORE_ID_STORAGE_KEY);
    if (saved && isValidPlayerScoreId(saved)) return saved;
  } catch {
    // ignore storage errors
  }

  let hex = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    hex = '';
  }
  if (!hex) {
    hex = `${Math.random().toString(16).slice(2)}${Math.random().toString(16).slice(2)}`
      .replace(/[^a-f0-9]/gi, '0')
      .slice(0, 16)
      .padEnd(16, '0');
  }

  const nextId = `pv_${hex}`;
  try {
    localStorage.setItem(PLAYER_SCORE_ID_STORAGE_KEY, nextId);
  } catch {
    // ignore storage errors
  }
  return nextId;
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

export async function submitPlayerScoreToCloud(
  params: CloudPlayerScore,
): Promise<{ ok: true } | { ok: false; error: string; locked?: boolean }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  if (!isValidPlayerScoreId(params.playerId)) {
    return { ok: false, error: '裝置識別碼無效，請重新整理頁面後重試' };
  }

  const sanitized = sanitizePlayerScoreSubmission(params);
  if (!sanitized) {
    return { ok: false, error: '請先填寫玩家姓名或暱稱後再同步' };
  }

  try {
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    await set(ref(db, `${PLAYER_SCORES_PATH}/${params.playerId}`), sanitized);
    return { ok: true };
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
        ? (err as { code: string }).code
        : '';
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (`${code} ${msg}`.toUpperCase().includes('PERMISSION_DENIED')) {
      return {
        ok: false,
        locked: true,
        error: '此分數已由工作人員核實鎖定（核實後禁止自行竄改），如需更正請親臨總控台由工作人員處理。',
      };
    }
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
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

  let disposed = false;
  const unsubscribers: Array<() => void> = [];

  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;

      const unsubScores = onValue(
        ref(db, PLAYER_SCORES_PATH),
        (snap) => {
          if (disposed) return;
          callbacks.onScores(parseCloudPlayerScores(snap.val()));
        },
        (err) => {
          if (disposed) return;
          callbacks.onError?.(formatLiveSyncErrorZh(err));
        },
      );
      unsubscribers.push(unsubScores);

      const unsubReviews = onValue(
        ref(db, SCORE_REVIEWS_PATH),
        (snap) => {
          if (disposed) return;
          callbacks.onReviews(parseCloudScoreReviews(snap.val()));
        },
        (err) => {
          if (disposed) return;
          callbacks.onError?.(formatLiveSyncErrorZh(err));
        },
      );
      unsubscribers.push(unsubReviews);
    })
    .catch((err) => {
      if (!disposed) {
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      }
    });

  return () => {
    disposed = true;
    while (unsubscribers.length > 0) {
      const fn = unsubscribers.pop();
      try {
        fn?.();
      } catch {
        // ignore
      }
    }
  };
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
    const [db, auth, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    if (!auth.currentUser) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再核實分數' };
    }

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
    const [db, auth, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    if (!auth.currentUser) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再切換勝方判定' };
    }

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
    const [db, auth, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    if (!auth.currentUser) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號' };
    }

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
    const [db, auth, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    if (!auth.currentUser) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空全部雲端分數' };
    }

    await Promise.all([remove(ref(db, PLAYER_SCORES_PATH)), remove(ref(db, SCORE_REVIEWS_PATH))]);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
