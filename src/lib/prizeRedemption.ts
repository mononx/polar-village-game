import { isValidOfficialCardSerial } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import { formatLiveSyncErrorZh, getFirebaseDatabaseLazy } from './liveSync';
import {
  bindPlayerCardInCloud,
  ensurePlayerCloudAuth,
  isValidCardSerialFormat,
  normalizeCardSerial,
  toHalfWidthAscii,
} from './playerIdentity';

export const PRIZE_REDEMPTIONS_ROOT = 'prizeRedemptions';
export const REDEEM_TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const REDEEM_TOKEN_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const RECORD_KEY_RE = /^PV-(0[1-9]|[12][0-9]|30)__[a-z0-9][a-z0-9_-]{1,63}$/;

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

export interface ParsedRedeemQr {
  recordKey: string;
  redeemToken?: string;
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

export function buildRedeemQrPayload(recordKey: string, redeemToken: string): string {
  const base =
    typeof window !== 'undefined' && window.location
      ? `${window.location.origin}${window.location.pathname}`
      : '';
  const cleanKey = normalizePrizeRecordKey(recordKey) || toHalfWidthAscii(recordKey).trim();
  const cleanToken = normalizeRedeemToken(redeemToken);
  return `${base}#/gm?redeem=${encodeURIComponent(cleanKey)}&t=${encodeURIComponent(cleanToken)}`;
}

export function parseRedeemQrValue(raw: string): ParsedRedeemQr | null {
  const cleaned = toHalfWidthAscii(raw).trim();
  if (!cleaned) return null;

  // 1. URL, hash route (#/gm?redeem=...&t=...), or query-string payload
  if (cleaned.includes('?') || cleaned.includes('#') || /(?:^|&)redeem=/i.test(cleaned)) {
    const queryCandidates: string[] = [];
    const hashIdx = cleaned.indexOf('#');
    if (hashIdx >= 0) {
      const afterHash = cleaned.slice(hashIdx + 1);
      const hashQ = afterHash.indexOf('?');
      if (hashQ >= 0) {
        queryCandidates.push(afterHash.slice(hashQ + 1));
      }
      const beforeHash = cleaned.slice(0, hashIdx);
      const searchQ = beforeHash.indexOf('?');
      if (searchQ >= 0) {
        queryCandidates.push(beforeHash.slice(searchQ + 1));
      }
    } else {
      const qIdx = cleaned.indexOf('?');
      if (qIdx >= 0) {
        queryCandidates.push(cleaned.slice(qIdx + 1));
      } else if (cleaned.startsWith('redeem=')) {
        queryCandidates.push(cleaned);
      }
    }

    for (const qs of queryCandidates) {
      const params = new URLSearchParams(qs);
      const rawRedeem = params.get('redeem');
      if (!rawRedeem) continue;
      const canonicalKey = normalizePrizeRecordKey(rawRedeem);
      if (!isValidPrizeRecordKey(canonicalKey)) return null;
      const rawToken = params.get('t');
      const normToken = rawToken ? normalizeRedeemToken(rawToken) : '';
      return normToken
        ? { recordKey: canonicalKey, redeemToken: normToken }
        : { recordKey: canonicalKey };
    }
    return null;
  }

  // 2. Compact recordKey:token, recordKey|token, recordKey token, or bare recordKey
  const compactMatch = cleaned.match(
    /^([A-Za-z0-9-]+__[A-Za-z0-9_-]+)(?:\s*[:|\s]\s*([A-Za-z0-9]+))?$/,
  );
  if (!compactMatch) return null;

  const canonicalKey = normalizePrizeRecordKey(compactMatch[1]);
  if (!isValidPrizeRecordKey(canonicalKey)) return null;

  const rawToken = compactMatch[2];
  const normToken = rawToken ? normalizeRedeemToken(rawToken) : '';
  return normToken
    ? { recordKey: canonicalKey, redeemToken: normToken }
    : { recordKey: canonicalKey };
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

function isPermissionDeniedErr(err: unknown): boolean {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return `${code} ${msg}`.toUpperCase().includes('PERMISSION_DENIED');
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
      error: '請先填妥有效的村民證編號（如 PV-03）與玩家姓名',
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

  let disposed = false;
  let unsubscribe: (() => void) | null = null;

  void Promise.all([
    ensurePlayerCloudAuth(),
    getFirebaseDatabaseLazy(),
    import('firebase/database'),
  ])
    .then(([authRes, db, { onValue, ref }]) => {
      if (disposed) return;
      if (!authRes.ok) {
        if (authRes.reason !== 'unconfigured') {
          callbacks.onError?.(authRes.error);
        }
        return;
      }

      unsubscribe = onValue(
        ref(db, `${PRIZE_REDEMPTIONS_ROOT}/${canonicalKey}`),
        (snap) => {
          if (disposed) return;
          callbacks.onRecord(parsePrizeRedemptionRecord(canonicalKey, snap.val()));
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
