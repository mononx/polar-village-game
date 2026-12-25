import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  INLINE_FIREBASE_CONFIG,
  isValidFirebaseDatabaseUrl,
  validateFirebaseConfig,
  type FirebaseWebConfig,
} from '../lib/firebaseConfig';
import { computeRemainingSec, sanitizeLiveClock, type LiveClockState } from '../lib/gameClock';
import {
  canStaffCollaborate,
  canStaffControlLiveSync,
  canUserForceJail,
  canUserOperateJailer,
  classifyLiveSyncError,
  evaluateSubmittedPlayerScore,
  formatLiveSyncErrorZh,
  getStaffCloudRole,
  isFirebasePermissionDeniedError,
  isRecentStaffSignOut,
  isStaffSignOutInProgress,
  isValidPlayerScoreId,
  parseCloudDuskAuctions,
  parseCloudLiveState,
  parseCloudPlayerScores,
  parseCloudScoreReviews,
  registerStaffRtdbCleanup,
  resolveTwistSyncDecision,
  sanitizePlayerScoreSubmission,
  signOutStaffCloud,
  sortEvaluatedPlayerScores,
} from '../lib/liveSync';
import { verifyJailerPin } from '../lib/prng';
import { TIMELINE_STEPS } from '../data/handbook';
import {
  normalizeVerificationCode,
  parsePlayerCluesList,
  parsePlotConfig,
  parsePublicPlotMissions,
  resolveEffectiveGameRound,
  sha256Hex,
} from '../lib/personalPlot';
import {
  buildMissionVaultEntries,
  DEMO_PLOT_MISSIONS,
  parseAllPlayersUnlocks,
  parseGmPlotMissions,
} from '../lib/personalPlotGm';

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

  it('keeps src/lib/firebaseConfig.ts free of hardcoded Google API keys', () => {
    expect(INLINE_FIREBASE_CONFIG.apiKey).toBe('');
    expect(INLINE_FIREBASE_CONFIG.appId).toBe('');
    const src = fs.readFileSync(path.resolve(__dirname, '..', 'lib/firebaseConfig.ts'), 'utf8');
    expect(src).not.toMatch(/AIzaSy[A-Za-z0-9_-]{10,}/);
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
    expect(gmDash).toContain('isCloudCommand');
    expect(gmDash).toContain('戰況總覽');
    expect(gmDash).toContain('現場救援與查驗');
    expect(gmDash).toContain('公告與廣播');
    expect(gmDash).toContain('AreaControlPanel');
    expect(gmDash).toContain('GmSnitchPanel');
    expect(gmDash).toContain('FrontlineJailPanel');
    expect(gmDash).not.toContain('PlayerScoreOverviewPanel');
  });
});

describe('2-Tier Staff Auth Roles & Multi-Staff Dusk Auction Sync', () => {
  it('resolves command vs field staff roles case-insensitively and gates collaboration accurately', () => {
    expect(getStaffCloudRole(null, 'gm@polar-village.hk')).toBe('none');
    expect(getStaffCloudRole({ uid: 'anon', email: '' }, 'gm@polar-village.hk')).toBe('none');
    expect(getStaffCloudRole({ uid: 'anon', email: '   ' }, 'gm@polar-village.hk')).toBe('none');
    expect(
      getStaffCloudRole(
        { uid: 'anon', email: 'staff@polar-village.hk', isAnonymous: true },
        'gm@polar-village.hk',
      ),
    ).toBe('none');
    expect(getStaffCloudRole({ uid: '1', email: 'GM@POLAR-VILLAGE.HK ' }, 'gm@polar-village.hk')).toBe(
      'command',
    );
    expect(getStaffCloudRole({ uid: '2', email: 'staff@polar-village.hk' }, 'gm@polar-village.hk')).toBe(
      'staff',
    );
    expect(
      getStaffCloudRole({ uid: '3', email: 'jailer@polar-village.hk' }, 'gm@polar-village.hk'),
    ).toBe('jailer');
    expect(
      getStaffCloudRole({ uid: '4', email: 'editor@polar-village.hk' }, 'gm@polar-village.hk'),
    ).toBe('none');

    // Jailer and Command GM may release jailed players; staff/editor/anon remain blocked
    expect(canUserOperateJailer(null)).toBe(false);
    expect(canUserOperateJailer({ uid: 'a', email: 'staff@polar-village.hk' })).toBe(false);
    expect(canUserOperateJailer({ uid: 'e', email: 'editor@polar-village.hk' })).toBe(false);
    expect(canUserOperateJailer({ uid: 'anon', email: 'jailer@polar-village.hk', isAnonymous: true })).toBe(
      false,
    );
    expect(canUserOperateJailer({ uid: 'j', email: 'JAILER@POLAR-VILLAGE.HK' })).toBe(true);
    expect(canUserOperateJailer({ uid: 'g', email: 'gm@polar-village.hk' })).toBe(true);

    // ALL management accounts (gm, staff, jailer) may force-jail
    expect(canUserForceJail(null)).toBe(false);
    expect(canUserForceJail({ uid: 'e', email: 'editor@polar-village.hk' })).toBe(false);
    expect(canUserForceJail({ uid: 'g', email: 'gm@polar-village.hk' })).toBe(true);
    expect(canUserForceJail({ uid: 's', email: 'staff@polar-village.hk' })).toBe(true);
    expect(canUserForceJail({ uid: 'j', email: 'jailer@polar-village.hk' })).toBe(true);

    expect(canStaffCollaborate({ syncConfigured: false, cloudRole: 'none' })).toBe(true);
    expect(canStaffCollaborate({ syncConfigured: true, cloudRole: 'none' })).toBe(false);
    expect(canStaffCollaborate({ syncConfigured: true, cloudRole: 'jailer' })).toBe(false);
    expect(canStaffCollaborate({ syncConfigured: true, cloudRole: 'staff' })).toBe(true);
    expect(canStaffCollaborate({ syncConfigured: true, cloudRole: 'command' })).toBe(true);

    const playerIdentitySrc = fs.readFileSync(path.resolve(__dirname, '../lib/playerIdentity.ts'), 'utf8');
    expect(playerIdentitySrc).toContain('authStateReady');
    expect(playerIdentitySrc).toContain('waitForStaffSignOutIdle');
    expect(playerIdentitySrc).toContain('switchFromStaffToPlayerCloud');
    expect(playerIdentitySrc).toContain('ensurePlayerAuthWithOwnerSync');
    expect(playerIdentitySrc).toContain('ensureSavedPlayerOwnerSynced');
    expect(playerIdentitySrc).toContain('resetSyncedPlayerOwnerCache');
    expect(playerIdentitySrc).toContain('getIdToken(true)');
    const liveSyncSrc = fs.readFileSync(path.resolve(__dirname, '../lib/liveSync.ts'), 'utf8');
    expect(liveSyncSrc).toContain('!fbUser.isAnonymous');
    expect(liveSyncSrc).toContain('ensureEditorOrCommandAuthReady');
    expect(liveSyncSrc).toContain('onPermissionDeniedRecover');

    for (const rel of [
      '../lib/personalPlot.ts',
      '../lib/snitchSystem.ts',
      '../lib/itemSystem.ts',
      '../lib/prizeRedemption.ts',
      '../lib/gmEventLedger.ts',
      '../lib/secretRiddles.ts',
    ]) {
      const modSrc = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
      expect(modSrc).toContain('ensurePlayerAuthWithOwnerSync');
    }

    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
    expect(appSrc).toContain('switchFromStaffToPlayerCloud');
    expect(appSrc).toContain('cloudTwistUnlockedRef');
    const editorSrc = fs.readFileSync(path.resolve(__dirname, '../pages/EditorPortalPage.tsx'), 'utf8');
    expect(editorSrc).toContain('switchFromStaffToPlayerCloud');

    const prngSrc = fs.readFileSync(path.resolve(__dirname, '../lib/prng.ts'), 'utf8');
    expect(prngSrc).not.toContain('660125');
    expect(verifyJailerPin('660125')).toBe(true);
    expect(verifyJailerPin(' 660125 ')).toBe(true);
    expect(verifyJailerPin('000000')).toBe(false);
  });

  it('synchronously detaches registered staff RTDB listeners on signOutStaffCloud, marks recent sign-out window, and resets in-progress flag', async () => {
    let detached = 0;
    const unregister = registerStaffRtdbCleanup(() => {
      detached += 1;
    });
    try {
      await signOutStaffCloud();
      expect(detached).toBe(1);
      expect(isStaffSignOutInProgress()).toBe(false);
      expect(isRecentStaffSignOut()).toBe(true);
      expect(isRecentStaffSignOut(0)).toBe(false);
    } finally {
      unregister();
    }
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

  it('supports customizable bedsPerHouse (0..20) and optional per-house beds overrides without polluting absent entries', () => {
    const parsed = parseCloudDuskAuctions({
      n1: {
        bedsPerHouse: 5,
        houses: {
          '1': { attendance: 8, minBid: 10, beds: 2, updatedAtMs: 100 },
          '2': { attendance: 4, minBid: 6, beds: 25, updatedAtMs: 200 },
          '3': { attendance: 3, minBid: 4, updatedAtMs: 300 },
        },
      },
      n2: {
        bedsPerHouse: -2,
        houses: {},
      },
      n3: {
        bedsPerHouse: 99,
        houses: {},
      },
    });

    expect(parsed?.n1?.bedsPerHouse).toBe(5);
    expect(parsed?.n1?.houses[1]).toEqual({ attendance: 8, minBid: 10, beds: 2, updatedAtMs: 100 });
    expect(parsed?.n1?.houses[2]).toEqual({ attendance: 4, minBid: 6, beds: 20, updatedAtMs: 200 });
    expect(parsed?.n1?.houses[3]).toEqual({ attendance: 3, minBid: 4, updatedAtMs: 300 });
    expect('beds' in (parsed?.n1?.houses[3] ?? {})).toBe(false);
    expect(parsed?.n2?.bedsPerHouse).toBe(0);
    expect(parsed?.n3?.bedsPerHouse).toBe(20);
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

    expect(rulesDoc.rules['.read']).toBe("auth != null && auth.token.email == 'gm@polar-village.hk'");
    expect(rulesDoc.rules['.write']).toBe("auth != null && auth.token.email == 'gm@polar-village.hk'");
    expect(rulesDoc.rules.liveState).toBeDefined();
    expect(rulesDoc.rules.duskAuctions).toBeDefined();
    expect(rulesDoc.rules.playerScores).toBeDefined();
    expect(rulesDoc.rules.scoreReviews).toBeDefined();

    const playerNodeRule = (rulesDoc.rules.playerScores as Record<string, Record<string, unknown>>).$playerId;
    expect(playerNodeRule.$other).toEqual({
      '.validate': "auth != null && auth.token.email == 'gm@polar-village.hk'",
    });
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

  it('GM view hosts full-page 玩家分數總覽 without player 終局積分試算 page', () => {
    expect(fs.existsSync(path.resolve(__dirname, '..', 'pages/ScoreCalcPage.tsx'))).toBe(false);

    const navBar = fs.readFileSync(path.resolve(__dirname, '..', 'components/NavBar.tsx'), 'utf8');
    expect(navBar).toContain("label: '資訊查詢'");
    expect(navBar).toContain("label: '遊戲互動'");
    expect(navBar).toContain("label: '據點現況'");
    expect(navBar).toContain("label: '公告欄'");
    expect(navBar).not.toContain('終局積分試算');
    expect(navBar).not.toContain('#/score');

    const gmDash = fs.readFileSync(path.resolve(__dirname, '..', 'pages/GmDashboardPage.tsx'), 'utf8');
    expect(gmDash).not.toContain('PlayerScoreOverviewPanel');
    expect(gmDash).not.toContain('終局結算算盤');
    expect(gmDash).not.toContain('單人手動算盤');
    expect(gmDash).not.toContain('帶入算盤');
    expect(gmDash).toContain('戰況總覽');
    expect(gmDash).toContain('總控設定與維護');

    expect(
      fs.existsSync(path.resolve(__dirname, '..', 'components/gm/PlayerScoreOverviewPanel.tsx')),
    ).toBe(false);
  });
});

describe('Personal Plot & Clue Vault (Zero-Spoiler Crypto, Parsers & RTDB Rules)', () => {
  it('sha256Hex matches Node crypto SHA-256 on ASCII and Traditional Chinese inputs', () => {
    const ascii = 'hello';
    const zh = '極地山村・秘密線索 PV-03';
    expect(sha256Hex(ascii)).toBe(crypto.createHash('sha256').update(ascii, 'utf8').digest('hex'));
    expect(sha256Hex(zh)).toBe(crypto.createHash('sha256').update(zh, 'utf8').digest('hex'));
  });

  it('normalizeVerificationCode normalizes full-width characters, lowercase, and whitespace', () => {
    expect(normalizeVerificationCode('　ｓｎｏｗ－１０１ ')).toBe('SNOW-101');
    expect(normalizeVerificationCode('  bell 303  ')).toBe('BELL303');
  });

  it('buildMissionVaultEntries builds scoped hashed entries and enforces twist gate for faction scopes', () => {
    const baseMission = {
      id: 'm_test_vault',
      title: '測試任務',
      subtitle: '副標',
      minRound: 2 as const,
      requiresFinalOpen: false,
      requiresTwist: false,
      targetScope: 'all' as const,
      allowedCardsCsv: '',
      verificationCode: 'SNOW-101',
      clueTitle: '線索標題',
      clueBody: '線索正文',
      clueTag: '測試',
      order: 1,
      active: true,
      updatedAtMs: 123,
    };

    const allVault = buildMissionVaultEntries(baseMission);
    expect(Object.keys(allVault)).toHaveLength(1);
    const allKey = Object.keys(allVault)[0];
    expect(allKey).toMatch(/^[a-f0-9]{32}$/);
    expect(allVault[allKey].requiresTwist).toBe(false);

    const cardsVault = buildMissionVaultEntries({
      ...baseMission,
      targetScope: 'cards',
      allowedCardsCsv: 'PV-03, PV-07, PV-99',
    });
    expect(Object.keys(cardsVault)).toHaveLength(2);

    const redVault = buildMissionVaultEntries({
      ...baseMission,
      targetScope: 'red',
      requiresTwist: false,
    });
    expect(Object.keys(redVault)).toHaveLength(27);
    expect(Object.values(redVault).every((e) => e.requiresTwist)).toBe(true);

    const blueVault = buildMissionVaultEntries({
      ...baseMission,
      targetScope: 'blue',
      requiresTwist: false,
    });
    expect(Object.keys(blueVault)).toHaveLength(13);
    expect(Object.values(blueVault).every((e) => e.requiresTwist)).toBe(true);

    const inactiveVault = buildMissionVaultEntries({
      ...baseMission,
      active: false,
    });
    expect(inactiveVault).toEqual({});
    expect(DEMO_PLOT_MISSIONS).toHaveLength(4);
  });

  it('resolveEffectiveGameRound combines stepIdx, twistUnlocked, and GM roundOverride cleanly', () => {
    const makeClock = (stepIdx: number): LiveClockState => ({
      stepIdx,
      extendedDay40: false,
      running: false,
      baseRemainingSec: 600,
      startedAtMs: null,
    });

    expect(resolveEffectiveGameRound(makeClock(0), false, 0)).toBe(1);
    expect(resolveEffectiveGameRound(makeClock(2), false, 0)).toBe(1);
    expect(resolveEffectiveGameRound(makeClock(3), false, 0)).toBe(2);
    expect(resolveEffectiveGameRound(makeClock(5), false, 0)).toBe(2);
    expect(resolveEffectiveGameRound(makeClock(6), false, 0)).toBe(3);
    expect(resolveEffectiveGameRound(makeClock(9), false, 0)).toBe(3);
    expect(resolveEffectiveGameRound(makeClock(10), false, 0)).toBe(4);
    expect(resolveEffectiveGameRound(makeClock(11), false, 0)).toBe(4);
    expect(resolveEffectiveGameRound(makeClock(0), true, 0)).toBe(3);
    expect(resolveEffectiveGameRound(makeClock(0), false, 4)).toBe(4);
    expect(resolveEffectiveGameRound(makeClock(10), false, 2)).toBe(4);
  });

  it('parsers normalize valid cloud records and drop malformed or array-like entries', () => {
    const cfg = parsePlotConfig({
      finalClueOpen: true,
      currentRoundOverride: 3,
      updatedAtMs: 5000,
      updatedBy: '總控',
    });
    expect(cfg).toEqual({
      finalClueOpen: true,
      currentRoundOverride: 3,
      updatedAtMs: 5000,
      updatedBy: '總控',
    });
    expect(parsePlotConfig(['invalid'])).toEqual({
      finalClueOpen: false,
      currentRoundOverride: 0,
      updatedAtMs: 0,
    });

    const pubMissions = parsePublicPlotMissions({
      '0': { title: 'Array Coerced Should Drop' },
      m_ok_1: {
        title: '任務一',
        minRound: 2,
        targetScope: 'red',
        requiresTwist: false,
        order: 1,
        active: true,
        updatedAtMs: 10,
      },
    });
    expect(pubMissions).toHaveLength(1);
    expect(pubMissions[0].id).toBe('m_ok_1');
    expect(pubMissions[0].requiresTwist).toBe(true);

    const gmMissions = parseGmPlotMissions({
      bad_no_title: { verificationCode: 'ABC' },
      m_ok_2: {
        title: '任務二',
        verificationCode: '　ａｂｃ－１ ',
        clueTitle: '秘密',
        clueBody: '內容',
        targetScope: 'cards',
        allowedCardsCsv: 'PV-03',
      },
    });
    expect(gmMissions).toHaveLength(1);
    expect(gmMissions[0].verificationCode).toBe('ABC-1');

    const clues = parsePlayerCluesList({
      bad: { clueTitle: '無正文' },
      m_ok_1: {
        missionId: 'm_ok_1',
        missionTitle: '任務一',
        clueTitle: '字條',
        clueBody: '內容A',
        clueTag: '線索',
        unlockedAtMs: 200,
        unlockedRound: 2,
        vaultKey: 'a'.repeat(32),
      },
    });
    expect(clues).toHaveLength(1);
    expect(clues[0].clueTitle).toBe('字條');

    const allUnlocks = parseAllPlayersUnlocks({
      'PV-99': { profile: { playerName: '假卡' } },
      'PV-03': { profile: { playerName: '舊格式不應蓋過' } },
      '3': {
        profile: { playerName: '小明', updatedAtMs: 300 },
        clues: {
          m_ok_1: {
            missionId: 'm_ok_1',
            missionTitle: '任務一',
            clueTitle: '字條',
            clueBody: '內容A',
            clueTag: '線索',
            unlockedAtMs: 310,
            unlockedRound: 2,
            vaultKey: 'b'.repeat(32),
          },
        },
      },
    });
    expect(allUnlocks).toHaveLength(1);
    expect(allUnlocks[0].cardSerial).toBe('3');
    expect(allUnlocks[0].playerName).toBe('小明');
    expect(allUnlocks[0].clues).toHaveLength(1);

    // Handle sparse Array coerced by Firebase RTDB when numeric keys 1..40 are stored
    const arrayCoercedUnlocks = parseAllPlayersUnlocks([
      null,
      null,
      null,
      { profile: { playerName: '三號陣列', updatedAtMs: 400 }, clues: {} },
    ]);
    expect(arrayCoercedUnlocks).toHaveLength(1);
    expect(arrayCoercedUnlocks[0].cardSerial).toBe('3');
    expect(arrayCoercedUnlocks[0].playerName).toBe('三號陣列');
  });

  it('FIREBASE_SETUP.md defines valid JSON with hardened personalPlot RTDB Security Rules', () => {
    const md = fs.readFileSync(path.resolve(__dirname, '../..', 'FIREBASE_SETUP.md'), 'utf8');
    const jsonMatch = md.match(/```json\s*([\s\S]*?)```/);
    expect(jsonMatch).not.toBeNull();
    const jsonText = jsonMatch![1];
    expect(jsonText).toContain('/^([1-9]|[1-4][0-9]|50)$/');
    expect(jsonText).toContain('players/player_');
    expect(jsonText).not.toContain('/^PV-(0[1-9]|[12][0-9]|30)$/');

    const parsed = JSON.parse(jsonText) as {
      rules: {
        personalPlot: {
          config: Record<string, unknown>;
          missions: Record<string, unknown>;
          gmMissions: Record<string, unknown>;
          vault: {
            $missionId: {
              $vaultKey: { '.read': string };
            };
          };
          unlocks: {
            $cardSerial: {
              clues: {
                $missionId: Record<string, unknown>;
              };
            };
          };
        };
        siteCopy?: {
          public?: Record<string, unknown>;
          staff?: Record<string, unknown>;
        };
      };
    };

    const pp = parsed.rules.personalPlot;
    expect(pp).toBeDefined();
    expect(pp.config['.read']).toBe(true);
    expect(pp.missions['.read']).toBe(true);
    expect(String(pp.gmMissions['.read'])).toContain('gm@polar-village.hk');

    const vaultReadRule = pp.vault.$missionId.$vaultKey['.read'];
    expect(vaultReadRule).toContain(".child('minRound').isNumber()");
    expect(vaultReadRule).toContain(".child('liveState/clock/stepIdx').isNumber()");
    expect(vaultReadRule).toContain(".child('liveState/clock/stepIdx').val() >= 3");
    expect(vaultReadRule).toContain(".child('liveState/clock/stepIdx').val() >= 6");
    expect(vaultReadRule).toContain(".child('liveState/clock/stepIdx').val() >= 10");
    expect(vaultReadRule).not.toContain('.val() >= 16');
    expect(vaultReadRule).toContain(".child('personalPlot/config/currentRoundOverride').isNumber()");
    expect(vaultReadRule).not.toContain('===');
    expect(vaultReadRule).not.toContain('!==');

    const missionClueRule = pp.unlocks.$cardSerial.clues.$missionId as Record<string, unknown>;
    const unlockWriteRule = String(missionClueRule['.write']);
    expect(unlockWriteRule).toContain('!data.exists()');
    expect(unlockWriteRule).toContain('/^[a-f0-9]{32}$/');
    expect(unlockWriteRule).toContain("root.child('personalPlot/vault/'");
    expect(unlockWriteRule).toContain(
      "root.child('prizeRedemptions/' + $cardSerial + '__' + $missionId + '/ownerUid').val() == auth.uid",
    );
    expect(unlockWriteRule).not.toContain('===');
    expect(unlockWriteRule).not.toContain('!==');
    for (const childKey of [
      'missionId',
      'missionTitle',
      'clueTitle',
      'clueBody',
      'clueTag',
      'unlockedAtMs',
      'unlockedRound',
      'vaultKey',
    ]) {
      expect(missionClueRule).toHaveProperty(childKey);
    }
    expect(missionClueRule.$other).toEqual({
      '.validate': "auth != null && auth.token.email == 'gm@polar-village.hk'",
    });

    const sc = parsed.rules.siteCopy;
    expect(sc).toBeDefined();
    expect(sc!.public).toBeDefined();
    expect(sc!.public!['.read']).toBe(true);
    expect(String(sc!.public!['.write'])).toContain('gm@polar-village.hk');
    expect(String(sc!.public!['.write'])).toContain('editor@polar-village.hk');
    expect(sc!.staff).toBeDefined();
    expect(sc!.staff!['.read']).not.toBe(true);
    expect(String(sc!.staff!['.read'])).toContain('gm@polar-village.hk');
    expect(String(sc!.staff!['.read'])).toContain('staff@polar-village.hk');
    expect(String(sc!.staff!['.read'])).toContain('editor@polar-village.hk');
  });

  it('CluesPage.tsx and personalPlot.ts stay zero-spoiler and isolate GM secrets & firebase static imports', () => {
    const cluesPage = fs.readFileSync(path.resolve(__dirname, '..', 'pages/CluesPage.tsx'), 'utf8');
    const personalPlot = fs.readFileSync(path.resolve(__dirname, '..', 'lib/personalPlot.ts'), 'utf8');
    const personalPlotGm = fs.readFileSync(path.resolve(__dirname, '..', 'lib/personalPlotGm.ts'), 'utf8');

    const forbidden = [
      '反轉',
      '防偽',
      '藍方',
      '藍隊',
      '紅隊',
      '紅鼻子',
      '聖誕老人',
      '馴鹿',
      '雪橇',
      '惡童感化村',
    ];
    for (const kw of forbidden) {
      expect(cluesPage).not.toContain(kw);
      expect(personalPlot).not.toContain(kw);
    }

    expect(cluesPage).not.toContain('輸入任務驗證碼');
    expect(cluesPage).toContain('已知線索');

    expect(personalPlot).not.toContain('SNOW-101');
    expect(personalPlot).not.toContain('STAR-404');
    expect(personalPlot).not.toMatch(/^import\s+[^'"]*['"]firebase\//m);

    expect(personalPlotGm).not.toMatch(/^import\s+[^'"]*['"]firebase\//m);
    expect(personalPlotGm).toContain('const existingSnap = await get(configRef);');
    expect(personalPlotGm).toContain('parsePlotConfig(existingSnap.val())');
  });
});

describe('RTDB Permission Denied Classification & Live Sync Auth Initialization Guards', () => {
  it('recognizes both Firebase v13 get() space-separated Permission denied and PERMISSION_DENIED errors', () => {
    expect(isFirebasePermissionDeniedError(new Error('Permission denied'))).toBe(true);
    expect(isFirebasePermissionDeniedError(new Error('PERMISSION_DENIED: Permission denied'))).toBe(true);
    expect(isFirebasePermissionDeniedError({ code: 'PERMISSION_DENIED' })).toBe(true);
    expect(isFirebasePermissionDeniedError(new Error('network error'))).toBe(false);
    expect(isFirebasePermissionDeniedError(null)).toBe(false);
  });

  it('classifies permission, config/domain/auth-provider, and offline errors cleanly in Traditional Chinese', () => {
    const permDiag = classifyLiveSyncError(new Error('Permission denied'));
    expect(permDiag.category).toBe('permission');
    expect(permDiag.message).toContain('寫入權限');
    expect(permDiag.message).toContain('安全規則');
    expect(formatLiveSyncErrorZh(new Error('Permission denied'))).toContain('寫入權限');

    const domainDiag = classifyLiveSyncError({ code: 'auth/unauthorized-domain' });
    expect(domainDiag.category).toBe('config');
    expect(domainDiag.message).toContain('授權網域');

    const anonDisabledDiag = classifyLiveSyncError({ code: 'auth/operation-not-allowed' });
    expect(anonDisabledDiag.category).toBe('config');
    expect(anonDisabledDiag.message).toContain('匿名登入');

    const apiKeyDiag = classifyLiveSyncError({ code: 'auth/invalid-api-key' });
    expect(apiKeyDiag.category).toBe('config');
    expect(apiKeyDiag.message).toContain('設定');

    const offlineDiag = classifyLiveSyncError(new Error('Client is offline'));
    expect(offlineDiag.category).toBe('offline');
    expect(offlineDiag.message).toContain('網路訊號不穩');
  });

  it('guarantees Auth readiness before getDatabase, resilient token-driven subscriptions, and unified permission checks across modules', () => {
    const liveSyncSrc = fs.readFileSync(path.resolve(__dirname, '..', 'lib/liveSync.ts'), 'utf8');
    const dbFnStart = liveSyncSrc.indexOf('export async function getFirebaseDatabaseLazy');
    expect(dbFnStart).toBeGreaterThan(-1);
    const dbSection = liveSyncSrc.slice(dbFnStart);
    const authInitIdx = dbSection.indexOf('await getFirebaseAuthLazy()');
    const getDbIdx = dbSection.indexOf('return getDatabase(app);');
    expect(authInitIdx).toBeGreaterThan(-1);
    expect(getDbIdx).toBeGreaterThan(authInitIdx);
    expect(liveSyncSrc).toContain('await auth.authStateReady()');
    expect(liveSyncSrc).toContain('onIdTokenChanged(auth');

    const ledgerSrc = fs.readFileSync(path.resolve(__dirname, '..', 'lib/gmEventLedger.ts'), 'utf8');
    expect(ledgerSrc).toContain('allowPlayerLiveScore || cfg.allowPlayerPropView');

    const unifiedModules = [
      'lib/itemSystem.ts',
      'lib/playerIdentity.ts',
      'lib/personalPlot.ts',
      'lib/secretScripts.ts',
      'lib/prizeRedemption.ts',
      'lib/snitchSystem.ts',
      'lib/gmEventLedger.ts',
    ];
    for (const relPath of unifiedModules) {
      const src = fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');
      expect(src).toContain('isFirebasePermissionDeniedError');
    }
  });

  it('exports runTransactionWithLiveSeed and uses it across item, snitch, and prize transactions to avoid cold-cache null aborts', () => {
    const liveSyncSrc = fs.readFileSync(path.resolve(__dirname, '..', 'lib/liveSync.ts'), 'utf8');
    expect(liveSyncSrc).toContain('export async function runTransactionWithLiveSeed');
    expect(liveSyncSrc).toContain('onValue(');
    expect(liveSyncSrc).toContain('runTransaction(');
    expect(liveSyncSrc).toContain('finally');

    for (const relPath of [
      'lib/itemSystem.ts',
      'lib/itemSystemGm.ts',
      'lib/snitchSystem.ts',
      'lib/prizeRedemptionGm.ts',
    ]) {
      const src = fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');
      expect(src).toContain('runTransactionWithLiveSeed');
    }
  });
});




