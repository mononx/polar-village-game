import React, { useEffect, useState } from 'react';
import { NavBar, type AppRoute } from './components/NavBar';
import { ChristmasSnowOverlay } from './components/ChristmasAtmosphere';
import { HomePage } from './pages/HomePage';
import { PuzzlesHubPage } from './pages/PuzzlesHubPage';
import { PuzzlePage } from './pages/PuzzlePage';
import { VerifierPage } from './pages/VerifierPage';
import { ScoreCalcPage } from './pages/ScoreCalcPage';
import { GmDashboardPage } from './pages/GmDashboardPage';

const TWIST_STORAGE_KEY = 'polar_village_twist_unlocked';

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
  return { view: 'home' };
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(() => parseHash(window.location.hash));
  const [twistUnlocked, setTwistUnlocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem(TWIST_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onHash = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = (hash: string) => {
    window.location.hash = hash;
    setRoute(parseHash(hash));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const unlockTwist = () => {
    setTwistUnlocked(true);
    try {
      localStorage.setItem(TWIST_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
  };

  const relockTwist = () => {
    setTwistUnlocked(false);
    try {
      localStorage.removeItem(TWIST_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  // Fullscreen distraction-free 100dvh console when playing a puzzle
  if (route.view === 'puzzle') {
    return <PuzzlePage slug={route.slug} onBackHome={() => navigate('#/puzzles')} />;
  }

  return (
    <div className={`min-h-[100dvh] flex flex-col justify-between relative ${twistUnlocked ? 'pv-bg-twist' : 'pv-bg-grid'}`}>
      <ChristmasSnowOverlay twistUnlocked={twistUnlocked} />
      <div className="flex-1 relative z-10">
        {route.view === 'home' && (
          <HomePage
            twistUnlocked={twistUnlocked}
            onUnlockTwist={unlockTwist}
            onRelockTwist={relockTwist}
            onNavigate={navigate}
          />
        )}
        {route.view === 'puzzles' && <PuzzlesHubPage onNavigate={navigate} />}
        {route.view === 'verify' && <VerifierPage />}
        {route.view === 'score' && <ScoreCalcPage />}
        {route.view === 'gm' && <GmDashboardPage />}
      </div>
      <NavBar activeView={route.view} onNavigate={navigate} twistUnlocked={twistUnlocked} />
    </div>
  );
};

