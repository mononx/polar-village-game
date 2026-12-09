import React, { useEffect, useMemo, useState } from 'react';
import { INITIAL_CHECKPOINTS } from '../../data/lore';
import { calculateGroupAreaControl } from '../../data/handbook';
import { clampBarrier, evaluateMapControl, type CheckpointState } from '../../lib/scoring';
import { audioFX } from '../../lib/audio';
import { Copy, RotateCcw, Undo2 } from 'lucide-react';

const GM_CP_STORAGE = 'polar_gm_checkpoints_v1';
const GM_LOG_STORAGE = 'polar_gm_area_log_v1';

interface AreaActionLog {
  id: string;
  ts: string;
  cpId: number;
  label: string;
  delta: number;
  stickersAdded: number;
  prevBarrier: number;
}

export const AreaControlPanel: React.FC = () => {
  const [mode, setMode] = useState<'rulebook' | 'meeting'>('rulebook');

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

  const [decreeFlipId, setDecreeFlipId] = useState<number | null>(null);
  const [copiedMsg, setCopiedMsg] = useState('');

  // Meeting-minutes (9/12) group Area Control calculator inputs
  const [meetingCpId, setMeetingCpId] = useState<number>(1);
  const [declaredPlayers, setDeclaredPlayers] = useState<number>(3);
  const [groupCoins, setGroupCoins] = useState<number>(6);
  const [hasAnyBlue, setHasAnyBlue] = useState<boolean>(false);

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
  }, [logs]);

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

  const applyBarrierAction = (cpId: number, delta: number, stickersAdded: number, label: string) => {
    audioFX.playTick();
    const target = checkpoints.find((c) => c.id === cpId);
    if (!target) return;
    const prevBarrier = target.barrier;
    const nextBarrier = clampBarrier(prevBarrier + delta);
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

  const copyBarrierBroadcast = async () => {
    audioFX.playTick();
    const seats = mapEval.sledSeats === 'UNLIMITED' ? '全員無限' : `${mapEval.sledSeats} 席`;
    const decreeNote = decreeFlipId ? `\n📜（已模擬聖誕之父手令逆轉：據點 ${decreeFlipId}）` : '';
    const text =
      '⚖️【極地惡童感化村・5 大據點即時結界戰況】\n' +
      checkpoints
        .map(
          (cp) =>
            `• 據點 ${cp.id}：${cp.barrier > 0 ? `+${cp.barrier}（🔵藍）` : cp.barrier < 0 ? `${cp.barrier}（🔴紅）` : '0（中立）'}`,
        )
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
            className="min-h-[40px] py-2 rounded-xl bg-gold-400 text-pine-950 text-xs font-extrabold flex items-center justify-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>複製結界廣播</span>
          </button>
          <button
            type="button"
            disabled={logs.length === 0}
            onClick={undoLastAction}
            className="min-h-[40px] py-2 rounded-xl bg-pine-800 border border-gold-500/35 text-xs font-bold text-gold-200 flex items-center justify-center gap-1 disabled:opacity-40"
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
            onClick={() => {
              audioFX.playTick();
              setMode('rulebook');
            }}
            className={`py-2 rounded-xl text-[11px] font-extrabold border ${
              mode === 'rulebook'
                ? 'bg-emerald-500 text-pine-950 border-emerald-300'
                : 'bg-black/35 text-[#b5cdc3] border-white/15'
            }`}
          >
            Rule Book 暗箱倍率版
          </button>
          <button
            type="button"
            onClick={() => {
              audioFX.playTick();
              setMode('meeting');
            }}
            className={`py-2 rounded-xl text-[11px] font-extrabold border ${
              mode === 'meeting'
                ? 'bg-emerald-500 text-pine-950 border-emerald-300'
                : 'bg-black/35 text-[#b5cdc3] border-white/15'
            }`}
          >
            9/12 會議組隊歸藍版
          </button>
        </div>
      </div>

      {/* MODE B: 9/12 Meeting Minutes Group Betting Calculator */}
      {mode === 'meeting' && (
        <div className="rounded-2xl pv-twist-card p-4 space-y-3 text-xs">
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
                  className={`py-2 rounded-lg font-bold border ${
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
            <div className="rounded-xl bg-black/40 border border-white/15 p-2.5 space-y-1.5">
              <div className="text-[11px] text-center text-[#b5cdc3] font-bold">申報人數 (n)</div>
              <div className="flex items-center justify-between">
                <button type="button" onClick={() => setDeclaredPlayers((v) => Math.max(1, v - 1))} className="w-9 h-9 rounded-lg bg-pine-800 text-white font-extrabold">−</button>
                <span className="font-mono text-lg font-extrabold text-white">{declaredPlayers} 人</span>
                <button type="button" onClick={() => setDeclaredPlayers((v) => Math.min(8, v + 1))} className="w-9 h-9 rounded-lg bg-gold-400 text-pine-950 font-extrabold">+</button>
              </div>
              <div className="text-[10px] text-center text-gold-300">
                匯率：{meetingPreview.coinsPerPoint} 幣 ＝ 1 分
              </div>
            </div>

            {/* Coins */}
            <div className="rounded-xl bg-black/40 border border-white/15 p-2.5 space-y-1.5">
              <div className="text-[11px] text-center text-gold-300 font-bold">投入總薑餅幣</div>
              <div className="flex items-center justify-between">
                <button type="button" onClick={() => setGroupCoins((v) => Math.max(0, v - 1))} className="w-9 h-9 rounded-lg bg-pine-800 text-white font-extrabold">−</button>
                <span className="font-mono text-lg font-extrabold text-gold-200">{groupCoins} 幣</span>
                <button type="button" onClick={() => setGroupCoins((v) => v + 1)} className="w-9 h-9 rounded-lg bg-gold-400 text-pine-950 font-extrabold">+</button>
              </div>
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
            className={`w-full py-3 px-3 rounded-xl font-extrabold text-xs border transition-colors ${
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

      {/* 5 Checkpoint Cards (Always visible so GM sees live state in both modes) */}
      {checkpoints.map((cp) => {
        const pct = ((cp.barrier + 5) / 10) * 100;
        const flipped = decreeFlipId === cp.id;
        return (
          <div key={cp.id} className="rounded-2xl pv-gold-card p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-extrabold text-sm text-gold-200">{cp.name}</div>
                <div className="text-[11px] text-[#8ea99d]">{cp.location}</div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDecreeFlipId(flipped ? null : cp.id)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                    flipped
                      ? 'bg-gold-400 text-pine-950 border-gold-200'
                      : 'bg-pine-950 text-[#9bb8ab] border-pine-700'
                  }`}
                >
                  {flipped ? '📜已逆轉' : '📜手令'}
                </button>
                <span
                  className={`px-2.5 py-1 rounded-lg font-mono font-extrabold text-sm border ${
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
                  className="min-h-[38px] py-1.5 rounded-lg bg-crimson-700 text-rose-100 font-bold text-[11px]"
                >
                  紅多 3幣 (−2)
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, -1, 2, '紅單人 2幣')}
                  className="min-h-[38px] py-1.5 rounded-lg bg-crimson-900 border border-rose-500/40 text-rose-200 font-bold text-[11px]"
                >
                  紅單 2幣 (−1)
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, -1, 0, '紅棄煤炭(0貼)')}
                  className="min-h-[38px] py-1.5 rounded-lg bg-neutral-800 border border-white/20 text-neutral-200 font-bold text-[11px]"
                >
                  棄煤炭 (−1)
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, 1, 2, '藍多人 2幣')}
                  className="min-h-[38px] py-1.5 rounded-lg bg-navy-900 border border-sky-400/40 text-sky-200 font-bold text-[11px]"
                >
                  藍多 2幣 (+1)
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, 2, 3, '藍獨狼 3幣')}
                  className="min-h-[38px] py-1.5 rounded-lg bg-navy-700 text-sky-100 font-bold text-[11px]"
                >
                  藍獨 3幣 (+2)
                </button>
                <button
                  type="button"
                  onClick={() => applyBarrierAction(cp.id, 3, 2, '紅鼻隊長 2幣')}
                  className="min-h-[38px] py-1.5 rounded-lg bg-gold-500 text-pine-950 font-extrabold text-[11px]"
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
        onClick={() => {
          audioFX.playTick();
          setCheckpoints(INITIAL_CHECKPOINTS.map((c) => ({ ...c })));
          setDecreeFlipId(null);
          setLogs([]);
        }}
        className="w-full py-2.5 rounded-xl bg-pine-900 border border-rose-500/40 text-xs font-bold text-rose-300 flex items-center justify-center gap-1.5"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        <span>重設 5 據點回 Round 3 初始值（全部 +1）並清空紀錄</span>
      </button>
    </section>
  );
};
