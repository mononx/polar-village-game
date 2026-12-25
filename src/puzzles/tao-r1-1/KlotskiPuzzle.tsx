import React, { useEffect, useRef, useState } from 'react';
import type { PuzzleRenderContext } from '../../components/PuzzleShell';
import {
  BOARD_H,
  BOARD_W,
  cloneKlotskiBlocks,
  getDragBounds,
  isKlotskiSolved,
  moveBlock,
  type KlotskiBlock,
} from './logic';
import { audioFX } from '../../lib/audio';

export interface KlotskiSavedState {
  blocks: KlotskiBlock[];
  moves: number;
}

interface ActiveDrag {
  idx: number;
  pointerId: number;
  startX: number;
  startY: number;
  axis: 'x' | 'y' | null;
  bounds: { minDx: number; maxDx: number; minDy: number; maxDy: number };
  dxPx: number;
  dyPx: number;
}

export const KlotskiPuzzle: React.FC<{ ctx: PuzzleRenderContext<KlotskiSavedState> }> = ({ ctx }) => {
  const [blocks, setBlocks] = useState<KlotskiBlock[]>(() =>
    ctx.session.puzzleState?.blocks ? cloneKlotskiBlocks(ctx.session.puzzleState.blocks) : cloneKlotskiBlocks(),
  );
  const [moves, setMoves] = useState<number>(() => ctx.session.puzzleState?.moves ?? 0);
  const [drag, setDrag] = useState<ActiveDrag | null>(null);
  const [exiting, setExiting] = useState(false);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const solveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (solveTimerRef.current != null) window.clearTimeout(solveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (ctx.resetSignal > 0) {
      if (solveTimerRef.current != null) {
        window.clearTimeout(solveTimerRef.current);
        solveTimerRef.current = null;
      }
      const fresh = cloneKlotskiBlocks();
      setBlocks(fresh);
      setMoves(0);
      setDrag(null);
      setExiting(false);
    }
  }, [ctx.resetSignal]);

  const getCellPx = () => {
    const rect = boardRef.current?.getBoundingClientRect();
    return rect ? rect.width / BOARD_W : 76;
  };

  const handlePointerDown = (idx: number, e: React.PointerEvent<HTMLDivElement>) => {
    if (exiting || drag) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const bounds = getDragBounds(blocks, idx);
    setDrag({
      idx,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      axis: null,
      bounds,
      dxPx: 0,
      dyPx: 0,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const cellPx = getCellPx();
    const rawDx = e.clientX - drag.startX;
    const rawDy = e.clientY - drag.startY;

    let axis = drag.axis;
    const canX = drag.bounds.minDx < 0 || drag.bounds.maxDx > 0;
    const canY = drag.bounds.minDy < 0 || drag.bounds.maxDy > 0;

    if (!axis && (Math.abs(rawDx) > 6 || Math.abs(rawDy) > 6)) {
      if (canX && !canY) axis = 'x';
      else if (canY && !canX) axis = 'y';
      else if (canX && canY) axis = Math.abs(rawDx) >= Math.abs(rawDy) ? 'x' : 'y';
    }

    let dxPx = 0;
    let dyPx = 0;
    if (axis === 'x') {
      dxPx = Math.max(drag.bounds.minDx * cellPx, Math.min(drag.bounds.maxDx * cellPx, rawDx));
    } else if (axis === 'y') {
      dyPx = Math.max(drag.bounds.minDy * cellPx, Math.min(drag.bounds.maxDy * cellPx, rawDy));
    }
    setDrag({ ...drag, axis, dxPx, dyPx });
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const cellPx = getCellPx();
    const b = blocks[drag.idx];

    const roundToward = (px: number) => {
      const cells = px / cellPx;
      if (Math.abs(cells) < 0.28) return 0;
      return cells > 0 ? Math.max(1, Math.round(cells)) : Math.min(-1, Math.round(cells));
    };

    const stepX = drag.axis === 'x' ? Math.max(drag.bounds.minDx, Math.min(drag.bounds.maxDx, roundToward(drag.dxPx))) : 0;
    const stepY = drag.axis === 'y' ? Math.max(drag.bounds.minDy, Math.min(drag.bounds.maxDy, roundToward(drag.dyPx))) : 0;
    setDrag(null);

    if (stepX !== 0 || stepY !== 0) {
      const next = moveBlock(blocks, drag.idx, b.x + stepX, b.y + stepY);
      if (next) {
        const nextMoves = moves + 1;
        setBlocks(next);
        setMoves(nextMoves);
        audioFX.playWoodSlide();
        navigator.vibrate?.(12);
        ctx.updatePuzzleState({ blocks: next, moves: nextMoves }, `步數 ${nextMoves}`);

        if (isKlotskiSolved(next)) {
          setExiting(true);
          if (solveTimerRef.current != null) window.clearTimeout(solveTimerRef.current);
          solveTimerRef.current = window.setTimeout(() => {
            solveTimerRef.current = null;
            ctx.markSolved(`移動 ${nextMoves} 步推出雪橇艙體`);
          }, 340);
        }
      }
    }
  };

  return (
    <div className="flex-1 flex flex-col justify-between px-3.5 py-3 gap-2.5 min-h-0">
      {/* Telemetry Strip */}
      <div className="flex items-center justify-between px-3.5 py-2 rounded-xl pv-gold-card text-xs">
        <span className="text-[#c5dcd2] font-medium">目標：將「雪橇艙體」滑至底部出口</span>
        <span className="font-mono tabular-nums font-extrabold text-gold-200">步數 {moves}</span>
      </div>

      {/* 4x5 Klotski Warehouse Board */}
      <div className="flex-1 flex flex-col items-center justify-center min-h-0">
        <div
          ref={boardRef}
          className="relative w-full max-w-[332px] aspect-[4/5] rounded-2xl bg-[#050e0b] border-2 border-gold-400/50 shadow-[inset_0_6px_24px_rgba(0,0,0,0.85),0_12px_28px_rgba(0,0,0,0.45)] overflow-hidden"
          style={{ touchAction: 'none' }}
        >
          {/* Subtle floor planks grid */}
          <div className="absolute inset-0 grid grid-cols-4 grid-rows-5 pointer-events-none">
            {Array.from({ length: BOARD_W * BOARD_H }).map((_, i) => (
              <div key={i} className="border border-gold-500/[0.08]" />
            ))}
          </div>

          {/* Blocks */}
          {blocks.map((b, idx) => {
            const isDragging = drag?.idx === idx;
            const translateX = isDragging ? drag.dxPx : 0;
            const translateY = isDragging ? drag.dyPx : exiting && b.isMain ? 70 : 0;

            return (
              <div
                key={b.id}
                onPointerDown={(e) => handlePointerDown(idx, e)}
                onPointerMove={handlePointerMove}
                onPointerUp={finishDrag}
                onPointerCancel={finishDrag}
                style={{
                  left: `${(b.x / BOARD_W) * 100}%`,
                  top: `${(b.y / BOARD_H) * 100}%`,
                  width: `${(b.w / BOARD_W) * 100}%`,
                  height: `${(b.h / BOARD_H) * 100}%`,
                  transform: `translate3d(${translateX}px, ${translateY}px, 0)`,
                  transition: isDragging
                    ? 'none'
                    : 'left 120ms ease-out, top 120ms ease-out, transform 240ms ease-in',
                  touchAction: 'none',
                }}
                className={`absolute p-1 select-none cursor-grab active:cursor-grabbing ${isDragging ? 'z-20' : 'z-10'}`}
              >
                <div
                  className={`w-full h-full rounded-xl flex flex-col items-center justify-center text-center border-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_10px_rgba(0,0,0,0.45)] ${
                    b.isMain
                      ? 'bg-gradient-to-br from-[#a32539] via-[#7c1425] to-[#4f0915] border-gold-300 text-gold-200'
                      : b.w === 2
                      ? 'bg-gradient-to-r from-[#5e4123] to-[#3f2a15] border-[#c49759] text-[#f6e4c1]'
                      : b.h === 2
                      ? 'bg-gradient-to-b from-[#2b483e] to-[#172c25] border-[#6e9b8b] text-[#daf0e7]'
                      : 'bg-gradient-to-br from-[#344d63] to-[#1d2e3e] border-[#7391ad] text-[#dce9f5]'
                  }`}
                >
                  {b.isMain && <span className="text-lg leading-none mb-0.5">🛷</span>}
                  <span className={`font-extrabold leading-tight px-1 ${b.isMain ? 'font-serif text-sm tracking-wide' : 'text-[11px]'}`}>
                    {b.label}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Engraved Brass Bottom Exit Slot (aligned with cols 1-2 = center 50%) */}
        <div className="w-full max-w-[332px] flex justify-center -mt-1 relative z-20 pointer-events-none">
          <div className="w-1/2 py-1 rounded-b-xl bg-gradient-to-b from-gold-400/30 to-gold-500/15 border-x-2 border-b-2 border-gold-400/80 text-center text-[11px] font-extrabold tracking-[0.2em] text-gold-200">
            ▼ 倉庫出口 ▼
          </div>
        </div>
      </div>

      <p className="text-center text-xs text-[#92b1a3]">
        手指直接拖曳任意木箱滑動；「重置盤面」不重設倒數
      </p>
    </div>
  );
};
