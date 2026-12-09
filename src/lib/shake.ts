import { useCallback, useEffect, useRef } from 'react';

/**
 * Trauma-based decaying sine screen shake (from game-feel skill).
 * Writes visual-only transform on a container ref; decays smoothly in real time.
 */
export function useTraumaShake() {
  const pivotRef = useRef<HTMLDivElement | null>(null);
  const traumaRef = useRef(0);
  const tRef = useRef(0);
  const rafRef = useRef(0);
  const lastMsRef = useRef(0);

  const stop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    lastMsRef.current = 0;
    traumaRef.current = 0;
    if (pivotRef.current) pivotRef.current.style.transform = '';
  }, []);

  const tick = useCallback((now: number) => {
    const dt = Math.min(0.05, (now - lastMsRef.current) / 1000);
    lastMsRef.current = now;
    traumaRef.current = Math.max(0, traumaRef.current - 2.3 * dt);
    if (traumaRef.current <= 0) {
      if (pivotRef.current) pivotRef.current.style.transform = '';
      rafRef.current = 0;
      lastMsRef.current = 0;
      return;
    }
    const s = traumaRef.current * traumaRef.current;
    tRef.current += dt * 42;
    const ox = 9 * s * Math.sin(tRef.current * 1.7);
    const oy = 6 * s * Math.sin(tRef.current * 2.3);
    const rot = 1.15 * s * Math.sin(tRef.current * 1.1);
    if (pivotRef.current) {
      pivotRef.current.style.transform = `translate3d(${ox.toFixed(2)}px, ${oy.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg)`;
    }
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const addTrauma = useCallback(
    (amount: number) => {
      if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        return;
      }
      traumaRef.current = Math.min(1, traumaRef.current + amount);
      if (!rafRef.current) {
        lastMsRef.current = performance.now();
        rafRef.current = requestAnimationFrame(tick);
      }
    },
    [tick],
  );

  useEffect(() => stop, [stop]);

  return { pivotRef, addTrauma };
}
