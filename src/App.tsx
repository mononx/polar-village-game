import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Award, Home, RotateCw, ScrollText, X } from 'lucide-react';
import { NavBar, type AppRoute } from './components/NavBar';
import { ChristmasSnowOverlay } from './components/ChristmasAtmosphere';
import { HomePage } from './pages/HomePage';
import { verifyTwistCode } from './lib/prng';
import { audioFX } from './lib/audio';
import { isLiveSyncConfigured } from './lib/firebaseConfig';
import { loadLiveClock, saveLiveClock, type LiveClockState } from './lib/gameClock';
import {
  resolveTwistSyncDecision,
  subscribeLiveState,
  type LiveConnectionStatus,
} from './lib/liveSync';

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
const TradePage = lazy(() =>
  import('./pages/TradePage').then((m) => ({ default: m.TradePage })),
);
const ScoreCalcPage = lazy(() =>
  import('./pages/ScoreCalcPage').then((m) => ({ default: m.ScoreCalcPage })),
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

function parseHash(rawHash: string): AppRoute {
  const [rawPathPart = '', rawQueryPart = ''] = rawHash.replace(/^#\/?/, '').split('?');
  const clean = rawPathPart.replace(/\/+$/, '');
  const query = rawQueryPart ? new URLSearchParams(rawQueryPart) : null;

  if (!clean || clean === '') return { view: 'home' };
  if (clean === 'puzzles') return { view: 'puzzles' };
  if (clean === 'verify') return { view: 'verify' };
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
  if (clean === 'trade') {
    const codeParam = query?.get('code')?.trim() || undefined;
    return codeParam ? { view: 'trade', code: codeParam } : { view: 'trade' };
  }
  if (clean.startsWith('trade/')) {
    const rawCode = clean.slice(6);
    let decoded = rawCode;
    try {
      decoded = decodeURIComponent(rawCode);
    } catch {
      // keep raw
    }
    return { view: 'trade', code: decoded };
  }
  if (clean === 'score') return { view: 'score' };
  if (clean === 'gm' || clean === 'staff') {
    const redeemKey = query?.get('redeem')?.trim() || undefined;
    const redeemToken = query?.get('t')?.trim() || undefined;
    return { view: 'gm', redeemKey, redeemToken };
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

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(() => parseHash(window.location.hash));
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
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState<number>(0);
  const [liveClock, setLiveClock] = useState<LiveClockState>(() => loadLiveClock());
  const [cloudClockReady, setCloudClockReady] = useState<boolean>(false);
  const [cloudTwistUpdatedAtMs, setCloudTwistUpdatedAtMs] = useState<number>(0);
  const [gmNavState, setGmNavState] = useState<{
    unlocked: boolean;
    scoresActive: boolean;
    scoresCount: number;
    cluesActive: boolean;
    cluesCount: number;
  }>({ unlocked: false, scoresActive: false, scoresCount: 0, cluesActive: false, cluesCount: 0 });
  const [gmOpenScoresSignal, setGmOpenScoresSignal] = useState<number>(0);
  const [gmOpenCluesSignal, setGmOpenCluesSignal] = useState<number>(0);

  const handleGmNavStateChange = useCallback(
    (next: {
      unlocked: boolean;
      scoresActive: boolean;
      scoresCount: number;
      cluesActive: boolean;
      cluesCount: number;
    }) => {
      setGmNavState((prev) =>
        prev.unlocked === next.unlocked &&
        prev.scoresActive === next.scoresActive &&
        prev.scoresCount === next.scoresCount &&
        prev.cluesActive === next.cluesActive &&
        prev.cluesCount === next.cluesCount
          ? prev
          : next,
      );
    },
    [],
  );

  const routeViewRef = useRef<AppRoute['view']>(route.view);
  routeViewRef.current = route.view;
  const twistUnlockedRef = useRef<boolean>(twistUnlocked);
  twistUnlockedRef.current = twistUnlocked;
  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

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
      const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}#/`;
      window.history.replaceState(null, '', cleanUrl);
      setRoute({ view: 'home' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setRoute(parseHash(window.location.hash));
  }, [unlockTwist]);

  useEffect(() => {
    handleLocationSync();
    window.addEventListener('hashchange', handleLocationSync);
    return () => window.removeEventListener('hashchange', handleLocationSync);
  }, [handleLocationSync]);

  // Mount once: persistent global Firebase Realtime Database listener (if configured)
  useEffect(() => {
    return subscribeLiveState({
      onStatus: setLiveStatus,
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

  const navigate = (hash: string) => {
    window.location.hash = hash;
    setRoute(parseHash(hash));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const routeKey =
    route.view === 'puzzle' || route.view === 'physical'
      ? `${route.view}:${route.slug}`
      : route.view;

  const isInPuzzleScreen = route.view === 'puzzle' || route.view === 'physical';
  const showFloatingAwakenBanner = justAwakened && twistUnlocked && route.view !== 'home' && route.view !== 'gm';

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

  // Fullscreen distraction-free 100dvh console when playing a web or physical puzzle
  if (route.view === 'puzzle') {
    return (
      <>
        {floatingAwakenBanner}
        <RouteErrorBoundary
          resetKey={routeKey}
          fullscreen
          twistUnlocked={twistUnlocked}
          onGoHome={() => navigate('#/')}
        >
          <Suspense fallback={<RouteLoadingFallback fullscreen twistUnlocked={twistUnlocked} />}>
            <PuzzlePage slug={route.slug} onBackHome={() => navigate('#/puzzles')} />
          </Suspense>
        </RouteErrorBoundary>
      </>
    );
  }
  if (route.view === 'physical') {
    return (
      <>
        {floatingAwakenBanner}
        <RouteErrorBoundary
          resetKey={routeKey}
          fullscreen
          twistUnlocked={twistUnlocked}
          onGoHome={() => navigate('#/')}
        >
          <Suspense fallback={<RouteLoadingFallback fullscreen twistUnlocked={twistUnlocked} />}>
            <PhysicalPuzzlePage slug={route.slug} onBackHome={() => navigate('#/puzzles')} />
          </Suspense>
        </RouteErrorBoundary>
      </>
    );
  }

  return (
    <div
      className={`min-h-[100dvh] pt-[env(safe-area-inset-top)] flex flex-col justify-between relative ${
        twistUnlocked ? 'pv-bg-twist' : 'pv-bg-grid'
      }`}
    >
      {floatingAwakenBanner}
      <ChristmasSnowOverlay twistUnlocked={twistUnlocked} />
      <div className="flex-1 relative z-10">
        {route.view === 'home' && (
          <HomePage
            twistUnlocked={twistUnlocked}
            justAwakened={justAwakened}
            onDismissAwakenBanner={() => setJustAwakened(false)}
            onNavigate={navigate}
            liveClock={cloudClockReady ? liveClock : null}
            liveStatus={liveStatus}
            serverTimeOffsetMs={serverTimeOffsetMs}
          />
        )}
        <RouteErrorBoundary
          resetKey={routeKey}
          twistUnlocked={twistUnlocked}
          onGoHome={() => navigate('#/')}
        >
          <Suspense fallback={<RouteLoadingFallback twistUnlocked={twistUnlocked} />}>
            {route.view === 'puzzles' && (
              <PuzzlesHubPage onNavigate={navigate} twistUnlocked={twistUnlocked} />
            )}
            {route.view === 'verify' && <VerifierPage twistUnlocked={twistUnlocked} />}
            {route.view === 'clues' && (
              <CluesPage
                twistUnlocked={twistUnlocked}
                liveClock={cloudClockReady ? liveClock : null}
                liveStatus={liveStatus}
                serverTimeOffsetMs={serverTimeOffsetMs}
                initialScriptCode={route.scriptCode}
              />
            )}
            {route.view === 'trade' && (
              <TradePage
                initialTradeCode={route.code}
                twistUnlocked={twistUnlocked}
                serverTimeOffsetMs={serverTimeOffsetMs}
                liveStatus={liveStatus}
              />
            )}
            {route.view === 'score' && (
              <ScoreCalcPage
                twistUnlocked={twistUnlocked}
                onNavigate={navigate}
                liveStatus={liveStatus}
                serverTimeOffsetMs={serverTimeOffsetMs}
              />
            )}
            {route.view === 'gm' && (
              <GmDashboardPage
                twistUnlocked={twistUnlocked}
                onUnlockTwist={unlockTwist}
                onRelockTwist={relockTwist}
                liveClock={liveClock}
                onChangeClock={handleClockChange}
                liveStatus={liveStatus}
                serverTimeOffsetMs={serverTimeOffsetMs}
                cloudTwistUpdatedAtMs={cloudTwistUpdatedAtMs}
                openScoresSignal={gmOpenScoresSignal}
                openCluesSignal={gmOpenCluesSignal}
                initialRedeemKey={route.redeemKey}
                initialRedeemToken={route.redeemToken}
                onClearInitialRedeem={() => navigate('#/gm')}
                onGmNavStateChange={handleGmNavStateChange}
              />
            )}
          </Suspense>
        </RouteErrorBoundary>
      </div>
      <NavBar
        activeView={route.view}
        onNavigate={navigate}
        twistUnlocked={twistUnlocked}
        hideScoreTab={route.view === 'gm'}
        hideCluesTab={route.view === 'gm'}
        hideTradeTab={route.view === 'gm'}
        customExtraTabs={
          route.view === 'gm' && gmNavState.unlocked
            ? [
                {
                  id: 'gm-clues',
                  label: '個人劇情',
                  icon: <ScrollText className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />,
                  active: gmNavState.cluesActive,
                  badge: gmNavState.cluesCount > 0 ? gmNavState.cluesCount : undefined,
                  onClick: () => {
                    audioFX.unlock();
                    audioFX.playTick();
                    setGmOpenCluesSignal((n) => n + 1);
                  },
                },
                {
                  id: 'gm-scores',
                  label: '玩家分數總覽',
                  icon: <Award className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />,
                  active: gmNavState.scoresActive,
                  badge: gmNavState.scoresCount > 0 ? gmNavState.scoresCount : undefined,
                  onClick: () => {
                    audioFX.unlock();
                    audioFX.playTick();
                    setGmOpenScoresSignal((n) => n + 1);
                  },
                },
              ]
            : undefined
        }
      />
    </div>
  );
};


