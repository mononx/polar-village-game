import React, { useEffect, useMemo, useState } from 'react';
import { INITIAL_CHECKPOINTS } from '../../data/lore';
import { calculateGroupAreaControl } from '../../data/handbook';
import { clampBarrier, evaluateMapControl, type CheckpointState } from '../../lib/scoring';
import { audioFX } from '../../lib/audio';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import { AlertTriangle, ChevronRight, Copy, RotateCcw, Undo2 } from 'lucide-react';

const GM_CP_STORAGE = 'polar_gm_checkpoints_v1';
const GM_LOG_STORAGE = 'polar_gm_area_log_v1';
const GM_TOTAL_STICKERS_STORAGE = 'polar_gm_total_stickers_v1';
const GM_AREA_MODE_STORAGE = 'polar_gm_area_mode_v1';
const GM_AREA_DECREE_STORAGE = 'polar_gm_area_decree_v1';
const GM_AREA_DECREE_TARGET_STORAGE = 'polar_gm_area_decree_target_v1';
const GM_AREA_FILTER_STORAGE = 'polar_gm_area_filter_v1';
const MAX_LOG_RETENTION = 200;

type AreaMode = 'rulebook' | 'meeting';
type CheckpointFilter = 'all' | 1 | 2 | 3 | 4 | 5;
type DecreeTargetTeam = 'blue' | 'red';

interface AreaActionLog {
  id: string;
  ts: string;
  cpId: number;
  label: string;
  delta: number;
  stickersAdded: number;
  prevBarrier: number;
}

function loadAreaMode(): AreaMode {
  try {
    const saved = localStorage.getItem(GM_AREA_MODE_STORAGE);
    if (saved === 'rulebook' || saved === 'meeting') return saved;
  } catch {
    // ignore
  }
  return 'rulebook';
}

function loadDecreeFlipId(): number | null {
  try {
    const saved = localStorage.getItem(GM_AREA_DECREE_STORAGE);
    if (saved) {
      const n = Number(saved);
      if (n >= 1 && n <= 5) return n;
    }
  } catch {
    // ignore
  }
  return null;
}

function loadDecreeTargetTeam(): DecreeTargetTeam {
  try {
    const saved = localStorage.getItem(GM_AREA_DECREE_TARGET_STORAGE);
    if (saved === 'blue' || saved === 'red') return saved;
  } catch {
    // ignore
  }
  return 'blue';
}

function loadCpFilter(): CheckpointFilter {
  try {
    const saved = localStorage.getItem(GM_AREA_FILTER_STORAGE);
    if (saved === 'all') return 'all';
    const n = Number(saved);
    if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n;
  } catch {
    // ignore
  }
  return 'all';
}

export const AreaControlPanel: React.FC = () => {
  const [mode, setMode] = useState<AreaMode>(loadAreaMode);
  const [cpFilter, setCpFilter] = useState<CheckpointFilter>(loadCpFilter);

  const [checkpoints, setCheckpoints] = useState<CheckpointState[]>(() => {
    try {
      const raw = localStorage.getItem(GM_CP_STORAGE);
      if (raw) return JSON.parse(raw) as CheckpointState[];
    } catch {
      // ignore
    }
    return INITIAL_CHECKPOINTS.map((c) => ({ ...c }));
  });

  const [logs, setLogs] = useState<AreaActionLog[]>(() => {
    try {
      const raw = localStorage.getItem(GM_LOG_STORAGE);
      if (raw) return (JSON.parse(raw) as AreaActionLog[]).slice(0, MAX_LOG_RETENTION);
    } catch {
      // ignore
    }
    return [];
  });

  const [totalStickers, setTotalStickers] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(GM_TOTAL_STICKERS_STORAGE);
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 0) {
          return Math.floor(parsed);
        }
      }
      const rawLogs = localStorage.getItem(GM_LOG_STORAGE);
      if (rawLogs) {
        const parsedLogs = JSON.parse(rawLogs) as AreaActionLog[];
        return parsedLogs.reduce((acc, item) => acc + (item.stickersAdded || 0), 0);
      }
    } catch {
      // ignore
    }
    return 0;
  });

  const [decreeFlipId, setDecreeFlipId] = useState<number | null>(loadDecreeFlipId);
  const [decreeTargetTeam, setDecreeTargetTeam] = useState<DecreeTargetTeam>(loadDecreeTargetTeam);
  const [copiedMsg, setCopiedMsg] = useState('');
  const [clampNotice, setClampNotice] = useState('');
  const [modeSwitchWarning, setModeSwitchWarning] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [logsExpanded, setLogsExpanded] = useState(false);

  // Group mode Area Control calculator inputs
  const [meetingCpId, setMeetingCpId] = useState<number>(() => (cpFilter === 'all' ? 1 : cpFilter));
  const [declaredPlayers, setDeclaredPlayers] = useState<number>(3);
  const [groupCoins, setGroupCoins] = useState<number>(6);
  const [hasAnyBlue, setHasAnyBlue] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(GM_AREA_MODE_STORAGE, mode);
    } catch {
      // ignore
    }
  }, [mode]);

  useEffect(() => {
    try {
      localStorage.setItem(GM_AREA_FILTER_STORAGE, String(cpFilter));
    } catch {
      // ignore
    }
  }, [cpFilter]);

  useEffect(() => {
    try {
      if (decreeFlipId === null) {
        localStorage.removeItem(GM_AREA_DECREE_STORAGE);
      } else {
        localStorage.setItem(GM_AREA_DECREE_STORAGE, String(decreeFlipId));
      }
    } catch {
      // ignore
    }
  }, [decreeFlipId]);

  useEffect(() => {
    try {
      localStorage.setItem(GM_AREA_DECREE_TARGET_STORAGE, decreeTargetTeam);
    } catch {
      // ignore
    }
  }, [decreeTargetTeam]);

  useEffect(() => {
    try {
      localStorage.setItem(GM_CP_STORAGE, JSON.stringify(checkpoints));
    } catch {
      // ignore
    }
  }, [checkpoints]);

  useEffect(() => {
    try {
      localStorage.setItem(GM_LOG_STORAGE, JSON.stringify(logs.slice(0, MAX_LOG_RETENTION)));
    } catch {
      // ignore
    }
    if (logs.length === 0) {
      setModeSwitchWarning(false);
    }
  }, [logs]);

  useEffect(() => {
    try {
      localStorage.setItem(GM_TOTAL_STICKERS_STORAGE, String(totalStickers));
    } catch {
      // ignore
    }
  }, [totalStickers]);

  useEffect(() => {
    if (!confirmReset) return;
    const id = window.setTimeout(() => setConfirmReset(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmReset]);

  useEffect(() => {
    if (!clampNotice) return;
    const id = window.setTimeout(() => setClampNotice(''), 3000);
    return () => window.clearTimeout(id);
  }, [clampNotice]);

  const mapEval = useMemo(
    () => evaluateMapControl(checkpoints, decreeFlipId, decreeTargetTeam),
    [checkpoints, decreeFlipId, decreeTargetTeam],
  );

  const resolveDecreeOwner = (barrier: number): 'blue' | 'red' =>
    barrier < 0 ? 'blue' : barrier > 0 ? 'red' : decreeTargetTeam;

  const selectedDecreeCp = useMemo(
    () => (decreeFlipId !== null ? checkpoints.find((c) => c.id === decreeFlipId) ?? null : null),
    [checkpoints, decreeFlipId],
  );

  const meetingPreview = useMemo(
    () => calculateGroupAreaControl({ declaredPlayers, coins: groupCoins, hasAnyBlue }),
    [declaredPlayers, groupCoins, hasAnyBlue],
  );

  const visibleCheckpoints = useMemo(
    () => (cpFilter === 'all' ? checkpoints : checkpoints.filter((cp) => cp.id === cpFilter)),
    [checkpoints, cpFilter],
  );

  const handleModeSwitch = (nextMode: AreaMode) => {
    if (nextMode === mode) return;
    audioFX.playTick();
    if (logs.length > 0) {
      setModeSwitchWarning(true);
    }
    setMode(nextMode);
  };

  const applyBarrierAction = (cpId: number, delta: number, stickersAdded: number, label: string) => {
    audioFX.playTick();
    const target = checkpoints.find((c) => c.id === cpId);
    if (!target) return;
    const prevBarrier = target.barrier;
    const rawNext = prevBarrier + delta;
    const nextBarrier = clampBarrier(rawNext);
    if (rawNext !== nextBarrier) {
      setClampNotice(
        `⚠️ 據點 ${cpId} 結界已達${nextBarrier >= 5 ? '上限 +5' : '下限 −5'}，超出格數自動封頂（貼紙照常記入）`,
      );
    }
    setCheckpoints((prev) =>
      prev.map((cp) => (cp.id === cpId ? { ...cp, barrier: nextBarrier } : cp)),
    );
    setTotalStickers((prev) => prev + stickersAdded);
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    setLogs((prev) => [
      { id: `${Date.now()}-${Math.random()}`, ts, cpId, label, delta, stickersAdded, prevBarrier },
      ...prev.slice(0, MAX_LOG_RETENTION - 1),
    ]);
  };

  const undoLastAction = () => {
    if (logs.length === 0) return;
    audioFX.playTick();
    const [last, ...rest] = logs;
    setCheckpoints((prev) =>
      prev.map((cp) => (cp.id === last.cpId ? { ...cp, barrier: last.prevBarrier } : cp)),
    );
    setTotalStickers((prev) => Math.max(0, prev - last.stickersAdded));
    setLogs(rest);
  };

  const applyMeetingCommit = () => {
    if (meetingPreview.points <= 0) {
      audioFX.playError();
      return;
    }
    const label = `組隊${declaredPlayers}人投${groupCoins}幣(${hasAnyBlue ? '含藍→全歸藍' : '全紅'})`;
    applyBarrierAction(meetingCpId, meetingPreview.barrierDelta, groupCoins, label);
  };

  const handleResetTap = () => {
    if (!confirmReset) {
      audioFX.playWarningTick();
      setConfirmReset(true);
      return;
    }
    audioFX.playTick();
    setConfirmReset(false);
    setModeSwitchWarning(false);
    setClampNotice('');
    setCheckpoints(INITIAL_CHECKPOINTS.map((c) => ({ ...c })));
    setDecreeFlipId(null);
    setDecreeTargetTeam('blue');
    setTotalStickers(0);
    setLogs([]);
  };

  const copyBarrierBroadcast = async () => {
    audioFX.playTick();
    const seats = mapEval.sledSeats === 'UNLIMITED' ? '全員無限' : `${mapEval.sledSeats} 席`;
    const decreeNote = decreeFlipId ? `\n📜（聖誕手令已逆轉：據點 ${decreeFlipId}）` : '';
    const text =
      '⚖️【極地惡童感化村・5 大據點即時戰況】\n' +
      checkpoints
        .map((cp) => {
          const valLabel = cp.barrier > 0 ? `+${cp.barrier}` : `${cp.barrier}`;
          const rawOwner = cp.barrier > 0 ? '🔵藍隊' : cp.barrier < 0 ? '🔴紅隊' : '中立';
          if (decreeFlipId === cp.id) {
            const flippedOwner = resolveDecreeOwner(cp.barrier) === 'blue' ? '🔵藍隊' : '🔴紅隊';
            return `• 據點 ${cp.id}：${valLabel}（原${rawOwner} ➔ 📜聖誕手令已逆轉，改歸${flippedOwner}）`;
          }
          return `• 據點 ${cp.id}：${valLabel}（${rawOwner}）`;
        })
        .join('\n') +
      decreeNote +
      `\n🏆 藍隊 ${mapEval.blueCount} 據點 vs 紅隊 ${mapEval.redCount} 據點（總和 ${mapEval.netBarrierSum > 0 ? `+${mapEval.netBarrierSum}` : mapEval.netBarrierSum}）｜🛷 雪橇座位：${seats}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg('已複製據點戰況廣播！');
    } catch {
      setCopiedMsg(text);
    }
    setTimeout(() => setCopiedMsg(''), 3500);
  };

  return (
    <section className="space-y-3">
      {/* Live Scoreboard Banner */}
      <div className="rounded-2xl pv-gold-card p-3.5 space-y-2.5">
        <div className="grid grid-cols-4 gap-1.5 text-center">
          <div className="rounded-xl bg-navy-900/85 border border-sky-400/50 p-2">
            <div className="text-[11px] text-sky-300">藍隊據點</div>
            <div className="font-mono text-lg font-extrabold text-white">{mapEval.blueCount}</div>
          </div>
          <div className="rounded-xl bg-crimson-900/85 border border-rose-400/50 p-2">
            <div className="text-[11px] text-rose-300">紅隊據點</div>
            <div className="font-mono text-lg font-extrabold text-white">{mapEval.redCount}</div>
          </div>
          <div className="rounded-xl bg-pine-950 border border-gold-400/50 p-2">
            <div className="text-[11px] text-gold-300">雪橇座位</div>
            <div className="font-mono text-base font-extrabold text-gold-200">
              {mapEval.sledSeats === 'UNLIMITED' ? '無限' : `${mapEval.sledSeats}席`}
            </div>
          </div>
          <div className="rounded-xl bg-pine-950 border border-amber-400/40 p-2">
            <div className="text-[11px] text-amber-300">已派貼紙</div>
            <div className="font-mono text-base font-extrabold text-amber-200">{totalStickers}</div>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-[#b5cdc3]">
          <span>
            結界總和：<strong className="font-mono text-white">{mapEval.netBarrierSum > 0 ? `+${mapEval.netBarrierSum}` : mapEval.netBarrierSum}</strong>
          </span>
          <span>
            目前領先：
            <strong className={mapEval.winner === 'blue' ? 'text-sky-300' : mapEval.winner === 'red' ? 'text-rose-300' : 'text-gold-300'}>
              {mapEval.winner === 'blue' ? '🔵 藍隊洗心者' : mapEval.winner === 'red' ? '🔴 紅隊壞細路' : '⚖️ 平手比總貼紙'}
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => void copyBarrierBroadcast()}
            className="min-h-[44px] py-2 rounded-xl bg-gold-400 text-pine-950 text-xs font-extrabold flex items-center justify-center gap-1 active:scale-[0.98]"
          >
            <Copy className="w-3.5 h-3.5 shrink-0" />
            <span>複製戰況廣播</span>
          </button>
          <button
            type="button"
            disabled={logs.length === 0}
            onClick={undoLastAction}
            className="min-h-[44px] py-2 rounded-xl bg-pine-800 border border-gold-500/35 text-xs font-bold text-gold-200 flex items-center justify-center gap-1 disabled:opacity-40 active:scale-[0.98]"
          >
            <Undo2 className="w-3.5 h-3.5 shrink-0" />
            <span>撤銷上一步 ({logs.length})</span>
          </button>
        </div>
        {copiedMsg && <div className="text-xs text-emerald-300 font-bold text-center">{copiedMsg}</div>}

        {/* Compact Status Button for Low-Frequency Settings (Rule Mode & Santa's Decree) */}
        <div className="pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              setSettingsModalOpen(true);
            }}
            className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-xs font-extrabold flex items-center justify-between gap-2 active:scale-[0.98] transition-colors ${
              decreeFlipId !== null
                ? 'bg-crimson-900/70 border-gold-400/70 text-gold-200'
                : 'bg-pine-950/90 border-gold-500/35 text-[#dceae3]'
            }`}
          >
            <span className="truncate">
              ⚙️ 據點設定（{mode === 'rulebook' ? '標準版' : '組隊版'}・
              {decreeFlipId !== null ? `手令逆轉據點 ${decreeFlipId}` : '未用手令'}）
            </span>
            <ChevronRight className="w-4 h-4 text-gold-300 shrink-0" />
          </button>
        </div>

        {modeSwitchWarning && logs.length > 0 && (
          <div className="rounded-xl bg-amber-950/80 border border-amber-400/55 px-3 py-2 text-[11px] text-amber-100 flex items-start justify-between gap-2">
            <div className="flex items-start gap-1.5 leading-snug">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <span>
                已切換規則版本，但本機已有 <strong>{logs.length} 筆</strong>舊投幣紀錄；請確認全場統一使用同一版本。
              </span>
            </div>
            <button
              type="button"
              onClick={() => setModeSwitchWarning(false)}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-300/40 text-amber-200 font-bold text-[11px] shrink-0 whitespace-nowrap"
            >
              知道了
            </button>
          </div>
        )}
      </div>

      {/* Clear 6-pill Checkpoint Filter Bar */}
      <div className="rounded-2xl pv-gold-card p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-gold-300">📍 只看據點</span>
          <span className="text-[11px] font-bold text-emerald-300">
            {cpFilter === 'all' ? '顯示全部 5 個據點' : `目前只看據點 ${cpFilter}`}
          </span>
        </div>
        <div className="grid grid-cols-6 gap-1">
          {(
            [
              { id: 'all', label: '全部' },
              { id: 1, label: '1' },
              { id: 2, label: '2' },
              { id: 3, label: '3' },
              { id: 4, label: '4' },
              { id: 5, label: '5' },
            ] as const
          ).map((f) => (
            <button
              key={String(f.id)}
              type="button"
              onClick={() => {
                audioFX.playTick();
                setCpFilter(f.id);
                if (f.id !== 'all') setMeetingCpId(f.id);
              }}
              className={`min-h-[44px] rounded-xl text-xs font-extrabold border whitespace-nowrap flex items-center justify-center active:scale-95 ${
                cpFilter === f.id
                  ? 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                  : 'bg-pine-950/85 text-[#c7dbd2] border-gold-500/25'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {clampNotice && (
        <div className="rounded-xl bg-amber-950/85 border border-amber-400/60 px-3 py-2 text-xs font-bold text-amber-200 text-center">
          {clampNotice}
        </div>
      )}

      {/* MODE B: Group Betting Calculator */}
      {mode === 'meeting' && (
        <div className="rounded-2xl pv-twist-card p-3.5 space-y-3 text-xs">
          <div className="font-extrabold text-sm text-gold-200">
            🧾 組隊版：組隊投幣計分器
          </div>
          <div className="text-[11px] text-[#d5c3d1] leading-relaxed">
            3 人以上 <strong>2 幣換 1 分</strong>｜2 人以下 <strong>3 幣換 1 分</strong>｜只要包含至少 1 位藍隊，<strong>全數分數歸藍方！</strong>
          </div>

          {/* Checkpoint picker */}
          <div className="space-y-1.5">
            <div className="text-[11px] text-[#b5cdc3] font-bold">選擇據點</div>
            <div className="grid grid-cols-5 gap-1">
              {[1, 2, 3, 4, 5].map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setMeetingCpId(id);
                  }}
                  className={`min-h-[44px] py-2 rounded-lg font-extrabold border whitespace-nowrap ${
                    meetingCpId === id
                      ? 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                      : 'bg-black/40 text-white border-white/15'
                  }`}
                >
                  據點{id}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {/* Declared Players */}
            <div className="rounded-xl bg-black/40 border border-white/15 p-2 space-y-1.5">
              <div className="text-[11px] text-center text-[#b5cdc3] font-bold">組隊人數</div>
              <div className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  aria-label="組隊人數減 1"
                  onClick={() => {
                    audioFX.playTick();
                    setDeclaredPlayers((v) => Math.max(1, v - 1));
                  }}
                  className="w-11 h-11 shrink-0 rounded-lg bg-pine-800 text-white font-extrabold text-lg active:scale-95 flex items-center justify-center"
                >
                  −
                </button>
                <span className="font-mono text-base font-extrabold text-white whitespace-nowrap">{declaredPlayers} 人</span>
                <button
                  type="button"
                  aria-label="組隊人數加 1"
                  onClick={() => {
                    audioFX.playTick();
                    setDeclaredPlayers((v) => Math.min(8, v + 1));
                  }}
                  className="w-11 h-11 shrink-0 rounded-lg bg-gold-400 text-pine-950 font-extrabold text-lg active:scale-95 flex items-center justify-center"
                >
                  +
                </button>
              </div>
              <div className="text-[11px] text-center text-gold-300">
                換算：{meetingPreview.coinsPerPoint} 幣 ＝ 1 分
              </div>
            </div>

            {/* Coins with direct numeric input + +5 quick pill */}
            <div className="rounded-xl bg-black/40 border border-white/15 p-2 space-y-1.5">
              <div className="text-[11px] text-center text-gold-300 font-bold">投入總薑餅幣</div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="投入總薑餅幣減 1"
                  onClick={() => {
                    audioFX.playTick();
                    setGroupCoins((v) => Math.max(0, v - 1));
                  }}
                  className="w-11 h-11 shrink-0 rounded-lg bg-pine-800 text-white font-extrabold text-lg active:scale-95 flex items-center justify-center"
                >
                  −
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  aria-label="投入總薑餅幣"
                  value={groupCoins}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => {
                    const parsed = e.target.value === '' ? 0 : Math.floor(Number(e.target.value));
                    setGroupCoins(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
                  }}
                  className="flex-1 min-w-0 h-11 px-0.5 rounded-lg bg-pine-950/90 border border-white/15 text-center font-mono text-base font-extrabold text-gold-200 focus:outline-none focus:border-gold-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  aria-label="投入總薑餅幣加 1"
                  onClick={() => {
                    audioFX.playTick();
                    setGroupCoins((v) => v + 1);
                  }}
                  className="w-11 h-11 shrink-0 rounded-lg bg-gold-400 text-pine-950 font-extrabold text-lg active:scale-95 flex items-center justify-center"
                >
                  +
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  setGroupCoins((v) => v + 5);
                }}
                className="w-full min-h-[36px] py-1 rounded-lg bg-gold-400/15 border border-gold-400/40 text-gold-200 font-mono text-xs font-extrabold active:scale-95"
              >
                +5 幣
              </button>
              <div className="text-[11px] text-center text-[#9bb8ab]">
                零頭不計：{meetingPreview.remainderCoins} 幣
              </div>
            </div>
          </div>

          {/* Any Blue toggle */}
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              setHasAnyBlue((v) => !v);
            }}
            className={`w-full min-h-[44px] py-3 px-3 rounded-xl font-extrabold text-xs border transition-colors ${
              hasAnyBlue
                ? 'bg-navy-700 text-sky-100 border-sky-300 shadow'
                : 'bg-crimson-800 text-rose-100 border-rose-400'
            }`}
          >
            {hasAnyBlue
              ? '🔵 這組含至少 1 位藍隊 → 全部分數歸藍方 (+)'
              : '🔴 這組全數是紅隊 → 全部分數歸紅方 (−)'}
          </button>

          <button
            type="button"
            onClick={applyMeetingCommit}
            className="w-full min-h-[46px] py-2.5 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-sm shadow active:scale-[0.98]"
          >
            確認入帳：據點 {meetingCpId}{' '}
            {meetingPreview.barrierDelta > 0 ? `+${meetingPreview.barrierDelta}` : meetingPreview.barrierDelta} 格（派{' '}
            {groupCoins} 張貼紙）
          </button>
        </div>
      )}

      {/* Checkpoint Cards (filtered by cpFilter) */}
      {visibleCheckpoints.map((cp) => {
        const pct = ((cp.barrier + 5) / 10) * 100;
        const flipped = decreeFlipId === cp.id;
        const flippedOwner: 'blue' | 'red' = resolveDecreeOwner(cp.barrier);
        return (
          <div key={cp.id} className="rounded-2xl pv-gold-card p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-extrabold text-sm text-gold-200 truncate">{cp.name}</div>
                <div className="text-[11px] text-[#9bb8ab] truncate">{cp.location}</div>
              </div>
              <span
                className={`min-h-[40px] min-w-[44px] px-2.5 py-1 rounded-lg font-mono font-extrabold text-sm border flex items-center justify-center shrink-0 ${
                  cp.barrier > 0
                    ? 'bg-navy-900 border-sky-400 text-sky-200'
                    : cp.barrier < 0
                    ? 'bg-crimson-900 border-rose-400 text-rose-200'
                    : 'bg-pine-950 border-pine-600 text-[#9bb8ab]'
                }`}
              >
                {cp.barrier > 0 ? `+${cp.barrier}` : cp.barrier}
              </span>
            </div>

            {/* Clear Flipped Ownership Banner when Santa's Decree targets this checkpoint */}
            {flipped && (
              <div
                className={`rounded-xl px-3 py-2 text-xs font-extrabold border flex items-center justify-between gap-2 ${
                  flippedOwner === 'blue'
                    ? 'bg-navy-900/90 border-sky-400/70 text-sky-100'
                    : 'bg-crimson-900/90 border-rose-400/70 text-rose-100'
                }`}
              >
                <span>
                  📜 聖誕手令已逆轉 → 實際歸{flippedOwner === 'blue' ? '藍隊' : '紅隊'}
                </span>
                <span className="text-[10px] font-bold text-gold-300 shrink-0">終局計分生效</span>
              </div>
            )}

            {/* -5..+5 Gauge */}
            <div className="relative h-2.5 rounded-full bg-gradient-to-r from-rose-700 via-pine-700 to-sky-600 overflow-hidden">
              <div
                style={{ left: `calc(${pct}% - 5px)` }}
                className="absolute top-0 w-2.5 h-2.5 rounded-full bg-gold-200 shadow"
              />
            </div>

            {/* Standard Mode Asymmetric Quick Buttons */}
            {mode === 'rulebook' && (
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, -2, 3, '紅隊多人 3幣')}
                  className="min-h-[48px] py-1.5 px-1 rounded-xl bg-crimson-700 text-rose-100 font-bold text-[11px] leading-tight flex flex-col items-center justify-center active:scale-95"
                >
                  <span>紅隊多人</span>
                  <span> 3幣 (−2)</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, -1, 2, '紅隊單人 2幣')}
                  className="min-h-[48px] py-1.5 px-1 rounded-xl bg-crimson-900 border border-rose-500/40 text-rose-200 font-bold text-[11px] leading-tight flex flex-col items-center justify-center active:scale-95"
                >
                  <span>紅隊單人</span>
                  <span> 2幣 (−1)</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, -1, 0, '棄煤炭卡(無貼紙)')}
                  className="min-h-[48px] py-1.5 px-1 rounded-xl bg-neutral-800 border border-white/20 text-neutral-200 font-bold text-[11px] leading-tight flex flex-col items-center justify-center active:scale-95"
                >
                  <span>棄煤炭卡</span>
                  <span> (−1)</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, 1, 2, '藍隊多人 2幣')}
                  className="min-h-[48px] py-1.5 px-1 rounded-xl bg-navy-900 border border-sky-400/40 text-sky-200 font-bold text-[11px] leading-tight flex flex-col items-center justify-center active:scale-95"
                >
                  <span>藍隊多人</span>
                  <span> 2幣 (+1)</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, 2, 3, '藍隊獨行 3幣')}
                  className="min-h-[48px] py-1.5 px-1 rounded-xl bg-navy-700 text-sky-100 font-bold text-[11px] leading-tight flex flex-col items-center justify-center active:scale-95"
                >
                  <span>藍隊獨行</span>
                  <span> 3幣 (+2)</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, 3, 2, '紅鼻隊長 2幣')}
                  className="min-h-[48px] py-1.5 px-1 rounded-xl bg-gold-500 text-pine-950 font-extrabold text-[11px] leading-tight flex flex-col items-center justify-center active:scale-95"
                >
                  <span>🦌紅鼻隊長</span>
                  <span> 2幣 (+3)</span>
                </button>
              </div>
            )}
          </div>
        );
      })}

      {/* Collapsible Recent Audit Log */}
      {logs.length > 0 && (
        <div className="rounded-2xl pv-gold-card p-3 space-y-2">
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              setLogsExpanded((v) => !v);
            }}
            aria-expanded={logsExpanded}
            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-black/30 border border-gold-500/30 text-xs font-extrabold text-gold-200 flex items-center justify-between gap-2 active:scale-[0.99]"
          >
            <span>
              📜 最近投幣紀錄（{logs.length} 筆）{logsExpanded ? '▴' : '▾'}
            </span>
            <span className="text-[11px] font-bold text-[#9bb8ab] shrink-0">
              {logsExpanded ? '收合' : '展開'}
            </span>
          </button>
          {logsExpanded && (
            <div className="max-h-40 overflow-y-auto space-y-1 text-[11px] pv-pop-in">
              {logs.slice(0, 12).map((l) => (
                <div key={l.id} className="flex items-center justify-between bg-black/30 rounded-lg px-2.5 py-1.5 text-[#cfe3da]">
                  <span>
                    <span className="font-mono text-[#8ea99d] mr-1.5">{l.ts}</span>
                    據點{l.cpId}・{l.label}
                  </span>
                  <span className={`font-mono font-bold ${l.delta > 0 ? 'text-sky-300' : 'text-rose-300'}`}>
                    {l.delta > 0 ? `+${l.delta}` : l.delta}｜貼+{l.stickersAdded}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={handleResetTap}
        className={`w-full min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border transition-colors ${
          confirmReset
            ? 'bg-crimson-700 border-amber-300 text-white shadow'
            : 'bg-pine-900 border-rose-500/40 text-rose-300'
        }`}
      >
        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
        <span>
          {confirmReset
            ? '⚠️ 再點一次確認清空全部據點與紀錄'
            : '重設 5 據點回第三回合初始值（全部 +1）並清空紀錄'}
        </span>
      </button>

      {/* Low-Frequency High-Risk Settings Modal (Rule Version + Santa's Decree) */}
      <BottomSheetModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        variant="twist"
        emoji="⚙️"
        title="據點設定與聖誕手令"
        subtitle="規則版本切換・發動或取消聖誕之父手令"
      >
        <div className="space-y-4 text-xs">
          {/* 1. Rule Version Switcher */}
          <div className="rounded-xl bg-black/40 border border-white/15 p-3 space-y-2.5">
            <div className="font-extrabold text-gold-200">⚖️ 規則版本切換</div>
            <p className="text-[11px] text-[#cbbec6] leading-relaxed">
              開場前請由總控確認本場採用的投幣計分方式，並確保全場統一使用同一版本：
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handleModeSwitch('rulebook')}
                className={`min-h-[44px] py-2 px-2 rounded-xl text-[11px] font-extrabold border leading-snug active:scale-[0.98] ${
                  mode === 'rulebook'
                    ? 'bg-emerald-500 text-pine-950 border-emerald-300 shadow'
                    : 'bg-black/35 text-[#b5cdc3] border-white/15'
                }`}
              >
                標準版：各據點暗箱倍率
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('meeting')}
                className={`min-h-[44px] py-2 px-2 rounded-xl text-[11px] font-extrabold border leading-snug active:scale-[0.98] ${
                  mode === 'meeting'
                    ? 'bg-emerald-500 text-pine-950 border-emerald-300 shadow'
                    : 'bg-black/35 text-[#b5cdc3] border-white/15'
                }`}
              >
                組隊版：含 1 藍全歸藍方
              </button>
            </div>
            {modeSwitchWarning && logs.length > 0 && (
              <div className="rounded-xl bg-amber-950/80 border border-amber-400/55 px-3 py-2 text-[11px] text-amber-100 flex items-start gap-1.5 leading-snug">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  本機已有 <strong>{logs.length} 筆</strong>舊投幣紀錄，切換規則後請留意核對。
                </span>
              </div>
            )}
          </div>

          {/* 2. Santa's Decree Target Selector */}
          <div className="rounded-xl bg-black/40 border border-gold-500/35 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-extrabold text-gold-200">📜 發動聖誕之父手令</div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                  decreeFlipId !== null
                    ? 'bg-gold-400/20 border-gold-300 text-gold-200'
                    : 'bg-black/40 border-white/15 text-[#9bb8ab]'
                }`}
              >
                {decreeFlipId !== null ? `已逆轉據點 ${decreeFlipId}` : '未發動'}
              </span>
            </div>
            <p className="text-[11px] text-[#cbbec6] leading-relaxed">
              僅於玩家憑唯一道具卡「聖誕之父的手令」發動時使用：擇一逆轉該據點終局歸屬（為防誤觸已集中於此設定）。
            </p>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  audioFX.playTick();
                  setDecreeFlipId(null);
                }}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-xs font-extrabold flex items-center justify-between gap-2 active:scale-[0.98] ${
                  decreeFlipId === null
                    ? 'bg-emerald-500 text-pine-950 border-emerald-300 shadow'
                    : 'bg-pine-950/90 text-[#cfe3da] border-white/15'
                }`}
              >
                <span>取消手令／尚未發動</span>
                <span className="text-[11px]">{decreeFlipId === null ? '✓ 使用中' : ''}</span>
              </button>

              {checkpoints.map((cp) => {
                const isSelected = decreeFlipId === cp.id;
                const flippedOwner: 'blue' | 'red' = resolveDecreeOwner(cp.barrier);
                const valLabel = cp.barrier > 0 ? `+${cp.barrier}` : `${cp.barrier}`;
                return (
                  <button
                    key={cp.id}
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setDecreeFlipId(isSelected ? null : cp.id);
                    }}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-xs font-extrabold flex items-center justify-between gap-2 active:scale-[0.98] ${
                      isSelected
                        ? 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                        : 'bg-pine-950/85 text-[#dceae3] border-gold-500/25'
                    }`}
                  >
                    <span className="truncate">
                      逆轉 {cp.name}（目前 {valLabel}）
                    </span>
                    <span className="text-[11px] shrink-0 whitespace-nowrap">
                      {isSelected
                        ? `✓ 改歸${flippedOwner === 'blue' ? '藍隊' : '紅隊'}`
                        : `→ 歸${flippedOwner === 'blue' ? '藍隊' : '紅隊'}`}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedDecreeCp && selectedDecreeCp.barrier === 0 && (
              <div className="rounded-xl bg-pine-950/90 border border-gold-400/50 p-2.5 space-y-2">
                <div className="text-[11px] font-extrabold text-gold-200">
                  ⚖️ {selectedDecreeCp.name} 目前為中立（0），請指定手令歸屬方：
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setDecreeTargetTeam('blue');
                    }}
                    className={`min-h-[42px] py-2 px-2 rounded-xl text-xs font-extrabold border active:scale-[0.98] ${
                      decreeTargetTeam === 'blue'
                        ? 'bg-navy-700 text-sky-100 border-sky-300 shadow'
                        : 'bg-black/35 text-[#b5cdc3] border-white/15'
                    }`}
                  >
                    🔵 改歸藍隊
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioFX.playTick();
                      setDecreeTargetTeam('red');
                    }}
                    className={`min-h-[42px] py-2 px-2 rounded-xl text-xs font-extrabold border active:scale-[0.98] ${
                      decreeTargetTeam === 'red'
                        ? 'bg-crimson-800 text-rose-100 border-rose-300 shadow'
                        : 'bg-black/35 text-[#b5cdc3] border-white/15'
                    }`}
                  >
                    🔴 改歸紅隊
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </BottomSheetModal>
    </section>
  );
};
