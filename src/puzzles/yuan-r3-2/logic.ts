import { mulberry32 } from '../../lib/prng';

/**
 * Pure logic for 願 R3.2《星環雙願陣》 (Hardcore 5×5 Wrap-Around Torus Dual-Color Blind Console).
 * Deterministic 4-digit seeded unique-solution generator (3 Red + 3 Blue shrines, 2 locked cores).
 */

export const TORUS_SIZE = 5;
const DR = [-1, 0, 1, 0];
const DC = [0, 1, 0, -1];
const OPP = [2, 3, 0, 1];
const wrap = (x: number) => (x + TORUS_SIZE) % TORUS_SIZE;

export const ROW_LABELS = ['A', 'B', 'C', 'D', 'E'] as const;
export const COL_LABELS = ['①', '②', '③', '④', '⑤'] as const;

export interface TorusDualBoard {
  seedNum: number;
  boardId: string;
  solvedMasks: number[][];
  owner: number[][];      // 1 = Red, 2 = Blue
  fixedCol: number[][];   // 1 = Red core/shrine, 2 = Blue core/shrine, 0 = neutral brass pipe
  rCore: [number, number];
  bCore: [number, number];
  initialScramble: number[][];
}

export interface TorusEvaluation {
  flow: number[][];           // 0 none, 1 red, 2 blue, 3 short-circuit
  poweredCount: number;
  litRed: number;
  litBlue: number;
  totalLeaks: number;
  shortCells: number;
  leakCells: boolean[][];
  conflictCells: boolean[][];
  solved: boolean;
}

const FALLBACK = {
  masks: [
    [4, 5, 6, 10, 8],
    [9, 5, 5, 6, 14],
    [2, 9, 5, 5, 5],
    [4, 2, 13, 5, 1],
    [9, 6, 9, 3, 10],
  ],
  owner: [
    [2, 1, 1, 1, 1],
    [2, 1, 1, 2, 2],
    [1, 1, 1, 2, 2],
    [2, 1, 1, 2, 2],
    [2, 1, 1, 2, 2],
  ],
  rCore: [1, 1] as [number, number],
  bCore: [3, 3] as [number, number],
};

export function rotateMask(mask: number, cwSteps: number): number {
  const s = ((cwSteps % 4) + 4) % 4;
  let out = 0;
  for (let d = 0; d < 4; d++) {
    if (mask & (1 << d)) out |= 1 << ((d + s) % 4);
  }
  return out;
}

export function countBits(m: number): number {
  return (m & 1 ? 1 : 0) + (m & 2 ? 1 : 0) + (m & 4 ? 1 : 0) + (m & 8 ? 1 : 0);
}

function uniqueOrientations(mask: number): number[] {
  const list: number[] = [];
  for (let r = 0; r < 4; r++) {
    const m = rotateMask(mask, r);
    if (!list.includes(m)) list.push(m);
  }
  return list;
}

function buildFixedColorMap(masks: number[][], owner: number[][], rCore: [number, number], bCore: [number, number]): number[][] {
  const fixedCol = Array.from({ length: TORUS_SIZE }, () => Array(TORUS_SIZE).fill(0));
  fixedCol[rCore[0]][rCore[1]] = 1;
  fixedCol[bCore[0]][bCore[1]] = 2;
  for (let r = 0; r < TORUS_SIZE; r++) {
    for (let c = 0; c < TORUS_SIZE; c++) {
      if (countBits(masks[r][c]) === 1 && fixedCol[r][c] === 0) {
        fixedCol[r][c] = owner[r][c];
      }
    }
  }
  return fixedCol;
}

function hasUniqueDualSolution(masks: number[][], owner: number[][], rCore: [number, number], bCore: [number, number]): boolean {
  const fixedCol = buildFixedColorMap(masks, owner, rCore, bCore);
  const opts = Array.from({ length: TORUS_SIZE }, (_, r) =>
    Array.from({ length: TORUS_SIZE }, (_, c) =>
      (r === rCore[0] && c === rCore[1]) || (r === bCore[0] && c === bCore[1])
        ? [masks[r][c]]
        : uniqueOrientations(masks[r][c]),
    ),
  );
  const grid = Array.from({ length: TORUS_SIZE }, () => Array(TORUS_SIZE).fill(0));
  let sols = 0;
  let nodes = 0;
  const MAX_NODES = 40000;

  function checkValid(): boolean {
    const col = new Uint8Array(25);
    const q: [number, number, number][] = [
      [rCore[0], rCore[1], 1],
      [bCore[0], bCore[1], 2],
    ];
    col[rCore[0] * 5 + rCore[1]] = 1;
    col[bCore[0] * 5 + bCore[1]] = 2;
    let vis = 2;
    let rL = 0;
    let bL = 0;
    while (q.length) {
      const [r, c, cc] = q.pop()!;
      const m = grid[r][c];
      for (let d = 0; d < 4; d++) {
        if (!(m & (1 << d))) continue;
        const nr = wrap(r + DR[d]);
        const nc = wrap(c + DC[d]);
        const nk = nr * 5 + nc;
        if (col[nk] === 0) {
          if (fixedCol[nr][nc] !== 0 && fixedCol[nr][nc] !== cc) return false;
          col[nk] = cc;
          vis++;
          if (fixedCol[nr][nc] === 1) rL++;
          else if (fixedCol[nr][nc] === 2) bL++;
          q.push([nr, nc, cc]);
        } else if (col[nk] !== cc) {
          return false;
        }
      }
    }
    return vis === 25 && rL === 3 && bL === 3;
  }

  function bt(idx: number): void {
    if (sols >= 2 || ++nodes > MAX_NODES) return;
    if (idx === 25) {
      if (checkValid()) sols++;
      return;
    }
    const r = (idx / 5) | 0;
    const c = idx % 5;
    for (const m of opts[r][c]) {
      if (r > 0 && Boolean(grid[r - 1][c] & 4) !== Boolean(m & 1)) continue;
      if (c > 0 && Boolean(grid[r][c - 1] & 2) !== Boolean(m & 8)) continue;
      if (c === 4 && Boolean(m & 2) !== Boolean(grid[r][0] & 8)) continue;
      if (r === 4 && Boolean(m & 4) !== Boolean(grid[0][c] & 1)) continue;
      if (fixedCol[r][c]) {
        if (r > 0 && (m & 1) && fixedCol[r - 1][c] && fixedCol[r - 1][c] !== fixedCol[r][c]) continue;
        if (c > 0 && (m & 8) && fixedCol[r][c - 1] && fixedCol[r][c - 1] !== fixedCol[r][c]) continue;
        if (c === 4 && (m & 2) && fixedCol[r][0] && fixedCol[r][0] !== fixedCol[r][c]) continue;
        if (r === 4 && (m & 4) && fixedCol[0][c] && fixedCol[0][c] !== fixedCol[r][c]) continue;
      }
      grid[r][c] = m;
      bt(idx + 1);
      if (sols >= 2 || nodes > MAX_NODES) return;
    }
  }
  bt(0);
  return nodes <= MAX_NODES && sols === 1;
}

function createScramble(masks: number[][], rCore: [number, number], bCore: [number, number], rng: () => number): number[][] {
  return Array.from({ length: TORUS_SIZE }, (_, r) =>
    Array.from({ length: TORUS_SIZE }, (_, c) => {
      if ((r === rCore[0] && c === rCore[1]) || (r === bCore[0] && c === bCore[1])) return 0;
      const m = masks[r][c];
      if (m === 5 || m === 10) return 1;
      return 1 + Math.floor(rng() * 3);
    }),
  );
}

export function generateTorusBoardFromSeed(seedNum: number): TorusDualBoard {
  const cleanSeed = Math.max(1000, Math.min(9999, Math.floor(seedNum) || 1001));
  const rng = mulberry32(cleanSeed * 2654435761);

  for (let attempt = 0; attempt < 1500; attempt++) {
    const rR = Math.floor(rng() * TORUS_SIZE);
    const rC = Math.floor(rng() * TORUS_SIZE);
    const bR = wrap(rR + 2 + Math.floor(rng() * 2));
    const bC = wrap(rC + 2 + Math.floor(rng() * 2));
    const rCore: [number, number] = [rR, rC];
    const bCore: [number, number] = [bR, bC];

    const owner = Array.from({ length: TORUS_SIZE }, () => Array(TORUS_SIZE).fill(0));
    const masks = Array.from({ length: TORUS_SIZE }, () => Array(TORUS_SIZE).fill(0));
    owner[rR][rC] = 1;
    owner[bR][bC] = 2;
    let count = 2;
    const f: Record<number, [number, number, number, number, number][]> = { 1: [], 2: [] };
    const addF = (r: number, c: number, col: number) => {
      for (let d = 0; d < 4; d++) {
        const nr = wrap(r + DR[d]);
        const nc = wrap(c + DC[d]);
        if (owner[nr][nc] === 0) f[col].push([r, c, nr, nc, d]);
      }
    };
    addF(rR, rC, 1);
    addF(bR, bC, 2);

    let turn = 1;
    while (count < 25) {
      let col = turn;
      if (!f[col].length) col = 3 - col;
      if (!f[col].length) break;
      const arr = f[col];
      const idx = rng() < 0.65
        ? arr.length - 1 - Math.floor(rng() * Math.min(3, arr.length))
        : Math.floor(rng() * arr.length);
      const [r, c, nr, nc, d] = arr.splice(idx, 1)[0];
      if (owner[nr][nc] !== 0) continue;
      owner[nr][nc] = col;
      count++;
      masks[r][c] |= 1 << d;
      masks[nr][nc] |= 1 << OPP[d];
      addF(nr, nc, col);
      turn = 3 - col;
    }

    let rCnt = 0, bCnt = 0, rShr = 0, bShr = 0, crosses = 0, wrapEdges = 0;
    for (let r = 0; r < TORUS_SIZE; r++) {
      for (let c = 0; c < TORUS_SIZE; c++) {
        const m = masks[r][c], deg = countBits(m);
        if (owner[r][c] === 1) { rCnt++; if (deg === 1 && !(r === rR && c === rC)) rShr++; }
        else { bCnt++; if (deg === 1 && !(r === bR && c === bC)) bShr++; }
        if (deg === 4) crosses++;
        if (r === 0 && (m & 1)) wrapEdges++;
        if (c === 0 && (m & 8)) wrapEdges++;
      }
    }
    if (
      rCnt >= 11 && rCnt <= 14 &&
      rShr === 3 && bShr === 3 &&
      countBits(masks[rR][rC]) >= 2 && countBits(masks[bR][bC]) >= 2 &&
      wrapEdges >= 3 && crosses === 0 &&
      hasUniqueDualSolution(masks, owner, rCore, bCore)
    ) {
      return {
        seedNum: cleanSeed,
        boardId: `#${cleanSeed}`,
        solvedMasks: masks,
        owner,
        fixedCol: buildFixedColorMap(masks, owner, rCore, bCore),
        rCore,
        bCore,
        initialScramble: createScramble(masks, rCore, bCore, rng),
      };
    }
  }

  const masks = FALLBACK.masks.map((r) => r.slice());
  const owner = FALLBACK.owner.map((r) => r.slice());
  return {
    seedNum: cleanSeed,
    boardId: `#${cleanSeed}`,
    solvedMasks: masks,
    owner,
    fixedCol: buildFixedColorMap(masks, owner, FALLBACK.rCore, FALLBACK.bCore),
    rCore: [...FALLBACK.rCore] as [number, number],
    bCore: [...FALLBACK.bCore] as [number, number],
    initialScramble: createScramble(masks, FALLBACK.rCore, FALLBACK.bCore, rng),
  };
}

export function evaluateTorusBoard(board: TorusDualBoard, rotations: number[][]): TorusEvaluation {
  const cur = Array.from({ length: TORUS_SIZE }, (_, r) =>
    Array.from({ length: TORUS_SIZE }, (_, c) => rotateMask(board.solvedMasks[r][c], rotations[r][c])),
  );

  const flow = Array.from({ length: TORUS_SIZE }, () => Array(TORUS_SIZE).fill(0));
  const bfsFrom = (sr: number, sc: number, bit: number) => {
    const q: [number, number][] = [[sr, sc]];
    flow[sr][sc] |= bit;
    while (q.length) {
      const [r, c] = q.shift()!;
      const m = cur[r][c];
      for (let d = 0; d < 4; d++) {
        if (!(m & (1 << d))) continue;
        const nr = wrap(r + DR[d]);
        const nc = wrap(c + DC[d]);
        if ((cur[nr][nc] & (1 << OPP[d])) && !(flow[nr][nc] & bit)) {
          flow[nr][nc] |= bit;
          q.push([nr, nc]);
        }
      }
    }
  };

  bfsFrom(board.rCore[0], board.rCore[1], 1);
  bfsFrom(board.bCore[0], board.bCore[1], 2);

  let litRed = 0, litBlue = 0, poweredCount = 0, totalLeaks = 0, shortCells = 0;
  const leakCells = Array.from({ length: TORUS_SIZE }, () => Array(TORUS_SIZE).fill(false));
  const conflictCells = Array.from({ length: TORUS_SIZE }, () => Array(TORUS_SIZE).fill(false));

  for (let r = 0; r < TORUS_SIZE; r++) {
    for (let c = 0; c < TORUS_SIZE; c++) {
      const f = flow[r][c];
      if (f !== 0) poweredCount++;
      const fc = board.fixedCol[r][c];
      const wrongColorHit = (fc === 1 && (f & 2)) || (fc === 2 && (f & 1));
      if (f === 3 || wrongColorHit) {
        shortCells++;
        conflictCells[r][c] = true;
      }
      const isC = (r === board.rCore[0] && c === board.rCore[1]) || (r === board.bCore[0] && c === board.bCore[1]);
      if (!isC && countBits(board.solvedMasks[r][c]) === 1) {
        if (fc === 1 && f === 1) litRed++;
        if (fc === 2 && f === 2) litBlue++;
      }
      const m = cur[r][c];
      for (let d = 0; d < 4; d++) {
        if (!(m & (1 << d))) continue;
        const nr = wrap(r + DR[d]);
        const nc = wrap(c + DC[d]);
        if (!(cur[nr][nc] & (1 << OPP[d]))) {
          totalLeaks++;
          leakCells[r][c] = true;
        }
      }
    }
  }

  return {
    flow,
    poweredCount,
    litRed,
    litBlue,
    totalLeaks,
    shortCells,
    leakCells,
    conflictCells,
    solved: poweredCount === 25 && litRed === 3 && litBlue === 3 && totalLeaks === 0 && shortCells === 0,
  };
}
