import React from 'react';
import { Pencil } from 'lucide-react';
import { useSiteCopy } from '../context/SiteCopyContext';
import { audioFX } from '../lib/audio';

export interface EditableTextProps {
  copyKey: string;
  fallback: string;
  as?: 'fragment' | 'span' | 'div' | 'p' | 'h1' | 'h2' | 'h3';
  className?: string;
}

export const EditableText: React.FC<EditableTextProps> = ({
  copyKey,
  fallback,
  as = 'fragment',
  className = '',
}) => {
  const { getText, canEdit, editMode, openKeyEditor } = useSiteCopy();
  const value = getText(copyKey, fallback);
  const inlineActive = canEdit && editMode;

  if (!inlineActive) {
    if (as === 'fragment') return <>{value}</>;
    const Tag = as;
    return <Tag className={className || undefined}>{value}</Tag>;
  }

  const handleActivate = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    audioFX.playTick();
    openKeyEditor(copyKey);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      handleActivate(e);
    }
  };

  const editStyle =
    'cursor-pointer rounded-md border border-dashed border-gold-300/85 bg-gold-400/15 px-1 -mx-1 hover:bg-gold-400/25 transition-colors inline-block max-w-full';

  if (as === 'fragment' || as === 'span') {
    return (
      <span
        role="button"
        tabIndex={0}
        title={`點擊編輯文案 (${copyKey})`}
        onClick={handleActivate}
        onKeyDown={handleKeyDown}
        className={`${className} ${editStyle}`.trim()}
      >
        {value}
        <Pencil className="inline-block w-3 h-3 ml-1 text-gold-300 align-baseline shrink-0" aria-hidden="true" />
      </span>
    );
  }

  const Tag = as;
  return (
    <Tag
      role="button"
      tabIndex={0}
      title={`點擊編輯文案 (${copyKey})`}
      onClick={handleActivate}
      onKeyDown={handleKeyDown}
      className={`${className} ${editStyle}`.trim()}
    >
      {value}
      <Pencil className="inline-block w-3 h-3 ml-1 text-gold-300 align-baseline shrink-0" aria-hidden="true" />
    </Tag>
  );
};
