import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isValidOfficialCardSerial } from '../data/cards';
import { audioFX } from '../lib/audio';
import { isLiveSyncConfigured } from '../lib/firebaseConfig';
import type { LiveConnectionStatus } from '../lib/liveSync';
import {
  bindPlayerCardInCloud,
  isValidCardSerialFormat,
  loadPlayerIdentity,
  normalizeCardSerial,
  renderQrDataUrl,
  savePlayerIdentity,
  type PlayerIdentity,
} from '../lib/playerIdentity';
import {
  clampTradeCoins,
  confirmPendingTradeInCloud,
  createPendingTradeInCloud,
  extractTradeCodeFromScan,
  generateOneTimeTradeCodeInCloud,
  isValidTradeCodeFormat,
  lookupTradeCodeInCloud,
  rejectOrExpireTradeInCloud,
  subscribePlayerTradeInventory,
  subscribeTradeCodeEntry,
  type TradeCodeEntry,
  type TradeProp,
  type TradeRecord,
  type TradeWallet,
} from '../lib/tradeSystem';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import { QrScannerModal } from '../components/QrScannerModal';
import {
  ArrowLeftRight,
  Backpack,
  Camera,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  History,
  IdCard,
  KeyRound,
  Minus,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';

const ACTIVE_TRADE_CODE_SESSION_KEY = 'polar_active_trade_code_v1';
const SCORE_DRAFT_STORAGE_KEY = 'polar_player_score_draft_v1';

export interface TradePageProps {
  initialTradeCode?: string;
  twistUnlocked: boolean;
  serverTimeOffsetMs?: number;
  liveStatus?: LiveConnectionStatus;
}

function readDraftPlayerNameFallback(): string {
  try {
    const raw = localStorage.getItem(SCORE_DRAFT_STORAGE_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { playerName?: unknown };
    return typeof parsed.playerName === 'string' ? parsed.playerName.trim().slice(0, 32) : '';
  } catch {
    return '';
  }
}

function loadSavedActiveCode(cardSerial: string): string {
  try {
    const raw = sessionStorage.getItem(ACTIVE_TRADE_CODE_SESSION_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { code?: unknown; ownerCard?: unknown };
    if (
      typeof parsed.code === 'string' &&
      typeof parsed.ownerCard === 'string' &&
      normalizeCardSerial(parsed.ownerCard) === normalizeCardSerial(cardSerial) &&
      isValidTradeCodeFormat(parsed.code)
    ) {
      return parsed.code;
    }
    return '';
  } catch {
    return '';
  }
}

function saveActiveCode(cardSerial: string, code: string): void {
  try {
    if (!code) {
      sessionStorage.removeItem(ACTIVE_TRADE_CODE_SESSION_KEY);
    } else {
      sessionStorage.setItem(
        ACTIVE_TRADE_CODE_SESSION_KEY,
        JSON.stringify({ ownerCard: normalizeCardSerial(cardSerial), code }),
      );
    }
  } catch {
    // ignore storage errors
  }
}

function formatCountdownMMSS(remainingMs: number): string {
  const sec = Math.max(0, Math.ceil(remainingMs / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatClockHM(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 5);
}

function buildTradeUrl(code: string): string {
  const base =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  return `${base}#/trade/${encodeURIComponent(code)}`;
}

export const TradePage: React.FC<TradePageProps> = ({
  initialTradeCode,
  twistUnlocked,
  serverTimeOffsetMs = 0,
  liveStatus = 'unconfigured',
}) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const initialIdentity = useMemo(() => loadPlayerIdentity(), []);
  const fallbackName = useMemo(() => readDraftPlayerNameFallback(), []);

  const [identity, setIdentity] = useState<PlayerIdentity | null>(initialIdentity);
  const [editingIdentity, setEditingIdentity] = useState<boolean>(() => !initialIdentity);
  const [draftSerial, setDraftSerial] = useState<string>(initialIdentity?.cardSerial ?? '');
  const [draftName, setDraftName] = useState<string>(initialIdentity?.playerName ?? fallbackName);
  const [identityError, setIdentityError] = useState<string>('');
  const [identityBusy, setIdentityBusy] = useState<boolean>(false);

  const [activeMode, setActiveMode] = useState<'scan' | 'receive'>(() =>
    initialTradeCode ? 'scan' : 'receive',
  );

  const [wallet, setWallet] = useState<TradeWallet>({
    cardSerial: initialIdentity?.cardSerial ?? '',
    coins: 0,
    updatedAtMs: 0,
  });
  const [heldProps, setHeldProps] = useState<TradeProp[]>([]);
  const [myTrades, setMyTrades] = useState<TradeRecord[]>([]);
  const [inventoryError, setInventoryError] = useState<string>('');

  // Player B: One-time QR generator state
  const [generatedCodeStr, setGeneratedCodeStr] = useState<string>(() =>
    initialIdentity ? loadSavedActiveCode(initialIdentity.cardSerial) : '',
  );
  const [generatedCodeEntry, setGeneratedCodeEntry] = useState<TradeCodeEntry | null>(null);
  const [generatedQrDataUrl, setGeneratedQrDataUrl] = useState<string>('');
  const [generateBusy, setGenerateBusy] = useState<boolean>(false);
  const [receiveNotice, setReceiveNotice] = useState<{ ok: boolean; message: string } | null>(null);

  // Player A: Scan / code entry / offer builder state
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);
  const [scanCodeInput, setScanCodeInput] = useState<string>(() =>
    initialTradeCode ? extractTradeCodeFromScan(initialTradeCode) : '',
  );
  const [lookupBusy, setLookupBusy] = useState<boolean>(false);
  const [resolvedTargetCode, setResolvedTargetCode] = useState<TradeCodeEntry | null>(null);
  const [selectedPropId, setSelectedPropId] = useState<string>('');
  const [requestedCoins, setRequestedCoins] = useState<number>(1);
  const [offerBusy, setOfferBusy] = useState<boolean>(false);
  const [scanFeedback, setScanFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  // Incoming confirmation / action feedback
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [tradeAlert, setTradeAlert] = useState<{ ok: boolean; message: string } | null>(null);

  // Live ticker for countdowns & auto-expiry
  const [nowMs, setNowMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);

  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const serialInputRef = useRef<HTMLInputElement | null>(null);
  const scanCodeInputRef = useRef<HTMLInputElement | null>(null);
  const autoLookupKeyRef = useRef<string>('');
  const expiredSentRef = useRef<Set<string>>(new Set());
  const prevTradeStatusRef = useRef<Map<string, TradeRecord['status']>>(new Map());

  // Subscribe to player's wallet, held props, and personal trades
  useEffect(() => {
    if (!identity || !syncConfigured) {
      setWallet({ cardSerial: identity?.cardSerial ?? '', coins: 0, updatedAtMs: 0 });
      setHeldProps([]);
      setMyTrades([]);
      setInventoryError('');
      return;
    }

    setGeneratedCodeStr(loadSavedActiveCode(identity.cardSerial));

    return subscribePlayerTradeInventory(identity.cardSerial, {
      onWallet: (w) => {
        setInventoryError('');
        setWallet(w);
      },
      onHeldProps: (props) => {
        setInventoryError('');
        setHeldProps(props);
      },
      onMyTrades: (trades) => {
        setInventoryError('');
        setMyTrades(trades);
      },
      onError: (err) => setInventoryError(err),
    });
  }, [identity, syncConfigured]);

  // Keep selectedPropId valid when heldProps change
  useEffect(() => {
    if (heldProps.length === 0) {
      setSelectedPropId('');
      return;
    }
    if (!heldProps.some((p) => p.id === selectedPropId)) {
      setSelectedPropId(heldProps[0].id);
    }
  }, [heldProps, selectedPropId]);

  // Subscribe to Player B's active generated code
  useEffect(() => {
    if (!identity || !syncConfigured || !generatedCodeStr) {
      setGeneratedCodeEntry(null);
      return;
    }
    return subscribeTradeCodeEntry(generatedCodeStr, {
      onCode: (entry) => setGeneratedCodeEntry(entry),
    });
  }, [identity, syncConfigured, generatedCodeStr]);

  // Render QR code for Player B's active code
  useEffect(() => {
    if (!generatedCodeEntry || generatedCodeEntry.used) {
      setGeneratedQrDataUrl('');
      return;
    }
    let active = true;
    const tradeUrl = buildTradeUrl(generatedCodeEntry.code);
    renderQrDataUrl(tradeUrl, 240)
      .then((url) => {
        if (active) setGeneratedQrDataUrl(url);
      })
      .catch(() => {
        if (active) setGeneratedQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [generatedCodeEntry]);

  // Play SFX when a pending trade transitions to completed / rejected / expired
  useEffect(() => {
    const prevMap = prevTradeStatusRef.current;
    for (const t of myTrades) {
      const prev = prevMap.get(t.id);
      if (prev === 'pending' && t.status !== 'pending') {
        if (t.status === 'completed') {
          audioFX.playVictory();
          setTradeAlert({
            ok: true,
            message:
              t.toCard === identity?.cardSerial
                ? `交易成交！已獲得「${t.propName}」（付出 ${t.coinsAmount} 枚薑餅幣）。`
                : `對方已確認成交！「${t.propName}」已轉交並收到 ${t.coinsAmount} 枚薑餅幣。`,
          });
        } else {
          audioFX.playError();
          setTradeAlert({
            ok: false,
            message:
              t.status === 'expired'
                ? `交易已逾時失效（${t.propName}），雙方資產維持不變。`
                : `交易未成立：${t.failReason || '已取消或拒絕'}，雙方資產維持不變。`,
          });
        }
      }
      prevMap.set(t.id, t.status);
    }
  }, [myTrades, identity?.cardSerial]);

  const incomingPendingTrades = useMemo(
    () =>
      myTrades.filter(
        (t) =>
          identity &&
          t.toCard === identity.cardSerial &&
          t.status === 'pending' &&
          nowMs <= t.expiresAtMs,
      ),
    [myTrades, identity, nowMs],
  );

  const outgoingPendingTrades = useMemo(
    () =>
      myTrades.filter(
        (t) =>
          identity &&
          t.fromCard === identity.cardSerial &&
          t.status === 'pending' &&
          nowMs <= t.expiresAtMs,
      ),
    [myTrades, identity, nowMs],
  );

  const completedOrClosedTrades = useMemo(
    () => myTrades.filter((t) => t.status !== 'pending'),
    [myTrades],
  );

  // Ticker for countdowns and auto-expiring overdue pending trades
  const hasActiveClockItems = Boolean(
    (generatedCodeEntry && !generatedCodeEntry.used) ||
      resolvedTargetCode ||
      myTrades.some((t) => t.status === 'pending'),
  );

  useEffect(() => {
    if (!hasActiveClockItems) return;
    setNowMs(Date.now() + serverTimeOffsetRef.current);
    const id = window.setInterval(() => {
      setNowMs(Date.now() + serverTimeOffsetRef.current);
    }, 500);
    return () => window.clearInterval(id);
  }, [hasActiveClockItems]);

  // Automatically mark overdue pending trades as expired without changing assets
  useEffect(() => {
    if (!identity || !syncConfigured) return;
    for (const t of myTrades) {
      if (t.status === 'pending' && nowMs > t.expiresAtMs && !expiredSentRef.current.has(t.id)) {
        expiredSentRef.current.add(t.id);
        void rejectOrExpireTradeInCloud({
          tradeId: t.id,
          nextStatus: 'expired',
          failReason: '超過 5 分鐘未確認而自動失效',
          actorCardSerial: identity.cardSerial,
          nowMs,
        });
      }
    }
  }, [myTrades, nowMs, identity, syncConfigured]);

  const performLookupCode = useCallback(
    async (rawCodeVal: string) => {
      if (!identity) {
        audioFX.playError();
        setScanFeedback({
          ok: false,
          message: '請先完成上方「玩家身分核對」，即可載入對方交易對象。',
        });
        return;
      }

      const clean = extractTradeCodeFromScan(rawCodeVal);
      if (!clean) {
        audioFX.playError();
        setScanFeedback({ ok: false, message: '請先掃描對方 QR 或輸入 6 位數交易碼。' });
        scanCodeInputRef.current?.focus();
        return;
      }

      setLookupBusy(true);
      setScanFeedback(null);

      const res = await lookupTradeCodeInCloud({
        rawCode: clean,
        requesterCardSerial: identity.cardSerial,
        nowMs: Date.now() + serverTimeOffsetRef.current,
      });

      setLookupBusy(false);

      if (res.ok) {
        audioFX.playTick();
        setResolvedTargetCode(res.codeEntry);
        setScanCodeInput(res.codeEntry.code);
        setScanFeedback({
          ok: true,
          message: `已連線交易對象：${res.codeEntry.ownerCard}（${res.codeEntry.ownerName}），請選擇要送出的道具與金幣數。`,
        });
      } else {
        audioFX.playError();
        setResolvedTargetCode(null);
        setScanFeedback({ ok: false, message: res.error });
      }
    },
    [identity],
  );

  // Handle #/trade/:code initial parameter
  useEffect(() => {
    if (!initialTradeCode) return;
    const clean = extractTradeCodeFromScan(initialTradeCode);
    if (!clean) return;
    setActiveMode('scan');
    setScanCodeInput(clean);
    if (!identity || !syncConfigured) return;
    const key = `${identity.cardSerial}:${clean}`;
    if (autoLookupKeyRef.current === key) return;
    autoLookupKeyRef.current = key;
    void performLookupCode(clean);
  }, [initialTradeCode, identity, syncConfigured, performLookupCode]);

  const handleBindIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    audioFX.unlock();
    const normSerial = normalizeCardSerial(draftSerial);
    const cleanName = draftName.trim().slice(0, 32);

    if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
      audioFX.playError();
      setIdentityError('村民證編號格式或名冊核對不正確，請檢查實體臨時村民證右上角編號（例如 PV-03）。');
      serialInputRef.current?.focus();
      return;
    }
    if (!cleanName) {
      audioFX.playError();
      setIdentityError('請輸入你的姓名或暱稱，以便與夥伴核對交易對象。');
      return;
    }

    if (syncConfigured) {
      setIdentityBusy(true);
      const bindRes = await bindPlayerCardInCloud({
        cardSerial: normSerial,
        playerName: cleanName,
        nowMs: Date.now() + serverTimeOffsetRef.current,
      });
      setIdentityBusy(false);
      if (!bindRes.ok) {
        audioFX.playError();
        setIdentityError(bindRes.error);
        return;
      }
    }

    const nextIdentity: PlayerIdentity = {
      cardSerial: normSerial,
      playerName: cleanName,
    };
    savePlayerIdentity(nextIdentity);
    setIdentityError('');
    setIdentity(nextIdentity);
    setDraftSerial(normSerial);
    setDraftName(cleanName);
    setEditingIdentity(false);
    audioFX.playTick();
  };

  const handleGenerateOneTimeCode = async () => {
    if (!identity) return;
    audioFX.unlock();
    setGenerateBusy(true);
    setReceiveNotice(null);

    const res = await generateOneTimeTradeCodeInCloud({
      cardSerial: identity.cardSerial,
      playerName: identity.playerName,
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });

    setGenerateBusy(false);

    if (res.ok) {
      audioFX.playVictory();
      setGeneratedCodeStr(res.codeEntry.code);
      setGeneratedCodeEntry(res.codeEntry);
      saveActiveCode(identity.cardSerial, res.codeEntry.code);
      setReceiveNotice({
        ok: true,
        message: '已產生 5 分鐘一次性收款二維碼，請讓交易對象以相機掃描或輸入下方 6 位代碼。',
      });
    } else {
      audioFX.playError();
      setReceiveNotice({ ok: false, message: res.error });
    }
  };

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    audioFX.unlock();
    void performLookupCode(scanCodeInput);
  };

  const handleQrScanned = (rawValue: string) => {
    audioFX.unlock();
    setScannerOpen(false);
    const extracted = extractTradeCodeFromScan(rawValue);
    setScanCodeInput(extracted || rawValue.trim());
    void performLookupCode(rawValue);
  };

  const handleCreateTradeOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity || !resolvedTargetCode) return;
    audioFX.unlock();

    if (!selectedPropId) {
      audioFX.playError();
      setScanFeedback({ ok: false, message: '請先選擇一件你持有的秘密道具。' });
      return;
    }

    setOfferBusy(true);
    setScanFeedback(null);

    const res = await createPendingTradeInCloud({
      fromCard: identity.cardSerial,
      fromName: identity.playerName,
      rawCode: resolvedTargetCode.code,
      propId: selectedPropId,
      coinsAmount: requestedCoins,
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });

    setOfferBusy(false);

    if (res.ok) {
      audioFX.playTick();
      setResolvedTargetCode(null);
      setScanCodeInput('');
      setScanFeedback({
        ok: true,
        message: `已送出交易提案給 ${res.trade.toCard}（${res.trade.toName}）！請等待對方於手機上確認。`,
      });
    } else {
      audioFX.playError();
      setScanFeedback({ ok: false, message: res.error });
    }
  };

  const handleConfirmTrade = async (trade: TradeRecord) => {
    if (!identity) return;
    audioFX.unlock();
    setActionBusyId(`confirm:${trade.id}`);
    setTradeAlert(null);

    const res = await confirmPendingTradeInCloud({
      tradeId: trade.id,
      confirmerCardSerial: identity.cardSerial,
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });

    setActionBusyId(null);

    if (res.ok) {
      audioFX.playVictory();
      setTradeAlert({ ok: true, message: res.message });
    } else {
      audioFX.playError();
      setTradeAlert({ ok: false, message: res.message });
    }
  };

  const handleRejectOrCancelTrade = async (trade: TradeRecord, isSenderCancel: boolean) => {
    if (!identity) return;
    audioFX.unlock();
    setActionBusyId(`reject:${trade.id}`);
    setTradeAlert(null);

    const res = await rejectOrExpireTradeInCloud({
      tradeId: trade.id,
      nextStatus: 'rejected',
      failReason: isSenderCancel ? '發起方已主動取消交易' : '接收方已拒絕此交易',
      actorCardSerial: identity.cardSerial,
      nowMs: Date.now() + serverTimeOffsetRef.current,
    });

    setActionBusyId(null);

    if (res.ok) {
      audioFX.playTick();
      setTradeAlert({
        ok: false,
        message: isSenderCancel
          ? '已取消此筆交易提案，道具與金幣維持不變。'
          : '已拒絕此筆交易提案，雙方道具與金幣維持不變。',
      });
    } else {
      audioFX.playError();
      setTradeAlert({ ok: false, message: res.message });
    }
  };

  const copyText = async (text: string, label: string) => {
    audioFX.playTick();
    try {
      await navigator.clipboard.writeText(text);
      setReceiveNotice({ ok: true, message: `已複製${label}` });
    } catch {
      setReceiveNotice({ ok: false, message: `複製失敗，請長按手動複製${label}` });
    }
  };

  const cardSurfaceClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellSurfaceClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';
  const subTextClass = twistUnlocked ? 'text-[#d5c3d1]' : 'text-[#b8d1c6]';

  const generatedCodeRemainingMs = generatedCodeEntry ? generatedCodeEntry.expiresAtMs - nowMs : 0;
  const generatedCodeActive = Boolean(
    generatedCodeEntry && !generatedCodeEntry.used && generatedCodeRemainingMs > 0,
  );
  const resolvedCodeRemainingMs = resolvedTargetCode ? resolvedTargetCode.expiresAtMs - nowMs : 0;

  return (
    <main className="relative z-10 max-w-lg mx-auto px-4 pt-5 pb-10 space-y-4">
      {/* Hero Header */}
      <header className={`rounded-2xl ${cardSurfaceClass} pv-hero-plaque p-4 sm:p-5 text-center space-y-2.5`}>
        <div
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-extrabold tracking-wider ${
            twistUnlocked
              ? 'bg-crimson-900/75 border-rose-400/50 text-rose-100'
              : 'bg-pine-900/80 border-gold-400/45 text-gold-200'
          }`}
        >
          <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>秘密道具與薑餅幣・雙向確認交易台</span>
        </div>

        <h1 className="font-serif text-2xl font-extrabold text-gold-200 tracking-wide">
          💱 秘密交涉與交易
        </h1>

        <ChristmasGarlandDivider twistUnlocked={twistUnlocked} />

        <p className={`text-xs leading-relaxed ${subTextClass}`}>
          面對面掃描夥伴的一次性二維碼，提出隨身道具與薑餅幣交換條件；經對方親自確認後，雙方資產將即時安全過戶。
        </p>

        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5 text-[11px] font-bold">
          <span
            className={`px-2.5 py-1 rounded-full border ${
              !syncConfigured
                ? 'bg-black/35 border-white/20 text-[#b4cec2]'
                : liveStatus === 'connected'
                ? 'bg-emerald-950/80 border-emerald-400/50 text-emerald-200'
                : 'bg-amber-950/75 border-amber-400/45 text-amber-200'
            }`}
          >
            {!syncConfigured
              ? '離線模式'
              : liveStatus === 'connected'
              ? '☁️ 雲端即時交易已連線'
              : '☁️ 連線中'}
          </span>
          {identity && (
            <span className={`px-2.5 py-1 rounded-full ${wellSurfaceClass} text-gold-200 font-mono tabular-nums`}>
              🪙 {wallet.coins} 枚 · 🎒 {heldProps.length} 件道具
            </span>
          )}
        </div>
      </header>

      {/* Player Identity Binding */}
      <section aria-labelledby="trade-identity-heading" className={`rounded-2xl ${cardSurfaceClass} p-4 space-y-3`}>
        <div className="flex items-center justify-between gap-2">
          <h2
            id="trade-identity-heading"
            className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5"
          >
            <IdCard className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span>交易玩家身分</span>
          </h2>
          {identity && !editingIdentity && (
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setDraftSerial(identity.cardSerial);
                setDraftName(identity.playerName);
                setIdentityError('');
                setEditingIdentity(true);
              }}
              className="min-h-[44px] px-3 py-1.5 rounded-xl pv-btn-ghost text-xs font-extrabold text-gold-200 shrink-0"
            >
              更改身分
            </button>
          )}
        </div>

        {identity && !editingIdentity ? (
          <div className={`rounded-xl ${wellSurfaceClass} px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs`}>
            <div className="min-w-0 flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-lg bg-gold-400/20 border border-gold-400/50 font-mono font-extrabold text-gold-200 shrink-0">
                {identity.cardSerial}
              </span>
              <span className="font-extrabold text-[#f5f3ea] truncate">{identity.playerName}</span>
            </div>
            <span className="text-[11px] font-bold text-emerald-300 shrink-0 whitespace-nowrap">
              ✓ 已綁定裝置
            </span>
          </div>
        ) : (
          <form onSubmit={(e) => void handleBindIdentity(e)} className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="trade-card-serial" className="block text-xs font-extrabold text-gold-200">
                村民證編號 <span aria-hidden="true" className="text-rose-300">*</span>
              </label>
              <input
                ref={serialInputRef}
                id="trade-card-serial"
                name="cardSerial"
                type="text"
                required
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                enterKeyHint="next"
                aria-invalid={identityError ? 'true' : undefined}
                aria-describedby="trade-card-help"
                value={draftSerial}
                onChange={(e) => {
                  setDraftSerial(e.target.value);
                  if (identityError) setIdentityError('');
                }}
                placeholder="例如 PV-03"
                className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl ${wellSurfaceClass} border font-mono text-base sm:text-sm font-bold text-[#f5f3ea] placeholder:font-sans placeholder:font-normal placeholder:text-[#7c9b8d] focus:outline-none focus:border-gold-300`}
              />
              <span id="trade-card-help" className={`block text-[11px] ${subTextClass}`}>
                請輸入你手上臨時村民證右上角之編號（與線索簿共用同一組綁定）。
              </span>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="trade-player-name" className="block text-xs font-extrabold text-gold-200">
                玩家姓名／暱稱 <span aria-hidden="true" className="text-rose-300">*</span>
              </label>
              <input
                id="trade-player-name"
                name="playerName"
                type="text"
                required
                autoComplete="name"
                enterKeyHint="done"
                maxLength={32}
                value={draftName}
                onChange={(e) => {
                  setDraftName(e.target.value);
                  if (identityError) setIdentityError('');
                }}
                placeholder="輸入你的名字或稱呼"
                className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl ${wellSurfaceClass} border text-base sm:text-sm font-bold text-[#f5f3ea] placeholder:font-normal placeholder:text-[#7c9b8d] focus:outline-none focus:border-gold-300`}
              />
            </div>

            {identityError && (
              <div
                role="alert"
                className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 text-xs font-bold text-rose-100 leading-relaxed"
              >
                {identityError}
              </div>
            )}

            <div className="flex gap-2">
              {identity && (
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setIdentityError('');
                    setEditingIdentity(false);
                  }}
                  className="min-h-[48px] px-4 py-2.5 rounded-xl pv-btn-ghost text-xs font-extrabold shrink-0"
                >
                  取消
                </button>
              )}
              <button
                type="submit"
                disabled={identityBusy}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl pv-btn-brass text-sm font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <IdCard className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{identityBusy ? '綁定驗證中…' : '確認綁定交易身份'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {inventoryError && (
        <div
          role="alert"
          className="rounded-xl bg-amber-950/80 border border-amber-400/50 px-3.5 py-2.5 text-xs font-bold text-amber-100 leading-relaxed"
        >
          ⚠️ {inventoryError}
        </div>
      )}

      {tradeAlert && (
        <div
          role={tradeAlert.ok ? 'status' : 'alert'}
          className={`rounded-2xl px-4 py-3 text-xs font-bold leading-relaxed border pv-pop-in ${
            tradeAlert.ok
              ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-100'
              : 'bg-crimson-900/85 border-rose-400/55 text-rose-100'
          }`}
        >
          {tradeAlert.message}
        </div>
      )}

      {/* Player B: Live Incoming Confirmation Requests */}
      {identity && incomingPendingTrades.length > 0 && (
        <section
          aria-labelledby="incoming-trade-heading"
          className={`rounded-2xl ${cardSurfaceClass} border-2 border-gold-300/80 p-4 space-y-3 shadow-xl pv-pop-in`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="incoming-trade-heading"
              className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
              <span>📩 收到待確認交易提案 ({incomingPendingTrades.length})</span>
            </h2>
          </div>

          <div className="space-y-3">
            {incomingPendingTrades.map((trade) => {
              const remMs = Math.max(0, trade.expiresAtMs - nowMs);
              const insufficient = wallet.coins < trade.coinsAmount;
              const isBusy =
                actionBusyId === `confirm:${trade.id}` || actionBusyId === `reject:${trade.id}`;

              return (
                <div
                  key={trade.id}
                  className={`rounded-2xl ${wellSurfaceClass} border border-gold-400/55 p-3.5 space-y-3`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="font-extrabold text-[#f5f3ea]">
                      發起方：
                      <span className="font-mono text-gold-200 ml-1">{trade.fromCard}</span>
                      <span className="ml-1">（{trade.fromName}）</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-amber-950/85 border border-amber-400/50 font-mono tabular-nums text-[11px] font-extrabold text-amber-200 shrink-0">
                      ⏳ {formatCountdownMMSS(remMs)}
                    </span>
                  </div>

                  {/* Private Offer Summary for Player B */}
                  <div className="rounded-xl bg-black/45 border border-gold-400/40 p-3 space-y-1.5 text-xs">
                    <div className="font-extrabold text-gold-200">
                      你將付出：{trade.coinsAmount} 枚金幣；你將收到：{trade.propName}
                    </div>
                    <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/10">
                      <span className={subTextClass}>你目前金幣餘額：</span>
                      <span
                        className={`font-mono tabular-nums font-extrabold ${
                          insufficient ? 'text-rose-300' : 'text-emerald-300'
                        }`}
                      >
                        {wallet.coins} 枚
                      </span>
                    </div>
                  </div>

                  {insufficient && (
                    <div className="rounded-xl bg-crimson-900/75 border border-rose-400/50 px-3 py-2 text-[11px] font-bold text-rose-100">
                      ⚠️ 你的金幣餘額不足 {trade.coinsAmount} 枚，若按下確認系統將自動拒絕並保持雙方資產不變。
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRejectOrCancelTrade(trade, false)}
                      className="min-h-[48px] px-3 py-2 rounded-xl pv-btn-ghost border-rose-400/50 text-rose-200 text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{actionBusyId === `reject:${trade.id}` ? '處理中…' : '拒絕交易'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleConfirmTrade(trade)}
                      className="min-h-[48px] px-3 py-2 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {actionBusyId === `confirm:${trade.id}` ? '過戶中…' : '確認成交'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Player A: Outgoing Pending Offers */}
      {identity && outgoingPendingTrades.length > 0 && (
        <section
          aria-labelledby="outgoing-trade-heading"
          className={`rounded-2xl ${cardSurfaceClass} border border-sky-400/50 p-4 space-y-2.5`}
        >
          <h2
            id="outgoing-trade-heading"
            className="font-serif text-sm font-extrabold text-sky-200 flex items-center gap-1.5"
          >
            <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>⏳ 等待對方確認之交易 ({outgoingPendingTrades.length})</span>
          </h2>
          {outgoingPendingTrades.map((trade) => {
            const remMs = Math.max(0, trade.expiresAtMs - nowMs);
            return (
              <div
                key={trade.id}
                className={`rounded-xl ${wellSurfaceClass} border border-sky-400/35 p-3 space-y-2 text-xs`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[#f5f3ea]">
                    對象：<span className="font-mono text-gold-200">{trade.toCard}</span>（{trade.toName}）
                  </span>
                  <span className="font-mono tabular-nums text-[11px] font-bold text-amber-200">
                    {formatCountdownMMSS(remMs)}
                  </span>
                </div>
                <div className={subTextClass}>
                  送出道具：<span className="font-bold text-gold-100">{trade.propName}</span> · 索取：
                  <span className="font-mono font-bold text-gold-200">{trade.coinsAmount} 枚金幣</span>
                </div>
                <button
                  type="button"
                  disabled={actionBusyId === `reject:${trade.id}`}
                  onClick={() => void handleRejectOrCancelTrade(trade, true)}
                  className="w-full min-h-[44px] px-3 py-1.5 rounded-xl pv-btn-ghost border-rose-400/45 text-rose-200 text-xs font-extrabold disabled:opacity-50"
                >
                  {actionBusyId === `reject:${trade.id}` ? '取消中…' : '撤回此交易提案'}
                </button>
              </div>
            );
          })}
        </section>
      )}

      {/* Personal Inventory (Private Wallet + Held Props) */}
      {identity && (
        <section aria-labelledby="my-inventory-heading" className={`rounded-2xl ${cardSurfaceClass} p-4 space-y-3`}>
          <h2
            id="my-inventory-heading"
            className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5"
          >
            <Backpack className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span>我的隨身資產（僅自己可見）</span>
          </h2>

          <div className={`rounded-xl ${wellSurfaceClass} p-3 flex items-center justify-between gap-3`}>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-gold-400/15 border border-gold-400/40 flex items-center justify-center text-gold-300 shrink-0">
                <Coins className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-gold-100">可用薑餅幣餘額</div>
                <div className={`text-[11px] truncate ${subTextClass}`}>僅透過核可交易或總控入帳變動</div>
              </div>
            </div>
            <div className="font-mono tabular-nums text-xl font-extrabold text-gold-200 shrink-0">
              {wallet.coins} <span className="text-xs font-sans">枚</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-extrabold text-gold-200">
              持有秘密道具（{heldProps.length} 件）
            </div>
            {heldProps.length === 0 ? (
              <div className={`rounded-xl ${wellSurfaceClass} p-3 text-center text-[11px] ${subTextClass}`}>
                你目前尚未持有可交易的秘密道具。
              </div>
            ) : (
              <ul className="space-y-1.5">
                {heldProps.map((p) => (
                  <li
                    key={p.id}
                    className={`rounded-xl ${wellSurfaceClass} border border-gold-500/30 px-3 py-2.5 space-y-0.5`}
                  >
                    <div className="text-xs font-extrabold text-gold-100">{p.name}</div>
                    {p.description && (
                      <div className={`text-[11px] leading-relaxed ${subTextClass}`}>{p.description}</div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* Action Mode Tabs: Receive (Generate QR) vs Scan (Propose Trade) */}
      {identity && (
        <section aria-labelledby="trade-action-heading" className={`rounded-2xl ${cardSurfaceClass} p-4 space-y-3.5`}>
          <h2 id="trade-action-heading" className="sr-only">
            發起或接收交易操作
          </h2>

          <div
            className={`grid grid-cols-2 gap-1.5 p-1 rounded-xl ${wellSurfaceClass}`}
            role="tablist"
            aria-label="交易角色切換"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'receive'}
              onClick={() => {
                audioFX.playTick();
                setActiveMode('receive');
              }}
              className={`min-h-[46px] px-2 py-2 rounded-lg text-xs font-extrabold border whitespace-nowrap transition-colors ${
                activeMode === 'receive'
                  ? 'pv-btn-brass'
                  : `bg-transparent border-transparent ${subTextClass} hover:text-white`
              }`}
            >
              📱 我要收道具（產生 QR）
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'scan'}
              onClick={() => {
                audioFX.playTick();
                setActiveMode('scan');
              }}
              className={`min-h-[46px] px-2 py-2 rounded-lg text-xs font-extrabold border whitespace-nowrap transition-colors ${
                activeMode === 'scan'
                  ? 'pv-btn-brass'
                  : `bg-transparent border-transparent ${subTextClass} hover:text-white`
              }`}
            >
              📷 我要出道具（掃碼提案）
            </button>
          </div>

          {/* TAB B: Player B — Generate 5-min one-time QR */}
          {activeMode === 'receive' && (
            <div className="space-y-3">
              <p className={`text-xs leading-relaxed ${subTextClass}`}>
                產生專屬的 5 分鐘一次性交易二維碼，讓對方掃碼提出道具與金幣交易；最後由你決定是否確認成交。
              </p>

              <button
                type="button"
                disabled={generateBusy || !syncConfigured}
                onClick={() => void handleGenerateOneTimeCode()}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl pv-btn-brass text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {generatedCodeActive ? (
                  <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {generateBusy
                    ? '產生一次性交易碼中…'
                    : generatedCodeActive
                    ? '🔄 重新產生新的一次性交易 QR'
                    : '✨ 產生 5 分鐘一次性交易 QR'}
                </span>
              </button>

              {receiveNotice && (
                <div
                  role={receiveNotice.ok ? 'status' : 'alert'}
                  className={`rounded-xl px-3 py-2 text-xs font-bold border ${
                    receiveNotice.ok
                      ? 'bg-emerald-950/85 border-emerald-400/55 text-emerald-100'
                      : 'bg-crimson-900/80 border-rose-400/55 text-rose-100'
                  }`}
                >
                  {receiveNotice.message}
                </div>
              )}

              {generatedCodeEntry && (
                <div className={`rounded-2xl ${wellSurfaceClass} border border-gold-400/45 p-4 space-y-3 text-center`}>
                  {generatedCodeEntry.used ? (
                    <div className="py-3 space-y-1">
                      <div className="text-sm font-extrabold text-emerald-300">✅ 此一次性交易碼已完成使用</div>
                      <div className={`text-xs ${subTextClass}`}>如要進行下一次交易，請點擊上方按鈕重新產生。</div>
                    </div>
                  ) : generatedCodeRemainingMs <= 0 ? (
                    <div className="py-3 space-y-1">
                      <div className="text-sm font-extrabold text-amber-300">⌛ 此一次性交易碼已超過 5 分鐘失效</div>
                      <div className={`text-xs ${subTextClass}`}>請點擊上方按鈕重新產生一組新的 5 分鐘交易 QR。</div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-emerald-300">🟢 有效等待掃碼中</span>
                        <span className="px-2.5 py-0.5 rounded-full bg-black/45 border border-amber-400/45 font-mono tabular-nums font-extrabold text-amber-200">
                          有效剩餘 {formatCountdownMMSS(generatedCodeRemainingMs)}
                        </span>
                      </div>

                      {generatedQrDataUrl && (
                        <div className="mx-auto w-[220px] h-[220px] rounded-2xl bg-[#fff9eb] p-2 border-2 border-gold-400/75 flex items-center justify-center shadow-md">
                          <img
                            src={generatedQrDataUrl}
                            alt={`交易對象 ${identity.cardSerial} 的 5 分鐘一次性交易二維碼`}
                            className="w-full h-full object-contain rounded-lg"
                          />
                        </div>
                      )}

                      <div className="space-y-1">
                        <div className={`text-[11px] ${subTextClass}`}>6 位快速交易短碼</div>
                        <div className="font-mono text-2xl font-extrabold text-gold-200 tracking-[0.22em]">
                          {generatedCodeEntry.code}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void copyText(generatedCodeEntry.code, '交易短碼')}
                          className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center justify-center gap-1.5"
                        >
                          <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>複製短碼</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(buildTradeUrl(generatedCodeEntry.code), '交易連結')
                          }
                          className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center justify-center gap-1.5"
                        >
                          <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>複製連結</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB A: Player A — Scan QR or enter code, pick prop & coins */}
          {activeMode === 'scan' && (
            <div className="space-y-3.5">
              <button
                type="button"
                disabled={!syncConfigured}
                onClick={() => {
                  audioFX.unlock();
                  audioFX.playTick();
                  setScannerOpen(true);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl pv-btn-brass text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>📷 掃描對方交易 QR Code</span>
              </button>

              <form onSubmit={handleLookupSubmit} className="space-y-2">
                <label htmlFor="trade-scan-code-input" className="block text-xs font-extrabold text-gold-200">
                  <span className="inline-flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>或手動輸入 6 位交易短碼／貼上連結</span>
                  </span>
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={scanCodeInputRef}
                    id="trade-scan-code-input"
                    name="tradeCode"
                    type="text"
                    autoCorrect="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    enterKeyHint="search"
                    value={scanCodeInput}
                    onChange={(e) => {
                      setScanCodeInput(e.target.value);
                      if (scanFeedback) setScanFeedback(null);
                    }}
                    placeholder="輸入 6 位交易碼或貼上掃碼網址"
                    className={`flex-1 min-w-0 min-h-[48px] px-3.5 py-2.5 rounded-xl ${wellSurfaceClass} border border-gold-500/40 font-mono text-base sm:text-sm font-bold text-[#f5f3ea] placeholder:font-sans placeholder:font-normal placeholder:text-[#7c9b8d] focus:outline-none focus:border-gold-300`}
                  />
                  {scanCodeInput.length > 0 && (
                    <button
                      type="button"
                      aria-label="清除交易碼"
                      onClick={() => {
                        audioFX.playTick();
                        setScanCodeInput('');
                        setResolvedTargetCode(null);
                      }}
                      className="w-12 h-12 shrink-0 rounded-xl pv-btn-ghost flex items-center justify-center text-[#dceae3]"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={lookupBusy || !syncConfigured}
                    className="min-h-[48px] px-3.5 py-2 rounded-xl pv-btn-ghost border-gold-400/50 text-xs font-extrabold text-gold-200 shrink-0 disabled:opacity-50"
                  >
                    {lookupBusy ? '查詢中…' : '驗證交易碼'}
                  </button>
                </div>
              </form>

              {scanFeedback && (
                <div
                  role={scanFeedback.ok ? 'status' : 'alert'}
                  className={`rounded-xl px-3.5 py-2.5 text-xs font-bold leading-relaxed border pv-pop-in ${
                    scanFeedback.ok
                      ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-100'
                      : 'bg-crimson-900/80 border-rose-400/55 text-rose-100'
                  }`}
                >
                  {scanFeedback.message}
                </div>
              )}

              {/* Offer Builder once target trade code is verified */}
              {resolvedTargetCode && (
                <form
                  onSubmit={(e) => void handleCreateTradeOffer(e)}
                  className={`rounded-2xl ${wellSurfaceClass} border border-gold-400/50 p-3.5 space-y-3.5 pv-pop-in`}
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10 text-xs">
                    <div className="font-extrabold text-gold-200">
                      對象：<span className="font-mono">{resolvedTargetCode.ownerCard}</span>（{resolvedTargetCode.ownerName}）
                    </div>
                    <span className="font-mono tabular-nums text-[11px] font-bold text-amber-200">
                      {resolvedCodeRemainingMs > 0
                        ? `剩 ${formatCountdownMMSS(resolvedCodeRemainingMs)}`
                        : '已逾時'}
                    </span>
                  </div>

                  {resolvedCodeRemainingMs <= 0 && (
                    <div
                      role="alert"
                      className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 text-xs font-bold text-rose-100"
                    >
                      ⚠️ 此交易碼已超過 5 分鐘有效期限，請請對方重新產生一次性交易 QR。
                    </div>
                  )}

                  {/* Select Held Prop */}
                  <fieldset className="space-y-2">
                    <legend className="text-xs font-extrabold text-gold-200">
                      ① 選擇你要交付的秘密道具 *
                    </legend>
                    {heldProps.length === 0 ? (
                      <div className="rounded-xl bg-black/35 border border-rose-400/40 p-3 text-xs font-bold text-rose-200">
                        你目前背包內沒有任何秘密道具，無法發起交易提案。
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {heldProps.map((p) => {
                          const checked = selectedPropId === p.id;
                          return (
                            <label
                              key={p.id}
                              className={`flex items-start gap-2.5 min-h-[48px] p-3 rounded-xl border cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-gold-400/15 border-gold-300/75 text-gold-100'
                                  : 'bg-black/30 border-white/15 text-[#dceae3]'
                              }`}
                            >
                              <input
                                type="radio"
                                name="tradePropId"
                                value={p.id}
                                checked={checked}
                                onChange={() => {
                                  audioFX.playTick();
                                  setSelectedPropId(p.id);
                                }}
                                className="mt-0.5 accent-[#dfb860] w-4 h-4 shrink-0"
                              />
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="text-xs font-extrabold">{p.name}</div>
                                {p.description && (
                                  <div className={`text-[11px] leading-snug ${subTextClass}`}>
                                    {p.description}
                                  </div>
                                )}
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </fieldset>

                  {/* Requested Coin Amount */}
                  <div className="space-y-1.5">
                    <label htmlFor="trade-coins-amount" className="block text-xs font-extrabold text-gold-200">
                      ② 向對方索取之薑餅幣數量（枚）
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="減少 1 枚金幣"
                        disabled={requestedCoins <= 0}
                        onClick={() => {
                          audioFX.playTick();
                          setRequestedCoins((c) => Math.max(0, c - 1));
                        }}
                        className="w-12 h-12 rounded-xl pv-btn-ghost flex items-center justify-center disabled:opacity-40"
                      >
                        <Minus className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <input
                        id="trade-coins-amount"
                        name="coinsAmount"
                        type="text"
                        inputMode="numeric"
                        value={String(requestedCoins)}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^\d]/g, '');
                          setRequestedCoins(cleaned ? clampTradeCoins(Number(cleaned), 999) : 0);
                        }}
                        className="flex-1 min-w-0 min-h-[48px] px-3 py-2 rounded-xl bg-black/45 border border-gold-500/45 text-center font-mono tabular-nums text-lg font-extrabold text-gold-200 focus:outline-none focus:border-gold-300"
                      />
                      <button
                        type="button"
                        aria-label="增加 1 枚金幣"
                        onClick={() => {
                          audioFX.playTick();
                          setRequestedCoins((c) => clampTradeCoins(c + 1, 999));
                        }}
                        className="w-12 h-12 rounded-xl pv-btn-ghost flex items-center justify-center"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {heldProps.length > 0 && selectedPropId && (
                    <div className="rounded-xl bg-black/35 border border-gold-400/35 px-3 py-2 text-[11px] font-bold text-gold-100">
                      提案預覽：你將交出「
                      {heldProps.find((p) => p.id === selectedPropId)?.name ?? '已選道具'}
                      」，向 {resolvedTargetCode.ownerCard} 索取{' '}
                      <span className="font-mono text-gold-200">{requestedCoins}</span> 枚薑餅幣。
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={
                      offerBusy ||
                      heldProps.length === 0 ||
                      !selectedPropId ||
                      resolvedCodeRemainingMs <= 0
                    }
                    className="w-full min-h-[50px] px-4 py-2.5 rounded-xl pv-btn-brass text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{offerBusy ? '送出交易提案中…' : '送出雙向確認交易提案'}</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </section>
      )}

      {/* Recent Trade History */}
      {identity && (
        <section aria-labelledby="trade-history-heading" className={`rounded-2xl ${cardSurfaceClass} p-4 space-y-3`}>
          <div className="flex items-center justify-between gap-2">
            <h2
              id="trade-history-heading"
              className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5"
            >
              <History className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
              <span>我的交易紀錄</span>
            </h2>
            <span className={`px-2.5 py-0.5 rounded-full ${wellSurfaceClass} font-mono tabular-nums text-[11px] font-extrabold text-gold-200`}>
              {completedOrClosedTrades.length} 筆
            </span>
          </div>

          {completedOrClosedTrades.length === 0 ? (
            <div className={`rounded-xl ${wellSurfaceClass} p-4 text-center text-xs ${subTextClass}`}>
              尚無已成交或已結束的交易紀錄。
            </div>
          ) : (
            <ul className="space-y-2">
              {completedOrClosedTrades.map((t) => {
                const isReceiver = t.toCard === identity.cardSerial;
                const statusBadge =
                  t.status === 'completed'
                    ? { label: '✅ 已成交', cls: 'bg-emerald-950/85 border-emerald-400/50 text-emerald-200' }
                    : t.status === 'expired'
                    ? { label: '⌛ 已逾時', cls: 'bg-amber-950/85 border-amber-400/50 text-amber-200' }
                    : { label: '✕ 已拒絕', cls: 'bg-crimson-900/80 border-rose-400/50 text-rose-200' };

                return (
                  <li
                    key={t.id}
                    className={`rounded-xl ${wellSurfaceClass} border border-white/10 p-3 space-y-1 text-xs`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-extrabold ${statusBadge.cls}`}>
                        {statusBadge.label}
                      </span>
                      <span className="font-mono tabular-nums text-[10.5px] text-[#9bb8ab]">
                        {formatClockHM(t.completedAtMs ?? t.createdAtMs)}
                      </span>
                    </div>
                    <div className="font-extrabold text-[#f5f3ea]">
                      {isReceiver ? `從 ${t.fromCard}（${t.fromName}）收到` : `交給 ${t.toCard}（${t.toName}）`}
                      ：「{t.propName}」
                    </div>
                    <div className={`text-[11px] ${subTextClass}`}>
                      金幣變動：{t.status === 'completed' ? (isReceiver ? `−${t.coinsAmount}` : `+${t.coinsAmount}`) : `${t.coinsAmount}`} 枚
                      {t.failReason ? ` · ${t.failReason}` : ''}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <QrScannerModal
        open={scannerOpen}
        title="📷 掃描對方交易 QR Code"
        subtitle="將鏡頭對準夥伴手機上顯示的 5 分鐘一次性交易二維碼；或直接在下方輸入 6 位短碼。"
        manualPlaceholder="貼上 #/trade/... 連結或輸入 6 位短碼…"
        onClose={() => setScannerOpen(false)}
        onResult={handleQrScanned}
      />
    </main>
  );
};
