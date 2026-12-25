import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureAnyManagementAuthReady,
  ensureCommandAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  runTransactionWithLiveSeed,
  subscribeStaffRtdbNodes,
} from './liveSync';
import {
  ITEM_SYSTEM_ROOT,
  LOCAL_ITEM_EFFECTS_EVENT,
  LOCAL_ITEMS_EVENT,
  TESTING_GAME_ITEMS,
  isValidItemId,
  normalizeItemId,
  normalizePublicLookupCode,
  parseAllGameItems,
  parseGameItemRecord,
  parseItemEffectEventsList,
  parseItemUsageLogs,
  readLocalFallbackEffectEventsMap,
  readLocalFallbackItemsMap,
  resolveEffectiveItemStatus,
  writeLocalFallbackItemsMap,
  type GameItemRecord,
  type ItemEffectEventRecord,
  type ItemStatus,
  type ItemUsageLogRecord,
} from './itemSystem';
import { POLAR_VILLAGE_ITEM_LIST } from '../data/polarVillageItemList';

export const DEMO_GAME_ITEMS: GameItemRecord[] = [
  ...TESTING_GAME_ITEMS.map((item) => ({ ...item })),
  {
    id: 'ITEM-ONCE-01',
    publicCode: 'PUB-ONCE-01',
    name: '一次性免死金牌（示範）',
    description: '單次有效道具：卡面公開碼 PUB-ONCE-01 供 2.1 查真偽；任何已登入玩家可於 2.2 輸入私碼激活並交目標玩家當面按下確認。',
    status: 'valid',
    usedCount: 0,
    maxUses: 1,
    lastUsedAt: null,
    updatedAtMs: 0,
  },
  {
    id: 'ITEM-MULTI-05',
    publicCode: 'PUB-MULTI-05',
    name: '極地補給通行證（5 次）',
    description: '多次使用道具：卡面公開碼 PUB-MULTI-05 供 2.1 查真偽；最多可核銷 5 次，每次需輸入私碼激活並由目標玩家面對面按下確認。',
    status: 'valid',
    usedCount: 0,
    maxUses: 5,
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

export function subscribeAllGameItemsGm(
  callbacks: {
    onItems: (items: GameItemRecord[]) => void;
    onLogs: (logs: ItemUsageLogRecord[]) => void;
    onEffects?: (effects: ItemEffectEventRecord[]) => void;
    onError?: (err: string) => void;
  },
  getNowMs: () => number = () => Date.now(),
): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      callbacks.onItems(parseAllGameItems(readLocalFallbackItemsMap(getNowMs()), getNowMs()));
      callbacks.onLogs([]);
      callbacks.onEffects?.(parseItemEffectEventsList(readLocalFallbackEffectEventsMap()));
    };
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_ITEMS_EVENT, emitLocal);
    window.addEventListener(LOCAL_ITEM_EFFECTS_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_ITEMS_EVENT, emitLocal);
      window.removeEventListener(LOCAL_ITEM_EFFECTS_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  return subscribeStaffRtdbNodes(
    [
      {
        path: `${ITEM_SYSTEM_ROOT}/secretItems`,
        onSnapshot: (snap) => {
          callbacks.onItems(parseAllGameItems(snap.val(), getNowMs()));
        },
      },
      {
        path: `${ITEM_SYSTEM_ROOT}/usageLogs`,
        onSnapshot: (snap) => {
          callbacks.onLogs(parseItemUsageLogs(snap.val()));
        },
      },
      {
        path: `${ITEM_SYSTEM_ROOT}/effectEvents`,
        onSnapshot: (snap) => {
          callbacks.onEffects?.(parseItemEffectEventsList(snap.val()));
        },
      },
    ],
    callbacks.onError,
  );
}

export async function saveGameItemInCloud(params: {
  item: GameItemRecord;
  previousPublicCode?: string;
  preserveLiveUsage?: boolean;
  nowMs?: number;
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
  const nowMs = Math.max(
    1,
    Math.floor(
      Number.isFinite(params.nowMs) && (params.nowMs as number) > 0
        ? (params.nowMs as number)
        : Number.isFinite(params.item.updatedAtMs) && params.item.updatedAtMs > 0
        ? params.item.updatedAtMs
        : Date.now(),
    ),
  );
  const status = resolveEffectiveItemStatus(
    {
      status: params.item.status,
      usedCount,
      maxUses,
      expiresAt: params.item.expiresAt,
    },
    nowMs,
  );

  const normalized: GameItemRecord = {
    id: normId,
    publicCode,
    name: cleanName,
    description: cleanDesc,
    status,
    usedCount,
    maxUses,
    lastUsedAt: params.item.lastUsedAt ?? null,
    ...(params.item.lastUsedBy ? { lastUsedBy: params.item.lastUsedBy.slice(0, 48) } : {}),
    ...(params.item.expiresAt ? { expiresAt: params.item.expiresAt } : {}),
    ...(params.item.effectType ? { effectType: params.item.effectType } : {}),
    ...(params.item.activatedAtMs ? { activatedAtMs: params.item.activatedAtMs } : {}),
    ...(params.item.activatedRound ? { activatedRound: params.item.activatedRound } : {}),
    updatedAtMs: nowMs,
  };

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap(nowMs);
    const collision = Object.values(map).find(
      (other) => other.id !== normId && other.publicCode === publicCode,
    );
    if (collision) {
      return {
        ok: false,
        error: `公開驗證碼「${publicCode}」已被其他道具（${collision.id}）使用，請更換其他公開碼。`,
      };
    }
    const live = params.preserveLiveUsage ? map[normId] : undefined;
    if (live) {
      const mergedUsed = Math.max(0, Math.min(maxUses, live.usedCount));
      const mergedStatus = resolveEffectiveItemStatus(
        {
          status: live.status,
          usedCount: mergedUsed,
          maxUses,
          expiresAt: live.expiresAt,
        },
        nowMs,
      );
      const merged: GameItemRecord = {
        ...normalized,
        status: mergedStatus,
        usedCount: mergedUsed,
        lastUsedAt: live.lastUsedAt ?? null,
        ...(live.lastUsedBy ? { lastUsedBy: live.lastUsedBy } : {}),
        ...(live.expiresAt ? { expiresAt: live.expiresAt } : {}),
        ...(live.effectType ? { effectType: live.effectType } : {}),
        ...(live.activatedAtMs ? { activatedAtMs: live.activatedAtMs } : {}),
        ...(live.activatedRound ? { activatedRound: live.activatedRound } : {}),
        updatedAtMs: nowMs,
      };
      map[normId] = merged;
      writeLocalFallbackItemsMap(map);
      return { ok: true, item: merged };
    }
    map[normId] = normalized;
    writeLocalFallbackItemsMap(map);
    return { ok: true, item: normalized };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再儲存道具' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const existingMapSnap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/publicToSecret/${publicCode}`));
    const mappedRaw = existingMapSnap.val();
    const mappedId = typeof mappedRaw === 'string' ? normalizeItemId(mappedRaw) : '';
    if (mappedId && mappedId !== normId) {
      const mappedItemSnap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${mappedId}`));
      if (mappedItemSnap.exists()) {
        return {
          ok: false,
          error: `公開驗證碼「${publicCode}」已被其他道具（${mappedId}）使用，請更換其他公開碼。`,
        };
      }
    }

    let finalSaved: GameItemRecord = normalized;
    let actualPrevPub = params.previousPublicCode ? normalizeItemId(params.previousPublicCode) : '';

    if (params.preserveLiveUsage) {
      const itemRef = ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normId}`);
      const tx = await runTransactionWithLiveSeed(itemRef, (currentRaw) => {
        const live = parseGameItemRecord(normId, currentRaw, nowMs);
        if (!live) {
          finalSaved = normalized;
          return normalized;
        }
        actualPrevPub = live.publicCode;
        const mergedUsed = Math.max(0, Math.min(maxUses, live.usedCount));
        const mergedStatus = resolveEffectiveItemStatus(
          {
            status: live.status,
            usedCount: mergedUsed,
            maxUses,
            expiresAt: live.expiresAt,
          },
          nowMs,
        );
        finalSaved = {
          id: normId,
          publicCode,
          name: cleanName,
          description: cleanDesc,
          status: mergedStatus,
          usedCount: mergedUsed,
          maxUses,
          lastUsedAt: live.lastUsedAt ?? null,
          ...(live.lastUsedBy ? { lastUsedBy: live.lastUsedBy } : {}),
          ...(live.expiresAt ? { expiresAt: live.expiresAt } : {}),
          ...(live.effectType ? { effectType: live.effectType } : {}),
          ...(live.activatedAtMs ? { activatedAtMs: live.activatedAtMs } : {}),
          ...(live.activatedRound ? { activatedRound: live.activatedRound } : {}),
          updatedAtMs: nowMs,
        };
        return finalSaved;
      });
      if (!tx.committed) {
        return { ok: false, error: '雲端同步衝突，未能更新道具，請重試。' };
      }
      finalSaved = parseGameItemRecord(normId, tx.snapshot.val(), nowMs) ?? finalSaved;
    }

    const patch: Record<string, unknown> = {
      ...(params.preserveLiveUsage ? {} : { [`secretItems/${normId}`]: finalSaved }),
      [`publicStatus/${publicCode}`]: {
        status: finalSaved.status === 'valid' ? 'valid' : 'invalid',
        ...(finalSaved.expiresAt ? { expiresAt: finalSaved.expiresAt } : {}),
        updatedAtMs: nowMs,
      },
      [`publicToSecret/${publicCode}`]: normId,
    };

    if (actualPrevPub && isValidItemId(actualPrevPub) && actualPrevPub !== publicCode) {
      patch[`publicStatus/${actualPrevPub}`] = null;
      patch[`publicToSecret/${actualPrevPub}`] = null;
    }

    await update(ref(db, ITEM_SYSTEM_ROOT), patch);
    return { ok: true, item: finalSaved };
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
    const map = readLocalFallbackItemsMap(ts);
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
    const staffAuth = await ensureAnyManagementAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控、關主或獄卒雲端帳號' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const snap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normId}`));
    const cur = parseGameItemRecord(normId, snap.val(), ts);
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
    const map = readLocalFallbackItemsMap(ts);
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
    delete nextItem.activatedAtMs;
    delete nextItem.activatedRound;
    if (cur.expiresAt && cur.expiresAt <= ts) {
      delete nextItem.expiresAt;
    }
    map[normId] = nextItem;
    writeLocalFallbackItemsMap(map);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再重設使用次數' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const snap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normId}`));
    const cur = parseGameItemRecord(normId, snap.val(), ts);
    const pubCode = cur?.publicCode || normId;
    const clearExpiredAt = Boolean(cur?.expiresAt && cur.expiresAt <= ts);
    const patch: Record<string, unknown> = {
      [`secretItems/${normId}/status`]: 'valid',
      [`secretItems/${normId}/usedCount`]: 0,
      [`secretItems/${normId}/lastUsedAt`]: null,
      [`secretItems/${normId}/lastUsedBy`]: null,
      [`secretItems/${normId}/activatedAtMs`]: null,
      [`secretItems/${normId}/activatedRound`]: null,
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

/**
 * Resets all item usage counts/statuses and clears usageLogs + effectEvents
 * while preserving every imported item card and public/secret PIN mapping.
 */
export async function resetAllItemUsageInCloud(
  nowMs = Date.now(),
): Promise<{ ok: true; resetCount: number } | { ok: false; error: string }> {
  const ts = Math.max(1, Math.floor(nowMs));

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap(ts);
    let resetCount = 0;
    for (const [id, cur] of Object.entries(map)) {
      const nextItem: GameItemRecord = {
        ...cur,
        status: 'valid',
        usedCount: 0,
        lastUsedAt: null,
        lastUsedBy: undefined,
        updatedAtMs: ts,
      };
      delete nextItem.activatedAtMs;
      delete nextItem.activatedRound;
      if (cur.expiresAt && cur.expiresAt <= ts) {
        delete nextItem.expiresAt;
      }
      map[id] = nextItem;
      resetCount += 1;
    }
    writeLocalFallbackItemsMap(map);
    return { ok: true, resetCount };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再歸零道具使用狀態' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const snap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/secretItems`));
    const rawMap = snap.val();
    const patch: Record<string, unknown> = {
      usageLogs: null,
      effectEvents: null,
      playerInbox: null,
    };
    let resetCount = 0;

    if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
      for (const [id, raw] of Object.entries(rawMap as Record<string, unknown>)) {
        const cur = parseGameItemRecord(id, raw, ts);
        if (!cur) continue;
        const pubCode = cur.publicCode || id;
        const clearExpiredAt = Boolean(cur.expiresAt && cur.expiresAt <= ts);
        patch[`secretItems/${id}/status`] = 'valid';
        patch[`secretItems/${id}/usedCount`] = 0;
        patch[`secretItems/${id}/lastUsedAt`] = null;
        patch[`secretItems/${id}/lastUsedBy`] = null;
        patch[`secretItems/${id}/lastActorCard`] = null;
        patch[`secretItems/${id}/holderCardSerial`] = null;
        patch[`secretItems/${id}/holderName`] = null;
        patch[`secretItems/${id}/activatedAtMs`] = null;
        patch[`secretItems/${id}/activatedRound`] = null;
        patch[`secretItems/${id}/updatedAtMs`] = ts;
        if (clearExpiredAt) {
          patch[`secretItems/${id}/expiresAt`] = null;
        }
        patch[`publicStatus/${pubCode}`] = {
          status: 'valid',
          ...(!clearExpiredAt && cur.expiresAt ? { expiresAt: cur.expiresAt } : {}),
          updatedAtMs: ts,
        };
        resetCount += 1;
      }
    }

    await update(ref(db, ITEM_SYSTEM_ROOT), patch);
    return { ok: true, resetCount };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function deleteGameItemInCloud(
  itemId: string,
  publicCode?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const normId = normalizeItemId(itemId);
  if (!isValidItemId(normId)) return { ok: false, error: '無效道具序號' };
  const fallbackPub = normalizeItemId(publicCode || '') || normId;

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap();
    delete map[normId];
    writeLocalFallbackItemsMap(map);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再刪除道具' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const snap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${normId}`));
    const live = parseGameItemRecord(normId, snap.val());
    const effectivePub = live?.publicCode || fallbackPub;

    const patch: Record<string, unknown> = {
      [`secretItems/${normId}`]: null,
    };

    const mapSnap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/publicToSecret/${effectivePub}`));
    const mappedTarget = typeof mapSnap.val() === 'string' ? normalizeItemId(mapSnap.val()) : '';
    if (!mappedTarget || mappedTarget === normId) {
      patch[`publicStatus/${effectivePub}`] = null;
      patch[`publicToSecret/${effectivePub}`] = null;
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
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再載入示範道具' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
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

/**
 * 一鍵匯入《極地山村》道具列表（Google Sheets snapshot，見 data/polarVillageItemList.ts）。
 *
 * 冪等設計：
 * - id 已存在的道具一律跳過建立（保留現有使用次數與狀態，绝不覆蓋）；
 * - 但描述與 snapshot 不一致時，只刷新描述為最新指令文本（使用次數／狀態不變），計入 updated；
 * - 公開碼已被其他道具佔用時，該件不匯入並記入 conflicts 報告；
 * - 新版道具模型無持有者欄位（玩家於 2.2 以私碼激活使用），故不涉及任何持有者索引。
 */
export async function importPolarVillageItemListInCloud(
  nowMs = Date.now(),
): Promise<
  | { ok: true; created: number; updated: number; skipped: number; conflicts: string[]; total: number }
  | { ok: false; error: string }
> {
  const ts = Math.max(1, Math.floor(nowMs));
  const sourceList: GameItemRecord[] = POLAR_VILLAGE_ITEM_LIST.map((item) => ({ ...item }));

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap(ts);
    const pubHolder = new Map<string, string>();
    for (const other of Object.values(map)) {
      if (other.publicCode && !pubHolder.has(other.publicCode)) {
        pubHolder.set(other.publicCode, other.id);
      }
    }
    let createdCount = 0;
    let skippedCount = 0;
    let updatedCount = 0;
    const conflicts: string[] = [];
    for (const item of sourceList) {
      if (map[item.id]) {
        skippedCount += 1;
        const existing = map[item.id];
        if ((existing.description ?? '') !== item.description) {
          map[item.id] = { ...existing, description: item.description, updatedAtMs: ts };
          updatedCount += 1;
        }
        continue;
      }
      const heldBy = pubHolder.get(item.publicCode);
      if (heldBy && heldBy !== item.id) {
        conflicts.push(`公開碼 ${item.publicCode} 已被 ${heldBy} 使用，「${item.name}」（${item.id}）未匯入`);
        continue;
      }
      map[item.id] = { ...item, updatedAtMs: ts };
      pubHolder.set(item.publicCode, item.id);
      createdCount += 1;
    }
    if (createdCount > 0 || updatedCount > 0) {
      writeLocalFallbackItemsMap(map);
    }
    return { ok: true, created: createdCount, updated: updatedCount, skipped: skippedCount, conflicts, total: sourceList.length };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再匯入道具列表' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const [existingSnap, mapSnap] = await Promise.all([
      get(ref(db, `${ITEM_SYSTEM_ROOT}/secretItems`)),
      get(ref(db, `${ITEM_SYSTEM_ROOT}/publicToSecret`)),
    ]);
    const existingObj = existingSnap.val();
    const existingByNorm = new Map<string, unknown>();
    if (existingObj && typeof existingObj === 'object' && !Array.isArray(existingObj)) {
      for (const [key, val] of Object.entries(existingObj as Record<string, unknown>)) {
        existingByNorm.set(normalizeItemId(key), val);
      }
    }
    const existingIds = new Set(existingByNorm.keys());
    const mapObj = mapSnap.val();
    const pubHolder = new Map<string, string>();
    if (mapObj && typeof mapObj === 'object' && !Array.isArray(mapObj)) {
      for (const [pub, mappedId] of Object.entries(mapObj as Record<string, unknown>)) {
        if (typeof mappedId !== 'string') continue;
        const normId = normalizeItemId(mappedId);
        const normPub = normalizeItemId(pub);
        if (normId && normPub) pubHolder.set(normPub, normId);
      }
    }

    const patch: Record<string, unknown> = {};
    let createdCount = 0;
    let skippedCount = 0;
    let updatedCount = 0;
    const conflicts: string[] = [];
    for (const item of sourceList) {
      if (existingIds.has(item.id)) {
        skippedCount += 1;
        const existingRec = existingByNorm.get(item.id);
        const existingDesc =
          existingRec &&
          typeof existingRec === 'object' &&
          typeof (existingRec as { description?: unknown }).description === 'string'
            ? (existingRec as { description: string }).description
            : '';
        if (existingDesc !== item.description) {
          patch[`secretItems/${item.id}/description`] = item.description;
          patch[`secretItems/${item.id}/updatedAtMs`] = ts;
          updatedCount += 1;
        }
        continue;
      }
      const heldBy = pubHolder.get(item.publicCode);
      if (heldBy && heldBy !== item.id) {
        conflicts.push(`公開碼 ${item.publicCode} 已被 ${heldBy} 使用，「${item.name}」（${item.id}）未匯入`);
        continue;
      }
      const normalized: GameItemRecord = { ...item, updatedAtMs: ts };
      patch[`secretItems/${item.id}`] = normalized;
      patch[`publicStatus/${item.publicCode}`] = {
        status: normalized.status === 'valid' ? 'valid' : 'invalid',
        updatedAtMs: ts,
      };
      patch[`publicToSecret/${item.publicCode}`] = item.id;
      pubHolder.set(item.publicCode, item.id);
      createdCount += 1;
    }
    if (createdCount > 0 || updatedCount > 0) {
      await update(ref(db, ITEM_SYSTEM_ROOT), patch);
    }
    return { ok: true, created: createdCount, updated: updatedCount, skipped: skippedCount, conflicts, total: sourceList.length };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

/**
 * 清理舊版 46 件匯入遺留的舊公開碼（如 `N01`、`N02`）：
 * 1. 若 `secretItems/$id` 存在於最新 296 件快照，但仍掛著舊 `publicCode`（如 `N01`），
 *    自動升級為新版流水號（如 `N01-2`），保留原有 `usedCount` 與狀態，絕不覆蓋使用紀錄；
 * 2. 移除 `publicStatus` 與 `publicToSecret` 中不再屬於任何 `secretItems` 的孤兒鍵。
 */
export async function cleanupOrphanPublicCodesInCloud(
  nowMs = Date.now(),
): Promise<
  | { ok: true; migratedCount: number; removedCount: number; removedCodes: string[] }
  | { ok: false; error: string }
> {
  const ts = Math.max(1, Math.floor(nowMs));
  const snapshotPubById = new Map<string, string>();
  for (const item of POLAR_VILLAGE_ITEM_LIST) {
    snapshotPubById.set(normalizeItemId(item.id), normalizeItemId(item.publicCode));
  }

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap(ts);
    let migratedCount = 0;
    const removedCodes: string[] = [];
    for (const [id, rec] of Object.entries(map)) {
      const targetPub = snapshotPubById.get(normalizeItemId(id));
      if (targetPub && normalizeItemId(rec.publicCode) !== targetPub) {
        removedCodes.push(normalizeItemId(rec.publicCode));
        map[id] = { ...rec, publicCode: targetPub, updatedAtMs: ts };
        migratedCount += 1;
      }
    }
    if (migratedCount > 0) {
      writeLocalFallbackItemsMap(map);
    }
    return {
      ok: true,
      migratedCount,
      removedCount: removedCodes.length,
      removedCodes: Array.from(new Set(removedCodes)).sort(),
    };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再清理舊公開碼' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const [secSnap, statusSnap, mapSnap] = await Promise.all([
      get(ref(db, `${ITEM_SYSTEM_ROOT}/secretItems`)),
      get(ref(db, `${ITEM_SYSTEM_ROOT}/publicStatus`)),
      get(ref(db, `${ITEM_SYSTEM_ROOT}/publicToSecret`)),
    ]);

    const patch: Record<string, unknown> = {};
    const validPubs = new Set<string>();
    let migratedCount = 0;

    const secObj = secSnap.val();
    if (secObj && typeof secObj === 'object' && !Array.isArray(secObj)) {
      for (const [rawId, rawVal] of Object.entries(secObj as Record<string, unknown>)) {
        const normId = normalizeItemId(rawId);
        const rec = parseGameItemRecord(normId, rawVal, ts);
        if (!rec) continue;
        const curPub = normalizeItemId(rec.publicCode);
        const targetPub = snapshotPubById.get(normId);
        if (targetPub && curPub !== targetPub) {
          patch[`secretItems/${normId}/publicCode`] = targetPub;
          patch[`secretItems/${normId}/updatedAtMs`] = ts;
          patch[`publicStatus/${targetPub}`] = {
            status: rec.status === 'valid' && rec.usedCount < rec.maxUses ? 'valid' : 'invalid',
            ...(rec.expiresAt ? { expiresAt: rec.expiresAt } : {}),
            updatedAtMs: ts,
          };
          patch[`publicToSecret/${targetPub}`] = normId;
          validPubs.add(targetPub);
          migratedCount += 1;
        } else if (curPub) {
          validPubs.add(curPub);
        }
      }
    }

    const removedSet = new Set<string>();
    const statusObj = statusSnap.val();
    if (statusObj && typeof statusObj === 'object' && !Array.isArray(statusObj)) {
      for (const key of Object.keys(statusObj as Record<string, unknown>)) {
        const normKey = normalizeItemId(key);
        if (!validPubs.has(normKey)) {
          patch[`publicStatus/${key}`] = null;
          removedSet.add(normKey || key);
        }
      }
    }

    const mapObj = mapSnap.val();
    if (mapObj && typeof mapObj === 'object' && !Array.isArray(mapObj)) {
      for (const key of Object.keys(mapObj as Record<string, unknown>)) {
        const normKey = normalizeItemId(key);
        if (!validPubs.has(normKey)) {
          patch[`publicToSecret/${key}`] = null;
          removedSet.add(normKey || key);
        }
      }
    }

    if (Object.keys(patch).length > 0) {
      await update(ref(db, ITEM_SYSTEM_ROOT), patch);
    }

    const removedCodes = Array.from(removedSet).sort();
    return {
      ok: true,
      migratedCount,
      removedCount: removedCodes.length,
      removedCodes,
    };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function lookupItemByPublicCodeForStaff(
  rawCode: string,
  nowMs = Date.now(),
): Promise<{ ok: true; item: GameItemRecord | null } | { ok: false; error: string }> {
  const norm = normalizePublicLookupCode(rawCode);
  if (!isValidItemId(norm)) {
    return { ok: false, error: '請輸入有效卡面公開碼' };
  }
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));

  if (!isLiveSyncConfigured()) {
    const map = readLocalFallbackItemsMap(ts);
    const found =
      Object.values(map).find((item) => item.publicCode === norm || item.id === norm) ?? null;
    return { ok: true, item: found };
  }

  try {
    const staffAuth = await ensureAnyManagementAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控、關主或獄卒雲端帳號後再查驗道具' };
    }
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const mapSnap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/publicToSecret/${norm}`));
    const mappedVal = mapSnap.val();
    const secretPin =
      typeof mappedVal === 'string' && mappedVal.trim() ? normalizeItemId(mappedVal) : norm;
    const itemSnap = await get(ref(db, `${ITEM_SYSTEM_ROOT}/secretItems/${secretPin}`));
    if (!itemSnap.exists()) {
      return { ok: true, item: null };
    }
    const parsed = parseGameItemRecord(secretPin, itemSnap.val(), ts);
    return { ok: true, item: parsed };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

function escapeCsvCell(value: string | number): string {
  const s = String(value ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportDualCodeItemsCsv(items: GameItemRecord[]): string {
  const header = ['私密核銷碼', '公開驗證碼', '道具名稱', '狀態', '已用次數', '最大次數', '功能說明'];
  const rows = items.map((item) => [
    item.id,
    item.publicCode || item.id,
    item.name,
    item.status,
    item.usedCount,
    item.maxUses,
    item.description || '',
  ]);
  return [header, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
}
