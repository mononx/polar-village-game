import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, CheckCircle2 } from 'lucide-react';
import { audioFX } from '../lib/audio';
import {
  TWIST_SECTION_IDS,
  computeTwistMandatoryProgress,
  computeTwistScrollProgress,
  type TwistSectionId,
} from '../data/twistRevealCopy';
import { TwistRevealContent } from './TwistRevealContent';

export interface TwistRevealModalProps {
  open: boolean;
  onConfirm: () => void;
}

export const TwistRevealModal: React.FC<TwistRevealModalProps> = ({ open, onConfirm }) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomSentinelRef = useRef<HTMLDivElement | null>(null);
  const sectionElsRef = useRef<Partial<Record<TwistSectionId, HTMLElement | null>>>({});
  const reachedRef = useRef<boolean>(false);
  const allSectionsReadRef = useRef<boolean>(false);
  const nudgeTimerRef = useRef<number | null>(null);

  const [expandedIds, setExpandedIds] = useState<Set<TwistSectionId>>(() => new Set());
  const [readSectionIds, setReadSectionIds] = useState<Set<TwistSectionId>>(() => new Set());
  const [scrollPct, setScrollPct] = useState<number>(0);
  const [reachedBottomAfterAllRead, setReachedBottomAfterAllRead] = useState<boolean>(false);
  const [nudgeHint, setNudgeHint] = useState<boolean>(false);
  const [highlightedSectionId, setHighlightedSectionId] = useState<TwistSectionId | null>(null);

  const totalSections = TWIST_SECTION_IDS.length;
  const readCount = readSectionIds.size;
  const allSectionsRead = readCount >= totalSections;
  allSectionsReadRef.current = allSectionsRead;

  const { pct: displayPct, canConfirm } = computeTwistMandatoryProgress({
    readCount,
    totalSections,
    scrollPct,
    reachedBottom: reachedBottomAfterAllRead,
  });

  const registerSectionEl = useCallback((id: TwistSectionId, el: HTMLElement | null) => {
    sectionElsRef.current[id] = el;
  }, []);

  const latchReachedBottom = useCallback(() => {
    if (!allSectionsReadRef.current || reachedRef.current) return;
    reachedRef.current = true;
    setReachedBottomAfterAllRead(true);
    setScrollPct(100);
    setNudgeHint(false);
    setHighlightedSectionId(null);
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
    if (!reachedRef.current) {
      setScrollPct(pct);
    }
    if (reachedBottom && allSectionsReadRef.current) {
      latchReachedBottom();
    }
  }, [latchReachedBottom]);

  const handleToggleSection = useCallback(
    (id: TwistSectionId) => {
      const willOpen = !expandedIds.has(id);
      setExpandedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
      if (willOpen) {
        setReadSectionIds((prev) => {
          if (prev.has(id)) return prev;
          const next = new Set(prev);
          next.add(id);
          return next;
        });
        setHighlightedSectionId((prev) => (prev === id ? null : prev));
      }
    },
    [expandedIds],
  );

  const triggerNudge = useCallback(() => {
    if (reachedRef.current) return;
    setNudgeHint(true);
    if (!allSectionsReadRef.current) {
      const firstUnread = TWIST_SECTION_IDS.find((id) => !readSectionIds.has(id)) ?? null;
      setHighlightedSectionId(firstUnread);
      if (firstUnread) {
        sectionElsRef.current[firstUnread]?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }
    }
    if (nudgeTimerRef.current !== null) {
      window.clearTimeout(nudgeTimerRef.current);
    }
    nudgeTimerRef.current = window.setTimeout(() => {
      setNudgeHint(false);
      setHighlightedSectionId(null);
      nudgeTimerRef.current = null;
    }, 2200);
  }, [readSectionIds]);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    reachedRef.current = false;
    setExpandedIds(new Set());
    setReadSectionIds(new Set());
    setScrollPct(0);
    setReachedBottomAfterAllRead(false);
    setNudgeHint(false);
    setHighlightedSectionId(null);

    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }

    let observer: IntersectionObserver | null = null;
    const rootEl = scrollContainerRef.current;
    const sentinelEl = bottomSentinelRef.current;
    if (typeof IntersectionObserver !== 'undefined' && rootEl && sentinelEl) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting) && allSectionsReadRef.current) {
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
      if (nudgeTimerRef.current !== null) {
        window.clearTimeout(nudgeTimerRef.current);
        nudgeTimerRef.current = null;
      }
      observer?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [open, checkScrollPosition, latchReachedBottom]);

  useEffect(() => {
    if (!open) return;
    const rafId = window.requestAnimationFrame(() => {
      checkScrollPosition();
    });
    const fallbackTimer = window.setTimeout(() => {
      checkScrollPosition();
    }, 150);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(fallbackTimer);
    };
  }, [open, allSectionsRead, expandedIds, checkScrollPosition]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const handleConfirmClick = () => {
    if (!canConfirm) {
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

  const unreadCount = Math.max(0, totalSections - readCount);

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
        {/* Sticky Header (No X close button; must open all 7 dropdowns and scroll to bottom to confirm) */}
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
              請展開閱讀全部劇情與下半場規則，並滑至最底端確認
            </p>
          </div>

          {/* Live Combined Reading Progress Bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10.5px] font-mono font-bold">
              <span className={canConfirm ? 'text-emerald-300' : 'text-gold-200'}>
                {canConfirm
                  ? `已讀完畢（${totalSections}/${totalSections}）`
                  : allSectionsRead
                  ? '全部章節已展開 · 請滑到底部'
                  : `閱讀進度 · 已展開 ${readCount}/${totalSections}`}
              </span>
              <span className={`tabular-nums ${canConfirm ? 'text-emerald-300' : 'text-gold-200'}`}>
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
                  canConfirm
                    ? 'bg-gradient-to-r from-emerald-400 to-emerald-300'
                    : 'bg-gradient-to-r from-gold-500 via-amber-300 to-emerald-400'
                }`}
                style={{ width: `${displayPct}%` }}
              />
            </div>
          </div>
        </header>

        {/* Scrollable 7-Section Dropdown Story + Rules Body */}
        <div
          ref={scrollContainerRef}
          onScroll={checkScrollPosition}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 space-y-4"
        >
          <TwistRevealContent
            expandedIds={expandedIds}
            onToggleSection={handleToggleSection}
            readSectionIds={readSectionIds}
            registerSectionEl={registerSectionEl}
            highlightedSectionId={highlightedSectionId}
          />
          <div ref={bottomSentinelRef} className="h-3 w-full shrink-0" aria-hidden="true" />
        </div>

        {/* Sticky Footer with All-Read + Scroll-Locked Confirm Button */}
        <footer className="sticky bottom-0 z-10 px-4 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] border-t border-white/10 bg-[#0d0712]/95 backdrop-blur-md shrink-0 space-y-1.5">
          {!canConfirm ? (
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
                  {!allSectionsRead
                    ? nudgeHint
                      ? `尚餘 ${unreadCount} 個章節未展開閱讀（已定位至未讀章節）`
                      : `👇 請先展開閱讀全部章節（已讀 ${readCount}/${totalSections}）`
                    : nudgeHint
                    ? '已展開全部章節，請再往下滑動至最底端'
                    : `👇 全部已展開！請滑動至最底端解鎖確定（${displayPct}%）`}
                </span>
              </button>
              <p className="text-center text-[10.5px] text-[#baa6b7]">
                點開所有章節並滑動到最下方後，即可點選「確定」關閉此視窗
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
