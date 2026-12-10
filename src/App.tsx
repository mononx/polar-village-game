import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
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

const RouteLoadingFallback: React.FC<{ fullscreen?: boolean }> = ({ fullscreen = false }) => (
  <div
    className={`${
      fullscreen ? 'min-h-[100dvh] pv-bg-grid' : 'min-h-[55dvh]'
    } flex flex-col items-center justify-center p-6 text-center`}
  >
    <div className="rounded-2xl pv-gold-card px-6 py-5 flex flex-col items-center gap-2.5 max-w-xs w-full">
      <div className="w-10 h-10 rounded-full border-2 border-gold-400/30 border-t-gold-300 animate-spin" />
      <div className="text-sm font-extrabold text-gold-200 tracking-wide">❄ 載入極地山村模組中…</div>
      <div className="text-[11px] text-[#9bb8ab]">請稍候片刻</div>
    </div>
  </div>
);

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

  // Fullscreen distraction-free 100dvh console when playing a web or physical puzzle
  if (route.view === 'puzzle') {
    return (
      <Suspense fallback={<RouteLoadingFallback fullscreen />}>
        <PuzzlePage slug={route.slug} onBackHome={() => navigate('#/puzzles')} />
      </Suspense>
    );
  }
  if (route.view === 'physical') {
    return (
      <Suspense fallback={<RouteLoadingFallback fullscreen />}>
        <PhysicalPuzzlePage slug={route.slug} onBackHome={() => navigate('#/puzzles')} />
      </Suspense>
    );
  }

  return (
    <div className={`min-h-[100dvh] flex flex-col justify-between relative ${twistUnlocked ? 'pv-bg-twist' : 'pv-bg-grid'}`}>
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
        <Suspense fallback={<RouteLoadingFallback />}>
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
      </div>
      <NavBar activeView={route.view} onNavigate={navigate} twistUnlocked={twistUnlocked} />
    </div>
  );
};


