import { mulberry32 } from '../../lib/prng';

/**
 * Pure logic for 願 R3.3《願力彩繪窗》 (Inspired by Sagrada Stained-Glass Dice Boardgame).
 * 4×4 stained glass window with 4 colors (Red, Blue, Gold, Emerald) and values 1–6.
 *
 * Rules:
 * - Orthogonal neighbors (up/down/left/right) CANNOT share the same color OR same die value!
 * - Each row & column must match its exact target pip sum.
 * - Some cells have pre-locked color/value frame constraints.
 * - Players place the exact 10 tray dice into the 10 open slots (6 anchor dice pre-fixed).
 *
 * Deterministic 4-digit seeded generator guarantees 100% valid solvable layout every session!
 */

export type DieColor = 'red' | 'blue' | 'gold' | 'emerald';

export interface SagradaDie {
  id: string;
  color: DieColor;
  value: number; // 1..6
}

export interface SagradaCellConstraint {
  lockedDie: SagradaDie | null;
  requiredColor?: DieColor;
}

export interface SagradaPuzzle {
  seedNum: number;
  boardId: string;
  solution: SagradaDie[][]; // 4x4
  constraints: SagradaCellConstraint[][]; // 4x4 (6 locked anchors + 4 color-hinted open slots + 6 open slots)
  trayDice: SagradaDie[]; // exact 10 dice to place
  rowSums: number[];
  colSums: number[];
}

export const SAGRADA_COLORS: DieColor[] = ['red', 'blue', 'gold', 'emerald'];
const N = 4;

export function generateSagradaPuzzle(seedNum: number): SagradaPuzzle {
  const cleanSeed = Math.max(1000, Math.min(9999, Math.floor(seedNum) || 1001));
  const rng = mulberry32(cleanSeed * 2654435761);

  const shuffle = <T,>(arr: T[]): T[] => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  // Backtrack a valid 4x4 Sagrada solution (no orthogonal same color or same value)
  const grid: (SagradaDie | null)[][] = Array.from({ length: N }, () => Array(N).fill(null));
  const fill = (idx: number): boolean => {
    if (idx === 16) return true;
    const r = (idx / 4) | 0;
    const c = idx % 4;
    const top = r > 0 ? grid[r - 1][c] : null;
    const left = c > 0 ? grid[r][c - 1] : null;

    const colors = shuffle(SAGRADA_COLORS).filter((col) => col !== top?.color && col !== left?.color);
    const vals = shuffle([1, 2, 3, 4, 5, 6]).filter((v) => v !== top?.value && v !== left?.value);

    for (const color of colors) {
      for (const value of vals) {
        grid[r][c] = { id: `d_${r}_${c}`, color, value };
        if (fill(idx + 1)) return true;
      }
    }
    grid[r][c] = null;
    return false;
  };
  fill(0);

  const solution = grid as SagradaDie[][];
  const rowSums = Array.from({ length: N }, (_, r) => solution[r].reduce((a, d) => a + d.value, 0));
  const colSums = Array.from({ length: N }, (_, c) => [0, 1, 2, 3].reduce((a, r) => a + solution[r][c].value, 0));

  // Pick 6 well-distributed locked anchor cells + 4 color-constrained open cells
  const allCoords = shuffle(Array.from({ length: 16 }, (_, i) => i));
  const lockedSet = new Set(allCoords.slice(0, 6));
  const colorHintSet = new Set(allCoords.slice(6, 10));

  const constraints: SagradaCellConstraint[][] = Array.from({ length: N }, (_, r) =>
    Array.from({ length: N }, (_, c) => {
      const idx = r * 4 + c;
      if (lockedSet.has(idx)) {
        return { lockedDie: { ...solution[r][c] } };
      }
      if (colorHintSet.has(idx)) {
        return { lockedDie: null, requiredColor: solution[r][c].color };
      }
      return { lockedDie: null };
    }),
  );

  const trayDice = shuffle(
    allCoords.slice(6).map((idx) => {
      const r = (idx / 4) | 0;
      const c = idx % 4;
      return { ...solution[r][c] };
    }),
  );

  return { seedNum: cleanSeed, boardId: `#${cleanSeed}`, solution, constraints, trayDice, rowSums, colSums };
}

export interface SagradaEvaluation {
  filledCount: number;
  conflicts: boolean[][];
  rowMatch: boolean[];
  colMatch: boolean[];
  rowCurrent: number[];
  colCurrent: number[];
  solved: boolean;
}

export function evaluateSagradaBoard(
  puzzle: SagradaPuzzle,
  placed: (SagradaDie | null)[][],
): SagradaEvaluation {
  const conflicts = Array.from({ length: N }, () => Array(N).fill(false));
  const rowCurrent = [0, 0, 0, 0];
  const colCurrent = [0, 0, 0, 0];
  let filledCount = 0;
  let hasConflict = false;

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const d = placed[r][c];
      if (!d) continue;
      filledCount++;
      rowCurrent[r] += d.value;
      colCurrent[c] += d.value;

      const reqCol = puzzle.constraints[r][c].requiredColor;
      if (reqCol && d.color !== reqCol) {
        conflicts[r][c] = true;
        hasConflict = true;
      }

      const neighbors: [number, number][] = [
        [r - 1, c],
        [r + 1, c],
        [r, c - 1],
        [r, c + 1],
      ];
      for (const [nr, nc] of neighbors) {
        if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
        const nd = placed[nr][nc];
        if (nd && (nd.color === d.color || nd.value === d.value)) {
          conflicts[r][c] = true;
          hasConflict = true;
        }
      }
    }
  }

  const rowMatch = rowCurrent.map((v, r) => v === puzzle.rowSums[r]);
  const colMatch = colCurrent.map((v, c) => v === puzzle.colSums[c]);
  const allSumsMatch = rowMatch.every(Boolean) && colMatch.every(Boolean);

  return {
    filledCount,
    conflicts,
    rowMatch,
    colMatch,
    rowCurrent,
    colCurrent,
    solved: filledCount === 16 && !hasConflict && allSumsMatch,
  };
}
