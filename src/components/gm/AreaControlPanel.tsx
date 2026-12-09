import React, { useEffect, useMemo, useState } from 'react';
import { INITIAL_CHECKPOINTS } from '../../data/lore';
import { calculateGroupAreaControl } from '../../data/handbook';
import { clampBarrier, evaluateMapControl, type CheckpointState } from '../../lib/scoring';
import { audioFX } from '../../lib/audio';
import { AlertTriangle, Copy, RotateCcw, Undo2 } from 'lucide-react';

const GM_CP_STORAGE = 'polar_gm_checkpoints_v1';
const GM_LOG_STORAGE = 'polar_gm_area_log_v1';
const GM_AREA_MODE_STORAGE = 'polar_gm_area_mode_v1';
const GM_AREA_DECREE_STORAGE = 'polar_gm_area_decree_v1';
const GM_AREA_FILTER_STORAGE = 'polar_gm_area_filter_v1';

type AreaMode = 'rulebook' | 'meeting';
type CheckpointFilter = 'all' | 1 | 2 | 3 | 4 | 5;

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
      if (raw) return JSON.parse(raw) as AreaActionLog[];
    } catch {
      // ignore
    }
    return [];
  });

  const [decreeFlipId, setDecreeFlipId] = useState<number | null>(loadDecreeFlipId);
  const [copiedMsg, setCopiedMsg] = useState('');
  const [clampNotice, setClampNotice] = useState('');
  const [modeSwitchWarning, setModeSwitchWarning] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // Meeting-minutes (9/12) group Area Control calculator inputs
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
      localStorage.setItem(GM_CP_STORAGE, JSON.stringify(checkpoints));
    } catch {
      // ignore
    }
  }, [checkpoints]);

  useEffect(() => {
    try {
      localStorage.setItem(GM_LOG_STORAGE, JSON.stringify(logs.slice(0, 40)));
    } catch {
      // ignore
    }
    if (logs.length === 0) {
      setModeSwitchWarning(false);
    }
  }, [logs]);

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
    () => evaluateMapControl(checkpoints, decreeFlipId),
    [checkpoints, decreeFlipId],
  );

  const totalStickers = useMemo(
    () => logs.reduce((acc, item) => acc + item.stickersAdded, 0),
    [logs],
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
        `⚠️ 據點 ${cpId} 結界已達${nextBarrier >= 5 ? '上限 +5' : '下限 −5'}，超出格數已自動封頂（仍記錄貼紙）`,
      );
    }
    setCheckpoints((prev) =>
      prev.map((cp) => (cp.id === cpId ? { ...cp, barrier: nextBarrier } : cp)),
    );
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    setLogs((prev) => [
      { id: `${Date.now()}-${Math.random()}`, ts, cpId, label, delta, stickersAdded, prevBarrier },
      ...prev,
    ]);
  };

  const undoLastAction = () => {
    if (logs.length === 0) return;
    audioFX.playTick();
    const [last, ...rest] = logs;
    setCheckpoints((prev) =>
      prev.map((cp) => (cp.id === last.cpId ? { ...cp, barrier: last.prevBarrier } : cp)),
    );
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
    setLogs([]);
  };

  const copyBarrierBroadcast = async () => {
    audioFX.playTick();
    const seats = mapEval.sledSeats === 'UNLIMITED' ? '全員無限' : `${mapEval.sledSeats} 席`;
    const decreeNote = decreeFlipId ? `\n📜（已套用聖誕之父手令逆轉：據點 ${decreeFlipId}）` : '';
    const text =
      '⚖️【極地惡童感化村・5 大據點即時結界戰況】\n' +
      checkpoints
        .map((cp) => {
          const valLabel = cp.barrier > 0 ? `+${cp.barrier}` : `${cp.barrier}`;
          const rawOwner = cp.barrier > 0 ? '🔵藍' : cp.barrier < 0 ? '🔴紅' : '中立';
          if (decreeFlipId === cp.id) {
            const flippedOwner = cp.barrier < 0 ? '🔵藍' : '🔴紅';
            return `• 據點 ${cp.id}：${valLabel}（原${rawOwner} ➔ 📜手令逆轉歸${flippedOwner}）`;
          }
          return `• 據點 ${cp.id}：${valLabel}（${rawOwner}）`;
        })
        .join('\n') +
      decreeNote +
      `\n🏆 藍 ${mapEval.blueCount} 據點 vs 紅 ${mapEval.redCount} 據點（淨總和 ${mapEval.netBarrierSum > 0 ? `+${mapEval.netBarrierSum}` : mapEval.netBarrierSum}）｜🛷 雪橇座位：${seats}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg('已複製結界戰況廣播文字！');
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
            <div className="text-[10px] text-sky-300">藍隊據點</div>
            <div className="font-mono text-lg font-extrabold text-white">{mapEval.blueCount}</div>
          </div>
          <div className="rounded-xl bg-crimson-900/85 border border-rose-400/50 p-2">
            <div className="text-[10px] text-rose-300">紅隊據點</div>
            <div className="font-mono text-lg font-extrabold text-white">{mapEval.redCount}</div>
          </div>
          <div className="rounded-xl bg-pine-950 border border-gold-400/50 p-2">
            <div className="text-[10px] text-gold-300">雪橇座位</div>
            <div className="font-mono text-base font-extrabold text-gold-200">
              {mapEval.sledSeats === 'UNLIMITED' ? '無限' : `${mapEval.sledSeats}席`}
            </div>
          </div>
          <div className="rounded-xl bg-pine-950 border border-amber-400/40 p-2">
            <div className="text-[10px] text-amber-300">已派貼紙</div>
            <div className="font-mono text-base font-extrabold text-amber-200">{totalStickers}</div>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-[#b5cdc3]">
          <span>
            淨結界和：<strong className="font-mono text-white">{mapEval.netBarrierSum > 0 ? `+${mapEval.netBarrierSum}` : mapEval.netBarrierSum}</strong>
          </span>
          <span>
            領先方：
            <strong className={mapEval.winner === 'blue' ? 'text-sky-300' : mapEval.winner === 'red' ? 'text-rose-300' : 'text-gold-300'}>
              {mapEval.winner === 'blue' ? '🔵 藍隊洗心者' : mapEval.winner === 'red' ? '🔴 紅隊壞細路' : '⚖️ 平手比總貼紙'}
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => void copyBarrierBroadcast()}
            className="min-h-[42px] py-2 rounded-xl bg-gold-400 text-pine-950 text-xs font-extrabold flex items-center justify-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>複製結界廣播</span>
          </button>
          <button
            type="button"
            disabled={logs.length === 0}
            onClick={undoLastAction}
            className="min-h-[42px] py-2 rounded-xl bg-pine-800 border border-gold-500/35 text-xs font-bold text-gold-200 flex items-center justify-center gap-1 disabled:opacity-40"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>撤銷上一步 ({logs.length})</span>
          </button>
        </div>
        {copiedMsg && <div className="text-xs text-emerald-300 font-bold text-center">{copiedMsg}</div>}

        {/* Rule Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/10">
          <button
            type="button"
            onClick={() => handleModeSwitch('rulebook')}
            className={`min-h-[40px] py-2 rounded-xl text-[11px] font-extrabold border ${
              mode === 'rulebook'
                ? 'bg-emerald-500 text-pine-950 border-emerald-300'
                : 'bg-black/35 text-[#b5cdc3] border-white/15'
            }`}
          >
            Rule Book 暗箱倍率版
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('meeting')}
            className={`min-h-[40px] py-2 rounded-xl text-[11px] font-extrabold border ${
              mode === 'meeting'
                ? 'bg-emerald-500 text-pine-950 border-emerald-300'
                : 'bg-black/35 text-[#b5cdc3] border-white/15'
            }`}
          >
            9/12 會議組隊歸藍版
          </button>
        </div>

        {modeSwitchWarning && logs.length > 0 && (
          <div className="rounded-xl bg-amber-950/80 border border-amber-400/55 px-3 py-2 text-[11px] text-amber-100 flex items-start justify-between gap-2">
            <div className="flex items-start gap-1.5 leading-snug">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <span>
                已切換規則模式，但本機仍有 <strong>{logs.length} 筆</strong>舊投幣紀錄；請確認全場統一規則，以免兩套算法混計。
              </span>
            </div>
            <button
              type="button"
              onClick={() => setModeSwitchWarning(false)}
              className="px-2 py-1 rounded-lg bg-amber-400/20 border border-amber-300/40 text-amber-200 font-bold text-[10px] shrink-0 whitespace-nowrap"
            >
              知道了
            </button>
          </div>
        )}
      </div>

      {/* Compact 6-pill Checkpoint Filter Bar ("只看據點") */}
      <div className="rounded-2xl pv-gold-card p-2.5 space-y-1.5">
        <div className="flex items-center justify-between px-1 text-[11px]">
          <span className="font-bold text-gold-300">📍 只看據點（關主 #1–#5 鎖定自己崗位）</span>
          {cpFilter !== 'all' && (
            <span className="text-emerald-300 font-bold">僅顯示據點 {cpFilter}</span>
          )}
        </div>
        <div className="grid grid-cols-6 gap-1">
          {(
            [
              { id: 'all', label: '全部' },
              { id: 1, label: '點1' },
              { id: 2, label: '點2' },
              { id: 3, label: '點3' },
              { id: 4, label: '點4' },
              { id: 5, label: '點5' },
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
              className={`min-h-[38px] rounded-xl text-[11px] font-extrabold border whitespace-nowrap flex items-center justify-center ${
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

      {/* MODE B: 9/12 Meeting Minutes Group Betting Calculator */}
      {mode === 'meeting' && (
        <div className="rounded-2xl pv-twist-card p-3.5 space-y-3 text-xs">
          <div className="font-extrabold text-sm text-gold-200">
            🧾 9/12 會議版：申報組隊投幣計分器
          </div>
          <div className="text-[11px] text-[#d5c3d1]">
            3 人以上 <strong>2 幣 : 1 分</strong>｜2 人以下 <strong>3 幣 : 1 分</strong>｜投票者中含至少 1 名藍隊，<strong>所有分數歸藍方！</strong>
          </div>

          {/* Checkpoint picker */}
          <div className="space-y-1">
            <div className="text-[11px] text-[#b5cdc3] font-bold">目標據點</div>
            <div className="grid grid-cols-5 gap-1">
              {[1, 2, 3, 4, 5].map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMeetingCpId(id)}
                  className={`min-h-[40px] py-2 rounded-lg font-bold border whitespace-nowrap ${
                    meetingCpId === id
                      ? 'bg-gold-400 text-pine-950 border-gold-200'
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
              <div className="text-[11px] text-center text-[#b5cdc3] font-bold">申報人數 (n)</div>
              <div className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => setDeclaredPlayers((v) => Math.max(1, v - 1))}
                  className="w-10 h-10 shrink-0 rounded-lg bg-pine-800 text-white font-extrabold text-base"
                >
                  −
                </button>
                <span className="font-mono text-base font-extrabold text-white whitespace-nowrap">{declaredPlayers} 人</span>
                <button
                  type="button"
                  onClick={() => setDeclaredPlayers((v) => Math.min(8, v + 1))}
                  className="w-10 h-10 shrink-0 rounded-lg bg-gold-400 text-pine-950 font-extrabold text-base"
                >
                  +
                </button>
              </div>
              <div className="text-[10px] text-center text-gold-300">
                匯率：{meetingPreview.coinsPerPoint} 幣 ＝ 1 分
              </div>
            </div>

            {/* Coins with direct numeric input + +5 quick pill */}
            <div className="rounded-xl bg-black/40 border border-white/15 p-2 space-y-1.5">
              <div className="text-[11px] text-center text-gold-300 font-bold">投入總薑餅幣</div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="投入總薑餅幣減 1"
                  onClick={() => setGroupCoins((v) => Math.max(0, v - 1))}
                  className="w-10 h-10 shrink-0 rounded-lg bg-pine-800 text-white font-extrabold text-base"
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
                  className="flex-1 min-w-0 h-10 px-0.5 rounded-lg bg-pine-950/90 border border-white/15 text-center font-mono text-base font-extrabold text-gold-200 focus:outline-none focus:border-gold-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  aria-label="投入總薑餅幣加 1"
                  onClick={() => setGroupCoins((v) => v + 1)}
                  className="w-10 h-10 shrink-0 rounded-lg bg-gold-400 text-pine-950 font-extrabold text-base"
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
                className="w-full min-h-[32px] py-1 rounded-lg bg-gold-400/15 border border-gold-400/40 text-gold-200 font-mono text-xs font-extrabold active:scale-95"
              >
                +5 幣
              </button>
              <div className="text-[10px] text-center text-[#9bb8ab]">
                餘數不計：{meetingPreview.remainderCoins} 幣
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
              ? '🔵 投票者含至少 1 名藍隊 → 所有分數歸藍方 (+)'
              : '🔴 投票者全數為紅隊 → 所有分數歸紅方 (−)'}
          </button>

          <button
            type="button"
            onClick={applyMeetingCommit}
            className="w-full min-h-[46px] py-2.5 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-sm shadow"
          >
            確認入帳：據點 {meetingCpId} {meetingPreview.barrierDelta > 0 ? `+${meetingPreview.barrierDelta}` : meetingPreview.barrierDelta} 格（派 {groupCoins} 張貼紙）
          </button>
        </div>
      )}

      {/* Checkpoint Cards (filtered by cpFilter) */}
      {visibleCheckpoints.map((cp) => {
        const pct = ((cp.barrier + 5) / 10) * 100;
        const flipped = decreeFlipId === cp.id;
        const flippedOwner: 'blue' | 'red' = cp.barrier < 0 ? 'blue' : 'red';
        return (
          <div key={cp.id} className="rounded-2xl pv-gold-card p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-extrabold text-sm text-gold-200 truncate">{cp.name}</div>
                <div className="text-[11px] text-[#8ea99d] truncate">{cp.location}</div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    audioFX.playTick();
                    setDecreeFlipId(flipped ? null : cp.id);
                  }}
                  className={`whitespace-nowrap shrink-0 min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold border ${
                    flipped
                      ? 'bg-gold-400 text-pine-950 border-gold-200'
                      : 'bg-pine-950 text-[#9bb8ab] border-pine-700'
                  }`}
                >
                  {flipped ? '📜已逆轉' : '📜手令'}
                </button>
                <span
                  className={`min-h-[36px] min-w-[40px] px-2.5 py-1 rounded-lg font-mono font-extrabold text-sm border flex items-center justify-center shrink-0 ${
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
            </div>

            {/* Clear Flipped Effective Ownership Badge when Santa's Decree targets this checkpoint */}
            {flipped && (
              <div
                className={`rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold border flex items-center justify-between gap-2 ${
                  flippedOwner === 'blue'
                    ? 'bg-navy-900/90 border-sky-400/70 text-sky-100'
                    : 'bg-crimson-900/90 border-rose-400/70 text-rose-100'
                }`}
              >
                <span>
                  📜 手令逆轉 → 實際歸{flippedOwner === 'blue' ? '🔵 藍隊' : '🔴 紅隊'}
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

            {/* Rule Book Asymmetric Quick Buttons */}
            {mode === 'rulebook' && (
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, -2, 3, '紅多人 3幣')}
                  className="min-h-[44px] py-1.5 px-1 rounded-lg bg-crimson-700 text-rose-100 font-bold text-[11px] active:scale-95"
                >
                  紅多 3幣 (−2)
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, -1, 2, '紅單人 2幣')}
                  className="min-h-[44px] py-1.5 px-1 rounded-lg bg-crimson-900 border border-rose-500/40 text-rose-200 font-bold text-[11px] active:scale-95"
                >
                  紅單 2幣 (−1)
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, -1, 0, '紅棄煤炭(0貼)')}
                  className="min-h-[44px] py-1.5 px-1 rounded-lg bg-neutral-800 border border-white/20 text-neutral-200 font-bold text-[11px] active:scale-95"
                >
                  棄煤炭 (−1)
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, 1, 2, '藍多人 2幣')}
                  className="min-h-[44px] py-1.5 px-1 rounded-lg bg-navy-900 border border-sky-400/40 text-sky-200 font-bold text-[11px] active:scale-95"
                >
                  藍多 2幣 (+1)
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, 2, 3, '藍獨狼 3幣')}
                  className="min-h-[44px] py-1.5 px-1 rounded-lg bg-navy-700 text-sky-100 font-bold text-[11px] active:scale-95"
                >
                  藍獨 3幣 (+2)
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, 3, 2, '紅鼻隊長 2幣')}
                  className="min-h-[44px] py-1.5 px-1 rounded-lg bg-gold-500 text-pine-950 font-extrabold text-[11px] active:scale-95"
                >
                  🦌紅鼻 2幣 (+3)
                </button>
              </div>
            )}
          </div>
        );
      })}

      {/* Recent Audit Log */}
      {logs.length > 0 && (
        <div className="rounded-2xl pv-gold-card p-3.5 space-y-1.5">
          <div className="text-xs font-bold text-gold-300">📜 最近投幣紀錄（防誤按可撤銷）</div>
          <div className="max-h-36 overflow-y-auto space-y-1 text-[11px]">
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
            : '重設 5 據點回 Round 3 初始值（全部 +1）並清空紀錄'}
        </span>
      </button>
    </section>
  );
};
