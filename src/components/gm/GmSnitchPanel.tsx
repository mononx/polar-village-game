import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { audioFX } from '../../lib/audio';
import { isLiveSyncConfigured } from '../../lib/firebaseConfig';
import type { LiveConnectionStatus, StaffCloudRole } from '../../lib/liveSync';
import {
  DEFAULT_SNITCH_CONFIG,
  EXPOSE_PUNISHMENT_THRESHOLD,
  MAX_SNITCH_TARGETS,
  MIN_SNITCH_TARGETS,
  extractSnitchClaimFromScan,
  type SnitchConfig,
  type SnitchExposureRecord,
  type SnitchFaction,
  type SnitchSubmissionRecord,
} from '../../lib/snitchSystem';
import {
  clearAllSnitchSubmissionsInCloud,
  gmRedeemSnitchRewardInCloud,
  resetPlayerSnitchInCloud,
  savePlayerFactionInCloud,
  subscribeGmSnitchOverview,
  syncOfficialFactionsToCloud,
  updateSnitchRequiredCountInCloud,
  type GmFactionEntry,
} from '../../lib/snitchSystemGm';
import { QrScannerModal } from '../QrScannerModal';
import { OFFICIAL_PLAYER_COUNT, formatPlayerLabel } from '../../lib/playerConfig';

export interface GmSnitchPanelProps {
  syncConfigured?: boolean;
  liveStatus?: LiveConnectionStatus;
  cloudRole?: StaffCloudRole;
  roleShortTag?: string;
  serverTimeOffsetMs?: number;
  initialClaimCard?: string;
  initialClaimToken?: string;
  onClearInitialClaim?: () => void;
  onOpenCloudLogin?: () => void;
  onToast?: (msg: string) => void;
}

function formatClockHMS(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

export const GmSnitchPanel: React.FC<GmSnitchPanelProps> = ({
  syncConfigured: syncConfiguredProp,
  liveStatus = 'unconfigured',
  cloudRole = 'none',
  roleShortTag = '總控',
  serverTimeOffsetMs = 0,
  initialClaimCard,
  initialClaimToken,
  onOpenCloudLogin,
  onToast,
}) => {
  const syncConfigured = useMemo(
    () => syncConfiguredProp ?? isLiveSyncConfigured(),
    [syncConfiguredProp],
  );
  const canRedeem = !syncConfigured || cloudRole === 'command' || cloudRole === 'staff';
  const isCommand = !syncConfigured || cloudRole === 'command';

  const [config, setConfig] = useState<SnitchConfig>({ ...DEFAULT_SNITCH_CONFIG });
  const [factions, setFactions] = useState<GmFactionEntry[]>([]);
  const [submissions, setSubmissions] = useState<SnitchSubmissionRecord[]>([]);
  const [exposures, setExposures] = useState<Record<string, SnitchExposureRecord>>({});
  const [syncError, setSyncError] = useState<string>('');

  const [targetCountInput, setTargetCountInput] = useState<number>(DEFAULT_SNITCH_CONFIG.requiredCount);
  const [factionsExpanded, setFactionsExpanded] = useState<boolean>(false);
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const autoClaimedRef = useRef<string>('');

  useEffect(() => {
    if (syncConfigured && cloudRole === 'none') {
      setFactions([]);
      setSubmissions([]);
      setExposures({});
      return;
    }
    return subscribeGmSnitchOverview({
      onConfig: (cfg) => {
        setSyncError('');
        setConfig(cfg);
        setTargetCountInput(cfg.requiredCount);
      },
      onFactions: (list) => setFactions(list),
      onSubmissions: (subs) => setSubmissions(subs),
      onExposures: (exp) => setExposures(exp),
      onError: (err) => setSyncError(err),
    });
  }, [syncConfigured, cloudRole]);

  useEffect(() => {
    if (!confirmClearAll) return;
    const id = window.setTimeout(() => setConfirmClearAll(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmClearAll]);

  const handleSyncOfficialFactions = async () => {
    if (!isCommand || busyKey) return;
    audioFX.playTick();
    setBusyKey('sync');
    setFeedback(null);
    const existingNames: Record<string, string> = {};
    for (const f of factions) {
      existingNames[f.cardSerial] = f.playerName;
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

  const handleSaveTargetCount = async () => {
    if (!isCommand || busyKey) return;
    audioFX.playTick();
    setBusyKey('count');
    const res = await updateSnitchRequiredCountInCloud(
      targetCountInput,
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playTick();
    setFeedback({ ok: true, message: `已設定每次篤灰需指認 ${targetCountInput} 位參加者。` });
  };

  const handleRedeemSubmission = async (sub: SnitchSubmissionRecord, scannedToken?: string) => {
    if (!canRedeem || busyKey) return;
    if (scannedToken && sub.redeemToken && scannedToken.toUpperCase() !== sub.redeemToken.toUpperCase()) {
      audioFX.playError();
      setFeedback({ ok: false, message: `⛔ 兌獎碼與 ${sub.cardSerial} 不符，請核對手機畫面！` });
      return;
    }
    audioFX.playTick();
    setBusyKey(sub.cardSerial);
    const res = await gmRedeemSnitchRewardInCloud(
      sub.cardSerial,
      roleShortTag,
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
      message: `✅ 已核銷 ${sub.cardSerial}（${sub.playerName}）之 Legendary 傳說級獎勵！`,
    });
    onToast?.(`已核銷 ${sub.cardSerial} 篤灰獎勵`);
  };

  // Auto-locate and notify if navigated via GM Redeem QR link
  useEffect(() => {
    if (!initialClaimCard || !submissions.length) return;
    const key = `${initialClaimCard}:${initialClaimToken || ''}`;
    if (autoClaimedRef.current === key) return;
    const target = submissions.find((s) => s.cardSerial === initialClaimCard);
    if (!target) return;
    autoClaimedRef.current = key;
    setFeedback({
      ok: target.reportStatus === 'won_unclaimed',
      message:
        target.reportStatus === 'won_unclaimed'
          ? `已定位 ${target.cardSerial}（${target.playerName}）待兌獎紀錄，請點「核銷 Legendary 獎勵」確認！`
          : target.reportStatus === 'won_claimed'
          ? `⛔ ${target.cardSerial}（${target.playerName}）已完成過兌獎核銷，請勿重複派發！`
          : `⚠️ ${target.cardSerial} 目前狀態為 ${target.reportStatus}，不可兌獎。`,
    });
  }, [initialClaimCard, initialClaimToken, submissions]);

  const handleTogglePlayerFaction = async (entry: GmFactionEntry, nextFaction: SnitchFaction) => {
    if (!isCommand || busyKey) return;
    audioFX.playTick();
    setBusyKey(`fac_${entry.cardSerial}`);
    const res = await savePlayerFactionInCloud(
      entry.cardSerial,
      entry.playerName,
      nextFaction,
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
    }
  };

  const handleResetOne = async (serial: string) => {
    if (!isCommand || busyKey) return;
    audioFX.playTick();
    setBusyKey(`reset_${serial}`);
    const res = await resetPlayerSnitchInCloud(serial);
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
    } else {
      onToast?.(`已重設 ${serial} 篤灰狀態為 unused`);
    }
  };

  const handleClearAll = async () => {
    if (!isCommand || busyKey) return;
    if (!confirmClearAll) {
      audioFX.playWarningTick();
      setConfirmClearAll(true);
      return;
    }
    setConfirmClearAll(false);
    setBusyKey('clearAll');
    const res = await clearAllSnitchSubmissionsInCloud();
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
    } else {
      audioFX.playTick();
      onToast?.('已清空全部篤灰紀錄');
    }
  };

  const unclaimedCount = submissions.filter((s) => s.reportStatus === 'won_unclaimed').length;
  const claimedCount = submissions.filter((s) => s.reportStatus === 'won_claimed').length;
  const failedCount = submissions.filter((s) => s.reportStatus === 'failed').length;

  const rosterNameByCard = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of factions) {
      map.set(f.cardSerial, f.playerName);
    }
    for (const s of submissions) {
      if (!map.has(s.cardSerial) && s.playerName) {
        map.set(s.cardSerial, s.playerName);
      }
    }
    return map;
  }, [factions, submissions]);

  const punishedPlayers = useMemo(
    () =>
      Object.values(exposures)
        .filter((e) => e.isExposedPunished)
        .sort(
          (a, b) =>
            b.exposedCount - a.exposedCount ||
            a.cardSerial.localeCompare(b.cardSerial, undefined, { numeric: true }),
        ),
    [exposures],
  );

  return (
    <div className="space-y-3 text-xs">
      {syncConfigured && cloudRole === 'none' && (
        <div className="rounded-xl bg-sky-950/75 border border-sky-400/45 px-3 py-2.5 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-start gap-1.5 font-bold text-sky-100 leading-snug">
            <Lock className="w-3.5 h-3.5 text-sky-300 shrink-0 mt-0.5" aria-hidden="true" />
            <span>請先登入工作人員／總控雲端帳號後管理篤灰名單與核銷獎勵。</span>
          </div>
          {onOpenCloudLogin && (
            <button
              type="button"
              onClick={onOpenCloudLogin}
              className="min-h-[40px] px-3 py-1.5 rounded-xl pv-btn-brass text-[11px] font-extrabold shrink-0 flex items-center gap-1"
            >
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              <span>登入</span>
            </button>
          )}
        </div>
      )}

      {syncError && (
        <div
          role="alert"
          className="rounded-xl bg-crimson-900/80 border border-rose-400/55 px-3 py-2 text-xs font-bold text-rose-100"
        >
          {syncError}
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-4 gap-1.5 text-center">
        <div className="rounded-xl bg-amber-950/75 border border-amber-400/55 px-1.5 py-2">
          <div className="text-[10px] font-bold text-amber-200">待兌獎</div>
          <div className="font-mono text-base font-extrabold text-white">{unclaimedCount}</div>
        </div>
        <div className="rounded-xl bg-emerald-950/75 border border-emerald-400/55 px-1.5 py-2">
          <div className="text-[10px] font-bold text-emerald-200">已兌獎</div>
          <div className="font-mono text-base font-extrabold text-white">{claimedCount}</div>
        </div>
        <div className="rounded-xl bg-crimson-900/75 border border-rose-400/55 px-1.5 py-2">
          <div className="text-[10px] font-bold text-rose-200">已失敗</div>
          <div className="font-mono text-base font-extrabold text-white">{failedCount}</div>
        </div>
        <div className="rounded-xl pv-twist-well px-1.5 py-2">
          <div className="text-[10px] font-bold text-gold-300">保密庫</div>
          <div className="font-mono text-base font-extrabold text-gold-200">{factions.length}/{OFFICIAL_PLAYER_COUNT}</div>
        </div>
      </div>

      {/* Real-time Exposed Punishment List */}
      <div
        className={`rounded-2xl border p-3 space-y-2 ${
          punishedPlayers.length > 0
            ? 'bg-crimson-950/85 border-rose-400/75 shadow-[0_0_18px_rgba(244,63,94,0.2)]'
            : 'pv-twist-well border-white/10'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-serif font-extrabold text-xs sm:text-sm text-rose-200 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
            <span>🚨 已觸發曝光懲罰名單（≥ {EXPOSE_PUNISHMENT_THRESHOLD} 次）</span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full font-mono text-[10.5px] font-extrabold border ${
              punishedPlayers.length > 0
                ? 'bg-crimson-800 border-rose-300/80 text-white'
                : 'bg-black/30 border-white/15 text-[#9bb8ab]'
            }`}
          >
            {punishedPlayers.length} 人
          </span>
        </div>
        {punishedPlayers.length === 0 ? (
          <div className="text-[11px] text-[#cbb8c6]">
            目前未有玩家累計被成功指認達 {EXPOSE_PUNISHMENT_THRESHOLD} 次以上。
          </div>
        ) : (
          <div className="space-y-1.5">
            {punishedPlayers.map((rec) => {
              const pName = rosterNameByCard.get(rec.cardSerial) || `村民 ${rec.cardSerial}`;
              const reporters = Object.keys(rec.exposedBy)
                .map((k) => k.replace(/^player_/, ''))
                .sort((a, b) => Number(a) - Number(b));
              return (
                <div
                  key={rec.cardSerial}
                  className="rounded-xl bg-black/40 border border-rose-400/50 px-2.5 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-extrabold text-xs text-white truncate">
                      {formatPlayerLabel(rec.cardSerial)} · {pName}
                    </div>
                    {reporters.length > 0 && (
                      <div className="text-[10.5px] text-rose-200/90 mt-0.5">
                        被舉報來源：{reporters.map((r) => `${r} 號`).join('、')}
                      </div>
                    )}
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-crimson-800 border border-rose-300 text-[10.5px] font-extrabold text-white shrink-0">
                    已曝光 {rec.exposedCount} 次（觸發懲罰）
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Config & Confidential Faction Vault Setup */}
      {isCommand && (
        <div className="rounded-2xl pv-gold-card p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-serif font-extrabold text-sm text-gold-200">
              🕵️ 篤灰規則設定與保密陣營庫
            </span>
            <span className="text-[10px] font-mono text-[#9bb8ab]">
              {syncConfigured ? liveStatus : '本機模式'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label htmlFor="snitch-req-count" className="text-[11px] font-bold text-[#cfe3da]">
              每次需同時猜中人數（目前 {config.requiredCount} 位）：
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="snitch-req-count"
                type="number"
                min={MIN_SNITCH_TARGETS}
                max={MAX_SNITCH_TARGETS}
                value={targetCountInput}
                onChange={(e) =>
                  setTargetCountInput(
                    Math.max(MIN_SNITCH_TARGETS, Math.min(MAX_SNITCH_TARGETS, Number(e.target.value) || 5)),
                  )
                }
                className="w-16 min-h-[38px] px-2 rounded-lg pv-well border border-gold-500/40 text-center font-mono font-bold text-white"
              />
              <button
                type="button"
                disabled={busyKey === 'count'}
                onClick={() => void handleSaveTargetCount()}
                className="min-h-[38px] px-3 rounded-lg pv-btn-brass text-[11px] font-extrabold"
              >
                儲存
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={busyKey === 'sync'}
            onClick={() => void handleSyncOfficialFactions()}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5"
          >
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {busyKey === 'sync' ? '寫入保密庫中…' : `✨ 同步官方 ${OFFICIAL_PLAYER_COUNT} 位村民陣營至保密庫`}
            </span>
          </button>

          {factions.length > 0 && (
            <div className="rounded-xl pv-well p-2.5 space-y-2">
              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  setFactionsExpanded((v) => !v);
                }}
                className="w-full flex items-center justify-between text-[11px] font-extrabold text-gold-200"
              >
                <span>🔒 檢視／微調 {OFFICIAL_PLAYER_COUNT} 位玩家真實陣營（僅 GM 可讀）</span>
                {factionsExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {factionsExpanded && (
                <div className="max-h-56 overflow-y-auto space-y-1 pt-1">
                  {factions.map((f) => {
                    const exp = exposures[f.cardSerial];
                    return (
                      <div
                        key={f.cardSerial}
                        className="flex items-center justify-between gap-2 rounded-lg bg-black/35 px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono font-bold text-white truncate">
                            {formatPlayerLabel(f.cardSerial)} · {f.playerName}
                          </span>
                          {exp && exp.exposedCount > 0 && (
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold border shrink-0 ${
                                exp.isExposedPunished
                                  ? 'bg-crimson-800 border-rose-300 text-white'
                                  : 'bg-amber-950/90 border-amber-400/70 text-amber-200'
                              }`}
                            >
                              {exp.isExposedPunished
                                ? `🚨 曝光 ${exp.exposedCount} 次・已懲罰`
                                : `曝光 ${exp.exposedCount}/${EXPOSE_PUNISHMENT_THRESHOLD}`}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleTogglePlayerFaction(f, 'red')}
                            className={`px-2 py-0.5 rounded font-bold border text-[10px] ${
                              f.faction === 'red'
                                ? 'bg-crimson-800 border-rose-300 text-white'
                                : 'border-white/15 text-[#9bb8ab]'
                            }`}
                          >
                            🔴 紅
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleTogglePlayerFaction(f, 'blue')}
                            className={`px-2 py-0.5 rounded font-bold border text-[10px] ${
                              f.faction === 'blue'
                                ? 'bg-navy-700 border-sky-300 text-white'
                                : 'border-white/15 text-[#9bb8ab]'
                            }`}
                          >
                            🔵 藍
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-3.5 py-2.5 border text-xs font-extrabold ${
            feedback.ok
              ? 'bg-emerald-950/90 border-emerald-400/65 text-emerald-100'
              : 'bg-crimson-900/90 border-rose-400/70 text-rose-100'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* QR Scan Action */}
      <button
        type="button"
        disabled={!canRedeem}
        onClick={() => {
          audioFX.playTick();
          setScannerOpen(true);
        }}
        className="w-full min-h-[46px] px-3 py-2 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-45"
      >
        <Camera className="w-4 h-4" aria-hidden="true" />
        <span>📷 掃描玩家 Legendary 兌獎 QR Code</span>
      </button>

      {/* Submissions & Redemption Queue */}
      <div className="space-y-2">
        {submissions.length === 0 ? (
          <div className="rounded-xl pv-twist-well p-4 text-center text-[#c7b3c3]">
            暫未有玩家送出篤灰紀錄。
          </div>
        ) : (
          submissions.map((sub) => {
            const badge =
              sub.reportStatus === 'won_unclaimed'
                ? 'bg-amber-950/90 border-amber-300/75 text-amber-200'
                : sub.reportStatus === 'won_claimed'
                ? 'bg-emerald-950/90 border-emerald-400/65 text-emerald-200'
                : 'bg-crimson-900/85 border-rose-400/60 text-rose-200';
            const statusText =
              sub.reportStatus === 'won_unclaimed'
                ? '🏆 待兌獎'
                : sub.reportStatus === 'won_claimed'
                ? '✅ 已兌獎'
                : '❌ 已失敗';
            const exp = exposures[sub.cardSerial];
            return (
              <div key={sub.cardSerial} className="rounded-xl pv-twist-card p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-extrabold text-sm text-gold-200 flex items-center gap-1.5 flex-wrap">
                      <span>{formatPlayerLabel(sub.cardSerial)} · {sub.playerName}</span>
                      {exp && exp.exposedCount > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold border ${
                            exp.isExposedPunished
                              ? 'bg-crimson-800 border-rose-300 text-white'
                              : 'bg-amber-950/90 border-amber-400/70 text-amber-200'
                          }`}
                        >
                          {exp.isExposedPunished
                            ? `🚨 曝光 ${exp.exposedCount} 次`
                            : `被指認 ${exp.exposedCount} 次`}
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] font-mono text-[#cbb8c6] mt-0.5">
                      提交：{formatClockHMS(sub.submittedAtMs)}
                      {sub.redeemToken ? ` · 序號：${sub.redeemToken}` : ''}
                      {sub.redeemedAtMs ? ` · 核銷：${formatClockHMS(sub.redeemedAtMs)} (${sub.redeemedBy || 'GM'})` : ''}
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold shrink-0 ${badge}`}>
                    {statusText}
                  </span>
                </div>

                <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-white/10">
                  {sub.reportStatus === 'won_unclaimed' && (
                    <button
                      type="button"
                      disabled={!canRedeem || busyKey === sub.cardSerial}
                      onClick={() => void handleRedeemSubmission(sub)}
                      className="min-h-[38px] px-3 py-1 rounded-xl pv-btn-brass text-[11px] font-extrabold flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>核銷 Legendary 獎勵</span>
                    </button>
                  )}
                  {isCommand && (
                    <button
                      type="button"
                      disabled={busyKey === `reset_${sub.cardSerial}`}
                      onClick={() => void handleResetOne(sub.cardSerial)}
                      className="min-h-[38px] px-2.5 py-1 rounded-xl pv-btn-ghost text-[11px] font-bold flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>重設此人</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {isCommand && submissions.length > 0 && (
        <button
          type="button"
          onClick={() => void handleClearAll()}
          className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 ${
            confirmClearAll
              ? 'bg-crimson-700 border-amber-300 text-white'
              : 'pv-btn-ghost border-rose-500/45 text-rose-200'
          }`}
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
          <span>{confirmClearAll ? '⚠️ 再點一次確認清空全部篤灰紀錄' : '🧹 清空全部篤灰紀錄（彩排復原）'}</span>
        </button>
      )}

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="掃描 Legendary 兌獎 QR"
        subtitle="核銷玩家篤灰猜對後的傳說級獎勵"
        manualPlaceholder="輸入兌獎連結或 3:LEG-XXXX…"
        onResult={(raw) => {
          setScannerOpen(false);
          const parsed = extractSnitchClaimFromScan(raw);
          if (!parsed) {
            setFeedback({ ok: false, message: '無法辨識此兌獎 QR 格式。' });
            return;
          }
          const found = submissions.find((s) => s.cardSerial === parsed.cardSerial);
          if (!found) {
            setFeedback({ ok: false, message: `找不到 ${formatPlayerLabel(parsed.cardSerial)} 的篤灰紀錄。` });
            return;
          }
          void handleRedeemSubmission(found, parsed.token);
        }}
      />

      <div className="rounded-xl pv-twist-well px-3 py-2 text-[10.5px] text-[#cbb8c6] flex items-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
        <span>所有陣營名單僅儲存於 GM 保密庫並由 Firebase 安全規則盲測比對，玩家無法於前端檢視或重猜。</span>
      </div>
    </div>
  );
};
