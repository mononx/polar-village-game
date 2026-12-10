import React, { useEffect, useMemo, useState } from 'react';
import type { PuzzleRenderContext } from '../../components/PuzzleShell';
import {
  CHESS_COLS,
  CHESS_ROWS,
  CHESS_SIZE,
  PIECE_GLYPH,
  PIECE_NAME,
  STAR_C,
  STAR_R,
  applyCapture,
  coordName,
  generateSolitaireChess,
  getLegalCaptures,
  isSolitaireChessSolved,
  type ChessPiece,
} from './logic';
import { audioFX } from '../../lib/audio';

export interface SolitaireChessSavedState {
  stack: ChessPiece[][];
}

export const SolitaireChessPuzzle: React.FC<{ ctx: PuzzleRenderContext<SolitaireChessSavedState> }> = ({ ctx }) => {
  const seed = ctx.session.seedNum ?? 1001;
  const puzzle = useMemo(() => generateSolitaireChess(seed), [seed]);

  const [stack, setStack] = useState<ChessPiece[][]>(() =>
    ctx.session.puzzleState?.stack?.length
      ? ctx.session.puzzleState.stack
      : [puzzle.initialPieces.map((p) => ({ ...p }))],
  );
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [banner, setBanner] = useState('點選任意西洋棋子，連續吃子直至最後 1 隻棋落於中央星格 c3');

  useEffect(() => {
    if (ctx.resetSignal > 0) {
      setStack([puzzle.initialPieces.map((p) => ({ ...p }))]);
      setSelectedIdx(null);
      setBanner('已重置棋局（倒數計時不會重置）');
    }
  }, [ctx.resetSignal, puzzle]);

  const pieces = stack[stack.length - 1];
  const legalTargets = useMemo(
    () => (selectedIdx !== null ? new Set(getLegalCaptures(pieces, selectedIdx)) : new Set<number>()),
    [pieces, selectedIdx],
  );

  const pieceAt = (r: number, c: number) => pieces.findIndex((p) => p.r === r && p.c === c);

  const handleCellTap = (r: number, c: number) => {
    const idx = pieceAt(r, c);
    if (idx === -1) {
      setSelectedIdx(null);
      return;
    }

    if (selectedIdx !== null && legalTargets.has(idx)) {
      const next = applyCapture(pieces, selectedIdx, idx);
      if (next) {
        const nextStack = [...stack, next];
        setStack(nextStack);
        setSelectedIdx(null);
        audioFX.playChessCapture();
        navigator.vibrate?.(14);
        ctx.updatePuzzleState({ stack: nextStack });

        if (isSolitaireChessSolved(next)) {
          ctx.markSolved(`冰盤孤騎 ${puzzle.boardId}｜6 步完美清盤落定 c3`);
        } else if (next.length === 1) {
          ctx.addTrauma(0.45);
          audioFX.playError();
          setBanner(`最後生還棋子停於 ${coordName(next[0].r, next[0].c)}，未落於中央星格 c3！請按「撤銷上步」重試。`);
        } else {
          // Check if any move remains
          const anyMove = next.some((_, i) => getLegalCaptures(next, i).length > 0);
          if (!anyMove) {
            ctx.addTrauma(0.35);
            setBanner('棋盤已無合法吃子步！請按「撤銷上步」或「重置棋局」。');
          } else {
            setBanner(`已吃子！盤面尚餘 ${next.length} 隻棋`);
          }
        }
      }
      return;
    }

    // Select mover
    const targets = getLegalCaptures(pieces, idx);
    setSelectedIdx(idx);
    audioFX.playTick();
    if (targets.length === 0) {
      setBanner(`${PIECE_NAME[pieces[idx].type]}（${coordName(r, c)}）目前無可吃之棋`);
    } else {
      setBanner(`已選 ${PIECE_NAME[pieces[idx].type]}（${coordName(r, c)}）：點擊紅框目標格吃子`);
    }
  };

  const handleUndo = () => {
    if (stack.length <= 1) return;
    const nextStack = stack.slice(0, -1);
    setStack(nextStack);
    setSelectedIdx(null);
    audioFX.playTick();
    ctx.updatePuzzleState({ stack: nextStack });
    setBanner('已撤銷上一步');
  };

  return (
    <div className="flex-1 flex flex-col justify-between px-3.5 py-2.5 gap-2.5 min-h-0">
      <div className="flex items-center justify-between px-3.5 py-2 rounded-xl pv-gold-card text-xs">
        <span className="text-[#c5dcd2] font-medium">
          剩餘棋子：<strong className="font-mono tabular-nums text-gold-200 text-sm">{pieces.length} / 7</strong>
        </span>
        <button
          type="button"
          disabled={stack.length <= 1}
          onClick={handleUndo}
          className="min-h-[40px] px-3 py-1.5 rounded-lg pv-btn-ghost text-xs font-extrabold disabled:opacity-35"
        >
          ↶ 撤銷上步
        </button>
      </div>

      {/* 5x5 Polar Chessboard */}
      <div className="flex-1 flex items-center justify-center min-h-0">
        <div className="w-full max-w-[358px] rounded-2xl pv-well border-2 border-gold-400/50 p-2 shadow-[inset_0_4px_18px_rgba(0,0,0,0.75),0_12px_28px_rgba(0,0,0,0.45)]">
          <div className="grid grid-cols-[16px_1fr] gap-1 items-stretch">
            <div className="grid grid-rows-5 items-center text-center font-mono text-xs font-bold text-gold-300">
              {CHESS_ROWS.map((r) => <span key={r}>{r}</span>)}
            </div>
            <div className="aspect-square grid grid-cols-5 grid-rows-5 rounded-xl overflow-hidden border border-gold-400/45">
              {Array.from({ length: CHESS_SIZE * CHESS_SIZE }).map((_, idx) => {
                const r = (idx / 5) | 0;
                const c = idx % 5;
                const isDark = (r + c) % 2 === 1;
                const isStar = r === STAR_R && c === STAR_C;
                const pIdx = pieceAt(r, c);
                const piece = pIdx >= 0 ? pieces[pIdx] : null;
                const isSelected = pIdx >= 0 && selectedIdx === pIdx;
                const isTarget = pIdx >= 0 && legalTargets.has(pIdx);

                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    onClick={() => handleCellTap(r, c)}
                    className={`relative flex flex-col items-center justify-center transition-all ${
                      isStar
                        ? 'bg-gradient-to-br from-gold-500/45 to-amber-900/50'
                        : isDark
                        ? 'bg-[#102b22]'
                        : 'bg-[#1c4739]'
                    } ${
                      isSelected
                        ? 'ring-2 ring-inset ring-gold-300 bg-gold-500/30'
                        : isTarget
                        ? 'ring-2 ring-inset ring-rose-400 bg-rose-700/45'
                        : ''
                    }`}
                  >
                    {isStar && !piece && (
                      <span className="text-gold-300/75 text-lg font-bold">✦</span>
                    )}
                    {isStar && (
                      <span className="absolute top-0.5 left-1 text-[9px] font-mono font-bold text-gold-300">c3</span>
                    )}
                    {piece && (
                      <div className="flex flex-col items-center leading-none">
                        <span className="text-3xl drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] text-[#fff8e7]">
                          {PIECE_GLYPH[piece.type]}
                        </span>
                        <span className="text-[10px] font-bold text-gold-200 mt-0.5">{PIECE_NAME[piece.type]}</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-[16px_1fr] gap-1 mt-1">
            <span />
            <div className="grid grid-cols-5 text-center font-mono text-xs font-bold text-gold-300">
              {CHESS_COLS.map((c) => <span key={c}>{c}</span>)}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl pv-well px-3.5 py-2 text-center text-xs font-medium text-[#d2e4dc]">
        {banner}
      </div>
    </div>
  );
};
