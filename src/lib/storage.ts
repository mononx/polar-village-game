/**
 * 4-Layer Anti-F5 & Cookie Session Persistence for 《聖誕極地山村》.
 * Mirrors critical timer, cooldown, reloadCount, seed, and puzzle state across:
 *   1. document.cookie (compact payload < 500 bytes, SameSite=Lax, 24h)
 *   2. localStorage (full JSON snapshot)
 *   3. sessionStorage (compact backup)
 *   4. window.name (restricted-context fallback)
 *
 * On load, merges all surviving layers using the STRICTEST anti-cheat values
 * (earliest startedAtMs, highest reloadCount, latest cooldownUntilMs) and
 * immediately re-syncs all 4 layers so clearing only Cookie or only localStorage
 * cannot reset the timer or reroll a seeded board.
 */

export type PuzzleStatus = 'ready' | 'playing' | 'solved' | 'timeout';

export interface PuzzleSession<TState = unknown> {
  puzzleId: string;
  status: PuzzleStatus;
  startedAtMs: number | null;
  durationMs: number;
  solvedAtMs: number | null;
  claimedAtMs?: number | null;
  cooldownUntilMs: number | null;
  reloadCount: number;
  resetCount: number;
  seedNum: number | null;
  extraDurationMs?: number;
  zaWarudoPin?: string;
  summaryNote?: string;
  puzzleState?: TState;
}

const COOKIE_MAX_AGE = 86400;

function keyFor(puzzleId: string) {
  const safe = puzzleId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return {
    cookie: `pv_p_${safe}`,
    storage: `polar_puzzle_v1_${safe}`,
    winPrefix: `PV_SESS_${safe}::`,
  };
}

export function encodeCompactMeta(s: PuzzleSession): string {
  const base = [
    'pv1',
    s.status,
    s.startedAtMs ?? 0,
    s.durationMs,
    s.solvedAtMs ?? 0,
    s.cooldownUntilMs ?? 0,
    s.reloadCount ?? 0,
    s.resetCount ?? 0,
    s.seedNum ?? 0,
    encodeURIComponent(s.summaryNote ?? ''),
    s.claimedAtMs ?? 0,
  ];
  if ((s.extraDurationMs && s.extraDurationMs > 0) || s.zaWarudoPin) {
    base.push(s.extraDurationMs ?? 0, encodeURIComponent(s.zaWarudoPin ?? ''));
  }
  return base.join('|');
}

export function decodeCompactMeta(puzzleId: string, raw: string): PuzzleSession | null {
  if (typeof raw !== 'string') return null;
  const p = raw.split('|');
  if ((p.length < 10 || p.length > 13) || p[0] !== 'pv1') return null;
  const status = p[1] as PuzzleStatus;
  if (!['ready', 'playing', 'solved', 'timeout'].includes(status)) return null;
  const extraDurationMs = p.length >= 12 ? Number(p[11]) || 0 : 0;
  const zaWarudoPin = p.length >= 13 && p[12] ? decodeURIComponent(p[12]) : undefined;
  return {
    puzzleId,
    status,
    startedAtMs: Number(p[2]) || null,
    durationMs:
      p[3] !== '' && Number.isFinite(Number(p[3])) ? Math.max(0, Number(p[3])) : 300_000,
    solvedAtMs: Number(p[4]) || null,
    claimedAtMs: p.length >= 11 ? Number(p[10]) || null : null,
    cooldownUntilMs: Number(p[5]) || null,
    reloadCount: Number(p[6]) || 0,
    resetCount: Number(p[7]) || 0,
    seedNum: Number(p[8]) || null,
    ...(extraDurationMs > 0 ? { extraDurationMs } : {}),
    ...(zaWarudoPin ? { zaWarudoPin } : {}),
    summaryNote: p[9] ? decodeURIComponent(p[9]) : undefined,
  };
}

function writeCookie(name: string, value: string, maxAgeSec: number): void {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeSec}; SameSite=Lax`;
  } catch {
    // ignore in restricted contexts
  }
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const prefix = `${name}=`;
    for (let part of document.cookie.split(';')) {
      part = part.trim();
      if (part.startsWith(prefix)) {
        return decodeURIComponent(part.slice(prefix.length));
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export const PUZZLE_SESSION_UPDATED_EVENT = 'polar-puzzle-session-updated';

function emitPuzzleSessionUpdated(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event(PUZZLE_SESSION_UPDATED_EVENT));
    }
  } catch {
    // ignore
  }
}

export function savePuzzleSession<TState>(session: PuzzleSession<TState>): void {
  const keys = keyFor(session.puzzleId);
  const compact = encodeCompactMeta(session);
  writeCookie(keys.cookie, compact, COOKIE_MAX_AGE);
  try {
    localStorage.setItem(keys.storage, JSON.stringify(session));
  } catch {
    // ignore
  }
  try {
    sessionStorage.setItem(keys.storage, compact);
  } catch {
    // ignore
  }
  try {
    if (typeof window !== 'undefined') {
      window.name = keys.winPrefix + compact;
    }
  } catch {
    // ignore
  }
  emitPuzzleSessionUpdated();
}

export function clearPuzzleSession(puzzleId: string): void {
  const keys = keyFor(puzzleId);
  writeCookie(keys.cookie, '', 0);
  try {
    localStorage.removeItem(keys.storage);
  } catch {
    // ignore
  }
  try {
    sessionStorage.removeItem(keys.storage);
  } catch {
    // ignore
  }
  try {
    if (typeof window !== 'undefined' && typeof window.name === 'string' && window.name.startsWith(keys.winPrefix)) {
      window.name = '';
    }
  } catch {
    // ignore
  }
  emitPuzzleSessionUpdated();
}

export function unclaimPuzzleReward<TState>(
  puzzleId: string,
  session: PuzzleSession<TState>,
): PuzzleSession<TState> {
  clearPuzzleSession(puzzleId);
  const updated: PuzzleSession<TState> = {
    ...session,
    puzzleId,
    status: 'solved',
    claimedAtMs: null,
  };
  savePuzzleSession(updated);
  return updated;
}

/**
 * Forces a puzzle session (even if previously expired/failed or still running)
 * into a clean `solved` + `claimedAtMs` state for staff pass-code clue sync.
 */
export function forceMarkPuzzleSolvedAndClaimed(
  puzzleId: string,
  durationSec: number,
  nowMs = Date.now(),
): PuzzleSession {
  clearPuzzleSession(puzzleId);
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));
  const updated: PuzzleSession = {
    puzzleId,
    status: 'solved',
    startedAtMs: ts,
    durationMs: durationSec <= 0 ? 0 : Math.max(60, Math.floor(durationSec)) * 1000,
    solvedAtMs: ts,
    claimedAtMs: ts,
    cooldownUntilMs: null,
    reloadCount: 0,
    resetCount: 0,
    seedNum: null,
  };
  savePuzzleSession(updated);
  return updated;
}

export function createEmptySession<TState>(
  puzzleId: string,
  durationSec: number,
  seedNum: number | null = null,
): PuzzleSession<TState> {
  return {
    puzzleId,
    status: 'ready',
    startedAtMs: null,
    durationMs: durationSec <= 0 ? 0 : durationSec * 1000,
    solvedAtMs: null,
    claimedAtMs: null,
    cooldownUntilMs: null,
    reloadCount: 0,
    resetCount: 0,
    seedNum,
  };
}

export function mergeStrictestCandidates<TState>(
  candidates: PuzzleSession<TState>[],
): PuzzleSession<TState> {
  const rank: Record<PuzzleStatus, number> = { ready: 0, playing: 1, timeout: 2, solved: 3 };
  const sorted = [...candidates].sort((a, b) => {
    const rd = rank[b.status] - rank[a.status];
    if (rd !== 0) return rd;
    if (a.startedAtMs && b.startedAtMs && a.startedAtMs !== b.startedAtMs) {
      return a.startedAtMs - b.startedAtMs;
    }
    return (b.reloadCount || 0) - (a.reloadCount || 0);
  });

  const chosen: PuzzleSession<TState> = { ...sorted[0], claimedAtMs: sorted[0].claimedAtMs ?? null };
  for (const c of sorted) {
    if (c.startedAtMs && (!chosen.startedAtMs || c.startedAtMs < chosen.startedAtMs)) {
      chosen.startedAtMs = c.startedAtMs;
    }
    if (c.solvedAtMs && (!chosen.solvedAtMs || c.solvedAtMs < chosen.solvedAtMs)) {
      chosen.solvedAtMs = c.solvedAtMs;
    }
    if (c.claimedAtMs && (!chosen.claimedAtMs || c.claimedAtMs < chosen.claimedAtMs)) {
      chosen.claimedAtMs = c.claimedAtMs;
    }
    if ((c.reloadCount || 0) > (chosen.reloadCount || 0)) {
      chosen.reloadCount = c.reloadCount;
    }
    if ((c.resetCount || 0) > (chosen.resetCount || 0)) {
      chosen.resetCount = c.resetCount;
    }
    if (c.cooldownUntilMs && (!chosen.cooldownUntilMs || c.cooldownUntilMs > chosen.cooldownUntilMs)) {
      chosen.cooldownUntilMs = c.cooldownUntilMs;
    }
    if (c.seedNum && !chosen.seedNum) {
      chosen.seedNum = c.seedNum;
    }
    if ((c.extraDurationMs || 0) > (chosen.extraDurationMs || 0)) {
      chosen.extraDurationMs = c.extraDurationMs;
      if (c.durationMs > chosen.durationMs) {
        chosen.durationMs = c.durationMs;
      }
      if (c.zaWarudoPin) {
        chosen.zaWarudoPin = c.zaWarudoPin;
      }
    } else if (c.zaWarudoPin && !chosen.zaWarudoPin) {
      chosen.zaWarudoPin = c.zaWarudoPin;
    }
    if (c.summaryNote && !chosen.summaryNote) {
      chosen.summaryNote = c.summaryNote;
    }
    if (c.puzzleState !== undefined && chosen.puzzleState === undefined) {
      chosen.puzzleState = c.puzzleState;
    }
  }
  if (chosen.claimedAtMs) {
    chosen.status = 'solved';
  }
  return chosen;
}

export function loadPuzzleSession<TState>(
  puzzleId: string,
  durationSec: number,
  defaultSeed: number | null,
  countAsReload: boolean,
): PuzzleSession<TState> {
  const isUnlimited = durationSec <= 0;
  const keys = keyFor(puzzleId);
  const candidates: PuzzleSession<TState>[] = [];

  const cookieRaw = readCookie(keys.cookie);
  if (cookieRaw) {
    const dec = decodeCompactMeta(puzzleId, cookieRaw) as PuzzleSession<TState> | null;
    if (dec) candidates.push(dec);
  }
  try {
    const lsRaw = localStorage.getItem(keys.storage);
    if (lsRaw) {
      const parsed = JSON.parse(lsRaw) as PuzzleSession<TState>;
      if (parsed && parsed.puzzleId === puzzleId && ['ready', 'playing', 'solved', 'timeout'].includes(parsed.status)) {
        candidates.push(parsed);
      }
    }
  } catch {
    // ignore
  }
  try {
    const ssRaw = sessionStorage.getItem(keys.storage);
    if (ssRaw) {
      const dec = decodeCompactMeta(puzzleId, ssRaw) as PuzzleSession<TState> | null;
      if (dec) candidates.push(dec);
    }
  } catch {
    // ignore
  }
  try {
    if (typeof window !== 'undefined' && typeof window.name === 'string' && window.name.startsWith(keys.winPrefix)) {
      const dec = decodeCompactMeta(puzzleId, window.name.slice(keys.winPrefix.length)) as PuzzleSession<TState> | null;
      if (dec) candidates.push(dec);
    }
  } catch {
    // ignore
  }

  if (candidates.length === 0) {
    return createEmptySession<TState>(puzzleId, durationSec, defaultSeed);
  }

  const chosen = mergeStrictestCandidates(candidates);
  if (isUnlimited) {
    chosen.durationMs = 0;
    if (chosen.status === 'timeout') {
      chosen.status = 'playing';
    }
  } else if (countAsReload && chosen.status === 'playing') {
    chosen.reloadCount = (chosen.reloadCount || 0) + 1;
  }
  if (chosen.status !== 'ready') {
    savePuzzleSession(chosen);
  }
  return chosen;
}

export function computeRemainingMs(session: PuzzleSession, now = Date.now()): number {
  if (!session.startedAtMs) return session.durationMs;
  const ref = session.status === 'solved' && session.solvedAtMs ? session.solvedAtMs : now;
  return Math.min(session.durationMs, Math.max(0, session.durationMs - (ref - session.startedAtMs)));
}

export function formatMMSS(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function formatClock(ms: number): string {
  return new Date(ms).toTimeString().slice(0, 8);
}

export interface UnclaimedSolvedPuzzleEntry {
  puzzleId: string;
  solvedAtMs: number;
}

const PUZZLE_STORAGE_PREFIX = 'polar_puzzle_v1_';
const PRIZE_CACHE_STORAGE_PREFIX = 'polar_prize_cache_v1_';

export function listUnclaimedSolvedPuzzles(cardSerial?: string | null): UnclaimedSolvedPuzzleEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const results: Array<{ puzzleId: string; solvedAtMs: number; sortMs: number }> = [];
    const serial = typeof cardSerial === 'string' ? cardSerial.trim() : '';

    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(PUZZLE_STORAGE_PREFIX)) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;

      let parsed: Partial<PuzzleSession> | null = null;
      try {
        parsed = JSON.parse(raw) as Partial<PuzzleSession>;
      } catch {
        continue;
      }
      if (!parsed || parsed.status !== 'solved' || parsed.claimedAtMs) continue;

      const puzzleId =
        typeof parsed.puzzleId === 'string' && parsed.puzzleId.trim()
          ? parsed.puzzleId.trim()
          : key.slice(PUZZLE_STORAGE_PREFIX.length);
      if (!puzzleId) continue;

      if (serial) {
        try {
          const cachedPrizeRaw = localStorage.getItem(
            `${PRIZE_CACHE_STORAGE_PREFIX}${serial}__${puzzleId}`,
          );
          if (cachedPrizeRaw) {
            const cachedPrize = JSON.parse(cachedPrizeRaw) as { status?: string };
            if (cachedPrize?.status === 'redeemed') continue;
          }
        } catch {
          // ignore malformed cache entry
        }
      }

      const solvedAtMs = typeof parsed.solvedAtMs === 'number' ? parsed.solvedAtMs : 0;
      const sortMs = solvedAtMs || (typeof parsed.startedAtMs === 'number' ? parsed.startedAtMs : 0);
      results.push({ puzzleId, solvedAtMs, sortMs });
    }

    results.sort((a, b) => b.sortMs - a.sortMs);
    return results.map(({ puzzleId, solvedAtMs }) => ({ puzzleId, solvedAtMs }));
  } catch {
    return [];
  }
}
