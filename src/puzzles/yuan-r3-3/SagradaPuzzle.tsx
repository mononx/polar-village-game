import React, { useEffect, useMemo, useState } from 'react';
import type { PuzzleRenderContext } from '../../components/PuzzleShell';
import {
  evaluateSagradaBoard,
  generateSagradaPuzzle,
  type DieColor,
  type SagradaDie,
} from './logic';
import { audioFX } from '../../lib/audio';

export interface SagradaSavedState {
  // Map of "r,c" -> tray die id
  placements: Record<string, string>;
}

const COLOR_STYLES: Record<DieColor, { bg: string; ring: string; hint: string; label: string }> = {
  red: {
    bg: 'bg-gradient-to-br from-[#a81c30] to-[#680e1c] border-rose-400 text-rose-50',
    ring: 'ring-rose-300',
    hint: 'border-rose-500/70 bg-rose-950/35 text-rose-300',
    label: '紅',
  },
  blue: {
    bg: 'bg-gradient-to-br from-[#1d5fa3] to-[#0d2e57] border-sky-400 text-sky-50',
    ring: 'ring-sky-300',
    hint: 'border-sky-400/70 bg-sky-950/35 text-sky-300',
    label: '藍',
  },
  gold: {
    bg: 'bg-gradient-to-br from-[#c68d1f] to-[#7c5308] border-amber-300 text-amber-50',
    ring: 'ring-amber-200',
    hint: 'border-amber-400/70 bg-amber-950/35 text-amber-300',
    label: '金',
  },
  emerald: {
    bg: 'bg-gradient-to-br from-[#18805a] to-[#0b4732] border-emerald-400 text-emerald-50',
    ring: 'ring-emerald-200',
    hint: 'border-emerald-400/70 bg-emerald-950/35 text-emerald-300',
    label: '綠',
  },
};

const PipFace: React.FC<{ value: number }> = ({ value }) => {
  const dots: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  return (
    <div className="w-7 h-7 grid grid-cols-3 grid-rows-3 gap-0.5 p-0.5">
      {Array.from({ length: 9 }).map((_, idx) => (
        <span
          key={idx}
          className={`rounded-full ${dots[value]?.includes(idx) ? 'bg-white shadow-sm' : 'bg-transparent'}`}
        />
      ))}
    </div>
  );
};

export const SagradaPuzzle: React.FC<{ ctx: PuzzleRenderContext<SagradaSavedState> }> = ({ ctx }) => {
  const seed = ctx.session.seedNum ?? 1001;
  const puzzle = useMemo(() => generateSagradaPuzzle(seed), [seed]);

  const [placements, setPlacements] = useState<Record<string, string>>(
    () => ctx.session.puzzleState?.placements ?? {},
  );
  const [selectedDieId, setSelectedDieId] = useState<string | null>(null);
  const [banner, setBanner] = useState('先點下方待放骰子，再點彩窗空格放置（相鄰不可同色或同點數）');

  useEffect(() => {
    if (ctx.resetSignal > 0) {
      setPlacements({});
      setSelectedDieId(null);
      setBanner('已收回所有已放骰子（倒數計時不會重置）');
    }
  }, [ctx.resetSignal]);

  const dieById = useMemo(() => new Map(puzzle.trayDice.map((d) => [d.id, d])), [puzzle]);
  const usedIds = useMemo(() => new Set(Object.values(placements)), [placements]);

  const placedGrid: (SagradaDie | null)[][] = useMemo(
    () =>
      Array.from({ length: 4 }, (_, r) =>
        Array.from({ length: 4 }, (_, c) => {
          const locked = puzzle.constraints[r][c].lockedDie;
          if (locked) return locked;
          const id = placements[`${r},${c}`];
          return id ? dieById.get(id) ?? null : null;
        }),
      ),
    [puzzle, placements, dieById],
  );

  const ev = useMemo(() => evaluateSagradaBoard(puzzle, placedGrid), [puzzle, placedGrid]);

  const handleCellClick = (r: number, c: number) => {
    if (puzzle.constraints[r][c].lockedDie) {
      ctx.addTrauma(0.14);
      return;
    }
    const key = `${r},${c}`;
    const existingId = placements[key];

    if (selectedDieId) {
      const next = { ...placements };
      // If selectedDieId was placed elsewhere, remove from old slot
      for (const [k, v] of Object.entries(next)) {
        if (v === selectedDieId) delete next[k];
      }
      next[key] = selectedDieId;
      setPlacements(next);
      setSelectedDieId(null);
      audioFX.playTick();
      navigator.vibrate?.(12);
      ctx.updatePuzzleState({ placements: next });
      return;
    }

    if (existingId) {
      const next = { ...placements };
      delete next[key];
      setPlacements(next);
      audioFX.playTick();
      ctx.updatePuzzleState({ placements: next });
      setBanner('已將該格骰子收回托盤');
    }
  };

  const handleVerify = () => {
    if (ev.solved) {
      ctx.markSolved(`彩繪窗 ${puzzle.boardId} 完美共鳴`);
    } else {
      audioFX.playError();
      ctx.addTrauma(0.65);
      navigator.vibrate?.([30, 40, 30]);
      const conflictCount = ev.conflicts.flat().filter(Boolean).length;
      if (ev.filledCount < 16) {
        setBanner(`尚餘 ${16 - ev.filledCount} 個空格未放入骰子！`);
      } else if (conflictCount > 0) {
        setBanner(`有 ${conflictCount} 格違反「相鄰不同色／不同點數」或顏色框限制（紅框標示）！`);
      } else {
        setBanner('所有骰子無衝突，但尚有行列點數總和未吻合目標值！');
      }
    }
  };

  return (
    <div className="flex-1 flex flex-col justify-between px-3 py-2.5 gap-2 min-h-0">
      {/* 4x4 Window + Row/Col Target Sums */}
      <div className="flex-1 flex items-center justify-center min-h-0">
        <div className="w-full max-w-[364px] rounded-2xl pv-well border-2 border-gold-400/45 p-2.5 shadow-[inset_0_4px_18px_rgba(0,0,0,0.75),0_12px_28px_rgba(0,0,0,0.45)]">
          <div className="grid grid-cols-[1fr_1fr_1fr_1fr_44px] gap-1.5 items-center">
            {placedGrid.map((row, r) => (
              <React.Fragment key={r}>
                {row.map((die, c) => {
                  const cons = puzzle.constraints[r][c];
                  const isLocked = !!cons.lockedDie;
                  const isConflict = ev.conflicts[r][c];
                  return (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      onClick={() => handleCellClick(r, c)}
                      className={`relative aspect-square rounded-xl border-2 flex items-center justify-center transition-all shadow-sm ${
                        isConflict
                          ? 'ring-2 ring-rose-500 border-rose-400'
                          : ''
                      } ${
                        die
                          ? COLOR_STYLES[die.color].bg
                          : cons.requiredColor
                          ? COLOR_STYLES[cons.requiredColor].hint
                          : 'bg-pine-950/90 border-pine-700/90 hover:border-gold-400/60'
                      }`}
                    >
                      {die ? (
                        <>
                          <PipFace value={die.value} />
                          {isLocked && (
                            <span className="absolute top-0.5 right-1 text-[10px] opacity-85">🔒</span>
                          )}
                        </>
                      ) : cons.requiredColor ? (
                        <span className="text-xs font-extrabold">{COLOR_STYLES[cons.requiredColor].label}</span>
                      ) : (
                        <span className="text-pine-700 text-xs">+</span>
                      )}
                    </button>
                  );
                })}
                {/* Row sum target */}
                <div
                  className={`h-full rounded-lg border flex flex-col items-center justify-center font-mono tabular-nums text-xs font-extrabold ${
                    ev.rowMatch[r]
                      ? 'bg-emerald-950/80 border-emerald-400 text-emerald-200'
                      : 'bg-pine-900/90 border-gold-500/30 text-gold-200'
                  }`}
                >
                  <span className="text-[10px] opacity-75">{ev.rowCurrent[r]}/</span>
                  <span>{puzzle.rowSums[r]}</span>
                </div>
              </React.Fragment>
            ))}
            {/* Column sum targets */}
            {puzzle.colSums.map((sum, c) => (
              <div
                key={`col-${c}`}
                className={`py-1 rounded-lg border flex items-center justify-center font-mono tabular-nums text-xs font-extrabold ${
                  ev.colMatch[c]
                    ? 'bg-emerald-950/80 border-emerald-400 text-emerald-200'
                    : 'bg-pine-900/90 border-gold-500/30 text-gold-200'
                }`}
              >
                <span className="opacity-70 mr-0.5">{ev.colCurrent[c]}/</span>
                {sum}
              </div>
            ))}
            <div className="text-center text-[10px] font-extrabold text-gold-300">總和</div>
          </div>
        </div>
      </div>

      {/* 10-Dice Tray */}
      <div className="rounded-2xl pv-gold-card p-2.5 space-y-2">
        <div className="flex items-center justify-between text-xs px-0.5">
          <span className="font-extrabold text-gold-200">待放願力骰池（點選後放上窗格）</span>
          <span className="font-mono tabular-nums font-bold text-[#b4cec2]">已放 {ev.filledCount}/16</span>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {puzzle.trayDice.map((d) => {
            const isUsed = usedIds.has(d.id);
            const isSel = selectedDieId === d.id;
            return (
              <button
                key={d.id}
                type="button"
                disabled={isUsed}
                onClick={() => {
                  setSelectedDieId(isSel ? null : d.id);
                  audioFX.playTick();
                }}
                className={`h-11 rounded-xl border-2 flex items-center justify-center transition-all ${
                  isUsed
                    ? 'opacity-20 pv-well border-pine-800'
                    : `${COLOR_STYLES[d.color].bg} ${isSel ? `ring-2 ${COLOR_STYLES[d.color].ring} scale-105` : 'active:scale-95'}`
                }`}
              >
                <PipFace value={d.value} />
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5 pb-1">
        <div className="min-h-[18px] text-center text-xs font-medium text-[#bfd6cb]">{banner}</div>
        <button
          type="button"
          onClick={handleVerify}
          className="w-full h-13 min-h-[50px] rounded-2xl pv-btn-brass font-extrabold text-sm tracking-wide"
        >
          ✦ 檢驗彩繪窗共鳴
        </button>
      </div>
    </div>
  );
};
