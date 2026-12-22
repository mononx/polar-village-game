import { isValidOfficialCardSerial } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  loadSecretItemForActivationInCloud,
  resolveEffectiveItemStatus,
  type GameItemRecord,
} from './itemSystem';
import {
  ensureCommandAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError,
  subscribeStaffRtdbNodes,
} from './liveSync';
import { unlockTaskAutoClueInCloud } from './personalPlot';
import { OFFICIAL_CARD_RANGE_LABEL } from './playerConfig';
import {
  bindPlayerCardInCloud,
  ensurePlayerAuthWithOwnerSync,
  isValidCardSerialFormat,
  normalizeCardSerial,
} from './playerIdentity';
import { checkPlayerJailedInCloud, isPlayerJailedInLocalStore } from './snitchSystem';

export const SECRET_RIDDLES_ROOT = 'secretRiddles';
export const RIDDLE_COOLDOWN_MS = 3000;
export const LOCAL_RIDDLES_FALLBACK_KEY = 'polar_secret_riddles_local_v1';
export const LOCAL_RIDDLES_EVENT = 'polar-local-riddles-change';

const RIDDLE_ID_RE = /^riddle_[a-z0-9_-]{3,32}$/;
// Disallow RTDB forbidden key characters & control chars
// eslint-disable-next-line no-control-regex
const FORBIDDEN_RTDB_KEY_RE = /[.#$[\]/\u0000-\u001F\u007F]/;

export type RiddleRewardType = 'clue' | 'item' | 'message';

export interface SecretRiddleAnswerRecord {
  id: string;
  title: string;
  rewardType: RiddleRewardType;
  clueTitle?: string;
  clueBody?: string;
  clueTag?: string;
  itemSecretPin?: string;
  rewardTitle?: string;
  rewardMessage?: string;
  updatedAtMs: number;
}

export interface SecretRiddleGmRecord extends SecretRiddleAnswerRecord {
  code: string;
  normalizedCode: string;
  codes: string[];
  normalizedCodes: string[];
  active: boolean;
  updatedBy?: string;
}

export interface SecretRiddleClaimRecord {
  riddleId: string;
  cardSerial: string;
  playerName: string;
  ownerUid: string;
  rewardType: RiddleRewardType;
  rewardTitle: string;
  rewardDetail?: string;
  claimedAtMs: number;
}

export type SubmitRiddleResult =
  | { status: 'miss' }
  | { status: 'identity_required' }
  | {
      status: 'already_claimed';
      answer: SecretRiddleAnswerRecord;
      claim: SecretRiddleClaimRecord;
    }
  | {
      status: 'claimed';
      rewardType: RiddleRewardType;
      answer: SecretRiddleAnswerRecord;
      clueSaved?: boolean;
      clueError?: string;
      item?: GameItemRecord;
    }
  | {
      status: 'item_already_taken';
      answer: SecretRiddleAnswerRecord;
      item: GameItemRecord;
    }
  | {
      status: 'item_unavailable';
      answer: SecretRiddleAnswerRecord;
      error: string;
    }
  | {
      status: 'error';
      error: string;
    };

export function normalizeRiddleCode(raw: string): string {
  return raw
    .replace(/\u3000/g, ' ')
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .trim()
    .toUpperCase();
}

export function isValidRiddleKey(normalized: string): boolean {
  if (!normalized || normalized.length > 64) return false;
  return !FORBIDDEN_RTDB_KEY_RE.test(normalized);
}

export const MAX_ANSWERS_PER_RIDDLE = 30;

export function parseRiddleCodesInput(raw: string): {
  codes: string[];
  normalizedCodes: string[];
  invalidCodes: string[];
} {
  const parts = raw.split(/[,\uFF0C\r\n]+/);
  const codes: string[] = [];
  const normalizedCodes: string[] = [];
  const invalidCodes: string[] = [];
  const seen = new Set<string>();

  for (const part of parts) {
    const trimmed = part.trim().slice(0, 64);
    if (!trimmed) continue;
    const norm = normalizeRiddleCode(trimmed);
    if (!isValidRiddleKey(norm)) {
      invalidCodes.push(trimmed);
      continue;
    }
    if (seen.has(norm)) continue;
    if (normalizedCodes.length >= MAX_ANSWERS_PER_RIDDLE) break;
    seen.add(norm);
    codes.push(trimmed);
    normalizedCodes.push(norm);
  }

  return { codes, normalizedCodes, invalidCodes };
}

export function generateRiddleId(nowMs = Date.now()): string {
  const ts36 = Math.max(0, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now())).toString(36);
  const rand4 = Math.floor(Math.random() * 0xffff)
    .toString(36)
    .padStart(4, '0')
    .slice(0, 4);
  return `riddle_${ts36}_${rand4}`.toLowerCase().slice(0, 32);
}

function sanitizeRewardType(raw: unknown): RiddleRewardType {
  if (raw === 'item' || raw === 'message' || raw === 'clue') return raw;
  return 'clue';
}

function sanitizeStr(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

export function parseRiddleAnswerRecord(raw: unknown): SecretRiddleAnswerRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim().toLowerCase() : '';
  if (!RIDDLE_ID_RE.test(id)) return null;

  const title = sanitizeStr(obj.title, 80) || '神秘暗號獎勵';
  const rewardType = sanitizeRewardType(obj.rewardType);
  const clueTitle = sanitizeStr(obj.clueTitle, 80);
  const clueBody = sanitizeStr(obj.clueBody, 2000);
  const clueTag = sanitizeStr(obj.clueTag, 24) || '神秘暗號';
  const itemSecretPin = sanitizeStr(obj.itemSecretPin, 32).toUpperCase();
  const rewardTitle = sanitizeStr(obj.rewardTitle, 80);
  const rewardMessage = sanitizeStr(obj.rewardMessage, 2000);
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : 0;

  return {
    id,
    title,
    rewardType,
    ...(clueTitle ? { clueTitle } : {}),
    ...(clueBody ? { clueBody } : {}),
    ...(clueTag ? { clueTag } : {}),
    ...(itemSecretPin ? { itemSecretPin } : {}),
    ...(rewardTitle ? { rewardTitle } : {}),
    ...(rewardMessage ? { rewardMessage } : {}),
    updatedAtMs,
  };
}

export function parseRiddleGmRecord(fallbackId: string, raw: unknown): SecretRiddleGmRecord | null {
  const base = parseRiddleAnswerRecord(raw);
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!obj) return null;
  const id = base?.id || (RIDDLE_ID_RE.test(fallbackId.trim().toLowerCase()) ? fallbackId.trim().toLowerCase() : '');
  if (!id || !base) return null;

  const rawCodes: string[] = [];
  if (Array.isArray(obj.codes)) {
    for (const item of obj.codes) {
      if (typeof item === 'string' && item.trim()) rawCodes.push(item.trim().slice(0, 64));
    }
  }
  if (Array.isArray(obj.normalizedCodes)) {
    for (const item of obj.normalizedCodes) {
      if (typeof item === 'string' && item.trim()) rawCodes.push(item.trim().slice(0, 64));
    }
  }
  const legacyCode = sanitizeStr(obj.code, 64);
  const legacyNorm = sanitizeStr(obj.normalizedCode, 64);
  if (legacyCode) rawCodes.push(legacyCode);
  if (legacyNorm) rawCodes.push(legacyNorm);

  const codes: string[] = [];
  const normalizedCodes: string[] = [];
  const seen = new Set<string>();
  for (const candidate of rawCodes) {
    const norm = normalizeRiddleCode(candidate);
    if (!isValidRiddleKey(norm) || seen.has(norm)) continue;
    if (normalizedCodes.length >= MAX_ANSWERS_PER_RIDDLE) break;
    seen.add(norm);
    codes.push(candidate);
    normalizedCodes.push(norm);
  }
  if (normalizedCodes.length === 0) return null;

  const updatedBy = sanitizeStr(obj.updatedBy, 32);
  return {
    ...base,
    id,
    code: codes[0] || normalizedCodes[0],
    normalizedCode: normalizedCodes[0],
    codes,
    normalizedCodes,
    active: obj.active !== false,
    ...(updatedBy ? { updatedBy } : {}),
  };
}

export function parseRiddleClaimRecord(
  fallbackCardSerial: string,
  fallbackRiddleId: string,
  raw: unknown,
): SecretRiddleClaimRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const cardSerial = normalizeCardSerial(
    typeof obj.cardSerial === 'string' && obj.cardSerial.trim() ? obj.cardSerial : fallbackCardSerial,
  );
  const riddleId = (
    typeof obj.riddleId === 'string' && obj.riddleId.trim() ? obj.riddleId : fallbackRiddleId
  )
    .trim()
    .toLowerCase();
  if (!isValidCardSerialFormat(cardSerial) || !RIDDLE_ID_RE.test(riddleId)) return null;

  const rewardDetail = sanitizeStr(obj.rewardDetail, 2000);
  return {
    riddleId,
    cardSerial,
    playerName: sanitizeStr(obj.playerName, 32) || cardSerial,
    ownerUid: sanitizeStr(obj.ownerUid, 128),
    rewardType: sanitizeRewardType(obj.rewardType),
    rewardTitle: sanitizeStr(obj.rewardTitle, 80) || '暗號獎勵',
    ...(rewardDetail ? { rewardDetail } : {}),
    claimedAtMs:
      typeof obj.claimedAtMs === 'number' && Number.isFinite(obj.claimedAtMs)
        ? Math.max(0, Math.floor(obj.claimedAtMs))
        : 0,
  };
}

export function parseAllGmRiddles(raw: unknown): SecretRiddleGmRecord[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const list: SecretRiddleGmRecord[] = [];
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = parseRiddleGmRecord(k, v);
    if (parsed) list.push(parsed);
  }
  return list.sort((a, b) => b.updatedAtMs - a.updatedAtMs || a.id.localeCompare(b.id));
}

export function parseAllRiddleClaims(raw: unknown): SecretRiddleClaimRecord[] {
  if (!raw || typeof raw !== 'object') return [];
  const list: SecretRiddleClaimRecord[] = [];
  for (const [cardSerial, riddlesMap] of Object.entries(raw as Record<string, unknown>)) {
    if (!riddlesMap || typeof riddlesMap !== 'object' || Array.isArray(riddlesMap)) continue;
    for (const [riddleId, claimRaw] of Object.entries(riddlesMap as Record<string, unknown>)) {
      const parsed = parseRiddleClaimRecord(cardSerial, riddleId, claimRaw);
      if (parsed) list.push(parsed);
    }
  }
  return list.sort((a, b) => b.claimedAtMs - a.claimedAtMs);
}

interface LocalRiddlesStore {
  gmList: Record<string, SecretRiddleGmRecord>;
  claims: Record<string, Record<string, SecretRiddleClaimRecord>>;
}

function readLocalRiddlesStore(): LocalRiddlesStore {
  try {
    const raw = localStorage.getItem(LOCAL_RIDDLES_FALLBACK_KEY);
    if (!raw) return { gmList: {}, claims: {} };
    const parsed = JSON.parse(raw) as Partial<LocalRiddlesStore>;
    const gmList: Record<string, SecretRiddleGmRecord> = {};
    if (parsed.gmList && typeof parsed.gmList === 'object') {
      for (const r of parseAllGmRiddles(parsed.gmList)) {
        gmList[r.id] = r;
      }
    }
    const claims: Record<string, Record<string, SecretRiddleClaimRecord>> = {};
    if (parsed.claims && typeof parsed.claims === 'object') {
      for (const c of parseAllRiddleClaims(parsed.claims)) {
        if (!claims[c.cardSerial]) claims[c.cardSerial] = {};
        claims[c.cardSerial][c.riddleId] = c;
      }
    }
    return { gmList, claims };
  } catch {
    return { gmList: {}, claims: {} };
  }
}

function writeLocalRiddlesStore(store: LocalRiddlesStore): void {
  try {
    localStorage.setItem(LOCAL_RIDDLES_FALLBACK_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(LOCAL_RIDDLES_EVENT));
    } catch {
      // ignore
    }
  }
}

export async function submitSecretRiddleAnswer(params: {
  rawAnswer: string;
  cardSerial: string;
  playerName: string;
  nowMs?: number;
}): Promise<SubmitRiddleResult> {
  const normalized = normalizeRiddleCode(params.rawAnswer);
  if (!isValidRiddleKey(normalized)) {
    return { status: 'miss' };
  }

  const normCard = normalizeCardSerial(params.cardSerial);
  const cleanName = params.playerName.trim().slice(0, 32);
  if (!isValidCardSerialFormat(normCard) || !isValidOfficialCardSerial(normCard) || !cleanName) {
    return { status: 'identity_required' };
  }

  const nowMs = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );

  // Offline / Local simulation mode
  if (!isLiveSyncConfigured()) {
    if (isPlayerJailedInLocalStore(normCard)) {
      return {
        status: 'error',
        error: '🚨 你目前正在坐監封鎖期間，無法使用暗號功能，請等待獄卒解除封鎖。',
      };
    }
    const store = readLocalRiddlesStore();
    const matched = Object.values(store.gmList).find(
      (r) => r.active && r.normalizedCodes.includes(normalized),
    );
    if (!matched) {
      return { status: 'miss' };
    }

    const answer: SecretRiddleAnswerRecord = {
      id: matched.id,
      title: matched.title,
      rewardType: matched.rewardType,
      clueTitle: matched.clueTitle,
      clueBody: matched.clueBody,
      clueTag: matched.clueTag,
      itemSecretPin: matched.itemSecretPin,
      rewardTitle: matched.rewardTitle,
      rewardMessage: matched.rewardMessage,
      updatedAtMs: matched.updatedAtMs,
    };

    const existingClaim = store.claims[normCard]?.[matched.id];
    if (existingClaim) {
      return { status: 'already_claimed', answer, claim: existingClaim };
    }

    if (matched.rewardType === 'clue') {
      const clueTitle = matched.clueTitle || matched.title;
      const clueBody = matched.clueBody || '';
      const claim: SecretRiddleClaimRecord = {
        riddleId: matched.id,
        cardSerial: normCard,
        playerName: cleanName,
        ownerUid: 'local',
        rewardType: 'clue',
        rewardTitle: clueTitle,
        rewardDetail: clueBody,
        claimedAtMs: nowMs,
      };
      if (!store.claims[normCard]) store.claims[normCard] = {};
      store.claims[normCard][matched.id] = claim;
      writeLocalRiddlesStore(store);

      const clueRes = await unlockTaskAutoClueInCloud({
        cardSerial: normCard,
        playerName: cleanName,
        missionId: matched.id,
        missionTitle: matched.title,
        clueTitle,
        clueBody,
        clueTag: matched.clueTag || '神秘暗號',
        unlockedRound: 1,
        nowMs,
      });

      return {
        status: 'claimed',
        rewardType: 'clue',
        answer,
        clueSaved: clueRes.ok,
        clueError: clueRes.ok ? undefined : clueRes.message,
      };
    }

    if (matched.rewardType === 'item') {
      const itemRes = await loadSecretItemForActivationInCloud({
        secretPin: matched.itemSecretPin || '',
        actorCard: normCard,
        actorName: cleanName,
        nowMs,
      });
      if (!itemRes.ok) {
        return { status: 'item_unavailable', answer, error: itemRes.error };
      }
      if (
        resolveEffectiveItemStatus(itemRes.item, nowMs) !== 'valid' ||
        itemRes.item.usedCount >= itemRes.item.maxUses
      ) {
        return { status: 'item_unavailable', answer, error: '此獎勵道具目前已失效或次數已用盡。' };
      }
      const claim: SecretRiddleClaimRecord = {
        riddleId: matched.id,
        cardSerial: normCard,
        playerName: cleanName,
        ownerUid: 'local',
        rewardType: 'item',
        rewardTitle: itemRes.item.name,
        rewardDetail: itemRes.item.id,
        claimedAtMs: nowMs,
      };
      if (!store.claims[normCard]) store.claims[normCard] = {};
      store.claims[normCard][matched.id] = claim;
      writeLocalRiddlesStore(store);
      return { status: 'claimed', rewardType: 'item', answer, item: itemRes.item };
    }

    const msgTitle = matched.rewardTitle || matched.title;
    const msgBody = matched.rewardMessage || '';
    const claim: SecretRiddleClaimRecord = {
      riddleId: matched.id,
      cardSerial: normCard,
      playerName: cleanName,
      ownerUid: 'local',
      rewardType: 'message',
      rewardTitle: msgTitle,
      rewardDetail: msgBody,
      claimedAtMs: nowMs,
    };
    if (!store.claims[normCard]) store.claims[normCard] = {};
    store.claims[normCard][matched.id] = claim;
    writeLocalRiddlesStore(store);
    return { status: 'claimed', rewardType: 'message', answer };
  }

  // Cloud mode: ensure anonymous auth + card binding first
  const authRes = await ensurePlayerAuthWithOwnerSync(normCard);
  if (!authRes.ok) {
    return { status: 'error', error: authRes.error };
  }
  const bindRes = await bindPlayerCardInCloud({
    cardSerial: normCard,
    playerName: cleanName,
    nowMs,
  });
  if (!bindRes.ok) {
    return { status: 'error', error: bindRes.error };
  }
  if (await checkPlayerJailedInCloud(normCard)) {
    return {
      status: 'error',
      error: '🚨 你目前正在坐監封鎖期間，無法使用暗號功能，請等待獄卒解除封鎖。',
    };
  }

  try {
    const [db, { get, ref, serverTimestamp, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    // Strictly query ONLY the exact normalized answer node (parent answers/ has .read: false)
    let answerSnap;
    try {
      answerSnap = await get(ref(db, `${SECRET_RIDDLES_ROOT}/answers/${normalized}`));
    } catch (err) {
      if (isFirebasePermissionDeniedError(err)) {
        return {
          status: 'error',
          error: 'Firebase 尚未發布最新暗號庫安全規則（FIREBASE_SETUP.md），請聯絡工作人員處理。',
        };
      }
      return { status: 'error', error: formatLiveSyncErrorZh(err) };
    }

    if (!answerSnap.exists()) {
      return { status: 'miss' };
    }

    const answer = parseRiddleAnswerRecord(answerSnap.val());
    if (!answer) {
      return { status: 'miss' };
    }

    const claimRef = ref(db, `${SECRET_RIDDLES_ROOT}/claims/${normCard}/${answer.id}`);
    const existingClaimSnap = await get(claimRef).catch(() => null);
    if (existingClaimSnap?.exists()) {
      const parsedClaim = parseRiddleClaimRecord(normCard, answer.id, existingClaimSnap.val()) ?? {
        riddleId: answer.id,
        cardSerial: normCard,
        playerName: cleanName,
        ownerUid: bindRes.uid,
        rewardType: answer.rewardType,
        rewardTitle: answer.clueTitle || answer.rewardTitle || answer.title,
        claimedAtMs: nowMs,
      };
      return { status: 'already_claimed', answer, claim: parsedClaim };
    }

    if (answer.rewardType === 'clue') {
      const clueTitle = answer.clueTitle || answer.title;
      const clueBody = answer.clueBody || '';
      try {
        await set(claimRef, {
          riddleId: answer.id,
          cardSerial: normCard,
          playerName: cleanName,
          ownerUid: bindRes.uid,
          codeProof: normalized,
          rewardType: 'clue',
          rewardTitle: clueTitle,
          rewardDetail: clueBody,
          claimedAtMs: serverTimestamp(),
        });
      } catch (err) {
        if (isFirebasePermissionDeniedError(err)) {
          const retrySnap = await get(claimRef).catch(() => null);
          if (retrySnap?.exists()) {
            const parsedClaim = parseRiddleClaimRecord(normCard, answer.id, retrySnap.val());
            if (parsedClaim) return { status: 'already_claimed', answer, claim: parsedClaim };
          }
        }
        throw err;
      }

      const clueRes = await unlockTaskAutoClueInCloud({
        cardSerial: normCard,
        playerName: cleanName,
        missionId: answer.id,
        missionTitle: answer.title,
        clueTitle,
        clueBody,
        clueTag: answer.clueTag || '神秘暗號',
        unlockedRound: 1,
        nowMs,
      });

      return {
        status: 'claimed',
        rewardType: 'clue',
        answer,
        clueSaved: clueRes.ok,
        clueError: clueRes.ok ? undefined : clueRes.message,
      };
    }

    if (answer.rewardType === 'item') {
      const itemRes = await loadSecretItemForActivationInCloud({
        secretPin: answer.itemSecretPin || '',
        actorCard: normCard,
        actorName: cleanName,
        nowMs,
      });
      if (!itemRes.ok) {
        return { status: 'item_unavailable', answer, error: itemRes.error };
      }
      if (
        resolveEffectiveItemStatus(itemRes.item, nowMs) !== 'valid' ||
        itemRes.item.usedCount >= itemRes.item.maxUses
      ) {
        return { status: 'item_unavailable', answer, error: '此獎勵道具目前已失效或次數已用盡。' };
      }

      try {
        await set(claimRef, {
          riddleId: answer.id,
          cardSerial: normCard,
          playerName: cleanName,
          ownerUid: bindRes.uid,
          codeProof: normalized,
          rewardType: 'item',
          rewardTitle: itemRes.item.name,
          rewardDetail: itemRes.item.id,
          claimedAtMs: serverTimestamp(),
        });
      } catch (err) {
        if (isFirebasePermissionDeniedError(err)) {
          const retrySnap = await get(claimRef).catch(() => null);
          if (retrySnap?.exists()) {
            const parsedClaim = parseRiddleClaimRecord(normCard, answer.id, retrySnap.val());
            if (parsedClaim) return { status: 'already_claimed', answer, claim: parsedClaim };
          }
        }
        throw err;
      }

      return {
        status: 'claimed',
        rewardType: 'item',
        answer,
        item: itemRes.item,
      };
    }

    const msgTitle = answer.rewardTitle || answer.title;
    const msgBody = answer.rewardMessage || '';
    try {
      await set(claimRef, {
        riddleId: answer.id,
        cardSerial: normCard,
        playerName: cleanName,
        ownerUid: bindRes.uid,
        codeProof: normalized,
        rewardType: 'message',
        rewardTitle: msgTitle,
        rewardDetail: msgBody,
        claimedAtMs: serverTimestamp(),
      });
    } catch (err) {
      if (isFirebasePermissionDeniedError(err)) {
        const retrySnap = await get(claimRef).catch(() => null);
        if (retrySnap?.exists()) {
          const parsedClaim = parseRiddleClaimRecord(normCard, answer.id, retrySnap.val());
          if (parsedClaim) return { status: 'already_claimed', answer, claim: parsedClaim };
        }
      }
      throw err;
    }

    return {
      status: 'claimed',
      rewardType: 'message',
      answer,
    };
  } catch (err) {
    return { status: 'error', error: formatLiveSyncErrorZh(err) };
  }
}

export async function retryRiddleClueWrite(params: {
  answer: SecretRiddleAnswerRecord;
  cardSerial: string;
  playerName: string;
  nowMs?: number;
}) {
  return unlockTaskAutoClueInCloud({
    cardSerial: params.cardSerial,
    playerName: params.playerName,
    missionId: params.answer.id,
    missionTitle: params.answer.title,
    clueTitle: params.answer.clueTitle || params.answer.title,
    clueBody: params.answer.clueBody || '',
    clueTag: params.answer.clueTag || '神秘暗號',
    unlockedRound: 1,
    nowMs: params.nowMs,
  });
}

// ==================== GM Management Helpers ====================

export function subscribeGmSecretRiddles(callbacks: {
  onRiddles: (riddles: SecretRiddleGmRecord[]) => void;
  onClaims: (claims: SecretRiddleClaimRecord[]) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const store = readLocalRiddlesStore();
      callbacks.onRiddles(parseAllGmRiddles(store.gmList));
      callbacks.onClaims(parseAllRiddleClaims(store.claims));
    };
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_RIDDLES_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_RIDDLES_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  return subscribeStaffRtdbNodes(
    [
      {
        path: `${SECRET_RIDDLES_ROOT}/gmList`,
        onSnapshot: (snap) => {
          callbacks.onRiddles(parseAllGmRiddles(snap.val()));
        },
      },
      {
        path: `${SECRET_RIDDLES_ROOT}/claims`,
        onSnapshot: (snap) => {
          callbacks.onClaims(parseAllRiddleClaims(snap.val()));
        },
      },
    ],
    callbacks.onError,
  );
}

export interface SaveSecretRiddleInput {
  id?: string;
  code: string;
  codes?: string[];
  title: string;
  rewardType: RiddleRewardType;
  clueTitle?: string;
  clueBody?: string;
  clueTag?: string;
  itemSecretPin?: string;
  rewardTitle?: string;
  rewardMessage?: string;
  active: boolean;
  nowMs?: number;
  updatedBy?: string;
}

export async function saveGmSecretRiddleInCloud(
  input: SaveSecretRiddleInput,
  prevNormalizedCodes?: string | string[],
  existingRiddles?: SecretRiddleGmRecord[],
): Promise<{ ok: true; riddle: SecretRiddleGmRecord } | { ok: false; error: string }> {
  const rawCodesSource =
    Array.isArray(input.codes) && input.codes.length > 0 ? input.codes.join('\n') : input.code;
  const { codes, normalizedCodes, invalidCodes } = parseRiddleCodesInput(rawCodesSource);
  if (invalidCodes.length > 0) {
    return {
      ok: false,
      error: `以下暗號格式無效（上限 64 字元且不可含 . # $ [ ] / 符號）：${invalidCodes.join('、')}`,
    };
  }
  if (normalizedCodes.length === 0) {
    return {
      ok: false,
      error: '請至少輸入一組有效暗號答案（可用逗號 , 或換行分隔多組答案）',
    };
  }

  const title = input.title.trim().slice(0, 80);
  if (!title) {
    return { ok: false, error: '請輸入題目名稱或內部備忘標題' };
  }

  const rewardType = sanitizeRewardType(input.rewardType);
  const clueTitle = sanitizeStr(input.clueTitle, 80);
  const clueBody = sanitizeStr(input.clueBody, 2000);
  const clueTag = sanitizeStr(input.clueTag, 24) || '神秘暗號';
  const itemSecretPin = sanitizeStr(input.itemSecretPin, 32).toUpperCase();
  const rewardTitle = sanitizeStr(input.rewardTitle, 80);
  const rewardMessage = sanitizeStr(input.rewardMessage, 2000);

  if (rewardType === 'clue' && (!clueTitle || !clueBody)) {
    return { ok: false, error: '線索獎勵須填寫「線索標題」與「線索正文」' };
  }
  if (rewardType === 'item' && !itemSecretPin) {
    return { ok: false, error: '道具獎勵須選擇或填寫目標道具私碼' };
  }
  if (rewardType === 'message' && !rewardMessage) {
    return { ok: false, error: '純文字獎勵須填寫獎勵訊息內容' };
  }

  const nowMs = Math.max(
    1,
    Math.floor(Number.isFinite(input.nowMs) ? (input.nowMs as number) : Date.now()),
  );
  const id =
    input.id && RIDDLE_ID_RE.test(input.id.trim().toLowerCase())
      ? input.id.trim().toLowerCase()
      : generateRiddleId(nowMs);
  const updatedBy = sanitizeStr(input.updatedBy, 32);

  const gmRecord: SecretRiddleGmRecord = {
    id,
    code: codes[0],
    normalizedCode: normalizedCodes[0],
    codes,
    normalizedCodes,
    title,
    rewardType,
    ...(rewardType === 'clue' ? { clueTitle, clueBody, clueTag } : {}),
    ...(rewardType === 'item' ? { itemSecretPin } : {}),
    ...(rewardType === 'message'
      ? { rewardTitle: rewardTitle || title, rewardMessage }
      : {}),
    active: Boolean(input.active),
    updatedAtMs: nowMs,
    ...(updatedBy ? { updatedBy } : {}),
  };

  if (!isLiveSyncConfigured()) {
    const store = readLocalRiddlesStore();
    for (const nc of normalizedCodes) {
      const conflict = Object.values(store.gmList).find(
        (r) => r.id !== id && r.normalizedCodes.includes(nc),
      );
      if (conflict) {
        return {
          ok: false,
          error: `暗號「${nc}」已被「${conflict.title}」使用，請改用其他暗號`,
        };
      }
    }
    store.gmList[id] = gmRecord;
    writeLocalRiddlesStore(store);
    return { ok: true, riddle: gmRecord };
  }

  const staffAuth = await ensureCommandAuthReady();
  if (!staffAuth.ok) {
    return { ok: false, error: '請先登入總控帳號後再儲存暗號題目' };
  }

  try {
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    let allList = existingRiddles;
    if (!allList) {
      const snap = await get(ref(db, `${SECRET_RIDDLES_ROOT}/gmList`));
      allList = parseAllGmRiddles(snap.val());
    }
    for (const nc of normalizedCodes) {
      const conflict = allList.find((r) => r.id !== id && r.normalizedCodes.includes(nc));
      if (conflict) {
        return {
          ok: false,
          error: `暗號「${nc}」已被「${conflict.title}」使用，請改用其他暗號`,
        };
      }
    }

    const answerPayload: SecretRiddleAnswerRecord = {
      id: gmRecord.id,
      title: gmRecord.title,
      rewardType: gmRecord.rewardType,
      ...(gmRecord.clueTitle ? { clueTitle: gmRecord.clueTitle } : {}),
      ...(gmRecord.clueBody ? { clueBody: gmRecord.clueBody } : {}),
      ...(gmRecord.clueTag ? { clueTag: gmRecord.clueTag } : {}),
      ...(gmRecord.itemSecretPin ? { itemSecretPin: gmRecord.itemSecretPin } : {}),
      ...(gmRecord.rewardTitle ? { rewardTitle: gmRecord.rewardTitle } : {}),
      ...(gmRecord.rewardMessage ? { rewardMessage: gmRecord.rewardMessage } : {}),
      updatedAtMs: gmRecord.updatedAtMs,
    };

    const updates: Record<string, unknown> = {
      [`gmList/${id}`]: gmRecord,
    };
    const prevSet = new Set<string>();
    const prevList = Array.isArray(prevNormalizedCodes)
      ? prevNormalizedCodes
      : prevNormalizedCodes
      ? [prevNormalizedCodes]
      : [];
    for (const rawPrev of prevList) {
      const normPrev = normalizeRiddleCode(rawPrev);
      if (isValidRiddleKey(normPrev)) prevSet.add(normPrev);
    }
    const existingSelf = allList.find((r) => r.id === id);
    if (existingSelf) {
      for (const oldKey of existingSelf.normalizedCodes) {
        if (isValidRiddleKey(oldKey)) prevSet.add(oldKey);
      }
    }

    const nextSet = new Set(normalizedCodes);
    for (const oldKey of prevSet) {
      if (!nextSet.has(oldKey)) {
        updates[`answers/${oldKey}`] = null;
      }
    }
    for (const nc of normalizedCodes) {
      updates[`answers/${nc}`] = gmRecord.active ? answerPayload : null;
    }

    await update(ref(db, SECRET_RIDDLES_ROOT), updates);
    return { ok: true, riddle: gmRecord };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function deleteGmSecretRiddleInCloud(
  riddle: Pick<SecretRiddleGmRecord, 'id' | 'normalizedCode'> & { normalizedCodes?: string[] },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    const store = readLocalRiddlesStore();
    delete store.gmList[riddle.id];
    writeLocalRiddlesStore(store);
    return { ok: true };
  }

  const staffAuth = await ensureCommandAuthReady();
  if (!staffAuth.ok) {
    return { ok: false, error: '請先登入總控帳號後再刪除暗號' };
  }

  try {
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const updates: Record<string, unknown> = {
      [`gmList/${riddle.id}`]: null,
    };
    const keysToDelete = new Set<string>([
      riddle.normalizedCode,
      ...(Array.isArray(riddle.normalizedCodes) ? riddle.normalizedCodes : []),
    ]);
    for (const key of keysToDelete) {
      const norm = normalizeRiddleCode(key);
      if (isValidRiddleKey(norm)) {
        updates[`answers/${norm}`] = null;
      }
    }
    await update(ref(db, SECRET_RIDDLES_ROOT), updates);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function clearAllRiddleClaimsInCloud(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  if (!isLiveSyncConfigured()) {
    const store = readLocalRiddlesStore();
    store.claims = {};
    writeLocalRiddlesStore(store);
    return { ok: true };
  }

  const staffAuth = await ensureCommandAuthReady();
  if (!staffAuth.ok) {
    return { ok: false, error: '請先登入總控帳號後再清空領取紀錄' };
  }

  try {
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, `${SECRET_RIDDLES_ROOT}/claims`), null);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function syncOfficialSecretRiddlesInCloud(
  presets: readonly SaveSecretRiddleInput[],
  nowMs = Date.now(),
  updatedBy = '總控',
): Promise<
  { ok: true; syncedCount: number; totalAnswers: number } | { ok: false; error: string }
> {
  if (!Array.isArray(presets) || presets.length === 0) {
    return { ok: false, error: '沒有可匯入的官方暗號題庫' };
  }

  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));
  const cleanUpdatedBy = sanitizeStr(updatedBy, 32);
  const prepared: SecretRiddleGmRecord[] = [];
  const allPresetIds = new Set<string>();
  const seenPresetCodes = new Map<string, string>();

  for (const input of presets) {
    const id = input.id ? input.id.trim().toLowerCase() : '';
    if (!RIDDLE_ID_RE.test(id)) {
      return { ok: false, error: `官方暗號 ID 無效：${input.id || '(空)'}` };
    }
    const rawCodesSource =
      Array.isArray(input.codes) && input.codes.length > 0 ? input.codes.join('\n') : input.code;
    const { codes, normalizedCodes, invalidCodes } = parseRiddleCodesInput(rawCodesSource);
    if (invalidCodes.length > 0 || normalizedCodes.length === 0) {
      return {
        ok: false,
        error: `暗號「${input.title}」答案格式無效：${invalidCodes.join('、') || '(空白)'}`,
      };
    }
    for (const nc of normalizedCodes) {
      const dup = seenPresetCodes.get(nc);
      if (dup && dup !== id) {
        return { ok: false, error: `官方暗號答案重複：「${nc}」（${dup} / ${id}）` };
      }
      seenPresetCodes.set(nc, id);
    }

    const title = sanitizeStr(input.title, 80);
    const rewardType = sanitizeRewardType(input.rewardType);
    const clueTitle = sanitizeStr(input.clueTitle, 80);
    const clueBody = sanitizeStr(input.clueBody, 2000);
    const clueTag = sanitizeStr(input.clueTag, 24) || '神秘暗號';
    const itemSecretPin = sanitizeStr(input.itemSecretPin, 32).toUpperCase();
    const rewardTitle = sanitizeStr(input.rewardTitle, 80);
    const rewardMessage = sanitizeStr(input.rewardMessage, 2000);

    allPresetIds.add(id);
    prepared.push({
      id,
      code: codes[0],
      normalizedCode: normalizedCodes[0],
      codes,
      normalizedCodes,
      title,
      rewardType,
      ...(rewardType === 'clue' ? { clueTitle, clueBody, clueTag } : {}),
      ...(rewardType === 'item' ? { itemSecretPin } : {}),
      ...(rewardType === 'message'
        ? { rewardTitle: rewardTitle || title, rewardMessage }
        : {}),
      active: input.active !== false,
      updatedAtMs: ts,
      ...(cleanUpdatedBy ? { updatedBy: cleanUpdatedBy } : {}),
    });
  }

  if (!isLiveSyncConfigured()) {
    const store = readLocalRiddlesStore();
    for (const rec of prepared) {
      for (const nc of rec.normalizedCodes) {
        const conflict = Object.values(store.gmList).find(
          (r) => !allPresetIds.has(r.id) && r.normalizedCodes.includes(nc),
        );
        if (conflict) {
          return {
            ok: false,
            error: `暗號「${nc}」已被自訂題目「${conflict.title}」使用，請先調整後再匯入`,
          };
        }
      }
    }
    for (const rec of prepared) {
      store.gmList[rec.id] = rec;
    }
    writeLocalRiddlesStore(store);
    return {
      ok: true,
      syncedCount: prepared.length,
      totalAnswers: seenPresetCodes.size,
    };
  }

  const staffAuth = await ensureCommandAuthReady();
  if (!staffAuth.ok) {
    return { ok: false, error: '請先登入總控帳號後再匯入官方暗號題庫' };
  }

  try {
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const snap = await get(ref(db, `${SECRET_RIDDLES_ROOT}/gmList`));
    const existingList = parseAllGmRiddles(snap.val());

    for (const rec of prepared) {
      for (const nc of rec.normalizedCodes) {
        const conflict = existingList.find(
          (r) => !allPresetIds.has(r.id) && r.normalizedCodes.includes(nc),
        );
        if (conflict) {
          return {
            ok: false,
            error: `暗號「${nc}」已被自訂題目「${conflict.title}」使用，請先調整後再匯入`,
          };
        }
      }
    }

    const updates: Record<string, unknown> = {};
    for (const rec of prepared) {
      updates[`gmList/${rec.id}`] = rec;

      const existingSelf = existingList.find((r) => r.id === rec.id);
      const nextSet = new Set(rec.normalizedCodes);
      if (existingSelf) {
        for (const oldKey of existingSelf.normalizedCodes) {
          if (isValidRiddleKey(oldKey) && !nextSet.has(oldKey)) {
            updates[`answers/${oldKey}`] = null;
          }
        }
      }

      const answerPayload: SecretRiddleAnswerRecord = {
        id: rec.id,
        title: rec.title,
        rewardType: rec.rewardType,
        ...(rec.clueTitle ? { clueTitle: rec.clueTitle } : {}),
        ...(rec.clueBody ? { clueBody: rec.clueBody } : {}),
        ...(rec.clueTag ? { clueTag: rec.clueTag } : {}),
        ...(rec.itemSecretPin ? { itemSecretPin: rec.itemSecretPin } : {}),
        ...(rec.rewardTitle ? { rewardTitle: rec.rewardTitle } : {}),
        ...(rec.rewardMessage ? { rewardMessage: rec.rewardMessage } : {}),
        updatedAtMs: rec.updatedAtMs,
      };
      for (const nc of rec.normalizedCodes) {
        updates[`answers/${nc}`] = rec.active ? answerPayload : null;
      }
    }

    await update(ref(db, SECRET_RIDDLES_ROOT), updates);
    return {
      ok: true,
      syncedCount: prepared.length,
      totalAnswers: seenPresetCodes.size,
    };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export const RIDDLE_CARD_HINT = OFFICIAL_CARD_RANGE_LABEL;
