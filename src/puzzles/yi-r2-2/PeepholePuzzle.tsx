import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PuzzleRenderContext } from '../../components/PuzzleShell';
import { audioFX } from '../../lib/audio';
import {
  HOLD_DURATION_MS,
  HOLD_MOVE_TOLERANCE_PX,
  HOLD_SHOW_DELAY_MS,
  JUMPSCARE_COOLDOWN_MS,
  PEEPHOLE_IMG_H,
  PEEPHOLE_IMG_W,
  clampCamera,
  computeFocusTargetCamera,
  computeInitialCamera,
  computeMaxScale,
  computeMinCoverScale,
  isPeepholeTargetHit,
  viewportPointToNormalized,
  type CameraTransform,
} from './logic';

export interface PeepholeSavedState {
  attempts: number;
  log: string[];
}

const RING_CIRCUMFERENCE = 2 * Math.PI * 34;

interface HoldVisualState {
  active: boolean;
  x: number;
  y: number;
  progress: number;
  remainSec: string;
}

class PeepholeAudioEngine {
  private ctx: AudioContext | null = null;
  private holdOsc: OscillatorNode | null = null;
  private holdGain: GainNode | null = null;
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

  startHoldHum(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.stopHoldHum();
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + HOLD_DURATION_MS / 1000);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.15);
      gain.gain.linearRampToValueAtTime(0.14, now + HOLD_DURATION_MS / 1000);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      this.holdOsc = osc;
      this.holdGain = gain;
    } catch {
      // ignore audio context errors
    }
  }

  stopHoldHum(): void {
    if (!this.holdOsc) return;
    try {
      const now = this.ctx ? this.ctx.currentTime : 0;
      if (this.holdGain && this.ctx) {
        this.holdGain.gain.cancelScheduledValues(now);
        this.holdGain.gain.linearRampToValueAtTime(0.0001, now + 0.05);
      }
      this.holdOsc.stop(now + 0.06);
    } catch {
      // ignore
    }
    this.holdOsc = null;
    this.holdGain = null;
  }

  playJumpscare(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [277.18, 311.13, 622.25, 880.0].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sawtooth' : 'square';
        osc.frequency.setValueAtTime(freq * 1.18, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.78);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.14, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.95);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.98);
      });

      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(115, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.55);
      subGain.gain.setValueAtTime(0.001, now);
      subGain.gain.linearRampToValueAtTime(0.42, now + 0.01);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      sub.connect(subGain);
      subGain.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.7);

      const len = Math.floor(ctx.sampleRate * 0.52);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1450;
      bp.Q.value = 0.8;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.32, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
    } catch {
      // ignore
    }
  }

  playVictoryChime(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    try {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      const now = ctx.currentTime;
      notes.forEach((freq, i) => {
        const t = now + i * 0.09;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.16, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.85);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.9);
      });
    } catch {
      // ignore
    }
  }
}

export const PeepholePuzzle: React.FC<{ ctx: PuzzleRenderContext<PeepholeSavedState> }> = ({ ctx }) => {
  const baseUrl = import.meta.env.BASE_URL || '/';
  const roomImgSrc = `${baseUrl}puzzles/yi-r2-2/room.jpeg`;
  const jumpscareImgSrc = `${baseUrl}puzzles/yi-r2-2/jumpscare.jpg`;

  const [attempts, setAttempts] = useState<number>(() => ctx.session.puzzleState?.attempts ?? 0);
  const [log, setLog] = useState<string[]>(() => ctx.session.puzzleState?.log ?? []);
  const [banner, setBanner] = useState('單指拖拽四處窺視、雙指縮放；對準最格格不入之物長按 1.5 秒鎖定答案');
  const [bannerType, setBannerType] = useState<'info' | 'warn' | 'err'>('info');
  const [showTutorial, setShowTutorial] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [targetLocked, setTargetLocked] = useState(false);
  const [imgMissing, setImgMissing] = useState(false);
  const [scareSlam, setScareSlam] = useState(false);
  const [zoomPercent, setZoomPercent] = useState(118);
  const [holdVisual, setHoldVisual] = useState<HoldVisualState>({
    active: false,
    x: 0,
    y: 0,
    progress: 0,
    remainSec: '1.5',
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<PeepholeAudioEngine | null>(null);
  if (!audioRef.current) {
    audioRef.current = new PeepholeAudioEngine();
  }

  const cameraRef = useRef<CameraTransform>({ scale: 1, tx: 0, ty: 0 });
  const minScaleRef = useRef(1);
  const maxScaleRef = useRef(4);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef({ startDist: 0, startScale: 1, anchorImgX: 0, anchorImgY: 0 });
  const holdRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startLocalX: number;
    startLocalY: number;
    startTime: number;
    rafId: number | null;
    shown: boolean;
  } | null>(null);
  const solveTimerRef = useRef<number | null>(null);

  const isDebug =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1';
  const isLocked = ctx.cooldownRemainingMs > 0;

  const applyCamera = useCallback((smooth = false) => {
    const stage = stageRef.current;
    const world = worldRef.current;
    if (!stage || !world) return;
    const rect = stage.getBoundingClientRect();
    const clamped = clampCamera(
      cameraRef.current.tx,
      cameraRef.current.ty,
      cameraRef.current.scale,
      rect.width,
      rect.height,
    );
    cameraRef.current.tx = clamped.tx;
    cameraRef.current.ty = clamped.ty;
    world.style.transition = smooth ? 'transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
    world.style.transform = `translate3d(${clamped.tx}px, ${clamped.ty}px, 0) scale(${cameraRef.current.scale})`;
    const relZoom = minScaleRef.current > 0 ? Math.round((cameraRef.current.scale / minScaleRef.current) * 100) : 100;
    setZoomPercent(relZoom);
  }, []);

  const initCamera = useCallback(
    (smooth = false) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const minS = computeMinCoverScale(rect.width, rect.height);
      minScaleRef.current = minS;
      maxScaleRef.current = computeMaxScale(minS);
      cameraRef.current = computeInitialCamera(rect.width, rect.height);
      applyCamera(smooth);
    },
    [applyCamera],
  );

  const cancelHold = useCallback(() => {
    if (holdRef.current?.rafId != null) {
      cancelAnimationFrame(holdRef.current.rafId);
    }
    holdRef.current = null;
    audioRef.current?.stopHoldHum();
    setHoldVisual((prev) => (prev.active ? { ...prev, active: false, progress: 0 } : prev));
  }, []);

  useEffect(() => {
    initCamera(false);
    const onResize = () => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const prevMin = minScaleRef.current;
      const nextMin = computeMinCoverScale(rect.width, rect.height);
      minScaleRef.current = nextMin;
      maxScaleRef.current = computeMaxScale(nextMin);
      cameraRef.current.scale =
        cameraRef.current.scale < nextMin
          ? nextMin
          : Math.min(maxScaleRef.current, cameraRef.current.scale * (nextMin / prevMin));
      applyCamera(false);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      cancelHold();
      if (solveTimerRef.current != null) window.clearTimeout(solveTimerRef.current);
    };
  }, [initCamera, applyCamera, cancelHold]);

  useEffect(() => {
    if (ctx.resetSignal > 0) {
      cancelHold();
      if (solveTimerRef.current != null) {
        window.clearTimeout(solveTimerRef.current);
        solveTimerRef.current = null;
      }
      setTargetLocked(false);
      initCamera(true);
      setBanner('已重置望遠鏡視角（倒數計時與冷卻不會重置）');
      setBannerType('info');
    }
  }, [ctx.resetSignal, cancelHold, initCamera]);

  useEffect(() => {
    if (isLocked) {
      cancelHold();
      pointersRef.current.clear();
    } else if (scareSlam) {
      setScareSlam(false);
      setBanner('老翁暫時轉過身去……可重新拖拽並長按作答');
      setBannerType('warn');
    }
  }, [isLocked, scareSlam, cancelHold]);

  const zoomAt = useCallback(
    (factor: number, localFocalX: number, localFocalY: number, smooth = false) => {
      const prevScale = cameraRef.current.scale;
      const nextScale = Math.max(minScaleRef.current, Math.min(maxScaleRef.current, prevScale * factor));
      if (Math.abs(nextScale - prevScale) < 0.0005) return;
      const imgX = (localFocalX - cameraRef.current.tx) / prevScale;
      const imgY = (localFocalY - cameraRef.current.ty) / prevScale;
      cameraRef.current.scale = nextScale;
      cameraRef.current.tx = localFocalX - imgX * nextScale;
      cameraRef.current.ty = localFocalY - imgY * nextScale;
      applyCamera(smooth);
    },
    [applyCamera],
  );

  const evaluateAnswerAtLocalPoint = useCallback(
    (localX: number, localY: number) => {
      if (isLocked || targetLocked) return;
      const { x: nx, y: ny } = viewportPointToNormalized(localX, localY, cameraRef.current);
      const nextAttempts = attempts + 1;

      if (isPeepholeTargetHit(nx, ny)) {
        const nextLog = [...log.slice(-4), `第 ${nextAttempts} 次指認：鎖定目標「乾淨馴鹿玩偶」✓`];
        setAttempts(nextAttempts);
        setLog(nextLog);
        setTargetLocked(true);
        ctx.updatePuzzleState({ attempts: nextAttempts, log: nextLog });
        audioRef.current?.playVictoryChime();
        navigator.vibrate?.([45, 40, 80]);

        const stage = stageRef.current;
        if (stage) {
          const rect = stage.getBoundingClientRect();
          cameraRef.current = computeFocusTargetCamera(rect.width, rect.height, cameraRef.current.scale);
          applyCamera(true);
        }
        setBanner('真相浮現！鎖定角落那隻完好無缺的馴鹿玩偶……');
        setBannerType('info');

        solveTimerRef.current = window.setTimeout(() => {
          ctx.markSolved(`鎖定馴鹿玩偶（共 ${nextAttempts} 次指認）`);
        }, 720);
      } else {
        const nextLog = [
          ...log.slice(-4),
          `第 ${nextAttempts} 次指認 (${Math.round(nx * 100)}%, ${Math.round(ny * 100)}%)：驚動老翁！`,
        ];
        setAttempts(nextAttempts);
        setLog(nextLog);
        ctx.updatePuzzleState({ attempts: nextAttempts, log: nextLog });
        setScareSlam(true);
        audioFX.playError(true);
        audioRef.current?.playJumpscare();
        ctx.addTrauma(0.95);
        navigator.vibrate?.([120, 40, 260, 40, 180]);
        ctx.triggerCooldown(JUMPSCARE_COOLDOWN_MS);
        setBanner('指認錯誤！驚動房內血腥老翁，畫面封鎖冷卻 10 秒！');
        setBannerType('err');
      }
    },
    [attempts, log, isLocked, targetLocked, ctx, applyCamera],
  );

  const startHold = useCallback(
    (pointerId: number, clientX: number, clientY: number, localX: number, localY: number) => {
      cancelHold();
      holdRef.current = {
        pointerId,
        startClientX: clientX,
        startClientY: clientY,
        startLocalX: localX,
        startLocalY: localY,
        startTime: performance.now(),
        rafId: null,
        shown: false,
      };

      const tick = (now: number) => {
        const st = holdRef.current;
        if (!st || ctx.cooldownRemainingMs > 0) {
          cancelHold();
          return;
        }
        const elapsed = now - st.startTime;
        if (!st.shown && elapsed >= HOLD_SHOW_DELAY_MS) {
          st.shown = true;
          audioRef.current?.startHoldHum();
        }
        if (st.shown) {
          const pct = Math.min(1, elapsed / HOLD_DURATION_MS);
          const remain = Math.max(0, (HOLD_DURATION_MS - elapsed) / 1000).toFixed(1);
          setHoldVisual({
            active: true,
            x: st.startClientX,
            y: st.startClientY,
            progress: pct,
            remainSec: remain,
          });
        }
        if (elapsed >= HOLD_DURATION_MS) {
          const finalLocalX = st.startLocalX;
          const finalLocalY = st.startLocalY;
          cancelHold();
          evaluateAnswerAtLocalPoint(finalLocalX, finalLocalY);
          return;
        }
        st.rafId = requestAnimationFrame(tick);
      };

      holdRef.current.rafId = requestAnimationFrame(tick);
    },
    [cancelHold, ctx.cooldownRemainingMs, evaluateAnswerAtLocalPoint],
  );

  const getPinchInfo = () => {
    const pts = Array.from(pointersRef.current.values());
    const dx = pts[1].x - pts[0].x;
    const dy = pts[1].y - pts[0].y;
    return {
      dist: Math.hypot(dx, dy),
      midX: (pts[0].x + pts[1].x) * 0.5,
      midY: (pts[0].y + pts[1].y) * 0.5,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLocked || targetLocked) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const stage = stageRef.current;
    if (!stage) return;

    e.preventDefault();
    audioRef.current?.ensure();
    stage.setPointerCapture(e.pointerId);

    const rect = stage.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    pointersRef.current.set(e.pointerId, { x: localX, y: localY });

    if (pointersRef.current.size === 1) {
      startHold(e.pointerId, e.clientX, e.clientY, localX, localY);
    } else if (pointersRef.current.size === 2) {
      cancelHold();
      const info = getPinchInfo();
      pinchRef.current = {
        startDist: Math.max(10, info.dist),
        startScale: cameraRef.current.scale,
        anchorImgX: (info.midX - cameraRef.current.tx) / cameraRef.current.scale,
        anchorImgY: (info.midY - cameraRef.current.ty) / cameraRef.current.scale,
      };
    } else {
      cancelHold();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLocked || !pointersRef.current.has(e.pointerId)) return;
    const stage = stageRef.current;
    if (!stage) return;
    e.preventDefault();

    const rect = stage.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const prev = pointersRef.current.get(e.pointerId)!;
    const dx = localX - prev.x;
    const dy = localY - prev.y;
    pointersRef.current.set(e.pointerId, { x: localX, y: localY });

    if (pointersRef.current.size === 1) {
      if (holdRef.current && holdRef.current.pointerId === e.pointerId) {
        const moved = Math.hypot(
          e.clientX - holdRef.current.startClientX,
          e.clientY - holdRef.current.startClientY,
        );
        if (moved > HOLD_MOVE_TOLERANCE_PX) {
          cancelHold();
        } else {
          return;
        }
      }
      cameraRef.current.tx += dx;
      cameraRef.current.ty += dy;
      applyCamera(false);
    } else if (pointersRef.current.size === 2) {
      const info = getPinchInfo();
      const nextScale = Math.max(
        minScaleRef.current,
        Math.min(maxScaleRef.current, pinchRef.current.startScale * (info.dist / pinchRef.current.startDist)),
      );
      cameraRef.current.scale = nextScale;
      cameraRef.current.tx = info.midX - pinchRef.current.anchorImgX * nextScale;
      cameraRef.current.ty = info.midY - pinchRef.current.anchorImgY * nextScale;
      applyCamera(false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (holdRef.current && holdRef.current.pointerId === e.pointerId) {
      cancelHold();
    }
    if (pointersRef.current.size === 1) {
      cancelHold();
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isLocked) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top, false);
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (audioRef.current) {
      audioRef.current.enabled = next;
      if (!next) audioRef.current.stopHoldHum();
    }
    setBanner(next ? '已開啟望遠鏡音效' : '已靜音');
    setBannerType('info');
  };

  const handleZoomButton = (factor: number) => {
    if (isLocked) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    zoomAt(factor, rect.width * 0.5, rect.height * 0.5, true);
  };

  return (
    <div className="flex-1 flex flex-col justify-between px-3.5 py-2.5 gap-2.5 min-h-0">
      {/* Collapsible Reference Bar (aligns with FrostPumpPuzzle template) */}
      <details className="rounded-xl pv-gold-card text-xs">
        <summary className="px-3.5 py-2.5 cursor-pointer font-extrabold text-gold-200 flex items-center justify-between">
          <span>🔭 查看《閣樓望遠鏡》偷窺指引</span>
          <span className="font-mono text-[#9db8ad] font-semibold">長按 1.5s 作答</span>
        </summary>
        <div className="px-3.5 pb-2.5 pt-1.5 border-t border-gold-500/20 space-y-1 text-[#d4e7de]">
          <div>• 單指滑動畫面四處窺視寢室，雙指捏合或按 <strong className="text-gold-200">＋／−</strong> 縮放細節。</div>
          <div>• 找出房內<strong className="text-gold-200">最格格不入之物</strong>，對準目標<strong className="text-gold-200">長按 1.5 秒</strong>蓄滿金環鎖定答案。</div>
          <div className="text-rose-300 font-semibold">⚠ 切勿盲目試探：指認錯誤將驚動血腥老翁，觸發 10 秒封鎖冷卻！</div>
        </div>
      </details>

      {/* Main Spyglass Interactive Viewport */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={handleWheel}
        className="relative flex-1 min-h-[320px] rounded-2xl overflow-hidden border-2 border-gold-500/35 bg-[#050406] shadow-[inset_0_4px_20px_rgba(0,0,0,0.85)] touch-none select-none cursor-grab active:cursor-grabbing"
      >
        <div
          ref={worldRef}
          className="absolute left-0 top-0 origin-top-left will-change-transform"
        >
          <img
            src={roomImgSrc}
            alt="血腥老翁的寢室"
            draggable={false}
            onError={() => setImgMissing(true)}
            style={{ width: `${PEEPHOLE_IMG_W}px`, height: `${PEEPHOLE_IMG_H}px` }}
            className="block pointer-events-none select-none max-w-none"
          />

          {/* Golden Halo upon correct lock */}
          <div
            style={{
              left: '76.1%',
              top: '79.2%',
              width: '7.4%',
              height: '11.4%',
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[#ffe08a] pointer-events-none transition-all duration-500 ${
              targetLocked
                ? 'opacity-100 scale-100 shadow-[0_0_32px_rgba(255,212,112,0.95),inset_0_0_24px_rgba(255,224,148,0.55)] animate-pulse'
                : 'opacity-0 scale-75'
            }`}
          />

          {/* Optional GM Debug Hitbox (?debug=1) */}
          {isDebug && (
            <div
              style={{
                left: '76.1%',
                top: '79.2%',
                width: '7.2%',
                height: '11.2%',
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-emerald-400 bg-emerald-400/20 pointer-events-none"
            />
          )}
        </div>

        {/* Missing image notice for local dev before assets are copied */}
        {imgMissing && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center bg-black/80 text-xs text-amber-200 gap-2 pointer-events-none">
            <span className="text-2xl">🖼️</span>
            <p className="font-bold">找不到房間場景圖片</p>
            <p className="font-mono text-[11px] text-amber-300/80">
              請將 room.jpeg 與 jumpscare.jpg 放置於 public/puzzles/yi-r2-2/
            </p>
          </div>
        )}

        {/* Spyglass Vignette */}
        <div
          className="absolute inset-0 pointer-events-none z-10"
          style={{
            background:
              'radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 46%, rgba(4,3,6,0.45) 78%, rgba(2,1,3,0.86) 100%)',
          }}
        />

        {/* Compact Floating Viewport Controls */}
        <div
          className="absolute top-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between pointer-events-none"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="px-2.5 py-1 rounded-full bg-black/65 border border-gold-400/35 text-[11px] font-mono text-gold-200 backdrop-blur-sm">
            🔭 {zoomPercent}%
          </span>
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={() => handleZoomButton(1 / 1.3)}
              aria-label="縮小"
              className="w-8 h-8 rounded-full bg-black/70 border border-gold-400/40 text-gold-200 text-sm font-bold flex items-center justify-center active:scale-90 transition-transform"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => handleZoomButton(1.3)}
              aria-label="放大"
              className="w-8 h-8 rounded-full bg-black/70 border border-gold-400/40 text-gold-200 text-sm font-bold flex items-center justify-center active:scale-90 transition-transform"
            >
              +
            </button>
            <button
              type="button"
              onClick={toggleSound}
              aria-label="切換音效"
              className="w-8 h-8 rounded-full bg-black/70 border border-gold-400/40 text-gold-200 text-xs flex items-center justify-center active:scale-90 transition-transform"
            >
              {soundEnabled ? '🔊' : '🔇'}
            </button>
            <button
              type="button"
              onClick={() => setShowTutorial(true)}
              aria-label="操作說明"
              className="w-8 h-8 rounded-full bg-black/70 border border-gold-400/40 text-gold-200 text-xs font-bold flex items-center justify-center active:scale-90 transition-transform"
            >
              ?
            </button>
          </div>
        </div>

        {/* First-open Translucent Gold Tutorial Overlay */}
        {showTutorial && !isLocked && (
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              audioRef.current?.ensure();
              setShowTutorial(false);
            }}
            className="absolute inset-0 z-30 flex flex-col items-center justify-center p-4 text-center bg-black/75 backdrop-blur-[3px] cursor-pointer"
          >
            <div className="max-w-[320px] space-y-3">
              <div className="text-[11px] tracking-[0.22em] text-gold-300/80 font-serif">
                憶念迴響・閣樓望遠鏡
              </div>
              <div className="text-xl font-black tracking-[0.14em] text-gold-200 font-serif">
                偷 窺 魔 窟
              </div>
              <p className="text-xs leading-relaxed text-[#e6d7b9]">
                透過望遠鏡窺探血腥老翁的寢室，找出房內<strong className="text-gold-200">最格格不入之物</strong>。
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl p-2.5 bg-gold-500/10 border border-gold-400/30">
                  <div className="font-bold text-gold-200 mb-0.5">👆 拖拽觀察</div>
                  <div className="text-[11px] text-[#d4e7de]">單指滑動四處窺視<br />雙指縮放細節</div>
                </div>
                <div className="rounded-xl p-2.5 bg-gold-500/10 border border-gold-400/30">
                  <div className="font-bold text-gold-200 mb-0.5">🎯 長按作答</div>
                  <div className="text-[11px] text-[#d4e7de]">對準目標長按 1.5 秒<br />蓄滿金環鎖定</div>
                </div>
              </div>
              <div className="text-[11px] text-rose-200 bg-rose-950/60 border border-rose-500/35 rounded-lg px-2.5 py-1.5">
                ⚠ 指認錯誤將驚動屋主，觸發 10 秒封鎖冷卻
              </div>
              <div className="text-xs font-bold tracking-[0.14em] text-gold-200 animate-pulse pt-1">
                — 點擊畫面任意一處開始偷窺 —
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Recent Observation Log */}
      <div className="rounded-xl pv-well px-3.5 py-2 text-[11px] font-mono text-[#a5c1b5] min-h-[44px] flex flex-col justify-center">
        {log.length === 0 ? (
          <span>窺視紀錄：尚未指認任何物件（對準目標長按 1.5 秒鎖定）</span>
        ) : (
          log.slice(-2).map((entry, idx) => (
            <div key={idx} className="truncate">
              • {entry}
            </div>
          ))
        )}
      </div>

      {/* Status Banner */}
      <div
        className={`min-h-[18px] text-center text-xs font-semibold pb-1 ${
          bannerType === 'err' ? 'text-rose-300' : bannerType === 'warn' ? 'text-amber-300' : 'text-[#b4cec2]'
        }`}
      >
        {banner}
      </div>

      {/* 1.5s Hold-to-Lock Golden SVG Reticle */}
      {holdVisual.active && (
        <div
          style={{ left: `${holdVisual.x}px`, top: `${holdVisual.y}px` }}
          className="fixed z-50 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        >
          <div className="relative w-24 h-24 flex items-center justify-center">
            <div className="absolute bottom-[104px] left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/85 border border-gold-300/60 text-gold-200 text-xs font-bold whitespace-nowrap shadow-lg">
              鎖定作答… {holdVisual.remainSec}s
            </div>
            <svg width="96" height="96" viewBox="0 0 96 96">
              <circle
                cx="48"
                cy="48"
                r="42"
                fill="none"
                stroke="rgba(235, 196, 112, 0.45)"
                strokeWidth="1.5"
                strokeDasharray="5 6"
              />
              <circle
                cx="48"
                cy="48"
                r="34"
                fill="rgba(10, 8, 12, 0.28)"
                stroke="rgba(235, 196, 112, 0.25)"
                strokeWidth="4"
              />
              <circle
                cx="48"
                cy="48"
                r="34"
                fill="none"
                stroke="rgba(250, 218, 136, 0.96)"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={RING_CIRCUMFERENCE * (1 - holdVisual.progress)}
                transform="rotate(-90 48 48)"
              />
              <circle cx="48" cy="48" r="3.2" fill="rgba(255, 232, 165, 0.95)" />
            </svg>
          </div>
        </div>
      )}

      {/* 10s Blood-Old-Man Jump Scare Cooldown Lockout Overlay */}
      {isLocked && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="已被血腥老翁發現"
          className="fixed inset-0 z-[100] bg-[#090002] flex items-center justify-center overflow-hidden touch-none select-none"
        >
          <img
            src={jumpscareImgSrc}
            alt="血腥老翁邪笑"
            draggable={false}
            className={`absolute -inset-[6%] w-[112%] h-[112%] object-cover object-[50%_44%] contrast-125 saturate-125 transition-transform duration-500 ${
              scareSlam ? 'scale-110' : 'scale-105'
            }`}
          />
          <div
            className="absolute inset-0 pointer-events-none animate-pulse"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, rgba(190,12,22,0.12) 18%, rgba(110,4,12,0.75) 72%, rgba(18,0,2,0.96) 100%)',
            }}
          />
          <div className="relative z-10 mt-auto mb-10 w-[calc(100%-36px)] max-w-[360px] p-4 rounded-2xl bg-[#0e0204]/85 border border-rose-500/65 shadow-[0_0_40px_rgba(180,10,18,0.55)] text-center backdrop-blur-sm">
            <h2 className="text-xl font-black tracking-[0.14em] text-rose-200 font-serif mb-1">
              「你在偷看什麼……？」
            </h2>
            <p className="text-xs text-rose-200/80 mb-3">
              你指認錯誤，驚動了房內的血腥老翁！畫面暫時封鎖。
            </p>
            <div className="w-full h-2 rounded-full bg-rose-950/90 overflow-hidden mb-2 border border-rose-500/35">
              <div
                style={{ width: `${Math.min(100, (ctx.cooldownRemainingMs / JUMPSCARE_COOLDOWN_MS) * 100)}%` }}
                className="h-full bg-gradient-to-r from-rose-800 via-rose-500 to-rose-300 transition-[width] duration-100"
              />
            </div>
            <div className="font-mono text-sm font-bold text-rose-400 tracking-wide">
              封鎖冷卻中 · {(ctx.cooldownRemainingMs / 1000).toFixed(1)} 秒後解封
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
