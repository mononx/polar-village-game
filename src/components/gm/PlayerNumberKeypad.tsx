import React from 'react';
import { Delete, CornerDownLeft } from 'lucide-react';
import { audioFX } from '../../lib/audio';

export interface PlayerNumberKeypadProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  submitLabel?: string;
  maxDigits?: number;
  disabled?: boolean;
  quickNumbers?: string[];
  onQuickPick?: (serial: string) => void;
}

/**
 * Thumb-friendly 3x4 keypad for outdoor staff so they can punch in player numbers (1–50)
 * one-handed without triggering or fighting the mobile OS keyboard.
 */
export const PlayerNumberKeypad: React.FC<PlayerNumberKeypadProps> = ({
  value,
  onChange,
  onSubmit,
  submitLabel = '加入',
  maxDigits = 2,
  disabled = false,
  quickNumbers,
  onQuickPick,
}) => {
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  const handleDigit = (d: string) => {
    if (disabled) return;
    audioFX.playTick();
    const cleaned = value.replace(/\D/g, '');
    if (cleaned.length >= maxDigits) return;
    const next = cleaned === '0' ? d : `${cleaned}${d}`;
    onChange(next);
  };

  const handleBackspace = () => {
    if (disabled) return;
    audioFX.playTick();
    onChange(value.slice(0, -1));
  };

  const handleClear = () => {
    if (disabled) return;
    audioFX.playTick();
    onChange('');
  };

  const handleConfirm = () => {
    if (disabled || !value.trim()) return;
    audioFX.playTick();
    onSubmit();
  };

  return (
    <div className="rounded-xl pv-well border border-gold-500/30 p-2.5 space-y-2 select-none">
      {quickNumbers && quickNumbers.length > 0 && onQuickPick && (
        <div className="flex flex-wrap gap-1.5 pb-1 border-b border-white/10">
          {quickNumbers.map((serial) => (
            <button
              key={serial}
              type="button"
              disabled={disabled}
              onClick={() => {
                audioFX.playTick();
                onQuickPick(serial);
              }}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-gold-500/15 hover:bg-gold-500/25 border border-gold-400/40 font-mono text-xs font-extrabold text-gold-200 active:scale-95 transition-transform disabled:opacity-45"
            >
              #{serial}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-1.5">
        {digits.map((d) => (
          <button
            key={d}
            type="button"
            disabled={disabled}
            onClick={() => handleDigit(d)}
            className="min-h-[46px] rounded-xl bg-pine-950/90 hover:bg-pine-900 border border-white/15 font-mono text-lg font-extrabold text-white active:scale-95 transition-transform disabled:opacity-45"
          >
            {d}
          </button>
        ))}

        <button
          type="button"
          disabled={disabled || !value}
          onClick={handleBackspace}
          onDoubleClick={handleClear}
          aria-label="退格"
          className="min-h-[46px] rounded-xl bg-pine-950/75 hover:bg-pine-900 border border-white/15 text-xs font-bold text-[#c7ddd3] flex items-center justify-center gap-1 active:scale-95 transition-transform disabled:opacity-40"
        >
          <Delete className="w-4 h-4" aria-hidden="true" />
          <span>退格</span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => handleDigit('0')}
          className="min-h-[46px] rounded-xl bg-pine-950/90 hover:bg-pine-900 border border-white/15 font-mono text-lg font-extrabold text-white active:scale-95 transition-transform disabled:opacity-45"
        >
          0
        </button>

        <button
          type="button"
          disabled={disabled || !value.trim()}
          onClick={handleConfirm}
          className="min-h-[46px] rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1 active:scale-95 transition-transform disabled:opacity-40"
        >
          <CornerDownLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{submitLabel}</span>
        </button>
      </div>
    </div>
  );
};
