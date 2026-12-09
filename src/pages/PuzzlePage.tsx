import React from 'react';
import { getPuzzleMeta } from '../puzzles/registry';
import { PuzzleShell } from '../components/PuzzleShell';
import { KlotskiPuzzle, type KlotskiSavedState } from '../puzzles/tao-r1-1/KlotskiPuzzle';
import { FrostPumpPuzzle, type FrostPumpSavedState } from '../puzzles/tao-r1-2/FrostPumpPuzzle';
import { TuringPuzzle, type TuringSavedState } from '../puzzles/yuan-r3-1/TuringPuzzle';
import { TorusDualPuzzle, type TorusSavedState } from '../puzzles/yuan-r3-2/TorusDualPuzzle';
import { SagradaPuzzle, type SagradaSavedState } from '../puzzles/yuan-r3-3/SagradaPuzzle';
import { SolitaireChessPuzzle, type SolitaireChessSavedState } from '../puzzles/yuan-r4-1/SolitaireChessPuzzle';
import { XiangqiPuzzle, type XiangqiSavedState } from '../puzzles/yi-r1-1/XiangqiPuzzle';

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
          {(ctx) => <KlotskiPuzzle ctx={ctx} />}
        </PuzzleShell>
      );
    case 'tao-r1-2':
      return (
        <PuzzleShell<FrostPumpSavedState> meta={meta} onBackHome={onBackHome}>
          {(ctx) => <FrostPumpPuzzle ctx={ctx} />}
        </PuzzleShell>
      );
    case 'yuan-r3-1':
      return (
        <PuzzleShell<TuringSavedState> meta={meta} onBackHome={onBackHome}>
          {(ctx) => <TuringPuzzle ctx={ctx} />}
        </PuzzleShell>
      );
    case 'yuan-r3-2':
      return (
        <PuzzleShell<TorusSavedState> meta={meta} onBackHome={onBackHome}>
          {(ctx) => <TorusDualPuzzle ctx={ctx} />}
        </PuzzleShell>
      );
    case 'yuan-r3-3':
      return (
        <PuzzleShell<SagradaSavedState> meta={meta} onBackHome={onBackHome}>
          {(ctx) => <SagradaPuzzle ctx={ctx} />}
        </PuzzleShell>
      );
    case 'yuan-r4-1':
      return (
        <PuzzleShell<SolitaireChessSavedState> meta={meta} onBackHome={onBackHome}>
          {(ctx) => <SolitaireChessPuzzle ctx={ctx} />}
        </PuzzleShell>
      );
    case 'yi-r1-1':
      return (
        <PuzzleShell<XiangqiSavedState> meta={meta} onBackHome={onBackHome}>
          {(ctx) => <XiangqiPuzzle ctx={ctx} />}
        </PuzzleShell>
      );
    default:
      return null;
  }
};
