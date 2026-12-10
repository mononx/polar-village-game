import React, { useEffect, useMemo, useState } from 'react';
import type { PuzzleRenderContext } from '../../components/PuzzleShell';
import {
  COL_LABELS,
  ROW_LABELS,
  TORUS_SIZE,
  countBits,
  evaluateTorusBoard,
  generateTorusBoardFromSeed,
  type TorusEvaluation,
} from './logic';
import { audioFX } from '../../lib/audio';

export interface TorusSavedState {
  rotations: number[][];
  scans: number;
}

const SCAN_REVEAL_MS = 2500;
const OVERLOAD_CD_MS = 5000;

export const TorusDualPuzzle: React.FC<{ ctx: PuzzleRenderContext<TorusSavedState> }> = ({ ctx }) => {
  const seed = ctx.session.seedNum ?? 1001;
  const board = useMemo(() => generateTorusBoardFromSeed(seed), [seed]);

  const [rotations, setRotations] = useState<number[][]>(() =>
    ctx.session.puzzleState?.rotations
      ? ctx.session.puzzleState.rotations.map((r) => r.slice())
      : board.initialScramble.map((r) => r.slice()),
  );
  const [visualDeg, setVisualDeg] = useState<number[][]>(() =>
    rotations.map((row) => row.map((v) => v * 90)),
  );
  const [scans, setScans] = useState<number>(() => ctx.session.puzzleState?.scans ?? 0);
  const [scanUntilMs, setScanUntilMs] = useState(0);
  const [scanSnap, setScanSnap] = useState<TorusEvaluation | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (ctx.resetSignal > 0) {
      const fresh = board.initialScramble.map((r) => r.slice());
      setRotations(fresh);
      setVisualDeg(fresh.map((r) => r.map((v) => v * 90)));
      setScanUntilMs(0);
      setScanSnap(null);
    }
  }, [ctx.resetSignal, board]);

  const isScanning = nowMs < scanUntilMs && scanSnap !== null;
  const isRedCore = (r: number, c: number) => r === board.rCore[0] && c === board.rCore[1];
  const isBlueCore = (r: number, c: number) => r === board.bCore[0] && c === board.bCore[1];

  const tapTile = (r: number, c: number) => {
    if (isRedCore(r, c) || isBlueCore(r, c)) {
      ctx.addTrauma(0.16);
      navigator.vibrate?.(10);
      return;
    }
    setScanUntilMs(0);
    setScanSnap(null);
    const nextRots = rotations.map((row, ri) =>
      ri === r ? row.map((v, ci) => (ci === c ? (v + 1) % 4 : v)) : row,
    );
    const nextDeg = visualDeg.map((row, ri) =>
      ri === r ? row.map((v, ci) => (ci === c ? v + 90 : v)) : row,
    );
    setRotations(nextRots);
    setVisualDeg(nextDeg);
    audioFX.playTick();
    navigator.vibrate?.(10);
    ctx.updatePuzzleState({ rotations: nextRots, scans });
  };

  const triggerPulse = () => {
    if (ctx.cooldownRemainingMs > 0) return;
    const nextScans = scans + 1;
    setScans(nextScans);
    const ev = evaluateTorusBoard(board, rotations);
    if (ev.solved) {
      ctx.markSolved(`星環 ${board.boardId}｜通電測試 ${nextScans} 次`);
    } else {
      setScanSnap(ev);
      setScanUntilMs(Date.now() + SCAN_REVEAL_MS);
      ctx.triggerCooldown(OVERLOAD_CD_MS);
      ctx.updatePuzzleState({ rotations, scans: nextScans });
      audioFX.playError(ev.shortCells > 0);
      ctx.addTrauma(ev.shortCells > 0 ? 0.85 : 0.65);
      navigator.vibrate?.([35, 45, 35]);
    }
  };

  return (
    <div className="flex-1 flex flex-col justify-between px-3 py-2.5 gap-2 min-h-0">
      {/* Blind Frost Telemetry */}
      <div className="grid grid-cols-4 gap-1.5 text-center text-xs">
        <div className="rounded-xl pv-well py-1.5 px-1">
          <div className="text-rose-300 text-[10px] font-bold">緋紅壇</div>
          <div className="font-mono tabular-nums font-extrabold text-[#d4e7de]">{isScanning ? `${scanSnap.litRed}/3` : '❄ --'}</div>
        </div>
        <div className="rounded-xl pv-well py-1.5 px-1">
          <div className="text-sky-300 text-[10px] font-bold">蒼藍壇</div>
          <div className="font-mono tabular-nums font-extrabold text-[#d4e7de]">{isScanning ? `${scanSnap.litBlue}/3` : '❄ --'}</div>
        </div>
        <div className="rounded-xl pv-well py-1.5 px-1">
          <div className="text-amber-300 text-[10px] font-bold">漏口</div>
          <div className="font-mono tabular-nums font-extrabold text-[#d4e7de]">{isScanning ? `${scanSnap.totalLeaks}` : '❄ --'}</div>
        </div>
        <div className="rounded-xl pv-well py-1.5 px-1">
          <div className="text-purple-300 text-[10px] font-bold">混流</div>
          <div className="font-mono tabular-nums font-extrabold text-[#d4e7de]">{isScanning ? `${scanSnap.shortCells}` : '❄ --'}</div>
        </div>
      </div>

      {/* 5x5 Wrap-Around Torus Board */}
      <div className="flex-1 flex items-center justify-center min-h-0">
        <div className="w-full max-w-[376px] rounded-2xl pv-well border-2 border-gold-400/45 p-1.5 shadow-[inset_0_4px_18px_rgba(0,0,0,0.75),0_12px_28px_rgba(0,0,0,0.45)]" style={{ touchAction: 'none' }}>
          <div className="grid grid-cols-[16px_1fr_16px] items-center mb-0.5">
            <span />
            <div className="grid grid-cols-5 text-center font-mono text-xs font-bold text-gold-300">
              {COL_LABELS.map((c) => <span key={c}>{c}</span>)}
            </div>
            <span />
          </div>
          <div className="grid grid-cols-[16px_1fr_16px] items-stretch gap-0.5">
            <div className="grid grid-rows-5 items-center text-center font-mono text-xs font-bold text-gold-300">
              {ROW_LABELS.map((r) => <span key={r}>{r}</span>)}
            </div>
            <div className="w-full aspect-square grid grid-cols-5 grid-rows-5 gap-1">
              {board.solvedMasks.map((row, r) =>
                row.map((baseMask, c) => {
                  const coreType = isRedCore(r, c) ? 1 : isBlueCore(r, c) ? 2 : 0;
                  const isShr = !coreType && countBits(baseMask) === 1;
                  const shrCol = isShr ? board.fixedCol[r][c] : 0;

                  const scanFlow = isScanning ? scanSnap.flow[r][c] : 0;
                  const isShort = isScanning && scanSnap.conflictCells[r][c];
                  const isLeak = isScanning && scanSnap.leakCells[r][c] && !isShort;

                  let bodyCol = coreType === 1 ? '#e11d48' : coreType === 2 ? '#0284c7' : '#4a6b5e';
                  let coreCol = coreType === 1 ? '#fda4af' : coreType === 2 ? '#bae6fd' : '#7ca494';
                  if (isShort) { bodyCol = '#a855f7'; coreCol = '#f5d0fe'; }
                  else if (scanFlow === 1) { bodyCol = '#f43f5e'; coreCol = '#fecdd3'; }
                  else if (scanFlow === 2) { bodyCol = '#0ea5e9'; coreCol = '#e0f2fe'; }

                  const arms: [number, number, number, number][] = [];
                  if (baseMask & 1) arms.push([50, 50, 50, 0]);
                  if (baseMask & 2) arms.push([50, 50, 100, 50]);
                  if (baseMask & 4) arms.push([50, 50, 50, 100]);
                  if (baseMask & 8) arms.push([50, 50, 0, 50]);

                  return (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        tapTile(r, c);
                      }}
                      className={`relative rounded-lg border overflow-hidden transition-colors ${
                        isShort
                          ? 'border-purple-400 bg-purple-950/70'
                          : isLeak
                          ? 'border-amber-400 bg-pine-900'
                          : coreType === 1
                          ? 'border-rose-500 bg-crimson-900/75 cursor-default'
                          : coreType === 2
                          ? 'border-sky-400 bg-navy-900/80 cursor-default'
                          : 'border-pine-700/90 bg-pine-900/90 active:scale-95'
                      }`}
                    >
                      <svg
                        viewBox="0 0 100 100"
                        style={{
                          transform: `rotate(${visualDeg[r][c]}deg)`,
                          transition: 'transform 165ms cubic-bezier(0.22, 1.38, 0.36, 1)',
                        }}
                        className="w-full h-full block"
                      >
                        {arms.map(([x1, y1, x2, y2], i) => (
                          <g key={i}>
                            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#06120d" strokeWidth="23" />
                            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={bodyCol} strokeWidth="15" />
                            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={coreCol} strokeWidth="5" strokeLinecap="round" />
                          </g>
                        ))}
                        {coreType > 0 ? (
                          <g>
                            <circle cx="50" cy="50" r="24" fill={coreType === 1 ? '#3b0b18' : '#08253a'} stroke={coreType === 1 ? '#f43f5e' : '#38bdf8'} strokeWidth="4" />
                            <polygon points="50,30 56,44 70,50 56,56 50,70 44,56 30,50 44,44" fill={coreType === 1 ? '#fda4af' : '#bae6fd'} />
                          </g>
                        ) : shrCol > 0 ? (
                          <g>
                            <circle cx="50" cy="50" r="21" fill={shrCol === 1 ? 'rgba(244,63,94,0.16)' : 'rgba(56,189,248,0.16)'} stroke={shrCol === 1 ? '#f43f5e' : '#38bdf8'} strokeWidth="3" />
                            <polygon points="50,32 64,50 50,68 36,50" fill={shrCol === 1 ? '#be123c' : '#0369a1'} stroke={shrCol === 1 ? '#fda4af' : '#bae6fd'} strokeWidth="2.5" />
                          </g>
                        ) : (
                          <g>
                            <circle cx="50" cy="50" r="10" fill="#06120d" />
                            <circle cx="50" cy="50" r="7" fill={bodyCol} />
                          </g>
                        )}
                      </svg>
                    </button>
                  );
                }),
              )}
            </div>
            <div className="grid grid-rows-5 items-center text-center font-mono text-xs font-bold text-gold-300">
              {ROW_LABELS.map((r) => <span key={r}>{r}</span>)}
            </div>
          </div>
          <div className="grid grid-cols-[16px_1fr_16px] items-center mt-0.5">
            <span />
            <div className="grid grid-cols-5 text-center font-mono text-xs font-bold text-gold-300">
              {COL_LABELS.map((c) => <span key={c}>{c}</span>)}
            </div>
            <span />
          </div>
        </div>
      </div>

      {/* Pulse Submit Bar */}
      <div className="space-y-1.5 pb-1">
        <div className="min-h-[18px] text-center text-xs font-medium text-[#bfd6cb]">
          {isScanning
            ? scanSnap.shortCells > 0
              ? `紫框紅藍混流短路！請隔離雙色並補齊 ${scanSnap.totalLeaks} 處漏口`
              : `透視結果：已通 ${scanSnap.poweredCount}/25 格｜黃框漏口 ${scanSnap.totalLeaks} 處`
            : `結霜盲測（盤面 ${board.boardId}）：上下①–⑤與左右A–E貫通`}
        </div>
        <button
          type="button"
          disabled={ctx.cooldownRemainingMs > 0}
          onClick={triggerPulse}
          className={`relative w-full h-14 rounded-2xl overflow-hidden font-extrabold text-base ${
            ctx.cooldownRemainingMs > 0 ? 'pv-well text-[#89a99b]' : 'pv-btn-brass'
          }`}
        >
          <span
            style={{ width: `${(ctx.cooldownRemainingMs / OVERLOAD_CD_MS) * 100}%` }}
            className="absolute inset-y-0 left-0 bg-rose-500/40 pointer-events-none"
          />
          <span className="relative z-10">
            {ctx.cooldownRemainingMs > 0
              ? `過載冷卻中 ${(ctx.cooldownRemainingMs / 1000).toFixed(1)}s`
              : '⚡ 匯聚雙願・通電測試'}
          </span>
        </button>
      </div>
    </div>
  );
};
