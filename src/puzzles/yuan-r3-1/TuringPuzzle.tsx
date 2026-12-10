import React, { useEffect, useMemo, useState } from 'react';
import type { PuzzleRenderContext } from '../../components/PuzzleShell';
import { MACHINE_LETTERS, generateTuringPuzzle, type CodeTriple } from './logic';
import { audioFX } from '../../lib/audio';

export interface TuringSavedState {
  round: number;
  proposal: CodeTriple;
  currentQueries: { mi: number; pass: boolean }[];
  history: { round: number; prop: CodeTriple; results: { mi: number; pass: boolean }[] }[];
  marks: Record<string, 'out' | 'in'>;
  recalibUntilMs: number | null;
}

const MAX_QUERIES = 3;
const RECALIB_MS = 5000;
const SUBMIT_CD_MS = 8000;

export const TuringPuzzle: React.FC<{ ctx: PuzzleRenderContext<TuringSavedState> }> = ({ ctx }) => {
  const seed = ctx.session.seedNum ?? 1001;
  const puzzle = useMemo(() => generateTuringPuzzle(seed), [seed]);

  const saved = ctx.session.puzzleState;
  const [round, setRound] = useState<number>(() => saved?.round ?? 1);
  const [proposal, setProposal] = useState<CodeTriple>(() => saved?.proposal ?? [3, 3, 3]);
  const [currentQueries, setCurrentQueries] = useState<{ mi: number; pass: boolean }[]>(
    () => saved?.currentQueries ?? [],
  );
  const [history, setHistory] = useState<TuringSavedState['history']>(() => saved?.history ?? []);
  const [marks, setMarks] = useState<Record<string, 'out' | 'in'>>(() => saved?.marks ?? {});
  const [recalibUntilMs, setRecalibUntilMs] = useState<number | null>(() => saved?.recalibUntilMs ?? null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [banner, setBanner] = useState('每輪鎖定一組 ▲■● 提案，最多可問 3 部驗證機');
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [answerDraft, setAnswerDraft] = useState<CodeTriple>([3, 3, 3]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(id);
  }, []);

  // Reset button clears scratchpad marks only (preserves query history & timer!)
  useEffect(() => {
    if (ctx.resetSignal > 0) {
      setMarks({});
      setBanner('已清除條件筆記（倒數計時與檢驗日誌不變）');
    }
  }, [ctx.resetSignal]);

  const persist = (next: Partial<TuringSavedState>) => {
    const merged: TuringSavedState = {
      round: next.round ?? round,
      proposal: next.proposal ?? proposal,
      currentQueries: next.currentQueries ?? currentQueries,
      history: next.history ?? history,
      marks: next.marks ?? marks,
      recalibUntilMs: next.recalibUntilMs !== undefined ? next.recalibUntilMs : recalibUntilMs,
    };
    ctx.updatePuzzleState(merged);
  };

  const recalibRem = recalibUntilMs && nowMs < recalibUntilMs ? recalibUntilMs - nowMs : 0;
  const lockedRound = currentQueries.length > 0;
  const remQueries = MAX_QUERIES - currentQueries.length;

  const stepDial = (idx: 0 | 1 | 2, dir: number) => {
    if (lockedRound) return;
    const next: CodeTriple = [...proposal] as CodeTriple;
    next[idx] = ((next[idx] - 1 + dir + 5) % 5) + 1;
    setProposal(next);
    audioFX.playTick();
    persist({ proposal: next });
  };

  const queryMachine = (mi: number) => {
    if (recalibRem > 0 || remQueries <= 0) return;
    if (currentQueries.some((q) => q.mi === mi)) return;
    const m = puzzle.machines[mi];
    const pass = m.family.opts[m.activeOptIdx].fn(proposal);
    const nextQ = [...currentQueries, { mi, pass }];
    setCurrentQueries(nextQ);
    audioFX.playPunch(pass);
    navigator.vibrate?.(pass ? 12 : [18, 25, 18]);
    setBanner(`驗證機 ${m.letter}（${m.family.title}）：${pass ? '✓ 符合暗藏條件' : '✗ 不符暗藏條件'}`);
    persist({ currentQueries: nextQ });
  };

  const nextRound = () => {
    if (!currentQueries.length || recalibRem > 0) return;
    const nextHist = [...history, { round, prop: [...proposal] as CodeTriple, results: [...currentQueries] }];
    const nextR = round + 1;
    const nextCd = Date.now() + RECALIB_MS;
    setHistory(nextHist);
    setRound(nextR);
    setCurrentQueries([]);
    setRecalibUntilMs(nextCd);
    audioFX.playTick();
    setBanner(`已切換第 ${nextR} 輪：穿孔算機校準 5 秒`);
    persist({ history: nextHist, round: nextR, currentQueries: [], recalibUntilMs: nextCd });
  };

  const toggleMark = (mi: number, oi: number) => {
    const key = `${mi}_${oi}`;
    const next = { ...marks };
    if (!next[key]) next[key] = 'out';
    else if (next[key] === 'out') next[key] = 'in';
    else delete next[key];
    setMarks(next);
    audioFX.playTick();
    persist({ marks: next });
  };

  const clearMarksOnly = () => {
    setMarks({});
    audioFX.playTick();
    setBanner('已清除條件筆記（倒數計時、檢驗日誌與冷卻不變）');
    persist({ marks: {} });
  };

  const submitFinal = () => {
    setSubmitModalOpen(false);
    if (
      answerDraft[0] === puzzle.secret[0] &&
      answerDraft[1] === puzzle.secret[1] &&
      answerDraft[2] === puzzle.secret[2]
    ) {
      const totalQ = history.reduce((a, h) => a + h.results.length, 0) + currentQueries.length;
      ctx.markSolved(`密碼 ▲${puzzle.secret[0]}■${puzzle.secret[1]}●${puzzle.secret[2]}｜${round}輪 ${totalQ}問`);
    } else {
      audioFX.playError(true);
      ctx.addTrauma(0.75);
      navigator.vibrate?.([35, 45, 35]);
      ctx.triggerCooldown(SUBMIT_CD_MS);
      setBanner(`密碼 ▲${answerDraft[0]}■${answerDraft[1]}●${answerDraft[2]} 校驗失敗！觸發 8 秒鎖定冷卻`);
    }
  };

  const allRounds = [...history, ...(currentQueries.length ? [{ round, prop: proposal, results: currentQueries }] : [])];

  return (
    <div className="flex-1 flex flex-col justify-between px-3 py-2 gap-2 min-h-0">
      {/* Proposal Punch-Card Bar */}
      <div className="rounded-2xl pv-gold-card p-2.5 space-y-2 shrink-0">
        <div className="flex items-center justify-between text-xs px-0.5">
          <span className="font-extrabold text-gold-200">
            第 {round} 輪提案{lockedRound ? '（已鎖定）' : '（可撥選）'}
          </span>
          <span className="font-mono tabular-nums text-sky-300 font-bold">
            可問 {remQueries} / {MAX_QUERIES} 部機
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { idx: 0 as const, label: '▲ 緋紅', box: 'bg-crimson-900/65 border-rose-400/50', btn: 'bg-crimson-800 hover:bg-crimson-700 text-rose-100', title: 'text-rose-300' },
            { idx: 1 as const, label: '■ 熾金', box: 'bg-[#2a200c]/85 border-gold-400/50', btn: 'bg-[#4d3914] hover:bg-[#5e4619] text-gold-200', title: 'text-gold-300' },
            { idx: 2 as const, label: '● 蒼藍', box: 'bg-navy-900/75 border-sky-400/50', btn: 'bg-navy-800 hover:bg-navy-700 text-sky-100', title: 'text-sky-300' },
          ].map((d) => (
            <div key={d.idx} className={`rounded-xl border px-1 py-1.5 flex flex-col items-center gap-1 ${d.box}`}>
              <span className={`text-[11px] font-extrabold ${d.title}`}>{d.label}</span>
              <div className="flex items-center justify-between w-full gap-0.5">
                <button
                  type="button"
                  disabled={lockedRound}
                  onClick={() => stepDial(d.idx, -1)}
                  className={`w-9 h-9 shrink-0 rounded-lg font-bold text-base active:scale-95 disabled:opacity-30 ${d.btn}`}
                >
                  −
                </button>
                <span className="font-mono tabular-nums text-xl font-extrabold text-white">{proposal[d.idx]}</span>
                <button
                  type="button"
                  disabled={lockedRound}
                  onClick={() => stepDial(d.idx, 1)}
                  className={`w-9 h-9 shrink-0 rounded-lg font-bold text-base active:scale-95 disabled:opacity-30 ${d.btn}`}
                >
                  +
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5 Verifier Machines + History Log */}
      <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5 min-h-0">
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="text-[11px] font-semibold text-[#9db8ad]">
            點擊條件標籤可劃掉（✗）／確認（✓）
          </span>
          <button
            type="button"
            disabled={Object.keys(marks).length === 0}
            onClick={clearMarksOnly}
            className="min-h-[36px] px-2.5 py-1 rounded-lg pv-btn-ghost text-xs font-bold disabled:opacity-35 shrink-0"
          >
            清除筆記
          </button>
        </div>
        {puzzle.machines.map((m, mi) => {
          const queried = currentQueries.find((q) => q.mi === mi);
          return (
            <div
              key={m.letter}
              className="rounded-xl pv-gold-card p-2.5 flex items-center justify-between gap-2"
            >
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-md pv-well border border-gold-400/65 font-mono text-xs font-extrabold text-gold-200 flex items-center justify-center shrink-0">
                    {m.letter}
                  </span>
                  <span className="text-xs font-extrabold text-[#edf6f2] truncate">{m.family.title}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {m.family.opts.map((opt, oi) => {
                    const mark = marks[`${mi}_${oi}`];
                    return (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => toggleMark(mi, oi)}
                        className={`px-2 py-0.5 rounded-md text-xs font-semibold border transition-all ${
                          mark === 'out'
                            ? 'opacity-35 line-through pv-well border-pine-800 text-[#6e8d80]'
                            : mark === 'in'
                            ? 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
                            : 'bg-pine-800/80 border-pine-600/80 text-[#d7e8e0]'
                        }`}
                      >
                        {mark === 'in' ? '✓ ' : ''}
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="shrink-0">
                {queried ? (
                  <div
                    className={`pv-pop-in w-14 h-12 rounded-xl border flex flex-col items-center justify-center font-extrabold ${
                      queried.pass
                        ? 'bg-emerald-950/85 border-emerald-400 text-emerald-200'
                        : 'bg-crimson-900/85 border-rose-400 text-rose-200'
                    }`}
                  >
                    <span className="text-base leading-none">{queried.pass ? '✓' : '✗'}</span>
                    <span className="text-[10px] mt-0.5">{queried.pass ? '符合' : '不符'}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={remQueries <= 0 || recalibRem > 0}
                    onClick={() => queryMachine(mi)}
                    className="w-14 h-12 rounded-xl pv-btn-ghost text-xs font-extrabold disabled:opacity-30"
                  >
                    檢驗
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* Query Log */}
        <div className="rounded-xl pv-well p-2.5 space-y-1 text-xs font-mono">
          <div className="text-[#94b4a6] font-sans font-bold">📋 檢驗日誌（點擊上方條件可刪去／鎖定）</div>
          {allRounds.length === 0 ? (
            <div className="text-[#668577]">尚未檢驗：撥好提案後按 A–E 任一驗證機</div>
          ) : (
            allRounds
              .slice()
              .reverse()
              .map((r) => (
                <div key={r.round} className="flex items-center justify-between gap-2 border-b border-white/[0.06] py-0.5 last:border-0">
                  <span className="tabular-nums">
                    R{r.round} <span className="text-rose-300">▲{r.prop[0]}</span>
                    <span className="text-amber-300">■{r.prop[1]}</span>
                    <span className="text-sky-300">●{r.prop[2]}</span>
                  </span>
                  <span className="flex gap-1">
                    {r.results.map((x) => (
                      <span
                        key={x.mi}
                        className={`px-1.5 py-0.5 rounded ${
                          x.pass ? 'bg-emerald-950 text-emerald-300' : 'bg-crimson-900 text-rose-300'
                        }`}
                      >
                        {MACHINE_LETTERS[x.mi]}:{x.pass ? '✓' : '✗'}
                      </span>
                    ))}
                  </span>
                </div>
              ))
          )}
        </div>
      </div>

      {/* Action Bar */}
      <div className="space-y-1.5 shrink-0 pb-1">
        <div className="min-h-[18px] text-center text-xs font-medium text-[#bfd6cb] truncate">{banner}</div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!currentQueries.length || recalibRem > 0}
            onClick={nextRound}
            className="relative h-12 rounded-xl overflow-hidden pv-btn-ghost text-xs font-extrabold disabled:opacity-40"
          >
            <span
              style={{ width: `${(recalibRem / RECALIB_MS) * 100}%` }}
              className="absolute inset-y-0 left-0 bg-sky-400/30 pointer-events-none"
            />
            <span className="relative z-10 font-mono tabular-nums">
              {recalibRem > 0 ? `校準中 ${(recalibRem / 1000).toFixed(1)}s` : '下一輪提案'}
            </span>
          </button>
          <button
            type="button"
            disabled={ctx.cooldownRemainingMs > 0}
            onClick={() => {
              setAnswerDraft([...proposal] as CodeTriple);
              setSubmitModalOpen(true);
            }}
            className={`relative h-12 rounded-xl overflow-hidden font-extrabold text-sm ${
              ctx.cooldownRemainingMs > 0 ? 'pv-well text-[#89a99b]' : 'pv-btn-brass'
            }`}
          >
            <span
              style={{ width: `${(ctx.cooldownRemainingMs / SUBMIT_CD_MS) * 100}%` }}
              className="absolute inset-y-0 left-0 bg-rose-500/40 pointer-events-none"
            />
            <span className="relative z-10">
              {ctx.cooldownRemainingMs > 0
                ? `冷卻 ${(ctx.cooldownRemainingMs / 1000).toFixed(1)}s`
                : '🔒 提交最終密碼'}
            </span>
          </button>
        </div>
      </div>

      {/* Final Submission Modal */}
      {submitModalOpen && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-[348px] rounded-2xl pv-gold-card pv-hero-plaque pv-pop-in p-4.5 p-4 space-y-4">
            <div className="text-center space-y-1">
              <div className="text-[11px] font-mono font-bold tracking-widest text-gold-300">最終密鑰校驗</div>
              <h3 className="font-serif text-lg font-extrabold text-gold-200 tracking-wide">輸入推理出的三色密碼</h3>
              <p className="text-xs text-[#a5c1b5]">答錯會觸發 8 秒鎖定冷卻！</p>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {([0, 1, 2] as const).map((i) => (
                <div key={i} className="rounded-xl pv-well border border-gold-500/35 px-1 py-2 flex flex-col items-center gap-1">
                  <span className="text-xs font-extrabold text-gold-300">{['▲ 緋紅', '■ 熾金', '● 蒼藍'][i]}</span>
                  <div className="flex items-center justify-between w-full gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        const next: CodeTriple = [...answerDraft] as CodeTriple;
                        next[i] = ((next[i] - 2 + 5) % 5) + 1;
                        setAnswerDraft(next);
                        audioFX.playTick();
                      }}
                      className="w-9 h-9 shrink-0 rounded-lg bg-pine-800 hover:bg-pine-700 text-white font-bold text-base active:scale-95"
                    >
                      −
                    </button>
                    <span className="font-mono tabular-nums text-xl font-extrabold text-white">{answerDraft[i]}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next: CodeTriple = [...answerDraft] as CodeTriple;
                        next[i] = (next[i] % 5) + 1;
                        setAnswerDraft(next);
                        audioFX.playTick();
                      }}
                      className="w-9 h-9 shrink-0 rounded-lg bg-pine-800 hover:bg-pine-700 text-white font-bold text-base active:scale-95"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                className="flex-1 min-h-[46px] py-2.5 rounded-xl pv-btn-ghost text-xs font-extrabold"
              >
                返回再查
              </button>
              <button
                type="button"
                onClick={submitFinal}
                className="flex-1 min-h-[46px] py-2.5 rounded-xl pv-btn-brass text-xs font-extrabold"
              >
                確認解鎖
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
