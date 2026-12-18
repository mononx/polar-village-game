import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureStaffAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  runTransactionWithLiveSeed,
  subscribeStaffRtdbNodes,
} from './liveSync';
import {
  isValidPrizeRecordKey,
  normalizePrizeRecordKey,
  normalizeRedeemToken,
  parseAllPrizeRedemptions,
  parsePrizeRedemptionRecord,
  PRIZE_REDEMPTIONS_ROOT,
  type PrizeRedemptionRecord,
} from './prizeRedemption';

export interface ConfirmPrizeRedemptionParams {
  recordKey: string;
  expectedToken?: string;
  actorEmail: string;
  actorRoleTag: string;
  nowMs?: number;
}

export type ConfirmPrizeRedemptionResult =
  | {
      ok: true;
      record: PrizeRedemptionRecord;
      message: string;
    }
  | {
      ok: false;
      reason:
        | 'unconfigured'
        | 'unauthenticated'
        | 'invalid_key'
        | 'not_found'
        | 'already_redeemed'
        | 'token_mismatch'
        | 'network';
      record?: PrizeRedemptionRecord;
      message: string;
    };

export function subscribeAllPrizeRedemptions(callbacks: {
  onRecords: (records: PrizeRedemptionRecord[]) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onRecords([]);
    return () => {};
  }

  return subscribeStaffRtdbNodes(
    [
      {
        path: PRIZE_REDEMPTIONS_ROOT,
        onSnapshot: (snap) => {
          callbacks.onRecords(parseAllPrizeRedemptions(snap.val()));
        },
      },
    ],
    callbacks.onError,
  );
}

export async function confirmPrizeRedemptionInCloud(
  params: ConfirmPrizeRedemptionParams,
): Promise<ConfirmPrizeRedemptionResult> {
  if (!isLiveSyncConfigured()) {
    return {
      ok: false,
      reason: 'unconfigured',
      message: '尚未設定 Firebase 雲端資料庫',
    };
  }

  const canonicalKey = normalizePrizeRecordKey(params.recordKey);
  if (!isValidPrizeRecordKey(canonicalKey)) {
    return {
      ok: false,
      reason: 'invalid_key',
      message: '兌獎編號格式無效，請確認格式為 數字編號__題目代號（例如 3__tao-r1-1）',
    };
  }

  const expectedToken =
    typeof params.expectedToken === 'string' && params.expectedToken.trim()
      ? normalizeRedeemToken(params.expectedToken)
      : undefined;

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return {
        ok: false,
        reason: 'unauthenticated',
        message: '請先登入工作人員或總控雲端帳號後再進行兌獎核銷',
      };
    }

    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const recordRef = ref(db, `${PRIZE_REDEMPTIONS_ROOT}/${canonicalKey}`);
    const initialSnap = await get(recordRef);
    if (!initialSnap.exists()) {
      return {
        ok: false,
        reason: 'not_found',
        message: '找不到此兌獎紀錄，請確認玩家已完成通關與村民證綁定',
      };
    }

    const currentRecord = parsePrizeRedemptionRecord(canonicalKey, initialSnap.val());
    if (!currentRecord) {
      return {
        ok: false,
        reason: 'not_found',
        message: '雲端兌獎紀錄格式異常，請通知總控核查',
      };
    }

    if (currentRecord.status === 'redeemed') {
      return {
        ok: false,
        reason: 'already_redeemed',
        record: currentRecord,
        message: '⛔ 此紀錄已被核銷（已領獎，唔好再派！）',
      };
    }

    if (expectedToken && expectedToken !== currentRecord.redeemToken) {
      return {
        ok: false,
        reason: 'token_mismatch',
        record: currentRecord,
        message: '⛔ 核銷碼與雲端紀錄不符！請重新掃描玩家手機上的最新 QR Code',
      };
    }

    const stampNow = Math.max(
      0,
      Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
    );
    const cleanEmail =
      (params.actorEmail || staffAuth.user.email || '').trim().slice(0, 120) || 'staff';
    const cleanRole = (params.actorRoleTag || '工作人員').trim().slice(0, 32) || '工作人員';

    const tx = await runTransactionWithLiveSeed(recordRef, (curr) => {
      if (!curr || typeof curr !== 'object' || Array.isArray(curr)) {
        return undefined;
      }
      const obj = curr as Record<string, unknown>;
      if (obj.status !== 'pending') {
        return undefined;
      }
      if (
        expectedToken &&
        typeof obj.redeemToken === 'string' &&
        normalizeRedeemToken(obj.redeemToken) !== expectedToken
      ) {
        return undefined;
      }
      return {
        ...obj,
        status: 'redeemed',
        redeemedAtMs: stampNow,
        redeemedByEmail: cleanEmail,
        redeemedByRole: cleanRole,
      };
    });

    if (!tx.committed) {
      const latestSnap = await get(recordRef);
      const latestRecord = parsePrizeRedemptionRecord(canonicalKey, latestSnap.val());
      if (!latestRecord) {
        return {
          ok: false,
          reason: 'not_found',
          message: '找不到此兌獎紀錄，可能已被總控清除',
        };
      }
      if (latestRecord.status === 'redeemed') {
        return {
          ok: false,
          reason: 'already_redeemed',
          record: latestRecord,
          message: '⛔ 已被另一位 GM 核銷，已領獎唔好再派！',
        };
      }
      if (expectedToken && expectedToken !== latestRecord.redeemToken) {
        return {
          ok: false,
          reason: 'token_mismatch',
          record: latestRecord,
          message: '⛔ 核銷碼與雲端紀錄不符！',
        };
      }
      return {
        ok: false,
        reason: 'network',
        record: latestRecord,
        message: '雲端同步發生競態衝突，請再點擊確認一次',
      };
    }

    const finalRecord =
      parsePrizeRedemptionRecord(canonicalKey, tx.snapshot.val()) ?? {
        ...currentRecord,
        status: 'redeemed',
        redeemedAtMs: stampNow,
        redeemedByEmail: cleanEmail,
        redeemedByRole: cleanRole,
      };

    return {
      ok: true,
      record: finalRecord,
      message: '✅ 核銷成功！請交付獎品',
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'network',
      message: formatLiveSyncErrorZh(err),
    };
  }
}

export async function deletePrizeRedemptionInCloud(
  recordKey: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  const canonicalKey = normalizePrizeRecordKey(recordKey);
  if (!isValidPrizeRecordKey(canonicalKey)) {
    return { ok: false, error: '兌獎編號格式無效' };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再刪除此筆兌獎紀錄' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    await remove(ref(db, `${PRIZE_REDEMPTIONS_ROOT}/${canonicalKey}`));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function clearAllPrizeRedemptionsInCloud(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空全部兌獎紀錄' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    await remove(ref(db, PRIZE_REDEMPTIONS_ROOT));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
