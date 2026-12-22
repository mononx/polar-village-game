export const OFFICIAL_PLAYER_COUNT = 40;
export const OFFICIAL_RED_COUNT = 27;
export const OFFICIAL_BLUE_COUNT = 13;

export const MIN_PLAYER_COUNT = 30;
export const MAX_PLAYER_COUNT = 50;

export function clampPlayerCount(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return OFFICIAL_PLAYER_COUNT;
  return Math.max(MIN_PLAYER_COUNT, Math.min(MAX_PLAYER_COUNT, Math.floor(n)));
}

export function computeDynamicFactionCounts(totalPlayers: number): {
  totalPlayers: number;
  blueCount: number;
  redCount: number;
} {
  const n = clampPlayerCount(totalPlayers);
  const blueCount = Math.round(n / 3);
  const redCount = n - blueCount;
  return { totalPlayers: n, blueCount, redCount };
}

export const CARD_SERIAL_RE = /^([1-9]|[1-4][0-9]|50)$/;
export const CARD_SERIAL_IN_TEXT_RE = /(?:^|[^0-9])(?:PV-0?|PLAYER_0?|#0?)?([1-9]|[1-4][0-9]|50)(?:號)?(?=$|[^0-9])/i;
export const PRIZE_RECORD_KEY_RE = /^([1-9]|[1-4][0-9]|50)__[a-z0-9][a-z0-9_-]{1,63}$/;

/**
 * True only for canonical RTDB child keys `1`..`50` (no `PV-01` / `01` / `player_1` aliases).
 * Use when parsing serial-keyed RTDB maps so leftover legacy keys (e.g. `roster/PV-01`)
 * can never overwrite or duplicate the canonical entry after normalization.
 */
export function isCanonicalCardSerialKey(key: string): boolean {
  return CARD_SERIAL_RE.test(key);
}

export function formatCardRangeLabel(count = MAX_PLAYER_COUNT): string {
  return `1 至 ${count} 號`;
}

export function formatCardRangeShort(count = MAX_PLAYER_COUNT): string {
  return `1..${count}`;
}

export const OFFICIAL_FIRST_CARD_SERIAL = '1';
export const OFFICIAL_LAST_CARD_SERIAL = String(MAX_PLAYER_COUNT);
export const OFFICIAL_CARD_RANGE_LABEL = formatCardRangeLabel(MAX_PLAYER_COUNT);
export const OFFICIAL_CARD_RANGE_SHORT = formatCardRangeShort(MAX_PLAYER_COUNT);

export function getAllOfficialCardSerials(count = OFFICIAL_PLAYER_COUNT): string[] {
  const list: string[] = [];
  for (let n = 1; n <= count; n += 1) {
    list.push(String(n));
  }
  return list;
}

export function toPlayerProfileKey(serial: string): string {
  const clean = String(serial).trim();
  return clean ? `player_${clean}` : '';
}

export function formatPlayerLabel(serial: string): string {
  const clean = String(serial).trim();
  return clean ? `${clean} 號` : '';
}
