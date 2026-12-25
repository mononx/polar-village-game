import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Search } from 'lucide-react';
import { audioFX } from '../../lib/audio';
import { PUZZLE_REGISTRY } from '../../puzzles/registry';
import { PHYSICAL_PUZZLES } from '../../data/physicalPuzzles';
import {
  inferItemEffectType,
  loadSecretItemForActivationInCloud,
  resolveEffectiveItemStatus,
  useGameItemInCloud,
} from '../../lib/itemSystem';
import { OFFICIAL_PLAYER_COUNT } from '../../lib/playerConfig';
import { isValidCardSerialFormat, normalizeCardSerial } from '../../lib/playerIdentity';
import { grantPuzzleExtensionInCloud } from '../../lib/puzzleExtensions';
import type { SnitchRosterEntry } from '../../lib/snitchSystem';
import { subscribeJailerOverview } from '../../lib/snitchSystemGm';

export interface ZaWarudoPlayerOption {
  serial: string;
  name: string;
  isBound: boolean;
}

export function resolveZaWarudoTarget(
  query: string,
  selectedSerial: string,
  allPlayers: ZaWarudoPlayerOption[],
): { ok: true; player: ZaWarudoPlayerOption } | { ok: false; error: string } {
  if (selectedSerial) {
    const picked = allPlayers.find((p) => p.serial === selectedSerial);
    if (picked) return { ok: true, player: picked };
  }

  const q = query.trim();
  if (!q) {
    return { ok: false, error: '請輸入玩家姓名或從下方清單選取玩家。' };
  }

  const lower = q.toLowerCase();
  const exactMatches = allPlayers.filter((p) => p.isBound && p.name.toLowerCase() === lower);
  if (exactMatches.length === 1) {
    return { ok: true, player: exactMatches[0] };
  }
  if (exactMatches.length > 1) {
    return { ok: false, error: '有多位同名玩家，請從下方清單點選正確編號。' };
  }

  const partialMatches = allPlayers.filter((p) => p.isBound && p.name.toLowerCase().includes(lower));
  if (partialMatches.length === 1) {
    return { ok: true, player: partialMatches[0] };
  }
  if (partialMatches.length > 1) {
    return { ok: false, error: '符合此姓名的玩家超過 1 位，請從下方清單點選正確玩家。' };
  }

  const serial = normalizeCardSerial(q);
  if (isValidCardSerialFormat(serial)) {
    const bySerial = allPlayers.find((p) => p.serial === serial);
    if (bySerial) return { ok: true, player: bySerial };
  }

  return { ok: false, error: '找不到符合該姓名的玩家，請確認玩家已完成綁定或從下方清單選取。' };
}

export interface ZaWarudoExtendPanelProps {
  grantedByLabel: string;
  serverTimeOffsetMs?: number;
  canOperate?: boolean;
}

export const ZaWarudoExtendPanel: React.FC<ZaWarudoExtendPanelProps> = ({
  grantedByLabel,
  serverTimeOffsetMs = 0,
  canOperate = true,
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

  const [playerNames, setPlayerNames] = useState<Record<string, string>>({});
  const [roster, setRoster] = useState<SnitchRosterEntry[]>([]);
  const [activePlayerCount, setActivePlayerCount] = useState<number>(OFFICIAL_PLAYER_COUNT);

  const [nameQuery, setNameQuery] = useState('');
  const [selectedSerial, setSelectedSerial] = useState('');
  const [selectedSlug, setSelectedSlug] = useState(() => puzzleOptions[0]?.slug ?? '');
  const [pinInput, setPinInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!canOperate) {
      setPlayerNames({});
      setRoster([]);
      return;
    }
    return subscribeJailerOverview({
      onConfig: (cfg) => setActivePlayerCount(cfg.playerCount),
      onExposures: () => {},
      onRoster: setRoster,
      onPlayerNames: setPlayerNames,
    });
  }, [canOperate]);

  const allPlayers = useMemo<ZaWarudoPlayerOption[]>(() => {
    const list: ZaWarudoPlayerOption[] = [];
    const total = activePlayerCount || OFFICIAL_PLAYER_COUNT;
    for (let n = 1; n <= total; n += 1) {
      const serial = String(n);
      const liveFromMap = playerNames[serial]?.trim() || '';
      const rawRosterName = roster.find((r) => r.cardSerial === serial)?.playerName?.trim() || '';
      const rosterName = rawRosterName && rawRosterName !== `村民 ${serial}` ? rawRosterName : '';
      const liveName = liveFromMap || rosterName;
      list.push({
        serial,
        name: liveName || '尚未綁定姓名',
        isBound: Boolean(liveName),
      });
    }
    return list;
  }, [activePlayerCount, playerNames, roster]);

  const filteredTargets = useMemo(() => {
    const bound: ZaWarudoPlayerOption[] = [];
    const unbound: ZaWarudoPlayerOption[] = [];
    const q = nameQuery.trim().toLowerCase();

    for (const p of allPlayers) {
      if (q) {
        const hay = `${p.serial} ${p.serial}號 ${p.isBound ? p.name : ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      if (p.isBound) {
        bound.push(p);
      } else {
        unbound.push(p);
      }
    }

    bound.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant') || Number(a.serial) - Number(b.serial));
    return { bound, unbound };
  }, [allPlayers, nameQuery]);

  useEffect(() => {
    const q = nameQuery.trim();
    if (!q) return;
    const lower = q.toLowerCase();
    const allFiltered = [...filteredTargets.bound, ...filteredTargets.unbound];
    const exactMatches = filteredTargets.bound.filter((p) => p.name.toLowerCase() === lower);
    if (exactMatches.length === 1) {
      if (selectedSerial !== exactMatches[0].serial) {
        setSelectedSerial(exactMatches[0].serial);
      }
      return;
    }
    if (allFiltered.length === 1) {
      if (selectedSerial !== allFiltered[0].serial) {
        setSelectedSerial(allFiltered[0].serial);
      }
      return;
    }
    if (selectedSerial && !allFiltered.some((p) => p.serial === selectedSerial)) {
      setSelectedSerial('');
    }
  }, [nameQuery, filteredTargets, selectedSerial]);

  const selectedEntry = useMemo(
    () => (selectedSerial ? allPlayers.find((p) => p.serial === selectedSerial) ?? null : null),
    [allPlayers, selectedSerial],
  );

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const resolved = resolveZaWarudoTarget(nameQuery, selectedSerial, allPlayers);
    if (!resolved.ok) {
      setFeedback({ ok: false, text: resolved.error });
      return;
    }
    const targetPlayer = resolved.player;
    const serial = targetPlayer.serial;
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
      const displayLabel = targetPlayer.isBound
        ? `${targetPlayer.name}（${serial} 號）`
        : `${serial} 號`;
      audioFX.playVictory();
      setFeedback({
        ok: true,
        text: `✅ 已即時為「${displayLabel}」的《${pLabel}》延長 +03:00！（玩家手機會立即同步加時）`,
      });
      setPinInput('');
      setNameQuery('');
      setSelectedSerial('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleGrant(e)} className="space-y-3 p-2 text-xs">
      <p className="text-[11px] text-[#bfd8ce] leading-relaxed">
        當玩家現場出示「N-30 砸瓦魯多」時，輸入或選擇玩家姓名與題目按下按鈕，玩家手機上的該題倒計時會<strong>即時自動 +3 分鐘</strong>（每題限用 1 次）。
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label className="space-y-1">
          <span className="block text-[11px] font-bold text-gold-200">玩家姓名（輸入搜尋）</span>
          <div className="relative">
            <Search
              className="w-4 h-4 text-[#8aa69a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={nameQuery}
              onChange={(e) => {
                setNameQuery(e.target.value);
                setFeedback(null);
              }}
              placeholder="輸入玩家姓名（例如：小明）"
              autoComplete="off"
              className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-black/45 border border-gold-400/40 text-xs font-bold text-white placeholder:text-[#6f8f82] outline-none focus:border-gold-300"
            />
          </div>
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
        <span className="block text-[11px] font-bold text-gold-200">
          選擇玩家清單（已綁定 {filteredTargets.bound.length} 人）
        </span>
        <select
          aria-label="選擇加時玩家"
          value={selectedSerial}
          onChange={(e) => {
            audioFX.playTick();
            setSelectedSerial(e.target.value);
            setFeedback(null);
          }}
          className="w-full min-h-[42px] px-3 rounded-xl bg-[#071811] border border-gold-400/40 text-xs font-bold text-white outline-none focus:border-gold-300"
        >
          <option value="">— 請選擇玩家姓名 —</option>
          {filteredTargets.bound.length > 0 && (
            <optgroup label="已綁定玩家（顯示姓名）">
              {filteredTargets.bound.map((p) => (
                <option key={p.serial} value={p.serial}>
                  {p.name}（{p.serial} 號）
                </option>
              ))}
            </optgroup>
          )}
          {filteredTargets.unbound.length > 0 && (
            <optgroup label="尚未綁定編號">
              {filteredTargets.unbound.map((p) => (
                <option key={p.serial} value={p.serial}>
                  {p.serial} 號（尚未綁定姓名）
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>

      {selectedEntry && (
        <div className="rounded-xl bg-emerald-950/45 border border-emerald-400/40 px-3 py-2 text-[11px] font-bold text-emerald-100">
          將加時對象：{selectedEntry.isBound ? `${selectedEntry.name}（${selectedEntry.serial} 號）` : `${selectedEntry.serial} 號`}
        </div>
      )}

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
