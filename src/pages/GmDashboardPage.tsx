import React, { useEffect, useMemo, useRef, useState } from 'react';
// @ts-expect-error qrcode has no bundled TypeScript declaration file
import QRCode from 'qrcode';
import { STAFF_ROLES, TIMELINE_STEPS, TWIST_STEP_IDX, type StaffRoleId, type TimelineStep } from '../data/handbook';
import { useSiteCopy } from '../context/SiteCopyContext';
import { OFFICIAL_PLAYER_COUNT } from '../lib/playerConfig';
import {
  resolveOmenCards,
  resolvePhysicalPuzzle,
  resolveTimelineSteps,
  resolveWebPuzzleMeta,
} from '../lib/siteCopy';
import { verifyGmPin } from '../lib/prng';
import { buildTwistUnlockUrl } from '../lib/staffSecrets';
import {
  computeRemainingSec,
  getStepDurationSec,
  loadLiveClock,
  type LiveClockState,
} from '../lib/gameClock';
import { getFirebaseConfig, isLiveSyncConfigured } from '../lib/firebaseConfig';
import {
  canStaffControlLiveSync,
  getStaffCloudRole,
  isStaffSignOutInProgress,
  publishCloudLiveState,
  signInStaffCloud,
  signOutStaffCloud,
  subscribePlayerScoresAndReviews,
  subscribeStaffCloudAuth,
  type CloudPlayerScore,
  type CloudScoreReviewsState,
  type LiveAuthUser,
  type LiveConnectionStatus,
} from '../lib/liveSync';
import {
  DEFAULT_PLOT_CONFIG,
  type GmPlotMission,
  type PlayerPlotRecord,
  type PlotConfig,
} from '../lib/personalPlot';
import { subscribeGmPersonalPlot } from '../lib/personalPlotGm';
import { clearPuzzleSession, formatMMSS } from '../lib/storage';
import { audioFX } from '../lib/audio';
import { OMEN_CARDS } from '../data/lore';
import { PUZZLE_REGISTRY } from '../puzzles/registry';
import { FORMAL_MISSION_COUNT, PHYSICAL_PUZZLES } from '../data/physicalPuzzles';
import { SeededAnswerPreview } from '../components/GmPinModal';
import {
  DEFAULT_LEDGER_CONFIG,
  roleIdToDefaultStationId,
  subscribeGameLedger,
  setLedgerVisibilityConfigInCloud,
  type GmLedgerEvent,
  type LedgerConfig,
} from '../lib/gmEventLedger';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import { StaffHandbookPanel } from '../components/gm/StaffHandbookPanel';
import { DuskAuctionPanel } from '../components/gm/DuskAuctionPanel';
import { AreaControlPanel } from '../components/gm/AreaControlPanel';
import { GmCluesPanel } from '../components/gm/GmCluesPanel';
import { GmPrizeRedeemPanel } from '../components/gm/GmPrizeRedeemPanel';
import { GmEventConfirmPanel } from '../components/gm/GmEventConfirmPanel';
import { GmItemManagerPanel } from '../components/gm/GmItemManagerPanel';
import { GmSnitchPanel } from '../components/gm/GmSnitchPanel';
import { GmRiddlePanel } from '../components/gm/GmRiddlePanel';
import { GmWorkspacePanel } from '../components/gm/GmWorkspacePanel';
import { GmSchedulePanel } from '../components/gm/GmSchedulePanel';
import { PlayerScoreOverviewPanel } from '../components/gm/PlayerScoreOverviewPanel';
import type { GameScheduleState } from '../lib/gameSchedule';
import { ensureInitialWorkspaceFileInCloud } from '../lib/secretWorkspaces';
import { BottomSheetModal } from '../components/ui/BottomSheetModal';
import { publishAnnouncementInCloud } from '../lib/announcements';
import {
  clearGmSession,
  isGmSessionUnlocked,
  markGmSessionUnlocked,
} from '../lib/roleSession';
import {
  AlertTriangle,
  Award,
  Backpack,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Cloud,
  Copy,
  ExternalLink,
  Gift,
  KeyRound,
  Lock,
  LogOut,
  Megaphone,
  Pause,
  Pencil,
  Play,
  Printer,
  QrCode,
  RotateCcw,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Terminal,
  Unlock,
  Upload,
  X,
} from 'lucide-react';

const GM_LOGIN_CD_UNTIL_KEY = 'polar_gm_login_cd_until_v1';
const GM_DRAWN_OMEN_KEY = 'polar_gm_drawn_omen_v1';
const GM_ACTIVE_TAB_KEY = 'polar_gm_active_tab_v1';
const STAFF_ROLE_STORAGE_KEY = 'polar_staff_selected_role_v1';
const STAFF_SHOW_ALL_TABS_KEY = 'polar_staff_show_all_tabs_v1';
const GM_LOGIN_MAX_ATTEMPTS = 3;
const GM_LOGIN_LOCKOUT_MS = 5000;
const ANSWER_VEIL_AUTO_HIDE_SEC = 25;

const GM_BACKUP_KEYS = [
  'polar_village_live_clock_v1',
  'polar_village_twist_unlocked',
  'polar_gm_dusk_auctions_v2',
  'polar_gm_dusk_active_night_v1',
  'polar_gm_checkpoints_v1',
  'polar_gm_area_log_v1',
  'polar_gm_total_stickers_v1',
  'polar_gm_drawn_omen_v1',
  'polar_gm_area_mode_v1',
  'polar_gm_area_decree_v1',
  'polar_gm_area_decree_target_v1',
] as const;

type GmTab = 'handbook' | 'clock' | 'dusk' | 'area' | 'tools' | 'scores' | 'clues' | 'ops';
type GmOpsSubTab = 'redeem' | 'events' | 'items' | 'snitch' | 'riddles' | 'workspace';
type DirectPuzzleKind = 'all' | 'web' | 'physical';
type GmModalId = 'steps' | 'omen' | 'twist' | 'puzzleQr' | 'verify' | 'settings' | null;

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
  liveClock: LiveClockState;
  onChangeClock: (next: LiveClockState) => void;
  liveStatus: LiveConnectionStatus;
  liveSyncError?: string;
  serverTimeOffsetMs: number;
  cloudTwistUpdatedAtMs: number;
  gameSchedule?: GameScheduleState | null;
  openScoresSignal?: number;
  openCluesSignal?: number;
  requestedTab?: string;
  requestedOpsSub?: string;
  routeNavTick?: number;
  onActiveTabChange?: (tab: string) => void;
  onGmLogout?: () => Promise<void> | void;
  onGmNavStateChange?: (state: {
    unlocked: boolean;
    scoresActive: boolean;
    scoresCount: number;
    cluesActive: boolean;
    cluesCount: number;
  }) => void;
  onNavigate?: (hash: string) => void;
}

interface PendingClockAction {
  key: string;
  label: string;
  source: 'controls' | 'list';
  run: () => void;
}

const VALID_GM_TABS: readonly GmTab[] = ['handbook', 'clock', 'dusk', 'area', 'tools', 'scores', 'clues', 'ops'];
const VALID_OPS_SUBS: readonly GmOpsSubTab[] = [
  'redeem',
  'events',
  'items',
  'snitch',
  'riddles',
  'workspace',
];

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
    dusk: '黃昏',
    night: '夜間',
    twist: '真相揭曉',
    final1: '日間',
    final2: '最後決戰',
  };
  return `${roundMap[step.roundId]}・${phaseMap[step.phaseKind]}`;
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

📱 請直接點擊以下連結立即解鎖下半場規則手冊（點擊即自動解封，10 分鐘重組時間開始）：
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

export const GmDashboardPage: React.FC<GmDashboardPageProps> = ({
  twistUnlocked,
  onUnlockTwist,
  onRelockTwist,
  liveClock: clock,
  onChangeClock,
  liveStatus,
  liveSyncError = '',
  serverTimeOffsetMs,
  cloudTwistUpdatedAtMs,
  gameSchedule = null,
  openScoresSignal = 0,
  openCluesSignal = 0,
  requestedTab,
  requestedOpsSub,
  routeNavTick = 0,
  onActiveTabChange,
  onGmLogout,
  onGmNavStateChange,
  onNavigate,
}) => {
  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState<boolean>(isGmSessionUnlocked);
  const [pinErr, setPinErr] = useState(false);
  const [wrongPinCount, setWrongPinCount] = useState(0);
  const [loginCdUntil, setLoginCdUntil] = useState<number>(loadLoginCdUntil);
  const [loginNowMs, setLoginNowMs] = useState<number>(() => Date.now());
  const [tab, setTab] = useState<GmTab>(() => {
    if (requestedTab && VALID_GM_TABS.includes(requestedTab as GmTab)) {
      return requestedTab as GmTab;
    }
    return loadSavedGmTab();
  });
  const [opsSubTab, setOpsSubTab] = useState<GmOpsSubTab>(() => {
    if (requestedOpsSub && VALID_OPS_SUBS.includes(requestedOpsSub as GmOpsSubTab)) {
      return requestedOpsSub as GmOpsSubTab;
    }
    return 'events';
  });
  const [roleId, setRoleId] = useState<StaffRoleId>(loadSavedStaffRole);
  const [showAllTabs, setShowAllTabs] = useState<boolean>(loadShowAllTabs);
  const [activeModal, setActiveModal] = useState<GmModalId>(null);

  // Firebase Cloud Realtime Sync Auth & Control state
  const firebaseCfg = useMemo(() => getFirebaseConfig(), []);
  const defaultFieldStaffEmail = firebaseCfg.defaultFieldStaffEmail || 'staff@polar-village.hk';
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const [cloudUser, setCloudUser] = useState<LiveAuthUser | null>(null);
  const [cloudEmail, setCloudEmail] = useState<string>(() =>
    roleId === 'command' ? firebaseCfg.defaultStaffEmail : defaultFieldStaffEmail,
  );
  const [cloudPassword, setCloudPassword] = useState<string>('');
  const [cloudAuthBusy, setCloudAuthBusy] = useState<boolean>(false);
  const [cloudAuthError, setCloudAuthError] = useState<string>('');
  const [cloudSyncBusy, setCloudSyncBusy] = useState<boolean>(false);
  const [cloudTwistError, setCloudTwistError] = useState<string>('');
  const [confirmGlobalTwist, setConfirmGlobalTwist] = useState<'unlock' | 'relock' | null>(null);
  const [showDeputyCloudLogin, setShowDeputyCloudLogin] = useState<boolean>(false);
  const [cloudPlayerScores, setCloudPlayerScores] = useState<CloudPlayerScore[]>([]);
  const [cloudScoreReviews, setCloudScoreReviews] = useState<CloudScoreReviewsState>({
    officialWinner: 'auto',
    players: {},
  });
  const [cloudScoreError, setCloudScoreError] = useState<string>('');
  const [plotConfig, setPlotConfig] = useState<PlotConfig>({ ...DEFAULT_PLOT_CONFIG });
  const [gmPlotMissions, setGmPlotMissions] = useState<GmPlotMission[]>([]);
  const [playerPlotRecords, setPlayerPlotRecords] = useState<PlayerPlotRecord[]>([]);
  const [cloudPlotError, setCloudPlotError] = useState<string>('');
  const [ledgerConfig, setLedgerConfig] = useState<LedgerConfig>({ ...DEFAULT_LEDGER_CONFIG });
  const [ledgerEvents, setLedgerEvents] = useState<GmLedgerEvent[]>([]);
  const [stationLedgerEvents, setStationLedgerEvents] = useState<GmLedgerEvent[]>([]);
  const [cloudLedgerError, setCloudLedgerError] = useState<string>('');
  const isCommandRole = roleId === 'command';
  const cloudRole = useMemo(
    () => getStaffCloudRole(cloudUser, firebaseCfg.defaultStaffEmail),
    [cloudUser, firebaseCfg.defaultStaffEmail],
  );
  const isCloudCommand = cloudRole === 'command';
  const isCloudStaff = cloudRole === 'command' || cloudRole === 'staff';
  const canControlGlobalProgress = canStaffControlLiveSync({
    syncConfigured,
    isCloudAuthenticated: isCloudCommand,
  });

  // Persistent Wall-Clock Global Round/Phase Timer (synced from parent App state)
  const [remainingSec, setRemainingSec] = useState<number>(() =>
    computeRemainingSec(clock, Date.now() + serverTimeOffsetMs),
  );
  const [drawnOmen, setDrawnOmen] = useState<(typeof OMEN_CARDS)[number] | null>(loadSavedOmen);
  const [copyToast, setCopyToast] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showTwistPreview, setShowTwistPreview] = useState(false);
  const [showClockBroadcastPreview, setShowClockBroadcastPreview] = useState(false);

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

  // Wake Lock, toast timeout & single-fire 60s warning chime refs
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const prevRemRef = useRef<number>(remainingSec);
  const warnedStepKeyRef = useRef<string>('');
  const copyToastTimerRef = useRef<number | null>(null);

  // Unified Puzzle Answer / Seeded Reverse-Lookup / Instant QR + Privacy Veil state
  const [answerSeed, setAnswerSeed] = useState('4829');
  const [wipeNotice, setWipeNotice] = useState('');
  const [directFilter, setDirectFilter] = useState<DirectPuzzleKind>('all');
  const [directKey, setDirectKey] = useState<string>(() => `web:${PUZZLE_REGISTRY[0]?.slug ?? 'tao-r1-1'}`);
  const [directQrUrl, setDirectQrUrl] = useState<string>('');
  const [answerRevealed, setAnswerRevealed] = useState(false);
  const [answerPinned, setAnswerPinned] = useState(false);
  const [answerHideLeftSec, setAnswerHideLeftSec] = useState(ANSWER_VEIL_AUTO_HIDE_SEC);

  const lastOpenScoresSignalRef = useRef<number>(openScoresSignal);
  const lastOpenCluesSignalRef = useRef<number>(openCluesSignal);

  const activeRoleShortTag = STAFF_ROLES.find((r) => r.id === roleId)?.shortTag ?? '總控';
  const clockRef = useRef<LiveClockState>(clock);
  clockRef.current = clock;
  const isCloudCommandRef = useRef<boolean>(isCloudCommand);
  isCloudCommandRef.current = isCloudCommand;
  const twistUnlockedRef = useRef<boolean>(twistUnlocked);
  twistUnlockedRef.current = twistUnlocked;
  const cloudTwistUpdatedAtRef = useRef<number>(cloudTwistUpdatedAtMs);
  cloudTwistUpdatedAtRef.current = cloudTwistUpdatedAtMs;
  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const roleShortTagRef = useRef<string>(activeRoleShortTag);
  roleShortTagRef.current = activeRoleShortTag;

  useEffect(() => {
    if (!unlocked) return;
    if (!syncConfigured || isCloudCommand) {
      void ensureInitialWorkspaceFileInCloud(Date.now() + serverTimeOffsetRef.current);
    }
  }, [unlocked, syncConfigured, isCloudCommand]);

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
        twistUnlocked || clock.stepIdx >= TWIST_STEP_IDX
          ? ['handbook', 'tools', 'dusk', 'area']
          : ['handbook', 'tools', 'dusk'];
      return ids.map((id) => tabMap.get(id)!);
    }
    return (['handbook', 'tools'] as const).map((id) => tabMap.get(id)!);
  }, [roleId, showAllTabs, twistUnlocked, clock.stepIdx]);

  const { publicState, staffState, canEdit, editMode, toggleEditMode, openStudio } = useSiteCopy();
  const resolvedTimelineSteps = useMemo(() => resolveTimelineSteps(publicState), [publicState]);
  const resolvedOmenCards = useMemo(() => resolveOmenCards(publicState), [publicState]);

  const allDirectPuzzles = useMemo<DirectPuzzleEntry[]>(
    () => [
      ...PUZZLE_REGISTRY.map((p) => {
        const meta = resolveWebPuzzleMeta(p, publicState, staffState);
        return {
          key: `web:${p.slug}`,
          kind: 'web' as const,
          slug: meta.slug,
          code: meta.code,
          lookupCode: meta.lookupCode,
          stage: meta.stage,
          category: meta.category,
          title: meta.title,
          hashRoute: `#/p/${meta.slug}`,
          answersText: meta.gmQuickAnswer,
          hintText: meta.gmHints[0]?.tip ?? '',
          gmHints: meta.gmHints,
          seeded: meta.seeded,
        };
      }),
      ...PHYSICAL_PUZZLES.map((p) => {
        const phys = resolvePhysicalPuzzle(p, publicState, staffState);
        return {
          key: `phys:${phys.slug}`,
          kind: 'physical' as const,
          slug: phys.slug,
          code: phys.code,
          lookupCode: phys.lookupCode,
          stage: phys.stage,
          category: phys.category,
          title: phys.title,
          hashRoute: `#/q/${phys.slug}`,
          answersText: phys.acceptedAnswers.join(' ／ '),
          hintText: phys.hint,
          gmHints: [],
          seeded: false,
        };
      }),
    ],
    [publicState, staffState],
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

  const totalPlotUnlocksCount = useMemo(
    () => playerPlotRecords.reduce((sum, r) => sum + r.clues.length, 0),
    [playerPlotRecords],
  );

  const openScoresTab = () => {
    audioFX.playTick();
    setActiveModal(null);
    setTab('scores');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCluesTab = () => {
    audioFX.playTick();
    setActiveModal(null);
    setTab('clues');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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

  // Persist active tab, selected role, and showAllTabs across navigation (post-login only)
  useEffect(() => {
    if (!unlocked) return;
    try {
      localStorage.setItem(GM_ACTIVE_TAB_KEY, tab);
    } catch {
      // ignore
    }
  }, [tab, unlocked]);

  useEffect(() => {
    if (!unlocked) return;
    try {
      localStorage.setItem(STAFF_ROLE_STORAGE_KEY, roleId);
    } catch {
      // ignore
    }
  }, [roleId, unlocked]);

  useEffect(() => {
    if (!unlocked) return;
    try {
      localStorage.setItem(STAFF_SHOW_ALL_TABS_KEY, showAllTabs ? '1' : '0');
    } catch {
      // ignore
    }
  }, [showAllTabs, unlocked]);

  // Gracefully switch to 'handbook' if current tab is not in the visible subset ('scores'/'clues'/'ops' are accessed via bottom bar / quick strip)
  useEffect(() => {
    if (!unlocked) return;
    if (tab !== 'scores' && tab !== 'clues' && tab !== 'ops' && !visibleTabs.some((t) => t.id === tab)) {
      setTab('handbook');
    }
  }, [visibleTabs, tab, unlocked]);

  // Sync active tab when navigated from bottom NavBar (?tab=...&sub=...)
  useEffect(() => {
    if (!unlocked || routeNavTick <= 0) return;
    if (requestedOpsSub && VALID_OPS_SUBS.includes(requestedOpsSub as GmOpsSubTab)) {
      setOpsSubTab(requestedOpsSub as GmOpsSubTab);
    }
    if (requestedTab && VALID_GM_TABS.includes(requestedTab as GmTab)) {
      setActiveModal(null);
      setTab(requestedTab as GmTab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [unlocked, requestedTab, requestedOpsSub, routeNavTick]);

  // Report unlocked/active/count state and active tab to App bottom NavBar
  useEffect(() => {
    if (unlocked) {
      onActiveTabChange?.(tab);
    }
    onGmNavStateChange?.({
      unlocked,
      scoresActive: unlocked && tab === 'scores',
      scoresCount: unlocked && isCloudStaff ? cloudPlayerScores.length : 0,
      cluesActive: unlocked && tab === 'clues',
      cluesCount: unlocked && isCloudStaff ? totalPlotUnlocksCount : 0,
    });
  }, [
    unlocked,
    tab,
    isCloudStaff,
    cloudPlayerScores.length,
    totalPlotUnlocksCount,
    onActiveTabChange,
    onGmNavStateChange,
  ]);

  // Open full-page Player Score Overview when bottom bar tab is clicked
  useEffect(() => {
    if (openScoresSignal > lastOpenScoresSignalRef.current) {
      lastOpenScoresSignalRef.current = openScoresSignal;
      if (unlocked) {
        setActiveModal(null);
        setTab('scores');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, [openScoresSignal, unlocked]);

  // Open full-page Personal Plot & Clue Console when bottom bar tab is clicked
  useEffect(() => {
    if (openCluesSignal > lastOpenCluesSignalRef.current) {
      lastOpenCluesSignalRef.current = openCluesSignal;
      if (unlocked) {
        setActiveModal(null);
        setTab('clues');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, [openCluesSignal, unlocked]);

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
    if (!confirmGlobalTwist) return;
    const id = window.setTimeout(() => setConfirmGlobalTwist(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmGlobalTwist]);

  useEffect(() => {
    return () => {
      if (copyToastTimerRef.current !== null) {
        window.clearTimeout(copyToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!unlocked || !syncConfigured) {
      setCloudUser(null);
      return;
    }
    return subscribeStaffCloudAuth((user) => {
      setCloudUser(user);
      if (user) {
        setCloudAuthError('');
      }
    });
  }, [unlocked, syncConfigured]);

  useEffect(() => {
    if (cloudUser || cloudPassword) return;
    setCloudEmail(roleId === 'command' ? firebaseCfg.defaultStaffEmail : defaultFieldStaffEmail);
  }, [roleId, cloudUser, cloudPassword, firebaseCfg.defaultStaffEmail, defaultFieldStaffEmail]);

  useEffect(() => {
    if (!unlocked || !syncConfigured || !isCloudStaff) {
      setCloudPlayerScores([]);
      setCloudScoreReviews({ officialWinner: 'auto', players: {} });
      setCloudScoreError('');
      return;
    }
    return subscribePlayerScoresAndReviews({
      onScores: (scores) => {
        setCloudScoreError('');
        setCloudPlayerScores(scores);
      },
      onReviews: (rev) => {
        setCloudScoreError('');
        setCloudScoreReviews(rev);
      },
      onError: (err) => {
        if (!isStaffSignOutInProgress()) setCloudScoreError(err);
      },
    });
  }, [unlocked, syncConfigured, isCloudStaff]);

  useEffect(() => {
    if (!unlocked || !syncConfigured || !isCloudStaff) {
      setPlotConfig({ ...DEFAULT_PLOT_CONFIG });
      setGmPlotMissions([]);
      setPlayerPlotRecords([]);
      setCloudPlotError('');
      return;
    }
    return subscribeGmPersonalPlot({
      onConfig: (cfg) => {
        setCloudPlotError('');
        setPlotConfig(cfg);
      },
      onGmMissions: (list) => {
        setCloudPlotError('');
        setGmPlotMissions(list);
      },
      onUnlocks: (records) => {
        setCloudPlotError('');
        setPlayerPlotRecords(records);
      },
      onError: (err) => {
        if (!isStaffSignOutInProgress()) setCloudPlotError(err);
      },
    });
  }, [unlocked, syncConfigured, isCloudStaff]);

  useEffect(() => {
    if (!unlocked || !syncConfigured || !isCloudStaff) {
      setLedgerConfig({ ...DEFAULT_LEDGER_CONFIG });
      setLedgerEvents([]);
      setStationLedgerEvents([]);
      setCloudLedgerError('');
      return;
    }
    return subscribeGameLedger({
      stationId: roleIdToDefaultStationId(roleId),
      isCommand: isCloudCommand,
      onConfig: (cfg) => {
        setCloudLedgerError('');
        setLedgerConfig(cfg);
      },
      onEvents: (ev) => {
        setCloudLedgerError('');
        setLedgerEvents(ev);
      },
      onStationEvents: (ev) => {
        setCloudLedgerError('');
        setStationLedgerEvents(ev);
      },
      onError: (err) => {
        if (!isStaffSignOutInProgress()) setCloudLedgerError(err);
      },
    });
  }, [unlocked, syncConfigured, isCloudStaff, isCloudCommand, roleId]);

  const handleToggleAllowPlayerLiveScore = async (allow: boolean) => {
    if (!isCloudCommand) return;
    const res = await setLedgerVisibilityConfigInCloud({
      allowPlayerLiveScore: allow,
      allowPlayerPropView: ledgerConfig.allowPlayerPropView,
      updatedAtMs: Date.now() + serverTimeOffsetMs,
      updatedBy: activeRoleShortTag,
    });
    if (res.ok) {
      showToast(allow ? '已開放玩家即時查看官方分數紀錄' : '已關閉玩家即時查看官方分數紀錄');
    } else {
      showToast(res.error);
    }
  };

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
    if (!unlocked) return;
    try {
      if (drawnOmen) {
        localStorage.setItem(GM_DRAWN_OMEN_KEY, JSON.stringify(drawnOmen));
      } else {
        localStorage.removeItem(GM_DRAWN_OMEN_KEY);
      }
    } catch {
      // ignore
    }
  }, [drawnOmen, unlocked]);

  useEffect(() => {
    if (!unlocked) return;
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
  }, [awakenUrl, unlocked]);

  useEffect(() => {
    if (!unlocked || activeModal !== 'puzzleQr' || !selectedDirectFullUrl) {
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
  }, [unlocked, activeModal, selectedDirectFullUrl]);

  const showToast = (notice: string) => {
    setCopyToast(notice);
    if (copyToastTimerRef.current !== null) {
      window.clearTimeout(copyToastTimerRef.current);
    }
    copyToastTimerRef.current = window.setTimeout(() => {
      setCopyToast('');
      copyToastTimerRef.current = null;
    }, 2800);
  };

  const updateClock = (updater: (prev: LiveClockState) => LiveClockState, shouldSync = true) => {
    const next = updater(clockRef.current);
    clockRef.current = next;
    onChangeClock(next);
    if (
      shouldSync &&
      unlocked &&
      isGmSessionUnlocked() &&
      isCloudCommandRef.current &&
      liveStatus !== 'unconfigured'
    ) {
      const serverNow = Date.now() + serverTimeOffsetRef.current;
      void publishCloudLiveState({
        twistUnlocked: twistUnlockedRef.current,
        twistUpdatedAtMs: cloudTwistUpdatedAtRef.current,
        clock: next,
        updatedAtMs: serverNow,
        updatedBy: roleShortTagRef.current,
      }).then((res) => {
        if (!res.ok) {
          showToast(res.error);
        }
      });
    }
  };

  const handleCloudSignIn = async (e?: React.FormEvent) => {
    e?.preventDefault();
    audioFX.unlock();
    setCloudAuthBusy(true);
    setCloudAuthError('');
    const res = await signInStaffCloud(cloudEmail, cloudPassword);
    setCloudAuthBusy(false);
    if (res.ok) {
      setCloudUser(res.user);
      setCloudPassword('');
      setShowDeputyCloudLogin(false);
      audioFX.playTick();
      const signedRole = getStaffCloudRole(res.user, firebaseCfg.defaultStaffEmail);
      showToast(
        signedRole === 'command'
          ? '☁️ 已登入總控，切換時段與反轉會同步全場！'
          : '☁️ 已登入關主協作帳號，可即時同步煙囪屋與查看分數總覽！',
      );
    } else {
      audioFX.playError();
      setCloudAuthError(res.error);
    }
  };

  const handleCloudSignOut = async () => {
    audioFX.playTick();
    setCloudScoreError('');
    setCloudPlotError('');
    setCloudLedgerError('');
    setCloudAuthError('');
    setCloudTwistError('');
    await signOutStaffCloud();
    setCloudUser(null);
    setConfirmGlobalTwist(null);
    setShowDeputyCloudLogin(false);
    showToast('已登出雲端帳號，改為接收同步模式');
  };

  const handleGlobalTwistTap = async (targetUnlock: boolean) => {
    audioFX.unlock();
    setCloudTwistError('');
    const expected = targetUnlock ? 'unlock' : 'relock';
    if (confirmGlobalTwist !== expected) {
      audioFX.playWarningTick();
      setConfirmGlobalTwist(expected);
      return;
    }
    setConfirmGlobalTwist(null);
    setCloudSyncBusy(true);
    const serverNow = Date.now() + serverTimeOffsetRef.current;
    const res = await publishCloudLiveState({
      twistUnlocked: targetUnlock,
      twistUpdatedAtMs: serverNow,
      clock: clockRef.current,
      updatedAtMs: serverNow,
      updatedBy: roleShortTagRef.current,
    });
    setCloudSyncBusy(false);
    if (res.ok) {
      cloudTwistUpdatedAtRef.current = serverNow;
      twistUnlockedRef.current = targetUnlock;
      if (targetUnlock) {
        audioFX.playTwistReveal();
        onUnlockTwist();
        showToast('⚡ 已即時同步反轉至全場手機！');
      } else {
        audioFX.playTick();
        onRelockTwist();
        showToast('🔒 已即時將全場手機切回上半場！');
      }
    } else {
      audioFX.playError();
      setCloudTwistError(res.error);
      showToast(res.error);
    }
  };

  const handlePushNowToCloud = async () => {
    audioFX.unlock();
    setCloudSyncBusy(true);
    setCloudAuthError('');
    const serverNow = Date.now() + serverTimeOffsetRef.current;
    const res = await publishCloudLiveState({
      twistUnlocked: twistUnlockedRef.current,
      twistUpdatedAtMs: serverNow,
      clock: clockRef.current,
      updatedAtMs: serverNow,
      updatedBy: roleShortTagRef.current,
    });
    setCloudSyncBusy(false);
    if (res.ok) {
      cloudTwistUpdatedAtRef.current = serverNow;
      audioFX.playTick();
      showToast('☁️ 已將本機最新進度推送到全場手機！');
    } else {
      audioFX.playError();
      setCloudAuthError(res.error);
      showToast(res.error);
    }
  };

  // Sync local countdown readout whenever clock or serverTimeOffsetMs changes (NO cloud writeback!)
  useEffect(() => {
    if (!unlocked) return;
    const nextRem = computeRemainingSec(clock, Date.now() + serverTimeOffsetMs);
    setRemainingSec(nextRem);
    prevRemRef.current = nextRem;
    if (nextRem > 60) {
      warnedStepKeyRef.current = '';
    }
    if (!clock.running) {
      setPendingClockAction(null);
    }
  }, [clock, serverTimeOffsetMs, unlocked]);

  // Screen Wake Lock while countdown clock is running (post-login only, with visibilitychange re-acquire)
  useEffect(() => {
    if (!unlocked || !clock.running) {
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
  }, [unlocked, clock.running]);

  // Countdown tick with single-fire 60-second warning chime guard (post-login only)
  useEffect(() => {
    if (!unlocked || !clock.running) return;
    const stepWarnKey = `${clock.stepIdx}:${clock.startedAtMs ?? 0}`;
    const id = window.setInterval(() => {
      const rem = computeRemainingSec(clock, Date.now() + serverTimeOffsetMs);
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
        updateClock(
          (prev) => ({
            ...prev,
            running: false,
            baseRemainingSec: 0,
            startedAtMs: null,
          }),
          isCloudCommandRef.current,
        );
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [unlocked, clock, serverTimeOffsetMs]);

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
    setConfirmGlobalTwist(null);
    setShowDeputyCloudLogin(false);
    setCloudAuthError('');
    setCloudTwistError('');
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
      } catch {
        // ignore
      }
      markGmSessionUnlocked(now);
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

  const handleLogoutTap = async () => {
    if (!confirmLogout) {
      audioFX.playWarningTick();
      setConfirmLogout(true);
      return;
    }
    setConfirmLogout(false);
    setActiveModal(null);
    setUnlocked(false);
    setConfirmGlobalTwist(null);
    setShowDeputyCloudLogin(false);
    setCloudScoreError('');
    setCloudPlotError('');
    setCloudLedgerError('');
    setCloudAuthError('');
    setCloudTwistError('');
    setCloudUser(null);
    if (onGmLogout) {
      await onGmLogout();
    } else {
      await signOutStaffCloud();
      clearGmSession();
    }
  };

  const activeStep = resolvedTimelineSteps[clock.stepIdx] ?? resolvedTimelineSteps[0];
  const fullStepSec = getStepDurationSec(activeStep, clock.extendedDay40);
  const stepHasElapsed = remainingSec < fullStepSec;
  const currentStepPill = formatStaffStepPill(activeStep);

  const commitSelectStep = (nextIdx: number, closeStepsModal = false) => {
    if (!canControlGlobalProgress) return;
    const clamped = Math.max(0, Math.min(resolvedTimelineSteps.length - 1, nextIdx));
    audioFX.playTick();
    setConfirmClockReset(false);
    setPendingClockAction(null);
    warnedStepKeyRef.current = '';
    updateClock((prev) => ({
      ...prev,
      stepIdx: clamped,
      running: false,
      baseRemainingSec: getStepDurationSec(resolvedTimelineSteps[clamped], prev.extendedDay40),
      startedAtMs: null,
    }));
    if (closeStepsModal) {
      setActiveModal(null);
    }
  };

  const commitToggleDayMode40 = (extended: boolean) => {
    if (!canControlGlobalProgress) return;
    audioFX.playTick();
    if (activeStep.phaseKind === 'day') {
      setConfirmClockReset(false);
      setPendingClockAction(null);
      warnedStepKeyRef.current = '';
    }
    updateClock((prev) => {
      const step = resolvedTimelineSteps[prev.stepIdx];
      if (step.phaseKind !== 'day') {
        return {
          ...prev,
          extendedDay40: extended,
        };
      }
      const nextDuration = getStepDurationSec(step, extended);
      return {
        ...prev,
        extendedDay40: extended,
        running: false,
        baseRemainingSec: nextDuration,
        startedAtMs: null,
      };
    });
    if (activeStep.phaseKind !== 'day') {
      showToast(
        extended
          ? '已設定日間為 40 分鐘制（目前非日間倒數不受影響）'
          : '已切回日間 30 分鐘制（目前非日間倒數不受影響）',
      );
    }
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
    if (!canControlGlobalProgress) return;
    audioFX.unlock();
    audioFX.playTick();
    setConfirmClockReset(false);
    setPendingClockAction(null);
    const serverNow = Date.now() + serverTimeOffsetRef.current;
    updateClock((prev) => {
      if (prev.running) {
        const rem = computeRemainingSec(prev, serverNow);
        return { ...prev, running: false, baseRemainingSec: rem, startedAtMs: null };
      }
      const startBase =
        prev.baseRemainingSec > 0
          ? prev.baseRemainingSec
          : getStepDurationSec(resolvedTimelineSteps[prev.stepIdx], prev.extendedDay40);
      return { ...prev, running: true, baseRemainingSec: startBase, startedAtMs: serverNow };
    });
  };

  const adjustClockSeconds = (deltaSec: number) => {
    if (!canControlGlobalProgress) return;
    audioFX.playTick();
    const serverNow = Date.now() + serverTimeOffsetRef.current;
    updateClock((prev) => {
      const rem = computeRemainingSec(prev, serverNow);
      const nextRem = Math.max(0, rem + deltaSec);
      return prev.running
        ? { ...prev, baseRemainingSec: nextRem, startedAtMs: serverNow }
        : { ...prev, baseRemainingSec: nextRem };
    });
  };

  const copyText = async (text: string, notice: string) => {
    audioFX.playTick();
    try {
      await navigator.clipboard.writeText(text);
      showToast(notice);
    } catch {
      showToast('複製失敗，請長按文字手動複製');
    }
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

    if (Object.prototype.hasOwnProperty.call(parsedMap, 'polar_village_twist_unlocked')) {
      const twistVal = parsedMap.polar_village_twist_unlocked;
      if (twistVal === '1' || twistVal === true) {
        onUnlockTwist();
      } else {
        onRelockTwist();
      }
    }

    const nextClock = loadLiveClock();
    onChangeClock(nextClock);
    setRemainingSec(computeRemainingSec(nextClock, Date.now() + serverTimeOffsetRef.current));
    setDrawnOmen(loadSavedOmen());
    setRestoreRevision((n) => n + 1);
    setBackupJsonInput('');
    setBackupNotice(`✅ 已還原 ${restoredCount} 項控場資料（計時、下半場狀態、暗拍、據點、貼紙與已抽事件卡均已同步）！`);
    audioFX.playVictory();
  };

  if (!unlocked) {
    return (
      <div className="relative z-10 max-w-md mx-auto px-4 pt-10 pb-10">
        <div className="rounded-2xl pv-gold-card pv-hero-plaque p-6 space-y-4">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 mx-auto rounded-2xl pv-well border border-gold-400/40 flex items-center justify-center text-gold-300">
              <Lock className="w-5 h-5" aria-hidden="true" />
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
          <form
            onSubmit={(e) => {
              e.preventDefault();
              tryLogin();
            }}
            className="flex gap-2"
          >
            <input
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              enterKeyHint="done"
              maxLength={8}
              disabled={loginCdLeftSec > 0}
              aria-label="工作人員密碼"
              aria-invalid={pinErr ? 'true' : undefined}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                if (pinErr) setPinErr(false);
              }}
              placeholder={loginCdLeftSec > 0 ? `請等待 ${loginCdLeftSec} 秒…` : '請輸入工作人員密碼'}
              className="flex-1 min-w-0 min-h-[50px] px-3.5 py-2.5 rounded-xl pv-well border border-gold-500/40 font-mono text-base text-white tracking-[0.2em] placeholder:font-sans placeholder:tracking-normal placeholder:text-sm placeholder:text-[#658779] focus:outline-none focus:border-gold-300 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={loginCdLeftSec > 0}
              className="min-h-[50px] px-5 py-2.5 rounded-xl pv-btn-brass font-extrabold text-sm whitespace-nowrap shrink-0 disabled:opacity-45"
            >
              {loginCdLeftSec > 0 ? `${loginCdLeftSec}s` : '登入'}
            </button>
          </form>
          {loginCdLeftSec > 0 ? (
            <div
              role="alert"
              className="rounded-xl bg-amber-950/75 border border-amber-400/45 px-3 py-2 text-xs font-bold text-amber-200 text-center"
            >
              ⏳ 密碼連續錯誤已達 3 次，請等待 <span className="font-mono tabular-nums">{loginCdLeftSec}</span> 秒後再試
            </div>
          ) : (
            pinErr && (
              <div
                role="alert"
                className="rounded-xl bg-crimson-900/75 border border-rose-400/50 px-3 py-2 text-xs font-semibold text-rose-200 text-center"
              >
                密碼錯誤，請向總控確認工作人員密碼
              </div>
            )
          )}
          <div className="pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => {
                audioFX.playTick();
                if (onNavigate) {
                  onNavigate('#/jailer');
                } else {
                  window.location.hash = '#/jailer';
                }
              }}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold text-rose-200 border-rose-400/35"
            >
              🔒 獄卒專用放人入口（#/jailer）→
            </button>
          </div>
        </div>
      </div>
    );
  }

  const parsedSeed = Number(answerSeed.replace(/[^0-9]/g, ''));
  const rawBroadcastText =
    activeStep.phaseKind === 'twist' ? twistBroadcastText : activeStep.broadcastTemplate;
  const activeBroadcastText =
    clock.extendedDay40 && activeStep.phaseKind === 'day'
      ? rawBroadcastText.replace(/30 分鐘/g, '40 分鐘')
      : rawBroadcastText;
  const clockProgressPct = fullStepSec > 0 ? Math.min(100, Math.max(0, (remainingSec / fullStepSec) * 100)) : 0;

  const activeDashboardSyncError =
    liveSyncError || cloudLedgerError || cloudScoreError || cloudPlotError;

  const cloudPillConfig = (() => {
    if (liveStatus === 'unconfigured') {
      return {
        label: '單機模式',
        dotClass: 'bg-[#7d9c8e]',
        pillClass: 'bg-white/[0.06] border-white/20 text-[#bdd6cb] hover:border-gold-400/45',
      };
    }
    if (liveStatus === 'connecting') {
      return {
        label: '☁️ 連線中',
        dotClass: 'bg-amber-400 animate-pulse',
        pillClass: 'bg-amber-950/80 border-amber-400/55 text-amber-200',
      };
    }
    if (liveStatus === 'offline') {
      return {
        label: '☁️ 已離線',
        dotClass: 'bg-rose-400 animate-pulse',
        pillClass: 'bg-crimson-950/85 border-rose-400/60 text-rose-200',
      };
    }
    if (activeDashboardSyncError) {
      return {
        label: '⚠️ 權限／同步異常',
        dotClass: 'bg-rose-400 animate-pulse',
        pillClass: 'bg-crimson-950/85 border-rose-400/60 text-rose-200',
      };
    }
    if (isCloudCommand) {
      return {
        label: '☁️ 雲端主控',
        dotClass: 'bg-emerald-400 pv-live-dot',
        pillClass: 'bg-emerald-950/80 border-emerald-400/55 text-emerald-200',
      };
    }
    if (cloudRole === 'staff') {
      return {
        label: '☁️ 關主連線',
        dotClass: 'bg-emerald-400 pv-live-dot',
        pillClass: 'bg-teal-950/85 border-emerald-400/55 text-emerald-200',
      };
    }
    return {
      label: '☁️ 同步接收',
      dotClass: 'bg-sky-400 pv-live-dot',
      pillClass: 'bg-sky-950/80 border-sky-400/55 text-sky-200',
    };
  })();

  return (
    <div className="relative z-10 max-w-lg mx-auto px-3.5 pt-3.5 pb-10 space-y-3">
      {/* 1. Clean, Zero-Truncation Cockpit Top Bar */}
      <header
        className={`rounded-2xl ${twistUnlocked ? 'pv-twist-card' : 'pv-gold-card'} px-3.5 py-3 flex items-center justify-between gap-2`}
      >
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h1 className="font-serif text-[15px] font-extrabold text-gold-200 leading-tight tracking-wide whitespace-nowrap">
              工作人員控場台
            </h1>
            <span className="px-2 py-0.5 rounded-full bg-gold-400/15 border border-gold-400/45 text-[10px] font-extrabold text-gold-200 whitespace-nowrap">
              {activeRoleShortTag}
            </span>
            {twistUnlocked && (
              <span className="px-2 py-0.5 rounded-full bg-crimson-800/85 border border-rose-400/55 text-[10px] font-extrabold text-rose-100 whitespace-nowrap">
                下半場
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/40 border border-gold-500/35 text-[11px] font-extrabold text-[#e4f2eb] whitespace-nowrap max-w-full">
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  clock.running ? 'bg-emerald-400 pv-live-dot' : 'bg-gold-400/75'
                }`}
              />
              <span className="font-mono tabular-nums text-gold-300 shrink-0">
                第 {clock.stepIdx + 1}/{resolvedTimelineSteps.length} 步
              </span>
              <span aria-hidden="true" className="text-gold-500/60">
                ·
              </span>
              <span className="truncate">{currentStepPill}</span>
            </div>
            <button
              type="button"
              onClick={() => openModal('settings')}
              aria-label={`雲端同步狀態：${cloudPillConfig.label}，點擊設定`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-extrabold whitespace-nowrap active:scale-95 transition-transform ${cloudPillConfig.pillClass}`}
            >
              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full shrink-0 ${cloudPillConfig.dotClass}`} />
              <span>{cloudPillConfig.label}</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={handleJumpToClock}
          aria-label="前往全場計時"
          className={`min-h-[44px] px-3 py-1.5 rounded-xl font-mono tabular-nums text-xs font-extrabold border shrink-0 whitespace-nowrap active:scale-95 transition-transform flex items-center gap-1.5 ${
            clock.running
              ? remainingSec <= 60
                ? 'bg-crimson-800 border-rose-400 text-white pv-urgent'
                : 'bg-emerald-950/85 border-emerald-400/70 text-emerald-200'
              : 'pv-well border-gold-500/40 text-gold-200'
          }`}
        >
          <span aria-hidden="true">{clock.running ? '▶' : '⏸'}</span>
          <span className="text-sm">{formatMMSS(remainingSec * 1000)}</span>
        </button>
      </header>

      {syncConfigured && activeDashboardSyncError && (
        <div
          role="alert"
          className={`rounded-2xl border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2.5 ${
            activeDashboardSyncError.includes('權限') || activeDashboardSyncError.includes('Firebase')
              ? 'bg-crimson-950/85 border-rose-400/55 text-rose-100'
              : 'bg-amber-950/85 border-amber-400/55 text-amber-100'
          }`}
        >
          <span className="font-bold leading-relaxed min-w-0">⚠️ {activeDashboardSyncError}</span>
          <button
            type="button"
            onClick={() => openModal('settings')}
            className="min-h-[40px] px-2.5 py-1 rounded-xl bg-black/35 border border-white/20 text-[11px] font-extrabold text-gold-200 shrink-0 whitespace-nowrap active:scale-95"
          >
            診斷設定
          </button>
        </div>
      )}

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
                aria-current={tab === t.id ? 'page' : undefined}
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
                <span aria-hidden="true" className="text-sm leading-none">
                  {t.emoji}
                </span>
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
              className="min-h-[44px] px-3.5 py-2 rounded-xl pv-btn-ghost text-[11px] font-bold text-[#cfe3da]"
            >
              ↺ 收合為本崗位常用分頁
            </button>
          </div>
        )}

        {/* Quick Operational Workflow Strip: 兌獎核銷 / 道具劇情 / 獨立道具 / 篤灰總覽 / 永久解題 / 異空間檔案 */}
        <div
          aria-label="現場即時核銷與同步工具"
          className="grid grid-cols-2 sm:grid-cols-3 gap-1.5"
        >
          {(
            [
              { id: 'redeem', label: '🎁 兌獎核銷' },
              { id: 'events', label: '🎭 道具劇情' },
              { id: 'items', label: '🎒 獨立道具' },
              { id: 'snitch', label: '🕵️ 篤灰總覽' },
              { id: 'riddles', label: '🗝️ 永久解題' },
              { id: 'workspace', label: '◈ 異空間檔案' },
            ] as const
          ).map((item) => {
            const active = tab === 'ops' && opsSubTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  audioFX.playTick();
                  setOpsSubTab(item.id);
                  setTab('ops');
                }}
                className={`min-h-[42px] px-1.5 py-1.5 rounded-xl border text-[11px] font-extrabold whitespace-nowrap transition-colors ${
                  active
                    ? 'pv-btn-brass'
                    : twistUnlocked
                    ? 'pv-twist-well border-white/15 text-[#decdd9] hover:text-white'
                    : 'pv-well border-gold-500/25 text-[#cde3d8] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Global Copy Feedback Toast */}
      {copyToast && (
        <div
          role="status"
          className="rounded-xl bg-emerald-950/95 border border-emerald-400/65 px-3.5 py-2.5 text-xs font-extrabold text-emerald-100 text-center shadow-lg pv-pop-in"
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
          onOpenTwistModal={isCommandRole ? () => openModal('twist') : undefined}
          twistBroadcastText={twistBroadcastText}
        />
      )}

      {/* TAB 2: 全場計時 (Outdoor Cockpit Focus + Progress Track + 3 Pop-Up Triggers) */}
      {tab === 'clock' && (
        <section className="space-y-3">
          <div
            className={`rounded-2xl ${
              twistUnlocked ? 'pv-twist-card' : 'pv-gold-card'
            } pv-hero-plaque p-4 text-center space-y-3.5`}
          >
            {/* Compact 1-line Cloud Sync Status Strip */}
            {isCloudCommand ? (
              <div className="rounded-xl bg-emerald-950/70 border border-emerald-400/45 px-3 py-2 text-[11px] font-bold text-emerald-200 flex items-center justify-center gap-1.5 text-left">
                <span aria-hidden="true" className="w-2 h-2 rounded-full bg-emerald-400 pv-live-dot shrink-0" />
                <span>☁️ 雲端主控中：切換時段與倒數會即時同步到全場手機</span>
              </div>
            ) : syncConfigured ? (
              isCommandRole ? (
                <div className="rounded-xl bg-sky-950/70 border border-sky-400/45 px-3 py-1.5 text-[11px] font-bold text-sky-100 flex items-center justify-between gap-2 text-left">
                  <span className="min-w-0">
                    {cloudRole === 'staff'
                      ? '📡 目前為關主帳號（計時須總控帳號操作）'
                      : '📡 同步接收中（目前唯讀，計時自動跟隨總控）'}
                  </span>
                  <button
                    type="button"
                    onClick={() => openModal('settings')}
                    className="min-h-[44px] px-3 py-1.5 rounded-lg pv-btn-brass text-[11px] font-extrabold shrink-0 whitespace-nowrap"
                  >
                    登入總控
                  </button>
                </div>
              ) : (
                <div className="rounded-xl bg-sky-950/70 border border-sky-400/45 px-3 py-2 text-[11px] font-bold text-sky-100 flex items-center justify-center gap-1.5 text-left">
                  <span aria-hidden="true" className="w-2 h-2 rounded-full bg-sky-400 pv-live-dot shrink-0" />
                  <span>📡 由總控統一控時（此畫面自動同步，無須操作）</span>
                </div>
              )
            ) : (
              <div className="rounded-xl pv-well border-white/15 px-3 py-1.5 text-[11px] font-semibold text-[#bfd8ce] flex items-center justify-between gap-2 text-left">
                <span className="min-w-0">單機計時模式（尚未設定雲端同步）</span>
                <button
                  type="button"
                  onClick={() => openModal('settings')}
                  className="min-h-[44px] px-3 py-1.5 rounded-lg pv-btn-ghost text-[11px] font-extrabold text-gold-200 shrink-0 whitespace-nowrap"
                >
                  雲端設定
                </button>
              </div>
            )}

            {/* Schedule & Day Duration Toggle (or read-only indicator when following Command) */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span
                className={`px-2.5 py-1.5 rounded-xl ${
                  twistUnlocked ? 'pv-twist-well' : 'pv-well'
                } font-mono tabular-nums text-[11px] text-gold-300 whitespace-nowrap`}
              >
                預計 {activeStep.meetingClock}
                {clock.extendedDay40 && activeStep.phaseKind === 'day' ? '（40分制）' : ''}
              </span>

              {canControlGlobalProgress ? (
                <div
                  className={`flex gap-1 p-1 rounded-xl ${
                    twistUnlocked ? 'pv-twist-well' : 'pv-well'
                  } shrink-0`}
                >
                  <button
                    type="button"
                    aria-pressed={!clock.extendedDay40}
                    onClick={() => {
                      if (!clock.extendedDay40) return;
                      if (activeStep.phaseKind !== 'day') {
                        commitToggleDayMode40(false);
                        return;
                      }
                      guardWhileRunning('day30', '切換為日間 30 分鐘', 'controls', () => commitToggleDayMode40(false));
                    }}
                    className={`min-h-[44px] px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
                      pendingClockAction?.key === 'day30'
                        ? 'bg-amber-500 text-pine-950 border-amber-200'
                        : !clock.extendedDay40
                        ? 'bg-gold-400 text-pine-950 border-gold-200 shadow-sm'
                        : 'border-transparent text-[#b5cdc3] hover:text-white'
                    }`}
                  >
                    日間 30 分鐘
                  </button>
                  <button
                    type="button"
                    aria-pressed={clock.extendedDay40}
                    onClick={() => {
                      if (clock.extendedDay40) return;
                      if (activeStep.phaseKind !== 'day') {
                        commitToggleDayMode40(true);
                        return;
                      }
                      guardWhileRunning('day40', '切換為日間 40 分鐘', 'controls', () => commitToggleDayMode40(true));
                    }}
                    className={`min-h-[44px] px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
                      pendingClockAction?.key === 'day40'
                        ? 'bg-amber-500 text-pine-950 border-amber-200'
                        : clock.extendedDay40
                        ? 'bg-emerald-400 text-pine-950 border-emerald-200 shadow-sm'
                        : 'border-transparent text-[#b5cdc3] hover:text-white'
                    }`}
                  >
                    日間 40 分鐘
                  </button>
                </div>
              ) : (
                <span
                  className={`px-2.5 py-1.5 rounded-xl ${
                    twistUnlocked ? 'pv-twist-well' : 'pv-well'
                  } text-[11px] font-bold text-[#cfe3da] whitespace-nowrap`}
                >
                  日間 {clock.extendedDay40 ? '40' : '30'} 分鐘制
                </span>
              )}
            </div>

            <div className="space-y-0.5">
              <div
                className={`text-xs font-bold tracking-wide ${
                  twistUnlocked ? 'text-rose-300' : 'text-gold-300'
                }`}
              >
                {activeStep.roundLabel}
              </div>
              <div className="font-serif text-xl font-extrabold text-gold-200 leading-snug tracking-wide">
                {activeStep.phaseLabel}
              </div>
            </div>

            {/* High-Contrast Recessed Timer Readout + Live Progress Bar */}
            <div
              className={`rounded-2xl ${
                twistUnlocked ? 'pv-twist-well' : 'pv-well'
              } px-4 py-4 space-y-3`}
            >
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

            <p className={`text-xs leading-relaxed ${twistUnlocked ? 'text-[#e2d3df]' : 'text-[#c8ded4]'}`}>
              {activeStep.summary}
            </p>

            {canControlGlobalProgress ? (
              <>
                {/* Inline 2-tap running-clock guard banner */}
                {pendingClockAction && pendingClockAction.source === 'controls' && (
                  <div
                    role="alert"
                    className="rounded-xl bg-amber-950/90 border border-amber-400/70 px-3 py-2.5 text-left space-y-2 pv-pop-in"
                  >
                    <div className="flex items-start gap-1.5 text-xs font-bold text-amber-100 leading-snug">
                      <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>倒數進行中，再點一次確認切換（{pendingClockAction.label}）</span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const action = pendingClockAction;
                          setPendingClockAction(null);
                          action.run();
                        }}
                        className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-amber-400 text-pine-950 text-xs font-extrabold active:scale-[0.98]"
                      >
                        確認切換
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          audioFX.playTick();
                          setPendingClockAction(null);
                        }}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl pv-btn-ghost text-xs font-bold"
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
                        : 'pv-btn-ghost border-white/15'
                    }`}
                    title="上一段"
                    aria-label="上一段"
                  >
                    <SkipBack className="w-4 h-4" aria-hidden="true" />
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
                    {clock.running ? (
                      <Pause className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Play className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>{clock.running ? '暫停倒數' : '開始倒數'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={clock.stepIdx >= resolvedTimelineSteps.length - 1}
                    onClick={() =>
                      guardWhileRunning('next', '切至下一段', 'controls', () => commitSelectStep(clock.stepIdx + 1))
                    }
                    className={`min-h-[50px] rounded-xl border text-white flex items-center justify-center disabled:opacity-35 active:scale-95 transition-transform ${
                      pendingClockAction?.key === 'next'
                        ? 'bg-amber-500 text-pine-950 border-amber-200'
                        : 'pv-btn-ghost border-white/15'
                    }`}
                    title="下一段"
                    aria-label="下一段"
                  >
                    <SkipForward className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Time Adjustment + 2-Tap Reset */}
                <div className="grid grid-cols-3 gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => adjustClockSeconds(-60)}
                    className="min-h-[44px] py-2 rounded-xl pv-btn-ghost text-[#dceae3] font-mono tabular-nums font-bold"
                  >
                    −1 分
                  </button>
                  <button
                    type="button"
                    onClick={handleResetStepTap}
                    className={`min-h-[44px] py-2 px-1 rounded-xl border font-extrabold flex items-center justify-center gap-1 transition-colors ${
                      confirmClockReset
                        ? 'bg-crimson-700 border-amber-300 text-white shadow'
                        : 'pv-btn-ghost text-gold-300'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">{confirmClockReset ? '⚠️ 再點重設' : '重設本段'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustClockSeconds(60)}
                    className="min-h-[44px] py-2 rounded-xl pv-btn-ghost text-[#dceae3] font-mono tabular-nums font-bold"
                  >
                    +1 分補時
                  </button>
                </div>
              </>
            ) : (
              <div
                className={`rounded-2xl ${
                  twistUnlocked ? 'pv-twist-well' : 'pv-well'
                } border border-sky-400/35 px-3.5 py-3 space-y-2.5 text-center`}
              >
                <div className="text-xs font-extrabold text-sky-100 leading-relaxed">
                  🔒 全場計時由總控統一操作，各崗位手機自動同步倒數與任務
                </div>
                {isCommandRole && (
                  <button
                    type="button"
                    onClick={() => openModal('settings')}
                    className="w-full min-h-[44px] py-2 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
                  >
                    <span>☁️ 我是總控：點此登入解鎖控場權限</span>
                  </button>
                )}
              </div>
            )}

            {/* One-tap Broadcast Template + Direct Publish to Announcement Board */}
            <div className="space-y-2 pt-0.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void copyText(activeBroadcastText, '已複製本段廣播稿！')}
                  className="min-h-[46px] py-2.5 px-2.5 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>複製本段廣播稿</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    void publishAnnouncementInCloud({
                      title: `${currentStepPill}・大會廣播`,
                      body: activeBroadcastText,
                      category: activeStep.phaseKind === 'twist' ? 'urgent' : 'broadcast',
                      pinned: activeStep.phaseKind === 'twist',
                      authorTag: activeRoleShortTag,
                      nowMs: Date.now() + serverTimeOffsetRef.current,
                    }).then((res) => {
                      if (!res.ok) {
                        audioFX.playError();
                        showToast(res.error);
                      } else {
                        audioFX.playVictory();
                        showToast('已發佈本段廣播至「公告欄」！');
                      }
                    });
                  }}
                  className="min-h-[46px] py-2.5 px-2.5 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Megaphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>發佈至公告欄</span>
                </button>
              </div>
              <button
                type="button"
                aria-expanded={showClockBroadcastPreview}
                aria-controls="gm-clock-broadcast-preview"
                onClick={() => {
                  audioFX.playTick();
                  setShowClockBroadcastPreview((v) => !v);
                }}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl ${
                  twistUnlocked ? 'pv-twist-well' : 'pv-well'
                } text-xs font-bold text-gold-300 flex items-center justify-center gap-1.5 active:scale-[0.99] transition-colors hover:border-gold-400/45`}
              >
                <span>{showClockBroadcastPreview ? '收合本段廣播稿' : '預覽本段廣播稿'}</span>
                {showClockBroadcastPreview ? (
                  <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
              </button>
              {showClockBroadcastPreview && (
                <pre
                  id="gm-clock-broadcast-preview"
                  className={`whitespace-pre-wrap font-sans text-xs leading-relaxed text-left ${
                    twistUnlocked ? 'pv-twist-well text-[#ece2e8]' : 'pv-well text-[#e4f2eb]'
                  } rounded-xl p-3.5 break-words select-all pv-pop-in`}
                >
                  {activeBroadcastText}
                </pre>
              )}
            </div>
          </div>

          {/* 3 Clean Pop-Up Modal Trigger Buttons */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => openModal('steps')}
              className="w-full min-h-[56px] rounded-2xl pv-gold-card pv-tile px-4 py-3 flex items-center justify-between gap-2 text-left"
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-gold-200">
                  {canControlGlobalProgress
                    ? `📋 切換其他時段（${TIMELINE_STEPS.length} 步總表）`
                    : `📋 查看全場時段（${TIMELINE_STEPS.length} 步總表・唯讀）`}
                </div>
                <div className="text-[11px] text-[#a6c2b6] mt-0.5 truncate">
                  目前第 <span className="font-mono tabular-nums">{clock.stepIdx + 1}</span> /{' '}
                  <span className="font-mono tabular-nums">{TIMELINE_STEPS.length}</span> 步・{currentStepPill}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => openModal('omen')}
              className="w-full min-h-[56px] rounded-2xl pv-gold-card pv-tile px-4 py-3 flex items-center justify-between gap-2 text-left"
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-gold-200">🌠 抽本輪事件卡（異星噩兆）</div>
                <div className="text-[11px] text-[#a6c2b6] mt-0.5 truncate">
                  {drawnOmen ? `上次抽出：${drawnOmen.title}` : '回合交接時隨機抽出並複製廣播'}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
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
                <ChevronRight className="w-4 h-4 text-gold-300" aria-hidden="true" />
              </div>
            </button>

            <button
              type="button"
              onClick={openCluesTab}
              className="w-full min-h-[56px] rounded-2xl pv-twist-card pv-tile px-4 py-3 flex items-center justify-between gap-2 text-left"
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-gold-200">
                  📜 個人劇情與線索總控（已解鎖 {totalPlotUnlocksCount} 張）
                </div>
                <div className="text-[11px] text-[#d5c3d1] mt-0.5 truncate">
                  任務驗證碼設定・最終線索兌換開關・解鎖進度
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${
                    plotConfig.finalClueOpen
                      ? 'bg-emerald-950/85 border-emerald-400/70 text-emerald-200'
                      : 'bg-black/45 border-amber-400/55 text-amber-200'
                  }`}
                >
                  {plotConfig.finalClueOpen ? '最終已開' : '最終未開'}
                </span>
                <ChevronRight className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
              </div>
            </button>

            {twistUnlocked && (
              <button
                type="button"
                onClick={openScoresTab}
                className="w-full min-h-[56px] rounded-2xl pv-twist-card pv-tile px-4 py-3 flex items-center justify-between gap-2 text-left"
              >
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-gold-200">
                    🏆 全場玩家分數總覽（已交 {cloudPlayerScores.length} 人）
                  </div>
                  <div className="text-[11px] text-[#d5c3d1] mt-0.5 truncate">
                    即時排行榜・官方勝方判定・核實與隱藏加分
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
              </button>
            )}
          </div>

          <GmSchedulePanel
            schedule={gameSchedule}
            syncConfigured={syncConfigured}
            liveStatus={liveStatus}
            cloudRole={cloudRole}
            serverTimeOffsetMs={serverTimeOffsetMs}
            onOpenCloudLogin={() => openModal('settings')}
            onToast={showToast}
          />
        </section>
      )}

      {/* TAB 3: 煙囪暗拍 */}
      {tab === 'dusk' && (
        <DuskAuctionPanel
          key={restoreRevision}
          syncConfigured={syncConfigured}
          liveStatus={liveStatus}
          cloudRole={cloudRole}
          roleId={roleId}
          roleShortTag={activeRoleShortTag}
          serverTimeOffsetMs={serverTimeOffsetMs}
          onOpenCloudLogin={() => openModal('settings')}
          onToast={showToast}
        />
      )}

      {/* TAB 4: 據點佔領 */}
      {tab === 'area' && (
        <AreaControlPanel
          key={restoreRevision}
          syncConfigured={syncConfigured}
          liveStatus={liveStatus}
          cloudRole={cloudRole}
          roleId={roleId}
          roleShortTag={activeRoleShortTag}
          serverTimeOffsetMs={serverTimeOffsetMs}
          onOpenCloudLogin={() => openModal('settings')}
          onToast={showToast}
        />
      )}

      {/* TAB 5: 查答案 (Clean Single-Screen Lookup + 2x2 Tactile Pop-Up Tool Grid) */}
      {tab === 'tools' && (
        <section className="space-y-3">
          {/* Top Unified Lookup Card */}
          {selectedDirectPuzzle && (
            <div className="rounded-2xl pv-gold-card p-4 space-y-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif font-extrabold text-gold-200 text-base tracking-wide">
                  🔍 選擇題目查看答案與提示
                </h2>
                <span className="px-2.5 py-0.5 rounded-full pv-well font-mono tabular-nums text-[11px] font-bold text-gold-300 shrink-0 whitespace-nowrap">
                  共 {allDirectPuzzles.length} 題
                </span>
              </div>

              {/* Step 1: Category Filter Pills */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-extrabold text-gold-300/90 tracking-wide">① 篩選類型</div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl pv-well">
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
                      aria-pressed={directFilter === flt.id}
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
                      className={`min-h-[44px] py-1.5 px-2 rounded-lg text-[11px] font-extrabold border whitespace-nowrap transition-colors ${
                        directFilter === flt.id
                          ? 'bg-gold-400 text-pine-950 border-gold-200 shadow-sm'
                          : 'bg-transparent text-[#c2dad0] border-transparent hover:text-white'
                      }`}
                    >
                      {flt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Step 2: Puzzle Picker */}
              <div className="space-y-1.5">
                <label
                  htmlFor="gm-puzzle-picker"
                  className="block text-[11px] font-extrabold text-gold-300/90 tracking-wide"
                >
                  ② 選擇題目
                </label>
                <select
                  id="gm-puzzle-picker"
                  aria-label="選擇題目"
                  value={selectedDirectPuzzle.key}
                  onChange={(e) => {
                    audioFX.playTick();
                    hideAnswerVeil();
                    setDirectKey(e.target.value);
                  }}
                  className="w-full min-h-[46px] px-3 py-2.5 rounded-xl pv-well border border-gold-500/40 text-xs font-bold text-[#f5f3ea] focus:border-gold-300"
                >
                  {filteredDirectPuzzles.map((item) => (
                    <option key={item.key} value={item.key}>
                      [{item.kind === 'web' ? '網頁' : '實體'}] {item.code}・{item.title}
                      {item.seeded ? '（輸入4位題號查答案）' : `（題碼 ${item.lookupCode}）`}
                    </option>
                  ))}
                </select>
              </div>

              {/* Step 3: Answer & Hint Box (Privacy Veil) */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-extrabold text-gold-300/90 tracking-wide">
                  ③ 防旁人偷看正解區
                </div>
                <div className="rounded-2xl pv-well border border-gold-500/30 p-3.5 space-y-3">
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
                      <span className="px-2 py-0.5 rounded-md bg-pine-950/90 border border-white/15 text-[11px] font-bold text-[#cfe2d9]">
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
                      className="min-h-[44px] px-3 py-1.5 rounded-xl pv-btn-ghost text-[11px] font-mono tabular-nums font-extrabold text-gold-200 shrink-0"
                    >
                      題碼 {selectedDirectPuzzle.lookupCode} 📋
                    </button>
                  </div>

                  {/* Privacy Veil for Answers & Hints (Prevents Over-Shoulder Spoilers) */}
                  {!answerRevealed ? (
                    <button
                      type="button"
                      onClick={revealAnswerVeil}
                      className="w-full min-h-[50px] px-3.5 py-3 rounded-xl bg-pine-950/95 border-2 border-dashed border-amber-400/75 text-amber-200 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-[0.98]"
                    >
                      <span>👁️ 點擊顯示正解與提示（防旁人偷看）</span>
                    </button>
                  ) : (
                    <div className="space-y-2.5 pv-pop-in">
                      {/* Revealed Top Control Bar */}
                      <div className="rounded-xl bg-amber-950/75 border border-amber-400/55 px-3 py-2.5 space-y-2">
                        <div className="text-[11px] font-extrabold text-amber-200 leading-snug tabular-nums">
                          {answerPinned
                            ? '📌 已保持顯示（已暫停自動遮蔽）'
                            : `已顯示（${answerHideLeftSec}秒後自動遮蔽）`}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            aria-pressed={answerPinned}
                            onClick={() => {
                              audioFX.playTick();
                              setAnswerPinned((v) => !v);
                            }}
                            className={`min-h-[44px] px-3 py-1.5 rounded-xl border text-[11px] font-extrabold whitespace-nowrap active:scale-95 transition-colors ${
                              answerPinned
                                ? 'bg-gold-400 text-pine-950 border-gold-200 shadow-sm'
                                : 'pv-btn-ghost text-gold-200'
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
                            className="min-h-[44px] px-3 py-1.5 rounded-xl bg-crimson-800 border border-rose-400/60 text-rose-100 text-[11px] font-extrabold whitespace-nowrap active:scale-95"
                          >
                            🙈 立即遮蔽
                          </button>
                        </div>
                      </div>

                      {/* Seeded 4-digit Lookup OR Fixed Answer */}
                      {selectedDirectPuzzle.seeded ? (
                        <div className="rounded-xl bg-pine-950/90 border border-emerald-500/40 p-3 space-y-2">
                          <div className="text-xs font-extrabold text-emerald-300">
                            🔑 輸入玩家畫面 4 位題號查答案
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs text-gold-300 font-bold shrink-0">題號 #</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              enterKeyHint="done"
                              autoCorrect="off"
                              spellCheck={false}
                              maxLength={4}
                              aria-label="玩家畫面 4 位題號"
                              value={answerSeed}
                              onChange={(e) => setAnswerSeed(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
                              placeholder="輸入 4 位數字"
                              className="flex-1 min-w-0 min-h-[44px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/45 font-mono tabular-nums text-base font-bold text-gold-200 tracking-widest focus:outline-none focus:border-gold-300"
                            />
                            {answerSeed.length > 0 && (
                              <button
                                type="button"
                                aria-label="清除 4 位題號"
                                onClick={() => {
                                  audioFX.playTick();
                                  setAnswerSeed('');
                                }}
                                className="w-11 h-11 shrink-0 rounded-xl pv-btn-ghost text-[#cfe2d9] flex items-center justify-center"
                              >
                                <X className="w-4 h-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                          {parsedSeed >= 1000 && parsedSeed <= 9999 ? (
                            <SeededAnswerPreview slug={selectedDirectPuzzle.slug} seed={parsedSeed} />
                          ) : (
                            <div className="text-xs text-rose-300 font-semibold">
                              請輸入玩家畫面上的 4 位數字（1000–9999）
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-xl bg-pine-950/85 border border-emerald-500/35 p-3 space-y-1">
                          <div className="text-[11px] font-extrabold text-emerald-300">
                            {selectedDirectPuzzle.kind === 'physical' ? '✅ 接受答案（不分大小寫）' : '🔑 標準答案'}
                          </div>
                          <div className="text-sm font-extrabold text-[#f5f3ea] leading-relaxed break-words">
                            {selectedDirectPuzzle.answersText}
                          </div>
                        </div>
                      )}

                      {/* Compact Stuck Hints */}
                      {selectedDirectPuzzle.gmHints.length > 0 ? (
                        <div className="rounded-xl bg-pine-950/75 border border-white/10 p-3 space-y-1.5 text-xs">
                          <div className="font-bold text-gold-300">💡 玩家卡關時可給的提示</div>
                          {selectedDirectPuzzle.gmHints.map((h, i) => (
                            <div key={i} className="text-[#c5dcd2] leading-snug">
                              <span className="text-[#9bb8ab]">{h.stuck} ➔ </span>
                              <span className="text-[#f5f3ea]">{h.tip}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        selectedDirectPuzzle.hintText && (
                          <div className="rounded-xl bg-pine-950/75 border border-white/10 p-3 text-xs text-[#c5dcd2] leading-snug">
                            <span className="font-bold text-gold-300">💡 提示：</span>
                            <span className="text-[#f5f3ea]">{selectedDirectPuzzle.hintText}</span>
                          </div>
                        )
                      )}
                    </div>
                  )}

                  <div className="pv-gold-divider" />

                  {/* Actions: Big QR Popup (always 1-tap, auto-re-veils answer!) + Open + Copy Link */}
                  <button
                    type="button"
                    onClick={() => {
                      hideAnswerVeil();
                      openModal('puzzleQr');
                    }}
                    className="w-full min-h-[48px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
                  >
                    <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>📱 顯示此題 QR（大圖給玩家掃）</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={selectedDirectPuzzle.hashRoute}
                      className="min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost font-extrabold text-xs flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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
                      <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>複製題目連結</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Compact Personal Plot & Clue Console Shortcut */}
          <button
            type="button"
            onClick={openCluesTab}
            className="w-full min-h-[60px] rounded-2xl pv-twist-card pv-tile border border-gold-400/50 p-3.5 text-left flex items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-gold-400/15 border border-gold-400/45 flex items-center justify-center text-gold-200 shadow-inner shrink-0">
                <ScrollText className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="font-serif text-[15px] font-extrabold text-gold-200 truncate">
                  📜 個人劇情與線索總控
                </div>
                <div className="text-xs text-[#d5c3d1] leading-snug truncate mt-0.5">
                  任務驗證碼・最終線索兌換開關・解鎖 {totalPlotUnlocksCount} 張
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                  plotConfig.finalClueOpen
                    ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-200'
                    : 'bg-black/45 border-amber-400/45 text-amber-200'
                }`}
              >
                {plotConfig.finalClueOpen ? '最終已開' : '最終未開'}
              </span>
              <ChevronRight className="w-4 h-4 text-gold-400/80 shrink-0" aria-hidden="true" />
            </div>
          </button>

          {/* Direct Site Copy & 36-Mission Editor Entry */}
          <div className="rounded-2xl pv-gold-card border border-gold-400/50 p-3.5 space-y-2.5 text-left">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-gold-400/15 border border-gold-400/45 flex items-center justify-center text-gold-200 shadow-inner shrink-0">
                  <Pencil className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-serif text-[15px] font-extrabold text-gold-200 truncate">
                    📝 全站文案與 {FORMAL_MISSION_COUNT} 題編輯器
                  </div>
                  <div className="text-xs text-[#cfe3da] leading-snug truncate mt-0.5">
                    點字直編・{FORMAL_MISSION_COUNT} 題題庫・Excel／CSV 匯入匯出
                  </div>
                </div>
              </div>
              <span
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                  canEdit
                    ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-200'
                    : 'bg-black/45 border-amber-400/45 text-amber-200'
                }`}
              >
                {canEdit ? '已授權可編輯' : '須總控/編輯員'}
              </span>
            </div>

            {canEdit ? (
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    toggleEditMode();
                  }}
                  className={`min-h-[42px] px-2 py-1.5 rounded-xl border text-[11px] font-extrabold ${
                    editMode
                      ? 'bg-amber-400 text-pine-950 border-amber-200'
                      : 'pv-btn-ghost text-gold-200'
                  }`}
                >
                  {editMode ? '✓ 直編開啟' : '✏️ 點字直編'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    openStudio('missions');
                  }}
                  className="min-h-[42px] px-2 py-1.5 rounded-xl pv-btn-brass text-[11px] font-extrabold"
                >
                  🎯 {FORMAL_MISSION_COUNT} 題題庫
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    openStudio('csv');
                  }}
                  className="min-h-[42px] px-2 py-1.5 rounded-xl pv-btn-ghost text-gold-200 text-[11px] font-extrabold"
                >
                  📥 Excel／CSV
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  window.location.hash = '#/editor';
                }}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-xl pv-btn-ghost text-xs font-extrabold text-gold-200 flex items-center justify-center gap-1.5"
              >
                <span>前往 #/editor 文案與 {FORMAL_MISSION_COUNT} 題編輯室登入 ↗</span>
              </button>
            )}
          </div>

          {/* 2x2 Tactile Pop-Up Tool Grid (matching HomePage Almanac UX!) */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => openModal('twist')}
              className="rounded-2xl pv-twist-card pv-tile p-3.5 text-left flex flex-col justify-between min-h-[124px]"
            >
              <div className="flex items-start justify-between gap-1.5">
                <span className="w-10 h-10 rounded-xl bg-rose-400/15 border border-rose-400/40 flex items-center justify-center text-rose-200 shadow-inner">
                  <Sparkles className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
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
                  <ChevronRight className="w-3.5 h-3.5 text-rose-300/80" aria-hidden="true" />
                </div>
                <div className="text-xs text-[#d5c3d1] leading-snug">
                  第三回合廣播與大圖 QR
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={openScoresTab}
              className="rounded-2xl pv-twist-card pv-tile p-3.5 text-left flex flex-col justify-between min-h-[124px]"
            >
              <div className="flex items-start justify-between gap-1.5">
                <span className="w-10 h-10 rounded-xl bg-gold-400/15 border border-gold-400/40 flex items-center justify-center text-gold-200 shadow-inner">
                  <Award className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
                </span>
                <span
                  className={`text-[10px] font-mono tabular-nums font-extrabold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                    !syncConfigured
                      ? 'bg-black/40 border-white/20 text-[#d5c3d1]'
                      : isCloudStaff
                      ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-200'
                      : 'bg-sky-950/80 border-sky-400/50 text-sky-200'
                  }`}
                >
                  {!syncConfigured
                    ? '單機模式'
                    : isCloudStaff
                    ? `已交 ${cloudPlayerScores.length} 人`
                    : '須登入雲端'}
                </span>
              </div>
              <div className="space-y-1 pt-2.5">
                <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center justify-between">
                  <span>玩家分數總覽</span>
                  <ChevronRight className="w-3.5 h-3.5 text-gold-400/80" aria-hidden="true" />
                </div>
                <div className="text-xs text-[#d5c3d1] leading-snug">
                  即時排行榜・勝方判定與核實
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openModal('verify')}
              className="rounded-2xl pv-gold-card pv-tile p-3.5 text-left flex flex-col justify-between min-h-[124px]"
            >
              <div className="flex items-start justify-between gap-1.5">
                <span className="w-10 h-10 rounded-xl bg-emerald-400/15 border border-emerald-400/40 flex items-center justify-center text-emerald-200 shadow-inner">
                  <ShieldCheck className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/40 border border-emerald-400/35 text-emerald-200">
                  查真偽
                </span>
              </div>
              <div className="space-y-1 pt-2.5">
                <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center justify-between">
                  <span>防偽檢測器</span>
                  <ChevronRight className="w-3.5 h-3.5 text-emerald-300/80" aria-hidden="true" />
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
                <span className="w-10 h-10 rounded-xl bg-sky-400/15 border border-sky-400/40 flex items-center justify-center text-sky-200 shadow-inner">
                  <Settings className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/40 border border-sky-400/30 text-sky-200">
                  設定
                </span>
              </div>
              <div className="space-y-1 pt-2.5">
                <div className="font-serif text-[15px] font-extrabold text-gold-200 flex items-center justify-between">
                  <span>場務與重設</span>
                  <ChevronRight className="w-3.5 h-3.5 text-sky-300/80" aria-hidden="true" />
                </div>
                <div className="text-xs text-[#bfd8ce] leading-snug">
                  列印 QR・重設・登出
                </div>
              </div>
            </button>
          </div>
        </section>
      )}

      {/* TAB 6 (Bottom Bar Dedicated): 全場玩家分數總覽 */}
      {tab === 'scores' && (
        <section className="space-y-3">
          <div className="rounded-2xl pv-twist-card p-4 space-y-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-gold-400/15 border border-gold-400/45 flex items-center justify-center text-gold-200 shrink-0">
                  <Award className="w-4 h-4" strokeWidth={2.1} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-serif font-extrabold text-gold-200 text-base tracking-wide truncate">
                    🏆 全場玩家分數總覽
                  </h2>
                  <p className="text-[11px] text-[#d5c3d1] truncate">
                    玩家提交即時匯入・勝方判定・核實與唯一加分
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full pv-twist-well font-mono tabular-nums text-[11px] font-bold text-gold-200 shrink-0 whitespace-nowrap">
                {isCloudStaff ? `${cloudPlayerScores.length} / ${OFFICIAL_PLAYER_COUNT}` : '18:00 總覽'}
              </span>
            </div>

            <PlayerScoreOverviewPanel
              syncConfigured={syncConfigured}
              liveStatus={liveStatus}
              cloudRole={cloudRole}
              roleId={roleId}
              roleShortTag={activeRoleShortTag}
              serverTimeOffsetMs={serverTimeOffsetMs}
              scores={cloudPlayerScores}
              reviews={cloudScoreReviews}
              syncError={cloudScoreError}
              ledgerEvents={ledgerEvents}
              ledgerConfig={ledgerConfig}
              onToggleAllowPlayerLiveScore={handleToggleAllowPlayerLiveScore}
              onOpenCloudLogin={() => openModal('settings')}
              onToast={showToast}
            />
          </div>
        </section>
      )}

      {/* TAB 7 (Bottom Bar Dedicated): 個人劇情與線索總控 */}
      {tab === 'clues' && (
        <section className="space-y-3">
          <div className="rounded-2xl pv-twist-card p-4 space-y-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-gold-400/15 border border-gold-400/45 flex items-center justify-center text-gold-200 shrink-0">
                  <ScrollText className="w-4 h-4" strokeWidth={2.1} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-serif font-extrabold text-gold-200 text-base tracking-wide truncate">
                    📜 個人劇情與線索總控
                  </h2>
                  <p className="text-[11px] text-[#d5c3d1] truncate">
                    任務驗證碼・最終線索開關・玩家解鎖進度
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full pv-twist-well font-mono tabular-nums text-[11px] font-bold text-gold-200 shrink-0 whitespace-nowrap">
                {isCloudStaff ? `${gmPlotMissions.length} 個任務` : '個人劇情'}
              </span>
            </div>

            <GmCluesPanel
              syncConfigured={syncConfigured}
              liveStatus={liveStatus}
              cloudRole={cloudRole}
              roleShortTag={activeRoleShortTag}
              serverTimeOffsetMs={serverTimeOffsetMs}
              twistUnlocked={twistUnlocked}
              clock={clock}
              config={plotConfig}
              gmMissions={gmPlotMissions}
              playerRecords={playerPlotRecords}
              syncError={cloudPlotError}
              onOpenCloudLogin={() => openModal('settings')}
              onToast={showToast}
            />
          </div>
        </section>
      )}

      {/* TAB 8 (Quick Ops Strip): 兌獎核銷 · 道具劇情事件確認 · 獨立道具 · 篤灰總覽 · 永久解題 */}
      {tab === 'ops' && (
        <section className="space-y-3">
          <div className="rounded-2xl pv-twist-card p-4 space-y-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-gold-400/15 border border-gold-400/45 flex items-center justify-center text-gold-200 shrink-0">
                  {opsSubTab === 'redeem' ? (
                    <Gift className="w-4 h-4" strokeWidth={2.1} aria-hidden="true" />
                  ) : opsSubTab === 'events' ? (
                    <ClipboardCheck className="w-4 h-4" strokeWidth={2.1} aria-hidden="true" />
                  ) : opsSubTab === 'items' ? (
                    <Backpack className="w-4 h-4" strokeWidth={2.1} aria-hidden="true" />
                  ) : opsSubTab === 'riddles' ? (
                    <KeyRound className="w-4 h-4" strokeWidth={2.1} aria-hidden="true" />
                  ) : opsSubTab === 'workspace' ? (
                    <Terminal className="w-4 h-4" strokeWidth={2.1} aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="w-4 h-4" strokeWidth={2.1} aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <h2 className="font-serif font-extrabold text-gold-200 text-base tracking-wide truncate">
                    {opsSubTab === 'redeem'
                      ? '🎁 謎題兌獎核銷'
                      : opsSubTab === 'events'
                      ? '🎭 現場道具・劇情確認同步'
                      : opsSubTab === 'items'
                      ? '🎒 獨立道具狀態與次數管理'
                      : opsSubTab === 'riddles'
                      ? '🗝️ 永久解題（暗號輸入管理）'
                      : opsSubTab === 'workspace'
                      ? '◈ 異空間檔案管理（/workspace）'
                      : '🕵️ 篤灰總覽與坐監控管'}
                  </h2>
                  <p className="text-[11px] text-[#d5c3d1] truncate">
                    {opsSubTab === 'redeem'
                      ? '查核玩家任務完成兌獎紀錄・防重複派發鎖定'
                      : opsSubTab === 'events'
                      ? '確認道具交回、劇情事件與關卡互動・自動防重計分'
                      : opsSubTab === 'items'
                      ? '設定單次／多次道具序號、查核使用紀錄與重設次數'
                      : opsSubTab === 'riddles'
                      ? '新增暗號密碼・自動寫入個人線索或綁定道具・查看領獎紀錄'
                      : opsSubTab === 'workspace'
                      ? '新增或修改 /workspace 機密檔案標題、多行內文與額外提示'
                      : '被指證排行、坐監解鎖與篤灰紀錄流水帳'}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full pv-twist-well font-mono text-[11px] font-bold text-gold-200 shrink-0 whitespace-nowrap">
                {activeRoleShortTag}
              </span>
            </div>

            {opsSubTab === 'redeem' && (
              <GmPrizeRedeemPanel
                syncConfigured={syncConfigured}
                cloudRole={cloudRole}
                roleShortTag={activeRoleShortTag}
                actorEmail={cloudUser?.email || cloudEmail}
                serverTimeOffsetMs={serverTimeOffsetMs}
                onOpenCloudLogin={() => openModal('settings')}
                onToast={showToast}
              />
            )}

            {opsSubTab === 'events' && (
              <GmEventConfirmPanel
                syncConfigured={syncConfigured}
                liveStatus={liveStatus}
                cloudRole={cloudRole}
                roleId={roleId}
                roleShortTag={activeRoleShortTag}
                serverTimeOffsetMs={serverTimeOffsetMs}
                knownPlayers={[
                  ...playerPlotRecords.map((r) => ({
                    cardSerial: r.cardSerial,
                    playerName: r.playerName,
                  })),
                  ...cloudPlayerScores.map((s) => ({
                    playerName: s.playerName,
                  })),
                ]}
                ledgerConfig={ledgerConfig}
                stationEvents={stationLedgerEvents}
                allEvents={ledgerEvents}
                onToggleAllowPlayerLiveScore={handleToggleAllowPlayerLiveScore}
                onOpenCloudLogin={() => openModal('settings')}
                onToast={showToast}
              />
            )}

            {opsSubTab === 'items' && (
              <GmItemManagerPanel
                syncConfigured={syncConfigured}
                liveStatus={liveStatus}
                cloudRole={cloudRole}
                serverTimeOffsetMs={serverTimeOffsetMs}
                onOpenCloudLogin={() => openModal('settings')}
                onToast={showToast}
              />
            )}

            {opsSubTab === 'snitch' && (
              <GmSnitchPanel
                syncConfigured={syncConfigured}
                liveStatus={liveStatus}
                cloudRole={cloudRole}
                roleShortTag={activeRoleShortTag}
                serverTimeOffsetMs={serverTimeOffsetMs}
                onOpenCloudLogin={() => openModal('settings')}
                onNavigate={onNavigate}
                onToast={showToast}
              />
            )}

            {opsSubTab === 'riddles' && (
              <GmRiddlePanel
                syncConfigured={syncConfigured}
                liveStatus={liveStatus}
                cloudRole={cloudRole}
                serverTimeOffsetMs={serverTimeOffsetMs}
                onOpenCloudLogin={() => openModal('settings')}
                onToast={showToast}
              />
            )}

            {opsSubTab === 'workspace' && (
              <GmWorkspacePanel
                syncConfigured={syncConfigured}
                liveStatus={liveStatus}
                cloudRole={cloudRole}
                serverTimeOffsetMs={serverTimeOffsetMs}
                onOpenCloudLogin={() => openModal('settings')}
                onNavigate={onNavigate}
                onToast={showToast}
              />
            )}
          </div>
        </section>
      )}

      {/* ==================== POP-UP MODALS (z-50 Portal) ==================== */}

      {/* MODAL A: Timeline Switcher */}
      <BottomSheetModal
        open={activeModal === 'steps'}
        onClose={closeModal}
        emoji="📋"
        title={
          canControlGlobalProgress
            ? `切換其他時段（${TIMELINE_STEPS.length} 步總表）`
            : `全場時段總表（${TIMELINE_STEPS.length} 步・唯讀）`
        }
        subtitle={
          canControlGlobalProgress
            ? '切換後「我的任務」會自動跟隨目前時段'
            : '由總控統一推進進度，本機自動同步'
        }
      >
        {clock.extendedDay40 && (
          <div className="rounded-xl pv-well border border-emerald-400/35 px-3 py-2 text-[11px] font-bold text-emerald-200 flex items-center justify-between gap-2">
            <span>⏱️ 目前已啟用「日間 40 分鐘制」</span>
            <span className="font-mono tabular-nums text-emerald-300 shrink-0">日間 = 40 分</span>
          </div>
        )}

        {canControlGlobalProgress && pendingClockAction?.source === 'list' && (
          <div
            role="alert"
            className="rounded-xl bg-amber-950/90 border border-amber-400/70 px-3 py-2.5 text-xs text-amber-100 font-bold flex items-center justify-between gap-2 pv-pop-in"
          >
            <span>倒數進行中，再點一次確認切換（{pendingClockAction.label}）</span>
            <button
              type="button"
              onClick={() => {
                const action = pendingClockAction;
                setPendingClockAction(null);
                action.run();
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-400 text-pine-950 font-extrabold text-xs shrink-0 whitespace-nowrap active:scale-95"
            >
              確認
            </button>
          </div>
        )}

        <div className="space-y-1.5">
          {resolvedTimelineSteps.map((st, i) => {
            const mins = clock.extendedDay40 && st.extendedDayMinutes ? st.extendedDayMinutes : st.defaultMinutes;
            const actionKey = `step-${i}`;
            const isPendingRow = pendingClockAction?.key === actionKey;
            const isCurrent = i === clock.stepIdx;
            const rowClass = `w-full min-h-[46px] text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 border transition-colors ${
              isPendingRow && canControlGlobalProgress
                ? 'bg-amber-500/25 border-amber-300 text-amber-100 font-extrabold'
                : isCurrent
                ? 'bg-gold-400/20 border-gold-400 text-gold-200 font-extrabold'
                : st.phaseKind === 'twist'
                ? 'pv-twist-well border-rose-500/40 text-rose-200 font-bold'
                : 'pv-well border-white/10 text-[#cfe3da]'
            }`;
            const rowInner = (
              <>
                <span className="truncate flex items-center gap-1.5 min-w-0">
                  <span className="font-mono tabular-nums text-[10px] text-gold-300/80 shrink-0">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="truncate">
                    {isPendingRow && canControlGlobalProgress ? '⚠️ 再點切換：' : isCurrent ? '● ' : ''}
                    {st.roundLabel}・{st.phaseLabel}
                  </span>
                </span>
                <span className="font-mono tabular-nums shrink-0 text-[11px] text-gold-300">
                  {st.meetingClock.split('–')[0]} ({mins}分)
                </span>
              </>
            );

            if (!canControlGlobalProgress) {
              return (
                <div
                  key={st.id}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={rowClass}
                >
                  {rowInner}
                </div>
              );
            }

            return (
              <button
                key={st.id}
                type="button"
                aria-current={isCurrent ? 'step' : undefined}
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
                className={rowClass}
              >
                {rowInner}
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
        subtitle="回合交接時隨機抽出 1 張並貼到全場群組"
      >
        {(() => {
          const activeDrawnOmen = drawnOmen
            ? resolvedOmenCards.find((c) => c.id === drawnOmen.id) ?? drawnOmen
            : null;
          return (
            <>
              <button
                type="button"
                onClick={() => {
                  const pick = resolvedOmenCards[Math.floor(Math.random() * resolvedOmenCards.length)];
                  setDrawnOmen(pick);
                  audioFX.playTwistReveal();
                }}
                className={`w-full min-h-[48px] py-2.5 px-4 rounded-xl text-sm font-extrabold flex items-center justify-center gap-1.5 ${
                  activeDrawnOmen ? 'pv-btn-ghost' : 'pv-btn-brass'
                }`}
              >
                <span>{activeDrawnOmen ? '🎲 再抽 1 張事件卡' : '🎲 隨機抽 1 張事件卡'}</span>
              </button>

              {activeDrawnOmen ? (
                <div className="pv-pop-in rounded-2xl pv-well border border-gold-400/50 p-4 space-y-3">
                  <div className="font-serif text-base font-extrabold text-gold-200 tracking-wide">
                    【異星噩兆：{activeDrawnOmen.title}】
                  </div>
                  <p className="text-sm text-[#f5f3ea] leading-relaxed">{activeDrawnOmen.effect}</p>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        `🌠【極地山村・本輪異星噩兆：${activeDrawnOmen.title}】\n${activeDrawnOmen.effect}`,
                        '已複製事件卡廣播！',
                      )
                    }
                    className="w-full min-h-[46px] py-2.5 px-4 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>📋 複製此事件卡廣播</span>
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl pv-well p-4 text-center text-xs text-[#b4cec2] leading-relaxed">
                  點上方按鈕即可隨機抽出 1 張本輪「異星噩兆」事件卡。
                </div>
              )}
            </>
          );
        })()}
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
        <div className="space-y-3.5 text-xs">
          {/* Step 1: Global Realtime Twist Control (with Local Preview + Auth) */}
          <div className="rounded-2xl pv-twist-well p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-extrabold text-gold-300 tracking-wide">
                ① 全場即時反轉控制
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${
                  isCloudCommand
                    ? 'bg-emerald-950/80 border-emerald-400/55 text-emerald-200'
                    : syncConfigured
                    ? 'bg-sky-950/80 border-sky-400/55 text-sky-200'
                    : 'bg-amber-950/75 border-amber-400/50 text-amber-200'
                }`}
              >
                {isCloudCommand ? '☁️ 已連線主控' : syncConfigured ? '須登入主控' : '尚未接駁雲端'}
              </span>
            </div>

            {isCloudCommand ? (
              <div className="space-y-2">
                {!twistUnlocked ? (
                  <button
                    type="button"
                    disabled={cloudSyncBusy}
                    onClick={() => void handleGlobalTwistTap(true)}
                    className={`w-full min-h-[50px] py-2.5 px-3 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 border transition-colors active:scale-[0.98] disabled:opacity-50 ${
                      confirmGlobalTwist === 'unlock'
                        ? 'bg-amber-400 border-amber-200 text-pine-950 shadow-lg'
                        : 'pv-btn-brass'
                    }`}
                  >
                    <Unlock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {cloudSyncBusy
                        ? '正在同步全場手機…'
                        : confirmGlobalTwist === 'unlock'
                        ? '⚠️ 再點一次確認！全場手機將立即變色並公開真相'
                        : '⚡ 一鍵全場反轉（同步所有玩家手機）'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={cloudSyncBusy}
                    onClick={() => void handleGlobalTwistTap(false)}
                    className={`w-full min-h-[48px] py-2.5 px-3 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 border transition-colors active:scale-[0.98] disabled:opacity-50 ${
                      confirmGlobalTwist === 'relock'
                        ? 'bg-crimson-700 border-amber-300 text-white shadow-lg'
                        : 'pv-btn-ghost border-rose-400/60 text-rose-200'
                    }`}
                  >
                    <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {cloudSyncBusy
                        ? '正在同步全場手機…'
                        : confirmGlobalTwist === 'relock'
                        ? '⚠️ 再點一次確認！全場手機將切回上半場'
                        : '🔒 全場切回上半場（所有手機恢復雪夜模式）'}
                    </span>
                  </button>
                )}

                {cloudTwistError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-crimson-900/80 border border-rose-400/50 px-3 py-2 text-[11px] font-bold text-rose-100 text-center"
                  >
                    {cloudTwistError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setConfirmGlobalTwist(null);
                    if (!twistUnlocked) {
                      audioFX.unlock();
                      audioFX.playTwistReveal();
                      onUnlockTwist();
                      showToast('已預覽本機下半場畫面（未推送至其他手機）');
                    } else {
                      audioFX.playTick();
                      onRelockTwist();
                      showToast('已僅於本機切回上半場預覽（未推送至其他手機）');
                    }
                  }}
                  className="w-full min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost text-[11px] font-bold text-[#d3c1cf] flex items-center justify-center gap-1.5"
                >
                  <span>
                    {twistUnlocked
                      ? '👁️ 僅切回本機預覽（不影響其他手機）'
                      : '👁️ 僅預覽本機畫面（不影響其他手機）'}
                  </span>
                </button>
              </div>
            ) : syncConfigured ? (
              isCommandRole ? (
                <div className="space-y-2.5">
                  {cloudRole === 'staff' ? (
                    <div className="rounded-xl bg-amber-950/75 border border-amber-400/50 px-3 py-2 text-[11px] text-amber-100 leading-relaxed flex items-center justify-between gap-2">
                      <span>目前登入的是關主協作帳號；僅「總控帳號」可推播全場反轉。</span>
                      {cloudEmail.trim().toLowerCase() !== firebaseCfg.defaultStaffEmail.trim().toLowerCase() && (
                        <button
                          type="button"
                          onClick={() => setCloudEmail(firebaseCfg.defaultStaffEmail)}
                          className="min-h-[36px] px-2.5 py-1 rounded-lg pv-btn-brass text-[10px] font-extrabold shrink-0 whitespace-nowrap"
                        >
                          帶入總控電郵
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#e2d3df] leading-relaxed">
                      登入總控雲端帳號後，即可一鍵讓全場手機即時變色並同步倒數時鐘（避免僅切換本機而忘記全場推送）。
                    </p>
                  )}
                  <form onSubmit={(e) => void handleCloudSignIn(e)} className="space-y-2">
                    <input
                      type="email"
                      autoComplete="username"
                      value={cloudEmail}
                      onChange={(e) => {
                        setCloudEmail(e.target.value);
                        setCloudAuthError('');
                      }}
                      placeholder="總控電郵"
                      aria-label="總控雲端電郵"
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-well border border-gold-500/35 text-xs text-[#f5f3ea] placeholder:text-[#867682] focus:outline-none focus:border-gold-300"
                    />
                    <div className="flex gap-2">
                      <input
                        type="password"
                        autoComplete="current-password"
                        value={cloudPassword}
                        onChange={(e) => {
                          setCloudPassword(e.target.value);
                          setCloudAuthError('');
                        }}
                        placeholder="總控雲端密碼"
                        aria-label="總控雲端密碼"
                        className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl pv-well border border-gold-500/35 text-xs text-[#f5f3ea] placeholder:text-[#867682] focus:outline-none focus:border-gold-300"
                      />
                      <button
                        type="submit"
                        disabled={cloudAuthBusy}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl pv-btn-brass font-extrabold text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        {cloudAuthBusy ? '登入中…' : '☁️ 登入雲端主控'}
                      </button>
                    </div>
                  </form>
                  {cloudAuthError && (
                    <div
                      role="alert"
                      className="rounded-xl bg-crimson-900/80 border border-rose-400/50 px-3 py-2 text-[11px] font-bold text-rose-100 text-center"
                    >
                      {cloudAuthError}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl bg-sky-950/70 border border-sky-400/40 px-3 py-2.5 text-[11px] text-sky-100 leading-relaxed">
                  📡 第三回合真相揭曉由總控統一推送至全場手機，其他崗位無須手動操作。如總控指示改用離線後備，可使用下方 ② 連結或 QR。
                </div>
              )
            ) : (
              <div className="space-y-2.5">
                <div className="rounded-xl bg-amber-950/75 border border-amber-400/45 px-3 py-2.5 text-[11px] text-amber-100 leading-relaxed">
                  尚未接駁 Firebase 雲端即時同步。下方按鈕<span className="font-extrabold text-white">僅會切換本機畫面預覽</span>；要讓其他玩家手機解鎖，請使用下方 ② 發送廣播連結／QR，或開啟「場務與重設」查看接駁設定。
                </div>
                {!twistUnlocked ? (
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.unlock();
                      audioFX.playTwistReveal();
                      onUnlockTwist();
                    }}
                    className="w-full min-h-[48px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Unlock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>🔓 僅預覽本機下半場畫面（不影響其他手機）</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      onRelockTwist();
                    }}
                    className="w-full min-h-[46px] py-2.5 px-3 rounded-xl pv-btn-ghost border-rose-400/60 text-rose-200 font-extrabold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>🔒 切回上半場畫面（僅限本機預覽）</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Step 2: Offline Fallback - Copy Full Broadcast & Big QR */}
          <div className="rounded-2xl pv-twist-well p-3.5 space-y-3">
            <div className="text-[11px] font-extrabold text-gold-300 tracking-wide">
              ② 離線後備：發送全場廣播與自動解鎖 QR
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void copyText(twistBroadcastText, '已複製中場反轉全場廣播稿！')}
                className="w-full min-h-[48px] py-2.5 px-3 rounded-xl bg-crimson-800 hover:bg-crimson-700 border border-gold-400/60 text-gold-200 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-[0.98]"
              >
                <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>📢 一鍵複製中場反轉廣播稿（含自動解鎖連結）</span>
              </button>
              <button
                type="button"
                aria-expanded={showTwistPreview}
                aria-controls="gm-twist-broadcast-preview"
                onClick={() => {
                  audioFX.playTick();
                  setShowTwistPreview((v) => !v);
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-bold text-gold-300 flex items-center justify-center gap-1.5"
              >
                <span>{showTwistPreview ? '收合廣播稿全文' : '預覽廣播稿全文'}</span>
                {showTwistPreview ? (
                  <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
              </button>
              {showTwistPreview && (
                <pre
                  id="gm-twist-broadcast-preview"
                  className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#ece2e8] pv-well border-white/10 rounded-xl p-3 break-all select-all pv-pop-in"
                >
                  {twistBroadcastText}
                </pre>
              )}
            </div>

            <div className="pv-gold-divider" />

            <div className="space-y-3 text-center">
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
              <div className="rounded-xl pv-well border-white/10 px-3 py-2 font-mono text-[11px] text-gold-200 break-all select-all text-left">
                {awakenUrl}
              </div>
              <button
                type="button"
                onClick={() => void copyText(awakenUrl, '已複製下半場自動解鎖連結！')}
                className="w-full min-h-[46px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>複製自動解鎖連結</span>
              </button>
            </div>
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
                <div className="w-56 h-56 rounded-2xl pv-well border-gold-500/30 flex items-center justify-center text-xs text-gold-300">
                  正在產生 QR...
                </div>
              )}
            </div>

            <div className="rounded-xl pv-well border-white/10 px-3 py-2.5 font-mono text-[11px] text-gold-200 break-all select-all text-left">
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
                className="min-h-[46px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>複製題目連結</span>
              </button>
              <a
                href={selectedDirectPuzzle.hashRoute}
                onClick={closeModal}
                className="min-h-[46px] py-2.5 px-3 rounded-xl pv-btn-ghost font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>直接開啟題目</span>
              </a>
            </div>
          </div>
        )}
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
          <div className="rounded-2xl pv-well p-3.5 text-[#c5dcd2] leading-relaxed">
            玩家平時不會看到這個頁面，只有掃描實體道具卡 QR 時才會進入。工作人員可直接從這裡開啟檢測器或複製連結。
          </div>
          <a
            href="#/verify"
            onClick={closeModal}
            className="w-full min-h-[48px] py-2.5 px-4 rounded-xl pv-btn-brass font-extrabold text-sm flex items-center justify-center gap-1.5"
          >
            <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>🛡️ 開啟防偽檢測器</span>
          </a>
          <button
            type="button"
            onClick={() => void copyText(verifyUrl, '已複製防偽檢測器連結！')}
            className="w-full min-h-[46px] py-2.5 px-4 rounded-xl pv-btn-ghost font-bold text-xs flex items-center justify-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>複製連結（#/verify）</span>
          </button>
        </div>
      </BottomSheetModal>

      {/* MODAL G: Field Ops, Firebase Sync, Print QR Sheet, Backup/Restore, Reset & Logout */}
      <BottomSheetModal
        open={activeModal === 'settings'}
        onClose={closeModal}
        emoji="⚙️"
        title="場務與重設"
        subtitle="雲端即時同步・列印 QR・備份還原・登出"
      >
        <div className="space-y-3.5 text-xs">
          {/* 0. Firebase Cloud Realtime Sync Card */}
          <div className="rounded-2xl pv-well border-emerald-400/35 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-extrabold text-emerald-200 flex items-center gap-1.5">
                <Cloud className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                <span>☁️ 全場即時同步（Firebase）</span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${
                  !syncConfigured
                    ? 'bg-white/5 border-white/20 text-[#b4cec2]'
                    : liveStatus === 'offline' || activeDashboardSyncError
                    ? 'bg-crimson-950/85 border-rose-400/55 text-rose-200'
                    : liveStatus === 'connecting'
                    ? 'bg-amber-950/80 border-amber-400/50 text-amber-200'
                    : isCloudCommand
                    ? 'bg-emerald-950/80 border-emerald-400/55 text-emerald-200'
                    : cloudRole === 'staff'
                    ? 'bg-teal-950/85 border-emerald-400/55 text-emerald-200'
                    : 'bg-sky-950/80 border-sky-400/55 text-sky-200'
                }`}
              >
                {!syncConfigured
                  ? '尚未接駁'
                  : liveStatus === 'offline'
                  ? '已離線／重連中'
                  : liveStatus === 'connecting'
                  ? '連線中'
                  : activeDashboardSyncError
                  ? '權限／同步異常'
                  : isCloudCommand
                  ? '已連線（總控可廣播）'
                  : cloudRole === 'staff'
                  ? '已連線（關主協作中）'
                  : '已連線（同步接收）'}
              </span>
            </div>

            {syncConfigured && (activeDashboardSyncError || cloudAuthError || liveStatus === 'offline') && (
              <div
                role="alert"
                className="rounded-xl bg-crimson-950/75 border border-rose-400/45 p-2.5 space-y-1.5 text-[11px] text-rose-100 leading-relaxed"
              >
                <div className="font-extrabold text-rose-200">🛠️ 雲端同步診斷狀態</div>
                <div className="grid grid-cols-1 gap-0.5 text-[10.5px] text-[#e4d5d8]">
                  <div>
                    ・即時連線：
                    <span className="font-bold">
                      {liveStatus === 'connected'
                        ? '已連線'
                        : liveStatus === 'connecting'
                        ? '連線中'
                        : '已離線／重連中'}
                    </span>
                  </div>
                  <div>
                    ・登入身分：
                    <span className="font-mono font-bold">
                      {isCloudCommand && cloudUser
                        ? `總控（${cloudUser.email}）`
                        : cloudRole === 'staff' && cloudUser
                        ? `關主（${cloudUser.email}）`
                        : '未登入工作人員帳號（僅接收公開同步）'}
                    </span>
                  </div>
                </div>
                {liveSyncError && <div>・全場狀態／連線：{liveSyncError}</div>}
                {cloudAuthError && <div>・帳號登入：{cloudAuthError}</div>}
                {cloudLedgerError && <div>・跨關卡事件總帳：{cloudLedgerError}</div>}
                {cloudScoreError && <div>・玩家分數總覽：{cloudScoreError}</div>}
                {cloudPlotError && <div>・個人劇情與線索：{cloudPlotError}</div>}
              </div>
            )}

            {!syncConfigured ? (
              <div className="space-y-2 text-[11px] text-[#bfd8ce] leading-relaxed">
                <p>
                  目前尚未填入 Firebase 資料庫設定，網頁以單機模式運行。請依照專案內的{' '}
                  <span className="font-mono text-gold-200">FIREBASE_SETUP.md</span>{' '}
                  完成 3 分鐘免費設定，再將設定貼入{' '}
                  <span className="font-mono text-gold-200">src/lib/firebaseConfig.ts</span>{' '}
                  或 GitHub Actions Variables 後重新部署，即可一鍵反轉與同步全場時鐘。
                </p>
              </div>
            ) : isCloudCommand && cloudUser ? (
              <div className="space-y-2">
                <div className="rounded-xl bg-pine-950/90 border border-emerald-400/30 px-3 py-2 text-[11px] text-[#dceae3] flex items-center justify-between gap-2">
                  <span className="text-[#9ec0b1] shrink-0">已登入主控：</span>
                  <span className="font-mono font-bold text-gold-200 truncate">{cloudUser.email}</span>
                </div>
                <button
                  type="button"
                  disabled={cloudSyncBusy}
                  onClick={() => void handlePushNowToCloud()}
                  className="w-full min-h-[46px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{cloudSyncBusy ? '推送中…' : '📤 立即將本機進度推送到全場'}</span>
                </button>
                {cloudAuthError && (
                  <div role="alert" className="text-rose-300 font-bold text-center text-[11px]">
                    {cloudAuthError}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void handleCloudSignOut()}
                  className="w-full min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost font-bold text-xs text-[#cfe2d9]"
                >
                  登出雲端主控（轉為僅接收同步）
                </button>
              </div>
            ) : cloudRole === 'staff' && cloudUser ? (
              <div className="space-y-2.5">
                <div className="rounded-xl bg-pine-950/90 border border-emerald-400/35 px-3 py-2 text-[11px] text-[#dceae3] flex items-center justify-between gap-2">
                  <span className="text-[#9ec0b1] shrink-0">已登入關主協作：</span>
                  <span className="font-mono font-bold text-emerald-200 truncate">{cloudUser.email}</span>
                </div>
                <div className="rounded-xl bg-emerald-950/55 border border-emerald-400/35 px-3 py-2 text-[11px] text-emerald-100 leading-relaxed">
                  ✅ 已可即時填寫煙囪屋數據與查看玩家分數總覽；全場計時與反轉仍由總控統一操作。
                </div>

                {!showDeputyCloudLogin ? (
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setCloudEmail(firebaseCfg.defaultStaffEmail);
                      setCloudAuthError('');
                      setShowDeputyCloudLogin(true);
                    }}
                    className="w-full min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost font-bold text-[11px] text-gold-200 flex items-center justify-center gap-1.5"
                  >
                    <span>🔑 我是總控／後備接手：展開主控登入</span>
                  </button>
                ) : (
                  <div className="rounded-xl bg-pine-950/85 border border-gold-500/35 p-3 space-y-2">
                    <div className="text-[11px] font-extrabold text-gold-200">
                      📡 切換為總控雲端帳號
                    </div>
                    <form onSubmit={(e) => void handleCloudSignIn(e)} className="space-y-2">
                      <input
                        type="email"
                        autoComplete="username"
                        value={cloudEmail}
                        onChange={(e) => {
                          setCloudEmail(e.target.value);
                          setCloudAuthError('');
                        }}
                        placeholder="總控電郵"
                        aria-label="總控雲端電郵"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-pine-950/95 border border-white/15 text-xs text-[#e4f2eb] placeholder:text-[#7c9b8d] focus:outline-none focus:border-emerald-300"
                      />
                      <div className="flex gap-2">
                        <input
                          type="password"
                          autoComplete="current-password"
                          value={cloudPassword}
                          onChange={(e) => {
                            setCloudPassword(e.target.value);
                            setCloudAuthError('');
                          }}
                          placeholder="總控雲端密碼"
                          aria-label="總控雲端密碼"
                          className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-pine-950/95 border border-white/15 text-xs text-[#e4f2eb] placeholder:text-[#7c9b8d] focus:outline-none focus:border-emerald-300"
                        />
                        <button
                          type="submit"
                          disabled={cloudAuthBusy}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl pv-btn-brass font-extrabold text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          {cloudAuthBusy ? '登入中…' : '登入主控'}
                        </button>
                      </div>
                    </form>
                    {cloudAuthError && (
                      <div role="alert" className="text-rose-300 font-bold text-center text-[11px]">
                        {cloudAuthError}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        audioFX.playTick();
                        setShowDeputyCloudLogin(false);
                        setCloudAuthError('');
                      }}
                      className="w-full min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost font-bold text-[11px] text-[#b5cdc3]"
                    >
                      收合主控登入
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleCloudSignOut()}
                  className="w-full min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost font-bold text-xs text-[#cfe2d9]"
                >
                  登出雲端帳號（轉為僅接收同步）
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {isCommandRole ? (
                  <>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-pine-950/90 border border-white/10">
                      <button
                        type="button"
                        aria-pressed={
                          cloudEmail.trim().toLowerCase() === firebaseCfg.defaultStaffEmail.trim().toLowerCase()
                        }
                        onClick={() => {
                          audioFX.playTick();
                          setCloudEmail(firebaseCfg.defaultStaffEmail);
                          setCloudAuthError('');
                        }}
                        className={`min-h-[44px] px-2 py-1.5 rounded-lg text-[11px] font-extrabold border transition-colors ${
                          cloudEmail.trim().toLowerCase() === firebaseCfg.defaultStaffEmail.trim().toLowerCase()
                            ? 'pv-btn-brass'
                            : 'bg-transparent border-transparent text-[#b5cdc3] hover:text-white'
                        }`}
                      >
                        📡 總控帳號
                      </button>
                      <button
                        type="button"
                        aria-pressed={
                          cloudEmail.trim().toLowerCase() === defaultFieldStaffEmail.trim().toLowerCase()
                        }
                        onClick={() => {
                          audioFX.playTick();
                          setCloudEmail(defaultFieldStaffEmail);
                          setCloudAuthError('');
                        }}
                        className={`min-h-[44px] px-2 py-1.5 rounded-lg text-[11px] font-extrabold border transition-colors ${
                          cloudEmail.trim().toLowerCase() === defaultFieldStaffEmail.trim().toLowerCase()
                            ? 'pv-btn-brass'
                            : 'bg-transparent border-transparent text-[#b5cdc3] hover:text-white'
                        }`}
                      >
                        🏠 關主帳號
                      </button>
                    </div>
                    <p className="text-[#b5cdc3] leading-relaxed">
                      {cloudEmail.trim().toLowerCase() === defaultFieldStaffEmail.trim().toLowerCase()
                        ? '關主帳號可即時填寫煙囪屋與查看分數總覽；全場計時與反轉仍須總控帳號。'
                        : '目前可自動接收總控發出的反轉與倒數；登入總控帳號即可掌握全場推播與計時控制權。'}
                    </p>
                    <form onSubmit={(e) => void handleCloudSignIn(e)} className="space-y-2">
                      <input
                        type="email"
                        autoComplete="username"
                        value={cloudEmail}
                        onChange={(e) => {
                          setCloudEmail(e.target.value);
                          setCloudAuthError('');
                        }}
                        placeholder="總控／關主電郵"
                        aria-label="雲端帳號電郵"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-pine-950/95 border border-white/15 text-xs text-[#e4f2eb] placeholder:text-[#7c9b8d] focus:outline-none focus:border-emerald-300"
                      />
                      <div className="flex gap-2">
                        <input
                          type="password"
                          autoComplete="current-password"
                          value={cloudPassword}
                          onChange={(e) => {
                            setCloudPassword(e.target.value);
                            setCloudAuthError('');
                          }}
                          placeholder="雲端登入密碼"
                          aria-label="雲端登入密碼"
                          className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-pine-950/95 border border-white/15 text-xs text-[#e4f2eb] placeholder:text-[#7c9b8d] focus:outline-none focus:border-emerald-300"
                        />
                        <button
                          type="submit"
                          disabled={cloudAuthBusy}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl pv-btn-brass font-extrabold text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          {cloudAuthBusy ? '登入中…' : '登入雲端'}
                        </button>
                      </div>
                    </form>
                    {cloudAuthError && (
                      <div role="alert" className="text-rose-300 font-bold text-center text-[11px]">
                        {cloudAuthError}
                      </div>
                    )}
                  </>
                ) : !showDeputyCloudLogin ? (
                  <>
                    <div className="font-extrabold text-gold-200 text-[11px]">
                      🏠 關主協作登入（同步煙囪屋＆分數總覽）
                    </div>
                    <p className="text-[#b5cdc3] leading-relaxed">
                      登入共用關主帳號後，即可即時回報與查看 5 間煙囪屋數據及玩家分數總覽（不會改動全場計時與反轉）。
                    </p>
                    <form onSubmit={(e) => void handleCloudSignIn(e)} className="space-y-2">
                      <input
                        type="email"
                        autoComplete="username"
                        value={cloudEmail}
                        onChange={(e) => {
                          setCloudEmail(e.target.value);
                          setCloudAuthError('');
                        }}
                        placeholder="關主協作電郵"
                        aria-label="關主協作電郵"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-pine-950/95 border border-white/15 text-xs text-[#e4f2eb] placeholder:text-[#7c9b8d] focus:outline-none focus:border-emerald-300"
                      />
                      <div className="flex gap-2">
                        <input
                          type="password"
                          autoComplete="current-password"
                          value={cloudPassword}
                          onChange={(e) => {
                            setCloudPassword(e.target.value);
                            setCloudAuthError('');
                          }}
                          placeholder="關主協作密碼"
                          aria-label="關主協作密碼"
                          className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-pine-950/95 border border-white/15 text-xs text-[#e4f2eb] placeholder:text-[#7c9b8d] focus:outline-none focus:border-emerald-300"
                        />
                        <button
                          type="submit"
                          disabled={cloudAuthBusy}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl pv-btn-brass font-extrabold text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          {cloudAuthBusy ? '登入中…' : '登入關主協作'}
                        </button>
                      </div>
                    </form>
                    {cloudAuthError && (
                      <div role="alert" className="text-rose-300 font-bold text-center text-[11px]">
                        {cloudAuthError}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        audioFX.playTick();
                        setCloudEmail(firebaseCfg.defaultStaffEmail);
                        setCloudAuthError('');
                        setShowDeputyCloudLogin(true);
                      }}
                      className="w-full min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost font-bold text-[11px] text-gold-200 flex items-center justify-center gap-1.5"
                    >
                      <span>🔑 我是總控／後備接手：展開主控登入</span>
                    </button>
                  </>
                ) : (
                  <>
                    <p className="text-[#b5cdc3] leading-relaxed">
                      目前可自動接收總控發出的反轉與倒數；只有總控工作人員需要登入電郵密碼，即可掌握全場推播控制權。
                    </p>
                    <form onSubmit={(e) => void handleCloudSignIn(e)} className="space-y-2">
                      <input
                        type="email"
                        autoComplete="username"
                        value={cloudEmail}
                        onChange={(e) => {
                          setCloudEmail(e.target.value);
                          setCloudAuthError('');
                        }}
                        placeholder="總控電郵"
                        aria-label="總控雲端電郵"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-pine-950/95 border border-white/15 text-xs text-[#e4f2eb] placeholder:text-[#7c9b8d] focus:outline-none focus:border-emerald-300"
                      />
                      <div className="flex gap-2">
                        <input
                          type="password"
                          autoComplete="current-password"
                          value={cloudPassword}
                          onChange={(e) => {
                            setCloudPassword(e.target.value);
                            setCloudAuthError('');
                          }}
                          placeholder="總控雲端密碼"
                          aria-label="總控雲端密碼"
                          className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-pine-950/95 border border-white/15 text-xs text-[#e4f2eb] placeholder:text-[#7c9b8d] focus:outline-none focus:border-emerald-300"
                        />
                        <button
                          type="submit"
                          disabled={cloudAuthBusy}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl pv-btn-brass font-extrabold text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          {cloudAuthBusy ? '登入中…' : '登入主控'}
                        </button>
                      </div>
                    </form>
                    {cloudAuthError && (
                      <div role="alert" className="text-rose-300 font-bold text-center text-[11px]">
                        {cloudAuthError}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        audioFX.playTick();
                        setShowDeputyCloudLogin(false);
                        setCloudEmail(defaultFieldStaffEmail);
                        setCloudAuthError('');
                      }}
                      className="w-full min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost font-bold text-[11px] text-[#b5cdc3]"
                    >
                      收合主控登入
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* 0. Site Copy & 36-Mission Editor */}
          <div className="rounded-2xl pv-well border-gold-400/45 p-3.5 space-y-2.5">
            <div className="font-extrabold text-gold-200 flex items-center gap-1.5">
              <Pencil className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
              <span>📝 全站文案與 {FORMAL_MISSION_COUNT} 題題庫編輯（Excel／直編）</span>
            </div>
            <p className="text-[#b5cdc3] leading-relaxed">
              可直接點擊網頁文字修改、在編輯表中補上 {FORMAL_MISSION_COUNT} 題任務內容，或用 Excel／CSV 一鍵匯入匯出。
            </p>
            {canEdit ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    closeModal();
                    openStudio('missions');
                  }}
                  className="min-h-[44px] py-2 px-3 rounded-xl pv-btn-brass font-extrabold text-xs"
                >
                  打開 {FORMAL_MISSION_COUNT} 題與文案表
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeModal();
                    toggleEditMode();
                  }}
                  className="min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost font-extrabold text-xs text-gold-200"
                >
                  {editMode ? '關閉點字直編' : '開啟✏️點字直編'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  closeModal();
                  window.location.hash = '#/editor';
                }}
                className="w-full min-h-[44px] py-2 px-3 rounded-xl pv-btn-ghost font-extrabold text-xs text-gold-200"
              >
                前往 #/editor 文案編輯室登入 ↗
              </button>
            )}
          </div>

          {/* 1. Print 38x38mm QR Sheet (Staff Complete Sheet) */}
          <div className="rounded-2xl pv-well border-gold-500/30 p-3.5 space-y-2.5">
            <div className="font-extrabold text-gold-200 flex items-center gap-1.5">
              <Printer className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
              <span>🖨️ 38×38mm 工作人員完整 QR 總表</span>
            </div>
            <p className="text-[#b5cdc3] leading-relaxed">
              開啟工作人員專用 A4 實寸列印頁（含控場台、中場反轉解鎖碼、防偽器與全部 {FORMAL_MISSION_COUNT} 題）；如需單獨印玩家題紙可於頁內切換玩家安全版。
            </p>
            <a
              href="./qr/staff-print-sheet.html"
              target="_blank"
              rel="noreferrer"
              className="w-full min-h-[46px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
            >
              <span>打開 38×38mm 工作人員完整列印總表 ↗</span>
            </a>
          </div>

          {/* 2. JSON Backup & Restore for Backup Staff Phones */}
          <div className="rounded-2xl pv-well border-sky-400/35 p-3.5 space-y-2.5">
            <div className="font-extrabold text-sky-200">💾 備份／還原控場資料 (JSON)</div>
            <p className="text-[#b5cdc3] leading-relaxed">
              一鍵複製本機全部控場狀態（全場計時、下半場解鎖狀態、煙囪暗拍、5 據點結界與紀錄、累計貼紙數與已抽事件卡），10 秒內可轉移至備用工作人員手機。
            </p>
            <button
              type="button"
              onClick={() => void handleCopyBackupSnapshot()}
              className="w-full min-h-[46px] py-2.5 px-3 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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
              className="w-full px-3 py-2.5 rounded-xl bg-pine-950/95 border border-white/15 font-mono text-[11px] text-[#e4f2eb] placeholder:text-[#7c9b8d] focus:outline-none focus:border-sky-300"
            />
            <button
              type="button"
              onClick={handleRestoreBackupTap}
              className={`w-full min-h-[46px] py-2.5 px-3 rounded-xl font-extrabold border transition-colors active:scale-[0.98] ${
                confirmRestore
                  ? 'bg-amber-500 border-amber-200 text-pine-950 shadow'
                  : 'pv-btn-ghost border-sky-400/45 text-sky-200'
              }`}
            >
              {confirmRestore
                ? '⚠️ 再點一次確認覆寫並還原控場資料'
                : '🔄 還原貼上的 JSON 快照（雙擊確認）'}
            </button>
            {backupError && (
              <div role="alert" className="text-rose-300 font-bold text-center">
                {backupError}
              </div>
            )}
            {backupNotice && (
              <div role="status" className="text-emerald-300 font-bold text-center">
                {backupNotice}
              </div>
            )}
          </div>

          {/* 3. Secret Entry Reminder (ZERO PIN!) */}
          <div className="rounded-2xl pv-well border-white/15 p-3.5 space-y-1.5 text-[#cfe2d9]">
            <div className="font-extrabold text-gold-300 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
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
          <div className="rounded-2xl pv-well border-rose-500/35 p-3.5 space-y-2.5">
            <div className="font-extrabold text-rose-200">🧹 測試紀錄重設</div>
            <p className="text-[#c5dcd2] leading-relaxed">
              活動前試玩後，可一次清除這部手機全部{' '}
              <span className="font-mono tabular-nums">
                {PUZZLE_REGISTRY.length + PHYSICAL_PUZZLES.length}
              </span>{' '}
              道題目的作答與領獎紀錄（不影響其他人的手機）。
            </p>
            <button
              type="button"
              onClick={handleWipeAllPuzzlesTap}
              className={`w-full min-h-[46px] py-2.5 px-3 rounded-xl font-extrabold border transition-colors active:scale-[0.98] ${
                confirmWipe
                  ? 'bg-crimson-700 border-amber-300 text-white shadow'
                  : 'bg-crimson-900/80 border-rose-400/50 text-rose-100'
              }`}
            >
              {confirmWipe ? '⚠️ 再點一次確認重設全部測試紀錄' : '重設這部手機的測試紀錄'}
            </button>
            {wipeNotice && (
              <div role="status" className="text-emerald-300 font-bold text-center">
                {wipeNotice}
              </div>
            )}
          </div>

          {/* 5. 2-Tap Logout / Switch back to player */}
          <div className="pt-1 border-t border-white/10">
            <button
              type="button"
              onClick={() => void handleLogoutTap()}
              className={`w-full min-h-[46px] py-2.5 px-3 rounded-xl font-extrabold border flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] ${
                confirmLogout
                  ? 'bg-crimson-700 border-amber-300 text-white shadow'
                  : 'pv-btn-ghost text-[#cfe2d9]'
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {confirmLogout
                  ? '⚠️ 再點一次確認切換回玩家身份'
                  : '切換回玩家身份（登出工作人員模式）'}
              </span>
            </button>
          </div>
        </div>
      </BottomSheetModal>
    </div>
  );
};
