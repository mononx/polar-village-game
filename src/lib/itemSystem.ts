import { isLiveSyncConfigured } from './firebaseConfig';
import { formatLiveSyncErrorZh, getFirebaseAuthLazy, getFirebaseDatabaseLazy } from './liveSync';
import { ensurePlayerCloudAuth, isValidCardSerialFormat, normalizeCardSerial } from './playerIdentity';

export const ITEM_SYSTEM_ROOT = 'itemSystem';
export const LOCAL_ITEMS_FALLBACK_KEY = 'polar_items_local_v1';
export const LOCAL_ITEMS_EVENT = 'polar-local-items-change';

const ITEM_ID_RE = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

export type ItemStatus = 'valid' | 'exhausted' | 'expired';

export interface GameItemRecord {
  id: string;
  name: string;
  description: string;
  status: ItemStatus;
  usedCount: number;
  maxUses: number;
  ownerId: string;
  lockToOwner?: boolean;
  lastUsedAt: number | null;
  lastUsedBy?: string;
  expiresAt?: number | null;
  updatedAtMs: number;
}

export const TESTING_GAME_ITEMS: readonly GameItemRecord[] = [
  {
    id: 'TEST-ITEM-01',
    name: '測試用多次道具',
    description: '系統測試專用（多次使用型）：最多可使用 5 次，每次使用即時於 Firebase 次數 +1。',
    status: 'valid',
    usedCount: 0,
    maxUses: 5,
    ownerId: '',
    lockToOwner: false,
    lastUsedAt: null,
    updatedAtMs: 1,
  },
  {
    id: 'TEST-ITEM-02',
    name: '測試用單次道具',
    description: '系統測試專用（單次使用型）：使用 1 次即耗盡為已失效並永久鎖定按鈕。',
    status: 'valid',
    usedCount: 0,
    maxUses: 1,
    ownerId: '',
    lockToOwner: false,
    lastUsedAt: null,
    updatedAtMs: 1,
  },
];

export interface ItemUsageLogRecord {
  id: string;
  itemId: string;
  itemName: string;
  actorCard: string;
  actorName: string;
  usedCountAfter: number;
  maxUses: number;
  usedAtMs: number;
}

export function normalizeItemId(raw: string): string {
  return raw
    .replace(/\u3000/g, ' ')
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export function isValidItemId(raw: string): boolean {
  return ITEM_ID_RE.test(normalizeItemId(raw));
}

export function extractItemIdFromScan(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const queryIdx = trimmed.indexOf('?');
  if (queryIdx >= 0) {
    try {
      const params = new URLSearchParams(trimmed.slice(queryIdx + 1));
      const fromParam = params.get('id') || params.get('item');
      if (fromParam) return normalizeItemId(fromParam);
    } catch {
      // fall through
    }
  }
  const hashItemsMatch = trimmed.match(/#\/items\/([^/?#]+)/i);
  if (hashItemsMatch?.[1]) {
    try {
      return normalizeItemId(decodeURIComponent(hashItemsMatch[1]));
    } catch {
      return normalizeItemId(hashItemsMatch[1]);
    }
  }
  return normalizeItemId(trimmed);
}

export function sanitizeItemStatus(raw: unknown): ItemStatus {
  if (raw === 'exhausted' || raw === 'expired' || raw === 'valid') return raw;
  return 'valid';
}

export function resolveEffectiveItemStatus(
  item: Pick<GameItemRecord, 'status' | 'usedCount' | 'maxUses' | 'expiresAt'>,
  nowMs = Date.now(),
): ItemStatus {
  if (item.status === 'expired') return 'expired';
  if (
    typeof item.expiresAt === 'number' &&
    Number.isFinite(item.expiresAt) &&
    item.expiresAt > 0 &&
    nowMs >= item.expiresAt
  ) {
    return 'expired';
  }
  if (item.status === 'exhausted' || item.usedCount >= item.maxUses) {
    return 'exhausted';
  }
  return 'valid';
}

export type PublicItemAvailability = 'valid' | 'invalid';

export function evaluatePublicItemAvailability(
  item: Pick<GameItemRecord, 'status' | 'usedCount' | 'maxUses' | 'expiresAt'> | null | undefined,
  nowMs = Date.now(),
): PublicItemAvailability {
  if (!item) return 'invalid';
  return resolveEffectiveItemStatus(item, nowMs) === 'valid' && item.usedCount < item.maxUses
    ? 'valid'
    : 'invalid';
}

export function parseGameItemRecord(fallbackId: string, raw: unknown): GameItemRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = normalizeItemId(typeof obj.id === 'string' && obj.id.trim() ? obj.id : fallbackId);
  if (!ITEM_ID_RE.test(id)) return null;

  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : '';
  if (!name) return null;

  const description = typeof obj.description === 'string' ? obj.description.trim().slice(0, 320) : '';
  const maxRaw = typeof obj.maxUses === 'number' ? obj.maxUses : Number(obj.maxUses);
  const maxUses = Number.isFinite(maxRaw) && maxRaw >= 1 ? Math.min(99, Math.floor(maxRaw)) : 1;

  const usedRaw = typeof obj.usedCount === 'number' ? obj.usedCount : Number(obj.usedCount);
  const usedCount = Number.isFinite(usedRaw) && usedRaw >= 0 ? Math.min(maxUses, Math.floor(usedRaw)) : 0;

  const rawOwner = typeof obj.ownerId === 'string' ? obj.ownerId.trim() : '';
  const normOwner = normalizeCardSerial(rawOwner);
  const ownerId = isValidCardSerialFormat(normOwner) ? normOwner : rawOwner.slice(0, 32);

  const lastUsedAt =
    typeof obj.lastUsedAt === 'number' && Number.isFinite(obj.lastUsedAt) && obj.lastUsedAt > 0
      ? Math.floor(obj.lastUsedAt)
      : null;

  const lastUsedBy =
    typeof obj.lastUsedBy === 'string' && obj.lastUsedBy.trim()
      ? obj.lastUsedBy.trim().slice(0, 48)
      : undefined;

  const expiresAt =
    typeof obj.expiresAt === 'number' && Number.isFinite(obj.expiresAt) && obj.expiresAt > 0
      ? Math.floor(obj.expiresAt)
      : null;

  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : 0;

  const rawStatus = sanitizeItemStatus(obj.status);
  const effective = resolveEffectiveItemStatus({
    status: rawStatus,
    usedCount,
    maxUses,
    expiresAt,
  });

  return {
    id,
    name,
    description,
    status: effective === 'valid' ? 'valid' : rawStatus === 'expired' ? 'expired' : effective,
    usedCount,
    maxUses,
    ownerId,
    ...(obj.lockToOwner === true ? { lockToOwner: true } : {}),
    lastUsedAt,
    ...(lastUsedBy ? { lastUsedBy } : {}),
    ...(expiresAt ? { expiresAt } : {}),
    updatedAtMs,
  };
}

export function parseAllGameItems(raw: unknown): GameItemRecord[] {
  if (!raw || typeof raw !== 'object') return [];
  const list: GameItemRecord[] = [];
  if (Array.isArray(raw)) {
    raw.forEach((v, idx) => {
      const parsed = parseGameItemRecord(`ITEM_${idx}`, v);
      if (parsed) list.push(parsed);
    });
  } else {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const parsed = parseGameItemRecord(k, v);
      if (parsed) list.push(parsed);
    }
  }
  list.sort((a, b) => b.updatedAtMs - a.updatedAtMs || a.id.localeCompare(b.id));
  return list;
}

export function parseItemUsageLogs(raw: unknown): ItemUsageLogRecord[] {
  if (!raw || typeof raw !== 'object') return [];
  const list: ItemUsageLogRecord[] = [];
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const obj = v as Record<string, unknown>;
    const itemId = normalizeItemId(typeof obj.itemId === 'string' ? obj.itemId : '');
    const itemName = typeof obj.itemName === 'string' ? obj.itemName.trim().slice(0, 80) : '';
    const usedAtMs =
      typeof obj.usedAtMs === 'number' && Number.isFinite(obj.usedAtMs) ? Math.floor(obj.usedAtMs) : 0;
    if (!itemId || !itemName || usedAtMs <= 0) continue;
    const maxUses =
      typeof obj.maxUses === 'number' && Number.isFinite(obj.maxUses) ? Math.max(1, Math.floor(obj.maxUses)) : 1;
    const usedCountAfter =
      typeof obj.usedCountAfter === 'number' && Number.isFinite(obj.usedCountAfter)
        ? Math.max(1, Math.floor(obj.usedCountAfter))
        : 1;
    list.push({
      id: k,
      itemId,
      itemName,
      actorCard: typeof obj.actorCard === 'string' ? obj.actorCard.trim().slice(0, 24) : 'GM',
      actorName: typeof obj.actorName === 'string' ? obj.actorName.trim().slice(0, 32) : '現場操作',
      usedCountAfter,
      maxUses,
      usedAtMs,
    });
  }
  list.sort((a, b) => b.usedAtMs - a.usedAtMs);
  return list;
}

export function readLocalFallbackItemsMap(): Record<string, GameItemRecord> {
  try {
    const raw = localStorage.getItem(LOCAL_ITEMS_FALLBACK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    const items = parseAllGameItems(parsed);
    const out: Record<string, GameItemRecord> = {};
    for (const item of items) {
      out[item.id] = item;
    }
    return out;
  } catch {
    return {};
  }
}

export function writeLocalFallbackItemsMap(map: Record<string, GameItemRecord>): void {
  try {
    localStorage.setItem(LOCAL_ITEMS_FALLBACK_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(LOCAL_ITEMS_EVENT));
    } catch {
      // ignore
    }
  }
}

export async function fetchGameItemOnce(
  itemId: string,
): Promise<{ ok: true; item: GameItemRecord | null } | { ok: false; error: string }> {
  const normId = normalizeItemId(itemId);
  if (!ITEM_ID_RE.test(normId)) {
    return { ok: false, error: '請輸入有效道具序號（3–32 位英數字與橫線）' };
  }
  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap();
    return { ok: true, item: map[normId] ?? null };
  }

  const authRes = await ensurePlayerCloudAuth();
  if (!authRes.ok) {
    return { ok: false, error: authRes.error };
  }

  try {
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const snap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/items/${normId}`));
    return { ok: true, item: parseGameItemRecord(normId, snap.val()) };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export function subscribeGameItem(
  itemId: string,
  callbacks: {
    onItem: (item: GameItemRecord | null) => void;
    onError?: (err: string) => void;
  },
): () => void {
  const normId = normalizeItemId(itemId);
  if (!ITEM_ID_RE.test(normId)) {
    callbacks.onItem(null);
    return () => {};
  }

  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const map = readLocalFallbackItemsMap();
      callbacks.onItem(map[normId] ?? null);
    };
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_ITEMS_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_ITEMS_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  let disposed = false;
  let unsub: (() => void) | null = null;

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
    unsub = onValue(
      ref(db, `${ITEM_SYSTEM_ROOT}/items/${normId}`),
      (snap) => {
        if (disposed) return;
        callbacks.onItem(parseGameItemRecord(normId, snap.val()));
      },
      (err) => {
        if (disposed) return;
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      },
    );
  })().catch((err) => {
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

export function subscribePlayerBoundItems(
  cardSerial: string,
  callbacks: {
    onIds: (itemIds: string[]) => void;
    onError?: (err: string) => void;
  },
): () => void {
  const normCard = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(normCard)) {
    callbacks.onIds([]);
    return () => {};
  }

  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const all = Object.values(readLocalFallbackItemsMap());
      callbacks.onIds(all.filter((i) => i.ownerId === normCard).map((i) => i.id));
    };
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_ITEMS_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_ITEMS_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  let disposed = false;
  let unsub: (() => void) | null = null;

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
    unsub = onValue(
      ref(db, `${ITEM_SYSTEM_ROOT}/playerItems/${normCard}`),
      (snap) => {
        if (disposed) return;
        const val = snap.val();
        if (!val || typeof val !== 'object') {
          callbacks.onIds([]);
          return;
        }
        const ids = Object.entries(val as Record<string, unknown>)
          .filter(([, flag]) => Boolean(flag))
          .map(([k]) => normalizeItemId(k))
          .filter((k) => ITEM_ID_RE.test(k));
        callbacks.onIds(ids);
      },
      (err) => {
        if (disposed) return;
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      },
    );
  })().catch((err) => {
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

export async function useGameItemInCloud(params: {
  itemId: string;
  actorCard?: string;
  actorName?: string;
  isGmStaff?: boolean;
  nowMs?: number;
}): Promise<
  | { ok: true; item: GameItemRecord }
  | {
      ok: false;
      reason: 'not_found' | 'exhausted' | 'expired' | 'owner_mismatch' | 'auth_disabled' | 'network';
      error: string;
      latestItem?: GameItemRecord | null;
    }
> {
  const normId = normalizeItemId(params.itemId);
  if (!ITEM_ID_RE.test(normId)) {
    return { ok: false, reason: 'not_found', error: '無效道具序號，請檢查後重試。' };
  }

  const nowMs = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );
  const normActorCard = params.actorCard ? normalizeCardSerial(params.actorCard) : '';
  const actorLabel = params.isGmStaff
    ? `GM (${params.actorName?.trim() || '總控'})`
    : normActorCard && params.actorName?.trim()
    ? `${normActorCard} ${params.actorName.trim()}`
    : normActorCard || params.actorName?.trim() || '匿名參加者';

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap();
    const current = map[normId];
    if (!current) {
      return { ok: false, reason: 'not_found', error: '找不到此道具序號，請確認道具編號是否正確。' };
    }
    const eff = resolveEffectiveItemStatus(current, nowMs);
    if (eff === 'expired') {
      return {
        ok: false,
        reason: 'expired',
        error: '此道具已過期，無法使用。',
        latestItem: { ...current, status: 'expired' },
      };
    }
    if (eff === 'exhausted') {
      return {
        ok: false,
        reason: 'exhausted',
        error: '此道具已失效或次數已用盡。',
        latestItem: { ...current, status: 'exhausted' },
      };
    }
    if (
      current.lockToOwner &&
      current.ownerId &&
      !params.isGmStaff &&
      current.ownerId !== normActorCard
    ) {
      return {
        ok: false,
        reason: 'owner_mismatch',
        error: `此道具已綁定專屬持有人（${current.ownerId}），不可由其他村民使用。`,
        latestItem: current,
      };
    }
    const nextUsed = Math.min(current.maxUses, current.usedCount + 1);
    const nextStatus: ItemStatus = nextUsed >= current.maxUses ? 'exhausted' : 'valid';
    const nextOwner =
      current.lockToOwner && current.ownerId ? current.ownerId : normActorCard || current.ownerId || '';
    const updated: GameItemRecord = {
      ...current,
      usedCount: nextUsed,
      status: nextStatus,
      ownerId: nextOwner,
      lastUsedAt: nowMs,
      lastUsedBy: actorLabel,
      updatedAtMs: nowMs,
    };
    map[normId] = updated;
    writeLocalFallbackItemsMap(map);
    return { ok: true, item: updated };
  }

  let uid = '';
  try {
    const auth = await getFirebaseAuthLazy();
    if (auth.currentUser && !auth.currentUser.isAnonymous && params.isGmStaff) {
      uid = auth.currentUser.uid;
    } else {
      const authRes = await ensurePlayerCloudAuth();
      if (!authRes.ok) {
        return {
          ok: false,
          reason: authRes.reason === 'auth_disabled' ? 'auth_disabled' : 'network',
          error: authRes.error,
        };
      }
      uid = authRes.uid;
    }
  } catch (err) {
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }

  try {
    const [db, { get, ref, runTransaction, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const itemRef = ref(db, `${ITEM_SYSTEM_ROOT}/items/${normId}`);
    const preSnap = await get(itemRef);
    const preParsed = parseGameItemRecord(normId, preSnap.val());
    if (!preParsed) {
      return { ok: false, reason: 'not_found', error: '找不到此道具序號，請確認道具編號是否正確。' };
    }
    const preEffective = resolveEffectiveItemStatus(preParsed, nowMs);
    if (preEffective === 'expired') {
      return {
        ok: false,
        reason: 'expired',
        error: '此道具已過期，無法使用。',
        latestItem: { ...preParsed, status: 'expired' },
      };
    }
    if (preEffective === 'exhausted') {
      return {
        ok: false,
        reason: 'exhausted',
        error: '此道具已失效或次數已用盡。',
        latestItem: { ...preParsed, status: 'exhausted' },
      };
    }
    if (
      preParsed.lockToOwner &&
      preParsed.ownerId &&
      !params.isGmStaff &&
      preParsed.ownerId !== normActorCard
    ) {
      return {
        ok: false,
        reason: 'owner_mismatch',
        error: `此道具已綁定專屬持有人（${preParsed.ownerId}），不可由其他村民使用。`,
        latestItem: preParsed,
      };
    }

    let abortReason: 'not_found' | 'exhausted' | 'expired' | 'owner_mismatch' | null = null;
    const tx = await runTransaction(itemRef, (currentRaw) => {
      const current = parseGameItemRecord(normId, currentRaw);
      if (!current) {
        abortReason = 'not_found';
        return undefined;
      }
      const eff = resolveEffectiveItemStatus(current, nowMs);
      if (eff === 'expired') {
        abortReason = 'expired';
        return undefined;
      }
      if (eff === 'exhausted') {
        abortReason = 'exhausted';
        return undefined;
      }
      if (
        current.lockToOwner &&
        current.ownerId &&
        !params.isGmStaff &&
        current.ownerId !== normActorCard
      ) {
        abortReason = 'owner_mismatch';
        return undefined;
      }

      const nextUsed = current.usedCount + 1;
      const nextStatus: ItemStatus = nextUsed >= current.maxUses ? 'exhausted' : 'valid';
      const nextOwner =
        current.lockToOwner && current.ownerId
          ? current.ownerId
          : normActorCard || current.ownerId || uid.slice(0, 16);

      return {
        id: current.id,
        name: current.name,
        description: current.description,
        status: nextStatus,
        usedCount: nextUsed,
        maxUses: current.maxUses,
        ownerId: nextOwner,
        ...(current.lockToOwner ? { lockToOwner: true } : {}),
        lastUsedAt: nowMs,
        lastUsedBy: actorLabel.slice(0, 48),
        ...(current.expiresAt ? { expiresAt: current.expiresAt } : {}),
        updatedAtMs: nowMs,
      };
    });

    if (!tx.committed) {
      const latestSnap = await get(itemRef).catch(() => null);
      const latestItem = latestSnap ? parseGameItemRecord(normId, latestSnap.val()) : preParsed;
      if (abortReason === 'expired') {
        return { ok: false, reason: 'expired', error: '此道具已過期，無法使用。', latestItem };
      }
      if (abortReason === 'owner_mismatch') {
        return {
          ok: false,
          reason: 'owner_mismatch',
          error: '此道具已綁定專屬持有人，無法使用。',
          latestItem,
        };
      }
      return {
        ok: false,
        reason: 'exhausted',
        error: '此道具已失效或次數已用盡（已阻擋重複核銷）。',
        latestItem,
      };
    }

    const updatedItem = parseGameItemRecord(normId, tx.snapshot.val()) ?? {
      ...preParsed,
      usedCount: preParsed.usedCount + 1,
      status: preParsed.usedCount + 1 >= preParsed.maxUses ? 'exhausted' : 'valid',
      lastUsedAt: nowMs,
      lastUsedBy: actorLabel,
      updatedAtMs: nowMs,
    };

    const randSuffix = Math.floor(Math.random() * 0xffff)
      .toString(36)
      .padStart(4, '0');
    const logId = `use_${nowMs.toString(36)}_${randSuffix}`;
    void set(ref(db, `${ITEM_SYSTEM_ROOT}/usageLogs/${logId}`), {
      itemId: updatedItem.id,
      itemName: updatedItem.name,
      actorCard: normActorCard || (params.isGmStaff ? 'GM' : 'ANON'),
      actorName: (params.actorName?.trim() || (params.isGmStaff ? '工作人員' : '村民')).slice(0, 32),
      usedCountAfter: updatedItem.usedCount,
      maxUses: updatedItem.maxUses,
      usedAtMs: nowMs,
    }).catch(() => {
      // non-fatal audit log
    });

    return { ok: true, item: updatedItem };
  } catch (err) {
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }
}

export async function ensureTestingItemsInitializedInCloud(
  nowMs = Date.now(),
): Promise<{ ok: true; createdIds: string[] } | { ok: false; error: string }> {
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));
  const createdIds: string[] = [];

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap();
    let changed = false;
    for (const def of TESTING_GAME_ITEMS) {
      if (!map[def.id]) {
        map[def.id] = {
          ...def,
          updatedAtMs: ts,
        };
        createdIds.push(def.id);
        changed = true;
      }
    }
    if (changed) {
      writeLocalFallbackItemsMap(map);
    }
    return { ok: true, createdIds };
  }

  try {
    const auth = await getFirebaseAuthLazy();
    if (!auth.currentUser) {
      const authRes = await ensurePlayerCloudAuth();
      if (!authRes.ok) {
        return { ok: false, error: authRes.error };
      }
    }

    const [db, { get, ref, runTransaction }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    for (const def of TESTING_GAME_ITEMS) {
      const itemRef = ref(db, `${ITEM_SYSTEM_ROOT}/items/${def.id}`);
      const existing = await get(itemRef);
      if (existing.exists()) continue;

      const tx = await runTransaction(itemRef, (currentRaw) => {
        if (currentRaw !== null && currentRaw !== undefined) {
          return undefined;
        }
        return {
          ...def,
          updatedAtMs: ts,
        };
      });
      if (tx.committed) {
        createdIds.push(def.id);
      }
    }

    return { ok: true, createdIds };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
