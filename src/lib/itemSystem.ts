import { isValidOfficialCardSerial } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  formatLiveSyncErrorZh,
  getFirebaseAuthLazy,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError as isPermissionDeniedError,
  runTransactionWithLiveSeed,
  subscribeAuthedRtdbValue,
} from './liveSync';
import {
  bindPlayerCardInCloud,
  ensurePlayerCloudAuth,
  isValidCardSerialFormat,
  NAME_MISMATCH_ERROR_MSG,
  normalizeCardSerial,
} from './playerIdentity';
import { OFFICIAL_CARD_RANGE_LABEL, toPlayerProfileKey } from './playerConfig';

export const ITEM_SYSTEM_ROOT = 'itemSystem';
export const UNCLAIMED_OWNER_ID = 'UNCLAIMED';
export const LOCAL_ITEMS_FALLBACK_KEY = 'polar_items_local_v2';
export const LOCAL_ITEMS_EVENT = 'polar-local-items-change';
export const LOCAL_ITEM_EFFECTS_FALLBACK_KEY = 'polar_item_effects_local_v1';
export const LOCAL_ITEM_EFFECTS_EVENT = 'polar-local-item-effects-change';

const ITEM_ID_RE = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;
const EFFECT_EVENT_ID_RE = /^[a-zA-Z0-9_-]{6,64}$/;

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
    description: '系統測試專用（多次使用型）：最多可使用 5 次，由持有者本人激活後交目標玩家當面按下「已確定」才正式扣次。',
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

export type ItemUsageAction = 'use' | 'claim';

export interface ItemUsageLogRecord {
  id: string;
  itemId: string;
  itemName: string;
  actorCard: string;
  actorName: string;
  targetCard?: string;
  action?: ItemUsageAction;
  usedCountAfter: number;
  maxUses: number;
  usedAtMs: number;
}

export type ItemEffectTargetMode = 'player' | 'self_or_field';
export type ItemEffectSettlementStatus = 'pending' | 'settled';
export type ItemEffectSettlementMode = 'face_to_face' | 'target_remote' | 'gm';

export interface ItemEffectEventRecord {
  id: string;
  itemId?: string;
  itemName: string;
  itemDescription: string;
  usedCountAfter: number;
  maxUses: number;
  actorUid: string;
  actorCard: string;
  actorName: string;
  anonymousActor?: boolean;
  targetMode: ItemEffectTargetMode;
  targetCard?: string;
  status: ItemEffectSettlementStatus;
  createdAtMs: number;
  settledAtMs?: number;
  settledByMode?: ItemEffectSettlementMode;
  settledByCard?: string;
  settledByLabel?: string;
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
      obj.action === 'claim' || obj.action === 'use'
        ? obj.action
        : undefined;
    const rawTarget = typeof obj.targetCard === 'string' ? normalizeCardSerial(obj.targetCard) : '';
    const targetCard = rawTarget && isValidCardSerialFormat(rawTarget) ? rawTarget : undefined;
    list.push({
      id: k,
      itemId,
      itemName,
      actorCard: typeof obj.actorCard === 'string' ? obj.actorCard.trim().slice(0, 24) : 'GM',
      actorName: typeof obj.actorName === 'string' ? obj.actorName.trim().slice(0, 32) : '現場操作',
      ...(targetCard ? { targetCard } : {}),
      ...(action ? { action } : {}),
      usedCountAfter,
      maxUses,
      usedAtMs,
    });
  }
  list.sort((a, b) => b.usedAtMs - a.usedAtMs);
  return list;
}

export function parseItemEffectEvent(fallbackId: string, raw: unknown): ItemEffectEventRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const idRaw = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : fallbackId.trim();
  if (!EFFECT_EVENT_ID_RE.test(idRaw)) return null;

  const itemName = typeof obj.itemName === 'string' ? obj.itemName.trim().slice(0, 80) : '';
  if (!itemName) return null;

  const itemDescription =
    typeof obj.itemDescription === 'string' ? obj.itemDescription.trim().slice(0, 320) : '';
  const maxRaw = typeof obj.maxUses === 'number' ? obj.maxUses : Number(obj.maxUses);
  const maxUses = Number.isFinite(maxRaw) && maxRaw >= 1 ? Math.min(99, Math.floor(maxRaw)) : 1;
  const usedRaw =
    typeof obj.usedCountAfter === 'number' ? obj.usedCountAfter : Number(obj.usedCountAfter);
  const usedCountAfter =
    Number.isFinite(usedRaw) && usedRaw >= 1 ? Math.min(maxUses, Math.floor(usedRaw)) : 1;

  const actorUid = typeof obj.actorUid === 'string' ? obj.actorUid.trim().slice(0, 128) : '';
  if (!actorUid) return null;

  const actorCardRaw = typeof obj.actorCard === 'string' ? normalizeCardSerial(obj.actorCard) : '';
  const actorCard =
    actorCardRaw && (isValidCardSerialFormat(actorCardRaw) || actorCardRaw === 'GM')
      ? actorCardRaw
      : '';
  const anonymousActor = obj.anonymousActor === true;
  const actorName = anonymousActor
    ? '匿名玩家'
    : typeof obj.actorName === 'string' && obj.actorName.trim()
    ? obj.actorName.trim().slice(0, 48)
    : actorCard || '現場操作';

  const targetMode: ItemEffectTargetMode =
    obj.targetMode === 'player' ? 'player' : 'self_or_field';
  const targetCardRaw =
    typeof obj.targetCard === 'string' ? normalizeCardSerial(obj.targetCard) : '';
  const targetCard =
    targetMode === 'player' && isValidCardSerialFormat(targetCardRaw) ? targetCardRaw : undefined;
  if (targetMode === 'player' && !targetCard) return null;

  const createdAtMs =
    typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
      ? Math.max(0, Math.floor(obj.createdAtMs))
      : 0;
  if (createdAtMs <= 0) return null;

  const status: ItemEffectSettlementStatus = obj.status === 'settled' ? 'settled' : 'pending';
  const settledAtMs =
    status === 'settled' && typeof obj.settledAtMs === 'number' && Number.isFinite(obj.settledAtMs)
      ? Math.max(0, Math.floor(obj.settledAtMs))
      : undefined;
  const settledByCard =
    typeof obj.settledByCard === 'string' && obj.settledByCard.trim()
      ? obj.settledByCard.trim().slice(0, 24)
      : undefined;
  const settledByLabel =
    typeof obj.settledByLabel === 'string' && obj.settledByLabel.trim()
      ? obj.settledByLabel.trim().slice(0, 64)
      : undefined;
  const settledByMode: ItemEffectSettlementMode | undefined =
    obj.settledByMode === 'face_to_face' ||
    obj.settledByMode === 'target_remote' ||
    obj.settledByMode === 'gm'
      ? obj.settledByMode
      : undefined;

  const itemIdCandidate = typeof obj.itemId === 'string' ? normalizeItemId(obj.itemId) : '';
  const itemId = itemIdCandidate && ITEM_ID_RE.test(itemIdCandidate) ? itemIdCandidate : undefined;

  return {
    id: idRaw,
    ...(itemId ? { itemId } : {}),
    itemName,
    itemDescription,
    usedCountAfter,
    maxUses,
    actorUid,
    actorCard: anonymousActor ? '' : actorCard,
    actorName,
    ...(anonymousActor ? { anonymousActor: true } : {}),
    targetMode,
    ...(targetCard ? { targetCard } : {}),
    status,
    createdAtMs,
    ...(settledAtMs ? { settledAtMs } : {}),
    ...(settledByMode ? { settledByMode } : {}),
    ...(settledByCard ? { settledByCard } : {}),
    ...(settledByLabel ? { settledByLabel } : {}),
  };
}

export function parseItemEffectEventsList(raw: unknown): ItemEffectEventRecord[] {
  if (!raw || typeof raw !== 'object') return [];
  const list: ItemEffectEventRecord[] = [];
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = parseItemEffectEvent(k, v);
    if (parsed) list.push(parsed);
  }
  list.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
    return b.createdAtMs - a.createdAtMs || a.id.localeCompare(b.id);
  });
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

export function readLocalFallbackEffectEventsMap(): Record<string, ItemEffectEventRecord> {
  try {
    const raw = localStorage.getItem(LOCAL_ITEM_EFFECTS_FALLBACK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    const list = parseItemEffectEventsList(parsed);
    const out: Record<string, ItemEffectEventRecord> = {};
    for (const ev of list) {
      out[ev.id] = ev;
    }
    return out;
  } catch {
    return {};
  }
}

export function writeLocalFallbackEffectEventsMap(
  map: Record<string, ItemEffectEventRecord>,
): void {
  try {
    localStorage.setItem(LOCAL_ITEM_EFFECTS_FALLBACK_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(LOCAL_ITEM_EFFECTS_EVENT));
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
  const unsubAuthed = subscribeAuthedRtdbValue({
    path: `${ITEM_SYSTEM_ROOT}/publicStatus/${normCode}`,
    ensureAuth: ensurePlayerCloudAuth,
    onSnapshot: (snap) => {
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
    onAuthFailure: (res) => {
      if (disposed) return;
      clearExpiryTimer();
      callbacks.onError?.(res.error);
    },
    onError: (err) => {
      if (disposed) return;
      clearExpiryTimer();
      callbacks.onError?.(formatLiveSyncErrorZh(err));
    },
  });

  return () => {
    disposed = true;
    clearExpiryTimer();
    unsubAuthed();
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
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export function subscribeGameItem(
  itemId: string,
  callbacks: {
    onItem: (item: GameItemRecord | null) => void;
    onError?: (err: string) => void;
  },
  getNowMs: () => number = () => Date.now(),
): () => void {
  const normId = normalizeItemId(itemId);
  if (!ITEM_ID_RE.test(normId)) {
    callbacks.onItem(null);
    return () => {};
  }

  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const map = readLocalFallbackItemsMap(getNowMs());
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
  const unsubAuthed = subscribeAuthedRtdbValue({
    path: `${ITEM_SYSTEM_ROOT}/secretItems/${normId}`,
    ensureAuth: ensurePlayerCloudAuth,
    onSnapshot: (snap) => {
      if (disposed) return;
      callbacks.onItem(parseGameItemRecord(normId, snap.val(), getNowMs()));
    },
    onAuthFailure: (res) => {
      if (!disposed) callbacks.onError?.(res.error);
    },
    onError: (err) => {
      if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
    },
  });

  return () => {
    disposed = true;
    unsubAuthed();
  };
}

export async function fetchItemEffectEventOnce(
  eventId: string,
): Promise<{ ok: true; event: ItemEffectEventRecord | null } | { ok: false; error: string }> {
  const cleanId = eventId.trim();
  if (!EFFECT_EVENT_ID_RE.test(cleanId)) {
    return { ok: false, error: '無效道具結算編號' };
  }
  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackEffectEventsMap();
    return { ok: true, event: map[cleanId] ?? null };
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
    const snap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/effectEvents/${cleanId}`));
    return { ok: true, event: parseItemEffectEvent(cleanId, snap.val()) };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export function subscribeItemEffectEvent(
  eventId: string,
  callbacks: {
    onEvent: (event: ItemEffectEventRecord | null) => void;
    onError?: (err: string) => void;
  },
): () => void {
  const cleanId = eventId.trim();
  if (!EFFECT_EVENT_ID_RE.test(cleanId)) {
    callbacks.onEvent(null);
    return () => {};
  }

  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const map = readLocalFallbackEffectEventsMap();
      callbacks.onEvent(map[cleanId] ?? null);
    };
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_ITEM_EFFECTS_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_ITEM_EFFECTS_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  let disposed = false;
  const unsub = subscribeAuthedRtdbValue({
    path: `${ITEM_SYSTEM_ROOT}/effectEvents/${cleanId}`,
    ensureAuth: ensurePlayerCloudAuth,
    onSnapshot: (snap) => {
      if (disposed) return;
      callbacks.onEvent(parseItemEffectEvent(cleanId, snap.val()));
    },
    onAuthFailure: (res) => {
      if (!disposed) callbacks.onError?.(res.error);
    },
    onError: (err) => {
      if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
    },
  });

  return () => {
    disposed = true;
    unsub();
  };
}

export function subscribePlayerItemEffectInbox(
  cardSerial: string,
  callbacks: {
    onEvents: (events: ItemEffectEventRecord[]) => void;
    onError?: (err: string) => void;
  },
): () => void {
  const normCard = normalizeCardSerial(cardSerial);
  if (!isValidCardSerialFormat(normCard)) {
    callbacks.onEvents([]);
    return () => {};
  }

  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const all = Object.values(readLocalFallbackEffectEventsMap());
      const inbox = all.filter(
        (ev) => ev.targetMode === 'player' && ev.targetCard === normCard,
      );
      inbox.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
        return b.createdAtMs - a.createdAtMs || a.id.localeCompare(b.id);
      });
      callbacks.onEvents(inbox);
    };
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_ITEM_EFFECTS_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_ITEM_EFFECTS_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  let disposed = false;
  const unsub = subscribeAuthedRtdbValue({
    path: `${ITEM_SYSTEM_ROOT}/playerInbox/${normCard}`,
    ensureAuth: ensurePlayerCloudAuth,
    onSnapshot: (snap) => {
      if (disposed) return;
      callbacks.onEvents(parseItemEffectEventsList(snap.val()));
    },
    onAuthFailure: (res) => {
      if (!disposed) callbacks.onError?.(res.error);
    },
    onError: (err) => {
      if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
    },
  });

  return () => {
    disposed = true;
    unsub();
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

  return subscribeAuthedRtdbValue({
    path: `${ITEM_SYSTEM_ROOT}/playerItems/${normCard}`,
    ensureAuth: ensurePlayerCloudAuth,
    onSnapshot: (snap) => {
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
    onAuthFailure: (res) => {
      callbacks.onError?.(res.error);
    },
    onError: (err) => {
      callbacks.onError?.(formatLiveSyncErrorZh(err));
    },
  });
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

  const playerKey = toPlayerProfileKey(normCard);
  try {
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const playerSnap = await get(ref(db, `players/${playerKey}`));
    if (playerSnap.exists()) {
      const pVal = playerSnap.val() as { ownerUid?: unknown; playerName?: unknown } | null;
      const boundUid = pVal && typeof pVal.ownerUid === 'string' ? pVal.ownerUid : '';
      const existingName =
        pVal && typeof pVal.playerName === 'string' ? pVal.playerName.trim() : '';
      if (boundUid === authRes.uid) {
        return { ok: true, uid: authRes.uid, cardSerial: normCard };
      }
      if (existingName && playerName?.trim() && existingName !== playerName.trim()) {
        return {
          ok: false,
          reason: 'not_owner',
          error: NAME_MISMATCH_ERROR_MSG,
        };
      }
    }
  } catch (err) {
    if (!isPermissionDeniedError(err)) {
      return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
    }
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
        bindRes.reason === 'bound_other_device' || bindRes.reason === 'name_mismatch'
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
        error: `請先輸入您的玩家數字編號（${OFFICIAL_CARD_RANGE_LABEL}，例如 1），才可認領或激活使用道具。`,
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
        error: `此道具目前持有者為 ${current.ownerId} 號玩家，僅限持有人本人激活使用。`,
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
    const [db, { get, ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const itemRef = ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normPin}`);

    let snap;
    try {
      snap = await get(itemRef);
    } catch (err) {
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

      let abortReason: 'not_found' | 'already_claimed' | 'item_invalid' | 'permission_denied' | null =
        null;
      let claimErrorDetail = '';
      const tx = await runTransactionWithLiveSeed(itemRef, (currentRaw) => {
        abortReason = null;
        const cur = parseGameItemRecord(normPin, currentRaw, nowMs);
        if (!cur) {
          abortReason = 'not_found';
          return undefined;
        }
        if (cur.ownerId !== UNCLAIMED_OWNER_ID) {
          abortReason = 'already_claimed';
          return undefined;
        }
        if (resolveEffectiveItemStatus(cur, nowMs) !== 'valid' || cur.usedCount >= cur.maxUses) {
          abortReason = 'item_invalid';
          return undefined;
        }
        const rawObj = (
          currentRaw && typeof currentRaw === 'object' ? currentRaw : {}
        ) as Record<string, unknown>;
        return {
          id: typeof rawObj.id === 'string' ? rawObj.id : cur.id,
          publicCode: typeof rawObj.publicCode === 'string' ? rawObj.publicCode : cur.publicCode,
          name: typeof rawObj.name === 'string' ? rawObj.name : cur.name,
          ...(typeof rawObj.description === 'string' ? { description: rawObj.description } : {}),
          status: 'valid',
          usedCount: cur.usedCount,
          maxUses: cur.maxUses,
          ownerId: normCard,
          lastUsedAt: cur.lastUsedAt ?? null,
          ...(typeof rawObj.lastUsedBy === 'string' ? { lastUsedBy: rawObj.lastUsedBy } : {}),
          ...(typeof rawObj.expiresAt === 'number' && Number.isFinite(rawObj.expiresAt)
            ? { expiresAt: rawObj.expiresAt }
            : {}),
          updatedAtMs: nowMs,
        };
      }).catch((err) => {
        if (isPermissionDeniedError(err)) {
          abortReason = 'permission_denied';
          claimErrorDetail = formatLiveSyncErrorZh(err);
          return null;
        }
        throw err;
      });

      if (abortReason === 'already_claimed' && tx?.snapshot?.exists()) {
        const latest = parseGameItemRecord(normPin, tx.snapshot.val(), nowMs);
        if (latest) {
          if (latest.ownerId !== normCard) {
            return {
              ok: false,
              reason: 'not_owner',
              error: `此道具已由 ${latest.ownerId} 號玩家認領持有，僅限持有人本人激活使用。`,
            };
          }
          return { ok: true, item: latest, justClaimed: true };
        }
      }

      if (!tx || !tx.committed) {
        if (abortReason === 'item_invalid') {
          return {
            ok: false,
            reason: 'item_invalid',
            error: '此道具已失效，無法認領',
          };
        }
        if (abortReason === 'not_found') {
          return {
            ok: false,
            reason: 'not_found',
            error: '找不到此道具序號，請確認道具編號是否正確。',
          };
        }
        return {
          ok: false,
          reason: 'network',
          error:
            claimErrorDetail ||
            '認領道具未能完成：請確認道具尚未過期且安全規則（FIREBASE_SETUP.md）已發布，再重試一次。',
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
        actorName: `${normCard} 號 ${params.actorName?.trim() || '村民'}（認領）`.slice(0, 32),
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
        error: `此道具目前持有者為 ${parsed.ownerId} 號玩家，僅限持有人本人激活使用。`,
      };
    }

    await set(ref(db, `${ITEM_SYSTEM_ROOT}/playerItems/${normCard}/${normPin}`), true).catch(() => {
      // non-fatal playerItems sync
    });

    if (resolveEffectiveItemStatus(parsed, nowMs) !== 'valid') {
      void syncPublicStatusInvalidInCloud(db, set, ref, parsed, nowMs);
    }

    return { ok: true, item: parsed, justClaimed: false };
  } catch (err) {
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }
}

export async function useGameItemInCloud(params: {
  itemId: string;
  actorCard?: string;
  actorName?: string;
  isGmStaff?: boolean;
  targetMode?: ItemEffectTargetMode;
  targetCard?: string;
  anonymousActor?: boolean;
  faceToFaceConfirmed?: boolean;
  nowMs?: number;
}): Promise<
  | { ok: true; item: GameItemRecord; effectEvent: ItemEffectEventRecord }
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'exhausted'
        | 'expired'
        | 'owner_mismatch'
        | 'invalid_target'
        | 'auth_disabled'
        | 'network';
      error: string;
      latestItem?: GameItemRecord | null;
    }
> {
  const normId = normalizeItemId(params.itemId);
  if (!ITEM_ID_RE.test(normId)) {
    return { ok: false, reason: 'not_found', error: '無效道具序號，請檢查後重試。' };
  }

  const targetMode: ItemEffectTargetMode =
    params.targetMode === 'player' ? 'player' : 'self_or_field';
  const normTargetCard = params.targetCard ? normalizeCardSerial(params.targetCard) : '';
  if (targetMode === 'player') {
    if (!isValidCardSerialFormat(normTargetCard) || !isValidOfficialCardSerial(normTargetCard)) {
      return {
        ok: false,
        reason: 'invalid_target',
        error: `請選擇或輸入有效的目標玩家數字編號（${OFFICIAL_CARD_RANGE_LABEL}）。`,
      };
    }
  }

  const nowMs = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );
  const normActorCard = params.actorCard ? normalizeCardSerial(params.actorCard) : '';
  const actorLabel = params.isGmStaff
    ? `GM (${params.actorName?.trim() || '總控'})`
    : normActorCard && params.actorName?.trim()
    ? `${normActorCard} 號 ${params.actorName.trim()}`
    : normActorCard
    ? `${normActorCard} 號`
    : params.actorName?.trim() || '匿名參加者';
  const isAnon = Boolean(params.anonymousActor && !params.isGmStaff && !params.faceToFaceConfirmed);
  const faceToFace = Boolean(params.faceToFaceConfirmed);

  const buildEffectEvent = (
    eventId: string,
    updatedItem: GameItemRecord,
    actorUid: string,
    includeItemId: boolean,
  ): ItemEffectEventRecord => {
    const actorCard = isAnon ? '' : normActorCard || (params.isGmStaff ? 'GM' : '');
    const actorName = isAnon ? '匿名玩家' : actorLabel.slice(0, 48);
    return {
      id: eventId,
      ...(includeItemId ? { itemId: updatedItem.id } : {}),
      itemName: updatedItem.name,
      itemDescription: updatedItem.description,
      usedCountAfter: updatedItem.usedCount,
      maxUses: updatedItem.maxUses,
      actorUid,
      actorCard,
      actorName,
      ...(isAnon ? { anonymousActor: true } : {}),
      targetMode,
      ...(targetMode === 'player' && normTargetCard ? { targetCard: normTargetCard } : {}),
      status: faceToFace ? 'settled' : 'pending',
      createdAtMs: nowMs,
      ...(faceToFace
        ? {
            settledAtMs: nowMs,
            settledByMode: 'face_to_face' as const,
            ...(normTargetCard ? { settledByCard: normTargetCard } : {}),
            settledByLabel: normTargetCard
              ? `${normTargetCard} 號（現場面對面已確定）`
              : '現場面對面已確定',
          }
        : {}),
    };
  };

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
          error: '請先輸入您的玩家數字編號，才可使用道具。',
        };
      }
      if (current.ownerId !== normActorCard) {
        return {
          ok: false,
          reason: 'owner_mismatch',
          error:
            current.ownerId === UNCLAIMED_OWNER_ID
              ? '此道具尚未認領，請先透過 2.2 輸入私碼激活認領。'
              : `此道具目前持有人為 ${current.ownerId} 號玩家，僅限持有人本人使用。`,
          latestItem: current,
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

    const randSuffix = Math.floor(Math.random() * 0xffff)
      .toString(36)
      .padStart(4, '0');
    const eventId = `eff_${nowMs.toString(36)}_${randSuffix}`;
    const effectEvent = buildEffectEvent(
      eventId,
      updated,
      params.isGmStaff ? 'local-gm' : `local-${normActorCard}`,
      targetMode !== 'player',
    );
    const effectsMap = readLocalFallbackEffectEventsMap();
    effectsMap[eventId] = effectEvent;
    writeLocalFallbackEffectEventsMap(effectsMap);

    return { ok: true, item: updated, effectEvent };
  }

  let actorUid = '';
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
      actorUid = auth.currentUser.uid;
    } else {
      if (!isValidCardSerialFormat(normActorCard) || !isValidOfficialCardSerial(normActorCard)) {
        return {
          ok: false,
          reason: 'owner_mismatch',
          error: '請先輸入您的玩家數字編號，才可使用道具。',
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
      actorUid = boundRes.uid;
    }
  } catch (err) {
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }

  try {
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const itemRef = ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normId}`);
    let abortReason: 'not_found' | 'exhausted' | 'expired' | 'owner_mismatch' | 'permission_denied' | null =
      null;
    let permErrorMsg = '';

    const tx = await runTransactionWithLiveSeed(itemRef, (currentRaw) => {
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

      const rawObj = (
        currentRaw && typeof currentRaw === 'object' ? currentRaw : {}
      ) as Record<string, unknown>;
      const nextUsed = current.usedCount + 1;
      const nextStatus: ItemStatus = nextUsed >= current.maxUses ? 'exhausted' : 'valid';

      return {
        id: typeof rawObj.id === 'string' ? rawObj.id : current.id,
        publicCode: typeof rawObj.publicCode === 'string' ? rawObj.publicCode : current.publicCode,
        name: typeof rawObj.name === 'string' ? rawObj.name : current.name,
        ...(typeof rawObj.description === 'string' ? { description: rawObj.description } : {}),
        status: nextStatus,
        usedCount: nextUsed,
        maxUses: current.maxUses,
        ownerId: current.ownerId,
        lastUsedAt: nowMs,
        lastUsedBy: actorLabel.slice(0, 48),
        ...(typeof rawObj.expiresAt === 'number' && Number.isFinite(rawObj.expiresAt)
          ? { expiresAt: rawObj.expiresAt }
          : {}),
        updatedAtMs: nowMs,
      };
    }).catch((err) => {
      if (isPermissionDeniedError(err)) {
        abortReason = 'permission_denied';
        permErrorMsg = formatLiveSyncErrorZh(err);
        return null;
      }
      throw err;
    });

    if (!tx || !tx.committed) {
      if (abortReason === 'permission_denied') {
        return {
          ok: false,
          reason: 'network',
          error:
            permErrorMsg ||
            '使用道具未能完成：請確認道具尚未過期且安全規則（FIREBASE_SETUP.md）已發布，再重試一次。',
        };
      }
      if (abortReason === 'not_found') {
        return { ok: false, reason: 'not_found', error: '找不到此道具序號，請確認道具編號是否正確。' };
      }
      const latestItem = tx?.snapshot ? parseGameItemRecord(normId, tx.snapshot.val(), nowMs) : null;
      if (abortReason === 'owner_mismatch') {
        return {
          ok: false,
          reason: 'owner_mismatch',
          error:
            latestItem && latestItem.ownerId !== UNCLAIMED_OWNER_ID
              ? `此道具目前持有人為 ${latestItem.ownerId} 號玩家，僅限持有人本人使用。`
              : '此道具尚未認領或持有人身分不符，無法使用。',
          latestItem,
        };
      }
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

    if (!params.isGmStaff && normActorCard) {
      await set(ref(db, `${ITEM_SYSTEM_ROOT}/playerItems/${normActorCard}/${normId}`), true).catch(
        () => {
          // non-fatal playerItems index sync
        },
      );
    }

    if (updatedItem.status !== 'valid') {
      await syncPublicStatusInvalidInCloud(db, set, ref, updatedItem, nowMs);
    }

    const randSuffix = Math.floor(Math.random() * 0xffff)
      .toString(36)
      .padStart(4, '0');
    const eventId = `eff_${nowMs.toString(36)}_${randSuffix}`;
    const effectPayload = buildEffectEvent(eventId, updatedItem, actorUid, targetMode !== 'player');

    await set(ref(db, `${ITEM_SYSTEM_ROOT}/effectEvents/${eventId}`), effectPayload);

    if (!faceToFace && targetMode === 'player' && normTargetCard) {
      const inboxPayload = { ...effectPayload };
      delete inboxPayload.itemId;
      await set(ref(db, `${ITEM_SYSTEM_ROOT}/playerInbox/${normTargetCard}/${eventId}`), inboxPayload);
    }

    const logId = `use_${nowMs.toString(36)}_${randSuffix}`;
    const logActorName =
      targetMode === 'player' && normTargetCard
        ? `${params.actorName?.trim() || `${normActorCard} 號` || '玩家'} → ${normTargetCard} 號`
        : params.actorName?.trim() || (params.isGmStaff ? '工作人員' : '村民');
    void set(ref(db, `${ITEM_SYSTEM_ROOT}/usageLogs/${logId}`), {
      itemId: updatedItem.id,
      itemName: updatedItem.name,
      actorCard: normActorCard || (params.isGmStaff ? 'GM' : 'ANON'),
      actorName: logActorName.slice(0, 32),
      ...(targetMode === 'player' && normTargetCard ? { targetCard: normTargetCard } : {}),
      action: 'use',
      usedCountAfter: updatedItem.usedCount,
      maxUses: updatedItem.maxUses,
      usedAtMs: nowMs,
    }).catch(() => {
      // non-fatal audit log
    });

    return { ok: true, item: updatedItem, effectEvent: effectPayload };
  } catch (err) {
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }
}

export async function settleItemEffectEventInCloud(params: {
  eventId: string;
  mode: ItemEffectSettlementMode;
  targetCard?: string;
  settlerCard?: string;
  settlerLabel?: string;
  nowMs?: number;
}): Promise<
  | { ok: true; event: ItemEffectEventRecord; alreadySettled: boolean }
  | { ok: false; error: string }
> {
  const cleanId = params.eventId.trim();
  if (!EFFECT_EVENT_ID_RE.test(cleanId)) {
    return { ok: false, error: '無效道具結算編號' };
  }

  const nowMs = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );
  const normSettlerCard = params.settlerCard ? normalizeCardSerial(params.settlerCard) : '';
  const normTargetArg = params.targetCard ? normalizeCardSerial(params.targetCard) : '';
  const fallbackLabel =
    params.mode === 'gm'
      ? 'GM 代為結算'
      : params.mode === 'face_to_face'
      ? normTargetArg
        ? `${normTargetArg}（當面確認結算）`
        : '目標玩家（當面確認結算）'
      : normSettlerCard
      ? `${normSettlerCard}（遠端本人確認）`
      : '目標玩家（遠端本人確認）';
  const cleanSettlerLabel = (params.settlerLabel?.trim() || fallbackLabel).slice(0, 64);

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackEffectEventsMap();
    const cur = map[cleanId];
    if (!cur) {
      return { ok: false, error: '找不到此道具使用結算紀錄。' };
    }
    if (cur.status === 'settled') {
      return { ok: true, event: cur, alreadySettled: true };
    }
    const settled: ItemEffectEventRecord = {
      ...cur,
      status: 'settled',
      settledAtMs: nowMs,
      settledByMode: params.mode,
      ...(normSettlerCard ? { settledByCard: normSettlerCard } : {}),
      settledByLabel: cleanSettlerLabel,
    };
    map[cleanId] = settled;
    writeLocalFallbackEffectEventsMap(map);
    return { ok: true, event: settled, alreadySettled: false };
  }

  try {
    const auth = await getFirebaseAuthLazy();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (params.mode === 'gm') {
      if (!auth.currentUser || auth.currentUser.isAnonymous || !auth.currentUser.email) {
        return { ok: false, error: '請先登入總控或關主雲端帳號後再代為結算' };
      }
      await auth.currentUser.getIdToken().catch(() => {});
    } else if (
      params.mode === 'target_remote' &&
      normSettlerCard &&
      isValidCardSerialFormat(normSettlerCard) &&
      isValidOfficialCardSerial(normSettlerCard)
    ) {
      const boundRes = await ensurePlayerCardBoundForItems(normSettlerCard, undefined, nowMs);
      if (!boundRes.ok) {
        return { ok: false, error: boundRes.error };
      }
    } else {
      const authRes = await ensurePlayerCloudAuth();
      if (!authRes.ok) {
        return { ok: false, error: authRes.error };
      }
    }
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }

  try {
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const eventRef = ref(db, `${ITEM_SYSTEM_ROOT}/effectEvents/${cleanId}`);
    let notFound = false;
    let alreadySettled = false;

    const tx = await runTransactionWithLiveSeed(eventRef, (currentRaw) => {
      notFound = false;
      alreadySettled = false;
      const cur = parseItemEffectEvent(cleanId, currentRaw);
      if (!cur) {
        notFound = true;
        return undefined;
      }
      if (cur.status === 'settled') {
        alreadySettled = true;
        return undefined;
      }
      const rawObj = (
        currentRaw && typeof currentRaw === 'object' ? currentRaw : {}
      ) as Record<string, unknown>;
      return {
        ...rawObj,
        id: cleanId,
        status: 'settled',
        settledAtMs: nowMs,
        settledByMode: params.mode,
        ...(normSettlerCard ? { settledByCard: normSettlerCard } : {}),
        settledByLabel: cleanSettlerLabel,
      };
    });

    if (alreadySettled && tx?.snapshot?.exists()) {
      const latest = parseItemEffectEvent(cleanId, tx.snapshot.val());
      if (latest) {
        if (latest.targetMode === 'player' && latest.targetCard) {
          const inboxPayload = { ...latest };
          delete inboxPayload.itemId;
          void set(
            ref(db, `${ITEM_SYSTEM_ROOT}/playerInbox/${latest.targetCard}/${cleanId}`),
            inboxPayload,
          ).catch(() => {});
        }
        return { ok: true, event: latest, alreadySettled: true };
      }
    }

    if (!tx || !tx.committed) {
      if (notFound) {
        return { ok: false, error: '找不到此道具使用結算紀錄。' };
      }
      return { ok: false, error: '道具結算未能完成，請稍候重試。' };
    }

    const settled = parseItemEffectEvent(cleanId, tx.snapshot.val());
    if (!settled) {
      return { ok: false, error: '結算資料異常，請重試。' };
    }

    if (settled.targetMode === 'player' && settled.targetCard) {
      const inboxPayload = { ...settled };
      delete inboxPayload.itemId;
      await set(
        ref(db, `${ITEM_SYSTEM_ROOT}/playerInbox/${settled.targetCard}/${cleanId}`),
        inboxPayload,
      ).catch(() => {
        // non-fatal inbox mirror update
      });
    }

    return { ok: true, event: settled, alreadySettled: false };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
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

    const [db, { get, ref, set }] = await Promise.all([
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
        if (!isPermissionDeniedError(err)) {
          throw err;
        }
      }

      let createdSecretThisRun = false;
      if (shouldCreateSecret) {
        const tx = await runTransactionWithLiveSeed(itemRef, (currentRaw) => {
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
