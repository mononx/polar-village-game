import { mulberry32 } from '../../lib/prng';

/**
 * Pure logic for 願 R4.1《冰盤孤騎》 (Solitaire Chess 5×5 Capture Endgame).
 * Built specifically for CUHK Chess & Boardgame Society (棋會)!
 *
 * Rules:
 * - Standard chess movement on a 5×5 polar chessboard (Queen, Rook, Bishop, Knight, Pawn).
 * - EVERY move MUST capture another piece!
 * - Win when ONLY 1 piece remains AND it stands on the center Star Square (C③ = row 2, col 2).
 * - Deterministically reverse-constructed from (2,2) via 4-digit Seed (#1000-#9999) so
 *   EVERY seed is 100% guaranteed solvable AND the GM console shows the exact capture sequence!
 */

export type ChessPieceType = 'Q' | 'R' | 'B' | 'N' | 'P';

export interface ChessPiece {
  id: string;
  type: ChessPieceType;
  r: number;
  c: number;
}

export interface CaptureMove {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  moverType: ChessPieceType;
  capturedType: ChessPieceType;
}

export interface SolitaireChessPuzzle {
  seedNum: number;
  boardId: string;
  initialPieces: ChessPiece[];
  solutionMoves: CaptureMove[];
}

export const CHESS_SIZE = 5;
export const STAR_R = 2;
export const STAR_C = 2;
export const PIECE_GLYPH: Record<ChessPieceType, string> = {
  Q: '♛',
  R: '♜',
  B: '♝',
  N: '♞',
  P: '♟',
};
export const PIECE_NAME: Record<ChessPieceType, string> = {
  Q: '后',
  R: '車',
  B: '象',
  N: '馬',
  P: '兵',
};
export const CHESS_ROWS = ['5', '4', '3', '2', '1'] as const;
export const CHESS_COLS = ['a', 'b', 'c', 'd', 'e'] as const;

export function coordName(r: number, c: number): string {
  return `${CHESS_COLS[c]}${CHESS_ROWS[r]}`;
}

export function getLegalCaptures(pieces: ChessPiece[], moverIdx: number): number[] {
  const m = pieces[moverIdx];
  if (!m) return [];
  const occ = new Map<string, number>();
  pieces.forEach((p, idx) => occ.set(`${p.r},${p.c}`, idx));
  const targets: number[] = [];

  const slide = (dirs: [number, number][]) => {
    for (const [dr, dc] of dirs) {
      let nr = m.r + dr;
      let nc = m.c + dc;
      while (nr >= 0 && nr < CHESS_SIZE && nc >= 0 && nc < CHESS_SIZE) {
        const hit = occ.get(`${nr},${nc}`);
        if (hit !== undefined) {
          targets.push(hit);
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  };

  if (m.type === 'R') {
    slide([[-1, 0], [1, 0], [0, -1], [0, 1]]);
  } else if (m.type === 'B') {
    slide([[-1, -1], [-1, 1], [1, -1], [1, 1]]);
  } else if (m.type === 'Q') {
    slide([[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]);
  } else if (m.type === 'N') {
    const jumps: [number, number][] = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of jumps) {
      const nr = m.r + dr, nc = m.c + dc;
      if (nr >= 0 && nr < CHESS_SIZE && nc >= 0 && nc < CHESS_SIZE) {
        const hit = occ.get(`${nr},${nc}`);
        if (hit !== undefined) targets.push(hit);
      }
    }
  } else if (m.type === 'P') {
    // Pawn captures diagonally upward (r - 1)
    for (const dc of [-1, 1]) {
      const nr = m.r - 1, nc = m.c + dc;
      if (nr >= 0 && nc >= 0 && nc < CHESS_SIZE) {
        const hit = occ.get(`${nr},${nc}`);
        if (hit !== undefined) targets.push(hit);
      }
    }
  }
  return targets;
}

export function applyCapture(pieces: ChessPiece[], moverIdx: number, targetIdx: number): ChessPiece[] | null {
  const legal = getLegalCaptures(pieces, moverIdx);
  if (!legal.includes(targetIdx)) return null;
  const target = pieces[targetIdx];
  return pieces
    .filter((_, idx) => idx !== targetIdx)
    .map((p) => (p.id === pieces[moverIdx].id ? { ...p, r: target.r, c: target.c } : { ...p }));
}

export function isSolitaireChessSolved(pieces: ChessPiece[]): boolean {
  return pieces.length === 1 && pieces[0].r === STAR_R && pieces[0].c === STAR_C;
}

/**
 * Generates a guaranteed-solvable 7-piece Solitaire Chess puzzle by working backwards
 * from the final surviving piece on (2,2), ensuring every backward un-capture is a valid forward capture!
 */
export function generateSolitaireChess(seedNum: number): SolitaireChessPuzzle {
  const cleanSeed = Math.max(1000, Math.min(9999, Math.floor(seedNum) || 1001));
  const rng = mulberry32(cleanSeed * 2654435761);
  const piecePool: ChessPieceType[] = ['N', 'R', 'B', 'N', 'B', 'Q', 'P'];

  const getReverseOrigins = (p: ChessPiece, occ: Set<string>): [number, number][] => {
    const out: [number, number][] = [];
    const slide = (dirs: [number, number][]) => {
      for (const [dr, dc] of dirs) {
        let nr = p.r + dr, nc = p.c + dc;
        while (nr >= 0 && nr < CHESS_SIZE && nc >= 0 && nc < CHESS_SIZE) {
          if (occ.has(`${nr},${nc}`)) break;
          out.push([nr, nc]);
          nr += dr;
          nc += dc;
        }
      }
    };
    if (p.type === 'R') slide([[-1, 0], [1, 0], [0, -1], [0, 1]]);
    else if (p.type === 'B') slide([[-1, -1], [-1, 1], [1, -1], [1, 1]]);
    else if (p.type === 'Q') slide([[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]);
    else if (p.type === 'N') {
      for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
        const nr = p.r + dr, nc = p.c + dc;
        if (nr >= 0 && nr < CHESS_SIZE && nc >= 0 && nc < CHESS_SIZE && !occ.has(`${nr},${nc}`)) out.push([nr, nc]);
      }
    } else if (p.type === 'P') {
      // Forward pawn captures r-1, so reverse origin is r+1!
      for (const dc of [-1, 1]) {
        const nr = p.r + 1, nc = p.c + dc;
        if (nr < CHESS_SIZE && nc >= 0 && nc < CHESS_SIZE && !occ.has(`${nr},${nc}`)) out.push([nr, nc]);
      }
    }
    return out;
  };

  for (let attempt = 0; attempt < 100; attempt++) {
    const finalType: ChessPieceType = (['N', 'R', 'B', 'Q'] as ChessPieceType[])[Math.floor(rng() * 4)];
    const pieces: ChessPiece[] = [{ id: 'p0', type: finalType, r: STAR_R, c: STAR_C }];
    const reverseMoves: CaptureMove[] = [];
    let ok = true;

    for (let step = 1; step <= 6; step++) {
      const occ = new Set(pieces.map((p) => `${p.r},${p.c}`));
      // Pick an existing piece to un-capture from
      const moverChoices = pieces
        .map((p, idx) => ({ p, idx, origins: getReverseOrigins(p, occ) }))
        .filter((x) => x.origins.length > 0);
      if (!moverChoices.length) {
        ok = false;
        break;
      }
      const chosen = moverChoices[Math.floor(rng() * moverChoices.length)];
      const [origR, origC] = chosen.origins[Math.floor(rng() * chosen.origins.length)];
      const capturedType = piecePool[Math.floor(rng() * piecePool.length)];
      const prevR = chosen.p.r;
      const prevC = chosen.p.c;

      // Move chosen piece back to (origR, origC) and restore captured piece at (prevR, prevC)
      chosen.p.r = origR;
      chosen.p.c = origC;
      pieces.push({ id: `p${step}`, type: capturedType, r: prevR, c: prevC });
      reverseMoves.push({
        fromR: origR,
        fromC: origC,
        toR: prevR,
        toC: prevC,
        moverType: chosen.p.type,
        capturedType,
      });
    }

    if (ok && pieces.length === 7) {
      return {
        seedNum: cleanSeed,
        boardId: `#${cleanSeed}`,
        initialPieces: pieces.map((p) => ({ ...p })),
        solutionMoves: reverseMoves.reverse(),
      };
    }
  }

  // Fallback recursive with known seed
  return generateSolitaireChess(1001);
}
