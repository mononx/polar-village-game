import { INITIAL_CHECKPOINTS } from '../data/lore';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureStaffAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError,
  subscribeStaffRtdbNodes,
  waitForStaffSignOutIdle,
} from './liveSync';
import { CHECKPOINT_MAX_BARRIER, clampBarrier } from './scoring';

export const AREA_CONTROL_ROOT = 'areaControl';
export const AREA_CONTROL_PUBLIC_ROOT = 'areaControlPublic';
const MAX_CLOUD_AREA_LOGS = 200;
const MAX_SINGLE_BARRIER_DELTA = Math.max(20, CHECKPOINT_MAX_BARRIER * 2);

export type AreaMode = 'rulebook' | 'meeting';
export type DecreeTargetTeam = 'blue' | 'red';
export type CheckpointId = 1 | 2 | 3 | 4 | 5;

export interface PublicAreaControlState {
  barriers: Record<CheckpointId, number>;
  decreeFlipId: number | null;
  decreeTargetTeam: DecreeTargetTeam;
  updatedAtMs: number;
}

export interface AreaActionLog {
  id: string;
  ts: string;
  cpId: number;
  label: string;
  delta: number;
  stickersAdded: number;
  prevBarrier: number;
  actorRoleTag?: string;
  playerIds?: string[];
  cardSerials?: string[];
  createdAtMs?: number;
}

export interface CloudAreaControlState {
  mode: AreaMode;
  barriers: Record<CheckpointId, number>;
  cpStickers: Record<CheckpointId, number>;
  totalStickers: number;
  decreeFlipId: number | null;
  decreeTargetTeam: DecreeTargetTeam;
  logs: AreaActionLog[];
  updatedAtMs: number;
  updatedBy?: string;
}

const CHECKPOINT_IDS: readonly CheckpointId[] = [1, 2, 3, 4, 5];

export function createDefaultBarriers(): Record<CheckpointId, number> {
  return {
    1: INITIAL_CHECKPOINTS[0]?.barrier ?? 0,
    2: INITIAL_CHECKPOINTS[1]?.barrier ?? 0,
    3: INITIAL_CHECKPOINTS[2]?.barrier ?? 0,
    4: INITIAL_CHECKPOINTS[3]?.barrier ?? 0,
    5: INITIAL_CHECKPOINTS[4]?.barrier ?? 0,
  };
}

export function createDefaultStickers(): Record<CheckpointId, number> {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
}

export function createDefaultAreaControlState(): CloudAreaControlState {
  return {
    mode: 'rulebook',
    barriers: createDefaultBarriers(),
    cpStickers: createDefaultStickers(),
    totalStickers: 0,
    decreeFlipId: null,
    decreeTargetTeam: 'blue',
    logs: [],
    updatedAtMs: 0,
  };
}

export function sanitizeAreaLogId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  return cleaned || `log_${Date.now().toString(36)}`;
}

export function generateAreaLogId(nowMs = Date.now()): string {
  const tsPart = Math.max(0, Math.floor(nowMs)).toString(36);
  const randPart = Math.floor(Math.random() * 0xffffff)
    .toString(36)
    .padStart(5, '0')
    .slice(0, 5);
  return `log_${tsPart}_${randPart}`;
}

function clampNonNegInt(raw: unknown, max = 99999): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(max, Math.floor(n)));
}

function sanitizeShortText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed || undefined;
}

function sanitizeStringList(raw: unknown, maxItems = 8, maxLen = 24): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, maxLen);
    if (clean && !out.includes(clean)) {
      out.push(clean);
      if (out.length >= maxItems) break;
    }
  }
  return out.length > 0 ? out : undefined;
}

function readIndexedInt(collection: unknown, id: CheckpointId, fallback: number): number {
  if (!collection || typeof collection !== 'object') return fallback;
  const raw = Array.isArray(collection)
    ? collection[id]
    : (collection as Record<string, unknown>)[String(id)];
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

function parseSingleAreaLog(fallbackId: string, raw: unknown): AreaActionLog | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const cpId = typeof obj.cpId === 'number' ? Math.floor(obj.cpId) : Number(obj.cpId);
  if (!Number.isFinite(cpId) || cpId < 1 || cpId > 5) return null;
  const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 80) : '';
  if (!label) return null;

  const id = sanitizeAreaLogId(typeof obj.id === 'string' && obj.id.trim() ? obj.id : fallbackId);
  const ts = typeof obj.ts === 'string' ? obj.ts.trim().slice(0, 16) : '--:--:--';
  const deltaRaw = typeof obj.delta === 'number' ? obj.delta : Number(obj.delta);
  const delta = Number.isFinite(deltaRaw)
    ? Math.max(-MAX_SINGLE_BARRIER_DELTA, Math.min(MAX_SINGLE_BARRIER_DELTA, Math.floor(deltaRaw)))
    : 0;
  const stickersAdded = clampNonNegInt(obj.stickersAdded, 9999);
  const prevRaw = typeof obj.prevBarrier === 'number' ? obj.prevBarrier : Number(obj.prevBarrier);
  const prevBarrier = clampBarrier(Number.isFinite(prevRaw) ? Math.floor(prevRaw) : 0);
  const actorRoleTag = sanitizeShortText(obj.actorRoleTag, 32);
  const playerIds = sanitizeStringList(obj.playerIds);
  const cardSerials = sanitizeStringList(obj.cardSerials);
  const createdAtMs =
    typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
      ? Math.max(0, Math.floor(obj.createdAtMs))
      : undefined;

  return {
    id,
    ts,
    cpId,
    label,
    delta,
    stickersAdded,
    prevBarrier,
    ...(actorRoleTag ? { actorRoleTag } : {}),
    ...(playerIds ? { playerIds } : {}),
    ...(cardSerials ? { cardSerials } : {}),
    ...(createdAtMs !== undefined ? { createdAtMs } : {}),
  };
}

export function parseCloudAreaControl(raw: unknown): CloudAreaControlState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const defaults = createDefaultBarriers();
  const barriers = createDefaultBarriers();
  const cpStickers = createDefaultStickers();
  let sumCpStickers = 0;

  for (const id of CHECKPOINT_IDS) {
    barriers[id] = clampBarrier(readIndexedInt(obj.barriers, id, defaults[id]));
    const st = clampNonNegInt(readIndexedInt(obj.cpStickers, id, 0), 99999);
    cpStickers[id] = st;
    sumCpStickers += st;
  }

  const rawTotalStickers = clampNonNegInt(obj.totalStickers, 999999);
  const totalStickers = Math.max(rawTotalStickers, sumCpStickers);

  const mode: AreaMode = obj.mode === 'meeting' ? 'meeting' : 'rulebook';
  const decreeRaw = typeof obj.decreeFlipId === 'number' ? obj.decreeFlipId : Number(obj.decreeFlipId);
  const decreeFlipId =
    Number.isFinite(decreeRaw) && decreeRaw >= 1 && decreeRaw <= 5 ? Math.floor(decreeRaw) : null;
  const decreeTargetTeam: DecreeTargetTeam = obj.decreeTargetTeam === 'red' ? 'red' : 'blue';

  const parsedLogs: AreaActionLog[] = [];
  if (Array.isArray(obj.logs)) {
    obj.logs.forEach((item, idx) => {
      const parsed = parseSingleAreaLog(`arr_${idx}`, item);
      if (parsed) parsedLogs.push(parsed);
    });
  } else if (obj.logs && typeof obj.logs === 'object') {
    for (const [k, item] of Object.entries(obj.logs as Record<string, unknown>)) {
      const parsed = parseSingleAreaLog(k, item);
      if (parsed) parsedLogs.push(parsed);
    }
  }

  parsedLogs.sort((a, b) => {
    const tA = a.createdAtMs ?? 0;
    const tB = b.createdAtMs ?? 0;
    if (tB !== tA) return tB - tA;
    return b.id.localeCompare(a.id);
  });

  const updatedBy = sanitizeShortText(obj.updatedBy, 32);

  return {
    mode,
    barriers,
    cpStickers,
    totalStickers,
    decreeFlipId,
    decreeTargetTeam,
    logs: parsedLogs.slice(0, MAX_CLOUD_AREA_LOGS),
    updatedAtMs:
      typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
        ? Math.max(0, Math.floor(obj.updatedAtMs))
        : 0,
    ...(updatedBy ? { updatedBy } : {}),
  };
}

export function subscribeAreaControl(callbacks: {
  onData: (state: CloudAreaControlState | null) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onData(null);
    return () => {};
  }

  return subscribeStaffRtdbNodes(
    [
      {
        path: AREA_CONTROL_ROOT,
        onSnapshot: (snap) => {
          callbacks.onData(parseCloudAreaControl(snap.val()));
        },
      },
    ],
    callbacks.onError,
  );
}

export function parsePublicAreaControl(raw: unknown): PublicAreaControlState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const defaults = createDefaultBarriers();
  const barriers = createDefaultBarriers();
  for (const id of CHECKPOINT_IDS) {
    barriers[id] = clampBarrier(readIndexedInt(obj.barriers, id, defaults[id]));
  }
  const decreeRaw = typeof obj.decreeFlipId === 'number' ? obj.decreeFlipId : Number(obj.decreeFlipId);
  const decreeFlipId =
    Number.isFinite(decreeRaw) && decreeRaw >= 1 && decreeRaw <= 5 ? Math.floor(decreeRaw) : null;
  const decreeTargetTeam: DecreeTargetTeam = obj.decreeTargetTeam === 'red' ? 'red' : 'blue';
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : 0;
  return {
    barriers,
    decreeFlipId,
    decreeTargetTeam,
    updatedAtMs,
  };
}

export function subscribePublicAreaControl(callbacks: {
  onData: (state: PublicAreaControlState | null) => void;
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
        ref(db, AREA_CONTROL_PUBLIC_ROOT),
        (snap) => {
          if (disposed) return;
          callbacks.onData(parsePublicAreaControl(snap.val()));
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

export const AREA_REFRESH_INTERVAL_MS = 10 * 60 * 1000;

export function getTenMinuteSlotIndex(serverNowMs: number): number {
  const safe = Number.isFinite(serverNowMs) ? Math.max(0, Math.floor(serverNowMs)) : 0;
  return Math.floor(safe / AREA_REFRESH_INTERVAL_MS);
}

export function getNextTenMinuteBoundaryMs(serverNowMs: number): number {
  return (getTenMinuteSlotIndex(serverNowMs) + 1) * AREA_REFRESH_INTERVAL_MS;
}

export function formatClockHHMM(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '--:--';
  const d = new Date(timestampMs);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatCountdownMinSecZh(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil((Number.isFinite(remainingMs) ? remainingMs : 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins} 分 ${secs} 秒`;
}

export async function fetchPublicAreaControlOnce(): Promise<
  | { ok: true; state: PublicAreaControlState | null }
  | { ok: false; error: string; permissionDenied?: boolean }
> {
  if (!isLiveSyncConfigured()) {
    return { ok: true, state: null };
  }
  try {
    await waitForStaffSignOutIdle();
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const snap = await get(ref(db, AREA_CONTROL_PUBLIC_ROOT));
    return { ok: true, state: parsePublicAreaControl(snap.val()) };
  } catch (err) {
    return {
      ok: false,
      error: formatLiveSyncErrorZh(err),
      ...(isFirebasePermissionDeniedError(err) ? { permissionDenied: true } : {}),
    };
  }
}

export async function fetchAreaControlOnceForGm(): Promise<
  { ok: true; state: CloudAreaControlState | null } | { ok: false; error: string }
> {
  if (!isLiveSyncConfigured()) {
    return { ok: true, state: null };
  }
  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再刷新據點分數' };
    }
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const snap = await get(ref(db, AREA_CONTROL_ROOT));
    return { ok: true, state: parseCloudAreaControl(snap.val()) };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

async function writePublicAreaProjection(
  db: import('firebase/database').Database,
  setFn: typeof import('firebase/database').set,
  refFn: typeof import('firebase/database').ref,
  state: Pick<CloudAreaControlState, 'barriers' | 'decreeFlipId' | 'decreeTargetTeam' | 'updatedAtMs'>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const barriersObj: Record<string, number> = {};
  for (const id of CHECKPOINT_IDS) {
    barriersObj[String(id)] = clampBarrier(state.barriers[id]);
  }
  try {
    await setFn(refFn(db, AREA_CONTROL_PUBLIC_ROOT), {
      barriers: barriersObj,
      decreeFlipId: state.decreeFlipId,
      decreeTargetTeam: state.decreeTargetTeam,
      updatedAtMs: state.updatedAtMs,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

function serializeStateForRtdb(
  state: CloudAreaControlState,
): Record<string, unknown> {
  const barriersObj: Record<string, number> = {};
  const stickersObj: Record<string, number> = {};
  for (const id of CHECKPOINT_IDS) {
    barriersObj[String(id)] = clampBarrier(state.barriers[id]);
    stickersObj[String(id)] = clampNonNegInt(state.cpStickers[id], 99999);
  }
  const logsObj: Record<string, AreaActionLog> = {};
  for (const log of state.logs.slice(0, MAX_CLOUD_AREA_LOGS)) {
    const cleanId = sanitizeAreaLogId(log.id);
    logsObj[cleanId] = { ...log, id: cleanId };
  }
  const payload: Record<string, unknown> = {
    mode: state.mode,
    barriers: barriersObj,
    cpStickers: stickersObj,
    totalStickers: clampNonNegInt(state.totalStickers, 999999),
    decreeFlipId: state.decreeFlipId,
    decreeTargetTeam: state.decreeTargetTeam,
    logs: logsObj,
    updatedAtMs: state.updatedAtMs,
  };
  if (state.updatedBy) {
    payload.updatedBy = state.updatedBy;
  }
  return payload;
}

export async function publishAreaBarrierActionInCloud(params: {
  cpId: CheckpointId;
  delta: number;
  stickersAdded: number;
  label: string;
  ts: string;
  createdAtMs: number;
  actorRoleTag?: string;
  playerIds?: string[];
  cardSerials?: string[];
  fallbackLocalState?: CloudAreaControlState;
}): Promise<{ ok: true; state: CloudAreaControlState } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再同步據點結界' };
    }
    const [db, { ref, runTransaction, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const cleanActor = sanitizeShortText(params.actorRoleTag, 32);
    const cleanPlayerIds = sanitizeStringList(params.playerIds);
    const cleanCardSerials = sanitizeStringList(params.cardSerials);
    const cleanLabel = params.label.trim().slice(0, 80);
    const addStickers = clampNonNegInt(params.stickersAdded, 9999);
    const delta = Math.max(
      -MAX_SINGLE_BARRIER_DELTA,
      Math.min(MAX_SINGLE_BARRIER_DELTA, Math.floor(params.delta)),
    );
    const createdAtMs = Math.max(
      0,
      Math.floor(Number.isFinite(params.createdAtMs) ? params.createdAtMs : Date.now()),
    );
    const logId = generateAreaLogId(createdAtMs);

    const tx = await runTransaction(ref(db, AREA_CONTROL_ROOT), (currentRaw) => {
      const base =
        parseCloudAreaControl(currentRaw) ??
        params.fallbackLocalState ??
        createDefaultAreaControlState();

      const prevBarrier = clampBarrier(base.barriers[params.cpId] ?? 0);
      const nextBarrier = clampBarrier(prevBarrier + delta);
      const nextBarriers: Record<CheckpointId, number> = {
        ...base.barriers,
        [params.cpId]: nextBarrier,
      };
      const nextCpStickers: Record<CheckpointId, number> = {
        ...base.cpStickers,
        [params.cpId]: clampNonNegInt((base.cpStickers[params.cpId] ?? 0) + addStickers, 99999),
      };
      const nextTotalStickers = clampNonNegInt(base.totalStickers + addStickers, 999999);

      const newLog: AreaActionLog = {
        id: logId,
        ts: params.ts,
        cpId: params.cpId,
        label: cleanLabel,
        delta,
        stickersAdded: addStickers,
        prevBarrier,
        ...(cleanActor ? { actorRoleTag: cleanActor } : {}),
        ...(cleanPlayerIds ? { playerIds: cleanPlayerIds } : {}),
        ...(cleanCardSerials ? { cardSerials: cleanCardSerials } : {}),
        createdAtMs,
      };

      const nextState: CloudAreaControlState = {
        mode: base.mode,
        barriers: nextBarriers,
        cpStickers: nextCpStickers,
        totalStickers: nextTotalStickers,
        decreeFlipId: base.decreeFlipId,
        decreeTargetTeam: base.decreeTargetTeam,
        logs: [newLog, ...base.logs].slice(0, MAX_CLOUD_AREA_LOGS),
        updatedAtMs: createdAtMs,
        ...(cleanActor ? { updatedBy: cleanActor } : {}),
      };

      return serializeStateForRtdb(nextState);
    });

    if (!tx.committed) {
      return { ok: false, error: '雲端併發更新失敗，請再試一次' };
    }

    const parsed = parseCloudAreaControl(tx.snapshot.val()) ?? createDefaultAreaControlState();
    const proj = await writePublicAreaProjection(db, set, ref, parsed);
    if (!proj.ok) {
      return {
        ok: false,
        error: `據點內部紀錄已寫入，但公開「據點現況」投影同步失敗：${proj.error}`,
      };
    }
    return { ok: true, state: parsed };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function undoAreaActionInCloud(params: {
  targetLogId: string;
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true; state: CloudAreaControlState } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再撤銷紀錄' };
    }
    const [db, { ref, runTransaction, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const cleanActor = sanitizeShortText(params.updatedBy, 32);
    const nowMs = Math.max(
      0,
      Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now()),
    );

    const tx = await runTransaction(ref(db, AREA_CONTROL_ROOT), (currentRaw) => {
      const base = parseCloudAreaControl(currentRaw);
      if (!base || base.logs.length === 0) return currentRaw;

      const idx = base.logs.findIndex((l) => l.id === params.targetLogId);
      const target = idx >= 0 ? base.logs[idx] : base.logs[0];
      if (!target) return currentRaw;

      const cpId = target.cpId as CheckpointId;
      const currentBarrier = clampBarrier(base.barriers[cpId] ?? 0);
      const expectedAfterTarget = clampBarrier(target.prevBarrier + target.delta);
      const revertedBarrier =
        currentBarrier === expectedAfterTarget
          ? clampBarrier(target.prevBarrier)
          : clampBarrier(currentBarrier - target.delta);

      const nextBarriers: Record<CheckpointId, number> = {
        ...base.barriers,
        [cpId]: revertedBarrier,
      };
      const nextCpStickers: Record<CheckpointId, number> = {
        ...base.cpStickers,
        [cpId]: Math.max(0, (base.cpStickers[cpId] ?? 0) - target.stickersAdded),
      };
      const nextTotalStickers = Math.max(0, base.totalStickers - target.stickersAdded);
      const nextLogs = base.logs.filter((l) => l.id !== target.id);

      const nextState: CloudAreaControlState = {
        mode: base.mode,
        barriers: nextBarriers,
        cpStickers: nextCpStickers,
        totalStickers: nextTotalStickers,
        decreeFlipId: base.decreeFlipId,
        decreeTargetTeam: base.decreeTargetTeam,
        logs: nextLogs,
        updatedAtMs: nowMs,
        ...(cleanActor ? { updatedBy: cleanActor } : {}),
      };

      return serializeStateForRtdb(nextState);
    });

    if (!tx.committed) {
      return { ok: false, error: '雲端撤銷失敗，請重試' };
    }

    const parsed = parseCloudAreaControl(tx.snapshot.val()) ?? createDefaultAreaControlState();
    const proj = await writePublicAreaProjection(db, set, ref, parsed);
    if (!proj.ok) {
      return {
        ok: false,
        error: `據點內部紀錄已撤銷，但公開「據點現況」投影同步失敗：${proj.error}`,
      };
    }
    return { ok: true, state: parsed };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function publishAreaSettingsInCloud(params: {
  mode: AreaMode;
  decreeFlipId: number | null;
  decreeTargetTeam: DecreeTargetTeam;
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再同步據點設定' };
    }
    const [db, { get, ref, set, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const cleanActor = sanitizeShortText(params.updatedBy, 32);
    const nowMs = Math.max(
      0,
      Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now()),
    );
    const validDecreeId =
      params.decreeFlipId !== null && params.decreeFlipId >= 1 && params.decreeFlipId <= 5
        ? Math.floor(params.decreeFlipId)
        : null;

    const patch: Record<string, unknown> = {
      mode: params.mode === 'meeting' ? 'meeting' : 'rulebook',
      decreeFlipId: validDecreeId,
      decreeTargetTeam: params.decreeTargetTeam === 'red' ? 'red' : 'blue',
      updatedAtMs: nowMs,
    };
    if (cleanActor) {
      patch.updatedBy = cleanActor;
    }

    await update(ref(db, AREA_CONTROL_ROOT), patch);
    const latestSnap = await get(ref(db, AREA_CONTROL_ROOT)).catch(() => null);
    const latestParsed = latestSnap ? parseCloudAreaControl(latestSnap.val()) : null;
    const proj = await writePublicAreaProjection(
      db,
      set,
      ref,
      latestParsed ?? {
        barriers: createDefaultBarriers(),
        decreeFlipId: validDecreeId,
        decreeTargetTeam: params.decreeTargetTeam === 'red' ? 'red' : 'blue',
        updatedAtMs: nowMs,
      },
    );
    if (!proj.ok) {
      return {
        ok: false,
        error: `據點內部設定已更新，但公開「據點現況」投影同步失敗：${proj.error}`,
      };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function resetCloudAreaControl(params?: {
  updatedAtMs?: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再重設雲端據點' };
    }
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const cleanActor = sanitizeShortText(params?.updatedBy, 32);
    const nowMs = Math.max(
      0,
      Math.floor(Number.isFinite(params?.updatedAtMs) ? (params?.updatedAtMs as number) : Date.now()),
    );

    const resetState: CloudAreaControlState = {
      ...createDefaultAreaControlState(),
      updatedAtMs: nowMs,
      ...(cleanActor ? { updatedBy: cleanActor } : {}),
    };

    await set(ref(db, AREA_CONTROL_ROOT), serializeStateForRtdb(resetState));
    const proj = await writePublicAreaProjection(db, set, ref, resetState);
    if (!proj.ok) {
      return {
        ok: false,
        error: `據點內部紀錄已重設，但公開「據點現況」投影同步失敗：${proj.error}`,
      };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
