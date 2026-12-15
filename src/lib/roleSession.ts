export const GM_SESSION_KEY = 'polar_gm_unlocked_v1';
export const GM_UNLOCKED_UNTIL_KEY = 'polar_gm_unlocked_until_v1';
export const ACTIVE_ROLE_MODE_KEY = 'polar_active_role_mode_v1';
export const GM_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const ROLE_MODE_EVENT = 'polar-role-mode-change';

export type ActiveRoleMode = 'gm' | 'player';

export function isGmSessionUnlocked(): boolean {
  try {
    const untilRaw = localStorage.getItem(GM_UNLOCKED_UNTIL_KEY);
    if (untilRaw) {
      const until = Number(untilRaw);
      if (Number.isFinite(until) && until > Date.now()) {
        return true;
      }
      localStorage.removeItem(GM_UNLOCKED_UNTIL_KEY);
      sessionStorage.removeItem(GM_SESSION_KEY);
      return false;
    }
    return sessionStorage.getItem(GM_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function setActiveRoleMode(mode: ActiveRoleMode): void {
  try {
    sessionStorage.setItem(ACTIVE_ROLE_MODE_KEY, mode);
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(ROLE_MODE_EVENT, { detail: mode }));
    } catch {
      // ignore
    }
  }
}

export function markGmSessionUnlocked(nowMs = Date.now()): void {
  try {
    sessionStorage.setItem(GM_SESSION_KEY, '1');
    localStorage.setItem(GM_UNLOCKED_UNTIL_KEY, String(nowMs + GM_SESSION_TTL_MS));
  } catch {
    // ignore storage errors
  }
  setActiveRoleMode('gm');
}

export function clearGmSession(): void {
  try {
    sessionStorage.removeItem(GM_SESSION_KEY);
    localStorage.removeItem(GM_UNLOCKED_UNTIL_KEY);
  } catch {
    // ignore storage errors
  }
  setActiveRoleMode('player');
}

export function readActiveRoleMode(
  rawHash = typeof window !== 'undefined' ? window.location.hash : '',
): ActiveRoleMode {
  if (!isGmSessionUnlocked()) {
    return 'player';
  }
  const cleanHash = rawHash.replace(/^#\/?/, '');
  const [pathPart = '', queryPart = ''] = cleanHash.split('?');
  const trimmedPath = pathPart.replace(/\/+$/, '').toLowerCase();
  const query = queryPart ? new URLSearchParams(queryPart) : null;
  const roleParam = query?.get('role')?.trim().toLowerCase();

  if (trimmedPath === 'gm' || trimmedPath === 'staff' || roleParam === 'gm') {
    try {
      sessionStorage.setItem(ACTIVE_ROLE_MODE_KEY, 'gm');
    } catch {
      // ignore
    }
    return 'gm';
  }

  try {
    if (sessionStorage.getItem(ACTIVE_ROLE_MODE_KEY) === 'player') {
      return 'player';
    }
  } catch {
    // ignore
  }
  return 'gm';
}

export function withRoleQuery(hash: string, isGm: boolean): string {
  if (!isGm) return hash;
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const [pathPartRaw = '/', queryPart = ''] = raw.split('?');
  const pathClean = pathPartRaw.replace(/^\/+/, '').replace(/\/+$/, '').toLowerCase();
  if (
    pathClean === 'gm' ||
    pathClean === 'staff' ||
    pathClean.startsWith('p/') ||
    pathClean.startsWith('q/') ||
    pathClean.startsWith('claim/') ||
    pathClean.startsWith('awaken/')
  ) {
    return hash.startsWith('#') ? hash : `#${hash}`;
  }
  const params = new URLSearchParams(queryPart);
  params.set('role', 'gm');
  const normPath = pathPartRaw.startsWith('/') ? pathPartRaw : `/${pathPartRaw}`;
  return `#${normPath}?${params.toString()}`;
}

export function subscribeRoleModeChange(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onEvent = () => cb();
  window.addEventListener(ROLE_MODE_EVENT, onEvent);
  window.addEventListener('storage', onEvent);
  return () => {
    window.removeEventListener(ROLE_MODE_EVENT, onEvent);
    window.removeEventListener('storage', onEvent);
  };
}
