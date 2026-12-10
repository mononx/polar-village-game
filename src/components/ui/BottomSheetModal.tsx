import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { audioFX } from '../../lib/audio';

export interface BottomSheetModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  emoji?: string;
  variant?: 'gold' | 'twist';
  closeLabel?: string;
  children: React.ReactNode;
}

export const BottomSheetModal: React.FC<BottomSheetModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  emoji,
  variant = 'gold',
  closeLabel = '關閉',
  children,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    const prevActive = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    if (sheetRef.current && !sheetRef.current.contains(document.activeElement)) {
      sheetRef.current.focus();
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        audioFX.playTick();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (prevActive && typeof prevActive.focus === 'function') {
        prevActive.focus();
      }
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const handleClose = () => {
    audioFX.playTick();
    onClose();
  };

  const surfaceClass =
    variant === 'twist'
      ? 'pv-twist-card bg-gradient-to-b from-[#1e1024] to-[#100916] border-t border-x-0 border-b-0 sm:border border-rose-400/45'
      : 'pv-gold-card bg-gradient-to-b from-[#112c22] to-[#071711] border-t border-x-0 border-b-0 sm:border border-gold-400/45';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={handleClose}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        ref={sheetRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg max-h-[89dvh] rounded-t-[26px] sm:rounded-3xl overflow-hidden flex flex-col shadow-[0_24px_64px_rgba(0,0,0,0.65)] pv-sheet-in focus:outline-none ${surfaceClass}`}
      >
        {/* Mobile grab-handle indicator */}
        <div className="sm:hidden flex justify-center pt-2 pb-0.5 bg-black/25 shrink-0" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-gold-300/30" />
        </div>

        {/* Sticky Modal Header */}
        <div className="sticky top-0 z-10 px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2.5 bg-black/25 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {emoji && (
              <span className="w-9 h-9 rounded-xl bg-white/[0.06] border border-gold-400/25 flex items-center justify-center text-lg leading-none shrink-0">
                {emoji}
              </span>
            )}
            <div className="min-w-0">
              <h2 className="font-serif text-[17px] font-extrabold text-gold-200 tracking-wide truncate">
                {title}
              </h2>
              {subtitle && <div className="text-[11px] text-[#bfd7cd] truncate mt-0.5">{subtitle}</div>}
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="關閉視窗"
            className="w-11 h-11 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/15 flex items-center justify-center text-gold-200 shrink-0 active:scale-95 transition-transform"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="overflow-y-auto overscroll-contain px-4 py-4 pb-5 space-y-3.5 flex-1">
          {children}
        </div>

        {/* Sticky One-Thumb Bottom Close Footer */}
        <div className="shrink-0 border-t border-white/10 bg-black/30 backdrop-blur-md px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[46px] w-full rounded-xl pv-btn-ghost text-sm font-extrabold"
          >
            {closeLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
