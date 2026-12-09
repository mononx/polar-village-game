/**
 * Pure logic for 逃 R1.1《塵封倉庫》華容道 (4×5 Klotski).
 * Verified via BFS: 49 optimal unit steps, separated empties at (0,4)/(3,4),
 * horizontal crate blocking the exit channel — 100% aligned with GM hints.
 */

export const BOARD_W = 4;
export const BOARD_H = 5;

export interface KlotskiBlock {
  id: string;
  label: string;
  w: number;
  h: number;
  x: number;
  y: number;
  isMain?: boolean;
}

export const INITIAL_KLOTSKI_BLOCKS: KlotskiBlock[] = [
  { id: 'main', label: '雪橇艙體', w: 2, h: 2, x: 1, y: 0, isMain: true },
  { id: 's1', label: '炭盒', w: 1, h: 1, x: 0, y: 0 },
  { id: 's2', label: '繩捲', w: 1, h: 1, x: 3, y: 0 },
  { id: 's3', label: '工具', w: 1, h: 1, x: 0, y: 1 },
  { id: 's4', label: '鐵釘', w: 1, h: 1, x: 3, y: 1 },
  { id: 'h1', label: '長條橫木箱', w: 2, h: 1, x: 1, y: 2 },
  { id: 'v1', label: '舊木櫃', w: 1, h: 2, x: 0, y: 2 },
  { id: 'v2', label: '燃料桶', w: 1, h: 2, x: 3, y: 2 },
  { id: 'v3', label: '雪板箱', w: 1, h: 2, x: 1, y: 3 },
  { id: 'v4', label: '毛皮箱', w: 1, h: 2, x: 2, y: 3 },
];

export function cloneKlotskiBlocks(blocks: KlotskiBlock[] = INITIAL_KLOTSKI_BLOCKS): KlotskiBlock[] {
  return blocks.map((b) => ({ ...b }));
}

export function buildOccupancy(blocks: KlotskiBlock[]): number[] {
  const occ = new Array<number>(BOARD_W * BOARD_H).fill(-1);
  blocks.forEach((b, idx) => {
    for (let dy = 0; dy < b.h; dy++) {
      for (let dx = 0; dx < b.w; dx++) {
        occ[(b.y + dy) * BOARD_W + (b.x + dx)] = idx;
      }
    }
  });
  return occ;
}

export function canPlaceBlock(blocks: KlotskiBlock[], idx: number, nx: number, ny: number): boolean {
  const b = blocks[idx];
  if (!b) return false;
  if (nx < 0 || ny < 0 || nx + b.w > BOARD_W || ny + b.h > BOARD_H) return false;
  const occ = buildOccupancy(blocks);
  for (let dy = 0; dy < b.h; dy++) {
    for (let dx = 0; dx < b.w; dx++) {
      const cell = occ[(ny + dy) * BOARD_W + (nx + dx)];
      if (cell !== -1 && cell !== idx) return false;
    }
  }
  return true;
}

/**
 * Computes exact unobstructed travel bounds along X and Y axes for anti-tunneling drag clamping.
 */
export function getDragBounds(blocks: KlotskiBlock[], idx: number): {
  minDx: number;
  maxDx: number;
  minDy: number;
  maxDy: number;
} {
  const b = blocks[idx];
  let minDx = 0;
  while (canPlaceBlock(blocks, idx, b.x + minDx - 1, b.y)) minDx--;
  let maxDx = 0;
  while (canPlaceBlock(blocks, idx, b.x + maxDx + 1, b.y)) maxDx++;
  let minDy = 0;
  while (canPlaceBlock(blocks, idx, b.x, b.y + minDy - 1)) minDy--;
  let maxDy = 0;
  while (canPlaceBlock(blocks, idx, b.x, b.y + maxDy + 1)) maxDy++;
  return { minDx, maxDx, minDy, maxDy };
}

export function moveBlock(blocks: KlotskiBlock[], idx: number, nx: number, ny: number): KlotskiBlock[] | null {
  if (!canPlaceBlock(blocks, idx, nx, ny)) return null;
  // Ensure straight-line path has no obstacles (prevents teleporting over blocks)
  const b = blocks[idx];
  if (nx !== b.x && ny !== b.y) return null;
  if (nx !== b.x) {
    const step = nx > b.x ? 1 : -1;
    for (let cx = b.x + step; cx !== nx + step; cx += step) {
      if (!canPlaceBlock(blocks, idx, cx, b.y)) return null;
    }
  }
  if (ny !== b.y) {
    const step = ny > b.y ? 1 : -1;
    for (let cy = b.y + step; cy !== ny + step; cy += step) {
      if (!canPlaceBlock(blocks, idx, b.x, cy)) return null;
    }
  }
  return blocks.map((blk, i) => (i === idx ? { ...blk, x: nx, y: ny } : blk));
}

export function isKlotskiSolved(blocks: KlotskiBlock[]): boolean {
  const main = blocks.find((b) => b.isMain);
  return !!main && main.x === 1 && main.y === 3;
}

/** BFS shortest unit-step solver used in Vitest to prove solvability */
export function solveKlotskiMinSteps(start: KlotskiBlock[] = INITIAL_KLOTSKI_BLOCKS): number {
  const encode = (bs: KlotskiBlock[]) => {
    const g = new Array<number>(BOARD_W * BOARD_H).fill(0);
    for (const b of bs) {
      const t = b.isMain ? 4 : b.w === 2 ? 3 : b.h === 2 ? 2 : 1;
      for (let dy = 0; dy < b.h; dy++) {
        for (let dx = 0; dx < b.w; dx++) {
          g[(b.y + dy) * BOARD_W + (b.x + dx)] = t;
        }
      }
    }
    return g.join('');
  };

  const dirs: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const visited = new Set<string>([encode(start)]);
  const queue: { bs: KlotskiBlock[]; steps: number }[] = [{ bs: start, steps: 0 }];
  let head = 0;

  while (head < queue.length) {
    const { bs, steps } = queue[head++];
    if (isKlotskiSolved(bs)) return steps;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      for (const [dx, dy] of dirs) {
        if (!canPlaceBlock(bs, i, b.x + dx, b.y + dy)) continue;
        const next = bs.map((p, idx) => (idx === i ? { ...p, x: b.x + dx, y: b.y + dy } : p));
        const key = encode(next);
        if (!visited.has(key)) {
          visited.add(key);
          queue.push({ bs: next, steps: steps + 1 });
        }
      }
    }
  }
  return -1;
}
