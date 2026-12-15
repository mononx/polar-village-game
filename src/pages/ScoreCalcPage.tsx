import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { calculatePlayerScore, type TeamFaction } from '../lib/scoring';
import { isLiveSyncConfigured } from '../lib/firebaseConfig';
import {
  getOrCreatePlayerScoreId,
  submitPlayerScoreToCloud,
  type CloudPlayerScore,
  type LiveConnectionStatus,
} from '../lib/liveSync';
import {
  bindPlayerCardInCloud,
  isValidCardSerialFormat,
  loadPlayerIdentity,
  normalizeCardSerial,
  savePlayerIdentity,
  type PlayerIdentity,
} from '../lib/playerIdentity';
import { isValidOfficialCardSerial } from '../data/cards';
import {
  computePlayerLedgerPoints,
  DEFAULT_LEDGER_CONFIG,
  formatLedgerPointsLabel,
  getStationLabel,
  subscribePlayerLedgerView,
  type GmLedgerEvent,
  type LedgerConfig,
} from '../lib/gmEventLedger';
import { BookOpen, QrCode, Lock, Check, Minus, Plus, Cloud, Upload, Link2, ShieldCheck } from 'lucide-react';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';

const SCORE_DRAFT_STORAGE_KEY = 'polar_player_score_draft_v1';

interface ScoreCalcPageProps {
  twistUnlocked: boolean;
  onNavigate?: (hash: string) => void;
  liveStatus?: LiveConnectionStatus;
  serverTimeOffsetMs?: number;
}

interface StoredScoreDraft {
  playerName: string;
  playerGroup: string;
  faction: TeamFaction;
  teamWon: boolean;
  boardedSled: boolean;
  honorStickers: number;
  remainingCoins: number;
  lostLoreFragments: number;
  premiumGifts: number;
  coalCards: number;
}

const DEFAULT_DRAFT: StoredScoreDraft = {
  playerName: '',
  playerGroup: '',
  faction: 'red',
  teamWon: true,
  boardedSled: false,
  honorStickers: 0,
  remainingCoins: 0,
  lostLoreFragments: 0,
  premiumGifts: 0,
  coalCards: 0,
};

function clampNonNeg(v: unknown, max: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(max, Math.floor(n)));
}

function loadScoreDraft(): StoredScoreDraft {
  try {
    const raw = localStorage.getItem(SCORE_DRAFT_STORAGE_KEY);
    if (!raw) return DEFAULT_DRAFT;
    const parsed = JSON.parse(raw) as Partial<StoredScoreDraft>;
    const faction: TeamFaction = parsed.faction === 'blue' ? 'blue' : 'red';
    return {
      playerName: typeof parsed.playerName === 'string' ? parsed.playerName.slice(0, 32) : '',
      playerGroup: typeof parsed.playerGroup === 'string' ? parsed.playerGroup.slice(0, 24) : '',
      faction,
      teamWon: typeof parsed.teamWon === 'boolean' ? parsed.teamWon : true,
      boardedSled: faction === 'red' ? Boolean(parsed.boardedSled) : false,
      honorStickers: clampNonNeg(parsed.honorStickers, 999),
      remainingCoins: clampNonNeg(parsed.remainingCoins, 999),
      lostLoreFragments: clampNonNeg(parsed.lostLoreFragments, 99),
      premiumGifts: clampNonNeg(parsed.premiumGifts, 999),
      coalCards: clampNonNeg(parsed.coalCards, 99),
    };
  } catch {
    return DEFAULT_DRAFT;
  }
}

interface StepperProps {
  label: string;
  hint?: React.ReactNode;
  value: number;
  onChange: (v: number) => void;
}

const Stepper: React.FC<StepperProps> = ({ label, hint, value, onChange }) => (
  <div className="flex items-center justify-between gap-2.5 py-3 border-b border-white/[0.08] last:border-0">
    <div className="min-w-0">
      <div className="text-[13px] font-extrabold text-[#f5f3ea] leading-snug">{label}</div>
      {hint && <div className="text-[11px] text-[#cbb8c6] mt-0.5 leading-snug">{hint}</div>}
    </div>
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        aria-label={`減少 ${label}`}
        onClick={() => onChange(Math.max(0, value - 1))}
        disabled={value === 0}
        className="w-11 h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] disabled:opacity-35 border border-white/15 text-white flex items-center justify-center active:scale-95 transition-transform"
      >
        <Minus className="w-4 h-4" strokeWidth={2.5} />
      </button>
      <span className="w-9 text-center font-mono tabular-nums text-base font-extrabold text-gold-200">
        {value}
      </span>
      <button
        type="button"
        aria-label={`增加 ${label}`}
        onClick={() => onChange(value + 1)}
        className="w-11 h-11 rounded-xl bg-gold-400/20 hover:bg-gold-400/30 border border-gold-400/40 text-gold-200 flex items-center justify-center active:scale-95 transition-transform"
      >
        <Plus className="w-4 h-4" strokeWidth={2.5} />
      </button>
    </div>
  </div>
);

export const ScoreCalcPage: React.FC<ScoreCalcPageProps> = ({
  twistUnlocked,
  onNavigate,
  liveStatus = 'unconfigured',
  serverTimeOffsetMs = 0,
}) => {
  const initialDraft = useMemo(() => loadScoreDraft(), []);
  const initialIdentity = useMemo(() => loadPlayerIdentity(), []);
  const playerId = useMemo(() => getOrCreatePlayerScoreId(), []);
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);

  const [playerName, setPlayerName] = useState<string>(
    () => initialDraft.playerName || initialIdentity?.playerName || '',
  );
  const [playerGroup, setPlayerGroup] = useState<string>(
    () => initialDraft.playerGroup || initialIdentity?.cardSerial || '',
  );
  const [nameBlurred, setNameBlurred] = useState(false);

  const [boundIdentity, setBoundIdentity] = useState<PlayerIdentity | null>(initialIdentity);
  const [cardSerialInput, setCardSerialInput] = useState<string>(
    () => initialIdentity?.cardSerial ?? '',
  );
  const [bindBusy, setBindBusy] = useState(false);
  const [bindError, setBindError] = useState('');
  const [scoreVerifiedLocked, setScoreVerifiedLocked] = useState(false);

  const [ledgerConfig, setLedgerConfig] = useState<LedgerConfig>(DEFAULT_LEDGER_CONFIG);
  const [ledgerEvents, setLedgerEvents] = useState<GmLedgerEvent[]>([]);
  const [ledgerError, setLedgerError] = useState('');

  const [faction, setFaction] = useState<TeamFaction>(initialDraft.faction);
  const [teamWon, setTeamWon] = useState<boolean>(initialDraft.teamWon);
  const [honorStickers, setHonorStickers] = useState<number>(initialDraft.honorStickers);
  const [remainingCoins, setRemainingCoins] = useState<number>(initialDraft.remainingCoins);
  const [lostLoreFragments, setLostLoreFragments] = useState<number>(initialDraft.lostLoreFragments);
  const [premiumGifts, setPremiumGifts] = useState<number>(initialDraft.premiumGifts);
  const [coalCards, setCoalCards] = useState<number>(initialDraft.coalCards);
  const [boardedSled, setBoardedSled] = useState<boolean>(initialDraft.boardedSled);
  const [showBreakdown, setShowBreakdown] = useState(false);

  const [syncBusy, setSyncBusy] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [lastSyncedAtMs, setLastSyncedAtMs] = useState<number | null>(null);
  const [lastSyncedSig, setLastSyncedSig] = useState<string>('');

  const isMountedRef = useRef(true);
  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const syncSharedIdentity = () => {
      const latest = loadPlayerIdentity();
      setBoundIdentity(latest);
      if (latest) {
        setCardSerialInput((prev) => prev || latest.cardSerial);
        setPlayerName((prev) => (prev.trim() ? prev : latest.playerName));
        setPlayerGroup((prev) => (prev.trim() ? prev : latest.cardSerial));
      }
    };
    syncSharedIdentity();
    window.addEventListener('focus', syncSharedIdentity);
    return () => window.removeEventListener('focus', syncSharedIdentity);
  }, []);

  useEffect(() => {
    if (!syncConfigured || !twistUnlocked || !boundIdentity?.cardSerial) {
      setLedgerEvents([]);
      return;
    }
    const unsubscribe = subscribePlayerLedgerView(boundIdentity.cardSerial, {
      onConfig: (cfg) => {
        if (!isMountedRef.current) return;
        setLedgerConfig(cfg);
      },
      onEvents: (events) => {
        if (!isMountedRef.current) return;
        setLedgerEvents(events);
        setLedgerError('');
      },
      onError: (err) => {
        if (!isMountedRef.current) return;
        setLedgerError(err);
      },
    });
    return unsubscribe;
  }, [syncConfigured, twistUnlocked, boundIdentity?.cardSerial]);

  const officialLedgerPoints = useMemo(
    () => computePlayerLedgerPoints(ledgerEvents),
    [ledgerEvents],
  );

  useEffect(() => {
    try {
      const payload: StoredScoreDraft = {
        playerName,
        playerGroup,
        faction,
        teamWon,
        boardedSled: faction === 'red' ? boardedSled : false,
        honorStickers,
        remainingCoins,
        lostLoreFragments,
        premiumGifts,
        coalCards,
      };
      localStorage.setItem(SCORE_DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [
    playerName,
    playerGroup,
    faction,
    teamWon,
    boardedSled,
    honorStickers,
    remainingCoins,
    lostLoreFragments,
    premiumGifts,
    coalCards,
  ]);

  const currentPayload = useMemo<CloudPlayerScore>(
    () => ({
      playerId,
      playerName: playerName.trim(),
      playerGroup: playerGroup.trim(),
      faction,
      teamWon,
      boardedSled: faction === 'red' ? boardedSled : false,
      honorStickers,
      remainingCoins,
      premiumGifts,
      lostLoreFragments,
      coalCards,
      updatedAtMs: Date.now() + serverTimeOffsetRef.current,
    }),
    [
      playerId,
      playerName,
      playerGroup,
      faction,
      teamWon,
      boardedSled,
      honorStickers,
      remainingCoins,
      premiumGifts,
      lostLoreFragments,
      coalCards,
    ],
  );

  const currentPayloadSig = useMemo(
    () =>
      JSON.stringify({
        playerName: currentPayload.playerName,
        playerGroup: currentPayload.playerGroup,
        faction: currentPayload.faction,
        teamWon: currentPayload.teamWon,
        boardedSled: currentPayload.boardedSled,
        honorStickers: currentPayload.honorStickers,
        remainingCoins: currentPayload.remainingCoins,
        premiumGifts: currentPayload.premiumGifts,
        lostLoreFragments: currentPayload.lostLoreFragments,
        coalCards: currentPayload.coalCards,
      }),
    [currentPayload],
  );

  const performCloudSync = useCallback(
    async (payload: CloudPlayerScore, sig: string) => {
      if (!syncConfigured || !twistUnlocked || !payload.playerName || scoreVerifiedLocked) return;
      setSyncBusy(true);
      setSyncError('');
      const res = await submitPlayerScoreToCloud({
        ...payload,
        updatedAtMs: Date.now() + serverTimeOffsetRef.current,
      });
      if (!isMountedRef.current) return;
      setSyncBusy(false);
      if (res.ok) {
        setLastSyncedSig(sig);
        setLastSyncedAtMs(Date.now());
      } else {
        if (res.locked) {
          setScoreVerifiedLocked(true);
        }
        setSyncError(res.error);
      }
    },
    [syncConfigured, twistUnlocked, scoreVerifiedLocked],
  );

  // Debounced auto-sync (800ms) whenever player name is present and payload changed
  useEffect(() => {
    if (!syncConfigured || !twistUnlocked || scoreVerifiedLocked) return;
    if (!currentPayload.playerName) return;
    if (currentPayloadSig === lastSyncedSig) return;

    const timer = window.setTimeout(() => {
      void performCloudSync(currentPayload, currentPayloadSig);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [
    syncConfigured,
    twistUnlocked,
    scoreVerifiedLocked,
    currentPayload,
    currentPayloadSig,
    lastSyncedSig,
    performCloudSync,
  ]);

  const handleManualSync = () => {
    setNameBlurred(true);
    if (scoreVerifiedLocked) {
      setSyncError('分數已由工作人員核實鎖定，無法再次覆寫雲端紀錄');
      return;
    }
    if (!currentPayload.playerName) {
      setSyncError('請先填寫玩家姓名或暱稱後再同步');
      return;
    }
    void performCloudSync(currentPayload, currentPayloadSig);
  };

  const handleBindCard = async () => {
    const trimmedName = playerName.trim();
    if (!trimmedName) {
      setNameBlurred(true);
      setBindError('請先填寫玩家姓名／暱稱，再綁定村民編號卡');
      return;
    }
    const serial = normalizeCardSerial(cardSerialInput);
    if (!isValidCardSerialFormat(serial) || !isValidOfficialCardSerial(serial)) {
      setBindError('請輸入有效村民卡編號（格式如 PV-03 至 PV-30，僅限正式發放村民卡）');
      return;
    }

    setBindBusy(true);
    setBindError('');

    if (syncConfigured) {
      const bindRes = await bindPlayerCardInCloud({
        cardSerial: serial,
        playerName: trimmedName,
        nowMs: Date.now() + serverTimeOffsetRef.current,
      });
      if (!isMountedRef.current) return;
      if (!bindRes.ok) {
        setBindBusy(false);
        setBindError(bindRes.error);
        return;
      }
    }

    if (!isMountedRef.current) return;
    const identity: PlayerIdentity = {
      cardSerial: serial,
      playerName: trimmedName,
    };
    savePlayerIdentity(identity);
    setBoundIdentity(identity);
    setCardSerialInput(serial);
    setPlayerGroup((prev) => {
      const trimmed = prev.trim();
      return !trimmed || /^PV-\d{2}$/i.test(trimmed) ? serial : prev;
    });
    setBindBusy(false);
  };

  const handleReset = () => {
    setHonorStickers(0);
    setRemainingCoins(0);
    setLostLoreFragments(0);
    setPremiumGifts(0);
    setCoalCards(0);
    setTeamWon(true);
    setBoardedSled(false);
  };

  const res = useMemo(
    () =>
      calculatePlayerScore({
        faction,
        teamWon,
        honorStickers,
        remainingCoins,
        lostLoreFragments,
        premiumGifts,
        coalCards,
        wokeSanta: false,
        redNoseFromRed: false,
        redNoseFromBlue: false,
        boardedSled,
      }),
    [
      faction,
      teamWon,
      honorStickers,
      remainingCoins,
      lostLoreFragments,
      premiumGifts,
      coalCards,
      boardedSled,
    ],
  );

  const breakdownItems = useMemo(() => {
    const items: { label: string; detail: string; deltaText: string; tone: 'pos' | 'neg' | 'muted' }[] = [];
    if (honorStickers > 0) {
      items.push({
        label: '🏅 榮譽貼紙',
        detail: `${honorStickers} 張 × 2`,
        deltaText: `+${honorStickers * 2} 分`,
        tone: 'pos',
      });
    }
    if (remainingCoins > 0) {
      items.push({
        label: '🍪 剩餘薑餅幣',
        detail: `${remainingCoins} 枚 × 1`,
        deltaText: `+${remainingCoins} 分`,
        tone: 'pos',
      });
    }
    if (premiumGifts > 0) {
      items.push({
        label: '🎁 高階禮物卡',
        detail: `${premiumGifts} 張 × 3`,
        deltaText: `+${premiumGifts * 3} 分`,
        tone: 'pos',
      });
    }
    if (lostLoreFragments > 0) {
      const lorePts = lostLoreFragments >= 3 ? lostLoreFragments * 2 : 0;
      items.push({
        label: '📜 失落村史',
        detail: lostLoreFragments >= 3 ? `${lostLoreFragments} 張 × 2` : `${lostLoreFragments} 張（未滿 3 張）`,
        deltaText: `+${lorePts} 分`,
        tone: lorePts > 0 ? 'pos' : 'muted',
      });
    }
    if (faction === 'red' && boardedSled) {
      items.push({
        label: '🛷 登上雪橇',
        detail: '紅隊登車加成',
        deltaText: '+8 分',
        tone: 'pos',
      });
    }
    if (coalCards > 0) {
      items.push({
        label: '🪨 煤炭卡',
        detail: `${coalCards} 張 × −5`,
        deltaText: `−${coalCards * 5} 分`,
        tone: 'neg',
      });
    }
    return items;
  }, [faction, honorStickers, remainingCoins, premiumGifts, lostLoreFragments, boardedSled, coalCards]);

  if (!twistUnlocked) {
    return (
      <div className="max-w-lg mx-auto px-4 pt-10 pb-10 space-y-4">
        <section className="rounded-2xl pv-gold-card pv-hero-plaque p-6 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-pine-950/90 border border-gold-400/45 flex items-center justify-center text-gold-300 shadow-inner">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-serif text-xl font-extrabold text-gold-200 tracking-wide">
              終局結算尚未開放
            </h1>
            <ChristmasGarlandDivider />
            <p className="text-xs leading-relaxed text-[#cce0d7]">
              請先探索山村、解謎並累積薑餅幣與線索。
            </p>
          </div>
          {onNavigate && (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('#/')}
                className="min-h-[46px] py-2.5 px-3 rounded-xl pv-btn-ghost font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>返回手冊</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('#/puzzles')}
                className="min-h-[46px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>掃碼或輸編號</span>
              </button>
            </div>
          )}
        </section>
      </div>
    );
  }

  const loreHint =
    lostLoreFragments === 0 ? (
      <span>集齊 3 張起每張 +2 分</span>
    ) : lostLoreFragments < 3 ? (
      <span className="text-amber-300 font-semibold">集齊 3 張起每張 +2 分（未滿 3 張：+0 分）</span>
    ) : (
      <span className="text-emerald-300 font-semibold">{`集齊 3 張起每張 +2 分（已達標：+${lostLoreFragments * 2} 分）`}</span>
    );

  const hasName = currentPayload.playerName.length > 0;
  const isUpToDate = hasName && lastSyncedAtMs !== null && currentPayloadSig === lastSyncedSig;
  const showNameError = nameBlurred && !hasName;
  const lastSyncClock = lastSyncedAtMs ? new Date(lastSyncedAtMs).toTimeString().slice(0, 8) : '';

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-8 space-y-3.5">
      <header className="flex items-center justify-between gap-2 px-0.5">
        <div>
          <div className="text-[11px] font-bold tracking-[0.16em] text-rose-300/90">
            終局個人計分器
          </div>
          <h1 className="font-serif text-[23px] font-extrabold text-gold-200 tracking-wide leading-tight">
            終局積分試算
          </h1>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="min-h-[44px] px-3.5 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold shrink-0"
        >
          ↺ 歸零重算
        </button>
      </header>

      {/* Sticky Live Score Result Banner + Expandable Breakdown */}
      <section className="sticky top-2 z-20 backdrop-blur-md rounded-2xl pv-twist-card pv-hero-plaque bg-[#1b0e23]/95 p-4 text-center space-y-2.5 border border-gold-400/50 shadow-[0_12px_32px_rgba(0,0,0,0.58)]">
        <div className="flex items-baseline justify-center gap-1.5">
          <span className="font-mono tabular-nums text-[44px] font-extrabold text-gold-200 leading-none tracking-tight">
            {res.finalScore}
          </span>
          <span className="font-serif text-base font-bold text-gold-400">分</span>
        </div>

        {res.penaltyApplied && (
          <div className="text-xs font-semibold text-amber-300">
            原始 {res.rawScore} 分 × 60%（未登車總分扣 40%）
          </div>
        )}

        <div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
              res.eligibleForMainRanking
                ? 'bg-emerald-950/85 border-emerald-400/55 text-emerald-200'
                : 'bg-crimson-900/85 border-rose-400/55 text-rose-200'
            }`}
          >
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full ${
                res.eligibleForMainRanking ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
            />
            {res.personalOutcome}
          </span>
        </div>

        <div className="pt-1.5 border-t border-white/10">
          <button
            type="button"
            aria-expanded={showBreakdown}
            onClick={() => setShowBreakdown((v) => !v)}
            className="w-full min-h-[44px] px-3 py-1.5 rounded-xl bg-black/35 hover:bg-black/50 border border-gold-500/30 text-xs font-bold text-gold-200 flex items-center justify-center gap-1.5 active:scale-[0.98] transition-colors"
          >
            <span>{showBreakdown ? '📋 收合計分明細 ▴' : '📋 查看計分明細 ▾'}</span>
          </button>

          {showBreakdown && (
            <div className="mt-2.5 pv-pop-in rounded-xl pv-twist-well px-3.5 py-3 text-left space-y-2 text-xs max-h-[40dvh] overflow-y-auto">
              {breakdownItems.length === 0 ? (
                <div className="text-center text-[#c9b7c4] py-1">尚未輸入計分項目（目前 0 分）</div>
              ) : (
                breakdownItems.map((item) => (
                  <div key={item.label} className="flex items-center justify-between gap-2">
                    <span className="text-[#f5f3ea] font-semibold truncate">
                      {item.label}{' '}
                      <span className="text-[11px] font-normal text-[#c2b2be]">({item.detail})</span>
                    </span>
                    <span
                      className={`font-mono tabular-nums font-extrabold shrink-0 ${
                        item.tone === 'pos'
                          ? 'text-emerald-300'
                          : item.tone === 'neg'
                            ? 'text-rose-300'
                            : 'text-amber-300'
                      }`}
                    >
                      {item.deltaText}
                    </span>
                  </div>
                ))
              )}

              {res.penaltyApplied && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-amber-300 font-bold">
                  <span>× 60% 未登車扣減</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {res.rawScore} → {res.finalScore} 分
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-gold-500/30 font-extrabold text-gold-200">
                <span>最終總分</span>
                <span className="font-mono tabular-nums text-sm">{res.finalScore} 分</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Faction & Score Inputs */}
      <section className="rounded-2xl pv-twist-card p-4 space-y-3.5">
        {/* Player Identity & Real-Time GM Sync Strip */}
        <div className="rounded-2xl pv-twist-well border border-gold-500/30 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-gold-200 flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-gold-300 shrink-0" aria-hidden="true" />
              <span>玩家姓名與即時同步</span>
            </div>
            {syncConfigured && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${
                  scoreVerifiedLocked
                    ? 'bg-rose-950/85 border-rose-400/55 text-rose-200'
                    : syncBusy
                    ? 'bg-amber-950/80 border-amber-400/55 text-amber-200'
                    : isUpToDate
                    ? 'bg-emerald-950/80 border-emerald-400/55 text-emerald-200'
                    : liveStatus === 'offline'
                    ? 'bg-crimson-900/80 border-rose-400/55 text-rose-200'
                    : 'bg-black/40 border-white/20 text-[#d3c1cf]'
                }`}
              >
                {scoreVerifiedLocked
                  ? '🔒 已核實鎖定'
                  : syncBusy
                  ? '同步中…'
                  : isUpToDate
                  ? '☁️ 已同步 GM'
                  : liveStatus === 'offline'
                  ? '等待連線'
                  : '自動同步'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-[1.35fr_1fr] gap-2">
            <div className="min-w-0 space-y-1">
              <label htmlFor="score-player-name" className="block text-[11px] font-bold text-[#e6d6e3]">
                玩家姓名／暱稱 <span className="text-rose-300">*</span>
              </label>
              <input
                id="score-player-name"
                name="playerName"
                type="text"
                maxLength={32}
                required
                autoComplete="name"
                enterKeyHint="done"
                aria-invalid={showNameError ? 'true' : undefined}
                aria-describedby="score-sync-status"
                value={playerName}
                onBlur={() => setNameBlurred(true)}
                onChange={(e) => {
                  setPlayerName(e.target.value);
                  if (syncError) setSyncError('');
                }}
                placeholder="例：陳小明（必填同步）"
                className={`w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-black/45 border text-base sm:text-xs font-bold text-[#f5f3ea] placeholder:text-[#867682] focus:outline-none ${
                  showNameError
                    ? 'border-rose-400 focus:border-rose-300'
                    : 'border-white/15 focus:border-gold-300'
                }`}
              />
            </div>

            <div className="min-w-0 space-y-1">
              <label htmlFor="score-player-group" className="block text-[11px] font-bold text-[#cbb8c6]">
                組別／編號
              </label>
              <input
                id="score-player-group"
                name="playerGroup"
                type="text"
                maxLength={24}
                enterKeyHint="done"
                value={playerGroup}
                onChange={(e) => {
                  setPlayerGroup(e.target.value);
                  if (syncError) setSyncError('');
                }}
                placeholder="選填，例：第2組"
                className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-black/45 border border-white/15 text-base sm:text-xs font-bold text-[#f5f3ea] placeholder:text-[#867682] focus:outline-none focus:border-gold-300"
              />
            </div>
          </div>

          <div className="rounded-xl bg-black/30 border border-white/10 px-2.5 py-2 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label
                htmlFor="score-card-serial"
                className="text-[11px] font-bold text-[#e6d6e3] flex items-center gap-1"
              >
                <Link2 className="w-3.5 h-3.5 text-gold-300 shrink-0" aria-hidden="true" />
                <span>村民編號卡（與線索分頁共用）</span>
              </label>
              {boundIdentity?.cardSerial && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-950/75 border border-emerald-400/40 text-emerald-200">
                  已綁定 {boundIdentity.cardSerial}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                id="score-card-serial"
                name="cardSerial"
                type="text"
                maxLength={10}
                enterKeyHint="done"
                value={cardSerialInput}
                onChange={(e) => {
                  setCardSerialInput(e.target.value.toUpperCase());
                  if (bindError) setBindError('');
                }}
                placeholder="例：PV-03"
                className="flex-1 min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-lg bg-black/45 border border-white/15 text-base sm:text-xs font-mono font-bold text-[#f5f3ea] placeholder:text-[#867682] uppercase focus:outline-none focus:border-gold-300"
              />
              <button
                type="button"
                disabled={bindBusy}
                onClick={() => void handleBindCard()}
                className="shrink-0 min-h-[40px] px-3 py-1.5 rounded-lg pv-btn-ghost border border-gold-400/40 text-[11px] font-extrabold text-gold-100 disabled:opacity-45"
              >
                {bindBusy ? '綁定中…' : boundIdentity?.cardSerial ? '更新綁定' : '綁定卡號'}
              </button>
            </div>

            {bindError && (
              <div role="alert" className="text-[11px] font-semibold text-rose-300 leading-snug">
                ⚠️ {bindError}
              </div>
            )}
          </div>

          {scoreVerifiedLocked && (
            <div
              role="alert"
              className="rounded-xl bg-rose-950/55 border border-rose-400/55 px-3 py-2 text-[11px] font-bold text-rose-100 leading-relaxed flex items-start gap-2"
            >
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-300" aria-hidden="true" />
              <span>
                你的自報分數已由工作人員完成現場核實並鎖定，為防止核實後再作修改，系統已禁止覆寫雲端分數紀錄；如需更正，請親洽總控工作人員處理。
              </span>
            </div>
          )}

          {syncConfigured ? (
            <>
              <div
                id="score-sync-status"
                role="status"
                aria-live="polite"
                className={`text-[11px] leading-snug font-semibold ${
                  scoreVerifiedLocked || syncError
                    ? 'text-rose-300'
                    : isUpToDate
                    ? 'text-emerald-300'
                    : showNameError
                    ? 'text-amber-300'
                    : 'text-[#cbb8c6]'
                }`}
              >
                {scoreVerifiedLocked
                  ? `🔒 已由工作人員核實鎖定，無法覆寫雲端紀錄${syncError ? `（${syncError}）` : ''}`
                  : syncError
                  ? `⚠️ ${syncError}`
                  : syncBusy
                  ? '☁️ 正在同步分數給工作人員…'
                  : isUpToDate
                  ? `☁️ 已即時同步給工作人員（${lastSyncClock}），修改項目會自動更新`
                  : hasName
                  ? '☁️ 已準備好自動即時同步給工作人員（其他玩家無法查看）'
                  : '填寫姓名後將自動即時同步給工作人員，其他玩家無法查看'}
              </div>

              <button
                type="button"
                disabled={!hasName || syncBusy || scoreVerifiedLocked}
                onClick={handleManualSync}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-45"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {scoreVerifiedLocked
                    ? '🔒 已核實鎖定（禁止再次上傳覆寫）'
                    : syncBusy
                    ? '同步中…'
                    : '📤 立即同步分數給工作人員'}
                </span>
              </button>
            </>
          ) : (
            <div id="score-sync-status" className="text-[11px] text-[#cbb8c6] leading-snug">
              目前為單機計算模式，結算時請直接出示上方分數給工作人員核對。
            </div>
          )}
        </div>

        {/* Segmented Faction Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl pv-twist-well">
          <button
            type="button"
            aria-pressed={faction === 'red'}
            onClick={() => setFaction('red')}
            className={`min-h-[44px] py-2 rounded-lg text-xs font-extrabold border transition-all active:scale-[0.98] ${
              faction === 'red'
                ? 'bg-crimson-800 border-rose-400/75 text-white shadow'
                : 'border-transparent text-[#bfaebb] hover:text-white'
            }`}
          >
            🔴 紅隊（壞細路）
          </button>
          <button
            type="button"
            aria-pressed={faction === 'blue'}
            onClick={() => setFaction('blue')}
            className={`min-h-[44px] py-2 rounded-lg text-xs font-extrabold border transition-all active:scale-[0.98] ${
              faction === 'blue'
                ? 'bg-navy-800 border-sky-400/75 text-white shadow'
                : 'border-transparent text-[#bfaebb] hover:text-white'
            }`}
          >
            🔵 藍隊（洗心者）
          </button>
        </div>

        {/* Custom Tactile Check Rows */}
        <div className="space-y-2 text-xs">
          <label
            className={`min-h-[52px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 cursor-pointer border transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-gold-300/85 focus-within:outline-offset-2 ${
              teamWon
                ? 'bg-gold-500/15 border-gold-400/45'
                : 'pv-twist-well border-white/10'
            }`}
          >
            <input
              type="checkbox"
              checked={teamWon}
              onChange={(e) => setTeamWon(e.target.checked)}
              className="sr-only"
            />
            <span className="flex flex-col leading-tight">
              <span className="text-[13px] font-extrabold text-[#f5f3ea]">🏆 我方贏得團隊勝利</span>
              <span className="text-[11px] font-medium text-[#c5b3c1] mt-0.5">決定是否進入主排行榜</span>
            </span>
            <span
              aria-hidden="true"
              className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                teamWon
                  ? 'bg-gold-400 border-gold-200 text-pine-950'
                  : 'bg-black/40 border-white/25 text-transparent'
              }`}
            >
              <Check className="w-4 h-4" strokeWidth={3} />
            </span>
          </label>

          {faction === 'red' && (
            <label
              className={`min-h-[52px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 cursor-pointer border transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-gold-300/85 focus-within:outline-offset-2 ${
                boardedSled
                  ? 'bg-emerald-500/15 border-emerald-400/45'
                  : 'bg-amber-950/35 border-amber-400/35'
              }`}
            >
              <input
                type="checkbox"
                checked={boardedSled}
                onChange={(e) => setBoardedSled(e.target.checked)}
                className="sr-only"
              />
              <span className="flex flex-col leading-tight">
                <span className="text-[13px] font-extrabold text-[#f5f3ea]">🛷 成功登上極地雪橇 (+8)</span>
                <span
                  className={`text-[11px] font-semibold mt-0.5 ${
                    boardedSled ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {boardedSled ? '已免除未登車扣分並獲 +8 加成' : '未登車總分扣 40%'}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                  boardedSled
                    ? 'bg-emerald-400 border-emerald-200 text-pine-950'
                    : 'bg-black/40 border-amber-300/45 text-transparent'
                }`}
              >
                <Check className="w-4 h-4" strokeWidth={3} />
              </span>
            </label>
          )}
        </div>

        {/* Hairline-divided Steppers */}
        <div className="pt-1">
          <Stepper label="🏅 金色榮譽貼紙" hint="每張 +2 分" value={honorStickers} onChange={setHonorStickers} />
          <Stepper label="🍪 剩餘薑餅幣" hint="每枚 +1 分" value={remainingCoins} onChange={setRemainingCoins} />
          <Stepper label="🎁 高階禮物卡" hint="每張 +3 分" value={premiumGifts} onChange={setPremiumGifts} />
          <Stepper label="📜 失落村史碎片" hint={loreHint} value={lostLoreFragments} onChange={setLostLoreFragments} />
          <Stepper label="🪨 煤炭卡" hint="每張 −5 分" value={coalCards} onChange={setCoalCards} />
        </div>

        <div className="pt-2.5 border-t border-white/10 text-xs text-[#cbb8c6] leading-relaxed">
          其他現場蓋章項目，將於終局結算時由工作人員一併計入。
        </div>
      </section>

      {ledgerConfig.allowPlayerLiveScore && (
        <section
          aria-labelledby="official-ledger-heading"
          className="rounded-2xl pv-twist-card p-4 space-y-3 border border-emerald-400/35"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2
              id="official-ledger-heading"
              className="text-sm font-extrabold text-emerald-200 flex items-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              <span>📜 官方確認紀錄（只讀）</span>
            </h2>
            {boundIdentity?.cardSerial ? (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-950/80 border border-emerald-400/45 text-emerald-200">
                {boundIdentity.cardSerial} · 官方確認 {formatLedgerPointsLabel(officialLedgerPoints)}
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-black/40 border border-white/15 text-[#cbb8c6]">
                尚未綁定村民編號卡
              </span>
            )}
          </div>

          <p className="text-[11px] text-[#cbb8c6] leading-relaxed">
            此處僅顯示工作人員現場確認並同步記錄的官方交回道具及結算加扣分項目（只讀，玩家無法自行修改）。
          </p>

          {!boundIdentity?.cardSerial ? (
            <div className="rounded-xl bg-black/35 border border-white/10 px-3 py-2.5 text-xs text-[#d6c6d2]">
              請先於上方綁定手上村民編號卡（如 PV-03），即可即時查看屬於你的官方確認紀錄。
            </div>
          ) : ledgerError ? (
            <div
              role="status"
              className="rounded-xl bg-rose-950/40 border border-rose-400/35 px-3 py-2 text-xs text-rose-200"
            >
              ⚠️ 暫時未能讀取官方紀錄：{ledgerError}
            </div>
          ) : ledgerEvents.length === 0 ? (
            <div className="rounded-xl bg-black/35 border border-white/10 px-3 py-2.5 text-xs text-[#d6c6d2]">
              目前尚未有工作人員為 {boundIdentity.cardSerial} 登記的官方確認紀錄。
            </div>
          ) : (
            <ul className="space-y-2">
              {ledgerEvents.map((ev) => (
                <li
                  key={ev.id}
                  className="rounded-xl bg-black/35 border border-emerald-400/20 px-3 py-2 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#f5f3ea] truncate">
                      {ev.eventLabel}
                    </div>
                    <div className="text-[10px] text-[#baa6b5] flex items-center gap-1.5 mt-0.5 flex-wrap">
                      <span className="px-1.5 py-0.2 rounded bg-white/10 text-[#e6d6e3] font-bold">
                        {getStationLabel(ev.stationId)}
                      </span>
                      <span>
                        {new Date(ev.createdAtMs).toLocaleTimeString('zh-HK', {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-lg text-[11px] font-extrabold border ${
                      ev.pointsDelta > 0
                        ? 'bg-emerald-950/75 border-emerald-400/45 text-emerald-200'
                        : ev.pointsDelta < 0
                        ? 'bg-rose-950/75 border-rose-400/45 text-rose-200'
                        : 'bg-black/40 border-white/20 text-[#d6c6d2]'
                    }`}
                  >
                    {formatLedgerPointsLabel(ev.pointsDelta)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section
        aria-labelledby="settlement-checklist-heading"
        className="rounded-2xl pv-twist-card p-4 space-y-2.5"
      >
        <h2
          id="settlement-checklist-heading"
          className="text-xs font-extrabold text-gold-200 flex items-center gap-1.5"
        >
          <Check className="w-3.5 h-3.5 text-gold-300 shrink-0" aria-hidden="true" />
          <span>結算前自查清單</span>
        </h2>
        <ul className="space-y-1.5 text-[11px] text-[#d6c6d2] leading-relaxed list-disc pl-4">
          <li>確認已填寫清晰姓名／暱稱，並於上方綁定手上實體村民編號卡（如 PV-03）。</li>
          <li>再次點算實體金色榮譽貼紙、剩餘薑餅幣、高階禮物卡、失落村史碎片與煤炭卡，核對與算盤數值一致。</li>
          <li>特別道具交回與現場結算項目，將由各關主及總控工作人員於系統統一核實登記。</li>
          <li>最後於總控／關主面前清算個人總分，完成核實後成績將予鎖定封存。</li>
        </ul>
      </section>
    </div>
  );
};

