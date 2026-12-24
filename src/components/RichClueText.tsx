import React from 'react';

export interface ClueTextSegment {
  type: 'text' | 'bold' | 'italic' | 'green';
  content: string;
}

const TOKEN_RE = /(\{\{green\|([^}]+)\}\}|\*\*([^*]+)\*\*|\*([^*\n]+)\*)/g;

/**
 * Parses lightweight inline clue formatting tags into safe React-renderable segments.
 * Supported syntax:
 * - `{{green|...}}` → bold + italic + green (#4ADE80, close to Google Sheet #34A853)
 * - `**...**` → bold
 * - `*...*` → italic
 * Plain text without markers passes through untouched.
 */
export function parseClueRichText(input: string): ClueTextSegment[] {
  if (!input) return [];
  const segments: ClueTextSegment[] = [];
  let lastIndex = 0;

  TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_RE.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: input.slice(lastIndex, match.index) });
    }
    if (match[2] !== undefined) {
      segments.push({ type: 'green', content: match[2] });
    } else if (match[3] !== undefined) {
      segments.push({ type: 'bold', content: match[3] });
    } else if (match[4] !== undefined) {
      segments.push({ type: 'italic', content: match[4] });
    }
    lastIndex = TOKEN_RE.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ type: 'text', content: input.slice(lastIndex) });
  }
  return segments;
}

/** Strips inline rich-text markers for plain-text search, comparison, or export. */
export function stripClueFormatting(input: string): string {
  return parseClueRichText(input)
    .map((s) => s.content)
    .join('');
}

export interface RichClueTextProps {
  text: string;
  className?: string;
}

export const RichClueText: React.FC<RichClueTextProps> = ({ text, className }) => {
  const segments = parseClueRichText(text);
  return (
    <span className={className}>
      {segments.map((seg, i) => {
        if (seg.type === 'green') {
          return (
            <strong
              key={i}
              className="font-extrabold italic"
              style={{ color: '#4ADE80' }}
            >
              {seg.content}
            </strong>
          );
        }
        if (seg.type === 'bold') {
          return (
            <strong key={i} className="font-extrabold text-white">
              {seg.content}
            </strong>
          );
        }
        if (seg.type === 'italic') {
          return (
            <em key={i} className="italic text-gold-100/95">
              {seg.content}
            </em>
          );
        }
        return <React.Fragment key={i}>{seg.content}</React.Fragment>;
      })}
    </span>
  );
};
