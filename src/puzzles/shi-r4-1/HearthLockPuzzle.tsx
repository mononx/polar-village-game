import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PuzzleRenderContext } from '../../components/PuzzleShell';
import { audioFX } from '../../lib/audio';
import {
  HEARTH_CLUES,
  HEARTH_COOLDOWN_MS,
  HEARTH_RANK_LABELS,
  HEARTH_WHEEL_COUNT,
  formatHearthCode,
  isCorrectHearthCode,
  mod10,
} from './logic';

export interface HearthLockSavedState {
  digits: [number, number, number, number];
  attempts: number;
  log: string[];
}

const PITCH = 56;
const CYL_RADIUS = 104;
const ANGLE_STEP = Math.PI / 6.2;

class HearthAudioEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  ensure(): AudioContext | null {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  playWoodTick(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240 + Math.random() * 35, now);
      osc.frequency.exponentialRampToValueAtTime(88, now + 0.042);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);
    } catch {
      // ignore
    }
  }

  playJamThud(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [0, 0.075].forEach((offset, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(i === 0 ? 115 : 88, now + offset);
        osc.frequency.exponentialRampToValueAtTime(42, now + offset + 0.12);
        gain.gain.setValueAtTime(0.14, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.13);
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 340;
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.14);
      });
    } catch {
      // ignore
    }
  }

  playUnlockChime(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [0, 0.11].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(420, now + offset);
        osc.frequency.exponentialRampToValueAtTime(160, now + offset + 0.055);
        gain.gain.setValueAtTime(0.09, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.065);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 980;
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.07);
      });
      const notes = [329.63, 440.0, 554.37, 659.25];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t = now + 0.18 + i * 0.08;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.11, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 1.2);
      });
    } catch {
      // ignore
    }
  }
}

interface WheelDrumProps {
  index: number;
  rankLabel: string;
  value: number;
  locked: boolean;
  unlockedGlow: boolean;
  onDigitChange: (index: number, nextDigit: number) => void;
  onTickSound: () => void;
  onSubmitShortcut: () => void;
}

const WoodenWheelDrum: React.FC<WheelDrumProps> = ({
  index,
  rankLabel,
  value,
  locked,
  unlockedGlow,
  onDigitChange,
  onTickSound,
  onSubmitShortcut,
}) => {
  const [pos, setPos] = useState<number>(value);
  const stateRef = useRef({
    pos: value,
    vel: 0,
    target: null as number | null,
    lastTickInt: value,
    dragging: false,
    pointerId: null as number | null,
    lastX: 0,
    lastT: 0,
    totalMove: 0,
    raf: null as number | null,
  });

  // Sync external reset/restore
  useEffect(() => {
    const st = stateRef.current;
    if (!st.dragging && mod10(Math.round(st.pos)) !== value) {
      if (st.raf != null) cancelAnimationFrame(st.raf);
      st.raf = null;
      st.vel = 0;
      st.target = null;
      st.pos = value;
      st.lastTickInt = value;
      setPos(value);
    }
  }, [value]);

  const stopAnim = useCallback(() => {
    const st = stateRef.current;
    if (st.raf != null) {
      cancelAnimationFrame(st.raf);
      st.raf = null;
    }
  }, []);

  const syncPos = useCallback(
    (nextPos: number) => {
      const st = stateRef.current;
      st.pos = nextPos;
      setPos(nextPos);
      const centerInt = Math.round(nextPos);
      if (centerInt !== st.lastTickInt) {
        st.lastTickInt = centerInt;
        onTickSound();
        navigator.vibrate?.(8);
        onDigitChange(index, mod10(centerInt));
      }
    },
    [index, onDigitChange, onTickSound],
  );

  const runTick = useCallback(() => {
    const st = stateRef.current;
    st.raf = null;
    if (st.dragging) return;

    if (st.target !== null) {
      const diff = st.target - st.pos;
      if (Math.abs(diff) < 0.004) {
        const finalPos = st.target;
        st.target = null;
        st.vel = 0;
        syncPos(finalPos);
        onDigitChange(index, mod10(Math.round(finalPos)));
        return;
      }
      syncPos(st.pos + diff * 0.24);
      st.raf = requestAnimationFrame(runTick);
      return;
    }

    if (Math.abs(st.vel) > 0.018) {
      const nextPos = st.pos + st.vel;
      st.vel *= 0.91;
      syncPos(nextPos);
      st.raf = requestAnimationFrame(runTick);
    } else {
      st.vel = 0;
      st.target = Math.round(st.pos);
      st.raf = requestAnimationFrame(runTick);
    }
  }, [index, onDigitChange, syncPos]);

  useEffect(() => stopAnim, [stopAnim]);

  const nudge = (dir: number) => {
    if (locked) return;
    stopAnim();
    const st = stateRef.current;
    const base = st.target !== null ? st.target : Math.round(st.pos);
    st.target = base + dir;
    st.vel = 0;
    st.raf = requestAnimationFrame(runTick);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (locked) return;
    stopAnim();
    const st = stateRef.current;
    st.dragging = true;
    st.pointerId = e.pointerId;
    st.lastX = e.clientX;
    st.lastT = performance.now();
    st.totalMove = 0;
    st.vel = 0;
    st.target = null;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = stateRef.current;
    if (!st.dragging || e.pointerId !== st.pointerId) return;
    const now = performance.now();
    const dx = e.clientX - st.lastX;
    const dt = Math.max(8, now - st.lastT);
    st.totalMove += Math.abs(dx);
    const dPos = -dx / PITCH;
    const instVel = dPos * (16.6 / dt);
    st.vel = st.vel * 0.45 + Math.max(-0.95, Math.min(0.95, instVel)) * 0.55;
    st.lastX = e.clientX;
    st.lastT = now;
    syncPos(st.pos + dPos);
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = stateRef.current;
    if (!st.dragging || e.pointerId !== st.pointerId) return;
    st.dragging = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    st.pointerId = null;

    if (st.totalMove < 6) {
      const rect = e.currentTarget.getBoundingClientRect();
      const dir = e.clientX - rect.left < rect.width / 2 ? -1 : 1;
      st.target = Math.round(st.pos) + dir;
      st.vel = 0;
    } else {
      if (performance.now() - st.lastT > 85) st.vel = 0;
      st.target = null;
    }
    stopAnim();
    st.raf = requestAnimationFrame(runTick);
  };

  const centerInt = Math.round(pos);
  const frac = pos - centerInt;
  const activeDigit = mod10(centerInt);

  return (
    <div className="flex items-center gap-2 h-[58px]">
      <div
        aria-hidden="true"
        className="w-8 h-10 shrink-0 rounded-lg flex items-center justify-center bg-gradient-to-b from-[#5e4422] to-[#372512] border border-gold-400/45 shadow-inner text-gold-200 font-serif text-sm font-black"
      >
        {rankLabel}
      </div>

      <div
        tabIndex={0}
        role="spinbutton"
        aria-label={`第 ${index + 1} 滾輪`}
        aria-valuemin={0}
        aria-valuemax={9}
        aria-valuenow={activeDigit}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            nudge(1);
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            nudge(-1);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            onSubmitShortcut();
          }
        }}
        className="relative flex-1 h-[58px] rounded-[10px] overflow-hidden cursor-grab active:cursor-grabbing touch-none select-none outline-none bg-[#5b361f] border border-[#8c5d36] shadow-[inset_0_8px_12px_rgba(255,210,148,0.14),inset_0_-8px_14px_rgba(10,5,2,0.72),inset_24px_0_24px_rgba(10,5,2,0.88),inset_-24px_0_24px_rgba(10,5,2,0.88)] focus-visible:ring-2 focus-visible:ring-gold-300"
      >
        {/* Rotating wood grain texture */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(180deg, rgba(12,6,3,0.62) 0%, rgba(98,60,34,0.18) 26%, rgba(176,120,68,0.24) 48%, rgba(86,50,26,0.18) 72%, rgba(8,4,2,0.72) 100%), repeating-linear-gradient(90deg, rgba(0,0,0,0.26) 0px, rgba(0,0,0,0) 2px, rgba(255,214,158,0.08) 12px, rgba(0,0,0,0.04) 28px, rgba(0,0,0,0.24) 56px)',
            backgroundSize: '100% 100%, 56px 100%',
            backgroundPosition: `0 0, ${(-pos * PITCH).toFixed(2)}px 0`,
          }}
        />

        {/* Cylindrical 7-slot digits */}
        {[-3, -2, -1, 0, 1, 2, 3].map((k) => {
          const delta = k - frac;
          const theta = delta * ANGLE_STEP;
          if (Math.abs(theta) >= Math.PI / 2 - 0.04) return null;
          const x = Math.sin(theta) * CYL_RADIUS;
          const cosT = Math.cos(theta);
          const scaleX = Math.max(0.08, cosT);
          const scaleY = 0.86 + 0.14 * cosT;
          const opacity = Math.pow(cosT, 1.32);
          const isCenter = k === 0 && Math.abs(delta) < 0.42;

          return (
            <span
              key={k}
              aria-hidden="true"
              style={{
                opacity: Number(opacity.toFixed(3)),
                transform: `translate(calc(-50% + ${x.toFixed(2)}px), -50%) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`,
              }}
              className={`absolute top-1/2 left-1/2 w-11 h-12 flex items-center justify-center font-serif text-[34px] font-black leading-none pointer-events-none z-[2] ${
                isCenter
                  ? unlockedGlow
                    ? 'text-[#fff2be] drop-shadow-[0_0_12px_rgba(255,210,92,0.95)]'
                    : 'text-[#fae3a2] drop-shadow-[0_0_10px_rgba(247,206,112,0.45)]'
                  : 'text-[#c8a674]'
              }`}
            >
              {mod10(centerInt + k)}
            </span>
          );
        })}

        {/* Recessed cylinder edge shading */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none z-[3]"
          style={{
            background:
              'linear-gradient(90deg, rgba(10,5,3,0.9) 0%, rgba(10,5,3,0.36) 22%, rgba(0,0,0,0) 40%, rgba(0,0,0,0) 60%, rgba(10,5,3,0.36) 78%, rgba(10,5,3,0.9) 100%), linear-gradient(180deg, rgba(8,4,2,0.55) 0%, transparent 26%, transparent 74%, rgba(8,4,2,0.65) 100%)',
          }}
        />
      </div>
    </div>
  );
};

export const HearthLockPuzzle: React.FC<{ ctx: PuzzleRenderContext<HearthLockSavedState> }> = ({ ctx }) => {
  const [digits, setDigits] = useState<[number, number, number, number]>(
    () => ctx.session.puzzleState?.digits ?? [0, 0, 0, 0],
  );
  const [attempts, setAttempts] = useState<number>(() => ctx.session.puzzleState?.attempts ?? 0);
  const [log, setLog] = useState<string[]>(() => ctx.session.puzzleState?.log ?? []);
  const [banner, setBanner] = useState('左右拖拽四層木輪（或輕點左右側微調），依第 1 至 4 名順序撥入薑餅幣數目');
  const [bannerType, setBannerType] = useState<'info' | 'warn' | 'err'>('info');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [unlockedGlow, setUnlockedGlow] = useState(false);

  const audioRef = useRef<HearthAudioEngine | null>(null);
  if (!audioRef.current) {
    audioRef.current = new HearthAudioEngine();
  }
  const solveTimerRef = useRef<number | null>(null);
  const digitsRef = useRef<[number, number, number, number]>(digits);
  digitsRef.current = digits;

  useEffect(() => {
    return () => {
      if (solveTimerRef.current != null) window.clearTimeout(solveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (ctx.resetSignal > 0) {
      if (solveTimerRef.current != null) {
        window.clearTimeout(solveTimerRef.current);
        solveTimerRef.current = null;
      }
      const zero: [number, number, number, number] = [0, 0, 0, 0];
      digitsRef.current = zero;
      setDigits(zero);
      setUnlockedGlow(false);
      setBanner('已將四層木輪歸零（倒數計時不會重置）');
      setBannerType('info');
      ctx.updatePuzzleState({ digits: zero, attempts, log });
    }
  }, [ctx.resetSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDigitChange = useCallback(
    (wheelIdx: number, nextDigit: number) => {
      const prev = digitsRef.current;
      if (prev[wheelIdx] === nextDigit) return;
      const next: [number, number, number, number] = [...prev] as [number, number, number, number];
      next[wheelIdx] = nextDigit;
      digitsRef.current = next;
      setDigits(next);
      ctx.updatePuzzleState({ digits: next, attempts, log });
    },
    [attempts, log, ctx],
  );

  const handleTickSound = useCallback(() => {
    audioRef.current?.playWoodTick();
  }, []);

  const handleUnlock = useCallback(() => {
    if (ctx.cooldownRemainingMs > 0 || unlockedGlow) return;
    const code = formatHearthCode(digits);
    const nextAttempts = attempts + 1;

    if (isCorrectHearthCode(digits)) {
      const nextLog = [...log.slice(-4), `嘗試 ${code} → 暗格彈開！✓`];
      setAttempts(nextAttempts);
      setLog(nextLog);
      setUnlockedGlow(true);
      ctx.updatePuzzleState({ digits, attempts: nextAttempts, log: nextLog });
      audioRef.current?.playUnlockChime();
      navigator.vibrate?.([20, 40, 65]);
      setBanner(`密碼「${code}」正確！爐壁暗格喀嗒彈開……`);
      setBannerType('info');

      solveTimerRef.current = window.setTimeout(() => {
        ctx.markSolved(`開啟爐端暗格 ${code}（共 ${nextAttempts} 次嘗試）`);
      }, 450);
    } else {
      const nextLog = [...log.slice(-4), `嘗試 ${code} → 卡榫紋絲不動`];
      setAttempts(nextAttempts);
      setLog(nextLog);
      ctx.updatePuzzleState({ digits, attempts: nextAttempts, log: nextLog });
      audioFX.playError(true);
      audioRef.current?.playJamThud();
      ctx.addTrauma(0.75);
      navigator.vibrate?.([30, 35, 30]);
      ctx.triggerCooldown(HEARTH_COOLDOWN_MS);
      setBanner(`卡榫紋絲不動……「${code}」並非這組數字，觸發 5 秒卡鎖冷卻！`);
      setBannerType('err');
    }
  }, [attempts, ctx, digits, log, unlockedGlow]);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (audioRef.current) {
      audioRef.current.enabled = next;
      if (next) audioRef.current.playWoodTick();
    }
  };

  const currentCode = formatHearthCode(digits);

  return (
    <div className="flex-1 flex flex-col justify-between px-3.5 py-2.5 gap-2.5 min-h-0">
      {/* Collapsible Logic Clues Reference (aligns with FrostPumpPuzzle template) */}
      <details className="rounded-xl pv-gold-card text-xs">
        <summary className="px-3.5 py-2.5 cursor-pointer font-extrabold text-gold-200 flex items-center justify-between">
          <span>📜 查看《爐端殘局》背景與 8 條線索</span>
          <span className="font-mono text-[#9db8ad] font-semibold">4 名選手</span>
        </summary>
        <div className="px-3.5 pb-2.5 pt-1.5 border-t border-gold-500/20 space-y-1.5 text-[#d4e7de] max-h-[210px] overflow-y-auto">
          <div className="rounded-lg bg-black/25 border border-gold-500/20 px-2.5 py-1.5 space-y-0.5 text-[11px]">
            <div><strong className="text-gold-200">選手（4 人）：</strong>嵐、霜、霧、柏</div>
            <div><strong className="text-gold-200">徽章：</strong>雪花、鈴鐺、燭火、松果</div>
            <div><strong className="text-gold-200">薑餅幣：</strong>3 枚、5 枚、7 枚、9 枚</div>
          </div>
          <ol className="list-decimal pl-4 space-y-0.5 text-[11.5px] leading-relaxed">
            {HEARTH_CLUES.map((clue, idx) => (
              <li key={idx}>{clue}</li>
            ))}
          </ol>
          <div className="text-gold-200 font-extrabold text-[11px] pt-0.5">
            依第 1 名至第 4 名順序（Ⅰ → Ⅳ），由上至下撥入各人所得薑餅幣數目。
          </div>
        </div>
      </details>

      {/* Wooden 4-Wheel Combination Lock Housing */}
      <div
        className={`relative rounded-2xl p-3.5 border-2 transition-all duration-300 ${
          unlockedGlow
            ? 'border-gold-300 shadow-[0_0_32px_rgba(242,178,72,0.4)]'
            : 'border-[#7b5530] shadow-[0_14px_34px_rgba(0,0,0,0.65)]'
        }`}
        style={{
          backgroundColor: '#341f14',
          backgroundImage:
            'linear-gradient(155deg, rgba(110,68,42,0.34) 0%, rgba(28,16,10,0.28) 45%, rgba(14,8,5,0.62) 100%), repeating-linear-gradient(91deg, rgba(0,0,0,0.13) 0px, rgba(0,0,0,0) 3px, rgba(160,104,62,0.08) 7px, rgba(0,0,0,0.08) 13px)',
        }}
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex-1 text-center py-1 px-2.5 rounded-lg bg-gradient-to-b from-[#b88b41] via-[#8a6225] to-[#5f4114] border border-[#e3bd72] text-[#241506] font-serif text-xs font-black tracking-[0.18em] shadow">
            爐端殘局・四輪暗鎖
          </div>
          <button
            type="button"
            onClick={toggleSound}
            aria-label="開關音效"
            className="w-8 h-8 rounded-lg bg-black/45 border border-gold-400/40 text-gold-200 text-xs flex items-center justify-center active:scale-90 transition-transform"
          >
            {soundEnabled ? '🔊' : '🔇'}
          </button>
        </div>

        {/* Recessed 4-Drum Cavity with Center Alignment Window */}
        <div className="relative flex flex-col gap-2 p-2.5 rounded-xl bg-gradient-to-b from-[#120a06] via-[#1d110b] to-[#110905] border border-gold-500/25 shadow-[inset_0_6px_14px_rgba(0,0,0,0.9)]">
          {/* Center Vertical Alignment Guide */}
          <div
            aria-hidden="true"
            style={{ left: 'calc(40px + (100% - 50px) / 2)' }}
            className={`absolute top-1 bottom-1 w-14 -translate-x-1/2 pointer-events-none z-[6] rounded-md border-x-[1.5px] transition-colors ${
              unlockedGlow
                ? 'border-gold-200 shadow-[inset_0_0_18px_rgba(255,206,98,0.35)]'
                : 'border-gold-400/50 shadow-[inset_0_0_12px_rgba(242,196,104,0.12)]'
            }`}
          >
            <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[6px] border-r-[6px] border-t-[9px] border-l-transparent border-r-transparent border-t-[#c93834]" />
            <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[6px] border-r-[6px] border-b-[9px] border-l-transparent border-r-transparent border-b-[#c93834]" />
          </div>

          {Array.from({ length: HEARTH_WHEEL_COUNT }).map((_, i) => (
            <WoodenWheelDrum
              key={i}
              index={i}
              rankLabel={HEARTH_RANK_LABELS[i]}
              value={digits[i]}
              locked={unlockedGlow}
              unlockedGlow={unlockedGlow}
              onDigitChange={handleDigitChange}
              onTickSound={handleTickSound}
              onSubmitShortcut={handleUnlock}
            />
          ))}
        </div>
      </div>

      {/* Recent Operation Log */}
      <div className="rounded-xl pv-well px-3.5 py-2 text-[11px] font-mono text-[#a5c1b5] min-h-[44px] flex flex-col justify-center">
        {log.length === 0 ? (
          <span>撥碼紀錄：目前組合 {currentCode}（尚未推動卡榫）</span>
        ) : (
          log.slice(-2).map((entry, idx) => (
            <div key={idx} className="truncate">
              • {entry}
            </div>
          ))
        )}
      </div>

      {/* Status + Guarded Brass Clasp Button (matches FrostPumpPuzzle template) */}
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
          disabled={ctx.cooldownRemainingMs > 0 || unlockedGlow}
          onClick={handleUnlock}
          className={`relative w-full h-14 rounded-2xl overflow-hidden font-extrabold text-base tracking-wide ${
            ctx.cooldownRemainingMs > 0 ? 'pv-well text-[#89a99b]' : 'pv-btn-brass'
          }`}
        >
          <span
            style={{ width: `${(ctx.cooldownRemainingMs / HEARTH_COOLDOWN_MS) * 100}%` }}
            className="absolute inset-y-0 left-0 bg-rose-500/40 pointer-events-none"
          />
          <span className="relative z-10">
            {ctx.cooldownRemainingMs > 0
              ? `暗鎖卡死冷卻中 ${(ctx.cooldownRemainingMs / 1000).toFixed(1)}s`
              : unlockedGlow
                ? '🔓 暗格已彈開…'
                : `🔓 推動卡榫・開啟暗格（${currentCode}）`}
          </span>
        </button>
      </div>
    </div>
  );
};
