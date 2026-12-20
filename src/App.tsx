import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Home, RotateCw, X } from 'lucide-react';
import { NavBar, type AppRoute } from './components/NavBar';
import { ChristmasSnowOverlay } from './components/ChristmasAtmosphere';
import { GlobalScheduleTimerBar } from './components/GlobalScheduleTimerBar';
import { ItemEffectInboxModal } from './components/ItemEffectInboxModal';
import { HomePage } from './pages/HomePage';
import { verifyTwistCode } from './lib/prng';
import { audioFX } from './lib/audio';
import { isLiveSyncConfigured } from './lib/firebaseConfig';
import { loadLiveClock, saveLiveClock, type LiveClockState } from './lib/gameClock';
import { subscribeGameSchedule, type GameScheduleState } from './lib/gameSchedule';
import {
  resolveTwistSyncDecision,
  subscribeLiveState,
  type LiveConnectionStatus,
} from './lib/liveSync';
import {
  countUnreadAnnouncements,
  getAnnouncementsLastReadMs,
  subscribeAnnouncements,
  type AnnouncementItem,
} from './lib/announcements';
import { formatPlayerLabel } from './lib/playerConfig';
import {
  PLAYER_IDENTITY_EVENT,
  loadPlayerIdentity,
} from './lib/playerIdentity';
import {
  readActiveRoleMode,
  subscribeRoleModeChange,
  withRoleQuery,
} from './lib/roleSession';
import {
  EXPOSE_PUNISHMENT_THRESHOLD,
  onTriggerExposePunishment,
  subscribePlayerExposureStatus,
  subscribePlayerSnitchStatus,
  type ReportStatus,
  type SnitchExposureRecord,
} from './lib/snitchSystem';
import {
  subscribePlayerItemEffectInbox,
  type ItemEffectEventRecord,
} from './lib/itemSystem';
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
    return scriptParam ? { view: 'clues', scriptCode: scriptParam } : { view: 'clues' };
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
    const claimCard = query?.get('claim')?.trim() || undefined;
    const claimToken = query?.get('t')?.trim() || undefined;
    return { view: 'snitch', claimCard, claimToken };
  }
  if (clean === 'riddle') {
    return { view: 'riddle' };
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

  const [liveStatus, setLiveStatus] = useState<LiveConnectionStatus>(() =>
    isLiveSyncConfigured() ? 'connecting' : 'unconfigured',
  );
  const [liveSyncError, setLiveSyncError] = useState<string>('');
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState<number>(0);
  const [liveClock, setLiveClock] = useState<LiveClockState>(() => loadLiveClock());
  const [cloudClockReady, setCloudClockReady] = useState<boolean>(false);
  const [cloudTwistUpdatedAtMs, setCloudTwistUpdatedAtMs] = useState<number>(0);
  const [gameSchedule, setGameSchedule] = useState<GameScheduleState | null>(null);

  const [gmActiveTab, setGmActiveTab] = useState<string>('handbook');
  const [gmRouteNavTick, setGmRouteNavTick] = useState<number>(0);

  const [announcementItems, setAnnouncementItems] = useState<AnnouncementItem[]>([]);
  const [lastReadAnnMs, setLastReadAnnMs] = useState<number>(() => getAnnouncementsLastReadMs());

  const [playerCardSerial, setPlayerCardSerial] = useState<string>(
    () => loadPlayerIdentity()?.cardSerial ?? '',
  );
  const [playerSnitchStatus, setPlayerSnitchStatus] = useState<ReportStatus>('unused');
  const [playerExposure, setPlayerExposure] = useState<SnitchExposureRecord | null>(null);
  const [playerEffectInbox, setPlayerEffectInbox] = useState<ItemEffectEventRecord[]>([]);
  const punishmentFiredKeyRef = useRef<string>('');

  const routeViewRef = useRef<AppRoute['view']>(route.view);
  routeViewRef.current = route.view;
  const twistUnlockedRef = useRef<boolean>(twistUnlocked);
  twistUnlockedRef.current = twistUnlocked;
  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const isGmModeRef = useRef<boolean>(isGmMode);
  isGmModeRef.current = isGmMode;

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
    try {
      localStorage.removeItem(TWIST_STORAGE_KEY);
      localStorage.removeItem(MANUAL_AWAKEN_AT_KEY);
    } catch {
      // ignore
    }
  }, []);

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

  // Subscribe globally to Participant's 4-state Snitch reportStatus
  useEffect(() => {
    if (isGmMode || !playerCardSerial) {
      setPlayerSnitchStatus('unused');
      return;
    }
    return subscribePlayerSnitchStatus(playerCardSerial, {
      onStatus: (rec, hasAttemptOnly) => {
        if (rec) {
          setPlayerSnitchStatus(rec.reportStatus);
        } else {
          setPlayerSnitchStatus(hasAttemptOnly ? 'failed' : 'unused');
        }
      },
    });
  }, [isGmMode, playerCardSerial]);

  // Subscribe globally to Participant's cumulative exposedCount & real-time punishment state
  useEffect(() => {
    if (isGmMode || !playerCardSerial) {
      setPlayerExposure(null);
      return;
    }
    return subscribePlayerExposureStatus(playerCardSerial, {
      onExposure: setPlayerExposure,
    });
  }, [isGmMode, playerCardSerial]);

  // Trigger onTriggerExposePunishment hook once per punished state transition
  useEffect(() => {
    if (isGmMode || !playerCardSerial || !playerExposure?.isExposedPunished) {
      punishmentFiredKeyRef.current = '';
      return;
    }
    const key = `${playerExposure.playerId}:punished`;
    if (punishmentFiredKeyRef.current !== key) {
      punishmentFiredKeyRef.current = key;
      onTriggerExposePunishment(playerExposure.playerId, playerExposure);
    }
  }, [isGmMode, playerCardSerial, playerExposure]);

  // Subscribe globally to incoming item effects targeting this participant
  useEffect(() => {
    if (isGmMode || !playerCardSerial) {
      setPlayerEffectInbox([]);
      return;
    }
    return subscribePlayerItemEffectInbox(playerCardSerial, {
      onEvents: setPlayerEffectInbox,
    });
  }, [isGmMode, playerCardSerial]);

  // Mount once: persistent global Firebase Realtime Database listener (if configured)
  useEffect(() => {
    return subscribeLiveState({
      onStatus: setLiveStatus,
      onError: (err) => setLiveSyncError(err ?? ''),
      onServerTimeOffset: setServerTimeOffsetMs,
      onState: (cloudState) => {
        if (cloudState) {
          setCloudTwistUpdatedAtMs(cloudState.twistUpdatedAtMs);
        }

        const decision = resolveTwistSyncDecision({
          currentUnlocked: twistUnlockedRef.current,
          cloudState,
          localManualAwakenAtMs: readManualAwakenAtMs(),
          isGmRoute: routeViewRef.current === 'gm',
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

  const backToHomeOrGm = useCallback(() => {
    navigate(isGmModeRef.current ? '#/gm' : '#/');
  }, [navigate]);

  const routeKey =
    route.view === 'puzzle' || route.view === 'physical'
      ? `${route.view}:${route.slug}`
      : route.view;

  const isInPuzzleScreen = route.view === 'puzzle' || route.view === 'physical';
  const showFloatingAwakenBanner = justAwakened && twistUnlocked && route.view !== 'home' && route.view !== 'gm';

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
        onClick={() => setJustAwakened(false)}
        aria-label="關閉提示"
        className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center text-sm font-bold text-gold-200 shrink-0 active:scale-95"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  ) : null;

  const globalItemInbox =
    !isGmMode && playerCardSerial ? (
      <ItemEffectInboxModal
        events={playerEffectInbox}
        playerCardSerial={playerCardSerial}
        serverTimeOffsetMs={serverTimeOffsetMs}
        twistUnlocked={twistUnlocked}
      />
    ) : null;

  const exposurePunishmentBanner =
    !isGmMode && playerCardSerial && playerExposure?.isExposedPunished ? (
      <div
        role="alert"
        className="w-full bg-gradient-to-r from-[#8b0f24] via-[#b91c1c] to-[#8b0f24] border-b-2 border-rose-300/90 text-white shadow-[0_6px_22px_rgba(220,38,38,0.55)] px-3 py-2.5 backdrop-blur-md"
      >
        <div className="max-w-3xl mx-auto flex items-center justify-center gap-2 text-center">
          <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 text-amber-200 shrink-0 animate-pulse" aria-hidden="true" />
          <div className="min-w-0 leading-snug">
            <div className="text-xs sm:text-sm font-extrabold tracking-wide text-white">
              ⚠️ 你的陣營已被多人識破，已觸發曝光懲罰！
            </div>
            <div className="text-[10.5px] sm:text-[11px] font-mono text-rose-100/95">
              {formatPlayerLabel(playerCardSerial)} · 累計被成功指認 {playerExposure.exposedCount} 次（懲罰閾值：{EXPOSE_PUNISHMENT_THRESHOLD} 次）
            </div>
          </div>
        </div>
      </div>
    ) : null;

  const appBody = (() => {
  // Fullscreen distraction-free 100dvh console when playing a web or physical puzzle
  if (route.view === 'puzzle') {
    return (
      <>
        {exposurePunishmentBanner ? (
          <div className="sticky top-[env(safe-area-inset-top)] z-40 w-full">
            {exposurePunishmentBanner}
          </div>
        ) : null}
        {floatingAwakenBanner}
        {globalItemInbox}
        <GlobalScheduleTimerBar
          schedule={gameSchedule}
          serverTimeOffsetMs={serverTimeOffsetMs}
          twistUnlocked={twistUnlocked}
          compactFloating
        />
        <RouteErrorBoundary
          resetKey={routeKey}
          fullscreen
          twistUnlocked={twistUnlocked}
          onGoHome={backToHomeOrGm}
        >
          <Suspense fallback={<RouteLoadingFallback fullscreen twistUnlocked={twistUnlocked} />}>
            <PuzzlePage
              slug={route.slug}
              onBackHome={() => navigate(isGmMode ? '#/gm?tab=tools' : '#/puzzles')}
              onNavigate={navigate}
              twistUnlocked={twistUnlocked}
              isGmMode={isGmMode}
              serverTimeOffsetMs={serverTimeOffsetMs}
            />
          </Suspense>
        </RouteErrorBoundary>
      </>
    );
  }
  if (route.view === 'physical') {
    return (
      <>
        {exposurePunishmentBanner ? (
          <div className="sticky top-[env(safe-area-inset-top)] z-40 w-full">
            {exposurePunishmentBanner}
          </div>
        ) : null}
        {floatingAwakenBanner}
        {globalItemInbox}
        <GlobalScheduleTimerBar
          schedule={gameSchedule}
          serverTimeOffsetMs={serverTimeOffsetMs}
          twistUnlocked={twistUnlocked}
          compactFloating
        />
        <RouteErrorBoundary
          resetKey={routeKey}
          fullscreen
          twistUnlocked={twistUnlocked}
          onGoHome={backToHomeOrGm}
        >
          <Suspense fallback={<RouteLoadingFallback fullscreen twistUnlocked={twistUnlocked} />}>
            <PhysicalPuzzlePage
              slug={route.slug}
              onBackHome={() => navigate(isGmMode ? '#/gm?tab=tools' : '#/puzzles')}
              onNavigate={navigate}
              twistUnlocked={twistUnlocked}
              isGmMode={isGmMode}
              serverTimeOffsetMs={serverTimeOffsetMs}
            />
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

  return (
    <div
      className={`min-h-[100dvh] pt-[env(safe-area-inset-top)] flex flex-col justify-between relative ${
        twistUnlocked ? 'pv-bg-twist' : 'pv-bg-grid'
      }`}
    >
      {floatingAwakenBanner}
      {globalItemInbox}
      <ChristmasSnowOverlay twistUnlocked={twistUnlocked} />
      <div className="sticky top-[env(safe-area-inset-top)] z-30 w-full">
        {exposurePunishmentBanner}
        <GlobalScheduleTimerBar
          schedule={gameSchedule}
          serverTimeOffsetMs={serverTimeOffsetMs}
          twistUnlocked={twistUnlocked}
          embeddedInStickyHeader
        />
      </div>
      <div className="flex-1 relative z-10">
        {effectiveView === 'home' && (
          <HomePage
            twistUnlocked={twistUnlocked}
            justAwakened={justAwakened}
            onDismissAwakenBanner={() => setJustAwakened(false)}
            onNavigate={navigate}
            liveClock={cloudClockReady ? liveClock : null}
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
                serverTimeOffsetMs={serverTimeOffsetMs}
                liveStatus={liveStatus}
                liveSyncError={liveSyncError}
                onBack={backToHomeOrGm}
                onGoToGmLogin={() => navigate('#/gm')}
              />
            )}
            {effectiveView === 'snitch' && (
              <SnitchPage
                isGmMode={isGmMode}
                twistUnlocked={twistUnlocked}
                serverTimeOffsetMs={serverTimeOffsetMs}
                liveStatus={liveStatus}
                liveSyncError={liveSyncError}
                initialClaimCard={route.view === 'snitch' ? route.claimCard : undefined}
                initialClaimToken={route.view === 'snitch' ? route.claimToken : undefined}
                onClearInitialClaim={() => navigate('#/snitch')}
                onStatusChange={setPlayerSnitchStatus}
                onBack={backToHomeOrGm}
                onGoToGmLogin={() => navigate('#/gm')}
              />
            )}
            {effectiveView === 'riddle' && (
              <PermanentRiddlePage
                twistUnlocked={twistUnlocked}
                isGmMode={isGmMode}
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
                requestedTab={effectiveGmTab}
                requestedOpsSub={effectiveGmSub}
                routeNavTick={gmRouteNavTick}
                onActiveTabChange={setGmActiveTab}
                onGmLogout={() => setIsGmMode(false)}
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
      <NavBar
        activeView={effectiveView}
        activeGmTab={gmActiveTab}
        isGmMode={isGmMode}
        twistUnlocked={twistUnlocked}
        unreadAnnouncementsCount={unreadAnnouncementsCount}
        playerSnitchStatus={playerSnitchStatus}
        onNavigate={navigate}
      />
    </div>
  );
  })();

  return (
    <SiteCopyProvider>
      {appBody}
      <SiteCopyFloatingBar />
      <SiteCopyQuickEditModal />
      <SiteCopyStudioModal onNavigate={navigate} />
    </SiteCopyProvider>
  );
};
