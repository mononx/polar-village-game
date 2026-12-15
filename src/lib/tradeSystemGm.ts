import { isValidOfficialCardSerial } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import { formatLiveSyncErrorZh, getFirebaseAuthLazy, getFirebaseDatabaseLazy } from './liveSync';
import { isValidCardSerialFormat, normalizeCardSerial } from './playerIdentity';
import {
  clampTradeCoins,
  isValidTradePropId,
  parseTradeCodesList,
  parseTradePropsList,
  parseTradesList,
  parseTradeWallet,
  parseTradeWalletsMap,
  TRADE_SYSTEM_ROOT,
  type TradeCodeEntry,
  type TradeProp,
  type TradeRecord,
  type TradeWallet,
} from './tradeSystem';

export const DEMO_TRADE_PROPS: TradeProp[] = [
  {
    id: 'prop_demo_bell',
    name: '銅製雪夜鈴鐺',
    description: '據點探索期間拾獲的刻印銅鈴，可作為與其他村民交換或議價的稀有道具。',
    holderCard: 'PV-03',
    active: true,
    updatedAtMs: 1,
  },
  {
    id: 'prop_demo_key',
    name: '冰窖備用黃銅鑰匙',
    description: '刻著舊貨倉暗號的金屬鑰匙，持有者可隨時透過面對面掃碼轉讓給同伴。',
    holderCard: 'PV-03',
    active: true,
    updatedAtMs: 2,
  },
  {
    id: 'prop_demo_letter',
    name: '未拆封的火漆密函',
    description: '貼著雙層火漆印記的羊皮信封，只有現任持有者能出讓或交換金幣。',
    holderCard: 'PV-07',
    active: true,
    updatedAtMs: 3,
  },
  {
    id: 'prop_demo_lantern',
    name: '暖爐防風玻璃提燈',
    description: '能在寒風中維持微光的隨身器物，適合作為秘密結盟的信物籌碼。',
    holderCard: 'PV-11',
    active: true,
    updatedAtMs: 4,
  },
];

export const DEMO_TRADE_WALLETS: TradeWallet[] = [
  { cardSerial: 'PV-03', coins: 10, updatedAtMs: 1 },
  { cardSerial: 'PV-07', coins: 12, updatedAtMs: 2 },
  { cardSerial: 'PV-11', coins: 8, updatedAtMs: 3 },
  { cardSerial: 'PV-15', coins: 15, updatedAtMs: 4 },
];

export function subscribeGmTradeSystem(callbacks: {
  onWallets: (wallets: TradeWallet[]) => void;
  onProps: (props: TradeProp[]) => void;
  onTrades: (trades: TradeRecord[]) => void;
  onCodes: (codes: TradeCodeEntry[]) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onWallets([]);
    callbacks.onProps([]);
    callbacks.onTrades([]);
    callbacks.onCodes([]);
    return () => {};
  }

  let disposed = false;
  const unsubs: Array<() => void> = [];

  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;

      unsubs.push(
        onValue(
          ref(db, `${TRADE_SYSTEM_ROOT}/wallets`),
          (snap) => {
            if (!disposed) callbacks.onWallets(parseTradeWalletsMap(snap.val()));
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
            if (!disposed) callbacks.onProps(parseTradePropsList(snap.val()));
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
            if (!disposed) callbacks.onTrades(parseTradesList(snap.val()));
          },
          (err) => {
            if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
          },
        ),
      );

      unsubs.push(
        onValue(
          ref(db, `${TRADE_SYSTEM_ROOT}/codes`),
          (snap) => {
            if (!disposed) callbacks.onCodes(parseTradeCodesList(snap.val()));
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

export async function setPlayerWalletCoinsInCloud(params: {
  cardSerial: string;
  coins: number;
  nowMs?: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  const normSerial = normalizeCardSerial(params.cardSerial);
  if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
    return { ok: false, error: '請輸入有效的官方村民證編號（如 PV-03）' };
  }

  const cleanCoins = clampTradeCoins(params.coins, 9999);
  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );

  try {
    const [db, auth, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再調整村民錢包' };
    }

    const wallet: TradeWallet = {
      cardSerial: normSerial,
      coins: cleanCoins,
      updatedAtMs: nowMs,
    };
    await set(ref(db, `${TRADE_SYSTEM_ROOT}/wallets/${normSerial}`), wallet);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function adjustPlayerWalletCoinsInCloud(params: {
  cardSerial: string;
  delta: number;
  nowMs?: number;
}): Promise<{ ok: true; nextCoins: number } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  const normSerial = normalizeCardSerial(params.cardSerial);
  if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
    return { ok: false, error: '請輸入有效的官方村民證編號（如 PV-03）' };
  }

  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );

  try {
    const [db, auth, { get, ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再調整村民錢包' };
    }

    const walletRef = ref(db, `${TRADE_SYSTEM_ROOT}/wallets/${normSerial}`);
    const snap = await get(walletRef);
    const curr = parseTradeWallet(normSerial, snap.val());
    const nextCoins = clampTradeCoins(curr.coins + Math.trunc(params.delta), 9999);
    await set(walletRef, {
      cardSerial: normSerial,
      coins: nextCoins,
      updatedAtMs: nowMs,
    });
    return { ok: true, nextCoins };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function saveTradePropInCloud(
  rawProp: TradeProp,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  const propId = rawProp.id.trim();
  if (!isValidTradePropId(propId)) {
    return { ok: false, error: '道具識別碼格式無效' };
  }

  const name = rawProp.name.trim().slice(0, 60);
  if (!name) {
    return { ok: false, error: '請輸入道具名稱' };
  }

  const description = rawProp.description.trim().slice(0, 240);
  const holderRaw = normalizeCardSerial(rawProp.holderCard);
  if (holderRaw && (!isValidCardSerialFormat(holderRaw) || !isValidOfficialCardSerial(holderRaw))) {
    return { ok: false, error: '持有人村民證編號無效（請填如 PV-03，或留空表示暫未配發）' };
  }

  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(rawProp.updatedAtMs) ? rawProp.updatedAtMs : Date.now()),
  );

  const normalized: TradeProp = {
    id: propId,
    name,
    description,
    holderCard: holderRaw,
    active: Boolean(rawProp.active),
    updatedAtMs: nowMs,
  };

  try {
    const [db, auth, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再儲存秘密道具' };
    }

    await set(ref(db, `${TRADE_SYSTEM_ROOT}/props/${propId}`), normalized);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function deleteTradePropInCloud(
  propId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  if (!isValidTradePropId(propId)) {
    return { ok: false, error: '道具識別碼格式無效' };
  }

  try {
    const [db, auth, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再刪除道具' };
    }
    await remove(ref(db, `${TRADE_SYSTEM_ROOT}/props/${propId}`));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function seedDemoTradeSystemInCloud(params?: {
  nowMs?: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(params?.nowMs) ? (params!.nowMs as number) : Date.now()),
  );

  try {
    const [db, auth, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再載入示範交易道具與錢包' };
    }

    const patch: Record<string, unknown> = {};
    for (const p of DEMO_TRADE_PROPS) {
      patch[`props/${p.id}`] = { ...p, updatedAtMs: nowMs };
    }
    for (const w of DEMO_TRADE_WALLETS) {
      patch[`wallets/${w.cardSerial}`] = { ...w, updatedAtMs: nowMs };
    }

    await update(ref(db, TRADE_SYSTEM_ROOT), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function clearTradeLogsAndCodesInCloud(): Promise<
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
      return { ok: false, error: '請先登入總控雲端帳號後再清除交易紀錄' };
    }

    await update(ref(db, TRADE_SYSTEM_ROOT), {
      codes: null,
      trades: null,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function clearAllTradeSystemInCloud(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const [db, auth, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空交易系統資料' };
    }

    await remove(ref(db, TRADE_SYSTEM_ROOT));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
