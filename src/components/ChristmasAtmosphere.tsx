import React from 'react';

interface ChristmasAtmosphereProps {
  twistUnlocked: boolean;
}

const SNOWFLAKES = [
  { left: '7%', size: 8, dur: '13s', delay: '0s', op: 0.32 },
  { left: '17%', size: 6, dur: '17s', delay: '-4s', op: 0.22 },
  { left: '28%', size: 10, dur: '15s', delay: '-7s', op: 0.28 },
  { left: '41%', size: 7, dur: '18s', delay: '-2s', op: 0.2 },
  { left: '54%', size: 9, dur: '14s', delay: '-9s', op: 0.28 },
  { left: '68%', size: 6, dur: '16s', delay: '-5s', op: 0.22 },
  { left: '79%', size: 10, dur: '19s', delay: '-11s', op: 0.26 },
  { left: '91%', size: 7, dur: '13.5s', delay: '-3s', op: 0.3 },
];

/**
 * Lightweight zero-image Christmas polar snowfall overlay.
 * Pre-twist: restrained crisp silver-frost snow over frosted pines.
 * Post-twist: glowing gold & frost-blue aurora sparks over Santa's rehabilitation village.
 */
export const ChristmasSnowOverlay: React.FC<ChristmasAtmosphereProps> = ({ twistUnlocked }) => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Calibrated brass / aurora hairline crown along top viewport edge */}
      <div
        className={`h-[2px] w-full ${
          twistUnlocked
            ? 'bg-gradient-to-r from-rose-500/80 via-gold-300/95 to-sky-400/85'
            : 'bg-gradient-to-r from-emerald-500/40 via-gold-400/85 to-crimson-700/65'
        }`}
      />
      {SNOWFLAKES.map((f, idx) => (
        <span
          key={idx}
          className={`pv-snowflake absolute -top-6 ${
            twistUnlocked
              ? idx % 3 === 0
                ? 'text-gold-300'
                : idx % 3 === 1
                ? 'text-sky-200'
                : 'text-rose-200'
              : idx % 4 === 0
              ? 'text-gold-200'
              : 'text-sky-100'
          }`}
          style={{
            left: f.left,
            fontSize: `${f.size}px`,
            opacity: f.op,
            animationDuration: f.dur,
            animationDelay: f.delay,
          }}
        >
          {twistUnlocked && idx % 3 === 0 ? '✦' : '·'}
        </span>
      ))}
    </div>
  );
};

/** Engraved Brass North-Star & Pine Filigree Divider (zero OS-emoji jitter) */
export const ChristmasGarlandDivider: React.FC<{ twistUnlocked?: boolean }> = ({ twistUnlocked }) => (
  <div className="flex items-center gap-3 my-1.5" aria-hidden="true">
    <div
      className={`h-px flex-1 ${
        twistUnlocked
          ? 'bg-gradient-to-r from-transparent via-rose-400/50 to-gold-400/70'
          : 'bg-gradient-to-r from-transparent via-gold-500/40 to-gold-300/70'
      }`}
    />
    <svg
      width="44"
      height="14"
      viewBox="0 0 44 14"
      fill="none"
      className={twistUnlocked ? 'text-gold-300' : 'text-gold-300/90'}
    >
      <circle cx="5" cy="7" r="1.4" fill="currentColor" opacity="0.65" />
      <path d="M10 7H15.5" stroke="currentColor" strokeWidth="1" strokeOpacity="0.45" />
      <path
        d="M22 1.2L23.5 5.3L27.6 7L23.5 8.7L22 12.8L20.5 8.7L16.4 7L20.5 5.3L22 1.2Z"
        fill="currentColor"
      />
      <path d="M28.5 7H34" stroke="currentColor" strokeWidth="1" strokeOpacity="0.45" />
      <circle cx="39" cy="7" r="1.4" fill="currentColor" opacity="0.65" />
    </svg>
    <div
      className={`h-px flex-1 ${
        twistUnlocked
          ? 'bg-gradient-to-l from-transparent via-sky-400/50 to-gold-400/70'
          : 'bg-gradient-to-l from-transparent via-gold-500/40 to-gold-300/70'
      }`}
    />
  </div>
);
