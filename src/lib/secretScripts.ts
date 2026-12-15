import { isValidOfficialCardSerial } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import { formatLiveSyncErrorZh, getFirebaseDatabaseLazy } from './liveSync';
import { normalizeVerificationCode, sha256Hex } from './personalPlot';
import {
  bindPlayerCardInCloud,
  ensurePlayerCloudAuth,
  isValidCardSerialFormat,
  normalizeCardSerial,
} from './playerIdentity';

export const SECRET_SCRIPTS_ROOT = 'secretScripts';

const SCRIPT_CARD_ID_RE = /^[a-z][a-z0-9_-]{2,31}$/;
const CODE_HASH_RE = /^[a-f0-9]{32}$/;

const NEUTRAL_REFUSAL_MESSAGE =
  '暫時未能兌換此《幕後劇本》：此兌換碼可能無效、尚未啟用，或一次性領取資格已失效。';

export interface VaultSecretScriptEntry {
  cardId: string;
  title: string;
  scriptTitle: string;
  scriptBody: string;
  scriptTag: string;
  active: boolean;
  updatedAtMs: number;
}

export interface SecretScriptClaim {
  codeHash: string;
  cardId: string;
  ownerUid: string;
  cardSerial: string;
  claimedAtMs: number;
}

export interface PlayerOwnedSecretScript {
  codeHash: string;
  cardId: string;
  title: string;
  scriptTitle: string;
  scriptBody: string;
  scriptTag: string;
  claimedByCard: string;
  claimedAtMs: number;
}

export type RedeemSecretScriptResult =
  | {
      ok: true;
      status: 'claimed' | 'reopened';
      script: PlayerOwnedSecretScript;
      message: string;
    }
  | {
      ok: false;
      reason: 'unconfigured' | 'invalid_identity' | 'empty_code' | 'unavailable_or_claimed' | 'network';
      message: string;
    };

export function isValidSecretScriptCardId(id: string): boolean {
  return typeof id === 'string' && SCRIPT_CARD_ID_RE.test(id);
}

export function isValidSecretCodeHash(hash: string): boolean {
  return typeof hash === 'string' && CODE_HASH_RE.test(hash);
}

export function generateSecretScriptCardId(prefix = 'sc'): string {
  const safePrefix = /^[a-z][a-z0-9_]*$/.test(prefix) ? prefix : 'sc';
  const ts = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 0xffff)
    .toString(36)
    .padStart(3, '0')
    .slice(0, 4);
  return `${safePrefix}_${ts}_${rand}`.slice(0, 32);
}

export function computeSecretScriptCodeHash(redeemCode: string): string {
  const norm = normalizeVerificationCode(redeemCode);
  if (!norm) return '';
  return sha256Hex(`PV_SCRIPT_V1:${norm}`).slice(0, 32);
}

export function extractSecretScriptCode(rawInput: string): string {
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
    const qCode = params.get('script') || params.get('code');
    if (qCode && !pathPart.toLowerCase().includes('script/')) {
      candidate = qCode;
    } else {
      candidate = pathPart;
    }
  }

  candidate = candidate.replace(/^\/+/, '').replace(/\/+$/, '');
  const lower = candidate.toLowerCase();
  const prefixIdx = lower.indexOf('script/');
  if (prefixIdx >= 0) {
    candidate = candidate.slice(prefixIdx + 'script/'.length);
  }

  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    // keep raw candidate if malformed URI encoding
  }

  return normalizeVerificationCode(candidate);
}

export function parseSingleOwnedSecretScript(
  codeHash: string,
  raw: unknown,
): PlayerOwnedSecretScript | null {
  if (!isValidSecretCodeHash(codeHash) || !raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const cardId = typeof obj.cardId === 'string' ? obj.cardId.trim() : '';
  const scriptTitle = typeof obj.scriptTitle === 'string' ? obj.scriptTitle.trim().slice(0, 80) : '';
  const scriptBody = typeof obj.scriptBody === 'string' ? obj.scriptBody.trim().slice(0, 4000) : '';
  if (!isValidSecretScriptCardId(cardId) || !scriptTitle || !scriptBody) {
    return null;
  }

  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 80) : scriptTitle;
  const scriptTag = typeof obj.scriptTag === 'string' ? obj.scriptTag.trim().slice(0, 24) : '幕後劇本';
  const claimedByCard =
    typeof obj.claimedByCard === 'string' ? normalizeCardSerial(obj.claimedByCard) : '';
  const claimedAtMs =
    typeof obj.claimedAtMs === 'number' && Number.isFinite(obj.claimedAtMs)
      ? Math.max(0, Math.floor(obj.claimedAtMs))
      : 0;

  return {
    codeHash,
    cardId,
    title: title || scriptTitle,
    scriptTitle,
    scriptBody,
    scriptTag: scriptTag || '幕後劇本',
    claimedByCard,
    claimedAtMs,
  };
}

export function parsePlayerOwnedSecretScripts(raw: unknown): PlayerOwnedSecretScript[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: PlayerOwnedSecretScript[] = [];
  for (const [codeHash, val] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = parseSingleOwnedSecretScript(codeHash, val);
    if (parsed) out.push(parsed);
  }
  return out.sort((a, b) => b.claimedAtMs - a.claimedAtMs || a.codeHash.localeCompare(b.codeHash));
}

function isPermissionDeniedErr(err: unknown): boolean {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return `${code} ${msg}`.toUpperCase().includes('PERMISSION_DENIED');
}

export function subscribePlayerOwnedSecretScripts(callbacks: {
  onScripts: (scripts: PlayerOwnedSecretScript[]) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onScripts([]);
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
        ref(db, `${SECRET_SCRIPTS_ROOT}/owners/${authRes.uid}`),
        (snap) => {
          if (disposed) return;
          callbacks.onScripts(parsePlayerOwnedSecretScripts(snap.val()));
        },
        (err) => {
          if (disposed) return;
          callbacks.onError?.(formatLiveSyncErrorZh(err));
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

export async function redeemSecretScriptInCloud(params: {
  cardSerial: string;
  playerName: string;
  rawCode: string;
  nowMs?: number;
}): Promise<RedeemSecretScriptResult> {
  if (!isLiveSyncConfigured()) {
    return {
      ok: false,
      reason: 'unconfigured',
      message: '尚未設定 Firebase 雲端資料庫，暫時未能兌換實體劇本卡。',
    };
  }

  const normSerial = normalizeCardSerial(params.cardSerial);
  const cleanName = params.playerName.trim().slice(0, 32);
  if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial) || !cleanName) {
    return {
      ok: false,
      reason: 'invalid_identity',
      message: '請先完成上方「玩家身分核對」，再掃描或輸入《幕後劇本》兌換碼。',
    };
  }

  const normCode = extractSecretScriptCode(params.rawCode);
  if (!normCode) {
    return {
      ok: false,
      reason: 'empty_code',
      message: '請掃描實體卡 QR 或輸入《幕後劇本》專屬代碼。',
    };
  }

  const codeHash = computeSecretScriptCodeHash(normCode);
  if (!isValidSecretCodeHash(codeHash)) {
    return {
      ok: false,
      reason: 'unavailable_or_claimed',
      message: NEUTRAL_REFUSAL_MESSAGE,
    };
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
    return {
      ok: false,
      reason:
        bindRes.reason === 'bound_other_device' || bindRes.reason === 'invalid_identity'
          ? 'invalid_identity'
          : 'network',
      message: bindRes.error,
    };
  }

  const uid = bindRes.uid;

  try {
    const [db, { get, ref, runTransaction, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    // 1. Check caller's own shelf first so original holder can reopen seamlessly without re-claiming
    try {
      const existingOwnerSnap = await get(ref(db, `${SECRET_SCRIPTS_ROOT}/owners/${uid}/${codeHash}`));
      if (existingOwnerSnap.exists()) {
        const parsedExisting = parseSingleOwnedSecretScript(codeHash, existingOwnerSnap.val());
        if (parsedExisting) {
          return {
            ok: true,
            status: 'reopened',
            script: parsedExisting,
            message: '此《幕後劇本》已收藏於你的專屬書架，已為你重新開啟。',
          };
        }
      }
    } catch (err) {
      if (!isPermissionDeniedErr(err)) {
        return {
          ok: false,
          reason: 'network',
          message: '網路訊號不穩，未能確認個人書架狀態，請稍候重試。',
        };
      }
    }

    // 2. Read encrypted vault entry inside try/catch (PERMISSION_DENIED returns neutral refusal)
    let vaultSnap;
    try {
      vaultSnap = await get(ref(db, `${SECRET_SCRIPTS_ROOT}/vault/${codeHash}`));
    } catch (err) {
      if (isPermissionDeniedErr(err)) {
        return {
          ok: false,
          reason: 'unavailable_or_claimed',
          message: NEUTRAL_REFUSAL_MESSAGE,
        };
      }
      return {
        ok: false,
        reason: 'network',
        message: '網路訊號不穩，未能核對實體卡代碼，請移步訊號較佳處後重試。',
      };
    }

    if (!vaultSnap.exists()) {
      return {
        ok: false,
        reason: 'unavailable_or_claimed',
        message: NEUTRAL_REFUSAL_MESSAGE,
      };
    }

    const rawVault = vaultSnap.val() as Record<string, unknown> | null;
    if (!rawVault || typeof rawVault !== 'object' || Array.isArray(rawVault) || rawVault.active !== true) {
      return {
        ok: false,
        reason: 'unavailable_or_claimed',
        message: NEUTRAL_REFUSAL_MESSAGE,
      };
    }

    const cardId =
      typeof rawVault.cardId === 'string' && isValidSecretScriptCardId(rawVault.cardId.trim())
        ? rawVault.cardId.trim()
        : '';
    const title = typeof rawVault.title === 'string' ? rawVault.title.trim().slice(0, 80) : '';
    const scriptTitle =
      typeof rawVault.scriptTitle === 'string' ? rawVault.scriptTitle.trim().slice(0, 80) : '';
    const scriptBody =
      typeof rawVault.scriptBody === 'string' ? rawVault.scriptBody.trim().slice(0, 4000) : '';
    const scriptTag =
      typeof rawVault.scriptTag === 'string' && rawVault.scriptTag.trim()
        ? rawVault.scriptTag.trim().slice(0, 24)
        : '幕後劇本';

    if (!cardId || !scriptTitle || !scriptBody) {
      return {
        ok: false,
        reason: 'unavailable_or_claimed',
        message: NEUTRAL_REFUSAL_MESSAGE,
      };
    }

    // 3. Atomically claim one-time slot via runTransaction (aborts if already claimed)
    const claimRef = ref(db, `${SECRET_SCRIPTS_ROOT}/claims/${codeHash}`);
    let txCommitted = false;
    try {
      const tx = await runTransaction(claimRef, (curr) => {
        if (curr !== null) return undefined;
        return {
          cardId,
          ownerUid: uid,
          cardSerial: normSerial,
          claimedAtMs: nowMs,
        };
      });
      txCommitted = tx.committed;
    } catch (err) {
      if (isPermissionDeniedErr(err)) {
        return {
          ok: false,
          reason: 'unavailable_or_claimed',
          message: NEUTRAL_REFUSAL_MESSAGE,
        };
      }
      return {
        ok: false,
        reason: 'network',
        message: '網路訊號不穩，未能完成一次性領取登記，請稍候重試。',
      };
    }

    if (!txCommitted) {
      // Only allow recovery if this exact caller uid already owns the claim; never reveal holder identity
      try {
        const ownClaimSnap = await get(claimRef);
        const claimObj = ownClaimSnap.val() as Record<string, unknown> | null;
        if (!claimObj || claimObj.ownerUid !== uid) {
          return {
            ok: false,
            reason: 'unavailable_or_claimed',
            message: NEUTRAL_REFUSAL_MESSAGE,
          };
        }
      } catch {
        return {
          ok: false,
          reason: 'unavailable_or_claimed',
          message: NEUTRAL_REFUSAL_MESSAGE,
        };
      }
    }

    // 4. Persist personal copy under owners/${uid}/${codeHash}
    const ownedEntry: PlayerOwnedSecretScript = {
      codeHash,
      cardId,
      title: title || scriptTitle,
      scriptTitle,
      scriptBody,
      scriptTag,
      claimedByCard: normSerial,
      claimedAtMs: nowMs,
    };

    try {
      await set(ref(db, `${SECRET_SCRIPTS_ROOT}/owners/${uid}/${codeHash}`), ownedEntry);
    } catch (err) {
      if (isPermissionDeniedErr(err)) {
        return {
          ok: false,
          reason: 'unavailable_or_claimed',
          message: NEUTRAL_REFUSAL_MESSAGE,
        };
      }
      return {
        ok: false,
        reason: 'network',
        message: '領取資格已登記，但寫入個人書架時連線中斷，請重新掃碼一次即可開啟。',
      };
    }

    return {
      ok: true,
      status: 'claimed',
      script: ownedEntry,
      message: '兌換成功！此實體卡一次性《幕後劇本》已專屬收藏至你的書架。',
    };
  } catch {
    return {
      ok: false,
      reason: 'network',
      message: '網路訊號不穩，未能兌換《幕後劇本》，請稍候重試。',
    };
  }
}
