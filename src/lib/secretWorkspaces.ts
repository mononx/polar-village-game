import { getFirebaseConfig, isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureCommandAuthReady,
  ensureStaffAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseAuthLazy,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError,
  isStaffSignOutInProgress,
  subscribeStaffRtdbNodes,
} from './liveSync';
import { ensurePlayerCloudAuth } from './playerIdentity';
import { isGmSessionUnlocked } from './roleSession';

export const SECRET_WORKSPACES_ROOT = 'secretWorkspaces';
export const SECRET_WORKSPACES_GM_ROOT = 'secretWorkspacesGm';
export const INITIAL_WORKSPACE_FILE_ID = 'id_001';
export const LOCAL_WORKSPACES_FALLBACK_KEY = 'polar_secret_workspaces_local_v1';
export const LOCAL_WORKSPACES_EVENT = 'polar-local-workspaces-change';
export const WORKSPACE_NOT_FOUND_MSG = '◈ 訊號中斷：查無此檔案紀錄';

const WORKSPACE_FILE_ID_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/;

export interface SecretWorkspaceFile {
  fileId: string;
  title: string;
  content: string;
  hint?: string;
  updatedAtMs: number;
  updatedBy?: string;
}

export const DEFAULT_WORKSPACE_ID_001: SecretWorkspaceFile = {
  fileId: INITIAL_WORKSPACE_FILE_ID,
  title: '村莊隱藏軼聞・檔案 001',
  content:
    '【檔案紀錄已建立・佔位測試文本】\n\n這是一段來自異空間終端的測試紀錄。極地深雪之下，似乎仍封存著不為人知的舊日手記。\n\n總控（GM）可直接於「GM 控場台 → 異空間檔案」修改本份檔案的標題、多行內文與額外提示，無需手動編輯資料庫 JSON。',
  hint: '總控可於後台自由修改或清除此提示文字。',
  updatedAtMs: 1,
};

function toHalfWidthAscii(raw: string): string {
  return raw.replace(/\u3000/g, ' ').replace(/[\uFF01-\uFF5E]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
  );
}

export function normalizeWorkspaceFileId(raw: string): string {
  return toHalfWidthAscii(raw).trim().toLowerCase().slice(0, 32);
}

export function isValidWorkspaceFileId(raw: string): boolean {
  const clean = normalizeWorkspaceFileId(raw);
  return WORKSPACE_FILE_ID_RE.test(clean);
}

function isCommandGmEmail(
  user: { isAnonymous?: boolean; email?: string | null } | null | undefined,
): boolean {
  if (!user || user.isAnonymous || !user.email) return false;
  return (
    user.email.trim().toLowerCase() ===
    getFirebaseConfig().defaultStaffEmail.trim().toLowerCase()
  );
}

export function parseWorkspaceFileRecord(
  fileId: string,
  raw: unknown,
): SecretWorkspaceFile | null {
  const normId = normalizeWorkspaceFileId(fileId);
  if (!WORKSPACE_FILE_ID_RE.test(normId) || !raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 120) : '';
  const content =
    typeof obj.content === 'string'
      ? obj.content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').slice(0, 8000)
      : '';
  if (!title || !content.trim()) return null;

  const hint =
    typeof obj.hint === 'string' && obj.hint.trim()
      ? obj.hint.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().slice(0, 1000)
      : undefined;
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : 0;
  const updatedBy =
    typeof obj.updatedBy === 'string' && obj.updatedBy.trim()
      ? obj.updatedBy.trim().slice(0, 32)
      : undefined;

  return {
    fileId: normId,
    title,
    content,
    ...(hint ? { hint } : {}),
    updatedAtMs,
    ...(updatedBy ? { updatedBy } : {}),
  };
}

export function readLocalWorkspacesMap(): Record<string, SecretWorkspaceFile> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOCAL_WORKSPACES_FALLBACK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, SecretWorkspaceFile> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const rec = parseWorkspaceFileRecord(k, v);
      if (rec) out[rec.fileId] = rec;
    }
    return out;
  } catch {
    return {};
  }
}

export function writeLocalWorkspacesMap(map: Record<string, SecretWorkspaceFile>): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_WORKSPACES_FALLBACK_KEY, JSON.stringify(map));
    } catch {
      // ignore storage quota errors
    }
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(LOCAL_WORKSPACES_EVENT));
    } catch {
      // ignore
    }
  }
}

function toCloudPayload(file: SecretWorkspaceFile): Record<string, unknown> {
  return {
    title: file.title,
    content: file.content,
    ...(file.hint ? { hint: file.hint } : {}),
    updatedAtMs: file.updatedAtMs,
    ...(file.updatedBy ? { updatedBy: file.updatedBy } : {}),
  };
}

/**
 * Idempotently creates initial file `id_001` only when absent (never overwrites existing content).
 * In cloud mode, silently no-ops unless signed in as the command GM account.
 */
export async function ensureInitialWorkspaceFileInCloud(
  nowMs = Date.now(),
): Promise<{ ok: true; created: boolean } | { ok: false; error: string }> {
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));

  if (!isLiveSyncConfigured()) {
    const map = readLocalWorkspacesMap();
    if (map[INITIAL_WORKSPACE_FILE_ID]) {
      return { ok: true, created: false };
    }
    map[INITIAL_WORKSPACE_FILE_ID] = {
      ...DEFAULT_WORKSPACE_ID_001,
      updatedAtMs: ts,
    };
    writeLocalWorkspacesMap(map);
    return { ok: true, created: true };
  }

  try {
    if (isStaffSignOutInProgress() || !isGmSessionUnlocked()) {
      return { ok: true, created: false };
    }
    const auth = await getFirebaseAuthLazy();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (isStaffSignOutInProgress() || !isCommandGmEmail(auth.currentUser)) {
      return { ok: true, created: false };
    }

    const [db, { get, ref, runTransaction, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);

    const fileRef = ref(db, `${SECRET_WORKSPACES_ROOT}/${INITIAL_WORKSPACE_FILE_ID}`);
    const gmMirrorRef = ref(db, `${SECRET_WORKSPACES_GM_ROOT}/${INITIAL_WORKSPACE_FILE_ID}`);

    const existingSnap = await get(fileRef);
    if (existingSnap.exists()) {
      const existingParsed = parseWorkspaceFileRecord(INITIAL_WORKSPACE_FILE_ID, existingSnap.val());
      if (existingParsed) {
        const gmSnap = await get(gmMirrorRef).catch(() => null);
        if (gmSnap && !gmSnap.exists()) {
          await set(gmMirrorRef, toCloudPayload(existingParsed)).catch(() => {});
        }
      }
      return { ok: true, created: false };
    }

    const initialPayload = toCloudPayload({
      ...DEFAULT_WORKSPACE_ID_001,
      updatedAtMs: ts,
    });
    const tx = await runTransaction(fileRef, (curr) => {
      if (curr !== null && curr !== undefined) return undefined;
      return initialPayload;
    });

    if (tx.committed) {
      await set(gmMirrorRef, initialPayload).catch(() => {});
      return { ok: true, created: true };
    }
    return { ok: true, created: false };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

/**
 * Player-facing exact-key lookup against `secretWorkspaces/$fileId`.
 * NEVER reads or lists the parent `secretWorkspaces` node.
 */
export async function fetchSecretWorkspaceFileInCloud(
  rawFileId: string,
): Promise<
  | { ok: true; file: SecretWorkspaceFile }
  | { ok: false; reason: 'invalid_id' | 'not_found' | 'permission_denied' | 'network'; error: string }
> {
  const fileId = normalizeWorkspaceFileId(rawFileId);
  if (!isValidWorkspaceFileId(fileId)) {
    return { ok: false, reason: 'invalid_id', error: WORKSPACE_NOT_FOUND_MSG };
  }

  if (!isLiveSyncConfigured()) {
    const map = readLocalWorkspacesMap();
    if (!map[INITIAL_WORKSPACE_FILE_ID]) {
      await ensureInitialWorkspaceFileInCloud();
    }
    const localFile = readLocalWorkspacesMap()[fileId];
    if (!localFile) {
      return { ok: false, reason: 'not_found', error: WORKSPACE_NOT_FOUND_MSG };
    }
    return { ok: true, file: localFile };
  }

  const authRes = await ensurePlayerCloudAuth();
  if (!authRes.ok) {
    return { ok: false, reason: 'network', error: authRes.error };
  }

  try {
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const snap = await get(ref(db, `${SECRET_WORKSPACES_ROOT}/${fileId}`));
    if (!snap.exists()) {
      return { ok: false, reason: 'not_found', error: WORKSPACE_NOT_FOUND_MSG };
    }
    const parsed = parseWorkspaceFileRecord(fileId, snap.val());
    if (!parsed) {
      return { ok: false, reason: 'not_found', error: WORKSPACE_NOT_FOUND_MSG };
    }
    return { ok: true, file: parsed };
  } catch (err) {
    if (isFirebasePermissionDeniedError(err)) {
      return {
        ok: false,
        reason: 'permission_denied',
        error: 'Firebase 尚未發布最新異空間安全規則（FIREBASE_SETUP.md），請聯絡總控發布規則。',
      };
    }
    return { ok: false, reason: 'network', error: formatLiveSyncErrorZh(err) };
  }
}

export function subscribeGmSecretWorkspaces(callbacks: {
  onFiles: (files: SecretWorkspaceFile[]) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => {
      const map = readLocalWorkspacesMap();
      const sorted = Object.values(map).sort((a, b) => a.fileId.localeCompare(b.fileId));
      callbacks.onFiles(sorted);
    };
    void ensureInitialWorkspaceFileInCloud().then(emitLocal);
    if (typeof window !== 'undefined') {
      window.addEventListener(LOCAL_WORKSPACES_EVENT, emitLocal);
      window.addEventListener('storage', emitLocal);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(LOCAL_WORKSPACES_EVENT, emitLocal);
        window.removeEventListener('storage', emitLocal);
      }
    };
  }

  return subscribeStaffRtdbNodes(
    [
      {
        path: SECRET_WORKSPACES_GM_ROOT,
        onSnapshot: (snap) => {
          const raw = snap.val();
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            callbacks.onFiles([]);
            return;
          }
          const list: SecretWorkspaceFile[] = [];
          for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
            const parsed = parseWorkspaceFileRecord(k, v);
            if (parsed) list.push(parsed);
          }
          list.sort((a, b) => a.fileId.localeCompare(b.fileId));
          callbacks.onFiles(list);
        },
      },
    ],
    callbacks.onError,
  );
}

export async function loadSingleWorkspaceFileForGmInCloud(
  rawFileId: string,
): Promise<{ ok: true; file: SecretWorkspaceFile } | { ok: false; error: string }> {
  const fileId = normalizeWorkspaceFileId(rawFileId);
  if (!isValidWorkspaceFileId(fileId)) {
    return { ok: false, error: '代碼格式無效（僅限 2–32 位小寫英數字、底線與橫線）' };
  }
  if (!isLiveSyncConfigured()) {
    const map = readLocalWorkspacesMap();
    const found = map[fileId];
    if (!found) return { ok: false, error: WORKSPACE_NOT_FOUND_MSG };
    return { ok: true, file: found };
  }
  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再載入檔案。' };
    }
    const [db, { get, ref }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const snap = await get(ref(db, `${SECRET_WORKSPACES_ROOT}/${fileId}`));
    if (!snap.exists()) {
      return { ok: false, error: WORKSPACE_NOT_FOUND_MSG };
    }
    const parsed = parseWorkspaceFileRecord(fileId, snap.val());
    if (!parsed) {
      return { ok: false, error: '此檔案欄位格式不完整，請確認包含 title 與 content。' };
    }
    return { ok: true, file: parsed };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function saveGmSecretWorkspaceFileInCloud(input: {
  fileId: string;
  title: string;
  content: string;
  hint?: string;
  updatedAtMs?: number;
  updatedBy?: string;
}): Promise<{ ok: true; file: SecretWorkspaceFile } | { ok: false; error: string }> {
  const fileId = normalizeWorkspaceFileId(input.fileId);
  if (!isValidWorkspaceFileId(fileId)) {
    return {
      ok: false,
      error: '檔案代碼格式無效（請使用 2–32 位小寫英數字、底線 _ 或橫線 -，例如 id_002）',
    };
  }
  const title = input.title.trim().slice(0, 120);
  if (!title) {
    return { ok: false, error: '請填寫檔案標題（title）。' };
  }
  const content = input.content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').slice(0, 8000);
  if (!content.trim()) {
    return { ok: false, error: '請填寫隱藏文本內容（content）。' };
  }
  const hint = input.hint
    ? input.hint.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().slice(0, 1000)
    : '';
  const updatedAtMs = Math.max(
    1,
    Math.floor(Number.isFinite(input.updatedAtMs) ? (input.updatedAtMs as number) : Date.now()),
  );
  const updatedBy = input.updatedBy?.trim().slice(0, 32) || undefined;

  const fileRecord: SecretWorkspaceFile = {
    fileId,
    title,
    content,
    ...(hint ? { hint } : {}),
    updatedAtMs,
    ...(updatedBy ? { updatedBy } : {}),
  };

  if (!isLiveSyncConfigured()) {
    const map = readLocalWorkspacesMap();
    map[fileId] = fileRecord;
    writeLocalWorkspacesMap(map);
    return { ok: true, file: fileRecord };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號（gm@polar-village.hk）後再儲存檔案。' };
    }
    const auth = await getFirebaseAuthLazy();
    if (!isCommandGmEmail(auth.currentUser)) {
      return { ok: false, error: '僅限總控帳號（gm@polar-village.hk）新增或修改異空間機密檔案。' };
    }

    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const payload = toCloudPayload(fileRecord);
    await set(ref(db, `${SECRET_WORKSPACES_ROOT}/${fileId}`), payload);
    await set(ref(db, `${SECRET_WORKSPACES_GM_ROOT}/${fileId}`), payload);
    return { ok: true, file: fileRecord };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function deleteGmSecretWorkspaceFileInCloud(
  rawFileId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const fileId = normalizeWorkspaceFileId(rawFileId);
  if (!isValidWorkspaceFileId(fileId)) {
    return { ok: false, error: '無效檔案代碼。' };
  }

  if (!isLiveSyncConfigured()) {
    const map = readLocalWorkspacesMap();
    delete map[fileId];
    writeLocalWorkspacesMap(map);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureCommandAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再刪除檔案。' };
    }
    const auth = await getFirebaseAuthLazy();
    if (!isCommandGmEmail(auth.currentUser)) {
      return { ok: false, error: '僅限總控帳號（gm@polar-village.hk）刪除異空間機密檔案。' };
    }

    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, `${SECRET_WORKSPACES_ROOT}/${fileId}`), null);
    await set(ref(db, `${SECRET_WORKSPACES_GM_ROOT}/${fileId}`), null);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
