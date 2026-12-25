import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, CheckCircle2 } from 'lucide-react';
import { audioFX } from '../lib/audio';
import { computeTwistScrollProgress } from '../data/twistRevealCopy';
import { TwistRevealContent } from './TwistRevealContent';

export interface TwistRevealModalProps {
  open: boolean;
  onConfirm: () => void;
}

export const TwistRevealModal: React.FC<TwistRevealModalProps> = ({ open, onConfirm }) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomSentinelRef = useRef<HTMLDivElement | null>(null);
  const reachedRef = useRef<boolean>(false);
  const nudgeTimerRef = useRef<number | null>(null);

  const [scrollPct, setScrollPct] = useState<number>(0);
  const [hasReachedBottom, setHasReachedBottom] = useState<boolean>(false);
  const [nudgeHint, setNudgeHint] = useState<boolean>(false);

  const latchReachedBottom = useCallback(() => {
    if (reachedRef.current) return;
    reachedRef.current = true;
    setScrollPct(100);
    setHasReachedBottom(true);
    setNudgeHint(false);
    try {
      audioFX.playTick();
    } catch {
      // ignore autoplay restrictions
    }
  }, []);

  const checkScrollPosition = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const { pct, reachedBottom } = computeTwistScrollProgress({
      scrollTop: el.scrollTop,
      clientHeight: el.clientHeight,
      scrollHeight: el.scrollHeight,
    });
    if (reachedBottom) {
      latchReachedBottom();
    } else if (!reachedRef.current) {
      setScrollPct(pct);
    }
  }, [latchReachedBottom]);

  const triggerNudge = useCallback(() => {
    if (reachedRef.current) return;
    setNudgeHint(true);
    if (nudgeTimerRef.current !== null) {
      window.clearTimeout(nudgeTimerRef.current);
    }
    nudgeTimerRef.current = window.setTimeout(() => {
      setNudgeHint(false);
      nudgeTimerRef.current = null;
    }, 1800);
  }, []);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    reachedRef.current = false;
    setScrollPct(0);
    setHasReachedBottom(false);
    setNudgeHint(false);

    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }

    const rafId = window.requestAnimationFrame(() => {
      checkScrollPosition();
    });
    const fallbackTimer = window.setTimeout(() => {
      checkScrollPosition();
    }, 150);

    let observer: IntersectionObserver | null = null;
    const rootEl = scrollContainerRef.current;
    const sentinelEl = bottomSentinelRef.current;
    if (typeof IntersectionObserver !== 'undefined' && rootEl && sentinelEl) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            latchReachedBottom();
          }
        },
        { root: rootEl, threshold: 0.1 },
      );
      observer.observe(sentinelEl);
    }

    const onResize = () => checkScrollPosition();
    window.addEventListener('resize', onResize);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(fallbackTimer);
      if (nudgeTimerRef.current !== null) {
        window.clearTimeout(nudgeTimerRef.current);
        nudgeTimerRef.current = null;
      }
      observer?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [open, checkScrollPosition, latchReachedBottom]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const displayPct = hasReachedBottom ? 100 : scrollPct;

  const handleConfirmClick = () => {
    if (!hasReachedBottom) {
      triggerNudge();
      return;
    }
    try {
      audioFX.unlock();
      audioFX.playTick();
    } catch {
      // ignore
    }
    onConfirm();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="twist-reveal-modal-title"
      onClick={triggerNudge}
      className="fixed inset-0 z-[80] bg-[#0b040c]/92 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[92dvh] h-[92dvh] sm:h-auto rounded-t-[26px] sm:rounded-3xl overflow-hidden flex flex-col bg-gradient-to-b from-[#211026] via-[#130a18] to-[#0b0610] border-t sm:border border-rose-400/55 shadow-[0_24px_72px_rgba(0,0,0,0.8)] pv-sheet-in"
      >
        {/* Sticky Header (No X close button; must scroll to bottom to confirm) */}
        <header className="sticky top-0 z-10 px-4 pt-3 pb-2.5 border-b border-white/10 bg-black/35 backdrop-blur-md shrink-0 space-y-2">
          <div className="sm:hidden flex justify-center -mt-1 pb-0.5" aria-hidden="true">
            <div className="w-10 h-1 rounded-full bg-gold-300/35" />
          </div>

          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-crimson-900/85 border border-gold-400/55 text-[10.5px] font-extrabold text-gold-200">
              <span>⚡ 忘憂魔法碎裂・記憶復甦</span>
            </div>
            <h2
              id="twist-reveal-modal-title"
              className="font-serif text-[19px] font-extrabold text-gold-200 tracking-wide leading-tight"
            >
              極地山村・真相揭曉
            </h2>
            <p className="text-[11px] text-[#d5c3d1]">
              請完整閱讀以下劇情與下半場規則
            </p>
          </div>

          {/* Live Reading Progress Bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10.5px] font-mono font-bold">
              <span className={hasReachedBottom ? 'text-emerald-300' : 'text-gold-200'}>
                {hasReachedBottom ? '已讀完畢' : '閱讀進度'}
              </span>
              <span className={`tabular-nums ${hasReachedBottom ? 'text-emerald-300' : 'text-gold-200'}`}>
                {displayPct}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={displayPct}
              aria-label="反轉劇情閱讀進度"
              className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden"
            >
              <div
                className={`h-full rounded-full transition-[width] duration-150 ease-out ${
                  hasReachedBottom
                    ? 'bg-gradient-to-r from-emerald-400 to-emerald-300'
                    : 'bg-gradient-to-r from-gold-500 via-amber-300 to-emerald-400'
                }`}
                style={{ width: `${displayPct}%` }}
              />
            </div>
          </div>
        </header>

        {/* Scrollable Full Story + Rules Body */}
        <div
          ref={scrollContainerRef}
          onScroll={checkScrollPosition}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 space-y-4"
        >
          <TwistRevealContent />
          <div ref={bottomSentinelRef} className="h-3 w-full shrink-0" aria-hidden="true" />
        </div>

        {/* Sticky Footer with Scroll-Locked Confirm Button */}
        <footer className="sticky bottom-0 z-10 px-4 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] border-t border-white/10 bg-[#0d0712]/95 backdrop-blur-md shrink-0 space-y-1.5">
          {!hasReachedBottom ? (
            <>
              <button
                type="button"
                aria-disabled="true"
                onClick={handleConfirmClick}
                className={`w-full min-h-[50px] px-4 py-3 rounded-xl border text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-not-allowed transition-colors ${
                  nudgeHint
                    ? 'bg-amber-950/85 border-amber-400/80 text-amber-200 animate-pulse'
                    : 'bg-white/[0.06] border-white/15 text-[#c7b7c4]'
                }`}
              >
                <ArrowDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="font-mono tabular-nums">
                  {nudgeHint
                    ? `請先滑動閱讀完畢（目前 ${displayPct}%）`
                    : `👇 請先滑動閱讀至最底端（已讀 ${displayPct}%）`}
                </span>
              </button>
              <p className="text-center text-[10.5px] text-[#baa6b7]">
                滑動到最下方讀完後，即可點選「確定」關閉此視窗
              </p>
            </>
          ) : (
            <button
              type="button"
              onClick={handleConfirmClick}
              className="w-full min-h-[52px] px-4 py-3 rounded-xl font-extrabold text-sm tracking-wide text-pine-950 bg-gradient-to-b from-emerald-300 via-emerald-400 to-emerald-500 border border-emerald-200/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_8px_24px_rgba(16,185,129,0.35)] flex items-center justify-center gap-2 active:scale-[0.985] transition-all"
            >
              <CheckCircle2 className="w-5 h-5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
              <span>✅ 我已完整閱讀，確定並關閉</span>
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
};
