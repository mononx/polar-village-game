import React, { useEffect, useMemo, useRef, useState } from 'react';
// @ts-expect-error qrcode has no bundled TypeScript declaration file
import QRCode from 'qrcode';
import { OMEN_CARDS } from '../data/lore';
import { STAFF_ROLES, TIMELINE_STEPS, type StaffRoleId, type TimelineStep } from '../data/handbook';
import { verifyGmPin } from '../lib/prng';
import { buildTwistUnlockUrl } from '../lib/staffSecrets';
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
import { BottomSheetModal } from '../components/ui/BottomSheetModal';
import {
  AlertTriangle,
  Award,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  Pause,
  Play,
  Printer,
  QrCode,
  RotateCcw,
  Settings,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';

const GM_SESSION_KEY = 'polar_gm_unlocked_v1';
const GM_UNLOCKED_UNTIL_KEY = 'polar_gm_unlocked_until_v1';
const GM_LOGIN_CD_UNTIL_KEY = 'polar_gm_login_cd_until_v1';
const GM_DRAWN_OMEN_KEY = 'polar_gm_drawn_omen_v1';
const GM_ACTIVE_TAB_KEY = 'polar_gm_active_tab_v1';
const STAFF_ROLE_STORAGE_KEY = 'polar_staff_selected_role_v1';
const STAFF_SHOW_ALL_TABS_KEY = 'polar_staff_show_all_tabs_v1';
const GM_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const GM_LOGIN_MAX_ATTEMPTS = 3;
const GM_LOGIN_LOCKOUT_MS = 5000;
const SECRET_CLAIMS_STORAGE_KEY = 'polar_staff_secret_claims_v1';
const ANSWER_VEIL_AUTO_HIDE_SEC = 25;

const GM_BACKUP_KEYS = [
  'polar_village_live_clock_v1',
  'polar_gm_dusk_auctions_v2',
  'polar_gm_dusk_active_night_v1',
  'polar_gm_checkpoints_v1',
  'polar_gm_area_log_v1',
  'polar_gm_total_stickers_v1',
  'polar_gm_drawn_omen_v1',
  'polar_staff_secret_claims_v1',
  'polar_gm_area_mode_v1',
  'polar_gm_area_decree_v1',
  'polar_gm_area_decree_target_v1',
] as const;

type GmTab = 'handbook' | 'clock' | 'dusk' | 'area' | 'tools';
type DirectPuzzleKind = 'all' | 'web' | 'physical';
type GmModalId = 'steps' | 'omen' | 'twist' | 'puzzleQr' | 'settlement' | 'verify' | 'settings' | null;

const ALL_GM_TABS: readonly { id: GmTab; label: string; emoji: string }[] = [
  { id: 'handbook', label: '我的任務', emoji: '🎯' },
  { id: 'clock', label: '全場計時', emoji: '⏱️' },
  { id: 'dusk', label: '煙囪暗拍', emoji: '🏠' },
  { id: 'area', label: '據點佔領', emoji: '⚖️' },
  { id: 'tools', label: '查答案', emoji: '🔍' },
];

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

function formatStaffStepPill(step: TimelineStep): string {
  if (step.phaseKind === 'twist') return '中場反轉・真相揭曉';
  const roundMap: Record<TimelineStep['roundId'], string> = {
    r1: '第一回合',
    r2: '第二回合',
    twist: '中場反轉',
    r3: '第三回合',
    r4: '第四回合',
  };
  const phaseMap: Record<TimelineStep['phaseKind'], string> = {
    day: '日間',
    dusk1: '黃昏 1',
    dusk2: '黃昏 2',
    night: '夜間',
    dawn: '破曉',
    twist: '真相揭曉',
    final1: '終局前半',
    final2: '終局後半',
  };
  return `${roundMap[step.roundId]}・${phaseMap[step.phaseKind]}`;
}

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

function loadSavedStaffRole(): StaffRoleId {
  try {
    const saved = localStorage.getItem(STAFF_ROLE_STORAGE_KEY) as StaffRoleId | null;
    if (saved && STAFF_ROLES.some((r) => r.id === saved)) return saved;
  } catch {
    // ignore
  }
  return 'command';
}

function loadLoginCdUntil(): number {
  try {
    const raw = localStorage.getItem(GM_LOGIN_CD_UNTIL_KEY);
    if (raw) {
      const until = Number(raw);
      if (Number.isFinite(until) && until > Date.now()) {
        return until;
      }
      localStorage.removeItem(GM_LOGIN_CD_UNTIL_KEY);
    }
  } catch {
    // ignore
  }
  return 0;
}

function loadSavedOmen(): (typeof OMEN_CARDS)[number] | null {
  try {
    const raw = localStorage.getItem(GM_DRAWN_OMEN_KEY);
    if (!raw) return null;
    const directMatch = OMEN_CARDS.find((c) => c.id === raw);
    if (directMatch) return directMatch;
    const parsed = JSON.parse(raw) as Partial<(typeof OMEN_CARDS)[number]>;
    if (parsed && typeof parsed === 'object') {
      const matched = OMEN_CARDS.find((c) => c.id === parsed.id || c.title === parsed.title);
      if (matched) return matched;
    }
  } catch {
    // ignore
  }
  return null;
}

function loadSecretClaims(): SecretClaimState {
  try {
    const raw = localStorage.getItem(SECRET_CLAIMS_STORAGE_KEY);
    if (raw) return { ...DEFAULT_SECRET_CLAIMS, ...(JSON.parse(raw) as Partial<SecretClaimState>) };
  } catch {
    // ignore
  }
  return DEFAULT_SECRET_CLAIMS;
}

function loadShowAllTabs(): boolean {
  try {
    return localStorage.getItem(STAFF_SHOW_ALL_TABS_KEY) === '1';
  } catch {
    return false;
  }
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
    width: 280,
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
      <div className="text-[11px] text-[#9bb8ab]">{hint}</div>
    </div>
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        aria-label={`${label} 減 1`}
        onClick={() => {
          audioFX.playTick();
          onChange(Math.max(0, value - 1));
        }}
        className="w-11 h-11 rounded-lg bg-pine-800 text-white font-extrabold text-base active:scale-95 flex items-center justify-center"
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
        className="w-12 h-11 px-1 rounded-lg bg-pine-950/90 border border-white/15 text-center font-mono font-extrabold text-sm text-gold-200 focus:outline-none focus:border-gold-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button
        type="button"
        aria-label={`${label} 加 1`}
        onClick={() => {
          audioFX.playTick();
          onChange(value + 1);
        }}
        className="w-11 h-11 rounded-lg bg-gold-400 text-pine-950 font-extrabold text-base active:scale-95 flex items-center justify-center"
      >
        +
      </button>
    </div>
  </div>
);

export const GmDashboardPage: React.FC<GmDashboardPageProps> = ({
  twistUnlocked,
  onUnlockTwist,
  onRelockTwist,
}) => {
  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState<boolean>(isGmSessionUnlocked);
  const [pinErr, setPinErr] = useState(false);
  const [wrongPinCount, setWrongPinCount] = useState(0);
  const [loginCdUntil, setLoginCdUntil] = useState<number>(loadLoginCdUntil);
  const [loginNowMs, setLoginNowMs] = useState<number>(() => Date.now());
  const [tab, setTab] = useState<GmTab>(loadSavedGmTab);
  const [roleId, setRoleId] = useState<StaffRoleId>(loadSavedStaffRole);
  const [showAllTabs, setShowAllTabs] = useState<boolean>(loadShowAllTabs);
  const [activeModal, setActiveModal] = useState<GmModalId>(null);

  // Persistent Wall-Clock Global Round/Phase Timer
  const [clock, setClock] = useState<LiveClockState>(() => loadLiveClock());
  const [remainingSec, setRemainingSec] = useState<number>(() => computeRemainingSec(loadLiveClock()));
  const [drawnOmen, setDrawnOmen] = useState<(typeof OMEN_CARDS)[number] | null>(loadSavedOmen);
  const [copyToast, setCopyToast] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showTwistPreview, setShowTwistPreview] = useState(false);

  // 2-Tap Confirmation Guards
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [confirmClockReset, setConfirmClockReset] = useState(false);
  const [pendingClockAction, setPendingClockAction] = useState<PendingClockAction | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);

  // JSON Backup & Restore state
  const [backupJsonInput, setBackupJsonInput] = useState('');
  const [backupNotice, setBackupNotice] = useState('');
  const [backupError, setBackupError] = useState('');
  const [restoreRevision, setRestoreRevision] = useState(0);

  // Wake Lock & single-fire 60s warning chime refs
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const prevRemRef = useRef<number>(remainingSec);
  const warnedStepKeyRef = useRef<string>('');

  // Unified Puzzle Answer / Seeded Reverse-Lookup / Instant QR + Privacy Veil state
  const [answerSeed, setAnswerSeed] = useState('4829');
  const [wipeNotice, setWipeNotice] = useState('');
  const [directFilter, setDirectFilter] = useState<DirectPuzzleKind>('all');
  const [directKey, setDirectKey] = useState<string>(() => `web:${PUZZLE_REGISTRY[0]?.slug ?? 'tao-r1-1'}`);
  const [directQrUrl, setDirectQrUrl] = useState<string>('');
  const [answerRevealed, setAnswerRevealed] = useState(false);
  const [answerPinned, setAnswerPinned] = useState(false);
  const [answerHideLeftSec, setAnswerHideLeftSec] = useState(ANSWER_VEIL_AUTO_HIDE_SEC);

  // Staff-only secret bonus tracker (event-day 1-of-1 claim log)
  const [secretClaims, setSecretClaims] = useState<SecretClaimState>(loadSecretClaims);

  // Staff-only full final settlement calculator (includes secret stamped bonuses)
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
  const awakenUrl = useMemo(() => buildTwistUnlockUrl(), []);
  const verifyUrl = useMemo(() => `${baseUrl}#/verify`, [baseUrl]);
  const twistBroadcastText = useMemo(() => buildTwistBroadcast(awakenUrl), [awakenUrl]);

  const visibleTabs = useMemo(() => {
    if (roleId === 'command' || showAllTabs) {
      return ALL_GM_TABS;
    }
    const tabMap = new Map(ALL_GM_TABS.map((t) => [t.id, t]));
    if (roleId === 'cp_upper' || roleId === 'cp_lower') {
      const ids: GmTab[] =
        twistUnlocked || clock.stepIdx >= 10
          ? ['handbook', 'tools', 'dusk', 'area']
          : ['handbook', 'tools', 'dusk'];
      return ids.map((id) => tabMap.get(id)!);
    }
    return (['handbook', 'tools'] as const).map((id) => tabMap.get(id)!);
  }, [roleId, showAllTabs, twistUnlocked, clock.stepIdx]);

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

  const hideAnswerVeil = () => {
    setAnswerRevealed(false);
    setAnswerPinned(false);
    setAnswerHideLeftSec(ANSWER_VEIL_AUTO_HIDE_SEC);
  };

  const revealAnswerVeil = () => {
    audioFX.playTick();
    setAnswerRevealed(true);
    setAnswerPinned(false);
    setAnswerHideLeftSec(ANSWER_VEIL_AUTO_HIDE_SEC);
  };

  const handleJumpToClock = () => {
    audioFX.playTick();
    if (roleId !== 'command' && !showAllTabs) {
      setShowAllTabs(true);
    }
    setTab('clock');
  };

  // Persist active tab, selected role, and showAllTabs across navigation
  useEffect(() => {
    try {
      localStorage.setItem(GM_ACTIVE_TAB_KEY, tab);
    } catch {
      // ignore
    }
  }, [tab]);

  useEffect(() => {
    try {
      localStorage.setItem(STAFF_ROLE_STORAGE_KEY, roleId);
    } catch {
      // ignore
    }
  }, [roleId]);

  useEffect(() => {
    try {
      localStorage.setItem(STAFF_SHOW_ALL_TABS_KEY, showAllTabs ? '1' : '0');
    } catch {
      // ignore
    }
  }, [showAllTabs]);

  // Gracefully switch to 'handbook' if current tab is not in the visible subset
  useEffect(() => {
    if (!visibleTabs.some((t) => t.id === tab)) {
      setTab('handbook');
    }
  }, [visibleTabs, tab]);

  // Auto-re-veil answer when leaving the 查答案 tab
  useEffect(() => {
    if (tab !== 'tools') {
      setAnswerRevealed(false);
      setAnswerPinned(false);
      setAnswerHideLeftSec(ANSWER_VEIL_AUTO_HIDE_SEC);
    }
  }, [tab]);

  // 25-second auto-re-veil countdown while revealed and unpinned
  useEffect(() => {
    if (!answerRevealed || answerPinned) return;
    if (answerHideLeftSec <= 0) {
      setAnswerRevealed(false);
      setAnswerPinned(false);
      setAnswerHideLeftSec(ANSWER_VEIL_AUTO_HIDE_SEC);
      return;
    }
    const id = window.setTimeout(() => {
      setAnswerHideLeftSec((prev) => prev - 1);
    }, 1000);
    return () => window.clearTimeout(id);
  }, [answerRevealed, answerPinned, answerHideLeftSec]);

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
    if (!confirmRestore) return;
    const id = window.setTimeout(() => setConfirmRestore(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmRestore]);

  useEffect(() => {
    if (loginCdUntil <= 0) return;
    const now = Date.now();
    setLoginNowMs(now);
    if (loginCdUntil <= now) {
      setLoginCdUntil(0);
      try {
        localStorage.removeItem(GM_LOGIN_CD_UNTIL_KEY);
      } catch {
        // ignore
      }
      return;
    }
    const id = window.setInterval(() => {
      const tickNow = Date.now();
      setLoginNowMs(tickNow);
      if (tickNow >= loginCdUntil) {
        setLoginCdUntil(0);
        try {
          localStorage.removeItem(GM_LOGIN_CD_UNTIL_KEY);
        } catch {
          // ignore
        }
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [loginCdUntil]);

  useEffect(() => {
    try {
      if (drawnOmen) {
        localStorage.setItem(GM_DRAWN_OMEN_KEY, JSON.stringify(drawnOmen));
      } else {
        localStorage.removeItem(GM_DRAWN_OMEN_KEY);
      }
    } catch {
      // ignore
    }
  }, [drawnOmen]);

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
    if (activeModal !== 'puzzleQr' || !selectedDirectFullUrl) {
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
  }, [activeModal, selectedDirectFullUrl]);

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

  const openModal = (id: Exclude<GmModalId, null>) => {
    audioFX.unlock();
    audioFX.playTick();
    setActiveModal(id);
  };

  const closeModal = () => {
    setActiveModal(null);
    setConfirmLogout(false);
    setConfirmWipe(false);
    setConfirmRestore(false);
    setBackupError('');
  };

  const loginCdLeftSec = loginCdUntil > loginNowMs ? Math.ceil((loginCdUntil - loginNowMs) / 1000) : 0;

  const tryLogin = () => {
    audioFX.unlock();
    const now = Date.now();
    if (loginCdUntil > now) {
      setLoginNowMs(now);
      audioFX.playError();
      return;
    }
    if (verifyGmPin(pin)) {
      setPinErr(false);
      setWrongPinCount(0);
      setLoginCdUntil(0);
      setUnlocked(true);
      try {
        localStorage.removeItem(GM_LOGIN_CD_UNTIL_KEY);
        sessionStorage.setItem(GM_SESSION_KEY, '1');
        localStorage.setItem(GM_UNLOCKED_UNTIL_KEY, String(now + GM_SESSION_TTL_MS));
      } catch {
        // ignore
      }
      audioFX.playTick();
    } else {
      const nextWrong = wrongPinCount + 1;
      setPinErr(true);
      audioFX.playError();
      if (nextWrong >= GM_LOGIN_MAX_ATTEMPTS) {
        const until = now + GM_LOGIN_LOCKOUT_MS;
        setWrongPinCount(0);
        setLoginCdUntil(until);
        setLoginNowMs(now);
        setPin('');
        try {
          localStorage.setItem(GM_LOGIN_CD_UNTIL_KEY, String(until));
        } catch {
          // ignore
        }
      } else {
        setWrongPinCount(nextWrong);
      }
    }
  };

  const handleLogoutTap = () => {
    if (!confirmLogout) {
      audioFX.playWarningTick();
      setConfirmLogout(true);
      return;
    }
    setConfirmLogout(false);
    setActiveModal(null);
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
  const currentStepPill = formatStaffStepPill(activeStep);

  const commitSelectStep = (nextIdx: number, closeStepsModal = false) => {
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
    if (closeStepsModal) {
      setActiveModal(null);
    }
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

  const copyText = async (text: string, notice: string) => {
    audioFX.playTick();
    try {
      await navigator.clipboard.writeText(text);
      setCopyToast(notice);
    } catch {
      setCopyToast('複製失敗，請長按文字手動複製');
    }
    window.setTimeout(() => setCopyToast(''), 2800);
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
      `已重設這部手機全部 ${PUZZLE_REGISTRY.length + PHYSICAL_PUZZLES.length} 道題目的測試與領獎紀錄！`,
    );
    audioFX.playTick();
  };

  const handleCopyBackupSnapshot = async () => {
    audioFX.playTick();
    setBackupError('');
    const data: Record<string, string | null> = {};
    try {
      for (const key of GM_BACKUP_KEYS) {
        data[key] = localStorage.getItem(key);
      }
    } catch {
      // ignore
    }
    const payload = JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        data,
      },
      null,
      2,
    );
    try {
      await navigator.clipboard.writeText(payload);
      setBackupNotice('已複製全部控場資料 JSON 快照！可直接貼到備用工作人員手機還原。');
    } catch {
      setBackupJsonInput(payload);
      setBackupNotice('瀏覽器未授權剪貼簿，已將快照填入下方文字框，請全選複製。');
    }
  };

  const handleRestoreBackupTap = () => {
    setBackupError('');
    const trimmed = backupJsonInput.trim();
    if (!trimmed) {
      audioFX.playError();
      setBackupError('請先貼上備份 JSON 快照再進行還原。');
      return;
    }

    let parsedMap: Record<string, unknown> | null = null;
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
          parsedMap = obj.data as Record<string, unknown>;
        } else {
          parsedMap = obj;
        }
      }
    } catch {
      parsedMap = null;
    }

    const matchedKeys = parsedMap
      ? GM_BACKUP_KEYS.filter((k) => Object.prototype.hasOwnProperty.call(parsedMap, k))
      : [];

    if (!parsedMap || matchedKeys.length === 0) {
      audioFX.playError();
      setConfirmRestore(false);
      setBackupError('JSON 格式無效或不含任何控場備份欄位，請確認貼上完整快照。');
      return;
    }

    if (!confirmRestore) {
      audioFX.playWarningTick();
      setConfirmRestore(true);
      return;
    }

    setConfirmRestore(false);
    let restoredCount = 0;
    try {
      for (const key of GM_BACKUP_KEYS) {
        if (!Object.prototype.hasOwnProperty.call(parsedMap, key)) continue;
        const val = parsedMap[key];
        if (val === null || val === undefined) {
          localStorage.removeItem(key);
        } else if (typeof val === 'string') {
          localStorage.setItem(key, val);
          restoredCount += 1;
        } else {
          localStorage.setItem(key, JSON.stringify(val));
          restoredCount += 1;
        }
      }
    } catch {
      audioFX.playError();
      setBackupError('寫入本機儲存空間失敗，請確認未開啟無痕模式或空間足夠。');
      return;
    }

    const nextClock = loadLiveClock();
    setClock(nextClock);
    setRemainingSec(computeRemainingSec(nextClock));
    setDrawnOmen(loadSavedOmen());
    setSecretClaims(loadSecretClaims());
    setRestoreRevision((n) => n + 1);
    setBackupJsonInput('');
    setBackupNotice(`✅ 已還原 ${restoredCount} 項控場資料（計時、暗拍、據點、貼紙、事件卡與加分備忘均已同步）！`);
    audioFX.playVictory();
  };

  if (!unlocked) {
    return (
      <div className="relative z-10 max-w-md mx-auto px-4 pt-10 pb-10">
        <div className="rounded-2xl pv-gold-card pv-hero-plaque p-6 space-y-4">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 mx-auto rounded-2xl pv-well border border-gold-400/40 flex items-center justify-center text-gold-300">
              <Lock className="w-5 h-5" />
            </div>
            <div className="text-[11px] font-mono font-bold text-gold-300/90 tracking-[0.2em]">
              工作人員專用入口
            </div>
            <h1 className="font-serif text-xl sm:text-2xl font-extrabold text-gold-200 tracking-wide whitespace-nowrap">
              工作人員控場台
            </h1>
            <ChristmasGarlandDivider />
            <p className="text-xs text-[#b8d1c6] leading-relaxed">
              僅限《聖誕極地山村》現場工作人員使用。請輸入工作人員密碼以查看任務清單、全場計時與各題答案（登入後保留 12 小時）。
            </p>
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              disabled={loginCdLeftSec > 0}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && tryLogin()}
              placeholder={loginCdLeftSec > 0 ? `請等待 ${loginCdLeftSec} 秒…` : '請輸入工作人員密碼'}
              className="flex-1 min-w-0 min-h-[50px] px-3.5 py-2.5 rounded-xl pv-well border border-gold-500/40 font-mono text-base text-white tracking-[0.2em] placeholder:font-sans placeholder:tracking-normal placeholder:text-sm placeholder:text-[#658779] focus:outline-none focus:border-gold-300 disabled:opacity-50"
            />
            <button
              type="button"
              disabled={loginCdLeftSec > 0}
              onClick={tryLogin}
              className="min-h-[50px] px-5 py-2.5 rounded-xl pv-btn-brass font-extrabold text-sm whitespace-nowrap shrink-0 disabled:opacity-45"
            >
              {loginCdLeftSec > 0 ? `${loginCdLeftSec}s` : '登入'}
            </button>
          </div>
          {loginCdLeftSec > 0 ? (
            <div className="rounded-xl bg-amber-950/75 border border-amber-400/45 px-3 py-2 text-xs font-bold text-amber-200 text-center">
              ⏳ 密碼連續錯誤已達 3 次，請等待 {loginCdLeftSec} 秒後再試
            </div>
          ) : (
            pinErr && (
              <div className="rounded-xl bg-crimson-900/75 border border-rose-400/50 px-3 py-2 text-xs font-semibold text-rose-200 text-center">
                密碼錯誤，請向總控確認工作人員密碼
              </div>
            )
          )}
        </div>
      </div>
    );
  }

  const parsedSeed = Number(answerSeed.replace(/[^0-9]/g, ''));
  const activeBroadcastText = activeStep.phaseKind === 'twist' ? twistBroadcastText : activeStep.broadcastTemplate;
  const clockProgressPct = fullStepSec > 0 ? Math.min(100, Math.max(0, (remainingSec / fullStepSec) * 100)) : 0;

  return (
    <div className="relative z-10 max-w-lg mx-auto px-3.5 pt-3.5 pb-10 space-y-3">
      {/* 1. Clean, Zero-Truncation Cockpit Top Bar */}
      <header
        className={`rounded-2xl ${twistUnlocked ? 'pv-twist-card' : 'pv-gold-card'} px-3.5 py-3 flex items-center justify-between gap-2.5`}
      >
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-serif text-[15px] font-extrabold text-gold-200 leading-tight tracking-wide whitespace-nowrap">
              工作人員控場台
            </span>
            {twistUnlocked && (
              <span className="px-2 py-0.5 rounded-full bg-crimson-800/85 border border-rose-400/55 text-[10px] font-extrabold text-rose-100 whitespace-nowrap">
                下半場
              </span>
            )}
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/40 border border-gold-500/35 text-[11px] font-extrabold text-[#e4f2eb] whitespace-nowrap">
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full ${
                clock.running ? 'bg-emerald-400 pv-live-dot' : 'bg-gold-400/75'
              }`}
            />
            <span>{currentStepPill}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleJumpToClock}
          aria-label="前往全場計時"
          className={`min-h-[44px] px-3.5 py-1.5 rounded-xl font-mono tabular-nums text-xs font-extrabold border shrink-0 whitespace-nowrap active:scale-95 transition-transform flex items-center gap-1.5 ${
            clock.running
              ? remainingSec <= 60
                ? 'bg-crimson-800 border-rose-400 text-white pv-urgent'
                : 'bg-emerald-950/85 border-emerald-400/70 text-emerald-200'
              : 'pv-well border-gold-500/40 text-gold-200'
          }`}
        >
          <span>{clock.running ? '▶' : '⏸'}</span>
          <span className="text-sm">{formatMMSS(remainingSec * 1000)}</span>
        </button>
      </header>

      {/* 2. Role & Phase-Aware Staff Tabs + Optional All-Tools Toggle */}
      <div className="space-y-1.5">
        <div className="flex items-stretch gap-1.5">
          <nav
            aria-label="工作人員功能分頁"
            className={`flex-1 grid gap-1 p-1 rounded-2xl ${twistUnlocked ? 'pv-twist-well' : 'pv-well'} ${
              visibleTabs.length === 5
                ? 'grid-cols-5'
                : visibleTabs.length === 4
                ? 'grid-cols-4'
                : visibleTabs.length === 3
                ? 'grid-cols-3'
                : 'grid-cols-2'
            }`}
          >
            {visibleTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  setTab(t.id);
                }}
                className={`min-h-[48px] py-1.5 px-0.5 rounded-xl text-[11px] font-extrabold border flex flex-col items-center justify-center leading-tight whitespace-nowrap transition-all active:scale-95 ${
                  tab === t.id
                    ? 'bg-gold-400 text-pine-950 border-gold-200 shadow-sm'
                    : 'bg-transparent text-[#bdd6cb] border-transparent hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <span className="text-sm leading-none">{t.emoji}</span>
                <span className="mt-1">{t.label}</span>
              </button>
            ))}
          </nav>

          {roleId !== 'command' && !showAllTabs && (
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setShowAllTabs(true);
              }}
              className="min-h-[44px] px-2.5 py-1.5 rounded-2xl pv-btn-ghost text-[11px] font-extrabold shrink-0 flex items-center justify-center whitespace-nowrap"
            >
              ＋ 全部工具
            </button>
          )}
        </div>

        {roleId !== 'command' && showAllTabs && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setShowAllTabs(false);
              }}
              className="min-h-[36px] px-3 py-1 rounded-xl pv-well border border-gold-500/30 text-[11px] font-bold text-[#b8d3c7] active:scale-95"
            >
              ↺ 收合為本崗位常用分頁
            </button>
          </div>
        )}
      </div>

      {/* Global Copy Feedback Toast */}
      {copyToast && (
        <div
          role="status"
          className="rounded-xl bg-emerald-950/92 border border-emerald-400/65 px-3.5 py-2.5 text-xs font-extrabold text-emerald-100 text-center shadow-lg pv-pop-in"
        >
          ✓ {copyToast}
        </div>
      )}

      {/* TAB 1: 我的任務 */}
      {tab === 'handbook' && (
        <StaffHandbookPanel
          roleId={roleId}
          onChangeRole={setRoleId}
          liveStepIdx={clock.stepIdx}
          liveRemainingSec={remainingSec}
          liveClockRunning={clock.running}
          onJumpToClock={handleJumpToClock}
          onOpenTwistModal={() => openModal('twist')}
          twistBroadcastText={twistBroadcastText}
        />
      )}

      {/* TAB 2: 全場計時 (Outdoor Cockpit Focus + Progress Track + 3 Pop-Up Triggers) */}
      {tab === 'clock' && (
        <section className="space-y-3">
          <div className="rounded-2xl pv-twist-card pv-hero-plaque p-4 text-center space-y-3.5">
            {/* Schedule & Day Duration Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg pv-twist-well font-mono text-[11px] text-gold-300 whitespace-nowrap">
                預計 {activeStep.meetingClock}
              </span>
              <div className="flex gap-1 p-0.5 rounded-xl pv-twist-well shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!clock.extendedDay40) return;
                    guardWhileRunning('day30', '切換為日間 30 分鐘', 'controls', () => commitToggleDayMode40(false));
                  }}
                  className={`min-h-[38px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
                    pendingClockAction?.key === 'day30'
                      ? 'bg-amber-500 text-pine-950 border-amber-200'
                      : !clock.extendedDay40
                      ? 'bg-gold-400 text-pine-950 border-gold-200'
                      : 'border-transparent text-[#b5cdc3]'
                  }`}
                >
                  日間 30 分鐘
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (clock.extendedDay40) return;
                    guardWhileRunning('day40', '切換為日間 40 分鐘', 'controls', () => commitToggleDayMode40(true));
                  }}
                  className={`min-h-[38px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
                    pendingClockAction?.key === 'day40'
                      ? 'bg-amber-500 text-pine-950 border-amber-200'
                      : clock.extendedDay40
                      ? 'bg-emerald-400 text-pine-950 border-emerald-200'
                      : 'border-transparent text-[#b5cdc3]'
                  }`}
                >
                  日間 40 分鐘
                </button>
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="text-xs font-bold text-rose-300 tracking-wide">{activeStep.roundLabel}</div>
              <div className="font-serif text-xl font-extrabold text-gold-200 leading-snug tracking-wide">
                {activeStep.phaseLabel}
              </div>
            </div>

            {/* High-Contrast Recessed Timer Readout + Live Progress Bar */}
            <div className="rounded-2xl pv-twist-well px-4 py-4 space-y-3">
              <div
                className={`font-mono text-[52px] leading-none font-extrabold tabular-nums tracking-wider ${
                  remainingSec <= 60 && clock.running ? 'text-rose-400 pv-urgent' : 'text-[#f5f3ea]'
                }`}
              >
                {formatMMSS(remainingSec * 1000)}
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-500 ease-linear ${
                    remainingSec <= 60
                      ? 'bg-gradient-to-r from-rose-500 to-amber-400'
                      : clock.running
                      ? 'bg-gradient-to-r from-emerald-400 to-gold-300'
                      : 'bg-gold-400/75'
                  }`}
                  style={{ width: `${clockProgressPct}%` }}
                />
              </div>
            </div>

            <p className="text-xs text-[#e2d3df] leading-relaxed">{activeStep.summary}</p>

            {/* Inline 2-tap running-clock guard banner */}
            {pendingClockAction && pendingClockAction.source === 'controls' && (
              <div className="rounded-xl bg-amber-950/90 border border-amber-400/70 px-3 py-2.5 text-left space-y-2 pv-pop-in">
                <div className="flex items-start gap-1.5 text-xs font-bold text-amber-100 leading-snug">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>倒數進行中，再點一次確認切換（{pendingClockAction.label}）</span>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const action = pendingClockAction;
                      setPendingClockAction(null);
                      action.run();
                    }}
                    className="flex-1 min-h-[42px] px-2.5 py-1.5 rounded-lg bg-amber-400 text-pine-950 text-xs font-extrabold"
                  >
                    確認切換
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setPendingClockAction(null);
                    }}
                    className="min-h-[42px] px-3 py-1.5 rounded-lg bg-black/40 border border-white/20 text-[#dceae3] text-xs font-bold"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}

            {/* Main Play / Pause / Prev / Next Controls */}
            <div className="grid grid-cols-4 gap-2 pt-0.5">
              <button
                type="button"
                disabled={clock.stepIdx === 0}
                onClick={() =>
                  guardWhileRunning('prev', '切回上一段', 'controls', () => commitSelectStep(clock.stepIdx - 1))
                }
                className={`min-h-[50px] rounded-xl border text-white flex items-center justify-center disabled:opacity-35 active:scale-95 transition-transform ${
                  pendingClockAction?.key === 'prev'
                    ? 'bg-amber-500 text-pine-950 border-amber-200'
                    : 'bg-black/40 border-white/15 hover:border-gold-400/40'
                }`}
                title="上一段"
                aria-label="上一段"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleClockRun}
                className={`col-span-2 min-h-[50px] rounded-xl font-extrabold text-sm flex items-center justify-center gap-1.5 shadow active:scale-[0.98] transition-transform ${
                  clock.running
                    ? 'bg-crimson-700 text-white border border-rose-300'
                    : 'pv-btn-brass'
                }`}
              >
                {clock.running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{clock.running ? '暫停倒數' : '開始倒數'}</span>
              </button>
              <button
                type="button"
                disabled={clock.stepIdx >= TIMELINE_STEPS.length - 1}
                onClick={() =>
                  guardWhileRunning('next', '切至下一段', 'controls', () => commitSelectStep(clock.stepIdx + 1))
                }
                className={`min-h-[50px] rounded-xl border text-white flex items-center justify-center disabled:opacity-35 active:scale-95 transition-transform ${
                  pendingClockAction?.key === 'next'
                    ? 'bg-amber-500 text-pine-950 border-amber-200'
                    : 'bg-black/40 border-white/15 hover:border-gold-400/40'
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
                className="min-h-[44px] py-2 rounded-xl bg-black/35 border border-white/15 text-[#dceae3] font-mono font-bold active:scale-95"
              >
                −1 分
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
                className="min-h-[44px] py-2 rounded-xl bg-black/35 border border-white/15 text-[#dceae3] font-mono font-bold active:scale-95"
              >
                +1 分補時
              </button>
            </div>

            {/* One-tap Broadcast Template for Current Phase */}
            <button
              type="button"
              onClick={() => void copyText(activeBroadcastText, '已複製本段廣播稿！')}
              className="w-full min-h-[46px] py-2.5 px-3 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center justify-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>複製本段廣播稿</span>
            </button>
          </div>

          {/* 3 Clean Pop-Up Modal Trigger Buttons */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => openModal('steps')}
              className="w-full min-h-[56px] rounded-2xl pv-gold-card pv-tile px-4 py-3 flex items-center justify-between gap-2 text-left"
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-gold-200">📋 切換其他時段（18 步總表）</div>
                <div className="text-[11px] text-[#a6c2b6] mt-0.5 truncate">
                  目前第 {clock.stepIdx + 1} / {TIMELINE_STEPS.length} 步・{currentStepPill}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gold-300 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => openModal('omen')}
              className="w-full min-h-[56px] rounded-2xl pv-gold-card pv-tile px-4 py-3 flex items-center justify-between gap-2 text-left"
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-gold-200">🌠 抽本輪事件卡（異星噩兆）</div>
                <div className="text-[11px] text-[#a6c2b6] mt-0.5 truncate">
                  {drawnOmen ? `上次抽出：${drawnOmen.title}` : '破曉時隨機抽出並複製廣播'}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gold-300 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => openModal('twist')}
              className="w-full min-h-[56px] rounded-2xl pv-twist-card pv-tile px-4 py-3 flex items-center justify-between gap-2 text-left"
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-gold-200">⚡ 開啟第三回合真相（廣播連結與 QR）</div>
                <div className="text-[11px] text-[#d5c3d1] mt-0.5">
                  中場反轉總控・免密碼解鎖下半場
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                    twistUnlocked
                      ? 'bg-emerald-950/85 border-emerald-400/70 text-emerald-200'
                      : 'bg-black/45 border-amber-400/55 text-amber-200'
                  }`}
                >
                  {twistUnlocked ? '已開啟' : '未開啟'}
                </span>
                <ChevronRight className="w-4 h-4 text-gold-300" />
              </div>
            </button>
          </div>
        </section>
      )}

      {/* TAB 3: 煙囪暗拍 */}
      {tab === 'dusk' && <DuskAuctionPanel key={restoreRevision} />}

      {/* TAB 4: 據點佔領 */}
      {tab === 'area' && <AreaControlPanel key={restoreRevision} />}

      {/* TAB 5: 查答案 (Clean Single-Screen Lookup + 2x2 Tactile Pop-Up Tool Grid) */}
      {tab === 'tools' && (
        <section className="space-y-3">
          {/* Top Unified Lookup Card */}
          {selectedDirectPuzzle && (
            <div className="rounded-2xl pv-gold-card p-3.5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="font-extrabold text-gold-200 text-sm">
                  🔍 選擇題目查看答案與提示
                </div>
                <span className="px-2 py-0.5 rounded-full bg-pine-950 border border-gold-500/35 text-[11px] font-bold text-gold-300 shrink-0 whitespace-nowrap">
                  共 {allDirectPuzzles.length} 題
                </span>
              </div>

              {/* Category Filter Pills */}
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
                      hideAnswerVeil();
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
                        : 'bg-pine-950/85 text-[#c2dad0] border-gold-500/25'
                    }`}
                  >
                    {flt.label}
                  </button>
                ))}
              </div>

              {/* Puzzle Picker */}
              <select
                aria-label="選擇題目"
                value={selectedDirectPuzzle.key}
                onChange={(e) => {
                  audioFX.playTick();
                  hideAnswerVeil();
                  setDirectKey(e.target.value);
                }}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-pine-950 border border-gold-500/40 text-xs font-bold text-white"
              >
                {filteredDirectPuzzles.map((item) => (
                  <option key={item.key} value={item.key}>
                    [{item.kind === 'web' ? '網頁' : '實體'}] {item.code}・{item.title}
                    {item.seeded ? '（輸入4位題號查答案）' : `（題碼 ${item.lookupCode}）`}
                  </option>
                ))}
              </select>

              {/* Answer & Hint Box */}
              <div className="rounded-xl bg-black/40 border border-gold-500/35 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold border ${
                        selectedDirectPuzzle.kind === 'web'
                          ? 'bg-sky-950/80 border-sky-400/50 text-sky-200'
                          : 'bg-amber-950/80 border-amber-400/50 text-amber-200'
                      }`}
                    >
                      {selectedDirectPuzzle.kind === 'web' ? '🌐 網頁題' : '📄 實體題'}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-pine-950 border border-white/15 text-[11px] font-bold text-[#cfe2d9]">
                      {selectedDirectPuzzle.stage}・{selectedDirectPuzzle.category}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        selectedDirectPuzzle.lookupCode,
                        `已複製題碼 ${selectedDirectPuzzle.lookupCode}！`,
                      )
                    }
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white/10 border border-gold-500/30 text-[11px] font-mono font-extrabold text-gold-200 shrink-0 active:scale-95"
                  >
                    題碼 {selectedDirectPuzzle.lookupCode} 📋
                  </button>
                </div>

                {/* Privacy Veil for Answers & Hints (Prevents Over-Shoulder Spoilers) */}
                {!answerRevealed ? (
                  <button
                    type="button"
                    onClick={revealAnswerVeil}
                    className="w-full min-h-[48px] px-3 py-3 rounded-xl bg-pine-950/95 border-2 border-dashed border-amber-400/75 text-amber-200 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-[0.98]"
                  >
                    <span>👁️ 點擊顯示正解與提示（防旁人偷看）</span>
                  </button>
                ) : (
                  <div className="space-y-2.5 pv-pop-in">
                    {/* Revealed Top Control Bar */}
                    <div className="rounded-xl bg-amber-950/75 border border-amber-400/55 px-2.5 py-2 flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[11px] font-extrabold text-amber-200 leading-snug">
                        {answerPinned
                          ? '📌 已保持顯示（已暫停自動遮蔽）'
                          : `已顯示（${answerHideLeftSec}秒後自動遮蔽）`}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-pressed={answerPinned}
                          onClick={() => {
                            audioFX.playTick();
                            setAnswerPinned((v) => !v);
                          }}
                          className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-[11px] font-extrabold whitespace-nowrap active:scale-95 ${
                            answerPinned
                              ? 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                              : 'bg-black/45 text-gold-200 border-gold-500/40'
                          }`}
                        >
                          📌 保持顯示
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            audioFX.playTick();
                            hideAnswerVeil();
                          }}
                          className="min-h-[36px] px-2.5 py-1 rounded-lg bg-crimson-800 border border-rose-400/60 text-rose-100 text-[11px] font-extrabold whitespace-nowrap active:scale-95"
                        >
                          🙈 立即遮蔽
                        </button>
                      </div>
                    </div>

                    {/* Seeded 4-digit Lookup OR Fixed Answer */}
                    {selectedDirectPuzzle.seeded ? (
                      <div className="rounded-xl bg-pine-950/90 border border-emerald-500/40 p-2.5 space-y-2">
                        <div className="text-xs font-extrabold text-emerald-300">
                          🔑 輸入玩家畫面 4 位題號查答案
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-gold-300 font-bold shrink-0">題號 #</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            value={answerSeed}
                            onChange={(e) => setAnswerSeed(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
                            placeholder="輸入 4 位數字"
                            className="flex-1 min-w-0 min-h-[44px] px-3 py-1.5 rounded-lg bg-black/50 border border-gold-500/45 font-mono text-base font-bold text-gold-200 tracking-widest focus:outline-none focus:border-gold-300"
                          />
                          {answerSeed.length > 0 && (
                            <button
                              type="button"
                              aria-label="清除 4 位題號"
                              onClick={() => {
                                audioFX.playTick();
                                setAnswerSeed('');
                              }}
                              className="w-11 h-11 shrink-0 rounded-lg bg-pine-800 border border-white/15 text-[#cfe2d9] flex items-center justify-center active:scale-95"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        {parsedSeed >= 1000 && parsedSeed <= 9999 ? (
                          <SeededAnswerPreview slug={selectedDirectPuzzle.slug} seed={parsedSeed} />
                        ) : (
                          <div className="text-xs text-rose-300 font-semibold">請輸入玩家畫面上的 4 位數字（1000–9999）</div>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-xl bg-pine-950/85 border border-emerald-500/35 p-2.5 space-y-1">
                        <div className="text-[11px] font-extrabold text-emerald-300">
                          {selectedDirectPuzzle.kind === 'physical' ? '✅ 接受答案（不分大小寫）' : '🔑 標準答案'}
                        </div>
                        <div className="text-sm font-extrabold text-white leading-relaxed break-words">
                          {selectedDirectPuzzle.answersText}
                        </div>
                      </div>
                    )}

                    {/* Compact Stuck Hints */}
                    {selectedDirectPuzzle.gmHints.length > 0 ? (
                      <div className="rounded-xl bg-pine-950/75 border border-pine-800 p-2.5 space-y-1 text-xs">
                        <div className="font-bold text-gold-300">💡 玩家卡關時可給的提示</div>
                        {selectedDirectPuzzle.gmHints.map((h, i) => (
                          <div key={i} className="text-[#c5dcd2] leading-snug">
                            <span className="text-[#9bb8ab]">{h.stuck} ➔ </span>
                            <span className="text-white">{h.tip}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      selectedDirectPuzzle.hintText && (
                        <div className="rounded-xl bg-pine-950/75 border border-pine-800 p-2.5 text-xs text-[#c5dcd2] leading-snug">
                          <span className="font-bold text-gold-300">💡 提示：</span>
                          <span className="text-white">{selectedDirectPuzzle.hintText}</span>
                        </div>
                      )
                    )}
                  </div>
                )}

                {/* Actions: Big QR Popup (always 1-tap, auto-re-veils answer!) + Open + Copy Link */}
                <button
                  type="button"
                  onClick={() => {
                    hideAnswerVeil();
                    openModal('puzzleQr');
                  }}
                  className="w-full min-h-[48px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
                >
                  <QrCode className="w-4 h-4 shrink-0" />
                  <span>📱 顯示此題 QR（大圖給玩家掃）</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={selectedDirectPuzzle.hashRoute}
                    className="min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost font-extrabold text-xs flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>直接開啟題目</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        selectedDirectFullUrl,
                        `已複製【${selectedDirectPuzzle.code} ${selectedDirectPuzzle.title}】連結！`,
                      )
                    }
                    className="min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span>複製題目連結</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 2x2 Tactile Pop-Up Tool Grid (matching HomePage Almanac UX!) */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => openModal('twist')}
              className="rounded-2xl pv-twist-card pv-tile p-3.5 text-left flex flex-col justify-between min-h-[124px]"
            >
              <div className="flex items-start justify-between gap-1.5">
                <span className="w-10 h-10 rounded-xl bg-rose-400/14 border border-rose-400/40 flex items-center justify-center text-rose-200 shadow-inner">
                  <Sparkles className="w-5 h-5" strokeWidth={2} />
                </span>
                <span
                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                    twistUnlocked
                      ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-200'
                      : 'bg-black/40 border-amber-400/45 text-amber-200'
                  }`}
                >
                  {twistUnlocked ? '已解鎖' : '未解鎖'}
                </span>
              </div>
              <div className="space-y-1 pt-2.5">
                <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center justify-between">
                  <span>解鎖下半場</span>
                  <ChevronRight className="w-3.5 h-3.5 text-rose-300/80" />
                </div>
                <div className="text-xs text-[#d5c3d1] leading-snug">
                  第三回合廣播與大圖 QR
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openModal('settlement')}
              className="rounded-2xl pv-twist-card pv-tile p-3.5 text-left flex flex-col justify-between min-h-[124px]"
            >
              <div className="flex items-start justify-between gap-1.5">
                <span className="w-10 h-10 rounded-xl bg-gold-400/14 border border-gold-400/40 flex items-center justify-center text-gold-200 shadow-inner">
                  <Award className="w-5 h-5" strokeWidth={2} />
                </span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-black/40 border border-gold-500/35 text-gold-300">
                  18:00 算分
                </span>
              </div>
              <div className="space-y-1 pt-2.5">
                <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center justify-between">
                  <span>終局結算算盤</span>
                  <ChevronRight className="w-3.5 h-3.5 text-gold-400/80" />
                </div>
                <div className="text-xs text-[#d5c3d1] leading-snug">
                  含秘密劇情加分登記
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openModal('verify')}
              className="rounded-2xl pv-gold-card pv-tile p-3.5 text-left flex flex-col justify-between min-h-[124px]"
            >
              <div className="flex items-start justify-between gap-1.5">
                <span className="w-10 h-10 rounded-xl bg-emerald-400/14 border border-emerald-400/40 flex items-center justify-center text-emerald-200 shadow-inner">
                  <ShieldCheck className="w-5 h-5" strokeWidth={2} />
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/40 border border-emerald-400/35 text-emerald-200">
                  查真偽
                </span>
              </div>
              <div className="space-y-1 pt-2.5">
                <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center justify-between">
                  <span>防偽檢測器</span>
                  <ChevronRight className="w-3.5 h-3.5 text-emerald-300/80" />
                </div>
                <div className="text-xs text-[#bfd8ce] leading-snug">
                  核對道具卡與複製連結
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openModal('settings')}
              className="rounded-2xl pv-gold-card pv-tile p-3.5 text-left flex flex-col justify-between min-h-[124px]"
            >
              <div className="flex items-start justify-between gap-1.5">
                <span className="w-10 h-10 rounded-xl bg-sky-400/14 border border-sky-400/40 flex items-center justify-center text-sky-200 shadow-inner">
                  <Settings className="w-5 h-5" strokeWidth={2} />
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/40 border border-sky-400/30 text-sky-200">
                  設定
                </span>
              </div>
              <div className="space-y-1 pt-2.5">
                <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center justify-between">
                  <span>場務與重設</span>
                  <ChevronRight className="w-3.5 h-3.5 text-sky-300/80" />
                </div>
                <div className="text-xs text-[#bfd8ce] leading-snug">
                  列印 QR・重設・登出
                </div>
              </div>
            </button>
          </div>
        </section>
      )}

      {/* ==================== POP-UP MODALS (z-50 Portal) ==================== */}

      {/* MODAL A: 18-Step Timeline Switcher */}
      <BottomSheetModal
        open={activeModal === 'steps'}
        onClose={closeModal}
        emoji="📋"
        title="切換其他時段（18 步總表）"
        subtitle="切換後「我的任務」會自動跟隨目前時段"
      >
        {pendingClockAction?.source === 'list' && (
          <div className="rounded-xl bg-amber-950/90 border border-amber-400/70 px-3 py-2.5 text-xs text-amber-100 font-bold flex items-center justify-between gap-2">
            <span>倒數進行中，再點一次確認切換（{pendingClockAction.label}）</span>
            <button
              type="button"
              onClick={() => {
                const action = pendingClockAction;
                setPendingClockAction(null);
                action.run();
              }}
              className="min-h-[36px] px-3 py-1 rounded-lg bg-amber-400 text-pine-950 font-extrabold text-xs shrink-0 whitespace-nowrap"
            >
              確認
            </button>
          </div>
        )}

        <div className="space-y-1.5">
          {TIMELINE_STEPS.map((st, i) => {
            const mins = clock.extendedDay40 && st.extendedDayMinutes ? st.extendedDayMinutes : st.defaultMinutes;
            const actionKey = `step-${i}`;
            const isPendingRow = pendingClockAction?.key === actionKey;
            const isCurrent = i === clock.stepIdx;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  if (isCurrent) {
                    closeModal();
                    return;
                  }
                  guardWhileRunning(
                    actionKey,
                    formatStaffStepPill(st),
                    'list',
                    () => commitSelectStep(i, true),
                  );
                }}
                className={`w-full min-h-[46px] text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 border transition-colors ${
                  isPendingRow
                    ? 'bg-amber-500/25 border-amber-300 text-amber-100 font-extrabold'
                    : isCurrent
                    ? 'bg-gold-400/20 border-gold-400 text-gold-200 font-extrabold'
                    : st.phaseKind === 'twist'
                    ? 'bg-crimson-900/45 border-rose-500/35 text-rose-200 font-bold'
                    : 'bg-black/35 border-white/10 text-[#cfe3da]'
                }`}
              >
                <span className="truncate">
                  {isPendingRow ? '⚠️ 再點切換：' : isCurrent ? '● ' : ''}
                  {st.roundLabel}・{st.phaseLabel}
                </span>
                <span className="font-mono shrink-0 text-[11px] text-gold-300">
                  {st.meetingClock.split('–')[0]} ({mins}分)
                </span>
              </button>
            );
          })}
        </div>
      </BottomSheetModal>

      {/* MODAL B: Omen Event Card Roller */}
      <BottomSheetModal
        open={activeModal === 'omen'}
        onClose={closeModal}
        emoji="🌠"
        title="抽本輪事件卡（異星噩兆）"
        subtitle="破曉時隨機抽出 1 張並貼到全場群組"
      >
        <button
          type="button"
          onClick={() => {
            const pick = OMEN_CARDS[Math.floor(Math.random() * OMEN_CARDS.length)];
            setDrawnOmen(pick);
            audioFX.playTwistReveal();
          }}
          className="w-full min-h-[48px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-crimson-700 to-rose-700 border border-rose-300/60 text-sm font-extrabold text-white shadow active:scale-[0.98]"
        >
          🎲 隨機抽 1 張事件卡
        </button>

        {drawnOmen ? (
          <div className="pv-pop-in rounded-2xl bg-black/45 border border-gold-400/55 p-4 space-y-3">
            <div className="text-base font-extrabold text-gold-200">
              【異星噩兆：{drawnOmen.title}】
            </div>
            <p className="text-sm text-[#e4f2eb] leading-relaxed">{drawnOmen.effect}</p>
            <button
              type="button"
              onClick={() =>
                void copyText(
                  `🌠【極地山村・本輪異星噩兆：${drawnOmen.title}】\n${drawnOmen.effect}`,
                  '已複製事件卡廣播！',
                )
              }
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-[0.98]"
            >
              <Copy className="w-4 h-4" />
              <span>📋 複製此事件卡廣播</span>
            </button>
          </div>
        ) : (
          <div className="rounded-xl bg-black/30 border border-white/10 p-4 text-center text-xs text-[#9bb8ab]">
            點上方按鈕即可隨機抽出 1 張本輪「異星噩兆」事件卡。
          </div>
        )}
      </BottomSheetModal>

      {/* MODAL C: Round 3 Twist Control (Shared by Tab 1, Tab 2, Tab 5) */}
      <BottomSheetModal
        open={activeModal === 'twist'}
        onClose={closeModal}
        variant="twist"
        emoji="⚡"
        title="開啟第三回合真相"
        subtitle={twistUnlocked ? '目前狀態：已解鎖下半場' : '目前狀態：尚未解鎖（上半場）'}
      >
        <div className="space-y-3 text-xs">
          {/* 1. Local Device Toggle */}
          {!twistUnlocked ? (
            <button
              type="button"
              onClick={() => {
                audioFX.unlock();
                audioFX.playTwistReveal();
                onUnlockTwist();
              }}
              className="w-full min-h-[46px] py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#dfb860] via-[#f0cf80] to-[#dfb860] text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-[0.98]"
            >
              <Unlock className="w-4 h-4 shrink-0" />
              <span>🔓 立即解鎖本機下半場畫面</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                onRelockTwist();
              }}
              className="w-full min-h-[46px] py-2.5 px-3 rounded-xl bg-pine-950/90 border border-rose-400/60 text-rose-200 font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98]"
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span>🔒 切回上半場畫面（隱藏第三回合後內容）</span>
            </button>
          )}

          {/* 2. Copy Full Broadcast */}
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => void copyText(twistBroadcastText, '已複製中場反轉全場廣播稿！')}
              className="w-full min-h-[46px] py-2.5 px-3 rounded-xl bg-crimson-800 hover:bg-crimson-700 border border-gold-400/60 text-gold-100 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-[0.98]"
            >
              <Copy className="w-4 h-4 shrink-0" />
              <span>📢 一鍵複製中場反轉廣播稿（含自動解鎖連結）</span>
            </button>
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setShowTwistPreview((v) => !v);
              }}
              className="w-full min-h-[36px] text-xs font-bold text-gold-300/90 flex items-center justify-center gap-1"
            >
              <span>{showTwistPreview ? '收合廣播稿全文' : '預覽廣播稿全文'}</span>
              {showTwistPreview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            {showTwistPreview && (
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#ece2e8] bg-black/45 border border-white/10 rounded-xl p-3 break-all">
                {twistBroadcastText}
              </pre>
            )}
          </div>

          {/* 3. Big Centered QR Code + Copy Link */}
          <div className="rounded-2xl bg-black/40 border border-gold-500/35 p-3.5 space-y-3 text-center">
            <div className="text-xs font-extrabold text-gold-300">
              📱 玩家掃碼或點連結即自動解鎖（免輸入密碼）
            </div>
            {qrDataUrl && (
              <div className="flex justify-center">
                <div className="p-3 rounded-2xl bg-[#fffdf7] border-2 border-gold-400 shadow-lg">
                  <img
                    src={qrDataUrl}
                    alt="第三回合真相自動解鎖 QR"
                    className="w-52 h-52 block"
                  />
                </div>
              </div>
            )}
            <div className="rounded-lg bg-pine-950/90 border border-white/10 px-2.5 py-2 font-mono text-[11px] text-gold-200 break-all select-all text-left">
              {awakenUrl}
            </div>
            <button
              type="button"
              onClick={() => void copyText(awakenUrl, '已複製下半場自動解鎖連結！')}
              className="w-full min-h-[44px] py-2 px-3 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-[0.98]"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>複製自動解鎖連結</span>
            </button>
          </div>
        </div>
      </BottomSheetModal>

      {/* MODAL D: Centered Puzzle QR Code Pop-Up */}
      <BottomSheetModal
        open={activeModal === 'puzzleQr' && Boolean(selectedDirectPuzzle)}
        onClose={closeModal}
        emoji="📱"
        title={selectedDirectPuzzle ? `${selectedDirectPuzzle.code}・${selectedDirectPuzzle.title}` : '題目 QR'}
        subtitle={selectedDirectPuzzle ? `題碼：${selectedDirectPuzzle.lookupCode}（供現場玩家補掃）` : undefined}
      >
        {selectedDirectPuzzle && (
          <div className="space-y-3 text-center">
            <div className="flex justify-center pt-1">
              {directQrUrl ? (
                <div className="p-3 rounded-2xl bg-[#fffdf7] border-2 border-gold-400 shadow-xl">
                  <img
                    src={directQrUrl}
                    alt={`${selectedDirectPuzzle.code} ${selectedDirectPuzzle.title} QR`}
                    className="w-56 h-56 block"
                  />
                </div>
              ) : (
                <div className="w-56 h-56 rounded-2xl bg-black/40 border border-gold-500/30 flex items-center justify-center text-xs text-gold-300">
                  正在產生 QR...
                </div>
              )}
            </div>

            <div className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 font-mono text-[11px] text-gold-200 break-all select-all text-left">
              {selectedDirectFullUrl}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    selectedDirectFullUrl,
                    `已複製【${selectedDirectPuzzle.code}】題目連結！`,
                  )
                }
                className="min-h-[44px] py-2.5 px-3 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-[0.98]"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" />
                <span>複製題目連結</span>
              </button>
              <a
                href={selectedDirectPuzzle.hashRoute}
                onClick={closeModal}
                className="min-h-[44px] py-2.5 px-3 rounded-xl bg-pine-950 border border-gold-500/45 text-gold-200 font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>直接開啟題目</span>
              </a>
            </div>
          </div>
        )}
      </BottomSheetModal>

      {/* MODAL E: 18:00 Full Settlement Calculator + Secret Story Bonuses */}
      <BottomSheetModal
        open={activeModal === 'settlement'}
        onClose={closeModal}
        variant="twist"
        emoji="🏆"
        title="終局結算算盤（18:00）"
        subtitle="個人算分＋隱藏劇情加分登記"
      >
        <div className="space-y-3 text-xs">
          {/* Score Result Banner */}
          <div className="rounded-2xl bg-black/50 border border-gold-400/50 p-3 text-center space-y-1">
            <div className="text-[11px] text-[#c2dad0]">
              最終個人結算分（含劇情加分 +{staffCalcRes.storyBonus}）
            </div>
            <div className="font-mono text-4xl font-extrabold text-gold-200">
              {staffCalcRes.finalScore} <span className="text-sm text-gold-400">分</span>
            </div>
            {staffCalcRes.penaltyApplied && (
              <div className="text-xs text-amber-300 font-bold">
                原始 {staffCalcRes.rawScore} × 60%（紅隊未登車 −40%）
              </div>
            )}
            <div className="text-xs font-extrabold text-emerald-300">{staffCalcRes.personalOutcome}</div>
          </div>

          {/* Faction & Team Outcome */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setCalcFaction('red');
              }}
              className={`min-h-[44px] py-2 rounded-xl text-xs font-extrabold border ${
                calcFaction === 'red'
                  ? 'bg-crimson-800 border-rose-400 text-white shadow'
                  : 'bg-black/35 border-white/15 text-[#b5cdc3]'
              }`}
            >
              🔴 紅隊・壞細路
            </button>
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                setCalcFaction('blue');
              }}
              className={`min-h-[44px] py-2 rounded-xl text-xs font-extrabold border ${
                calcFaction === 'blue'
                  ? 'bg-navy-800 border-sky-400 text-white shadow'
                  : 'bg-black/35 border-white/15 text-[#b5cdc3]'
              }`}
            >
              🔵 藍隊・洗心者
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex items-center gap-2 min-h-[44px] rounded-xl bg-black/35 border border-white/15 px-3 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={calcTeamWon}
                onChange={(e) => setCalcTeamWon(e.target.checked)}
                className="accent-[#dfb860] w-4 h-4"
              />
              <span className="font-bold text-white">所屬陣營勝出</span>
            </label>
            {calcFaction === 'red' && (
              <label className="flex items-center gap-2 min-h-[44px] rounded-xl bg-black/35 border border-white/15 px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={calcBoardedSled}
                  onChange={(e) => setCalcBoardedSled(e.target.checked)}
                  className="accent-[#dfb860] w-4 h-4"
                />
                <span className="font-bold text-white">成功登上雪橇 (+8)</span>
              </label>
            )}
          </div>

          {/* Hoisted Steppers */}
          <div className="rounded-2xl bg-black/35 border border-white/10 px-3 py-1">
            <StaffStepper label="金色榮譽貢獻貼紙" hint="每張 +2 分" value={calcHonorStickers} onChange={setCalcHonorStickers} />
            <StaffStepper label="剩餘薑餅幣" hint="每枚 +1 分" value={calcCoins} onChange={setCalcCoins} />
            <StaffStepper label="商店高階禮物卡" hint="每張 +3 分" value={calcGifts} onChange={setCalcGifts} />
            <StaffStepper label="不同「失落村史」碎片" hint="達 3 張起每張 +2 分" value={calcLore} onChange={setCalcLore} />
            <StaffStepper label="負面「煤炭卡」" hint="每張 −5 分" value={calcCoal} onChange={setCalcCoal} />
          </div>

          {/* Secret Stamped Bonuses */}
          <div className="rounded-2xl bg-black/40 border border-gold-500/35 p-3 space-y-2">
            <div className="font-extrabold text-gold-300">✨ 隱藏劇情加分（須工作人員核實蓋章）</div>
            <label className="flex items-center gap-2 min-h-[38px] cursor-pointer text-[#e6f2ec]">
              <input
                type="checkbox"
                checked={calcWokeSanta}
                onChange={(e) => setCalcWokeSanta(e.target.checked)}
                className="accent-[#dfb860] w-4 h-4"
              />
              <span>喚醒聖誕老人獲「聖誕手令」（+15 分）</span>
            </label>
            <label className="flex items-center gap-2 min-h-[38px] cursor-pointer text-[#e6f2ec]">
              <input
                type="checkbox"
                checked={calcRedNoseRed}
                onChange={(e) => {
                  setCalcRedNoseRed(e.target.checked);
                  if (e.target.checked) setCalcRedNoseBlue(false);
                }}
                className="accent-[#dfb860] w-4 h-4"
              />
              <span>紅隊反水覺醒紅鼻子隊長（+15 分）</span>
            </label>
            <label className="flex items-center gap-2 min-h-[38px] cursor-pointer text-[#e6f2ec]">
              <input
                type="checkbox"
                checked={calcRedNoseBlue}
                onChange={(e) => {
                  setCalcRedNoseBlue(e.target.checked);
                  if (e.target.checked) setCalcRedNoseRed(false);
                }}
                className="accent-[#dfb860] w-4 h-4"
              />
              <span>藍隊覺醒紅鼻子隊長（+10 分）</span>
            </label>
          </div>

          <button
            type="button"
            onClick={resetStaffCalc}
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-pine-900 border border-gold-500/35 text-xs font-extrabold text-gold-200 active:scale-[0.98]"
          >
            重設算盤，計算下一位玩家
          </button>

          {/* Event-Day 1-of-1 Claim Log */}
          <div className="pt-2 border-t border-white/10 space-y-2.5">
            <div className="font-extrabold text-rose-200">📝 全場唯一得主備忘（防重複發獎）</div>

            <div className="rounded-xl bg-black/35 border border-gold-500/30 p-2.5 space-y-2">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={secretClaims.santaClaimed}
                  onChange={(e) => setSecretClaims((prev) => ({ ...prev, santaClaimed: e.target.checked }))}
                  className="accent-[#dfb860] mt-0.5 w-4 h-4"
                />
                <div className="flex-1">
                  <div className="font-extrabold text-gold-200">
                    🎅 喚醒聖誕老人（+15 分・可逆轉 1 個據點）
                  </div>
                  <div className="text-[11px] text-[#cbbec6]">
                    由龐萬倫 202 店主秘密頒發並蓋章
                  </div>
                </div>
              </label>
              {secretClaims.santaClaimed && (
                <input
                  type="text"
                  value={secretClaims.santaHolder}
                  onChange={(e) => setSecretClaims((prev) => ({ ...prev, santaHolder: e.target.value }))}
                  placeholder="填寫得主姓名或組別"
                  className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg bg-pine-950/90 border border-gold-500/35 text-xs text-white"
                />
              )}
            </div>

            <div className="rounded-xl bg-black/35 border border-rose-400/30 p-2.5 space-y-2">
              <div className="font-extrabold text-rose-200">
                🔴 紅鼻子隊長覺醒（Inno 330 獄卒暗號「紅鼻歸隊」核實）
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSecretClaims((prev) => ({ ...prev, redNoseMode: 'none' }))}
                  className={`min-h-[40px] py-1.5 px-1.5 rounded-lg border font-bold ${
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
                  className={`min-h-[40px] py-1.5 px-1.5 rounded-lg border font-bold ${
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
                  className={`min-h-[40px] py-1.5 px-1.5 rounded-lg border font-bold ${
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
                  placeholder="填寫紅鼻子隊長玩家姓名或編號"
                  className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg bg-pine-950/90 border border-rose-400/35 text-xs text-white"
                />
              )}
            </div>
          </div>
        </div>
      </BottomSheetModal>

      {/* MODAL F: Anti-Counterfeit Verifier Shortcut */}
      <BottomSheetModal
        open={activeModal === 'verify'}
        onClose={closeModal}
        emoji="🛡️"
        title="防偽檢測器"
        subtitle="核查玩家實體道具卡真偽"
      >
        <div className="space-y-3 text-xs">
          <p className="text-[#c5dcd2] leading-relaxed">
            玩家平時不會看到這個頁面，只有掃描實體道具卡 QR 時才會進入。工作人員可直接從這裡開啟檢測器或複製連結。
          </p>
          <a
            href="#/verify"
            onClick={closeModal}
            className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-emerald-500 text-pine-950 font-extrabold text-sm flex items-center justify-center gap-1.5 shadow active:scale-[0.98]"
          >
            <ExternalLink className="w-4 h-4 shrink-0" />
            <span>🛡️ 開啟防偽檢測器</span>
          </a>
          <button
            type="button"
            onClick={() => void copyText(verifyUrl, '已複製防偽檢測器連結！')}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-pine-950 border border-gold-500/45 text-gold-200 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98]"
          >
            <Copy className="w-3.5 h-3.5 shrink-0" />
            <span>複製連結（#/verify）</span>
          </button>
        </div>
      </BottomSheetModal>

      {/* MODAL G: Field Ops, Print QR Sheet, Backup/Restore, Reset & Logout */}
      <BottomSheetModal
        open={activeModal === 'settings'}
        onClose={closeModal}
        emoji="⚙️"
        title="場務與重設"
        subtitle="列印 QR 總表・JSON 備份還原・重設・登出"
      >
        <div className="space-y-3.5 text-xs">
          {/* 1. Print 38x38mm QR Sheet (Staff Complete Sheet) */}
          <div className="rounded-xl bg-black/35 border border-gold-500/30 p-3 space-y-2.5">
            <div className="font-extrabold text-gold-200 flex items-center gap-1.5">
              <Printer className="w-4 h-4 text-gold-300 shrink-0" />
              <span>🖨️ 38×38mm 工作人員完整 QR 總表</span>
            </div>
            <p className="text-[#b5cdc3] leading-relaxed">
              開啟工作人員專用 A4 實寸列印頁（含控場台、中場反轉解鎖碼、防偽器與全部 17 題）；如需單獨印玩家題紙可於頁內切換玩家安全版。
            </p>
            <a
              href="./qr/staff-print-sheet.html"
              target="_blank"
              rel="noreferrer"
              className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow"
            >
              <span>打開 38×38mm 工作人員完整列印總表 ↗</span>
            </a>
          </div>

          {/* 2. JSON Backup & Restore for Backup Staff Phones */}
          <div className="rounded-xl bg-black/35 border border-sky-400/35 p-3 space-y-2.5">
            <div className="font-extrabold text-sky-200">💾 備份／還原控場資料 (JSON)</div>
            <p className="text-[#b5cdc3] leading-relaxed">
              一鍵複製本機全部控場狀態（全場計時、煙囪暗拍、5 據點結界與紀錄、累計貼紙數、已抽事件卡與唯一得主備忘），10 秒內可轉移至備用工作人員手機。
            </p>
            <button
              type="button"
              onClick={() => void handleCopyBackupSnapshot()}
              className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-sky-400 text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-[0.98]"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>📋 一鍵複製控場 JSON 快照</span>
            </button>
            <textarea
              rows={3}
              value={backupJsonInput}
              onChange={(e) => {
                setBackupJsonInput(e.target.value);
                setBackupError('');
                setConfirmRestore(false);
              }}
              placeholder="在此貼上備份 JSON 快照，再點擊下方還原按鈕…"
              aria-label="備份 JSON 快照"
              className="w-full px-3 py-2 rounded-xl bg-pine-950/95 border border-white/15 font-mono text-[11px] text-[#e4f2eb] placeholder:text-[#7c9b8d] focus:outline-none focus:border-sky-300"
            />
            <button
              type="button"
              onClick={handleRestoreBackupTap}
              className={`w-full min-h-[44px] py-2.5 px-3 rounded-xl font-extrabold border transition-colors active:scale-[0.98] ${
                confirmRestore
                  ? 'bg-amber-500 border-amber-200 text-pine-950 shadow'
                  : 'bg-pine-900 border-sky-400/45 text-sky-200'
              }`}
            >
              {confirmRestore
                ? '⚠️ 再點一次確認覆寫並還原控場資料'
                : '🔄 還原貼上的 JSON 快照（雙擊確認）'}
            </button>
            {backupError && <div className="text-rose-300 font-bold text-center">{backupError}</div>}
            {backupNotice && <div className="text-emerald-300 font-bold text-center">{backupNotice}</div>}
          </div>

          {/* 3. Secret Entry Reminder (ZERO PIN!) */}
          <div className="rounded-xl bg-black/35 border border-white/15 p-3 space-y-1.5 text-[#cfe2d9]">
            <div className="font-extrabold text-gold-300 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>🚪 工作人員秘密入口備忘</span>
            </div>
            <div>
              • 網址直達：開啟 <span className="font-mono text-gold-200">#/gm</span> 或{' '}
              <span className="font-mono text-gold-200">#/staff</span>。
            </div>
            <div>
              • 隱藏手勢：在首頁大標題「<span className="font-bold text-white">聖誕極地山村</span>」3 秒內連點 5 下。
            </div>
          </div>

          {/* 4. 2-Tap Reset Test Records (Zero Jargon!) */}
          <div className="rounded-xl bg-black/35 border border-rose-500/30 p-3 space-y-2">
            <div className="font-extrabold text-rose-200">🧹 測試紀錄重設</div>
            <p className="text-[#c5dcd2] leading-relaxed">
              活動前試玩後，可一次清除這部手機全部 {PUZZLE_REGISTRY.length + PHYSICAL_PUZZLES.length} 道題目的作答與領獎紀錄（不影響其他人的手機）。
            </p>
            <button
              type="button"
              onClick={handleWipeAllPuzzlesTap}
              className={`w-full min-h-[44px] py-2.5 px-3 rounded-xl font-extrabold border transition-colors ${
                confirmWipe
                  ? 'bg-crimson-700 border-amber-300 text-white shadow'
                  : 'bg-crimson-900/80 border-rose-400/50 text-rose-100'
              }`}
            >
              {confirmWipe ? '⚠️ 再點一次確認重設全部測試紀錄' : '重設這部手機的測試紀錄'}
            </button>
            {wipeNotice && <div className="text-emerald-300 font-bold text-center">{wipeNotice}</div>}
          </div>

          {/* 5. 2-Tap Logout */}
          <div className="pt-1 border-t border-white/10">
            <button
              type="button"
              onClick={handleLogoutTap}
              className={`w-full min-h-[44px] py-2.5 px-3 rounded-xl font-extrabold border flex items-center justify-center gap-1.5 transition-colors ${
                confirmLogout
                  ? 'bg-crimson-700 border-amber-300 text-white shadow'
                  : 'bg-pine-950 border-white/15 text-[#c2dad0]'
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>{confirmLogout ? '⚠️ 再點一次確認登出工作人員模式' : '登出工作人員模式'}</span>
            </button>
          </div>
        </div>
      </BottomSheetModal>
    </div>
  );
};
