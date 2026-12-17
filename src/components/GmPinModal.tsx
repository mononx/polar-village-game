import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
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
  hasClaimedReward?: boolean;
  onUnclaimReward?: () => void;
}

const DIE_BG: Record<string, string> = {
  red: 'bg-[#7b1424] border-[#f43f5e] text-[#ffe4e6]',
  blue: 'bg-[#0e325a] border-[#38bdf8] text-[#e0f2fe]',
  gold: 'bg-[#6b4d12] border-[#f59e0b] text-[#fef3c7]',
  emerald: 'bg-[#0c4a34] border-[#34d399] text-[#d1fae5]',
};

const GM_PIN_CD_KEY = 'polar_gmpin_cd_until_v1';
const MAX_WRONG_PIN_ATTEMPTS = 3;
const PIN_LOCKOUT_MS = 5000;

function readGmPinCooldown(): number {
  try {
    const raw = localStorage.getItem(GM_PIN_CD_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > Date.now() ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeGmPinCooldown(untilMs: number): void {
  try {
    if (untilMs > Date.now()) {
      localStorage.setItem(GM_PIN_CD_KEY, String(untilMs));
    } else {
      localStorage.removeItem(GM_PIN_CD_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export const GmPinModal: React.FC<GmPinModalProps> = ({
  open,
  onClose,
  puzzle,
  currentSeed,
  onConfirmReset,
  hasClaimedReward = false,
  onUnclaimReward,
}) => {
  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [pinErr, setPinErr] = useState(false);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState<number>(() => readGmPinCooldown());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [lookupSeed, setLookupSeed] = useState('');
  const [resetConfirmPending, setResetConfirmPending] = useState(false);
  const [unclaimConfirmPending, setUnclaimConfirmPending] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (open) {
      setPin('');
      setUnlocked(false);
      setPinErr(false);
      setResetConfirmPending(false);
      setUnclaimConfirmPending(false);
      setLookupSeed(currentSeed ? String(currentSeed) : '1001');
      setCooldownUntil(readGmPinCooldown());
      setNowMs(Date.now());
    }
  }, [open, currentSeed]);

  useEffect(() => {
    if (!open || cooldownUntil <= Date.now()) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= cooldownUntil) {
        window.clearInterval(id);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [open, cooldownUntil]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!resetConfirmPending) return;
    const t = window.setTimeout(() => setResetConfirmPending(false), 4000);
    return () => window.clearTimeout(t);
  }, [resetConfirmPending]);

  useEffect(() => {
    if (!unclaimConfirmPending) return;
    const t = window.setTimeout(() => setUnclaimConfirmPending(false), 4000);
    return () => window.clearTimeout(t);
  }, [unclaimConfirmPending]);

  if (!open) return null;

  const lockoutRemMs = cooldownUntil > nowMs ? cooldownUntil - nowMs : 0;
  const isLockedOut = lockoutRemMs > 0;

  const tryUnlock = () => {
    if (isLockedOut) return;
    if (verifyGmPin(pin)) {
      setPinErr(false);
      setWrongAttempts(0);
      setCooldownUntil(0);
      writeGmPinCooldown(0);
      setUnlocked(true);
      audioFX.playTick();
    } else {
      const nextAttempts = wrongAttempts + 1;
      setPinErr(true);
      audioFX.playError();
      navigator.vibrate?.([30, 40, 30]);
      if (nextAttempts >= MAX_WRONG_PIN_ATTEMPTS) {
        const until = Date.now() + PIN_LOCKOUT_MS;
        writeGmPinCooldown(until);
        setCooldownUntil(until);
        setNowMs(Date.now());
        setWrongAttempts(0);
        setPin('');
      } else {
        setWrongAttempts(nextAttempts);
      }
    }
  };

  const handleResetTap = () => {
    if (!resetConfirmPending) {
      audioFX.playTick();
      setUnclaimConfirmPending(false);
      setResetConfirmPending(true);
      return;
    }
    setResetConfirmPending(false);
    onConfirmReset();
    onClose();
  };

  const handleUnclaimTap = () => {
    if (!onUnclaimReward) return;
    if (!unclaimConfirmPending) {
      audioFX.playTick();
      setResetConfirmPending(false);
      setUnclaimConfirmPending(true);
      return;
    }
    setUnclaimConfirmPending(false);
    audioFX.playTick();
    onUnclaimReward();
    onClose();
  };

  const parsedSeed = Number(lookupSeed.replace(/[^0-9]/g, ''));
  const validSeed = parsedSeed >= 1000 && parsedSeed <= 9999;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`工作人員驗證與題目控制（${puzzle.code}）`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[388px] rounded-2xl pv-gold-card pv-hero-plaque pv-pop-in p-4 space-y-3.5 text-[#f5f3ea]"
      >
        {!unlocked ? (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-serif text-sm font-extrabold text-gold-200 tracking-wide">
                🔒 工作人員驗證（{puzzle.code}）
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="關閉"
                className="w-11 h-11 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/15 text-gold-200 flex items-center justify-center shrink-0 active:scale-95"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[#b8d1c6] leading-relaxed">
              請輸入工作人員密碼，即可查看此題答案、卡關提示或重設本題紀錄。
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                aria-label="工作人員密碼"
                inputMode="numeric"
                maxLength={6}
                disabled={isLockedOut}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && tryUnlock()}
                placeholder="輸入工作人員密碼"
                autoFocus
                className="flex-1 min-h-[48px] px-3.5 py-2.5 rounded-xl pv-well border border-gold-500/40 font-mono text-sm text-white tracking-[0.2em] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#658779] focus:outline-none focus:border-gold-300 disabled:opacity-45"
              />
              <button
                type="button"
                disabled={isLockedOut}
                onClick={tryUnlock}
                className="min-h-[48px] px-4 py-2.5 rounded-xl pv-btn-brass text-xs font-extrabold shrink-0 disabled:opacity-45"
              >
                {isLockedOut ? `冷卻 ${(lockoutRemMs / 1000).toFixed(1)}s` : '解鎖'}
              </button>
            </div>
            {isLockedOut ? (
              <div
                role="alert"
                className="rounded-xl bg-amber-950/75 border border-amber-400/45 px-3 py-2 text-xs font-semibold text-amber-200"
              >
                連續錯誤達 3 次，防窮舉鎖定中（{(lockoutRemMs / 1000).toFixed(1)}s）
              </div>
            ) : (
              pinErr && (
                <div
                  role="alert"
                  className="rounded-xl bg-crimson-900/75 border border-rose-400/50 px-3 py-2 text-xs font-semibold text-rose-200"
                >
                  密碼不正確，請重新輸入（剩餘 {MAX_WRONG_PIN_ATTEMPTS - wrongAttempts} 次機會）
                </div>
              )
            )}
          </div>
        ) : (
          <div className="space-y-3 max-h-[82dvh] overflow-y-auto pr-0.5">
            <div className="flex items-center justify-between gap-2 border-b border-gold-500/25 pb-2.5">
              <div>
                <div className="text-xs font-extrabold text-emerald-300">✓ 已解鎖工作人員檢視</div>
                <div className="font-serif text-sm font-bold text-gold-200 mt-0.5">{puzzle.code}・{puzzle.title}</div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="關閉"
                className="w-11 h-11 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/15 text-gold-200 flex items-center justify-center shrink-0 active:scale-95"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {puzzle.seeded ? (
              <div className="space-y-2">
                <div className="flex gap-2 items-center">
                  <span className="text-xs font-bold text-gold-300 shrink-0">玩家題號 #</span>
                  <input
                    type="text"
                    aria-label="玩家 4 位數字題號"
                    inputMode="numeric"
                    maxLength={4}
                    value={lookupSeed}
                    onChange={(e) => setLookupSeed(e.target.value)}
                    className="flex-1 min-h-[44px] px-3 py-1.5 rounded-xl pv-well border border-gold-500/40 font-mono text-sm text-gold-200 tracking-widest focus:outline-none focus:border-gold-300"
                  />
                </div>

                {!validSeed ? (
                  <div role="alert" className="text-xs text-rose-300">請輸入 1000–9999 的 4 位數字題號</div>
                ) : (
                  <SeededAnswerPreview slug={puzzle.slug} seed={parsedSeed} />
                )}
              </div>
            ) : (
              <div className="rounded-xl pv-well p-3 space-y-1.5 text-xs">
                <div className="font-extrabold text-gold-300">📖 本題正確答案</div>
                <p className="text-[#edf6f2] leading-relaxed">{puzzle.gmQuickAnswer}</p>
              </div>
            )}

            <div className="rounded-xl pv-well p-3 space-y-1.5 text-xs">
              <div className="font-extrabold text-gold-300">💡 卡關提示句</div>
              {puzzle.gmHints.map((h, i) => (
                <div key={i} className="text-[#b8d1c6] leading-relaxed">
                  <span className="text-[#88a89a]">{h.stuck} ➔ </span>
                  <span className="text-[#f5f3ea]">{h.tip}</span>
                </div>
              ))}
            </div>

            <div className="pt-2.5 border-t border-gold-500/25 flex flex-col gap-2">
              {hasClaimedReward && onUnclaimReward && (
                <button
                  type="button"
                  onClick={handleUnclaimTap}
                  className={`w-full min-h-[46px] px-3 py-2.5 rounded-xl text-xs font-extrabold transition-all active:scale-[0.98] ${
                    unclaimConfirmPending
                      ? 'bg-amber-400 text-pine-950 ring-2 ring-amber-200'
                      : 'bg-amber-950/90 hover:bg-amber-900 text-amber-200 border border-amber-400/50'
                  }`}
                >
                  {unclaimConfirmPending
                    ? '⚠️ 再點一次確認撤銷「已發獎」狀態'
                    : '↩️ 撤銷誤按之「已發獎」狀態（保留通關紀錄）'}
                </button>
              )}

              <button
                type="button"
                onClick={handleResetTap}
                className={`w-full min-h-[46px] px-3 py-2.5 rounded-xl text-xs font-extrabold transition-all active:scale-[0.98] ${
                  resetConfirmPending
                    ? 'bg-amber-400 text-pine-950 ring-2 ring-rose-300'
                    : 'bg-crimson-700 hover:bg-crimson-800 border border-rose-400/50 text-white'
                }`}
              >
                {resetConfirmPending
                  ? '⚠️ 再點一次確認重設本關'
                  : '🔄 重設此題（清除倒數與作答紀錄）'}
              </button>
              <p className="text-[11px] text-[#9bb8ab] leading-relaxed text-center">
                重設僅清除此手機本機倒數與作答；若已雲端核銷領獎，需由總控於「兌獎核銷」刪除該筆紀錄方可重新領取。
              </p>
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
