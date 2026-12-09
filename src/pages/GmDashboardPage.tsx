import React, { useEffect, useMemo, useRef, useState } from 'react';
// @ts-expect-error qrcode has no bundled TypeScript declaration file
import QRCode from 'qrcode';
import { OMEN_CARDS } from '../data/lore';
import { TIMELINE_STEPS } from '../data/handbook';
import { verifyGmPin } from '../lib/prng';
import {
  computeRemainingSec,
  getStepDurationSec,
  loadLiveClock,
  saveLiveClock,
  type LiveClockState,
} from '../lib/gameClock';
import { calculatePlayerScore, type TeamFaction } from '../lib/scoring';
import { clearPuzzleSession, formatMMSS } from '../lib/storage';
import { audioFX } from '../lib/audio';
import { PUZZLE_REGISTRY } from '../puzzles/registry';
import { PHYSICAL_PUZZLES } from '../data/physicalPuzzles';
import { SeededAnswerPreview } from '../components/GmPinModal';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import { StaffHandbookPanel } from '../components/gm/StaffHandbookPanel';
import { DuskAuctionPanel } from '../components/gm/DuskAuctionPanel';
import { AreaControlPanel } from '../components/gm/AreaControlPanel';
import {
  AlertTriangle,
  Award,
  Calculator,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Printer,
  QrCode,
  RotateCcw,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';

const GM_SESSION_KEY = 'polar_gm_unlocked_v1';
const GM_UNLOCKED_UNTIL_KEY = 'polar_gm_unlocked_until_v1';
const GM_ACTIVE_TAB_KEY = 'polar_gm_active_tab_v1';
const GM_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const SECRET_CLAIMS_STORAGE_KEY = 'polar_staff_secret_claims_v1';

type GmTab = 'handbook' | 'clock' | 'dusk' | 'area' | 'tools';
type DirectPuzzleKind = 'all' | 'web' | 'physical';

interface DirectPuzzleEntry {
  key: string;
  kind: 'web' | 'physical';
  slug: string;
  code: string;
  lookupCode: string;
  stage: string;
  category: string;
  title: string;
  hashRoute: string;
  answersText: string;
  hintText: string;
  gmHints: { stuck: string; tip: string }[];
  seeded: boolean;
}

export interface GmDashboardPageProps {
  twistUnlocked: boolean;
  onUnlockTwist: () => void;
  onRelockTwist: () => void;
}

interface SecretClaimState {
  santaClaimed: boolean;
  santaHolder: string;
  redNoseMode: 'none' | 'from_red' | 'from_blue';
  redNoseHolder: string;
}

interface PendingClockAction {
  key: string;
  label: string;
  source: 'controls' | 'list';
  run: () => void;
}

const DEFAULT_SECRET_CLAIMS: SecretClaimState = {
  santaClaimed: false,
  santaHolder: '',
  redNoseMode: 'none',
  redNoseHolder: '',
};

const VALID_GM_TABS: readonly GmTab[] = ['handbook', 'clock', 'dusk', 'area', 'tools'];

function isGmSessionUnlocked(): boolean {
  try {
    const untilRaw = localStorage.getItem(GM_UNLOCKED_UNTIL_KEY);
    if (untilRaw) {
      const until = Number(untilRaw);
      if (Number.isFinite(until) && until > Date.now()) {
        return true;
      }
      localStorage.removeItem(GM_UNLOCKED_UNTIL_KEY);
    }
    return sessionStorage.getItem(GM_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function loadSavedGmTab(): GmTab {
  try {
    const saved = localStorage.getItem(GM_ACTIVE_TAB_KEY) as GmTab | null;
    if (saved && VALID_GM_TABS.includes(saved)) return saved;
  } catch {
    // ignore
  }
  return 'handbook';
}

function buildBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}`;
}

function buildTwistBroadcast(awakenUrl: string): string {
  return `🎄⚡【緊急廣播・忘憂魔法失效！極地山村真相揭曉】
這裡從來不是牢籠，而是聖誕老人設立的「極地惡童感化村」！
「溫迪哥部隊」實為忠心耿耿的神聖馴鹿巡邏隊；你們日間破解機關，其實一直在破壞鎮壓惡魔的結界！

🔔 請全體玩家立即刮開銀色身份卡確認真實陣營：
• 🔴 紅隊「壞細路」（20人）：拉低據點結界（−）並搶奪 Round 4 大學站雪橇逃離！
• 🔵 藍隊「洗心者」（10人）：加固據點封印（＋），守住 ≥3 據點全員勝利！

📱 請直接點擊以下連結立即解鎖下半場規則手冊與終局積分試算（點擊即自動解封，10 分鐘重組時間開始）：
${awakenUrl}`;
}

const generateQrDataUrl = (text: string): Promise<string> =>
  (
    QRCode as {
      toDataURL: (
        value: string,
        opts?: {
          width?: number;
          margin?: number;
          errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
          color?: { dark?: string; light?: string };
        },
      ) => Promise<string>;
    }
  ).toDataURL(text, {
    width: 260,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0b221a', light: '#fffdf7' },
  });

interface StaffStepperProps {
  label: string;
  hint: string;
  value: number;
  onChange: (v: number) => void;
}

const StaffStepper: React.FC<StaffStepperProps> = ({ label, hint, value, onChange }) => (
  <div className="flex items-center justify-between gap-2 py-2 border-b border-pine-800/80 last:border-0">
    <div className="min-w-0">
      <div className="text-xs font-bold text-[#eef6f2]">{label}</div>
      <div className="text-[10px] text-[#8ea99d]">{hint}</div>
    </div>
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        aria-label={`${label} 減 1`}
        onClick={() => {
          audioFX.playTick();
          onChange(Math.max(0, value - 1));
        }}
        className="w-10 h-10 rounded-lg bg-pine-800 text-white font-extrabold text-base active:scale-95 flex items-center justify-center"
      >
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        aria-label={label}
        value={value}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const parsed = e.target.value === '' ? 0 : Math.floor(Number(e.target.value));
          onChange(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
        }}
        className="w-12 h-10 px-1 rounded-lg bg-pine-950/90 border border-white/15 text-center font-mono font-extrabold text-sm text-gold-200 focus:outline-none focus:border-gold-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button
        type="button"
        aria-label={`${label} 加 1`}
        onClick={() => {
          audioFX.playTick();
          onChange(value + 1);
        }}
        className="w-10 h-10 rounded-lg bg-gold-400 text-pine-950 font-extrabold text-base active:scale-95 flex items-center justify-center"
      >
        +
      </button>
    </div>
  </div>
);

interface Round3TwistControlCardProps {
  twistUnlocked: boolean;
  awakenUrl: string;
  twistBroadcastText: string;
  qrDataUrl: string;
  onUnlockTwist: () => void;
  onRelockTwist: () => void;
  onCopy: (text: string, notice: string) => void;
  copyNotice: string;
  compactDefaultCollapsed?: boolean;
}

const Round3TwistControlCard: React.FC<Round3TwistControlCardProps> = ({
  twistUnlocked,
  awakenUrl,
  twistBroadcastText,
  qrDataUrl,
  onUnlockTwist,
  onRelockTwist,
  onCopy,
  copyNotice,
  compactDefaultCollapsed = false,
}) => {
  const [expanded, setExpanded] = useState(!compactDefaultCollapsed);
  const [showPreview, setShowPreview] = useState(false);
  const [largeQr, setLargeQr] = useState(false);

  return (
    <div className="rounded-2xl pv-twist-card border border-gold-400/55 overflow-hidden">
      <button
        type="button"
        onClick={() => {
          if (!compactDefaultCollapsed) return;
          audioFX.playTick();
          setExpanded((v) => !v);
        }}
        className={`w-full px-4 py-3 flex items-center justify-between gap-2 text-left ${
          compactDefaultCollapsed ? 'cursor-pointer' : 'cursor-default'
        }`}
      >
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-rose-300 flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-gold-300 shrink-0" />
            <span>Round 2 → Round 3 司令台專用總控</span>
          </div>
          <div className="text-sm font-extrabold text-gold-200 truncate">
            🎄⚡ Round 3 前解鎖：中場反轉總控
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
              twistUnlocked
                ? 'bg-emerald-950/85 border-emerald-400/70 text-emerald-200'
                : 'bg-black/50 border-amber-400/55 text-amber-200'
            }`}
          >
            {twistUnlocked ? '⚡ 已解封' : '🔒 R1–R2 公開版'}
          </span>
          {compactDefaultCollapsed &&
            (expanded ? <ChevronUp className="w-4 h-4 text-gold-300" /> : <ChevronDown className="w-4 h-4 text-gold-300" />)}
        </div>
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-3 border-t border-white/10 pt-3">
          {/* 1. Local Device State Toggle */}
          <div className="grid grid-cols-1 gap-2">
            {!twistUnlocked ? (
              <button
                type="button"
                onClick={() => {
                  audioFX.unlock();
                  audioFX.playTwistReveal();
                  onUnlockTwist();
                }}
                className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#dfb860] via-[#f0cf80] to-[#dfb860] text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow"
              >
                <Unlock className="w-4 h-4" />
                <span>🔓 立即解鎖本機中場反轉（切至下半場）</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  onRelockTwist();
                }}
                className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-pine-950/90 border border-rose-400/60 text-rose-200 font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <Lock className="w-4 h-4" />
                <span>🔒 重鎖回 R1–R2 公開版（隱藏下半場）</span>
              </button>
            )}
          </div>

          {/* 2. One-tap Broadcast Copy (auto-unlock link embedded, zero code-input mention) */}
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => onCopy(twistBroadcastText, '已複製 Round 2→3 中場反轉全場廣播稿（含自動解鎖連結）！')}
              className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-crimson-800 hover:bg-crimson-700 border border-gold-400/60 text-gold-100 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>📢 一鍵複製【Round 2→3 中場反轉全場廣播稿】</span>
            </button>
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setShowPreview((v) => !v);
              }}
              className="w-full text-[11px] font-bold text-gold-300/90 flex items-center justify-center gap-1 py-0.5"
            >
              <span>{showPreview ? '隱藏廣播稿預覽' : '檢視廣播稿全文（已內嵌自動解鎖連結）'}</span>
              {showPreview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            {showPreview && (
              <pre className="whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-[#e6ddd8] bg-black/45 border border-white/10 rounded-xl p-2.5 break-all">
                {twistBroadcastText}
              </pre>
            )}
          </div>

          {/* 3. Direct Auto-Unlock Link + Scannable In-Page QR Code */}
          <div className="rounded-xl bg-black/40 border border-gold-500/35 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-gold-300 flex items-center gap-1">
                <QrCode className="w-3.5 h-3.5" />
                <span>玩家免密碼自動解鎖連結 & 現場掃碼 QR</span>
              </span>
              <button
                type="button"
                onClick={() => onCopy(awakenUrl, '已複製 #/awaken/AWAKEN 自動解鎖連結！')}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-gold-400 text-pine-950 font-extrabold text-[11px] shrink-0 flex items-center gap-1 whitespace-nowrap"
              >
                <Copy className="w-3 h-3" />
                <span>複製連結</span>
              </button>
            </div>

            <div className="rounded-lg bg-pine-950/90 border border-white/10 px-2.5 py-2 font-mono text-[11px] text-gold-200 break-all select-all">
              {awakenUrl}
            </div>

            <div className="text-[11px] text-[#cbbec6] leading-relaxed">
              參加者點擊廣播連結或掃描下方 QR 後，手機會立即解封下半場規則與積分試算並自動跳轉回首頁，全程無須輸入任何暗號。
            </div>

            {qrDataUrl && (
              <div className="flex flex-col items-center gap-2 pt-1">
                <div className="p-2.5 rounded-2xl bg-[#fffdf7] border-2 border-gold-400 shadow-lg">
                  <img
                    src={qrDataUrl}
                    alt="Round 3 中場反轉自動解鎖 QR Code"
                    className={largeQr ? 'w-56 h-56 block' : 'w-36 h-36 block'}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setLargeQr((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-lg bg-pine-950/80 border border-gold-500/40 text-[11px] font-bold text-gold-200"
                >
                  {largeQr ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                  <span>{largeQr ? '縮小 QR 檢視' : '放大 QR 供現場隊員掃描'}</span>
                </button>
              </div>
            )}
          </div>

          {copyNotice && <div className="text-xs font-bold text-emerald-300 text-center">{copyNotice}</div>}
        </div>
      )}
    </div>
  );
};

export const GmDashboardPage: React.FC<GmDashboardPageProps> = ({
  twistUnlocked,
  onUnlockTwist,
  onRelockTwist,
}) => {
  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState<boolean>(isGmSessionUnlocked);
  const [pinErr, setPinErr] = useState(false);
  const [tab, setTab] = useState<GmTab>(loadSavedGmTab);

  // Persistent Wall-Clock Global Round/Phase Timer
  const [clock, setClock] = useState<LiveClockState>(() => loadLiveClock());
  const [remainingSec, setRemainingSec] = useState<number>(() => computeRemainingSec(loadLiveClock()));
  const [drawnOmen, setDrawnOmen] = useState<(typeof OMEN_CARDS)[number] | null>(null);
  const [clockCopied, setClockCopied] = useState('');
  const [toolsCopied, setToolsCopied] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');

  // 2-Tap Confirmation Guards
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [confirmClockReset, setConfirmClockReset] = useState(false);
  const [pendingClockAction, setPendingClockAction] = useState<PendingClockAction | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);

  // Wake Lock & single-fire 60s warning chime refs
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const prevRemRef = useRef<number>(remainingSec);
  const warnedStepKeyRef = useRef<string>('');

  // Unified Puzzle Answer / Seeded Reverse-Lookup / Instant QR state
  const [answerSeed, setAnswerSeed] = useState('4829');
  const [wipeNotice, setWipeNotice] = useState('');
  const [directFilter, setDirectFilter] = useState<DirectPuzzleKind>('all');
  const [directKey, setDirectKey] = useState<string>(() => `web:${PUZZLE_REGISTRY[0]?.slug ?? 'tao-r1-1'}`);
  const [showDirectQr, setShowDirectQr] = useState(false);
  const [directQrUrl, setDirectQrUrl] = useState<string>('');
  const [directLargeQr, setDirectLargeQr] = useState<boolean>(false);

  // Collapsible secondary accordions on tools tab (closed by default to keep height < 1200px)
  const [showVerifyAcc, setShowVerifyAcc] = useState(false);
  const [showSettlementAcc, setShowSettlementAcc] = useState(false);
  const [showPrintWipeAcc, setShowPrintWipeAcc] = useState(false);

  // Staff-only secret bonus tracker (event-day 1-of-1 claim log)
  const [secretClaims, setSecretClaims] = useState<SecretClaimState>(() => {
    try {
      const raw = localStorage.getItem(SECRET_CLAIMS_STORAGE_KEY);
      if (raw) return { ...DEFAULT_SECRET_CLAIMS, ...(JSON.parse(raw) as Partial<SecretClaimState>) };
    } catch {
      // ignore
    }
    return DEFAULT_SECRET_CLAIMS;
  });

  // Staff-only full final settlement calculator (includes secret stamped bonuses)
  const [showStaffCalc, setShowStaffCalc] = useState(false);
  const [calcFaction, setCalcFaction] = useState<TeamFaction>('red');
  const [calcTeamWon, setCalcTeamWon] = useState(true);
  const [calcBoardedSled, setCalcBoardedSled] = useState(true);
  const [calcHonorStickers, setCalcHonorStickers] = useState(6);
  const [calcCoins, setCalcCoins] = useState(4);
  const [calcGifts, setCalcGifts] = useState(0);
  const [calcLore, setCalcLore] = useState(0);
  const [calcCoal, setCalcCoal] = useState(0);
  const [calcWokeSanta, setCalcWokeSanta] = useState(false);
  const [calcRedNoseRed, setCalcRedNoseRed] = useState(false);
  const [calcRedNoseBlue, setCalcRedNoseBlue] = useState(false);

  const baseUrl = useMemo(() => buildBaseUrl(), []);
  const awakenUrl = useMemo(() => `${baseUrl}#/awaken/AWAKEN`, [baseUrl]);
  const verifyUrl = useMemo(() => `${baseUrl}#/verify`, [baseUrl]);
  const twistBroadcastText = useMemo(() => buildTwistBroadcast(awakenUrl), [awakenUrl]);

  const allDirectPuzzles = useMemo<DirectPuzzleEntry[]>(
    () => [
      ...PUZZLE_REGISTRY.map((p) => ({
        key: `web:${p.slug}`,
        kind: 'web' as const,
        slug: p.slug,
        code: p.code,
        lookupCode: p.slug.toUpperCase(),
        stage: p.stage,
        category: p.category,
        title: p.title,
        hashRoute: `#/p/${p.slug}`,
        answersText: p.gmQuickAnswer,
        hintText: p.gmHints[0]?.tip ?? '',
        gmHints: p.gmHints,
        seeded: p.seeded,
      })),
      ...PHYSICAL_PUZZLES.map((p) => ({
        key: `phys:${p.slug}`,
        kind: 'physical' as const,
        slug: p.slug,
        code: p.code,
        lookupCode: p.lookupCode,
        stage: p.stage,
        category: p.category,
        title: p.title,
        hashRoute: `#/q/${p.slug}`,
        answersText: p.acceptedAnswers.join(' ／ '),
        hintText: p.hint,
        gmHints: [],
        seeded: false,
      })),
    ],
    [],
  );

  const filteredDirectPuzzles = useMemo(
    () =>
      directFilter === 'all'
        ? allDirectPuzzles
        : allDirectPuzzles.filter((item) => item.kind === directFilter),
    [allDirectPuzzles, directFilter],
  );

  const selectedDirectPuzzle = useMemo(
    () =>
      filteredDirectPuzzles.find((item) => item.key === directKey) ??
      filteredDirectPuzzles[0] ??
      allDirectPuzzles[0],
    [filteredDirectPuzzles, directKey, allDirectPuzzles],
  );

  const selectedDirectFullUrl = useMemo(
    () => (selectedDirectPuzzle ? `${baseUrl}${selectedDirectPuzzle.hashRoute}` : ''),
    [baseUrl, selectedDirectPuzzle],
  );

  const staffCalcRes = useMemo(
    () =>
      calculatePlayerScore({
        faction: calcFaction,
        teamWon: calcTeamWon,
        boardedSled: calcBoardedSled,
        honorStickers: calcHonorStickers,
        remainingCoins: calcCoins,
        premiumGifts: calcGifts,
        lostLoreFragments: calcLore,
        coalCards: calcCoal,
        wokeSanta: calcWokeSanta,
        redNoseFromRed: calcRedNoseRed,
        redNoseFromBlue: calcRedNoseBlue,
      }),
    [
      calcFaction,
      calcTeamWon,
      calcBoardedSled,
      calcHonorStickers,
      calcCoins,
      calcGifts,
      calcLore,
      calcCoal,
      calcWokeSanta,
      calcRedNoseRed,
      calcRedNoseBlue,
    ],
  );

  // Persist active tab across navigation (#/verify, puzzle links, Back)
  useEffect(() => {
    try {
      localStorage.setItem(GM_ACTIVE_TAB_KEY, tab);
    } catch {
      // ignore
    }
  }, [tab]);

  // Auto-cancel 2-tap confirmations after 4 seconds
  useEffect(() => {
    if (!confirmLogout) return;
    const id = window.setTimeout(() => setConfirmLogout(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmLogout]);

  useEffect(() => {
    if (!confirmClockReset) return;
    const id = window.setTimeout(() => setConfirmClockReset(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmClockReset]);

  useEffect(() => {
    if (!pendingClockAction) return;
    const id = window.setTimeout(() => setPendingClockAction(null), 4000);
    return () => window.clearTimeout(id);
  }, [pendingClockAction]);

  useEffect(() => {
    if (!confirmWipe) return;
    const id = window.setTimeout(() => setConfirmWipe(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmWipe]);

  useEffect(() => {
    let active = true;
    generateQrDataUrl(awakenUrl)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [awakenUrl]);

  useEffect(() => {
    if (!showDirectQr || !selectedDirectFullUrl) {
      setDirectQrUrl('');
      return;
    }
    let active = true;
    generateQrDataUrl(selectedDirectFullUrl)
      .then((url) => {
        if (active) setDirectQrUrl(url);
      })
      .catch(() => {
        if (active) setDirectQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [showDirectQr, selectedDirectFullUrl]);

  useEffect(() => {
    try {
      localStorage.setItem(SECRET_CLAIMS_STORAGE_KEY, JSON.stringify(secretClaims));
    } catch {
      // ignore
    }
  }, [secretClaims]);

  useEffect(() => {
    saveLiveClock(clock);
    const nextRem = computeRemainingSec(clock);
    setRemainingSec(nextRem);
    prevRemRef.current = nextRem;
    if (nextRem > 60) {
      warnedStepKeyRef.current = '';
    }
    if (!clock.running) {
      setPendingClockAction(null);
    }
  }, [clock]);

  // Screen Wake Lock while countdown clock is running (with visibilitychange re-acquire)
  useEffect(() => {
    if (!clock.running) {
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const acquireWakeLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (!nav.wakeLock?.request || cancelled) return;
        const sentinel = await nav.wakeLock.request('screen');
        if (cancelled) {
          await sentinel.release().catch(() => {});
        } else {
          wakeLockRef.current = sentinel;
        }
      } catch {
        // Ignore unsupported or denied wake lock
      }
    };

    void acquireWakeLock();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !cancelled) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [clock.running]);

  // Countdown tick with single-fire 60-second warning chime guard
  useEffect(() => {
    if (!clock.running) return;
    const stepWarnKey = `${clock.stepIdx}:${clock.startedAtMs ?? 0}`;
    const id = window.setInterval(() => {
      const rem = computeRemainingSec(clock);
      setRemainingSec(rem);
      if (rem > 60) {
        warnedStepKeyRef.current = '';
      } else if (
        rem <= 60 &&
        rem > 0 &&
        prevRemRef.current > 60 &&
        warnedStepKeyRef.current !== stepWarnKey
      ) {
        warnedStepKeyRef.current = stepWarnKey;
        audioFX.playWarningTick();
      }
      prevRemRef.current = rem;

      if (rem <= 0) {
        audioFX.playVictory();
        setClock((prev) => ({
          ...prev,
          running: false,
          baseRemainingSec: 0,
          startedAtMs: null,
        }));
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [clock]);

  const tryLogin = () => {
    audioFX.unlock();
    if (verifyGmPin(pin)) {
      setPinErr(false);
      setUnlocked(true);
      try {
        sessionStorage.setItem(GM_SESSION_KEY, '1');
        localStorage.setItem(GM_UNLOCKED_UNTIL_KEY, String(Date.now() + GM_SESSION_TTL_MS));
      } catch {
        // ignore
      }
      audioFX.playTick();
    } else {
      setPinErr(true);
      audioFX.playError();
    }
  };

  const handleLogoutTap = () => {
    if (!confirmLogout) {
      audioFX.playWarningTick();
      setConfirmLogout(true);
      return;
    }
    setConfirmLogout(false);
    setUnlocked(false);
    try {
      sessionStorage.removeItem(GM_SESSION_KEY);
      localStorage.removeItem(GM_UNLOCKED_UNTIL_KEY);
    } catch {
      // ignore
    }
  };

  const activeStep = TIMELINE_STEPS[clock.stepIdx] ?? TIMELINE_STEPS[0];
  const fullStepSec = getStepDurationSec(activeStep, clock.extendedDay40);
  const stepHasElapsed = remainingSec < fullStepSec;

  const commitSelectStep = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(TIMELINE_STEPS.length - 1, nextIdx));
    audioFX.playTick();
    setConfirmClockReset(false);
    setPendingClockAction(null);
    warnedStepKeyRef.current = '';
    setClock((prev) => ({
      ...prev,
      stepIdx: clamped,
      running: false,
      baseRemainingSec: getStepDurationSec(TIMELINE_STEPS[clamped], prev.extendedDay40),
      startedAtMs: null,
    }));
  };

  const commitToggleDayMode40 = (extended: boolean) => {
    audioFX.playTick();
    setConfirmClockReset(false);
    setPendingClockAction(null);
    warnedStepKeyRef.current = '';
    setClock((prev) => {
      const step = TIMELINE_STEPS[prev.stepIdx];
      const nextDuration = getStepDurationSec(step, extended);
      return {
        ...prev,
        extendedDay40: extended,
        running: false,
        baseRemainingSec: nextDuration,
        startedAtMs: null,
      };
    });
  };

  const guardWhileRunning = (
    actionKey: string,
    label: string,
    source: 'controls' | 'list',
    run: () => void,
  ) => {
    if (!clock.running) {
      run();
      return;
    }
    if (pendingClockAction?.key === actionKey) {
      setPendingClockAction(null);
      run();
      return;
    }
    audioFX.playWarningTick();
    setPendingClockAction({ key: actionKey, label, source, run });
  };

  const handleResetStepTap = () => {
    if (!clock.running && !stepHasElapsed) {
      audioFX.playTick();
      return;
    }
    if (!confirmClockReset) {
      audioFX.playWarningTick();
      setConfirmClockReset(true);
      return;
    }
    commitSelectStep(clock.stepIdx);
  };

  const toggleClockRun = () => {
    audioFX.unlock();
    audioFX.playTick();
    setConfirmClockReset(false);
    setPendingClockAction(null);
    setClock((prev) => {
      if (prev.running) {
        const rem = computeRemainingSec(prev);
        return { ...prev, running: false, baseRemainingSec: rem, startedAtMs: null };
      }
      const startBase =
        prev.baseRemainingSec > 0
          ? prev.baseRemainingSec
          : getStepDurationSec(TIMELINE_STEPS[prev.stepIdx], prev.extendedDay40);
      return { ...prev, running: true, baseRemainingSec: startBase, startedAtMs: Date.now() };
    });
  };

  const adjustClockSeconds = (deltaSec: number) => {
    audioFX.playTick();
    setClock((prev) => {
      const rem = computeRemainingSec(prev);
      const nextRem = Math.max(0, rem + deltaSec);
      return prev.running
        ? { ...prev, baseRemainingSec: nextRem, startedAtMs: Date.now() }
        : { ...prev, baseRemainingSec: nextRem };
    });
  };

  const copyText = async (text: string, notice: string, target: 'clock' | 'tools' = 'clock') => {
    audioFX.playTick();
    const setter = target === 'tools' ? setToolsCopied : setClockCopied;
    try {
      await navigator.clipboard.writeText(text);
      setter(notice);
    } catch {
      setter('複製失敗，請長按文字手動複製');
    }
    setTimeout(() => setter(''), 2800);
  };

  const resetStaffCalc = () => {
    audioFX.playTick();
    setCalcFaction('red');
    setCalcTeamWon(true);
    setCalcBoardedSled(true);
    setCalcHonorStickers(0);
    setCalcCoins(0);
    setCalcGifts(0);
    setCalcLore(0);
    setCalcCoal(0);
    setCalcWokeSanta(false);
    setCalcRedNoseRed(false);
    setCalcRedNoseBlue(false);
  };

  const handleWipeAllPuzzlesTap = () => {
    if (!confirmWipe) {
      audioFX.playWarningTick();
      setConfirmWipe(true);
      return;
    }
    setConfirmWipe(false);
    PUZZLE_REGISTRY.forEach((p) => clearPuzzleSession(p.slug));
    PHYSICAL_PUZZLES.forEach((p) => clearPuzzleSession(p.slug));
    setWipeNotice(
      `已清除本機全部 ${PUZZLE_REGISTRY.length + PHYSICAL_PUZZLES.length} 個網頁＆實體謎題的 Cookie 與倒數／領獎紀錄！`,
    );
    audioFX.playTick();
  };

  if (!unlocked) {
    return (
      <div className="relative z-10 max-w-md mx-auto px-4 pt-10 pb-10">
        <div className="rounded-2xl pv-gold-card p-6 space-y-4">
          <div className="text-center space-y-1.5">
            <div className="text-xs font-bold text-gold-400 tracking-[0.2em]">🎄 STAFF ONLY・工作人員專屬入口</div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-gold-200 whitespace-nowrap">
              🎅 關主手冊 &amp; 司令台
            </h1>
            <ChristmasGarlandDivider />
            <p className="text-xs text-[#9bb8ab] leading-relaxed">
              僅限《聖誕極地山村》現場工作人員使用。請輸入工作人員專用 PIN 碼以進入控場台、中場反轉總控與機密手冊（登入狀態保留 12 小時）。
            </p>
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && tryLogin()}
              placeholder="輸入工作人員專用 PIN"
              className="flex-1 min-w-0 px-3.5 py-3 rounded-xl bg-pine-950 border border-gold-500/40 font-mono text-base text-white tracking-widest focus:outline-none focus:border-gold-300"
            />
            <button
              type="button"
              onClick={tryLogin}
              className="px-5 py-3 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-sm whitespace-nowrap shrink-0"
            >
              登入
            </button>
          </div>
          {pinErr && <div className="text-xs font-semibold text-rose-400 text-center">密碼錯誤，請向司令台確認工作人員 PIN</div>}
        </div>
      </div>
    );
  }

  const parsedSeed = Number(answerSeed.replace(/[^0-9]/g, ''));
  const activeBroadcastText = activeStep.phaseKind === 'twist' ? twistBroadcastText : activeStep.broadcastTemplate;

  return (
    <div className="relative z-10 max-w-lg mx-auto px-3.5 pt-4 pb-10 space-y-3.5">
      {/* Compact Sticky-Feel Staff Header: Mini Clock isolated on Row 1, Logout separated on Row 2 */}
      <div className="rounded-2xl pv-gold-card px-3.5 py-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-emerald-300 truncate">
              🎄 完整工作人員版・{activeStep.roundLabel}
            </div>
            <div className="text-sm font-extrabold text-gold-200 truncate">{activeStep.phaseLabel}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              setTab('clock');
            }}
            className={`min-h-[38px] px-3 py-1.5 rounded-xl font-mono text-xs font-extrabold border shrink-0 whitespace-nowrap ${
              clock.running
                ? remainingSec <= 60
                  ? 'bg-crimson-800 border-rose-400 text-white pv-urgent'
                  : 'bg-emerald-950/80 border-emerald-400 text-emerald-200'
                : 'bg-pine-950 border-gold-500/40 text-gold-200'
            }`}
          >
            {clock.running ? '▶' : '⏸'} {formatMMSS(remainingSec * 1000)}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              setTab('clock');
            }}
            className={`min-h-[34px] px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition-colors truncate ${
              twistUnlocked
                ? 'bg-crimson-800/80 border-gold-400/70 text-gold-200'
                : 'bg-pine-950/90 border-amber-400/50 text-amber-200'
            }`}
          >
            {twistUnlocked ? '⚡ 下半場已解封（點此控管）' : '🔒 R1–R2 公開版（點此解鎖 R3）'}
          </button>
          <button
            type="button"
            onClick={handleLogoutTap}
            className={`min-h-[34px] px-3 py-1 rounded-lg text-[11px] font-extrabold border shrink-0 whitespace-nowrap transition-colors ${
              confirmLogout
                ? 'bg-crimson-700 border-amber-300 text-white shadow'
                : 'bg-pine-900 border-pine-700 text-[#9bb8ab]'
            }`}
          >
            {confirmLogout ? '再點登出' : '登出'}
          </button>
        </div>
      </div>

      {/* 5 Mobile-Friendly Staff Tabs */}
      <div className="grid grid-cols-5 gap-1">
        {(
          [
            { id: 'handbook', label: '行動手冊', emoji: '🎯' },
            { id: 'clock', label: '回合倒數', emoji: '⏱️' },
            { id: 'dusk', label: '煙囪暗拍', emoji: '🏠' },
            { id: 'area', label: '據點佔點', emoji: '⚖️' },
            { id: 'tools', label: '正解/QR', emoji: '🔑' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              audioFX.playTick();
              setTab(t.id);
            }}
            className={`min-h-[48px] py-1.5 px-0.5 rounded-xl text-[11px] font-extrabold border flex flex-col items-center justify-center leading-tight ${
              tab === t.id
                ? 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                : 'bg-pine-900/90 text-[#b7cfc5] border-gold-500/25'
            }`}
          >
            <span className="text-sm">{t.emoji}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: STAFF 8-ROLE DYNAMIC HANDBOOK + SINGLE ROUND 3 TWIST CONTROL */}
      {tab === 'handbook' && (
        <div className="space-y-3">
          <Round3TwistControlCard
            twistUnlocked={twistUnlocked}
            awakenUrl={awakenUrl}
            twistBroadcastText={twistBroadcastText}
            qrDataUrl={qrDataUrl}
            onUnlockTwist={onUnlockTwist}
            onRelockTwist={onRelockTwist}
            onCopy={(text, notice) => void copyText(text, notice, 'clock')}
            copyNotice={clockCopied}
            compactDefaultCollapsed={activeStep.id !== 'r2-dawn' && activeStep.phaseKind !== 'twist'}
          />
          <StaffHandbookPanel
            liveStepIdx={clock.stepIdx}
            liveRemainingSec={remainingSec}
            liveClockRunning={clock.running}
            onJumpToClock={() => setTab('clock')}
            twistBroadcastText={twistBroadcastText}
          />
        </div>
      )}

      {/* TAB 2: GLOBAL ROUND COUNTDOWN CLOCK, ROUND 3 TWIST CONTROL & OMEN DRAWER */}
      {tab === 'clock' && (
        <section className="space-y-3">
          <div className="rounded-2xl pv-twist-card p-4 text-center space-y-3">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="px-2.5 py-1.5 rounded-lg bg-black/40 border border-gold-500/35 font-mono text-gold-300 whitespace-nowrap">
                預計 {activeStep.meetingClock}
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!clock.extendedDay40) return;
                    guardWhileRunning('day30', '切換為日間 30m', 'controls', () => commitToggleDayMode40(false));
                  }}
                  className={`min-h-[40px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold border whitespace-nowrap ${
                    pendingClockAction?.key === 'day30'
                      ? 'bg-amber-500 text-pine-950 border-amber-200'
                      : !clock.extendedDay40
                      ? 'bg-gold-400 text-pine-950 border-gold-200'
                      : 'bg-black/40 text-[#a5c1b5] border-white/15'
                  }`}
                >
                  日間30m
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (clock.extendedDay40) return;
                    guardWhileRunning('day40', '切換為會議 40m', 'controls', () => commitToggleDayMode40(true));
                  }}
                  className={`min-h-[40px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold border whitespace-nowrap ${
                    pendingClockAction?.key === 'day40'
                      ? 'bg-amber-500 text-pine-950 border-amber-200'
                      : clock.extendedDay40
                      ? 'bg-emerald-400 text-pine-950 border-emerald-200'
                      : 'bg-black/40 text-[#a5c1b5] border-white/15'
                  }`}
                >
                  會議40m
                </button>
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-rose-300">{activeStep.roundLabel}</div>
              <div className="text-lg font-extrabold text-gold-200">{activeStep.phaseLabel}</div>
            </div>

            <div
              className={`font-mono text-5xl font-extrabold tabular-nums tracking-wider ${
                remainingSec <= 60 && clock.running ? 'text-rose-400 pv-urgent' : 'text-white'
              }`}
            >
              {formatMMSS(remainingSec * 1000)}
            </div>

            <p className="text-xs text-[#d8c8d6] leading-relaxed">{activeStep.summary}</p>

            {/* Inline 2-tap running-clock guard banner */}
            {pendingClockAction && (
              <div className="rounded-xl bg-amber-950/90 border border-amber-400/70 px-3 py-2.5 text-left space-y-2">
                <div className="flex items-start gap-1.5 text-xs font-bold text-amber-100 leading-snug">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>⏸ 請先暫停倒數或再點一次確認切換（{pendingClockAction.label}）</span>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const action = pendingClockAction;
                      setPendingClockAction(null);
                      action.run();
                    }}
                    className="flex-1 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-amber-400 text-pine-950 text-xs font-extrabold"
                  >
                    確認切換
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setPendingClockAction(null);
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-black/40 border border-white/20 text-[#dceae3] text-xs font-bold"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}

            {/* Main Controls */}
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              <button
                type="button"
                disabled={clock.stepIdx === 0}
                onClick={() =>
                  guardWhileRunning('prev', '切回上一段', 'controls', () => commitSelectStep(clock.stepIdx - 1))
                }
                className={`min-h-[44px] rounded-xl border text-white flex items-center justify-center disabled:opacity-35 ${
                  pendingClockAction?.key === 'prev'
                    ? 'bg-amber-500 text-pine-950 border-amber-200'
                    : 'bg-black/40 border-white/15'
                }`}
                title="上一段"
                aria-label="上一段"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleClockRun}
                className={`col-span-2 min-h-[44px] rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 shadow ${
                  clock.running
                    ? 'bg-crimson-700 text-white border border-rose-300'
                    : 'bg-gold-400 text-pine-950'
                }`}
              >
                {clock.running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{clock.running ? '緊急暫停 (Freeze)' : '啟動本段倒數'}</span>
              </button>
              <button
                type="button"
                disabled={clock.stepIdx >= TIMELINE_STEPS.length - 1}
                onClick={() =>
                  guardWhileRunning('next', '切至下一段', 'controls', () => commitSelectStep(clock.stepIdx + 1))
                }
                className={`min-h-[44px] rounded-xl border text-white flex items-center justify-center disabled:opacity-35 ${
                  pendingClockAction?.key === 'next'
                    ? 'bg-amber-500 text-pine-950 border-amber-200'
                    : 'bg-black/40 border-white/15'
                }`}
                title="下一段"
                aria-label="下一段"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>

            {/* Time Adjustment + 2-Tap Reset */}
            <div className="grid grid-cols-3 gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => adjustClockSeconds(-60)}
                className="min-h-[44px] py-2 rounded-xl bg-black/35 border border-white/15 text-[#dceae3] font-bold active:scale-95"
              >
                − 1 分鐘
              </button>
              <button
                type="button"
                onClick={handleResetStepTap}
                className={`min-h-[44px] py-2 px-1 rounded-xl border font-extrabold flex items-center justify-center gap-1 transition-colors ${
                  confirmClockReset
                    ? 'bg-crimson-700 border-amber-300 text-white shadow'
                    : 'bg-black/35 border-white/15 text-gold-300'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span className="whitespace-nowrap">{confirmClockReset ? '⚠️ 再點重設' : '重設本段'}</span>
              </button>
              <button
                type="button"
                onClick={() => adjustClockSeconds(60)}
                className="min-h-[44px] py-2 rounded-xl bg-black/35 border border-white/15 text-[#dceae3] font-bold active:scale-95"
              >
                + 1 分鐘補時
              </button>
            </div>

            {/* One-tap Broadcast Template for Current Phase */}
            <button
              type="button"
              onClick={() => void copyText(activeBroadcastText, '已複製本段標準廣播稿！', 'clock')}
              className="w-full min-h-[44px] py-2 px-3 rounded-xl bg-pine-900 border border-gold-500/45 text-xs font-extrabold text-gold-200 flex items-center justify-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">一鍵複製【{activeStep.phaseLabel}】全場廣播稿</span>
            </button>
            {clockCopied && <div className="text-xs font-bold text-emerald-300">{clockCopied}</div>}
          </div>

          {/* Dedicated Staff-Controlled Round 3 Twist Master Panel */}
          <Round3TwistControlCard
            twistUnlocked={twistUnlocked}
            awakenUrl={awakenUrl}
            twistBroadcastText={twistBroadcastText}
            qrDataUrl={qrDataUrl}
            onUnlockTwist={onUnlockTwist}
            onRelockTwist={onRelockTwist}
            onCopy={(text, notice) => void copyText(text, notice, 'clock')}
            copyNotice={clockCopied}
          />

          {/* Omen Roller */}
          <div className="rounded-2xl pv-gold-card p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-gold-300">🌠 破曉「異星噩兆」隨機抽卡</span>
              <button
                type="button"
                onClick={() => {
                  const pick = OMEN_CARDS[Math.floor(Math.random() * OMEN_CARDS.length)];
                  setDrawnOmen(pick);
                  audioFX.playTwistReveal();
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-crimson-800 border border-rose-400/60 text-xs font-bold text-rose-100 whitespace-nowrap"
              >
                抽取 1 張噩兆
              </button>
            </div>
            {drawnOmen && (
              <div className="pv-pop-in rounded-xl bg-pine-950 border border-gold-400/50 p-3 text-xs space-y-2">
                <div className="font-extrabold text-gold-200">【異星噩兆：{drawnOmen.title}】</div>
                <div className="text-[#d7e8e0]">{drawnOmen.effect}</div>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      `🌠【極地山村・本輪異星噩兆：${drawnOmen.title}】\n${drawnOmen.effect}`,
                      '已複製異星噩兆廣播！',
                      'clock',
                    )
                  }
                  className="w-full min-h-[40px] py-2 rounded-lg bg-gold-400/20 border border-gold-400/50 text-gold-200 font-bold text-xs"
                >
                  📋 複製此噩兆廣播
                </button>
              </div>
            )}
          </div>

          {/* Full 18-Step Phase Picker (R1 to R4) */}
          <div className="rounded-2xl pv-gold-card p-3 space-y-2">
            <div className="text-xs font-bold text-gold-300 px-1">
              📋 第一至第四回合全流程跳轉（切換後自動同步本機行動手冊）
            </div>
            {pendingClockAction?.source === 'list' && (
              <div className="rounded-xl bg-amber-950/90 border border-amber-400/70 px-3 py-2 text-xs text-amber-100 font-bold flex items-center justify-between gap-2">
                <span>⏸ 請先暫停倒數或再點一次確認切換（{pendingClockAction.label}）</span>
                <button
                  type="button"
                  onClick={() => {
                    const action = pendingClockAction;
                    setPendingClockAction(null);
                    action.run();
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-400 text-pine-950 font-extrabold text-[11px] shrink-0 whitespace-nowrap"
                >
                  確認
                </button>
              </div>
            )}
            <div className="max-h-64 overflow-y-auto space-y-1.5">
              {TIMELINE_STEPS.map((st, i) => {
                const mins = clock.extendedDay40 && st.extendedDayMinutes ? st.extendedDayMinutes : st.defaultMinutes;
                const actionKey = `step-${i}`;
                const isPendingRow = pendingClockAction?.key === actionKey;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      if (i === clock.stepIdx) {
                        handleResetStepTap();
                        return;
                      }
                      guardWhileRunning(
                        actionKey,
                        `${st.roundLabel}・${st.phaseLabel}`,
                        'list',
                        () => commitSelectStep(i),
                      );
                    }}
                    className={`w-full min-h-[44px] text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 border ${
                      isPendingRow
                        ? 'bg-amber-500/25 border-amber-300 text-amber-100 font-extrabold'
                        : i === clock.stepIdx
                        ? 'bg-gold-400/20 border-gold-400 text-gold-200 font-extrabold'
                        : st.phaseKind === 'twist'
                        ? 'bg-crimson-900/45 border-rose-500/35 text-rose-200'
                        : 'bg-pine-950/75 border-transparent text-[#a5c1b5]'
                    }`}
                  >
                    <span className="truncate">
                      {isPendingRow ? '⚠️ 再點切換：' : ''}
                      {st.roundLabel}・{st.phaseLabel}
                    </span>
                    <span className="font-mono shrink-0 text-[11px]">
                      {st.meetingClock.split('–')[0]} ({mins}m)
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: CHIMNEY HOUSE DUSK AUCTION */}
      {tab === 'dusk' && <DuskAuctionPanel />}

      {/* TAB 4: DUAL-MODE AREA CONTROL SCOREBOARD */}
      {tab === 'area' && <AreaControlPanel />}

      {/* TAB 5: DECLUTTERED STAFF TOOLS (< 1200px default height) */}
      {tab === 'tools' && (
        <section className="space-y-3">
          {toolsCopied && (
            <div className="rounded-xl bg-emerald-950/85 border border-emerald-400/50 px-3 py-2 text-xs font-bold text-emerald-200 text-center">
              {toolsCopied}
            </div>
          )}

          {/* UNIFIED TOP CARD: 17-Puzzle Lookup + Live 4-Digit Seeded Answer + On-Demand QR */}
          {selectedDirectPuzzle && (
            <div className="rounded-2xl pv-gold-card p-3.5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="font-extrabold text-gold-200 text-sm flex items-center gap-1.5 min-w-0">
                  <QrCode className="w-4 h-4 text-gold-300 shrink-0" />
                  <span className="truncate">🔑 謎題正解・4位題號反推・即時 QR</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-pine-950 border border-gold-500/35 text-[10px] font-bold text-gold-300 shrink-0 whitespace-nowrap">
                  共 {allDirectPuzzles.length} 題
                </span>
              </div>

              {/* Category Filter Pills (min-h-[40px]) */}
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'all', label: `全部 (${allDirectPuzzles.length})` },
                    { id: 'web', label: `🌐 網頁 (${PUZZLE_REGISTRY.length})` },
                    { id: 'physical', label: `📄 實體 (${PHYSICAL_PUZZLES.length})` },
                  ] as const
                ).map((flt) => (
                  <button
                    key={flt.id}
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setDirectFilter(flt.id);
                      const nextList =
                        flt.id === 'all'
                          ? allDirectPuzzles
                          : allDirectPuzzles.filter((item) => item.kind === flt.id);
                      if (!nextList.some((item) => item.key === directKey) && nextList[0]) {
                        setDirectKey(nextList[0].key);
                      }
                    }}
                    className={`min-h-[40px] py-1.5 px-2 rounded-xl text-[11px] font-extrabold border whitespace-nowrap ${
                      directFilter === flt.id
                        ? 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                        : 'bg-pine-950/85 text-[#b7cfc5] border-gold-500/25'
                    }`}
                  >
                    {flt.label}
                  </button>
                ))}
              </div>

              {/* Unified Puzzle Picker */}
              <select
                aria-label="選擇謎題"
                value={selectedDirectPuzzle.key}
                onChange={(e) => {
                  audioFX.playTick();
                  setDirectKey(e.target.value);
                }}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-pine-950 border border-gold-500/40 text-xs font-bold text-white"
              >
                {filteredDirectPuzzles.map((item) => (
                  <option key={item.key} value={item.key}>
                    [{item.kind === 'web' ? '網頁' : '實體'}] {item.code}・{item.title}
                    {item.seeded ? '（4位題號反推）' : `（題碼 ${item.lookupCode}）`}
                  </option>
                ))}
              </select>

              {/* Selected Puzzle Metadata, Lookup Code, Seeded/Fixed Answer & Hints */}
              <div className="rounded-xl bg-black/40 border border-gold-500/35 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${
                        selectedDirectPuzzle.kind === 'web'
                          ? 'bg-sky-950/80 border-sky-400/50 text-sky-200'
                          : 'bg-amber-950/80 border-amber-400/50 text-amber-200'
                      }`}
                    >
                      {selectedDirectPuzzle.kind === 'web' ? '🌐 網頁機關' : '📄 實體題紙'}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-pine-950 border border-white/15 text-[10px] font-bold text-[#cfe2d9]">
                      {selectedDirectPuzzle.stage}・{selectedDirectPuzzle.category}
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-pine-950 border border-gold-500/35 font-mono text-[10px] text-gold-300">
                    {selectedDirectPuzzle.hashRoute}
                  </span>
                </div>

                {/* Lookup Code Row with Enlarged 36px Copy Button */}
                <div className="flex items-center justify-between gap-2 rounded-lg bg-pine-950/90 border border-gold-500/25 px-2.5 py-1.5">
                  <div className="text-[11px] min-w-0 truncate">
                    <span className="text-[#9bb8ab]">題碼：</span>
                    <span className="font-mono font-extrabold text-gold-200 tracking-wider">
                      {selectedDirectPuzzle.lookupCode}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        selectedDirectPuzzle.lookupCode,
                        `已複製題碼 ${selectedDirectPuzzle.lookupCode}！`,
                        'tools',
                      )
                    }
                    className="min-h-[36px] px-3 py-1 rounded-lg bg-white/10 border border-gold-500/30 text-[11px] font-extrabold text-gold-200 shrink-0 whitespace-nowrap"
                  >
                    複製題碼
                  </button>
                </div>

                {/* Live 4-Digit Seed Reverse Lookup (inline for seeded puzzles) OR Fixed Answer */}
                {selectedDirectPuzzle.seeded ? (
                  <div className="rounded-lg bg-pine-950/90 border border-emerald-500/40 p-2.5 space-y-2">
                    <div className="text-[11px] font-extrabold text-emerald-300">
                      🔑 4 位題號即時反推正解
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-gold-300 font-bold shrink-0">題號 #</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={answerSeed}
                        onChange={(e) => setAnswerSeed(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
                        placeholder="輸入 4 位數"
                        className="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 rounded-lg bg-black/50 border border-gold-500/45 font-mono text-sm font-bold text-gold-200 tracking-widest focus:outline-none focus:border-gold-300"
                      />
                      {answerSeed.length > 0 && (
                        <button
                          type="button"
                          aria-label="清除 4 位題號"
                          onClick={() => {
                            audioFX.playTick();
                            setAnswerSeed('');
                          }}
                          className="w-10 h-10 shrink-0 rounded-lg bg-pine-800 border border-white/15 text-[#cfe2d9] flex items-center justify-center"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {parsedSeed >= 1000 && parsedSeed <= 9999 ? (
                      <SeededAnswerPreview slug={selectedDirectPuzzle.slug} seed={parsedSeed} />
                    ) : (
                      <div className="text-xs text-rose-300 font-semibold">請輸入玩家畫面顯示之 1000–9999 數字題號</div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg bg-pine-950/85 border border-emerald-500/30 p-2.5 space-y-1">
                    <div className="text-[11px] font-extrabold text-emerald-300">
                      {selectedDirectPuzzle.kind === 'physical' ? '✅ 接受答案（不區分大小寫／全半形）' : '🔑 參考正解'}
                    </div>
                    <div className="text-xs font-bold text-white leading-relaxed break-words">
                      {selectedDirectPuzzle.answersText}
                    </div>
                  </div>
                )}

                {/* Compact Stuck Hints */}
                {selectedDirectPuzzle.gmHints.length > 0 ? (
                  <div className="rounded-lg bg-pine-950/75 border border-pine-800 p-2.5 space-y-1 text-[11px]">
                    <div className="font-bold text-gold-300">💡 卡關提示句</div>
                    {selectedDirectPuzzle.gmHints.map((h, i) => (
                      <div key={i} className="text-[#b5cdc3] leading-snug">
                        <span className="text-[#82a395]">{h.stuck} ➔ </span>
                        <span className="text-white">{h.tip}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  selectedDirectPuzzle.hintText && (
                    <div className="rounded-lg bg-pine-950/75 border border-pine-800 p-2.5 text-[11px] text-[#b5cdc3] leading-snug">
                      <span className="font-bold text-gold-300">💡 提示：</span>
                      <span>{selectedDirectPuzzle.hintText}</span>
                    </div>
                  )
                )}

                {/* One-Tap Open Link & Copy Full Link */}
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={selectedDirectPuzzle.hashRoute}
                    className="min-h-[44px] py-2.5 px-3 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>直接開啟題目</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        selectedDirectFullUrl,
                        `已複製【${selectedDirectPuzzle.code} ${selectedDirectPuzzle.title}】直達連結！`,
                        'tools',
                      )
                    }
                    className="min-h-[44px] py-2.5 px-3 rounded-xl bg-pine-950 border border-gold-500/45 text-gold-200 font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span>複製直達連結</span>
                  </button>
                </div>

                {/* On-Demand QR Code Toggle (closed by default so it doesn't eat 300px) */}
                <div className="space-y-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setShowDirectQr((v) => !v);
                    }}
                    className="w-full min-h-[40px] py-2 px-3 rounded-xl bg-pine-950/85 border border-gold-500/35 text-gold-200 font-bold text-xs flex items-center justify-between"
                  >
                    <span className="flex items-center gap-1.5">
                      <QrCode className="w-3.5 h-3.5 text-gold-300" />
                      <span>{showDirectQr ? '隱藏即時 QR Code' : '顯示即時 QR Code（供現場補掃）'}</span>
                    </span>
                    {showDirectQr ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>

                  {showDirectQr && (
                    <div className="space-y-2 pt-1">
                      <div className="rounded-lg bg-pine-950/85 border border-white/10 px-2.5 py-1.5 font-mono text-[10px] text-gold-200/90 break-all select-all">
                        {selectedDirectFullUrl}
                      </div>
                      {directQrUrl && (
                        <div className="flex flex-col items-center gap-2">
                          <div className="p-2.5 rounded-2xl bg-[#fffdf7] border-2 border-gold-400 shadow-lg">
                            <img
                              src={directQrUrl}
                              alt={`${selectedDirectPuzzle.code} ${selectedDirectPuzzle.title} 即時 QR Code`}
                              className={directLargeQr ? 'w-56 h-56 block' : 'w-36 h-36 block'}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              audioFX.playTick();
                              setDirectLargeQr((v) => !v);
                            }}
                            className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-lg bg-pine-950/85 border border-gold-500/40 text-[11px] font-bold text-gold-200"
                          >
                            {directLargeQr ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                            <span>{directLargeQr ? '縮小 QR 檢視' : '放大 QR 供現場隊員掃描'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* COLLAPSIBLE ACCORDION 1: Anti-Counterfeit Verifier Shortcut (closed by default) */}
          <div className="rounded-2xl pv-gold-card overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setShowVerifyAcc((v) => !v);
              }}
              className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-2 text-left"
            >
              <span className="font-extrabold text-gold-300 text-xs flex items-center gap-1.5 min-w-0">
                <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                <span className="truncate">🛡️ 防偽檢測器捷徑（#/verify）</span>
              </span>
              {showVerifyAcc ? <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" /> : <ChevronDown className="w-4 h-4 text-gold-300 shrink-0" />}
            </button>
            {showVerifyAcc && (
              <div className="px-4 pb-4 pt-2 border-t border-white/10 space-y-2.5">
                <p className="text-[#a5c1b5] leading-relaxed">
                  參加者介面已隱藏此工具（玩家須掃描實體道具卡 QR 才會進入）。工作人員可直接由以下捷徑開啟核查。
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <a
                    href="#/verify"
                    className="col-span-2 min-h-[44px] py-2.5 px-3 rounded-xl bg-emerald-500/90 text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>開啟證件防偽檢測器</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void copyText(verifyUrl, '已複製 #/verify 防偽檢測連結！', 'tools')}
                    className="min-h-[44px] py-2.5 px-2 rounded-xl bg-pine-950 border border-gold-500/40 text-gold-200 font-bold text-xs flex items-center justify-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span>複製網址</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* COLLAPSIBLE ACCORDION 2: 18:00 Story Bonuses & Full Final Settlement (closed by default) */}
          <div className="rounded-2xl pv-twist-card overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setShowSettlementAcc((v) => !v);
              }}
              className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-2 text-left"
            >
              <span className="font-extrabold text-gold-200 text-xs flex items-center gap-1.5 min-w-0">
                <Award className="w-4 h-4 text-gold-300 shrink-0" />
                <span className="truncate">🏆 18:00 關鍵劇情加分＆終局結算</span>
              </span>
              {showSettlementAcc ? <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" /> : <ChevronDown className="w-4 h-4 text-gold-300 shrink-0" />}
            </button>

            {showSettlementAcc && (
              <div className="px-4 pb-4 pt-2 border-t border-white/10 space-y-3">
                <div className="space-y-2">
                  {/* Bonus 1: Woke Santa (+15) */}
                  <div className="rounded-xl bg-black/35 border border-gold-500/30 p-2.5 space-y-1.5">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={secretClaims.santaClaimed}
                        onChange={(e) => setSecretClaims((prev) => ({ ...prev, santaClaimed: e.target.checked }))}
                        className="accent-[#dfb860] mt-0.5"
                      />
                      <div className="flex-1">
                        <div className="font-extrabold text-gold-200">
                          🎅 喚醒聖誕老人獲「聖誕之父的手令」<span className="text-emerald-300 ml-1">+15 分</span>
                        </div>
                        <div className="text-[11px] text-[#cbbec6]">
                          龐萬倫 202 店主密頒並蓋章；終局可強制逆轉 1 個據點歸屬。
                        </div>
                      </div>
                    </label>
                    {secretClaims.santaClaimed && (
                      <input
                        type="text"
                        value={secretClaims.santaHolder}
                        onChange={(e) => setSecretClaims((prev) => ({ ...prev, santaHolder: e.target.value }))}
                        placeholder="登記得獎玩家姓名／組別（方便 18:00 核對）"
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-pine-950/90 border border-gold-500/35 text-[11px] text-white"
                      />
                    )}
                  </div>

                  {/* Bonus 2 & 3: Red Nose Captain (+15 or +10, 1-of-1) */}
                  <div className="rounded-xl bg-black/35 border border-rose-400/30 p-2.5 space-y-2">
                    <div className="font-extrabold text-rose-200">
                      🔴 紅鼻子隊長覺醒（全場唯一・Inno 330 獄卒暗號「紅鼻歸隊」核實蓋章）
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setSecretClaims((prev) => ({ ...prev, redNoseMode: 'none' }))}
                        className={`min-h-[38px] py-1.5 px-1.5 rounded-lg border font-bold ${
                          secretClaims.redNoseMode === 'none'
                            ? 'bg-pine-900 border-white/40 text-white'
                            : 'bg-black/30 border-white/10 text-[#a5b5af]'
                        }`}
                      >
                        尚未覺醒
                      </button>
                      <button
                        type="button"
                        onClick={() => setSecretClaims((prev) => ({ ...prev, redNoseMode: 'from_red' }))}
                        className={`min-h-[38px] py-1.5 px-1.5 rounded-lg border font-bold ${
                          secretClaims.redNoseMode === 'from_red'
                            ? 'bg-crimson-800 border-gold-300 text-gold-100'
                            : 'bg-black/30 border-white/10 text-[#cbbec6]'
                        }`}
                      >
                        紅隊反水 +15
                      </button>
                      <button
                        type="button"
                        onClick={() => setSecretClaims((prev) => ({ ...prev, redNoseMode: 'from_blue' }))}
                        className={`min-h-[38px] py-1.5 px-1.5 rounded-lg border font-bold ${
                          secretClaims.redNoseMode === 'from_blue'
                            ? 'bg-navy-800 border-sky-300 text-sky-100'
                            : 'bg-black/30 border-white/10 text-[#cbbec6]'
                        }`}
                      >
                        藍隊覺醒 +10
                      </button>
                    </div>
                    {secretClaims.redNoseMode !== 'none' && (
                      <input
                        type="text"
                        value={secretClaims.redNoseHolder}
                        onChange={(e) => setSecretClaims((prev) => ({ ...prev, redNoseHolder: e.target.value }))}
                        placeholder="登記紅鼻子隊長玩家姓名／編號"
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-pine-950/90 border border-rose-400/35 text-[11px] text-white"
                      />
                    )}
                  </div>
                </div>

                {/* Expandable Staff Complete Settlement Calculator */}
                <div className="rounded-xl bg-pine-950/85 border border-gold-500/40 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setShowStaffCalc((v) => !v);
                    }}
                    className="w-full min-h-[44px] px-3 py-2.5 flex items-center justify-between text-xs font-extrabold text-gold-200"
                  >
                    <span className="flex items-center gap-1.5">
                      <Calculator className="w-4 h-4 text-gold-400 shrink-0" />
                      <span>🧮 終局個人結算小算盤（含秘密加分）</span>
                    </span>
                    {showStaffCalc ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                  </button>

                  {showStaffCalc && (
                    <div className="px-3 pb-3 pt-2 border-t border-white/10 space-y-2.5">
                      <div className="rounded-xl bg-black/45 border border-gold-400/45 p-2.5 text-center space-y-1">
                        <div className="text-[11px] text-[#a5c1b5]">最終個人結算分（含劇情加分 +{staffCalcRes.storyBonus}）</div>
                        <div className="font-mono text-3xl font-extrabold text-gold-200">
                          {staffCalcRes.finalScore} <span className="text-xs text-gold-400">分</span>
                        </div>
                        {staffCalcRes.penaltyApplied && (
                          <div className="text-[11px] text-amber-300">原始 {staffCalcRes.rawScore} × 60%（紅隊未登車 −40%）</div>
                        )}
                        <div className="text-[11px] font-bold text-emerald-300">{staffCalcRes.personalOutcome}</div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCalcFaction('red')}
                          className={`min-h-[40px] py-2 rounded-lg text-xs font-extrabold border ${
                            calcFaction === 'red'
                              ? 'bg-crimson-800 border-rose-400 text-white'
                              : 'bg-pine-900 border-pine-700 text-[#8ea99d]'
                          }`}
                        >
                          紅隊・壞細路
                        </button>
                        <button
                          type="button"
                          onClick={() => setCalcFaction('blue')}
                          className={`min-h-[40px] py-2 rounded-lg text-xs font-extrabold border ${
                            calcFaction === 'blue'
                              ? 'bg-navy-800 border-sky-400 text-white'
                              : 'bg-pine-900 border-pine-700 text-[#8ea99d]'
                          }`}
                        >
                          藍隊・好細路
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <label className="flex items-center gap-1.5 min-h-[40px] rounded-lg bg-black/35 border border-pine-700 px-2.5 py-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={calcTeamWon}
                            onChange={(e) => setCalcTeamWon(e.target.checked)}
                            className="accent-[#dfb860]"
                          />
                          <span>所屬陣營團隊勝</span>
                        </label>
                        {calcFaction === 'red' && (
                          <label className="flex items-center gap-1.5 min-h-[40px] rounded-lg bg-black/35 border border-pine-700 px-2.5 py-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={calcBoardedSled}
                              onChange={(e) => setCalcBoardedSled(e.target.checked)}
                              className="accent-[#dfb860]"
                            />
                            <span>成功登乘雪橇 (+8)</span>
                          </label>
                        )}
                      </div>

                      <div>
                        <StaffStepper label="金色榮譽貢獻貼紙" hint="每張 +2 分" value={calcHonorStickers} onChange={setCalcHonorStickers} />
                        <StaffStepper label="剩餘薑餅幣" hint="每枚 +1 分" value={calcCoins} onChange={setCalcCoins} />
                        <StaffStepper label="商店高階禮物卡" hint="每張 +3 分" value={calcGifts} onChange={setCalcGifts} />
                        <StaffStepper label="不同「失落村史」碎片" hint="≥3 張每張 +2 分" value={calcLore} onChange={setCalcLore} />
                        <StaffStepper label="負面「煤炭卡」" hint="每張 −5 分" value={calcCoal} onChange={setCalcCoal} />
                      </div>

                      <div className="pt-2 border-t border-pine-800 space-y-2 text-[11px]">
                        <div className="font-bold text-gold-300">工作人員核實蓋章加分</div>
                        <label className="flex items-center gap-2 cursor-pointer text-[#d2e4dc]">
                          <input
                            type="checkbox"
                            checked={calcWokeSanta}
                            onChange={(e) => setCalcWokeSanta(e.target.checked)}
                            className="accent-[#dfb860]"
                          />
                          <span>喚醒聖誕老人獲手令（+15 分）</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer text-[#d2e4dc]">
                          <input
                            type="checkbox"
                            checked={calcRedNoseRed}
                            onChange={(e) => {
                              setCalcRedNoseRed(e.target.checked);
                              if (e.target.checked) setCalcRedNoseBlue(false);
                            }}
                            className="accent-[#dfb860]"
                          />
                          <span>紅隊反水覺醒紅鼻子隊長（+15 分）</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer text-[#d2e4dc]">
                          <input
                            type="checkbox"
                            checked={calcRedNoseBlue}
                            onChange={(e) => {
                              setCalcRedNoseBlue(e.target.checked);
                              if (e.target.checked) setCalcRedNoseRed(false);
                            }}
                            className="accent-[#dfb860]"
                          />
                          <span>藍隊覺醒紅鼻子隊長（+10 分）</span>
                        </label>
                      </div>

                      <button
                        type="button"
                        onClick={resetStaffCalc}
                        className="w-full min-h-[40px] py-2 rounded-lg bg-pine-900 border border-pine-700 text-xs font-bold text-[#a5c1b5]"
                      >
                        重設算盤計算下一位玩家
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* COLLAPSIBLE ACCORDION 3: Print 38x38mm QR Sheet & Local Record Wipe (closed by default) */}
          <div className="rounded-2xl pv-gold-card overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setShowPrintWipeAcc((v) => !v);
              }}
              className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-2 text-left"
            >
              <span className="font-extrabold text-gold-300 text-xs flex items-center gap-1.5 min-w-0">
                <Printer className="w-4 h-4 text-gold-400 shrink-0" />
                <span className="truncate">🖨️ 38×38mm 列印總表＆紀錄清理</span>
              </span>
              {showPrintWipeAcc ? <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" /> : <ChevronDown className="w-4 h-4 text-gold-300 shrink-0" />}
            </button>

            {showPrintWipeAcc && (
              <div className="px-4 pb-4 pt-2 border-t border-white/10 space-y-3">
                <p className="text-[#a5c1b5] leading-relaxed">
                  所有關卡已按雙面 A4 題紙規格預先生成 300+ DPI PNG、SVG 及 A4 實寸列印頁（誤差修正 Level Q）。
                </p>
                <a
                  href="./qr/print-sheet.html"
                  target="_blank"
                  rel="noreferrer"
                  className="block w-full min-h-[44px] text-center py-3 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-sm"
                >
                  打開 38×38mm QR Code 列印總表 ↗
                </a>

                <div className="pt-2 border-t border-pine-800 space-y-2">
                  <div className="font-bold text-rose-300">本機測試紀錄清理（需雙擊確認防誤觸）</div>
                  <button
                    type="button"
                    onClick={handleWipeAllPuzzlesTap}
                    className={`w-full min-h-[44px] py-2.5 px-3 rounded-xl font-extrabold border transition-colors ${
                      confirmWipe
                        ? 'bg-crimson-700 border-amber-300 text-white shadow'
                        : 'bg-crimson-900/80 border-rose-400/50 text-rose-100'
                    }`}
                  >
                    {confirmWipe
                      ? '⚠️ 再點一次確認清除全部紀錄'
                      : `一鍵清除本機全部 ${PUZZLE_REGISTRY.length + PHYSICAL_PUZZLES.length} 題紀錄`}
                  </button>
                  {wipeNotice && <div className="text-emerald-300 font-semibold text-center">{wipeNotice}</div>}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

