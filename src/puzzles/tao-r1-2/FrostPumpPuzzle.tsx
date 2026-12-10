import React, { useEffect, useState } from 'react';
import type { PuzzleRenderContext } from '../../components/PuzzleShell';
import {
  IGNITION_COOLDOWN_MS,
  MAX_FUEL_QUARTER_L,
  applyPumpAction,
  formatWeightKg,
  isTargetFuel,
  type PumpAction,
} from './logic';
import { audioFX } from '../../lib/audio';

export interface FrostPumpSavedState {
  fuelQuarterL: number;
  steps: number;
  log: string[];
}

export const FrostPumpPuzzle: React.FC<{ ctx: PuzzleRenderContext<FrostPumpSavedState> }> = ({ ctx }) => {
  const [fuelQuarterL, setFuelQuarterL] = useState<number>(() => ctx.session.puzzleState?.fuelQuarterL ?? 0);
  const [steps, setSteps] = useState<number>(() => ctx.session.puzzleState?.steps ?? 0);
  const [log, setLog] = useState<string[]>(() => ctx.session.puzzleState?.log ?? []);
  const [banner, setBanner] = useState('油錶已結霜：請依機械磅總重 (kg) 操控閥門，精準注油後按點火測試');
  const [bannerType, setBannerType] = useState<'info' | 'warn' | 'err'>('info');

  useEffect(() => {
    if (ctx.resetSignal > 0) {
      setFuelQuarterL(0);
      setSteps(0);
      setLog([]);
      setBanner('已排空油箱（倒數計時不會重置）');
      setBannerType('info');
    }
  }, [ctx.resetSignal]);

  const handleValve = (action: PumpAction) => {
    const res = applyPumpAction(fuelQuarterL, action);
    const nextSteps = action === 'empty' ? steps : steps + 1;
    const weightStr = `${formatWeightKg(res.fuelQuarterL)} kg`;
    const nextLog = [...log.slice(-5), `${res.actionLabel} → ${weightStr}`];

    setFuelQuarterL(res.fuelQuarterL);
    setSteps(nextSteps);
    setLog(nextLog);
    audioFX.playValveHiss();
    navigator.vibrate?.(14);
    ctx.updatePuzzleState({ fuelQuarterL: res.fuelQuarterL, steps: nextSteps, log: nextLog });

    if (res.overflowed) {
      setBanner('⚠ 油箱已達最大容量，多餘火精靈燃料已自動溢流截斷！');
      setBannerType('warn');
      ctx.addTrauma(0.2);
    } else if (res.underflowed) {
      setBanner('油箱已見底，無法再抽出燃料（僅剩空罐皮重）。');
      setBannerType('warn');
    } else if (action === 'fill') {
      setBanner(`已啟動紅閥加注，請觀察磅秤讀數變化（目前 ${weightStr}）`);
      setBannerType('info');
    } else if (action === 'drain') {
      setBanner(`已開啟洩壓閥排放，讀數已更新（目前 ${weightStr}）`);
      setBannerType('info');
    } else if (action === 'split') {
      setBanner(`已啟動分流閥，讀數已更新（目前 ${weightStr}）`);
      setBannerType('info');
    } else {
      setBanner(`已排空油箱，讀數已更新（目前 ${weightStr}）`);
      setBannerType('info');
    }
  };

  const handleIgnition = () => {
    if (ctx.cooldownRemainingMs > 0) return;
    if (isTargetFuel(fuelQuarterL)) {
      ctx.markSolved(`精準點火 20.5 kg（共 ${steps} 步）`);
    } else {
      audioFX.playError(true);
      ctx.addTrauma(0.8);
      navigator.vibrate?.([35, 45, 35]);
      ctx.triggerCooldown(IGNITION_COOLDOWN_MS);
      setBanner(`點火失敗！當前總重 ${formatWeightKg(fuelQuarterL)} kg 並非安全燃料配比，觸發 5 秒過熱冷卻！`);
      setBannerType('err');
    }
  };

  const fillPct = Math.round((fuelQuarterL / MAX_FUEL_QUARTER_L) * 100);
  const weightText = formatWeightKg(fuelQuarterL);
  // Mechanical gauge needle angle: 4.0kg (-120deg) .. 28.0kg (+120deg)
  const needleAngle = -120 + (fuelQuarterL / MAX_FUEL_QUARTER_L) * 240;

  return (
    <div className="flex-1 flex flex-col justify-between px-3.5 py-2.5 gap-2.5 min-h-0">
      {/* Collapsible Flight Log Reference */}
      <details className="rounded-xl pv-gold-card text-xs">
        <summary className="px-3.5 py-2.5 cursor-pointer font-extrabold text-gold-200 flex items-center justify-between">
          <span>📋 查看《試飛記錄》與安全備忘</span>
          <span className="font-mono text-[#9db8ad] font-semibold">2 L = 3 kg</span>
        </summary>
        <div className="px-3.5 pb-2.5 pt-1.5 border-t border-gold-500/20 space-y-1 text-[#d4e7de]">
          <div>① 空橇 ＋ 暖爐開啟 ＝ <strong className="font-mono text-gold-200">7 L</strong></div>
          <div>② 空橇 ＋ 2 箱貨 ＋ 暖爐關閉 ＝ <strong className="font-mono text-gold-200">8 L</strong></div>
          <div>③ 空橇 ＋ 3 箱貨 ＋ 暖爐開啟 ＝ <strong className="font-mono text-gold-200">13 L</strong></div>
          <div className="text-gold-200 font-extrabold pt-0.5">
            今次目標：空橇 ＋ 2 箱貨 ＋ 暖爐開啟（留意機械磅皮重！）
          </div>
        </div>
      </details>

      {/* Diegetic Frosted Fuel Glass Tank + Mechanical Scale */}
      <div className="grid grid-cols-[108px_1fr] gap-2.5 items-stretch">
        {/* Frosted Fuel Tank (obscures exact liter marks!) */}
        <div className="relative rounded-2xl bg-[#050f0d] border-2 border-sky-300/35 overflow-hidden flex flex-col justify-end p-1.5 shadow-[inset_0_4px_16px_rgba(0,0,0,0.75)] min-h-[168px]">
          <div
            style={{ height: `${Math.max(4, fillPct)}%` }}
            className="w-full rounded-xl bg-gradient-to-t from-[#b91c1c] via-[#f97316] to-[#fde047] transition-all duration-300 opacity-85"
          />
          {/* Frost overlay hiding scale ticks */}
          <div className="absolute inset-0 backdrop-blur-[5px] bg-gradient-to-b from-sky-200/20 via-white/10 to-sky-100/15 flex flex-col items-center justify-center p-2 text-center pointer-events-none">
            <span className="text-2xl">❄</span>
            <span className="text-[11px] font-extrabold text-sky-100 drop-shadow">油錶結霜</span>
            <span className="text-[10px] text-sky-200/80">無法讀取 L</span>
          </div>
        </div>

        {/* Mechanical Scale Readout (kg) */}
        <div className="rounded-2xl pv-gold-card p-3 flex flex-col items-center justify-between">
          <div className="text-xs font-extrabold text-gold-300 tracking-wide">下方機械磅・總重量</div>
          <svg viewBox="0 0 180 105" className="w-full max-w-[175px]" aria-hidden="true">
            <path d="M 20 92 A 70 70 0 0 1 160 92" fill="none" stroke="#183b2f" strokeWidth="10" strokeLinecap="round" />
            <path d="M 20 92 A 70 70 0 0 1 160 92" fill="none" stroke="#dfb860" strokeWidth="3" strokeDasharray="3 10" />
            <g transform={`translate(90, 92) rotate(${needleAngle * 0.5})`}>
              <line x1="0" y1="0" x2="0" y2="-56" stroke="#f97316" strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="0" cy="0" r="6" fill="#dfb860" />
            </g>
          </svg>
          <div className="w-full rounded-xl pv-well border border-gold-500/35 py-2 px-3 text-center">
            <span className="font-mono tabular-nums text-3xl font-extrabold text-[#fef3c7]">{weightText}</span>
            <span className="ml-1.5 font-mono text-sm font-bold text-gold-400">kg</span>
          </div>
        </div>
      </div>

      {/* 3 Brass Valve Controls */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => handleValve('fill')}
          className="min-h-[78px] py-3 px-2 rounded-xl bg-gradient-to-b from-[#7f1627] to-[#4e0b16] border border-rose-400/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform"
        >
          <span className="text-base leading-none">🔥</span>
          <span className="text-sm font-extrabold text-rose-100 mt-0.5">灌注閥</span>
          <span className="text-[11px] text-rose-200/80">注入固定量</span>
        </button>
        <button
          type="button"
          onClick={() => handleValve('drain')}
          className="min-h-[78px] py-3 px-2 rounded-xl bg-gradient-to-b from-[#154070] to-[#0a213d] border border-sky-400/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform"
        >
          <span className="text-base leading-none">🌀</span>
          <span className="text-sm font-extrabold text-sky-100 mt-0.5">抽回閥</span>
          <span className="text-[11px] text-sky-200/80">抽走固定量</span>
        </button>
        <button
          type="button"
          onClick={() => handleValve('split')}
          className="min-h-[78px] py-3 px-2 rounded-xl bg-gradient-to-b from-[#6d4f16] to-[#3f2c0a] border border-gold-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform"
        >
          <span className="text-base leading-none">⑂</span>
          <span className="text-sm font-extrabold text-gold-200 mt-0.5">分流閥</span>
          <span className="text-[11px] text-gold-200/80">Y管導向暖爐</span>
        </button>
      </div>

      {/* Recent Operation Log */}
      <div className="rounded-xl pv-well px-3.5 py-2 text-[11px] font-mono text-[#a5c1b5] min-h-[44px] flex flex-col justify-center">
        {log.length === 0 ? (
          <span>操作紀錄：尚未開啟閥門（目前空罐皮重 {weightText} kg）</span>
        ) : (
          log.slice(-2).map((entry, idx) => <div key={idx} className="truncate">• {entry}</div>)
        )}
      </div>

      {/* Status + Guarded Ignition Button */}
      <div className="space-y-1.5 pb-1">
        <div
          className={`min-h-[18px] text-center text-xs font-semibold ${
            bannerType === 'err' ? 'text-rose-300' : bannerType === 'warn' ? 'text-amber-300' : 'text-[#b4cec2]'
          }`}
        >
          {banner}
        </div>
        <button
          type="button"
          disabled={ctx.cooldownRemainingMs > 0}
          onClick={handleIgnition}
          className={`relative w-full h-14 rounded-2xl overflow-hidden font-extrabold text-base tracking-wide ${
            ctx.cooldownRemainingMs > 0
              ? 'pv-well text-[#89a99b]'
              : 'pv-btn-brass'
          }`}
        >
          <span
            style={{ width: `${(ctx.cooldownRemainingMs / IGNITION_COOLDOWN_MS) * 100}%` }}
            className="absolute inset-y-0 left-0 bg-rose-500/40 pointer-events-none"
          />
          <span className="relative z-10">
            {ctx.cooldownRemainingMs > 0
              ? `點火過熱冷卻中 ${(ctx.cooldownRemainingMs / 1000).toFixed(1)}s`
              : '🔥 點火測試'}
          </span>
        </button>
      </div>
    </div>
  );
};
