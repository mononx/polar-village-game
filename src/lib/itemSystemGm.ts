import { isLiveSyncConfigured } from './firebaseConfig';
import { formatLiveSyncErrorZh, getFirebaseAuthLazy, getFirebaseDatabaseLazy } from './liveSync';
import { isValidCardSerialFormat, normalizeCardSerial } from './playerIdentity';
import {
  ITEM_SYSTEM_ROOT,
  LOCAL_ITEMS_EVENT,
  TESTING_GAME_ITEMS,
  isValidItemId,
  normalizeItemId,
  parseAllGameItems,
  parseGameItemRecord,
  parseItemUsageLogs,
  readLocalFallbackItemsMap,
  resolveEffectiveItemStatus,
  writeLocalFallbackItemsMap,
  type GameItemRecord,
  type ItemStatus,
  type ItemUsageLogRecord,
} from './itemSystem';

export const DEMO_GAME_ITEMS: GameItemRecord[] = [
  ...TESTING_GAME_ITEMS.map((item) => ({ ...item })),
  {
    id: 'ITEM-ONCE-01',
    name: '一次性免死金牌（示範）',
    description: '單次有效道具：於關鍵階段出示並由玩家或關主點選核銷，使用 1 次後立即變為已失效。',
    status: 'valid',
    usedCount: 0,
    maxUses: 1,
    ownerId: 'PV-03',
    lockToOwner: false,
    lastUsedAt: null,
    updatedAtMs: 0,
  },
  {
    id: 'ITEM-MULTI-05',
    name: '極地補給通行證（5 次）',
    description: '多次使用道具：最多可核銷 5 次（例如補領道具、減免通行或特別技能發動）。',
    status: 'valid',
    usedCount: 0,
    maxUses: 5,
    ownerId: 'PV-03',
    lockToOwner: false,
    lastUsedAt: null,
    updatedAtMs: 0,
  },
  {
    id: 'ITEM-USED-02',
    name: '已耗盡舊護符（示範）',
    description: '用來展示「已使用 2/2 次」時自動標紅為已失效、使用按鈕反灰鎖死且重整不復原。',
    status: 'exhausted',
    usedCount: 2,
    maxUses: 2,
    ownerId: '',
    lockToOwner: false,
    lastUsedAt: 1765200000000,
    lastUsedBy: '示範記錄',
    updatedAtMs: 1765200000000,
  },
];

export function generateItemId(prefix = 'ITEM'): string {
  const cleanPrefix = normalizeItemId(prefix) || 'ITEM';
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${cleanPrefix}-${rand}`.slice(0, 32);
}

export function subscribeAllGameItemsGm(callbacks: {
  onItems: (items: GameItemRecord[]) => void;
  onLogs: (logs: ItemUsageLogRecord[]) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      callbacks.onItems(parseAllGameItems(readLocalFallbackItemsMap()));
      callbacks.onLogs([]);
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
  const unsubs: Array<() => void> = [];

  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;
      unsubs.push(
        onValue(
          ref(db, `${ITEM_SYSTEM_ROOT}/items`),
          (snap) => {
            if (!disposed) callbacks.onItems(parseAllGameItems(snap.val()));
          },
          (err) => {
            if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
          },
        ),
      );
      unsubs.push(
        onValue(
          ref(db, `${ITEM_SYSTEM_ROOT}/usageLogs`),
          (snap) => {
            if (!disposed) callbacks.onLogs(parseItemUsageLogs(snap.val()));
          },
          (err) => {
            if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
          },
        ),
      );
    })
    .catch((err) => {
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

export async function saveGameItemInCloud(params: {
  item: GameItemRecord;
  previousOwnerId?: string;
}): Promise<{ ok: true; item: GameItemRecord } | { ok: false; error: string }> {
  const normId = normalizeItemId(params.item.id);
  if (!isValidItemId(normId)) {
    return { ok: false, error: '道具識別碼請使用 3–32 位英文字母、數字或橫線' };
  }
  const cleanName = params.item.name.trim().slice(0, 80);
  if (!cleanName) {
    return { ok: false, error: '請輸入道具名稱' };
  }
  const cleanDesc = params.item.description.trim().slice(0, 320);
  const maxUses = Math.max(1, Math.min(99, Math.floor(params.item.maxUses || 1)));
  const usedCount = Math.max(0, Math.min(maxUses, Math.floor(params.item.usedCount || 0)));
  const rawOwner = params.item.ownerId.trim();
  const normOwner = normalizeCardSerial(rawOwner);
  const ownerId = isValidCardSerialFormat(normOwner) ? normOwner : rawOwner.slice(0, 32);
  const nowMs = Math.max(
    1,
    Math.floor(Number.isFinite(params.item.updatedAtMs) && params.item.updatedAtMs > 0 ? params.item.updatedAtMs : Date.now()),
  );
  const status = resolveEffectiveItemStatus({
    status: params.item.status,
    usedCount,
    maxUses,
    expiresAt: params.item.expiresAt,
  });

  const normalized: GameItemRecord = {
    id: normId,
    name: cleanName,
    description: cleanDesc,
    status,
    usedCount,
    maxUses,
    ownerId,
    ...(params.item.lockToOwner ? { lockToOwner: true } : {}),
    lastUsedAt: params.item.lastUsedAt ?? null,
    ...(params.item.lastUsedBy ? { lastUsedBy: params.item.lastUsedBy.slice(0, 48) } : {}),
    ...(params.item.expiresAt ? { expiresAt: params.item.expiresAt } : {}),
    updatedAtMs: nowMs,
  };

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap();
    map[normId] = normalized;
    writeLocalFallbackItemsMap(map);
    return { ok: true, item: normalized };
  }

  try {
    const [db, auth, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再儲存道具' };
    }

    const patch: Record<string, unknown> = {
      [`items/${normId}`]: normalized,
    };
    const prevOwnerNorm = params.previousOwnerId ? normalizeCardSerial(params.previousOwnerId) : '';
    if (prevOwnerNorm && isValidCardSerialFormat(prevOwnerNorm) && prevOwnerNorm !== ownerId) {
      patch[`playerItems/${prevOwnerNorm}/${normId}`] = null;
    }
    if (ownerId && isValidCardSerialFormat(ownerId)) {
      patch[`playerItems/${ownerId}/${normId}`] = true;
    }
    await update(ref(db, ITEM_SYSTEM_ROOT), patch);
    return { ok: true, item: normalized };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function setGameItemStatusInCloud(
  itemId: string,
  status: ItemStatus,
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const normId = normalizeItemId(itemId);
  if (!isValidItemId(normId)) return { ok: false, error: '無效道具序號' };
  const ts = Math.max(1, Math.floor(nowMs));

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap();
    const cur = map[normId];
    if (!cur) return { ok: false, error: '找不到道具' };
    map[normId] = { ...cur, status, updatedAtMs: ts };
    writeLocalFallbackItemsMap(map);
    return { ok: true };
  }

  try {
    const [db, auth, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控或關主雲端帳號' };
    }
    const snap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/items/${normId}`));
    const cur = parseGameItemRecord(normId, snap.val());
    if (!cur) return { ok: false, error: '找不到此道具' };
    const resolvedStatus: ItemStatus =
      status === 'valid' && cur.usedCount >= cur.maxUses ? 'exhausted' : status;
    await update(ref(db, `${ITEM_SYSTEM_ROOT}/items/${normId}`), {
      status: resolvedStatus,
      updatedAtMs: ts,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function resetGameItemUsesInCloud(
  itemId: string,
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const normId = normalizeItemId(itemId);
  if (!isValidItemId(normId)) return { ok: false, error: '無效道具序號' };
  const ts = Math.max(1, Math.floor(nowMs));

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap();
    const cur = map[normId];
    if (!cur) return { ok: false, error: '找不到道具' };
    map[normId] = {
      ...cur,
      status: 'valid',
      usedCount: 0,
      lastUsedAt: null,
      lastUsedBy: undefined,
      updatedAtMs: ts,
    };
    writeLocalFallbackItemsMap(map);
    return { ok: true };
  }

  try {
    const [db, auth, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再重設使用次數' };
    }
    await update(ref(db, `${ITEM_SYSTEM_ROOT}/items/${normId}`), {
      status: 'valid',
      usedCount: 0,
      lastUsedAt: null,
      lastUsedBy: null,
      updatedAtMs: ts,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function deleteGameItemInCloud(
  itemId: string,
  ownerId?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const normId = normalizeItemId(itemId);
  if (!isValidItemId(normId)) return { ok: false, error: '無效道具序號' };

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap();
    delete map[normId];
    writeLocalFallbackItemsMap(map);
    return { ok: true };
  }

  try {
    const [db, auth, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再刪除道具' };
    }
    const patch: Record<string, unknown> = {
      [`items/${normId}`]: null,
    };
    const ownerNorm = ownerId ? normalizeCardSerial(ownerId) : '';
    if (ownerNorm && isValidCardSerialFormat(ownerNorm)) {
      patch[`playerItems/${ownerNorm}/${normId}`] = null;
    }
    await update(ref(db, ITEM_SYSTEM_ROOT), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function seedDemoGameItemsInCloud(
  nowMs = Date.now(),
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const ts = Math.max(1, Math.floor(nowMs));
  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap();
    for (const demo of DEMO_GAME_ITEMS) {
      map[demo.id] = {
        ...demo,
        updatedAtMs: demo.updatedAtMs || ts,
      };
    }
    writeLocalFallbackItemsMap(map);
    return { ok: true, count: DEMO_GAME_ITEMS.length };
  }

  try {
    const [db, auth, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再載入示範道具' };
    }
    const patch: Record<string, unknown> = {};
    for (const demo of DEMO_GAME_ITEMS) {
      const normalized: GameItemRecord = {
        ...demo,
        updatedAtMs: demo.updatedAtMs || ts,
      };
      patch[`items/${demo.id}`] = normalized;
      if (demo.ownerId && isValidCardSerialFormat(demo.ownerId)) {
        patch[`playerItems/${demo.ownerId}/${demo.id}`] = true;
      }
    }
    await update(ref(db, ITEM_SYSTEM_ROOT), patch);
    return { ok: true, count: DEMO_GAME_ITEMS.length };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
