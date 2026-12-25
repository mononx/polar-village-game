import React, { useEffect, useRef, useState } from 'react';
import type { PuzzleRenderContext } from '../../components/PuzzleShell';
import {
  XIANGQI_COLS,
  XIANGQI_ROWS,
  applyXiangqiStep,
  cloneXiangqiPieces,
  type XiangqiPiece,
} from './logic';
import { audioFX } from '../../lib/audio';

export interface XiangqiSavedState {
  pieces: XiangqiPiece[];
  stepIndex: number;
  log: string[];
}

export const XiangqiPuzzle: React.FC<{ ctx: PuzzleRenderContext<XiangqiSavedState> }> = ({ ctx }) => {
  const [pieces, setPieces] = useState<XiangqiPiece[]>(() =>
    ctx.session.puzzleState?.pieces ?? cloneXiangqiPieces(),
  );
  const [stepIndex, setStepIndex] = useState<number>(() => ctx.session.puzzleState?.stepIndex ?? 0);
  const [log, setLog] = useState<string[]>(() => ctx.session.puzzleState?.log ?? []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [banner, setBanner] = useState('紅先 3 步殺《雙馬飲泉》：點擊紅子再點擊目標交叉點行棋');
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
      setPieces(cloneXiangqiPieces());
      setStepIndex(0);
      setLog([]);
      setSelectedId(null);
      setBanner('已重擺《雙馬飲泉》殘局（倒數計時不會重置）');
    }
  }, [ctx.resetSignal]);

  const handleIntersectionTap = (r: number, c: number) => {
    const tapped = pieces.find((p) => p.r === r && p.c === c);

    // Selecting a Red piece
    if (tapped && tapped.side === 'red') {
      setSelectedId(tapped.id === selectedId ? null : tapped.id);
      audioFX.playTick();
      setBanner(`已選中紅方「${tapped.label}」，請點選目標位置`);
      return;
    }

    if (!selectedId) return;

    const res = applyXiangqiStep(pieces, stepIndex, selectedId, r, c);
    setSelectedId(null);
    if (!res.ok) {
      audioFX.playError();
      ctx.addTrauma(0.45);
      setBanner(res.log[0] || '此著未能構成 3 步絕殺，請重新思考！');
      return;
    }

    const nextStep = stepIndex + 1;
    const nextLog = [...log, ...res.log];
    setPieces(res.nextPieces);
    setStepIndex(nextStep);
    setLog(nextLog);
    audioFX.playChessCapture();
    navigator.vibrate?.(16);
    ctx.updatePuzzleState({ pieces: res.nextPieces, stepIndex: nextStep, log: nextLog });

    if (res.solved) {
      setBanner('雙馬飲泉・絕殺！');
      if (solveTimerRef.current != null) window.clearTimeout(solveTimerRef.current);
      solveTimerRef.current = window.setTimeout(() => {
        solveTimerRef.current = null;
        ctx.markSolved('雙馬飲泉 紅先 3 步絕殺');
      }, 350);
    } else {
      setBanner(`進度 ${nextStep}/3 步：${res.log.join(' ➔ ')}`);
    }
  };

  return (
    <div className="flex-1 flex flex-col justify-between px-3 py-2.5 gap-2 min-h-0">
      <div className="flex items-center justify-between px-3.5 py-2 rounded-xl pv-gold-card text-xs">
        <span className="font-serif text-gold-200 font-extrabold tracking-wide">《雙馬飲泉》紅先 3 步殺</span>
        <span className="font-mono tabular-nums text-emerald-300 font-extrabold">進度 {stepIndex} / 3 步</span>
      </div>

      {/* Traditional Xiangqi Board (SVG grid + interactive intersections) */}
      <div className="flex-1 flex items-center justify-center min-h-0">
        <div className="relative w-full max-w-[350px] aspect-[9/10] rounded-2xl bg-gradient-to-b from-[#eedcb4] to-[#dfc793] border-2 border-gold-400/80 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_14px_34px_rgba(0,0,0,0.55)]">
          {/* SVG Board Lines */}
          <svg viewBox="-50 -50 900 1000" className="w-full h-full pointer-events-none" aria-hidden="true">
            {/* Horizontal lines */}
            {Array.from({ length: 10 }).map((_, r) => (
              <line key={`h${r}`} x1="0" y1={r * 100} x2="800" y2={r * 100} stroke="#4a3519" strokeWidth="4" />
            ))}
            {/* Vertical lines split by river */}
            {Array.from({ length: 9 }).map((_, c) => (
              <g key={`v${c}`}>
                <line x1={c * 100} y1="0" x2={c * 100} y2="400" stroke="#4a3519" strokeWidth="4" />
                <line x1={c * 100} y1="500" x2={c * 100} y2="900" stroke="#4a3519" strokeWidth="4" />
              </g>
            ))}
            <line x1="0" y1="400" x2="0" y2="500" stroke="#4a3519" strokeWidth="4" />
            <line x1="800" y1="400" x2="800" y2="500" stroke="#4a3519" strokeWidth="4" />
            {/* Palaces */}
            <line x1="300" y1="0" x2="500" y2="200" stroke="#4a3519" strokeWidth="3.5" />
            <line x1="500" y1="0" x2="300" y2="200" stroke="#4a3519" strokeWidth="3.5" />
            <line x1="300" y1="700" x2="500" y2="900" stroke="#4a3519" strokeWidth="3.5" />
            <line x1="500" y1="700" x2="300" y2="900" stroke="#4a3519" strokeWidth="3.5" />
            <text x="190" y="465" fill="#5e4320" fontSize="48" fontWeight="bold" textAnchor="middle">極 地</text>
            <text x="610" y="465" fill="#5e4320" fontSize="48" fontWeight="bold" textAnchor="middle">雪 河</text>
          </svg>

          {/* Interactive 9x10 Intersection Layer */}
          <div className="absolute inset-2 grid grid-cols-9 grid-rows-10">
            {Array.from({ length: XIANGQI_ROWS * XIANGQI_COLS }).map((_, idx) => {
              const r = (idx / XIANGQI_COLS) | 0;
              const c = idx % XIANGQI_COLS;
              const p = pieces.find((x) => x.r === r && x.c === c);
              const isSel = p && p.id === selectedId;
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onClick={() => handleIntersectionTap(r, c)}
                  className="relative flex items-center justify-center focus:outline-none"
                >
                  {p ? (
                    <span
                      className={`w-[92%] h-[92%] rounded-full border-2 flex items-center justify-center font-serif font-extrabold text-sm shadow-[inset_0_1px_2px_rgba(255,255,255,0.85),0_2px_6px_rgba(0,0,0,0.35)] transition-transform ${
                        p.side === 'red'
                          ? 'bg-[#fcf5e6] border-[#b91c1c] text-[#b91c1c]'
                          : 'bg-[#fcf5e6] border-[#0f5132] text-[#0f5132]'
                      } ${isSel ? 'scale-110 ring-2 ring-gold-400' : ''}`}
                    >
                      {p.label}
                    </span>
                  ) : selectedId ? (
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-900/25 hover:bg-amber-700/65" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Move Log & Status */}
      <div className="rounded-xl pv-well px-3.5 py-2 text-xs space-y-1">
        <div className="font-semibold text-gold-200 text-center">{banner}</div>
        {log.length > 0 && (
          <div className="text-[11px] font-mono text-[#9db8ad] text-center truncate">{log.join(' ｜ ')}</div>
        )}
      </div>
    </div>
  );
};
