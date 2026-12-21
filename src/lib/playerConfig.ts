export const OFFICIAL_PLAYER_COUNT = 40;
export const OFFICIAL_RED_COUNT = 27;
export const OFFICIAL_BLUE_COUNT = 13;

export const CARD_SERIAL_RE = /^([1-9]|[1-3][0-9]|40)$/;
export const CARD_SERIAL_IN_TEXT_RE = /(?:^|[^0-9])(?:PV-0?|PLAYER_0?|#0?)?([1-9]|[1-3][0-9]|40)(?:號)?(?=$|[^0-9])/i;
export const PRIZE_RECORD_KEY_RE = /^([1-9]|[1-3][0-9]|40)__[a-z0-9][a-z0-9_-]{1,63}$/;

/**
 * True only for canonical RTDB child keys `1`..`40` (no `PV-01` / `01` / `player_1` aliases).
 * Use when parsing serial-keyed RTDB maps so leftover legacy keys (e.g. `roster/PV-01`)
 * can never overwrite or duplicate the canonical entry after normalization.
 */
export function isCanonicalCardSerialKey(key: string): boolean {
  return CARD_SERIAL_RE.test(key);
}

export const OFFICIAL_FIRST_CARD_SERIAL = '1';
export const OFFICIAL_LAST_CARD_SERIAL = String(OFFICIAL_PLAYER_COUNT);
export const OFFICIAL_CARD_RANGE_LABEL = `${OFFICIAL_FIRST_CARD_SERIAL} 至 ${OFFICIAL_LAST_CARD_SERIAL} 號`;
export const OFFICIAL_CARD_RANGE_SHORT = `${OFFICIAL_FIRST_CARD_SERIAL}..${OFFICIAL_LAST_CARD_SERIAL}`;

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
