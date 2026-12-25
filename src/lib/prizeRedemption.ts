import { isValidOfficialCardSerial } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError as isPermissionDeniedErr,
  runTransactionWithLiveSeed,
  subscribeAuthedRtdbValue,
} from './liveSync';
import { OFFICIAL_CARD_RANGE_LABEL, PRIZE_RECORD_KEY_RE } from './playerConfig';
import {
  bindPlayerCardInCloud,
  ensurePlayerAuthWithOwnerSync,
  ensureSavedPlayerOwnerSynced,
  isValidCardSerialFormat,
  normalizeCardSerial,
  resetSyncedPlayerOwnerCache,
  toHalfWidthAscii,
} from './playerIdentity';
import { checkPlayerJailedInCloud } from './snitchSystem';

export const PRIZE_REDEMPTIONS_ROOT = 'prizeRedemptions';
export const REDEEM_TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const REDEEM_TOKEN_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const RECORD_KEY_RE = PRIZE_RECORD_KEY_RE;

export type PrizeRedemptionStatus = 'pending' | 'redeemed';

export interface PrizeRedemptionRecord {
  recordKey: string;
  cardSerial: string;
  playerName: string;
  ownerUid: string;
  puzzleSlug: string;
  puzzleTitle: string;
  rewardText: string;
  status: PrizeRedemptionStatus;
  redeemToken: string;
  createdAtMs: number;
  elapsedSec: number;
  reloadCount: number;
  redeemedAtMs?: number;
  redeemedByEmail?: string;
  redeemedByRole?: string;
}

export interface EnsurePrizeRecordParams {
  cardSerial: string;
  playerName: string;
  puzzleSlug: string;
  puzzleTitle: string;
  rewardText: string;
  elapsedSec: number;
  reloadCount: number;
  nowMs?: number;
}

export type EnsurePrizeRecordResult =
  | { ok: true; record: PrizeRedemptionRecord; created: boolean }
  | {
      ok: false;
      reason:
        | 'unconfigured'
        | 'invalid_identity'
        | 'invalid_puzzle'
        | 'name_mismatch'
        | 'bound_other_device'
        | 'auth_disabled'
        | 'permission_denied'
        | 'network';
      error: string;
    };

function sanitizePuzzleSlug(rawSlug: string): string {
  return toHalfWidthAscii(rawSlug)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

export function normalizeRedeemToken(raw: string): string {
  return toHalfWidthAscii(raw).trim().toUpperCase();
}

export function isValidRedeemToken(raw: string): boolean {
  return REDEEM_TOKEN_RE.test(normalizeRedeemToken(raw));
}

export function buildPrizeRecordKey(cardSerial: string, puzzleSlug: string): string {
  const normSerial = normalizeCardSerial(cardSerial);
  const safeSlug = sanitizePuzzleSlug(puzzleSlug);
  if (!normSerial || !safeSlug) return '';
  return `${normSerial}__${safeSlug}`;
}

export function normalizePrizeRecordKey(rawKey: string): string {
  const cleaned = toHalfWidthAscii(rawKey).trim();
  const sepIdx = cleaned.indexOf('__');
  if (sepIdx <= 0) return '';
  const serialPart = normalizeCardSerial(cleaned.slice(0, sepIdx));
  const slugPart = sanitizePuzzleSlug(cleaned.slice(sepIdx + 2));
  if (!serialPart || !slugPart) return '';
  return `${serialPart}__${slugPart}`;
}

export function isValidPrizeRecordKey(key: string): boolean {
  if (typeof key !== 'string' || !RECORD_KEY_RE.test(key)) return false;
  const sepIdx = key.indexOf('__');
  if (sepIdx <= 0) return false;
  const serial = key.slice(0, sepIdx);
  const slug = key.slice(sepIdx + 2);
  return (
    isValidCardSerialFormat(serial) &&
    isValidOfficialCardSerial(serial) &&
    SAFE_SLUG_RE.test(slug)
  );
}

export function generateRedeemToken(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let token = '';
  for (let i = 0; i < 8; i += 1) {
    token += REDEEM_TOKEN_ALPHABET[bytes[i] & 31];
  }
  return token;
}

function clampNonNegInt(val: unknown, max: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(max, Math.floor(num)));
}

export function parsePrizeRedemptionRecord(
  key: string,
  val: unknown,
): PrizeRedemptionRecord | null {
  if (!isValidPrizeRecordKey(key)) return null;
  if (!val || typeof val !== 'object' || Array.isArray(val)) return null;

  const obj = val as Record<string, unknown>;
  const sepIdx = key.indexOf('__');
  const keySerial = key.slice(0, sepIdx);
  const keySlug = key.slice(sepIdx + 2);

  if (typeof obj.recordKey === 'string' && obj.recordKey.trim() && obj.recordKey.trim() !== key) {
    return null;
  }

  const cardSerial =
    typeof obj.cardSerial === 'string' && obj.cardSerial.trim()
      ? normalizeCardSerial(obj.cardSerial)
      : keySerial;
  if (cardSerial !== keySerial) return null;

  const puzzleSlug =
    typeof obj.puzzleSlug === 'string' && obj.puzzleSlug.trim()
      ? sanitizePuzzleSlug(obj.puzzleSlug)
      : keySlug;
  if (puzzleSlug !== keySlug) return null;

  const playerName =
    typeof obj.playerName === 'string' ? obj.playerName.trim().slice(0, 32) : '';
  if (!playerName) return null;

  const status: PrizeRedemptionStatus | null =
    obj.status === 'redeemed' ? 'redeemed' : obj.status === 'pending' ? 'pending' : null;
  if (!status) return null;

  const redeemToken =
    typeof obj.redeemToken === 'string' ? normalizeRedeemToken(obj.redeemToken) : '';
  if (!REDEEM_TOKEN_RE.test(redeemToken)) return null;

  const ownerUid =
    typeof obj.ownerUid === 'string' ? obj.ownerUid.trim().slice(0, 128) : '';
  const puzzleTitle =
    typeof obj.puzzleTitle === 'string' && obj.puzzleTitle.trim()
      ? obj.puzzleTitle.trim().slice(0, 80)
      : puzzleSlug;
  const rewardText =
    typeof obj.rewardText === 'string' ? obj.rewardText.trim().slice(0, 300) : '';
  const createdAtMs =
    typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
      ? Math.max(0, Math.floor(obj.createdAtMs))
      : 0;
  const elapsedSec = clampNonNegInt(obj.elapsedSec, 86_400);
  const reloadCount = clampNonNegInt(obj.reloadCount, 999);

  if (status === 'redeemed') {
    const redeemedAtMs =
      typeof obj.redeemedAtMs === 'number' && Number.isFinite(obj.redeemedAtMs)
        ? Math.max(0, Math.floor(obj.redeemedAtMs))
        : undefined;
    const redeemedByEmail =
      typeof obj.redeemedByEmail === 'string' && obj.redeemedByEmail.trim()
        ? obj.redeemedByEmail.trim().slice(0, 120)
        : undefined;
    const redeemedByRole =
      typeof obj.redeemedByRole === 'string' && obj.redeemedByRole.trim()
        ? obj.redeemedByRole.trim().slice(0, 32)
        : undefined;

    return {
      recordKey: key,
      cardSerial,
      playerName,
      ownerUid,
      puzzleSlug,
      puzzleTitle,
      rewardText,
      status: 'redeemed',
      redeemToken,
      createdAtMs,
      elapsedSec,
      reloadCount,
      ...(redeemedAtMs !== undefined ? { redeemedAtMs } : {}),
      ...(redeemedByEmail ? { redeemedByEmail } : {}),
      ...(redeemedByRole ? { redeemedByRole } : {}),
    };
  }

  return {
    recordKey: key,
    cardSerial,
    playerName,
    ownerUid,
    puzzleSlug,
    puzzleTitle,
    rewardText,
    status: 'pending',
    redeemToken,
    createdAtMs,
    elapsedSec,
    reloadCount,
  };
}

export function parseAllPrizeRedemptions(raw: unknown): PrizeRedemptionRecord[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: PrizeRedemptionRecord[] = [];
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = parsePrizeRedemptionRecord(key, val);
    if (parsed) out.push(parsed);
  }
  return out.sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'pending' ? -1 : 1;
    }
    if (b.createdAtMs !== a.createdAtMs) {
      return b.createdAtMs - a.createdAtMs;
    }
    return a.recordKey.localeCompare(b.recordKey);
  });
}

export async function ensurePrizeRedemptionRecordInCloud(
  params: EnsurePrizeRecordParams,
): Promise<EnsurePrizeRecordResult> {
  if (!isLiveSyncConfigured()) {
    return {
      ok: false,
      reason: 'unconfigured',
      error: '尚未設定 Firebase 雲端資料庫',
    };
  }

  const normSerial = normalizeCardSerial(params.cardSerial);
  const cleanName = params.playerName.trim().slice(0, 32);
  if (
    !isValidCardSerialFormat(normSerial) ||
    !isValidOfficialCardSerial(normSerial) ||
    !cleanName
  ) {
    return {
      ok: false,
      reason: 'invalid_identity',
      error: `請先填妥有效的玩家數字編號（${OFFICIAL_CARD_RANGE_LABEL}，例如 3）與玩家姓名`,
    };
  }

  const recordKey = buildPrizeRecordKey(normSerial, params.puzzleSlug);
  if (!isValidPrizeRecordKey(recordKey)) {
    return {
      ok: false,
      reason: 'invalid_puzzle',
      error: '謎題識別碼格式無效，暫時未能建立兌獎紀錄',
    };
  }

  const safeSlug = recordKey.slice(normSerial.length + 2);
  const cleanTitle = params.puzzleTitle.trim().slice(0, 80) || safeSlug;
  const cleanReward = params.rewardText.trim().slice(0, 300);
  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );
  const elapsedSec = clampNonNegInt(params.elapsedSec, 86_400);
  const reloadCount = clampNonNegInt(params.reloadCount, 999);

  const bindRes = await bindPlayerCardInCloud({
    cardSerial: normSerial,
    playerName: cleanName,
    nowMs,
  });
  if (!bindRes.ok) {
    return {
      ok: false,
      reason: bindRes.reason,
      error: bindRes.error,
    };
  }
  const isJailEscapeSlug = /^jail-0[1-3]$/i.test(safeSlug);
  if (!isJailEscapeSlug && (await checkPlayerJailedInCloud(normSerial, nowMs))) {
    return {
      ok: false,
      reason: 'network',
      error: '🚨 你目前正在坐監封鎖期間，無法完成任務或建立兌獎紀錄，請等待獄卒解除封鎖。',
    };
  }

  const initialRecord: PrizeRedemptionRecord = {
    recordKey,
    cardSerial: normSerial,
    playerName: cleanName,
    ownerUid: bindRes.uid,
    puzzleSlug: safeSlug,
    puzzleTitle: cleanTitle,
    rewardText: cleanReward,
    status: 'pending',
    redeemToken: generateRedeemToken(),
    createdAtMs: nowMs,
    elapsedSec,
    reloadCount,
  };

  try {
    const [db, { get, ref, runTransaction }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const recordRef = ref(db, `${PRIZE_REDEMPTIONS_ROOT}/${recordKey}`);

    const tx = await runTransaction(recordRef, (current) => {
      if (current === null || current === undefined) {
        return initialRecord;
      }
      // Record already exists (pending or redeemed) -> abort write without modifying it
      return undefined;
    });

    if (tx.committed) {
      const committed = parsePrizeRedemptionRecord(recordKey, tx.snapshot.val()) ?? initialRecord;
      return { ok: true, record: committed, created: true };
    }

    const fromTx = parsePrizeRedemptionRecord(recordKey, tx.snapshot.val());
    if (fromTx) {
      return { ok: true, record: fromTx, created: false };
    }

    const latestSnap = await get(recordRef);
    const existing = parsePrizeRedemptionRecord(recordKey, latestSnap.val());
    if (existing) {
      return { ok: true, record: existing, created: false };
    }

    return {
      ok: false,
      reason: 'network',
      error: '雲端建立兌獎紀錄時發生衝突，請稍候重試',
    };
  } catch (err) {
    if (isPermissionDeniedErr(err)) {
      try {
        const [db, { get, ref }] = await Promise.all([
          getFirebaseDatabaseLazy(),
          import('firebase/database'),
        ]);
        const snap = await get(ref(db, `${PRIZE_REDEMPTIONS_ROOT}/${recordKey}`));
        const existing = parsePrizeRedemptionRecord(recordKey, snap.val());
        if (existing) {
          return { ok: true, record: existing, created: false };
        }
      } catch {
        // ignore follow-up read error
      }
      return {
        ok: false,
        reason: 'permission_denied',
        error: '雲端兌獎權限檢查未通過，請確認網路狀態或通知總控檢查安全規則',
      };
    }

    return {
      ok: false,
      reason: 'network',
      error: formatLiveSyncErrorZh(err),
    };
  }
}

export interface ConfirmPrizeOnDeviceParams extends EnsurePrizeRecordParams {
  redeemedByRole?: string;
}

export type ConfirmPrizeOnDeviceResult =
  | { ok: true; record: PrizeRedemptionRecord; alreadyRedeemed: boolean }
  | {
      ok: false;
      reason:
        | 'unconfigured'
        | 'invalid_identity'
        | 'invalid_puzzle'
        | 'name_mismatch'
        | 'bound_other_device'
        | 'auth_disabled'
        | 'permission_denied'
        | 'network';
      error: string;
    };

export async function confirmPrizeRedemptionOnDeviceInCloud(
  params: ConfirmPrizeOnDeviceParams,
): Promise<ConfirmPrizeOnDeviceResult> {
  const ensureRes = await ensurePrizeRedemptionRecordInCloud(params);
  if (!ensureRes.ok) {
    return {
      ok: false,
      reason: ensureRes.reason,
      error: ensureRes.error,
    };
  }

  if (ensureRes.record.status === 'redeemed') {
    return {
      ok: true,
      record: ensureRes.record,
      alreadyRedeemed: true,
    };
  }

  const recordKey = ensureRes.record.recordKey;
  const cleanRole = (params.redeemedByRole || '現場關主').trim().slice(0, 32) || '現場關主';
  const stampNow = Math.max(
    0,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );

  try {
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const recordRef = ref(db, `${PRIZE_REDEMPTIONS_ROOT}/${recordKey}`);

    const tx = await runTransactionWithLiveSeed(recordRef, (curr) => {
      if (!curr || typeof curr !== 'object' || Array.isArray(curr)) {
        return undefined;
      }
      const obj = curr as Record<string, unknown>;
      if (obj.status !== 'pending') {
        return undefined;
      }
      return {
        ...obj,
        status: 'redeemed',
        redeemedAtMs: stampNow,
        redeemedByRole: cleanRole,
      };
    });

    if (tx.committed) {
      const committed = parsePrizeRedemptionRecord(recordKey, tx.snapshot.val()) ?? {
        ...ensureRes.record,
        status: 'redeemed',
        redeemedAtMs: stampNow,
        redeemedByRole: cleanRole,
      };
      return {
        ok: true,
        record: committed,
        alreadyRedeemed: false,
      };
    }

    const fromTx = parsePrizeRedemptionRecord(recordKey, tx.snapshot.val());
    if (fromTx?.status === 'redeemed') {
      return {
        ok: true,
        record: fromTx,
        alreadyRedeemed: true,
      };
    }

    const latestSnap = await get(recordRef);
    const latest = parsePrizeRedemptionRecord(recordKey, latestSnap.val());
    if (latest?.status === 'redeemed') {
      return {
        ok: true,
        record: latest,
        alreadyRedeemed: true,
      };
    }

    return {
      ok: false,
      reason: 'network',
      error: '更新雲端發獎狀態失敗，請再長按重試',
    };
  } catch (err) {
    if (isPermissionDeniedErr(err)) {
      return {
        ok: false,
        reason: 'permission_denied',
        error: '雲端發獎寫入被拒絕，請確認已在 Firebase 後台發布最新安全規則。',
      };
    }

    return {
      ok: false,
      reason: 'network',
      error: formatLiveSyncErrorZh(err),
    };
  }
}

export function subscribePrizeRedemption(
  recordKey: string,
  callbacks: {
    onRecord: (record: PrizeRedemptionRecord | null) => void;
    onError?: (err: string) => void;
  },
): () => void {
  const canonicalKey = normalizePrizeRecordKey(recordKey);
  if (!isLiveSyncConfigured() || !isValidPrizeRecordKey(canonicalKey)) {
    callbacks.onRecord(null);
    return () => {};
  }

  return subscribeAuthedRtdbValue({
    path: `${PRIZE_REDEMPTIONS_ROOT}/${canonicalKey}`,
    ensureAuth: () => ensurePlayerAuthWithOwnerSync(),
    onPermissionDeniedRecover: async () => {
      resetSyncedPlayerOwnerCache();
      await ensureSavedPlayerOwnerSynced();
    },
    onSnapshot: (snap) => {
      callbacks.onRecord(parsePrizeRedemptionRecord(canonicalKey, snap.val()));
    },
    onAuthFailure: (res) => {
      if (res.reason !== 'unconfigured') {
        callbacks.onError?.(res.error);
      }
    },
    onError: (err) => {
      callbacks.onError?.(formatLiveSyncErrorZh(err));
    },
  });
}
