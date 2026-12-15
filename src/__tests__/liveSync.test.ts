import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isValidFirebaseDatabaseUrl,
  validateFirebaseConfig,
  type FirebaseWebConfig,
} from '../lib/firebaseConfig';
import { computeRemainingSec, sanitizeLiveClock, type LiveClockState } from '../lib/gameClock';
import {
  canStaffCollaborate,
  canStaffControlLiveSync,
  evaluateSubmittedPlayerScore,
  formatLiveSyncErrorZh,
  getStaffCloudRole,
  isValidPlayerScoreId,
  parseCloudDuskAuctions,
  parseCloudLiveState,
  parseCloudPlayerScores,
  parseCloudScoreReviews,
  resolveTwistSyncDecision,
  sanitizePlayerScoreSubmission,
  sortEvaluatedPlayerScores,
} from '../lib/liveSync';
import { TIMELINE_STEPS } from '../data/handbook';

describe('Firebase Realtime Database Config & Validation', () => {
  const validConfig: FirebaseWebConfig = {
    apiKey: 'AIzaSyTestKeyExample123456',
    authDomain: 'polar-village-live.firebaseapp.com',
    databaseURL: 'https://polar-village-live-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'polar-village-live',
    appId: '1:1234567890:web:abcdef123456',
    defaultStaffEmail: 'gm@polar-village.hk',
  };

  it('accepts official Singapore RTDB and legacy firebaseio.com HTTPS URLs', () => {
    expect(
      isValidFirebaseDatabaseUrl(
        'https://polar-village-live-default-rtdb.asia-southeast1.firebasedatabase.app',
      ),
    ).toBe(true);
    expect(isValidFirebaseDatabaseUrl('https://polar-village-live.firebaseio.com')).toBe(true);
    expect(
      isValidFirebaseDatabaseUrl(
        '  https://polar-village-live-default-rtdb.asia-southeast1.firebasedatabase.app/  ',
      ),
    ).toBe(true);
  });

  it('rejects empty, HTTP, malformed, or non-Firebase URLs', () => {
    expect(isValidFirebaseDatabaseUrl('')).toBe(false);
    expect(isValidFirebaseDatabaseUrl('   ')).toBe(false);
    expect(isValidFirebaseDatabaseUrl('http://polar-village-live.firebaseio.com')).toBe(false);
    expect(isValidFirebaseDatabaseUrl('https://evil.example.com/rtdb')).toBe(false);
    expect(isValidFirebaseDatabaseUrl('not-a-url')).toBe(false);
  });

  it('validates complete config objects and rejects incomplete ones', () => {
    expect(validateFirebaseConfig(validConfig)).toBe(true);
    expect(validateFirebaseConfig({ ...validConfig, apiKey: '' })).toBe(false);
    expect(validateFirebaseConfig({ ...validConfig, authDomain: '   ' })).toBe(false);
    expect(validateFirebaseConfig({ ...validConfig, projectId: '' })).toBe(false);
    expect(validateFirebaseConfig({ ...validConfig, appId: '' })).toBe(false);
    expect(validateFirebaseConfig({ ...validConfig, databaseURL: 'http://bad.firebaseio.com' })).toBe(false);
  });
});

describe('Clock Sanitization & Cloud Live State Parsing', () => {
  it('sanitizes valid running/paused clock states cleanly', () => {
    const running = sanitizeLiveClock({
      stepIdx: 2,
      extendedDay40: true,
      running: true,
      baseRemainingSec: 300,
      startedAtMs: 1765200000000,
    });
    expect(running).toEqual({
      stepIdx: 2,
      extendedDay40: true,
      running: true,
      baseRemainingSec: 300,
      startedAtMs: 1765200000000,
    });
  });

  it('rejects invalid stepIdx and normalizes running clock without startedAtMs to paused', () => {
    expect(sanitizeLiveClock(null)).toBeNull();
    expect(sanitizeLiveClock({ stepIdx: -1, running: false })).toBeNull();
    expect(sanitizeLiveClock({ stepIdx: TIMELINE_STEPS.length, running: false })).toBeNull();
    expect(sanitizeLiveClock({ stepIdx: 1.5, running: false })).toBeNull();

    const normalized = sanitizeLiveClock({
      stepIdx: 0,
      extendedDay40: false,
      running: true,
      baseRemainingSec: -10,
      startedAtMs: null,
    });
    expect(normalized).toEqual({
      stepIdx: 0,
      extendedDay40: false,
      running: false,
      baseRemainingSec: 0,
      startedAtMs: null,
    });
  });

  it('parses valid cloud liveState payloads and handles empty DB cleanly', () => {
    expect(parseCloudLiveState(null)).toBeNull();
    expect(parseCloudLiveState(undefined)).toBeNull();
    expect(parseCloudLiveState({ updatedAtMs: 123 })).toBeNull();

    const parsed = parseCloudLiveState({
      twistUnlocked: true,
      twistUpdatedAtMs: 1765200500000,
      clock: {
        stepIdx: 10,
        extendedDay40: false,
        running: true,
        baseRemainingSec: 600,
        startedAtMs: 1765200500000,
      },
      updatedAtMs: 1765200500000,
      updatedBy: '總控',
    });

    expect(parsed).toEqual({
      twistUnlocked: true,
      twistUpdatedAtMs: 1765200500000,
      clock: {
        stepIdx: 10,
        extendedDay40: false,
        running: true,
        baseRemainingSec: 600,
        startedAtMs: 1765200500000,
      },
      updatedAtMs: 1765200500000,
      updatedBy: '總控',
    });
  });
});

describe('Twist Sync Decision & Clock Offset Math', () => {
  const baseClock: LiveClockState = {
    stepIdx: 10,
    extendedDay40: false,
    running: true,
    baseRemainingSec: 600,
    startedAtMs: 1765200000000,
  };

  it('returns noop when database is fresh/empty so local device is never force-relocked', () => {
    expect(
      resolveTwistSyncDecision({
        currentUnlocked: false,
        cloudState: null,
        localManualAwakenAtMs: 0,
        isGmRoute: false,
      }),
    ).toEqual({ action: 'noop', triggerReveal: false });

    expect(
      resolveTwistSyncDecision({
        currentUnlocked: true,
        cloudState: null,
        localManualAwakenAtMs: 1765200000000,
        isGmRoute: false,
      }),
    ).toEqual({ action: 'noop', triggerReveal: false });
  });

  it('triggers reveal SFX/modal on player routes upon remote unlock, but suppresses reveal banner on /gm', () => {
    const unlockedCloud = {
      twistUnlocked: true,
      twistUpdatedAtMs: 1765200100000,
      clock: baseClock,
      updatedAtMs: 1765200100000,
    };

    expect(
      resolveTwistSyncDecision({
        currentUnlocked: false,
        cloudState: unlockedCloud,
        localManualAwakenAtMs: 0,
        isGmRoute: false,
      }),
    ).toEqual({ action: 'unlock', triggerReveal: true });

    expect(
      resolveTwistSyncDecision({
        currentUnlocked: false,
        cloudState: unlockedCloud,
        localManualAwakenAtMs: 0,
        isGmRoute: true,
      }),
    ).toEqual({ action: 'unlock', triggerReveal: false });

    expect(
      resolveTwistSyncDecision({
        currentUnlocked: true,
        cloudState: unlockedCloud,
        localManualAwakenAtMs: 0,
        isGmRoute: false,
      }),
    ).toEqual({ action: 'noop', triggerReveal: false });
  });

  it('supports rehearsal relock when cloud timestamp is newer, while preserving emergency #/awaken unlock against stale cloud false', () => {
    const staleFalseCloud = {
      twistUnlocked: false,
      twistUpdatedAtMs: 1765200050000,
      clock: baseClock,
      updatedAtMs: 1765200050000,
    };

    // Player scanned #/awaken at t=1765200100000 > stale cloud false t=1765200050000 -> keep unlocked!
    expect(
      resolveTwistSyncDecision({
        currentUnlocked: true,
        cloudState: staleFalseCloud,
        localManualAwakenAtMs: 1765200100000,
        isGmRoute: false,
      }),
    ).toEqual({ action: 'noop', triggerReveal: false });

    // GM explicitly publishes relock after rehearsal at t=1765200200000 > manual awaken t=1765200100000 -> relock!
    expect(
      resolveTwistSyncDecision({
        currentUnlocked: true,
        cloudState: { ...staleFalseCloud, twistUpdatedAtMs: 1765200200000, updatedAtMs: 1765200200000 },
        localManualAwakenAtMs: 1765200100000,
        isGmRoute: false,
      }),
    ).toEqual({ action: 'relock', triggerReveal: false });
  });

  it('computes countdown remaining seconds accurately with positive and negative Firebase serverTimeOffsetMs', () => {
    const startMs = 1765200000000;
    const clock: LiveClockState = {
      stepIdx: 0,
      extendedDay40: false,
      running: true,
      baseRemainingSec: 1800,
      startedAtMs: startMs,
    };
    const localClockTime = startMs + 60_000;

    // Server is 5 seconds ahead of device -> 65s elapsed -> 1735s left
    expect(computeRemainingSec(clock, localClockTime + 5_000)).toBe(1735);
    // Server is 5 seconds behind device -> 55s elapsed -> 1745s left
    expect(computeRemainingSec(clock, localClockTime - 5_000)).toBe(1745);
  });

  it('formats Firebase auth & RTDB permission errors cleanly in Traditional Chinese and keeps Firebase lazy-loaded', () => {
    expect(formatLiveSyncErrorZh({ code: 'auth/invalid-credential' })).toContain('帳號或密碼不正確');
    expect(formatLiveSyncErrorZh({ code: 'auth/too-many-requests' })).toContain('嘗試次數過多');
    expect(formatLiveSyncErrorZh({ code: 'auth/network-request-failed' })).toContain('網路訊號不穩');
    expect(formatLiveSyncErrorZh(new Error('PERMISSION_DENIED: Permission denied'))).toContain('寫入權限');

    const liveSyncSource = fs.readFileSync(path.resolve(__dirname, '..', 'lib/liveSync.ts'), 'utf8');
    // Ensure static top-level firebase SDK imports do not bloat initial SPA bundle
    expect(liveSyncSource).not.toMatch(/^import\s+.*from\s+['"]firebase\//m);
    expect(liveSyncSource).toContain("import('firebase/app')");
    expect(liveSyncSource).toContain("import('firebase/database')");
    expect(liveSyncSource).toContain("import('firebase/auth')");
  });

  it('locks global clock and twist controls unless offline mode or authenticated as cloud controller', () => {
    expect(
      canStaffControlLiveSync({ syncConfigured: false, isCloudAuthenticated: false }),
    ).toBe(true);
    expect(
      canStaffControlLiveSync({ syncConfigured: true, isCloudAuthenticated: false }),
    ).toBe(false);
    expect(
      canStaffControlLiveSync({ syncConfigured: true, isCloudAuthenticated: true }),
    ).toBe(true);

    const gmDash = fs.readFileSync(
      path.resolve(__dirname, '..', 'pages/GmDashboardPage.tsx'),
      'utf8',
    );
    expect(gmDash).toContain('canStaffControlLiveSync');
    expect(gmDash).toContain('🔒 全場計時由總控統一操作');
    expect(gmDash).toContain('查看全場時段（18 步總表・唯讀）');
    expect(gmDash).toContain('🔑 我是總控／後備接手：展開主控登入');
    expect(gmDash).toContain('isCloudCommand');
    expect(gmDash).toContain('PlayerScoreOverviewPanel');
    expect(gmDash).toContain('DuskAuctionPanel');
  });
});

describe('2-Tier Staff Auth Roles & Multi-Staff Dusk Auction Sync', () => {
  it('resolves command vs field staff roles case-insensitively and gates collaboration accurately', () => {
    expect(getStaffCloudRole(null, 'gm@polar-village.hk')).toBe('none');
    expect(getStaffCloudRole({ uid: '1', email: 'GM@POLAR-VILLAGE.HK ' }, 'gm@polar-village.hk')).toBe(
      'command',
    );
    expect(getStaffCloudRole({ uid: '2', email: 'staff@polar-village.hk' }, 'gm@polar-village.hk')).toBe(
      'staff',
    );

    expect(canStaffCollaborate({ syncConfigured: false, cloudRole: 'none' })).toBe(true);
    expect(canStaffCollaborate({ syncConfigured: true, cloudRole: 'none' })).toBe(false);
    expect(canStaffCollaborate({ syncConfigured: true, cloudRole: 'staff' })).toBe(true);
    expect(canStaffCollaborate({ syncConfigured: true, cloudRole: 'command' })).toBe(true);
  });

  it('parses valid /duskAuctions payloads, clamps bounds, ignores invalid keys, and returns null when empty', () => {
    expect(parseCloudDuskAuctions(null)).toBeNull();
    expect(parseCloudDuskAuctions({})).toBeNull();
    expect(parseCloudDuskAuctions({ invalidNight: { bedsPerHouse: 4 } })).toBeNull();

    const parsed = parseCloudDuskAuctions({
      n1: {
        bedsPerHouse: 3,
        bedsUpdatedAtMs: 1765200001000,
        bedsUpdatedBy: '總控',
        houses: {
          '1': { attendance: -5, minBid: 1500, updatedAtMs: 1765200002000, updatedBy: '點1-2' },
          '2': { attendance: 120, minBid: 7.9, updatedAtMs: 0 },
          '9': { attendance: 10, minBid: 5, updatedAtMs: 100 },
        },
      },
      n4: { bedsPerHouse: 4 },
    });

    expect(parsed).toEqual({
      n1: {
        bedsPerHouse: 3,
        bedsUpdatedAtMs: 1765200001000,
        bedsUpdatedBy: '總控',
        houses: {
          1: { attendance: 0, minBid: 999, updatedAtMs: 1765200002000, updatedBy: '點1-2' },
          2: { attendance: 99, minBid: 7, updatedAtMs: 0 },
        },
      },
    });
  });

  it('parses /duskAuctions houses cleanly when Firebase RTDB coerces integer keys 1..5 into a sparse/dense Array', () => {
    const firebaseSparseArray = [
      null,
      { attendance: 13, minBid: 7, updatedAtMs: 1765200002000, updatedBy: '上層關主' },
      undefined,
      { attendance: 4, minBid: 5, updatedAtMs: 1765200003000, updatedBy: '總控' },
      undefined,
      { attendance: 6, minBid: 4, updatedAtMs: 1765200004000, updatedBy: '下層關主' },
    ];

    const parsed = parseCloudDuskAuctions({
      n1: {
        bedsPerHouse: 4,
        houses: firebaseSparseArray,
      },
    });

    expect(parsed).toEqual({
      n1: {
        bedsPerHouse: 4,
        houses: {
          1: { attendance: 13, minBid: 7, updatedAtMs: 1765200002000, updatedBy: '上層關主' },
          3: { attendance: 4, minBid: 5, updatedAtMs: 1765200003000, updatedBy: '總控' },
          5: { attendance: 6, minBid: 4, updatedAtMs: 1765200004000, updatedBy: '下層關主' },
        },
      },
    });
  });
});

describe('Player Score Submission, Review Parsing, Leaderboard Sorting & RTDB Rules Schema', () => {
  it('validates playerScoreId format and sanitizes player score submissions strictly', () => {
    expect(isValidPlayerScoreId('pv_0123456789abcdef')).toBe(true);
    expect(isValidPlayerScoreId('pv_abc-123_XYZ')).toBe(true);
    expect(isValidPlayerScoreId('pv_short')).toBe(false);
    expect(isValidPlayerScoreId('bad_0123456789abcdef')).toBe(false);
    expect(isValidPlayerScoreId('pv_has space_1234')).toBe(false);

    // Rejects blank/whitespace names
    expect(
      sanitizePlayerScoreSubmission({
        playerName: '   ',
        playerGroup: '第1組',
        faction: 'red',
        teamWon: true,
        boardedSled: true,
        honorStickers: 3,
        remainingCoins: 2,
        premiumGifts: 1,
        lostLoreFragments: 0,
        coalCards: 0,
        updatedAtMs: 1765200000000,
      }),
    ).toBeNull();

    // Clamps values, clears boardedSled when blue, and keeps exact 11 RTDB fields
    const sanitizedBlue = sanitizePlayerScoreSubmission({
      playerId: 'pv_ignored_here',
      playerName: '  陳小明  ',
      playerGroup: '   ',
      faction: 'blue',
      teamWon: false,
      boardedSled: true,
      honorStickers: 1500,
      remainingCoins: -4,
      premiumGifts: 2.8,
      lostLoreFragments: 120,
      coalCards: 200,
      updatedAtMs: 1765200005000,
    });

    expect(sanitizedBlue).toEqual({
      playerName: '陳小明',
      playerGroup: '',
      faction: 'blue',
      teamWon: false,
      boardedSled: false,
      honorStickers: 999,
      remainingCoins: 0,
      premiumGifts: 2,
      lostLoreFragments: 99,
      coalCards: 99,
      updatedAtMs: 1765200005000,
    });
    expect(Object.keys(sanitizedBlue!).sort()).toEqual([
      'boardedSled',
      'coalCards',
      'faction',
      'honorStickers',
      'lostLoreFragments',
      'playerGroup',
      'playerName',
      'premiumGifts',
      'remainingCoins',
      'teamWon',
      'updatedAtMs',
    ]);
  });

  it('evaluates officialWinner overrides, redNoseFromRed faction flip, and leaderboard ranking accurately', () => {
    const rawScores = parseCloudPlayerScores({
      pv_alice_000001: {
        playerName: 'Alice',
        playerGroup: 'A組',
        faction: 'red',
        teamWon: false,
        boardedSled: false,
        honorStickers: 5, // 10
        remainingCoins: 10, // 10 -> raw 20 -> unboarded * 0.6 if team won = 12
        premiumGifts: 0,
        lostLoreFragments: 0,
        coalCards: 0,
        updatedAtMs: 1000,
      },
      pv_bob_00000002: {
        playerName: 'Bob',
        playerGroup: 'B組',
        faction: 'red',
        teamWon: false,
        boardedSled: true,
        honorStickers: 4, // 8
        remainingCoins: 2, // 2
        premiumGifts: 0,
        lostLoreFragments: 0,
        coalCards: 0,
        updatedAtMs: 2000,
      },
      pv_carol_000003: {
        playerName: 'Carol',
        playerGroup: 'C組',
        faction: 'blue',
        teamWon: false,
        boardedSled: false,
        honorStickers: 2, // 4
        remainingCoins: 1, // 1
        premiumGifts: 0,
        lostLoreFragments: 0,
        coalCards: 0,
        updatedAtMs: 3000,
      },
      invalid_key_skip: {
        playerName: 'Hacker',
        playerGroup: '',
        faction: 'blue',
        teamWon: true,
        boardedSled: false,
        honorStickers: 99,
        remainingCoins: 99,
        premiumGifts: 99,
        lostLoreFragments: 0,
        coalCards: 0,
        updatedAtMs: 500,
      },
    });
    expect(rawScores).toHaveLength(3);

    const parsedReviews = parseCloudScoreReviews({
      officialWinner: 'blue',
      metaUpdatedAtMs: 5000,
      metaUpdatedBy: '總控',
      players: {
        pv_bob_00000002: {
          verified: true,
          wokeSanta: true,
          redNoseFromRed: true,
          redNoseFromBlue: true, // normalized to false since redNoseFromRed wins
          updatedAtMs: 6000,
          updatedBy: '獄卒6',
        },
      },
    });

    expect(parsedReviews.officialWinner).toBe('blue');
    expect(parsedReviews.players.pv_bob_00000002.redNoseFromBlue).toBe(false);

    // Evaluate under officialWinner = 'blue'
    const evaluated = sortEvaluatedPlayerScores(
      rawScores.map((entry) =>
        evaluateSubmittedPlayerScore(entry, parsedReviews.players[entry.playerId], parsedReviews.officialWinner),
      ),
    );

    // Bob flipped red->blue via redNoseFromRed (+15 + 15 wokeSanta + 8 + 2 = 40), no red sled bonus/penalty, blue won -> #1
    expect(evaluated[0].entry.playerName).toBe('Bob');
    expect(evaluated[0].effectiveFaction).toBe('blue');
    expect(evaluated[0].effectiveTeamWon).toBe(true);
    expect(evaluated[0].score.finalScore).toBe(40);
    expect(evaluated[0].score.eligibleForMainRanking).toBe(true);

    // Carol (blue) inherits teamWon=true under officialWinner='blue' -> #2 (eligible)
    expect(evaluated[1].entry.playerName).toBe('Carol');
    expect(evaluated[1].score.eligibleForMainRanking).toBe(true);
    expect(evaluated[1].score.finalScore).toBe(5);

    // Alice (red, unboarded, team lost) -> ineligible -> ranked after Carol despite 20 raw score
    expect(evaluated[2].entry.playerName).toBe('Alice');
    expect(evaluated[2].score.eligibleForMainRanking).toBe(false);
    expect(evaluated[2].score.finalScore).toBe(20);

    // Evaluate Alice under officialWinner = 'red' -> red -40% unboarded penalty triggers (20 * 0.6 = 12)
    const aliceUnderRedWin = evaluateSubmittedPlayerScore(rawScores[0], undefined, 'red');
    expect(aliceUnderRedWin.effectiveTeamWon).toBe(true);
    expect(aliceUnderRedWin.score.penaltyApplied).toBe(true);
    expect(aliceUnderRedWin.score.finalScore).toBe(12);
  });

  it('FIREBASE_SETUP.md contains valid JSON RTDB security rules covering all 4 collections and exact 11 player score fields', () => {
    const setupMd = fs.readFileSync(path.resolve(__dirname, '../../FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = setupMd.match(/```json\s*([\s\S]*?)```/);
    expect(jsonMatch).not.toBeNull();
    const rulesDoc = JSON.parse(jsonMatch![1]) as {
      rules: Record<string, Record<string, unknown>>;
    };

    expect(rulesDoc.rules['.read']).toBe(false);
    expect(rulesDoc.rules['.write']).toBe(false);
    expect(rulesDoc.rules.liveState).toBeDefined();
    expect(rulesDoc.rules.duskAuctions).toBeDefined();
    expect(rulesDoc.rules.playerScores).toBeDefined();
    expect(rulesDoc.rules.scoreReviews).toBeDefined();

    const playerNodeRule = (rulesDoc.rules.playerScores as Record<string, Record<string, unknown>>).$playerId;
    expect(playerNodeRule.$other).toEqual({ '.validate': false });
    for (const field of [
      'playerName',
      'playerGroup',
      'faction',
      'teamWon',
      'boardedSled',
      'honorStickers',
      'remainingCoins',
      'premiumGifts',
      'lostLoreFragments',
      'coalCards',
      'updatedAtMs',
    ]) {
      expect(playerNodeRule[field], `Missing RTDB rule key ${field}`).toBeDefined();
    }
  });

  it('ScoreCalcPage.tsx supports cloud score sync while keeping zero story spoilers', () => {
    const scoreCalc = fs.readFileSync(path.resolve(__dirname, '..', 'pages/ScoreCalcPage.tsx'), 'utf8');
    expect(scoreCalc).toContain('submitPlayerScoreToCloud');
    expect(scoreCalc).toContain('getOrCreatePlayerScoreId');
    expect(scoreCalc).toContain('玩家姓名與即時同步');
    expect(scoreCalc).toContain('📤 立即同步分數給工作人員');
    expect(scoreCalc).not.toContain('關鍵劇情推手加分');
    expect(scoreCalc).not.toContain('喚醒聖誕老人');
    expect(scoreCalc).not.toContain('紅鼻子隊長');
  });

  it('GM view hides the player 積分試算 tab & legacy manual calculator and promotes full-page 玩家分數總覽', () => {
    const appTsx = fs.readFileSync(path.resolve(__dirname, '..', 'App.tsx'), 'utf8');
    expect(appTsx).toContain("hideScoreTab={route.view === 'gm'}");
    expect(appTsx).toContain("label: '玩家分數總覽'");

    const gmDash = fs.readFileSync(path.resolve(__dirname, '..', 'pages/GmDashboardPage.tsx'), 'utf8');
    expect(gmDash).toContain("tab === 'scores'");
    expect(gmDash).toContain('PlayerScoreOverviewPanel');
    expect(gmDash).not.toContain('終局結算算盤');
    expect(gmDash).not.toContain('單人手動算盤');
    expect(gmDash).not.toContain('帶入算盤');

    const overviewPanel = fs.readFileSync(
      path.resolve(__dirname, '..', 'components/gm/PlayerScoreOverviewPanel.tsx'),
      'utf8',
    );
    expect(overviewPanel).not.toContain('帶入算盤');
    expect(overviewPanel).toContain('全場唯一隱藏加分核實狀態');
  });
});

