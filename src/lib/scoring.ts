/**
 * Official 《聖誕極地山村》 (30-player edition) scoring, 5-checkpoint barrier
 * control (-5 to +5), Santa's Decree reversal, and Round 4 Sled Seat calculator.
 */

export type TeamFaction = 'blue' | 'red';

export interface PlayerScoreInput {
  faction: TeamFaction;
  honorStickers: number;     // +2 each
  remainingCoins: number;    // +1 each
  wokeSanta: boolean;        // +15
  redNoseFromRed: boolean;   // +15 (former red turned blue captain)
  redNoseFromBlue: boolean;  // +10 (blue captain)
  lostLoreFragments: number; // >= 3 distinct fragments => each +2
  boardedSled: boolean;      // red only: +8; if red team won but unboarded => -40% final
  premiumGifts: number;      // +3 each
  coalCards: number;         // -5 each
  teamWon: boolean;
}

export interface PlayerScoreResult {
  rawScore: number;
  finalScore: number;
  storyBonus: number;
  penaltyApplied: boolean;
  personalOutcome: string;
  eligibleForMainRanking: boolean;
}

export function calculatePlayerScore(input: PlayerScoreInput): PlayerScoreResult {
  const loreBonus = input.lostLoreFragments >= 3 ? input.lostLoreFragments * 2 : 0;
  const storyBonus =
    (input.wokeSanta ? 15 : 0) +
    (input.redNoseFromRed ? 15 : 0) +
    (input.redNoseFromBlue ? 10 : 0) +
    loreBonus;

  const sledBonus = input.faction === 'red' && input.boardedSled ? 8 : 0;

  const rawScore =
    input.honorStickers * 2 +
    input.remainingCoins * 1 +
    storyBonus +
    sledBonus +
    input.premiumGifts * 3 -
    input.coalCards * 5;

  let penaltyApplied = false;
  let finalScore = rawScore;
  let personalOutcome = '';
  let eligibleForMainRanking = false;

  if (input.faction === 'blue') {
    if (input.teamWon) {
      personalOutcome = '保底個人勝利（藍隊區控成功）';
      eligibleForMainRanking = true;
    } else {
      personalOutcome = '個人失敗（可角逐趣味特別獎）';
      eligibleForMainRanking = false;
    }
  } else {
    // Red team
    if (input.teamWon && input.boardedSled) {
      personalOutcome = '大滿貫（團隊勝＋成功登乘雪橇）';
      eligibleForMainRanking = true;
    } else if (input.teamWon && !input.boardedSled) {
      personalOutcome = '被遺棄者（團隊勝但未登雪橇，最終分 −40%）';
      penaltyApplied = rawScore > 0;
      finalScore = rawScore > 0 ? Math.round(rawScore * 6) / 10 : rawScore;
      eligibleForMainRanking = true;
    } else if (!input.teamWon && input.boardedSled) {
      personalOutcome = '奇蹟逃亡（團隊敗但搶得限額雪橇座位！）';
      eligibleForMainRanking = true;
    } else {
      personalOutcome = '徹底感化（團隊敗＋未能逃離）';
      eligibleForMainRanking = false;
    }
  }

  return { rawScore, finalScore, storyBonus, penaltyApplied, personalOutcome, eligibleForMainRanking };
}

export interface CheckpointState {
  id: number;
  name: string;
  location: string;
  barrier: number; // -5 (Red broken) .. +5 (Blue sealed); R3 starts at +1
  duskAttendance: number;
  duskMinBid: number;
}

export function clampBarrier(v: number): number {
  return Math.max(-5, Math.min(5, v));
}

export function getSledSeatsForRedCount(redControlledCount: number): number | 'UNLIMITED' {
  if (redControlledCount <= 0) return 3;
  if (redControlledCount === 1) return 8;
  if (redControlledCount === 2) return 14;
  return 'UNLIMITED';
}

export function evaluateMapControl(
  checkpoints: CheckpointState[],
  santaDecreeFlipId: number | null = null,
  decreeTargetTeam?: 'blue' | 'red',
): {
  blueCount: number;
  redCount: number;
  neutralCount: number;
  netBarrierSum: number;
  winner: 'blue' | 'red' | 'tie';
  sledSeats: number | 'UNLIMITED';
} {
  let blueCount = 0;
  let redCount = 0;
  let neutralCount = 0;
  let netBarrierSum = 0;

  for (const cp of checkpoints) {
    netBarrierSum += cp.barrier;
    let owner: 'blue' | 'red' | 'neutral' = cp.barrier > 0 ? 'blue' : cp.barrier < 0 ? 'red' : 'neutral';
    // Santa's Decree forcefully flips 1 chosen checkpoint ownership at settlement
    if (santaDecreeFlipId === cp.id) {
      if (cp.barrier > 0) {
        owner = 'red';
      } else if (cp.barrier < 0) {
        owner = 'blue';
      } else {
        owner = decreeTargetTeam ?? 'blue';
      }
    }
    if (owner === 'blue') blueCount++;
    else if (owner === 'red') redCount++;
    else neutralCount++;
  }

  let winner: 'blue' | 'red' | 'tie' = 'tie';
  if (blueCount > redCount) winner = 'blue';
  else if (redCount > blueCount) winner = 'red';
  else if (netBarrierSum > 0) winner = 'blue';
  else if (netBarrierSum < 0) winner = 'red';

  return {
    blueCount,
    redCount,
    neutralCount,
    netBarrierSum,
    winner,
    sledSeats: getSledSeatsForRedCount(redCount),
  };
}
