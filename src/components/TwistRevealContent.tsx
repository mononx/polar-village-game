import React from 'react';
import {
  TWIST_REVEAL_CHAPTERS,
  TWIST_REVEAL_CLOSING,
  TWIST_REVEAL_FACTIONS,
  TWIST_REVEAL_RULES,
  TWIST_REVEAL_RULES_INTRO,
} from '../data/twistRevealCopy';

export interface TwistRevealContentProps {
  onOpenRules?: () => void;
}

export const TwistRevealContent: React.FC<TwistRevealContentProps> = ({ onOpenRules }) => {
  return (
    <div className="space-y-4">
      {/* Part 1 Divider */}
      <div className="flex items-center gap-2 px-0.5">
        <span className="text-[11px] font-mono font-extrabold tracking-[0.12em] text-gold-300/95 shrink-0">
          📖 第一部分：記憶復甦・山村真相
        </span>
        <span className="flex-1 pv-gold-divider" aria-hidden="true" />
      </div>

      {/* Part 1: Three Story Cards */}
      <div className="space-y-3">
        {TWIST_REVEAL_CHAPTERS.map((chapter, idx) => (
          <article
            key={chapter.id}
            className={`rounded-2xl pv-twist-well border-l-2 ${chapter.accentBorderClass} p-4 space-y-2.5`}
          >
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-gold-400/20 border border-gold-400/50 text-gold-200 font-mono text-[10.5px] font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                {idx + 1}
              </span>
              <h3 className={`font-serif text-[14.5px] font-extrabold leading-snug ${chapter.titleClass}`}>
                {chapter.title}
              </h3>
            </div>

            <div className="space-y-2.5 text-[13.5px] leading-[1.8] text-[#f5edf3]">
              {chapter.paragraphs.map((para, pIdx) => (
                <p key={pIdx}>{para}</p>
              ))}
            </div>

            {chapter.climaxQuote && (
              <blockquote className="mt-1 rounded-xl bg-gradient-to-r from-crimson-900/90 via-[#4a1228]/90 to-crimson-950/90 border border-gold-400/60 px-3.5 py-3 shadow-lg">
                <p className="font-serif text-[14px] font-extrabold leading-relaxed text-gold-200 text-center tracking-wide">
                  「{chapter.climaxQuote}」
                </p>
              </blockquote>
            )}
          </article>
        ))}
      </div>

      {/* Part 2 Divider */}
      <div className="flex items-center gap-2 pt-2 px-0.5">
        <span className="text-[11px] font-mono font-extrabold tracking-[0.12em] text-gold-300/95 shrink-0">
          ⚖️ 第二部分：下半場規則梗概
        </span>
        <span className="flex-1 pv-gold-divider" aria-hidden="true" />
      </div>

      <p className="rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 text-[13px] leading-[1.75] text-[#eadde7]">
        {TWIST_REVEAL_RULES_INTRO}
      </p>

      {/* Part 2: Four Numbered Rule Cards */}
      <div className="space-y-3">
        {TWIST_REVEAL_RULES.map((rule) => (
          <section
            key={rule.number}
            className="rounded-2xl pv-twist-card p-4 space-y-2.5"
          >
            <div className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-full bg-gold-400/20 border border-gold-400/60 text-gold-200 font-mono text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                {rule.number}
              </span>
              <h3 className="font-serif text-[14px] font-extrabold text-gold-200 leading-snug">
                {rule.number}. {rule.title}
              </h3>
            </div>

            {rule.lead && (
              <p className="text-[13px] leading-[1.75] text-[#f0e4ed]">{rule.lead}</p>
            )}

            {rule.showFactions && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
                {TWIST_REVEAL_FACTIONS.map((fac) => (
                  <div
                    key={fac.id}
                    className={`rounded-2xl p-3.5 space-y-1.5 border ${
                      fac.id === 'red'
                        ? 'bg-crimson-900/80 border-rose-400/55'
                        : 'bg-navy-900/85 border-sky-400/55'
                    }`}
                  >
                    <div
                      className={`font-serif text-[13.5px] font-extrabold leading-snug ${
                        fac.id === 'red' ? 'text-rose-200' : 'text-sky-200'
                      }`}
                    >
                      {fac.emoji} {fac.title}
                    </div>
                    <p
                      className={`text-[12.5px] leading-relaxed ${
                        fac.id === 'red' ? 'text-rose-100/95' : 'text-sky-100/95'
                      }`}
                    >
                      {fac.body}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {rule.paragraphs && rule.paragraphs.length > 0 && (
              <div className="space-y-2 text-[13px] leading-[1.75] text-[#f0e4ed]">
                {rule.paragraphs.map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
              </div>
            )}

            {rule.bullets && rule.bullets.length > 0 && (
              <ul className="space-y-2">
                {rule.bullets.map((b, idx) => (
                  <li
                    key={idx}
                    className={`rounded-xl border px-3 py-2.5 space-y-1 ${
                      idx === 0
                        ? 'bg-white/[0.04] border-gold-400/30'
                        : 'bg-navy-950/75 border-sky-400/40'
                    }`}
                  >
                    <div
                      className={`text-[12.5px] font-extrabold ${
                        idx === 0 ? 'text-gold-200' : 'text-sky-200'
                      }`}
                    >
                      • {b.label}
                    </div>
                    <p className="text-[12.5px] leading-[1.75] text-[#eef4f8]">{b.body}</p>
                  </li>
                ))}
              </ul>
            )}

            {rule.warningHighlight && (
              <div className="rounded-xl bg-amber-950/65 border border-amber-400/60 px-3.5 py-2.5">
                <p className="text-[12.5px] font-bold leading-[1.75] text-amber-100">
                  ⚠️ {rule.warningHighlight}
                </p>
              </div>
            )}
          </section>
        ))}
      </div>

      {/* Closing Call-to-Action Card */}
      <div className="rounded-2xl bg-gradient-to-br from-[#2a1529] via-[#1c1020] to-[#111c2b] border border-gold-400/65 p-4 shadow-lg">
        <p className="text-[13.5px] font-bold leading-[1.8] text-gold-100">
          {TWIST_REVEAL_CLOSING}
        </p>
      </div>

      {onOpenRules && (
        <button
          type="button"
          onClick={onOpenRules}
          className="w-full min-h-[44px] py-2.5 px-3 rounded-xl pv-btn-ghost font-extrabold text-xs flex items-center justify-center gap-1.5"
        >
          🎒 查看據點投幣效率表與下半場規則
        </button>
      )}
    </div>
  );
};
