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
  canStaffControlLiveSync,
  formatLiveSyncErrorZh,
  parseCloudLiveState,
  resolveTwistSyncDecision,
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
  });
});
