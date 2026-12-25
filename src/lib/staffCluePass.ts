import { PUZZLE_REGISTRY } from '../puzzles/registry';
import { PHYSICAL_PUZZLES, stageToRoundNumber } from '../data/physicalPuzzles';
import { isLiveSyncConfigured } from './firebaseConfig';
import {
  formatLiveSyncErrorZh,
  getFirebaseAuthLazy,
  getFirebaseDatabaseLazy,
  subscribeAuthedRtdbValue,
} from './liveSync';
import {
  computeClueVaultKey,
  readLocalCachedClues,
  saveLocalCachedClues,
  type PlayerUnlockedClue,
} from './personalPlot';
import {
  bindPlayerCardInCloud,
  ensurePlayerAuthWithOwnerSync,
  isValidCardSerialFormat,
  normalizeCardSerial,
} from './playerIdentity';
import { resolvePhysicalPuzzle, resolveWebPuzzleMeta, type SiteCopyPublicState } from './siteCopy';
import { forceMarkPuzzleSolvedAndClaimed } from './storage';

export const STAFF_CLUE_PASS_ROOT = 'staffCluePasses';
export const DEFAULT_PASS_TTL_MS = 5 * 60 * 1000;
export const DEFAULT_PASS_MAX_CLAIMS = 5;

const LOCAL_PASSES_KEY = 'polar_staff_clue_passes_local_v1';
const LOCAL_PASSES_EVENT = 'polar-staff-clue-passes-updated';
const SIX_DIGIT_RE = /^\d{6}$/;

export interface StaffCluePassRecord {
  code: string;
  puzzleSlug: string;
  puzzleCode: string;
  puzzleTitle: string;
  createdBy: string;
  createdAtMs: number;
  expiresAtMs: number;
  maxClaims: number;
  revoked?: boolean;
  /** Map of cardSerial -> ownerUid for players who have claimed this pass. */
  claimedBy: Record<string, string>;
}

export interface ClaimStaffCluePassResult {
  ok: true;
  puzzleSlug: string;
  puzzleTitle: string;
  alreadyHadClue: boolean;
  clue: PlayerUnlockedClue | null;
}

export interface ClaimStaffCluePassError {
  ok: false;
  error: string;
}

/**
 * Extracts a 6-digit staff clue pass code from:
 * - bare 6-digit string ("582914")
 * - URL or hash query ("https://.../#/clues?pass=582914" or "#/clues?pass=582914")
 */
export function extractStaffPassCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (SIX_DIGIT_RE.test(trimmed)) return trimmed;
  const passMatch = trimmed.match(/[?&]pass=(\d{6})(?:[&#]|$)/i);
  if (passMatch?.[1] && SIX_DIGIT_RE.test(passMatch[1])) {
    return passMatch[1];
  }
  return null;
}

export function generateSixDigitPassCode(): string {
  const n = Math.floor(100000 + Math.random() * 900000);
  return String(n);
}

function readLocalPasses(): Record<string, StaffCluePassRecord> {
  try {
    const raw = localStorage.getItem(LOCAL_PASSES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, StaffCluePassRecord>)
      : {};
  } catch {
    return {};
  }
}

function writeLocalPasses(map: Record<string, StaffCluePassRecord>): void {
  try {
    localStorage.setItem(LOCAL_PASSES_KEY, JSON.stringify(map));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(LOCAL_PASSES_EVENT));
    }
  } catch {
    // ignore storage errors
  }
}

export function parseStaffCluePass(code: string, raw: unknown): StaffCluePassRecord | null {
  if (!SIX_DIGIT_RE.test(code) || !raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const puzzleSlug = typeof obj.puzzleSlug === 'string' ? obj.puzzleSlug.trim() : '';
  if (!puzzleSlug) return null;
  const puzzleCode = typeof obj.puzzleCode === 'string' ? obj.puzzleCode.trim() : puzzleSlug.toUpperCase();
  const puzzleTitle = typeof obj.puzzleTitle === 'string' ? obj.puzzleTitle.trim() : puzzleSlug;
  const createdBy = typeof obj.createdBy === 'string' && obj.createdBy.trim() ? obj.createdBy.trim() : '關主';
  const createdAtMs =
    typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
      ? Math.floor(obj.createdAtMs)
      : 0;
  const expiresAtMs =
    typeof obj.expiresAtMs === 'number' && Number.isFinite(obj.expiresAtMs)
      ? Math.floor(obj.expiresAtMs)
      : 0;
  const maxClaims =
    typeof obj.maxClaims === 'number' && Number.isFinite(obj.maxClaims) && obj.maxClaims > 0
      ? Math.min(20, Math.floor(obj.maxClaims))
      : DEFAULT_PASS_MAX_CLAIMS;
  const revoked = obj.revoked === true;
  const claimedBy: Record<string, string> = {};
  if (obj.claimedBy && typeof obj.claimedBy === 'object') {
    for (const [k, v] of Object.entries(obj.claimedBy as Record<string, unknown>)) {
      if (isValidCardSerialFormat(k) && typeof v === 'string' && v.trim()) {
        claimedBy[k] = v.trim();
      }
    }
  }
  return {
    code,
    puzzleSlug,
    puzzleCode,
    puzzleTitle,
    createdBy,
    createdAtMs,
    expiresAtMs,
    maxClaims,
    ...(revoked ? { revoked: true } : {}),
    claimedBy,
  };
}

export interface ResolvedPuzzleClueInfo {
  slug: string;
  code: string;
  title: string;
  category: string;
  durationSec: number;
  round: 1 | 2 | 3 | 4;
  clueTitle: string;
  clueBody: string;
}

export function resolvePuzzleClueInfoBySlug(
  slug: string,
  siteCopyPublicState?: SiteCopyPublicState,
): ResolvedPuzzleClueInfo | null {
  const cleanSlug = slug.trim().toLowerCase();
  const webRaw = PUZZLE_REGISTRY.find((p) => p.slug.toLowerCase() === cleanSlug);
  if (webRaw) {
    const resolved = siteCopyPublicState ? resolveWebPuzzleMeta(webRaw, siteCopyPublicState) : webRaw;
    return {
      slug: resolved.slug,
      code: resolved.code,
      title: resolved.title,
      category: resolved.category,
      durationSec: resolved.durationSec,
      round: stageToRoundNumber(resolved.stage, resolved.slug),
      clueTitle: `${resolved.code}《${resolved.title}》解謎線索`,
      clueBody: resolved.postSolveClue?.trim() || '',
    };
  }
  const physRaw = PHYSICAL_PUZZLES.find((p) => p.slug.toLowerCase() === cleanSlug);
  if (physRaw) {
    const resolved = siteCopyPublicState ? resolvePhysicalPuzzle(physRaw, siteCopyPublicState) : physRaw;
    return {
      slug: resolved.slug,
      code: resolved.code,
      title: resolved.title,
      category: resolved.category,
      durationSec: resolved.durationSec,
      round: stageToRoundNumber(resolved.stage, resolved.slug),
      clueTitle: `${resolved.code}《${resolved.title}》解謎線索`,
      clueBody: resolved.postSolveClue?.trim() || '',
    };
  }
  return null;
}

/**
 * Staff/GM/Jailer creates a dynamic 6-digit pass code (default 5 min TTL, max 5 claims)
 * for any official puzzle so teammates can scan or enter the code to sync clue + mark solved.
 */
export async function createStaffCluePassInCloud(params: {
  puzzleSlug: string;
  createdBy: string;
  maxClaims?: number;
  ttlMs?: number;
  nowMs?: number;
}): Promise<{ ok: true; record: StaffCluePassRecord } | { ok: false; error: string }> {
  const info = resolvePuzzleClueInfoBySlug(params.puzzleSlug);
  if (!info) {
    return { ok: false, error: '找不到對應的題目資料。' };
  }
  const now = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );
  const ttlMs = Math.max(60_000, Math.floor(params.ttlMs ?? DEFAULT_PASS_TTL_MS));
  const maxClaims = Math.min(20, Math.max(1, Math.floor(params.maxClaims ?? DEFAULT_PASS_MAX_CLAIMS)));
  const code = generateSixDigitPassCode();

  const record: StaffCluePassRecord = {
    code,
    puzzleSlug: info.slug,
    puzzleCode: info.code,
    puzzleTitle: info.title,
    createdBy: params.createdBy.trim().slice(0, 32) || '關主',
    createdAtMs: now,
    expiresAtMs: now + ttlMs,
    maxClaims,
    claimedBy: {},
  };

  if (!isLiveSyncConfigured()) {
    const map = readLocalPasses();
    map[code] = record;
    writeLocalPasses(map);
    return { ok: true, record };
  }

  try {
    const auth = await getFirebaseAuthLazy();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控、關主或獄卒雲端帳號後再產生通關入庫碼。' };
    }
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, `${STAFF_CLUE_PASS_ROOT}/${code}`), {
      code: record.code,
      puzzleSlug: record.puzzleSlug,
      puzzleCode: record.puzzleCode,
      puzzleTitle: record.puzzleTitle,
      createdBy: record.createdBy,
      createdAtMs: record.createdAtMs,
      expiresAtMs: record.expiresAtMs,
      maxClaims: record.maxClaims,
    });
    return { ok: true, record };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

/**
 * Staff/GM/Jailer revokes an active pass code immediately.
 */
export async function revokeStaffCluePassInCloud(
  code: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!SIX_DIGIT_RE.test(code)) return { ok: false, error: '無效的入庫碼' };
  if (!isLiveSyncConfigured()) {
    const map = readLocalPasses();
    if (map[code]) {
      map[code] = { ...map[code], revoked: true };
      writeLocalPasses(map);
    }
    return { ok: true };
  }
  try {
    const auth = await getFirebaseAuthLazy();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入工作人員雲端帳號。' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, `${STAFF_CLUE_PASS_ROOT}/${code}`), { revoked: true });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

/**
 * Player claims a staff pass code:
 * 1. Validates pass exists, not revoked, not expired, and within maxClaims (or already claimed by this player).
 * 2. Registers `claimedBy/{cardSerial} = ownerUid`.
 * 3. Writes the puzzle's post-solve clue to `personalPlot/unlocks/{cardSerial}/clues/{puzzleSlug}` + local cache.
 * 4. Forces local puzzle session to `solved` + `claimedAtMs` (even if previously failed/expired).
 */
export async function claimStaffCluePassInCloud(params: {
  code: string;
  cardSerial: string;
  playerName: string;
  siteCopyPublicState?: SiteCopyPublicState;
  nowMs?: number;
}): Promise<ClaimStaffCluePassResult | ClaimStaffCluePassError> {
  const code = extractStaffPassCode(params.code);
  if (!code) {
    return { ok: false, error: '請輸入有效的 6 位通關入庫碼。' };
  }
  const serial = normalizeCardSerial(params.cardSerial);
  const cleanName = params.playerName.trim().slice(0, 32);
  if (!isValidCardSerialFormat(serial) || !cleanName) {
    return { ok: false, error: '請先綁定你的玩家數字編號與名字。' };
  }
  const now = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );

  if (!isLiveSyncConfigured()) {
    const map = readLocalPasses();
    const pass = map[code];
    if (!pass) {
      return { ok: false, error: '查無此 6 位通關入庫碼，請向關主確認。' };
    }
    if (pass.revoked) {
      return { ok: false, error: '此通關入庫碼已被關主作廢，請向關主索取新碼。' };
    }
    if (now > pass.expiresAtMs) {
      return { ok: false, error: '此通關入庫碼已超過 5 分鐘效期，請關主重新產生。' };
    }
    const alreadyClaimed = Boolean(pass.claimedBy[serial]);
    const claimedCount = Object.keys(pass.claimedBy).length;
    if (!alreadyClaimed && claimedCount >= pass.maxClaims) {
      return { ok: false, error: `此通關入庫碼已達 ${pass.maxClaims} 人領取上限。` };
    }
    if (!alreadyClaimed) {
      pass.claimedBy[serial] = `local_${serial}`;
      map[code] = pass;
      writeLocalPasses(map);
    }

    const info = resolvePuzzleClueInfoBySlug(pass.puzzleSlug, params.siteCopyPublicState);
    const missionId = pass.puzzleSlug.toLowerCase();
    const hasClue = Boolean(info?.clueBody?.trim());
    let alreadyHadClue = false;
    let newClue: PlayerUnlockedClue | null = null;
    if (hasClue && info) {
      const vaultKey = computeClueVaultKey(missionId, missionId.toUpperCase(), 'ALL');
      newClue = {
        missionId,
        missionTitle: `${info.code} ${info.title}`,
        clueTitle: info.clueTitle,
        clueBody: info.clueBody,
        clueTag: info.category || '任務線索',
        unlockedAtMs: now,
        unlockedRound: info.round ?? 1,
        vaultKey,
      };
      const existingLocal = readLocalCachedClues(serial);
      alreadyHadClue = existingLocal.some((c) => c.missionId === missionId);
      if (!alreadyHadClue) {
        saveLocalCachedClues(serial, [newClue, ...existingLocal]);
      }
    }
    forceMarkPuzzleSolvedAndClaimed(pass.puzzleSlug, info?.durationSec ?? 300, now);
    return {
      ok: true,
      puzzleSlug: pass.puzzleSlug,
      puzzleTitle: info?.title ?? pass.puzzleTitle,
      alreadyHadClue,
      clue: newClue,
    };
  }

  try {
    const authRes = await ensurePlayerAuthWithOwnerSync(serial);
    if (!authRes.ok) {
      return { ok: false, error: authRes.error };
    }
    if (params.playerName?.trim()) {
      const bindRes = await bindPlayerCardInCloud({
        cardSerial: serial,
        playerName: params.playerName.trim(),
      });
      if (!bindRes.ok) {
        return { ok: false, error: bindRes.error };
      }
    }
    const [db, { get, ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const passRef = ref(db, `${STAFF_CLUE_PASS_ROOT}/${code}`);
    const snap = await get(passRef);
    const pass = parseStaffCluePass(code, snap.val());
    if (!pass) {
      return { ok: false, error: '查無此 6 位通關入庫碼，請向關主確認。' };
    }
    if (pass.revoked) {
      return { ok: false, error: '此通關入庫碼已被關主作廢，請向關主索取新碼。' };
    }
    if (now > pass.expiresAtMs) {
      return { ok: false, error: '此通關入庫碼已超過 5 分鐘效期，請關主重新產生。' };
    }
    const alreadyClaimedSameUid = pass.claimedBy[serial] === authRes.uid;
    const alreadyClaimedBySerial = Boolean(pass.claimedBy[serial]);
    const claimedCount = Object.keys(pass.claimedBy).length;
    if (!alreadyClaimedBySerial && claimedCount >= pass.maxClaims) {
      return { ok: false, error: `此通關入庫碼已達 ${pass.maxClaims} 人領取上限。` };
    }

    if (!alreadyClaimedSameUid) {
      await set(ref(db, `${STAFF_CLUE_PASS_ROOT}/${code}/claimedBy/${serial}`), authRes.uid);
    }

    const info = resolvePuzzleClueInfoBySlug(pass.puzzleSlug, params.siteCopyPublicState);
    const missionId = pass.puzzleSlug.toLowerCase();
    const hasClue = Boolean(info?.clueBody?.trim());
    let alreadyHadClue = false;
    let newClue: PlayerUnlockedClue | null = null;

    if (hasClue && info) {
      const vaultKey = computeClueVaultKey(missionId, missionId.toUpperCase(), 'ALL');
      newClue = {
        missionId,
        missionTitle: `${info.code} ${info.title}`.slice(0, 80),
        clueTitle: info.clueTitle.slice(0, 80),
        clueBody: info.clueBody.slice(0, 2000),
        clueTag: (info.category || '任務線索').slice(0, 24),
        unlockedAtMs: now,
        unlockedRound: info.round ?? 1,
        vaultKey,
      };

      const clueRef = ref(db, `personalPlot/unlocks/${serial}/clues/${missionId}`);
      const existingClueSnap = await get(clueRef);
      alreadyHadClue = existingClueSnap.exists();
      if (!alreadyHadClue) {
        await set(clueRef, {
          ...newClue,
          passCode: code,
        });
      }

      const existingLocal = readLocalCachedClues(serial);
      if (!existingLocal.some((c) => c.missionId === missionId)) {
        saveLocalCachedClues(serial, [newClue, ...existingLocal]);
      }
    }
    forceMarkPuzzleSolvedAndClaimed(pass.puzzleSlug, info?.durationSec ?? 300, now);

    return {
      ok: true,
      puzzleSlug: pass.puzzleSlug,
      puzzleTitle: info?.title ?? pass.puzzleTitle,
      alreadyHadClue,
      clue: newClue,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (rawMsg.includes('PERMISSION_DENIED')) {
      return {
        ok: false,
        error: '無法領取通關入庫碼：請確認你目前未在坐監中、身分編號正確，且總控已發布最新 Firebase 安全規則。',
      };
    }
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

/**
 * Live listener for staff modal to watch how many teammates have claimed an active pass code.
 */
export function subscribeStaffCluePass(
  code: string | null,
  onUpdate: (rec: StaffCluePassRecord | null) => void,
): () => void {
  if (!code || !SIX_DIGIT_RE.test(code)) {
    return () => {};
  }

  if (!isLiveSyncConfigured()) {
    const emit = () => {
      onUpdate(readLocalPasses()[code] ?? null);
    };
    emit();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_PASSES_EVENT, emit);
    window.addEventListener('storage', emit);
    return () => {
      window.removeEventListener(LOCAL_PASSES_EVENT, emit);
      window.removeEventListener('storage', emit);
    };
  }

  let disposed = false;
  const unsub = subscribeAuthedRtdbValue({
    path: `${STAFF_CLUE_PASS_ROOT}/${code}`,
    ensureAuth: async () => {
      const auth = await getFirebaseAuthLazy();
      if (typeof auth.authStateReady === 'function') {
        await auth.authStateReady();
      }
      if (!auth.currentUser || auth.currentUser.isAnonymous) {
        return { ok: false, error: '請先登入工作人員雲端帳號。' };
      }
      return { ok: true, uid: auth.currentUser.uid };
    },
    onSnapshot: (snap) => {
      if (disposed) return;
      onUpdate(parseStaffCluePass(code, snap.val()));
    },
  });

  return () => {
    disposed = true;
    unsub();
  };
}

/**
 * Clears all dynamic staff clue pass codes (GM full-game reset before launch).
 */
export async function clearAllStaffCluePassesInCloud(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    writeLocalPasses({});
    return { ok: true };
  }
  try {
    const auth = await getFirebaseAuthLazy();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空通關入庫碼。' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await remove(ref(db, STAFF_CLUE_PASS_ROOT));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
