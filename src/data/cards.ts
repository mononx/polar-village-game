import { fnv1aHash } from '../lib/prng';

/**
 * Hashed ID Card & Anti-Counterfeit Registry for 《聖誕極地山村》.
 * Supports:
 *   1. Card Authenticity Check (驗出假卡) — detects forged card serials.
 *   2. Skill-Gated Early Identity Inspection (提早知道身份) — requires valid skill auth code.
 *
 * Pre-configured with 30 official demo ID cards (20 Red 壞細路 + 10 Blue 好細路, 2:1 ratio)
 * plus 5 forged decoy serials for staff testing. Organizers can swap serials & regenerate
 * hashes before event day without changing UI logic.
 */

const CARD_SALT = 'PV_CARD_2026:';
const AUTH_SALT = 'PV_SKILL_AUTH_2026:';

export interface HashedCardEntry {
  hash: string;
  cardType: '臨時村民證' | '技能卡' | '雪橇部件卡';
  factionHash: string; // hashed 'RED' or 'BLUE'
}

function makeCardEntry(serial: string, faction: 'RED' | 'BLUE', cardType: HashedCardEntry['cardType'] = '臨時村民證'): HashedCardEntry {
  const norm = serial.trim().toUpperCase();
  return {
    hash: fnv1aHash(`${CARD_SALT}${norm}`),
    cardType,
    factionHash: fnv1aHash(`${CARD_SALT}${norm}:${faction}`),
  };
}

// 30 Official Demo Villager ID Cards: PV-01..PV-20 (RED 壞細路), PV-21..PV-30 (BLUE 好細路)
// (In real event, randomize the assignment list before printing!)
const OFFICIAL_CARDS: HashedCardEntry[] = [
  ...Array.from({ length: 20 }, (_, i) => makeCardEntry(`PV-${String(i + 1).padStart(2, '0')}`, 'RED')),
  ...Array.from({ length: 10 }, (_, i) => makeCardEntry(`PV-${String(i + 21).padStart(2, '0')}`, 'BLUE')),
];

const CARD_MAP = new Map<string, HashedCardEntry>(OFFICIAL_CARDS.map((c) => [c.hash, c]));

// Valid one-time / skill-card authorization codes for Early Faction Check (提早知身份)
const VALID_INSPECT_AUTH_HASHES = new Set([
  fnv1aHash(`${AUTH_SALT}SCAN-2026`),
  fnv1aHash(`${AUTH_SALT}EYE-SANTA`),
  fnv1aHash(`${AUTH_SALT}VERIFY-01`),
  fnv1aHash(`${AUTH_SALT}1225`),
]);

export interface CardCheckResult {
  authentic: boolean;
  cardType?: HashedCardEntry['cardType'];
  faction?: 'RED' | 'BLUE';
  authValid?: boolean;
  message: string;
}

export function verifyCardAuthenticity(rawSerial: string): CardCheckResult {
  const norm = rawSerial.trim().toUpperCase();
  if (!norm) {
    return { authentic: false, message: '請輸入證件或卡牌序號（例如 PV-01）' };
  }
  const entry = CARD_MAP.get(fnv1aHash(`${CARD_SALT}${norm}`));
  if (!entry) {
    return {
      authentic: false,
      message: `警報！序號「${norm}」不在極地山村官方清冊內——判定為【偽造假卡】！`,
    };
  }
  return {
    authentic: true,
    cardType: entry.cardType,
    message: `檢核通過：序號「${norm}」為官方簽發真卡（${entry.cardType}）。`,
  };
}

export function verifyIdentityWithSkill(rawSerial: string, rawAuthCode: string): CardCheckResult {
  const normAuth = rawAuthCode.trim().toUpperCase();
  if (!VALID_INSPECT_AUTH_HASHES.has(fnv1aHash(`${AUTH_SALT}${normAuth}`))) {
    return {
      authentic: false,
      authValid: false,
      message: '查驗授權密鑰無效！必須使用「情報紫袋／陣營查驗技能卡」上之授權碼。',
    };
  }
  const norm = rawSerial.trim().toUpperCase();
  const entry = CARD_MAP.get(fnv1aHash(`${CARD_SALT}${norm}`));
  if (!entry) {
    return {
      authentic: false,
      authValid: true,
      message: `查驗失敗：序號「${norm}」為【偽造假卡】，無真實村民紀錄！`,
    };
  }
  const isRed = fnv1aHash(`${CARD_SALT}${norm}:RED`) === entry.factionHash;
  return {
    authentic: true,
    authValid: true,
    cardType: entry.cardType,
    faction: isRed ? 'RED' : 'BLUE',
    message: isRed
      ? `真身顯現：「${norm}」隸屬【紅隊・壞細路（聖誕惡魔爪牙）】`
      : `真身顯現：「${norm}」隸屬【藍隊・好細路（洗心者）】`,
  };
}
