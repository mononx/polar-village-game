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
  subscribeStaffRtdbNodes,
} from './liveSync';
import {
  getAllOfficialCardSerials,
  toPlayerProfileKey,
} from './playerConfig';
import { isValidCardSerialFormat, normalizeCardSerial } from './playerIdentity';

export const BASE_SYSTEM_ROOT = 'baseSystem';
export const LOCAL_BASE_SYSTEM_KEY = 'polar_base_system_local_v1';
export const LOCAL_BASE_SYSTEM_EVENT = 'polar-local-base-system-change';

/** 上限：單次組隊最多 5 人，若有紅鼻隊長結算額外 +1 格進度（總上限 6 格） */
export const MAX_TEAM_BET_SIZE = 5;
export const MAX_SINGLE_BET_STEPS = 6;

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

export interface CoinBetLogRecord {
  id: string;
  baseId: CheckpointId;
  playerIds: string[];
  cardSerials: string[];
  playerNames: string[];
  stepCount: number;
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

export function computeBetSteps(playerCount: number, hasRedNoseCaptain = false): number {
  const safe = Number.isFinite(playerCount) ? Math.floor(playerCount) : 0;
  const base = Math.max(1, Math.min(MAX_TEAM_BET_SIZE, safe));
  return Math.min(MAX_SINGLE_BET_STEPS, base + (hasRedNoseCaptain ? 1 : 0));
}

export function parsePlayerNumberListInput(raw: string): { valid: string[]; invalid: string[] } {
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
    if (isValidCardSerialFormat(clean)) {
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
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const rootObj = raw as Record<string, unknown>;
  for (const baseId of CHECKPOINT_IDS) {
    const baseRaw = Array.isArray(rootObj) ? rootObj[baseId] : rootObj[String(baseId)];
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
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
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
  const stepCountRaw =
    typeof obj.stepCount === 'number' && Number.isFinite(obj.stepCount)
      ? Math.floor(obj.stepCount)
      : cardSerials.length + (hasRedNoseCaptain ? 1 : 0);
  const stepCount = Math.max(1, Math.min(MAX_SINGLE_BET_STEPS, stepCountRaw));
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
    stepCount,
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
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const serial = normalizeCardSerial(k);
    if (!isValidCardSerialFormat(serial)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const f = sanitizeFaction((v as Record<string, unknown>).faction);
      if (f) out[serial] = f;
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

export function evaluateGroupBetDirection(
  members: readonly CoinBetMemberResolution[],
  stepCount?: number,
  options?: { hasRedNoseCaptain?: boolean; manualDirection?: BetDirection },
): {
  hasBlue: boolean;
  direction: BetDirection;
  steps: number;
  delta: number;
} {
  const hasRedNose = options?.hasRedNoseCaptain === true;
  const baseSteps =
    stepCount !== undefined
      ? Math.max(1, Math.min(MAX_SINGLE_BET_STEPS, Math.floor(stepCount)))
      : computeBetSteps(members.length, hasRedNose);
  const hasBlue =
    options?.manualDirection !== undefined
      ? options.manualDirection === '+'
      : members.some((m) => m.effectiveFaction === 'blue');
  const direction: BetDirection = options?.manualDirection ?? (hasBlue ? '+' : '-');
  const delta = direction === '+' ? baseSteps : -baseSteps;
  return { hasBlue, direction, steps: baseSteps, delta };
}

export type GroupBetEligibilityResult =
  | { ok: true; cardSerials: string[]; playerIds: string[]; stepCount: number }
  | {
      ok: false;
      reason: 'invalid_players' | 'jailed' | 'cooldown';
      offendingCardSerial?: string;
      remainingMs?: number;
      error: string;
    };

export function validateGroupBetEligibility(params: {
  rawCardSerials: readonly string[];
  cooldownsForBase: Record<string, PlayerCooldownRecord> | undefined;
  jailStatusMap: Record<string, PlayerJailStatus>;
  serverNowMs: number;
}): GroupBetEligibilityResult {
  const cardSerials: string[] = [];
  const seen = new Set<string>();
  for (const raw of params.rawCardSerials) {
    const norm = normalizeCardSerial(raw);
    if (!isValidCardSerialFormat(norm)) {
      return {
        ok: false,
        reason: 'invalid_players',
        error: `玩家編號「${raw}」格式無效，請選擇 1 至 40 號。`,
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
    stepCount: computeBetSteps(cardSerials.length),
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
      callbacks.onConfig(store.config);
      callbacks.onCooldowns(store.cooldowns);
      callbacks.onJailStatus(store.jailStatus);
      callbacks.onPlayerNames?.(store.localNames);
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
        path: `${BASE_SYSTEM_ROOT}/jailStatus`,
        onSnapshot: (snap) => {
          callbacks.onJailStatus(parseJailStatusMap(snap.val()));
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
  reason: 'invalid_players' | 'jailed' | 'cooldown' | 'auth' | 'network';
  offendingCardSerial?: string;
  remainingMs?: number;
  error: string;
}

/**
 * 登記 1~3 人組隊投幣（原子檢查坐監與 per 玩家 × per 據點冷卻）。
 * 前線關主（staff）呼叫時只寫入 cooldowns 與 pending coinLogs，絕不讀取 gmFactions 或回傳方向/陣營！
 * 若呼叫者為總控（command），於登記成功後立即背景自動結算並推動據點。
 */
export async function submitTeamCoinBet(params: {
  baseId: CheckpointId;
  cardSerials: readonly string[];
  playerNamesMap?: Record<string, string>;
  hasRedNoseCaptain?: boolean;
  manualDirection?: BetDirection;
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
  const manualDirection: BetDirection | undefined =
    params.manualDirection === '+' || params.manualDirection === '-'
      ? params.manualDirection
      : undefined;
  const logId = generateCoinLogId(betAtMs);

  if (!isLiveSyncConfigured()) {
    const store = readLocalBaseSystemStore();
    const eligibility = validateGroupBetEligibility({
      rawCardSerials: params.cardSerials,
      cooldownsForBase: store.cooldowns[params.baseId],
      jailStatusMap: store.jailStatus,
      serverNowMs: betAtMs,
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

    const totalSteps = computeBetSteps(eligibility.cardSerials.length, hasRedNoseCaptain);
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
      stepCount: totalSteps,
      ...(hasRedNoseCaptain ? { hasRedNoseCaptain: true } : {}),
      ...(manualDirection ? { manualDirection } : {}),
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
        gmFactionsMap: params.gmFactionsMap ?? buildOfficialFactionFallbackMap(),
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

    // Step 1: Preflight read of config, jailStatus, and current base cooldowns
    const [cfgSnap, cdSnap, jailSnap] = await Promise.all([
      get(ref(db, `${BASE_SYSTEM_ROOT}/config`)).catch(() => null),
      get(ref(db, `${BASE_SYSTEM_ROOT}/cooldowns/${params.baseId}`)).catch(() => null),
      get(ref(db, `${BASE_SYSTEM_ROOT}/jailStatus`)).catch(() => null),
    ]);
    const config = parseBaseSystemConfig(cfgSnap?.val());
    const cooldownsByBase = parseCooldownsByBase({ [String(params.baseId)]: cdSnap?.val() });
    const jailStatusMap = parseJailStatusMap(jailSnap?.val());

    const eligibility = validateGroupBetEligibility({
      rawCardSerials: params.cardSerials,
      cooldownsForBase: cooldownsByBase[params.baseId],
      jailStatusMap,
      serverNowMs: betAtMs,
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

    const totalSteps = computeBetSteps(eligibility.cardSerials.length, hasRedNoseCaptain);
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
      stepCount: totalSteps,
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
    if (manualDirection) {
      pendingPayload.manualDirection = manualDirection;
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
        const [reCdSnap, reJailSnap] = await Promise.all([
          get(ref(db, `${BASE_SYSTEM_ROOT}/cooldowns/${params.baseId}`)).catch(() => null),
          get(ref(db, `${BASE_SYSTEM_ROOT}/jailStatus`)).catch(() => null),
        ]);
        const reEligibility = validateGroupBetEligibility({
          rawCardSerials: params.cardSerials,
          cooldownsForBase: parseCooldownsByBase({ [String(params.baseId)]: reCdSnap?.val() })[params.baseId],
          jailStatusMap: parseJailStatusMap(reJailSnap?.val()),
          serverNowMs: betAtMs,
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
        gmFactionsMap: params.gmFactionsMap,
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
    const factionsMap = params.gmFactionsMap ?? officialFallback;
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
    const decision = evaluateGroupBetDirection(resolvedMembers, existing.stepCount, {
      hasRedNoseCaptain: existing.hasRedNoseCaptain,
      manualDirection: existing.manualDirection,
    });
    const settledLog: CoinBetLogRecord = {
      ...existing,
      status: 'settled',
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

    let factionsMap = params.gmFactionsMap;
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
      const decision = evaluateGroupBetDirection(resolvedMembers, current.stepCount, {
        hasRedNoseCaptain: current.hasRedNoseCaptain,
        manualDirection: current.manualDirection,
      });
      const next: CoinBetLogRecord = {
        ...current,
        status: 'settled',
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
      stickersAdded: finalLog.cardSerials.length,
      label: `組隊投幣(${finalLog.cardSerials.length}人：${memberDesc}${redNoseSuffix})`,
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

export async function setPlayerJailStatusInCloud(params: {
  cardSerial: string;
  isJailed: boolean;
  serverNowMs: number;
  actorRoleTag?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(params.cardSerial);
  if (!isValidCardSerialFormat(serial)) {
    return { ok: false, error: '無效的玩家編號' };
  }
  const playerId = toPlayerProfileKey(serial);
  const updatedAtMs = Math.max(1, Math.floor(params.serverNowMs));
  const updatedBy = sanitizeShortText(params.actorRoleTag, 32) ?? '關主';

  if (!isLiveSyncConfigured()) {
    const store = readLocalBaseSystemStore();
    store.jailStatus[playerId] = {
      playerId,
      cardSerial: serial,
      isJailed: params.isJailed,
      updatedAtMs,
      updatedBy,
    };
    writeLocalBaseSystemStore(store);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再更新坐監狀態' };
    }
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, `${BASE_SYSTEM_ROOT}/jailStatus/${playerId}`), {
      playerId,
      cardSerial: serial,
      isJailed: params.isJailed,
      updatedAtMs,
      updatedBy,
    });
    return { ok: true };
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
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
