import React, { Suspense, lazy, useMemo } from 'react';
import { Snowflake } from 'lucide-react';
import { getPuzzleMeta } from '../puzzles/registry';
import { isPostTwistPuzzle } from '../data/physicalPuzzles';
import { useSiteCopy } from '../context/SiteCopyContext';
import { resolveWebPuzzleMeta } from '../lib/siteCopy';
import { PuzzleShell } from '../components/PuzzleShell';
import type { KlotskiSavedState } from '../puzzles/tao-r1-1/KlotskiPuzzle';
import type { FrostPumpSavedState } from '../puzzles/tao-r1-2/FrostPumpPuzzle';
import type { TuringSavedState } from '../puzzles/yuan-r3-1/TuringPuzzle';
import type { TorusSavedState } from '../puzzles/yuan-r3-2/TorusDualPuzzle';
import type { SagradaSavedState } from '../puzzles/yuan-r3-3/SagradaPuzzle';
import type { SolitaireChessSavedState } from '../puzzles/yuan-r4-1/SolitaireChessPuzzle';
import type { XiangqiSavedState } from '../puzzles/yi-r1-1/XiangqiPuzzle';
import type { PeepholeSavedState } from '../puzzles/yi-r2-2/PeepholePuzzle';
import type { HearthLockSavedState } from '../puzzles/shi-r4-1/HearthLockPuzzle';

const PeepholePuzzle = lazy(() => import('../puzzles/yi-r2-2/PeepholePuzzle').then((m) => ({ default: m.PeepholePuzzle })));
const HearthLockPuzzle = lazy(() => import('../puzzles/shi-r4-1/HearthLockPuzzle').then((m) => ({ default: m.HearthLockPuzzle })));

const KlotskiPuzzle = lazy(() =>
  import('../puzzles/tao-r1-1/KlotskiPuzzle').then((m) => ({ default: m.KlotskiPuzzle })),
);
const FrostPumpPuzzle = lazy(() =>
  import('../puzzles/tao-r1-2/FrostPumpPuzzle').then((m) => ({ default: m.FrostPumpPuzzle })),
);
const TuringPuzzle = lazy(() =>
  import('../puzzles/yuan-r3-1/TuringPuzzle').then((m) => ({ default: m.TuringPuzzle })),
);
const TorusDualPuzzle = lazy(() =>
  import('../puzzles/yuan-r3-2/TorusDualPuzzle').then((m) => ({ default: m.TorusDualPuzzle })),
);
const SagradaPuzzle = lazy(() =>
  import('../puzzles/yuan-r3-3/SagradaPuzzle').then((m) => ({ default: m.SagradaPuzzle })),
);
const SolitaireChessPuzzle = lazy(() =>
  import('../puzzles/yuan-r4-1/SolitaireChessPuzzle').then((m) => ({
    default: m.SolitaireChessPuzzle,
  })),
);
const XiangqiPuzzle = lazy(() =>
  import('../puzzles/yi-r1-1/XiangqiPuzzle').then((m) => ({ default: m.XiangqiPuzzle })),
);

const PuzzleBodyFallback: React.FC = () => (
  <div role="status" aria-live="polite" className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2.5">
    <div
      aria-hidden="true"
      className="w-9 h-9 rounded-full border-2 border-gold-400/30 border-t-gold-300 animate-spin motion-reduce:animate-none"
    />
    <div className="text-xs font-bold text-gold-200">正在啟動謎題機關…</div>
  </div>
);

interface PuzzlePageProps {
  slug: string;
  onBackHome: () => void;
  onNavigate?: (hash: string) => void;
  twistUnlocked?: boolean;
  isGmMode?: boolean;
  serverTimeOffsetMs?: number;
}

export const PuzzlePage: React.FC<PuzzlePageProps> = ({
  slug,
  onBackHome,
  onNavigate,
  twistUnlocked = false,
  isGmMode = false,
  serverTimeOffsetMs = 0,
}) => {
  const { publicState, staffState } = useSiteCopy();
  const rawMeta = useMemo(() => getPuzzleMeta(slug), [slug]);
  const meta = useMemo(
    () => (rawMeta ? resolveWebPuzzleMeta(rawMeta, publicState, staffState) : undefined),
    [rawMeta, publicState, staffState],
  );
  const shellMeta = useMemo(
    () => (meta ? { ...meta, showContentDrawerInPlaying: true } : undefined),
    [meta],
  );
  if (!meta || !shellMeta) {
    return (
      <div className="min-h-[100dvh] pt-[env(safe-area-inset-top)] pv-bg-grid flex flex-col items-center justify-center p-5 text-center">
        <div className="w-full max-w-[380px] rounded-2xl pv-gold-card pv-hero-plaque p-6 space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl pv-well border border-gold-400/40 flex items-center justify-center text-gold-300">
            <Snowflake className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-xl font-extrabold text-gold-200 tracking-wide">
            找不到指定謎題
          </h1>
          <p className="text-xs leading-relaxed text-[#b4cdc2]">
            無法辨識謎題編號「<span className="font-mono text-gold-300">{slug}</span>」，請重新用手機相機掃描題紙 QR Code，或返回手動輸入正確編號。
          </p>
          <button
            type="button"
            onClick={onBackHome}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl pv-btn-brass font-extrabold text-sm"
          >
            返回掃碼／輸碼頁
          </button>
        </div>
      </div>
    );
  }

  if (!twistUnlocked && !isGmMode && isPostTwistPuzzle(meta.slug, publicState.puzzles)) {
    return (
      <div className="min-h-[100dvh] pt-[env(safe-area-inset-top)] pv-bg-grid flex flex-col items-center justify-center p-5 text-center">
        <div className="w-full max-w-[380px] rounded-2xl pv-gold-card pv-hero-plaque p-6 space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl pv-well border border-gold-400/40 flex items-center justify-center text-gold-300">
            <Snowflake className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-xl font-extrabold text-gold-200 tracking-wide">
            ⏳ 此題目尚未開放
          </h1>
          <p className="text-xs leading-relaxed text-[#b4cdc2]">
            此題目尚未開放，請核對目前回合的題紙編號！
          </p>
          <button
            type="button"
            onClick={onBackHome}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl pv-btn-brass font-extrabold text-sm"
          >
            返回掃碼／輸碼頁
          </button>
        </div>
      </div>
    );
  }

  switch (meta.slug) {
    case 'tao-r1-1':
      return (
        <PuzzleShell<KlotskiSavedState>
          meta={shellMeta}
          onBackHome={onBackHome}
          onNavigate={onNavigate}
          isGmMode={isGmMode}
          serverTimeOffsetMs={serverTimeOffsetMs}
        >
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <KlotskiPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'tao-r1-2':
      return (
        <PuzzleShell<FrostPumpSavedState>
          meta={shellMeta}
          onBackHome={onBackHome}
          onNavigate={onNavigate}
          isGmMode={isGmMode}
          serverTimeOffsetMs={serverTimeOffsetMs}
        >
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <FrostPumpPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'yuan-r3-1':
      return (
        <PuzzleShell<TuringSavedState>
          meta={shellMeta}
          onBackHome={onBackHome}
          onNavigate={onNavigate}
          isGmMode={isGmMode}
          serverTimeOffsetMs={serverTimeOffsetMs}
        >
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <TuringPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'yuan-r3-2':
      return (
        <PuzzleShell<TorusSavedState>
          meta={shellMeta}
          onBackHome={onBackHome}
          onNavigate={onNavigate}
          isGmMode={isGmMode}
          serverTimeOffsetMs={serverTimeOffsetMs}
        >
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <TorusDualPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'yuan-r3-3':
      return (
        <PuzzleShell<SagradaSavedState>
          meta={shellMeta}
          onBackHome={onBackHome}
          onNavigate={onNavigate}
          isGmMode={isGmMode}
          serverTimeOffsetMs={serverTimeOffsetMs}
        >
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <SagradaPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'yuan-r4-1':
      return (
        <PuzzleShell<SolitaireChessSavedState>
          meta={shellMeta}
          onBackHome={onBackHome}
          onNavigate={onNavigate}
          isGmMode={isGmMode}
          serverTimeOffsetMs={serverTimeOffsetMs}
        >
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <SolitaireChessPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'shi-r1-1':
      return (
        <PuzzleShell<XiangqiSavedState>
          meta={shellMeta}
          onBackHome={onBackHome}
          onNavigate={onNavigate}
          isGmMode={isGmMode}
          serverTimeOffsetMs={serverTimeOffsetMs}
        >
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <XiangqiPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'yi-r2-2':
      return (
        <PuzzleShell<PeepholeSavedState>
          meta={shellMeta}
          onBackHome={onBackHome}
          onNavigate={onNavigate}
          isGmMode={isGmMode}
          serverTimeOffsetMs={serverTimeOffsetMs}
        >
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <PeepholePuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'shi-r4-1':
      return (
        <PuzzleShell<HearthLockSavedState>
          meta={shellMeta}
          onBackHome={onBackHome}
          onNavigate={onNavigate}
          isGmMode={isGmMode}
          serverTimeOffsetMs={serverTimeOffsetMs}
        >
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <HearthLockPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    default:
      return null;
  }
};
