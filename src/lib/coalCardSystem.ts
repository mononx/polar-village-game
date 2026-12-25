import { isLiveSyncConfigured } from './firebaseConfig';
import {
  formatLiveSyncErrorZh,
  getFirebaseAuthLazy,
  getFirebaseDatabaseLazy,
  subscribeAuthedRtdbValue,
} from './liveSync';
import { isValidCardSerialFormat, normalizeCardSerial } from './playerIdentity';

export const COAL_GRANTS_ROOT = 'coalGrants';
const LOCAL_COAL_GRANTS_KEY = 'polar_coal_grants_local_v1';
const LOCAL_COAL_GRANTS_EVENT = 'polar-coal-grants-updated';

export const COAL_PENALTY_PER_CARD = 5;
export const COAL_MAX_DELTA = 5;

export const DEFAULT_COAL_GRANT_REASONS = [
  '任務懲罰',
  '抽卡獲得',
  '違反村規',
  '現場補登',
] as const;

export const DEFAULT_COAL_DESTROY_REASONS = [
  '棄卡推據點 (-1格)',
  '現場交回銷毀',
  '道具效果消除',
] as const;

export interface CoalGrantRecord {
  id: string;
  cardSerial: string;
  /** Positive for granting coal cards (+1..+5), negative for discard/destroy (-1..-5). */
  delta: number;
  reason: string;
  grantedBy: string;
  grantedByEmail?: string;
  grantedAtMs: number;
  voided?: boolean;
  voidedBy?: string;
  voidedAtMs?: number;
}

export interface CoalPlayerSummary {
  cardSerial: string;
  netCount: number;
  grantedTotal: number;
  destroyedTotal: number;
  penaltyPoints: number;
  lastUpdatedAtMs: number;
}

function generateGrantId(nowMs: number): string {
  const ts = Math.max(1, Math.floor(nowMs)).toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `cg_${ts}_${rand}`;
}

function readLocalCoalGrants(): Record<string, CoalGrantRecord> {
  try {
    const raw = localStorage.getItem(LOCAL_COAL_GRANTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, CoalGrantRecord>)
      : {};
  } catch {
    return {};
  }
}

function writeLocalCoalGrants(data: Record<string, CoalGrantRecord>): void {
  try {
    localStorage.setItem(LOCAL_COAL_GRANTS_KEY, JSON.stringify(data));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(LOCAL_COAL_GRANTS_EVENT));
    }
  } catch {
    // ignore storage errors
  }
}

export function sanitizeCoalDelta(raw: unknown): number | null {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return null;
  const intVal = Math.trunc(num);
  if (intVal === 0 || intVal < -COAL_MAX_DELTA || intVal > COAL_MAX_DELTA) return null;
  return intVal;
}

export function parseCoalGrantRecord(id: string, raw: unknown): CoalGrantRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const serial = typeof obj.cardSerial === 'string' ? normalizeCardSerial(obj.cardSerial) : '';
  if (!isValidCardSerialFormat(serial)) return null;
  const delta = sanitizeCoalDelta(obj.delta);
  if (delta === null) return null;
  const reason =
    typeof obj.reason === 'string' && obj.reason.trim()
      ? obj.reason.trim().slice(0, 80)
      : delta > 0
        ? '現場發放'
        : '現場銷毀';
  const grantedBy =
    typeof obj.grantedBy === 'string' && obj.grantedBy.trim()
      ? obj.grantedBy.trim().slice(0, 32)
      : '工作人員';
  const grantedAtMs =
    typeof obj.grantedAtMs === 'number' && Number.isFinite(obj.grantedAtMs)
      ? Math.floor(obj.grantedAtMs)
      : 0;
  const grantedByEmail =
    typeof obj.grantedByEmail === 'string' && obj.grantedByEmail.trim()
      ? obj.grantedByEmail.trim().slice(0, 64)
      : undefined;
  const voided = obj.voided === true;
  const voidedBy =
    typeof obj.voidedBy === 'string' && obj.voidedBy.trim()
      ? obj.voidedBy.trim().slice(0, 32)
      : undefined;
  const voidedAtMs =
    typeof obj.voidedAtMs === 'number' && Number.isFinite(obj.voidedAtMs)
      ? Math.floor(obj.voidedAtMs)
      : undefined;

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : id,
    cardSerial: serial,
    delta,
    reason,
    grantedBy,
    ...(grantedByEmail ? { grantedByEmail } : {}),
    grantedAtMs,
    ...(voided ? { voided: true } : {}),
    ...(voided && voidedBy ? { voidedBy } : {}),
    ...(voided && voidedAtMs ? { voidedAtMs } : {}),
  };
}

/**
 * Aggregates active (non-voided) coal grant records into per-player net totals.
 */
export function aggregateCoalPlayerSummaries(records: CoalGrantRecord[]): CoalPlayerSummary[] {
  const bySerial = new Map<string, CoalPlayerSummary>();

  for (const rec of records) {
    if (rec.voided) continue;
    let entry = bySerial.get(rec.cardSerial);
    if (!entry) {
      entry = {
        cardSerial: rec.cardSerial,
        netCount: 0,
        grantedTotal: 0,
        destroyedTotal: 0,
        penaltyPoints: 0,
        lastUpdatedAtMs: 0,
      };
      bySerial.set(rec.cardSerial, entry);
    }
    entry.netCount += rec.delta;
    if (rec.delta > 0) {
      entry.grantedTotal += rec.delta;
    } else {
      entry.destroyedTotal += Math.abs(rec.delta);
    }
    if (rec.grantedAtMs > entry.lastUpdatedAtMs) {
      entry.lastUpdatedAtMs = rec.grantedAtMs;
    }
  }

  for (const entry of bySerial.values()) {
    const effective = Math.max(0, entry.netCount);
    entry.penaltyPoints = effective * COAL_PENALTY_PER_CARD;
  }

  return Array.from(bySerial.values()).sort(
    (a, b) => b.netCount - a.netCount || Number(a.cardSerial) - Number(b.cardSerial),
  );
}

/**
 * Grants (+1..+5) or records discard/destruction (-1..-5) of coal cards for a player.
 * Accessible to any staff account (`gm`, `staff`, `jailer`).
 */
export async function recordCoalCardChangeInCloud(params: {
  cardSerial: string;
  delta: number;
  reason: string;
  grantedBy: string;
  grantedByEmail?: string;
  nowMs?: number;
}): Promise<{ ok: true; record: CoalGrantRecord } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(params.cardSerial);
  if (!isValidCardSerialFormat(serial)) {
    return { ok: false, error: '請輸入有效玩家數字編號（1 至 50）。' };
  }
  const delta = sanitizeCoalDelta(params.delta);
  if (delta === null) {
    return { ok: false, error: `張數異動須介於 -${COAL_MAX_DELTA} 至 +${COAL_MAX_DELTA}（且不可為 0）。` };
  }
  const cleanReason =
    params.reason.trim().slice(0, 80) || (delta > 0 ? '現場發放' : '現場棄卡銷毀');
  const cleanActor = params.grantedBy.trim().slice(0, 32) || '工作人員';
  const cleanEmail = params.grantedByEmail?.trim().slice(0, 64) || undefined;
  const ts = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );
  const id = generateGrantId(ts);

  const record: CoalGrantRecord = {
    id,
    cardSerial: serial,
    delta,
    reason: cleanReason,
    grantedBy: cleanActor,
    ...(cleanEmail ? { grantedByEmail: cleanEmail } : {}),
    grantedAtMs: ts,
  };

  if (!isLiveSyncConfigured()) {
    const store = readLocalCoalGrants();
    store[id] = record;
    writeLocalCoalGrants(store);
    return { ok: true, record };
  }

  try {
    const auth = await getFirebaseAuthLazy();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控、關主或獄卒雲端帳號後再登記煤炭卡。' };
    }
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, `${COAL_GRANTS_ROOT}/${id}`), record);
    return { ok: true, record };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

/**
 * Marks a mistaken coal grant record as voided (soft delete, preserving audit history).
 * Accessible to any staff account (`gm`, `staff`, `jailer`).
 */
export async function voidCoalGrantInCloud(params: {
  grantId: string;
  voidedBy: string;
  nowMs?: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const grantId = params.grantId.trim();
  if (!grantId) {
    return { ok: false, error: '找不到該筆紀錄編號。' };
  }
  const cleanActor = params.voidedBy.trim().slice(0, 32) || '工作人員';
  const ts = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );

  if (!isLiveSyncConfigured()) {
    const store = readLocalCoalGrants();
    const existing = store[grantId];
    if (!existing) {
      return { ok: false, error: '找不到該筆煤炭卡紀錄。' };
    }
    store[grantId] = {
      ...existing,
      voided: true,
      voidedBy: cleanActor,
      voidedAtMs: ts,
    };
    writeLocalCoalGrants(store);
    return { ok: true };
  }

  try {
    const auth = await getFirebaseAuthLazy();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控、關主或獄卒雲端帳號後再作廢紀錄。' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, `${COAL_GRANTS_ROOT}/${grantId}`), {
      voided: true,
      voidedBy: cleanActor,
      voidedAtMs: ts,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

/**
 * Staff-only real-time listener for all coal grant/destroy records (newest first).
 */
export function subscribeCoalGrants(
  onRecords: (records: CoalGrantRecord[]) => void,
  onError?: (errorMessage: string) => void,
): () => void {
  const sortRecords = (map: Record<string, unknown>): CoalGrantRecord[] => {
    const list: CoalGrantRecord[] = [];
    for (const [id, raw] of Object.entries(map)) {
      const parsed = parseCoalGrantRecord(id, raw);
      if (parsed) list.push(parsed);
    }
    list.sort((a, b) => b.grantedAtMs - a.grantedAtMs || b.id.localeCompare(a.id));
    return list;
  };

  if (!isLiveSyncConfigured()) {
    const emit = () => {
      onRecords(sortRecords(readLocalCoalGrants()));
    };
    emit();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_COAL_GRANTS_EVENT, emit);
    window.addEventListener('storage', emit);
    return () => {
      window.removeEventListener(LOCAL_COAL_GRANTS_EVENT, emit);
      window.removeEventListener('storage', emit);
    };
  }

  let disposed = false;
  const unsub = subscribeAuthedRtdbValue({
    path: COAL_GRANTS_ROOT,
    ensureAuth: async () => {
      const auth = await getFirebaseAuthLazy();
      if (typeof auth.authStateReady === 'function') {
        await auth.authStateReady();
      }
      if (!auth.currentUser || auth.currentUser.isAnonymous) {
        return { ok: false, error: '請先登入工作人員雲端帳號。' };
      }
      return { ok: true, uid: auth.currentUser.uid };
    },
    onSnapshot: (snap) => {
      if (disposed) return;
      const val = snap.val();
      if (!val || typeof val !== 'object' || Array.isArray(val)) {
        onRecords([]);
        return;
      }
      onRecords(sortRecords(val as Record<string, unknown>));
    },
    onError: (err) => {
      if (!disposed) onError?.(formatLiveSyncErrorZh(err));
    },
  });

  return () => {
    disposed = true;
    unsub();
  };
}

/**
 * Clears all coal grant/destroy audit records (GM full-game reset before launch).
 */
export async function clearAllCoalGrantsInCloud(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    writeLocalCoalGrants({});
    return { ok: true };
  }
  try {
    const auth = await getFirebaseAuthLazy();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空煤炭卡紀錄。' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await remove(ref(db, COAL_GRANTS_ROOT));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
