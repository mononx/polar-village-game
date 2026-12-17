export const OFFICIAL_PLAYER_COUNT = 40;
export const OFFICIAL_RED_COUNT = 27;
export const OFFICIAL_BLUE_COUNT = 13;

export const CARD_SERIAL_RE = /^PV-(0[1-9]|[1-3][0-9]|40)$/;
export const CARD_SERIAL_IN_TEXT_RE = /\bPV-(0[1-9]|[1-3][0-9]|40)\b/i;
export const PRIZE_RECORD_KEY_RE = /^PV-(0[1-9]|[1-3][0-9]|40)__[a-z0-9][a-z0-9_-]{1,63}$/;

export const OFFICIAL_FIRST_CARD_SERIAL = 'PV-01';
export const OFFICIAL_LAST_CARD_SERIAL = `PV-${String(OFFICIAL_PLAYER_COUNT).padStart(2, '0')}`;
export const OFFICIAL_CARD_RANGE_LABEL = `${OFFICIAL_FIRST_CARD_SERIAL} 至 ${OFFICIAL_LAST_CARD_SERIAL}`;
export const OFFICIAL_CARD_RANGE_SHORT = `${OFFICIAL_FIRST_CARD_SERIAL}..${OFFICIAL_LAST_CARD_SERIAL}`;

export function getAllOfficialCardSerials(count = OFFICIAL_PLAYER_COUNT): string[] {
  const list: string[] = [];
  for (let n = 1; n <= count; n += 1) {
    list.push(`PV-${String(n).padStart(2, '0')}`);
  }
  return list;
}
