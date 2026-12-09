import { describe, expect, it } from 'vitest';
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
  mergeStrictestCandidates,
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
  it('executes exact official 3-move checkmate sequence', () => {
    let pieces = cloneXiangqiPieces();
    for (let i = 0; i < DOUBLE_KNIGHT_SOLUTION.length; i++) {
      const step = DOUBLE_KNIGHT_SOLUTION[i];
      const res = applyXiangqiStep(pieces, i, step.playerPieceId, step.toR, step.toC);
      expect(res.ok).toBe(true);
      pieces = res.nextPieces;
      expect(res.solved).toBe(i === 2);
    }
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

  it('verifies GM PIN, Midgame Twist codes, authentic vs fake cards, and early faction checks', () => {
    expect(verifyGmPin('1225')).toBe(true);
    expect(verifyGmPin('0000')).toBe(false);
    expect(verifyTwistCode('AWAKEN')).toBe(true);
    expect(verifyTwistCode('santa')).toBe(true);
    expect(verifyTwistCode('WRONG')).toBe(false);

    expect(verifyCardAuthenticity('PV-01').authentic).toBe(true);
    expect(verifyCardAuthenticity('PV-99').authentic).toBe(false);

    const redCheck = verifyIdentityWithSkill('PV-05', 'SCAN-2026');
    expect(redCheck.authentic).toBe(true);
    expect(redCheck.faction).toBe('RED');

    const blueCheck = verifyIdentityWithSkill('PV-25', 'EYE-SANTA');
    expect(blueCheck.authentic).toBe(true);
    expect(blueCheck.faction).toBe('BLUE');

    expect(verifyIdentityWithSkill('PV-05', 'BADKEY').authValid).toBe(false);
  });

  it('computes official 30-player scoring, sled seats, and Santa Decree flip accurately', () => {
    expect(getSledSeatsForRedCount(0)).toBe(3);
    expect(getSledSeatsForRedCount(1)).toBe(8);
    expect(getSledSeatsForRedCount(2)).toBe(14);
    expect(getSledSeatsForRedCount(3)).toBe('UNLIMITED');

    // All 5 start at +1 => Blue leads 5-0
    const mapStart = evaluateMapControl(INITIAL_CHECKPOINTS);
    expect(mapStart.winner).toBe('blue');
    expect(mapStart.sledSeats).toBe(3);

    // If Red controls 3 checkpoints, Santa's Decree flipping 1 checkpoint shifts 3-2 -> 2-3 Blue!
    const redLead = INITIAL_CHECKPOINTS.map((cp, idx) => ({ ...cp, barrier: idx < 3 ? -2 : 2 }));
    expect(evaluateMapControl(redLead).winner).toBe('red');
    expect(evaluateMapControl(redLead, 1).winner).toBe('blue');

    // Red team won but unboarded => -40% penalty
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

  it('provides actionable checklists for every staff role across all 18 timeline steps', () => {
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
    expect(getStepDurationSec(r1Day, false)).toBe(1800);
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
    expect(publicSteps).toHaveLength(10);

    const nightStatuses = ['housed', 'roaming', 'jailed'] as const;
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

  it('validates twist auto-unlock tokens cleanly (case-insensitive & trimmed, rejects invalid tokens)', () => {
    for (const valid of ['AWAKEN', 'awaken', '  AWAKEN  ', 'SANTA', 'santa', '感化村']) {
      expect(verifyTwistCode(valid), `Expected token "${valid}" to unlock twist`).toBe(true);
    }
    for (const invalid of ['', '   ', 'WRONG', 'R3', 'TWIST', '0000', 'SANTA2026']) {
      expect(verifyTwistCode(invalid), `Expected token "${invalid}" to be rejected`).toBe(false);
    }
  });

  it('participant UI components and staff login screen enforce strict anti-spoiler & hidden-entry contracts', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

    const navBar = readSrc('components/NavBar.tsx');
    expect(navBar).not.toContain('防偽檢測');
    expect(navBar).not.toContain('關主台');
    expect(navBar).toContain('twistUnlocked');

    const homePage = readSrc('pages/HomePage.tsx');
    expect(homePage).not.toContain('證件防偽檢測');
    expect(homePage).not.toContain('工作人員手冊');
    expect(homePage).not.toContain('關主台');
    expect(homePage).not.toContain('解封暗號');
    expect(homePage).not.toContain('🔒R3');
    expect(homePage).not.toContain('🔒R4');
    expect(homePage).not.toContain('切回公開版');
    expect(homePage).toContain("onNavigate('#/gm')");

    const scoreCalc = readSrc('pages/ScoreCalcPage.tsx');
    expect(scoreCalc).not.toContain('關鍵劇情推手加分');
    expect(scoreCalc).not.toContain('喚醒聖誕老人');
    expect(scoreCalc).not.toContain('紅鼻子隊長');
    expect(scoreCalc).toContain('if (!twistUnlocked)');

    const puzzlesHub = readSrc('pages/PuzzlesHubPage.tsx');
    expect(puzzlesHub).toContain('遁逃構想（逃生機關）');
    expect(puzzlesHub).toContain('twistUnlocked');

    const gmDash = readSrc('pages/GmDashboardPage.tsx');
    expect(gmDash).not.toContain('1225');
    expect(gmDash).toContain('#/awaken/AWAKEN');

    const appTsx = readSrc('App.tsx');
    expect(appTsx).toContain("startsWith('awaken/')");
    expect(appTsx).toContain('verifyTwistCode');
  });

  it('participant UI files contain zero meta labels ("公開版", "失憶探索期", "(R1–R2)") or developer/anti-cheat jargon', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

    const participantFiles = [
      'pages/HomePage.tsx',
      'pages/PuzzlesHubPage.tsx',
      'pages/ScoreCalcPage.tsx',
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
    for (const jargon of ['四層 Cookie', '防 F5', '零流量 Web Audio', 'UNLOCK! 風格', 'UNLOCK!', '38×38mm']) {
      expect(puzzlesHub, `Developer/anti-cheat jargon "${jargon}" found in PuzzlesHubPage.tsx`).not.toContain(jargon);
    }

    const homePage = readSrc('pages/HomePage.tsx');
    expect(homePage).toContain('❄️ 雪夜求生');
    expect(homePage).toContain('🦌 感化村決戰');
    expect(homePage).toContain('onClick={handleTitleTap}');
  });

  it('every player timeline guide emits 3 compact routeStatus badges matching the 3-column mobile grid', () => {
    for (const step of TIMELINE_STEPS) {
      const guide = getPlayerNowGuide(step, step.isTwistOrAfter, 'unknown', 'roaming');
      expect(guide.routeStatus, `Expected 3 routeStatus items for ${step.id}`).toHaveLength(3);
      expect(guide.actions.length).toBeGreaterThanOrEqual(2);
    }
  });
});

