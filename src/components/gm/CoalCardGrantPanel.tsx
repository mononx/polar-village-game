import React, { useEffect, useMemo, useState } from 'react';
import { Flame, RotateCcw, Trash2 } from 'lucide-react';
import { audioFX } from '../../lib/audio';
import {
  COAL_PENALTY_PER_CARD,
  DEFAULT_COAL_DESTROY_REASONS,
  DEFAULT_COAL_GRANT_REASONS,
  aggregateCoalPlayerSummaries,
  recordCoalCardChangeInCloud,
  subscribeCoalGrants,
  voidCoalGrantInCloud,
  type CoalGrantRecord,
} from '../../lib/coalCardSystem';
import { OFFICIAL_PLAYER_COUNT, formatPlayerLabel } from '../../lib/playerConfig';
import { isValidCardSerialFormat, normalizeCardSerial } from '../../lib/playerIdentity';
import type { SnitchRosterEntry } from '../../lib/snitchSystem';
import { subscribeJailerOverview } from '../../lib/snitchSystemGm';

export interface CoalCardGrantPanelProps {
  canOperate: boolean;
  actorLabel: string;
  actorEmail?: string;
  totalPlayers?: number;
  serverTimeOffsetMs?: number;
  onToast?: (msg: string) => void;
}

const QTY_OPTIONS = [1, 2, 3] as const;

function formatClockHMS(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

/**
 * Standalone backend-only coal card management panel for all staff (`gm`, `staff`, `jailer`).
 * Supports granting (+1..+3), discard/destroy (-1..-3), net per-player totals, and soft-void audit logs.
 */
export const CoalCardGrantPanel: React.FC<CoalCardGrantPanelProps> = ({
  canOperate,
  actorLabel,
  actorEmail,
  totalPlayers = OFFICIAL_PLAYER_COUNT,
  serverTimeOffsetMs = 0,
  onToast,
}) => {
  const [records, setRecords] = useState<CoalGrantRecord[]>([]);
  const [syncError, setSyncError] = useState('');
  const [playerNames, setPlayerNames] = useState<Record<string, string>>({});
  const [roster, setRoster] = useState<SnitchRosterEntry[]>([]);
  const [activePlayerCount, setActivePlayerCount] = useState<number>(totalPlayers);

  const [mode, setMode] = useState<'grant' | 'destroy'>('grant');
  const [cardInput, setCardInput] = useState('');
  const [qty, setQty] = useState<number>(1);
  const [reason, setReason] = useState<string>(DEFAULT_COAL_GRANT_REASONS[0]);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [busyVoidId, setBusyVoidId] = useState<string | null>(null);
  const [showAllLogs, setShowAllLogs] = useState(false);

  useEffect(() => {
    setActivePlayerCount(totalPlayers);
  }, [totalPlayers]);

  useEffect(() => {
    if (!canOperate) {
      setRecords([]);
      setSyncError('');
      setPlayerNames({});
      setRoster([]);
      return;
    }
    const unsubGrants = subscribeCoalGrants(
      (list) => {
        setSyncError('');
        setRecords(list);
      },
      (err) => setSyncError(err),
    );
    const unsubPlayers = subscribeJailerOverview({
      onConfig: (cfg) => setActivePlayerCount(cfg.playerCount),
      onExposures: () => {},
      onRoster: setRoster,
      onPlayerNames: setPlayerNames,
    });
    return () => {
      unsubGrants();
      unsubPlayers();
    };
  }, [canOperate]);

  const resolvePlayerName = (cardSerial: string): string => {
    return (
      playerNames[cardSerial]?.trim() ||
      roster.find((r) => r.cardSerial === cardSerial)?.playerName ||
      '尚未綁定名字'
    );
  };

  useEffect(() => {
    if (!confirmSubmit) return;
    const id = window.setTimeout(() => setConfirmSubmit(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmSubmit]);

  useEffect(() => {
    if (!confirmVoidId) return;
    const id = window.setTimeout(() => setConfirmVoidId(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmVoidId]);

  const summaries = useMemo(() => aggregateCoalPlayerSummaries(records), [records]);
  const summaryBySerial = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of summaries) map.set(s.cardSerial, s.netCount);
    return map;
  }, [summaries]);

  const nonZeroSummaries = useMemo(
    () => summaries.filter((s) => s.netCount !== 0),
    [summaries],
  );

  const normalizedInputSerial = normalizeCardSerial(cardInput);
  const inputSerialValid = isValidCardSerialFormat(normalizedInputSerial);
  const inputCurrentCount = inputSerialValid ? (summaryBySerial.get(normalizedInputSerial) ?? 0) : null;

  const visibleLogs = showAllLogs ? records : records.slice(0, 12);
  const reasonPresets = mode === 'grant' ? DEFAULT_COAL_GRANT_REASONS : DEFAULT_COAL_DESTROY_REASONS;

  const switchMode = (next: 'grant' | 'destroy') => {
    if (next === mode) return;
    audioFX.playTick();
    setMode(next);
    setConfirmSubmit(false);
    setFeedback(null);
    setReason(next === 'grant' ? DEFAULT_COAL_GRANT_REASONS[0] : DEFAULT_COAL_DESTROY_REASONS[0]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canOperate || busy) return;
    const serial = normalizeCardSerial(cardInput);
    if (!isValidCardSerialFormat(serial)) {
      audioFX.playError();
      setFeedback({ ok: false, text: `請輸入有效玩家數字編號（1 至 ${totalPlayers}）。` });
      return;
    }

    if (!confirmSubmit) {
      audioFX.playWarningTick();
      setConfirmSubmit(true);
      setFeedback(null);
      return;
    }

    setConfirmSubmit(false);
    setBusy(true);
    setFeedback(null);

    const delta = mode === 'grant' ? qty : -qty;
    const res = await recordCoalCardChangeInCloud({
      cardSerial: serial,
      delta,
      reason,
      grantedBy: actorLabel || '工作人員',
      grantedByEmail: actorEmail,
      nowMs: Date.now() + serverTimeOffsetMs,
    });
    setBusy(false);

    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, text: res.error });
      return;
    }

    audioFX.playVictory();
    const actionText = mode === 'grant' ? `已發放 +${qty} 張煤炭卡` : `已登記銷毀 −${qty} 張煤炭卡`;
    const msg = `✅ ${formatPlayerLabel(serial)} ${actionText}（原因：${res.record.reason}）`;
    setFeedback({ ok: true, text: msg });
    onToast?.(`${formatPlayerLabel(serial)} ${actionText}`);
    setCardInput('');
    setQty(1);
  };

  const handleVoid = async (rec: CoalGrantRecord) => {
    if (!canOperate || busyVoidId || rec.voided) return;
    if (confirmVoidId !== rec.id) {
      audioFX.playWarningTick();
      setConfirmVoidId(rec.id);
      return;
    }
    setConfirmVoidId(null);
    setBusyVoidId(rec.id);
    const res = await voidCoalGrantInCloud({
      grantId: rec.id,
      voidedBy: actorLabel || '工作人員',
      nowMs: Date.now() + serverTimeOffsetMs,
    });
    setBusyVoidId(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, text: res.error });
      return;
    }
    audioFX.playTick();
    onToast?.(`已作廢 ${formatPlayerLabel(rec.cardSerial)} 的煤炭卡紀錄`);
  };

  if (!canOperate) {
    return (
      <div className="rounded-xl bg-black/30 border border-white/10 p-3 text-xs text-[#b7cfc4]">
        請先登入總控、關主或獄卒雲端帳號以管理煤炭卡發放與紀錄。
      </div>
    );
  }

  const totalActiveCards = nonZeroSummaries.reduce((sum, s) => sum + Math.max(0, s.netCount), 0);

  return (
    <div className="space-y-3.5 text-xs">
      <p className="text-[11px] text-[#bfd8ce] leading-relaxed">
        純後台登記（玩家手機不顯示）。支援所有工作人員（總控／關主／獄卒）發放或登記棄卡銷毀煤炭卡，終局每張扣{' '}
        <strong className="text-rose-200">−{COAL_PENALTY_PER_CARD} 分</strong>。誤發紀錄可標記「已作廢」並保留稽核歷史。
      </p>

      {syncError && (
        <div className="rounded-xl bg-crimson-900/75 border border-rose-400/55 px-3 py-2 text-[11px] text-rose-100">
          雲端同步提醒：{syncError}
        </div>
      )}

      {/* Mode toggle */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-black/35 p-1 border border-white/10">
        <button
          type="button"
          onClick={() => switchMode('grant')}
          className={`min-h-[38px] rounded-lg font-extrabold text-xs transition-colors ${
            mode === 'grant'
              ? 'bg-rose-700/85 text-white border border-rose-300/60'
              : 'text-[#b7cfc4] hover:text-white'
          }`}
        >
          ＋ 發放煤炭卡
        </button>
        <button
          type="button"
          onClick={() => switchMode('destroy')}
          className={`min-h-[38px] rounded-lg font-extrabold text-xs transition-colors ${
            mode === 'destroy'
              ? 'bg-emerald-700/85 text-white border border-emerald-300/60'
              : 'text-[#b7cfc4] hover:text-white'
          }`}
        >
          − 棄卡／銷毀登記
        </button>
      </div>

      {/* Entry form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 rounded-xl bg-black/25 border border-white/10 p-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="space-y-1">
            <span className="flex items-center justify-between text-[11px] font-bold text-gold-200">
              <span>選擇玩家（共 {activePlayerCount} 人）</span>
              {inputCurrentCount !== null && (
                <span className="font-mono text-[10px] text-[#cfe4da]">
                  現持：{inputCurrentCount} 張（{inputCurrentCount > 0 ? `−${inputCurrentCount * COAL_PENALTY_PER_CARD}` : '0'} 分）
                </span>
              )}
            </span>
            <select
              aria-label="選擇玩家（煤炭卡發放或銷毀）"
              value={normalizedInputSerial}
              onChange={(e) => {
                audioFX.playTick();
                setCardInput(e.target.value);
                setConfirmSubmit(false);
                setFeedback(null);
              }}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#071811] border border-gold-400/45 font-mono text-xs font-bold text-white outline-none focus:border-gold-300"
            >
              <option value="">— 請選擇玩家編號與名字 —</option>
              {Array.from({ length: activePlayerCount }, (_, idx) => {
                const serial = String(idx + 1);
                const count = summaryBySerial.get(serial) ?? 0;
                const name = resolvePlayerName(serial);
                return (
                  <option key={serial} value={serial}>
                    {formatPlayerLabel(serial)}・{name}
                    {count !== 0 ? `（現持 ${count} 張）` : ''}
                  </option>
                );
              })}
            </select>
          </label>

          <div className="space-y-1">
            <span className="block text-[11px] font-bold text-gold-200">
              {mode === 'grant' ? '發放張數' : '銷毀／棄卡張數'}
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {QTY_OPTIONS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setQty(n);
                    setConfirmSubmit(false);
                  }}
                  className={`min-h-[42px] rounded-xl font-mono text-sm font-extrabold border transition-colors ${
                    qty === n
                      ? mode === 'grant'
                        ? 'bg-rose-700/80 border-rose-300/70 text-white'
                        : 'bg-emerald-700/80 border-emerald-300/70 text-white'
                      : 'bg-black/35 border-white/15 text-[#cfe4da] hover:border-gold-400/45'
                  }`}
                >
                  {mode === 'grant' ? `+${n}` : `−${n}`}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="block text-[11px] font-bold text-gold-200">原因備註</span>
          <div className="flex flex-wrap gap-1.5">
            {reasonPresets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  setReason(preset);
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                  reason === preset
                    ? 'bg-gold-400/25 border-gold-300/70 text-gold-100'
                    : 'bg-black/30 border-white/15 text-[#b7cfc4] hover:border-white/30'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={reason}
            maxLength={80}
            onChange={(e) => setReason(e.target.value)}
            placeholder="可輸入其他原因（選填）"
            className="w-full min-h-[38px] px-3 rounded-xl bg-black/40 border border-white/15 text-xs text-white placeholder:text-[#6f8f82] outline-none focus:border-gold-300"
          />
        </div>

        <button
          type="submit"
          disabled={busy}
          className={`w-full min-h-[46px] rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 ${
            confirmSubmit
              ? 'bg-amber-500 text-black border border-amber-200'
              : mode === 'grant'
                ? 'bg-rose-700/90 hover:bg-rose-600 text-white border border-rose-300/50'
                : 'bg-emerald-700/90 hover:bg-emerald-600 text-white border border-emerald-300/50'
          }`}
        >
          {mode === 'grant' ? (
            <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>
            {busy
              ? '同步登記中…'
              : confirmSubmit
                ? `再點一次確認：${formatPlayerLabel(normalizedInputSerial || '?')}・${normalizedInputSerial ? resolvePlayerName(normalizedInputSerial) : ''} ${mode === 'grant' ? `+${qty}` : `−${qty}`} 張`
                : mode === 'grant'
                  ? `發放 +${qty} 張煤炭卡`
                  : `登記銷毀 −${qty} 張煤炭卡`}
          </span>
        </button>

        {feedback && (
          <div
            role="status"
            className={`rounded-xl px-3 py-2 text-xs font-bold border leading-relaxed ${
              feedback.ok
                ? 'bg-emerald-950/75 border-emerald-400/55 text-emerald-100'
                : 'bg-crimson-900/80 border-rose-400/60 text-rose-100'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </form>

      {/* Per-player net totals */}
      <div className="rounded-xl bg-black/25 border border-white/10 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-gold-200">玩家煤炭卡淨持有總覽</span>
          <span className="font-mono text-[11px] text-[#b7cfc4]">
            {nonZeroSummaries.length} 人・合計 {totalActiveCards} 張
          </span>
        </div>
        {nonZeroSummaries.length === 0 ? (
          <p className="text-[11px] text-[#8faea2]">目前尚無有效煤炭卡持有紀錄。</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {nonZeroSummaries.map((s) => (
              <button
                key={s.cardSerial}
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  setCardInput(s.cardSerial);
                  setConfirmSubmit(false);
                }}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold transition-colors ${
                  s.netCount > 0
                    ? 'bg-rose-950/70 border-rose-400/45 text-rose-100 hover:border-rose-300'
                    : 'bg-emerald-950/60 border-emerald-400/40 text-emerald-100 hover:border-emerald-300'
                }`}
                title={`累計發放 ${s.grantedTotal}／已銷毀 ${s.destroyedTotal}（點擊選擇此玩家）`}
              >
                {formatPlayerLabel(s.cardSerial)}・{resolvePlayerName(s.cardSerial)}：{s.netCount}張
                {s.netCount > 0 ? ` (−${s.penaltyPoints}分)` : ''}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Audit log */}
      <div className="rounded-xl bg-black/25 border border-white/10 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-gold-200">發放與銷毀流水帳</span>
          <span className="font-mono text-[11px] text-[#b7cfc4]">共 {records.length} 筆</span>
        </div>

        {records.length === 0 ? (
          <p className="text-[11px] text-[#8faea2]">尚未有任何煤炭卡異動紀錄。</p>
        ) : (
          <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-0.5">
            {visibleLogs.map((rec) => {
              const isVoided = rec.voided === true;
              const isConfirmingVoid = confirmVoidId === rec.id;
              const isBusyVoid = busyVoidId === rec.id;
              return (
                <div
                  key={rec.id}
                  className={`rounded-lg px-2.5 py-2 border flex items-start justify-between gap-2 ${
                    isVoided
                      ? 'bg-white/[0.02] border-white/10 opacity-60'
                      : rec.delta > 0
                        ? 'bg-rose-950/35 border-rose-400/25'
                        : 'bg-emerald-950/35 border-emerald-400/25'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-mono font-bold text-white">
                        {formatPlayerLabel(rec.cardSerial)}・{resolvePlayerName(rec.cardSerial)}
                      </span>
                      <span
                        className={`font-mono font-extrabold ${
                          isVoided
                            ? 'line-through text-[#9ab4a9]'
                            : rec.delta > 0
                              ? 'text-rose-200'
                              : 'text-emerald-200'
                        }`}
                      >
                        {rec.delta > 0 ? `+${rec.delta}` : rec.delta} 張
                      </span>
                      <span className={`truncate ${isVoided ? 'line-through text-[#9ab4a9]' : 'text-[#dceee6]'}`}>
                        {rec.reason}
                      </span>
                      {isVoided && (
                        <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-bold text-[#c7dcd3]">
                          已作廢
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-[#96b5a8] font-mono">
                      {formatClockHMS(rec.grantedAtMs)}・登記：{rec.grantedBy}
                      {isVoided && rec.voidedBy ? `・作廢：${rec.voidedBy}` : ''}
                    </div>
                  </div>

                  {!isVoided && (
                    <button
                      type="button"
                      disabled={isBusyVoid}
                      onClick={() => void handleVoid(rec)}
                      className={`shrink-0 px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 transition-colors disabled:opacity-50 ${
                        isConfirmingVoid
                          ? 'bg-amber-500 text-black border-amber-200'
                          : 'bg-black/35 border-white/20 text-[#cfe4da] hover:border-amber-300/60 hover:text-amber-100'
                      }`}
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>{isBusyVoid ? '…' : isConfirmingVoid ? '確認作廢' : '作廢'}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {records.length > 12 && (
          <button
            type="button"
            onClick={() => setShowAllLogs((v) => !v)}
            className="w-full py-1.5 rounded-lg bg-black/30 border border-white/10 text-[11px] font-bold text-gold-200 hover:border-gold-400/40"
          >
            {showAllLogs ? '收合舊紀錄' : `展開全部 ${records.length} 筆紀錄`}
          </button>
        )}
      </div>
    </div>
  );
};
