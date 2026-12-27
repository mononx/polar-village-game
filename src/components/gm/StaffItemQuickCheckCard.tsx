import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { audioFX } from '../../lib/audio';
import {
  inferItemEffectType,
  normalizeItemId,
  resolveEffectiveItemStatus,
  type GameItemRecord,
} from '../../lib/itemSystem';
import {
  lookupItemByPublicCodeForStaff,
  setGameItemStatusInCloud,
} from '../../lib/itemSystemGm';
import { ZaWarudoExtendPanel } from './ZaWarudoExtendPanel';

export interface StaffItemQuickCheckCardProps {
  syncConfigured?: boolean;
  canOperate: boolean;
  serverTimeOffsetMs?: number;
  externalCode?: string;
  externalScanTick?: number;
  grantedByLabel?: string;
  showEmbeddedZaWarudo?: boolean;
  onToast?: (msg: string) => void;
}

function formatClockHMS(ms: number | null): string {
  if (!ms || !Number.isFinite(ms)) return '未使用過';
  return new Date(ms).toTimeString().slice(0, 8);
}

/**
 * Lightweight item public-code lookup & void card shared by GM, Staff, and Jailer.
 * Supports external scan triggers and an optional embedded Za Warudo manual fallback panel.
 */
export const StaffItemQuickCheckCard: React.FC<StaffItemQuickCheckCardProps> = ({
  canOperate,
  serverTimeOffsetMs = 0,
  externalCode,
  externalScanTick = 0,
  grantedByLabel = '關主',
  showEmbeddedZaWarudo = false,
  onToast,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [voidBusy, setVoidBusy] = useState(false);
  const [confirmVoid, setConfirmVoid] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [notFoundCode, setNotFoundCode] = useState('');
  const [foundItem, setFoundItem] = useState<GameItemRecord | null>(null);
  const [zaWarudoOpen, setZaWarudoOpen] = useState(false);

  useEffect(() => {
    if (!confirmVoid) return;
    const id = window.setTimeout(() => setConfirmVoid(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmVoid]);

  const runSearch = useCallback(
    async (rawCode: string) => {
      if (!canOperate) return;
      setErrorMsg('');
      setNotFoundCode('');
      setConfirmVoid(false);
      const norm = normalizeItemId(rawCode);
      if (!norm) {
        setErrorMsg('請輸入卡面公開碼');
        return;
      }
      setBusy(true);
      const res = await lookupItemByPublicCodeForStaff(norm, Date.now() + serverTimeOffsetMs);
      setBusy(false);
      if (!res.ok) {
        audioFX.playError();
        setFoundItem(null);
        setErrorMsg(res.error);
        return;
      }
      if (!res.item) {
        setFoundItem(null);
        setNotFoundCode(norm);
        return;
      }
      setFoundItem(res.item);
      if (showEmbeddedZaWarudo && inferItemEffectType(res.item) === 'extend_puzzle_3m') {
        setZaWarudoOpen(true);
      }
    },
    [canOperate, serverTimeOffsetMs, showEmbeddedZaWarudo],
  );

  useEffect(() => {
    if (!externalScanTick || !externalCode) return;
    const norm = normalizeItemId(externalCode);
    if (!norm) return;
    setCodeInput(norm);
    void runSearch(norm);
  }, [externalCode, externalScanTick, runSearch]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canOperate || busy) return;
    audioFX.playTick();
    await runSearch(codeInput);
  };

  const handleVoid = async () => {
    if (!canOperate || !foundItem || voidBusy) return;
    if (!confirmVoid) {
      audioFX.playWarningTick();
      setConfirmVoid(true);
      return;
    }
    setConfirmVoid(false);
    setVoidBusy(true);
    setErrorMsg('');
    const nowMs = Date.now() + serverTimeOffsetMs;
    const res = await setGameItemStatusInCloud(foundItem.id, 'expired', nowMs);
    setVoidBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setErrorMsg(res.error);
      return;
    }
    audioFX.playVictory();
    setFoundItem({ ...foundItem, status: 'expired', updatedAtMs: nowMs });
    onToast?.(`已確認收卡並作廢「${foundItem.name}」`);
  };

  const effStatus = foundItem
    ? resolveEffectiveItemStatus(foundItem, Date.now() + serverTimeOffsetMs)
    : null;
  const isFoundZaWarudo = foundItem ? inferItemEffectType(foundItem) === 'extend_puzzle_3m' : false;

  return (
    <section className="rounded-2xl pv-gold-card p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
          <span>道具真偽快查與作廢</span>
        </h2>
        <span className="px-2 py-0.5 rounded-full pv-well border border-emerald-400/30 text-[10px] font-bold text-emerald-200 shrink-0">
          公開碼快查
        </span>
      </div>

      <p className="text-[11px] text-[#b8d1c6] leading-relaxed">
        輸入實體道具卡面公開碼即時驗證狀態，確認收回後可立即作廢防止重複使用。
      </p>

      <form onSubmit={(e) => void handleSearch(e)} className="flex gap-2">
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            aria-label="道具公開驗證碼"
            value={codeInput}
            onChange={(e) => {
              setCodeInput(normalizeItemId(e.target.value));
              if (errorMsg) setErrorMsg('');
            }}
            placeholder="輸入卡面公開碼"
            className="w-full min-h-[46px] px-3 py-2 rounded-xl pv-well border border-gold-500/40 font-mono text-xs font-bold text-white uppercase tracking-wider placeholder:normal-case placeholder:font-sans placeholder:tracking-normal placeholder:text-[#78978a] focus:outline-none focus:border-gold-300"
          />
        </div>
        <button
          type="submit"
          disabled={!canOperate || busy}
          className="min-h-[46px] px-4 py-2 rounded-xl pv-btn-brass font-extrabold text-xs flex items-center gap-1 shrink-0 disabled:opacity-45"
        >
          <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{busy ? '查詢中' : '查詢'}</span>
        </button>
      </form>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-crimson-900/80 border border-rose-400/50 px-3 py-2 text-rose-100 font-bold">
          ⚠️ {errorMsg}
        </div>
      )}

      {notFoundCode && (
        <div className="rounded-xl pv-well border border-amber-400/40 px-3 py-2.5 text-amber-200 font-bold text-center">
          查無公開碼 <span className="font-mono">{notFoundCode}</span> 對應的道具紀錄（請核對是否輸入錯誤或為假卡）。
        </div>
      )}

      {foundItem && effStatus && (
        <div
          className={`rounded-2xl border p-3.5 space-y-2.5 ${
            effStatus === 'valid'
              ? 'bg-emerald-950/50 border-emerald-400/50'
              : 'bg-crimson-950/55 border-rose-400/50'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <div className="font-serif text-sm font-extrabold text-white">
                {foundItem.name}
              </div>
              <div className="font-mono text-[10.5px] text-gold-200">
                公開碼：{foundItem.publicCode || foundItem.id}
              </div>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full border font-mono text-[10.5px] font-extrabold shrink-0 whitespace-nowrap ${
                effStatus === 'valid'
                  ? 'bg-emerald-900/90 border-emerald-300/70 text-emerald-100'
                  : effStatus === 'exhausted'
                  ? 'bg-amber-950/90 border-amber-400/60 text-amber-200'
                  : 'bg-rose-900/90 border-rose-300/70 text-rose-100'
              }`}
            >
              {effStatus === 'valid'
                ? `✅ 可使用 (${foundItem.usedCount}/${foundItem.maxUses})`
                : effStatus === 'exhausted'
                ? `🚫 已耗盡 (${foundItem.usedCount}/${foundItem.maxUses})`
                : '⛔ 已作廢'}
            </span>
          </div>

          {foundItem.description && (
            <p className="text-[11px] text-[#cfe2d9] leading-relaxed">{foundItem.description}</p>
          )}

          <div className="text-[10.5px] font-mono text-[#9ebbb0]">
            最後使用：{formatClockHMS(foundItem.lastUsedAt)}
            {foundItem.lastUsedBy ? `（${foundItem.lastUsedBy}）` : ''}
          </div>

          {isFoundZaWarudo && (
            <div className="rounded-xl bg-amber-950/70 border border-amber-400/50 px-3 py-2 text-[11px] text-amber-100 leading-relaxed">
              ⚡ <strong className="text-amber-200">砸瓦魯多（N-30）</strong>：玩家手機核銷時已會<strong className="text-white">自動為進行中謎題 +03:00</strong>，通常只需收回實體卡；如遇跨機或補發需求，請於下方手動遠端加時。
            </div>
          )}

          {effStatus === 'valid' && (
            <button
              type="button"
              disabled={!canOperate || voidBusy}
              onClick={() => void handleVoid()}
              className={`w-full min-h-[46px] rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] disabled:opacity-50 ${
                confirmVoid
                  ? 'bg-amber-400 border-amber-200 text-pine-950 shadow'
                  : 'bg-crimson-800 hover:bg-crimson-700 border-rose-400/70 text-white'
              }`}
            >
              <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {voidBusy
                  ? '作廢處理中…'
                  : confirmVoid
                  ? '⚠️ 再點一次確認收卡並作廢'
                  : '確認收卡並作廢'}
              </span>
            </button>
          )}
        </div>
      )}

      {showEmbeddedZaWarudo && (
        <div className="rounded-xl pv-well border border-gold-500/30 overflow-hidden">
          <button
            type="button"
            aria-expanded={zaWarudoOpen}
            onClick={() => {
              audioFX.playTick();
              setZaWarudoOpen((v) => !v);
            }}
            className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left text-xs font-extrabold text-gold-200"
          >
            <span>⏱️ 砸瓦魯多手動補發加時 (+3m・備援)</span>
            {zaWarudoOpen ? (
              <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            )}
          </button>
          {zaWarudoOpen && (
            <div className="px-2.5 pb-2.5 pt-1 border-t border-white/10">
              <ZaWarudoExtendPanel
                grantedByLabel={grantedByLabel}
                serverTimeOffsetMs={serverTimeOffsetMs}
                canOperate={canOperate}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
};
