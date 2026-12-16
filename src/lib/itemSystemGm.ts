import { isLiveSyncConfigured } from './firebaseConfig';
import { formatLiveSyncErrorZh, getFirebaseAuthLazy, getFirebaseDatabaseLazy } from './liveSync';
import { isValidCardSerialFormat, normalizeCardSerial } from './playerIdentity';
import {
  ITEM_SYSTEM_ROOT,
  LOCAL_ITEMS_EVENT,
  TESTING_GAME_ITEMS,
  UNCLAIMED_OWNER_ID,
  isValidItemId,
  normalizeItemId,
  normalizeItemOwnerId,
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
    publicCode: 'PUB-ONCE-01',
    name: '一次性免死金牌（示範）',
    description: '單次有效道具：卡面公開碼 PUB-ONCE-01 供 2.1 查真偽；持有人 PV-03 可於 2.2 使用或轉讓。',
    status: 'valid',
    usedCount: 0,
    maxUses: 1,
    ownerId: 'PV-03',
    lastUsedAt: null,
    updatedAtMs: 0,
  },
  {
    id: 'ITEM-MULTI-05',
    publicCode: 'PUB-MULTI-05',
    name: '極地補給通行證（5 次）',
    description: '多次使用道具：卡面公開碼 PUB-MULTI-05 供 2.1 查真偽；最多可核銷 5 次並支援轉讓。',
    status: 'valid',
    usedCount: 0,
    maxUses: 5,
    ownerId: 'PV-03',
    lastUsedAt: null,
    updatedAtMs: 0,
  },
  {
    id: 'ITEM-USED-02',
    publicCode: 'PUB-USED-02',
    name: '已耗盡舊護符（示範）',
    description: '用來展示「已使用 2/2 次」時自動標紅為已失效、使用按鈕反灰鎖死且重整不復原。',
    status: 'exhausted',
    usedCount: 2,
    maxUses: 2,
    ownerId: UNCLAIMED_OWNER_ID,
    lastUsedAt: 1765200000000,
    lastUsedBy: '示範記錄',
    updatedAtMs: 1765200000000,
  },
];

const ITEM_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateItemId(prefix = 'ITEM'): string {
  const cleanPrefix = normalizeItemId(prefix) || 'ITEM';
  let suffix = '';
  const bytes = new Uint8Array(8);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i += 1) {
      suffix += ITEM_CODE_ALPHABET[bytes[i] % ITEM_CODE_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < 8; i += 1) {
      suffix += ITEM_CODE_ALPHABET[Math.floor(Math.random() * ITEM_CODE_ALPHABET.length)];
    }
  }
  return `${cleanPrefix}-${suffix}`.slice(0, 32);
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
          ref(db, `${ITEM_SYSTEM_ROOT}/secretItems`),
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
  previousPublicCode?: string;
}): Promise<{ ok: true; item: GameItemRecord } | { ok: false; error: string }> {
  const normId = normalizeItemId(params.item.id);
  if (!isValidItemId(normId)) {
    return { ok: false, error: '私密核銷碼請使用 3–32 位英文字母、數字或橫線' };
  }
  const pubCandidate = normalizeItemId(params.item.publicCode || '');
  const publicCode = isValidItemId(pubCandidate) ? pubCandidate : normId;

  const cleanName = params.item.name.trim().slice(0, 80);
  if (!cleanName) {
    return { ok: false, error: '請輸入道具名稱' };
  }
  const cleanDesc = params.item.description.trim().slice(0, 320);
  const maxUses = Math.max(1, Math.min(99, Math.floor(params.item.maxUses || 1)));
  const usedCount = Math.max(0, Math.min(maxUses, Math.floor(params.item.usedCount || 0)));
  const ownerId = normalizeItemOwnerId(params.item.ownerId);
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
    publicCode,
    name: cleanName,
    description: cleanDesc,
    status,
    usedCount,
    maxUses,
    ownerId,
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
      [`secretItems/${normId}`]: normalized,
      [`publicStatus/${publicCode}`]: {
        status: status === 'valid' ? 'valid' : 'invalid',
        ...(normalized.expiresAt ? { expiresAt: normalized.expiresAt } : {}),
        updatedAtMs: nowMs,
      },
      [`publicToSecret/${publicCode}`]: normId,
    };

    const prevPub = params.previousPublicCode ? normalizeItemId(params.previousPublicCode) : '';
    if (prevPub && isValidItemId(prevPub) && prevPub !== publicCode) {
      patch[`publicStatus/${prevPub}`] = null;
      patch[`publicToSecret/${prevPub}`] = null;
    }

    const prevOwnerNorm = params.previousOwnerId ? normalizeCardSerial(params.previousOwnerId) : '';
    if (
      prevOwnerNorm &&
      prevOwnerNorm !== UNCLAIMED_OWNER_ID &&
      isValidCardSerialFormat(prevOwnerNorm) &&
      prevOwnerNorm !== ownerId
    ) {
      patch[`playerItems/${prevOwnerNorm}/${normId}`] = null;
    }
    if (ownerId !== UNCLAIMED_OWNER_ID && isValidCardSerialFormat(ownerId)) {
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
    const nextItem: GameItemRecord = { ...cur, status, updatedAtMs: ts };
    if (status === 'valid' && cur.expiresAt && cur.expiresAt <= ts) {
      delete nextItem.expiresAt;
    }
    map[normId] = nextItem;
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
    const snap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normId}`));
    const cur = parseGameItemRecord(normId, snap.val());
    if (!cur) return { ok: false, error: '找不到此道具' };
    const resolvedStatus: ItemStatus =
      status === 'valid' && cur.usedCount >= cur.maxUses ? 'exhausted' : status;
    const clearExpiredAt = resolvedStatus === 'valid' && Boolean(cur.expiresAt && cur.expiresAt <= ts);
    const patch: Record<string, unknown> = {
      [`secretItems/${normId}/status`]: resolvedStatus,
      [`secretItems/${normId}/updatedAtMs`]: ts,
      [`publicStatus/${cur.publicCode}`]: {
        status: resolvedStatus === 'valid' ? 'valid' : 'invalid',
        ...(!clearExpiredAt && cur.expiresAt ? { expiresAt: cur.expiresAt } : {}),
        updatedAtMs: ts,
      },
    };
    if (clearExpiredAt) {
      patch[`secretItems/${normId}/expiresAt`] = null;
    }
    await update(ref(db, ITEM_SYSTEM_ROOT), patch);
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
    const nextItem: GameItemRecord = {
      ...cur,
      status: 'valid',
      usedCount: 0,
      lastUsedAt: null,
      lastUsedBy: undefined,
      updatedAtMs: ts,
    };
    if (cur.expiresAt && cur.expiresAt <= ts) {
      delete nextItem.expiresAt;
    }
    map[normId] = nextItem;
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
      return { ok: false, error: '請先登入總控雲端帳號後再重設使用次數' };
    }
    const snap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normId}`));
    const cur = parseGameItemRecord(normId, snap.val());
    const pubCode = cur?.publicCode || normId;
    const clearExpiredAt = Boolean(cur?.expiresAt && cur.expiresAt <= ts);
    const patch: Record<string, unknown> = {
      [`secretItems/${normId}/status`]: 'valid',
      [`secretItems/${normId}/usedCount`]: 0,
      [`secretItems/${normId}/lastUsedAt`]: null,
      [`secretItems/${normId}/lastUsedBy`]: null,
      [`secretItems/${normId}/updatedAtMs`]: ts,
      [`publicStatus/${pubCode}`]: {
        status: 'valid',
        ...(!clearExpiredAt && cur?.expiresAt ? { expiresAt: cur.expiresAt } : {}),
        updatedAtMs: ts,
      },
    };
    if (clearExpiredAt) {
      patch[`secretItems/${normId}/expiresAt`] = null;
    }
    await update(ref(db, ITEM_SYSTEM_ROOT), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function resetGameItemOwnerInCloud(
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
      ownerId: UNCLAIMED_OWNER_ID,
      updatedAtMs: ts,
    };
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
      return { ok: false, error: '請先登入總控雲端帳號後再重設持有者' };
    }
    const snap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normId}`));
    const cur = parseGameItemRecord(normId, snap.val());
    if (!cur) return { ok: false, error: '找不到此道具' };

    const patch: Record<string, unknown> = {
      [`secretItems/${normId}/ownerId`]: UNCLAIMED_OWNER_ID,
      [`secretItems/${normId}/updatedAtMs`]: ts,
    };
    if (
      cur.ownerId &&
      cur.ownerId !== UNCLAIMED_OWNER_ID &&
      isValidCardSerialFormat(cur.ownerId)
    ) {
      patch[`playerItems/${cur.ownerId}/${normId}`] = null;
    }
    await update(ref(db, ITEM_SYSTEM_ROOT), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function deleteGameItemInCloud(
  itemId: string,
  ownerId?: string,
  publicCode?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const normId = normalizeItemId(itemId);
  if (!isValidItemId(normId)) return { ok: false, error: '無效道具序號' };
  const normPub = normalizeItemId(publicCode || '') || normId;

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
      [`secretItems/${normId}`]: null,
      [`publicStatus/${normPub}`]: null,
      [`publicToSecret/${normPub}`]: null,
    };
    const ownerNorm = ownerId ? normalizeCardSerial(ownerId) : '';
    if (
      ownerNorm &&
      ownerNorm !== UNCLAIMED_OWNER_ID &&
      isValidCardSerialFormat(ownerNorm)
    ) {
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
    let createdCount = 0;
    for (const demo of DEMO_GAME_ITEMS) {
      if (map[demo.id]) continue;
      map[demo.id] = {
        ...demo,
        updatedAtMs: demo.updatedAtMs || ts,
      };
      createdCount += 1;
    }
    if (createdCount > 0) {
      writeLocalFallbackItemsMap(map);
    }
    return { ok: true, count: createdCount };
  }

  try {
    const [db, auth, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再載入示範道具' };
    }
    const existingSnap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/secretItems`));
    const existingObj = existingSnap.val();
    const existingIds = new Set(
      existingObj && typeof existingObj === 'object' && !Array.isArray(existingObj)
        ? Object.keys(existingObj as Record<string, unknown>).map((k) => normalizeItemId(k))
        : [],
    );

    const patch: Record<string, unknown> = {};
    let createdCount = 0;
    for (const demo of DEMO_GAME_ITEMS) {
      if (existingIds.has(demo.id)) continue;
      const normalized: GameItemRecord = {
        ...demo,
        updatedAtMs: demo.updatedAtMs || ts,
      };
      patch[`secretItems/${demo.id}`] = normalized;
      patch[`publicStatus/${demo.publicCode}`] = {
        status: normalized.status === 'valid' ? 'valid' : 'invalid',
        updatedAtMs: ts,
      };
      patch[`publicToSecret/${demo.publicCode}`] = demo.id;
      if (
        demo.ownerId &&
        demo.ownerId !== UNCLAIMED_OWNER_ID &&
        isValidCardSerialFormat(demo.ownerId)
      ) {
        patch[`playerItems/${demo.ownerId}/${demo.id}`] = true;
      }
      createdCount += 1;
    }
    if (createdCount > 0) {
      await update(ref(db, ITEM_SYSTEM_ROOT), patch);
    }
    return { ok: true, count: createdCount };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
