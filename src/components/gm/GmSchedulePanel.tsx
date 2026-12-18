import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  Cloud,
  Lock,
  Pause,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { audioFX } from '../../lib/audio';
import { isLiveSyncConfigured } from '../../lib/firebaseConfig';
import type { LiveConnectionStatus, StaffCloudRole } from '../../lib/liveSync';
import {
  buildDefaultScheduleFromTimeline,
  clearGameScheduleInCloud,
  evaluateScheduleAt,
  formatScheduleClockHHMM,
  formatScheduleCountdown,
  pauseSchedule,
  resumeSchedule,
  saveGameScheduleInCloud,
  shiftCurrentAndFuturePhases,
  type GameScheduleState,
  type SchedulePhase,
} from '../../lib/gameSchedule';

export interface GmSchedulePanelProps {
  schedule: GameScheduleState | null;
  syncConfigured?: boolean;
  liveStatus?: LiveConnectionStatus;
  cloudRole?: StaffCloudRole;
  serverTimeOffsetMs?: number;
  onOpenCloudLogin?: () => void;
  onToast?: (msg: string) => void;
}

function toLocalDatetimeInputValue(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

function fromLocalDatetimeInputValue(raw: string): number | null {
  if (!raw) return null;
  const parsed = new Date(raw).getTime();
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null;
}

export const GmSchedulePanel: React.FC<GmSchedulePanelProps> = ({
  schedule,
  syncConfigured: syncConfiguredProp,
  liveStatus = 'unconfigured',
  cloudRole = 'none',
  serverTimeOffsetMs = 0,
  onOpenCloudLogin,
  onToast,
}) => {
  const syncConfigured = useMemo(
    () => syncConfiguredProp ?? isLiveSyncConfigured(),
    [syncConfiguredProp],
  );
  const isCommand = !syncConfigured || cloudRole === 'command';

  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;
  const getServerNow = () => Date.now() + serverTimeOffsetRef.current;

  const [serverNowMs, setServerNowMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);
  const [draftPhases, setDraftPhases] = useState<SchedulePhase[]>(() => schedule?.phases ?? []);
  const [presetStartInput, setPresetStartInput] = useState<string>(() => {
    const now = Date.now() + serverTimeOffsetMs;
    const rounded = Math.ceil(now / 60_000) * 60_000;
    return toLocalDatetimeInputValue(rounded);
  });
  const [extendedDay40, setExtendedDay40] = useState<boolean>(false);
  const [customShiftMin, setCustomShiftMin] = useState<number>(5);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);

  useEffect(() => {
    setDraftPhases(schedule?.phases ?? []);
  }, [schedule]);

  useEffect(() => {
    const update = () => setServerNowMs(Date.now() + serverTimeOffsetRef.current);
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [serverTimeOffsetMs]);

  const evalRes = useMemo(
    () => evaluateScheduleAt(schedule, serverNowMs),
    [schedule, serverNowMs],
  );

  const persistSchedule = async (next: GameScheduleState, toastText: string, actionKey: string) => {
    if (!isCommand || busyKey) return;
    setBusyKey(actionKey);
    setFeedback(null);
    const res = await saveGameScheduleInCloud(
      next,
      cloudRole === 'command' ? '總控' : '本機',
    );
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, msg: res.error });
      return;
    }
    audioFX.playVictory();
    setFeedback({ ok: true, msg: toastText });
    onToast?.(toastText);
  };

  const handleTogglePause = () => {
    if (!schedule || schedule.phases.length === 0) return;
    const now = getServerNow();
    if (schedule.isPaused) {
      const resumed = resumeSchedule(schedule, now);
      void persistSchedule(resumed, '▶️ 已恢復倒計時，所有當前及後續回合已自動順延補償暫停時間！', 'resume');
    } else {
      const paused = pauseSchedule(schedule, now);
      void persistSchedule(paused, '⏸ 已暫停全場回合時間表計時！', 'pause');
    }
  };

  const handleShiftPhases = (deltaMinutes: number) => {
    if (!schedule || schedule.phases.length === 0 || !Number.isFinite(deltaMinutes) || deltaMinutes === 0) {
      return;
    }
    const now = getServerNow();
    const shifted = shiftCurrentAndFuturePhases(schedule, deltaMinutes, now);
    const label = deltaMinutes > 0 ? `延長 +${deltaMinutes} 分鐘` : `縮短 ${deltaMinutes} 分鐘`;
    void persistSchedule(shifted, `⏱ 已將當前及後續未結束回合統一${label}！`, 'shift');
  };

  const handleLoadPreset = () => {
    const parsedStart = fromLocalDatetimeInputValue(presetStartInput) ?? getServerNow();
    const built = buildDefaultScheduleFromTimeline(parsedStart, extendedDay40);
    setDraftPhases(built);
    setFeedback({
      ok: true,
      msg: '✨ 已於下方載入完整 15 步時間表草稿，確認後請按「💾 儲存並同步全場時間表」！',
    });
    audioFX.playTick();
  };

  const handleAddPhase = () => {
    const last = draftPhases[draftPhases.length - 1];
    const baseStart = last ? last.endTime : getServerNow();
    const nextPhase: SchedulePhase = {
      phaseId: `phase_${Date.now().toString(36)}`,
      phaseName: `自訂回合 ${draftPhases.length + 1}`,
      startTime: baseStart,
      endTime: baseStart + 30 * 60_000,
    };
    setDraftPhases((prev) => [...prev, nextPhase]);
    audioFX.playTick();
  };

  const handleSaveDraftPhases = () => {
    const invalid = draftPhases.find((p) => !p.phaseName.trim() || p.endTime <= p.startTime);
    if (invalid) {
      audioFX.playError();
      setFeedback({ ok: false, msg: `「${invalid.phaseName || '未命名回合'}」的結束時間必須晚於開始時間。` });
      return;
    }
    const now = getServerNow();
    const nextState: GameScheduleState = {
      phases: draftPhases,
      isPaused: schedule?.isPaused ?? false,
      pausedAt: schedule?.pausedAt ?? null,
      updatedAtMs: now,
    };
    void persistSchedule(nextState, `💾 已同步 ${draftPhases.length} 個回合至全場倒數時間表！`, 'save');
  };

  const handleClearAll = async () => {
    if (!isCommand || busyKey) return;
    if (!confirmClear) {
      audioFX.playTick();
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    setBusyKey('clear');
    const res = await clearGameScheduleInCloud(
      getServerNow(),
      cloudRole === 'command' ? '總控' : '本機',
    );
    setBusyKey(null);
    if (!res.ok) {
      audioFX.playError();
      setFeedback({ ok: false, msg: res.error });
      return;
    }
    audioFX.playTick();
    setDraftPhases([]);
    onToast?.('🧹 已清空全場伺服器倒數時間表');
  };

  return (
    <div className="rounded-2xl pv-gold-card p-4 space-y-3.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-9 h-9 rounded-xl pv-well border border-gold-400/45 flex items-center justify-center text-gold-200 shrink-0">
            <CalendarClock className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="font-serif text-base font-extrabold text-gold-200 tracking-wide truncate">
              🕒 多回合伺服器倒數時間表（常駐頂欄）
            </h3>
            <p className="text-[11px] text-[#9ebbb0] truncate">
              以絕對時間戳記＋伺服器時差計算，無縫自動換回合
            </p>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full pv-well font-mono text-[10.5px] font-bold text-gold-200 shrink-0">
          {draftPhases.length} 回合
        </span>
      </div>

      {syncConfigured && !isCommand && (
        <div className="rounded-xl bg-sky-950/75 border border-sky-400/45 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="flex items-center gap-1.5 text-sky-100 font-bold">
            <Lock className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
            <span>須登入總控帳號方可修改全場時間表（目前唯讀）</span>
          </span>
          {onOpenCloudLogin && (
            <button
              type="button"
              onClick={onOpenCloudLogin}
              className="min-h-[38px] px-3 py-1 rounded-lg pv-btn-brass text-[11px] font-extrabold flex items-center gap-1 shrink-0"
            >
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              <span>登入</span>
            </button>
          )}
        </div>
      )}

      {/* Live Status + Pause/Resume + Shift Controls */}
      {schedule && schedule.phases.length > 0 && (
        <div className="rounded-xl pv-well border border-gold-500/35 p-3 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="min-w-0 space-y-0.5">
              <div className="text-[10.5px] text-[#9ebbb0]">
                {syncConfigured
                  ? liveStatus === 'offline'
                    ? '離線重連中'
                    : '伺服器即時狀態'
                  : '本機時間模擬'}
              </div>
              <div className="font-extrabold text-sm text-gold-200 truncate">
                {evalRes.status === 'active' && evalRes.currentPhase
                  ? evalRes.currentPhase.phaseName
                  : evalRes.nextPhase
                  ? `即將開始：${evalRes.nextPhase.phaseName}`
                  : '所有預排回合已結束'}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="px-2.5 py-1 rounded-xl bg-black/45 border border-gold-400/50 font-mono tabular-nums text-base font-extrabold text-white">
                {evalRes.status === 'ended' ? '00:00' : formatScheduleCountdown(evalRes.remainingMs)}
              </span>
              {isCommand && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={handleTogglePause}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 ${
                    schedule.isPaused ? 'pv-btn-brass' : 'pv-btn-ghost border border-amber-400/50 text-amber-200'
                  }`}
                >
                  {schedule.isPaused ? (
                    <>
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>恢復計時</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>暫停計時</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {isCommand && (
            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="text-[11px] font-bold text-gold-300">
                ⚡ 當前及後續回合統一順延／提前（不留時間斷層）
              </div>
              <div className="grid grid-cols-6 gap-1">
                {[-10, -5, -1, 1, 5, 10].map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => handleShiftPhases(m)}
                    className="min-h-[38px] px-1 py-1 rounded-lg pv-btn-ghost border border-gold-500/30 font-mono text-[11px] font-extrabold text-gold-200"
                  >
                    {m > 0 ? `+${m}分` : `${m}分`}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={customShiftMin}
                  onChange={(e) => setCustomShiftMin(Number(e.target.value) || 0)}
                  className="w-24 min-h-[38px] px-2.5 py-1 rounded-lg bg-black/40 border border-gold-500/35 font-mono text-xs font-bold text-white"
                />
                <span className="text-[11px] text-[#bfd7cd]">分鐘</span>
                <button
                  type="button"
                  disabled={busyKey !== null || customShiftMin === 0}
                  onClick={() => handleShiftPhases(customShiftMin)}
                  className="flex-1 min-h-[38px] px-3 py-1 rounded-lg pv-btn-ghost border border-gold-400/50 text-[11px] font-extrabold text-gold-200"
                >
                  統一平移當前及後續回合
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-3 py-2 text-[11px] font-bold ${
            feedback.ok
              ? 'bg-emerald-950/75 border border-emerald-400/50 text-emerald-200'
              : 'bg-crimson-900/80 border border-rose-400/50 text-rose-100'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Preset & Manual Editor */}
      {isCommand && (
        <div className="space-y-3 pt-1">
          <div className="rounded-xl pv-well p-3 space-y-2 border border-white/10">
            <div className="text-[11px] font-extrabold text-gold-200">
              📅 一鍵生成多回合預設時間表
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
              <div>
                <label className="block text-[10px] text-[#a7c2b6] mb-1">活動開局時間（本機時區）</label>
                <input
                  type="datetime-local"
                  value={presetStartInput}
                  onChange={(e) => setPresetStartInput(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-1 rounded-lg bg-black/40 border border-gold-500/35 font-mono text-[11px] text-white"
                />
              </div>
              <label className="flex items-center gap-2 text-[11px] text-[#d6e7df] cursor-pointer pt-4">
                <input
                  type="checkbox"
                  checked={extendedDay40}
                  onChange={(e) => setExtendedDay40(e.target.checked)}
                  className="w-4 h-4 accent-amber-400"
                />
                <span>日間採用 40 分鐘制</span>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={handleLoadPreset}
                className="min-h-[40px] px-3 py-1.5 rounded-xl pv-btn-ghost border border-gold-400/45 text-[11px] font-extrabold text-gold-200 flex items-center justify-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>載入預設 15 步時間表</span>
              </button>
              <button
                type="button"
                onClick={handleAddPhase}
                className="min-h-[40px] px-3 py-1.5 rounded-xl pv-btn-ghost border border-emerald-400/45 text-[11px] font-extrabold text-emerald-200 flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>新增自訂回合</span>
              </button>
            </div>
          </div>

          {draftPhases.length > 0 && (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {draftPhases.map((p, idx) => (
                <div key={p.phaseId} className="rounded-xl pv-well p-2.5 space-y-2 border border-white/10">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-gold-300 w-5 shrink-0">
                      #{idx + 1}
                    </span>
                    <input
                      type="text"
                      value={p.phaseName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftPhases((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, phaseName: val } : item)),
                        );
                      }}
                      className="flex-1 min-h-[36px] px-2.5 py-1 rounded-lg bg-black/40 border border-white/15 text-xs font-bold text-white"
                    />
                    <button
                      type="button"
                      aria-label={`刪除 ${p.phaseName}`}
                      onClick={() =>
                        setDraftPhases((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="w-8 h-8 rounded-lg bg-crimson-900/60 border border-rose-400/35 flex items-center justify-center text-rose-200 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10.5px]">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[#9ebbb0] shrink-0">開始</span>
                      <input
                        type="datetime-local"
                        value={toLocalDatetimeInputValue(p.startTime)}
                        onChange={(e) => {
                          const ts = fromLocalDatetimeInputValue(e.target.value);
                          if (!ts) return;
                          setDraftPhases((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, startTime: ts } : item)),
                          );
                        }}
                        className="flex-1 min-h-[34px] px-2 py-1 rounded-lg bg-black/35 border border-white/15 font-mono text-[10.5px] text-white"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[#9ebbb0] shrink-0">結束</span>
                      <input
                        type="datetime-local"
                        value={toLocalDatetimeInputValue(p.endTime)}
                        onChange={(e) => {
                          const ts = fromLocalDatetimeInputValue(e.target.value);
                          if (!ts) return;
                          setDraftPhases((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, endTime: ts } : item)),
                          );
                        }}
                        className="flex-1 min-h-[34px] px-2 py-1 rounded-lg bg-black/35 border border-white/15 font-mono text-[10.5px] text-white"
                      />
                    </div>
                  </div>
                  <div className="text-[10px] font-mono text-[#9ebbb0] flex items-center justify-between">
                    <span>
                      時段：{formatScheduleClockHHMM(p.startTime)}–{formatScheduleClockHHMM(p.endTime)}
                    </span>
                    <span>
                      長度：{Math.max(1, Math.round((p.endTime - p.startTime) / 60_000))} 分鐘
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={handleSaveDraftPhases}
              className="min-h-[42px] px-4 py-2 rounded-xl pv-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{busyKey === 'save' ? '同步中…' : '💾 儲存並同步全場時間表'}</span>
            </button>
            <button
              type="button"
              disabled={busyKey !== null || (draftPhases.length === 0 && (!schedule || schedule.phases.length === 0))}
              onClick={() => void handleClearAll()}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-extrabold border disabled:opacity-45 ${
                confirmClear ? 'bg-crimson-900 border-rose-300 text-white' : 'pv-btn-ghost text-rose-200'
              }`}
            >
              {confirmClear ? '⚠️ 再點一次確認清空時間表' : '🧹 清空時間表'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
