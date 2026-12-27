import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Home, RotateCw, X } from 'lucide-react';
import { NavBar, type AppRoute } from './components/NavBar';
import { ChristmasSnowOverlay } from './components/ChristmasAtmosphere';
import { GlobalScheduleTimerBar } from './components/GlobalScheduleTimerBar';
import { ItemEffectInboxModal } from './components/ItemEffectInboxModal';
import { JailLockoutModal } from './components/JailLockoutModal';
import { TwistRevealModal } from './components/TwistRevealModal';
import {
  clearTwistAcknowledged,
  hasAcknowledgedTwist,
  markTwistAcknowledged,
} from './data/twistRevealCopy';
import { HomePage } from './pages/HomePage';
import { verifyTwistCode } from './lib/prng';
import { audioFX } from './lib/audio';
import { isLiveSyncConfigured } from './lib/firebaseConfig';
import { loadLiveClock, saveLiveClock, type LiveClockState } from './lib/gameClock';
import { subscribeGameSchedule, type GameScheduleState } from './lib/gameSchedule';
import {
  DEFAULT_DEV_CONFIG,
  subscribeDevConfig,
  type DevConfigState,
} from './lib/gmGodMode';
import {
  forceReconnectRtdb,
  resolveTwistSyncDecision,
  subscribeLiveState,
  type LiveConnectionStatus,
} from './lib/liveSync';
import { flushPendingClueOutboxInCloud } from './lib/personalPlot';
import {
  countUnreadAnnouncements,
  getAnnouncementsLastReadMs,
  subscribeAnnouncements,
  type AnnouncementItem,
} from './lib/announcements';
import { formatPlayerLabel } from './lib/playerConfig';
import {
  LAST_RESET_EPOCH_KEY,
  PLAYER_IDENTITY_EVENT,
  clearAllLocalPlayerCaches,
  loadPlayerIdentity,
  loadPlayerIdentityBoundAtMs,
  switchFromStaffToPlayerCloud,
} from './lib/playerIdentity';
import {
  clearGmSession,
  readActiveRoleMode,
  subscribeRoleModeChange,
  withRoleQuery,
} from './lib/roleSession';
import {
  formatJailRemainingMMSS,
  getJailDisplayEndAtMs,
  isJailManualReleaseOnly,
  isJailRecordActive,
  onTriggerExposePunishment,
  refreshPlayerExposureStatusInCloud,
  subscribePlayerExposureStatus,
  subscribePlayerSnitchStatus,
  type ReportStatus,
  type SnitchExposureRecord,
} from './lib/snitchSystem';
import {
  subscribePlayerItemEffectInbox,
  type ItemEffectEventRecord,
} from './lib/itemSystem';
import {
  PUZZLE_SESSION_UPDATED_EVENT,
  clearPuzzleSession,
  listUnclaimedSolvedPuzzles,
  type UnclaimedSolvedPuzzleEntry,
} from './lib/storage';
import { PUZZLE_REGISTRY } from './puzzles/registry';
import { PHYSICAL_PUZZLES } from './data/physicalPuzzles';
import { SiteCopyProvider } from './context/SiteCopyContext';
import {
  SiteCopyFloatingBar,
  SiteCopyQuickEditModal,
  SiteCopyStudioModal,
} from './components/SiteCopyStudioModal';

const PuzzlesHubPage = lazy(() =>
  import('./pages/PuzzlesHubPage').then((m) => ({ default: m.PuzzlesHubPage })),
);
const PuzzlePage = lazy(() =>
  import('./pages/PuzzlePage').then((m) => ({ default: m.PuzzlePage })),
);
const PhysicalPuzzlePage = lazy(() =>
  import('./pages/PhysicalPuzzlePage').then((m) => ({ default: m.PhysicalPuzzlePage })),
);
const VerifierPage = lazy(() =>
  import('./pages/VerifierPage').then((m) => ({ default: m.VerifierPage })),
);
const CluesPage = lazy(() =>
  import('./pages/CluesPage').then((m) => ({ default: m.CluesPage })),
);
const ItemsPage = lazy(() =>
  import('./pages/ItemsPage').then((m) => ({ default: m.ItemsPage })),
);
const SnitchPage = lazy(() =>
  import('./pages/SnitchPage').then((m) => ({ default: m.SnitchPage })),
);
const PermanentRiddlePage = lazy(() =>
  import('./pages/PermanentRiddlePage').then((m) => ({ default: m.PermanentRiddlePage })),
);
const AreaStatusPage = lazy(() =>
  import('./pages/AreaStatusPage').then((m) => ({ default: m.AreaStatusPage })),
);
const AnnouncementsPage = lazy(() =>
  import('./pages/AnnouncementsPage').then((m) => ({ default: m.AnnouncementsPage })),
);
const EditorPortalPage = lazy(() =>
  import('./pages/EditorPortalPage').then((m) => ({ default: m.EditorPortalPage })),
);
const WorkspacePage = lazy(() =>
  import('./pages/WorkspacePage').then((m) => ({ default: m.WorkspacePage })),
);
const JailerDashboardPage = lazy(() =>
  import('./pages/JailerDashboardPage').then((m) => ({ default: m.JailerDashboardPage })),
);
const RobinCapturePage = lazy(() =>
  import('./pages/RobinCapturePage').then((m) => ({ default: m.RobinCapturePage })),
);
const CoinBetQueuePage = lazy(() =>
  import('./pages/CoinBetQueuePage').then((m) => ({ default: m.CoinBetQueuePage })),
);
const GmDashboardPage = lazy(() =>
  import('./pages/GmDashboardPage').then((m) => ({ default: m.GmDashboardPage })),
);

const RouteLoadingFallback: React.FC<{ fullscreen?: boolean; twistUnlocked?: boolean }> = ({
  fullscreen = false,
  twistUnlocked = false,
}) => (
  <div
    role="status"
    aria-live="polite"
    className={`${
      fullscreen
        ? `min-h-[100dvh] pt-[env(safe-area-inset-top)] ${twistUnlocked ? 'pv-bg-twist' : 'pv-bg-grid'}`
        : 'min-h-[55dvh]'
    } flex flex-col items-center justify-center p-6 text-center`}
  >
    <div
      className={`rounded-2xl ${
        twistUnlocked ? 'pv-twist-card' : 'pv-gold-card'
      } px-6 py-5 flex flex-col items-center gap-2.5 max-w-xs w-full`}
    >
      <div
        aria-hidden="true"
        className="w-10 h-10 rounded-full border-2 border-gold-400/30 border-t-gold-300 animate-spin motion-reduce:animate-none"
      />
      <div className="text-sm font-extrabold text-gold-200 tracking-wide">❄ 載入極地山村模組中…</div>
      <div className={`text-[11px] ${twistUnlocked ? 'text-[#cbb8c6]' : 'text-[#9bb8ab]'}`}>請稍候片刻</div>
    </div>
  </div>
);

interface RouteErrorBoundaryProps {
  resetKey: string;
  fullscreen?: boolean;
  twistUnlocked?: boolean;
  onGoHome: () => void;
  children: React.ReactNode;
}

interface RouteErrorBoundaryState {
  hasError: boolean;
}

class RouteErrorBoundary extends React.Component<RouteErrorBoundaryProps, RouteErrorBoundaryState> {
  state: RouteErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  private handleRetry = () => {
    window.location.reload();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false }, () => {
      this.props.onGoHome();
    });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { fullscreen = false, twistUnlocked = false } = this.props;
    const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
    const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';

    return (
      <div
        role="alert"
        className={`${
          fullscreen
            ? `min-h-[100dvh] pt-[env(safe-area-inset-top)] ${twistUnlocked ? 'pv-bg-twist' : 'pv-bg-grid'}`
            : 'min-h-[55dvh]'
        } flex flex-col items-center justify-center p-5 text-center`}
      >
        <div className={`w-full max-w-[380px] rounded-2xl ${cardClass} pv-hero-plaque p-6 space-y-4`}>
          <div
            className={`w-12 h-12 mx-auto rounded-2xl ${wellClass} border border-amber-400/45 flex items-center justify-center text-amber-300`}
          >
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-serif text-xl font-extrabold text-gold-200 tracking-wide">
              頁面暫時無法載入
            </h1>
            <p className={`text-xs leading-relaxed ${twistUnlocked ? 'text-[#cbb8c6]' : 'text-[#b4cdc2]'}`}>
              戶外網路訊號可能較弱，導致頁面未能完整載入。請移步至訊號較佳處後重試，或先返回主頁。
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleGoHome}
              className="min-h-[46px] px-3 py-2.5 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center justify-center gap-1.5"
            >
              <Home className="w-4 h-4" />
              <span>返回主頁</span>
            </button>
            <button
              type="button"
              onClick={this.handleRetry}
              className="min-h-[46px] px-3 py-2.5 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5"
            >
              <RotateCw className="w-4 h-4" />
              <span>重新載入</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}

const TWIST_STORAGE_KEY = 'polar_village_twist_unlocked';
const MANUAL_AWAKEN_AT_KEY = 'polar_village_manual_awaken_ms';

function readManualAwakenAtMs(): number {
  try {
    const raw = localStorage.getItem(MANUAL_AWAKEN_AT_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function extractAwakenToken(rawHash: string, rawSearch: string): string | null {
  const hashClean = rawHash.replace(/^#\/?/, '');
  const [hashPath, hashQuery] = hashClean.split('?');
  const trimmedPath = hashPath.replace(/\/+$/, '');
  if (trimmedPath.startsWith('awaken/')) {
    const rawToken = trimmedPath.slice('awaken/'.length);
    if (rawToken) {
      try {
        return decodeURIComponent(rawToken);
      } catch {
        return rawToken;
      }
    }
  }
  if (hashQuery) {
    const hashParams = new URLSearchParams(hashQuery);
    const hashToken = hashParams.get('awaken');
    if (hashToken) return hashToken;
  }
  if (rawSearch) {
    const searchParams = new URLSearchParams(rawSearch);
    const searchToken = searchParams.get('awaken');
    if (searchToken) return searchToken;
  }
  return null;
}

function isWorkspacePathname(pathname: string): boolean {
  return /(?:^|\/)workspace\/?$/i.test(pathname);
}

function stripWorkspacePathname(pathname: string): string {
  const stripped = pathname.replace(/workspace\/?$/i, '');
  if (!stripped) return '/';
  return stripped.endsWith('/') ? stripped : `${stripped}/`;
}

function parseHash(rawHash: string): AppRoute {
  const [rawPathPart = '', rawQueryPart = ''] = rawHash.replace(/^#\/?/, '').split('?');
  const clean = rawPathPart.replace(/\/+$/, '');
  const query = rawQueryPart ? new URLSearchParams(rawQueryPart) : null;

  if (!clean || clean === '') return { view: 'home' };
  if (clean === 'puzzles') return { view: 'puzzles' };
  if (clean === 'verify') return { view: 'verify' };
  if (clean === 'area') return { view: 'area' };
  if (clean === 'announcements') return { view: 'announcements' };
  if (clean === 'editor') return { view: 'editor' };
  if (clean === 'workspace') {
    const fileId = query?.get('id')?.trim() || undefined;
    return fileId ? { view: 'workspace', fileId } : { view: 'workspace' };
  }
  if (clean.startsWith('workspace/')) {
    const rawId = clean.slice(10);
    let decoded = rawId;
    try {
      decoded = decodeURIComponent(rawId);
    } catch {
      // keep raw
    }
    const trimmed = decoded.trim();
    return trimmed ? { view: 'workspace', fileId: trimmed } : { view: 'workspace' };
  }
  if (clean === 'clues') {
    const scriptParam = query?.get('script')?.trim() || undefined;
    const passParam = query?.get('pass')?.trim() || undefined;
    return {
      view: 'clues' as const,
      ...(scriptParam ? { scriptCode: scriptParam } : {}),
      ...(passParam ? { passCode: passParam } : {}),
    };
  }
  if (clean.startsWith('script/')) {
    const rawCode = clean.slice(7);
    let decoded = rawCode;
    try {
      decoded = decodeURIComponent(rawCode);
    } catch {
      // keep raw
    }
    return { view: 'clues', scriptCode: decoded };
  }
  if (clean === 'items' || clean === 'trade') {
    const modeParam = query?.get('mode')?.trim().toLowerCase();
    const mode: 'status' | 'use' | 'settle' | undefined =
      modeParam === 'use'
        ? 'use'
        : modeParam === 'settle'
        ? 'settle'
        : modeParam === 'status'
        ? 'status'
        : undefined;
    const itemId = (query?.get('id') || query?.get('item'))?.trim() || undefined;
    const eventId = query?.get('event')?.trim() || undefined;
    return { view: 'items', mode, itemId, eventId };
  }
  if (clean.startsWith('items/')) {
    const rawId = clean.slice(6);
    let decoded = rawId;
    try {
      decoded = decodeURIComponent(rawId);
    } catch {
      // keep raw
    }
    return { view: 'items', mode: 'status', itemId: decoded };
  }
  if (clean.startsWith('trade/')) {
    return { view: 'items', mode: 'status' };
  }
  if (clean === 'snitch') {
    return { view: 'snitch' };
  }
  if (clean === 'riddle') {
    return { view: 'riddle' };
  }
  if (clean === 'jailer') {
    return { view: 'jailer' };
  }
  if (clean === 'robin') {
    return { view: 'robin' };
  }
  const betMatch = clean.match(/^bet\/([1-5])$/);
  if (betMatch) {
    return { view: 'betQueue', baseId: Number(betMatch[1]) as 1 | 2 | 3 | 4 | 5 };
  }
  if (clean === 'gm' || clean === 'staff') {
    const tab = query?.get('tab')?.trim() || undefined;
    const sub = query?.get('sub')?.trim() || undefined;
    return { view: 'gm', tab, sub };
  }
  if (clean.startsWith('p/')) {
    return { view: 'puzzle', slug: clean.slice(2) };
  }
  if (clean.startsWith('q/')) {
    return { view: 'physical', slug: clean.slice(2) };
  }
  if (clean.startsWith('claim/')) {
    return { view: 'physical', slug: clean.slice(6) };
  }
  return { view: 'home' };
}

function resolveInitialRoute(): AppRoute {
  const hash = window.location.hash;
  if (
    isWorkspacePathname(window.location.pathname) &&
    (!hash || hash === '#' || hash === '#/')
  ) {
    const searchParams = new URLSearchParams(window.location.search);
    const fileId = searchParams.get('id')?.trim() || undefined;
    return fileId ? { view: 'workspace', fileId } : { view: 'workspace' };
  }
  return parseHash(hash);
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(resolveInitialRoute);
  const [isGmMode, setIsGmMode] = useState<boolean>(
    () => readActiveRoleMode(window.location.hash) === 'gm',
  );
  const [isRoleSwitching, setIsRoleSwitching] = useState<boolean>(false);
  const [justAwakened, setJustAwakened] = useState<boolean>(false);
  const [twistUnlocked, setTwistUnlocked] = useState<boolean>(() => {
    const initialToken = extractAwakenToken(window.location.hash, window.location.search);
    if (initialToken && verifyTwistCode(initialToken)) {
      return true;
    }
    try {
      return localStorage.getItem(TWIST_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [twistAcked, setTwistAcked] = useState<boolean>(() => hasAcknowledgedTwist(0));
  const [puzzleBannerDismissed, setPuzzleBannerDismissed] = useState<boolean>(false);

  const [liveStatus, setLiveStatus] = useState<LiveConnectionStatus>(() =>
    isLiveSyncConfigured() ? 'connecting' : 'unconfigured',
  );
  const [liveSyncError, setLiveSyncError] = useState<string>('');
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState<number>(0);
  const [liveClock, setLiveClock] = useState<LiveClockState>(() => loadLiveClock());
  const [cloudClockReady, setCloudClockReady] = useState<boolean>(false);
  const [cloudTwistUpdatedAtMs, setCloudTwistUpdatedAtMs] = useState<number>(0);
  const [gameSchedule, setGameSchedule] = useState<GameScheduleState | null>(null);
  const [devConfig, setDevConfig] = useState<DevConfigState>(() => ({ ...DEFAULT_DEV_CONFIG }));

  const [gmActiveTab, setGmActiveTab] = useState<string>('handbook');
  const [gmRouteNavTick, setGmRouteNavTick] = useState<number>(0);

  const [announcementItems, setAnnouncementItems] = useState<AnnouncementItem[]>([]);
  const [lastReadAnnMs, setLastReadAnnMs] = useState<number>(() => getAnnouncementsLastReadMs());

  const [playerCardSerial, setPlayerCardSerial] = useState<string>(
    () => loadPlayerIdentity()?.cardSerial ?? '',
  );
  const [playerSnitchStatus, setPlayerSnitchStatus] = useState<ReportStatus>('unused');
  const [playerExposure, setPlayerExposure] = useState<SnitchExposureRecord | null>(null);
  const [playerExposureLoaded, setPlayerExposureLoaded] = useState<boolean>(false);
  const [playerEffectInbox, setPlayerEffectInbox] = useState<ItemEffectEventRecord[]>([]);
  const [jailAlertPending, setJailAlertPending] = useState<boolean>(false);
  const [jailReleasedNotice, setJailReleasedNotice] = useState<boolean>(false);
  const punishmentFiredKeyRef = useRef<string>('');
  const prevIsJailedRef = useRef<boolean>(false);

  const routeViewRef = useRef<AppRoute['view']>(route.view);
  routeViewRef.current = route.view;
  const twistUnlockedRef = useRef<boolean>(twistUnlocked);
  twistUnlockedRef.current = twistUnlocked;
  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const isGmModeRef = useRef<boolean>(isGmMode);
  isGmModeRef.current = isGmMode;

  useEffect(() => {
    if (twistUnlocked) {
      setTwistAcked(hasAcknowledgedTwist(cloudTwistUpdatedAtMs));
    } else {
      setTwistAcked(false);
      setPuzzleBannerDismissed(false);
    }
  }, [twistUnlocked, cloudTwistUpdatedAtMs]);

  useEffect(() => {
    if (route.view !== 'puzzle' && route.view !== 'physical') {
      setPuzzleBannerDismissed(false);
    }
  }, [route.view]);

  const unlockTwist = useCallback(() => {
    setTwistUnlocked(true);
    try {
      localStorage.setItem(TWIST_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  const relockTwist = useCallback(() => {
    setTwistUnlocked(false);
    setJustAwakened(false);
    clearTwistAcknowledged();
    setTwistAcked(false);
    setPuzzleBannerDismissed(false);
    try {
      localStorage.removeItem(TWIST_STORAGE_KEY);
      localStorage.removeItem(MANUAL_AWAKEN_AT_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleConfirmTwistReveal = useCallback(() => {
    markTwistAcknowledged(cloudTwistUpdatedAtMs);
    setTwistAcked(true);
    setJustAwakened(false);
    setPuzzleBannerDismissed(false);
  }, [cloudTwistUpdatedAtMs]);

  const handleClockChange = useCallback((next: LiveClockState) => {
    setLiveClock(next);
    saveLiveClock(next);
  }, []);

  const handleLocationSync = useCallback(() => {
    const token = extractAwakenToken(window.location.hash, window.location.search);
    if (token && verifyTwistCode(token)) {
      try {
        localStorage.setItem(MANUAL_AWAKEN_AT_KEY, String(Date.now() + serverTimeOffsetRef.current));
      } catch {
        // ignore
      }
      unlockTwist();
      setJustAwakened(true);
      try {
        audioFX.unlock();
        audioFX.playTwistReveal();
        navigator.vibrate?.([30, 40, 80]);
      } catch {
        // ignore audio autoplay restrictions
      }
      const searchParams = new URLSearchParams(window.location.search);
      searchParams.delete('awaken');
      const nextSearch = searchParams.toString();
      const targetHash = withRoleQuery('#/', isGmModeRef.current);
      const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${targetHash}`;
      window.history.replaceState(null, '', cleanUrl);
      setRoute({ view: 'home' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (
      isWorkspacePathname(window.location.pathname) &&
      (!window.location.hash || window.location.hash === '#' || window.location.hash === '#/')
    ) {
      const searchParams = new URLSearchParams(window.location.search);
      const fileId = searchParams.get('id')?.trim() || undefined;
      const cleanBase = stripWorkspacePathname(window.location.pathname);
      window.history.replaceState(null, '', `${cleanBase}#/workspace${window.location.search}`);
      const activeGm = readActiveRoleMode(window.location.hash) === 'gm';
      setIsGmMode(activeGm);
      setRoute({ view: 'workspace', ...(fileId ? { fileId } : {}) });
      return;
    }

    const parsed = parseHash(window.location.hash);
    const activeGm = readActiveRoleMode(window.location.hash) === 'gm';
    setIsGmMode(activeGm);
    setRoute(parsed);
    if (parsed.view === 'gm' && (parsed.tab || parsed.sub)) {
      setGmRouteNavTick((n) => n + 1);
    }
  }, [unlockTwist]);

  useEffect(() => {
    handleLocationSync();
    window.addEventListener('hashchange', handleLocationSync);
    return () => window.removeEventListener('hashchange', handleLocationSync);
  }, [handleLocationSync]);

  useEffect(() => {
    return subscribeRoleModeChange(() => {
      setIsGmMode(readActiveRoleMode(window.location.hash) === 'gm');
    });
  }, []);

  // Track bound numeric identity changes so NavBar & Snitch badge stay real-time synced
  useEffect(() => {
    const syncIdentity = () => {
      setPlayerCardSerial(loadPlayerIdentity()?.cardSerial ?? '');
    };
    window.addEventListener(PLAYER_IDENTITY_EVENT, syncIdentity);
    window.addEventListener('storage', syncIdentity);
    return () => {
      window.removeEventListener(PLAYER_IDENTITY_EVENT, syncIdentity);
      window.removeEventListener('storage', syncIdentity);
    };
  }, []);

  // Subscribe globally to Live Announcements (unread badge)
  useEffect(() => {
    return subscribeAnnouncements({
      onList: setAnnouncementItems,
    });
  }, []);

  // Subscribe globally to multi-round Server Time Schedule (gameSystem/schedule)
  useEffect(() => {
    return subscribeGameSchedule({
      onData: setGameSchedule,
    });
  }, []);

  // Subscribe globally to GM Dev Config (gameSystem/devConfig -> showT000 toggle)
  useEffect(() => {
    return subscribeDevConfig({
      onConfig: setDevConfig,
    });
  }, []);

  // Subscribe globally to Participant's 2-state Snitch reportStatus ('unused' | 'used')
  useEffect(() => {
    if (isGmMode || isRoleSwitching || route.view === 'jailer' || !playerCardSerial) {
      setPlayerSnitchStatus('unused');
      return;
    }
    return subscribePlayerSnitchStatus(playerCardSerial, {
      onStatus: (rec, hasAttemptOnly) => {
        if (rec) {
          setPlayerSnitchStatus(rec.reportStatus);
        } else {
          setPlayerSnitchStatus(hasAttemptOnly ? 'used' : 'unused');
        }
      },
    });
  }, [isGmMode, isRoleSwitching, route.view, playerCardSerial]);

  // Subscribe globally to Participant's cumulative exposedCount & real-time jail state
  useEffect(() => {
    if (isGmMode || isRoleSwitching || route.view === 'jailer' || !playerCardSerial) {
      setPlayerExposure(null);
      setPlayerExposureLoaded(false);
      return;
    }
    setPlayerExposureLoaded(false);
    return subscribePlayerExposureStatus(playerCardSerial, {
      onExposure: (rec) => {
        setPlayerExposure(rec);
        setPlayerExposureLoaded(true);
      },
    });
  }, [isGmMode, isRoleSwitching, route.view, playerCardSerial]);

  const [jailClockMs, setJailClockMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);

  useEffect(() => {
    if (!playerExposure?.isJailed) return;
    const tick = () => setJailClockMs(Date.now() + serverTimeOffsetMs);
    tick();
    if (getJailDisplayEndAtMs(playerExposure) === undefined) return;
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [
    playerExposure?.isJailed,
    playerExposure?.jailEndAtMs,
    playerExposure?.jailManualEndAtMs,
    serverTimeOffsetMs,
  ]);

  const inStaffJailContext = isGmMode || isRoleSwitching || route.view === 'jailer';
  const isPlayerJailed =
    !inStaffJailContext &&
    Boolean(playerCardSerial && isJailRecordActive(playerExposure, jailClockMs));

  // Trigger full-screen alert on jail entry, hook callback per jailCount, and release toast on unlock
  useEffect(() => {
    if (inStaffJailContext) {
      return;
    }
    if (!playerCardSerial) {
      prevIsJailedRef.current = false;
      setJailAlertPending(false);
      punishmentFiredKeyRef.current = '';
      return;
    }
    if (!playerExposureLoaded) {
      return;
    }

    const wasJailed = prevIsJailedRef.current;
    prevIsJailedRef.current = isPlayerJailed;

    if (isPlayerJailed && !wasJailed) {
      setJailAlertPending(true);
      setJailReleasedNotice(false);
      try {
        audioFX.playError();
        navigator.vibrate?.([80, 40, 80]);
      } catch {
        // ignore
      }
    } else if (!isPlayerJailed && wasJailed) {
      setJailAlertPending(false);
      setJailReleasedNotice(true);
      try {
        audioFX.playVictory();
      } catch {
        // ignore
      }
    }

    if (!isPlayerJailed || !playerExposure) {
      punishmentFiredKeyRef.current = '';
      return;
    }
    const key = `${playerExposure.playerId}:jail:${Math.max(1, playerExposure.jailCount)}`;
    if (punishmentFiredKeyRef.current !== key) {
      punishmentFiredKeyRef.current = key;
      onTriggerExposePunishment(playerExposure.playerId, playerExposure);
    }
  }, [inStaffJailContext, playerCardSerial, playerExposureLoaded, isPlayerJailed, playerExposure]);

  useEffect(() => {
    if (!jailReleasedNotice) return;
    const id = window.setTimeout(() => setJailReleasedNotice(false), 5000);
    return () => window.clearTimeout(id);
  }, [jailReleasedNotice]);

  // Automatically upload any clues queued locally while offline once Firebase reconnects
  useEffect(() => {
    if (liveStatus !== 'connected' || isRoleSwitching) return;
    void flushPendingClueOutboxInCloud();
  }, [liveStatus, isRoleSwitching]);

  // Subscribe globally to incoming item effects targeting this participant
  useEffect(() => {
    if (isGmMode || isRoleSwitching || route.view === 'jailer' || !playerCardSerial) {
      setPlayerEffectInbox([]);
      return;
    }
    return subscribePlayerItemEffectInbox(playerCardSerial, {
      onEvents: setPlayerEffectInbox,
    });
  }, [isGmMode, isRoleSwitching, route.view, playerCardSerial]);

  const [unclaimedSolved, setUnclaimedSolved] = useState<UnclaimedSolvedPuzzleEntry[]>(() =>
    listUnclaimedSolvedPuzzles(loadPlayerIdentity()?.cardSerial),
  );

  useEffect(() => {
    const refresh = () => setUnclaimedSolved(listUnclaimedSolvedPuzzles(playerCardSerial));
    refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener(PUZZLE_SESSION_UPDATED_EVENT, refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener(PUZZLE_SESSION_UPDATED_EVENT, refresh);
    };
  }, [route, playerCardSerial]);

  const cloudTwistUnlockedRef = useRef<boolean | null>(null);

  // Mount once: persistent global Firebase Realtime Database listener (if configured)
  useEffect(() => {
    return subscribeLiveState({
      onStatus: setLiveStatus,
      onError: (err) => setLiveSyncError(err ?? ''),
      onServerTimeOffset: setServerTimeOffsetMs,
      onState: (cloudState) => {
        cloudTwistUnlockedRef.current = cloudState ? cloudState.twistUnlocked : false;
        if (cloudState) {
          setCloudTwistUpdatedAtMs(cloudState.twistUpdatedAtMs);
          if (cloudState.resetEpochMs && cloudState.resetEpochMs > 0) {
            let lastSeenEpoch = 0;
            try {
              lastSeenEpoch = Number(localStorage.getItem(LAST_RESET_EPOCH_KEY) || '0') || 0;
            } catch {
              // ignore
            }
            if (cloudState.resetEpochMs > lastSeenEpoch) {
              const boundAtMs = loadPlayerIdentityBoundAtMs();
              if (boundAtMs <= cloudState.resetEpochMs) {
                clearAllLocalPlayerCaches();
                clearTwistAcknowledged();
                setTwistAcked(false);
                setPuzzleBannerDismissed(false);
                PUZZLE_REGISTRY.forEach((p) => clearPuzzleSession(p.slug));
                PHYSICAL_PUZZLES.forEach((p) => clearPuzzleSession(p.slug));
              }
              try {
                localStorage.setItem(LAST_RESET_EPOCH_KEY, String(cloudState.resetEpochMs));
              } catch {
                // ignore
              }
            }
          }
        }

        const decision = resolveTwistSyncDecision({
          currentUnlocked: twistUnlockedRef.current,
          cloudState,
          localManualAwakenAtMs: readManualAwakenAtMs(),
          isGmRoute: routeViewRef.current === 'gm' || routeViewRef.current === 'jailer',
        });

        if (decision.action === 'unlock') {
          unlockTwist();
          if (decision.triggerReveal) {
            setJustAwakened(true);
            try {
              audioFX.playTwistReveal();
              navigator.vibrate?.([30, 40, 80]);
            } catch {
              // ignore autoplay restrictions before user gesture
            }
          }
        } else if (decision.action === 'relock') {
          relockTwist();
        }

        if (cloudState?.clock) {
          setLiveClock(cloudState.clock);
          saveLiveClock(cloudState.clock);
          setCloudClockReady(true);
        }
      },
    });
  }, [unlockTwist, relockTwist]);

  const navigate = useCallback((rawHash: string) => {
    const gmActive = isGmModeRef.current;
    const normalizedHash = withRoleQuery(rawHash, gmActive);
    if (isWorkspacePathname(window.location.pathname)) {
      const cleanBase = stripWorkspacePathname(window.location.pathname);
      window.history.replaceState(null, '', `${cleanBase}${normalizedHash}`);
    } else {
      window.location.hash = normalizedHash;
    }
    const parsed = parseHash(normalizedHash);
    setRoute(parsed);
    if (parsed.view === 'gm' && (parsed.tab || parsed.sub)) {
      setGmRouteNavTick((n) => n + 1);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleGmLogout = useCallback(async () => {
    // 1. Pause player listeners, clear errors, reset local-only twist preview & unmount staff UI BEFORE signOut
    setIsRoleSwitching(true);
    setLiveSyncError('');
    setIsGmMode(false);
    isGmModeRef.current = false;
    clearGmSession();
    if (isLiveSyncConfigured() && cloudTwistUnlockedRef.current === false) {
      relockTwist();
    }
    try {
      window.location.hash = '#/';
    } catch {
      // ignore
    }
    setRoute({ view: 'home' });
    // 2. Detach all staff RTDB listeners, sign out, wait authStateReady(), re-auth anonymously, and re-sync player ownerUid
    await switchFromStaffToPlayerCloud();
    setLiveSyncError('');
    setIsRoleSwitching(false);
  }, [relockTwist]);

  const backToHomeOrGm = useCallback(() => {
    navigate(isGmModeRef.current ? '#/gm' : '#/');
  }, [navigate]);

  const routeKey =
    route.view === 'puzzle' || route.view === 'physical'
      ? `${route.view}:${route.slug}`
      : route.view;

  const isInPuzzleScreen = route.view === 'puzzle' || route.view === 'physical';
  const isStaffPortalRoute =
    route.view === 'gm' || route.view === 'jailer' || route.view === 'editor';
  const syncedLiveClock = cloudClockReady ? liveClock : null;
  const enablePlayerTimerAlerts = !isGmMode && !isStaffPortalRoute;
  const showMandatoryTwistModal =
    twistUnlocked && !twistAcked && !isGmMode && !isStaffPortalRoute && !isInPuzzleScreen;
  const showFloatingAwakenBanner =
    !showMandatoryTwistModal &&
    twistUnlocked &&
    route.view !== 'home' &&
    !isStaffPortalRoute &&
    !isGmMode &&
    (justAwakened || (isInPuzzleScreen && !twistAcked && !puzzleBannerDismissed));

  const unreadAnnouncementsCount =
    route.view === 'announcements'
      ? 0
      : countUnreadAnnouncements(announcementItems, lastReadAnnMs);

  const floatingAwakenBanner = showFloatingAwakenBanner ? (
    <div
      role="alert"
      className="fixed top-[calc(env(safe-area-inset-top)+0.5rem)] left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-lg z-40 rounded-2xl bg-gradient-to-r from-crimson-900/95 via-[#3d1124]/95 to-navy-900/95 border border-gold-400/75 px-3 py-2 flex items-center justify-between gap-2 shadow-2xl backdrop-blur-md pv-pop-in"
    >
      <button
        type="button"
        onClick={() => navigate('#/')}
        className="min-h-[44px] py-1 text-left text-xs font-extrabold text-gold-200 leading-snug flex-1"
      >
        {isInPuzzleScreen
          ? '⚡ 忘憂魔法失效！完成這題後點此返回主頁查看真相 →'
          : '⚡ 忘憂魔法失效！點擊查看山村真相 →'}
      </button>
      <button
        type="button"
        onClick={() => {
          setJustAwakened(false);
          setPuzzleBannerDismissed(true);
        }}
        aria-label="關閉提示"
        className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center text-sm font-bold text-gold-200 shrink-0 active:scale-95"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  ) : null;

  const globalItemInbox =
    !isGmMode && !isPlayerJailed && route.view !== 'jailer' && playerCardSerial ? (
      <ItemEffectInboxModal
        events={playerEffectInbox}
        playerCardSerial={playerCardSerial}
        serverTimeOffsetMs={serverTimeOffsetMs}
        twistUnlocked={twistUnlocked}
      />
    ) : null;

  const isOnJailEscapePuzzle =
    route.view === 'physical' && /^jail-0[1-3]$/i.test(route.slug);

  const isOnBlockedInteractiveRoute =
    route.view === 'puzzles' ||
    route.view === 'puzzle' ||
    (route.view === 'physical' && !isOnJailEscapePuzzle) ||
    route.view === 'items' ||
    route.view === 'snitch' ||
    route.view === 'robin' ||
    route.view === 'verify';

  const jailLockoutModal =
    isPlayerJailed &&
    playerExposure &&
    !isOnJailEscapePuzzle &&
    (isOnBlockedInteractiveRoute || jailAlertPending) ? (
      <JailLockoutModal
        cardSerial={playerCardSerial}
        exposedCount={playerExposure.exposedCount}
        jailCount={playerExposure.jailCount}
        jailedAtMs={playerExposure.jailedAtMs}
        jailEndAtMs={playerExposure.jailEndAtMs}
        jailManualEndAtMs={playerExposure.jailManualEndAtMs}
        bailPaidCoins={playerExposure.bailPaidCoins}
        jailPenaltyMinutes={playerExposure.jailPenaltyMinutes}
        serverTimeOffsetMs={serverTimeOffsetMs}
        onGoToInfo={(hash) => {
          setJailAlertPending(false);
          navigate(hash);
        }}
        onGoToAnnouncements={() => {
          setJailAlertPending(false);
          navigate('#/announcements');
        }}
        onRefreshJailStatus={async () => {
          if (!playerCardSerial) return;
          const res = await refreshPlayerExposureStatusInCloud(playerCardSerial);
          if (!res.ok) {
            return `⚠️ ${res.error}`;
          }
          const now = Date.now() + serverTimeOffsetMs;
          setPlayerExposure(res.record);
          setPlayerExposureLoaded(true);
          setJailClockMs(now);
          if (!isJailRecordActive(res.record, now)) {
            return '✅ 已解鎖，正在恢復畫面…';
          }
          return '已重新同步最新狀態：目前仍為坐監封鎖中，請確認獄卒已按下解鎖。';
        }}
      />
    ) : null;

  const jailReleasedToast = jailReleasedNotice ? (
    <div
      role="status"
      className="fixed top-[calc(env(safe-area-inset-top)+0.5rem)] left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-lg z-50 rounded-2xl bg-emerald-950/95 border border-emerald-400/75 px-4 py-3 text-xs font-extrabold text-emerald-100 shadow-2xl text-center backdrop-blur-md"
    >
      🔓 坐監刑期已結束或已獲釋放，所有遊戲互動功能已恢復！
    </div>
  ) : null;

  const jailBannerEndMs = playerExposure ? getJailDisplayEndAtMs(playerExposure) : undefined;
  const jailBannerManualOnly = playerExposure ? isJailManualReleaseOnly(playerExposure) : false;
  const jailBannerRemainingMs =
    jailBannerEndMs !== undefined ? Math.max(0, jailBannerEndMs - jailClockMs) : null;
  const jailBannerTimeUp = jailBannerRemainingMs !== null && jailBannerRemainingMs <= 0;

  const jailStatusBanner =
    isPlayerJailed && playerExposure ? (
      <div
        role="alert"
        className="w-full bg-gradient-to-r from-[#8b0f24] via-[#b91c1c] to-[#8b0f24] border-b-2 border-rose-300/90 text-white shadow-[0_6px_22px_rgba(220,38,38,0.55)] px-3 py-2.5 backdrop-blur-md"
      >
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2.5 flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-2 min-w-0 flex-1 text-left">
            <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 text-amber-200 shrink-0 animate-pulse" aria-hidden="true" />
            <div className="min-w-0 leading-snug">
              <div className="text-xs sm:text-sm font-extrabold tracking-wide text-white">
                🚨 坐監封鎖中｜目前已鎖定互動功能
              </div>
              <div className="text-[10.5px] sm:text-[11px] font-mono text-rose-100/95 truncate">
                {jailBannerRemainingMs !== null && jailBannerManualOnly
                  ? `${formatPlayerLabel(playerCardSerial)} · ${jailBannerTimeUp ? '倒數已滿・請向獄卒報到解鎖（不自動放監）' : '倒數完須由獄卒手動解鎖'}`
                  : jailBannerRemainingMs !== null
                  ? `${formatPlayerLabel(playerCardSerial)} · 倒數完自動放監`
                  : `${formatPlayerLabel(playerCardSerial)} · 請向獄卒報到・待啟動倒數`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {jailBannerRemainingMs !== null ? (
              <div className="px-2.5 py-1 rounded-xl bg-black/50 border border-amber-300/80 text-center leading-tight">
                <div className="text-[9px] font-bold text-amber-200/90 tracking-wider">
                  {jailBannerManualOnly && jailBannerTimeUp ? '待獄卒解鎖' : '剩餘時間'}
                </div>
                <div className="font-mono tabular-nums text-sm sm:text-base font-extrabold text-amber-200">
                  {formatJailRemainingMMSS(jailBannerRemainingMs)}
                </div>
              </div>
            ) : (
              <div className="px-2.5 py-1.5 rounded-xl bg-black/45 border border-amber-300/70 text-[10.5px] font-extrabold text-amber-200 whitespace-nowrap">
                待啟動計時
              </div>
            )}
            <button
              type="button"
              onClick={() => setJailAlertPending(true)}
              className="min-h-[36px] px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 border border-rose-200/60 text-[11px] font-extrabold text-white whitespace-nowrap active:scale-95 transition-transform"
            >
              查看詳情
            </button>
          </div>
        </div>
      </div>
    ) : null;

  const appBody = (() => {
  // Fullscreen distraction-free 100dvh console when playing a web or physical puzzle
  if (route.view === 'puzzle') {
    return (
      <>
        {jailLockoutModal}
        {jailReleasedToast}
        {jailStatusBanner ? (
          <div className="sticky top-[env(safe-area-inset-top)] z-40 w-full">
            {jailStatusBanner}
          </div>
        ) : null}
        {floatingAwakenBanner}
        {globalItemInbox}
        <GlobalScheduleTimerBar
          schedule={gameSchedule}
          liveClock={syncedLiveClock}
          serverTimeOffsetMs={serverTimeOffsetMs}
          twistUnlocked={twistUnlocked}
          compactFloating
          enableMilestoneAlerts={enablePlayerTimerAlerts}
        />
        <RouteErrorBoundary
          resetKey={routeKey}
          fullscreen
          twistUnlocked={twistUnlocked}
          onGoHome={backToHomeOrGm}
        >
          <Suspense fallback={<RouteLoadingFallback fullscreen twistUnlocked={twistUnlocked} />}>
            {!PUZZLE_REGISTRY.some((p) => p.slug === route.slug) &&
            PHYSICAL_PUZZLES.some(
              (p) => p.slug === route.slug.toLowerCase() || p.lookupCode.toLowerCase() === route.slug.toLowerCase(),
            ) ? (
              <PhysicalPuzzlePage
                slug={route.slug}
                onBackHome={() => navigate(isGmMode ? '#/gm?tab=tools' : '#/puzzles')}
                onNavigate={navigate}
                twistUnlocked={twistUnlocked}
                isGmMode={isGmMode}
                serverTimeOffsetMs={serverTimeOffsetMs}
              />
            ) : (
              <PuzzlePage
                slug={route.slug}
                onBackHome={() => navigate(isGmMode ? '#/gm?tab=tools' : '#/puzzles')}
                onNavigate={navigate}
                twistUnlocked={twistUnlocked}
                isGmMode={isGmMode}
                serverTimeOffsetMs={serverTimeOffsetMs}
              />
            )}
          </Suspense>
        </RouteErrorBoundary>
      </>
    );
  }
  if (route.view === 'physical') {
    return (
      <>
        {jailLockoutModal}
        {jailReleasedToast}
        {jailStatusBanner ? (
          <div className="sticky top-[env(safe-area-inset-top)] z-40 w-full">
            {jailStatusBanner}
          </div>
        ) : null}
        {floatingAwakenBanner}
        {globalItemInbox}
        <GlobalScheduleTimerBar
          schedule={gameSchedule}
          liveClock={syncedLiveClock}
          serverTimeOffsetMs={serverTimeOffsetMs}
          twistUnlocked={twistUnlocked}
          compactFloating
          enableMilestoneAlerts={enablePlayerTimerAlerts}
        />
        <RouteErrorBoundary
          resetKey={routeKey}
          fullscreen
          twistUnlocked={twistUnlocked}
          onGoHome={backToHomeOrGm}
        >
          <Suspense fallback={<RouteLoadingFallback fullscreen twistUnlocked={twistUnlocked} />}>
            {!PHYSICAL_PUZZLES.some(
              (p) => p.slug === route.slug.toLowerCase() || p.lookupCode.toLowerCase() === route.slug.toLowerCase(),
            ) && PUZZLE_REGISTRY.some((p) => p.slug === route.slug) ? (
              <PuzzlePage
                slug={route.slug}
                onBackHome={() => navigate(isGmMode ? '#/gm?tab=tools' : '#/puzzles')}
                onNavigate={navigate}
                twistUnlocked={twistUnlocked}
                isGmMode={isGmMode}
                serverTimeOffsetMs={serverTimeOffsetMs}
              />
            ) : (
              <PhysicalPuzzlePage
                slug={route.slug}
                onBackHome={() => navigate(isGmMode ? '#/gm?tab=tools' : '#/puzzles')}
                onNavigate={navigate}
                twistUnlocked={twistUnlocked}
                isGmMode={isGmMode}
                serverTimeOffsetMs={serverTimeOffsetMs}
              />
            )}
          </Suspense>
        </RouteErrorBoundary>
      </>
    );
  }

  // Strict GM protection: if a signed-in GM lands on #/area, show the full GM dashboard area panel.
  // Anti-spoiler gate: hide participant #/area until Round 3 twist is unlocked.
  const isAreaHiddenForPlayer = route.view === 'area' && !isGmMode && !twistUnlocked;
  const effectiveView =
    route.view === 'area' && isGmMode ? 'gm' : isAreaHiddenForPlayer ? 'home' : route.view;
  const effectiveGmTab = route.view === 'area' && isGmMode ? 'area' : route.view === 'gm' ? route.tab : undefined;
  const effectiveGmSub = route.view === 'gm' ? route.sub : undefined;

  const resolveUnclaimedTarget = (puzzleId: string): { hash: string; label: string } => {
    const webMeta = PUZZLE_REGISTRY.find((p) => p.slug === puzzleId);
    if (webMeta) {
      return { hash: `#/p/${webMeta.slug}`, label: `${webMeta.code}・${webMeta.title}` };
    }
    const physMeta = PHYSICAL_PUZZLES.find((p) => p.slug === puzzleId);
    if (physMeta) {
      return { hash: `#/q/${physMeta.slug}`, label: `${physMeta.code}・${physMeta.title}` };
    }
    return { hash: `#/q/${puzzleId}`, label: puzzleId };
  };

  const unclaimedTopTarget =
    unclaimedSolved.length > 0 ? resolveUnclaimedTarget(unclaimedSolved[0].puzzleId) : null;

  const unclaimedPrizeBanner =
    !isGmMode && !isPlayerJailed && !isInPuzzleScreen && route.view !== 'jailer' && unclaimedTopTarget ? (
      <div
        role="status"
        className="w-full bg-gradient-to-r from-amber-950/95 via-[#3b2809]/95 to-amber-950/95 border-b border-gold-400/75 text-gold-100 shadow-[0_4px_18px_rgba(0,0,0,0.45)] backdrop-blur-md"
      >
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            navigate(unclaimedTopTarget.hash);
          }}
          className="w-full max-w-3xl mx-auto min-h-[44px] px-3 py-2 flex items-center justify-center gap-2 text-center text-xs font-extrabold tracking-wide hover:bg-white/5 active:scale-[0.99] transition-transform"
        >
          <span className="truncate">
            🎁 你有 {unclaimedSolved.length} 題已通關待關主發獎（{unclaimedTopTarget.label}）— 點此回到兌獎畫面 →
          </span>
        </button>
      </div>
    ) : null;

  const offlineReconnectBanner =
    liveStatus === 'offline' ? (
      <div
        role="status"
        className="w-full bg-amber-950/95 border-b border-amber-400/70 text-amber-100 px-3 py-2 backdrop-blur-md"
      >
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2 text-xs">
          <span className="font-bold truncate">
            ⚠️ 雲端連線暫時中斷（系統自動重連中）
          </span>
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              setLiveStatus('connecting');
              void forceReconnectRtdb(true);
            }}
            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-pine-950 font-extrabold text-[11px] inline-flex items-center gap-1 shrink-0 active:scale-95 transition-transform"
          >
            <RotateCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>手動重連</span>
          </button>
        </div>
      </div>
    ) : null;

  return (
    <div
      className={`min-h-[100dvh] pt-[env(safe-area-inset-top)] flex flex-col justify-between relative ${
        twistUnlocked ? 'pv-bg-twist' : 'pv-bg-grid'
      }`}
    >
      {jailLockoutModal}
      {jailReleasedToast}
      {floatingAwakenBanner}
      {globalItemInbox}
      <ChristmasSnowOverlay twistUnlocked={twistUnlocked} />
      <div className="sticky top-[env(safe-area-inset-top)] z-30 w-full">
        {offlineReconnectBanner}
        {jailStatusBanner}
        {unclaimedPrizeBanner}
        <GlobalScheduleTimerBar
          schedule={gameSchedule}
          liveClock={syncedLiveClock}
          serverTimeOffsetMs={serverTimeOffsetMs}
          twistUnlocked={twistUnlocked}
          embeddedInStickyHeader
          hideUntilScrolled={effectiveView === 'home'}
          enableMilestoneAlerts={enablePlayerTimerAlerts}
        />
      </div>
      <div className="flex-1 relative z-10">
        {effectiveView === 'home' && (
          <HomePage
            twistUnlocked={twistUnlocked}
            justAwakened={justAwakened}
            onDismissAwakenBanner={() => setJustAwakened(false)}
            onNavigate={navigate}
            gameSchedule={gameSchedule}
            liveClock={syncedLiveClock}
            liveStatus={liveStatus}
            liveSyncError={liveSyncError}
            serverTimeOffsetMs={serverTimeOffsetMs}
            isGmMode={isGmMode}
            onBackToGm={() => navigate('#/gm')}
          />
        )}
        <RouteErrorBoundary
          resetKey={routeKey}
          twistUnlocked={twistUnlocked}
          onGoHome={backToHomeOrGm}
        >
          <Suspense fallback={<RouteLoadingFallback twistUnlocked={twistUnlocked} />}>
            {effectiveView === 'puzzles' && (
              <PuzzlesHubPage
                onNavigate={navigate}
                twistUnlocked={twistUnlocked}
                isGmMode={isGmMode}
                isPlayerJailed={isPlayerJailed}
                showT000Entry={devConfig.showT000}
                onBack={backToHomeOrGm}
              />
            )}
            {effectiveView === 'verify' && <VerifierPage twistUnlocked={twistUnlocked} />}
            {effectiveView === 'clues' && (
              <CluesPage
                twistUnlocked={twistUnlocked}
                liveClock={cloudClockReady ? liveClock : null}
                liveStatus={liveStatus}
                liveSyncError={liveSyncError}
                serverTimeOffsetMs={serverTimeOffsetMs}
                initialScriptCode={route.view === 'clues' ? route.scriptCode : undefined}
                initialPassCode={route.view === 'clues' ? route.passCode : undefined}
                isGmMode={isGmMode}
                onBack={backToHomeOrGm}
              />
            )}
            {effectiveView === 'items' && (
              <ItemsPage
                initialMode={route.view === 'items' ? route.mode : undefined}
                initialItemId={route.view === 'items' ? route.itemId : undefined}
                initialEventId={route.view === 'items' ? route.eventId : undefined}
                isGmMode={isGmMode}
                twistUnlocked={twistUnlocked}
                isPlayerJailed={isPlayerJailed}
                serverTimeOffsetMs={serverTimeOffsetMs}
                liveStatus={liveStatus}
                liveSyncError={liveSyncError}
                gameSchedule={gameSchedule}
                liveStepIdx={liveClock?.stepIdx ?? null}
                onBack={backToHomeOrGm}
                onGoToGmLogin={() => navigate('#/gm')}
              />
            )}
            {effectiveView === 'snitch' && (
              <SnitchPage
                isGmMode={isGmMode}
                twistUnlocked={twistUnlocked}
                isPlayerJailed={isPlayerJailed}
                serverTimeOffsetMs={serverTimeOffsetMs}
                liveStatus={liveStatus}
                liveSyncError={liveSyncError}
                gameSchedule={gameSchedule}
                liveStepIdx={liveClock?.stepIdx ?? null}
                onStatusChange={setPlayerSnitchStatus}
                onBack={backToHomeOrGm}
                onGoToGmLogin={() => navigate('#/gm')}
                onNavigate={navigate}
              />
            )}
            {effectiveView === 'riddle' && (
              <PermanentRiddlePage
                twistUnlocked={twistUnlocked}
                isGmMode={isGmMode}
                isPlayerJailed={isPlayerJailed}
                serverTimeOffsetMs={serverTimeOffsetMs}
                onBack={backToHomeOrGm}
                onNavigate={navigate}
              />
            )}
            {effectiveView === 'area' && (
              <AreaStatusPage
                twistUnlocked={twistUnlocked}
                liveStatus={liveStatus}
                liveSyncError={liveSyncError}
                serverTimeOffsetMs={serverTimeOffsetMs}
                isGmMode={false}
                onBack={backToHomeOrGm}
              />
            )}
            {effectiveView === 'announcements' && (
              <AnnouncementsPage
                isGmMode={isGmMode}
                twistUnlocked={twistUnlocked}
                liveStatus={liveStatus}
                liveSyncError={liveSyncError}
                serverTimeOffsetMs={serverTimeOffsetMs}
                onBack={backToHomeOrGm}
                onGoToGmLogin={() => navigate('#/gm')}
                onReadAnnouncements={setLastReadAnnMs}
              />
            )}
            {effectiveView === 'jailer' && (
              <JailerDashboardPage
                twistUnlocked={twistUnlocked}
                liveStatus={liveStatus}
                serverTimeOffsetMs={serverTimeOffsetMs}
                onReturnToPlayer={handleGmLogout}
                onNavigate={navigate}
              />
            )}
            {effectiveView === 'robin' && (
              <RobinCapturePage
                twistUnlocked={twistUnlocked}
                liveStatus={liveStatus}
                serverTimeOffsetMs={serverTimeOffsetMs}
                onBack={backToHomeOrGm}
                onNavigate={navigate}
              />
            )}
            {effectiveView === 'betQueue' && route.view === 'betQueue' && (
              <CoinBetQueuePage
                baseId={route.baseId}
                isPlayerJailed={isPlayerJailed}
                serverTimeOffsetMs={serverTimeOffsetMs}
                onBack={backToHomeOrGm}
              />
            )}
            {effectiveView === 'gm' && (
              <GmDashboardPage
                twistUnlocked={twistUnlocked}
                onUnlockTwist={unlockTwist}
                onRelockTwist={relockTwist}
                liveClock={liveClock}
                onChangeClock={handleClockChange}
                liveStatus={liveStatus}
                liveSyncError={liveSyncError}
                serverTimeOffsetMs={serverTimeOffsetMs}
                cloudTwistUpdatedAtMs={cloudTwistUpdatedAtMs}
                gameSchedule={gameSchedule}
                showT000Entry={devConfig.showT000}
                requestedTab={effectiveGmTab}
                requestedOpsSub={effectiveGmSub}
                routeNavTick={gmRouteNavTick}
                onActiveTabChange={setGmActiveTab}
                onGmLogout={handleGmLogout}
                onNavigate={navigate}
              />
            )}
            {effectiveView === 'editor' && (
              <EditorPortalPage
                twistUnlocked={twistUnlocked}
                onNavigate={navigate}
                onBack={backToHomeOrGm}
              />
            )}
            {effectiveView === 'workspace' && (
              <WorkspacePage
                initialFileId={route.view === 'workspace' ? route.fileId : undefined}
                isGmMode={isGmMode}
                twistUnlocked={twistUnlocked}
                liveStatus={liveStatus}
                liveSyncError={liveSyncError}
                onReturnHome={() => navigate('#/')}
                onNavigate={navigate}
              />
            )}
          </Suspense>
        </RouteErrorBoundary>
      </div>
      {effectiveView !== 'jailer' && (
        <NavBar
          activeView={effectiveView}
          activeGmTab={gmActiveTab}
          isGmMode={isGmMode}
          twistUnlocked={twistUnlocked}
          unreadAnnouncementsCount={unreadAnnouncementsCount}
          playerSnitchStatus={playerSnitchStatus}
          isPlayerJailed={isPlayerJailed}
          onNavigate={navigate}
        />
      )}
    </div>
  );
  })();

  return (
    <SiteCopyProvider>
      {appBody}
      {showMandatoryTwistModal && (
        <TwistRevealModal open onConfirm={handleConfirmTwistReveal} />
      )}
      <SiteCopyFloatingBar />
      <SiteCopyQuickEditModal />
      <SiteCopyStudioModal onNavigate={navigate} />
    </SiteCopyProvider>
  );
};
