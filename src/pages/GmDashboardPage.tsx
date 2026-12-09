import React, { useEffect, useMemo, useState } from 'react';
import { INITIAL_CHECKPOINTS, OMEN_CARDS, SCHEDULE_PHASES } from '../data/lore';
import { verifyGmPin } from '../lib/prng';
import { clampBarrier, evaluateMapControl, type CheckpointState } from '../lib/scoring';
import { clearPuzzleSession, formatMMSS } from '../lib/storage';
import { audioFX } from '../lib/audio';
import { PUZZLE_REGISTRY } from '../puzzles/registry';
import { SeededAnswerPreview } from '../components/GmPinModal';

const GM_CP_STORAGE = 'polar_gm_checkpoints_v1';

export const GmDashboardPage: React.FC = () => {
  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [pinErr, setPinErr] = useState(false);
  const [tab, setTab] = useState<'map' | 'clock' | 'answers' | 'qr'>('map');

  // 5-Checkpoint Barrier & Dusk Auction state
  const [checkpoints, setCheckpoints] = useState<CheckpointState[]>(() => {
    try {
      const raw = localStorage.getItem(GM_CP_STORAGE);
      if (raw) return JSON.parse(raw) as CheckpointState[];
    } catch {
      // ignore
    }
    return INITIAL_CHECKPOINTS.map((c) => ({ ...c }));
  });
  const [decreeFlipId, setDecreeFlipId] = useState<number | null>(null);
  const [copiedMsg, setCopiedMsg] = useState('');

  // Global 4-Hour Timeline Clock & Omen Roller
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [phaseRemSec, setPhaseRemSec] = useState(SCHEDULE_PHASES[0].minutes * 60);
  const [clockRunning, setClockRunning] = useState(false);
  const [drawnOmen, setDrawnOmen] = useState<(typeof OMEN_CARDS)[number] | null>(null);

  // Universal Answer Lookup
  const [answerSlug, setAnswerSlug] = useState('yuan-r3-1');
  const [answerSeed, setAnswerSeed] = useState('4829');
  const [wipeNotice, setWipeNotice] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(GM_CP_STORAGE, JSON.stringify(checkpoints));
    } catch {
      // ignore
    }
  }, [checkpoints]);

  useEffect(() => {
    if (!clockRunning) return;
    const id = window.setInterval(() => {
      setPhaseRemSec((prev) => {
        if (prev <= 1) {
          audioFX.playVictory();
          setClockRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [clockRunning]);

  const mapEval = useMemo(
    () => evaluateMapControl(checkpoints, decreeFlipId),
    [checkpoints, decreeFlipId],
  );

  const tryLogin = () => {
    audioFX.unlock();
    if (verifyGmPin(pin)) {
      setPinErr(false);
      setUnlocked(true);
      audioFX.playTick();
    } else {
      setPinErr(true);
      audioFX.playError();
    }
  };

  const adjustBarrier = (id: number, delta: number) => {
    audioFX.playTick();
    setCheckpoints((prev) =>
      prev.map((cp) => (cp.id === id ? { ...cp, barrier: clampBarrier(cp.barrier + delta) } : cp)),
    );
  };

  const updateDusk = (id: number, field: 'duskAttendance' | 'duskMinBid', val: number) => {
    setCheckpoints((prev) =>
      prev.map((cp) => (cp.id === id ? { ...cp, [field]: Math.max(0, val) } : cp)),
    );
  };

  const copyBroadcast = async (type: 'dusk' | 'barrier') => {
    let text = '';
    if (type === 'dusk') {
      text =
        '【極地山村・破曉市場廣播】昨晚各煙囪屋入住結果：\n' +
        checkpoints
          .map((cp) => `• 煙囪屋 ${cp.id}：到場 ${cp.duskAttendance} 人｜最低成交價 ${cp.duskMinBid} 薑餅幣`)
          .join('\n');
    } else {
      const seats = mapEval.sledSeats === 'UNLIMITED' ? '全員無限' : `${mapEval.sledSeats} 席`;
      text =
        '【極地山村・結界戰況廣播】\n' +
        checkpoints
          .map(
            (cp) =>
              `• 據點 ${cp.id}：${cp.barrier > 0 ? `+${cp.barrier}（藍）` : cp.barrier < 0 ? `${cp.barrier}（紅）` : '0（中立）'}`,
          )
          .join('\n') +
        `\n目前藍 ${mapEval.blueCount} 據點 vs 紅 ${mapEval.redCount} 據點｜大學站雪橇解鎖座位：${seats}`;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg('已複製標準廣播文字，可直接貼去群組！');
    } catch {
      setCopiedMsg(text);
    }
    setTimeout(() => setCopiedMsg(''), 3500);
  };

  if (!unlocked) {
    return (
      <div className="max-w-md mx-auto px-4 pt-12 pb-8">
        <div className="rounded-2xl pv-gold-card p-6 space-y-4">
          <div className="text-center space-y-1">
            <div className="text-xs font-bold text-gold-400 tracking-widest">STAFF ONLY</div>
            <h1 className="text-2xl font-extrabold text-gold-200">🔒 關主 & 司令台控制台</h1>
            <p className="text-xs text-[#9bb8ab]">
              僅限 8 位工作人員使用（Demo 測試密碼：<span className="font-mono text-gold-300 font-bold">1225</span>）
            </p>
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && tryLogin()}
              placeholder="輸入關主 PIN"
              className="flex-1 min-w-0 px-3.5 py-3 rounded-xl bg-pine-950 border border-gold-500/40 font-mono text-base text-white tracking-widest focus:outline-none focus:border-gold-300"
            />
            <button
              type="button"
              onClick={tryLogin}
              className="px-5 py-3 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-sm whitespace-nowrap shrink-0"
            >
              登入
            </button>
          </div>
          {pinErr && <div className="text-xs font-semibold text-rose-400 text-center">密碼錯誤，請再試</div>}
        </div>
      </div>
    );
  }

  const selectedPuzzle = PUZZLE_REGISTRY.find((p) => p.slug === answerSlug) ?? PUZZLE_REGISTRY[0];
  const parsedSeed = Number(answerSeed.replace(/[^0-9]/g, ''));

  return (
    <div className="max-w-lg mx-auto px-4 pt-5 pb-8 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-bold text-emerald-300">✓ 關主控制台已解鎖</div>
          <h1 className="text-xl font-extrabold text-gold-200">《聖誕極地山村》司令台</h1>
        </div>
        <button
          type="button"
          onClick={() => setUnlocked(false)}
          className="px-3 py-1.5 rounded-lg bg-pine-900 border border-pine-700 text-xs text-[#9bb8ab]"
        >
          登出
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 gap-1.5">
        {[
          { id: 'map' as const, label: '5據點結界' },
          { id: 'clock' as const, label: '時間軸' },
          { id: 'answers' as const, label: '正解速查' },
          { id: 'qr' as const, label: 'QR/重設' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`py-2 rounded-xl text-xs font-bold border ${
              tab === t.id
                ? 'bg-gold-400 text-pine-950 border-gold-300'
                : 'bg-pine-900 text-[#a5c1b5] border-gold-500/25'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: 5-CHECKPOINT BARRIER & DUSK AUCTION */}
      {tab === 'map' && (
        <section className="space-y-3">
          {/* Live Settlement Summary */}
          <div className="rounded-2xl pv-gold-card p-3.5 space-y-2.5">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-navy-900/80 border border-sky-400/50 p-2">
                <div className="text-[11px] text-sky-300">藍隊控制</div>
                <div className="font-mono text-xl font-extrabold text-white">{mapEval.blueCount}</div>
              </div>
              <div className="rounded-xl bg-crimson-900/80 border border-rose-400/50 p-2">
                <div className="text-[11px] text-rose-300">紅隊控制</div>
                <div className="font-mono text-xl font-extrabold text-white">{mapEval.redCount}</div>
              </div>
              <div className="rounded-xl bg-pine-950 border border-gold-400/50 p-2">
                <div className="text-[11px] text-gold-300">雪橇座位</div>
                <div className="font-mono text-lg font-extrabold text-gold-200">
                  {mapEval.sledSeats === 'UNLIMITED' ? '無限' : `${mapEval.sledSeats}席`}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between text-xs text-[#b5cdc3]">
              <span>淨結界總和：<strong className="font-mono text-white">{mapEval.netBarrierSum > 0 ? `+${mapEval.netBarrierSum}` : mapEval.netBarrierSum}</strong></span>
              <span>
                當前團隊勝方：
                <strong className={mapEval.winner === 'blue' ? 'text-sky-300' : mapEval.winner === 'red' ? 'text-rose-300' : 'text-gold-300'}>
                  {mapEval.winner === 'blue' ? '藍隊（洗心者）' : mapEval.winner === 'red' ? '紅隊（壞細路）' : '平手（比總貼紙）'}
                </strong>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void copyBroadcast('dusk')}
                className="py-2 rounded-lg bg-pine-800 border border-gold-500/35 text-xs font-bold text-gold-200"
              >
                📋 複製黃昏暗拍廣播
              </button>
              <button
                type="button"
                onClick={() => void copyBroadcast('barrier')}
                className="py-2 rounded-lg bg-pine-800 border border-gold-500/35 text-xs font-bold text-gold-200"
              >
                📋 複製結界戰況廣播
              </button>
            </div>
            {copiedMsg && <div className="text-xs text-emerald-300 font-semibold text-center">{copiedMsg}</div>}
          </div>

          {/* 5 Checkpoint Cards */}
          {checkpoints.map((cp) => {
            const pct = ((cp.barrier + 5) / 10) * 100;
            const flipped = decreeFlipId === cp.id;
            return (
              <div key={cp.id} className="rounded-2xl pv-gold-card p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-extrabold text-sm text-gold-200">{cp.name}</div>
                    <div className="text-[11px] text-[#8ea99d]">{cp.location}</div>
                  </div>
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

                {/* -5..+5 Gauge */}
                <div className="relative h-2.5 rounded-full bg-gradient-to-r from-rose-700 via-pine-700 to-sky-600 overflow-hidden">
                  <div
                    style={{ left: `calc(${pct}% - 5px)` }}
                    className="absolute top-0 w-2.5 h-2.5 rounded-full bg-gold-200 shadow"
                  />
                </div>

                {/* Asymmetric Quick Action Buttons */}
                <div className="grid grid-cols-5 gap-1">
                  <button type="button" onClick={() => adjustBarrier(cp.id, -2)} className="py-1.5 rounded bg-crimson-800 text-rose-100 font-bold text-[11px]">紅多 -2</button>
                  <button type="button" onClick={() => adjustBarrier(cp.id, -1)} className="py-1.5 rounded bg-crimson-900 text-rose-200 font-bold text-[11px]">紅單 -1</button>
                  <button type="button" onClick={() => adjustBarrier(cp.id, 1)} className="py-1.5 rounded bg-navy-900 text-sky-200 font-bold text-[11px]">藍多 +1</button>
                  <button type="button" onClick={() => adjustBarrier(cp.id, 2)} className="py-1.5 rounded bg-navy-800 text-sky-100 font-bold text-[11px]">藍獨 +2</button>
                  <button type="button" onClick={() => adjustBarrier(cp.id, 3)} className="py-1.5 rounded bg-gold-500 text-pine-950 font-extrabold text-[11px]">紅鼻 +3</button>
                </div>

                {/* Dusk Auction Record + Santa Decree Toggle */}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-pine-800">
                  <div className="flex items-center gap-2">
                    <label className="text-[#8ea99d]">
                      人數
                      <input
                        type="number"
                        min={0}
                        value={cp.duskAttendance}
                        onChange={(e) => updateDusk(cp.id, 'duskAttendance', Number(e.target.value))}
                        className="ml-1 w-12 px-1.5 py-0.5 rounded bg-pine-950 border border-pine-700 font-mono text-white"
                      />
                    </label>
                    <label className="text-[#8ea99d]">
                      最低價
                      <input
                        type="number"
                        min={0}
                        value={cp.duskMinBid}
                        onChange={(e) => updateDusk(cp.id, 'duskMinBid', Number(e.target.value))}
                        className="ml-1 w-12 px-1.5 py-0.5 rounded bg-pine-950 border border-pine-700 font-mono text-white"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDecreeFlipId(flipped ? null : cp.id)}
                    className={`px-2 py-1 rounded text-[11px] font-bold border ${
                      flipped ? 'bg-gold-400 text-pine-950 border-gold-200' : 'bg-pine-950 text-[#9bb8ab] border-pine-700'
                    }`}
                  >
                    {flipped ? '📜 手令已逆轉' : '📜 手令逆轉'}
                  </button>
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setCheckpoints(INITIAL_CHECKPOINTS.map((c) => ({ ...c })));
              setDecreeFlipId(null);
            }}
            className="w-full py-2.5 rounded-xl bg-pine-900 border border-rose-500/40 text-xs font-bold text-rose-300"
          >
            重設 5 據點回 Round 3 初始值（全部 +1）
          </button>
        </section>
      )}

      {/* TAB 2: 4-HOUR TIMELINE & OMEN DRAWER */}
      {tab === 'clock' && (
        <section className="space-y-3">
          <div className="rounded-2xl pv-gold-card p-4 text-center space-y-3">
            <div className="text-xs font-bold text-gold-400">{SCHEDULE_PHASES[phaseIdx].round}</div>
            <div className="text-lg font-extrabold text-white">{SCHEDULE_PHASES[phaseIdx].label}</div>
            <div className="font-mono text-5xl font-extrabold text-gold-200 tabular-nums">
              {formatMMSS(phaseRemSec * 1000)}
            </div>
            <p className="text-xs text-[#a5c1b5]">{SCHEDULE_PHASES[phaseIdx].desc}</p>
            <div className="flex gap-2 justify-center pt-1">
              <button
                type="button"
                onClick={() => setClockRunning((r) => !r)}
                className="px-5 py-2.5 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-xs"
              >
                {clockRunning ? '⏸ 緊急暫停 (Freeze)' : '▶ 啟動階段倒數'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setClockRunning(false);
                  setPhaseRemSec(SCHEDULE_PHASES[phaseIdx].minutes * 60);
                }}
                className="px-4 py-2.5 rounded-xl bg-pine-800 text-[#dceae3] font-bold text-xs"
              >
                重設本段
              </button>
            </div>
          </div>

          {/* Omen Roller */}
          <div className="rounded-2xl pv-gold-card p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gold-300">🌠 破曉「異星噩兆」隨機抽卡</span>
              <button
                type="button"
                onClick={() => {
                  const pick = OMEN_CARDS[Math.floor(Math.random() * OMEN_CARDS.length)];
                  setDrawnOmen(pick);
                  audioFX.playTwistReveal();
                }}
                className="px-3 py-1.5 rounded-lg bg-crimson-800 border border-rose-400/60 text-xs font-bold text-rose-100"
              >
                抽取 1 張噩兆
              </button>
            </div>
            {drawnOmen && (
              <div className="pv-pop-in rounded-xl bg-pine-950 border border-gold-400/50 p-3 text-xs space-y-1">
                <div className="font-extrabold text-gold-200">【{drawnOmen.title}】</div>
                <div className="text-[#d7e8e0]">{drawnOmen.effect}</div>
              </div>
            )}
          </div>

          {/* Phase Picker */}
          <div className="rounded-2xl pv-gold-card p-3 space-y-1.5">
            <div className="text-xs font-bold text-gold-300 px-1">快速切換流程階段</div>
            <div className="max-h-56 overflow-y-auto space-y-1">
              {SCHEDULE_PHASES.map((ph, i) => (
                <button
                  key={ph.id}
                  type="button"
                  onClick={() => {
                    setPhaseIdx(i);
                    setPhaseRemSec(ph.minutes * 60);
                    setClockRunning(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between ${
                    i === phaseIdx ? 'bg-gold-400/20 border border-gold-400 text-gold-200 font-bold' : 'bg-pine-950/70 text-[#a5c1b5]'
                  }`}
                >
                  <span>{ph.round}・{ph.label}</span>
                  <span className="font-mono">{ph.minutes}m</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: UNIVERSAL ANSWER LOOKUP */}
      {tab === 'answers' && (
        <section className="rounded-2xl pv-gold-card p-4 space-y-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-gold-300">選擇謎題</label>
            <select
              value={answerSlug}
              onChange={(e) => setAnswerSlug(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-pine-950 border border-gold-500/40 text-xs text-white"
            >
              {PUZZLE_REGISTRY.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.code}・{p.title} ({p.seeded ? '4位題號查正解' : '固定題'})
                </option>
              ))}
            </select>
          </div>

          {selectedPuzzle.seeded ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs text-gold-300 font-bold shrink-0">玩家 4 位題號 #</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={answerSeed}
                  onChange={(e) => setAnswerSeed(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-pine-950 border border-gold-500/40 font-mono text-sm text-gold-200 tracking-widest"
                />
              </div>
              {parsedSeed >= 1000 && parsedSeed <= 9999 ? (
                <SeededAnswerPreview slug={selectedPuzzle.slug} seed={parsedSeed} />
              ) : (
                <div className="text-xs text-rose-300">請輸入 1000–9999 數字題號</div>
              )}
            </div>
          ) : (
            <div className="rounded-xl bg-pine-950 border border-gold-500/30 p-3 text-xs text-[#dceae3] leading-relaxed">
              <div className="font-bold text-gold-300 mb-1">正解速查</div>
              {selectedPuzzle.gmQuickAnswer}
            </div>
          )}

          <div className="rounded-xl bg-pine-950/75 border border-pine-800 p-3 space-y-1.5 text-xs">
            <div className="font-bold text-gold-300">卡關提示句</div>
            {selectedPuzzle.gmHints.map((h, i) => (
              <div key={i} className="text-[#b5cdc3]">
                <span className="text-[#82a395]">{h.stuck} ➔ </span>
                <span className="text-white">{h.tip}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 4: QR PRINT SHEET & LOCAL RESET */}
      {tab === 'qr' && (
        <section className="rounded-2xl pv-gold-card p-4 space-y-3 text-xs">
          <div className="space-y-1">
            <div className="font-bold text-gold-300 text-sm">🖨 38 × 38 mm 列印用 QR Code 總表</div>
            <p className="text-[#a5c1b5] leading-relaxed">
              所有關卡已按雙面 A4 題紙規格預先生成 300+ DPI PNG、SVG 及 A4 實寸列印頁（誤差修正 Level Q，覆膜反光仍可快速掃碼）。
            </p>
          </div>
          <a
            href="./qr/print-sheet.html"
            target="_blank"
            rel="noreferrer"
            className="block w-full text-center py-3 rounded-xl bg-gold-400 text-pine-950 font-extrabold text-sm"
          >
            打開 38×38mm QR Code 列印總表 ↗
          </a>

          <div className="pt-2 border-t border-pine-800 space-y-2">
            <div className="font-bold text-rose-300">本機測試紀錄清理</div>
            <button
              type="button"
              onClick={() => {
                PUZZLE_REGISTRY.forEach((p) => clearPuzzleSession(p.slug));
                setWipeNotice('已清除本機全部 7 個謎題的四層 Cookie 與倒數紀錄！');
                audioFX.playTick();
              }}
              className="w-full py-2.5 rounded-xl bg-crimson-800 border border-rose-400/50 text-white font-bold"
            >
              一鍵清除本機全部 7 關 Cookie 紀錄
            </button>
            {wipeNotice && <div className="text-emerald-300 font-semibold text-center">{wipeNotice}</div>}
          </div>
        </section>
      )}
    </div>
  );
};
