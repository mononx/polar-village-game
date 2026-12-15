import { isLiveSyncConfigured } from './firebaseConfig';
import { formatLiveSyncErrorZh, getFirebaseAuthLazy, getFirebaseDatabaseLazy } from './liveSync';
import { normalizeVerificationCode, sanitizeUpdatedBy } from './personalPlot';
import { normalizeCardSerial } from './playerIdentity';
import {
  computeSecretScriptCodeHash,
  isValidSecretCodeHash,
  isValidSecretScriptCardId,
  SECRET_SCRIPTS_ROOT,
  type SecretScriptClaim,
  type VaultSecretScriptEntry,
} from './secretScripts';

export interface GmSecretScriptCard {
  id: string;
  title: string;
  subtitle: string;
  redeemCode: string;
  scriptTitle: string;
  scriptBody: string;
  scriptTag: string;
  order: number;
  active: boolean;
  updatedAtMs: number;
  updatedBy?: string;
}

export const DEMO_SECRET_SCRIPT_CARDS: GmSecretScriptCard[] = [
  {
    id: 'sc_demo_ledger',
    title: '實體劇本卡 A：殘破的帳房手札',
    subtitle: '藏於現場舊郵包內的一次性幕後密檔，先掃先得。',
    redeemCode: 'SCRIPT-SNOW-741',
    scriptTitle: '《幕後劇本》帳房最後的塗改頁',
    scriptTag: '幕後劇本',
    scriptBody:
      '【示範《幕後劇本》・可於總控台修改】\n帳簿最後一頁被人用炭筆劃掉一半，底下仍看得出字跡：「那批在暴雪前被運上山道的貨物，登記數量永遠比實際少一箱。真正清點過封條的人，在第二夜之前就已經把備份抄本藏進自己袖袋裡。」\n（提示：此卡一經你掃碼領取，任何其他人再掃同一張實體證均無法讀取。）',
    order: 1,
    active: true,
    updatedAtMs: 1,
  },
  {
    id: 'sc_demo_bell',
    title: '實體劇本卡 B：雙面銅鈴的秘密',
    subtitle: '完成特定探索後於現場獲得的一次性劇本實體證。',
    redeemCode: 'SCRIPT-BELL-852',
    scriptTitle: '《幕後劇本》鐘樓守望者筆記',
    scriptTag: '私密手記',
    scriptBody:
      '【示範《幕後劇本》・可於總控台修改】\n「當兩枚不同刻紋的隨身道具在同一夜晚被交到同一人手中，不要急著在公開場場合盤托出——留意誰在黃昏暗拍時寧可流連戶外，也不願與固定同伴同住一屋。」',
    order: 2,
    active: true,
    updatedAtMs: 2,
  },
  {
    id: 'sc_demo_star',
    title: '實體劇本卡 C：北極星觀測殘片',
    subtitle: '後期關鍵人物交接用的一次性隱藏幕後劇本卡。',
    redeemCode: 'SCRIPT-STAR-963',
    scriptTitle: '《幕後劇本》未曾寄出的告別信',
    scriptTag: '核心密函',
    scriptBody:
      '【示範《幕後劇本》・可於總控台修改】\n信封內側寫著一段短句：「並不是所有看起來在破壞秩序的人都懷著惡意，也不是每個高舉規則火把的人都站向同一邊。若你手裡留著足夠的薑餅幣，記得問清楚對方真正想換走的是什麼。」',
    order: 3,
    active: true,
    updatedAtMs: 3,
  },
];

export function generateRandomScriptRedeemCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (len: number): string => {
    let out = '';
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const buf = new Uint8Array(len);
        crypto.getRandomValues(buf);
        for (let i = 0; i < len; i += 1) {
          out += alphabet[buf[i] % alphabet.length];
        }
        return out;
      }
    } catch {
      // fallback below
    }
    for (let i = 0; i < len; i += 1) {
      out += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return out;
  };
  return `SC-${pick(4)}-${pick(4)}`;
}

export function buildSecretScriptVaultEntry(
  card: GmSecretScriptCard,
): { codeHash: string; entry: VaultSecretScriptEntry } | null {
  if (!isValidSecretScriptCardId(card.id)) return null;
  const normCode = normalizeVerificationCode(card.redeemCode);
  if (!normCode) return null;
  const codeHash = computeSecretScriptCodeHash(normCode);
  if (!isValidSecretCodeHash(codeHash)) return null;

  const title = card.title.trim().slice(0, 80);
  const scriptTitle = card.scriptTitle.trim().slice(0, 80);
  const scriptBody = card.scriptBody.trim().slice(0, 4000);
  const scriptTag = card.scriptTag.trim().slice(0, 24) || '幕後劇本';
  if (!title || !scriptTitle || !scriptBody) return null;

  return {
    codeHash,
    entry: {
      cardId: card.id,
      title,
      scriptTitle,
      scriptBody,
      scriptTag,
      active: Boolean(card.active),
      updatedAtMs: Math.max(0, Math.floor(Number.isFinite(card.updatedAtMs) ? card.updatedAtMs : 0)),
    },
  };
}

export function parseGmSecretScriptCards(raw: unknown): GmSecretScriptCard[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: GmSecretScriptCard[] = [];
  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidSecretScriptCardId(id) || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 80) : '';
    if (!title) continue;
    const updatedBy = sanitizeUpdatedBy(obj.updatedBy);
    out.push({
      id,
      title,
      subtitle: typeof obj.subtitle === 'string' ? obj.subtitle.trim().slice(0, 200) : '',
      redeemCode:
        typeof obj.redeemCode === 'string' ? normalizeVerificationCode(obj.redeemCode) : '',
      scriptTitle: typeof obj.scriptTitle === 'string' ? obj.scriptTitle.trim().slice(0, 80) : '',
      scriptBody: typeof obj.scriptBody === 'string' ? obj.scriptBody.trim().slice(0, 4000) : '',
      scriptTag: typeof obj.scriptTag === 'string' ? obj.scriptTag.trim().slice(0, 24) : '幕後劇本',
      order: typeof obj.order === 'number' && Number.isFinite(obj.order) ? Math.floor(obj.order) : 999,
      active: obj.active !== false,
      updatedAtMs:
        typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
          ? Math.max(0, Math.floor(obj.updatedAtMs))
          : 0,
      ...(updatedBy ? { updatedBy } : {}),
    });
  }
  return out.sort((a, b) => a.order - b.order || a.updatedAtMs - b.updatedAtMs || a.id.localeCompare(b.id));
}

export function parseSecretScriptClaims(raw: unknown): Record<string, SecretScriptClaim> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, SecretScriptClaim> = {};
  for (const [codeHash, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidSecretCodeHash(codeHash) || !val || typeof val !== 'object' || Array.isArray(val)) {
      continue;
    }
    const obj = val as Record<string, unknown>;
    const cardId = typeof obj.cardId === 'string' ? obj.cardId.trim() : '';
    const ownerUid = typeof obj.ownerUid === 'string' ? obj.ownerUid.trim() : '';
    const cardSerial =
      typeof obj.cardSerial === 'string' ? normalizeCardSerial(obj.cardSerial) : '';
    if (!isValidSecretScriptCardId(cardId) || !ownerUid) continue;
    out[codeHash] = {
      codeHash,
      cardId,
      ownerUid,
      cardSerial,
      claimedAtMs:
        typeof obj.claimedAtMs === 'number' && Number.isFinite(obj.claimedAtMs)
          ? Math.max(0, Math.floor(obj.claimedAtMs))
          : 0,
    };
  }
  return out;
}

export function subscribeGmSecretScripts(callbacks: {
  onCards: (cards: GmSecretScriptCard[]) => void;
  onClaims: (claims: Record<string, SecretScriptClaim>) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onCards([]);
    callbacks.onClaims({});
    return () => {};
  }

  let disposed = false;
  const unsubs: Array<() => void> = [];

  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;
      unsubs.push(
        onValue(
          ref(db, `${SECRET_SCRIPTS_ROOT}/gmCards`),
          (snap) => {
            if (!disposed) callbacks.onCards(parseGmSecretScriptCards(snap.val()));
          },
          (err) => {
            if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
          },
        ),
      );
      unsubs.push(
        onValue(
          ref(db, `${SECRET_SCRIPTS_ROOT}/claims`),
          (snap) => {
            if (!disposed) callbacks.onClaims(parseSecretScriptClaims(snap.val()));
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

export async function saveGmSecretScriptCardInCloud(
  rawCard: GmSecretScriptCard,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  const cardId = rawCard.id.trim();
  if (!isValidSecretScriptCardId(cardId)) {
    return { ok: false, error: '劇本卡識別碼格式無效' };
  }

  const title = rawCard.title.trim().slice(0, 80);
  const subtitle = rawCard.subtitle.trim().slice(0, 200);
  const redeemCode = normalizeVerificationCode(rawCard.redeemCode);
  const scriptTitle = rawCard.scriptTitle.trim().slice(0, 80);
  const scriptBody = rawCard.scriptBody.trim().slice(0, 4000);
  const scriptTag = rawCard.scriptTag.trim().slice(0, 24) || '幕後劇本';

  if (!title || !redeemCode || !scriptTitle || !scriptBody) {
    return { ok: false, error: '請填齊實體卡名稱、兌換碼、《幕後劇本》標題與正文' };
  }

  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(rawCard.updatedAtMs) ? rawCard.updatedAtMs : Date.now()),
  );
  const cleanBy = sanitizeUpdatedBy(rawCard.updatedBy);

  const normalizedCard: GmSecretScriptCard = {
    id: cardId,
    title,
    subtitle,
    redeemCode,
    scriptTitle,
    scriptBody,
    scriptTag,
    order: Number.isFinite(rawCard.order) ? Math.floor(rawCard.order) : 10,
    active: Boolean(rawCard.active),
    updatedAtMs: nowMs,
    ...(cleanBy ? { updatedBy: cleanBy } : {}),
  };

  const builtVault = buildSecretScriptVaultEntry(normalizedCard);
  if (!builtVault) {
    return { ok: false, error: '無法產生加密兌換雜湊，請檢查兌換碼格式' };
  }

  try {
    const [db, auth, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再儲存《幕後劇本》實體卡' };
    }

    const existingSnap = await get(ref(db, `${SECRET_SCRIPTS_ROOT}/gmCards/${cardId}`));
    const existingRaw = existingSnap.val() as Record<string, unknown> | null;
    const prevCode =
      existingRaw && typeof existingRaw.redeemCode === 'string'
        ? normalizeVerificationCode(existingRaw.redeemCode)
        : '';
    const prevCodeHash = prevCode ? computeSecretScriptCodeHash(prevCode) : '';

    const patch: Record<string, unknown> = {
      [`gmCards/${cardId}`]: normalizedCard,
      [`vault/${builtVault.codeHash}`]: builtVault.entry,
    };
    if (prevCodeHash && prevCodeHash !== builtVault.codeHash) {
      patch[`vault/${prevCodeHash}`] = null;
    }

    await update(ref(db, SECRET_SCRIPTS_ROOT), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function deleteGmSecretScriptCardInCloud(
  cardId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  if (!isValidSecretScriptCardId(cardId)) {
    return { ok: false, error: '劇本卡識別碼格式無效' };
  }

  try {
    const [db, auth, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再刪除劇本卡' };
    }

    const patch: Record<string, unknown> = {
      [`gmCards/${cardId}`]: null,
    };

    const existingSnap = await get(ref(db, `${SECRET_SCRIPTS_ROOT}/gmCards/${cardId}`));
    const existingRaw = existingSnap.val() as Record<string, unknown> | null;
    const prevCode =
      existingRaw && typeof existingRaw.redeemCode === 'string'
        ? normalizeVerificationCode(existingRaw.redeemCode)
        : '';
    const codeHash = prevCode ? computeSecretScriptCodeHash(prevCode) : '';

    if (isValidSecretCodeHash(codeHash)) {
      patch[`vault/${codeHash}`] = null;
      const claimSnap = await get(ref(db, `${SECRET_SCRIPTS_ROOT}/claims/${codeHash}`));
      const claimRaw = claimSnap.val() as Record<string, unknown> | null;
      const ownerUid = claimRaw && typeof claimRaw.ownerUid === 'string' ? claimRaw.ownerUid.trim() : '';
      patch[`claims/${codeHash}`] = null;
      if (ownerUid) {
        patch[`owners/${ownerUid}/${codeHash}`] = null;
      }
    }

    await update(ref(db, SECRET_SCRIPTS_ROOT), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function seedDemoSecretScriptsInCloud(params: {
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const [db, auth, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再載入示範《幕後劇本》卡' };
    }

    const nowMs = Math.max(
      0,
      Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now()),
    );
    const cleanBy = sanitizeUpdatedBy(params.updatedBy);
    const existingSnap = await get(ref(db, `${SECRET_SCRIPTS_ROOT}/gmCards`));
    const existingCards = parseGmSecretScriptCards(existingSnap.val());
    const existingById = new Map(existingCards.map((c) => [c.id, c]));

    const patch: Record<string, unknown> = {};

    for (const demo of DEMO_SECRET_SCRIPT_CARDS) {
      const gmCard: GmSecretScriptCard = {
        ...demo,
        updatedAtMs: nowMs,
        ...(cleanBy ? { updatedBy: cleanBy } : {}),
      };
      const builtVault = buildSecretScriptVaultEntry(gmCard);
      const prev = existingById.get(gmCard.id);
      const prevHash = prev?.redeemCode ? computeSecretScriptCodeHash(prev.redeemCode) : '';
      if (prevHash && builtVault && prevHash !== builtVault.codeHash) {
        patch[`vault/${prevHash}`] = null;
      }
      patch[`gmCards/${gmCard.id}`] = gmCard;
      if (builtVault) {
        patch[`vault/${builtVault.codeHash}`] = builtVault.entry;
      }
    }

    await update(ref(db, SECRET_SCRIPTS_ROOT), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function resetSecretScriptClaimInCloud(params: {
  codeHash: string;
  ownerUid?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  if (!isValidSecretCodeHash(params.codeHash)) {
    return { ok: false, error: '劇本卡雜湊碼格式無效' };
  }

  try {
    const [db, auth, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再重設領取狀態' };
    }

    let ownerUid = params.ownerUid?.trim() ?? '';
    if (!ownerUid) {
      const snap = await get(ref(db, `${SECRET_SCRIPTS_ROOT}/claims/${params.codeHash}`));
      const raw = snap.val() as Record<string, unknown> | null;
      if (raw && typeof raw.ownerUid === 'string') {
        ownerUid = raw.ownerUid.trim();
      }
    }

    const patch: Record<string, unknown> = {
      [`claims/${params.codeHash}`]: null,
    };
    if (ownerUid) {
      patch[`owners/${ownerUid}/${params.codeHash}`] = null;
    }

    await update(ref(db, SECRET_SCRIPTS_ROOT), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function clearAllSecretScriptClaimsInCloud(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const [db, auth, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空領取紀錄' };
    }

    await update(ref(db, SECRET_SCRIPTS_ROOT), {
      claims: null,
      owners: null,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
