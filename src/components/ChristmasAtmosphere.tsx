import React from 'react';

interface ChristmasAtmosphereProps {
  twistUnlocked: boolean;
}

const SNOWFLAKES = [
  { left: '6%', size: 10, dur: '11s', delay: '0s', op: 0.42 },
  { left: '15%', size: 7, dur: '15s', delay: '-4s', op: 0.3 },
  { left: '24%', size: 12, dur: '13s', delay: '-7s', op: 0.36 },
  { left: '34%', size: 8, dur: '16s', delay: '-2s', op: 0.28 },
  { left: '45%', size: 11, dur: '12s', delay: '-9s', op: 0.38 },
  { left: '56%', size: 7, dur: '14s', delay: '-5s', op: 0.26 },
  { left: '67%', size: 13, dur: '17s', delay: '-11s', op: 0.34 },
  { left: '77%', size: 9, dur: '11.5s', delay: '-3s', op: 0.38 },
  { left: '86%', size: 11, dur: '15.5s', delay: '-8s', op: 0.32 },
  { left: '94%', size: 8, dur: '13.5s', delay: '-1s', op: 0.36 },
];

/**
 * Lightweight zero-image Christmas polar snowfall overlay.
 * Pre-twist: crisp silver-white snow over haunted polar pines.
 * Post-twist: glowing gold & frost-blue aurora sparkles over Santa's rehabilitation village.
 */
export const ChristmasSnowOverlay: React.FC<ChristmasAtmosphereProps> = ({ twistUnlocked }) => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Festive fairy-light glow strip along top viewport edge */}
      <div
        className={`h-1 w-full ${
          twistUnlocked
            ? 'bg-gradient-to-r from-rose-500/80 via-gold-300/90 to-sky-400/80'
            : 'bg-gradient-to-r from-emerald-600/60 via-gold-400/85 to-crimson-700/75'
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
          {twistUnlocked && idx % 3 === 0 ? '✦' : '❄'}
        </span>
      ))}
    </div>
  );
};

/** Decorative Christmas pine & bell divider */
export const ChristmasGarlandDivider: React.FC<{ twistUnlocked?: boolean }> = ({ twistUnlocked }) => (
  <div className="flex items-center gap-2.5 my-1" aria-hidden="true">
    <div
      className={`h-px flex-1 ${
        twistUnlocked
          ? 'bg-gradient-to-r from-transparent via-rose-400/55 to-gold-400/70'
          : 'bg-gradient-to-r from-transparent via-gold-500/50 to-gold-300/70'
      }`}
    />
    <span className="text-[11px] tracking-widest text-gold-300/90">
      {twistUnlocked ? '🎄 ✦ 🦌 ✦ 🛷' : '❄ 🌲 🔔 🌲 ❄'}
    </span>
    <div
      className={`h-px flex-1 ${
        twistUnlocked
          ? 'bg-gradient-to-l from-transparent via-sky-400/55 to-gold-400/70'
          : 'bg-gradient-to-l from-transparent via-gold-500/50 to-gold-300/70'
      }`}
    />
  </div>
);
