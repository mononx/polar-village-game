import { mulberry32 } from '../../lib/prng';

/**
 * Pure logic for 願 R3.1《星願圖靈機》 (Authentic Turing Machine Boardgame Engine).
 * 18 mutually exclusive verifier families over all 125 codes (▲1-5, ■1-5, ●1-5).
 * Deterministically generates a 5-verifier puzzle from any 4-digit Seed (#1000-#9999)
 * with BOTH uniqueness AND strict minimality (all 5 verifiers strictly required!).
 */

export type CodeTriple = [number, number, number];

export interface VerifierOption {
  label: string;
  fn: (code: CodeTriple) => boolean;
  bm?: bigint;
}

export interface VerifierFamily {
  id: string;
  title: string;
  opts: VerifierOption[];
}

export interface TuringMachineSlot {
  letter: string;
  family: VerifierFamily;
  activeOptIdx: number;
  bm: bigint;
}

export interface TuringPuzzleInstance {
  seedNum: number;
  boardId: string;
  secret: CodeTriple;
  machines: TuringMachineSlot[];
}

export const MACHINE_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;
export const ALL_CODES: CodeTriple[] = [];
for (let r = 1; r <= 5; r++) {
  for (let y = 1; y <= 5; y++) {
    for (let b = 1; b <= 5; b++) {
      ALL_CODES.push([r, y, b]);
    }
  }
}

export const VERIFIERS: VerifierFamily[] = [
  { id: 'r_vs_3', title: '▲緋紅 與 3 比較', opts: [
    { label: '▲ < 3', fn: ([r]) => r < 3 },
    { label: '▲ = 3', fn: ([r]) => r === 3 },
    { label: '▲ > 3', fn: ([r]) => r > 3 },
  ]},
  { id: 'y_vs_3', title: '■熾金 與 3 比較', opts: [
    { label: '■ < 3', fn: ([, y]) => y < 3 },
    { label: '■ = 3', fn: ([, y]) => y === 3 },
    { label: '■ > 3', fn: ([, y]) => y > 3 },
  ]},
  { id: 'b_vs_3', title: '●蒼藍 與 3 比較', opts: [
    { label: '● < 3', fn: ([, , b]) => b < 3 },
    { label: '● = 3', fn: ([, , b]) => b === 3 },
    { label: '● > 3', fn: ([, , b]) => b > 3 },
  ]},
  { id: 'r_vs_y', title: '▲緋紅 與 ■熾金 大小', opts: [
    { label: '▲ < ■', fn: ([r, y]) => r < y },
    { label: '▲ = ■', fn: ([r, y]) => r === y },
    { label: '▲ > ■', fn: ([r, y]) => r > y },
  ]},
  { id: 'y_vs_b', title: '■熾金 與 ●蒼藍 大小', opts: [
    { label: '■ < ●', fn: ([, y, b]) => y < b },
    { label: '■ = ●', fn: ([, y, b]) => y === b },
    { label: '■ > ●', fn: ([, y, b]) => y > b },
  ]},
  { id: 'r_vs_b', title: '▲緋紅 與 ●蒼藍 大小', opts: [
    { label: '▲ < ●', fn: ([r, , b]) => r < b },
    { label: '▲ = ●', fn: ([r, , b]) => r === b },
    { label: '▲ > ●', fn: ([r, , b]) => r > b },
  ]},
  { id: 'even_cnt', title: '三數中「偶數」的個數', opts: [
    { label: '0 個偶數', fn: ([r, y, b]) => Number(r % 2 === 0) + Number(y % 2 === 0) + Number(b % 2 === 0) === 0 },
    { label: '1 個偶數', fn: ([r, y, b]) => Number(r % 2 === 0) + Number(y % 2 === 0) + Number(b % 2 === 0) === 1 },
    { label: '2 個偶數', fn: ([r, y, b]) => Number(r % 2 === 0) + Number(y % 2 === 0) + Number(b % 2 === 0) === 2 },
    { label: '3 個偶數', fn: ([r, y, b]) => Number(r % 2 === 0) + Number(y % 2 === 0) + Number(b % 2 === 0) === 3 },
  ]},
  { id: 'r_parity', title: '▲緋紅 奇偶性', opts: [
    { label: '▲ 為奇數', fn: ([r]) => r % 2 === 1 },
    { label: '▲ 為偶數', fn: ([r]) => r % 2 === 0 },
  ]},
  { id: 'y_parity', title: '■熾金 奇偶性', opts: [
    { label: '■ 為奇數', fn: ([, y]) => y % 2 === 1 },
    { label: '■ 為偶數', fn: ([, y]) => y % 2 === 0 },
  ]},
  { id: 'b_parity', title: '●蒼藍 奇偶性', opts: [
    { label: '● 為奇數', fn: ([, , b]) => b % 2 === 1 },
    { label: '● 為偶數', fn: ([, , b]) => b % 2 === 0 },
  ]},
  { id: 'sum_ry', title: '▲＋■ 與 6 比較', opts: [
    { label: '▲+■ < 6', fn: ([r, y]) => r + y < 6 },
    { label: '▲+■ = 6', fn: ([r, y]) => r + y === 6 },
    { label: '▲+■ > 6', fn: ([r, y]) => r + y > 6 },
  ]},
  { id: 'sum_all', title: '三數總和 與 9 比較', opts: [
    { label: '總和 < 9', fn: ([r, y, b]) => r + y + b < 9 },
    { label: '總和 = 9', fn: ([r, y, b]) => r + y + b === 9 },
    { label: '總和 > 9', fn: ([r, y, b]) => r + y + b > 9 },
  ]},
  { id: 'sum_mod3', title: '三數總和 除以 3 餘數', opts: [
    { label: '3 的倍數', fn: ([r, y, b]) => (r + y + b) % 3 === 0 },
    { label: '除 3 餘 1', fn: ([r, y, b]) => (r + y + b) % 3 === 1 },
    { label: '除 3 餘 2', fn: ([r, y, b]) => (r + y + b) % 3 === 2 },
  ]},
  { id: 'repeats', title: '數字重複數量', opts: [
    { label: '三數皆不同', fn: ([r, y, b]) => r !== y && y !== b && r !== b },
    { label: '恰有兩數相同', fn: ([r, y, b]) => Number(r === y) + Number(y === b) + Number(r === b) === 1 },
    { label: '三數全相同', fn: ([r, y, b]) => r === y && y === b },
  ]},
  { id: 'spread', title: '最大數減最小數（極差）', opts: [
    { label: '極差 ≤ 1', fn: ([r, y, b]) => Math.max(r, y, b) - Math.min(r, y, b) <= 1 },
    { label: '極差 = 2', fn: ([r, y, b]) => Math.max(r, y, b) - Math.min(r, y, b) === 2 },
    { label: '極差 ≥ 3', fn: ([r, y, b]) => Math.max(r, y, b) - Math.min(r, y, b) >= 3 },
  ]},
  { id: 'count_3', title: '數字「3」出現次數', opts: [
    { label: '沒有 3', fn: ([r, y, b]) => Number(r === 3) + Number(y === 3) + Number(b === 3) === 0 },
    { label: '恰 1 個 3', fn: ([r, y, b]) => Number(r === 3) + Number(y === 3) + Number(b === 3) === 1 },
    { label: '至少 2 個 3', fn: ([r, y, b]) => Number(r === 3) + Number(y === 3) + Number(b === 3) >= 2 },
  ]},
  { id: 'strict_max', title: '唯一最大數位置', opts: [
    { label: '▲ 唯一最大', fn: ([r, y, b]) => r > y && r > b },
    { label: '■ 唯一最大', fn: ([r, y, b]) => y > r && y > b },
    { label: '● 唯一最大', fn: ([r, y, b]) => b > r && b > y },
    { label: '並列最大', fn: ([r, y, b]) => { const m = Math.max(r, y, b); return Number(r === m) + Number(y === m) + Number(b === m) >= 2; } },
  ]},
  { id: 'strict_min', title: '唯一最小數位置', opts: [
    { label: '▲ 唯一最小', fn: ([r, y, b]) => r < y && r < b },
    { label: '■ 唯一最小', fn: ([r, y, b]) => y < r && y < b },
    { label: '● 唯一最小', fn: ([r, y, b]) => b < r && b < y },
    { label: '並列最小', fn: ([r, y, b]) => { const m = Math.min(r, y, b); return Number(r === m) + Number(y === m) + Number(b === m) >= 2; } },
  ]},
];

const FULL_MASK = (1n << 125n) - 1n;
for (const v of VERIFIERS) {
  for (const o of v.opts) {
    let bm = 0n;
    ALL_CODES.forEach((code, idx) => {
      if (o.fn(code)) bm |= 1n << BigInt(idx);
    });
    o.bm = bm;
  }
}

function popcount(x: bigint): number {
  let c = 0;
  let n = x;
  while (n > 0n) {
    n &= n - 1n;
    c++;
  }
  return c;
}

export function generateTuringPuzzle(seedNum: number): TuringPuzzleInstance {
  const cleanSeed = Math.max(1000, Math.min(9999, Math.floor(seedNum) || 1001));
  const rng = mulberry32(cleanSeed * 2654435761);
  for (let attempt = 0; attempt < 3000; attempt++) {
    const secretIdx = Math.floor(rng() * 125);
    const secretBit = 1n << BigInt(secretIdx);
    const secret = ALL_CODES[secretIdx];

    const idxs: number[] = [];
    while (idxs.length < 5) {
      const x = Math.floor(rng() * VERIFIERS.length);
      if (!idxs.includes(x)) idxs.push(x);
    }

    const machines: TuringMachineSlot[] = idxs.map((vi, pos) => {
      const family = VERIFIERS[vi];
      const activeOptIdx = family.opts.findIndex((o) => ((o.bm ?? 0n) & secretBit) !== 0n);
      return {
        letter: MACHINE_LETTERS[pos],
        family,
        activeOptIdx,
        bm: family.opts[activeOptIdx].bm ?? 0n,
      };
    });

    let inter = FULL_MASK;
    for (const m of machines) inter &= m.bm;
    if (inter !== secretBit) continue;

    let minimal = true;
    for (let skip = 0; skip < 5; skip++) {
      let sub = FULL_MASK;
      for (let j = 0; j < 5; j++) {
        if (j !== skip) sub &= machines[j].bm;
      }
      if (popcount(sub) <= 1) {
        minimal = false;
        break;
      }
    }
    if (minimal) {
      return { seedNum: cleanSeed, boardId: `#${cleanSeed}`, secret, machines };
    }
  }
  return generateTuringPuzzle(1001);
}
