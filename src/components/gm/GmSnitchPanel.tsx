import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Cloud,
  Lock,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { audioFX } from '../../lib/audio';
import { isLiveSyncConfigured } from '../../lib/firebaseConfig';
import type { LiveConnectionStatus, StaffCloudRole } from '../../lib/liveSync';
import type { PlayerPlotRecord } from '../../lib/personalPlot';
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
  playerPlotRecords?: PlayerPlotRecord[];
  /** Hide faction vault sync & clear-all maintenance drawer (used in GM Tab 1 overview). */
  hideMaintenanceSection?: boolean;
  onOpenCloudLogin?: () => void;
  onNavigate?: (hash: string) => void;
  onToast?: (msg: string) => void;
}

function formatClockHMS(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

type TableFilter = 'all' | 'jailed' | 'high_risk';
type TableSort = 'exposed_desc' | 'card_asc';

/**
 * Command GM snitch & jail status overview.
 * Strictly prohibits releasing jailed players — only Jailer (`jailer@polar-village.hk`) can release.
 */
export const GmSnitchPanel: React.FC<GmSnitchPanelProps> = ({
  syncConfigured: syncConfiguredProp,
  liveStatus = 'unconfigured',
  cloudRole = 'none',
  roleShortTag = '總控',
  serverTimeOffsetMs = 0,
  playerPlotRecords = [],
  hideMaintenanceSection = true,
  onOpenCloudLogin,
  onToast,
}) => {
  const syncConfigured = useMemo(
    () => syncConfiguredProp ?? isLiveSyncConfigured(),
    [syncConfiguredProp],
  );
  const isCommand = !syncConfigured || cloudRole === 'command';

  const [factions, setFactions] = useState<GmFactionEntry[]>([]);
  const [submissions, setSubmissions] = useState<SnitchSubmissionRecord[]>([]);
  const [attempts, setAttempts] = useState<SnitchAttemptRecord[]>([]);
  const [exposures, setExposures] = useState<Record<string, SnitchExposureRecord>>({});
  const [playerNames, setPlayerNames] = useState<Record<string, string>>({});
  const [syncError, setSyncError] = useState<string>('');

  const [tableFilter, setTableFilter] = useState<TableFilter>('all');
  const [tableSort, setTableSort] = useState<TableSort>('exposed_desc');
  const [logsExpanded, setLogsExpanded] = useState<boolean>(false);
  const [settingsExpanded, setSettingsExpanded] = useState<boolean>(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);
  const [confirmForceJailCard, setConfirmForceJailCard] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const autoHealedConfigRef = useRef<boolean>(false);

  useEffect(() => {
    if (syncConfigured && !isCommand) {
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
  }, [syncConfigured, isCommand]);

  useEffect(() => {
    if (!confirmClearAll) return;
    const id = window.setTimeout(() => setConfirmClearAll(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmClearAll]);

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

  const cluesCountMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const rec of playerPlotRecords) {
      m.set(rec.cardSerial, rec.clues.length);
    }
    return m;
  }, [playerPlotRecords]);

  const plotNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const rec of playerPlotRecords) {
      if (rec.playerName && rec.playerName !== '（未填姓名）') {
        m.set(rec.cardSerial, rec.playerName);
      }
    }
    return m;
  }, [playerPlotRecords]);

  const resolveName = (cardSerial: string): string => {
    return (
      playerNames[cardSerial]?.trim() ||
      plotNameMap.get(cardSerial) ||
      factionMap.get(cardSerial)?.playerName ||
      submissionMap.get(cardSerial)?.playerName ||
      `村民 ${cardSerial}`
    );
  };

  const baseRows = useMemo(
    () =>
      Array.from({ length: OFFICIAL_PLAYER_COUNT }, (_, idx) => {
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
          cluesCount: cluesCountMap.get(cardSerial) ?? 0,
          snitchStatus: sub?.reportStatus === 'used' ? ('used' as const) : ('unused' as const),
        };
      }),
    [exposures, submissionMap, factionMap, playerNames, cluesCountMap, plotNameMap],
  );

  const jailedCount = useMemo(() => baseRows.filter((r) => r.isJailed).length, [baseRows]);
  const highRiskCount = useMemo(
    () => baseRows.filter((r) => r.isJailed || r.exposedCount >= 3).length,
    [baseRows],
  );
  const warningOnlyCount = useMemo(
    () => baseRows.filter((r) => !r.isJailed && r.exposedCount >= 3).length,
    [baseRows],
  );

  const filteredRows = useMemo(() => {
    const filtered = baseRows.filter((r) => {
      if (tableFilter === 'jailed') return r.isJailed;
      if (tableFilter === 'high_risk') return r.isJailed || r.exposedCount >= 3;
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
  }, [baseRows, tableFilter, tableSort]);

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
      roleShortTag ? `${roleShortTag} 強制收押` : '總控 強制收押',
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
      message: `已強制收押 ${formatPlayerLabel(cardSerial)}，對方手機將立即鎖定（需由獄卒釋放）。`,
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
    <div className="space-y-3 text-xs">
      {syncConfigured && !isCommand && (
        <div className="rounded-2xl bg-sky-950/75 border border-sky-400/45 px-3.5 py-3 flex items-center justify-between gap-2.5">
          <div className="text-sky-100 leading-relaxed min-w-0">
            <div className="font-extrabold flex items-center gap-1.5">
              <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>須登入總控帳號方可檢視陣營總覽</span>
            </div>
            <div className="text-[11px] text-sky-200/85">
              登入後可監控 40 位玩家陣營、被指證次數與執行強制坐監（釋放僅限獄卒）。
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

      {/* 1. Compact KPI Summary (Zero Personal Scores) */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl pv-well border border-rose-400/50 p-2.5">
          <div className="text-[10.5px] font-bold text-rose-200">🔒 坐監中</div>
          <div className="font-mono tabular-nums text-xl font-extrabold text-white mt-0.5">
            {jailedCount}
          </div>
        </div>
        <div className="rounded-2xl pv-well border border-amber-400/45 p-2.5">
          <div className="text-[10.5px] font-bold text-amber-200">⚠️ 高危 (3–4)</div>
          <div className="font-mono tabular-nums text-xl font-extrabold text-amber-200 mt-0.5">
            {warningOnlyCount}
          </div>
        </div>
        <div className="rounded-2xl pv-well border border-gold-400/35 p-2.5">
          <div className="text-[10.5px] font-bold text-[#bfd7cd]">已篤灰</div>
          <div className="font-mono tabular-nums text-xl font-extrabold text-gold-200 mt-0.5">
            {submissions.length}/{OFFICIAL_PLAYER_COUNT}
          </div>
        </div>
      </div>

      {/* 2. Unified Snitch & Player Status Table */}
      <section className="rounded-2xl pv-gold-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="min-w-0">
            <h3 className="font-serif text-sm font-extrabold text-gold-200 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
              <span>篤灰與玩家狀態總覽</span>
            </h3>
            <p className="text-[10.5px] text-[#9ebbb0] mt-0.5">
              陣營與監獄控管（總控可強制坐監，解除坐監僅限獄卒帳戶）
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTableSort((s) => (s === 'exposed_desc' ? 'card_asc' : 'exposed_desc'))}
            className="min-h-[34px] px-2.5 py-1 rounded-lg pv-well border border-gold-400/35 text-[10.5px] font-bold text-gold-200 shrink-0"
          >
            排序：{tableSort === 'exposed_desc' ? '被指證高→低' : '編號 1→40'}
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'all', label: `全部 (${OFFICIAL_PLAYER_COUNT})` },
              { id: 'jailed', label: `坐監中 (${jailedCount})` },
              { id: 'high_risk', label: `高危被指認 ≥ 3 次 (${highRiskCount})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                audioFX.playTick();
                setTableFilter(f.id);
              }}
              className={`min-h-[34px] px-2.5 py-1 rounded-full text-[10.5px] font-extrabold border transition-colors ${
                tableFilter === f.id
                  ? 'bg-gold-400 text-pine-950 border-gold-200'
                  : 'pv-well text-[#bfd7cd] border-white/15 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-0.5">
          {filteredRows.length === 0 ? (
            <div className="py-5 text-center text-[#9ebbb0]">目前無符合條件的玩家</div>
          ) : (
            filteredRows.map((row) => {
              const badgeClass = row.isJailed
                ? 'bg-rose-700/90 border-rose-300 text-white'
                : row.exposedCount >= 3
                ? 'bg-amber-900/80 border-amber-400/65 text-amber-200'
                : row.exposedCount > 0
                ? 'bg-sky-950/80 border-sky-400/45 text-sky-200'
                : 'bg-black/25 border-white/10 text-[#89a599]';
              const isConfirmingJail = confirmForceJailCard === row.cardSerial;
              return (
                <div
                  key={row.cardSerial}
                  className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 ${
                    row.isJailed
                      ? 'bg-crimson-950/60 border-rose-400/55'
                      : row.exposedCount >= 3
                      ? 'bg-amber-950/35 border-amber-400/40'
                      : 'bg-black/25 border-white/10'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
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
                    <div className="flex items-center gap-2 text-[10px] font-mono text-[#a6c2b6] flex-wrap">
                      <span>線索 {row.cluesCount} 條</span>
                      <span
                        className={
                          row.snitchStatus === 'used' ? 'text-emerald-300 font-bold' : 'text-[#89a599]'
                        }
                      >
                        {row.snitchStatus === 'used' ? '已篤灰' : '未篤灰'}
                      </span>
                      {row.isJailed && row.jailedAtMs ? (
                        <span className="text-rose-200">
                          入獄 {formatClockHMS(row.jailedAtMs).slice(0, 5)}
                        </span>
                      ) : row.releasedAtMs ? (
                        <span className="text-emerald-200">
                          曾釋放 {formatClockHMS(row.releasedAtMs).slice(0, 5)}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span className={`px-2 py-0.5 rounded-lg border font-mono text-[11px] font-extrabold ${badgeClass}`}>
                      {row.exposedCount}/{JAIL_THRESHOLD}
                    </span>
                    {row.isJailed ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-950/90 border border-rose-400/55 text-[10px] font-extrabold text-rose-200 whitespace-nowrap">
                        <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>🔒 坐監中（需由獄卒釋放）</span>
                      </span>
                    ) : (
                      isCommand && (
                        <button
                          type="button"
                          disabled={busyKey === `jail:${row.cardSerial}`}
                          onClick={() => void handleForceJailPlayer(row.cardSerial)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold border whitespace-nowrap ${
                            isConfirmingJail
                              ? 'bg-amber-400 border-amber-200 text-pine-950'
                              : 'bg-crimson-800/90 border-rose-400/60 text-rose-100'
                          }`}
                        >
                          {isConfirmingJail ? '再點確認收押' : '強制坐監'}
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 3. Collapsible Snitch Submission Audit Log (流水帳) */}
      <section className="rounded-2xl pv-well border border-gold-500/25 p-3.5 space-y-2.5">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            setLogsExpanded((v) => !v);
          }}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <span className="font-serif text-sm font-extrabold text-gold-200">
            📜 篤灰紀錄流水帳（{attempts.length}）
          </span>
          <span className="inline-flex items-center gap-1 text-[10.5px] font-mono text-[#9ebbb0]">
            <span>{logsExpanded ? '收合' : '展開'}</span>
            {logsExpanded ? (
              <ChevronUp className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            )}
          </span>
        </button>

        {logsExpanded && (
          attempts.length === 0 ? (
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
          )
        )}
      </section>

      {/* 4. Optional Maintenance Section (Hidden when embedded in Tab 1 overview) */}
      {!hideMaintenanceSection && (
        <section className="rounded-2xl pv-well border border-gold-500/30 p-3.5 space-y-3">
          <button
            type="button"
            onClick={() => setSettingsExpanded((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <span className="font-serif text-sm font-extrabold text-gold-200">
              ⚙️ 參數設定與 40 位陣營保密庫（{liveStatus}）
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
      )}
    </div>
  );
};
