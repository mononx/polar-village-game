/**
 * Pure logic for 逃 R1.2《結霜油泵》盲測控制台 (Blind Fuel Console).
 * Uses integer quarter-liters (1 unit = 0.25 L) to guarantee ZERO floating-point drift!
 *
 * Official Drive spec:
 * - Empty tank tare weight: 4.0 kg
 * - Fuel density: 2 L = 3 kg (1.5 kg/L)
 * - Tank range: 0–16 L (4.0–28.0 kg)
 * - Fill valve (灌注): +4 L (+6.0 kg), clamped at 16 L
 * - Drain valve (抽回): -2 L (-3.0 kg), clamped at 0 L
 * - Split valve (分流): fuel ÷ 2 (only halves fuel, NEVER halves 4.0 kg tare!)
 * - Target: 11 L (empty sled 4 + 2 crates 4 + heater 3) => 20.5 kg total
 * - Optimal 6-step path: 灌 -> 灌 -> 抽 -> 分 -> 灌 -> 灌 (4 -> 8 -> 6 -> 3 -> 7 -> 11 L)
 */

export const MAX_FUEL_QUARTER_L = 16 * 4; // 64 quarter-liters = 16.00 L
export const TARGET_FUEL_QUARTER_L = 11 * 4; // 44 quarter-liters = 11.00 L
export const TARE_KG = 4.0;
export const IGNITION_COOLDOWN_MS = 5000;

export type PumpAction = 'fill' | 'drain' | 'split' | 'empty';

export interface PumpStepResult {
  fuelQuarterL: number;
  overflowed: boolean;
  underflowed: boolean;
  actionLabel: string;
}

export function applyPumpAction(currentQuarterL: number, action: PumpAction): PumpStepResult {
  if (action === 'empty') {
    return { fuelQuarterL: 0, overflowed: false, underflowed: false, actionLabel: '排空油箱' };
  }
  if (action === 'fill') {
    const next = currentQuarterL + 16; // +4 L
    if (next > MAX_FUEL_QUARTER_L) {
      return { fuelQuarterL: MAX_FUEL_QUARTER_L, overflowed: true, underflowed: false, actionLabel: '灌注閥 (+4L・已滿溢截斷)' };
    }
    return { fuelQuarterL: next, overflowed: false, underflowed: false, actionLabel: '灌注閥 (+4L)' };
  }
  if (action === 'drain') {
    const next = currentQuarterL - 8; // -2 L
    if (next < 0) {
      return { fuelQuarterL: 0, overflowed: false, underflowed: true, actionLabel: '抽回閥 (-2L・已見底)' };
    }
    return { fuelQuarterL: next, overflowed: false, underflowed: false, actionLabel: '抽回閥 (-2L)' };
  }
  // split: fuel / 2 (integer quarter-liter division; e.g., 6L=24 -> 3L=12; 3L=12 -> 1.5L=6; 1.5L=6 -> 0.75L=3)
  const halved = Math.floor(currentQuarterL / 2);
  return { fuelQuarterL: halved, overflowed: false, underflowed: false, actionLabel: '分流閥 (燃料 ÷ 2)' };
}

/** Exact total scale weight in kg = 4.0 + (fuelQuarterL / 4) * 1.5 */
export function computeScaleWeightKg(fuelQuarterL: number): number {
  // Multiply in exact integer thousandths (grams): 4000 + fuelQuarterL * 375
  const grams = 4000 + fuelQuarterL * 375;
  return grams / 1000;
}

export function formatWeightKg(fuelQuarterL: number): string {
  const grams = 4000 + fuelQuarterL * 375;
  if (grams % 100 === 0) return (grams / 1000).toFixed(1);
  if (grams % 10 === 0) return (grams / 1000).toFixed(2);
  return (grams / 1000).toFixed(3);
}

export function isTargetFuel(fuelQuarterL: number): boolean {
  return fuelQuarterL === TARGET_FUEL_QUARTER_L;
}

/** BFS shortest-path solver proving the official 6-step solution */
export function solveFrostPumpBFS(): PumpAction[] {
  const actions: PumpAction[] = ['fill', 'drain', 'split'];
  const visited = new Set<number>([0]);
  const queue: { qL: number; path: PumpAction[] }[] = [{ qL: 0, path: [] }];
  let head = 0;

  while (head < queue.length) {
    const { qL, path } = queue[head++];
    if (isTargetFuel(qL)) return path;
    for (const act of actions) {
      const next = applyPumpAction(qL, act).fuelQuarterL;
      if (!visited.has(next)) {
        visited.add(next);
        queue.push({ qL: next, path: [...path, act] });
      }
    }
  }
  return [];
}
