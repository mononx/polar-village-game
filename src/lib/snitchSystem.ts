import { isLiveSyncConfigured } from './firebaseConfig';
import { formatLiveSyncErrorZh, getFirebaseAuthLazy, getFirebaseDatabaseLazy } from './liveSync';
import { ensurePlayerCloudAuth, isValidCardSerialFormat, normalizeCardSerial } from './playerIdentity';

export const SNITCH_SYSTEM_ROOT = 'snitchSystem';
export const DEFAULT_SNITCH_TARGET_COUNT = 5;
export const MIN_SNITCH_TARGETS = 1;
export const MAX_SNITCH_TARGETS = 8;
export const LOCAL_SNITCH_FALLBACK_KEY = 'polar_snitch_local_v1';
export const LOCAL_SNITCH_EVENT = 'polar-local-snitch-change';

export type ReportStatus = 'unused' | 'won_unclaimed' | 'won_claimed' | 'failed';
export type SnitchFaction = 'red' | 'blue';

export interface SnitchPick {
  targetCard: string;
  guessedFaction: SnitchFaction;
}

export interface SnitchConfig {
  requiredCount: number;
  updatedAtMs: number;
}

export interface SnitchRosterEntry {
  cardSerial: string;
  playerName: string;
}

export interface SnitchSubmissionRecord {
  cardSerial: string;
  playerName: string;
  ownerUid: string;
  reportStatus: ReportStatus;
  requiredCount: number;
  redeemToken?: string;
  submittedAtMs: number;
  redeemedAtMs?: number;
  redeemedBy?: string;
}

export const DEFAULT_SNITCH_CONFIG: SnitchConfig = {
  requiredCount: DEFAULT_SNITCH_TARGET_COUNT,
  updatedAtMs: 0,
};

export function clampSnitchTargetCount(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_SNITCH_TARGET_COUNT;
  return Math.max(MIN_SNITCH_TARGETS, Math.min(MAX_SNITCH_TARGETS, Math.floor(n)));
}

export function sanitizeReportStatus(raw: unknown): ReportStatus {
  if (raw === 'won_unclaimed' || raw === 'won_claimed' || raw === 'failed' || raw === 'unused') {
    return raw;
  }
  return 'unused';
}

export function sanitizeSnitchFaction(raw: unknown): SnitchFaction | null {
  if (raw === 'red' || raw === 'blue') return raw;
  return null;
}

export function parseSnitchConfig(raw: unknown): SnitchConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_SNITCH_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : 0;
  return {
    requiredCount: clampSnitchTargetCount(obj.requiredCount),
    updatedAtMs,
  };
}

export function buildDefaultSnitchRoster(): SnitchRosterEntry[] {
  const list: SnitchRosterEntry[] = [];
  for (let n = 1; n <= 30; n += 1) {
    const cardSerial = `PV-${String(n).padStart(2, '0')}`;
    list.push({ cardSerial, playerName: `村民 ${cardSerial}` });
  }
  return list;
}

export function parseSnitchRoster(raw: unknown): SnitchRosterEntry[] {
  const base = buildDefaultSnitchRoster();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }
  const map = new Map<string, string>();
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const serial = normalizeCardSerial(k);
    if (!isValidCardSerialFormat(serial)) continue;
    let name = '';
    if (typeof v === 'string') {
      name = v.trim().slice(0, 32);
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      const obj = v as Record<string, unknown>;
      if (typeof obj.playerName === 'string') name = obj.playerName.trim().slice(0, 32);
    }
    if (name) {
      map.set(serial, name);
    }
  }
  return base.map((entry) => ({
    cardSerial: entry.cardSerial,
    playerName: map.get(entry.cardSerial) || entry.playerName,
  }));
}

export function parseSnitchSubmission(
  fallbackCard: string,
  raw: unknown,
): SnitchSubmissionRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const cardSerial = normalizeCardSerial(
    typeof obj.cardSerial === 'string' && obj.cardSerial.trim() ? obj.cardSerial : fallbackCard,
  );
  if (!isValidCardSerialFormat(cardSerial)) return null;

  const reportStatus = sanitizeReportStatus(obj.reportStatus);
  const playerName =
    typeof obj.playerName === 'string' && obj.playerName.trim()
      ? obj.playerName.trim().slice(0, 32)
      : cardSerial;
  const ownerUid = typeof obj.ownerUid === 'string' ? obj.ownerUid.trim().slice(0, 64) : '';
  const requiredCount = clampSnitchTargetCount(obj.requiredCount);
  const submittedAtMs =
    typeof obj.submittedAtMs === 'number' && Number.isFinite(obj.submittedAtMs)
      ? Math.max(0, Math.floor(obj.submittedAtMs))
      : 0;
  const redeemToken =
    typeof obj.redeemToken === 'string' && obj.redeemToken.trim()
      ? obj.redeemToken.trim().toUpperCase().slice(0, 24)
      : undefined;
  const redeemedAtMs =
    typeof obj.redeemedAtMs === 'number' && Number.isFinite(obj.redeemedAtMs)
      ? Math.max(0, Math.floor(obj.redeemedAtMs))
      : undefined;
  const redeemedBy =
    typeof obj.redeemedBy === 'string' && obj.redeemedBy.trim()
      ? obj.redeemedBy.trim().slice(0, 32)
      : undefined;

  return {
    cardSerial,
    playerName,
    ownerUid,
    reportStatus,
    requiredCount,
    ...(redeemToken ? { redeemToken } : {}),
    submittedAtMs,
    ...(redeemedAtMs ? { redeemedAtMs } : {}),
    ...(redeemedBy ? { redeemedBy } : {}),
  };
}

const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateLegendaryRedeemToken(): string {
  const pick4 = () => {
    let out = '';
    for (let i = 0; i < 4; i += 1) {
      out += TOKEN_ALPHABET[Math.floor(Math.random() * TOKEN_ALPHABET.length)];
    }
    return out;
  };
  return `LEG-${pick4()}-${pick4()}`;
}

export function buildSnitchRedeemQrPayload(cardSerial: string, token: string): string {
  const normCard = normalizeCardSerial(cardSerial);
  const normToken = token.trim().toUpperCase();
  const base =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  return `${base}#/snitch?role=gm&claim=${encodeURIComponent(normCard)}&t=${encodeURIComponent(normToken)}`;
}

export function extractSnitchClaimFromScan(
  raw: string,
): { cardSerial: string; token?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const qIdx = trimmed.indexOf('?');
  if (qIdx >= 0) {
    try {
      const params = new URLSearchParams(trimmed.slice(qIdx + 1));
      const claim = normalizeCardSerial(params.get('claim') || '');
      const token = params.get('t')?.trim().toUpperCase();
      if (isValidCardSerialFormat(claim)) {
        return { cardSerial: claim, ...(token ? { token } : {}) };
      }
    } catch {
      // fall through
    }
  }
  const colonParts = trimmed.split(':');
  const first = normalizeCardSerial(colonParts[0] ?? '');
  if (isValidCardSerialFormat(first)) {
    const token = colonParts[1]?.trim().toUpperCase();
    return { cardSerial: first, ...(token ? { token } : {}) };
  }
  return null;
}

export function validateSnitchPicksSelection(params: {
  picks: Array<{ targetCard: string; guessedFaction: string }>;
  requiredCount: number;
  selfCard?: string;
}): { ok: true; normalized: SnitchPick[] } | { ok: false; error: string } {
  const reqCount = clampSnitchTargetCount(params.requiredCount);
  if (params.picks.length !== reqCount) {
    return { ok: false, error: `必須完整選擇 ${reqCount} 位參加者與猜測陣營。` };
  }
  const selfNorm = params.selfCard ? normalizeCardSerial(params.selfCard) : '';
  const seen = new Set<string>();
  const normalized: SnitchPick[] = [];

  for (let i = 0; i < params.picks.length; i += 1) {
    const raw = params.picks[i];
    const targetCard = normalizeCardSerial(raw.targetCard);
    const guessedFaction = sanitizeSnitchFaction(raw.guessedFaction);
    if (!isValidCardSerialFormat(targetCard)) {
      return { ok: false, error: `第 ${i + 1} 組請選擇有效的參加者編號。` };
    }
    if (selfNorm && targetCard === selfNorm) {
      return { ok: false, error: `第 ${i + 1} 組不可選擇自己本人，請另選其他參加者。` };
    }
    if (seen.has(targetCard)) {
      return { ok: false, error: `參加者 ${targetCard} 重複被選取，每組必須為不同參加者。` };
    }
    if (!guessedFaction) {
      return { ok: false, error: `第 ${i + 1} 組（${targetCard}）請選擇猜測陣營。` };
    }
    seen.add(targetCard);
    normalized.push({ targetCard, guessedFaction });
  }

  return { ok: true, normalized };
}

export interface LocalSnitchStore {
  config: SnitchConfig;
  rosterNames: Record<string, string>;
  factions: Record<string, SnitchFaction>;
  submissions: Record<string, SnitchSubmissionRecord>;
}

export function readLocalSnitchStore(): LocalSnitchStore {
  const fallback: LocalSnitchStore = {
    config: { ...DEFAULT_SNITCH_CONFIG },
    rosterNames: {},
    factions: {},
    submissions: {},
  };
  try {
    const raw = localStorage.getItem(LOCAL_SNITCH_FALLBACK_KEY);
    if (!raw) return fallback;
    const obj = JSON.parse(raw) as Partial<LocalSnitchStore>;
    return {
      config: parseSnitchConfig(obj.config),
      rosterNames:
        obj.rosterNames && typeof obj.rosterNames === 'object' ? (obj.rosterNames as Record<string, string>) : {},
      factions:
        obj.factions && typeof obj.factions === 'object' ? (obj.factions as Record<string, SnitchFaction>) : {},
      submissions:
        obj.submissions && typeof obj.submissions === 'object'
          ? (obj.submissions as Record<string, SnitchSubmissionRecord>)
          : {},
    };
  } catch {
    return fallback;
  }
}

export function writeLocalSnitchStore(next: LocalSnitchStore): void {
  try {
    localStorage.setItem(LOCAL_SNITCH_FALLBACK_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(LOCAL_SNITCH_EVENT));
    } catch {
      // ignore
    }
  }
}

export function subscribeSnitchConfig(callbacks: {
  onConfig: (config: SnitchConfig) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => callbacks.onConfig(readLocalSnitchStore().config);
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_SNITCH_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_SNITCH_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  let disposed = false;
  let unsub: (() => void) | null = null;
  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;
      unsub = onValue(
        ref(db, `${SNITCH_SYSTEM_ROOT}/config`),
        (snap) => {
          if (!disposed) callbacks.onConfig(parseSnitchConfig(snap.val()));
        },
        (err) => {
          if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
        },
      );
    })
    .catch((err) => {
      if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
    });

  return () => {
    disposed = true;
    try {
      unsub?.();
    } catch {
      // ignore
    }
  };
}

export function subscribeSnitchRoster(callbacks: {
  onRoster: (roster: SnitchRosterEntry[]) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => callbacks.onRoster(parseSnitchRoster(readLocalSnitchStore().rosterNames));
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_SNITCH_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_SNITCH_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  let disposed = false;
  let unsub: (() => void) | null = null;
  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;
      unsub = onValue(
        ref(db, `${SNITCH_SYSTEM_ROOT}/roster`),
        (snap) => {
          if (!disposed) callbacks.onRoster(parseSnitchRoster(snap.val()));
        },
        (err) => {
          if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
        },
      );
    })
    .catch((err) => {
      if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
    });

  return () => {
    disposed = true;
    try {
      unsub?.();
    } catch {
      // ignore
    }
  };
}

export function subscribePlayerSnitchStatus(
  cardSerial: string,
  callbacks: {
    onStatus: (record: SnitchSubmissionRecord | null, hasAttemptOnly: boolean) => void;
    onError?: (err: string) => void;
  },
): () => void {
  const normCard = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(normCard)) {
    callbacks.onStatus(null, false);
    return () => {};
  }

  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const rec = readLocalSnitchStore().submissions[normCard] ?? null;
      callbacks.onStatus(rec, false);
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

  let disposed = false;
  const unsubs: Array<() => void> = [];
  let latestSubmission: SnitchSubmissionRecord | null = null;
  let hasAttempt = false;

  const emit = () => {
    if (disposed) return;
    callbacks.onStatus(latestSubmission, Boolean(hasAttempt && !latestSubmission));
  };

  void (async () => {
    const authRes = await ensurePlayerCloudAuth();
    if (disposed) return;
    if (!authRes.ok) {
      callbacks.onError?.(authRes.error);
      return;
    }
    const [db, { onValue, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    if (disposed) return;

    unsubs.push(
      onValue(
        ref(db, `${SNITCH_SYSTEM_ROOT}/submissions/${normCard}`),
        (snap) => {
          latestSubmission = parseSnitchSubmission(normCard, snap.val());
          emit();
        },
        (err) => {
          if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
        },
      ),
    );
    unsubs.push(
      onValue(
        ref(db, `${SNITCH_SYSTEM_ROOT}/attempts/${normCard}`),
        (snap) => {
          hasAttempt = snap.exists();
          emit();
        },
        () => {
          // ignore attempt read error when not created yet
        },
      ),
    );
  })().catch((err) => {
    if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
  });

  return () => {
    disposed = true;
    for (const u of unsubs) {
      try {
        u();
      } catch {
        // ignore
      }
    }
  };
}

export async function submitSnitchAttemptInCloud(params: {
  cardSerial: string;
  playerName: string;
  picks: Array<{ targetCard: string; guessedFaction: string }>;
  requiredCount: number;
  nowMs?: number;
}): Promise<
  | { ok: true; outcome: 'won_unclaimed' | 'failed'; record: SnitchSubmissionRecord }
  | {
      ok: false;
      reason: 'invalid_selection' | 'already_used' | 'auth_disabled' | 'network';
      error: string;
      existing?: SnitchSubmissionRecord | null;
    }
> {
  const normCard = normalizeCardSerial(params.cardSerial);
  const cleanName = params.playerName.trim().slice(0, 32) || normCard;
  if (!isValidCardSerialFormat(normCard)) {
    return { ok: false, reason: 'invalid_selection', error: '請先綁定有效村民證編號' };
  }

  const reqCount = clampSnitchTargetCount(params.requiredCount);
  const check = validateSnitchPicksSelection({
    picks: params.picks,
    requiredCount: reqCount,
    selfCard: normCard,
  });
  if (!check.ok) {
    return { ok: false, reason: 'invalid_selection', error: check.error };
  }

  const nowMs = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    if (store.submissions[normCard]) {
      return {
        ok: false,
        reason: 'already_used',
        error: '你已經使用過篤灰機會，全場只限一次。',
        existing: store.submissions[normCard],
      };
    }
    const allMatch =
      check.normalized.length === reqCount &&
      check.normalized.every((p) => {
        const expected = store.factions[p.targetCard];
        return expected === p.guessedFaction;
      });
    const redeemToken = allMatch ? generateLegendaryRedeemToken() : undefined;
    const record: SnitchSubmissionRecord = {
      cardSerial: normCard,
      playerName: cleanName,
      ownerUid: 'local',
      reportStatus: allMatch ? 'won_unclaimed' : 'failed',
      requiredCount: reqCount,
      ...(redeemToken ? { redeemToken } : {}),
      submittedAtMs: nowMs,
    };
    store.submissions[normCard] = record;
    writeLocalSnitchStore(store);
    return { ok: true, outcome: allMatch ? 'won_unclaimed' : 'failed', record };
  }

  const authRes = await ensurePlayerCloudAuth();
  if (!authRes.ok) {
    return {
      ok: false,
      reason: authRes.reason === 'auth_disabled' ? 'auth_disabled' : 'network',
      error: authRes.error,
    };
  }

  try {
    const [db, { get, ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const subRef = ref(db, `${SNITCH_SYSTEM_ROOT}/submissions/${normCard}`);
    const existingSnap = await get(subRef).catch(() => null);
    const existingParsed = existingSnap ? parseSnitchSubmission(normCard, existingSnap.val()) : null;
    if (existingParsed && existingParsed.reportStatus !== 'unused') {
      return {
        ok: false,
        reason: 'already_used',
        error: '你已經使用過篤灰機會，全場只限一次。',
        existing: existingParsed,
      };
    }

    const attemptRef = ref(db, `${SNITCH_SYSTEM_ROOT}/attempts/${normCard}`);
    const picksObj: Record<string, SnitchPick> = {};
    const targetIndex: Record<string, string> = {};
    const verifiedPicks: Record<string, boolean> = {};
    check.normalized.forEach((p, idx) => {
      const k = String(idx);
      picksObj[k] = p;
      targetIndex[p.targetCard] = k;
      verifiedPicks[k] = true;
    });

    // Step 1: Lock choices immutably under attempts/$cardSerial
    try {
      await set(attemptRef, {
        cardSerial: normCard,
        playerName: cleanName,
        ownerUid: authRes.uid,
        requiredCount: reqCount,
        picks: picksObj,
        targetIndex,
        submittedAtMs: nowMs,
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err ?? '');
      if (rawMsg.toUpperCase().includes('PERMISSION_DENIED')) {
        const afterSnap = await get(subRef).catch(() => null);
        const afterParsed = afterSnap ? parseSnitchSubmission(normCard, afterSnap.val()) : null;
        return {
          ok: false,
          reason: 'already_used',
          error: '此村民證已提交過篤灰紀錄（全場僅限一次）。',
          existing: afterParsed,
        };
      }
      return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
    }

    // Step 2: Attempt RTDB server-verified 'won_unclaimed' write against confidential gmFactions
    const redeemToken = generateLegendaryRedeemToken();
    try {
      await set(subRef, {
        cardSerial: normCard,
        playerName: cleanName,
        ownerUid: authRes.uid,
        reportStatus: 'won_unclaimed',
        requiredCount: reqCount,
        redeemToken,
        verifiedPicks,
        submittedAtMs: nowMs,
      });
      const wonRecord: SnitchSubmissionRecord = {
        cardSerial: normCard,
        playerName: cleanName,
        ownerUid: authRes.uid,
        reportStatus: 'won_unclaimed',
        requiredCount: reqCount,
        redeemToken,
        submittedAtMs: nowMs,
      };
      return { ok: true, outcome: 'won_unclaimed', record: wonRecord };
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err ?? '');
      if (!rawMsg.toUpperCase().includes('PERMISSION_DENIED')) {
        return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
      }

      // Server rejected verifiedPicks => at least one pick was wrong (or faction vault not seeded yet).
      // Lock as failed with ZERO individual pick feedback!
      await set(subRef, {
        cardSerial: normCard,
        playerName: cleanName,
        ownerUid: authRes.uid,
        reportStatus: 'failed',
        requiredCount: reqCount,
        submittedAtMs: nowMs,
      });
      const failedRecord: SnitchSubmissionRecord = {
        cardSerial: normCard,
        playerName: cleanName,
        ownerUid: authRes.uid,
        reportStatus: 'failed',
        requiredCount: reqCount,
        submittedAtMs: nowMs,
      };
      return { ok: true, outcome: 'failed', record: failedRecord };
    }
  } catch (err) {
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }
}

export async function claimSnitchRewardInCloud(params: {
  cardSerial: string;
  redeemedBy: string;
  nowMs?: number;
}): Promise<{ ok: true; record: SnitchSubmissionRecord } | { ok: false; error: string }> {
  const normCard = normalizeCardSerial(params.cardSerial);
  if (!isValidCardSerialFormat(normCard)) {
    return { ok: false, error: '村民證編號無效' };
  }
  const nowMs = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );
  const actor = params.redeemedBy.trim().slice(0, 32) || 'GM';

  if (!isLiveSyncConfigured()) {
    const store = readLocalSnitchStore();
    const cur = store.submissions[normCard];
    if (!cur) return { ok: false, error: '找不到此兌獎紀錄' };
    if (cur.reportStatus === 'won_claimed') {
      return { ok: false, error: '此獎勵已被核銷過，請勿重複派發。' };
    }
    if (cur.reportStatus !== 'won_unclaimed') {
      return { ok: false, error: '目前狀態不可核銷兌獎。' };
    }
    const next: SnitchSubmissionRecord = {
      ...cur,
      reportStatus: 'won_claimed',
      redeemedAtMs: nowMs,
      redeemedBy: actor,
    };
    store.submissions[normCard] = next;
    writeLocalSnitchStore(store);
    return { ok: true, record: next };
  }

  try {
    const [db, auth, { ref, runTransaction }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    if (!auth.currentUser) {
      const authRes = await ensurePlayerCloudAuth();
      if (!authRes.ok) return { ok: false, error: authRes.error };
    }

    const subRef = ref(db, `${SNITCH_SYSTEM_ROOT}/submissions/${normCard}`);
    let rejectMsg = '';
    const tx = await runTransaction(subRef, (currentRaw) => {
      const current = parseSnitchSubmission(normCard, currentRaw);
      if (!current) {
        rejectMsg = '找不到此玩家的兌獎紀錄。';
        return undefined;
      }
      if (current.reportStatus === 'won_claimed') {
        rejectMsg = '⛔ 此玩家已完成兌獎核銷，請勿重複派發獎勵！';
        return undefined;
      }
      if (current.reportStatus !== 'won_unclaimed') {
        rejectMsg = '此紀錄狀態不符合核銷條件。';
        return undefined;
      }
      return {
        ...(currentRaw as Record<string, unknown>),
        reportStatus: 'won_claimed',
        redeemedAtMs: nowMs,
        redeemedBy: actor,
      };
    });

    if (!tx.committed) {
      return { ok: false, error: rejectMsg || '核銷失敗或沒有權限。' };
    }
    const next = parseSnitchSubmission(normCard, tx.snapshot.val());
    if (!next) return { ok: false, error: '讀取核銷後狀態失敗' };
    return { ok: true, record: next };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
