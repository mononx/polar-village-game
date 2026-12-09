import React, { useEffect, useState } from 'react';
import { OMEN_CARDS } from '../data/lore';
import { TIMELINE_STEPS } from '../data/handbook';
import { verifyGmPin } from '../lib/prng';
import {
  computeRemainingSec,
  getStepDurationSec,
  loadLiveClock,
  saveLiveClock,
  type LiveClockState,
} from '../lib/gameClock';
import { clearPuzzleSession, formatMMSS } from '../lib/storage';
import { audioFX } from '../lib/audio';
import { PUZZLE_REGISTRY } from '../puzzles/registry';
import { SeededAnswerPreview } from '../components/GmPinModal';
import { ChristmasGarlandDivider } from '../components/ChristmasAtmosphere';
import { StaffHandbookPanel } from '../components/gm/StaffHandbookPanel';
import { DuskAuctionPanel } from '../components/gm/DuskAuctionPanel';
import { AreaControlPanel } from '../components/gm/AreaControlPanel';
import { Copy, Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';

const GM_SESSION_KEY = 'polar_gm_unlocked_v1';

type GmTab = 'handbook' | 'clock' | 'dusk' | 'area' | 'tools';

export const GmDashboardPage: React.FC = () => {
  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(GM_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [pinErr, setPinErr] = useState(false);
  const [tab, setTab] = useState<GmTab>('handbook');

  // Persistent Wall-Clock Global Round/Phase Timer
  const [clock, setClock] = useState<LiveClockState>(() => loadLiveClock());
  const [remainingSec, setRemainingSec] = useState<number>(() => computeRemainingSec(loadLiveClock()));
  const [drawnOmen, setDrawnOmen] = useState<(typeof OMEN_CARDS)[number] | null>(null);
  const [clockCopied, setClockCopied] = useState('');

  // Universal Answer Lookup & Cookie Wipe
  const [answerSlug, setAnswerSlug] = useState('yuan-r3-1');
  const [answerSeed, setAnswerSeed] = useState('4829');
  const [wipeNotice, setWipeNotice] = useState('');

  useEffect(() => {
    saveLiveClock(clock);
    setRemainingSec(computeRemainingSec(clock));
  }, [clock]);

  useEffect(() => {
    if (!clock.running) return;
    const id = window.setInterval(() => {
      const rem = computeRemainingSec(clock);
      setRemainingSec(rem);
      if (rem === 60) {
        audioFX.playWarningTick();
      }
      if (rem <= 0) {
        audioFX.playVictory();
        setClock((prev) => ({
          ...prev,
          running: false,
          baseRemainingSec: 0,
          startedAtMs: null,
        }));
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [clock]);

  const tryLogin = () => {
    audioFX.unlock();
    if (verifyGmPin(pin)) {
      setPinErr(false);
      setUnlocked(true);
      try {
        sessionStorage.setItem(GM_SESSION_KEY, '1');
      } catch {
        // ignore
      }
      audioFX.playTick();
    } else {
      setPinErr(true);
      audioFX.playError();
    }
  };

  const handleLogout = () => {
    setUnlocked(false);
    try {
      sessionStorage.removeItem(GM_SESSION_KEY);
    } catch {
      // ignore
    }
  };

  const activeStep = TIMELINE_STEPS[clock.stepIdx] ?? TIMELINE_STEPS[0];

  const selectStep = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(TIMELINE_STEPS.length - 1, nextIdx));
    audioFX.playTick();
    setClock((prev) => ({
      ...prev,
      stepIdx: clamped,
      running: false,
      baseRemainingSec: getStepDurationSec(TIMELINE_STEPS[clamped], prev.extendedDay40),
      startedAtMs: null,
    }));
  };

  const toggleClockRun = () => {
    audioFX.unlock();
    audioFX.playTick();
    setClock((prev) => {
      if (prev.running) {
        const rem = computeRemainingSec(prev);
        return { ...prev, running: false, baseRemainingSec: rem, startedAtMs: null };
      }
      const startBase = prev.baseRemainingSec > 0 ? prev.baseRemainingSec : getStepDurationSec(TIMELINE_STEPS[prev.stepIdx], prev.extendedDay40);
      return { ...prev, running: true, baseRemainingSec: startBase, startedAtMs: Date.now() };
    });
  };

  const adjustClockSeconds = (deltaSec: number) => {
    audioFX.playTick();
    setClock((prev) => {
      const rem = computeRemainingSec(prev);
      const nextRem = Math.max(0, rem + deltaSec);
      return prev.running
        ? { ...prev, baseRemainingSec: nextRem, startedAtMs: Date.now() }
        : { ...prev, baseRemainingSec: nextRem };
    });
  };

  const toggleDayMode40 = (extended: boolean) => {
    audioFX.playTick();
    setClock((prev) => {
      const step = TIMELINE_STEPS[prev.stepIdx];
      const nextDuration = getStepDurationSec(step, extended);
      return {
        ...prev,
        extendedDay40: extended,
        running: false,
        baseRemainingSec: nextDuration,
        startedAtMs: null,
      };
    });
  };

  const copyText = async (text: string, notice: string) => {
    audioFX.playTick();
    try {
      await navigator.clipboard.writeText(text);
      setClockCopied(notice);
    } catch {
      setClockCopied('複製失敗，請長按文字手動複製');
    }
    setTimeout(() => setClockCopied(''), 2800);
  };

  if (!unlocked) {
    return (
      <div className="relative z-10 max-w-md mx-auto px-4 pt-10 pb-10">
        <div className="rounded-2xl pv-gold-card p-6 space-y-4">
          <div className="text-center space-y-1.5">
            <div className="text-xs font-bold text-gold-400 tracking-[0.2em]">🎄 STAFF ONLY・完整機密版</div>
            <h1 className="text-2xl font-extrabold text-gold-200">🎅 關主行動手冊 & 司令台</h1>
            <ChristmasGarlandDivider />
            <p className="text-xs text-[#9bb8ab] leading-relaxed">
              含工作人員 8 崗位動態行動手冊、全場回合倒數、煙囪屋暗拍、Area Control 雙模式計分與謎題正解速查。
              <br />
              （Demo 測試 PIN：<span className="font-mono text-gold-300 font-bold">1225</span>）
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
              placeholder="輸入工作人員 PIN"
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
    <div className="relative z-10 max-w-lg mx-auto px-3.5 pt-4 pb-10 space-y-3.5">
      {/* Compact Sticky-Feel Staff Header with Live Mini Clock */}
      <div className="rounded-2xl pv-gold-card px-3.5 py-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-emerald-300 truncate">
            🎄 完整工作人員版・{activeStep.roundLabel}
          </div>
          <div className="text-sm font-extrabold text-gold-200 truncate">{activeStep.phaseLabel}</div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setTab('clock')}
            className={`px-2.5 py-1.5 rounded-lg font-mono text-xs font-extrabold border ${
              clock.running
                ? remainingSec <= 60
                  ? 'bg-crimson-800 border-rose-400 text-white pv-urgent'
                  : 'bg-emerald-950/80 border-emerald-400 text-emerald-200'
                : 'bg-pine-950 border-gold-500/40 text-gold-200'
            }`}
          >
            {clock.running ? '▶' : '⏸'} {formatMMSS(remainingSec * 1000)}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="px-2.5 py-1.5 rounded-lg bg-pine-900 border border-pine-700 text-[11px] text-[#9bb8ab]"
          >
            登出
          </button>
        </div>
      </div>

      {/* 5 Mobile-Friendly Staff Tabs */}
      <div className="grid grid-cols-5 gap-1">
        {(
          [
            { id: 'handbook', label: '行動手冊', emoji: '🎯' },
            { id: 'clock', label: '回合倒數', emoji: '⏱️' },
            { id: 'dusk', label: '煙囪暗拍', emoji: '🏠' },
            { id: 'area', label: '據點佔點', emoji: '⚖️' },
            { id: 'tools', label: '正解/QR', emoji: '🔑' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              audioFX.playTick();
              setTab(t.id);
            }}
            className={`min-h-[48px] py-1.5 px-0.5 rounded-xl text-[11px] font-extrabold border flex flex-col items-center justify-center leading-tight ${
              tab === t.id
                ? 'bg-gold-400 text-pine-950 border-gold-200 shadow'
                : 'bg-pine-900/90 text-[#b7cfc5] border-gold-500/25'
            }`}
          >
            <span className="text-sm">{t.emoji}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: STAFF 8-ROLE DYNAMIC HANDBOOK */}
      {tab === 'handbook' && (
        <StaffHandbookPanel
          liveStepIdx={clock.stepIdx}
          liveRemainingSec={remainingSec}
          liveClockRunning={clock.running}
          onJumpToClock={() => setTab('clock')}
        />
      )}

      {/* TAB 2: GLOBAL ROUND COUNTDOWN CLOCK & OMEN DRAWER */}
      {tab === 'clock' && (
        <section className="space-y-3">
          <div className="rounded-2xl pv-twist-card p-4 text-center space-y-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="px-2 py-0.5 rounded bg-black/40 border border-gold-500/35 font-mono text-gold-300">
                預計 {activeStep.meetingClock}
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => toggleDayMode40(false)}
                  className={`px-2 py-0.5 rounded font-bold border ${
                    !clock.extendedDay40
                      ? 'bg-gold-400 text-pine-950 border-gold-200'
                      : 'bg-black/40 text-[#a5c1b5] border-white/15'
                  }`}
                >
                  日間30m
                </button>
                <button
                  type="button"
                  onClick={() => toggleDayMode40(true)}
                  className={`px-2 py-0.5 rounded font-bold border ${
                    clock.extendedDay40
                      ? 'bg-emerald-400 text-pine-950 border-emerald-200'
                      : 'bg-black/40 text-[#a5c1b5] border-white/15'
                  }`}
                >
                  會議40m
                </button>
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-rose-300">{activeStep.roundLabel}</div>
              <div className="text-lg font-extrabold text-gold-200">{activeStep.phaseLabel}</div>
            </div>

            <div
              className={`font-mono text-5xl font-extrabold tabular-nums tracking-wider ${
                remainingSec <= 60 && clock.running ? 'text-rose-400 pv-urgent' : 'text-white'
              }`}
            >
              {formatMMSS(remainingSec * 1000)}
            </div>

            <p className="text-xs text-[#d8c8d6] leading-relaxed">{activeStep.summary}</p>

            {/* Main Controls */}
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              <button
                type="button"
                disabled={clock.stepIdx === 0}
                onClick={() => selectStep(clock.stepIdx - 1)}
                className="min-h-[44px] rounded-xl bg-black/40 border border-white/15 text-white flex items-center justify-center disabled:opacity-35"
                title="上一段"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleClockRun}
                className={`col-span-2 min-h-[44px] rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 shadow ${
                  clock.running
                    ? 'bg-crimson-700 text-white border border-rose-300'
                    : 'bg-gold-400 text-pine-950'
                }`}
              >
                {clock.running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{clock.running ? '緊急暫停 (Freeze)' : '啟動本段倒數'}</span>
              </button>
              <button
                type="button"
                disabled={clock.stepIdx >= TIMELINE_STEPS.length - 1}
                onClick={() => selectStep(clock.stepIdx + 1)}
                className="min-h-[44px] rounded-xl bg-black/40 border border-white/15 text-white flex items-center justify-center disabled:opacity-35"
                title="下一段"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>

            {/* Time Adjustment + Reset */}
            <div className="grid grid-cols-3 gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => adjustClockSeconds(-60)}
                className="py-2 rounded-lg bg-black/35 border border-white/15 text-[#dceae3] font-bold"
              >
                − 1 分鐘
              </button>
              <button
                type="button"
                onClick={() => selectStep(clock.stepIdx)}
                className="py-2 rounded-lg bg-black/35 border border-white/15 text-gold-300 font-bold flex items-center justify-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>重設本段</span>
              </button>
              <button
                type="button"
                onClick={() => adjustClockSeconds(60)}
                className="py-2 rounded-lg bg-black/35 border border-white/15 text-[#dceae3] font-bold"
              >
                + 1 分鐘補時
              </button>
            </div>

            {/* One-tap Broadcast Template for Current Phase */}
            <button
              type="button"
              onClick={() => void copyText(activeStep.broadcastTemplate, '已複製本段標準廣播稿！')}
              className="w-full min-h-[42px] py-2 rounded-xl bg-pine-900 border border-gold-500/45 text-xs font-extrabold text-gold-200 flex items-center justify-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>一鍵複製【{activeStep.phaseLabel}】全場廣播稿</span>
            </button>
            {clockCopied && <div className="text-xs font-bold text-emerald-300">{clockCopied}</div>}
          </div>

          {/* Omen Roller */}
          <div className="rounded-2xl pv-gold-card p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-gold-300">🌠 破曉「異星噩兆」隨機抽卡</span>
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
              <div className="pv-pop-in rounded-xl bg-pine-950 border border-gold-400/50 p-3 text-xs space-y-2">
                <div className="font-extrabold text-gold-200">【異星噩兆：{drawnOmen.title}】</div>
                <div className="text-[#d7e8e0]">{drawnOmen.effect}</div>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      `🌠【極地山村・本輪異星噩兆：${drawnOmen.title}】\n${drawnOmen.effect}`,
                      '已複製異星噩兆廣播！',
                    )
                  }
                  className="w-full py-1.5 rounded-lg bg-gold-400/20 border border-gold-400/50 text-gold-200 font-bold text-[11px]"
                >
                  📋 複製此噩兆廣播
                </button>
              </div>
            )}
          </div>

          {/* Full 18-Step Phase Picker (R1 to R4) */}
          <div className="rounded-2xl pv-gold-card p-3 space-y-1.5">
            <div className="text-xs font-bold text-gold-300 px-1">
              📋 第一至第四回合全流程跳轉（切換後自動同步行動手冊）
            </div>
            <div className="max-h-64 overflow-y-auto space-y-1">
              {TIMELINE_STEPS.map((st, i) => {
                const mins = clock.extendedDay40 && st.extendedDayMinutes ? st.extendedDayMinutes : st.defaultMinutes;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => selectStep(i)}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 border ${
                      i === clock.stepIdx
                        ? 'bg-gold-400/20 border-gold-400 text-gold-200 font-extrabold'
                        : st.phaseKind === 'twist'
                        ? 'bg-crimson-900/45 border-rose-500/35 text-rose-200'
                        : 'bg-pine-950/75 border-transparent text-[#a5c1b5]'
                    }`}
                  >
                    <span className="truncate">
                      {st.roundLabel}・{st.phaseLabel}
                    </span>
                    <span className="font-mono shrink-0 text-[11px]">
                      {st.meetingClock.split('–')[0]} ({mins}m)
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: CHIMNEY HOUSE DUSK AUCTION */}
      {tab === 'dusk' && <DuskAuctionPanel />}

      {/* TAB 4: DUAL-MODE AREA CONTROL SCOREBOARD */}
      {tab === 'area' && <AreaControlPanel />}

      {/* TAB 5: UNIVERSAL ANSWER LOOKUP + QR PRINT SHEET + RESET */}
      {tab === 'tools' && (
        <section className="space-y-3">
          <div className="rounded-2xl pv-gold-card p-4 space-y-3">
            <div className="text-sm font-extrabold text-gold-300">🔑 萬用謎題正解速查（支援 4 位題號反推）</div>
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#a5c1b5]">選擇謎題</label>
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
          </div>

          <div className="rounded-2xl pv-gold-card p-4 space-y-3 text-xs">
            <div className="space-y-1">
              <div className="font-bold text-gold-300 text-sm">🖨️ 38 × 38 mm 列印用 QR Code 總表</div>
              <p className="text-[#a5c1b5] leading-relaxed">
                所有關卡已按雙面 A4 題紙規格預先生成 300+ DPI PNG、SVG 及 A4 實寸列印頁（誤差修正 Level Q）。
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
          </div>
        </section>
      )}
    </div>
  );
};
