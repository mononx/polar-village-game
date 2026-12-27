import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Cloud,
  Lock,
  Play,
  Search,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import { audioFX } from '../../lib/audio';
import { isLiveSyncConfigured } from '../../lib/firebaseConfig';
import type { LiveConnectionStatus, StaffCloudRole } from '../../lib/liveSync';
import { OFFICIAL_PLAYER_COUNT, formatPlayerLabel } from '../../lib/playerConfig';
import {
  JAIL_BAIL_REQUIRED_COINS,
  JAIL_BASE_MINUTES,
  JAIL_THRESHOLD,
  formatJailRemainingMMSS,
  getJailDisplayEndAtMs,
  getJailEndAtMs,
  isJailManualReleaseOnly,
  isJailRecordActive,
  isJailTimerPendingStart,
  type SnitchExposureRecord,
  type SnitchRosterEntry,
} from '../../lib/snitchSystem';
import {
  forceJailPlayerInCloud,
  releaseJailedPlayerInCloud,
  startAllPendingJailTimersInCloud,
  subscribeJailerOverview,
  updateJailBailOrExtendInCloud,
  type JailTimeUpdateAction,
} from '../../lib/snitchSystemGm';
import { PlayerNumberKeypad } from './PlayerNumberKeypad';

const BAIL_COIN_OPTIONS = [5, 4, 3, 2, 1, 0] as const;

export interface FrontlineJailPanelProps {
  syncConfigured?: boolean;
  liveStatus?: LiveConnectionStatus;
  cloudRole?: StaffCloudRole;
  /** STRICTLY true ONLY for Jailer (`jailer@polar-village.hk`). */
  canRelease: boolean;
  /** True for all management accounts (`gm`, `staff`, `jailer`). */
  canForceJail: boolean;
  actorLabel: string;
  serverTimeOffsetMs?: number;
  externalSerial?: string;
  externalScanTick?: number;
  onOpenCloudLogin?: () => void;
  onToast?: (msg: string) => void;
}

function formatClockHMS(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toTimeString().slice(0, 8);
}

/**
 * Least-privilege Frontline Jail Panel for `staff` and `jailer`.
 * Reads ONLY `exposures`, `roster`, and `players` — NEVER subscribes to `gmFactions` or `attempts`.
 */
export const FrontlineJailPanel: React.FC<FrontlineJailPanelProps> = ({
  syncConfigured: syncConfiguredProp,
  liveStatus = 'unconfigured',
  cloudRole = 'none',
  canRelease,
  canForceJail,
  actorLabel,
  serverTimeOffsetMs = 0,
  externalSerial,
  externalScanTick = 0,
  onOpenCloudLogin,
  onToast,
}) => {
  const syncConfigured = useMemo(
    () => syncConfiguredProp ?? isLiveSyncConfigured(),
    [syncConfiguredProp],
  );
  const canRead = !syncConfigured || cloudRole === 'command' || cloudRole === 'staff' || cloudRole === 'jailer';

  const [exposures, setExposures] = useState<Record<string, SnitchExposureRecord>>({});
  const [roster, setRoster] = useState<SnitchRosterEntry[]>([]);
  const [playerNames, setPlayerNames] = useState<Record<string, string>>({});
  const [activePlayerCount, setActivePlayerCount] = useState<number>(OFFICIAL_PLAYER_COUNT);
  const [syncError, setSyncError] = useState('');

  const [lookupSerial, setLookupSerial] = useState<string | null>(null);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [keypadInput, setKeypadInput] = useState('');
  const [confirmForceJailCard, setConfirmForceJailCard] = useState<string | null>(null);
  const [confirmReleaseCard, setConfirmReleaseCard] = useState<string | null>(null);
  const [confirmBatchStart, setConfirmBatchStart] = useState(false);
  const [batchStarting, setBatchStarting] = useState(false);
  const [busyCard, setBusyCard] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [serverNowMs, setServerNowMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const autoReleasedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!externalScanTick || !externalSerial) return;
    setLookupSerial(externalSerial);
    setKeypadInput(externalSerial);
    setConfirmForceJailCard(null);
    setConfirmReleaseCard(null);
    setFeedback(null);
  }, [externalSerial, externalScanTick]);

  useEffect(() => {
    const tick = () => setServerNowMs(Date.now() + serverTimeOffsetRef.current);
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [serverTimeOffsetMs]);

  useEffect(() => {
    if (!canRead) {
      setExposures({});
      setRoster([]);
      setPlayerNames({});
      setSyncError('');
      return;
    }
    return subscribeJailerOverview({
      onConfig: (cfg) => setActivePlayerCount(cfg.playerCount),
      onExposures: (map) => {
        setSyncError('');
        setExposures(map);
      },
      onRoster: setRoster,
      onPlayerNames: setPlayerNames,
      onError: setSyncError,
    });
  }, [canRead]);

  // Auto-release jailed players in RTDB once their countdown expires (when Jailer is viewing #/gm)
  useEffect(() => {
    if (!canRelease) return;
    for (const rec of Object.values(exposures)) {
      if (!rec.isJailed) continue;
      const endMs = getJailEndAtMs(rec);
      if (endMs === undefined || serverNowMs < endMs) continue;
      const key = `${rec.cardSerial}:${endMs}`;
      if (autoReleasedKeysRef.current.has(key)) continue;
      autoReleasedKeysRef.current.add(key);
      void releaseJailedPlayerInCloud(rec.cardSerial, '倒數屆滿自動放監', serverNowMs).then((res) => {
        if (!res.ok) {
          autoReleasedKeysRef.current.delete(key);
        }
      });
    }
  }, [canRelease, exposures, serverNowMs]);

  useEffect(() => {
    if (!confirmForceJailCard) return;
    const id = window.setTimeout(() => setConfirmForceJailCard(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmForceJailCard]);

  useEffect(() => {
    if (!confirmReleaseCard) return;
    const id = window.setTimeout(() => setConfirmReleaseCard(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmReleaseCard]);

  useEffect(() => {
    if (!confirmBatchStart) return;
    const id = window.setTimeout(() => setConfirmBatchStart(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmBatchStart]);

  const resolvePlayerName = (cardSerial: string): string => {
    return (
      playerNames[cardSerial]?.trim() ||
      roster.find((r) => r.cardSerial === cardSerial)?.playerName ||
      '尚未綁定名字'
    );
  };

  const jailedList = useMemo(
    () =>
      Object.values(exposures)
        .filter((rec) => isJailRecordActive(rec, serverNowMs))
        .sort(
          (a, b) =>
            (a.jailedAtMs ?? 0) - (b.jailedAtMs ?? 0) ||
            Number(a.cardSerial) - Number(b.cardSerial),
        ),
    [exposures, serverNowMs],
  );

  const pendingTimerList = useMemo(
    () => jailedList.filter((rec) => isJailTimerPendingStart(rec)),
    [jailedList],
  );

  const handleForceJail = async (cardSerial: string) => {
    if (!canForceJail || busyCard || batchStarting) return;
    if (confirmForceJailCard !== cardSerial) {
      audioFX.playWarningTick();
      setConfirmForceJailCard(cardSerial);
      return;
    }
    setConfirmForceJailCard(null);
    setBusyCard(cardSerial);
    setFeedback(null);
    const res = await forceJailPlayerInCloud(
      cardSerial,
      actorLabel || '工作人員強制收押',
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyCard(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playWarningTick();
    const msg = isJailManualReleaseOnly(res.record)
      ? `已強制坐監 ${formatPlayerLabel(cardSerial)}・${resolvePlayerName(cardSerial)}（日間模式：已自動倒數 10 分鐘，倒數結束仍維持鎖定，須由獄卒或總控手動解鎖）。`
      : `已強制坐監 ${formatPlayerLabel(cardSerial)}・${resolvePlayerName(cardSerial)}（非日間兩段式：尚未開始倒數，需由獄卒或總控啟動倒數或釋放）。`;
    setFeedback({ ok: true, message: msg });
    onToast?.(`已收押 ${formatPlayerLabel(cardSerial)}`);
  };

  const handleRelease = async (cardSerial: string) => {
    if (!canRelease || busyCard || batchStarting) return;
    if (confirmReleaseCard !== cardSerial) {
      audioFX.playWarningTick();
      setConfirmReleaseCard(cardSerial);
      return;
    }
    setConfirmReleaseCard(null);
    setBusyCard(cardSerial);
    setFeedback(null);
    const res = await releaseJailedPlayerInCloud(
      cardSerial,
      '獄卒',
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyCard(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    const msg = `已釋放 ${formatPlayerLabel(cardSerial)}・${resolvePlayerName(cardSerial)}，對方手機已解除坐監封鎖！`;
    setFeedback({ ok: true, message: msg });
    onToast?.(`已釋放 ${formatPlayerLabel(cardSerial)}`);
  };

  const handleBatchStartTimers = async () => {
    if (!canRelease || batchStarting || busyCard || pendingTimerList.length === 0) return;
    if (!confirmBatchStart) {
      audioFX.playWarningTick();
      setConfirmBatchStart(true);
      return;
    }
    setConfirmBatchStart(false);
    setBatchStarting(true);
    setFeedback(null);
    const res = await startAllPendingJailTimersInCloud(Date.now() + serverTimeOffsetRef.current);
    setBatchStarting(false);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    const msg = `▶ 已為 ${res.startedCount} 位囚犯啟動坐監倒數！`;
    setFeedback({ ok: true, message: msg });
    onToast?.(msg);
  };

  const handleUpdateJailTime = async (cardSerial: string, action: JailTimeUpdateAction) => {
    if (action.type === 'startTimer' && !canRelease) return;
    if (!canForceJail || busyCard || batchStarting) return;
    audioFX.playTick();
    setBusyCard(cardSerial);
    setFeedback(null);
    const res = await updateJailBailOrExtendInCloud(
      cardSerial,
      action,
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusyCard(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    const label =
      action.type === 'startTimer'
        ? `▶ 已啟動 ${formatPlayerLabel(cardSerial)} 坐監倒數！`
        : action.type === 'setBail'
        ? `已結算 ${formatPlayerLabel(cardSerial)} 薑餅幣 $${action.paidCoins}/$${JAIL_BAIL_REQUIRED_COINS}（欠 $${JAIL_BAIL_REQUIRED_COINS - action.paidCoins} → +${JAIL_BAIL_REQUIRED_COINS - action.paidCoins} 分）`
        : `已調整 ${formatPlayerLabel(cardSerial)} 刑期 ${action.deltaMinutes > 0 ? `+${action.deltaMinutes}` : action.deltaMinutes} 分鐘`;
    setFeedback({ ok: true, message: label });
    onToast?.(label);
  };

  const renderJailTimerControls = (rec: SnitchExposureRecord) => {
    const displayEndMs = getJailDisplayEndAtMs(rec);
    const isPendingTimer = isJailTimerPendingStart(rec);
    const isManualOnly = isJailManualReleaseOnly(rec);
    const penaltyMinutes = Math.max(0, rec.jailPenaltyMinutes ?? 0);
    const plannedMinutes = JAIL_BASE_MINUTES + penaltyMinutes;
    const remMs = displayEndMs !== undefined ? Math.max(0, displayEndMs - serverNowMs) : 0;
    const isTimeUp = displayEndMs !== undefined && remMs <= 0;
    const isBusy = busyCard === rec.cardSerial || batchStarting;
    const missing =
      rec.bailPaidCoins !== undefined
        ? Math.max(0, JAIL_BAIL_REQUIRED_COINS - rec.bailPaidCoins)
        : null;
    return (
      <div className="rounded-xl bg-black/35 border border-rose-400/35 p-2.5 space-y-2 text-[11px]">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span
            className={`inline-flex items-center gap-1 font-mono tabular-nums font-extrabold ${
              isTimeUp && !isManualOnly ? 'text-emerald-200' : 'text-amber-200'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {isPendingTimer
                ? '⏳ 等待獄卒啟動倒數'
                : isManualOnly && isTimeUp
                ? '⏰ 倒數已滿（請手動按解除坐監）'
                : isManualOnly
                ? `剩餘 ${formatJailRemainingMMSS(remMs)}（需手動解鎖）`
                : isTimeUp
                ? '刑期已滿（已自動放監）'
                : `剩餘 ${formatJailRemainingMMSS(remMs)}`}
            </span>
          </span>
          <span className="font-mono text-[10px] text-rose-100/85">
            {isPendingTimer
              ? `預計 ${plannedMinutes} 分鐘${penaltyMinutes > 0 ? `（含加罰+${penaltyMinutes}分）` : ''}`
              : `預計 ${formatClockHMS(displayEndMs)}${penaltyMinutes > 0 ? `（加罰+${penaltyMinutes}分）` : ''}`}
          </span>
        </div>

        {isPendingTimer && canRelease && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleUpdateJailTime(rec.cardSerial, { type: 'startTimer' })}
            className="w-full min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 border border-amber-100 text-pine-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-[0.98] disabled:opacity-45"
          >
            <Play className="w-3.5 h-3.5 shrink-0 fill-current" aria-hidden="true" />
            <span>{isBusy ? '啟動中…' : `▶ 開始倒數（${plannedMinutes} 分鐘）`}</span>
          </button>
        )}

        <div className="space-y-1">
          <div className="text-[10px] font-bold text-[#d5e3dc]">
            結算 ${JAIL_BAIL_REQUIRED_COINS} 薑餅幣（基本 {JAIL_BASE_MINUTES} 分・每欠 $1 加罰 1 分）
            {rec.bailPaidCoins !== undefined && (
              <span className="ml-1 font-mono text-gold-200">
                ｜已付 ${rec.bailPaidCoins}{missing && missing > 0 ? `（欠$${missing}）` : '（已清）'}
              </span>
            )}
          </div>
          <div className="grid grid-cols-6 gap-1">
            {BAIL_COIN_OPTIONS.map((coins) => {
              const active = rec.bailPaidCoins === coins;
              const penalty = JAIL_BAIL_REQUIRED_COINS - coins;
              return (
                <button
                  key={coins}
                  type="button"
                  disabled={isBusy || !canForceJail}
                  onClick={() => void handleUpdateJailTime(rec.cardSerial, { type: 'setBail', paidCoins: coins })}
                  className={`min-h-[34px] px-1 rounded-lg border font-mono text-[10px] font-extrabold leading-tight flex flex-col items-center justify-center active:scale-95 disabled:opacity-45 ${
                    active
                      ? 'bg-gold-400 text-pine-950 border-gold-200'
                      : 'bg-pine-950/75 text-gold-100 border-gold-500/35 hover:border-gold-300/70'
                  }`}
                >
                  <span>${coins}</span>
                  <span className={`text-[8.5px] ${active ? 'text-pine-900' : 'text-amber-300/90'}`}>
                    {penalty === 0 ? '10分' : `+${penalty}分`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold text-[#c7dbd2] shrink-0">加時調整：</span>
          {([1, 5, -1] as const).map((delta) => (
            <button
              key={delta}
              type="button"
              disabled={isBusy || !canForceJail || (isPendingTimer && delta < 0 && penaltyMinutes <= 0)}
              onClick={() => void handleUpdateJailTime(rec.cardSerial, { type: 'addMinutes', deltaMinutes: delta })}
              className="flex-1 min-h-[32px] rounded-lg pv-well border border-white/20 hover:border-gold-400/55 font-mono text-[10.5px] font-extrabold text-white active:scale-95 disabled:opacity-45"
            >
              {delta > 0 ? `+${delta} 分` : `${delta} 分`}
            </button>
          ))}
        </div>
      </div>
    );
  };

  const lookupExposure = lookupSerial ? exposures[lookupSerial] ?? null : null;
  const lookupIsJailed = isJailRecordActive(lookupExposure, serverNowMs);

  return (
    <div className="space-y-3 text-xs">
      {syncConfigured && !canRead && (
        <div className="rounded-2xl bg-sky-950/75 border border-sky-400/45 px-3.5 py-3 flex items-center justify-between gap-2.5">
          <div className="text-sky-100 leading-relaxed min-w-0">
            <div className="font-extrabold flex items-center gap-1.5">
              <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>尚未登入工作人員雲端帳號</span>
            </div>
            <div className="text-[11px] text-sky-200/85">
              登入後可查詢玩家狀態與執行強制坐監（僅限總控或獄卒帳號可解除坐監）。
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
        <div role="alert" className="rounded-xl bg-crimson-950/85 border border-rose-400/55 px-3 py-2 text-rose-100 font-bold">
          ⚠️ {syncError}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.ok ? 'status' : 'alert'}
          className={`rounded-xl px-3.5 py-2.5 font-bold border ${
            feedback.ok
              ? 'bg-emerald-950/85 border-emerald-400/55 text-emerald-100'
              : 'bg-crimson-900/85 border-rose-400/55 text-rose-100'
          }`}
        >
          {feedback.ok ? '✅ ' : '❌ '}
          {feedback.message}
        </div>
      )}

      {/* Card 1: Player Number Lookup & Force Jail */}
      <section className="rounded-2xl pv-gold-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5">
            <Search className="w-4 h-4 text-gold-300 shrink-0" aria-hidden="true" />
            <span>玩家編號查詢與強制坐監</span>
          </h2>
          <span className="px-2 py-0.5 rounded-full pv-well border border-gold-400/30 font-mono text-[10px] text-[#bfd7cd]">
            {syncConfigured ? liveStatus : '單機'}
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-gold-200">
              選擇玩家（共 {activePlayerCount} 人）
            </span>
            <button
              type="button"
              disabled={!canRead}
              onClick={() => {
                audioFX.playTick();
                setKeypadOpen((v) => !v);
              }}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-extrabold transition-colors disabled:opacity-45 ${
                keypadOpen
                  ? 'bg-gold-400 text-pine-950 border-gold-200'
                  : 'pv-well border-gold-500/35 text-gold-200'
              }`}
            >
              {keypadOpen ? '⌨️ 收起九宮格' : '⌨️ 單手九宮格'}
            </button>
          </div>
          <select
            aria-label="選擇玩家（查詢與強制坐監）"
            disabled={!canRead}
            value={lookupSerial ?? ''}
            onChange={(e) => {
              const serial = e.target.value;
              audioFX.playTick();
              setFeedback(null);
              setConfirmForceJailCard(null);
              setConfirmReleaseCard(null);
              setLookupSerial(serial || null);
              setKeypadInput(serial || '');
            }}
            className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-[#071811] border border-gold-500/45 font-mono text-xs font-bold text-white focus:outline-none focus:border-gold-300 disabled:opacity-45"
          >
            <option value="">— 請選擇玩家編號與名字 —</option>
            {Array.from({ length: activePlayerCount }, (_, idx) => {
              const serial = String(idx + 1);
              const rec = exposures[serial];
              const jailed = isJailRecordActive(rec, serverNowMs);
              const name = resolvePlayerName(serial);
              return (
                <option key={serial} value={serial}>
                  {formatPlayerLabel(serial)}・{name}（{jailed ? '🔒 坐監中' : `自由・指證 ${rec?.exposedCount ?? 0}/${JAIL_THRESHOLD}`}）
                </option>
              );
            })}
          </select>

          {keypadOpen && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-pine-950/85 border border-gold-500/30 font-mono text-xs">
                <span className="text-[#9ebbb0]">輸入編號 (1–{activePlayerCount})：</span>
                <strong className="text-base text-gold-200">{keypadInput || '—'}</strong>
              </div>
              <PlayerNumberKeypad
                value={keypadInput}
                onChange={setKeypadInput}
                submitLabel="查詢"
                disabled={!canRead}
                onSubmit={() => {
                  const n = Number(keypadInput);
                  if (!Number.isInteger(n) || n < 1 || n > activePlayerCount) {
                    audioFX.playError();
                    setFeedback({ ok: false, message: `請輸入 1 至 ${activePlayerCount} 之間的玩家編號。` });
                    return;
                  }
                  const serial = String(n);
                  setFeedback(null);
                  setConfirmForceJailCard(null);
                  setConfirmReleaseCard(null);
                  setLookupSerial(serial);
                }}
              />
            </div>
          )}
        </div>

        {lookupSerial && (
          <div
            className={`rounded-2xl border p-3.5 space-y-2.5 ${
              lookupIsJailed
                ? 'bg-crimson-950/70 border-rose-400/60'
                : 'pv-well border-emerald-400/35'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-serif text-base font-extrabold text-white flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono text-gold-200">{formatPlayerLabel(lookupSerial)}</span>
                  <span className="truncate">{resolvePlayerName(lookupSerial)}</span>
                </div>
                <div className="text-[11px] font-mono text-[#bfd7cd] mt-0.5 flex items-center gap-2 flex-wrap">
                  <span>被指證 {lookupExposure?.exposedCount ?? 0}/{JAIL_THRESHOLD}</span>
                  {lookupIsJailed && lookupExposure?.jailedAtMs ? (
                    <span className="text-rose-200">
                      入獄 {formatClockHMS(lookupExposure.jailedAtMs)}
                    </span>
                  ) : null}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full border text-[10.5px] font-extrabold shrink-0 ${
                  lookupIsJailed
                    ? 'bg-rose-700/90 border-rose-300/70 text-white'
                    : 'bg-emerald-950/85 border-emerald-400/55 text-emerald-200'
                }`}
              >
                {lookupIsJailed ? '🔒 坐監中' : '自由活動'}
              </span>
            </div>

            {lookupIsJailed && lookupExposure && renderJailTimerControls(lookupExposure)}

            {!lookupIsJailed ? (
              canForceJail && (
                <button
                  type="button"
                  disabled={busyCard === lookupSerial}
                  onClick={() => void handleForceJail(lookupSerial)}
                  className={`w-full min-h-[46px] rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] disabled:opacity-50 ${
                    confirmForceJailCard === lookupSerial
                      ? 'bg-amber-400 border-amber-200 text-pine-950 shadow'
                      : 'bg-crimson-800 hover:bg-crimson-700 border-rose-400/75 text-white'
                  }`}
                >
                  <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {busyCard === lookupSerial
                      ? '收押處理中…'
                      : confirmForceJailCard === lookupSerial
                      ? `⚠️ 再點一次確認收押 ${formatPlayerLabel(lookupSerial)}`
                      : '強制坐監'}
                  </span>
                </button>
              )
            ) : canRelease ? (
              <button
                type="button"
                disabled={busyCard === lookupSerial}
                onClick={() => void handleRelease(lookupSerial)}
                className={`w-full min-h-[48px] rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] disabled:opacity-50 ${
                  confirmReleaseCard === lookupSerial
                    ? 'bg-amber-400 border-amber-200 text-pine-950 shadow'
                    : 'bg-emerald-700 hover:bg-emerald-600 border-emerald-300/80 text-white'
                }`}
              >
                <Unlock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {busyCard === lookupSerial
                    ? '正在解除坐監…'
                    : confirmReleaseCard === lookupSerial
                    ? `⚠️ 再點一次確認釋放 ${formatPlayerLabel(lookupSerial)}`
                    : '一鍵解除坐監'}
                </span>
              </button>
            ) : (
              <div className="rounded-xl bg-rose-950/90 border border-rose-400/50 px-3 py-2 text-center text-[11px] font-extrabold text-rose-200 flex items-center justify-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>🔒 坐監中（需由總控或獄卒釋放）</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Card 2: Currently Jailed Roster */}
      <section className="rounded-2xl pv-gold-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
            <span>正在坐監名單總覽（{jailedList.length}）</span>
          </h2>
          <span className="text-[10.5px] font-bold text-[#9ebbb0]">
            {canRelease ? '可執行放監' : '僅限總控或獄卒釋放'}
          </span>
        </div>

        {canRelease && pendingTimerList.length > 0 && (
          <button
            type="button"
            disabled={batchStarting || Boolean(busyCard)}
            onClick={() => void handleBatchStartTimers()}
            className={`w-full min-h-[46px] px-3 rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 shadow transition-all active:scale-[0.98] disabled:opacity-50 ${
              confirmBatchStart
                ? 'bg-amber-300 border-white text-pine-950'
                : 'bg-amber-400 hover:bg-amber-300 border-amber-100 text-pine-950'
            }`}
          >
            <Play className="w-4 h-4 shrink-0 fill-current" aria-hidden="true" />
            <span>
              {batchStarting
                ? '正在啟動全部倒數…'
                : confirmBatchStart
                ? `⚠️ 再點一次確認：同時啟動 ${pendingTimerList.length} 位囚犯倒數`
                : `▶ 一鍵為全部待計時囚犯啟動倒數（${pendingTimerList.length} 人）`}
            </span>
          </button>
        )}

        {jailedList.length === 0 ? (
          <div className="rounded-xl bg-black/25 border border-white/10 p-5 text-center space-y-1">
            <CheckCircle2 className="w-6 h-6 text-emerald-300 mx-auto" aria-hidden="true" />
            <div className="text-xs font-extrabold text-emerald-200">目前沒有正在坐監的玩家</div>
            <div className="text-[11px] text-[#9ebbb0]">
              被指證滿 {JAIL_THRESHOLD} 次或被管理人員強制坐監後，會即時顯示在此處。
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {jailedList.map((rec) => {
              const isConfirming = confirmReleaseCard === rec.cardSerial;
              const isBusy = busyCard === rec.cardSerial;
              return (
                <div
                  key={rec.cardSerial}
                  className="rounded-2xl bg-crimson-950/65 border border-rose-400/55 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-serif text-base font-extrabold text-white flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-gold-200">
                          {formatPlayerLabel(rec.cardSerial)}
                        </span>
                        <span className="truncate">{resolvePlayerName(rec.cardSerial)}</span>
                      </div>
                      <div className="text-[10.5px] font-mono text-rose-200/90 mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>指證 {rec.exposedCount}/{JAIL_THRESHOLD}</span>
                        <span>入獄 {formatClockHMS(rec.jailedAtMs)}</span>
                        <span>{rec.jailedBy ? rec.jailedBy : '陣營指認達標'}</span>
                      </div>
                    </div>
                    {!canRelease && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-950/90 border border-rose-400/50 text-[10px] font-extrabold text-rose-200 shrink-0 whitespace-nowrap">
                        <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>需由總控或獄卒釋放</span>
                      </span>
                    )}
                  </div>

                  {renderJailTimerControls(rec)}

                  {canRelease && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRelease(rec.cardSerial)}
                      className={`w-full min-h-[48px] rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] disabled:opacity-50 ${
                        isConfirming
                          ? 'bg-amber-400 border-amber-200 text-pine-950 shadow'
                          : 'bg-emerald-700 hover:bg-emerald-600 border-emerald-300/80 text-white'
                      }`}
                    >
                      <Unlock className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {isBusy
                          ? '正在解除坐監…'
                          : isConfirming
                          ? `⚠️ 再點一次確認釋放 ${formatPlayerLabel(rec.cardSerial)}`
                          : '一鍵解除坐監'}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
