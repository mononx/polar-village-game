import { describe, expect, it } from 'vitest';
import {
  extractStaffPassCode,
  parseStaffCluePass,
  resolvePuzzleClueInfoBySlug,
} from '../lib/staffCluePass';
import { forceMarkPuzzleSolvedAndClaimed, loadPuzzleSession, savePuzzleSession } from '../lib/storage';

describe('staffCluePass', () => {
  it('extracts 6-digit staff pass code from bare digits, hash URLs, and full URLs', () => {
    expect(extractStaffPassCode('582914')).toBe('582914');
    expect(extractStaffPassCode('  100000  ')).toBe('100000');
    expect(extractStaffPassCode('#/clues?pass=582914')).toBe('582914');
    expect(extractStaffPassCode('https://example.com/polar/#/clues?pass=991122')).toBe('991122');
    expect(extractStaffPassCode('https://example.com/polar/#/clues?foo=1&pass=345678&bar=2')).toBe('345678');

    // Must not collide with puzzle lookup codes or non-6-digit strings
    expect(extractStaffPassCode('4RHF46')).toBeNull();
    expect(extractStaffPassCode('T000')).toBeNull();
    expect(extractStaffPassCode('12345')).toBeNull();
    expect(extractStaffPassCode('1234567')).toBeNull();
    expect(extractStaffPassCode('')).toBeNull();
  });

  it('parses valid pass records and sanitizes claimedBy entries', () => {
    const parsed = parseStaffCluePass('582914', {
      code: '582914',
      puzzleSlug: 'tao-r1-1',
      puzzleCode: '逃 R1.1',
      puzzleTitle: '塵封倉庫',
      createdBy: '關主',
      createdAtMs: 1000,
      expiresAtMs: 301000,
      maxClaims: 5,
      claimedBy: {
        '5': 'uid_a',
        '12': 'uid_b',
        invalid: 'uid_bad',
      },
    });

    expect(parsed).toEqual({
      code: '582914',
      puzzleSlug: 'tao-r1-1',
      puzzleCode: '逃 R1.1',
      puzzleTitle: '塵封倉庫',
      createdBy: '關主',
      createdAtMs: 1000,
      expiresAtMs: 301000,
      maxClaims: 5,
      claimedBy: {
        '5': 'uid_a',
        '12': 'uid_b',
      },
    });
    expect(parseStaffCluePass('bad', { puzzleSlug: 'tao-r1-1' })).toBeNull();
  });

  it('resolves clue metadata for both web and physical puzzles', () => {
    const web = resolvePuzzleClueInfoBySlug('tao-r1-1');
    expect(web?.title).toBe('塵封倉庫');
    expect(web?.clueBody.length).toBeGreaterThan(10);

    const phys = resolvePuzzleClueInfoBySlug('tao-r3-2');
    expect(phys?.slug).toBe('tao-r3-2');
    expect(phys?.clueBody.length).toBeGreaterThan(10);
  });

  it('forceMarkPuzzleSolvedAndClaimed overwrites an expired/failed puzzle session to solved + claimed', () => {
    // Seed a mock localStorage for node test environment if needed
    const store = new Map<string, string>();
    const prevLS = (globalThis as { localStorage?: Storage }).localStorage;
    if (!prevLS) {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => {
            store.set(k, v);
          },
          removeItem: (k: string) => {
            store.delete(k);
          },
          clear: () => store.clear(),
          key: (i: number) => Array.from(store.keys())[i] ?? null,
          get length() {
            return store.size;
          },
        } as Storage,
      });
    }

    try {
      savePuzzleSession({
        puzzleId: 'tao-r1-1',
        status: 'timeout',
        startedAtMs: 1000,
        durationMs: 300000,
        solvedAtMs: null,
        claimedAtMs: null,
        cooldownUntilMs: null,
        reloadCount: 0,
        resetCount: 0,
        seedNum: null,
      });

      const updated = forceMarkPuzzleSolvedAndClaimed('tao-r1-1', 300, 999999);
      expect(updated.status).toBe('solved');
      expect(updated.solvedAtMs).toBe(999999);
      expect(updated.claimedAtMs).toBe(999999);

      const loaded = loadPuzzleSession('tao-r1-1', 300, null, false);
      expect(loaded.status).toBe('solved');
      expect(loaded.claimedAtMs).toBe(999999);
    } finally {
      if (!prevLS) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      }
    }
  });
});
