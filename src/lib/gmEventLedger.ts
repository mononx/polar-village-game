import { isValidOfficialCardSerial } from '../data/cards';
import { STAFF_ROLES, type StaffRoleId } from '../data/handbook';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  formatLiveSyncErrorZh,
  getFirebaseAuthLazy,
  getFirebaseDatabaseLazy,
  getStaffCloudRole,
  type StaffCloudRole,
} from './liveSync';
import { ensurePlayerCloudAuth, isValidCardSerialFormat, normalizeCardSerial } from './playerIdentity';

export const GAME_LEDGER_ROOT = 'gameLedger';

export type LedgerStationId = 'command' | 'shop' | 'cp_upper' | 'cp_lower' | 'cp_s5' | 'jailer';
export type LedgerEventCategory = 'prop_return' | 'plot_event' | 'checkpoint_clear';

export interface LedgerConfig {
  allowPlayerLiveScore: boolean;
  allowPlayerPropView: boolean;
  updatedAtMs: number;
  updatedBy?: string;
}

export const DEFAULT_LEDGER_CONFIG: LedgerConfig = {
  allowPlayerLiveScore: false,
  allowPlayerPropView: false,
  updatedAtMs: 0,
};

export interface GmLedgerEvent {
  id: string;
  claimKey: string;
  cardSerial: string;
  playerName: string;
  category: LedgerEventCategory;
  eventTypeId: string;
  eventLabel: string;
  stationId: LedgerStationId;
  pointsDelta: number;
  actorEmail: string;
  actorRoleTag: string;
  createdAtMs: number;
}

export interface LedgerClaimRecord {
  claimKey: string;
  eventId: string;
  cardSerial: string;
  playerName: string;
  eventTypeId: string;
  eventLabel: string;
  stationId: LedgerStationId;
  pointsDelta: number;
  actorRoleTag: string;
  createdAtMs: number;
}

export interface LedgerEventPreset {
  id: string;
  category: LedgerEventCategory;
  label: string;
  description: string;
  stationId: LedgerStationId;
  allowedRoles: readonly StaffRoleId[];
  pointsDelta: number;
  dedupeScope: 'global_unique' | 'per_player_once' | 'per_player_station';
  badgeText: string;
}

export const LEDGER_EVENT_PRESETS: readonly LedgerEventPreset[] = [
  {
    id: 'prop_sled_part',
    category: 'prop_return',
    label: '交回雪橇部件',
    description: '玩家於大學站雪橇檢票或終局核對交回「雪橇啟動部件」實物（每人限登記一次，作驗票資格核實，不加分）。',
    stationId: 'jailer',
    allowedRoles: ['jailer', 'command'],
    pointsDelta: 0,
    dedupeScope: 'per_player_once',
    badgeText: '道具核實・不加分',
  },
  {
    id: 'prop_santa_decree',
    category: 'prop_return',
    label: '交回聖誕之父手令',
    description: '玩家現場出示或交回全場唯一道具卡《聖誕之父的手令》發動逆轉據點（全場唯一核實，不另加個人分）。',
    stationId: 'command',
    allowedRoles: ['command', 'shop'],
    pointsDelta: 0,
    dedupeScope: 'global_unique',
    badgeText: '全場唯一・不加分',
  },
  {
    id: 'prop_coal_destroy',
    category: 'prop_return',
    label: '交回煤炭卡現場銷毀',
    description: '玩家於據點現場交回「煤炭卡」並由關主見證銷毀登記（紀錄留存全場同步，不另加個人分）。',
    stationId: 'cp_lower',
    allowedRoles: ['cp_upper', 'cp_lower', 'jailer', 'command'],
    pointsDelta: 0,
    dedupeScope: 'per_player_once',
    badgeText: '道具銷毀・不加分',
  },
  {
    id: 'unique__wokeSanta',
    category: 'plot_event',
    label: '喚醒聖誕老人',
    description: '玩家集齊指定線索前往龐萬倫 202 店鋪拆穿店主身份（全場僅限 1 位得主，確認後即入帳 +15 分並鎖定唯一名額）。',
    stationId: 'shop',
    allowedRoles: ['shop', 'command'],
    pointsDelta: 15,
    dedupeScope: 'global_unique',
    badgeText: '全場唯一・+15 分',
  },
  {
    id: 'unique__redNose',
    category: 'plot_event',
    label: '紅鼻子隊長覺醒',
    description: '玩家於反省室或核銷時單獨低語「紅鼻歸隊」完成隱藏覺醒交接（全場僅限 1 位得主，+15 分並鎖定唯一名額）。',
    stationId: 'jailer',
    allowedRoles: ['jailer', 'command'],
    pointsDelta: 15,
    dedupeScope: 'global_unique',
    badgeText: '全場唯一・+15 分',
  },
  {
    id: 'clear_cp_upper',
    category: 'checkpoint_clear',
    label: '據點 1–2（本部上層）現場互動通關',
    description: '本部上層關主現場確認玩家完成據點 1–2 實景互動考驗（每位玩家於本關卡限領一次 +4 分）。',
    stationId: 'cp_upper',
    allowedRoles: ['cp_upper', 'command'],
    pointsDelta: 4,
    dedupeScope: 'per_player_station',
    badgeText: '關卡確認・+4 分',
  },
  {
    id: 'clear_cp_lower',
    category: 'checkpoint_clear',
    label: '據點 3–4（中層／崇基）現場互動通關',
    description: '中下層關主現場確認玩家完成據點 3–4 實景互動考驗（每位玩家於本關卡限領一次 +3 分）。',
    stationId: 'cp_lower',
    allowedRoles: ['cp_lower', 'command'],
    pointsDelta: 3,
    dedupeScope: 'per_player_station',
    badgeText: '關卡確認・+3 分',
  },
  {
    id: 'clear_cp_s5',
    category: 'checkpoint_clear',
    label: '據點 5（崇基下段）現場互動通關',
    description: '據點 5 關主現場確認玩家完成利黃瑤璧—三兄弟據點互動考驗（每位玩家於據點 5 限領一次 +3 分）。',
    stationId: 'cp_s5',
    allowedRoles: ['cp_lower', 'command'],
    pointsDelta: 3,
    dedupeScope: 'per_player_station',
    badgeText: '關卡確認・+3 分',
  },
  {
    id: 'clear_shop',
    category: 'checkpoint_clear',
    label: '炎公雪具（202 商店）現場直覺試煉',
    description: '商店店主現場確認玩家完成 3 題直覺二選一與雪具店劇情互動（每位玩家限領一次 +2 分）。',
    stationId: 'shop',
    allowedRoles: ['shop', 'command'],
    pointsDelta: 2,
    dedupeScope: 'per_player_station',
    badgeText: '關卡確認・+2 分',
  },
  {
    id: 'clear_jailer',
    category: 'checkpoint_clear',
    label: '反省室／雪橇檢票（Inno 330）互動完成',
    description: '獄卒／檢票員現場確認玩家完成反省室密碼解鎖或雪橇登車驗票互動（每位玩家限領一次 +3 分）。',
    stationId: 'jailer',
    allowedRoles: ['jailer', 'command'],
    pointsDelta: 3,
    dedupeScope: 'per_player_station',
    badgeText: '關卡確認・+3 分',
  },
];

const EVENT_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const VALID_STATION_IDS = new Set<LedgerStationId>([
  'command',
  'shop',
  'cp_upper',
  'cp_lower',
  'cp_s5',
  'jailer',
]);

export function getOfficialPlayerSerials(): string[] {
  const list: string[] = [];
  for (let n = 1; n <= 30; n += 1) {
    list.push(`PV-${String(n).padStart(2, '0')}`);
  }
  return list;
}

export function getStationLabel(stationId: LedgerStationId): string {
  switch (stationId) {
    case 'command':
      return '司令台總控';
    case 'shop':
      return '202 商店（店主）';
    case 'cp_upper':
      return '據點 1–2（上層）';
    case 'cp_lower':
      return '據點 3–4（中下）';
    case 'cp_s5':
      return '據點 5（崇基下段）';
    case 'jailer':
      return '反省室／檢票（獄卒 6）';
  }
}

export function roleIdToDefaultStationId(roleId: StaffRoleId): LedgerStationId {
  switch (roleId) {
    case 'command':
      return 'command';
    case 'shop':
      return 'shop';
    case 'cp_upper':
      return 'cp_upper';
    case 'cp_lower':
      return 'cp_lower';
    case 'jailer':
      return 'jailer';
  }
}

export function buildLedgerClaimKey(preset: LedgerEventPreset, cardSerial: string): string {
  const normSerial = normalizeCardSerial(cardSerial);
  if (preset.id === 'unique__wokeSanta' || preset.id === 'unique__redNose') {
    return preset.id;
  }
  if (preset.dedupeScope === 'global_unique') {
    return `unique__${preset.id}`;
  }
  if (preset.dedupeScope === 'per_player_station') {
    return `station__${preset.stationId}__${normSerial}`;
  }
  return `player__${preset.id}__${normSerial}`;
}

export function canStaffConfirmPreset(params: {
  cloudRole: StaffCloudRole;
  actorRoleId: StaffRoleId;
  preset: LedgerEventPreset;
}): { allowed: boolean; reason?: string } {
  const { cloudRole, actorRoleId, preset } = params;
  if (cloudRole === 'none') {
    return {
      allowed: false,
      reason: '無權操作：請先登入關主或總控雲端帳號，紀錄與分數維持不變。',
    };
  }
  if (cloudRole === 'command') {
    return { allowed: true };
  }
  if (actorRoleId === 'command') {
    return {
      allowed: false,
      reason:
        '無權操作：目前以「關主協作帳號」登入，請先到「我的任務」切換至您駐守的現場崗位（店主／點1-2／點3-5／獄卒6）再確認，或由總控操作。',
    };
  }
  if (!preset.allowedRoles.includes(actorRoleId)) {
    const roleShort = STAFF_ROLES.find((r) => r.id === actorRoleId)?.shortTag ?? actorRoleId;
    return {
      allowed: false,
      reason: `無權操作：目前崗位「${roleShort}」無權確認「${preset.label}」（僅限 ${getStationLabel(preset.stationId)} 或總控），紀錄與分數維持不變。`,
    };
  }
  return { allowed: true };
}

function sanitizeShortText(raw: unknown, maxLen: number): string {
  return typeof raw === 'string' ? raw.trim().slice(0, maxLen) : '';
}

function clampPointsDelta(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-100, Math.min(100, Math.round(n)));
}

function sanitizeStationId(raw: unknown): LedgerStationId {
  if (typeof raw === 'string' && VALID_STATION_IDS.has(raw as LedgerStationId)) {
    return raw as LedgerStationId;
  }
  return 'command';
}

function sanitizeCategory(raw: unknown): LedgerEventCategory {
  if (raw === 'prop_return' || raw === 'plot_event' || raw === 'checkpoint_clear') return raw;
  return 'prop_return';
}

export function parseLedgerConfig(raw: unknown): LedgerConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_LEDGER_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const updatedBy = sanitizeShortText(obj.updatedBy, 32);
  return {
    allowPlayerLiveScore: Boolean(obj.allowPlayerLiveScore),
    allowPlayerPropView: Boolean(obj.allowPlayerPropView),
    updatedAtMs:
      typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
        ? Math.max(0, Math.floor(obj.updatedAtMs))
        : 0,
    ...(updatedBy ? { updatedBy } : {}),
  };
}

export function parseSingleLedgerEvent(id: string, raw: unknown): GmLedgerEvent | null {
  if (!EVENT_ID_RE.test(id) || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const cardSerial = normalizeCardSerial(typeof obj.cardSerial === 'string' ? obj.cardSerial : '');
  const eventTypeId = sanitizeShortText(obj.eventTypeId, 48);
  const eventLabel = sanitizeShortText(obj.eventLabel, 80);
  const claimKey = sanitizeShortText(obj.claimKey, 80);
  if (!isValidCardSerialFormat(cardSerial) || !eventTypeId || !eventLabel || !claimKey) return null;

  return {
    id,
    claimKey,
    cardSerial,
    playerName: sanitizeShortText(obj.playerName, 32) || cardSerial,
    category: sanitizeCategory(obj.category),
    eventTypeId,
    eventLabel,
    stationId: sanitizeStationId(obj.stationId),
    pointsDelta: clampPointsDelta(obj.pointsDelta),
    actorEmail: sanitizeShortText(obj.actorEmail, 64),
    actorRoleTag: sanitizeShortText(obj.actorRoleTag, 32) || '工作人員',
    createdAtMs:
      typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
        ? Math.max(0, Math.floor(obj.createdAtMs))
        : 0,
  };
}

export function parseLedgerEventsMap(raw: unknown): GmLedgerEvent[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: GmLedgerEvent[] = [];
  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = parseSingleLedgerEvent(id, val);
    if (parsed) out.push(parsed);
  }
  return out.sort((a, b) => b.createdAtMs - a.createdAtMs || b.id.localeCompare(a.id));
}

export function parseLedgerClaimsMap(raw: unknown): Record<string, LedgerClaimRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, LedgerClaimRecord> = {};
  for (const [claimKey, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;
    const cardSerial = normalizeCardSerial(typeof obj.cardSerial === 'string' ? obj.cardSerial : '');
    const eventId = sanitizeShortText(obj.eventId, 64);
    const eventTypeId = sanitizeShortText(obj.eventTypeId, 48);
    const eventLabel = sanitizeShortText(obj.eventLabel, 80);
    if (!isValidCardSerialFormat(cardSerial) || !eventId || !eventTypeId || !eventLabel) continue;
    out[claimKey] = {
      claimKey,
      eventId,
      cardSerial,
      playerName: sanitizeShortText(obj.playerName, 32) || cardSerial,
      eventTypeId,
      eventLabel,
      stationId: sanitizeStationId(obj.stationId),
      pointsDelta: clampPointsDelta(obj.pointsDelta),
      actorRoleTag: sanitizeShortText(obj.actorRoleTag, 32) || '工作人員',
      createdAtMs:
        typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
          ? Math.max(0, Math.floor(obj.createdAtMs))
          : 0,
    };
  }
  return out;
}

export function computePlayerLedgerPoints(events: GmLedgerEvent[]): number {
  const seen = new Set<string>();
  let total = 0;
  for (const ev of events) {
    if (seen.has(ev.id)) continue;
    seen.add(ev.id);
    total += ev.pointsDelta;
  }
  return total;
}

export function formatLedgerPointsLabel(pointsDelta: number): string {
  if (pointsDelta > 0) return `+${pointsDelta} 分`;
  if (pointsDelta < 0) return `${pointsDelta} 分`;
  return '不加分';
}

function generateLedgerEventId(nowMs: number): string {
  const tsPart = Math.max(0, Math.floor(nowMs)).toString(36);
  const randPart = Math.floor(Math.random() * 0xffffff)
    .toString(36)
    .padStart(5, '0')
    .slice(0, 5);
  return `ev_${tsPart}_${randPart}`.slice(0, 48);
}

function isPermissionDeniedError(err: unknown): boolean {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return `${code} ${msg}`.toUpperCase().includes('PERMISSION_DENIED');
}

export interface ConfirmGmEventParams {
  cardSerial: string;
  playerName?: string;
  presetId: string;
  actorRoleId: StaffRoleId;
  actorRoleTag?: string;
  nowMs?: number;
}

export type ConfirmGmEventResult =
  | {
      ok: true;
      event: GmLedgerEvent;
      message: string;
    }
  | {
      ok: false;
      reason:
        | 'unconfigured'
        | 'unauthenticated'
        | 'unauthorized_station'
        | 'invalid_player'
        | 'invalid_preset'
        | 'already_claimed'
        | 'network';
      message: string;
    };

export async function confirmGmEventInCloud(
  params: ConfirmGmEventParams,
): Promise<ConfirmGmEventResult> {
  if (!isLiveSyncConfigured()) {
    return {
      ok: false,
      reason: 'unconfigured',
      message: '尚未設定 Firebase 雲端資料庫，暫時無法跨 GM 即時同步確認紀錄。',
    };
  }

  const normSerial = normalizeCardSerial(params.cardSerial);
  if (!isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
    return {
      ok: false,
      reason: 'invalid_player',
      message: '村民證編號無效或不在官方名冊內，未寫入任何紀錄或分數。',
    };
  }

  const preset = LEDGER_EVENT_PRESETS.find((p) => p.id === params.presetId);
  if (!preset) {
    return {
      ok: false,
      reason: 'invalid_preset',
      message: '無效的確認項目，請重新選擇道具動作或劇情事件。',
    };
  }

  try {
    const [db, auth, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    const fbUser = auth.currentUser;
    if (!fbUser || fbUser.isAnonymous || !fbUser.email) {
      return {
        ok: false,
        reason: 'unauthenticated',
        message: '無權操作：請先登入關主或總控雲端帳號後再進行現場確認。',
      };
    }

    const cloudRole = getStaffCloudRole({ uid: fbUser.uid, email: fbUser.email });
    const permCheck = canStaffConfirmPreset({
      cloudRole,
      actorRoleId: params.actorRoleId,
      preset,
    });
    if (!permCheck.allowed) {
      return {
        ok: false,
        reason: 'unauthorized_station',
        message: permCheck.reason ?? '無權確認此關卡或事件，紀錄與分數維持不變。',
      };
    }

    const claimKey = buildLedgerClaimKey(preset, normSerial);
    const resolvedStationId: LedgerStationId =
      preset.id === 'prop_coal_destroy' &&
      (params.actorRoleId === 'cp_upper' || params.actorRoleId === 'cp_lower' || params.actorRoleId === 'jailer')
        ? roleIdToDefaultStationId(params.actorRoleId)
        : preset.stationId;

    // Step 1: Query current claim & player event status before any mutation
    const claimRef = ref(db, `${GAME_LEDGER_ROOT}/claims/${claimKey}`);
    const existingClaimSnap = await get(claimRef);
    if (existingClaimSnap.exists()) {
      const val = existingClaimSnap.val() as Record<string, unknown> | null;
      const existingHolder =
        val && typeof val.playerName === 'string' && val.playerName.trim()
          ? `${val.playerName.trim()}（${typeof val.cardSerial === 'string' ? val.cardSerial : normSerial}）`
          : typeof val?.cardSerial === 'string'
          ? val.cardSerial
          : normSerial;
      return {
        ok: false,
        reason: 'already_claimed',
        message:
          preset.dedupeScope === 'global_unique'
            ? `已處理：全場唯一事件「${preset.label}」已由 ${existingHolder} 取得，唔會重複入帳或改分。`
            : `已處理：${normSerial} 已完成過「${preset.label}」，已攔截重複提交，紀錄與分數維持不變。`,
      };
    }

    const nowMs = Math.max(
      0,
      Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
    );
    const eventId = generateLedgerEventId(nowMs);
    const cleanPlayerName = sanitizeShortText(params.playerName, 32) || normSerial;
    const roleShort =
      sanitizeShortText(params.actorRoleTag, 32) ||
      STAFF_ROLES.find((r) => r.id === params.actorRoleId)?.shortTag ||
      '工作人員';

    const eventRecord: GmLedgerEvent = {
      id: eventId,
      claimKey,
      cardSerial: normSerial,
      playerName: cleanPlayerName,
      category: preset.category,
      eventTypeId: preset.id,
      eventLabel: preset.label,
      stationId: resolvedStationId,
      pointsDelta: preset.pointsDelta,
      actorEmail: sanitizeShortText(fbUser.email, 64),
      actorRoleTag: roleShort,
      createdAtMs: nowMs,
    };

    const claimRecord: LedgerClaimRecord = {
      claimKey,
      eventId,
      cardSerial: normSerial,
      playerName: cleanPlayerName,
      eventTypeId: preset.id,
      eventLabel: preset.label,
      stationId: resolvedStationId,
      pointsDelta: preset.pointsDelta,
      actorRoleTag: roleShort,
      createdAtMs: nowMs,
    };

    // Step 2: Single atomic multi-path update across claims, events, stationLogs, and playerEvents
    try {
      await update(ref(db, GAME_LEDGER_ROOT), {
        [`claims/${claimKey}`]: claimRecord,
        [`events/${eventId}`]: eventRecord,
        [`stationLogs/${resolvedStationId}/${eventId}`]: eventRecord,
        [`playerEvents/${normSerial}/${eventId}`]: eventRecord,
      });
    } catch (writeErr) {
      if (isPermissionDeniedError(writeErr)) {
        try {
          const raceSnap = await get(claimRef);
          if (raceSnap.exists()) {
            return {
              ok: false,
              reason: 'already_claimed',
              message: `已處理：「${preset.label}」剛已由其他工作人員同步完成，系統已自動攔截重複入帳。`,
            };
          }
        } catch {
          // ignore follow-up read error
        }
        return {
          ok: false,
          reason: 'unauthorized_station',
          message: '無權操作或雲端規則拒絕寫入，紀錄與分數維持不變。',
        };
      }
      return {
        ok: false,
        reason: 'network',
        message: formatLiveSyncErrorZh(writeErr),
      };
    }

    const ptsLabel = formatLedgerPointsLabel(eventRecord.pointsDelta);
    return {
      ok: true,
      event: eventRecord,
      message: `✅ 已確認「${eventRecord.eventLabel}」並同步全部 GM（${ptsLabel}）`,
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'network',
      message: formatLiveSyncErrorZh(err),
    };
  }
}

export function subscribeGameLedger(callbacks: {
  stationId?: LedgerStationId;
  isCommand: boolean;
  onConfig?: (config: LedgerConfig) => void;
  onEvents?: (events: GmLedgerEvent[]) => void;
  onStationEvents?: (events: GmLedgerEvent[]) => void;
  onClaims?: (claims: Record<string, LedgerClaimRecord>) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onConfig?.({ ...DEFAULT_LEDGER_CONFIG });
    callbacks.onEvents?.([]);
    callbacks.onStationEvents?.([]);
    callbacks.onClaims?.({});
    return () => {};
  }

  let disposed = false;
  const unsubs: Array<() => void> = [];

  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;

      if (callbacks.onConfig) {
        const onCfg = callbacks.onConfig;
        unsubs.push(
          onValue(
            ref(db, `${GAME_LEDGER_ROOT}/config`),
            (snap) => {
              if (!disposed) onCfg(parseLedgerConfig(snap.val()));
            },
            (err) => {
              if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
            },
          ),
        );
      }

      if (callbacks.onClaims) {
        const onClm = callbacks.onClaims;
        unsubs.push(
          onValue(
            ref(db, `${GAME_LEDGER_ROOT}/claims`),
            (snap) => {
              if (!disposed) onClm(parseLedgerClaimsMap(snap.val()));
            },
            (err) => {
              if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
            },
          ),
        );
      }

      if (callbacks.isCommand && callbacks.onEvents) {
        const onAllEvents = callbacks.onEvents;
        unsubs.push(
          onValue(
            ref(db, `${GAME_LEDGER_ROOT}/events`),
            (snap) => {
              if (!disposed) onAllEvents(parseLedgerEventsMap(snap.val()));
            },
            (err) => {
              if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
            },
          ),
        );
      } else if (!callbacks.isCommand && callbacks.onEvents) {
        callbacks.onEvents([]);
      }

      if (callbacks.onStationEvents && callbacks.stationId) {
        const onStEvents = callbacks.onStationEvents;
        if (callbacks.stationId === 'cp_lower') {
          let lowerList: GmLedgerEvent[] = [];
          let s5List: GmLedgerEvent[] = [];
          const emitMerged = () => {
            if (disposed) return;
            const merged = [...lowerList, ...s5List].sort(
              (a, b) => b.createdAtMs - a.createdAtMs || b.id.localeCompare(a.id),
            );
            onStEvents(merged);
          };
          unsubs.push(
            onValue(
              ref(db, `${GAME_LEDGER_ROOT}/stationLogs/cp_lower`),
              (snap) => {
                lowerList = parseLedgerEventsMap(snap.val());
                emitMerged();
              },
              (err) => {
                if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
              },
            ),
          );
          unsubs.push(
            onValue(
              ref(db, `${GAME_LEDGER_ROOT}/stationLogs/cp_s5`),
              (snap) => {
                s5List = parseLedgerEventsMap(snap.val());
                emitMerged();
              },
              (err) => {
                if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
              },
            ),
          );
        } else {
          unsubs.push(
            onValue(
              ref(db, `${GAME_LEDGER_ROOT}/stationLogs/${callbacks.stationId}`),
              (snap) => {
                if (!disposed) onStEvents(parseLedgerEventsMap(snap.val()));
              },
              (err) => {
                if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
              },
            ),
          );
        }
      }
    })
    .catch((err) => {
      if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
    });

  return () => {
    disposed = true;
    while (unsubs.length > 0) {
      try {
        unsubs.pop()?.();
      } catch {
        // ignore
      }
    }
  };
}

export function subscribePlayerLedgerView(
  cardSerial: string,
  callbacks: {
    onConfig?: (config: LedgerConfig) => void;
    onEvents: (events: GmLedgerEvent[]) => void;
    onError?: (err: string) => void;
  },
): () => void {
  const normSerial = normalizeCardSerial(cardSerial);
  if (!isLiveSyncConfigured() || !isValidCardSerialFormat(normSerial) || !isValidOfficialCardSerial(normSerial)) {
    callbacks.onConfig?.({ ...DEFAULT_LEDGER_CONFIG });
    callbacks.onEvents([]);
    return () => {};
  }

  let disposed = false;
  const unsubs: Array<() => void> = [];

  void Promise.all([ensurePlayerCloudAuth(), getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([authRes, db, { onValue, ref }]) => {
      if (disposed) return;
      if (!authRes.ok && authRes.reason === 'auth_disabled') {
        callbacks.onError?.(authRes.error);
        return;
      }

      if (callbacks.onConfig) {
        const onCfg = callbacks.onConfig;
        unsubs.push(
          onValue(
            ref(db, `${GAME_LEDGER_ROOT}/config`),
            (snap) => {
              if (!disposed) onCfg(parseLedgerConfig(snap.val()));
            },
            (err) => {
              if (!disposed && !isPermissionDeniedError(err)) {
                callbacks.onError?.(formatLiveSyncErrorZh(err));
              }
            },
          ),
        );
      }

      unsubs.push(
        onValue(
          ref(db, `${GAME_LEDGER_ROOT}/playerEvents/${normSerial}`),
          (snap) => {
            if (!disposed) callbacks.onEvents(parseLedgerEventsMap(snap.val()));
          },
          (err) => {
            if (disposed) return;
            if (isPermissionDeniedError(err)) {
              callbacks.onEvents([]);
              return;
            }
            callbacks.onError?.(formatLiveSyncErrorZh(err));
          },
        ),
      );
    })
    .catch((err) => {
      if (!disposed) callbacks.onError?.(formatLiveSyncErrorZh(err));
    });

  return () => {
    disposed = true;
    while (unsubs.length > 0) {
      try {
        unsubs.pop()?.();
      } catch {
        // ignore
      }
    }
  };
}

export async function setLedgerVisibilityConfigInCloud(params: {
  allowPlayerLiveScore: boolean;
  allowPlayerPropView: boolean;
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const [db, auth, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    const fbUser = auth.currentUser;
    if (!fbUser || fbUser.isAnonymous || !fbUser.email) {
      return { ok: false, error: '請先登入總控雲端帳號後再更改玩家公開設定' };
    }
    const cloudRole = getStaffCloudRole({ uid: fbUser.uid, email: fbUser.email });
    if (cloudRole !== 'command') {
      return { ok: false, error: '只有「總控」帳號可以切換玩家即時查看官方得分開關' };
    }

    const cleanBy = sanitizeShortText(params.updatedBy, 32);
    const payload: Record<string, unknown> = {
      allowPlayerLiveScore: Boolean(params.allowPlayerLiveScore),
      allowPlayerPropView: Boolean(params.allowPlayerPropView),
      updatedAtMs: Math.max(
        0,
        Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now()),
      ),
    };
    if (cleanBy) {
      payload.updatedBy = cleanBy;
    }

    await set(ref(db, `${GAME_LEDGER_ROOT}/config`), payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function clearAllGameLedgerInCloud(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  try {
    const [db, auth, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      getFirebaseAuthLazy(),
      import('firebase/database'),
    ]);

    const fbUser = auth.currentUser;
    if (!fbUser || fbUser.isAnonymous || !fbUser.email) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空現場事件總帳' };
    }
    const cloudRole = getStaffCloudRole({ uid: fbUser.uid, email: fbUser.email });
    if (cloudRole !== 'command') {
      return { ok: false, error: '只有「總控」帳號可以清空全場事件總帳' };
    }

    await update(ref(db, GAME_LEDGER_ROOT), {
      claims: null,
      events: null,
      stationLogs: null,
      playerEvents: null,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
