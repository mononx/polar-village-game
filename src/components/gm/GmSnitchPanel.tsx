import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Cloud,
  ExternalLink,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { audioFX } from '../../lib/audio';
import { isLiveSyncConfigured } from '../../lib/firebaseConfig';
import type { LiveConnectionStatus, StaffCloudRole } from '../../lib/liveSync';
import { OFFICIAL_PLAYER_COUNT, formatPlayerLabel } from '../../lib/playerConfig';
import {
  DEFAULT_SNITCH_TARGET_COUNT,
  JAIL_THRESHOLD,
  type SnitchAttemptRecord,
  type SnitchExposureRecord,
  type SnitchFaction,
  type SnitchSubmissionRecord,
} from '../../lib/snitchSystem';
import {
  clearAllSnitchSubmissionsInCloud,
  forceJailPlayerInCloud,
  releaseJailedPlayerInCloud,
  resetPlayerSnitchInCloud,
  savePlayerFactionInCloud,
  subscribeGmSnitchOverview,
  syncOfficialFactionsToCloud,
  updateSnitchRequiredCountInCloud,
  type GmFactionEntry,
} from '../../lib/snitchSystemGm';

export interface GmSnitchPanelProps {
  syncConfigured?: boolean;
  liveStatus?: LiveConnectionStatus;
  cloudRole?: StaffCloudRole;
  roleShortTag?: string;
  serverTimeOffsetMs?: number;
  onOpenCloudLogin?: () => void;
  onNavigate?: (hash: string) => void;
  onToast?: (msg: string) => void;
}

function formatClockHMS(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

type TableFilter = 'all' | 'exposed' | 'alert';
type TableSort = 'exposed_desc' | 'card_asc';

export const GmSnitchPanel: React.FC<GmSnitchPanelProps> = ({
  syncConfigured: syncConfiguredProp,
  liveStatus = 'unconfigured',
  cloudRole = 'none',
  roleShortTag = '總控',
  serverTimeOffsetMs = 0,
  onOpenCloudLogin,
  onNavigate,
  onToast,
}) => {
  const syncConfigured = useMemo(
    () => syncConfiguredProp ?? isLiveSyncConfigured(),
    [syncConfiguredProp],
  );
  const isCommand = !syncConfigured || cloudRole === 'command';
  const isCloudStaff = !syncConfigured || cloudRole === 'command' || cloudRole === 'staff';

  const [factions, setFactions] = useState<GmFactionEntry[]>([]);
  const [submissions, setSubmissions] = useState<SnitchSubmissionRecord[]>([]);
  const [attempts, setAttempts] = useState<SnitchAttemptRecord[]>([]);
  const [exposures, setExposures] = useState<Record<string, SnitchExposureRecord>>({});
  const [playerNames, setPlayerNames] = useState<Record<string, string>>({});
  const [syncError, setSyncError] = useState<string>('');

  const [tableFilter, setTableFilter] = useState<TableFilter>('all');
  const [tableSort, setTableSort] = useState<TableSort>('exposed_desc');
  const [settingsExpanded, setSettingsExpanded] = useState<boolean>(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);
  const [confirmReleaseCard, setConfirmReleaseCard] = useState<string | null>(null);
  const [confirmForceJailCard, setConfirmForceJailCard] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const autoHealedConfigRef = useRef<boolean>(false);

  useEffect(() => {
    if (syncConfigured && !isCloudStaff) {
      setFactions([]);
      setSubmissions([]);
      setAttempts([]);
      setExposures({});
      setPlayerNames({});
      return;
    }
    return subscribeGmSnitchOverview({
      onConfig: () => {
        setSyncError('');
      },
      onRawRequiredCount: (rawCount) => {
        if (
          isCommand &&
          syncConfigured &&
          !autoHealedConfigRef.current &&
          rawCount !== null &&
          rawCount !== DEFAULT_SNITCH_TARGET_COUNT
        ) {
          autoHealedConfigRef.current = true;
          void updateSnitchRequiredCountInCloud(
            DEFAULT_SNITCH_TARGET_COUNT,
            Date.now() + serverTimeOffsetRef.current,
          );
        }
      },
      onFactions: (list) => setFactions(list),
      onSubmissions: (subs) => setSubmissions(subs),
      onAttempts: (list) => setAttempts(list),
      onExposures: (exp) => setExposures(exp),
      onPlayerNames: (names) => setPlayerNames(names),
      onError: (err) => setSyncError(err),
    });
  }, [syncConfigured, isCloudStaff, isCommand]);

  useEffect(() => {
    if (!confirmClearAll) return;
    const id = window.setTimeout(() => setConfirmClearAll(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmClearAll]);

  useEffect(() => {
    if (!confirmReleaseCard) return;
    const id = window.setTimeout(() => setConfirmReleaseCard(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmReleaseCard]);

  useEffect(() => {
    if (!confirmForceJailCard) return;
    const id = window.setTimeout(() => setConfirmForceJailCard(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmForceJailCard]);

  const factionMap = useMemo(() => {
    const m = new Map<string, GmFactionEntry>();
    for (const f of factions) {
      m.set(f.cardSerial, f);
    }
    return m;
  }, [factions]);

  const submissionMap = useMemo(() => {
    const m = new Map<string, SnitchSubmissionRecord>();
    for (const s of submissions) {
      m.set(s.cardSerial, s);
    }
    return m;
  }, [submissions]);

  const resolveName = (cardSerial: string): string => {
    return (
      playerNames[cardSerial]?.trim() ||
      factionMap.get(cardSerial)?.playerName ||
      submissionMap.get(cardSerial)?.playerName ||
      `村民 ${cardSerial}`
    );
  };

  const allPlayerRows = useMemo(() => {
    const rows = Array.from({ length: OFFICIAL_PLAYER_COUNT }, (_, idx) => {
      const cardSerial = String(idx + 1);
      const exp = exposures[cardSerial] ?? null;
      const sub = submissionMap.get(cardSerial) ?? null;
      const fac = factionMap.get(cardSerial)?.faction ?? null;
      return {
        cardSerial,
        playerName: resolveName(cardSerial),
        faction: fac,
        exposedCount: exp?.exposedCount ?? 0,
        isJailed: Boolean(exp?.isJailed),
        jailCount: exp?.jailCount ?? 0,
        jailedAtMs: exp?.jailedAtMs,
        jailedBy: exp?.jailedBy,
        releasedAtMs: exp?.releasedAtMs,
        snitchStatus: sub?.reportStatus === 'used' ? ('used' as const) : ('unused' as const),
        exposure: exp,
      };
    });

    const filtered = rows.filter((r) => {
      if (tableFilter === 'exposed') return r.exposedCount > 0 || r.isJailed;
      if (tableFilter === 'alert') return r.isJailed || r.exposedCount >= 3;
      return true;
    });

    filtered.sort((a, b) => {
      if (tableSort === 'card_asc') {
        return Number(a.cardSerial) - Number(b.cardSerial);
      }
      if (a.isJailed !== b.isJailed) return a.isJailed ? -1 : 1;
      if (b.exposedCount !== a.exposedCount) return b.exposedCount - a.exposedCount;
      return Number(a.cardSerial) - Number(b.cardSerial);
    });
    return filtered;
  }, [exposures, submissionMap, factionMap, playerNames, tableFilter, tableSort]);

  const jailedRows = useMemo(
    () =>
      Object.values(exposures)
        .filter((e) => e.isJailed)
        .sort((a, b) => (a.jailedAtMs ?? 0) - (b.jailedAtMs ?? 0) || Number(a.cardSerial) - Number(b.cardSerial)),
    [exposures],
  );

  const warningCount = useMemo(
    () =>
      Object.values(exposures).filter(
        (e) => !e.isJailed && e.exposedCount >= 3 && e.exposedCount < JAIL_THRESHOLD,
      ).length,
    [exposures],
  );

  const handleReleasePlayer = async (cardSerial: string) => {
    if (!isCommand || busyKey) return;
    if (confirmReleaseCard !== cardSerial) {
      audioFX.playWarningTick();
      setConfirmReleaseCard(cardSerial);
      return;
    }
    setConfirmReleaseCard(null);
    setBusyKey(`release:${cardSerial}`);
    setFeedback(null);
    const res = await releaseJailedPlayerInCloud(
      cardSerial,
      roleShortTag || '總控 GM',
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    setFeedback({
      ok: true,
      message: `已解除 ${formatPlayerLabel(cardSerial)} 的坐監封鎖（累計指證次數保留 ${res.record.exposedCount} 次）。`,
    });
    onToast?.(`已釋放 ${formatPlayerLabel(cardSerial)}`);
  };

  const handleForceJailPlayer = async (cardSerial: string) => {
    if (!isCommand || busyKey) return;
    if (confirmForceJailCard !== cardSerial) {
      audioFX.playWarningTick();
      setConfirmForceJailCard(cardSerial);
      return;
    }
    setConfirmForceJailCard(null);
    setBusyKey(`jail:${cardSerial}`);
    setFeedback(null);
    const res = await forceJailPlayerInCloud(
      cardSerial,
      roleShortTag ? `${roleShortTag} 強制收押` : '總控 GM 強制收押',
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playWarningTick();
    setFeedback({
      ok: true,
      message: `已強制收押 ${formatPlayerLabel(cardSerial)}，對方手機將立即進入坐監封鎖。`,
    });
    onToast?.(`已收押 ${formatPlayerLabel(cardSerial)}`);
  };

  const handleSyncOfficialFactions = async () => {
    if (!isCommand || busyKey) return;
    audioFX.playTick();
    setBusyKey('sync');
    setFeedback(null);
    const existingNames: Record<string, string> = {};
    for (const f of factions) {
      existingNames[f.cardSerial] = playerNames[f.cardSerial] || f.playerName;
    }
    const res = await syncOfficialFactionsToCloud(
      existingNames,
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    setFeedback({ ok: true, message: `已同步 ${res.count} 位官方村民陣營至雲端保密庫！` });
    onToast?.('已同步官方陣營保密庫');
  };

  const handleToggleFaction = async (entry: GmFactionEntry) => {
    if (!isCommand || busyKey) return;
    const nextFaction: SnitchFaction = entry.faction === 'red' ? 'blue' : 'red';
    setBusyKey(`fac:${entry.cardSerial}`);
    const res = await savePlayerFactionInCloud(
      entry.cardSerial,
      resolveName(entry.cardSerial),
      nextFaction,
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playTick();
  };

  const handleResetOne = async (cardSerial: string) => {
    if (!isCommand || busyKey) return;
    setBusyKey(`reset:${cardSerial}`);
    const res = await resetPlayerSnitchInCloud(cardSerial);
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playTick();
    setFeedback({ ok: true, message: `已重設 ${formatPlayerLabel(cardSerial)} 的篤灰機會（可重新提交）。` });
  };

  const handleClearAll = async () => {
    if (!isCommand || busyKey) return;
    if (!confirmClearAll) {
      audioFX.playWarningTick();
      setConfirmClearAll(true);
      return;
    }
    setConfirmClearAll(false);
    setBusyKey('clear');
    const res = await clearAllSnitchSubmissionsInCloud();
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playTick();
    setFeedback({ ok: true, message: '已清空全部篤灰提交紀錄與坐監／曝光統計。' });
  };

  return (
    <div className="space-y-3.5 text-xs">
      {syncConfigured && !isCloudStaff && (
        <div className="rounded-2xl bg-sky-950/75 border border-sky-400/45 px-3.5 py-3 flex items-center justify-between gap-2.5">
          <div className="text-sky-100 leading-relaxed min-w-0">
            <div className="font-extrabold flex items-center gap-1.5">
              <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>尚未登入總控／關主雲端帳號</span>
            </div>
            <div className="text-[11px] text-sky-200/85">
              登入後即可即時監控被指證排行、篤灰流水帳與解除坐監。
            </div>
          </div>
          {onOpenCloudLogin && (
            <button
              type="button"
              onClick={onOpenCloudLogin}
              className="min-h-[40px] px-3 py-1.5 rounded-xl pv-btn-brass text-[11px] font-extrabold shrink-0"
            >
              登入
            </button>
          )}
        </div>
      )}

      {syncError && (
        <div
          role="alert"
          className="rounded-xl bg-crimson-950/85 border border-rose-400/55 px-3 py-2 text-rose-100 font-bold"
        >
          ⚠️ {syncError}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.ok ? 'status' : 'alert'}
          className={`rounded-xl px-3.5 py-2.5 font-bold border ${
            feedback.ok
              ? 'bg-emerald-950/80 border-emerald-400/50 text-emerald-100'
              : 'bg-crimson-900/80 border-rose-400/55 text-rose-100'
          }`}
        >
          {feedback.ok ? '✅ ' : '❌ '}
          {feedback.message}
        </div>
      )}

      {/* 1. KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        <div className="rounded-2xl pv-well border border-gold-400/35 p-2.5">
          <div className="text-[10.5px] font-bold text-[#bfd7cd]">已送出篤灰</div>
          <div className="font-mono tabular-nums text-xl font-extrabold text-gold-200 mt-0.5">
            {submissions.length}
          </div>
        </div>
        <div className="rounded-2xl pv-well border border-rose-400/50 p-2.5">
          <div className="text-[10.5px] font-bold text-rose-200">🚨 坐監中</div>
          <div className="font-mono tabular-nums text-xl font-extrabold text-white mt-0.5">
            {jailedRows.length}
          </div>
        </div>
        <div className="rounded-2xl pv-well border border-amber-400/45 p-2.5">
          <div className="text-[10.5px] font-bold text-amber-200">⚠️ 預警 (3–4)</div>
          <div className="font-mono tabular-nums text-xl font-extrabold text-amber-200 mt-0.5">
            {warningCount}
          </div>
        </div>
        <div className="rounded-2xl pv-well border border-sky-400/40 p-2.5">
          <div className="text-[10.5px] font-bold text-sky-200">陣營保密庫</div>
          <div className="font-mono tabular-nums text-xl font-extrabold text-sky-200 mt-0.5">
            {factions.length}/{OFFICIAL_PLAYER_COUNT}
          </div>
        </div>
      </div>

      {onNavigate && (
        <button
          type="button"
          onClick={() => onNavigate('#/jailer')}
          className="w-full min-h-[44px] rounded-xl pv-btn-ghost border-rose-400/40 text-rose-200 font-extrabold text-xs flex items-center justify-center gap-1.5"
        >
          <Unlock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>前往獄卒專用放人面板（#/jailer）</span>
          <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        </button>
      )}

      {/* 2. Emergency Jail Release Banner */}
      {jailedRows.length > 0 && (
        <section className="rounded-2xl bg-crimson-950/80 border border-rose-400/70 p-3.5 space-y-2.5">
          <div className="font-serif text-sm font-extrabold text-rose-100 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
            <span>目前坐監中・緊急放人（{jailedRows.length}）</span>
          </div>
          <div className="space-y-2">
            {jailedRows.map((rec) => {
              const fac = factionMap.get(rec.cardSerial)?.faction;
              const isConfirming = confirmReleaseCard === rec.cardSerial;
              return (
                <div
                  key={rec.cardSerial}
                  className="rounded-xl bg-black/35 border border-rose-400/45 px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-gold-200">
                        {formatPlayerLabel(rec.cardSerial)}
                      </span>
                      <span>{resolveName(rec.cardSerial)}</span>
                      {fac && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                            fac === 'red' ? 'bg-crimson-800 text-rose-100' : 'bg-sky-900 text-sky-100'
                          }`}
                        >
                          {fac === 'red' ? '紅' : '藍'}
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] font-mono text-rose-200/90">
                      指證 {rec.exposedCount}/{JAIL_THRESHOLD} · 入獄 {formatClockHMS(rec.jailedAtMs)}
                    </div>
                  </div>
                  {isCommand && (
                    <button
                      type="button"
                      disabled={busyKey === `release:${rec.cardSerial}`}
                      onClick={() => void handleReleasePlayer(rec.cardSerial)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold border shrink-0 ${
                        isConfirming
                          ? 'bg-amber-400 border-amber-200 text-pine-950'
                          : 'bg-emerald-700 border-emerald-300/75 text-white'
                      }`}
                    >
                      {isConfirming ? '再點確認解除' : '🔓 解除坐監'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Player Exposure Ranking & Status Table */}
      <section className="rounded-2xl pv-twist-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="font-serif text-sm font-extrabold text-gold-200">
            📊 玩家被指證排行與狀態表
          </h3>
          <button
            type="button"
            onClick={() => setTableSort((s) => (s === 'exposed_desc' ? 'card_asc' : 'exposed_desc'))}
            className="px-2.5 py-1 rounded-lg pv-well border border-gold-400/35 text-[10.5px] font-bold text-gold-200"
          >
            排序：{tableSort === 'exposed_desc' ? '被指證高→低' : '編號 1→40'}
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'all', label: '全部 40 人' },
              { id: 'exposed', label: '已被指證' },
              { id: 'alert', label: '坐監與預警 (3+)' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTableFilter(f.id)}
              className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold border ${
                tableFilter === f.id
                  ? 'bg-gold-400 text-pine-950 border-gold-200'
                  : 'pv-well text-[#bfd7cd] border-white/15'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-0.5">
          {allPlayerRows.length === 0 ? (
            <div className="py-4 text-center text-[#9ebbb0]">目前無符合條件的玩家紀錄</div>
          ) : (
            allPlayerRows.map((row) => {
              const badgeClass = row.isJailed
                ? 'bg-rose-700/90 border-rose-300 text-white'
                : row.exposedCount >= 3
                ? 'bg-amber-900/80 border-amber-400/65 text-amber-200'
                : row.exposedCount > 0
                ? 'bg-sky-950/80 border-sky-400/45 text-sky-200'
                : 'bg-black/25 border-white/10 text-[#89a599]';
              const isConfirming = confirmReleaseCard === row.cardSerial;
              return (
                <div
                  key={row.cardSerial}
                  className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                    row.isJailed
                      ? 'bg-crimson-950/60 border-rose-400/55'
                      : row.exposedCount >= 3
                      ? 'bg-amber-950/35 border-amber-400/40'
                      : 'bg-black/25 border-white/10'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-extrabold text-gold-200">
                        {formatPlayerLabel(row.cardSerial)}
                      </span>
                      <span className="font-bold text-white truncate max-w-[120px]">
                        {row.playerName}
                      </span>
                      {row.faction ? (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold ${
                            row.faction === 'red'
                              ? 'bg-crimson-800/90 text-rose-100'
                              : 'bg-sky-900/90 text-sky-100'
                          }`}
                        >
                          {row.faction === 'red' ? '紅隊' : '藍隊'}
                        </span>
                      ) : (
                        <span className="text-[9.5px] text-[#7e998e]">未設陣營</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[10px] font-mono text-[#9ebbb0] flex-wrap">
                      <span
                        className={
                          row.snitchStatus === 'used' ? 'text-emerald-300 font-bold' : 'text-[#89a599]'
                        }
                      >
                        篤灰：{row.snitchStatus === 'used' ? 'used（已用）' : 'unused'}
                      </span>
                      {row.isJailed ? (
                        <span className="text-rose-200 font-extrabold">
                          {row.jailedBy ? `⛓️ ${row.jailedBy}` : '🚨 坐監中'}
                        </span>
                      ) : row.releasedAtMs ? (
                        <span className="text-emerald-200">
                          已釋放 {formatClockHMS(row.releasedAtMs).slice(0, 5)}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`px-2 py-1 rounded-lg border font-mono text-[11px] font-extrabold ${badgeClass}`}>
                      {row.exposedCount} / {JAIL_THRESHOLD}
                    </span>
                    {isCommand &&
                      (row.isJailed ? (
                        <button
                          type="button"
                          disabled={busyKey === `release:${row.cardSerial}`}
                          onClick={() => void handleReleasePlayer(row.cardSerial)}
                          className={`min-h-[34px] px-2 rounded-lg text-[10px] font-extrabold border ${
                            isConfirming
                              ? 'bg-amber-400 border-amber-200 text-pine-950'
                              : 'bg-emerald-700 border-emerald-300/75 text-white'
                          }`}
                        >
                          {isConfirming ? '確認?' : '放人'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyKey === `jail:${row.cardSerial}`}
                          onClick={() => void handleForceJailPlayer(row.cardSerial)}
                          className={`min-h-[34px] px-2 rounded-lg text-[10px] font-extrabold border ${
                            confirmForceJailCard === row.cardSerial
                              ? 'bg-amber-400 border-amber-200 text-pine-950'
                              : 'bg-crimson-800/90 border-rose-400/60 text-rose-100'
                          }`}
                        >
                          {confirmForceJailCard === row.cardSerial ? '確認?' : '收押'}
                        </button>
                      ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 4. Snitch Submission Audit Log (流水帳) */}
      <section className="rounded-2xl pv-twist-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-sm font-extrabold text-gold-200">
            📜 篤灰紀錄流水帳（{attempts.length}）
          </h3>
          <span className="text-[10.5px] font-mono text-[#9ebbb0]">狀態：{liveStatus}</span>
        </div>

        {attempts.length === 0 ? (
          <div className="rounded-xl bg-black/25 border border-white/10 p-4 text-center text-[#9ebbb0]">
            尚無玩家送出篤灰紀錄
          </div>
        ) : (
          <div className="space-y-2 max-h-[360px] overflow-y-auto pr-0.5">
            {attempts.map((att) => {
              const evaluated = att.picks.map((p) => {
                const actual = factionMap.get(p.targetCard)?.faction;
                const matched = actual ? actual === p.guessedFaction : null;
                return { ...p, actual, matched };
              });
              const hits = evaluated.filter((e) => e.matched === true).length;
              return (
                <div
                  key={att.cardSerial}
                  className="rounded-xl bg-black/30 border border-white/10 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <span className="font-mono font-extrabold text-gold-200 mr-1">
                        {formatPlayerLabel(att.cardSerial)}
                      </span>
                      <span className="font-bold text-white">{resolveName(att.cardSerial)}</span>
                      <span className="ml-2 font-mono text-[10px] text-[#9ebbb0]">
                        {formatClockHMS(att.submittedAtMs)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full bg-gold-500/15 border border-gold-400/40 font-mono text-[10.5px] font-extrabold text-gold-200">
                        命中 {hits}/{evaluated.length}
                      </span>
                      {isCommand && (
                        <button
                          type="button"
                          disabled={busyKey === `reset:${att.cardSerial}`}
                          onClick={() => void handleResetOne(att.cardSerial)}
                          title="重設此玩家的篤灰機會"
                          className="p-1.5 rounded-lg pv-well border border-white/15 text-[#cfe3da] hover:border-amber-400/55"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-1.5">
                    {evaluated.map((item, idx) => (
                      <div
                        key={idx}
                        className={`rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 text-[11px] ${
                          item.matched === true
                            ? 'bg-emerald-950/55 border-emerald-400/40 text-emerald-100'
                            : item.matched === false
                            ? 'bg-black/30 border-white/10 text-[#b7cbc2]'
                            : 'bg-amber-950/40 border-amber-400/35 text-amber-100'
                        }`}
                      >
                        <span className="truncate">
                          {formatPlayerLabel(item.targetCard)}・{resolveName(item.targetCard)} · 猜
                          <span className="font-bold mx-0.5">
                            {item.guessedFaction === 'red' ? '紅隊' : '藍隊'}
                          </span>
                        </span>
                        <span className="font-extrabold shrink-0">
                          {item.matched === true
                            ? '✅ 命中'
                            : item.matched === false
                            ? '❌ 未中'
                            : '⚠️ 未設陣營'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. Config & Confidential 40-Player Faction Vault */}
      <section className="rounded-2xl pv-well border border-gold-500/30 p-3.5 space-y-3">
        <button
          type="button"
          onClick={() => setSettingsExpanded((v) => !v)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <span className="font-serif text-sm font-extrabold text-gold-200">
            ⚙️ 參數設定與 40 位陣營保密庫
          </span>
          {settingsExpanded ? (
            <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
          )}
        </button>

        {settingsExpanded && (
          <div className="space-y-3 pt-1">
            <div className="rounded-xl bg-pine-950/70 border border-gold-400/25 px-3 py-2.5 flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-[#cfe3da]">
                每次篤灰指認人數：固定 {DEFAULT_SNITCH_TARGET_COUNT} 位（累計滿 {JAIL_THRESHOLD} 次成功指證觸發坐監）
              </span>
              <span className="px-2 py-0.5 rounded-full bg-gold-500/15 border border-gold-400/40 font-mono font-extrabold text-gold-200 shrink-0">
                固定 {DEFAULT_SNITCH_TARGET_COUNT} 位
              </span>
            </div>

            {isCommand && (
              <button
                type="button"
                disabled={busyKey === 'sync'}
                onClick={() => void handleSyncOfficialFactions()}
                className="w-full min-h-[44px] rounded-xl pv-btn-brass font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{busyKey === 'sync' ? '同步中…' : '✨ 同步官方 40 位村民陣營至保密庫'}</span>
              </button>
            )}

            {factions.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5 max-h-[260px] overflow-y-auto pr-0.5">
                {factions.map((f) => (
                  <button
                    key={f.cardSerial}
                    type="button"
                    disabled={!isCommand || busyKey === `fac:${f.cardSerial}`}
                    onClick={() => void handleToggleFaction(f)}
                    className={`rounded-xl px-2.5 py-2 border flex items-center justify-between gap-1 text-left ${
                      f.faction === 'red'
                        ? 'bg-crimson-950/60 border-rose-400/40 text-rose-100'
                        : 'bg-sky-950/60 border-sky-400/40 text-sky-100'
                    }`}
                  >
                    <span className="truncate font-bold text-[11px]">
                      <span className="font-mono mr-1">{f.cardSerial}</span>
                      {resolveName(f.cardSerial)}
                    </span>
                    <span className="font-extrabold text-[10px] shrink-0">
                      {f.faction === 'red' ? '🔴紅' : '🔵藍'}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {isCommand && (
              <button
                type="button"
                disabled={busyKey === 'clear'}
                onClick={() => void handleClearAll()}
                className={`w-full min-h-[44px] rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 ${
                  confirmClearAll
                    ? 'bg-crimson-700 border-amber-300 text-white'
                    : 'bg-crimson-950/75 border-rose-400/45 text-rose-200'
                }`}
              >
                {confirmClearAll ? (
                  <>
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>再點一次確認清空全部篤灰與坐監紀錄</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>清空全部篤灰與坐監紀錄</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
