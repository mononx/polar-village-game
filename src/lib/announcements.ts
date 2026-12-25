import { isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureStaffAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseDatabaseLazy,
  isFirebasePermissionDeniedError,
  isRecentStaffSignOut,
} from './liveSync';

export const ANNOUNCEMENTS_ROOT = 'announcements';
export const ANNOUNCEMENTS_LAST_READ_KEY = 'polar_announcements_last_read_ms_v1';
export const LOCAL_ANNOUNCEMENTS_FALLBACK_KEY = 'polar_announcements_local_v1';
export const LOCAL_ANNOUNCEMENTS_EVENT = 'polar-local-announcements-change';

export type AnnouncementCategory = 'broadcast' | 'omen' | 'urgent' | 'info';

export interface AnnouncementCategoryMeta {
  id: AnnouncementCategory;
  label: string;
  shortLabel: string;
  emoji: string;
  cardClass: string;
  badgeClass: string;
  titleClass: string;
  buttonActiveClass: string;
}

export const ANNOUNCEMENT_CATEGORY_ORDER: readonly AnnouncementCategory[] = [
  'urgent',
  'broadcast',
  'info',
  'omen',
];

export const ANNOUNCEMENT_CATEGORY_META: Record<AnnouncementCategory, AnnouncementCategoryMeta> = {
  urgent: {
    id: 'urgent',
    label: '緊急警報',
    shortLabel: '緊急警報',
    emoji: '🚨',
    cardClass: 'bg-gradient-to-br from-[#3d0e1a]/95 to-[#220710]/95 border-rose-400/75',
    badgeClass: 'bg-crimson-800/90 border-rose-300/75 text-rose-100',
    titleClass: 'text-rose-100',
    buttonActiveClass: 'bg-crimson-700 border-rose-300 text-white shadow-sm',
  },
  broadcast: {
    id: 'broadcast',
    label: '回合／系統通知',
    shortLabel: '回合系統',
    emoji: '📢',
    cardClass: 'bg-gradient-to-br from-[#2d230d]/95 to-[#17160a]/95 border-gold-400/70',
    badgeClass: 'bg-gold-500/25 border-gold-300/70 text-gold-200',
    titleClass: 'text-gold-200',
    buttonActiveClass: 'bg-gold-400 border-gold-200 text-pine-950 shadow-sm',
  },
  info: {
    id: 'info',
    label: '一般情報／提示',
    shortLabel: '一般情報',
    emoji: '💡',
    cardClass: 'bg-gradient-to-br from-[#0b2f2a]/95 to-[#071d1b]/95 border-teal-400/70',
    badgeClass: 'bg-teal-900/85 border-teal-300/70 text-teal-100',
    titleClass: 'text-teal-100',
    buttonActiveClass: 'bg-teal-400 border-teal-200 text-pine-950 shadow-sm',
  },
  omen: {
    id: 'omen',
    label: '事件通知',
    shortLabel: '事件通知',
    emoji: '🌠',
    cardClass: 'bg-gradient-to-br from-[#25153a]/95 to-[#140b24]/95 border-purple-400/70',
    badgeClass: 'bg-purple-900/80 border-purple-300/70 text-purple-100',
    titleClass: 'text-purple-100',
    buttonActiveClass: 'bg-purple-500 border-purple-200 text-white shadow-sm',
  },
};

export function getAnnouncementCategoryMeta(cat: AnnouncementCategory): AnnouncementCategoryMeta {
  return ANNOUNCEMENT_CATEGORY_META[cat] ?? ANNOUNCEMENT_CATEGORY_META.broadcast;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  category: AnnouncementCategory;
  pinned: boolean;
  authorTag: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export function sanitizeAnnouncementCategory(raw: unknown): AnnouncementCategory {
  if (raw === 'broadcast' || raw === 'omen' || raw === 'urgent' || raw === 'info') {
    return raw;
  }
  return 'broadcast';
}

export function generateAnnouncementId(nowMs = Date.now()): string {
  const ts = Math.max(0, Math.floor(nowMs)).toString(36);
  const rand = Math.floor(Math.random() * 0xffff)
    .toString(36)
    .padStart(4, '0')
    .slice(0, 4);
  return `ann_${ts}_${rand}`;
}

export function parseSingleAnnouncement(fallbackId: string, raw: unknown): AnnouncementItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 80) : '';
  const body = typeof obj.body === 'string' ? obj.body.trim().slice(0, 2000) : '';
  if (!title || !body) return null;

  const rawId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : fallbackId;
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  if (!id) return null;

  const createdAtMs =
    typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
      ? Math.max(0, Math.floor(obj.createdAtMs))
      : 0;
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(createdAtMs, Math.floor(obj.updatedAtMs))
      : createdAtMs;

  const authorTag =
    typeof obj.authorTag === 'string' && obj.authorTag.trim()
      ? obj.authorTag.trim().slice(0, 32)
      : '總控 GM';

  return {
    id,
    title,
    body,
    category: sanitizeAnnouncementCategory(obj.category),
    pinned: Boolean(obj.pinned),
    authorTag,
    createdAtMs,
    updatedAtMs,
  };
}

export function parseAnnouncementsList(raw: unknown): AnnouncementItem[] {
  if (!raw || typeof raw !== 'object') return [];
  const list: AnnouncementItem[] = [];
  if (Array.isArray(raw)) {
    raw.forEach((item, idx) => {
      const parsed = parseSingleAnnouncement(`arr_${idx}`, item);
      if (parsed) list.push(parsed);
    });
  } else {
    for (const [k, item] of Object.entries(raw as Record<string, unknown>)) {
      const parsed = parseSingleAnnouncement(k, item);
      if (parsed) list.push(parsed);
    }
  }
  list.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (b.createdAtMs !== a.createdAtMs) return b.createdAtMs - a.createdAtMs;
    return b.id.localeCompare(a.id);
  });
  return list;
}

export function getAnnouncementsLastReadMs(): number {
  try {
    const raw = localStorage.getItem(ANNOUNCEMENTS_LAST_READ_KEY);
    if (!raw) return 0;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export function markAnnouncementsRead(tsMs: number): void {
  if (!Number.isFinite(tsMs) || tsMs <= 0) return;
  try {
    const prev = getAnnouncementsLastReadMs();
    const next = Math.max(prev, Math.floor(tsMs));
    localStorage.setItem(ANNOUNCEMENTS_LAST_READ_KEY, String(next));
  } catch {
    // ignore
  }
}

export function countUnreadAnnouncements(list: AnnouncementItem[], lastReadMs: number): number {
  if (!list.length) return 0;
  return list.reduce((acc, item) => (item.createdAtMs > lastReadMs ? acc + 1 : acc), 0);
}

function readLocalFallbackAnnouncements(): AnnouncementItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_ANNOUNCEMENTS_FALLBACK_KEY);
    if (!raw) return [];
    return parseAnnouncementsList(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeLocalFallbackAnnouncements(list: AnnouncementItem[]): void {
  try {
    const map: Record<string, AnnouncementItem> = {};
    for (const item of list) {
      map[item.id] = item;
    }
    localStorage.setItem(LOCAL_ANNOUNCEMENTS_FALLBACK_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(LOCAL_ANNOUNCEMENTS_EVENT));
    } catch {
      // ignore
    }
  }
}

export function subscribeAnnouncements(callbacks: {
  onList: (items: AnnouncementItem[]) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    callbacks.onList(readLocalFallbackAnnouncements());
    if (typeof window === 'undefined') return () => {};
    const onLocal = () => callbacks.onList(readLocalFallbackAnnouncements());
    window.addEventListener(LOCAL_ANNOUNCEMENTS_EVENT, onLocal);
    window.addEventListener('storage', onLocal);
    return () => {
      window.removeEventListener(LOCAL_ANNOUNCEMENTS_EVENT, onLocal);
      window.removeEventListener('storage', onLocal);
    };
  }

  let disposed = false;
  let unsub: (() => void) | null = null;

  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;
      unsub = onValue(
        ref(db, ANNOUNCEMENTS_ROOT),
        (snap) => {
          if (disposed) return;
          callbacks.onList(parseAnnouncementsList(snap.val()));
        },
        (err) => {
          if (disposed) return;
          if (isFirebasePermissionDeniedError(err) && isRecentStaffSignOut()) return;
          callbacks.onError?.(formatLiveSyncErrorZh(err));
        },
      );
    })
    .catch((err) => {
      if (!disposed) {
        if (isFirebasePermissionDeniedError(err) && isRecentStaffSignOut()) return;
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      }
    });

  return () => {
    disposed = true;
    try {
      unsub?.();
    } catch {
      // ignore
    }
  };
}

export async function publishAnnouncementInCloud(params: {
  title: string;
  body: string;
  category: AnnouncementCategory;
  pinned?: boolean;
  authorTag?: string;
  nowMs?: number;
}): Promise<{ ok: true; item: AnnouncementItem } | { ok: false; error: string }> {
  const title = params.title.trim().slice(0, 80);
  const body = params.body.trim().slice(0, 2000);
  if (!title || !body) {
    return { ok: false, error: '請填寫公告標題與內容' };
  }
  const nowMs = Math.max(
    1,
    Math.floor(Number.isFinite(params.nowMs) ? (params.nowMs as number) : Date.now()),
  );
  const item: AnnouncementItem = {
    id: generateAnnouncementId(nowMs),
    title,
    body,
    category: sanitizeAnnouncementCategory(params.category),
    pinned: Boolean(params.pinned),
    authorTag: (params.authorTag || '總控 GM').trim().slice(0, 32) || '總控 GM',
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };

  if (!isLiveSyncConfigured()) {
    const existing = readLocalFallbackAnnouncements();
    writeLocalFallbackAnnouncements([item, ...existing]);
    return { ok: true, item };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再發佈公告' };
    }
    const [db, { ref, set }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await set(ref(db, `${ANNOUNCEMENTS_ROOT}/${item.id}`), item);
    return { ok: true, item };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function togglePinAnnouncementInCloud(
  id: string,
  pinned: boolean,
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanId = id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  if (!cleanId) return { ok: false, error: '公告識別碼無效' };
  const ts = Math.max(1, Math.floor(nowMs));

  if (!isLiveSyncConfigured()) {
    const list = readLocalFallbackAnnouncements().map((item) =>
      item.id === cleanId ? { ...item, pinned, updatedAtMs: ts } : item,
    );
    writeLocalFallbackAnnouncements(list);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再設定置頂' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, `${ANNOUNCEMENTS_ROOT}/${cleanId}`), {
      pinned: Boolean(pinned),
      updatedAtMs: ts,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function deleteAnnouncementInCloud(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanId = id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  if (!cleanId) return { ok: false, error: '公告識別碼無效' };

  if (!isLiveSyncConfigured()) {
    const list = readLocalFallbackAnnouncements().filter((item) => item.id !== cleanId);
    writeLocalFallbackAnnouncements(list);
    return { ok: true };
  }

  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入工作人員或總控雲端帳號後再刪除公告' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await remove(ref(db, `${ANNOUNCEMENTS_ROOT}/${cleanId}`));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function clearAllAnnouncementsInCloud(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  if (!isLiveSyncConfigured()) {
    writeLocalFallbackAnnouncements([]);
    return { ok: true };
  }
  try {
    const staffAuth = await ensureStaffAuthReady();
    if (!staffAuth.ok) {
      return { ok: false, error: '請先登入總控雲端帳號後再清空公告欄' };
    }
    const [db, { ref, remove }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await remove(ref(db, ANNOUNCEMENTS_ROOT));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}
