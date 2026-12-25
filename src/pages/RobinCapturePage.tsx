import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { audioFX } from '../lib/audio';
import type { LiveConnectionStatus } from '../lib/liveSync';
import { OFFICIAL_PLAYER_COUNT, formatPlayerLabel } from '../lib/playerConfig';
import {
  PLAYER_IDENTITY_EVENT,
  loadPlayerIdentity,
  type PlayerIdentity,
} from '../lib/playerIdentity';
import {
  robinCapturePlayerInCloud,
  subscribeRobinCaptureSession,
} from '../lib/robinCapture';
import {
  DEFAULT_SNITCH_CONFIG,
  formatJailRemainingMMSS,
  getJailDisplayEndAtMs,
  isJailManualReleaseOnly,
  isJailRecordActive,
  type SnitchConfig,
  type SnitchExposureRecord,
} from '../lib/snitchSystem';

export interface RobinCapturePageProps {
  twistUnlocked: boolean;
  liveStatus?: LiveConnectionStatus;
  serverTimeOffsetMs?: number;
  onBack: () => void;
  onNavigate?: (hash: string) => void;
}

export const RobinCapturePage: React.FC<RobinCapturePageProps> = ({
  twistUnlocked,
  liveStatus = 'unconfigured',
  serverTimeOffsetMs = 0,
  onBack,
}) => {
  const [identity, setIdentity] = useState<PlayerIdentity | null>(() => loadPlayerIdentity());
  const [authState, setAuthState] = useState<'checking' | 'authorized' | 'unauthorized'>('checking');
  const [config, setConfig] = useState<SnitchConfig>({ ...DEFAULT_SNITCH_CONFIG });
  const [playerNames, setPlayerNames] = useState<Record<string, string>>({});
  const [exposures, setExposures] = useState<Record<string, SnitchExposureRecord>>({});
  const [syncError, setSyncError] = useState<string>('');

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSerial, setSelectedSerial] = useState<string>('');
  const [confirmTargetSerial, setConfirmTargetSerial] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [serverNowMs, setServerNowMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    const syncIdentity = () => setIdentity(loadPlayerIdentity());
    window.addEventListener(PLAYER_IDENTITY_EVENT, syncIdentity);
    window.addEventListener('storage', syncIdentity);
    return () => {
      window.removeEventListener(PLAYER_IDENTITY_EVENT, syncIdentity);
      window.removeEventListener('storage', syncIdentity);
    };
  }, []);

  useEffect(() => {
    const tick = () => setServerNowMs(Date.now() + serverTimeOffsetRef.current);
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [serverTimeOffsetMs]);

  useEffect(() => {
    setAuthState('checking');
    setSyncError('');
    return subscribeRobinCaptureSession({
      onAuthState: setAuthState,
      onConfig: setConfig,
      onPlayerNames: setPlayerNames,
      onExposures: setExposures,
      onError: setSyncError,
    });
  }, [identity?.cardSerial]);

  useEffect(() => {
    if (!confirmTargetSerial) return;
    const id = window.setTimeout(() => setConfirmTargetSerial(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmTargetSerial]);

  const totalPlayers = config.playerCount || OFFICIAL_PLAYER_COUNT;
  const mySerial = identity?.cardSerial ?? '';

  const allTargets = useMemo(() => {
    const bound: Array<{ serial: string; name: string; isBound: boolean; isJailed: boolean; endMs?: number; isManualOnly?: boolean }> = [];
    const unbound: Array<{ serial: string; name: string; isBound: boolean; isJailed: boolean; endMs?: number; isManualOnly?: boolean }> = [];
    const q = searchQuery.trim().toLowerCase();

    for (let n = 1; n <= totalPlayers; n += 1) {
      const serial = String(n);
      if (mySerial && serial === mySerial) continue;
      const liveName = playerNames[serial]?.trim() || '';
      const isBound = Boolean(liveName);
      const displayName = liveName || `尚未綁定姓名`;
      if (q) {
        const hay = `${serial} ${serial}號 ${liveName}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      const exp = exposures[serial] ?? null;
      const isJailed = isJailRecordActive(exp, serverNowMs);
      const endMs = exp ? getJailDisplayEndAtMs(exp) : undefined;
      const isManualOnly = exp ? isJailManualReleaseOnly(exp) : false;
      const entry = { serial, name: displayName, isBound, isJailed, endMs, isManualOnly };
      if (isBound) {
        bound.push(entry);
      } else {
        unbound.push(entry);
      }
    }

    bound.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant') || Number(a.serial) - Number(b.serial));
    return { bound, unbound };
  }, [totalPlayers, mySerial, playerNames, exposures, searchQuery, serverNowMs]);

  useEffect(() => {
    const allFiltered = [...allTargets.bound, ...allTargets.unbound];
    if (selectedSerial && allFiltered.some((item) => item.serial === selectedSerial)) return;
    if (allFiltered.length === 1) {
      setSelectedSerial(allFiltered[0].serial);
    } else if (!allFiltered.some((item) => item.serial === selectedSerial)) {
      setSelectedSerial('');
    }
  }, [allTargets, selectedSerial]);

  const selectedEntry = useMemo(() => {
    if (!selectedSerial) return null;
    return (
      allTargets.bound.find((item) => item.serial === selectedSerial) ??
      allTargets.unbound.find((item) => item.serial === selectedSerial) ??
      null
    );
  }, [allTargets, selectedSerial]);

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

  const handleCapture = async () => {
    if (!selectedEntry || busy || selectedEntry.isJailed) return;
    if (confirmTargetSerial !== selectedEntry.serial) {
      audioFX.playWarningTick();
      setConfirmTargetSerial(selectedEntry.serial);
      return;
    }
    setConfirmTargetSerial(null);
    setBusy(true);
    setFeedback(null);
    const res = await robinCapturePlayerInCloud(
      selectedEntry.serial,
      Date.now() + serverTimeOffsetRef.current,
    );
    setBusy(false);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, message: res.error });
      return;
    }
    audioFX.playVictory();
    const label = selectedEntry.isBound
      ? `${selectedEntry.name}（${selectedEntry.serial} 號）`
      : `${selectedEntry.serial} 號`;
    setFeedback({
      ok: true,
      message: isJailManualReleaseOnly(res.record)
        ? `已成功收押 ${label}！日間模式已自動倒數 10 分鐘（倒數結束仍鎖定，須由獄卒手動解鎖）。`
        : `已成功收押 ${label}！非日間兩段式已鎖定，待翌日由獄卒啟動坐監倒數。`,
    });
    setSelectedSerial('');
    setSearchQuery('');
  };

  const cardClass = twistUnlocked ? 'pv-twist-card' : 'pv-gold-card';
  const wellClass = twistUnlocked ? 'pv-twist-well' : 'pv-well';

  return (
    <div className="max-w-lg mx-auto px-3.5 pt-4 pb-10 space-y-4">
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            audioFX.playTick();
            onBack();
          }}
          className="min-h-[44px] px-3 py-2 rounded-xl pv-btn-ghost text-xs font-extrabold flex items-center gap-1.5 shrink-0"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>返回首頁</span>
        </button>

        {authState === 'authorized' && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-crimson-950/90 border border-rose-400/55 text-[11px] font-extrabold text-rose-100">
            <span aria-hidden="true">🐦</span>
            <span>紅毛羅賓・捉人收押</span>
          </span>
        )}
      </header>

      {authState === 'checking' && (
        <section className={`rounded-2xl ${cardClass} p-6 text-center space-y-3`}>
          <div
            aria-hidden="true"
            className="w-9 h-9 mx-auto rounded-full border-2 border-gold-400/30 border-t-gold-300 animate-spin"
          />
          <div className="text-sm font-extrabold text-gold-200">正在驗證存取權限…</div>
          {liveStatus === 'offline' && (
            <div className="text-[11px] text-amber-200">目前網路訊號較弱，正在嘗試連線雲端…</div>
          )}
        </section>
      )}

      {authState === 'unauthorized' && (
        <section className={`rounded-2xl ${cardClass} p-6 text-center space-y-3`}>
          <div className="w-12 h-12 mx-auto rounded-2xl bg-black/40 border border-white/15 flex items-center justify-center text-[#9ebbb0]">
            <Lock className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="font-serif text-lg font-extrabold text-gold-200">尚未啟用此頁面權限</h1>
          <p className="text-xs text-[#b7cfc4] leading-relaxed">
            請確認你已先在玩家端綁定自己的編號與姓名，並由總控完成權限指派。
          </p>
          {syncError && (
            <div className="rounded-xl bg-rose-950/75 border border-rose-400/45 px-3 py-2 text-[11px] text-rose-100">
              {syncError}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              onBack();
            }}
            className="w-full min-h-[46px] rounded-xl pv-btn-brass text-xs font-extrabold"
          >
            返回首頁
          </button>
        </section>
      )}

      {authState === 'authorized' && (
        <>
          {syncError && (
            <div className="rounded-xl bg-rose-950/80 border border-rose-400/50 px-3.5 py-2.5 text-[11px] text-rose-100 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{syncError}</span>
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className={`rounded-2xl px-3.5 py-3 border text-xs font-bold flex items-start gap-2 ${
                feedback.ok
                  ? 'bg-emerald-950/85 border-emerald-400/55 text-emerald-100'
                  : 'bg-rose-950/85 border-rose-400/55 text-rose-100'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" aria-hidden="true" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          {/* Card 1: Target Selector (Name-First Dropdown) */}
          <section className={`rounded-2xl ${cardClass} p-4 space-y-3.5`}>
            <div className="space-y-1">
              <h1 className="font-serif text-base font-extrabold text-gold-200 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
                <span>選擇捉到的玩家</span>
              </h1>
              <p className="text-[11px] text-[#bfd7cd] leading-relaxed">
                從下方選單直接依<strong>玩家姓名</strong>（或編號）選擇捉到的目標並按下收押。此頁面僅具備收押權限，無需切換或登出玩家帳號。
              </p>
            </div>

            <div className="relative">
              <Search
                className="w-4 h-4 text-[#8aa69a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="快速搜尋姓名或編號（選填）"
                className={`w-full min-h-[42px] pl-9 pr-3 rounded-xl ${wellClass} border border-gold-500/35 text-xs text-white placeholder:text-[#7e998e] focus:outline-none focus:border-gold-300`}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="robin-target-select" className="block text-[11px] font-bold text-gold-200">
                目標玩家清單（已綁定 {allTargets.bound.length} 人）
              </label>
              <select
                id="robin-target-select"
                value={selectedSerial}
                onChange={(e) => {
                  audioFX.playTick();
                  setSelectedSerial(e.target.value);
                  setConfirmTargetSerial(null);
                  setFeedback(null);
                }}
                className={`w-full min-h-[46px] px-3 rounded-xl ${wellClass} border border-gold-500/45 text-sm font-bold text-white focus:outline-none focus:border-gold-300`}
              >
                <option value="">— 請選擇玩家姓名 —</option>
                {allTargets.bound.length > 0 && (
                  <optgroup label="已綁定玩家（顯示姓名）">
                    {allTargets.bound.map((p) => (
                      <option key={p.serial} value={p.serial}>
                        {p.name}（{p.serial} 號）{p.isJailed ? ' · 坐監中' : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
                {allTargets.unbound.length > 0 && (
                  <optgroup label="尚未綁定編號">
                    {allTargets.unbound.map((p) => (
                      <option key={p.serial} value={p.serial}>
                        {p.serial} 號（尚未綁定姓名）{p.isJailed ? ' · 坐監中' : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            {selectedEntry && (
              <div
                className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
                  selectedEntry.isJailed
                    ? 'bg-crimson-950/65 border-rose-400/55'
                    : 'bg-black/30 border-gold-500/35'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-serif text-sm font-extrabold text-white truncate">
                    {selectedEntry.isBound ? selectedEntry.name : `未綁定姓名`}
                  </div>
                  <div className="text-[11px] font-mono text-gold-200">
                    {formatPlayerLabel(selectedEntry.serial)}
                  </div>
                </div>
                {selectedEntry.isJailed ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-900/90 border border-rose-400/60 text-[10.5px] font-extrabold text-rose-100 shrink-0 font-mono tabular-nums">
                    <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>
                      {selectedEntry.endMs !== undefined
                        ? selectedEntry.isManualOnly && Math.max(0, selectedEntry.endMs - serverNowMs) <= 0
                          ? '坐監中・待手動放監'
                          : `坐監中 ${formatJailRemainingMMSS(Math.max(0, selectedEntry.endMs - serverNowMs))}`
                        : '坐監中・待啟動計時'}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-950/85 border border-emerald-400/55 text-[10.5px] font-extrabold text-emerald-200 shrink-0">
                    <span>自由行動中</span>
                  </span>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={!selectedEntry || busy || selectedEntry.isJailed}
              onClick={() => void handleCapture()}
              className={`w-full min-h-[48px] px-4 rounded-xl font-extrabold text-sm border transition-all active:scale-[0.98] disabled:opacity-45 ${
                confirmTargetSerial && selectedEntry?.serial === confirmTargetSerial
                  ? 'bg-amber-400 border-amber-200 text-pine-950 shadow'
                  : 'bg-crimson-700 hover:bg-crimson-600 border-rose-300/80 text-white'
              }`}
            >
              {busy
                ? '正在收押…'
                : !selectedEntry
                ? '請先選擇玩家姓名'
                : selectedEntry.isJailed
                ? '該玩家目前已經在坐監中'
                : confirmTargetSerial === selectedEntry.serial
                ? `⚠️ 再點一次確認收押 ${selectedEntry.isBound ? `${selectedEntry.name}（${selectedEntry.serial} 號）` : `${selectedEntry.serial} 號`}`
                : '🚨 捉到他！收押進監'}
            </button>
          </section>

          {/* Card 2: Read-Only Currently Jailed Roster */}
          <section className={`rounded-2xl ${cardClass} p-4 space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-sm font-extrabold text-gold-200 flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
                <span>目前坐監中名單（{jailedList.length}）</span>
              </h2>
              <span className="text-[10.5px] font-bold text-[#9ebbb0]">唯讀檢視</span>
            </div>

            {jailedList.length === 0 ? (
              <div className="rounded-xl bg-black/25 border border-white/10 p-4 text-center text-xs text-[#9ebbb0]">
                目前沒有正在坐監的玩家
              </div>
            ) : (
              <div className="space-y-2">
                {jailedList.map((rec) => {
                  const endMs = getJailDisplayEndAtMs(rec);
                  const isManualOnly = isJailManualReleaseOnly(rec);
                  const remMs = endMs !== undefined ? Math.max(0, endMs - serverNowMs) : null;
                  const liveName = playerNames[rec.cardSerial]?.trim() || '尚未綁定';
                  return (
                    <div
                      key={rec.cardSerial}
                      className="rounded-xl bg-crimson-950/55 border border-rose-400/45 px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">
                          {liveName}（{rec.cardSerial} 號）
                        </div>
                        <div className="text-[10px] font-mono text-rose-200/90 mt-0.5 truncate">
                          {rec.jailedBy || '陣營指認達標'}
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/40 border border-amber-400/50 font-mono tabular-nums text-[11px] font-extrabold text-amber-200 shrink-0">
                        <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>
                          {remMs !== null
                            ? isManualOnly && remMs <= 0
                              ? '待手動放監'
                              : formatJailRemainingMMSS(remMs)
                            : '待啟動計時'}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
