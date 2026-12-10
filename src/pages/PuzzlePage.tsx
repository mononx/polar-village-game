import React, { Suspense, lazy } from 'react';
import { getPuzzleMeta } from '../puzzles/registry';
import { PuzzleShell } from '../components/PuzzleShell';
import type { KlotskiSavedState } from '../puzzles/tao-r1-1/KlotskiPuzzle';
import type { FrostPumpSavedState } from '../puzzles/tao-r1-2/FrostPumpPuzzle';
import type { TuringSavedState } from '../puzzles/yuan-r3-1/TuringPuzzle';
import type { TorusSavedState } from '../puzzles/yuan-r3-2/TorusDualPuzzle';
import type { SagradaSavedState } from '../puzzles/yuan-r3-3/SagradaPuzzle';
import type { SolitaireChessSavedState } from '../puzzles/yuan-r4-1/SolitaireChessPuzzle';
import type { XiangqiSavedState } from '../puzzles/yi-r1-1/XiangqiPuzzle';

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
  <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2.5">
    <div className="w-9 h-9 rounded-full border-2 border-gold-400/30 border-t-gold-300 animate-spin" />
    <div className="text-xs font-bold text-gold-200">正在啟動謎題機關…</div>
  </div>
);

interface PuzzlePageProps {
  slug: string;
  onBackHome: () => void;
}

export const PuzzlePage: React.FC<PuzzlePageProps> = ({ slug, onBackHome }) => {
  const meta = getPuzzleMeta(slug);
  if (!meta) {
    return (
      <div className="min-h-[100dvh] pv-bg-grid flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h1 className="text-xl font-bold text-gold-300">找不到指定謎題（{slug}）</h1>
        <button
          type="button"
          onClick={onBackHome}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gold-400 text-pine-950 font-bold text-sm active:scale-95"
        >
          返回掃碼／輸碼頁
        </button>
      </div>
    );
  }

  switch (meta.slug) {
    case 'tao-r1-1':
      return (
        <PuzzleShell<KlotskiSavedState> meta={meta} onBackHome={onBackHome}>
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <KlotskiPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'tao-r1-2':
      return (
        <PuzzleShell<FrostPumpSavedState> meta={meta} onBackHome={onBackHome}>
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <FrostPumpPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'yuan-r3-1':
      return (
        <PuzzleShell<TuringSavedState> meta={meta} onBackHome={onBackHome}>
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <TuringPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'yuan-r3-2':
      return (
        <PuzzleShell<TorusSavedState> meta={meta} onBackHome={onBackHome}>
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <TorusDualPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'yuan-r3-3':
      return (
        <PuzzleShell<SagradaSavedState> meta={meta} onBackHome={onBackHome}>
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <SagradaPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'yuan-r4-1':
      return (
        <PuzzleShell<SolitaireChessSavedState> meta={meta} onBackHome={onBackHome}>
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <SolitaireChessPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    case 'yi-r1-1':
      return (
        <PuzzleShell<XiangqiSavedState> meta={meta} onBackHome={onBackHome}>
          {(ctx) => (
            <Suspense fallback={<PuzzleBodyFallback />}>
              <XiangqiPuzzle ctx={ctx} />
            </Suspense>
          )}
        </PuzzleShell>
      );
    default:
      return null;
  }
};
