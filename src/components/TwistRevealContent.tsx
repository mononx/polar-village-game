import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { audioFX } from '../lib/audio';
import {
  TWIST_REVEAL_CHAPTERS,
  TWIST_REVEAL_CLOSING,
  TWIST_REVEAL_FACTIONS,
  TWIST_REVEAL_RULES,
  TWIST_REVEAL_RULES_INTRO,
  TWIST_SECTION_IDS,
  type TwistSectionId,
} from '../data/twistRevealCopy';

export interface TwistRevealContentProps {
  onOpenRules?: () => void;
  /** Optional controlled expanded set (if omitted, manages internal state starting all collapsed) */
  expandedIds?: ReadonlySet<TwistSectionId>;
  onToggleSection?: (id: TwistSectionId) => void;
  /** When provided, displays 「待展開」 / 「✓ 已讀」 status badges per dropdown (mandatory modal mode) */
  readSectionIds?: ReadonlySet<TwistSectionId>;
  /** Optional callback to register each section's root DOM element (for scrolling to first unread item) */
  registerSectionEl?: (id: TwistSectionId, el: HTMLElement | null) => void;
  /** Optional section ID to briefly highlight when nudged */
  highlightedSectionId?: TwistSectionId | null;
}

interface TwistDropdownItemProps {
  id: TwistSectionId;
  as?: 'article' | 'section';
  number: number;
  title: string;
  isOpen: boolean;
  onToggle: (id: TwistSectionId) => void;
  showReadBadge: boolean;
  isRead: boolean;
  isHighlighted: boolean;
  accentBorderClass: string;
  titleClass: string;
  badgeClass: string;
  chevronClass: string;
  containerClass: string;
  registerSectionEl?: (id: TwistSectionId, el: HTMLElement | null) => void;
  children: React.ReactNode;
}

const TwistDropdownItem: React.FC<TwistDropdownItemProps> = ({
  id,
  as = 'article',
  number,
  title,
  isOpen,
  onToggle,
  showReadBadge,
  isRead,
  isHighlighted,
  accentBorderClass,
  titleClass,
  badgeClass,
  chevronClass,
  containerClass,
  registerSectionEl,
  children,
}) => {
  const Tag = as;
  return (
    <Tag
      ref={(el: HTMLElement | null) => registerSectionEl?.(id, el)}
      className={`rounded-2xl border-l-2 ${accentBorderClass} ${containerClass} overflow-hidden transition-all ${
        isHighlighted ? 'ring-2 ring-amber-400/80 shadow-[0_0_24px_rgba(251,191,36,0.28)]' : ''
      }`}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => onToggle(id)}
        className="w-full min-h-[52px] px-3.5 py-3 flex items-center justify-between gap-2.5 text-left active:bg-white/[0.04] transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className={`w-6 h-6 rounded-full border font-mono text-[11px] font-extrabold flex items-center justify-center shrink-0 tabular-nums ${badgeClass}`}
          >
            {number}
          </span>
          <span className={`font-serif text-[14px] font-extrabold leading-snug ${titleClass}`}>
            {title}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {showReadBadge && (
            <span
              className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold whitespace-nowrap ${
                isRead
                  ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                  : 'bg-amber-500/12 border-amber-400/40 text-amber-200/90'
              }`}
            >
              {isRead ? (
                <span>✓ 已讀</span>
              ) : (
                <span>待展開</span>
              )}
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 shrink-0 transition-transform duration-200 ${chevronClass} ${
              isOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </div>
      </button>

      {isOpen && (
        <div className="px-4 pb-4 pt-3 border-t border-white/10 space-y-2.5">
          {children}
        </div>
      )}
    </Tag>
  );
};

export const TwistRevealContent: React.FC<TwistRevealContentProps> = ({
  onOpenRules,
  expandedIds,
  onToggleSection,
  readSectionIds,
  registerSectionEl,
  highlightedSectionId = null,
}) => {
  const [localExpanded, setLocalExpanded] = useState<Set<TwistSectionId>>(() => new Set());

  const activeExpanded = expandedIds ?? localExpanded;
  const isMandatoryMode = Boolean(readSectionIds);
  const allExpanded = TWIST_SECTION_IDS.every((id) => activeExpanded.has(id));

  const handleToggle = (id: TwistSectionId) => {
    try {
      audioFX.playTick();
    } catch {
      // ignore autoplay restrictions
    }
    if (onToggleSection) {
      onToggleSection(id);
      return;
    }
    setLocalExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleAll = () => {
    try {
      audioFX.playTick();
    } catch {
      // ignore autoplay restrictions
    }
    if (allExpanded) {
      setLocalExpanded(new Set());
    } else {
      setLocalExpanded(new Set(TWIST_SECTION_IDS));
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Top Helper Strip */}
      {isMandatoryMode ? (
        <div className="rounded-xl bg-amber-950/45 border border-amber-400/35 px-3 py-2 text-[11.5px] font-bold text-amber-100/95 leading-snug">
          點選下方 7 個章節展開閱讀（每開一項會標記「✓ 已讀」）
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 px-0.5">
          <p className="text-[11px] text-[#d3c1cf]">
            點選以下項目展開閱讀
          </p>
          <button
            type="button"
            onClick={handleToggleAll}
            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/15 text-[11px] font-bold text-gold-200 transition-colors active:scale-95"
          >
            {allExpanded ? '全部收合' : '全部展開'}
          </button>
        </div>
      )}

      {/* Part 1 Divider */}
      <div className="flex items-center gap-2 px-0.5">
        <span className="text-[11px] font-mono font-extrabold tracking-[0.12em] text-gold-300/95 shrink-0">
          📖 第一部分：記憶復甦・山村真相
        </span>
        <span className="flex-1 pv-gold-divider" aria-hidden="true" />
      </div>

      {/* Part 1: Three Collapsible Story Cards */}
      <div className="space-y-2.5">
        {TWIST_REVEAL_CHAPTERS.map((chapter, idx) => {
          const id: TwistSectionId = chapter.id;
          const isOpen = activeExpanded.has(id);
          const isRead = readSectionIds ? readSectionIds.has(id) : false;
          return (
            <TwistDropdownItem
              key={chapter.id}
              id={id}
              as="article"
              number={idx + 1}
              title={chapter.title}
              isOpen={isOpen}
              onToggle={handleToggle}
              showReadBadge={isMandatoryMode}
              isRead={isRead}
              isHighlighted={highlightedSectionId === id}
              accentBorderClass={chapter.accentBorderClass}
              titleClass={chapter.titleClass}
              badgeClass="bg-gold-400/20 border-gold-400/50 text-gold-200"
              chevronClass={chapter.titleClass}
              containerClass={isOpen ? 'pv-twist-card' : 'pv-twist-well'}
              registerSectionEl={registerSectionEl}
            >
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

              {chapter.afterClimaxParagraphs && chapter.afterClimaxParagraphs.length > 0 && (
                <div className="space-y-2.5 text-[13.5px] leading-[1.8] text-[#f5edf3]">
                  {chapter.afterClimaxParagraphs.map((para, pIdx) => (
                    <p key={pIdx}>{para}</p>
                  ))}
                </div>
              )}
            </TwistDropdownItem>
          );
        })}
      </div>

      {/* Part 2 Divider */}
      <div className="flex items-center gap-2 pt-1.5 px-0.5">
        <span className="text-[11px] font-mono font-extrabold tracking-[0.12em] text-gold-300/95 shrink-0">
          ⚖️ 第二部分：下半場規則梗概
        </span>
        <span className="flex-1 pv-gold-divider" aria-hidden="true" />
      </div>

      <p className="rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 text-[13px] leading-[1.75] text-[#eadde7]">
        {TWIST_REVEAL_RULES_INTRO}
      </p>

      {/* Part 2: Four Collapsible Numbered Rule Cards */}
      <div className="space-y-2.5">
        {TWIST_REVEAL_RULES.map((rule) => {
          const id = `rule${rule.number}` as TwistSectionId;
          const isOpen = activeExpanded.has(id);
          const isRead = readSectionIds ? readSectionIds.has(id) : false;
          return (
            <TwistDropdownItem
              key={rule.number}
              id={id}
              as="section"
              number={rule.number}
              title={`${rule.number}. ${rule.title}`}
              isOpen={isOpen}
              onToggle={handleToggle}
              showReadBadge={isMandatoryMode}
              isRead={isRead}
              isHighlighted={highlightedSectionId === id}
              accentBorderClass={rule.number === 1 ? 'border-l-sky-400' : rule.number === 4 ? 'border-l-amber-400' : 'border-l-gold-400'}
              titleClass="text-gold-200"
              badgeClass="bg-gold-400/20 border-gold-400/60 text-gold-200"
              chevronClass="text-gold-300"
              containerClass={isOpen ? 'pv-twist-card' : 'pv-twist-well'}
              registerSectionEl={registerSectionEl}
            >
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
            </TwistDropdownItem>
          );
        })}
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
