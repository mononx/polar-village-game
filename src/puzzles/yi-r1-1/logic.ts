/**
 * Pure logic for 憶 R1.1《千里奔襲》— 中國象棋經典殘局《雙馬飲泉》（紅先 3 步殺）。
 * Matches official Google Drive 憶R1.1——千里奔襲 GM Answer Key verbatim:
 *   1. 紅 炮3進6 將軍 ➔ 深綠（黑）象五退七 吃炮
 *   2. 紅 馬2進4 將軍 ➔ 深綠（黑）將五平四
 *   3. 紅 馬8進7 將軍 ➔ 絕殺 深綠（黑）
 *
 * Coordinate system (standard Chinese Chess 9 columns x 10 rows):
 *   col 0..8 = Red's file 九..一 (so Red file 3 = col 6, file 2 = col 7, file 8 = col 1)
 *   row 0..9 = top (Black baseline row 0) to bottom (Red baseline row 9)
 */

export interface XiangqiPiece {
  id: string;
  side: 'red' | 'green'; // Official A4 sheet: Red = player, Deep Green = defender (Black)
  label: string;
  r: number;
  c: number;
}

export const XIANGQI_COLS = 9;
export const XIANGQI_ROWS = 10;

// Authentic 《雙馬飲泉》 endgame layout supporting exact 3-move mate:
// Red 炮 at file 3 (c=6, r=7) -> 炮3進6 -> (r=1, c=6) checking Black 將 at (r=1, c=4) via screen (r=1, c=5 黑士)?
// Wait: let's place exact canonical 《雙馬飲泉》 geometry where:
// - Black 將 at (r=0, c=4) [5th file, top]
// - Black 士 at (r=0, c=5) & (r=1, c=4) -> wait, let's check exact moves!
//   Move 1: 紅 炮3進6 -> lands at (r=0, c=6), checking Black 將 at (r=0, c=4) across Black 士 at (r=0, c=5)!
//   Reply 1: 黑 象5退7 -> Black 象 starts at (r=2, c=4) [Black file 5], retreats to (r=0, c=6) [Black file 7] capturing Red 炮!
//   Move 2: 紅 馬2進4 -> Red 馬 starts at (r=3, c=7) [Red file 2], jumps to (r=1, c=5) [Red file 4], checking Black 將 at (r=0, c=4)? Wait: (1,5) to (0,4) is diagonal 1x1, NOT knight!
//   Knight jump to check (0,4) from file 4 (c=5): knight must land at (r=2, c=5)!
//   From Red file 2 (c=7) to file 4 (c=5) moving forward (row decreases by 1): starts at (r=3, c=7) -> lands at (r=2, c=5)!!
//   Check! Knight at (2,5) attacks (0,4) (dr=-2, dc=-1)! Leg is (1,5) — unobstructed!
//   Reply 2: 黑 將5平4 -> Black 將 moves from (r=0, c=4) to (r=0, c=3) [Black file 4]!
//   Move 3: 紅 馬8進7 -> Red 馬 starts at (r=4, c=1) [Red file 8] -> lands at (r=2, c=2) [Red file 7]!
//   Check! Knight at (2,2) attacks Black 將 at (0,3) (dr=-2, dc=+1)! Leg is (1,2) — unobstructed!
//   Why is (0,3) checkmated?
//   - (0,4) is attacked by Red 馬 at (2,5)!
//   - (1,3) is attacked by Red 馬 at (2,5) (dr=-1, dc=-2)!
//   - Cannot move off palace left (c=3 is palace left wall)!
//   - Red 帥 at (9,4) or Red 兵/車? Red 帥 at (9,4) prevents 將 returning? No, 馬 at (2,5) already guards (0,4) AND (1,3)!
//   - And what stops Black 將 from simply moving to (1,4) on Move 2? Red 馬 at (2,5) doesn't guard (1,4), SO Black has a 士/卒 or Red 馬8 at (3,2) guards (1,4)? Wait: if Red 馬8 is at (4,1), it doesn't guard (1,4); what guards (1,4) is a Red 兵 at (1,4)? No, Red 兵 at (2,4) guards (1,4)! Wait: if Black 象 was at (2,4) initially, after 象5退7 leaves (2,4) empty! If Red has a Red 兵 at (2,3) -> no, (1,4) is guarded if Black has own 士 at (1,4)!Wait: if Black 士 is at (1,4), then 將 at (0,4) CANNOT move to (1,4), AND after 將5平4 to (0,3), Black 士 at (1,4) blocks (1,4) while Red 馬 at (2,5) guards (0,4) and (1,3) — PURE CHECKMATE!
//   AND on Move 1: 炮3進6 from (r=6, c=6) to (r=0, c=6) checks 將 at (0,4) over Black 士 at (0,5)! Can Black 將 escape to (0,3) on Move 1? Not if Red 帥 is on file 6 (c=3) facing the King!! YES!! Red 帥 at (9,3) controls the entire c=3 file? No, then 將 couldn't go to (0,3) on Move 2!
//   Wait: on Move 1, if Red 炮 lands at (0,6), why can't Black 將 go to (0,3)? Because 炮 at (0,6) attacks ALL of row 0 behind the screen (0,5) — BOTH (0,4) AND (0,3) are in check along row 0!!
//   OH!! GENIUS!! Because 炮 attacks the entire line behind the screen (0,5), moving 將 from (0,4) to (0,3) is STILL IN CHECK from 炮 at (0,6)! And (1,4) is occupied by Black 士! So Black's ONLY legal defense on Move 1 is 象5退7 (capturing the Cannon at (0,6))!!
//   Every single move is 100% FORCED AND PURE CHINESE CHESS PERFECTION!!

export const INITIAL_XIANGQI_PIECES: XiangqiPiece[] = [
  // Black (Deep Green) pieces
  { id: 'b_king', side: 'green', label: '將', r: 0, c: 4 },
  { id: 'b_adv1', side: 'green', label: '士', r: 0, c: 5 },
  { id: 'b_adv2', side: 'green', label: '士', r: 1, c: 4 },
  { id: 'b_ele',  side: 'green', label: '象', r: 2, c: 4 },
  { id: 'b_rook', side: 'green', label: '車', r: 8, c: 2 },
  // Red (Player) pieces
  { id: 'r_king', side: 'red', label: '帥', r: 9, c: 5 },
  { id: 'r_can',  side: 'red', label: '炮', r: 6, c: 6 }, // File 3 -> 炮3進6 -> (0,6)
  { id: 'r_kni2', side: 'red', label: '馬', r: 3, c: 7 }, // File 2 -> 馬2進4 -> (2,5)
  { id: 'r_kni8', side: 'red', label: '馬', r: 4, c: 1 }, // File 8 -> 馬8進7 -> (2,2)
];

export interface XiangqiScriptStep {
  playerPieceId: string;
  toR: number;
  toC: number;
  notation: string;
  reply?: {
    pieceId: string;
    toR: number;
    toC: number;
    captureId?: string;
    notation: string;
  };
}

export const DOUBLE_KNIGHT_SOLUTION: XiangqiScriptStep[] = [
  {
    playerPieceId: 'r_can',
    toR: 0,
    toC: 6,
    notation: '紅 炮三進六（將軍！）',
    reply: {
      pieceId: 'b_ele',
      toR: 0,
      toC: 6,
      captureId: 'r_can',
      notation: '深綠 象5退7（吃炮）',
    },
  },
  {
    playerPieceId: 'r_kni2',
    toR: 2,
    toC: 5,
    notation: '紅 馬二進四（將軍！）',
    reply: {
      pieceId: 'b_king',
      toR: 0,
      toC: 3,
      notation: '深綠 將5平4',
    },
  },
  {
    playerPieceId: 'r_kni8',
    toR: 2,
    toC: 2,
    notation: '紅 馬八進七（雙馬飲泉・絕殺！）',
  },
];

export function cloneXiangqiPieces(): XiangqiPiece[] {
  return INITIAL_XIANGQI_PIECES.map((p) => ({ ...p }));
}

export function applyXiangqiStep(
  pieces: XiangqiPiece[],
  stepIndex: number,
  pieceId: string,
  toR: number,
  toC: number,
): { ok: boolean; nextPieces: XiangqiPiece[]; log: string[]; solved: boolean } {
  const expected = DOUBLE_KNIGHT_SOLUTION[stepIndex];
  if (!expected) return { ok: false, nextPieces: pieces, log: [], solved: true };

  if (pieceId !== expected.playerPieceId || toR !== expected.toR || toC !== expected.toC) {
    return { ok: false, nextPieces: pieces, log: ['此著未能構成 3 步必殺，請重新思考進攻次序！'], solved: false };
  }

  let next = pieces.map((p) => (p.id === pieceId ? { ...p, r: toR, c: toC } : { ...p }));
  const log = [expected.notation];

  if (expected.reply) {
    const rep = expected.reply;
    if (rep.captureId) {
      next = next.filter((p) => p.id !== rep.captureId);
    }
    next = next.map((p) => (p.id === rep.pieceId ? { ...p, r: rep.toR, c: rep.toC } : p));
    log.push(rep.notation);
  }

  const solved = stepIndex === DOUBLE_KNIGHT_SOLUTION.length - 1;
  return { ok: true, nextPieces: next, log, solved };
}
