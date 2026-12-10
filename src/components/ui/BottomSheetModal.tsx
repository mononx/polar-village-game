import React, { useEffect } from 'react';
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
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        audioFX.playTick();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const handleClose = () => {
    audioFX.playTick();
    onClose();
  };

  const surfaceClass =
    variant === 'twist'
      ? 'pv-twist-card bg-gradient-to-b from-[#1e1022] to-[#110a18] border-t sm:border border-rose-400/50'
      : 'pv-gold-card bg-gradient-to-b from-[#102b21] to-[#081913] border-t sm:border border-gold-400/50';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={handleClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg max-h-[88dvh] rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col shadow-2xl pv-pop-in ${surfaceClass}`}
      >
        {/* Sticky Modal Header */}
        <div className="sticky top-0 z-10 px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 bg-black/30 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {emoji && <span className="text-xl leading-none shrink-0">{emoji}</span>}
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-gold-200 truncate">{title}</h2>
              {subtitle && <div className="text-xs text-[#c2dad0] truncate">{subtitle}</div>}
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="關閉視窗"
            className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center text-gold-200 shrink-0 active:scale-95"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="overflow-y-auto overscroll-contain px-4 py-3.5 pb-5 space-y-3 flex-1">
          {children}
        </div>

        {/* Sticky One-Thumb Bottom Close Footer */}
        <div className="shrink-0 border-t border-white/10 bg-black/35 backdrop-blur-md px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[44px] w-full rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-extrabold text-gold-200 active:scale-[0.98] transition-transform"
          >
            {closeLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
