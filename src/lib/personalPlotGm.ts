import { getOfficialVillagerSerialsByFaction } from '../data/cards';
import { isLiveSyncConfigured } from './firebaseConfig';
import { isCanonicalCardSerialKey } from './playerConfig';
import {
  ensureCommandAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  subscribeStaffRtdbNodes,
} from './liveSync';
import {
  clampOverride,
  clampRound,
  clampScope,
  computeClueVaultKey,
  DEFAULT_PLOT_CONFIG,
  isValidCardSerialFormat,
  isValidMissionId,
  normalizeCardSerial,
  normalizeVerificationCode,
  parseAllowedCardsCsv,
  parsePlayerCluesList,
  parsePlotConfig,
  PERSONAL_PLOT_ROOT,
  sanitizeUpdatedBy,
  type GmPlotMission,
  type PlayerPlotRecord,
  type PlotConfig,
  type PublicPlotMission,
  type VaultClueEntry,
} from './personalPlot';

export function buildMissionVaultEntries(
  mission: GmPlotMission,
  factionSerialsOverride?: { red?: string[]; blue?: string[] },
): Record<string, VaultClueEntry> {
  if (!mission.active || !isValidMissionId(mission.id)) return {};
  const normCode = normalizeVerificationCode(mission.verificationCode);
  if (!normCode) return {};

  const effectiveRequiresTwist =
    mission.targetScope === 'red' || mission.targetScope === 'blue'
      ? true
      : Boolean(mission.requiresTwist);

  const baseEntry = {
    clueTitle: mission.clueTitle.trim().slice(0, 80),
    clueBody: mission.clueBody.trim().slice(0, 2000),
    clueTag: mission.clueTag.trim().slice(0, 24),
    minRound: clampRound(mission.minRound),
    requiresFinalOpen: Boolean(mission.requiresFinalOpen),
    requiresTwist: effectiveRequiresTwist,
    updatedAtMs: Math.max(0, Math.floor(Number.isFinite(mission.updatedAtMs) ? mission.updatedAtMs : 0)),
  };

  if (!baseEntry.clueTitle || !baseEntry.clueBody) return {};

  const vault: Record<string, VaultClueEntry> = {};

  if (mission.targetScope === 'all') {
    vault[computeClueVaultKey(mission.id, normCode, 'ALL')] = {
      ...baseEntry,
      cardScope: 'ALL',
    };
    return vault;
  }

  let serials: string[];
  if (mission.targetScope === 'cards') {
    serials = parseAllowedCardsCsv(mission.allowedCardsCsv);
  } else {
    const override = factionSerialsOverride?.[mission.targetScope];
    serials =
      override && override.length > 0
        ? override
        : getOfficialVillagerSerialsByFaction(mission.targetScope);
  }

  for (const serial of serials) {
    vault[computeClueVaultKey(mission.id, normCode, `CARD:${serial}`)] = {
      ...baseEntry,
      cardScope: serial,
    };
  }

  return vault;
}

export const DEMO_PLOT_MISSIONS: GmPlotMission[] = [
  {
    id: 'm_demo_r1_village',
    title: '第一回合：雪夜舊信調查',
    subtitle: '於第一回合完成現場指定線索核對後，向現場工作人員索取任務驗證碼。',
    minRound: 1,
    requiresFinalOpen: false,
    requiresTwist: false,
    targetScope: 'all',
    allowedCardsCsv: '',
    verificationCode: 'SNOW-101',
    clueTitle: '發黃的郵差備忘錄',
    clueTag: '公開背景',
    clueBody:
      '【示範線索・可隨時於 GM 台修改】\n信紙背面寫著：「每隔三年大雪夜，村內糧倉都會多出一批沒有寄件人署名的禮物盒，所有收據日期都指向同一個平安夜……」',
    order: 1,
    active: true,
    updatedAtMs: 1,
  },
  {
    id: 'm_demo_r2_secret',
    title: '第二回合：指定村民密函（示範限定對象）',
    subtitle: '僅限特定村民身份領取之現場秘密接觸任務（示範僅限 3 號、7 號）。',
    minRound: 2,
    requiresFinalOpen: false,
    requiresTwist: false,
    targetScope: 'cards',
    allowedCardsCsv: '3, 7',
    verificationCode: 'PINE-202',
    clueTitle: '焦黑木屋的夾層字條',
    clueTag: '專屬密訊',
    clueBody:
      '【示範個人專屬線索】\n只有你手上的編號被記在名單背面——「別相信自稱在清點床位的旅人，第三夜鐘聲響起前，留意誰從口袋掉出銀色鈴鐺。」',
    order: 2,
    active: true,
    updatedAtMs: 2,
  },
  {
    id: 'm_demo_r3_faction',
    title: '第三回合：秘密聯絡任務（示範陣營限定）',
    subtitle: '中場真相揭曉後，符合陣營資格者完成現場核對即可憑碼領取。',
    minRound: 3,
    requiresFinalOpen: false,
    requiresTwist: true,
    targetScope: 'blue',
    allowedCardsCsv: '',
    verificationCode: 'BELL-303',
    clueTitle: '感化村守護者暗號紙',
    clueTag: '陣營情報',
    clueBody:
      '【示範藍隊專屬線索】\n若有人在據點一次投入超過 3 枚薑餅幣卻刻意少報貼紙數，那極可能是正在掩護同伴潛逃的對象，請即通知隊友加固核心據點！',
    order: 3,
    active: true,
    updatedAtMs: 3,
  },
  {
    id: 'm_demo_r4_final',
    title: '最終回合：真相密檔（須 GM 開放兌換）',
    subtitle: '須待 GM 宣布開放最終線索兌換後，憑最終任務驗證碼解鎖（不會自動派發）。',
    minRound: 4,
    requiresFinalOpen: true,
    requiresTwist: true,
    targetScope: 'all',
    allowedCardsCsv: '',
    verificationCode: 'STAR-404',
    clueTitle: '北極星雪橇最後的真相',
    clueTag: '最終真相',
    clueBody:
      '【示範最終線索】\n原來雪橇真正載走的從來不是逃犯，而是每個人留在極地山村的心願憑證。最後決定所有人命運的，不只是你站上哪一隊，而是誰願意把最後一盞燈留給同伴。',
    order: 4,
    active: true,
    updatedAtMs: 4,
  },
];

export function parseGmPlotMissions(raw: unknown): GmPlotMission[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: GmPlotMission[] = [];
  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidMissionId(id) || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 80) : '';
    if (!title) continue;
    const targetScope = clampScope(obj.targetScope);
    const requiresTwist =
      targetScope === 'red' || targetScope === 'blue' ? true : Boolean(obj.requiresTwist);
    const updatedBy = sanitizeUpdatedBy(obj.updatedBy);
    out.push({
      id,
      title,
      subtitle: typeof obj.subtitle === 'string' ? obj.subtitle.trim().slice(0, 200) : '',
      minRound: clampRound(obj.minRound),
      requiresFinalOpen: Boolean(obj.requiresFinalOpen),
      requiresTwist,
      targetScope,
      allowedCardsCsv: typeof obj.allowedCardsCsv === 'string' ? obj.allowedCardsCsv.trim().slice(0, 300) : '',
      verificationCode:
        typeof obj.verificationCode === 'string' ? normalizeVerificationCode(obj.verificationCode) : '',
      clueTitle: typeof obj.clueTitle === 'string' ? obj.clueTitle.trim().slice(0, 80) : '',
      clueBody: typeof obj.clueBody === 'string' ? obj.clueBody.trim().slice(0, 2000) : '',
      clueTag: typeof obj.clueTag === 'string' ? obj.clueTag.trim().slice(0, 24) : '',
      order: typeof obj.order === 'number' && Number.isFinite(obj.order) ? Math.floor(obj.order) : 999,
      active: obj.active !== false,
      updatedAtMs:
        typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
          ? Math.max(0, Math.floor(obj.updatedAtMs))
          : 0,
      ...(updatedBy ? { updatedBy } : {}),
    });
  }
  return out.sort((a, b) => a.order - b.order || a.updatedAtMs - b.updatedAtMs || a.id.localeCompare(b.id));
}

export function parseAllPlayersUnlocks(raw: unknown): PlayerPlotRecord[] {
  if (!raw || typeof raw !== 'object') return [];
  const out: PlayerPlotRecord[] = [];
  for (const [serialRaw, val] of Object.entries(raw as Record<string, unknown>)) {
    if (val === null || val === undefined) continue;
    // Skip legacy alias keys (e.g. `PV-01`) so they never duplicate or overwrite canonical `1`..`40`.
    if (!isCanonicalCardSerialKey(serialRaw)) continue;
    const cardSerial = normalizeCardSerial(serialRaw);
    if (!isValidCardSerialFormat(cardSerial) || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;
    const profRaw =
      obj.profile && typeof obj.profile === 'object' && !Array.isArray(obj.profile)
        ? (obj.profile as Record<string, unknown>)
        : {};
    const playerName =
      typeof profRaw.playerName === 'string' ? profRaw.playerName.trim().slice(0, 32) : '';
    const profileUpdatedAtMs =
      typeof profRaw.updatedAtMs === 'number' && Number.isFinite(profRaw.updatedAtMs)
        ? Math.max(0, Math.floor(profRaw.updatedAtMs))
        : 0;
    const clues = parsePlayerCluesList(obj.clues);
    if (clues.length === 0 && !playerName) continue;
    out.push({
      cardSerial,
      playerName: playerName || '（未填姓名）',
      profileUpdatedAtMs,
      clues,
    });
  }
  return out.sort((a, b) => a.cardSerial.localeCompare(b.cardSerial, undefined, { numeric: true }));
}

export function subscribeGmPersonalPlot(callbacks: {
  onConfig: (config: PlotConfig) => void;
  onGmMissions: (missions: GmPlotMission[]) => void;
  onUnlocks: (records: PlayerPlotRecord[]) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onConfig({ ...DEFAULT_PLOT_CONFIG });
    callbacks.onGmMissions([]);
    callbacks.onUnlocks([]);
    return () => {};
  }

  return subscribeStaffRtdbNodes(
    [
      {
        path: `${PERSONAL_PLOT_ROOT}/config`,
        onSnapshot: (snap) => {
          callbacks.onConfig(parsePlotConfig(snap.val()));
        },
      },
      {
        path: `${PERSONAL_PLOT_ROOT}/gmMissions`,
        onSnapshot: (snap) => {
          callbacks.onGmMissions(parseGmPlotMissions(snap.val()));
        },
      },
      {
        path: `${PERSONAL_PLOT_ROOT}/unlocks`,
        onSnapshot: (snap) => {
          callbacks.onUnlocks(parseAllPlayersUnlocks(snap.val()));
        },
      },
    ],
    callbacks.onError,
  );
}

export async function setFinalClueOpenInCloud(params: {
  open: boolean;
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再操作最終線索開關' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const configRef = ref(db, `${PERSONAL_PLOT_ROOT}/config`);
    const existingSnap = await get(configRef);
    const existing = parsePlotConfig(existingSnap.val());
    const nowMs = Math.max(0, Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now()));
    const cleanBy = sanitizeUpdatedBy(params.updatedBy);
    const payload: Record<string, unknown> = {
      finalClueOpen: Boolean(params.open),
      currentRoundOverride: existing.currentRoundOverride,
      finalClueUpdatedAtMs: nowMs,
      updatedAtMs: nowMs,
    };
    if (cleanBy) {
      payload.finalClueUpdatedBy = cleanBy;
      payload.updatedBy = cleanBy;
    }
    await update(configRef, payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function setPlotRoundOverrideInCloud(params: {
  roundOverride: 0 | 1 | 2 | 3 | 4;
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再切換線索回合放行' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const configRef = ref(db, `${PERSONAL_PLOT_ROOT}/config`);
    const existingSnap = await get(configRef);
    const existing = parsePlotConfig(existingSnap.val());
    const nowMs = Math.max(0, Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now()));
    const cleanBy = sanitizeUpdatedBy(params.updatedBy);
    const payload: Record<string, unknown> = {
      finalClueOpen: existing.finalClueOpen,
      currentRoundOverride: clampOverride(params.roundOverride),
      updatedAtMs: nowMs,
    };
    if (cleanBy) {
      payload.updatedBy = cleanBy;
    }
    await update(configRef, payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function saveGmPlotMissionInCloud(
  rawMission: GmPlotMission,
): Promise<{ ok: true; vaultEntryCount: number } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }

  const missionId = rawMission.id.trim();
  if (!isValidMissionId(missionId)) {
    return { ok: false, error: '任務識別碼格式無效' };
  }
  const title = rawMission.title.trim().slice(0, 80);
  const subtitle = rawMission.subtitle.trim().slice(0, 200);
  const verificationCode = normalizeVerificationCode(rawMission.verificationCode);
  const clueTitle = rawMission.clueTitle.trim().slice(0, 80);
  const clueBody = rawMission.clueBody.trim().slice(0, 2000);
  const clueTag = rawMission.clueTag.trim().slice(0, 24) || '個人線索';
  const targetScope = clampScope(rawMission.targetScope);

  if (!title || !verificationCode || !clueTitle || !clueBody) {
    return { ok: false, error: '請填齊任務名稱、驗證碼、線索標題與線索內容' };
  }

  const parsedCards = targetScope === 'cards' ? parseAllowedCardsCsv(rawMission.allowedCardsCsv) : [];
  if (targetScope === 'cards' && parsedCards.length === 0) {
    return { ok: false, error: '選擇「指定玩家編號」時，請填入最少一個有效數字編號（如 3、7）' };
  }

  const effectiveRequiresTwist =
    targetScope === 'red' || targetScope === 'blue' ? true : Boolean(rawMission.requiresTwist);
  const nowMs = Math.max(
    0,
    Math.floor(Number.isFinite(rawMission.updatedAtMs) ? rawMission.updatedAtMs : Date.now()),
  );
  const cleanBy = sanitizeUpdatedBy(rawMission.updatedBy);

  const normalizedMission: GmPlotMission = {
    id: missionId,
    title,
    subtitle,
    minRound: clampRound(rawMission.minRound),
    requiresFinalOpen: Boolean(rawMission.requiresFinalOpen),
    requiresTwist: effectiveRequiresTwist,
    targetScope,
    allowedCardsCsv: targetScope === 'cards' ? parsedCards.join(', ') : '',
    verificationCode,
    clueTitle,
    clueBody,
    clueTag,
    order: Number.isFinite(rawMission.order) ? Math.floor(rawMission.order) : 10,
    active: Boolean(rawMission.active),
    updatedAtMs: nowMs,
    ...(cleanBy ? { updatedBy: cleanBy } : {}),
  };

  const publicMission: PublicPlotMission = {
    id: normalizedMission.id,
    title: normalizedMission.title,
    subtitle: normalizedMission.subtitle,
    minRound: normalizedMission.minRound,
    requiresFinalOpen: normalizedMission.requiresFinalOpen,
    requiresTwist: normalizedMission.requiresTwist,
    targetScope: normalizedMission.targetScope,
    order: normalizedMission.order,
    active: normalizedMission.active,
    updatedAtMs: normalizedMission.updatedAtMs,
  };

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再儲存任務與線索' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    let factionSerialsOverride: { red?: string[]; blue?: string[] } | undefined;
    if (targetScope === 'red' || targetScope === 'blue') {
      try {
        const facSnap = await get(ref(db, 'snitchSystem/gmFactions'));
        const facRaw = facSnap.val();
        if (facRaw && typeof facRaw === 'object') {
          const red: string[] = [];
          const blue: string[] = [];
          for (const [k, v] of Object.entries(facRaw as Record<string, unknown>)) {
            if (!isCanonicalCardSerialKey(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
            const fac = (v as Record<string, unknown>).faction;
            if (fac === 'red') red.push(normalizeCardSerial(k));
            else if (fac === 'blue') blue.push(normalizeCardSerial(k));
          }
          if (red.length > 0 || blue.length > 0) {
            factionSerialsOverride = { red, blue };
          }
        }
      } catch {
        // Fallback to static official card mapping if live faction lookup is unavailable
      }
    }

    const vaultMap = buildMissionVaultEntries(normalizedMission, factionSerialsOverride);
    const vaultKeysCount = Object.keys(vaultMap).length;

    await update(ref(db, PERSONAL_PLOT_ROOT), {
      [`gmMissions/${missionId}`]: normalizedMission,
      [`missions/${missionId}`]: publicMission,
      [`vault/${missionId}`]: vaultKeysCount > 0 ? vaultMap : null,
    });
    return { ok: true, vaultEntryCount: vaultKeysCount };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function deleteGmPlotMissionInCloud(
  missionId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  if (!isValidMissionId(missionId)) {
    return { ok: false, error: '任務識別碼格式無效' };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再刪除任務' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, PERSONAL_PLOT_ROOT), {
      [`gmMissions/${missionId}`]: null,
      [`missions/${missionId}`]: null,
      [`vault/${missionId}`]: null,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function seedDemoPlotMissionsInCloud(params: {
  updatedAtMs: number;
  updatedBy?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再載入示範任務' };
    }
    const [db, { get, ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const nowMs = Math.max(0, Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now()));
    const cleanBy = sanitizeUpdatedBy(params.updatedBy);

    const existingCfgSnap = await get(ref(db, `${PERSONAL_PLOT_ROOT}/config`));
    const patch: Record<string, unknown> = {};

    if (!existingCfgSnap.exists()) {
      patch.config = {
        finalClueOpen: false,
        currentRoundOverride: 0,
        updatedAtMs: nowMs,
        ...(cleanBy ? { updatedBy: cleanBy } : {}),
      };
    }

    for (const demo of DEMO_PLOT_MISSIONS) {
      const gmItem: GmPlotMission = {
        ...demo,
        updatedAtMs: nowMs,
        ...(cleanBy ? { updatedBy: cleanBy } : {}),
      };
      const pubItem: PublicPlotMission = {
        id: gmItem.id,
        title: gmItem.title,
        subtitle: gmItem.subtitle,
        minRound: gmItem.minRound,
        requiresFinalOpen: gmItem.requiresFinalOpen,
        requiresTwist: gmItem.requiresTwist,
        targetScope: gmItem.targetScope,
        order: gmItem.order,
        active: gmItem.active,
        updatedAtMs: nowMs,
      };
      const vaultEntries = buildMissionVaultEntries(gmItem);
      patch[`gmMissions/${gmItem.id}`] = gmItem;
      patch[`missions/${gmItem.id}`] = pubItem;
      patch[`vault/${gmItem.id}`] = Object.keys(vaultEntries).length > 0 ? vaultEntries : null;
    }

    await update(ref(db, PERSONAL_PLOT_ROOT), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function clearAllPlotUnlocksInCloud(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, error: '尚未設定 Firebase 雲端資料庫' };
  }
  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空玩家解鎖紀錄' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await remove(ref(db, `${PERSONAL_PLOT_ROOT}/unlocks`));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
