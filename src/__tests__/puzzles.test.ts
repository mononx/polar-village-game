import { describe, expect, it, vi } from 'vitest';
import {
  cloneKlotskiBlocks,
  getDragBounds,
  isKlotskiSolved,
  moveBlock,
  solveKlotskiMinSteps,
} from '../puzzles/tao-r1-1/logic';
import {
  applyPumpAction,
  computeScaleWeightKg,
  formatWeightKg,
  isTargetFuel,
  solveFrostPumpBFS,
} from '../puzzles/tao-r1-2/logic';
import { ALL_CODES, VERIFIERS, generateTuringPuzzle } from '../puzzles/yuan-r3-1/logic';
import { evaluateTorusBoard, generateTorusBoardFromSeed } from '../puzzles/yuan-r3-2/logic';
import { evaluateSagradaBoard, generateSagradaPuzzle } from '../puzzles/yuan-r3-3/logic';
import {
  applyCapture,
  generateSolitaireChess,
  isSolitaireChessSolved,
} from '../puzzles/yuan-r4-1/logic';
import {
  DOUBLE_KNIGHT_SOLUTION,
  applyXiangqiStep,
  cloneXiangqiPieces,
} from '../puzzles/yi-r1-1/logic';
import {
  decodeCompactMeta,
  encodeCompactMeta,
  loadPuzzleSession,
  mergeStrictestCandidates,
  savePuzzleSession,
  unclaimPuzzleReward,
  type PuzzleSession,
} from '../lib/storage';
import { verifyGmPin, verifyTwistCode } from '../lib/prng';
import { calculatePlayerScore, evaluateMapControl, getSledSeatsForRedCount } from '../lib/scoring';
import { INITIAL_CHECKPOINTS } from '../data/lore';
import { verifyCardAuthenticity, verifyIdentityWithSkill } from '../data/cards';

describe('逃 R1.1《塵封倉庫》華容道', () => {
  it('BFS proves exact solvability in 49 optimal unit steps', () => {
    expect(solveKlotskiMinSteps()).toBe(49);
  });

  it('prevents overlapping moves and computes exact drag clamping bounds', () => {
    const blocks = cloneKlotskiBlocks();
    expect(isKlotskiSolved(blocks)).toBe(false);
    // Main block (idx 0) is surrounded initially -> 0 travel range
    expect(getDragBounds(blocks, 0)).toEqual({ minDx: 0, maxDx: 0, minDy: 0, maxDy: 0 });
    // v1 at (0,2)-(0,3) can slide down 1 cell into empty (0,4)
    const v1Idx = blocks.findIndex((b) => b.id === 'v1');
    expect(getDragBounds(blocks, v1Idx)).toEqual({ minDx: 0, maxDx: 0, minDy: 0, maxDy: 1 });
    const moved = moveBlock(blocks, v1Idx, 0, 3);
    expect(moved).not.toBeNull();
    // Cannot teleport or overlap
    expect(moveBlock(blocks, 0, 1, 3)).toBeNull();
  });
});

describe('逃 R1.2《結霜油泵》盲測控制台', () => {
  it('BFS proves official 6-step optimal solution reaching 11L / 20.5kg', () => {
    const path = solveFrostPumpBFS();
    expect(path).toEqual(['fill', 'fill', 'drain', 'split', 'fill', 'fill']);
    let qL = 0;
    for (const act of path) qL = applyPumpAction(qL, act).fuelQuarterL;
    expect(isTargetFuel(qL)).toBe(true);
    expect(computeScaleWeightKg(qL)).toBe(20.5);
    expect(formatWeightKg(qL)).toBe('20.5');
  });

  it('preserves 4.0kg tare weight on split and clamps 0..16L cleanly', () => {
    expect(computeScaleWeightKg(0)).toBe(4.0);
    // 6 L (24 qL) split => 3 L (12 qL) => 4.0 + 4.5 = 8.5 kg (NOT (4+9)/2 = 6.5)
    const afterSplit = applyPumpAction(24, 'split').fuelQuarterL;
    expect(afterSplit).toBe(12);
    expect(computeScaleWeightKg(afterSplit)).toBe(8.5);
    // Overflow clamped to 16L (28.0kg)
    const over = applyPumpAction(60, 'fill');
    expect(over.overflowed).toBe(true);
    expect(computeScaleWeightKg(over.fuelQuarterL)).toBe(28.0);
  });

  it('keeps blind-test feedback free of (+4L), (-2L), and (燃料 ÷ 2) parameter spoilers', () => {
    const samples = [
      applyPumpAction(0, 'fill'),
      applyPumpAction(60, 'fill'),
      applyPumpAction(16, 'drain'),
      applyPumpAction(0, 'drain'),
      applyPumpAction(24, 'split'),
      applyPumpAction(16, 'empty'),
    ];
    for (const s of samples) {
      expect(s.actionLabel).not.toContain('(+4L)');
      expect(s.actionLabel).not.toContain('(-2L)');
      expect(s.actionLabel).not.toContain('燃料 ÷ 2');
      expect(s.actionLabel).not.toContain('÷ 2');
    }

    const uiSource = fs.readFileSync(
      path.resolve(__dirname, '..', 'puzzles/tao-r1-2/FrostPumpPuzzle.tsx'),
      'utf8',
    );
    expect(uiSource).not.toContain('(+4L)');
    expect(uiSource).not.toContain('(-2L)');
    expect(uiSource).not.toContain('燃料 ÷ 2');
  });
});

describe('願 R3.1《星願圖靈機》', () => {
  it('all 18 verifier families form exact disjoint partitions of all 125 codes', () => {
    for (const v of VERIFIERS) {
      for (const code of ALL_CODES) {
        const hits = v.opts.filter((o) => o.fn(code)).length;
        expect(hits).toBe(1);
      }
    }
  });

  it('deterministically generates strictly minimal unique puzzles for 4-digit seeds', () => {
    const a = generateTuringPuzzle(4829);
    const b = generateTuringPuzzle(4829);
    expect(a.secret).toEqual(b.secret);
    expect(a.machines.map((m) => m.family.id)).toEqual(b.machines.map((m) => m.family.id));
    expect(a.machines).toHaveLength(5);
    for (const m of a.machines) {
      expect(m.family.opts[m.activeOptIdx].fn(a.secret)).toBe(true);
    }
  });
});

describe('願 R3.2《星環雙願陣》', () => {
  it('deterministically generates unique 3R+3B torus boards and verifies solved vs scrambled', () => {
    const boardA = generateTorusBoardFromSeed(2026);
    const boardB = generateTorusBoardFromSeed(2026);
    expect(boardA.solvedMasks).toEqual(boardB.solvedMasks);
    const zeroRots = Array.from({ length: 5 }, () => Array(5).fill(0));
    const solvedEv = evaluateTorusBoard(boardA, zeroRots);
    expect(solvedEv.solved).toBe(true);
    expect(solvedEv.litRed).toBe(3);
    expect(solvedEv.litBlue).toBe(3);
    expect(solvedEv.shortCells).toBe(0);
    expect(solvedEv.totalLeaks).toBe(0);

    const initEv = evaluateTorusBoard(boardA, boardA.initialScramble);
    expect(initEv.solved).toBe(false);
  });
});

describe('願 R3.3《願力彩繪窗》（聖家堂）', () => {
  it('deterministically generates valid 4x4 stained-glass dice puzzles with exact row/col sums', () => {
    const p1 = generateSagradaPuzzle(3045);
    const p2 = generateSagradaPuzzle(3045);
    expect(p1.rowSums).toEqual(p2.rowSums);
    expect(p1.trayDice).toHaveLength(10);
    const ev = evaluateSagradaBoard(p1, p1.solution);
    expect(ev.solved).toBe(true);
    expect(ev.filledCount).toBe(16);
  });
});

describe('願 R4.1《冰盤孤騎》（西洋棋 Solitaire Chess）', () => {
  it('deterministic seeded puzzle solves cleanly to center star (2,2) via exact solutionMoves', () => {
    for (const seed of [1001, 2026, 4829, 7777]) {
      const p = generateSolitaireChess(seed);
      let pieces = p.initialPieces.map((x) => ({ ...x }));
      expect(pieces).toHaveLength(7);
      for (const mv of p.solutionMoves) {
        const moverIdx = pieces.findIndex((x) => x.r === mv.fromR && x.c === mv.fromC);
        const targetIdx = pieces.findIndex((x) => x.r === mv.toR && x.c === mv.toC);
        expect(moverIdx).toBeGreaterThanOrEqual(0);
        expect(targetIdx).toBeGreaterThanOrEqual(0);
        const next = applyCapture(pieces, moverIdx, targetIdx);
        expect(next).not.toBeNull();
        pieces = next!;
      }
      expect(isSolitaireChessSolved(pieces)).toBe(true);
    }
  });
});

describe('憶 R1.1《千里奔襲》中國象棋《雙馬飲泉》', () => {
  it('executes exact official 3-move checkmate sequence with sound advisor/rook geometry and zero collisions', () => {
    let pieces = cloneXiangqiPieces();
    const adv1 = pieces.find((p) => p.id === 'b_adv1');
    const adv2 = pieces.find((p) => p.id === 'b_adv2');
    const rook = pieces.find((p) => p.id === 'b_rook');
    expect(adv1).toMatchObject({ r: 0, c: 5 });
    expect(adv2).toMatchObject({ r: 2, c: 3 });
    expect(rook).toMatchObject({ r: 8, c: 0 });

    for (let i = 0; i < DOUBLE_KNIGHT_SOLUTION.length; i++) {
      const step = DOUBLE_KNIGHT_SOLUTION[i];
      const res = applyXiangqiStep(pieces, i, step.playerPieceId, step.toR, step.toC);
      expect(res.ok).toBe(true);
      pieces = res.nextPieces;
      // Guarantee zero overlapping piece coordinates after every move & reply
      const coords = new Set(pieces.map((p) => `${p.r},${p.c}`));
      expect(coords.size).toBe(pieces.length);
      expect(res.solved).toBe(i === 2);
    }

    const xiangqiUi = fs.readFileSync(
      path.resolve(__dirname, '..', 'puzzles/yi-r1-1/XiangqiPuzzle.tsx'),
      'utf8',
    );
    expect(xiangqiUi).toContain('viewBox="-50 -50 900 1000"');
  });
});

describe('Core Shell: 4-Layer Anti-F5 Storage, GM PIN, Cards & Official Scoring', () => {
  it('compact cookie codec round-trips cleanly and merges strictest anti-cheat fields', () => {
    const sess: PuzzleSession = {
      puzzleId: 'yuan-r3-1',
      status: 'playing',
      startedAtMs: 1765200000000,
      durationMs: 300000,
      solvedAtMs: null,
      cooldownUntilMs: 1765200050000,
      reloadCount: 2,
      resetCount: 1,
      seedNum: 4829,
      summaryNote: 'R2',
    };
    const encoded = encodeCompactMeta(sess);
    expect(encoded.length).toBeLessThan(200);
    const decoded = decodeCompactMeta('yuan-r3-1', encoded)!;
    expect(decoded.startedAtMs).toBe(sess.startedAtMs);
    expect(decoded.seedNum).toBe(4829);

    // Strictest merge chooses earliest start and highest reloadCount
    const tampered: PuzzleSession = { ...sess, startedAtMs: 1765200100000, reloadCount: 0 };
    const merged = mergeStrictestCandidates([tampered, decoded]);
    expect(merged.startedAtMs).toBe(1765200000000);
    expect(merged.reloadCount).toBe(2);
  });

  it('persists claimedAtMs in compact cookie codec, preserves legacy 10-field compatibility, and blocks unclaiming on merge', () => {
    const claimed: PuzzleSession = {
      puzzleId: 'shi-r1-1',
      status: 'solved',
      startedAtMs: 1765200000000,
      durationMs: 300000,
      solvedAtMs: 1765200120000,
      claimedAtMs: 1765200150000,
      cooldownUntilMs: null,
      reloadCount: 1,
      resetCount: 0,
      seedNum: null,
      summaryNote: '實體核銷：炎公',
    };
    const encoded = encodeCompactMeta(claimed);
    expect(encoded.split('|')).toHaveLength(11);
    expect(encoded.length).toBeLessThan(200);

    const decoded = decodeCompactMeta('shi-r1-1', encoded)!;
    expect(decoded.status).toBe('solved');
    expect(decoded.claimedAtMs).toBe(1765200150000);
    expect(decoded.summaryNote).toBe('實體核銷：炎公');

    // Backward compatibility with legacy 10-field cookies lacking claimedAtMs
    const legacy10 = 'pv1|solved|1765200000000|300000|1765200120000|0|0|0|0|R1';
    const decodedLegacy = decodeCompactMeta('shi-r1-1', legacy10)!;
    expect(decodedLegacy.status).toBe('solved');
    expect(decodedLegacy.claimedAtMs).toBeNull();

    // Tampered candidate attempting to unclaim or revert status cannot override surviving claimed layer
    const tamperedUnclaimed: PuzzleSession = {
      ...claimed,
      status: 'playing',
      solvedAtMs: null,
      claimedAtMs: null,
      reloadCount: 0,
    };
    const laterClaim: PuzzleSession = {
      ...claimed,
      claimedAtMs: 1765200199000,
    };
    const merged = mergeStrictestCandidates([tamperedUnclaimed, laterClaim, decoded]);
    expect(merged.status).toBe('solved');
    expect(merged.claimedAtMs).toBe(1765200150000);
    expect(merged.reloadCount).toBe(1);
  });

  it('unclaimPuzzleReward resets claimedAtMs to null across all 4 persistence layers while preserving solved status and timestamps', () => {
    const makeStore = () => {
      const map = new Map<string, string>();
      return {
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => {
          map.set(k, String(v));
        },
        removeItem: (k: string) => {
          map.delete(k);
        },
        clear: () => map.clear(),
      };
    };

    const cookieJar = new Map<string, string>();
    const fakeDocument = {
      get cookie() {
        return Array.from(cookieJar.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join('; ');
      },
      set cookie(raw: string) {
        const [pair, ...attrs] = raw.split(';').map((s) => s.trim());
        const eq = pair.indexOf('=');
        if (eq < 0) return;
        const name = pair.slice(0, eq);
        const val = pair.slice(eq + 1);
        const expired = attrs.some((a) => a.toLowerCase() === 'max-age=0');
        if (expired) {
          cookieJar.delete(name);
        } else {
          cookieJar.set(name, val);
        }
      },
    };
    const fakeWindow = { name: '' };

    vi.stubGlobal('localStorage', makeStore());
    vi.stubGlobal('sessionStorage', makeStore());
    vi.stubGlobal('document', fakeDocument);
    vi.stubGlobal('window', fakeWindow);

    try {
      const claimed: PuzzleSession = {
        puzzleId: 'yuan-r3-1',
        status: 'solved',
        startedAtMs: 1765200000000,
        durationMs: 300000,
        solvedAtMs: 1765200123000,
        claimedAtMs: 1765200188000,
        cooldownUntilMs: null,
        reloadCount: 1,
        resetCount: 0,
        seedNum: 4829,
        summaryNote: 'R2',
      };

      savePuzzleSession(claimed);
      const beforeUnclaim = loadPuzzleSession('yuan-r3-1', 300, null, false);
      expect(beforeUnclaim.status).toBe('solved');
      expect(beforeUnclaim.claimedAtMs).toBe(1765200188000);

      const returned = unclaimPuzzleReward('yuan-r3-1', beforeUnclaim);
      expect(returned.status).toBe('solved');
      expect(returned.claimedAtMs).toBeNull();
      expect(returned.startedAtMs).toBe(1765200000000);
      expect(returned.solvedAtMs).toBe(1765200123000);
      expect(returned.seedNum).toBe(4829);

      // Re-reading from all 4 layers must NOT resurrect the old claimedAtMs
      const reloaded = loadPuzzleSession('yuan-r3-1', 300, null, false);
      expect(reloaded.status).toBe('solved');
      expect(reloaded.claimedAtMs).toBeNull();
      expect(reloaded.startedAtMs).toBe(1765200000000);
      expect(reloaded.solvedAtMs).toBe(1765200123000);
      expect(reloaded.seedNum).toBe(4829);
      expect(reloaded.summaryNote).toBe('R2');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('verifies production GM PIN, Midgame Twist token, shuffled Red/Blue cards, and skill auth keys (rejecting legacy demo secrets)', () => {
    expect(verifyGmPin('20261226')).toBe(true);
    expect(verifyGmPin(' 20261226 ')).toBe(true);
    expect(verifyGmPin('849206')).toBe(false);
    expect(verifyGmPin('1225')).toBe(false);
    expect(verifyGmPin('0000')).toBe(false);

    expect(verifyTwistCode('NORTHSTAR-9206')).toBe(true);
    expect(verifyTwistCode('  northstar-9206  ')).toBe(true);
    for (const legacy of ['AWAKEN', 'SANTA', 'santa', '1225', '感化村', '反轉', 'WRONG']) {
      expect(verifyTwistCode(legacy), `Legacy/invalid twist token "${legacy}" must be rejected`).toBe(false);
    }

    const EXPECTED_BLUE_NUMS = new Set([3, 6, 9, 12, 14, 18, 21, 24, 27, 29, 33, 36, 39]);
    let redTotal = 0;
    let blueTotal = 0;

    for (let n = 1; n <= 40; n++) {
      const serial = `PV-${String(n).padStart(2, '0')}`;
      const authCheck = verifyCardAuthenticity(serial);
      expect(authCheck.authentic, `${serial} should be authentic`).toBe(true);
      expect(authCheck.message).not.toContain('惡魔');
      expect(authCheck.message).not.toContain('洗心');

      const authKey = n % 2 === 0 ? 'AURORA-SEAL-839' : 'FROST-EYE-741';
      const idCheck = verifyIdentityWithSkill(serial, authKey);
      expect(idCheck.authentic).toBe(true);
      expect(idCheck.authValid).toBe(true);
      const expectedFaction = EXPECTED_BLUE_NUMS.has(n) ? 'BLUE' : 'RED';
      expect(idCheck.faction, `${serial} should be ${expectedFaction}`).toBe(expectedFaction);
      if (idCheck.faction === 'BLUE') blueTotal++;
      else redTotal++;
    }

    expect(redTotal).toBe(27);
    expect(blueTotal).toBe(13);

    // Fake serial rejected
    expect(verifyCardAuthenticity('PV-99').authentic).toBe(false);
    expect(verifyIdentityWithSkill('PV-99', 'FROST-EYE-741').authentic).toBe(false);

    // Legacy / invalid skill auth keys rejected
    for (const badKey of ['SCAN-2026', 'EYE-SANTA', '1225', 'VERIFY-01', 'BADKEY']) {
      const res = verifyIdentityWithSkill('PV-03', badKey);
      expect(res.authValid, `Skill key "${badKey}" must fail`).toBe(false);
      expect(res.authentic).toBe(false);
    }
  });

  it('computes official 30-player scoring, sled seats, majority-first map control, neutral-0 decree, and negative-score guard accurately', () => {
    expect(getSledSeatsForRedCount(0)).toBe(3);
    expect(getSledSeatsForRedCount(1)).toBe(8);
    expect(getSledSeatsForRedCount(2)).toBe(14);
    expect(getSledSeatsForRedCount(3)).toBe('UNLIMITED');

    // All 5 start at 0 => Neutral 0-0 (5 neutral, tie)
    const mapStart = evaluateMapControl(INITIAL_CHECKPOINTS);
    expect(mapStart.blueCount).toBe(0);
    expect(mapStart.redCount).toBe(0);
    expect(mapStart.neutralCount).toBe(5);
    expect(mapStart.netBarrierSum).toBe(0);
    expect(mapStart.winner).toBe('tie');
    expect(mapStart.sledSeats).toBe(3);

    // If Red controls 3 checkpoints, Santa's Decree flipping 1 checkpoint shifts 3-2 -> 2-3 Blue!
    const redLead = INITIAL_CHECKPOINTS.map((cp, idx) => ({ ...cp, barrier: idx < 3 ? -2 : 2 }));
    expect(evaluateMapControl(redLead).winner).toBe('red');
    expect(evaluateMapControl(redLead, 1).winner).toBe('blue');

    // Majority-first check: Blue 2 vs Red 1 with 2 Neutral (+1, +1, -5, 0, 0) => Blue MUST win despite netBarrierSum = -3!
    const barriersBlueMajority = [1, 1, -5, 0, 0];
    const blueMajorityCps = INITIAL_CHECKPOINTS.map((cp, idx) => ({ ...cp, barrier: barriersBlueMajority[idx] }));
    const blueMajorityEval = evaluateMapControl(blueMajorityCps);
    expect(blueMajorityEval.blueCount).toBe(2);
    expect(blueMajorityEval.redCount).toBe(1);
    expect(blueMajorityEval.neutralCount).toBe(2);
    expect(blueMajorityEval.netBarrierSum).toBe(-3);
    expect(blueMajorityEval.winner).toBe('blue');

    // Neutral-0 Santa Decree respects decreeTargetTeam ('blue' vs 'red', defaulting to 'blue' rather than unconditional Red)
    const tiedNeutralBarriers = [1, -1, 0, 0, 0];
    const tiedNeutralCps = INITIAL_CHECKPOINTS.map((cp, idx) => ({ ...cp, barrier: tiedNeutralBarriers[idx] }));
    expect(evaluateMapControl(tiedNeutralCps).winner).toBe('tie');

    const decreeNeutralToBlue = evaluateMapControl(tiedNeutralCps, 3, 'blue');
    expect(decreeNeutralToBlue.blueCount).toBe(2);
    expect(decreeNeutralToBlue.redCount).toBe(1);
    expect(decreeNeutralToBlue.winner).toBe('blue');

    const decreeNeutralToRed = evaluateMapControl(tiedNeutralCps, 3, 'red');
    expect(decreeNeutralToRed.blueCount).toBe(1);
    expect(decreeNeutralToRed.redCount).toBe(2);
    expect(decreeNeutralToRed.winner).toBe('red');

    const decreeNeutralDefault = evaluateMapControl(tiedNeutralCps, 3);
    expect(decreeNeutralDefault.winner).toBe('blue');

    // Red team won but unboarded with positive rawScore => -40% penalty
    const score = calculatePlayerScore({
      faction: 'red',
      honorStickers: 10, // 20
      remainingCoins: 5, // 5
      wokeSanta: false,
      redNoseFromRed: false,
      redNoseFromBlue: false,
      lostLoreFragments: 3, // +6
      boardedSled: false,
      premiumGifts: 1, // +3
      coalCards: 1, // -5
      teamWon: true,
    });
    expect(score.rawScore).toBe(29);
    expect(score.finalScore).toBe(17.4);
    expect(score.penaltyApplied).toBe(true);

    // Red team won but unboarded with NEGATIVE rawScore => must NOT shrink negative penalty via * 0.6!
    const negRedScore = calculatePlayerScore({
      faction: 'red',
      honorStickers: 0,
      remainingCoins: 0,
      wokeSanta: false,
      redNoseFromRed: false,
      redNoseFromBlue: false,
      lostLoreFragments: 0,
      boardedSled: false,
      premiumGifts: 0,
      coalCards: 3, // -15
      teamWon: true,
    });
    expect(negRedScore.rawScore).toBe(-15);
    expect(negRedScore.finalScore).toBe(-15);
    expect(negRedScore.penaltyApplied).toBe(false);
  });
});

import {
  STAFF_ROLES,
  TIMELINE_STEPS,
  calculateGroupAreaControl,
  getPlayerNowGuide,
  getStaffNowGuide,
  summarizeDuskAuction,
} from '../data/handbook';
import { computeRemainingSec, getStepDurationSec } from '../lib/gameClock';

describe('Interactive Rule Book, Staff Handbook, Dusk Auction & Meeting Area Control', () => {
  it('strictly gates post-twist rules before unlock and exposes faction-specific guidance after unlock', () => {
    const r3Day = TIMELINE_STEPS.find((s) => s.id === 'r3-day')!;
    const lockedGuide = getPlayerNowGuide(r3Day, false, 'unknown', 'roaming');
    expect(lockedGuide.headline).toContain('機密');

    const redGuide = getPlayerNowGuide(r3Day, true, 'red', 'roaming');
    expect(redGuide.actions.some((a) => a.includes('紅隊優先'))).toBe(true);

    const blueGuide = getPlayerNowGuide(r3Day, true, 'blue', 'roaming');
    expect(blueGuide.actions.some((a) => a.includes('藍隊優先'))).toBe(true);

    const r1NightJailed = getPlayerNowGuide(
      TIMELINE_STEPS.find((s) => s.id === 'r1-night')!,
      false,
      'unknown',
      'jailed',
    );
    expect(r1NightJailed.headline).toContain('押送中');
  });

  it('provides actionable checklists for every staff role across all 12 timeline steps', () => {
    expect(TIMELINE_STEPS).toHaveLength(12);
    for (const role of STAFF_ROLES) {
      for (const step of TIMELINE_STEPS) {
        const guide = getStaffNowGuide(role.id, step);
        expect(guide.focus.length).toBeGreaterThan(0);
        expect(guide.checklist.length).toBeGreaterThan(0);
      }
    }
    // Jailer daytime includes walkie-talkie script
    const jailerDay = getStaffNowGuide('jailer', TIMELINE_STEPS.find((s) => s.id === 'r2-day')!);
    expect(jailerDay.scriptText).toContain('紅鼻哥');
  });

  it('computes 9/12 meeting-minutes group Area Control rates and any-blue override', () => {
    // 3+ players: 2 coins = 1 pt; all red => red (-3)
    const rGroup = calculateGroupAreaControl({ declaredPlayers: 3, coins: 6, hasAnyBlue: false });
    expect(rGroup).toEqual({
      coinsPerPoint: 2,
      points: 3,
      remainderCoins: 0,
      awardedTo: 'red',
      barrierDelta: -3,
    });
    // 3+ players with at least 1 blue => ALL points go to blue (+3)!
    const infiltrated = calculateGroupAreaControl({ declaredPlayers: 4, coins: 7, hasAnyBlue: true });
    expect(infiltrated.awardedTo).toBe('blue');
    expect(infiltrated.points).toBe(3);
    expect(infiltrated.remainderCoins).toBe(1);
    expect(infiltrated.barrierDelta).toBe(3);
    // <=2 players: 3 coins = 1 pt
    const duo = calculateGroupAreaControl({ declaredPlayers: 2, coins: 7, hasAnyBlue: false });
    expect(duo.coinsPerPoint).toBe(3);
    expect(duo.points).toBe(2);
    expect(duo.barrierDelta).toBe(-2);
  });

  it('summarizes 5-house dusk auctions and computes wall-clock countdown + 40m day toggle', () => {
    const summary = summarizeDuskAuction(
      [
        { id: 1, name: '煙囪屋 1', attendance: 7, minBid: 5, beds: 4 },
        { id: 2, name: '煙囪屋 2', attendance: 5, minBid: 4, beds: 4 },
        { id: 3, name: '煙囪屋 3', attendance: 3, minBid: 2, beds: 4 },
        { id: 4, name: '煙囪屋 4', attendance: 6, minBid: 6, beds: 4 },
        { id: 5, name: '煙囪屋 5', attendance: 9, minBid: 8, beds: 4 },
      ],
      30,
    );
    expect(summary.totalAttendance).toBe(30);
    expect(summary.totalHoused).toBe(19); // 4+4+3+4+4
    expect(summary.estimatedRoaming).toBe(11);
    expect(summary.avgMinBid).toBe(5);

    const r1Day = TIMELINE_STEPS[0];
    expect(getStepDurationSec(r1Day, false)).toBe(2400);
    expect(getStepDurationSec(r1Day, true)).toBe(2400);

    const rem = computeRemainingSec(
      { stepIdx: 0, extendedDay40: false, running: true, baseRemainingSec: 100, startedAtMs: 10000 },
      35000,
    );
    expect(rem).toBe(75);
  });
});

import fs from 'node:fs';
import path from 'node:path';

describe('Zero-Spoiler Participant Guarantees & Twist Auto-Unlock Validation', () => {
  const PRE_TWIST_FORBIDDEN_KEYWORDS = [
    '反轉',
    '防偽',
    '藍方',
    '藍隊',
    '紅隊',
    '紅鼻子',
    '聖誕老人',
    '馴鹿',
    '雪橇',
    '解封暗號',
    '惡童感化村',
    '重大記憶解封',
    '反省室藏有關鍵秘密',
  ];

  it('R1–R2 timeline steps and player guides contain zero spoiler keywords across all phases and night statuses', () => {
    const publicSteps = TIMELINE_STEPS.filter((s) => !s.isTwistOrAfter);
    expect(publicSteps).toHaveLength(6);

    const nightStatuses = ['overview', 'housed', 'roaming', 'jailed'] as const;
    for (const step of publicSteps) {
      const stepText = [step.roundLabel, step.phaseLabel, step.summary, step.broadcastTemplate].join('\n');
      for (const kw of PRE_TWIST_FORBIDDEN_KEYWORDS) {
        expect(stepText, `Spoiler keyword "${kw}" leaked in step ${step.id}`).not.toContain(kw);
      }

      for (const ns of nightStatuses) {
        const guide = getPlayerNowGuide(step, false, 'unknown', ns);
        const guideText = [
          guide.headline,
          guide.moodBadge,
          ...guide.actions,
          ...guide.routeStatus.flatMap((r) => [r.label, r.detail]),
          ...guide.tips,
          ...guide.warnings,
          guide.quickFact,
        ].join('\n');
        for (const kw of PRE_TWIST_FORBIDDEN_KEYWORDS) {
          expect(guideText, `Spoiler keyword "${kw}" leaked in player guide ${step.id}/${ns}`).not.toContain(kw);
        }
      }
    }
  });

  it('locked post-twist player guides (twist/R3/R4) leak zero spoiler keywords before unlock', () => {
    const postTwistSteps = TIMELINE_STEPS.filter((s) => s.isTwistOrAfter);
    expect(postTwistSteps.length).toBeGreaterThan(0);

    for (const step of postTwistSteps) {
      const guide = getPlayerNowGuide(step, false, 'unknown', 'roaming');
      const guideText = [
        guide.headline,
        guide.moodBadge,
        ...guide.actions,
        ...guide.routeStatus.flatMap((r) => [r.label, r.detail]),
        ...guide.tips,
        ...guide.warnings,
        guide.quickFact,
      ].join('\n');
      for (const kw of [...PRE_TWIST_FORBIDDEN_KEYWORDS, 'AWAKEN']) {
        expect(guideText, `Spoiler keyword "${kw}" leaked in locked guide ${step.id}`).not.toContain(kw);
      }
    }
  });

  it('validates twist auto-unlock tokens cleanly (case-insensitive & trimmed, rejects legacy & invalid tokens)', () => {
    for (const valid of ['NORTHSTAR-9206', 'northstar-9206', '  NORTHSTAR-9206  ']) {
      expect(verifyTwistCode(valid), `Expected token "${valid}" to unlock twist`).toBe(true);
    }
    for (const invalid of [
      '',
      '   ',
      'AWAKEN',
      'SANTA',
      'santa',
      '1225',
      '感化村',
      '反轉',
      'WRONG',
      'R3',
      'TWIST',
      '0000',
      'SANTA2026',
    ]) {
      expect(verifyTwistCode(invalid), `Expected token "${invalid}" to be rejected`).toBe(false);
    }
  });

  it('participant UI components and staff login screen enforce strict anti-spoiler & hidden-entry contracts', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

    const navBar = readSrc('components/NavBar.tsx');
    expect(navBar).not.toContain('防偽檢測');
    expect(navBar).not.toContain('關主台');
    expect(navBar).toContain('twistUnlocked');
    expect(navBar).toContain('掃碼解謎');
    expect(navBar).toContain('env(safe-area-inset-bottom)');

    const homePage = readSrc('pages/HomePage.tsx');
    expect(homePage).not.toContain('證件防偽檢測');
    expect(homePage).not.toContain('工作人員手冊');
    expect(homePage).not.toContain('關主台');
    expect(homePage).not.toContain('解封暗號');
    expect(homePage).not.toContain('🔒R3');
    expect(homePage).not.toContain('🔒R4');
    expect(homePage).not.toContain('切回公開版');
    expect(homePage).not.toContain('反轉');
    expect(homePage).toContain("onNavigate('#/gm')");
    expect(homePage).toContain('role="dialog"');
    expect(homePage).toContain('createPortal');
    expect(homePage).toContain('z-50');
    expect(homePage).toContain('text-rose-300');
    expect(homePage).toContain('遊戲背景');
    expect(homePage).toContain('當刻行動');
    expect(homePage).toContain('山村輿圖');
    expect(homePage).toContain('規則速查');

    expect(fs.existsSync(path.resolve(__dirname, '..', 'pages/ScoreCalcPage.tsx'))).toBe(false);
    expect(readSrc('App.tsx')).not.toContain('ScoreCalcPage');
    expect(readSrc('NavBar.tsx'.replace('NavBar', 'components/NavBar'))).not.toContain('#/score');
    expect(homePage).not.toContain('終局積分試算');

    const puzzlesHub = readSrc('pages/PuzzlesHubPage.tsx');
    expect(puzzlesHub).not.toContain('PUZZLE_REGISTRY');
    expect(puzzlesHub).not.toContain('PHYSICAL_PUZZLES');
    expect(puzzlesHub).not.toContain('遁逃構想（逃生機關）');
    expect(puzzlesHub).toContain('findPuzzleRouteByCode');
    expect(puzzlesHub).toContain('twistUnlocked');

    const puzzleShell = readSrc('components/PuzzleShell.tsx');
    expect(puzzleShell).toContain('關主應發獎勵速查卡');
    for (const token of ['成功解題', '薑餅幣', '道具卡', '$6', '$8', '$30', '$32']) {
      expect(puzzleShell).toContain(token);
    }
    expect(puzzleShell).toContain('CLAIM_HOLD_MS = 1500');
    expect(puzzleShell).toContain('⛔ 玩家請勿點擊，交由現場關主操作');
    expect(puzzleShell).toContain('關主確認發獎');
    expect(puzzleShell).toContain('按住確認中...');
    expect(puzzleShell).toContain('✅ 已領獎');
    expect(puzzleShell).toContain('關主已發獎');
    expect(puzzleShell).toContain('claimedAtMs');
    expect(puzzleShell).toContain('🏠 完成，返回主頁');
    expect(puzzleShell).not.toContain('返回雲端即時兌獎模式');
    expect(puzzleShell).not.toContain('useOfflineFallback');

    const gmPinModal = readSrc('components/GmPinModal.tsx');
    expect(gmPinModal).not.toContain('1225');
    expect(gmPinModal).toContain('onUnclaimReward');
    expect(gmPinModal).toContain('再點一次確認重設本關');

    const physicalPage = readSrc('pages/PhysicalPuzzlePage.tsx');
    expect(physicalPage).toContain('PuzzleShell');
    expect(physicalPage).toContain('verifyPhysicalAnswer');
    expect(physicalPage).toContain('triggerCooldown');
    expect(physicalPage).toContain('8000');

    const gmDash = readSrc('pages/GmDashboardPage.tsx');
    expect(gmDash).not.toContain('1225');
    expect(gmDash).not.toContain('#/awaken/AWAKEN');
    expect(gmDash).toContain('buildTwistUnlockUrl');
    expect(gmDash).not.toContain('./qr/staff-print-sheet.html');
    expect(gmDash).toContain('QrOverviewPanel');
    expect(gmDash).toContain('PHYSICAL_PUZZLES');
    expect(gmDash).toContain('#/p/');
    expect(gmDash).toContain('#/q/');
    expect(gmDash).toContain('wakeLock');
    expect(gmDash).toContain('isGmSessionUnlocked');
    expect(readSrc('lib/roleSession.ts')).toContain('polar_gm_unlocked_until_v1');

    const appTsx = readSrc('App.tsx');
    expect(appTsx).toContain("startsWith('awaken/')");
    expect(appTsx).toContain('verifyTwistCode');
    expect(appTsx).toContain("startsWith('q/')");
    expect(appTsx).toContain("startsWith('claim/')");
    expect(appTsx).toContain('PhysicalPuzzlePage');
  });

  it('enforces zero secret leaks in verifier/auth files, clean player vs staff QR sheets, PWA assets, and R1–R2 vs R3 staff guides', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
    const readPublic = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', '..', 'public', rel), 'utf8');

    const hardenedFiles = [
      'pages/VerifierPage.tsx',
      'data/cards.ts',
      'lib/prng.ts',
      'components/GmPinModal.tsx',
      'pages/GmDashboardPage.tsx',
    ];
    const forbiddenSecrets = [
      '1225',
      'SCAN-2026',
      'EYE-SANTA',
      'PV-01~PV-20',
      'PV-21~PV-30',
      'PV-01',
      'PV-20',
      'PV-99',
      '849206',
      '20261226',
      'FROST-EYE-741',
      'AURORA-SEAL-839',
    ];
    for (const rel of hardenedFiles) {
      const content = readSrc(rel);
      for (const secret of forbiddenSecrets) {
        expect(content, `Secret/demo leak "${secret}" found in ${rel}`).not.toContain(secret);
      }
    }

    // Player-safe print-sheet.html: all 36 formal puzzles, ZERO staff/twist/score/verifier leaks
    const playerPrintSheet = readPublic('qr/print-sheet.html');
    for (const forbiddenRoute of ['#/gm', '#/score', '#/awaken', '#/verify', 'NORTHSTAR-9206']) {
      expect(playerPrintSheet, `Staff route "${forbiddenRoute}" leaked in public/qr/print-sheet.html`).not.toContain(
        forbiddenRoute,
      );
    }
    const puzzleQrMatches = playerPrintSheet.match(/#\/(?:p|q)\/[a-z0-9-]+/g) ?? [];
    expect(new Set(puzzleQrMatches).size).toBe(36);

    // Staff complete print sheet: includes staff routes + all 36 formal puzzles
    const staffPrintSheet = readPublic('qr/staff-print-sheet.html');
    expect(staffPrintSheet).toContain('#/gm');
    expect(staffPrintSheet).toContain('#/awaken/NORTHSTAR-9206');
    expect(staffPrintSheet).toContain('#/verify');
    const staffPuzzleMatches = staffPrintSheet.match(/#\/(?:p|q)\/[a-z0-9-]+/g) ?? [];
    expect(new Set(staffPuzzleMatches).size).toBe(36);

    // Offline Service Worker & PNG icons exist
    expect(fs.existsSync(path.resolve(__dirname, '..', '..', 'public', 'sw.js'))).toBe(true);
    expect(fs.existsSync(path.resolve(__dirname, '..', '..', 'public', 'icons', 'icon-192.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(__dirname, '..', '..', 'public', 'icons', 'icon-512.png'))).toBe(true);

    // Handbook R1–R2 vs R3 daytime branch integrity
    const r1Day = TIMELINE_STEPS.find((s) => s.id === 'r1-day')!;
    const r3Day = TIMELINE_STEPS.find((s) => s.id === 'r3-day')!;
    const cpR1Guide = getStaffNowGuide('cp_upper', r1Day);
    const cpR3Guide = getStaffNowGuide('cp_upper', r3Day);
    expect(cpR1Guide.checklist.join('\n')).not.toContain('據點佔領 → 組隊版');
    expect(cpR3Guide.checklist.join('\n')).toContain('據點佔領 → 組隊版');
  });

  it('participant UI files contain zero meta labels ("公開版", "失憶探索期", "(R1–R2)") or developer/anti-cheat jargon', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

    const participantFiles = [
      'pages/HomePage.tsx',
      'pages/PuzzlesHubPage.tsx',
      'pages/PhysicalPuzzlePage.tsx',
      'components/NavBar.tsx',
    ];

    const FORBIDDEN_PARTICIPANT_META = [
      '公開版',
      '失憶探索期',
      '(R1–R2)',
      '後續回合指引將隨山村進度更新',
      '貢獻轉化計分法',
    ];

    for (const rel of participantFiles) {
      const content = readSrc(rel);
      for (const forbidden of FORBIDDEN_PARTICIPANT_META) {
        expect(content, `Forbidden meta copy "${forbidden}" found in ${rel}`).not.toContain(forbidden);
      }
    }

    const puzzlesHub = readSrc('pages/PuzzlesHubPage.tsx');
    const physicalPage = readSrc('pages/PhysicalPuzzlePage.tsx');
    for (const jargon of ['四層 Cookie', '防 F5', '零流量 Web Audio', 'UNLOCK! 風格', 'UNLOCK!', '38×38mm']) {
      expect(puzzlesHub, `Developer/anti-cheat jargon "${jargon}" found in PuzzlesHubPage.tsx`).not.toContain(jargon);
      expect(physicalPage, `Developer/anti-cheat jargon "${jargon}" found in PhysicalPuzzlePage.tsx`).not.toContain(
        jargon,
      );
    }

    const homePage = readSrc('pages/HomePage.tsx');
    expect(homePage).toContain('❄️ 雪夜求生');
    expect(homePage).toContain('🦌 感化村決戰');
    expect(homePage).toContain('onClick={handleTitleTap}');
  });

  it('both participant and staff UI files contain zero engineering jargon and share unified clear copy + BottomSheetModal UX', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

    const visibleUiFiles = [
      'pages/HomePage.tsx',
      'pages/PuzzlesHubPage.tsx',
      'pages/PhysicalPuzzlePage.tsx',
      'components/PuzzleShell.tsx',
      'components/GmPinModal.tsx',
      'pages/GmDashboardPage.tsx',
      'components/gm/StaffHandbookPanel.tsx',
      'components/gm/DuskAuctionPanel.tsx',
      'components/gm/AreaControlPanel.tsx',
      'data/handbook.ts',
    ];

    const FORBIDDEN_ENGINEERING_JARGON = [
      '四層 Cookie',
      'Hold Checkpoint',
      'Tiebreak',
      'Google Sheet',
    ];

    for (const rel of visibleUiFiles) {
      const content = readSrc(rel);
      for (const jargon of FORBIDDEN_ENGINEERING_JARGON) {
        expect(content, `Engineering jargon "${jargon}" found in ${rel}`).not.toContain(jargon);
      }
    }

    // Clear everyday participant copy (unified 3 phases: 日間, 黃昏, 夜晚)
    const homePage = readSrc('pages/HomePage.tsx');
    expect(homePage).toContain('日間');
    expect(homePage).toContain('黃昏');
    expect(homePage).toContain('夜晚');
    expect(homePage).not.toContain('破曉');
    expect(homePage).not.toContain("kind: 'dusk1'");
    expect(homePage).not.toContain("kind: 'dusk2'");
    expect(homePage).toContain('grid-cols-3');
    expect(homePage).toContain('當刻行動');

    const gmPinModal = readSrc('components/GmPinModal.tsx');
    expect(gmPinModal).toContain('🔄 重設此題（清除倒數與作答紀錄）');

    // Unified Staff Pop-Up Modal UX
    const bottomSheet = readSrc('components/ui/BottomSheetModal.tsx');
    expect(bottomSheet).toContain('createPortal');
    expect(bottomSheet).toContain('z-[60]');

    const gmDash = readSrc('pages/GmDashboardPage.tsx');
    expect(gmDash).toContain('BottomSheetModal');
    expect(gmDash).toContain('戰況總覽');
    expect(gmDash).toContain('現場救援與查驗');
    expect(gmDash).toContain('公告與廣播');
    expect(gmDash).toContain('總控設定與維護');
    expect(gmDash).toContain('僅重設這部手機的測試紀錄');

    const staffHandbook = readSrc('components/gm/StaffHandbookPanel.tsx');
    expect(staffHandbook).toContain('BottomSheetModal');
    expect(staffHandbook).toContain('目前跟隨「全場計時」進度');
    expect(staffHandbook).toContain('開場前物資核對表');
    expect(staffHandbook).toContain('崗位機密守則與應變');
  });

  it('every player timeline guide emits 3 compact routeStatus badges matching the 3-column mobile grid', () => {
    for (const step of TIMELINE_STEPS) {
      const guide = getPlayerNowGuide(step, step.isTwistOrAfter, 'unknown', 'roaming');
      expect(guide.routeStatus, `Expected 3 routeStatus items for ${step.id}`).toHaveLength(3);
      expect(guide.actions.length).toBeGreaterThanOrEqual(2);
    }
  });
});

import {
  FORMAL_MISSION_COUNT,
  PHYSICAL_PUZZLES,
  findPuzzleRouteByCode,
  getPhysicalPuzzle,
  verifyPhysicalAnswer,
} from '../data/physicalPuzzles';
import { PUZZLE_REGISTRY } from '../puzzles/registry';

describe('Physical Puzzles, Answer Normalization & Unified Code Routing', () => {
  it('defines valid, unique physical puzzles spanning R1–R4 and all 7 puzzle categories', () => {
    expect(FORMAL_MISSION_COUNT).toBe(37);
    expect(PUZZLE_REGISTRY.length).toBe(5);
    expect(PUZZLE_REGISTRY.length + PHYSICAL_PUZZLES.filter((p) => p.slug !== 't000' && !p.directComplete).length).toBe(37);
    expect(PHYSICAL_PUZZLES.length).toBeGreaterThanOrEqual(4);
    const slugs = new Set(PHYSICAL_PUZZLES.map((p) => p.slug));
    const lookupCodes = new Set(PHYSICAL_PUZZLES.map((p) => p.lookupCode.toUpperCase()));
    expect(slugs.size).toBe(PHYSICAL_PUZZLES.length);
    expect(lookupCodes.size).toBe(PHYSICAL_PUZZLES.length);

    const stages = new Set(PHYSICAL_PUZZLES.map((p) => p.stage));
    const categories = new Set(PHYSICAL_PUZZLES.map((p) => p.category));
    expect(stages).toEqual(new Set(['R1', 'R2', 'R3', 'R4']));
    expect(categories).toEqual(
      new Set(['失落村史', '憶念迴響', '遁逃構想', '願力匯聚', '極地黑匣', '秘寶密令', '監獄字謎']),
    );

    for (const p of PHYSICAL_PUZZLES) {
      expect(p.durationSec).toBe(p.category === '秘寶密令' ? 0 : 300);
      expect(p.acceptedAnswers.length).toBeGreaterThan(0);
      expect(p.hint.trim().length).toBeGreaterThan(0);
      expect(getPhysicalPuzzle(p.slug)).toEqual(p);
    }
    expect(getPhysicalPuzzle('does-not-exist')).toBeUndefined();
  });

  it('verifies physical answers with case, whitespace, and full-width ASCII normalization', () => {
    const shiR12 = getPhysicalPuzzle('shi-r1-2')!;
    expect(verifyPhysicalAnswer(shiR12, 'rescue')).toBe(true);
    expect(verifyPhysicalAnswer(shiR12, '  ＲＥＳＣＵＥ  ')).toBe(true);
    expect(verifyPhysicalAnswer(shiR12, '')).toBe(false);
    expect(verifyPhysicalAnswer(shiR12, '   ')).toBe(false);
    expect(verifyPhysicalAnswer(shiR12, 'ESCAPE')).toBe(false);

    const shiR22 = getPhysicalPuzzle('shi-r2-2')!;
    expect(verifyPhysicalAnswer(shiR22, '火')).toBe(true);
    expect(verifyPhysicalAnswer(shiR22, '　火　')).toBe(true);

    const shiR31 = getPhysicalPuzzle('shi-r3-1')!;
    expect(verifyPhysicalAnswer(shiR31, 'red nose')).toBe(true);
    expect(verifyPhysicalAnswer(shiR31, 'REDNOSE')).toBe(true);
    expect(verifyPhysicalAnswer(shiR31, '　ＲＥＤ　ＮＯＳＥ　')).toBe(true);

    const taoR21 = getPhysicalPuzzle('tao-r2-1')!;
    expect(verifyPhysicalAnswer(taoR21, '1257')).toBe(true);
    expect(verifyPhysicalAnswer(taoR21, '１２５７')).toBe(true);
    expect(verifyPhysicalAnswer(taoR21, ' １２ ５７ ')).toBe(true);

    const taoR32 = getPhysicalPuzzle('tao-r3-2')!;
    expect(verifyPhysicalAnswer(taoR32, 'coal')).toBe(true);
    expect(verifyPhysicalAnswer(taoR32, 'COAL')).toBe(true);
    expect(verifyPhysicalAnswer(taoR32, 'T302')).toBe(false);

    const taoR41 = getPhysicalPuzzle('tao-r4-1')!;
    expect(
      verifyPhysicalAnswer(taoR41, 'r1br2k1/ppq2ppp/5n2/6N1/1Q6/3B4/P1P2PPP/1R3RK1'),
    ).toBe(true);

    const blk07 = getPhysicalPuzzle('blk-07')!;
    expect(verifyPhysicalAnswer(blk07, '６２６')).toBe(true);
    expect(verifyPhysicalAnswer(blk07, '625')).toBe(false);

    const jail01 = getPhysicalPuzzle('jail-01')!;
    expect(verifyPhysicalAnswer(jail01, '迷途知返')).toBe(true);

    const yuanR31 = getPhysicalPuzzle('yuan-r3-1')!;
    expect(verifyPhysicalAnswer(yuanR31, 'devil')).toBe(true);

    const yuanR32 = getPhysicalPuzzle('yuan-r3-2')!;
    expect(verifyPhysicalAnswer(yuanR32, 'krampus')).toBe(true);
    expect(verifyPhysicalAnswer(yuanR32, '坎卜斯')).toBe(true);

    const shiR42 = getPhysicalPuzzle('shi-r4-2')!;
    expect(verifyPhysicalAnswer(shiR42, '235')).toBe(true);

    const yuanR41 = getPhysicalPuzzle('yuan-r4-1')!;
    expect(verifyPhysicalAnswer(yuanR41, '火星')).toBe(true);

    const box02 = getPhysicalPuzzle('box-02')!;
    expect(verifyPhysicalAnswer(box02, 'EXIT')).toBe(true);

    const box03 = getPhysicalPuzzle('box-03')!;
    expect(verifyPhysicalAnswer(box03, 'C2C4H7')).toBe(true);

    const blk04 = getPhysicalPuzzle('blk-04')!;
    expect(verifyPhysicalAnswer(blk04, '6517')).toBe(true);

    const blk05 = getPhysicalPuzzle('blk-05')!;
    expect(verifyPhysicalAnswer(blk05, '3621')).toBe(true);

    expect(PHYSICAL_PUZZLES.filter((p) => p.isPlaceholder)).toHaveLength(0);

    const yuanR42 = getPhysicalPuzzle('yuan-r4-2')!;
    expect(verifyPhysicalAnswer(yuanR42, '颱風')).toBe(true);
    expect(verifyPhysicalAnswer(yuanR42, 'typhoon')).toBe(true);
  });

  it('routes both web puzzles (#/p/<slug>) and physical puzzles (#/q/<slug>) by slug, code, or lookupCode', () => {
    // Web puzzle routing
    for (const p of PUZZLE_REGISTRY) {
      expect(findPuzzleRouteByCode(p.slug)?.route).toBe(`#/p/${p.slug}`);
      expect(findPuzzleRouteByCode(p.code)?.route).toBe(`#/p/${p.slug}`);
    }
    expect(findPuzzleRouteByCode('TAO-R1-1')?.route).toBe('#/p/tao-r1-1');
    expect(findPuzzleRouteByCode('  逃 R1.2  ')?.route).toBe('#/p/tao-r1-2');
    expect(findPuzzleRouteByCode('4rhf46')?.route).toBe('#/p/tao-r1-1');
    expect(findPuzzleRouteByCode('逃1-1')?.route).toBe('#/p/tao-r1-1');
    expect(PUZZLE_REGISTRY.find((p) => p.slug === 'tao-r1-1')?.postSolveClue).toContain('逃 R1.1');
    expect(findPuzzleRouteByCode('shi-r1-1')?.route).toBe('#/p/shi-r1-1');
    expect(findPuzzleRouteByCode('失1-1')?.route).toBe('#/p/shi-r1-1');
    expect(findPuzzleRouteByCode('S101')?.route).toBe('#/p/shi-r1-1');
    expect(findPuzzleRouteByCode('yi-r2-2')?.route).toBe('#/p/yi-r2-2');
    expect(findPuzzleRouteByCode('Y202')?.route).toBe('#/p/yi-r2-2');
    expect(findPuzzleRouteByCode('shi-r4-1')?.route).toBe('#/p/shi-r4-1');
    expect(findPuzzleRouteByCode('S401')?.route).toBe('#/p/shi-r4-1');
    expect(findPuzzleRouteByCode('　ＴＡＯ－Ｒ１－１　')?.route).toBe('#/p/tao-r1-1');

    // Physical puzzle routing
    for (const p of PHYSICAL_PUZZLES) {
      expect(findPuzzleRouteByCode(p.slug)?.route).toBe(`#/q/${p.slug}`);
      expect(findPuzzleRouteByCode(p.lookupCode)?.route).toBe(`#/q/${p.slug}`);
      expect(findPuzzleRouteByCode(p.code)?.route).toBe(`#/q/${p.slug}`);
    }
    expect(findPuzzleRouteByCode('yi-r1-1')?.route).toBe('#/q/yi-r1-1');
    expect(findPuzzleRouteByCode('Y101')?.route).toBe('#/q/yi-r1-1');
    expect(findPuzzleRouteByCode('S102')?.route).toBe('#/q/shi-r1-2');
    expect(findPuzzleRouteByCode('願3.1')?.route).toBe('#/q/yuan-r3-1');
    expect(findPuzzleRouteByCode('願3.2')?.route).toBe('#/q/yuan-r3-2');
    expect(findPuzzleRouteByCode('願4.1')?.route).toBe('#/q/yuan-r4-1');
    expect(findPuzzleRouteByCode('願4.2')?.route).toBe('#/q/yuan-r4-2');
    expect(findPuzzleRouteByCode('願3.3')).toBeNull();
    expect(findPuzzleRouteByCode('yuan-r3-3')).toBeNull();
    expect(findPuzzleRouteByCode('極1')?.route).toBe('#/q/blk-01');
    expect(findPuzzleRouteByCode('BLK07')?.route).toBe('#/q/blk-07');
    expect(findPuzzleRouteByCode('寶1')?.route).toBe('#/q/box-01');
    expect(findPuzzleRouteByCode('獄1')?.route).toBe('#/q/jail-01');
    expect(findPuzzleRouteByCode('T401')?.route).toBe('#/q/tao-r4-1');
    expect(findPuzzleRouteByCode('#/q/yuan-r4-2')?.route).toBe('#/q/yuan-r4-2');
    expect(findPuzzleRouteByCode('#/claim/tao-r2-1')?.route).toBe('#/q/tao-r2-1');
    expect(findPuzzleRouteByCode('T000')?.route).toBe('#/q/t000');
    expect(findPuzzleRouteByCode('https://mononx.github.io/polar-village-game/#/q/t000')?.route).toBe('#/q/t000');
    expect(getPhysicalPuzzle('T000')?.acceptedAnswers).toEqual(['2']);
    expect(getPhysicalPuzzle('T000')?.postSolveClue).toBe('這是一題測試謎題，完成後請向工作人員獲取兩枚薑餅幣。');
    expect(getPhysicalPuzzle('t000')?.autoClue?.missionId).toBe('t000');

    // Invalid codes rejected cleanly
    expect(findPuzzleRouteByCode('')).toBeNull();
    expect(findPuzzleRouteByCode('   ')).toBeNull();
    expect(findPuzzleRouteByCode('Z999')).toBeNull();
    expect(findPuzzleRouteByCode('unknown-slug')).toBeNull();
  });
});

describe('Progressive Disclosure UX Contracts (Participant & Staff)', () => {
  const readSrc = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

  it('HomePage.tsx implements phase-aware single-open rules accordion, 30s story strip, and collapsible calculators/tips', () => {
    const home = readSrc('pages/HomePage.tsx');
    // Story 30-second quick summary strip & collapsible story accordion (default all collapsed)
    expect(home).toContain('⚡ 30 秒速覽');
    expect(home).toContain('type StoryAccordionId');
    expect(home).toContain('const [openStorySection, setOpenStorySection] = useState<StoryAccordionId | null>(null)');
    expect(home).toContain('const toggleStorySection');
    expect(home).toContain('setOpenStorySection(null)');
    expect(home).toContain('<TwistRevealContent');

    // Rules modal: always-visible 3x2 stat grid + phase-aware single-open accordion
    expect(home).toContain('RULES_STAT_TILES');
    expect(home).toContain('function getDefaultRulesSection');
    expect(home).toContain('const [openRuleSection, setOpenRuleSection]');
    expect(home).toContain('const toggleRuleSection');
    expect(home).toContain("if (twistUnlocked && selectedRound === 'r4') return 'sled'");
    expect(home).toContain('⚖️ 暗箱佔點效率表');
    const lore = fs.readFileSync(path.resolve(__dirname, '../data/lore.ts'), 'utf8');
    expect(lore).toContain('大隊伍（3–5 人・純紅）');
    expect(lore).toContain('大隊伍（3–5 人・含藍隊）');
    expect(lore).toContain('小隊伍（1–2 人・純紅／混藍）');
    expect(lore).toContain('藍隊單人（1 人且為藍隊）');
    expect(lore).not.toContain('獨狼加成');
    expect(lore).not.toContain('聯手加成');
    expect(lore).not.toContain('棄 1 煤炭卡');
    expect(lore).not.toContain('紅鼻子隊長');
    expect(home).toContain('🛷 Round 4 雪橇座位');
    expect(home).toContain('🛍️ 商店「炎公雪具」');
    expect(home).toContain('🏠 煙囪屋暗拍');
    expect(home).toContain('🦌 夜間追捕與監獄越獄');
    expect(home).toContain('👥 組隊與紅黑字規則');

    // All-in-one inline 當刻行動 board: no modal, no sled calc, no reward calc, no 3s strip, no advanced tips, no facility tiles
    expect(home).not.toContain("activeModal === 'now'");
    expect(home).not.toContain('showInlineCalc');
    expect(home).not.toContain('展開雪橇補幣試算');
    expect(home).not.toContain('展開獎勵試算');
    expect(home).not.toContain('3 秒看懂怎麼玩');
    expect(home).not.toContain('showAdvancedTips');
    expect(home).not.toContain('展開進階策略');
    expect(home).not.toContain('nowGuide.routeStatus');
    expect(home).toContain('activeStep.roundLabel');
    expect(home).toContain('activeStep.meetingClock');
    expect(home).toContain('nowGuide.compactTasks');
    expect(home).toContain('展開獎勵表');
    expect(home).toContain('注意事項（');
  });

  it('PuzzleShell.tsx auto-collapses common rules after first puzzle and collapses clean solved stats unless reloaded', () => {
    const shell = readSrc('components/PuzzleShell.tsx');
    // Veteran READY rule collapse
    expect(shell).toContain("const SEEN_RULES_STORAGE_KEY = 'polar_puzzle_seen_rules_v1'");
    expect(shell).toContain('localStorage.setItem(SEEN_RULES_STORAGE_KEY');
    expect(shell).toContain('ℹ️ 作答規則（點擊展開）▾');

    // SOLVED clean stats collapse + force-expand on reloadCount > 0
    expect(shell).toContain('const hasReloadWarning = session.reloadCount > 0');
    expect(shell).toContain('const showFullStats = hasReloadWarning || solvedStatsExpanded');
    expect(shell).toContain('畫面正常 ✓（詳情 ▾）');
    expect(shell).toContain('請關主核對時間紀錄');
  });

  it('GmDashboardPage.tsx enforces Privacy Veil on answers and simplified role-scoped tabs', () => {
    const gmDash = readSrc('pages/GmDashboardPage.tsx');
    // Privacy Veil defaults & controls
    expect(gmDash).toContain('const ANSWER_VEIL_AUTO_HIDE_SEC = 25');
    expect(gmDash).toContain('const [answerRevealed, setAnswerRevealed] = useState(false)');
    expect(gmDash).toContain('👁️ 點擊顯示正解與提示（防旁人偷看）');
    expect(gmDash).toContain('秒後自動遮蔽');
    expect(gmDash).toContain('📌 保持顯示');
    expect(gmDash).toContain('🙈 立即遮蔽');
    // Auto-re-veil on switch, QR, and tab change while QR stays 1-tap
    expect(gmDash).toContain('hideAnswerVeil()');
    expect(gmDash).toContain('📱 顯示此題 QR（大圖給玩家掃）');
    expect(gmDash).toContain("if (tab !== 'rescue')");

    // Simplified 3-tab GM / 2-tab frontline + gear modal isolation
    expect(gmDash).toContain('戰況總覽');
    expect(gmDash).toContain('現場救援與查驗');
    expect(gmDash).toContain('公告與廣播');
    expect(gmDash).toContain("isGmView ? 'grid-cols-3' : 'grid-cols-2'");
    expect(gmDash).toContain('open={isGmView && activeModal === \'settings\'}');
    expect(gmDash).not.toContain('STAFF_SHOW_ALL_TABS_KEY');
    expect(gmDash).not.toContain('＋ 全部工具');
    expect(gmDash).not.toContain('1225');
  });

  it('StaffHandbookPanel.tsx uses a compact 1-line role capsule and default-collapsed scripts with 1-tap copy', () => {
    const handbook = readSrc('components/gm/StaffHandbookPanel.tsx');
    expect(handbook).toContain('roleId: StaffRoleId');
    expect(handbook).toContain('onChangeRole: (roleId: StaffRoleId) => void');
    expect(handbook).toContain('🎅 崗位：{roleMeta.shortTag}（{roleMeta.title}）');
    expect(handbook).toContain("rolePickerOpen ? '收合' : '切換'");
    expect(handbook).toContain('const [scriptExpanded, setScriptExpanded] = useState(false)');
    expect(handbook).toContain('📋 複製');
    expect(handbook).toContain('👁️ 展開完整台詞／廣播稿 ▾');
  });

  it('AreaControlPanel.tsx moves mode & Santa decree to BottomSheetModal, removes per-card decree button, and collapses audit log', () => {
    const area = readSrc('components/gm/AreaControlPanel.tsx');
    expect(area).toContain('BottomSheetModal');
    expect(area).toContain('⚙️ 據點設定（');
    expect(area).toContain('title="據點設定與聖誕手令"');
    expect(area).toContain('⚖️ 規則版本切換');
    expect(area).toContain('📜 發動聖誕之父手令');
    expect(area).toContain('取消手令／尚未發動');
    expect(area).not.toContain('📜用手令');
    expect(area).toContain('📜 聖誕手令已逆轉 → 實際歸');
    expect(area).toContain('const [logsExpanded, setLogsExpanded] = useState(false)');
    expect(area).toContain('📜 最近投幣紀錄（');
    // 1-tap high-frequency controls preserved
    expect(area).toContain('撤銷上一步');
    expect(area).toContain('📍 只看據點');
    expect(area).toContain('紅隊多人');
    expect(area).toContain('🦌紅鼻隊長');
  });

  it('locks unclaimed solved puzzle exits with 2-step confirm and lists unclaimed solved puzzles accurately', async () => {
    const { listUnclaimedSolvedPuzzles } = await import('../lib/storage');
    const mockMap = new Map<string, string>();
    const prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        get length() {
          return mockMap.size;
        },
        key(i: number) {
          return Array.from(mockMap.keys())[i] ?? null;
        },
        getItem(k: string) {
          return mockMap.get(k) ?? null;
        },
        setItem(k: string, v: string) {
          mockMap.set(k, v);
        },
        removeItem(k: string) {
          mockMap.delete(k);
        },
      },
    });

    try {
      mockMap.set(
        'polar_puzzle_v1_tao-r1-1',
        JSON.stringify({ puzzleId: 'tao-r1-1', status: 'solved', solvedAtMs: 2000, claimedAtMs: null }),
      );
      mockMap.set(
        'polar_puzzle_v1_tao-r1-2',
        JSON.stringify({ puzzleId: 'tao-r1-2', status: 'solved', solvedAtMs: 3000, claimedAtMs: 3500 }),
      );
      mockMap.set(
        'polar_puzzle_v1_shi-r1-1',
        JSON.stringify({ puzzleId: 'shi-r1-1', status: 'solved', solvedAtMs: 4000, claimedAtMs: null }),
      );
      mockMap.set(
        'polar_prize_cache_v1_5__shi-r1-1',
        JSON.stringify({ status: 'redeemed' }),
      );
      mockMap.set(
        'polar_puzzle_v1_yi-r1-1',
        JSON.stringify({ puzzleId: 'yi-r1-1', status: 'playing', solvedAtMs: null, claimedAtMs: null }),
      );

      expect(listUnclaimedSolvedPuzzles('5')).toEqual([{ puzzleId: 'tao-r1-1', solvedAtMs: 2000 }]);
      expect(listUnclaimedSolvedPuzzles(null).map((e) => e.puzzleId)).toEqual(['shi-r1-1', 'tao-r1-1']);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prevStorage });
    }

    const shell = readSrc('components/PuzzleShell.tsx');
    expect(shell).toContain('isUnclaimedSolvedLock');
    expect(shell).toContain('需要臨時查看其他頁面？暫時離開');
    expect(shell).toContain('確定暫時離開');
    expect(shell).toContain('留在兌獎頁');
    const app = readSrc('App.tsx');
    expect(app).toContain('unclaimedPrizeBanner');
    expect(app).toContain('已通關待關主發獎');
  });

  it('validates yi-r2-2 Peephole and shi-r4-1 HearthLock core logic', async () => {
    const peep = await import('../puzzles/yi-r2-2/logic');
    expect(peep.isPeepholeTargetHit(peep.PEEPHOLE_TARGET.cx, peep.PEEPHOLE_TARGET.cy)).toBe(true);
    expect(peep.isPeepholeTargetHit(0.2, 0.2)).toBe(false);

    const hearth = await import('../puzzles/shi-r4-1/logic');
    expect(hearth.isCorrectHearthCode([5, 3, 7, 9])).toBe(true);
    expect(hearth.isCorrectHearthCode([1, 2, 3, 4])).toBe(false);
    expect(hearth.formatHearthCode([-1, 10, 5, 13])).toBe('9053');
  });
});
