import React, { useEffect, useState } from 'react';
import { verifyGmPin } from '../lib/prng';
import { audioFX } from '../lib/audio';
import type { PuzzleMeta } from '../puzzles/registry';
import { generateTuringPuzzle } from '../puzzles/yuan-r3-1/logic';
import { COL_LABELS, ROW_LABELS, countBits, generateTorusBoardFromSeed } from '../puzzles/yuan-r3-2/logic';
import { generateSagradaPuzzle } from '../puzzles/yuan-r3-3/logic';
import { PIECE_GLYPH, PIECE_NAME, coordName, generateSolitaireChess } from '../puzzles/yuan-r4-1/logic';

interface GmPinModalProps {
  open: boolean;
  onClose: () => void;
  puzzle: PuzzleMeta;
  currentSeed: number | null;
  onConfirmReset: () => void;
}

const DIE_BG: Record<string, string> = {
  red: 'bg-[#7b1424] border-[#f43f5e] text-[#ffe4e6]',
  blue: 'bg-[#0e325a] border-[#38bdf8] text-[#e0f2fe]',
  gold: 'bg-[#6b4d12] border-[#f59e0b] text-[#fef3c7]',
  emerald: 'bg-[#0c4a34] border-[#34d399] text-[#d1fae5]',
};

export const GmPinModal: React.FC<GmPinModalProps> = ({
  open,
  onClose,
  puzzle,
  currentSeed,
  onConfirmReset,
}) => {
  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [pinErr, setPinErr] = useState(false);
  const [lookupSeed, setLookupSeed] = useState('');

  useEffect(() => {
    if (open) {
      setPin('');
      setUnlocked(false);
      setPinErr(false);
      setLookupSeed(currentSeed ? String(currentSeed) : '1001');
    }
  }, [open, currentSeed]);

  if (!open) return null;

  const tryUnlock = () => {
    if (verifyGmPin(pin)) {
      setPinErr(false);
      setUnlocked(true);
      audioFX.playTick();
    } else {
      setPinErr(true);
      audioFX.playError();
    }
  };

  const parsedSeed = Number(lookupSeed.replace(/[^0-9]/g, ''));
  const validSeed = parsedSeed >= 1000 && parsedSeed <= 9999;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-[380px] rounded-2xl pv-gold-card p-4 space-y-3.5 text-[#f5f3ea]">
        {!unlocked ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gold-300">🔒 關主身分驗證（{puzzle.code}）</span>
              <button
                type="button"
                onClick={onClose}
                className="text-xs px-2.5 py-1 rounded bg-pine-800 text-[#9db8ad] hover:text-white"
              >
                關閉
              </button>
            </div>
            <p className="text-xs text-[#b5cdc3] leading-relaxed">
              請輸入關主密碼以查閱任意題號正解及重設本機四層防作弊紀錄（Demo 密碼：<span className="font-mono text-gold-300">1225</span>）。
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && tryUnlock()}
                placeholder="輸入關主 PIN"
                autoFocus
                className="flex-1 px-3 py-2.5 rounded-lg bg-pine-950 border border-gold-500/40 font-mono text-sm text-white tracking-widest focus:outline-none focus:border-gold-400"
              />
              <button
                type="button"
                onClick={tryUnlock}
                className="px-4 py-2.5 rounded-lg bg-gold-400 text-pine-950 text-xs font-extrabold shrink-0"
              >
                解鎖
              </button>
            </div>
            {pinErr && <div className="text-xs font-semibold text-rose-400">密碼錯誤，拒絕進入關主控制台</div>}
          </div>
        ) : (
          <div className="space-y-3 max-h-[82vh] overflow-y-auto pr-0.5">
            <div className="flex items-center justify-between border-b border-gold-500/25 pb-2">
              <div>
                <div className="text-xs font-bold text-emerald-300">✓ 關主控制台已解鎖</div>
                <div className="text-xs text-[#9db8ad]">{puzzle.code}・{puzzle.title}</div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-xs px-2.5 py-1 rounded bg-pine-800 text-[#9db8ad]"
              >
                關閉
              </button>
            </div>

            {puzzle.seeded ? (
              <div className="space-y-2">
                <div className="flex gap-2 items-center">
                  <span className="text-xs text-gold-300 shrink-0">題號 #</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={lookupSeed}
                    onChange={(e) => setLookupSeed(e.target.value)}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-pine-950 border border-gold-500/40 font-mono text-sm text-gold-200 tracking-widest focus:outline-none"
                  />
                </div>

                {!validSeed ? (
                  <div className="text-xs text-rose-300">請輸入 1000–9999 的 4 位數字題號</div>
                ) : (
                  <SeededAnswerPreview slug={puzzle.slug} seed={parsedSeed} />
                )}
              </div>
            ) : (
              <div className="rounded-xl bg-pine-950/90 border border-gold-500/25 p-3 space-y-2 text-xs">
                <div className="font-bold text-gold-300">關主正解速查</div>
                <p className="text-[#dceae3] leading-relaxed">{puzzle.gmQuickAnswer}</p>
              </div>
            )}

            <div className="rounded-xl bg-pine-950/70 border border-pine-700 p-2.5 space-y-1.5 text-xs">
              <div className="font-bold text-gold-300">卡關提示句</div>
              {puzzle.gmHints.map((h, i) => (
                <div key={i} className="text-[#b5cdc3]">
                  <span className="text-[#88a89a]">{h.stuck} ➔ </span>
                  <span className="text-[#f0f7f4]">{h.tip}</span>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-gold-500/25 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  onConfirmReset();
                  onClose();
                }}
                className="flex-1 py-2.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-xs font-bold text-white"
              >
                清除四層 Cookie 並重設本關
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const SeededAnswerPreview: React.FC<{ slug: string; seed: number }> = ({ slug, seed }) => {
  if (slug === 'yuan-r3-1') {
    const p = generateTuringPuzzle(seed);
    return (
      <div className="rounded-xl bg-pine-950/90 border border-gold-500/30 p-3 space-y-2 text-xs">
        <div className="flex items-center justify-between border-b border-pine-700 pb-1.5">
          <span className="font-bold text-[#dceae3]">題號 {p.boardId} 唯一密碼</span>
          <span className="font-mono text-base font-extrabold">
            <span className="text-rose-300">▲{p.secret[0]} </span>
            <span className="text-amber-300">■{p.secret[1]} </span>
            <span className="text-sky-300">●{p.secret[2]}</span>
          </span>
        </div>
        {p.machines.map((m) => (
          <div key={m.letter} className="flex items-center justify-between gap-2 py-0.5">
            <span className="text-[#a5c1b5]">
              <strong className="text-gold-300">{m.letter}</strong> {m.family.title}
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-950 border border-emerald-500/60 font-bold text-emerald-300 shrink-0">
              {m.family.opts[m.activeOptIdx].label}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (slug === 'yuan-r3-2') {
    const b = generateTorusBoardFromSeed(seed);
    const SYM: Record<number, string> = {
      1: '╵', 2: '╶', 4: '╷', 8: '╴', 3: '└', 6: '┌', 12: '┐', 9: '┘',
      5: '│', 10: '─', 7: '├', 14: '┬', 13: '┤', 11: '┴', 15: '┼',
    };
    return (
      <div className="rounded-xl bg-pine-950/90 border border-gold-500/30 p-2.5 space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-bold text-emerald-300">盤面 {b.boardId} 雙色星環正解</span>
          <span className="font-mono text-[#a5c1b5]">
            紅爐 {ROW_LABELS[b.rCore[0]]}{COL_LABELS[b.rCore[1]]}｜藍爐 {ROW_LABELS[b.bCore[0]]}{COL_LABELS[b.bCore[1]]}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {b.solvedMasks.map((row, r) =>
            row.map((m, c) => {
              const own = b.owner[r][c];
              const isC = (r === b.rCore[0] && c === b.rCore[1]) || (r === b.bCore[0] && c === b.bCore[1]);
              const isS = !isC && countBits(m) === 1;
              return (
                <div
                  key={`${r}-${c}`}
                  className={`aspect-square rounded flex flex-col items-center justify-center font-mono text-base font-bold border ${
                    own === 1
                      ? 'bg-crimson-900/80 border-rose-500/70 text-rose-200'
                      : 'bg-navy-900/80 border-sky-400/70 text-sky-200'
                  }`}
                >
                  <span>{SYM[m] || '+'}</span>
                  {(isC || isS) && <span className="text-[9px] leading-none">{isC ? '爐' : '壇'}</span>}
                </div>
              );
            }),
          )}
        </div>
      </div>
    );
  }

  if (slug === 'yuan-r3-3') {
    const p = generateSagradaPuzzle(seed);
    return (
      <div className="rounded-xl bg-pine-950/90 border border-gold-500/30 p-2.5 space-y-2 text-xs">
        <div className="font-bold text-emerald-300">題號 {p.boardId} 彩繪窗正解（4×4）</div>
        <div className="grid grid-cols-4 gap-1.5">
          {p.solution.map((row, r) =>
            row.map((die, c) => (
              <div
                key={`${r}-${c}`}
                className={`aspect-square rounded-lg border flex items-center justify-center font-mono text-base font-extrabold ${DIE_BG[die.color]}`}
              >
                {die.value}
              </div>
            )),
          )}
        </div>
      </div>
    );
  }

  if (slug === 'yuan-r4-1') {
    const p = generateSolitaireChess(seed);
    return (
      <div className="rounded-xl bg-pine-950/90 border border-gold-500/30 p-3 space-y-1.5 text-xs">
        <div className="font-bold text-emerald-300">題號 {p.boardId} 西洋棋 6 步正解</div>
        {p.solutionMoves.map((mv, idx) => (
          <div key={idx} className="font-mono text-[#dceae3] flex items-center justify-between border-b border-pine-800 py-0.5 last:border-0">
            <span>
              第 {idx + 1} 步：{PIECE_GLYPH[mv.moverType]}{PIECE_NAME[mv.moverType]} {coordName(mv.fromR, mv.fromC)}
            </span>
            <span className="text-gold-300">
              × {PIECE_GLYPH[mv.capturedType]}{PIECE_NAME[mv.capturedType]} {coordName(mv.toR, mv.toC)}
            </span>
          </div>
        ))}
      </div>
    );
  }

  return null;
};
