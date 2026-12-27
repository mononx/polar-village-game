import { isLiveSyncConfigured } from './firebaseConfig';
import {
  formatLiveSyncErrorZh,
  getFirebaseAuthLazy,
  getFirebaseDatabaseLazy,
  subscribeAuthedRtdbValue,
} from './liveSync';
import { ensurePlayerCloudAuth, isValidCardSerialFormat, normalizeCardSerial } from './playerIdentity';
import { ZA_WARUDO_EXTEND_MS } from './itemSystem';

export const PUZZLE_EXTENSIONS_ROOT = 'puzzleExtensions';
const LOCAL_EXTENSIONS_KEY = 'polar_puzzle_extensions_local_v1';
const LOCAL_EXTENSIONS_EVENT = 'polar-puzzle-extensions-updated';

export interface PuzzleExtensionRecord {
  cardSerial: string;
  puzzleSlug: string;
  extraDurationMs: number;
  grantedAtMs: number;
  grantedBy: string;
  itemPin?: string;
  effectEventId?: string;
}

function sanitizeSlug(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function readLocalExtensions(): Record<string, Record<string, PuzzleExtensionRecord>> {
  try {
    const raw = localStorage.getItem(LOCAL_EXTENSIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalExtensions(data: Record<string, Record<string, PuzzleExtensionRecord>>): void {
  try {
    localStorage.setItem(LOCAL_EXTENSIONS_KEY, JSON.stringify(data));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(LOCAL_EXTENSIONS_EVENT));
    }
  } catch {
    // ignore
  }
}

export function parsePuzzleExtension(
  cardSerial: string,
  puzzleSlug: string,
  raw: unknown,
): PuzzleExtensionRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const extraRaw = typeof obj.extraDurationMs === 'number' ? obj.extraDurationMs : Number(obj.extraDurationMs);
  if (!Number.isFinite(extraRaw) || extraRaw <= 0) return null;
  const grantedAtMs =
    typeof obj.grantedAtMs === 'number' && Number.isFinite(obj.grantedAtMs)
      ? Math.floor(obj.grantedAtMs)
      : 0;
  const grantedBy =
    typeof obj.grantedBy === 'string' && obj.grantedBy.trim()
      ? obj.grantedBy.trim().slice(0, 32)
      : '關主';
  const itemPin =
    typeof obj.itemPin === 'string' && obj.itemPin.trim()
      ? obj.itemPin.trim().slice(0, 32)
      : undefined;
  return {
    cardSerial,
    puzzleSlug,
    extraDurationMs: Math.min(ZA_WARUDO_EXTEND_MS, Math.floor(extraRaw)),
    grantedAtMs,
    grantedBy,
    ...(itemPin ? { itemPin } : {}),
  };
}

/**
 * Grants a one-time +3 minute Za Warudo extension for a specific player's puzzle from staff/GM console.
 */
export async function grantPuzzleExtensionInCloud(params: {
  cardSerial: string;
  puzzleSlug: string;
  grantedBy: string;
  itemPin?: string;
  nowMs?: number;
}): Promise<{ ok: true; record: PuzzleExtensionRecord } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(params.cardSerial);
  const slug = sanitizeSlug(params.puzzleSlug);
  if (!isValidCardSerialFormat(serial)) {
    return { ok: false, error: '請輸入有效玩家數字編號。' };
  }
  if (!slug) {
    return { ok: false, error: '請選擇要加時的題目。' };
  }

  const ts = Math.max(1, Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()));
  const record: PuzzleExtensionRecord = {
    cardSerial: serial,
    puzzleSlug: slug,
    extraDurationMs: ZA_WARUDO_EXTEND_MS,
    grantedAtMs: ts,
    grantedBy: params.grantedBy.trim().slice(0, 32) || '關主',
    ...(params.itemPin?.trim() ? { itemPin: params.itemPin.trim().slice(0, 32) } : {}),
  };

  if (!isLiveSyncConfigured()) {
    const store = readLocalExtensions();
    if (store[serial]?.[slug]) {
      return { ok: false, error: `編號 ${serial} 在此題目已發動過「砸瓦魯多」（每題限用 1 次）。` };
    }
    store[serial] = { ...(store[serial] ?? {}), [slug]: record };
    writeLocalExtensions(store);
    return { ok: true, record };
  }

  try {
    const auth = await getFirebaseAuthLazy();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控、關主或獄卒雲端帳號後再操作遠端加時。' };
    }
    const [db, { get, ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const targetRef = ref(db, `${PUZZLE_EXTENSIONS_ROOT}/${serial}/${slug}`);
    const existing = await get(targetRef);
    if (existing.exists()) {
      return { ok: false, error: `編號 ${serial} 在此題目已發動過「砸瓦魯多」（每題限用 1 次）。` };
    }
    await set(targetRef, record);
    return { ok: true, record };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

/**
 * Player-side real-time listener for a remote +3 minute Za Warudo extension granted by staff/GM.
 */
export function subscribePuzzleExtension(
  cardSerial: string | null | undefined,
  puzzleSlug: string,
  onExtension: (rec: PuzzleExtensionRecord) => void,
): () => void {
  const serial = cardSerial ? normalizeCardSerial(cardSerial) : '';
  const slug = sanitizeSlug(puzzleSlug);
  if (!isValidCardSerialFormat(serial) || !slug) {
    return () => {};
  }

  if (!isLiveSyncConfigured()) {
    const emit = () => {
      const rec = readLocalExtensions()[serial]?.[slug];
      if (rec) onExtension(rec);
    };
    emit();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(LOCAL_EXTENSIONS_EVENT, emit);
    window.addEventListener('storage', emit);
    return () => {
      window.removeEventListener(LOCAL_EXTENSIONS_EVENT, emit);
      window.removeEventListener('storage', emit);
    };
  }

  let disposed = false;
  const unsub = subscribeAuthedRtdbValue({
    path: `${PUZZLE_EXTENSIONS_ROOT}/${serial}/${slug}`,
    ensureAuth: ensurePlayerCloudAuth,
    onSnapshot: (snap) => {
      if (disposed) return;
      const parsed = parsePuzzleExtension(serial, slug, snap.val());
      if (parsed) onExtension(parsed);
    },
  });

  return () => {
    disposed = true;
    unsub();
  };
}

/**
 * Clears all Za Warudo remote puzzle extension records (GM full-game reset before launch).
 */
export async function clearAllPuzzleExtensionsInCloud(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLiveSyncConfigured()) {
    writeLocalExtensions({});
    return { ok: true };
  }
  try {
    const auth = await getFirebaseAuthLazy();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空砸瓦魯多加時紀錄。' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await remove(ref(db, PUZZLE_EXTENSIONS_ROOT));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

// ---------------------------------------------------------------------------
// Active Puzzle Tracker & Auto-Trigger Za Warudo (post-event automation)
// ---------------------------------------------------------------------------

export const ACTIVE_PUZZLE_HINT_KEY = 'polar_active_puzzle_v1';

export interface ActivePuzzleHint {
  slug: string;
  code: string;
  title: string;
  startedAtMs: number;
}

export function saveActivePuzzleHint(hint: ActivePuzzleHint): void {
  try {
    localStorage.setItem(ACTIVE_PUZZLE_HINT_KEY, JSON.stringify(hint));
  } catch {
    // ignore
  }
}

export function readActivePuzzleHint(): ActivePuzzleHint | null {
  try {
    const raw = localStorage.getItem(ACTIVE_PUZZLE_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActivePuzzleHint>;
    if (
      typeof parsed?.slug === 'string' &&
      parsed.slug.trim() &&
      typeof parsed.startedAtMs === 'number' &&
      Number.isFinite(parsed.startedAtMs)
    ) {
      return {
        slug: sanitizeSlug(parsed.slug),
        code: typeof parsed.code === 'string' ? parsed.code.trim() : '',
        title: typeof parsed.title === 'string' ? parsed.title.trim() : '',
        startedAtMs: Math.floor(parsed.startedAtMs),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearActivePuzzleHint(onlyIfSlug?: string): void {
  try {
    if (onlyIfSlug) {
      const current = readActivePuzzleHint();
      if (current && current.slug !== sanitizeSlug(onlyIfSlug)) return;
    }
    localStorage.removeItem(ACTIVE_PUZZLE_HINT_KEY);
  } catch {
    // ignore
  }
}

/**
 * Automatically applies a +3 minute Za Warudo extension when a player activates
 * N-30 while solving a timed puzzle (backed by RTDB effectEventId proof).
 */
export async function autoApplyZaWarudoExtensionInCloud(params: {
  cardSerial: string;
  puzzleSlug: string;
  effectEventId: string;
  nowMs?: number;
}): Promise<{ ok: true; record: PuzzleExtensionRecord } | { ok: false; error: string }> {
  const serial = normalizeCardSerial(params.cardSerial);
  const slug = sanitizeSlug(params.puzzleSlug);
  const eventId = params.effectEventId.trim().slice(0, 64);
  if (!isValidCardSerialFormat(serial) || !slug || !eventId) {
    return { ok: false, error: '無法自動套用加時，請出示道具由關主手動補發。' };
  }

  const ts = Math.max(1, Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()));
  const record: PuzzleExtensionRecord = {
    cardSerial: serial,
    puzzleSlug: slug,
    extraDurationMs: ZA_WARUDO_EXTEND_MS,
    grantedAtMs: ts,
    grantedBy: '自動核銷 N-30',
    effectEventId: eventId,
  };

  if (!isLiveSyncConfigured()) {
    const store = readLocalExtensions();
    if (store[serial]?.[slug]) {
      return { ok: false, error: '此題目已發動過「砸瓦魯多」（每題限用 1 次）。' };
    }
    store[serial] = { ...(store[serial] ?? {}), [slug]: record };
    writeLocalExtensions(store);
    return { ok: true, record };
  }

  try {
    await ensurePlayerCloudAuth();
    const [db, { get, ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    const targetRef = ref(db, `${PUZZLE_EXTENSIONS_ROOT}/${serial}/${slug}`);
    const existing = await get(targetRef);
    if (existing.exists()) {
      return { ok: false, error: '此題目已發動過「砸瓦魯多」（每題限用 1 次）。' };
    }
    await set(targetRef, record);
    return { ok: true, record };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

