import { isValidOfficialCardSerial } from '../data/cards';
import {
  ROUND2_START_STEP_IDX,
  ROUND4_START_STEP_IDX,
  TWIST_STEP_IDX,
} from '../data/handbook';
import type { LiveClockState } from './gameClock';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  formatLiveSyncErrorZh,
  getFirebaseAuthLazy,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError as isPermissionDeniedErr,
  isRecentStaffSignOut,
  isStaffSignOutInProgress,
  subscribeAuthedRtdbValue,
  withTimeout,
} from './liveSync';
import {
  bindPlayerCardInCloud,
  ensurePlayerAuthWithOwnerSync,
  ensurePlayerCloudAuth,
  ensureSavedPlayerOwnerSynced,
  isValidCardSerialFormat,
  normalizeCardSerial,
  resetSyncedPlayerOwnerCache,
} from './playerIdentity';
import { CARD_SERIAL_RE } from './playerConfig';

export const PERSONAL_PLOT_ROOT = 'personalPlot';
export const TEST_TASK_T000_ID = 't000';
export const CLUE_CACHE_KEY_PREFIX = 'polar_player_clues_cache_v1_';
export const CLUE_OUTBOX_STORAGE_KEY = 'polar_clue_outbox_v1';
export const LOCAL_CLUES_EVENT = 'polar-local-clues-change';

export type PlotTargetScope = 'all' | 'red' | 'blue' | 'cards';

export interface PlotConfig {
  finalClueOpen: boolean;
  finalClueUpdatedAtMs?: number;
  finalClueUpdatedBy?: string;
  currentRoundOverride: 0 | 1 | 2 | 3 | 4;
  updatedAtMs: number;
  updatedBy?: string;
}

export interface PublicPlotMission {
  id: string;
  title: string;
  subtitle: string;
  minRound: 1 | 2 | 3 | 4;
  requiresFinalOpen: boolean;
  requiresTwist: boolean;
  targetScope: PlotTargetScope;
  order: number;
  active: boolean;
  updatedAtMs: number;
}

export interface GmPlotMission extends PublicPlotMission {
  allowedCardsCsv: string;
  verificationCode: string;
  clueTitle: string;
  clueBody: string;
  clueTag: string;
  updatedBy?: string;
}

export interface VaultClueEntry {
  clueTitle: string;
  clueBody: string;
  clueTag: string;
  cardScope: string;
  minRound: 1 | 2 | 3 | 4;
  requiresFinalOpen: boolean;
  requiresTwist: boolean;
  updatedAtMs: number;
}

export interface PlayerUnlockedClue {
  missionId: string;
  missionTitle: string;
  clueTitle: string;
  clueBody: string;
  clueTag: string;
  category?: string;
  unlockedAtMs: number;
  unlockedRound: 1 | 2 | 3 | 4;
  vaultKey: string;
}

export interface PlayerPlotRecord {
  cardSerial: string;
  playerName: string;
  profileUpdatedAtMs: number;
  clues: PlayerUnlockedClue[];
}

export type RedeemClueResult =
  | {
      ok: true;
      status: 'unlocked' | 'already_unlocked';
      clue: PlayerUnlockedClue;
      message: string;
    }
  | {
      ok: false;
      reason: 'unconfigured' | 'invalid_identity' | 'empty_code' | 'not_open' | 'wrong_or_ineligible' | 'network';
      message: string;
    };

export const DEFAULT_PLOT_CONFIG: PlotConfig = {
  finalClueOpen: false,
  currentRoundOverride: 0,
  updatedAtMs: 0,
};

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function encodeUtf8(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i += 1) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0xd800 || code >= 0xe000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      i += 1;
      code = 0x10000 + (((code & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function sha256Hex(input: string): string {
  const bytes = encodeUtf8(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

function toHalfWidthAscii(raw: string): string {
  return raw.replace(/\u3000/g, ' ').replace(/[\uFF01-\uFF5E]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
  );
}

export function normalizeVerificationCode(raw: string): string {
  return toHalfWidthAscii(raw).replace(/\s+/g, '').toUpperCase().slice(0, 64);
}

export { isValidCardSerialFormat, normalizeCardSerial } from './playerIdentity';

const MISSION_ID_RE = /^[a-z][a-z0-9_-]{2,31}$/;

export function isValidMissionId(id: string): boolean {
  return typeof id === 'string' && MISSION_ID_RE.test(id);
}

export function generateMissionId(prefix = 'm'): string {
  const safePrefix = /^[a-z][a-z0-9_]*$/.test(prefix) ? prefix : 'm';
  const ts = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 0xffff)
    .toString(36)
    .padStart(3, '0')
    .slice(0, 4);
  return `${safePrefix}_${ts}_${rand}`.slice(0, 32);
}

export function parseAllowedCardsCsv(csv: string): string[] {
  const tokens = toHalfWidthAscii(csv).split(/[\s,，、;；]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tok of tokens) {
    const clean = normalizeCardSerial(tok);
    if (!clean) continue;
    if (!CARD_SERIAL_RE.test(clean) || !isValidOfficialCardSerial(clean)) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function computeClueVaultKey(missionId: string, code: string, scopeToken: string): string {
  const normCode = normalizeVerificationCode(code);
  return sha256Hex(`PV_CLUE_V1:${missionId}:${normCode}:${scopeToken}`).slice(0, 32);
}

export function resolveEffectiveGameRound(
  clock: LiveClockState | null,
  twistUnlocked: boolean,
  roundOverride: number,
): 1 | 2 | 3 | 4 {
  const idx = clock && Number.isFinite(clock.stepIdx) ? Math.floor(clock.stepIdx) : 0;
  let clockRound: 1 | 2 | 3 | 4 =
    idx >= ROUND4_START_STEP_IDX
      ? 4
      : idx >= TWIST_STEP_IDX
      ? 3
      : idx >= ROUND2_START_STEP_IDX
      ? 2
      : 1;
  if (twistUnlocked && clockRound < 3) {
    clockRound = 3;
  }
  const cleanOverride =
    Number.isFinite(roundOverride) && roundOverride >= 1 && roundOverride <= 4
      ? (Math.floor(roundOverride) as 1 | 2 | 3 | 4)
      : 0;
  return (cleanOverride > clockRound ? cleanOverride : clockRound) as 1 | 2 | 3 | 4;
}

export function clampRound(v: unknown, fallback: 1 | 2 | 3 | 4 = 1): 1 | 2 | 3 | 4 {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  const i = Math.floor(n);
  if (i <= 1) return 1;
  if (i >= 4) return 4;
  return i as 1 | 2 | 3 | 4;
}

export function clampOverride(v: unknown): 0 | 1 | 2 | 3 | 4 {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const i = Math.floor(n);
  if (i >= 4) return 4;
  return i as 0 | 1 | 2 | 3 | 4;
}

export function clampScope(v: unknown): PlotTargetScope {
  if (v === 'red' || v === 'blue' || v === 'cards') return v;
  return 'all';
}

export function sanitizeUpdatedBy(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, 32) : undefined;
}

export function parsePlotConfig(raw: unknown): PlotConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_PLOT_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const finalClueUpdatedBy = sanitizeUpdatedBy(obj.finalClueUpdatedBy);
  const updatedBy = sanitizeUpdatedBy(obj.updatedBy);
  return {
    finalClueOpen: Boolean(obj.finalClueOpen),
    ...(typeof obj.finalClueUpdatedAtMs === 'number' && Number.isFinite(obj.finalClueUpdatedAtMs)
      ? { finalClueUpdatedAtMs: Math.max(0, Math.floor(obj.finalClueUpdatedAtMs)) }
      : {}),
    ...(finalClueUpdatedBy ? { finalClueUpdatedBy } : {}),
    currentRoundOverride: clampOverride(obj.currentRoundOverride),
    updatedAtMs:
      typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
        ? Math.max(0, Math.floor(obj.updatedAtMs))
        : 0,
    ...(updatedBy ? { updatedBy } : {}),
  };
}

export function parsePublicPlotMissions(raw: unknown): PublicPlotMission[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: PublicPlotMission[] = [];
  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidMissionId(id) || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 80) : '';
    if (!title) continue;
    const targetScope = clampScope(obj.targetScope);
    const requiresTwist =
      targetScope === 'red' || targetScope === 'blue' ? true : Boolean(obj.requiresTwist);
    out.push({
      id,
      title,
      subtitle: typeof obj.subtitle === 'string' ? obj.subtitle.trim().slice(0, 200) : '',
      minRound: clampRound(obj.minRound),
      requiresFinalOpen: Boolean(obj.requiresFinalOpen),
      requiresTwist,
      targetScope,
      order: typeof obj.order === 'number' && Number.isFinite(obj.order) ? Math.floor(obj.order) : 999,
      active: obj.active !== false,
      updatedAtMs:
        typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
          ? Math.max(0, Math.floor(obj.updatedAtMs))
          : 0,
    });
  }
  return out.sort((a, b) => a.order - b.order || a.updatedAtMs - b.updatedAtMs || a.id.localeCompare(b.id));
}


function parseSingleUnlockedClue(missionId: string, val: unknown): PlayerUnlockedClue | null {
  if (!isValidMissionId(missionId) || !val || typeof val !== 'object' || Array.isArray(val)) return null;
  const obj = val as Record<string, unknown>;
  const clueTitle = typeof obj.clueTitle === 'string' ? obj.clueTitle.trim().slice(0, 80) : '';
  const clueBody = typeof obj.clueBody === 'string' ? obj.clueBody.trim().slice(0, 2000) : '';
  const vaultKey = typeof obj.vaultKey === 'string' ? obj.vaultKey.trim() : '';
  if (!clueTitle || !clueBody || !vaultKey) return null;
  const category =
    typeof obj.category === 'string' && obj.category.trim()
      ? obj.category.trim().slice(0, 40)
      : undefined;
  return {
    missionId: typeof obj.missionId === 'string' ? obj.missionId : missionId,
    missionTitle: typeof obj.missionTitle === 'string' ? obj.missionTitle.trim().slice(0, 80) : '',
    clueTitle,
    clueBody,
    clueTag: typeof obj.clueTag === 'string' ? obj.clueTag.trim().slice(0, 24) : '',
    ...(category ? { category } : {}),
    unlockedAtMs:
      typeof obj.unlockedAtMs === 'number' && Number.isFinite(obj.unlockedAtMs)
        ? Math.max(0, Math.floor(obj.unlockedAtMs))
        : 0,
    unlockedRound: clampRound(obj.unlockedRound),
    vaultKey,
  };
}

export function parsePlayerCluesList(raw: unknown): PlayerUnlockedClue[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: PlayerUnlockedClue[] = [];
  for (const [missionId, val] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = parseSingleUnlockedClue(missionId, val);
    if (parsed) out.push(parsed);
  }
  return out.sort((a, b) => b.unlockedAtMs - a.unlockedAtMs || a.missionId.localeCompare(b.missionId));
}


export function readLocalCachedClues(cardSerial: string): PlayerUnlockedClue[] {
  const norm = normalizeCardSerial(cardSerial);
  if (!CARD_SERIAL_RE.test(norm)) return [];
  try {
    const raw = localStorage.getItem(`${CLUE_CACHE_KEY_PREFIX}${norm}`);
    if (!raw) return [];
    return parsePlayerCluesList(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export function saveLocalCachedClues(cardSerial: string, clues: PlayerUnlockedClue[]): void {
  const norm = normalizeCardSerial(cardSerial);
  if (!CARD_SERIAL_RE.test(norm)) return;
  try {
    const asMap: Record<string, PlayerUnlockedClue> = {};
    for (const c of clues) {
      asMap[c.missionId] = c;
    }
    localStorage.setItem(`${CLUE_CACHE_KEY_PREFIX}${norm}`, JSON.stringify(asMap));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(LOCAL_CLUES_EVENT, { detail: norm }));
    } catch {
      // ignore
    }
  }
}

export function subscribePlotPublicState(callbacks: {
  onConfig: (config: PlotConfig) => void;
  onMissions: (missions: PublicPlotMission[]) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onConfig({ ...DEFAULT_PLOT_CONFIG });
    callbacks.onMissions([]);
    return () => {};
  }

  let disposed = false;
  const unsubs: Array<() => void> = [];

  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;
      unsubs.push(
        onValue(
          ref(db, `${PERSONAL_PLOT_ROOT}/config`),
          (snap) => {
            if (disposed) return;
            callbacks.onConfig(parsePlotConfig(snap.val()));
          },
          (err) => {
            if (disposed || (isPermissionDeniedErr(err) && isRecentStaffSignOut())) return;
            callbacks.onError?.(formatLiveSyncErrorZh(err));
          },
        ),
      );
      unsubs.push(
        onValue(
          ref(db, `${PERSONAL_PLOT_ROOT}/missions`),
          (snap) => {
            if (disposed) return;
            callbacks.onMissions(parsePublicPlotMissions(snap.val()));
          },
          (err) => {
            if (disposed || (isPermissionDeniedErr(err) && isRecentStaffSignOut())) return;
            callbacks.onError?.(formatLiveSyncErrorZh(err));
          },
        ),
      );
    })
    .catch((err) => {
      if (!disposed && !(isPermissionDeniedErr(err) && isRecentStaffSignOut())) {
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      }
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

export function subscribePlayerClueUnlocks(
  cardSerial: string,
  callbacks: {
    onClues: (clues: PlayerUnlockedClue[]) => void;
    onError?: (err: string) => void;
  },
): () => void {
  const normSerial = normalizeCardSerial(cardSerial);
  if (!CARD_SERIAL_RE.test(normSerial)) {
    callbacks.onClues([]);
    return () => {};
  }

  if (!isLiveSyncConfigured()) {
    const emitLocal = () => callbacks.onClues(readLocalCachedClues(normSerial));
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_CLUES_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(LOCAL_CLUES_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  return subscribeAuthedRtdbValue({
    path: `${PERSONAL_PLOT_ROOT}/unlocks/${normSerial}/clues`,
    ensureAuth: () => ensurePlayerAuthWithOwnerSync(normSerial),
    onPermissionDeniedRecover: async () => {
      resetSyncedPlayerOwnerCache();
      await ensureSavedPlayerOwnerSynced(normSerial);
    },
    onSnapshot: (snap) => {
      callbacks.onClues(parsePlayerCluesList(snap.val()));
    },
    onAuthFailure: (res) => {
      callbacks.onError?.(res.error);
    },
    onError: (err) => {
      callbacks.onError?.(formatLiveSyncErrorZh(err));
    },
  });
}

export async function savePlayerClueProfileInCloud(params: {
  cardSerial: string;
  playerName: string;
  updatedAtMs: number;
}): Promise<{ ok: true; reason?: string } | { ok: false; reason?: string; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: false, reason: 'unconfigured', error: '尚未設定 Firebase 雲端資料庫' };
  }
  const normSerial = normalizeCardSerial(params.cardSerial);
  const cleanName = params.playerName.trim().slice(0, 32);
  if (!CARD_SERIAL_RE.test(normSerial) || !isValidOfficialCardSerial(normSerial) || !cleanName) {
    return { ok: false, reason: 'invalid_identity', error: '請輸入有效的村民證編號與姓名' };
  }

  const nowMs = Math.max(0, Math.floor(Number.isFinite(params.updatedAtMs) ? params.updatedAtMs : Date.now()));
  const bindRes = await bindPlayerCardInCloud({
    cardSerial: normSerial,
    playerName: cleanName,
    nowMs,
  });
  if (!bindRes.ok) {
    return { ok: false, reason: bindRes.reason, error: bindRes.error };
  }

  try {
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, `${PERSONAL_PLOT_ROOT}/unlocks/${normSerial}/profile`), {
      playerName: cleanName,
      updatedAtMs: nowMs,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }
}

export async function redeemMissionClueInCloud(params: {
  cardSerial: string;
  playerName: string;
  mission: PublicPlotMission;
  verificationCode: string;
  effectiveRound: 1 | 2 | 3 | 4;
  twistUnlocked: boolean;
  config: PlotConfig;
  existingUnlockedClues: PlayerUnlockedClue[];
  nowMs: number;
}): Promise<RedeemClueResult> {
  if (!isLiveSyncConfigured()) {
    return {
      ok: false,
      reason: 'unconfigured',
      message: '尚未設定 Firebase 雲端資料庫，暫時未能進行線上驗證。',
    };
  }

  const normSerial = normalizeCardSerial(params.cardSerial);
  const cleanName = params.playerName.trim().slice(0, 32);
  if (!CARD_SERIAL_RE.test(normSerial) || !isValidOfficialCardSerial(normSerial) || !cleanName) {
    return {
      ok: false,
      reason: 'invalid_identity',
      message: '請先填妥正確的官方村民證編號與玩家姓名。',
    };
  }

  const normCode = normalizeVerificationCode(params.verificationCode);
  if (!normCode) {
    return {
      ok: false,
      reason: 'empty_code',
      message: '請先輸入現場取得的任務驗證碼。',
    };
  }

  const existing = params.existingUnlockedClues.find((c) => c.missionId === params.mission.id);
  if (existing) {
    return {
      ok: true,
      status: 'already_unlocked',
      clue: existing,
      message: '你已解鎖過此線索，已於「已知線索」為你顯示卡片（重複提交只記一次）。',
    };
  }

  if (
    !params.mission.active ||
    (params.mission.requiresTwist && !params.twistUnlocked) ||
    (params.mission.requiresFinalOpen && !params.config.finalClueOpen) ||
    params.effectiveRound < params.mission.minRound
  ) {
    return {
      ok: false,
      reason: 'not_open',
      message: '暫時未能解鎖：此任務線索目前尚未開放兌換或未達指定回合，線索簿維持不變。',
    };
  }

  const nowMs = Math.max(0, Math.floor(Number.isFinite(params.nowMs) ? params.nowMs : Date.now()));
  const bindRes = await bindPlayerCardInCloud({
    cardSerial: normSerial,
    playerName: cleanName,
    nowMs,
  });
  if (!bindRes.ok) {
    return {
      ok: false,
      reason:
        bindRes.reason === 'bound_other_device' || bindRes.reason === 'name_mismatch'
          ? 'invalid_identity'
          : 'network',
      message: bindRes.error,
    };
  }

  const scopeToken = params.mission.targetScope === 'all' ? 'ALL' : `CARD:${normSerial}`;
  const vaultKey = computeClueVaultKey(params.mission.id, normCode, scopeToken);

  try {
    const [db, { get, ref, serverTimestamp, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    let vaultSnap;
    try {
      vaultSnap = await get(ref(db, `${PERSONAL_PLOT_ROOT}/vault/${params.mission.id}/${vaultKey}`));
    } catch (err) {
      if (isPermissionDeniedErr(err)) {
        return {
          ok: false,
          reason: 'not_open',
          message: '暫時未能解鎖：此線索目前尚未開放兌換或未達指定回合，線索簿維持不變。',
        };
      }
      return {
        ok: false,
        reason: 'network',
        message: '網路訊號不穩，未能核對驗證碼，請移步訊號較佳處再試（線索簿維持不變）。',
      };
    }

    if (!vaultSnap.exists()) {
      return {
        ok: false,
        reason: 'wrong_or_ineligible',
        message: '暫時未能解鎖：驗證碼不正確，或你的身份並未持有此任務資格（線索簿維持不變）。',
      };
    }

    const rawVault = vaultSnap.val() as Record<string, unknown> | null;
    const clueTitle =
      rawVault && typeof rawVault.clueTitle === 'string' ? rawVault.clueTitle.trim().slice(0, 80) : '';
    const clueBody =
      rawVault && typeof rawVault.clueBody === 'string' ? rawVault.clueBody.trim().slice(0, 2000) : '';
    const clueTag =
      rawVault && typeof rawVault.clueTag === 'string' ? rawVault.clueTag.trim().slice(0, 24) : '';
    const cardScope =
      rawVault && typeof rawVault.cardScope === 'string' ? rawVault.cardScope.trim() : '';

    if (!clueTitle || !clueBody || (cardScope && cardScope !== 'ALL' && cardScope !== normSerial)) {
      return {
        ok: false,
        reason: 'wrong_or_ineligible',
        message: '暫時未能解鎖：驗證碼與此村民證資格不符（線索簿維持不變）。',
      };
    }

    const newClue: PlayerUnlockedClue = {
      missionId: params.mission.id,
      missionTitle: params.mission.title,
      clueTitle,
      clueBody,
      clueTag,
      unlockedAtMs: nowMs,
      unlockedRound: params.effectiveRound,
      vaultKey,
    };

    try {
      await set(ref(db, `${PERSONAL_PLOT_ROOT}/unlocks/${normSerial}/profile`), {
        playerName: cleanName,
        updatedAtMs: serverTimestamp(),
      });
    } catch {
      // Non-fatal if profile timestamp update hits contention
    }

    try {
      await set(ref(db, `${PERSONAL_PLOT_ROOT}/unlocks/${normSerial}/clues/${params.mission.id}`), {
        ...newClue,
        unlockedAtMs: serverTimestamp(),
      });
    } catch (err) {
      if (isPermissionDeniedErr(err)) {
        try {
          const existingSnap = await get(
            ref(db, `${PERSONAL_PLOT_ROOT}/unlocks/${normSerial}/clues/${params.mission.id}`),
          );
          if (existingSnap.exists()) {
            const parsedExisting = parseSingleUnlockedClue(params.mission.id, existingSnap.val());
            if (parsedExisting) {
              return {
                ok: true,
                status: 'already_unlocked',
                clue: parsedExisting,
                message: '你已解鎖過此線索，已於「已知線索」為你顯示卡片（重複提交只記一次）。',
              };
            }
          }
        } catch {
          // ignore follow-up read error
        }
        return {
          ok: false,
          reason: 'not_open',
          message: '暫時未能解鎖或雲端規則尚未發布，請通知總控確認 Firebase 規則（線索簿維持不變）。',
        };
      }
      return {
        ok: false,
        reason: 'network',
        message: '寫入解鎖紀錄失敗，請稍候重試（線索簿維持不變）。',
      };
    }

    return {
      ok: true,
      status: 'unlocked',
      clue: newClue,
      message: '驗證成功！已記錄解鎖並於「已知線索」顯示線索卡片。',
    };
  } catch {
    return {
      ok: false,
      reason: 'network',
      message: '網路訊號不穩，未能核對驗證碼，請稍候重試（線索簿維持不變）。',
    };
  }
}

export async function ensureTestTaskT000InCloud(
  nowMs = Date.now(),
): Promise<{ ok: true; created: boolean } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    return { ok: true, created: false };
  }
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));
  try {
    if (isRecentStaffSignOut()) {
      return { ok: true, created: false };
    }
    const auth = await getFirebaseAuthLazy();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (isRecentStaffSignOut()) {
      return { ok: true, created: false };
    }
    if (!auth.currentUser) {
      const authRes = await ensurePlayerCloudAuth();
      if (!authRes.ok) {
        return { ok: false, error: authRes.error };
      }
    }

    const [db, { get, ref, runTransaction }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const missionRef = ref(db, `${PERSONAL_PLOT_ROOT}/missions/${TEST_TASK_T000_ID}`);
    const existing = await get(missionRef);
    if (existing.exists()) {
      return { ok: true, created: false };
    }

    const tx = await runTransaction(missionRef, (curr) => {
      if (curr !== null && curr !== undefined) return undefined;
      return {
        id: TEST_TASK_T000_ID,
        title: 'T000・測試任務（全流程驗證）',
        subtitle: '於【進行任務】掃碼或輸入 T000 即可一鍵完成並自動寫入線索庫',
        minRound: 1,
        requiresFinalOpen: false,
        requiresTwist: false,
        targetScope: 'all',
        order: 0,
        active: true,
        updatedAtMs: ts,
      };
    });
    return { ok: true, created: Boolean(tx.committed) };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function unlockTaskAutoClueInCloud(params: {
  cardSerial: string;
  playerName: string;
  missionId: string;
  missionTitle: string;
  clueTitle: string;
  clueBody: string;
  clueTag: string;
  unlockedRound?: 1 | 2 | 3 | 4;
  nowMs?: number;
}): Promise<RedeemClueResult> {
  const normSerial = normalizeCardSerial(params.cardSerial);
  const cleanName = params.playerName.trim().slice(0, 32);
  const missionId = params.missionId.trim().toLowerCase();
  if (
    !CARD_SERIAL_RE.test(normSerial) ||
    !isValidOfficialCardSerial(normSerial) ||
    !cleanName ||
    !isValidMissionId(missionId)
  ) {
    return {
      ok: false,
      reason: 'invalid_identity',
      message: '請先填妥正確的臨時村民證編號與玩家名稱。',
    };
  }

  const ts = Math.max(1, Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()));
  const vaultKey = computeClueVaultKey(missionId, missionId.toUpperCase(), 'ALL');
  const newClue: PlayerUnlockedClue = {
    missionId,
    missionTitle: params.missionTitle.trim().slice(0, 80) || missionId.toUpperCase(),
    clueTitle: params.clueTitle.trim().slice(0, 80),
    clueBody: params.clueBody.trim().slice(0, 2000),
    clueTag: params.clueTag.trim().slice(0, 24) || '任務線索',
    unlockedAtMs: ts,
    unlockedRound: params.unlockedRound ?? 1,
    vaultKey,
  };

  if (!isLiveSyncConfigured()) {
    const existingLocal = readLocalCachedClues(normSerial);
    const alreadyLocal = existingLocal.find((c) => c.missionId === missionId);
    if (!alreadyLocal) {
      saveLocalCachedClues(normSerial, [newClue, ...existingLocal]);
    }
    return {
      ok: true,
      status: alreadyLocal ? 'already_unlocked' : 'unlocked',
      clue: alreadyLocal ?? newClue,
      message: alreadyLocal
        ? '你已解鎖過此測試線索，已同步於線索冊顯示。'
        : '已自動寫入線索庫！前往【資訊查詢 → 1. 線索冊】即可查看。',
    };
  }

  const bindRes = await bindPlayerCardInCloud({
    cardSerial: normSerial,
    playerName: cleanName,
    nowMs: ts,
  });
  if (!bindRes.ok) {
    const isNetworkErr = bindRes.reason !== 'bound_other_device' && bindRes.reason !== 'name_mismatch';
    if (isNetworkErr) {
      const merged = [newClue, ...readLocalCachedClues(normSerial).filter((c) => c.missionId !== missionId)];
      saveLocalCachedClues(normSerial, merged);
      enqueuePendingClueOutbox({
        cardSerial: normSerial,
        playerName: cleanName,
        missionId,
        missionTitle: newClue.missionTitle,
        clueTitle: newClue.clueTitle,
        clueBody: newClue.clueBody,
        clueTag: newClue.clueTag,
        unlockedRound: newClue.unlockedRound,
        queuedAtMs: ts,
      });
      return {
        ok: true,
        status: 'unlocked',
        clue: newClue,
        message: '⚠️ 目前網路訊號較弱，線索已先保存於本機並排入自動補傳，恢復連線後將自動同步至雲端。',
      };
    }
    return {
      ok: false,
      reason: 'invalid_identity',
      message: bindRes.error,
    };
  }

  try {
    const [db, { get, ref, serverTimestamp, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    try {
      await withTimeout(
        set(ref(db, `${PERSONAL_PLOT_ROOT}/unlocks/${normSerial}/profile`), {
          playerName: cleanName,
          updatedAtMs: serverTimestamp(),
        }),
        8000,
      );
    } catch {
      // Non-fatal profile timestamp update
    }

    const clueRef = ref(db, `${PERSONAL_PLOT_ROOT}/unlocks/${normSerial}/clues/${missionId}`);
    const existingSnap = await withTimeout(get(clueRef), 8000).catch(() => null);
    if (existingSnap?.exists()) {
      const parsedExisting = parseSingleUnlockedClue(missionId, existingSnap.val()) ?? newClue;
      const merged = [parsedExisting, ...readLocalCachedClues(normSerial).filter((c) => c.missionId !== missionId)];
      saveLocalCachedClues(normSerial, merged);
      removePendingClueFromOutbox(normSerial, missionId);
      return {
        ok: true,
        status: 'already_unlocked',
        clue: parsedExisting,
        message: '此任務線索已寫入 Firebase 線索庫，無需重複領取。',
      };
    }

    try {
      await withTimeout(
        set(clueRef, {
          ...newClue,
          unlockedAtMs: serverTimestamp(),
        }),
        10000,
        'network: 寫入線索逾時',
      );
      const merged = [newClue, ...readLocalCachedClues(normSerial).filter((c) => c.missionId !== missionId)];
      saveLocalCachedClues(normSerial, merged);
      removePendingClueFromOutbox(normSerial, missionId);
      return {
        ok: true,
        status: 'unlocked',
        clue: newClue,
        message: '已成功寫入 Firebase 個人線索庫！',
      };
    } catch (err) {
      if (isPermissionDeniedErr(err)) {
        const retrySnap = await withTimeout(get(clueRef), 6000).catch(() => null);
        if (retrySnap?.exists()) {
          const parsedExisting = parseSingleUnlockedClue(missionId, retrySnap.val()) ?? newClue;
          const merged = [parsedExisting, ...readLocalCachedClues(normSerial).filter((c) => c.missionId !== missionId)];
          saveLocalCachedClues(normSerial, merged);
          removePendingClueFromOutbox(normSerial, missionId);
          return {
            ok: true,
            status: 'already_unlocked',
            clue: parsedExisting,
            message: '此任務線索已寫入 Firebase 線索庫！',
          };
        }
        return {
          ok: false,
          reason: 'not_open',
          message: 'Firebase 尚未發佈最新版個人線索規則（personalPlot/unlocks/.../clues/...），請總控先到 Firebase Console Publish 更新規則。',
        };
      }
      const merged = [newClue, ...readLocalCachedClues(normSerial).filter((c) => c.missionId !== missionId)];
      saveLocalCachedClues(normSerial, merged);
      enqueuePendingClueOutbox({
        cardSerial: normSerial,
        playerName: cleanName,
        missionId,
        missionTitle: newClue.missionTitle,
        clueTitle: newClue.clueTitle,
        clueBody: newClue.clueBody,
        clueTag: newClue.clueTag,
        unlockedRound: newClue.unlockedRound,
        queuedAtMs: ts,
      });
      return {
        ok: true,
        status: 'unlocked',
        clue: newClue,
        message: '⚠️ 目前網路訊號不穩，線索已先保存於本機並排入自動補傳，恢復連線後將自動同步至雲端。',
      };
    }
  } catch {
    const merged = [newClue, ...readLocalCachedClues(normSerial).filter((c) => c.missionId !== missionId)];
    saveLocalCachedClues(normSerial, merged);
    enqueuePendingClueOutbox({
      cardSerial: normSerial,
      playerName: cleanName,
      missionId,
      missionTitle: newClue.missionTitle,
      clueTitle: newClue.clueTitle,
      clueBody: newClue.clueBody,
      clueTag: newClue.clueTag,
      unlockedRound: newClue.unlockedRound,
      queuedAtMs: ts,
    });
    return {
      ok: true,
      status: 'unlocked',
      clue: newClue,
      message: '⚠️ 目前網路連線異常，線索已先保存於本機並排入自動補傳，恢復連線後將自動同步至雲端。',
    };
  }
}

export interface PendingClueOutboxItem {
  cardSerial: string;
  playerName: string;
  missionId: string;
  missionTitle: string;
  clueTitle: string;
  clueBody: string;
  clueTag: string;
  unlockedRound: 1 | 2 | 3 | 4;
  queuedAtMs: number;
}

export function readPendingClueOutbox(): PendingClueOutboxItem[] {
  try {
    const raw = localStorage.getItem(CLUE_OUTBOX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingClueOutboxItem =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as PendingClueOutboxItem).cardSerial === 'string' &&
            typeof (item as PendingClueOutboxItem).missionId === 'string' &&
            typeof (item as PendingClueOutboxItem).clueBody === 'string',
        ),
    );
  } catch {
    return [];
  }
}

function writePendingClueOutbox(items: PendingClueOutboxItem[]): void {
  try {
    if (items.length === 0) {
      localStorage.removeItem(CLUE_OUTBOX_STORAGE_KEY);
    } else {
      localStorage.setItem(CLUE_OUTBOX_STORAGE_KEY, JSON.stringify(items));
    }
  } catch {
    // ignore storage errors
  }
}

export function enqueuePendingClueOutbox(item: PendingClueOutboxItem): void {
  const list = readPendingClueOutbox().filter(
    (entry) => !(entry.cardSerial === item.cardSerial && entry.missionId === item.missionId),
  );
  list.push(item);
  writePendingClueOutbox(list);
}

export function removePendingClueFromOutbox(cardSerial: string, missionId: string): void {
  const normCard = normalizeCardSerial(cardSerial);
  const normMission = missionId.trim().toLowerCase();
  const prev = readPendingClueOutbox();
  const next = prev.filter(
    (entry) => !(normalizeCardSerial(entry.cardSerial) === normCard && entry.missionId.trim().toLowerCase() === normMission),
  );
  if (next.length !== prev.length) {
    writePendingClueOutbox(next);
  }
}

let pendingOutboxFlushPromise: Promise<{ synced: number; remaining: number }> | null = null;

/**
 * Retries uploading any clues that were saved locally while offline or on weak signal.
 * Safe to invoke whenever `.info/connected` transitions back to `true`.
 */
export async function flushPendingClueOutboxInCloud(): Promise<{
  synced: number;
  remaining: number;
}> {
  if (!isLiveSyncConfigured() || isStaffSignOutInProgress()) {
    return { synced: 0, remaining: readPendingClueOutbox().length };
  }
  const queued = readPendingClueOutbox();
  if (queued.length === 0) {
    return { synced: 0, remaining: 0 };
  }
  if (pendingOutboxFlushPromise) return pendingOutboxFlushPromise;

  pendingOutboxFlushPromise = (async () => {
    let synced = 0;
    const stillPending: PendingClueOutboxItem[] = [];
    for (const item of queued) {
      try {
        const bindRes = await bindPlayerCardInCloud({
          cardSerial: item.cardSerial,
          playerName: item.playerName,
          nowMs: item.queuedAtMs,
        });
        if (!bindRes.ok) {
          if (bindRes.reason === 'name_mismatch' || bindRes.reason === 'bound_other_device') {
            continue; // Drop invalid identity entry rather than looping forever
          }
          stillPending.push(item);
          continue;
        }
        const [db, { get, ref, serverTimestamp, set }] = await Promise.all([
          getFirebaseDatabaseLazy(),
          import('firebase/database'),
        ]);
        const normSerial = normalizeCardSerial(item.cardSerial);
        const missionId = item.missionId.trim().toLowerCase();
        const clueRef = ref(db, `${PERSONAL_PLOT_ROOT}/unlocks/${normSerial}/clues/${missionId}`);
        const existingSnap = await withTimeout(get(clueRef), 6000).catch(() => null);
        if (existingSnap?.exists()) {
          synced += 1;
          continue;
        }
        await withTimeout(
          set(clueRef, {
            missionId,
            missionTitle: item.missionTitle,
            clueTitle: item.clueTitle,
            clueBody: item.clueBody,
            clueTag: item.clueTag,
            unlockedAtMs: serverTimestamp(),
            unlockedRound: item.unlockedRound,
            vaultKey: computeClueVaultKey(missionId, missionId.toUpperCase(), 'ALL'),
          }),
          8000,
        );
        synced += 1;
      } catch (err) {
        if (isPermissionDeniedErr(err)) {
          continue; // Drop permanent permission error (e.g. already written or invalid)
        }
        stillPending.push(item);
      }
    }
    writePendingClueOutbox(stillPending);
    return { synced, remaining: stillPending.length };
  })().finally(() => {
    pendingOutboxFlushPromise = null;
  });

  return pendingOutboxFlushPromise;
}
