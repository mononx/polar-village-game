import { isValidOfficialCardSerial } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import { formatLiveSyncErrorZh, getFirebaseAuthLazy, getFirebaseDatabaseLazy } from './liveSync';
import {
  bindPlayerCardInCloud,
  ensurePlayerCloudAuth,
  isValidCardSerialFormat,
  normalizeCardSerial,
} from './playerIdentity';

export const ITEM_SYSTEM_ROOT = 'itemSystem';
export const UNCLAIMED_OWNER_ID = 'UNCLAIMED';
export const LOCAL_ITEMS_FALLBACK_KEY = 'polar_items_local_v2';
export const LOCAL_ITEMS_EVENT = 'polar-local-items-change';

const ITEM_ID_RE = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

export type ItemStatus = 'valid' | 'exhausted' | 'expired';

export interface GameItemRecord {
  id: string;
  publicCode: string;
  name: string;
  description: string;
  status: ItemStatus;
  usedCount: number;
  maxUses: number;
  ownerId: string;
  lastUsedAt: number | null;
  lastUsedBy?: string;
  expiresAt?: number | null;
  updatedAtMs: number;
}

export const TESTING_GAME_ITEMS: readonly GameItemRecord[] = [
  {
    id: 'TEST-ITEM-01',
    publicCode: 'TEST-ITEM-01',
    name: '測試用多次道具',
    description: '系統測試專用（多次使用型）：最多可使用 5 次，首次認領即綁定持有者，支援一鍵轉讓。',
    status: 'valid',
    usedCount: 0,
    maxUses: 5,
    ownerId: UNCLAIMED_OWNER_ID,
    lastUsedAt: null,
    updatedAtMs: 1,
  },
  {
    id: 'TEST-ITEM-02',
    publicCode: 'TEST-ITEM-02',
    name: '測試用單次道具',
    description: '系統測試專用（單次使用型）：使用 1 次即耗盡為已失效並永久鎖定按鈕。',
    status: 'valid',
    usedCount: 0,
    maxUses: 1,
    ownerId: UNCLAIMED_OWNER_ID,
    lastUsedAt: null,
    updatedAtMs: 1,
  },
];

export type ItemUsageAction = 'use' | 'claim' | 'transfer';

export interface ItemUsageLogRecord {
  id: string;
  itemId: string;
  itemName: string;
  actorCard: string;
  actorName: string;
  action?: ItemUsageAction;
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

export function normalizeItemOwnerId(raw: unknown): string {
  if (typeof raw !== 'string') return UNCLAIMED_OWNER_ID;
  const norm = normalizeCardSerial(raw);
  if (!norm || norm === UNCLAIMED_OWNER_ID) return UNCLAIMED_OWNER_ID;
  return isValidCardSerialFormat(norm) ? norm : UNCLAIMED_OWNER_ID;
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

export function parsePublicStatusAvailability(
  raw: unknown,
  nowMs = Date.now(),
): PublicItemAvailability {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'invalid';
  const obj = raw as Record<string, unknown>;
  if (obj.status !== 'valid') return 'invalid';
  if (
    typeof obj.expiresAt === 'number' &&
    Number.isFinite(obj.expiresAt) &&
    obj.expiresAt > 0 &&
    nowMs >= obj.expiresAt
  ) {
    return 'invalid';
  }
  return 'valid';
}

function isPermissionDeniedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return msg.toUpperCase().includes('PERMISSION_DENIED');
}

async function syncPublicStatusInvalidInCloud(
  db: Awaited<ReturnType<typeof getFirebaseDatabaseLazy>>,
  setFn: (typeof import('firebase/database'))['set'],
  refFn: (typeof import('firebase/database'))['ref'],
  item: Pick<GameItemRecord, 'publicCode' | 'expiresAt'>,
  nowMs: number,
): Promise<void> {
  const payload = {
    status: 'invalid',
    ...(item.expiresAt ? { expiresAt: item.expiresAt } : {}),
    updatedAtMs: nowMs,
  };
  const targetRef = refFn(db, `${ITEM_SYSTEM_ROOT}/publicStatus/${item.publicCode}`);
  try {
    await setFn(targetRef, payload);
  } catch (err) {
    if (isPermissionDeniedError(err)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
    try {
      await setFn(targetRef, payload);
    } catch {
      // non-fatal after single retry
    }
  }
}

export function parseGameItemRecord(
  fallbackId: string,
  raw: unknown,
  nowMs = Date.now(),
): GameItemRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = normalizeItemId(typeof obj.id === 'string' && obj.id.trim() ? obj.id : fallbackId);
  if (!ITEM_ID_RE.test(id)) return null;

  const pubRaw = typeof obj.publicCode === 'string' ? normalizeItemId(obj.publicCode) : '';
  const publicCode = ITEM_ID_RE.test(pubRaw) ? pubRaw : id;

  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : '';
  if (!name) return null;

  const description = typeof obj.description === 'string' ? obj.description.trim().slice(0, 320) : '';
  const maxRaw = typeof obj.maxUses === 'number' ? obj.maxUses : Number(obj.maxUses);
  const maxUses = Number.isFinite(maxRaw) && maxRaw >= 1 ? Math.min(99, Math.floor(maxRaw)) : 1;

  const usedRaw = typeof obj.usedCount === 'number' ? obj.usedCount : Number(obj.usedCount);
  const usedCount = Number.isFinite(usedRaw) && usedRaw >= 0 ? Math.min(maxUses, Math.floor(usedRaw)) : 0;

  const ownerId = normalizeItemOwnerId(obj.ownerId);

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
  const effective = resolveEffectiveItemStatus(
    {
      status: rawStatus,
      usedCount,
      maxUses,
      expiresAt,
    },
    nowMs,
  );

  return {
    id,
    publicCode,
    name,
    description,
    status: effective === 'valid' ? 'valid' : rawStatus === 'expired' ? 'expired' : effective,
    usedCount,
    maxUses,
    ownerId,
    lastUsedAt,
    ...(lastUsedBy ? { lastUsedBy } : {}),
    ...(expiresAt ? { expiresAt } : {}),
    updatedAtMs,
  };
}

export function parseAllGameItems(raw: unknown, nowMs = Date.now()): GameItemRecord[] {
  if (!raw || typeof raw !== 'object') return [];
  const list: GameItemRecord[] = [];
  if (Array.isArray(raw)) {
    raw.forEach((v, idx) => {
      const parsed = parseGameItemRecord(`ITEM_${idx}`, v, nowMs);
      if (parsed) list.push(parsed);
    });
  } else {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const parsed = parseGameItemRecord(k, v, nowMs);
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
        ? Math.max(0, Math.floor(obj.usedCountAfter))
        : 0;
    const action: ItemUsageAction | undefined =
      obj.action === 'claim' || obj.action === 'transfer' || obj.action === 'use'
        ? obj.action
        : undefined;
    list.push({
      id: k,
      itemId,
      itemName,
      actorCard: typeof obj.actorCard === 'string' ? obj.actorCard.trim().slice(0, 24) : 'GM',
      actorName: typeof obj.actorName === 'string' ? obj.actorName.trim().slice(0, 32) : '現場操作',
      ...(action ? { action } : {}),
      usedCountAfter,
      maxUses,
      usedAtMs,
    });
  }
  list.sort((a, b) => b.usedAtMs - a.usedAtMs);
  return list;
}

export function readLocalFallbackItemsMap(nowMs = Date.now()): Record<string, GameItemRecord> {
  try {
    const raw = localStorage.getItem(LOCAL_ITEMS_FALLBACK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    const items = parseAllGameItems(parsed, nowMs);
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

export async function fetchPublicItemAvailabilityOnce(
  publicCode: string,
  nowMs = Date.now(),
): Promise<{ ok: true; availability: PublicItemAvailability } | { ok: false; error: string }> {
  const normCode = normalizeItemId(publicCode);
  if (!ITEM_ID_RE.test(normCode)) {
    return { ok: false, error: '請輸入有效道具序號（3–32 位英數字與橫線）' };
  }
  if (!isLiveSyncConfigured()) {
    const items = Object.values(readLocalFallbackItemsMap(nowMs));
    const found = items.find((item) => item.publicCode === normCode) ?? null;
    return { ok: true, availability: evaluatePublicItemAvailability(found, nowMs) };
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
    const snap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/publicStatus/${normCode}`));
    return { ok: true, availability: parsePublicStatusAvailability(snap.val(), nowMs) };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export function subscribePublicItemAvailability(
  publicCode: string,
  callbacks: {
    onAvailability: (availability: PublicItemAvailability) => void;
    onError?: (err: string) => void;
  },
  getNowMs: () => number = () => Date.now(),
): () => void {
  const normCode = normalizeItemId(publicCode);
  if (!ITEM_ID_RE.test(normCode)) {
    callbacks.onAvailability('invalid');
    return () => {};
  }

  let expiryTimer: ReturnType<typeof setTimeout> | null = null;
  const clearExpiryTimer = () => {
    if (expiryTimer !== null) {
      clearTimeout(expiryTimer);
      expiryTimer = null;
    }
  };

  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      clearExpiryTimer();
      const nowMs = getNowMs();
      const items = Object.values(readLocalFallbackItemsMap(nowMs));
      const found = items.find((item) => item.publicCode === normCode) ?? null;
      const avail = evaluatePublicItemAvailability(found, nowMs);
      callbacks.onAvailability(avail);
      if (
        avail === 'valid' &&
        found &&
        typeof found.expiresAt === 'number' &&
        Number.isFinite(found.expiresAt) &&
        found.expiresAt > nowMs
      ) {
        const delayMs = Math.min(found.expiresAt - nowMs + 50, 2_147_483_647);
        expiryTimer = setTimeout(() => {
          emitLocal();
        }, delayMs);
      }
    };
    emitLocal();
    if (typeof window === 'undefined') return clearExpiryTimer;
    window.addEventListener(LOCAL_ITEMS_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      clearExpiryTimer();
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
      ref(db, `${ITEM_SYSTEM_ROOT}/publicStatus/${normCode}`),
      (snap) => {
        if (disposed) return;
        clearExpiryTimer();
        const rawVal = snap.val();
        const nowMs = getNowMs();
        const avail = parsePublicStatusAvailability(rawVal, nowMs);
        callbacks.onAvailability(avail);
        if (
          avail === 'valid' &&
          rawVal &&
          typeof rawVal === 'object' &&
          !Array.isArray(rawVal)
        ) {
          const exp = (rawVal as Record<string, unknown>).expiresAt;
          if (typeof exp === 'number' && Number.isFinite(exp) && exp > nowMs) {
            const delayMs = Math.min(exp - nowMs + 50, 2_147_483_647);
            expiryTimer = setTimeout(() => {
              if (!disposed) {
                callbacks.onAvailability(parsePublicStatusAvailability(rawVal, getNowMs()));
              }
            }, delayMs);
          }
        }
      },
      (err) => {
        if (disposed) return;
        clearExpiryTimer();
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      },
    );
  })().catch((err) => {
    if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
  });

  return () => {
    disposed = true;
    clearExpiryTimer();
    try {
      unsub?.();
    } catch {
      // ignore
    }
  };
}

export async function fetchGameItemOnce(
  itemId: string,
  nowMs = Date.now(),
): Promise<{ ok: true; item: GameItemRecord | null } | { ok: false; error: string }> {
  const normId = normalizeItemId(itemId);
  if (!ITEM_ID_RE.test(normId)) {
    return { ok: false, error: '請輸入有效道具序號（3–32 位英數字與橫線）' };
  }
  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap(nowMs);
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
    const snap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normId}`));
    return { ok: true, item: parseGameItemRecord(normId, snap.val(), nowMs) };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return { ok: false, error: '您並非此道具的持有者，無權查看或使用' };
    }
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export function subscribeGameItem(
  itemId: string,
  callbacks: {
    onItem: (item: GameItemRecord | null) => void;
    onAccessRevoked?: () => void;
    onError?: (err: string) => void;
  },
  expectedOwnerCard?: string,
  getNowMs: () => number = () => Date.now(),
): () => void {
  const normId = normalizeItemId(itemId);
  const normExpectedOwner = expectedOwnerCard ? normalizeCardSerial(expectedOwnerCard) : '';
  if (!ITEM_ID_RE.test(normId)) {
    callbacks.onItem(null);
    return () => {};
  }

  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const map = readLocalFallbackItemsMap(getNowMs());
      const found = map[normId] ?? null;
      if (found && normExpectedOwner && found.ownerId !== normExpectedOwner) {
        callbacks.onAccessRevoked?.();
        return;
      }
      callbacks.onItem(found);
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
      ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normId}`),
      (snap) => {
        if (disposed) return;
        const parsed = parseGameItemRecord(normId, snap.val(), getNowMs());
        if (parsed && normExpectedOwner && parsed.ownerId !== normExpectedOwner) {
          callbacks.onAccessRevoked?.();
          return;
        }
        callbacks.onItem(parsed);
      },
      (err) => {
        if (disposed) return;
        if (isPermissionDeniedError(err)) {
          callbacks.onAccessRevoked?.();
          return;
        }
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      },
    );
  })().catch((err) => {
    if (!disposed) {
      if (isPermissionDeniedError(err)) {
        callbacks.onAccessRevoked?.();
      } else {
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      }
    }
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

async function ensurePlayerCardBoundForItems(
  cardSerial: string,
  playerName?: string,
  nowMs = Date.now(),
): Promise<
  | { ok: true; uid: string; cardSerial: string }
  | { ok: false; reason: 'not_owner' | 'auth_disabled' | 'network'; error: string }
> {
  const normCard = normalizeCardSerial(cardSerial);
  const authRes = await ensurePlayerCloudAuth();
  if (!authRes.ok) {
    return {
      ok: false,
      reason: authRes.reason === 'auth_disabled' ? 'auth_disabled' : 'network',
      error: authRes.error,
    };
  }

  try {
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const ownerUidSnap = await get(ref(db, `playerBindings/${normCard}/ownerUid`));
    const boundUid = typeof ownerUidSnap.val() === 'string' ? ownerUidSnap.val() : '';
    if (boundUid === authRes.uid) {
      return { ok: true, uid: authRes.uid, cardSerial: normCard };
    }
    if (boundUid && boundUid !== authRes.uid) {
      return {
        ok: false,
        reason: 'not_owner',
        error: '此村民證編號已由另一部手機裝置綁定，無權存取此帳號道具。',
      };
    }
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return {
        ok: false,
        reason: 'not_owner',
        error: '此村民證編號已由另一部手機裝置綁定，無權存取此帳號道具。',
      };
    }
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }

  const bindRes = await bindPlayerCardInCloud({
    cardSerial: normCard,
    playerName: playerName?.trim() || normCard,
    nowMs,
  });
  if (!bindRes.ok) {
    return {
      ok: false,
      reason:
        bindRes.reason === 'bound_other_device'
          ? 'not_owner'
          : bindRes.reason === 'auth_disabled'
          ? 'auth_disabled'
          : 'network',
      error: bindRes.error,
    };
  }
  return { ok: true, uid: bindRes.uid, cardSerial: normCard };
}

export async function loadOrClaimSecretItemInCloud(params: {
  secretPin: string;
  actorCard?: string;
  actorName?: string;
  isGmStaff?: boolean;
  nowMs?: number;
}): Promise<
  | { ok: true; item: GameItemRecord; justClaimed: boolean }
  | {
      ok: false;
      reason:
        | 'invalid_id'
        | 'identity_required'
        | 'not_found'
        | 'not_owner'
        | 'item_invalid'
        | 'auth_disabled'
        | 'network';
      error: string;
    }
> {
  const normPin = normalizeItemId(params.secretPin);
  if (!ITEM_ID_RE.test(normPin)) {
    return {
      ok: false,
      reason: 'invalid_id',
      error: '請輸入有效私密道具序號（3–32 位英數字與橫線）',
    };
  }

  const nowMs = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );
  const normCard = params.actorCard ? normalizeCardSerial(params.actorCard) : '';

  if (!params.isGmStaff) {
    if (!isValidCardSerialFormat(normCard) || !isValidOfficialCardSerial(normCard)) {
      return {
        ok: false,
        reason: 'identity_required',
        error: '請先綁定您的村民證編號（例如 PV-01），才可認領、查看或使用道具。',
      };
    }
  }

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap(nowMs);
    const current = map[normPin];
    if (!current) {
      return {
        ok: false,
        reason: 'not_found',
        error: '找不到此道具序號，請確認道具編號是否正確。',
      };
    }
    if (params.isGmStaff) {
      return { ok: true, item: current, justClaimed: false };
    }
    if (current.ownerId === UNCLAIMED_OWNER_ID) {
      if (
        resolveEffectiveItemStatus(current, nowMs) !== 'valid' ||
        current.usedCount >= current.maxUses
      ) {
        return {
          ok: false,
          reason: 'item_invalid',
          error: '此道具已失效，無法認領',
        };
      }
      const claimed: GameItemRecord = {
        ...current,
        ownerId: normCard,
        updatedAtMs: nowMs,
      };
      map[normPin] = claimed;
      writeLocalFallbackItemsMap(map);
      return { ok: true, item: claimed, justClaimed: true };
    }
    if (current.ownerId !== normCard) {
      return {
        ok: false,
        reason: 'not_owner',
        error: '您並非此道具的持有者，無權查看或使用',
      };
    }
    return { ok: true, item: current, justClaimed: false };
  }

  try {
    const auth = await getFirebaseAuthLazy();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (params.isGmStaff) {
      if (!auth.currentUser || auth.currentUser.isAnonymous) {
        return {
          ok: false,
          reason: 'auth_disabled',
          error: '請先登入工作人員或總控雲端帳號後再讀取道具。',
        };
      }
    } else {
      const boundRes = await ensurePlayerCardBoundForItems(normCard, params.actorName, nowMs);
      if (!boundRes.ok) {
        return boundRes;
      }
    }
  } catch (err) {
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }

  try {
    const [db, { get, ref, runTransaction, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const itemRef = ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normPin}`);

    let snap;
    try {
      snap = await get(itemRef);
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        return {
          ok: false,
          reason: 'not_owner',
          error: '您並非此道具的持有者，無權查看或使用',
        };
      }
      return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
    }

    const parsed = parseGameItemRecord(normPin, snap.val(), nowMs);
    if (!parsed) {
      return {
        ok: false,
        reason: 'not_found',
        error: '找不到此道具序號，請確認道具編號是否正確。',
      };
    }

    if (params.isGmStaff) {
      return { ok: true, item: parsed, justClaimed: false };
    }

    if (parsed.ownerId === UNCLAIMED_OWNER_ID) {
      if (
        resolveEffectiveItemStatus(parsed, nowMs) !== 'valid' ||
        parsed.usedCount >= parsed.maxUses
      ) {
        if (parsed.status !== 'valid') {
          void syncPublicStatusInvalidInCloud(db, set, ref, parsed, nowMs);
        }
        return {
          ok: false,
          reason: 'item_invalid',
          error: '此道具已失效，無法認領',
        };
      }

      let abortReason: 'not_found' | 'not_owner' | 'item_invalid' | null = null;
      const tx = await runTransaction(itemRef, (currentRaw) => {
        abortReason = null;
        const cur = parseGameItemRecord(normPin, currentRaw, nowMs);
        if (!cur) {
          abortReason = 'not_found';
          return undefined;
        }
        if (cur.ownerId !== UNCLAIMED_OWNER_ID && cur.ownerId !== normCard) {
          abortReason = 'not_owner';
          return undefined;
        }
        if (
          cur.ownerId === UNCLAIMED_OWNER_ID &&
          (resolveEffectiveItemStatus(cur, nowMs) !== 'valid' || cur.usedCount >= cur.maxUses)
        ) {
          abortReason = 'item_invalid';
          return undefined;
        }
        return {
          id: cur.id,
          publicCode: cur.publicCode,
          name: cur.name,
          description: cur.description,
          status: 'valid',
          usedCount: cur.usedCount,
          maxUses: cur.maxUses,
          ownerId: normCard,
          lastUsedAt: cur.lastUsedAt ?? null,
          ...(cur.lastUsedBy ? { lastUsedBy: cur.lastUsedBy } : {}),
          ...(cur.expiresAt ? { expiresAt: cur.expiresAt } : {}),
          updatedAtMs: nowMs,
        };
      }).catch((err) => {
        if (isPermissionDeniedError(err)) {
          abortReason = 'not_owner';
          return null;
        }
        throw err;
      });

      if (!tx || !tx.committed) {
        if (abortReason === 'item_invalid') {
          return {
            ok: false,
            reason: 'item_invalid',
            error: '此道具已失效，無法認領',
          };
        }
        return {
          ok: false,
          reason: abortReason === 'not_found' ? 'not_found' : 'not_owner',
          error:
            abortReason === 'not_found'
              ? '找不到此道具序號，請確認道具編號是否正確。'
              : '您並非此道具的持有者，無權查看或使用',
        };
      }

      const claimed = parseGameItemRecord(normPin, tx.snapshot.val(), nowMs) ?? {
        ...parsed,
        ownerId: normCard,
        updatedAtMs: nowMs,
      };

      await set(ref(db, `${ITEM_SYSTEM_ROOT}/playerItems/${normCard}/${normPin}`), true).catch(() => {
        // non-fatal playerItems index
      });

      const randSuffix = Math.floor(Math.random() * 0xffff)
        .toString(36)
        .padStart(4, '0');
      const logId = `claim_${nowMs.toString(36)}_${randSuffix}`;
      void set(ref(db, `${ITEM_SYSTEM_ROOT}/usageLogs/${logId}`), {
        itemId: claimed.id,
        itemName: claimed.name,
        actorCard: normCard,
        actorName: `${normCard} ${params.actorName?.trim() || '村民'}（認領）`.slice(0, 32),
        action: 'claim',
        usedCountAfter: claimed.usedCount,
        maxUses: claimed.maxUses,
        usedAtMs: nowMs,
      }).catch(() => {
        // non-fatal audit log
      });

      if (resolveEffectiveItemStatus(claimed, nowMs) !== 'valid') {
        void syncPublicStatusInvalidInCloud(db, set, ref, claimed, nowMs);
      }

      return { ok: true, item: claimed, justClaimed: true };
    }

    if (parsed.ownerId !== normCard) {
      return {
        ok: false,
        reason: 'not_owner',
        error: '您並非此道具的持有者，無權查看或使用',
      };
    }

    await set(ref(db, `${ITEM_SYSTEM_ROOT}/playerItems/${normCard}/${normPin}`), true).catch(() => {
      // non-fatal playerItems sync for transferred/assigned items
    });

    if (resolveEffectiveItemStatus(parsed, nowMs) !== 'valid') {
      void syncPublicStatusInvalidInCloud(db, set, ref, parsed, nowMs);
    }

    return { ok: true, item: parsed, justClaimed: false };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return {
        ok: false,
        reason: 'not_owner',
        error: '您並非此道具的持有者，無權查看或使用',
      };
    }
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }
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
    const map = readLocalFallbackItemsMap(nowMs);
    const current = map[normId];
    if (!current) {
      return { ok: false, reason: 'not_found', error: '找不到此道具序號，請確認道具編號是否正確。' };
    }
    if (!params.isGmStaff) {
      if (!isValidCardSerialFormat(normActorCard) || !isValidOfficialCardSerial(normActorCard)) {
        return {
          ok: false,
          reason: 'owner_mismatch',
          error: '請先綁定您的村民證編號，才可使用道具。',
        };
      }
      if (current.ownerId !== normActorCard) {
        return {
          ok: false,
          reason: 'owner_mismatch',
          error: '您並非此道具的持有者，無權查看或使用',
        };
      }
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
    const nextUsed = Math.min(current.maxUses, current.usedCount + 1);
    const nextStatus: ItemStatus = nextUsed >= current.maxUses ? 'exhausted' : 'valid';
    const updated: GameItemRecord = {
      ...current,
      usedCount: nextUsed,
      status: nextStatus,
      ownerId: current.ownerId,
      lastUsedAt: nowMs,
      lastUsedBy: actorLabel,
      updatedAtMs: nowMs,
    };
    map[normId] = updated;
    writeLocalFallbackItemsMap(map);
    return { ok: true, item: updated };
  }

  try {
    const auth = await getFirebaseAuthLazy();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (params.isGmStaff) {
      if (!auth.currentUser || auth.currentUser.isAnonymous) {
        return {
          ok: false,
          reason: 'auth_disabled',
          error: '請先登入工作人員或總控雲端帳號後再核銷道具。',
        };
      }
    } else {
      if (!isValidCardSerialFormat(normActorCard) || !isValidOfficialCardSerial(normActorCard)) {
        return {
          ok: false,
          reason: 'owner_mismatch',
          error: '請先綁定您的村民證編號，才可使用道具。',
        };
      }
      const boundRes = await ensurePlayerCardBoundForItems(normActorCard, params.actorName, nowMs);
      if (!boundRes.ok) {
        return {
          ok: false,
          reason:
            boundRes.reason === 'not_owner'
              ? 'owner_mismatch'
              : boundRes.reason === 'auth_disabled'
              ? 'auth_disabled'
              : 'network',
          error: boundRes.error,
        };
      }
    }
  } catch (err) {
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }

  try {
    const [db, { get, ref, runTransaction, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const itemRef = ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normId}`);
    let abortReason: 'not_found' | 'exhausted' | 'expired' | 'owner_mismatch' | null = null;

    const runConsumeTx = () =>
      runTransaction(itemRef, (currentRaw) => {
        abortReason = null;
        const current = parseGameItemRecord(normId, currentRaw, nowMs);
        if (!current) {
          abortReason = 'not_found';
          return undefined;
        }
        if (!params.isGmStaff && current.ownerId !== normActorCard) {
          abortReason = 'owner_mismatch';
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

        const nextUsed = current.usedCount + 1;
        const nextStatus: ItemStatus = nextUsed >= current.maxUses ? 'exhausted' : 'valid';

        return {
          id: current.id,
          publicCode: current.publicCode,
          name: current.name,
          description: current.description,
          status: nextStatus,
          usedCount: nextUsed,
          maxUses: current.maxUses,
          ownerId: current.ownerId,
          lastUsedAt: nowMs,
          lastUsedBy: actorLabel.slice(0, 48),
          ...(current.expiresAt ? { expiresAt: current.expiresAt } : {}),
          updatedAtMs: nowMs,
        };
      }).catch((err) => {
        if (isPermissionDeniedError(err)) {
          abortReason = 'owner_mismatch';
          return null;
        }
        throw err;
      });

    let tx = await runConsumeTx();
    if ((!tx || !tx.committed) && abortReason === 'not_found' && !tx?.snapshot?.exists()) {
      let probe;
      try {
        probe = await get(itemRef);
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          return {
            ok: false,
            reason: 'owner_mismatch',
            error: '您並非此道具的持有者，無權查看或使用',
          };
        }
        return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
      }
      if (!probe.exists()) {
        return { ok: false, reason: 'not_found', error: '找不到此道具序號，請確認道具編號是否正確。' };
      }
      tx = await runConsumeTx();
    }

    if (!tx || !tx.committed) {
      if (abortReason === 'owner_mismatch') {
        return {
          ok: false,
          reason: 'owner_mismatch',
          error: '您並非此道具的持有者，無權查看或使用',
        };
      }
      if (abortReason === 'not_found') {
        return { ok: false, reason: 'not_found', error: '找不到此道具序號，請確認道具編號是否正確。' };
      }
      const latestItem = tx?.snapshot ? parseGameItemRecord(normId, tx.snapshot.val(), nowMs) : null;
      if (abortReason === 'expired') {
        if (latestItem) void syncPublicStatusInvalidInCloud(db, set, ref, latestItem, nowMs);
        return { ok: false, reason: 'expired', error: '此道具已過期，無法使用。', latestItem };
      }
      if (latestItem) void syncPublicStatusInvalidInCloud(db, set, ref, latestItem, nowMs);
      return {
        ok: false,
        reason: 'exhausted',
        error: '此道具已失效或次數已用盡（已阻擋重複核銷）。',
        latestItem,
      };
    }

    const updatedItem = parseGameItemRecord(normId, tx.snapshot.val(), nowMs);
    if (!updatedItem) {
      return { ok: false, reason: 'network', error: '核銷狀態異常，請重試。' };
    }

    if (updatedItem.status !== 'valid') {
      await syncPublicStatusInvalidInCloud(db, set, ref, updatedItem, nowMs);
    }

    const randSuffix = Math.floor(Math.random() * 0xffff)
      .toString(36)
      .padStart(4, '0');
    const logId = `use_${nowMs.toString(36)}_${randSuffix}`;
    void set(ref(db, `${ITEM_SYSTEM_ROOT}/usageLogs/${logId}`), {
      itemId: updatedItem.id,
      itemName: updatedItem.name,
      actorCard: normActorCard || (params.isGmStaff ? 'GM' : 'ANON'),
      actorName: (params.actorName?.trim() || (params.isGmStaff ? '工作人員' : '村民')).slice(0, 32),
      action: 'use',
      usedCountAfter: updatedItem.usedCount,
      maxUses: updatedItem.maxUses,
      usedAtMs: nowMs,
    }).catch(() => {
      // non-fatal audit log
    });

    return { ok: true, item: updatedItem };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return {
        ok: false,
        reason: 'owner_mismatch',
        error: '您並非此道具的持有者，無權查看或使用',
      };
    }
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }
}

export async function transferGameItemOwnershipInCloud(params: {
  secretPin: string;
  fromCard: string;
  toCard: string;
  fromName?: string;
  nowMs?: number;
}): Promise<
  | { ok: true; item: GameItemRecord; fromCard: string; toCard: string }
  | {
      ok: false;
      reason:
        | 'invalid_id'
        | 'invalid_target'
        | 'same_owner'
        | 'not_found'
        | 'not_owner'
        | 'not_valid'
        | 'auth_disabled'
        | 'network';
      error: string;
    }
> {
  const normPin = normalizeItemId(params.secretPin);
  if (!ITEM_ID_RE.test(normPin)) {
    return { ok: false, reason: 'invalid_id', error: '無效道具序號。' };
  }

  const normFrom = normalizeCardSerial(params.fromCard);
  if (!isValidCardSerialFormat(normFrom) || !isValidOfficialCardSerial(normFrom)) {
    return { ok: false, reason: 'not_owner', error: '您並非此道具的持有者，無權查看或使用' };
  }

  const normTo = normalizeCardSerial(params.toCard);
  if (!isValidCardSerialFormat(normTo) || !isValidOfficialCardSerial(normTo)) {
    return {
      ok: false,
      reason: 'invalid_target',
      error: '請輸入有效的接收方玩家編號（PV-01 至 PV-30）。',
    };
  }

  if (normTo === normFrom) {
    return {
      ok: false,
      reason: 'same_owner',
      error: '接收方不可為目前持有者本人，請輸入其他玩家編號。',
    };
  }

  const nowMs = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap(nowMs);
    const current = map[normPin];
    if (!current) {
      return { ok: false, reason: 'not_found', error: '找不到此道具序號。' };
    }
    if (current.ownerId !== normFrom) {
      return { ok: false, reason: 'not_owner', error: '您並非此道具的持有者，無權查看或使用' };
    }
    if (resolveEffectiveItemStatus(current, nowMs) !== 'valid' || current.usedCount >= current.maxUses) {
      return { ok: false, reason: 'not_valid', error: '此道具已失效或次數已用盡，無法轉讓。' };
    }
    const updated: GameItemRecord = {
      ...current,
      ownerId: normTo,
      updatedAtMs: nowMs,
    };
    map[normPin] = updated;
    writeLocalFallbackItemsMap(map);
    return { ok: true, item: updated, fromCard: normFrom, toCard: normTo };
  }

  const boundRes = await ensurePlayerCardBoundForItems(normFrom, params.fromName, nowMs);
  if (!boundRes.ok) {
    return boundRes;
  }

  try {
    const [db, { get, ref, remove, runTransaction, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const itemRef = ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normPin}`);
    let abortReason: 'not_found' | 'not_owner' | 'not_valid' | null = null;

    const runTransferTx = () =>
      runTransaction(itemRef, (currentRaw) => {
        abortReason = null;
        const cur = parseGameItemRecord(normPin, currentRaw, nowMs);
        if (!cur) {
          abortReason = 'not_found';
          return undefined;
        }
        if (cur.ownerId !== normFrom) {
          abortReason = 'not_owner';
          return undefined;
        }
        if (resolveEffectiveItemStatus(cur, nowMs) !== 'valid' || cur.usedCount >= cur.maxUses) {
          abortReason = 'not_valid';
          return undefined;
        }
        return {
          id: cur.id,
          publicCode: cur.publicCode,
          name: cur.name,
          description: cur.description,
          status: cur.status,
          usedCount: cur.usedCount,
          maxUses: cur.maxUses,
          ownerId: normTo,
          lastTransferFrom: normFrom,
          lastUsedAt: cur.lastUsedAt ?? null,
          ...(cur.lastUsedBy ? { lastUsedBy: cur.lastUsedBy } : {}),
          ...(cur.expiresAt ? { expiresAt: cur.expiresAt } : {}),
          updatedAtMs: nowMs,
        };
      }).catch((err) => {
        if (isPermissionDeniedError(err)) {
          abortReason = 'not_owner';
          return null;
        }
        throw err;
      });

    let tx = await runTransferTx();
    if ((!tx || !tx.committed) && abortReason === 'not_found' && !tx?.snapshot?.exists()) {
      let probe;
      try {
        probe = await get(itemRef);
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          return { ok: false, reason: 'not_owner', error: '您並非此道具的持有者，無權查看或使用' };
        }
        return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
      }
      if (!probe.exists()) {
        return { ok: false, reason: 'not_found', error: '找不到此道具序號。' };
      }
      tx = await runTransferTx();
    }

    if (!tx || !tx.committed) {
      if (abortReason === 'not_found') {
        return { ok: false, reason: 'not_found', error: '找不到此道具序號。' };
      }
      if (abortReason === 'not_valid') {
        return { ok: false, reason: 'not_valid', error: '此道具已失效或次數已用盡，無法轉讓。' };
      }
      return { ok: false, reason: 'not_owner', error: '您並非此道具的持有者，無權查看或使用' };
    }

    const updated = parseGameItemRecord(normPin, tx.snapshot.val(), nowMs);
    if (!updated) {
      return { ok: false, reason: 'network', error: '轉讓狀態異常，請重試。' };
    }

    await Promise.allSettled([
      remove(ref(db, `${ITEM_SYSTEM_ROOT}/playerItems/${normFrom}/${normPin}`)),
      set(ref(db, `${ITEM_SYSTEM_ROOT}/playerItems/${normTo}/${normPin}`), true),
    ]);

    const randSuffix = Math.floor(Math.random() * 0xffff)
      .toString(36)
      .padStart(4, '0');
    const logId = `xfer_${nowMs.toString(36)}_${randSuffix}`;
    void set(ref(db, `${ITEM_SYSTEM_ROOT}/usageLogs/${logId}`), {
      itemId: updated.id,
      itemName: updated.name,
      actorCard: normFrom,
      actorName: `${normFrom} → ${normTo}（過戶）`.slice(0, 32),
      action: 'transfer',
      usedCountAfter: updated.usedCount,
      maxUses: updated.maxUses,
      usedAtMs: nowMs,
    }).catch(() => {
      // non-fatal audit log
    });

    return { ok: true, item: updated, fromCard: normFrom, toCard: normTo };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return { ok: false, reason: 'not_owner', error: '您並非此道具的持有者，無權查看或使用' };
    }
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }
}

export async function ensureTestingItemsInitializedInCloud(
  nowMs = Date.now(),
): Promise<{ ok: true; createdIds: string[] } | { ok: false; error: string }> {
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));
  const createdIds: string[] = [];

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap(ts);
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
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (!auth.currentUser) {
      const authRes = await ensurePlayerCloudAuth();
      if (!authRes.ok) {
        return { ok: false, error: authRes.error };
      }
    }

    const isStaffUser = Boolean(
      auth.currentUser && !auth.currentUser.isAnonymous && auth.currentUser.email,
    );

    const [db, { get, ref, runTransaction, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    for (const def of TESTING_GAME_ITEMS) {
      const itemRef = ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${def.id}`);
      let shouldCreateSecret = false;
      try {
        const existing = await get(itemRef);
        shouldCreateSecret = !existing.exists();
      } catch (err) {
        // PERMISSION_DENIED means secretItem already exists and belongs to another player
        if (!isPermissionDeniedError(err)) {
          throw err;
        }
      }

      let createdSecretThisRun = false;
      if (shouldCreateSecret) {
        const tx = await runTransaction(itemRef, (currentRaw) => {
          if (currentRaw !== null && currentRaw !== undefined) {
            return undefined;
          }
          return {
            ...def,
            updatedAtMs: ts,
          };
        }).catch(() => null);
        if (tx?.committed) {
          createdIds.push(def.id);
          createdSecretThisRun = true;
        }
      }

      const pubToSecRef = ref(db, `${ITEM_SYSTEM_ROOT}/publicToSecret/${def.publicCode}`);
      if (isStaffUser) {
        try {
          const existingMap = await get(pubToSecRef);
          if (!existingMap.exists()) {
            await set(pubToSecRef, def.id);
          }
        } catch {
          // non-fatal
        }
      } else if (shouldCreateSecret || createdSecretThisRun) {
        await set(pubToSecRef, def.id).catch(() => {
          // already exists or requires no write
        });
      }

      const pubStatusRef = ref(db, `${ITEM_SYSTEM_ROOT}/publicStatus/${def.publicCode}`);
      try {
        const existingPub = await get(pubStatusRef);
        if (!existingPub.exists()) {
          await set(pubStatusRef, { status: 'valid', updatedAtMs: ts }).catch(() => {});
        }
      } catch {
        // non-fatal publicStatus check
      }
    }

    return { ok: true, createdIds };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
