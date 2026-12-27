import { getOfficialVillagerSerialsByFaction } from '../data/cards';
import {
  publishAreaBarrierActionInCloud,
  type CheckpointId,
} from './areaControlSync';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureStaffAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError,
  subscribeAuthedRtdbValue,
  subscribeStaffRtdbNodes,
} from './liveSync';
import {
  MAX_PLAYER_COUNT,
  clampPlayerCount,
  getAllOfficialCardSerials,
  isCanonicalCardSerialKey,
  toPlayerProfileKey,
} from './playerConfig';
import {
  ensurePlayerCloudAuth,
  isValidCardSerialFormat,
  normalizeCardSerial,
} from './playerIdentity';
import {
  LOCAL_SNITCH_EVENT,
  isJailRecordActive,
  readLocalSnitchStore,
  type SnitchExposureRecord,
} from './snitchSystem';
import { parseAllSnitchExposures } from './snitchSystemGm';

export const BASE_SYSTEM_ROOT = 'baseSystem';
export const LOCAL_BASE_SYSTEM_KEY = 'polar_base_system_local_v1';
export const LOCAL_BASE_SYSTEM_EVENT = 'polar-local-base-system-change';

/** 上限：單次組隊最多 5 人；一般投幣上限 3 格；若有紅鼻隊長於上限外額外 +1 格（最高 +4 格） */
export const MAX_TEAM_BET_SIZE = 5;
export const MAX_BASE_BET_STEPS = 3;
export const MAX_SINGLE_BET_STEPS = 4;
export const STICKERS_PER_PAID_STEP = 2;
export const MIN_BET_COINS = 1;
export const MAX_BET_COINS = 99;

export const DEFAULT_COOLDOWN_MINUTES = 10;
export const MIN_COOLDOWN_MINUTES = 1;
export const MAX_COOLDOWN_MINUTES = 60;

/** 允許前線裝置與伺服器時鐘之微小偏差（防止戶外弱網誤擋），同時阻擋偽造過去時間 */
export const BET_TIMESTAMP_PAST_TOLERANCE_MS = 120 * 1000;
export const BET_TIMESTAMP_FUTURE_TOLERANCE_MS = 30 * 1000;

export const STAFF_CONFIDENTIAL_BET_DONE_MSG = '✅ 已完成投幣登記（派發統一金色貼紙）';

export type EffectiveFaction = 'red' | 'blue';
export type BetDirection = '+' | '-';
export type CoinBetLogStatus = 'pending' | 'settled';

export interface BaseSystemConfig {
  cooldownMinutes: number;
  updatedAtMs: number;
  updatedBy?: string;
}

export interface PlayerCooldownRecord {
  baseId: CheckpointId;
  playerId: string;
  cardSerial: string;
  betAtMs: number;
  betTimeText: string;
  cooldownEndAt: number;
  cooldownMinutes: number;
  lastLogId: string;
  submittedByRole?: string;
  updatedAtMs: number;
}

export interface PlayerJailStatus {
  playerId: string;
  cardSerial: string;
  isJailed: boolean;
  updatedAtMs: number;
  updatedBy?: string;
}

/**
 * 僅供生效中之「轉身份道具」寫入覆寫真實陣營。
 * 「假身份卡」等防查驗道具絕不寫入此節點，投幣判定仍依真實底牌計算。
 */
export interface PlayerFactionOverride {
  playerId: string;
  cardSerial: string;
  faction: EffectiveFaction;
  active: boolean;
  source?: string;
  updatedAtMs: number;
  updatedBy?: string;
}

export interface CoinBetMemberResolution {
  playerId: string;
  cardSerial: string;
  playerName: string;
  baseFaction: EffectiveFaction;
  effectiveFaction: EffectiveFaction;
  switchedByItem: boolean;
  overrideSource?: string;
}

export interface CoinBetOutcome {
  hasBlue: boolean;
  direction: BetDirection;
  coins: number;
  coinsPerStep: 2 | 3;
  isSoloBlue: boolean;
  baseSteps: number;
  redNoseBonus: 0 | 1;
  cappedByLimit: boolean;
  remainderCoins: number;
  stickersToAward: number;
  steps: number;
  delta: number;
  ruleLabel: string;
}

export interface CoinBetLogRecord {
  id: string;
  baseId: CheckpointId;
  playerIds: string[];
  cardSerials: string[];
  playerNames: string[];
  coins: number;
  stepCount?: number;
  coinsPerStep?: 2 | 3;
  baseSteps?: number;
  redNoseBonus?: 0 | 1;
  cappedByLimit?: boolean;
  isSoloBlue?: boolean;
  remainderCoins?: number;
  stickersToAward?: number;
  ruleLabel?: string;
  hasRedNoseCaptain?: boolean;
  manualDirection?: BetDirection;
  betAtMs: number;
  betTimeText: string;
  cooldownEndAt: number;
  cooldownMinutes: number;
  submittedByRole: string;
  submittedByEmail?: string;
  status: CoinBetLogStatus;
  direction?: BetDirection;
  delta?: number;
  hasBlue?: boolean;
  resolvedMembers?: CoinBetMemberResolution[];
  settledAtMs?: number;
  settledBy?: string;
  areaLogId?: string;
  updatedAtMs: number;
}

export type CooldownsByBase = Record<CheckpointId, Record<string, PlayerCooldownRecord>>;

export const DEFAULT_BASE_SYSTEM_CONFIG: BaseSystemConfig = {
  cooldownMinutes: DEFAULT_COOLDOWN_MINUTES,
  updatedAtMs: 0,
};

const CHECKPOINT_IDS: readonly CheckpointId[] = [1, 2, 3, 4, 5];

export function createEmptyCooldownsByBase(): CooldownsByBase {
  return { 1: {}, 2: {}, 3: {}, 4: {}, 5: {} };
}

export function clampCooldownMinutes(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_COOLDOWN_MINUTES;
  return Math.max(MIN_COOLDOWN_MINUTES, Math.min(MAX_COOLDOWN_MINUTES, Math.floor(n)));
}

export function clampBetCoins(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_BET_COINS, Math.floor(n)));
}

/**
 * 保密不洩漏陣營之前線最低投幣門檻：
 * - 有紅鼻隊長：允許 1 枚起（額外 +1 格）
 * - 2 人組（不論紅紅／紅藍／藍藍均為每 3 枚推 1 格）：至少 3 枚
 * - 1 人（藍隊單人僅需 2 枚）或 3–5 人（每 2 枚推 1 格）：至少 2 枚
 */
export function getMinCoinsForBet(playerCount: number, hasRedNoseCaptain = false): number {
  if (hasRedNoseCaptain) return MIN_BET_COINS;
  return playerCount === 2 ? 3 : 2;
}

export interface StaffStickerGuidance {
  exact: number | null;
  paidStepsExact: number | null;
  generalStickers: number;
  soloBlueStickers: number;
}

/**
 * 保密計算關主應派發之「統一金色貼紙」數量（每「付費」推動 1 格派發 2 張；紅鼻隊長免費 +1 格不計貼紙）。
 * 當為「1 人且無紅鼻隊長」時，若 2 幣/格與 3 幣/格所得付費格數不同，回傳 exact: null 並同時給出兩組數值避免洩漏陣營。
 */
export function computeStickerGuidanceForStaff(
  playerCount: number,
  coins: number,
  hasRedNoseCaptain = false,
): StaffStickerGuidance {
  const safeCoins = clampBetCoins(coins);
  if (playerCount === 1 && !hasRedNoseCaptain) {
    const generalPaidSteps = Math.min(MAX_BASE_BET_STEPS, Math.floor(safeCoins / 3));
    const soloBluePaidSteps = Math.min(MAX_BASE_BET_STEPS, Math.floor(safeCoins / 2));
    const generalStickers = generalPaidSteps * STICKERS_PER_PAID_STEP;
    const soloBlueStickers = soloBluePaidSteps * STICKERS_PER_PAID_STEP;
    if (generalStickers === soloBlueStickers) {
      return {
        exact: generalStickers,
        paidStepsExact: generalPaidSteps,
        generalStickers,
        soloBlueStickers,
      };
    }
    return {
      exact: null,
      paidStepsExact: null,
      generalStickers,
      soloBlueStickers,
    };
  }
  const rate = playerCount === 2 ? 3 : 2;
  const paidSteps = Math.min(MAX_BASE_BET_STEPS, Math.floor(safeCoins / rate));
  const exact = paidSteps * STICKERS_PER_PAID_STEP;
  return {
    exact,
    paidStepsExact: paidSteps,
    generalStickers: exact,
    soloBlueStickers: exact,
  };
}

export function parsePlayerNumberListInput(
  raw: string,
  maxPlayerCount = MAX_PLAYER_COUNT,
): { valid: string[]; invalid: string[] } {
  const maxCount = clampPlayerCount(maxPlayerCount);
  const normalized = raw
    .replace(/\u3000/g, ' ')
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[、，,;/]+/g, ' ')
    .trim();
  if (!normalized) return { valid: [], invalid: [] };
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const tok of tokens) {
    const clean = normalizeCardSerial(tok);
    const num = Number(clean);
    if (isValidCardSerialFormat(clean) && Number.isFinite(num) && num <= maxCount) {
      if (!seen.has(clean)) {
        seen.add(clean);
        valid.push(clean);
      }
    } else {
      invalid.push(tok);
    }
  }
  return { valid, invalid };
}

export function formatClockHMS(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '--:--:--';
  const d = new Date(timestampMs);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

export function formatRemainingMMSS(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil((Number.isFinite(remainingMs) ? remainingMs : 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function generateCoinLogId(nowMs = Date.now()): string {
  const tsPart = Math.max(0, Math.floor(nowMs)).toString(36);
  const randPart = Math.floor(Math.random() * 0xffffff)
    .toString(36)
    .padStart(5, '0')
    .slice(0, 5);
  return `bet_${tsPart}_${randPart}`;
}

function sanitizeFaction(raw: unknown): EffectiveFaction | null {
  if (raw === 'blue' || raw === 'red') return raw;
  return null;
}

function sanitizeShortText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed || undefined;
}

export function parseBaseSystemConfig(raw: unknown): BaseSystemConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_BASE_SYSTEM_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const cooldownMinutes = clampCooldownMinutes(obj.cooldownMinutes);
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : 0;
  const updatedBy = sanitizeShortText(obj.updatedBy, 32);
  return {
    cooldownMinutes,
    updatedAtMs,
    ...(updatedBy ? { updatedBy } : {}),
  };
}

export function parsePlayerCooldown(
  baseId: CheckpointId,
  fallbackPlayerKey: string,
  raw: unknown,
): PlayerCooldownRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const serialSource =
    typeof obj.cardSerial === 'string' && obj.cardSerial.trim()
      ? obj.cardSerial
      : fallbackPlayerKey;
  const cardSerial = normalizeCardSerial(serialSource);
  if (!isValidCardSerialFormat(cardSerial)) return null;
  const betAtMs = typeof obj.betAtMs === 'number' && Number.isFinite(obj.betAtMs) ? Math.floor(obj.betAtMs) : 0;
  const cooldownEndAt =
    typeof obj.cooldownEndAt === 'number' && Number.isFinite(obj.cooldownEndAt)
      ? Math.floor(obj.cooldownEndAt)
      : 0;
  if (betAtMs <= 0 || cooldownEndAt <= 0) return null;
  const cooldownMinutes = clampCooldownMinutes(obj.cooldownMinutes);
  const betTimeText =
    typeof obj.betTimeText === 'string' && obj.betTimeText.trim()
      ? obj.betTimeText.trim().slice(0, 16)
      : formatClockHMS(betAtMs);
  const lastLogId = sanitizeShortText(obj.lastLogId, 64) ?? '';
  const submittedByRole = sanitizeShortText(obj.submittedByRole, 32);
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : betAtMs;
  return {
    baseId,
    playerId: toPlayerProfileKey(cardSerial),
    cardSerial,
    betAtMs,
    betTimeText,
    cooldownEndAt,
    cooldownMinutes,
    lastLogId,
    ...(submittedByRole ? { submittedByRole } : {}),
    updatedAtMs,
  };
}

export function parseCooldownsByBase(raw: unknown): CooldownsByBase {
  const out = createEmptyCooldownsByBase();
  // Firebase RTDB 會將連續數字鍵（1..5）自動轉成 JS Array，不可用 Array.isArray 直接擋掉！
  if (!raw || typeof raw !== 'object') return out;
  const rootObj = raw as Record<string, unknown>;
  for (const baseId of CHECKPOINT_IDS) {
    const baseRaw = Array.isArray(raw) ? raw[baseId] : rootObj[String(baseId)];
    if (!baseRaw || typeof baseRaw !== 'object' || Array.isArray(baseRaw)) continue;
    for (const [playerKey, entry] of Object.entries(baseRaw as Record<string, unknown>)) {
      const parsed = parsePlayerCooldown(baseId, playerKey, entry);
      if (parsed) {
        out[baseId][parsed.playerId] = parsed;
      }
    }
  }
  return out;
}

export function parseJailStatusMap(raw: unknown): Record<string, PlayerJailStatus> {
  const out: Record<string, PlayerJailStatus> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const obj = v as Record<string, unknown>;
    const cardSerial = normalizeCardSerial(
      typeof obj.cardSerial === 'string' && obj.cardSerial.trim() ? obj.cardSerial : k,
    );
    if (!isValidCardSerialFormat(cardSerial)) continue;
    const playerId = toPlayerProfileKey(cardSerial);
    const updatedAtMs =
      typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
        ? Math.max(0, Math.floor(obj.updatedAtMs))
        : 0;
    const updatedBy = sanitizeShortText(obj.updatedBy, 32);
    out[playerId] = {
      playerId,
      cardSerial,
      isJailed: obj.isJailed === true,
      updatedAtMs,
      ...(updatedBy ? { updatedBy } : {}),
    };
  }
  return out;
}

export function buildJailStatusMapFromExposures(
  exposures: Record<string, SnitchExposureRecord>,
  nowMs = Date.now(),
): Record<string, PlayerJailStatus> {
  const out: Record<string, PlayerJailStatus> = {};
  for (const rec of Object.values(exposures)) {
    if (!rec || !isValidCardSerialFormat(rec.cardSerial)) continue;
    const playerId = toPlayerProfileKey(rec.cardSerial);
    out[playerId] = {
      playerId,
      cardSerial: rec.cardSerial,
      isJailed: isJailRecordActive(rec, nowMs),
      updatedAtMs: rec.updatedAtMs,
      ...(rec.jailedBy ? { updatedBy: rec.jailedBy } : {}),
    };
  }
  return out;
}

export function parseExposuresToJailStatusMap(
  raw: unknown,
  nowMs = Date.now(),
): Record<string, PlayerJailStatus> {
  return buildJailStatusMapFromExposures(parseAllSnitchExposures(raw), nowMs);
}

export function mergeJailStatusMaps(
  primary: Record<string, PlayerJailStatus>,
  secondary: Record<string, PlayerJailStatus>,
): Record<string, PlayerJailStatus> {
  const merged: Record<string, PlayerJailStatus> = { ...secondary };
  for (const [k, rec] of Object.entries(primary)) {
    merged[k] = rec;
  }
  return merged;
}

export function parseFactionOverridesMap(raw: unknown): Record<string, PlayerFactionOverride> {
  const out: Record<string, PlayerFactionOverride> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const obj = v as Record<string, unknown>;
    const cardSerial = normalizeCardSerial(
      typeof obj.cardSerial === 'string' && obj.cardSerial.trim() ? obj.cardSerial : k,
    );
    if (!isValidCardSerialFormat(cardSerial)) continue;
    const faction = sanitizeFaction(obj.faction);
    if (!faction) continue;
    const playerId = toPlayerProfileKey(cardSerial);
    const source = sanitizeShortText(obj.source, 64);
    const updatedBy = sanitizeShortText(obj.updatedBy, 32);
    const updatedAtMs =
      typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
        ? Math.max(0, Math.floor(obj.updatedAtMs))
        : 0;
    out[playerId] = {
      playerId,
      cardSerial,
      faction,
      active: obj.active === true,
      ...(source ? { source } : {}),
      updatedAtMs,
      ...(updatedBy ? { updatedBy } : {}),
    };
  }
  return out;
}

function parseMemberResolutions(raw: unknown): CoinBetMemberResolution[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: CoinBetMemberResolution[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const cardSerial = normalizeCardSerial(String(obj.cardSerial ?? obj.playerId ?? ''));
    const baseFaction = sanitizeFaction(obj.baseFaction);
    const effectiveFaction = sanitizeFaction(obj.effectiveFaction);
    if (!isValidCardSerialFormat(cardSerial) || !baseFaction || !effectiveFaction) continue;
    const overrideSource = sanitizeShortText(obj.overrideSource, 64);
    out.push({
      playerId: toPlayerProfileKey(cardSerial),
      cardSerial,
      playerName: sanitizeShortText(obj.playerName, 32) ?? `村民 ${cardSerial}`,
      baseFaction,
      effectiveFaction,
      switchedByItem: obj.switchedByItem === true,
      ...(overrideSource ? { overrideSource } : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}

export function parseCoinBetLog(fallbackId: string, raw: unknown): CoinBetLogRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const baseRaw = typeof obj.baseId === 'number' ? Math.floor(obj.baseId) : Number(obj.baseId);
  if (!Number.isFinite(baseRaw) || baseRaw < 1 || baseRaw > 5) return null;
  const baseId = baseRaw as CheckpointId;

  const rawSerials = Array.isArray(obj.cardSerials)
    ? obj.cardSerials
    : Array.isArray(obj.playerIds)
    ? obj.playerIds
    : [];
  const cardSerials: string[] = [];
  const seen = new Set<string>();
  for (const s of rawSerials) {
    const norm = normalizeCardSerial(String(s ?? ''));
    if (isValidCardSerialFormat(norm) && !seen.has(norm)) {
      seen.add(norm);
      cardSerials.push(norm);
    }
  }
  if (cardSerials.length === 0) return null;

  const playerIds = cardSerials.map((s) => toPlayerProfileKey(s));
  const rawNames = Array.isArray(obj.playerNames) ? obj.playerNames : [];
  const playerNames = cardSerials.map((s, idx) => {
    const nm = rawNames[idx];
    return typeof nm === 'string' && nm.trim() ? nm.trim().slice(0, 32) : `村民 ${s}`;
  });

  const betAtMs = typeof obj.betAtMs === 'number' && Number.isFinite(obj.betAtMs) ? Math.floor(obj.betAtMs) : 0;
  const cooldownEndAt =
    typeof obj.cooldownEndAt === 'number' && Number.isFinite(obj.cooldownEndAt)
      ? Math.floor(obj.cooldownEndAt)
      : 0;
  if (betAtMs <= 0) return null;

  const id = sanitizeShortText(obj.id, 64) ?? sanitizeShortText(fallbackId, 64) ?? generateCoinLogId(betAtMs);
  const hasRedNoseCaptain = obj.hasRedNoseCaptain === true;
  const manualDirection: BetDirection | undefined =
    obj.manualDirection === '+' || obj.manualDirection === '-' ? obj.manualDirection : undefined;
  const coins = clampBetCoins(obj.coins);
  const stepCount =
    typeof obj.stepCount === 'number' && Number.isFinite(obj.stepCount)
      ? Math.max(0, Math.min(MAX_SINGLE_BET_STEPS, Math.floor(obj.stepCount)))
      : undefined;
  const coinsPerStep: 2 | 3 | undefined =
    obj.coinsPerStep === 2 || obj.coinsPerStep === 3 ? obj.coinsPerStep : undefined;
  const baseSteps =
    typeof obj.baseSteps === 'number' && Number.isFinite(obj.baseSteps)
      ? Math.max(0, Math.min(MAX_BASE_BET_STEPS, Math.floor(obj.baseSteps)))
      : undefined;
  const redNoseBonus: 0 | 1 | undefined =
    obj.redNoseBonus === 0 || obj.redNoseBonus === 1 ? obj.redNoseBonus : undefined;
  const cappedByLimit = typeof obj.cappedByLimit === 'boolean' ? obj.cappedByLimit : undefined;
  const isSoloBlue = typeof obj.isSoloBlue === 'boolean' ? obj.isSoloBlue : undefined;
  const remainderCoins =
    typeof obj.remainderCoins === 'number' && Number.isFinite(obj.remainderCoins)
      ? Math.max(0, Math.floor(obj.remainderCoins))
      : undefined;
  const stickersToAward =
    typeof obj.stickersToAward === 'number' && Number.isFinite(obj.stickersToAward)
      ? Math.max(0, Math.min(MAX_BASE_BET_STEPS * STICKERS_PER_PAID_STEP, Math.floor(obj.stickersToAward)))
      : undefined;
  const ruleLabel = sanitizeShortText(obj.ruleLabel, 48);
  const cooldownMinutes = clampCooldownMinutes(obj.cooldownMinutes);
  const betTimeText = sanitizeShortText(obj.betTimeText, 16) ?? formatClockHMS(betAtMs);
  const submittedByRole = sanitizeShortText(obj.submittedByRole, 32) ?? '關主';
  const submittedByEmail = sanitizeShortText(obj.submittedByEmail, 80);
  const status: CoinBetLogStatus = obj.status === 'settled' ? 'settled' : 'pending';
  const direction: BetDirection | undefined =
    obj.direction === '+' || obj.direction === '-' ? obj.direction : undefined;
  const delta =
    typeof obj.delta === 'number' && Number.isFinite(obj.delta) ? Math.trunc(obj.delta) : undefined;
  const hasBlue = typeof obj.hasBlue === 'boolean' ? obj.hasBlue : undefined;
  const resolvedMembers = parseMemberResolutions(obj.resolvedMembers);
  const settledAtMs =
    typeof obj.settledAtMs === 'number' && Number.isFinite(obj.settledAtMs)
      ? Math.floor(obj.settledAtMs)
      : undefined;
  const settledBy = sanitizeShortText(obj.settledBy, 32);
  const areaLogId = sanitizeShortText(obj.areaLogId, 64);
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.floor(obj.updatedAtMs)
      : betAtMs;

  return {
    id,
    baseId,
    playerIds,
    cardSerials,
    playerNames,
    coins,
    ...(stepCount !== undefined ? { stepCount } : {}),
    ...(coinsPerStep !== undefined ? { coinsPerStep } : {}),
    ...(baseSteps !== undefined ? { baseSteps } : {}),
    ...(redNoseBonus !== undefined ? { redNoseBonus } : {}),
    ...(cappedByLimit !== undefined ? { cappedByLimit } : {}),
    ...(isSoloBlue !== undefined ? { isSoloBlue } : {}),
    ...(remainderCoins !== undefined ? { remainderCoins } : {}),
    ...(stickersToAward !== undefined ? { stickersToAward } : {}),
    ...(ruleLabel ? { ruleLabel } : {}),
    ...(hasRedNoseCaptain ? { hasRedNoseCaptain: true } : {}),
    ...(manualDirection ? { manualDirection } : {}),
    betAtMs,
    betTimeText,
    cooldownEndAt,
    cooldownMinutes,
    submittedByRole,
    ...(submittedByEmail ? { submittedByEmail } : {}),
    status,
    ...(direction ? { direction } : {}),
    ...(delta !== undefined ? { delta } : {}),
    ...(hasBlue !== undefined ? { hasBlue } : {}),
    ...(resolvedMembers ? { resolvedMembers } : {}),
    ...(settledAtMs !== undefined ? { settledAtMs } : {}),
    ...(settledBy ? { settledBy } : {}),
    ...(areaLogId ? { areaLogId } : {}),
    updatedAtMs,
  };
}

export function parseAllCoinBetLogs(raw: unknown): CoinBetLogRecord[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const list: CoinBetLogRecord[] = [];
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = parseCoinBetLog(k, v);
    if (parsed) list.push(parsed);
  }
  list.sort((a, b) => {
    if (b.betAtMs !== a.betAtMs) return b.betAtMs - a.betAtMs;
    return b.id.localeCompare(a.id);
  });
  return list;
}

export function buildOfficialFactionFallbackMap(): Record<string, EffectiveFaction> {
  const redSet = new Set(getOfficialVillagerSerialsByFaction('red'));
  const map: Record<string, EffectiveFaction> = {};
  for (const serial of getAllOfficialCardSerials()) {
    map[serial] = redSet.has(serial) ? 'red' : 'blue';
  }
  return map;
}

export function parseGmFactionsNode(raw: unknown): Record<string, EffectiveFaction> {
  const out: Record<string, EffectiveFaction> = {};
  // Firebase RTDB 會將連續數字鍵（1..50）自動轉成 JS Array，不可用 Array.isArray 直接擋掉！
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === null || v === undefined) continue;
    if (!isCanonicalCardSerialKey(k)) continue;
    const serial = normalizeCardSerial(k);
    if (!isValidCardSerialFormat(serial)) continue;
    if (typeof v === 'object' && !Array.isArray(v)) {
      const rawFac = (v as Record<string, unknown>).faction;
      if (rawFac === 'neutral') {
        out[serial] = 'red';
      } else {
        const f = sanitizeFaction(rawFac);
        if (f) out[serial] = f;
      }
    } else if (v === 'neutral') {
      out[serial] = 'red';
    } else {
      const f = sanitizeFaction(v);
      if (f) out[serial] = f;
    }
  }
  return out;
}

export function resolveMemberEffectiveFaction(params: {
  cardSerial: string;
  playerName?: string;
  gmFactionsMap: Record<string, EffectiveFaction>;
  overridesMap: Record<string, PlayerFactionOverride>;
  officialFallback?: Record<string, EffectiveFaction>;
}): CoinBetMemberResolution {
  const serial = normalizeCardSerial(params.cardSerial);
  const playerId = toPlayerProfileKey(serial);
  const baseFaction: EffectiveFaction =
    params.gmFactionsMap[serial] ??
    params.officialFallback?.[serial] ??
    'red';
  const override = params.overridesMap[playerId];
  const switchedByItem = Boolean(override && override.active === true);
  const effectiveFaction: EffectiveFaction = switchedByItem ? override!.faction : baseFaction;
  return {
    playerId,
    cardSerial: serial,
    playerName: params.playerName?.trim() || `村民 ${serial}`,
    baseFaction,
    effectiveFaction,
    switchedByItem,
    ...(switchedByItem && override?.source ? { overrideSource: override.source } : {}),
  };
}

/**
 * 正式投幣換算規則：
 * - 藍隊單人（1 人且為藍隊／紅鼻隊長）：每 2 枚薑餅幣 → +1 格
 * - 1–2 人（不含單人藍隊；含 2 藍或 1 紅 1 藍）：每 3 枚薑餅幣 → ±1 格
 * - 3–5 人：每 2 枚薑餅幣 → ±1 格
 * - 一般投幣單次推動上限為 3 格；若有紅鼻隊長則強制歸藍（+）並於上限外額外 +1 格（最高 +4 格）
 */
export function evaluateGroupBetDirection(
  members: readonly CoinBetMemberResolution[],
  coins: number,
  options?: { hasRedNoseCaptain?: boolean; manualDirection?: BetDirection },
): CoinBetOutcome {
  const safeCoins = clampBetCoins(coins);
  const hasRedNose = options?.hasRedNoseCaptain === true;
  const memberHasBlue = members.some((m) => m.effectiveFaction === 'blue');
  const hasBlue =
    options?.manualDirection !== undefined
      ? options.manualDirection === '+'
      : memberHasBlue || hasRedNose;
  const direction: BetDirection = options?.manualDirection ?? (hasBlue ? '+' : '-');
  const isSoloBlue = members.length === 1 && hasBlue;
  const coinsPerStep: 2 | 3 = members.length >= 3 || isSoloBlue ? 2 : 3;
  const rawBaseSteps = Math.floor(safeCoins / coinsPerStep);
  const baseSteps = Math.min(MAX_BASE_BET_STEPS, rawBaseSteps);
  const cappedByLimit = rawBaseSteps > MAX_BASE_BET_STEPS;
  const redNoseBonus: 0 | 1 = hasRedNose ? 1 : 0;
  const steps = Math.min(MAX_SINGLE_BET_STEPS, baseSteps + redNoseBonus);
  const delta = steps === 0 ? 0 : direction === '+' ? steps : -steps;
  const remainderCoins = Math.max(0, safeCoins - baseSteps * coinsPerStep);
  const stickersToAward = baseSteps * STICKERS_PER_PAID_STEP;
  const ruleLabel = isSoloBlue
    ? '藍隊單人 2幣/格'
    : members.length >= 3
    ? hasBlue
      ? '3–5人(含藍) 2幣/格'
      : '3–5人(無藍) 2幣/格'
    : hasBlue
    ? '1–2人(含藍) 3幣/格'
    : '1–2人(無藍) 3幣/格';

  return {
    hasBlue,
    direction,
    coins: safeCoins,
    coinsPerStep,
    isSoloBlue,
    baseSteps,
    redNoseBonus,
    cappedByLimit,
    remainderCoins,
    stickersToAward,
    steps,
    delta,
    ruleLabel,
  };
}

export type GroupBetEligibilityResult =
  | { ok: true; cardSerials: string[]; playerIds: string[]; coins: number }
  | {
      ok: false;
      reason: 'invalid_players' | 'invalid_coins' | 'jailed' | 'cooldown';
      offendingCardSerial?: string;
      remainingMs?: number;
      error: string;
    };

export function validateGroupBetEligibility(params: {
  rawCardSerials: readonly string[];
  cooldownsForBase: Record<string, PlayerCooldownRecord> | undefined;
  jailStatusMap: Record<string, PlayerJailStatus>;
  serverNowMs: number;
  maxPlayerCount?: number;
  coins?: number;
  hasRedNoseCaptain?: boolean;
}): GroupBetEligibilityResult {
  const safeMax = clampPlayerCount(params.maxPlayerCount ?? MAX_PLAYER_COUNT);
  const cardSerials: string[] = [];
  const seen = new Set<string>();
  for (const raw of params.rawCardSerials) {
    const norm = normalizeCardSerial(raw);
    const num = Number(norm);
    if (!isValidCardSerialFormat(norm) || !Number.isFinite(num) || num > safeMax) {
      return {
        ok: false,
        reason: 'invalid_players',
        error: `玩家編號「${raw}」格式無效，請選擇 1 至 ${safeMax} 號。`,
      };
    }
    if (!seen.has(norm)) {
      seen.add(norm);
      cardSerials.push(norm);
    }
  }
  if (cardSerials.length < 1) {
    return {
      ok: false,
      reason: 'invalid_players',
      error: '請至少點選 1 位參與投幣的玩家編號。',
    };
  }
  if (cardSerials.length > MAX_TEAM_BET_SIZE) {
    return {
      ok: false,
      reason: 'invalid_players',
      error: `單次組隊上限為 ${MAX_TEAM_BET_SIZE} 人。`,
    };
  }

  let validatedCoins = 0;
  if (params.coins !== undefined) {
    const minCoins = getMinCoinsForBet(cardSerials.length, params.hasRedNoseCaptain === true);
    const rawCoins = typeof params.coins === 'number' ? params.coins : Number(params.coins);
    if (!Number.isFinite(rawCoins) || Math.floor(rawCoins) !== rawCoins || rawCoins < minCoins || rawCoins > MAX_BET_COINS) {
      return {
        ok: false,
        reason: 'invalid_coins',
        error:
          cardSerials.length === 2 && !params.hasRedNoseCaptain
            ? `2 人組隊每 3 枚薑餅幣推 1 格，請輸入 ${minCoins} 至 ${MAX_BET_COINS} 的整數。`
            : `請輸入有效薑餅幣數量（${minCoins} 至 ${MAX_BET_COINS} 的整數）。`,
      };
    }
    validatedCoins = Math.floor(rawCoins);
  }

  for (const serial of cardSerials) {
    const playerId = toPlayerProfileKey(serial);
    if (params.jailStatusMap[playerId]?.isJailed === true) {
      return {
        ok: false,
        reason: 'jailed',
        offendingCardSerial: serial,
        error: `編號 ${serial} 目前坐監中，無法參與組隊`,
      };
    }
    const cd = params.cooldownsForBase?.[playerId];
    if (cd && cd.cooldownEndAt > params.serverNowMs) {
      const remainingMs = cd.cooldownEndAt - params.serverNowMs;
      return {
        ok: false,
        reason: 'cooldown',
        offendingCardSerial: serial,
        remainingMs,
        error: `編號 ${serial} 尚在冷卻中（剩餘 ${formatRemainingMMSS(remainingMs)}），無法參與組隊`,
      };
    }
  }

  return {
    ok: true,
    cardSerials,
    playerIds: cardSerials.map((s) => toPlayerProfileKey(s)),
    coins: validatedCoins,
  };
}

// ==================== Local Fallback Store (Offline Dev & Unit Tests) ====================

interface LocalBaseSystemStore {
  config: BaseSystemConfig;
  cooldowns: CooldownsByBase;
  jailStatus: Record<string, PlayerJailStatus>;
  gmFactionOverrides: Record<string, PlayerFactionOverride>;
  coinLogs: Record<string, CoinBetLogRecord>;
  localNames: Record<string, string>;
}

function createEmptyLocalStore(): LocalBaseSystemStore {
  return {
    config: { ...DEFAULT_BASE_SYSTEM_CONFIG },
    cooldowns: createEmptyCooldownsByBase(),
    jailStatus: {},
    gmFactionOverrides: {},
    coinLogs: {},
    localNames: {},
  };
}

export function readLocalBaseSystemStore(): LocalBaseSystemStore {
  try {
    const raw = localStorage.getItem(LOCAL_BASE_SYSTEM_KEY);
    if (!raw) return createEmptyLocalStore();
    const obj = JSON.parse(raw) as Partial<LocalBaseSystemStore>;
    const coinLogs: Record<string, CoinBetLogRecord> = {};
    if (obj.coinLogs && typeof obj.coinLogs === 'object') {
      for (const [k, v] of Object.entries(obj.coinLogs)) {
        const parsed = parseCoinBetLog(k, v);
        if (parsed) coinLogs[parsed.id] = parsed;
      }
    }
    return {
      config: parseBaseSystemConfig(obj.config),
      cooldowns: parseCooldownsByBase(obj.cooldowns),
      jailStatus: parseJailStatusMap(obj.jailStatus),
      gmFactionOverrides: parseFactionOverridesMap(obj.gmFactionOverrides),
      coinLogs,
      localNames:
        obj.localNames && typeof obj.localNames === 'object' ? obj.localNames : {},
    };
  } catch {
    return createEmptyLocalStore();
  }
}

function writeLocalBaseSystemStore(store: LocalBaseSystemStore): void {
  try {
    localStorage.setItem(LOCAL_BASE_SYSTEM_KEY, JSON.stringify(store));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(LOCAL_BASE_SYSTEM_EVENT));
    } catch {
      // ignore
    }
  }
}

// ==================== Realtime Subscriptions ====================

export function parsePlayerNamesFromPlayersNode(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const obj = v as Record<string, unknown>;
    const serial = normalizeCardSerial(
      typeof obj.playerNumber === 'string' && obj.playerNumber.trim() ? obj.playerNumber : k,
    );
    if (!isValidCardSerialFormat(serial)) continue;
    const name = sanitizeShortText(obj.playerName, 32);
    if (name) out[serial] = name;
  }
  return out;
}

export function subscribeBaseSystemForStaff(callbacks: {
  onConfig: (config: BaseSystemConfig) => void;
  onCooldowns: (cooldowns: CooldownsByBase) => void;
  onJailStatus: (jailMap: Record<string, PlayerJailStatus>) => void;
  onPlayerNames?: (namesBySerial: Record<string, string>) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const store = readLocalBaseSystemStore();
      const snitchJailMap = buildJailStatusMapFromExposures(readLocalSnitchStore().exposures);
      callbacks.onConfig(store.config);
      callbacks.onCooldowns(store.cooldowns);
      callbacks.onJailStatus(mergeJailStatusMaps(snitchJailMap, store.jailStatus));
      callbacks.onPlayerNames?.(store.localNames);
    };
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_BASE_SYSTEM_EVENT, emitLocal);
    window.addEventListener(LOCAL_SNITCH_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_BASE_SYSTEM_EVENT, emitLocal);
      window.removeEventListener(LOCAL_SNITCH_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  return subscribeStaffRtdbNodes(
    [
      {
        path: `${BASE_SYSTEM_ROOT}/config`,
        onSnapshot: (snap) => {
          callbacks.onConfig(parseBaseSystemConfig(snap.val()));
        },
      },
      {
        path: `${BASE_SYSTEM_ROOT}/cooldowns`,
        onSnapshot: (snap) => {
          callbacks.onCooldowns(parseCooldownsByBase(snap.val()));
        },
      },
      {
        path: 'snitchSystem/exposures',
        onSnapshot: (snap) => {
          callbacks.onJailStatus(parseExposuresToJailStatusMap(snap.val()));
        },
      },
      ...(callbacks.onPlayerNames
        ? [
            {
              path: 'players',
              onSnapshot: (snap: import('firebase/database').DataSnapshot) => {
                callbacks.onPlayerNames?.(parsePlayerNamesFromPlayersNode(snap.val()));
              },
            },
          ]
        : []),
    ],
    callbacks.onError,
  );
}

/**
 * 僅限總控（gm@polar-village.hk）訂閱：
 * 讀取 gmFactionOverrides、coinLogs 及 snitchSystem/gmFactions，嚴禁前線關主呼叫。
 */
export function subscribeBaseSystemForGm(callbacks: {
  onCoinLogs: (logs: CoinBetLogRecord[]) => void;
  onFactionOverrides: (overrides: Record<string, PlayerFactionOverride>) => void;
  onGmFactions: (factions: Record<string, EffectiveFaction>) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const store = readLocalBaseSystemStore();
      callbacks.onCoinLogs(parseAllCoinBetLogs(store.coinLogs));
      callbacks.onFactionOverrides(store.gmFactionOverrides);
      callbacks.onGmFactions(buildOfficialFactionFallbackMap());
    };
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_BASE_SYSTEM_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_BASE_SYSTEM_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  return subscribeStaffRtdbNodes(
    [
      {
        path: `${BASE_SYSTEM_ROOT}/coinLogs`,
        onSnapshot: (snap) => {
          callbacks.onCoinLogs(parseAllCoinBetLogs(snap.val()));
        },
      },
      {
        path: `${BASE_SYSTEM_ROOT}/gmFactionOverrides`,
        onSnapshot: (snap) => {
          callbacks.onFactionOverrides(parseFactionOverridesMap(snap.val()));
        },
      },
      {
        path: 'snitchSystem/gmFactions',
        onSnapshot: (snap) => {
          callbacks.onGmFactions(parseGmFactionsNode(snap.val()));
        },
      },
    ],
    callbacks.onError,
  );
}

// ==================== Mutations ====================

export interface SubmitTeamCoinBetResult {
  ok: true;
  logId: string;
  settled: boolean;
  message: string;
}

export interface SubmitTeamCoinBetError {
  ok: false;
  reason: 'invalid_players' | 'invalid_coins' | 'jailed' | 'cooldown' | 'auth' | 'network';
  offendingCardSerial?: string;
  remainingMs?: number;
  error: string;
}

/**
 * 登記 1~5 人組隊投幣（原子檢查真實坐監 snitchSystem/exposures 與 per 玩家 × per 據點冷卻）。
 * 前線關主（staff）呼叫時只寫入 cooldowns 與 pending coinLogs（含 coins，不含 stepCount/coinsPerStep/direction/陣營），
 * 絕不讀取 gmFactions 或回傳方向/陣營！
 * 若呼叫者為總控（command），於登記成功後立即背景自動結算並推動據點。
 */
export async function submitTeamCoinBet(params: {
  baseId: CheckpointId;
  cardSerials: readonly string[];
  coins: number;
  maxPlayerCount?: number;
  playerNamesMap?: Record<string, string>;
  hasRedNoseCaptain?: boolean;
  serverNowMs: number;
  actorRoleTag: string;
  actorEmail?: string;
  callerIsCommand: boolean;
  gmFactionsMap?: Record<string, EffectiveFaction>;
  overridesMap?: Record<string, PlayerFactionOverride>;
}): Promise<SubmitTeamCoinBetResult | SubmitTeamCoinBetError> {
  const betAtMs = Math.max(1, Math.floor(params.serverNowMs));
  const cleanRoleTag = sanitizeShortText(params.actorRoleTag, 32) ?? '關主';
  const cleanEmail = sanitizeShortText(params.actorEmail, 80);
  const hasRedNoseCaptain = params.hasRedNoseCaptain === true;
  const logId = generateCoinLogId(betAtMs);

  if (!isLiveSyncConfigured()) {
    const store = readLocalBaseSystemStore();
    const snitchJailMap = buildJailStatusMapFromExposures(readLocalSnitchStore().exposures);
    const mergedJailMap = mergeJailStatusMaps(snitchJailMap, store.jailStatus);
    const eligibility = validateGroupBetEligibility({
      rawCardSerials: params.cardSerials,
      cooldownsForBase: store.cooldowns[params.baseId],
      jailStatusMap: mergedJailMap,
      serverNowMs: betAtMs,
      maxPlayerCount: params.maxPlayerCount,
      coins: params.coins,
      hasRedNoseCaptain,
    });
    if (!eligibility.ok) {
      return {
        ok: false,
        reason: eligibility.reason,
        offendingCardSerial: eligibility.offendingCardSerial,
        remainingMs: eligibility.remainingMs,
        error: eligibility.error,
      };
    }

    const cooldownMinutes = clampCooldownMinutes(store.config.cooldownMinutes);
    const cooldownEndAt = betAtMs + cooldownMinutes * 60 * 1000;
    const betTimeText = formatClockHMS(betAtMs);
    const playerNames = eligibility.cardSerials.map(
      (s) => params.playerNamesMap?.[s]?.trim() || store.localNames[s] || `村民 ${s}`,
    );

    const nextBaseCooldowns = { ...store.cooldowns[params.baseId] };
    for (const serial of eligibility.cardSerials) {
      const playerId = toPlayerProfileKey(serial);
      nextBaseCooldowns[playerId] = {
        baseId: params.baseId,
        playerId,
        cardSerial: serial,
        betAtMs,
        betTimeText,
        cooldownEndAt,
        cooldownMinutes,
        lastLogId: logId,
        submittedByRole: cleanRoleTag,
        updatedAtMs: betAtMs,
      };
    }
    store.cooldowns[params.baseId] = nextBaseCooldowns;

    const pendingLog: CoinBetLogRecord = {
      id: logId,
      baseId: params.baseId,
      playerIds: eligibility.playerIds,
      cardSerials: eligibility.cardSerials,
      playerNames,
      coins: eligibility.coins,
      ...(hasRedNoseCaptain ? { hasRedNoseCaptain: true } : {}),
      betAtMs,
      betTimeText,
      cooldownEndAt,
      cooldownMinutes,
      submittedByRole: cleanRoleTag,
      ...(cleanEmail ? { submittedByEmail: cleanEmail } : {}),
      status: 'pending',
      updatedAtMs: betAtMs,
    };
    store.coinLogs[logId] = pendingLog;
    writeLocalBaseSystemStore(store);

    if (params.callerIsCommand) {
      const settled = await settleCoinBetLog({
        logId,
        serverNowMs: betAtMs,
        actorRoleTag: cleanRoleTag,
        gmFactionsMap:
          params.gmFactionsMap && Object.keys(params.gmFactionsMap).length > 0
            ? params.gmFactionsMap
            : buildOfficialFactionFallbackMap(),
        overridesMap: params.overridesMap ?? store.gmFactionOverrides,
      });
      return {
        ok: true,
        logId,
        settled: settled.ok,
        message: STAFF_CONFIDENTIAL_BET_DONE_MSG,
      };
    }

    return {
      ok: true,
      logId,
      settled: false,
      message: STAFF_CONFIDENTIAL_BET_DONE_MSG,
    };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return {
        ok: false,
        reason: 'auth',
        error: '請先登入工作人員或總控雲端帳號後再登記投幣',
      };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    // Step 1: Preflight read of config, current base cooldowns, and canonical snitchSystem/exposures jail status
    const [cfgSnap, cdSnap, expSnap] = await Promise.all([
      get(ref(db, `${BASE_SYSTEM_ROOT}/config`)).catch(() => null),
      get(ref(db, `${BASE_SYSTEM_ROOT}/cooldowns/${params.baseId}`)).catch(() => null),
      get(ref(db, 'snitchSystem/exposures')).catch(() => null),
    ]);
    const config = parseBaseSystemConfig(cfgSnap?.val());
    const cooldownsByBase = parseCooldownsByBase({ [String(params.baseId)]: cdSnap?.val() });
    const jailStatusMap = parseExposuresToJailStatusMap(expSnap?.val());

    const eligibility = validateGroupBetEligibility({
      rawCardSerials: params.cardSerials,
      cooldownsForBase: cooldownsByBase[params.baseId],
      jailStatusMap,
      serverNowMs: betAtMs,
      maxPlayerCount: params.maxPlayerCount,
      coins: params.coins,
      hasRedNoseCaptain,
    });
    if (!eligibility.ok) {
      return {
        ok: false,
        reason: eligibility.reason,
        offendingCardSerial: eligibility.offendingCardSerial,
        remainingMs: eligibility.remainingMs,
        error: eligibility.error,
      };
    }

    const cooldownMinutes = clampCooldownMinutes(config.cooldownMinutes);
    const cooldownEndAt = betAtMs + cooldownMinutes * 60 * 1000;
    const betTimeText = formatClockHMS(betAtMs);
    const playerNames = eligibility.cardSerials.map(
      (s) => params.playerNamesMap?.[s]?.trim() || `村民 ${s}`,
    );

    // Step 2: Single atomic multi-location update covering ALL selected cooldowns + pending coinLog
    // (If ANY player is jailed or still cooling down on the server, Firebase rejects the ENTIRE batch.)
    const patch: Record<string, unknown> = {};
    for (const serial of eligibility.cardSerials) {
      const playerId = toPlayerProfileKey(serial);
      patch[`cooldowns/${params.baseId}/${playerId}`] = {
        baseId: params.baseId,
        playerId,
        cardSerial: serial,
        betAtMs,
        betTimeText,
        cooldownEndAt,
        cooldownMinutes,
        lastLogId: logId,
        submittedByRole: cleanRoleTag,
        updatedAtMs: betAtMs,
      };
    }
    const pendingPayload: Record<string, unknown> = {
      id: logId,
      baseId: params.baseId,
      playerIds: eligibility.playerIds,
      cardSerials: eligibility.cardSerials,
      playerNames,
      coins: eligibility.coins,
      betAtMs,
      betTimeText,
      cooldownEndAt,
      cooldownMinutes,
      submittedByRole: cleanRoleTag,
      status: 'pending',
      updatedAtMs: betAtMs,
    };
    if (hasRedNoseCaptain) {
      pendingPayload.hasRedNoseCaptain = true;
    }
    if (cleanEmail) {
      pendingPayload.submittedByEmail = cleanEmail;
    }
    patch[`coinLogs/${logId}`] = pendingPayload;

    try {
      await update(ref(db, BASE_SYSTEM_ROOT), patch);
    } catch (err) {
      if (isFirebasePermissionDeniedError(err)) {
        // Re-check server state to surface the exact offending player/cooldown
        const [reCdSnap, reExpSnap] = await Promise.all([
          get(ref(db, `${BASE_SYSTEM_ROOT}/cooldowns/${params.baseId}`)).catch(() => null),
          get(ref(db, 'snitchSystem/exposures')).catch(() => null),
        ]);
        const reEligibility = validateGroupBetEligibility({
          rawCardSerials: params.cardSerials,
          cooldownsForBase: parseCooldownsByBase({ [String(params.baseId)]: reCdSnap?.val() })[params.baseId],
          jailStatusMap: parseExposuresToJailStatusMap(reExpSnap?.val()),
          serverNowMs: betAtMs,
          maxPlayerCount: params.maxPlayerCount,
          coins: params.coins,
          hasRedNoseCaptain,
        });
        if (!reEligibility.ok) {
          return {
            ok: false,
            reason: reEligibility.reason,
            offendingCardSerial: reEligibility.offendingCardSerial,
            remainingMs: reEligibility.remainingMs,
            error: reEligibility.error,
          };
        }
      }
      return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
    }

    // Step 3: Only command GM immediately resolves & settles into areaControl.
    // Frontline staff NEVER touches gmFactions or sees direction/faction!
    if (params.callerIsCommand) {
      const settled = await settleCoinBetLog({
        logId,
        serverNowMs: betAtMs,
        actorRoleTag: cleanRoleTag,
        gmFactionsMap:
          params.gmFactionsMap && Object.keys(params.gmFactionsMap).length > 0
            ? params.gmFactionsMap
            : undefined,
        overridesMap: params.overridesMap,
      });
      return {
        ok: true,
        logId,
        settled: settled.ok,
        message: STAFF_CONFIDENTIAL_BET_DONE_MSG,
      };
    }

    return {
      ok: true,
      logId,
      settled: false,
      message: STAFF_CONFIDENTIAL_BET_DONE_MSG,
    };
  } catch (err) {
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }
}

/**
 * 僅限總控（gm@polar-village.hk）執行之原子結算函式：
 * 使用 runTransaction 將 pending 狀態單次轉為 settled，避免多分頁重複扣分/推動據點。
 */
export async function settleCoinBetLog(params: {
  logId: string;
  serverNowMs: number;
  actorRoleTag?: string;
  gmFactionsMap?: Record<string, EffectiveFaction>;
  overridesMap?: Record<string, PlayerFactionOverride>;
}): Promise<
  | { ok: true; alreadySettled: boolean; log: CoinBetLogRecord }
  | { ok: false; error: string }
> {
  const nowMs = Math.max(1, Math.floor(params.serverNowMs));
  const actorTag = sanitizeShortText(params.actorRoleTag, 32) ?? '總控';
  const officialFallback = buildOfficialFactionFallbackMap();

  if (!isLiveSyncConfigured()) {
    const store = readLocalBaseSystemStore();
    const existing = store.coinLogs[params.logId];
    if (!existing) return { ok: false, error: '找不到指定的投幣紀錄' };
    if (existing.status === 'settled') {
      return { ok: true, alreadySettled: true, log: existing };
    }
    const factionsMap =
      params.gmFactionsMap && Object.keys(params.gmFactionsMap).length > 0
        ? params.gmFactionsMap
        : officialFallback;
    const overridesMap = params.overridesMap ?? store.gmFactionOverrides;
    const resolvedMembers = existing.cardSerials.map((serial, idx) =>
      resolveMemberEffectiveFaction({
        cardSerial: serial,
        playerName: existing.playerNames[idx],
        gmFactionsMap: factionsMap,
        overridesMap,
        officialFallback,
      }),
    );
    const decision = evaluateGroupBetDirection(resolvedMembers, existing.coins, {
      hasRedNoseCaptain: existing.hasRedNoseCaptain,
      manualDirection: existing.manualDirection,
    });
    const settledLog: CoinBetLogRecord = {
      ...existing,
      status: 'settled',
      stepCount: decision.steps,
      coinsPerStep: decision.coinsPerStep,
      baseSteps: decision.baseSteps,
      redNoseBonus: decision.redNoseBonus,
      cappedByLimit: decision.cappedByLimit,
      isSoloBlue: decision.isSoloBlue,
      remainderCoins: decision.remainderCoins,
      stickersToAward: decision.stickersToAward,
      ruleLabel: decision.ruleLabel,
      direction: decision.direction,
      delta: decision.delta,
      hasBlue: decision.hasBlue,
      resolvedMembers,
      settledAtMs: nowMs,
      settledBy: actorTag,
      updatedAtMs: nowMs,
    };
    store.coinLogs[params.logId] = settledLog;
    writeLocalBaseSystemStore(store);
    return { ok: true, alreadySettled: false, log: settledLog };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再結算投幣紀錄' };
    }
    const [db, { get, ref, runTransaction }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    // 避免傳入尚未載入完成的空物件 {} 而誤跳過即時讀取雲端真實陣營與覆寫資料
    let factionsMap =
      params.gmFactionsMap && Object.keys(params.gmFactionsMap).length > 0
        ? params.gmFactionsMap
        : undefined;
    let overridesMap = params.overridesMap;
    if (!factionsMap || !overridesMap) {
      const [facSnap, ovSnap] = await Promise.all([
        factionsMap ? Promise.resolve(null) : get(ref(db, 'snitchSystem/gmFactions')).catch(() => null),
        overridesMap ? Promise.resolve(null) : get(ref(db, `${BASE_SYSTEM_ROOT}/gmFactionOverrides`)).catch(() => null),
      ]);
      if (!factionsMap) factionsMap = parseGmFactionsNode(facSnap?.val());
      if (!overridesMap) overridesMap = parseFactionOverridesMap(ovSnap?.val());
    }

    let alreadySettled = false;
    let settledResult: CoinBetLogRecord | null = null;

    const tx = await runTransaction(ref(db, `${BASE_SYSTEM_ROOT}/coinLogs/${params.logId}`), (currentRaw) => {
      const current = parseCoinBetLog(params.logId, currentRaw);
      if (!current) return currentRaw;
      if (current.status === 'settled') {
        alreadySettled = true;
        settledResult = current;
        return; // abort without overwriting
      }
      const resolvedMembers = current.cardSerials.map((serial, idx) =>
        resolveMemberEffectiveFaction({
          cardSerial: serial,
          playerName: current.playerNames[idx],
          gmFactionsMap: factionsMap!,
          overridesMap: overridesMap!,
          officialFallback,
        }),
      );
      const decision = evaluateGroupBetDirection(resolvedMembers, current.coins, {
        hasRedNoseCaptain: current.hasRedNoseCaptain,
        manualDirection: current.manualDirection,
      });
      const next: CoinBetLogRecord = {
        ...current,
        status: 'settled',
        stepCount: decision.steps,
        coinsPerStep: decision.coinsPerStep,
        baseSteps: decision.baseSteps,
        redNoseBonus: decision.redNoseBonus,
        cappedByLimit: decision.cappedByLimit,
        isSoloBlue: decision.isSoloBlue,
        remainderCoins: decision.remainderCoins,
        stickersToAward: decision.stickersToAward,
        ruleLabel: decision.ruleLabel,
        direction: decision.direction,
        delta: decision.delta,
        hasBlue: decision.hasBlue,
        resolvedMembers,
        settledAtMs: nowMs,
        settledBy: actorTag,
        updatedAtMs: nowMs,
      };
      settledResult = next;
      return next;
    });

    if (alreadySettled && settledResult) {
      return { ok: true, alreadySettled: true, log: settledResult };
    }
    if (!tx.committed || !settledResult) {
      return { ok: false, error: '結算併發衝突，請稍候重試' };
    }

    const finalLog = parseCoinBetLog(params.logId, tx.snapshot.val()) ?? settledResult;
    const memberDesc = finalLog.cardSerials.map((s) => `${s}號`).join('、');
    const redNoseSuffix = finalLog.hasRedNoseCaptain ? '・紅鼻+1' : '';
    const areaRes = await publishAreaBarrierActionInCloud({
      cpId: finalLog.baseId,
      delta: finalLog.delta ?? 0,
      stickersAdded:
        finalLog.stickersToAward ?? (finalLog.baseSteps ?? 0) * STICKERS_PER_PAID_STEP,
      label: `組隊投幣(${finalLog.cardSerials.length}人·${finalLog.coins}幣：${memberDesc}${redNoseSuffix})`,
      ts: finalLog.betTimeText,
      createdAtMs: nowMs,
      actorRoleTag: finalLog.submittedByRole || actorTag,
      playerIds: finalLog.playerIds,
      cardSerials: finalLog.cardSerials,
    });
    if (!areaRes.ok) {
      return { ok: false, error: `已鎖定投幣紀錄，但同步據點結界失敗：${areaRes.error}` };
    }
    return { ok: true, alreadySettled: false, log: finalLog };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function clearPlayerCooldownInCloud(params: {
  baseId: CheckpointId;
  playerId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanPlayerId = params.playerId.startsWith('player_')
    ? params.playerId
    : toPlayerProfileKey(normalizeCardSerial(params.playerId));
  if (!cleanPlayerId || !isValidCardSerialFormat(cleanPlayerId.replace(/^player_/, ''))) {
    return { ok: false, error: '無效的玩家編號' };
  }

  if (!isLiveSyncConfigured()) {
    const store = readLocalBaseSystemStore();
    if (store.cooldowns[params.baseId]) {
      delete store.cooldowns[params.baseId][cleanPlayerId];
    }
    writeLocalBaseSystemStore(store);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再解除冷卻' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await remove(ref(db, `${BASE_SYSTEM_ROOT}/cooldowns/${params.baseId}/${cleanPlayerId}`));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function updateCooldownMinutesInCloud(params: {
  cooldownMinutes: number;
  serverNowMs: number;
  actorRoleTag?: string;
}): Promise<{ ok: true; cooldownMinutes: number } | { ok: false; error: string }> {
  const cooldownMinutes = clampCooldownMinutes(params.cooldownMinutes);
  const updatedAtMs = Math.max(1, Math.floor(params.serverNowMs));
  const updatedBy = sanitizeShortText(params.actorRoleTag, 32) ?? '總控';

  if (!isLiveSyncConfigured()) {
    const store = readLocalBaseSystemStore();
    store.config = { cooldownMinutes, updatedAtMs, updatedBy };
    writeLocalBaseSystemStore(store);
    return { ok: true, cooldownMinutes };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再調整冷卻時間' };
    }
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, `${BASE_SYSTEM_ROOT}/config`), {
      cooldownMinutes,
      updatedAtMs,
      updatedBy,
    });
    return { ok: true, cooldownMinutes };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function setPlayerFactionOverrideInCloud(params: {
  cardSerial: string;
  active: boolean;
  faction: EffectiveFaction;
  source?: string;
  serverNowMs: number;
  actorRoleTag?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(params.cardSerial);
  if (!isValidCardSerialFormat(serial)) {
    return { ok: false, error: '無效的玩家編號' };
  }
  const playerId = toPlayerProfileKey(serial);
  const updatedAtMs = Math.max(1, Math.floor(params.serverNowMs));
  const updatedBy = sanitizeShortText(params.actorRoleTag, 32) ?? '總控';
  const source = sanitizeShortText(params.source, 64) ?? '轉身份道具';

  if (!isLiveSyncConfigured()) {
    const store = readLocalBaseSystemStore();
    if (!params.active) {
      delete store.gmFactionOverrides[playerId];
    } else {
      store.gmFactionOverrides[playerId] = {
        playerId,
        cardSerial: serial,
        faction: params.faction,
        active: true,
        source,
        updatedAtMs,
        updatedBy,
      };
    }
    writeLocalBaseSystemStore(store);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再設定轉身份效果' };
    }
    const [db, { ref, remove, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const targetRef = ref(db, `${BASE_SYSTEM_ROOT}/gmFactionOverrides/${playerId}`);
    if (!params.active) {
      await remove(targetRef);
    } else {
      await set(targetRef, {
        playerId,
        cardSerial: serial,
        faction: params.faction,
        active: true,
        source,
        updatedAtMs,
        updatedBy,
      });
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function resetBaseSystemInCloud(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    writeLocalBaseSystemStore(createEmptyLocalStore());
    return { ok: true };
  }
  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再重設冷卻與流水帳' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, BASE_SYSTEM_ROOT), {
      cooldowns: null,
      coinLogs: null,
      jailStatus: null,
      gmFactionOverrides: null,
      betQueues: null,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

// ---------------------------------------------------------------------------
// Self-Service Checkpoint Bet Queue (post-event automation upgrade)
// ---------------------------------------------------------------------------

export const LOCAL_BET_QUEUES_KEY = 'polar_base_bet_queues_local_v1';
export const LOCAL_BET_QUEUES_EVENT = 'polar-local-bet-queues-change';

export interface BetQueueEntry {
  baseId: CheckpointId;
  cardSerial: string;
  playerName: string;
  joinedAtMs: number;
}

export type BetQueuesByBase = Record<CheckpointId, Record<string, BetQueueEntry>>;

export function createEmptyBetQueuesByBase(): BetQueuesByBase {
  return { 1: {}, 2: {}, 3: {}, 4: {}, 5: {} };
}

function readLocalBetQueues(): BetQueuesByBase {
  try {
    const raw = localStorage.getItem(LOCAL_BET_QUEUES_KEY);
    if (!raw) return createEmptyBetQueuesByBase();
    return parseBetQueuesByBase(JSON.parse(raw));
  } catch {
    return createEmptyBetQueuesByBase();
  }
}

function writeLocalBetQueues(next: BetQueuesByBase): void {
  try {
    localStorage.setItem(LOCAL_BET_QUEUES_KEY, JSON.stringify(next));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(LOCAL_BET_QUEUES_EVENT));
    }
  } catch {
    // ignore
  }
}

export function parseBetQueueEntry(
  fallbackBaseId: CheckpointId,
  fallbackSerial: string,
  raw: unknown,
): BetQueueEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const serial = normalizeCardSerial(
    typeof obj.cardSerial === 'string' ? obj.cardSerial : fallbackSerial,
  );
  if (!isCanonicalCardSerialKey(serial)) return null;
  const baseRaw = Number(obj.baseId ?? fallbackBaseId);
  if (!Number.isInteger(baseRaw) || baseRaw < 1 || baseRaw > 5) return null;
  const playerName =
    typeof obj.playerName === 'string' && obj.playerName.trim()
      ? obj.playerName.trim().slice(0, 32)
      : `村民 #${serial}`;
  const joinedAtMs =
    typeof obj.joinedAtMs === 'number' && Number.isFinite(obj.joinedAtMs)
      ? Math.floor(obj.joinedAtMs)
      : 0;
  return {
    baseId: baseRaw as CheckpointId,
    cardSerial: serial,
    playerName,
    joinedAtMs,
  };
}

export function parseBetQueuesByBase(raw: unknown): BetQueuesByBase {
  const out = createEmptyBetQueuesByBase();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const root = raw as Record<string, unknown>;
  ([1, 2, 3, 4, 5] as CheckpointId[]).forEach((bid) => {
    const node = root[String(bid)];
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      const parsed = parseBetQueueEntry(bid, k, v);
      if (parsed) {
        out[bid][parsed.cardSerial] = parsed;
      }
    }
  });
  return out;
}

export async function joinBaseBetQueueInCloud(params: {
  baseId: CheckpointId;
  cardSerial: string;
  playerName: string;
  nowMs?: number;
}): Promise<{ ok: true; entry: BetQueueEntry } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(params.cardSerial);
  if (!isValidCardSerialFormat(serial) || !isCanonicalCardSerialKey(serial)) {
    return { ok: false, error: '請先完成玩家編號綁定（1～50 號）。' };
  }
  const ts = Math.max(1, Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()));
  const entry: BetQueueEntry = {
    baseId: params.baseId,
    cardSerial: serial,
    playerName: params.playerName.trim().slice(0, 32) || `村民 #${serial}`,
    joinedAtMs: ts,
  };

  if (!isLiveSyncConfigured()) {
    const store = readLocalBetQueues();
    store[params.baseId][serial] = entry;
    writeLocalBetQueues(store);
    return { ok: true, entry };
  }

  try {
    await ensurePlayerCloudAuth();
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, `${BASE_SYSTEM_ROOT}/betQueues/${params.baseId}/${serial}`), entry);
    return { ok: true, entry };
  } catch (err) {
    if (isFirebasePermissionDeniedError(err)) {
      return { ok: false, error: '無法加入排隊（可能正在坐監、尚未綁定身分或權限不足）。' };
    }
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function leaveBaseBetQueueInCloud(params: {
  baseId: CheckpointId;
  cardSerial: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(params.cardSerial);
  if (!isCanonicalCardSerialKey(serial)) return { ok: true };

  if (!isLiveSyncConfigured()) {
    const store = readLocalBetQueues();
    delete store[params.baseId][serial];
    writeLocalBetQueues(store);
    return { ok: true };
  }

  try {
    await ensurePlayerCloudAuth();
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await remove(ref(db, `${BASE_SYSTEM_ROOT}/betQueues/${params.baseId}/${serial}`));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function clearBaseBetQueueEntriesInCloud(params: {
  baseId: CheckpointId;
  cardSerials: string[];
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleaned = params.cardSerials
    .map((s) => normalizeCardSerial(s))
    .filter((s) => isCanonicalCardSerialKey(s));
  if (cleaned.length === 0) return { ok: true };

  if (!isLiveSyncConfigured()) {
    const store = readLocalBetQueues();
    for (const s of cleaned) {
      delete store[params.baseId][s];
    }
    writeLocalBetQueues(store);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控帳號' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const patch: Record<string, null> = {};
    for (const s of cleaned) {
      patch[s] = null;
    }
    await update(ref(db, `${BASE_SYSTEM_ROOT}/betQueues/${params.baseId}`), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export function subscribeBaseBetQueuesForStaff(
  onData: (queues: BetQueuesByBase) => void,
  onError?: (err: string) => void,
): () => void {
  if (!isLiveSyncConfigured()) {
    const emit = () => onData(readLocalBetQueues());
    emit();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_BET_QUEUES_EVENT, emit);
    window.addEventListener('storage', emit);
    return () => {
      window.removeEventListener(LOCAL_BET_QUEUES_EVENT, emit);
      window.removeEventListener('storage', emit);
    };
  }

  return subscribeStaffRtdbNodes(
    [
      {
        path: `${BASE_SYSTEM_ROOT}/betQueues`,
        onSnapshot: (snap) => {
          onData(parseBetQueuesByBase(snap.val()));
        },
      },
    ],
    onError,
  );
}

export function subscribePlayerBetQueueEntry(
  baseId: CheckpointId,
  cardSerial: string | null | undefined,
  onEntry: (entry: BetQueueEntry | null) => void,
): () => void {
  const serial = cardSerial ? normalizeCardSerial(cardSerial) : '';
  if (!isCanonicalCardSerialKey(serial)) {
    onEntry(null);
    return () => {};
  }

  if (!isLiveSyncConfigured()) {
    const emit = () => {
      const store = readLocalBetQueues();
      onEntry(store[baseId][serial] ?? null);
    };
    emit();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_BET_QUEUES_EVENT, emit);
    window.addEventListener('storage', emit);
    return () => {
      window.removeEventListener(LOCAL_BET_QUEUES_EVENT, emit);
      window.removeEventListener('storage', emit);
    };
  }

  return subscribeAuthedRtdbValue({
    path: `${BASE_SYSTEM_ROOT}/betQueues/${baseId}/${serial}`,
    ensureAuth: ensurePlayerCloudAuth,
    onSnapshot: (snap) => {
      onEntry(parseBetQueueEntry(baseId, serial, snap.val()));
    },
  });
}

