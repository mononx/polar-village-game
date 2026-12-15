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

export const TRADE_SYSTEM_ROOT = 'tradeSystem';
export const TRADE_CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes

const TRADE_PROP_ID_RE = /^[a-z][a-z0-9_-]{2,31}$/;
const TRADE_ID_RE = /^[a-z][a-z0-9_-]{2,47}$/;
const TRADE_CODE_RE = /^[A-Z0-9]{6,12}$/;
const SHORT_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type TradeStatus = 'pending' | 'completed' | 'rejected' | 'expired';

export interface TradeWallet {
  cardSerial: string;
  coins: number;
  updatedAtMs: number;
}

export interface TradeProp {
  id: string;
  name: string;
  description: string;
  holderCard: string;
  active: boolean;
  updatedAtMs: number;
}

export interface TradeCodeEntry {
  code: string;
  ownerCard: string;
  ownerName: string;
  ownerUid: string;
  createdAtMs: number;
  expiresAtMs: number;
  used: boolean;
}

export interface TradeRecord {
  id: string;
  code: string;
  fromCard: string;
  fromName: string;
  fromUid: string;
  toCard: string;
  toName: string;
  toUid: string;
  propId: string;
  propName: string;
  coinsAmount: number;
  status: TradeStatus;
  createdAtMs: number;
  expiresAtMs: number;
  completedAtMs?: number;
  failReason?: string;
}

export function clampTradeCoins(raw: unknown, max = 9999): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(max, Math.floor(n)));
}

export function isValidTradePropId(id: string): boolean {
  return typeof id === 'string' && TRADE_PROP_ID_RE.test(id);
}

export function isValidTradeId(id: string): boolean {
  return typeof id === 'string' && TRADE_ID_RE.test(id);
}

export function isValidTradeCodeFormat(code: string): boolean {
  return typeof code === 'string' && TRADE_CODE_RE.test(code);
}

export function generateTradePropId(prefix = 'prop'): string {
  const safePrefix = /^[a-z][a-z0-9_]*$/.test(prefix) ? prefix : 'prop';
  const ts = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 0xffff)
    .toString(36)
    .padStart(3, '0')
    .slice(0, 4);
  return `${safePrefix}_${ts}_${rand}`.slice(0, 32);
}

export function generateTradeId(): string {
  const ts = Date.now().toString(36);
  let rand = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint8Array(4);
      crypto.getRandomValues(buf);
      rand = Array.from(buf, (b) => b.toString(36))
        .join('')
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 6);
    }
  } catch {
    rand = '';
  }
  if (!rand) {
    rand = Math.random().toString(36).slice(2, 8);
  }
  return `tr_${ts}_${rand}`.slice(0, 48);
}

export function generateTradeShortCode(length = 6): string {
  const len = Math.max(6, Math.min(12, Math.floor(length)));
  let out = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint8Array(len);
      crypto.getRandomValues(buf);
      for (let i = 0; i < len; i += 1) {
        out += SHORT_CODE_ALPHABET[buf[i] % SHORT_CODE_ALPHABET.length];
      }
      return out;
    }
  } catch {
    // fallback below
  }
  for (let i = 0; i < len; i += 1) {
    out += SHORT_CODE_ALPHABET[Math.floor(Math.random() * SHORT_CODE_ALPHABET.length)];
  }
  return out;
}

export function normalizeTradeCode(raw: string): string {
  return toHalfWidthAscii(raw)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

export function extractTradeCodeFromScan(rawInput: string): string {
  const trimmed = typeof rawInput === 'string' ? rawInput.trim() : '';
  if (!trimmed) return '';

  let candidate = trimmed;
  const hashIdx = candidate.indexOf('#');
  if (hashIdx >= 0) {
    candidate = candidate.slice(hashIdx + 1);
  }

  const queryIdx = candidate.indexOf('?');
  if (queryIdx >= 0) {
    const [pathPart, queryPart] = candidate.split('?');
    const params = new URLSearchParams(queryPart ?? '');
    const qCode = params.get('trade') || params.get('code');
    if (qCode && !pathPart.toLowerCase().includes('trade/')) {
      candidate = qCode;
    } else {
      candidate = pathPart;
    }
  }

  candidate = candidate.replace(/^\/+/, '').replace(/\/+$/, '');
  const lower = candidate.toLowerCase();
  const prefixIdx = lower.indexOf('trade/');
  if (prefixIdx >= 0) {
    candidate = candidate.slice(prefixIdx + 'trade/'.length);
  }

  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    // ignore decode error
  }

  return normalizeTradeCode(candidate);
}

export function parseTradeWallet(cardSerial: string, raw: unknown): TradeWallet {
  const norm = normalizeCardSerial(cardSerial);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { cardSerial: norm, coins: 0, updatedAtMs: 0 };
  }
  const obj = raw as Record<string, unknown>;
  return {
    cardSerial: norm,
    coins: clampTradeCoins(obj.coins, 9999),
    updatedAtMs:
      typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
        ? Math.max(0, Math.floor(obj.updatedAtMs))
        : 0,
  };
}

export function parseTradeWalletsMap(raw: unknown): TradeWallet[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: TradeWallet[] = [];
  for (const [serialRaw, val] of Object.entries(raw as Record<string, unknown>)) {
    const serial = normalizeCardSerial(serialRaw);
    if (!isValidCardSerialFormat(serial) || !isValidOfficialCardSerial(serial)) continue;
    out.push(parseTradeWallet(serial, val));
  }
  return out.sort((a, b) => a.cardSerial.localeCompare(b.cardSerial));
}

export function parseSingleTradeProp(id: string, raw: unknown): TradeProp | null {
  if (!isValidTradePropId(id) || !raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
  if (!name) return null;
  const holderRaw = typeof obj.holderCard === 'string' ? normalizeCardSerial(obj.holderCard) : '';
  const holderCard =
    holderRaw && isValidCardSerialFormat(holderRaw) && isValidOfficialCardSerial(holderRaw)
      ? holderRaw
      : '';
  return {
    id,
    name,
    description: typeof obj.description === 'string' ? obj.description.trim().slice(0, 240) : '',
    holderCard,
    active: obj.active !== false,
    updatedAtMs:
      typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
        ? Math.max(0, Math.floor(obj.updatedAtMs))
        : 0,
  };
}

export function parseTradePropsList(raw: unknown): TradeProp[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: TradeProp[] = [];
  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = parseSingleTradeProp(id, val);
    if (parsed) out.push(parsed);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant') || a.id.localeCompare(b.id));
}

export function parseTradeCodeEntry(codeKey: string, raw: unknown): TradeCodeEntry | null {
  const normCode = normalizeTradeCode(codeKey);
  if (!isValidTradeCodeFormat(normCode) || !raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const ownerCard =
    typeof obj.ownerCard === 'string' ? normalizeCardSerial(obj.ownerCard) : '';
  const ownerName = typeof obj.ownerName === 'string' ? obj.ownerName.trim().slice(0, 32) : '';
  const ownerUid = typeof obj.ownerUid === 'string' ? obj.ownerUid.trim() : '';
  if (
    !isValidCardSerialFormat(ownerCard) ||
    !isValidOfficialCardSerial(ownerCard) ||
    !ownerName ||
    !ownerUid
  ) {
    return null;
  }
  const createdAtMs =
    typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
      ? Math.max(0, Math.floor(obj.createdAtMs))
      : 0;
  const expiresAtMs =
    typeof obj.expiresAtMs === 'number' && Number.isFinite(obj.expiresAtMs)
      ? Math.max(0, Math.floor(obj.expiresAtMs))
      : 0;

  return {
    code: normCode,
    ownerCard,
    ownerName,
    ownerUid,
    createdAtMs,
    expiresAtMs,
    used: Boolean(obj.used),
  };
}

export function parseTradeCodesList(raw: unknown): TradeCodeEntry[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: TradeCodeEntry[] = [];
  for (const [code, val] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = parseTradeCodeEntry(code, val);
    if (parsed) out.push(parsed);
  }
  return out.sort((a, b) => b.createdAtMs - a.createdAtMs);
}

function clampTradeStatus(raw: unknown): TradeStatus {
  if (raw === 'completed' || raw === 'rejected' || raw === 'expired') return raw;
  return 'pending';
}

export function parseSingleTradeRecord(id: string, raw: unknown): TradeRecord | null {
  if (!isValidTradeId(id) || !raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const code = typeof obj.code === 'string' ? normalizeTradeCode(obj.code) : '';
  const fromCard = typeof obj.fromCard === 'string' ? normalizeCardSerial(obj.fromCard) : '';
  const fromName = typeof obj.fromName === 'string' ? obj.fromName.trim().slice(0, 32) : '';
  const fromUid = typeof obj.fromUid === 'string' ? obj.fromUid.trim() : '';
  const toCard = typeof obj.toCard === 'string' ? normalizeCardSerial(obj.toCard) : '';
  const toName = typeof obj.toName === 'string' ? obj.toName.trim().slice(0, 32) : '';
  const toUid = typeof obj.toUid === 'string' ? obj.toUid.trim() : '';
  const propId = typeof obj.propId === 'string' ? obj.propId.trim() : '';
  const propName = typeof obj.propName === 'string' ? obj.propName.trim().slice(0, 60) : '';

  if (
    !isValidTradeCodeFormat(code) ||
    !isValidCardSerialFormat(fromCard) ||
    !isValidCardSerialFormat(toCard) ||
    !fromUid ||
    !toUid ||
    !isValidTradePropId(propId) ||
    !propName
  ) {
    return null;
  }

  const completedAtMs =
    typeof obj.completedAtMs === 'number' && Number.isFinite(obj.completedAtMs)
      ? Math.max(0, Math.floor(obj.completedAtMs))
      : undefined;
  const failReason =
    typeof obj.failReason === 'string' && obj.failReason.trim()
      ? obj.failReason.trim().slice(0, 120)
      : undefined;

  return {
    id,
    code,
    fromCard,
    fromName: fromName || fromCard,
    fromUid,
    toCard,
    toName: toName || toCard,
    toUid,
    propId,
    propName,
    coinsAmount: clampTradeCoins(obj.coinsAmount, 999),
    status: clampTradeStatus(obj.status),
    createdAtMs:
      typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
        ? Math.max(0, Math.floor(obj.createdAtMs))
        : 0,
    expiresAtMs:
      typeof obj.expiresAtMs === 'number' && Number.isFinite(obj.expiresAtMs)
        ? Math.max(0, Math.floor(obj.expiresAtMs))
        : 0,
    ...(completedAtMs !== undefined ? { completedAtMs } : {}),
    ...(failReason ? { failReason } : {}),
  };
}

export function parseTradesList(raw: unknown): TradeRecord[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: TradeRecord[] = [];
  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = parseSingleTradeRecord(id, val);
    if (parsed) out.push(parsed);
  }
  return out.sort((a, b) => b.createdAtMs - a.createdAtMs || a.id.localeCompare(b.id));
}

export function evaluateTradeConfirmation(params: {
  trade: TradeRecord;
  prop: TradeProp | null;
  fromWallet: TradeWallet;
  toWallet: TradeWallet;
  codeEntry: TradeCodeEntry | null;
  nowMs: number;
}):
  | {
      decision: 'complete';
      nextFromCoins: number;
      nextToCoins: number;
    }
  | {
      decision: 'rejected' | 'expired';
      failReason: string;
    } {
  const { trade, prop, fromWallet, toWallet, codeEntry, nowMs } = params;

  if (nowMs > trade.expiresAtMs) {
    return { decision: 'expired', failReason: '交易已超過 5 分鐘有效期限' };
  }
  if (codeEntry && codeEntry.used) {
    return { decision: 'rejected', failReason: '此一次性交易碼已被使用' };
  }
  if (!prop || !prop.active || prop.holderCard !== trade.fromCard) {
    return { decision: 'rejected', failReason: '發起方已不再持有該道具，資產維持不變' };
  }
  if (toWallet.coins < trade.coinsAmount) {
    return { decision: 'rejected', failReason: '你的薑餅幣餘額不足，資產維持不變' };
  }

  return {
    decision: 'complete',
    nextFromCoins: fromWallet.coins + trade.coinsAmount,
    nextToCoins: toWallet.coins - trade.coinsAmount,
  };
}

export function subscribePlayerTradeInventory(
  cardSerial: string,
  callbacks: {
    onWallet: (wallet: TradeWallet) => void;
    onHeldProps: (props: TradeProp[]) => void;
    onMyTrades: (trades: TradeRecord[]) => void;
    onError?: (err: string) => void;
  },
): () => void {
  const normSerial = normalizeCardSerial(cardSerial);
  if (!isLiveSyncConfigured() || !isValidCardSerialFormat(normSerial)) {
    callbacks.onWallet({ cardSerial: normSerial, coins: 0, updatedAtMs: 0 });
    callbacks.onHeldProps([]);
    callbacks.onMyTrades([]);
    return () => {};
  }

  let disposed = false;
  const unsubs: Array<() => void> = [];

  void Promise.all([ensurePlayerCloudAuth(), getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([authRes, db, { onValue, ref }]) => {
      if (disposed) return;
      if (!authRes.ok) {
        if (authRes.reason === 'auth_disabled') {
          callbacks.onError?.(authRes.error);
        }
        return;
      }

      unsubs.push(
        onValue(
          ref(db, `${TRADE_SYSTEM_ROOT}/wallets/${normSerial}`),
          (snap) => {
            if (!disposed) callbacks.onWallet(parseTradeWallet(normSerial, snap.val()));
          },
          (err) => {
            if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
          },
        ),
      );

      unsubs.push(
        onValue(
          ref(db, `${TRADE_SYSTEM_ROOT}/props`),
          (snap) => {
            if (disposed) return;
            const allProps = parseTradePropsList(snap.val());
            callbacks.onHeldProps(allProps.filter((p) => p.active && p.holderCard === normSerial));
          },
          (err) => {
            if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
          },
        ),
      );

      unsubs.push(
        onValue(
          ref(db, `${TRADE_SYSTEM_ROOT}/trades`),
          (snap) => {
            if (disposed) return;
            const allTrades = parseTradesList(snap.val());
            callbacks.onMyTrades(
              allTrades.filter((t) => t.fromCard === normSerial || t.toCard === normSerial),
            );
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
    while (unsubs.length > 0) {
      try {
        unsubs.pop()?.();
      } catch {
        // ignore
      }
    }
  };
}

export function subscribeTradeCodeEntry(
  rawCode: string,
  callbacks: {
    onCode: (entry: TradeCodeEntry | null) => void;
    onError?: (err: string) => void;
  },
): () => void {
  const normCode = normalizeTradeCode(rawCode);
  if (!isLiveSyncConfigured() || !isValidTradeCodeFormat(normCode)) {
    callbacks.onCode(null);
    return () => {};
  }

  let disposed = false;
  let unsubscribe: (() => void) | null = null;

  void Promise.all([ensurePlayerCloudAuth(), getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([authRes, db, { onValue, ref }]) => {
      if (disposed) return;
      if (!authRes.ok) {
        if (authRes.reason === 'auth_disabled') {
          callbacks.onError?.(authRes.error);
        }
        return;
      }

      unsubscribe = onValue(
        ref(db, `${TRADE_SYSTEM_ROOT}/codes/${normCode}`),
        (snap) => {
          if (!disposed) callbacks.onCode(parseTradeCodeEntry(normCode, snap.val()));
        },
        (err) => {
          if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
        },
      );
    })
    .catch((err) => {
      if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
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

export async function generateOneTimeTradeCodeInCloud(params: {
  cardSerial: string;
  playerName: string;
  nowMs?: number;
}): Promise<{ ok: true; codeEntry: TradeCodeEntry } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  const normSerial = normalizeCardSerial(params.cardSerial);
  const cleanName = params.playerName.trim().slice(0, 32);
  if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial) || !cleanName) {
    return { ok: false, error: '請先完成村民證身分綁定後再產生交易碼' };
  }

  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );
  const bindRes = await bindPlayerCardInCloud({
    cardSerial: normSerial,
    playerName: cleanName,
    nowMs,
  });
  if (!bindRes.ok) {
    return { ok: false, error: bindRes.error };
  }

  try {
    const [db, { get, ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    let chosenCode = '';
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = generateTradeShortCode(6);
      const snap = await get(ref(db, `${TRADE_SYSTEM_ROOT}/codes/${candidate}`));
      if (!snap.exists()) {
        chosenCode = candidate;
        break;
      }
    }
    if (!chosenCode) {
      chosenCode = generateTradeShortCode(8);
    }

    const codeEntry: TradeCodeEntry = {
      code: chosenCode,
      ownerCard: normSerial,
      ownerName: cleanName,
      ownerUid: bindRes.uid,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + TRADE_CODE_TTL_MS,
      used: false,
    };

    await set(ref(db, `${TRADE_SYSTEM_ROOT}/codes/${chosenCode}`), codeEntry);
    return { ok: true, codeEntry };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function lookupTradeCodeInCloud(params: {
  rawCode: string;
  requesterCardSerial: string;
  nowMs?: number;
}): Promise<{ ok: true; codeEntry: TradeCodeEntry } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  const code = extractTradeCodeFromScan(params.rawCode);
  if (!isValidTradeCodeFormat(code)) {
    return { ok: false, error: '交易碼格式無效，請輸入 6 位以上英數代碼或掃描對方 QR。' };
  }

  const normRequester = normalizeCardSerial(params.requesterCardSerial);
  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );

  const authRes = await ensurePlayerCloudAuth();
  if (!authRes.ok) {
    return { ok: false, error: authRes.error };
  }

  try {
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const snap = await get(ref(db, `${TRADE_SYSTEM_ROOT}/codes/${code}`));
    if (!snap.exists()) {
      return { ok: false, error: '找不到此交易碼，請向對方確認或重新掃描 QR。' };
    }

    const entry = parseTradeCodeEntry(code, snap.val());
    if (!entry) {
      return { ok: false, error: '交易碼資料異常，請請對方重新產生一組交易 QR。' };
    }
    if (entry.used) {
      return { ok: false, error: '此一次性交易碼已被使用，請請對方重新產生。' };
    }
    if (nowMs > entry.expiresAtMs) {
      return { ok: false, error: '此交易碼已超過 5 分鐘有效期限，請請對方重新產生。' };
    }
    if (normRequester && entry.ownerCard === normRequester) {
      return { ok: false, error: '不能與自己的交易碼進行交易，請掃描其他玩家的 QR。' };
    }

    return { ok: true, codeEntry: entry };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function createPendingTradeInCloud(params: {
  fromCard: string;
  fromName: string;
  rawCode: string;
  propId: string;
  coinsAmount: number;
  nowMs?: number;
}): Promise<{ ok: true; trade: TradeRecord } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  const normFromCard = normalizeCardSerial(params.fromCard);
  const cleanFromName = params.fromName.trim().slice(0, 32);
  if (!isValidCardSerialFormat(normFromCard) || !isValidOfficialCardSerial(normFromCard) || !cleanFromName) {
    return { ok: false, error: '請先完成村民證身分核對後再發起交易' };
  }

  const code = extractTradeCodeFromScan(params.rawCode);
  if (!isValidTradeCodeFormat(code)) {
    return { ok: false, error: '交易碼無效，請重新掃描對方 QR' };
  }

  const propId = params.propId.trim();
  if (!isValidTradePropId(propId)) {
    return { ok: false, error: '請先選擇你要送出的隨身道具' };
  }

  const coinsAmount = clampTradeCoins(params.coinsAmount, 999);
  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );

  const bindRes = await bindPlayerCardInCloud({
    cardSerial: normFromCard,
    playerName: cleanFromName,
    nowMs,
  });
  if (!bindRes.ok) {
    return { ok: false, error: bindRes.error };
  }

  try {
    const [db, { get, ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const [codeSnap, propSnap] = await Promise.all([
      get(ref(db, `${TRADE_SYSTEM_ROOT}/codes/${code}`)),
      get(ref(db, `${TRADE_SYSTEM_ROOT}/props/${propId}`)),
    ]);

    const codeEntry = parseTradeCodeEntry(code, codeSnap.val());
    if (!codeEntry) {
      return { ok: false, error: '找不到此交易碼，請請對方重新產生' };
    }
    if (codeEntry.used) {
      return { ok: false, error: '此一次性交易碼已被使用，請請對方重新產生' };
    }
    if (nowMs > codeEntry.expiresAtMs) {
      return { ok: false, error: '此交易碼已逾時失效，請請對方重新產生' };
    }
    if (codeEntry.ownerCard === normFromCard) {
      return { ok: false, error: '不能與自己的交易碼進行交易' };
    }

    const prop = parseSingleTradeProp(propId, propSnap.val());
    if (!prop || !prop.active || prop.holderCard !== normFromCard) {
      return { ok: false, error: '你目前並未持有此道具，請重新確認背包清單' };
    }

    // Prevent submitting duplicate active pending offer against the exact same one-time code
    try {
      const tradesSnap = await get(ref(db, `${TRADE_SYSTEM_ROOT}/trades`));
      const existingTrades = parseTradesList(tradesSnap.val());
      const duplicatePending = existingTrades.find(
        (t) => t.code === code && t.status === 'pending' && nowMs <= t.expiresAtMs,
      );
      if (duplicatePending) {
        return { ok: false, error: '此交易碼已有待確認提案，請等候對方確認或請對方另產新碼' };
      }
    } catch {
      // Non-fatal if list read is restricted; confirmation validates code.used atomically
    }

    const tradeId = generateTradeId();
    const trade: TradeRecord = {
      id: tradeId,
      code,
      fromCard: normFromCard,
      fromName: cleanFromName,
      fromUid: bindRes.uid,
      toCard: codeEntry.ownerCard,
      toName: codeEntry.ownerName,
      toUid: codeEntry.ownerUid,
      propId: prop.id,
      propName: prop.name,
      coinsAmount,
      status: 'pending',
      createdAtMs: nowMs,
      expiresAtMs: codeEntry.expiresAtMs,
    };

    await set(ref(db, `${TRADE_SYSTEM_ROOT}/trades/${tradeId}`), trade);
    return { ok: true, trade };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function confirmPendingTradeInCloud(params: {
  tradeId: string;
  confirmerCardSerial: string;
  nowMs?: number;
}): Promise<
  | { ok: true; status: 'completed'; message: string }
  | { ok: false; status?: TradeStatus; message: string }
> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, message: '尚未設定 Firebase 雲端資料庫' };
  }

  const tradeId = params.tradeId.trim();
  const normConfirmer = normalizeCardSerial(params.confirmerCardSerial);
  if (!isValidTradeId(tradeId) || !isValidCardSerialFormat(normConfirmer)) {
    return { ok: false, message: '交易資料或村民證格式無效' };
  }

  const authRes = await ensurePlayerCloudAuth();
  if (!authRes.ok) {
    return { ok: false, message: authRes.error };
  }

  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );

  try {
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const tradeSnap = await get(ref(db, `${TRADE_SYSTEM_ROOT}/trades/${tradeId}`));
    const trade = parseSingleTradeRecord(tradeId, tradeSnap.val());
    if (!trade) {
      return { ok: false, message: '找不到此筆交易提案' };
    }
    if (trade.toCard !== normConfirmer) {
      return { ok: false, message: '只有此交易的接收方可確認成交' };
    }
    if (trade.status !== 'pending') {
      return {
        ok: false,
        status: trade.status,
        message: '此筆交易已處理或已失效，無法重複確認。',
      };
    }

    const [propSnap, fromWalletSnap, toWalletSnap, codeSnap] = await Promise.all([
      get(ref(db, `${TRADE_SYSTEM_ROOT}/props/${trade.propId}`)),
      get(ref(db, `${TRADE_SYSTEM_ROOT}/wallets/${trade.fromCard}`)),
      get(ref(db, `${TRADE_SYSTEM_ROOT}/wallets/${trade.toCard}`)),
      get(ref(db, `${TRADE_SYSTEM_ROOT}/codes/${trade.code}`)),
    ]);

    const prop = parseSingleTradeProp(trade.propId, propSnap.val());
    const fromWallet = parseTradeWallet(trade.fromCard, fromWalletSnap.val());
    const toWallet = parseTradeWallet(trade.toCard, toWalletSnap.val());
    const codeEntry = parseTradeCodeEntry(trade.code, codeSnap.val());

    const outcome = evaluateTradeConfirmation({
      trade,
      prop,
      fromWallet,
      toWallet,
      codeEntry,
      nowMs,
    });

    if (outcome.decision !== 'complete') {
      await update(ref(db, TRADE_SYSTEM_ROOT), {
        [`trades/${tradeId}/status`]: outcome.decision,
        [`trades/${tradeId}/completedAtMs`]: nowMs,
        [`trades/${tradeId}/failReason`]: outcome.failReason,
        [`codes/${trade.code}/used`]: true,
      });
      return {
        ok: false,
        status: outcome.decision,
        message:
          outcome.decision === 'expired'
            ? '交易已超過 5 分鐘有效期限，雙方道具與薑餅幣維持不變。'
            : `交易未成立（${outcome.failReason}），雙方資產維持不變。`,
      };
    }

    // Single atomic multi-path RTDB update — ZERO score changes
    await update(ref(db, TRADE_SYSTEM_ROOT), {
      [`trades/${tradeId}/status`]: 'completed',
      [`trades/${tradeId}/completedAtMs`]: nowMs,
      [`props/${trade.propId}/holderCard`]: trade.toCard,
      [`props/${trade.propId}/lastTradeId`]: tradeId,
      [`props/${trade.propId}/updatedAtMs`]: nowMs,
      [`wallets/${trade.fromCard}/cardSerial`]: trade.fromCard,
      [`wallets/${trade.fromCard}/coins`]: outcome.nextFromCoins,
      [`wallets/${trade.fromCard}/lastTradeId`]: tradeId,
      [`wallets/${trade.fromCard}/updatedAtMs`]: nowMs,
      [`wallets/${trade.toCard}/cardSerial`]: trade.toCard,
      [`wallets/${trade.toCard}/coins`]: outcome.nextToCoins,
      [`wallets/${trade.toCard}/lastTradeId`]: tradeId,
      [`wallets/${trade.toCard}/updatedAtMs`]: nowMs,
      [`codes/${trade.code}/used`]: true,
    });

    return {
      ok: true,
      status: 'completed',
      message: `交易完成！你已付出 ${trade.coinsAmount} 枚薑餅幣並獲得「${trade.propName}」。`,
    };
  } catch (err) {
    return { ok: false, message: formatLiveSyncErrorZh(err) };
  }
}

export async function rejectOrExpireTradeInCloud(params: {
  tradeId: string;
  nextStatus: 'rejected' | 'expired';
  failReason?: string;
  actorCardSerial?: string;
  nowMs?: number;
}): Promise<{ ok: true; status: TradeStatus } | { ok: false; message: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, message: '尚未設定 Firebase 雲端資料庫' };
  }

  const tradeId = params.tradeId.trim();
  if (!isValidTradeId(tradeId)) {
    return { ok: false, message: '交易識別碼無效' };
  }

  const authRes = await ensurePlayerCloudAuth();
  if (!authRes.ok) {
    return { ok: false, message: authRes.error };
  }

  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );
  const normActor = params.actorCardSerial ? normalizeCardSerial(params.actorCardSerial) : '';

  try {
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const snap = await get(ref(db, `${TRADE_SYSTEM_ROOT}/trades/${tradeId}`));
    const trade = parseSingleTradeRecord(tradeId, snap.val());
    if (!trade) {
      return { ok: false, message: '找不到此筆交易紀錄' };
    }
    if (normActor && trade.toCard !== normActor && trade.fromCard !== normActor) {
      return { ok: false, message: '你並非此交易當事人，無法變更狀態' };
    }
    if (trade.status !== 'pending') {
      return { ok: true, status: trade.status };
    }

    const reason =
      params.failReason?.trim().slice(0, 120) ||
      (params.nextStatus === 'expired' ? '交易逾時未確認' : '接收方已拒絕交易');

    await update(ref(db, TRADE_SYSTEM_ROOT), {
      [`trades/${tradeId}/status`]: params.nextStatus,
      [`trades/${tradeId}/completedAtMs`]: nowMs,
      [`trades/${tradeId}/failReason`]: reason,
      [`codes/${trade.code}/used`]: true,
    });

    return { ok: true, status: params.nextStatus };
  } catch (err) {
    return { ok: false, message: formatLiveSyncErrorZh(err) };
  }
}
