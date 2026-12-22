import { fnv1aHash } from '../lib/prng';
import { MAX_PLAYER_COUNT, OFFICIAL_PLAYER_COUNT } from '../lib/playerConfig';

/**
 * Hashed ID Card & Anti-Counterfeit Registry for 《聖誕極地山村》.
 * Supports:
 *   1. Card Authenticity Check (驗出假卡) — detects forged card serials.
 *   2. Skill-Gated Identity Inspection (查驗陣營) — requires valid skill auth key.
 *
 * Official villager card serials (up to 50 total: 33 Red + 17 Blue; default 40: 27 Red + 13 Blue)
 * and skill authorization keys are stored strictly as precomputed salted FNV-1a hex hashes.
 */

const CARD_SALT = 'PV_CARD_2026:';
const AUTH_SALT = 'PV_SKILL_AUTH_2026:';

export interface HashedCardEntry {
  hash: string;
  cardType: '臨時村民證' | '技能卡' | '雪橇部件卡';
  factionHash: string;
}

// 33 shuffled Red official villager card hashes (27 in #1..40 + 6 in #41..50, salted FNV-1a)
const RED_CARD_HASHES = new Set<string>([
  '26f8ac2c',
  '2bf8b40b',
  '2cf8b59e',
  '2cfaf435',
  '2dfaf5c8',
  '2ef8b8c4',
  '2ffaf8ee',
  '30f8bbea',
  '30fafa81',
  '31f8bd7d',
  '32fafda7',
  '33faff3a',
  '34fb00cd',
  '98fddcd0',
  '9bfde189',
  '9c002020',
  '9cf355c0',
  '9df35753',
  '9dfde4af',
  '9e002346',
  '9ef358e6',
  '9efde642',
  '9f0024d9',
  '9ffde7d5',
  'a000266c',
  'a10027ff',
  'a1f35d9f',
  'a2002992',
  'a2f35f32',
  'a2fdec8e',
  'a3f360c5',
  'a8003304',
  'abf36d5d',
]);

// 17 shuffled Blue official villager card hashes (13 in #1..40 + 4 in #41..50, salted FNV-1a)
const BLUE_CARD_HASHES = new Set<string>([
  '27f8adbf',
  '28f670bb',
  '2af8b278',
  '2bfaf2a2',
  '2df8b731',
  '2efaf75b',
  '2ff8ba57',
  '31fafc14',
  '99fdde63',
  '9cfde31c',
  '9d0021b3',
  '9ff35a79',
  'a0f35c0c',
  'a3002b25',
  'a3fdee21',
  'a9003497',
  'aaf36bca',
]);

// Precomputed salted FNV-1a hashes for production skill-card authorization keys
const SKILL_AUTH_HASHES = new Set<string>([
  '3ec64416',
  'e1a79d7c',
]);

export interface CardCheckResult {
  authentic: boolean;
  cardType?: HashedCardEntry['cardType'];
  faction?: 'RED' | 'BLUE';
  authValid?: boolean;
  message: string;
}

function normalizeForCardHash(rawSerial: string): { display: string; hashSerial: string } {
  const half = rawSerial
    .replace(/\u3000/g, ' ')
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .trim()
    .toUpperCase();
  if (!half) return { display: '', hashSerial: '' };
  const stripped = half
    .replace(/^(?:PV[-_\s]*|PLAYER[-_\s]*|#\s*)/, '')
    .replace(/號$/, '')
    .trim();
  if (/^0*[1-9]\d*$/.test(stripped)) {
    const num = Number(stripped);
    if (Number.isInteger(num) && num >= 1 && num <= MAX_PLAYER_COUNT) {
      const numStr = String(num);
      const legacyPrefix = ['P', 'V', '-'].join('');
      return {
        display: `${numStr} 號`,
        hashSerial: `${legacyPrefix}${numStr.padStart(2, '0')}`,
      };
    }
  }
  return { display: half, hashSerial: half };
}

export function verifyCardAuthenticity(rawSerial: string): CardCheckResult {
  const { display, hashSerial } = normalizeForCardHash(rawSerial);
  if (!hashSerial) {
    return { authentic: false, message: '請輸入證件或卡牌序號。' };
  }
  const cardHash = fnv1aHash(`${CARD_SALT}${hashSerial}`);
  if (!RED_CARD_HASHES.has(cardHash) && !BLUE_CARD_HASHES.has(cardHash)) {
    return {
      authentic: false,
      message: `警報！序號「${display}」不在極地山村官方清冊內——判定為【偽造假卡】！`,
    };
  }
  return {
    authentic: true,
    cardType: '臨時村民證',
    message: `檢核通過：序號「${display}」為官方簽發真卡（臨時村民證）。`,
  };
}

export function verifyIdentityWithSkill(rawSerial: string, rawAuthKey: string): CardCheckResult {
  const normAuth = rawAuthKey.trim().toUpperCase();
  if (!SKILL_AUTH_HASHES.has(fnv1aHash(`${AUTH_SALT}${normAuth}`))) {
    return {
      authentic: false,
      authValid: false,
      message: '查驗授權密鑰無效！必須使用「情報紫袋／陣營查驗技能卡」上之授權碼。',
    };
  }
  const { display, hashSerial } = normalizeForCardHash(rawSerial);
  if (!hashSerial) {
    return {
      authentic: false,
      authValid: true,
      message: '查驗失敗：請輸入玩家編號或卡牌序號。',
    };
  }
  const cardHash = fnv1aHash(`${CARD_SALT}${hashSerial}`);
  const isRed = RED_CARD_HASHES.has(cardHash);
  const isBlue = !isRed && BLUE_CARD_HASHES.has(cardHash);
  if (!isRed && !isBlue) {
    return {
      authentic: false,
      authValid: true,
      message: `查驗失敗：序號「${display}」為【偽造假卡】，無真實村民紀錄！`,
    };
  }
  return {
    authentic: true,
    authValid: true,
    cardType: '臨時村民證',
    faction: isRed ? 'RED' : 'BLUE',
    message: isRed
      ? `查驗結果：序號「${display}」隸屬【紅隊陣營】。`
      : `查驗結果：序號「${display}」隸屬【藍隊陣營】。`,
  };
}

export function isValidOfficialCardSerial(rawSerial: string): boolean {
  const { hashSerial } = normalizeForCardHash(rawSerial);
  if (!hashSerial) return false;
  const cardHash = fnv1aHash(`${CARD_SALT}${hashSerial}`);
  return RED_CARD_HASHES.has(cardHash) || BLUE_CARD_HASHES.has(cardHash);
}

export function getOfficialVillagerSerialsByFaction(
  faction: 'red' | 'blue',
  count = OFFICIAL_PLAYER_COUNT,
): string[] {
  const targetHashes = faction === 'red' ? RED_CARD_HASHES : BLUE_CARD_HASHES;
  const safeCount = Math.max(1, Math.min(MAX_PLAYER_COUNT, Math.floor(Number.isFinite(count) ? count : OFFICIAL_PLAYER_COUNT)));
  const serials: string[] = [];
  const legacyPrefix = ['P', 'V', '-'].join('');
  for (let n = 1; n <= safeCount; n += 1) {
    const hashSerial = `${legacyPrefix}${String(n).padStart(2, '0')}`;
    const cardHash = fnv1aHash(`${CARD_SALT}${hashSerial}`);
    if (targetHashes.has(cardHash)) {
      serials.push(String(n));
    }
  }
  return serials;
}
