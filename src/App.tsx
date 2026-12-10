import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Home, RotateCw } from 'lucide-react';
import { NavBar, type AppRoute } from './components/NavBar';
import { ChristmasSnowOverlay } from './components/ChristmasAtmosphere';
import { HomePage } from './pages/HomePage';
import { verifyTwistCode } from './lib/prng';
import { audioFX } from './lib/audio';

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
  const clean = rawHash.replace(/^#\/?/, '').split('?')[0].replace(/\/+$/, '');
  if (!clean || clean === '') return { view: 'home' };
  if (clean === 'puzzles') return { view: 'puzzles' };
  if (clean === 'verify') return { view: 'verify' };
  if (clean === 'score') return { view: 'score' };
  if (clean === 'gm' || clean === 'staff') return { view: 'gm' };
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
    } catch {
      // ignore
    }
  }, []);

  const handleLocationSync = useCallback(() => {
    const token = extractAwakenToken(window.location.hash, window.location.search);
    if (token && verifyTwistCode(token)) {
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

  const navigate = (hash: string) => {
    window.location.hash = hash;
    setRoute(parseHash(hash));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const routeKey =
    route.view === 'puzzle' || route.view === 'physical'
      ? `${route.view}:${route.slug}`
      : route.view;

  // Fullscreen distraction-free 100dvh console when playing a web or physical puzzle
  if (route.view === 'puzzle') {
    return (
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
    );
  }
  if (route.view === 'physical') {
    return (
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
    );
  }

  return (
    <div
      className={`min-h-[100dvh] pt-[env(safe-area-inset-top)] flex flex-col justify-between relative ${
        twistUnlocked ? 'pv-bg-twist' : 'pv-bg-grid'
      }`}
    >
      <ChristmasSnowOverlay twistUnlocked={twistUnlocked} />
      <div className="flex-1 relative z-10">
        {route.view === 'home' && (
          <HomePage
            twistUnlocked={twistUnlocked}
            justAwakened={justAwakened}
            onDismissAwakenBanner={() => setJustAwakened(false)}
            onNavigate={navigate}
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
            {route.view === 'score' && (
              <ScoreCalcPage twistUnlocked={twistUnlocked} onNavigate={navigate} />
            )}
            {route.view === 'gm' && (
              <GmDashboardPage
                twistUnlocked={twistUnlocked}
                onUnlockTwist={unlockTwist}
                onRelockTwist={relockTwist}
              />
            )}
          </Suspense>
        </RouteErrorBoundary>
      </div>
      <NavBar activeView={route.view} onNavigate={navigate} twistUnlocked={twistUnlocked} />
    </div>
  );
};


