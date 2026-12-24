import React, { useMemo, useState } from 'react';
import { Clock } from 'lucide-react';
import { audioFX } from '../../lib/audio';
import { PUZZLE_REGISTRY } from '../../puzzles/registry';
import { PHYSICAL_PUZZLES } from '../../data/physicalPuzzles';
import {
  inferItemEffectType,
  loadSecretItemForActivationInCloud,
  resolveEffectiveItemStatus,
  useGameItemInCloud,
} from '../../lib/itemSystem';
import { grantPuzzleExtensionInCloud } from '../../lib/puzzleExtensions';
import { normalizeCardSerial, isValidCardSerialFormat } from '../../lib/playerIdentity';

export interface ZaWarudoExtendPanelProps {
  grantedByLabel: string;
  serverTimeOffsetMs?: number;
}

export const ZaWarudoExtendPanel: React.FC<ZaWarudoExtendPanelProps> = ({
  grantedByLabel,
  serverTimeOffsetMs = 0,
}) => {
  const puzzleOptions = useMemo(() => {
    const items: { slug: string; label: string }[] = [];
    for (const p of PUZZLE_REGISTRY) {
      items.push({ slug: p.slug, label: `[網頁] ${p.code}・${p.title}` });
    }
    for (const p of PHYSICAL_PUZZLES) {
      items.push({ slug: p.slug, label: `[實體] ${p.code}・${p.title}` });
    }
    return items;
  }, []);

  const [cardInput, setCardInput] = useState('');
  const [selectedSlug, setSelectedSlug] = useState(() => puzzleOptions[0]?.slug ?? '');
  const [pinInput, setPinInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const serial = normalizeCardSerial(cardInput);
    if (!isValidCardSerialFormat(serial)) {
      setFeedback({ ok: false, text: '請輸入有效玩家數字編號（例如 5）。' });
      return;
    }
    if (!selectedSlug) {
      setFeedback({ ok: false, text: '請選擇該玩家正在解的題目。' });
      return;
    }

    audioFX.unlock();
    setBusy(true);
    setFeedback(null);
    const now = Date.now() + serverTimeOffsetMs;

    try {
      let verifiedPin: string | undefined;
      const cleanPin = pinInput.trim();
      if (cleanPin) {
        const loadRes = await loadSecretItemForActivationInCloud({
          secretPin: cleanPin,
          isGmStaff: true,
          nowMs: now,
        });
        if (!loadRes.ok) {
          audioFX.playError();
          setFeedback({ ok: false, text: loadRes.error });
          return;
        }
        if (inferItemEffectType(loadRes.item) !== 'extend_puzzle_3m') {
          audioFX.playError();
          setFeedback({ ok: false, text: '此私密核銷碼不是「N-30 砸瓦魯多」道具卡。' });
          return;
        }
        if (resolveEffectiveItemStatus(loadRes.item, now) !== 'valid') {
          audioFX.playError();
          setFeedback({ ok: false, text: '此「N-30 砸瓦魯多」卡片已失效或次數已用盡。' });
          return;
        }
        const useRes = await useGameItemInCloud({
          itemId: loadRes.item.id,
          actorName: grantedByLabel,
          isGmStaff: true,
          targetMode: 'self_or_field',
          faceToFaceConfirmed: true,
          nowMs: now,
        });
        if (!useRes.ok) {
          audioFX.playError();
          setFeedback({ ok: false, text: useRes.error });
          return;
        }
        verifiedPin = useRes.item.id;
      }

      const grantRes = await grantPuzzleExtensionInCloud({
        cardSerial: serial,
        puzzleSlug: selectedSlug,
        grantedBy: grantedByLabel,
        itemPin: verifiedPin,
        nowMs: now,
      });
      if (!grantRes.ok) {
        audioFX.playError();
        setFeedback({ ok: false, text: grantRes.error });
        return;
      }

      const pLabel = puzzleOptions.find((o) => o.slug === selectedSlug)?.label ?? selectedSlug;
      audioFX.playVictory();
      setFeedback({
        ok: true,
        text: `✅ 已即時為「${serial} 號」的《${pLabel}》延長 +03:00！（玩家手機會立即同步加時）`,
      });
      setPinInput('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleGrant(e)} className="space-y-3 p-2 text-xs">
      <p className="text-[11px] text-[#bfd8ce] leading-relaxed">
        當玩家現場出示「N-30 砸瓦魯多」時，輸入編號與題目按下按鈕，玩家手機上的該題倒計時會<strong>即時自動 +3 分鐘</strong>（每題限用 1 次）。
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label className="space-y-1">
          <span className="block text-[11px] font-bold text-gold-200">玩家數字編號</span>
          <input
            type="text"
            inputMode="numeric"
            value={cardInput}
            onChange={(e) => setCardInput(e.target.value)}
            placeholder="例如：5"
            className="w-full min-h-[42px] px-3 rounded-xl bg-black/45 border border-gold-400/40 font-mono text-sm text-white placeholder:text-[#6f8f82] outline-none focus:border-gold-300"
          />
        </label>

        <label className="space-y-1">
          <span className="block text-[11px] font-bold text-gold-200">N-30 私碼（選填，填寫會自動扣次）</span>
          <input
            type="text"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="可留空直接放行加時"
            autoComplete="off"
            spellCheck={false}
            className="w-full min-h-[42px] px-3 rounded-xl bg-black/45 border border-white/20 font-mono text-xs text-gold-100 placeholder:text-[#6f8f82] outline-none focus:border-gold-300"
          />
        </label>
      </div>

      <label className="block space-y-1">
        <span className="block text-[11px] font-bold text-gold-200">選擇正在解的題目</span>
        <select
          value={selectedSlug}
          onChange={(e) => setSelectedSlug(e.target.value)}
          className="w-full min-h-[42px] px-3 rounded-xl bg-[#071811] border border-gold-400/40 text-xs font-bold text-white outline-none focus:border-gold-300"
        >
          {puzzleOptions.map((opt) => (
            <option key={opt.slug} value={opt.slug}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>

      <button
        type="submit"
        disabled={busy}
        className="w-full min-h-[46px] rounded-xl pv-btn-brass text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
      >
        <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{busy ? '加時同步中…' : '立即為該玩家加時 +3 分鐘（砸瓦魯多）'}</span>
      </button>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-3 py-2.5 text-xs font-bold border leading-relaxed ${
            feedback.ok
              ? 'bg-emerald-950/75 border-emerald-400/55 text-emerald-100'
              : 'bg-crimson-900/80 border-rose-400/60 text-rose-100'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </form>
  );
};
