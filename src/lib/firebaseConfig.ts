export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  databaseURL: string;
  projectId: string;
  appId: string;
  defaultStaffEmail: string;
  defaultFieldStaffEmail?: string;
  defaultEditorEmail?: string;
  defaultJailerEmail?: string;
}

/**
 * 貼上由 Firebase Console 複製的 Web App 設定（或改為於 .env.local / GitHub Actions Variables 設定 VITE_FIREBASE_*）。
 * 留空時網站會自動維持單機／離線模式，所有題目、規則書與廣播連結功能均可正常運作。
 */
export const INLINE_FIREBASE_CONFIG: FirebaseWebConfig = {
  apiKey: '',
  authDomain: '',
  databaseURL: '',
  projectId: '',
  appId: '',
  defaultStaffEmail: 'gm@polar-village.hk',
  defaultFieldStaffEmail: 'staff@polar-village.hk',
  defaultEditorEmail: 'editor@polar-village.hk',
  defaultJailerEmail: 'jailer@polar-village.hk',
};

function readEnv(key: string): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return typeof env?.[key] === 'string' ? env[key]!.trim() : '';
}

export function getFirebaseConfig(): FirebaseWebConfig {
  return {
    apiKey: readEnv('VITE_FIREBASE_API_KEY') || INLINE_FIREBASE_CONFIG.apiKey.trim(),
    authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN') || INLINE_FIREBASE_CONFIG.authDomain.trim(),
    databaseURL: readEnv('VITE_FIREBASE_DATABASE_URL') || INLINE_FIREBASE_CONFIG.databaseURL.trim(),
    projectId: readEnv('VITE_FIREBASE_PROJECT_ID') || INLINE_FIREBASE_CONFIG.projectId.trim(),
    appId: readEnv('VITE_FIREBASE_APP_ID') || INLINE_FIREBASE_CONFIG.appId.trim(),
    defaultStaffEmail:
      readEnv('VITE_FIREBASE_GM_EMAIL') ||
      INLINE_FIREBASE_CONFIG.defaultStaffEmail.trim() ||
      'gm@polar-village.hk',
    defaultFieldStaffEmail:
      readEnv('VITE_FIREBASE_STAFF_EMAIL') ||
      INLINE_FIREBASE_CONFIG.defaultFieldStaffEmail?.trim() ||
      'staff@polar-village.hk',
    defaultEditorEmail:
      readEnv('VITE_FIREBASE_EDITOR_EMAIL') ||
      INLINE_FIREBASE_CONFIG.defaultEditorEmail?.trim() ||
      'editor@polar-village.hk',
    defaultJailerEmail:
      readEnv('VITE_FIREBASE_JAILER_EMAIL') ||
      INLINE_FIREBASE_CONFIG.defaultJailerEmail?.trim() ||
      'jailer@polar-village.hk',
  };
}

export function isValidFirebaseDatabaseUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host.endsWith('.firebasedatabase.app') || host.endsWith('.firebaseio.com');
  } catch {
    return false;
  }
}

export function validateFirebaseConfig(cfg: FirebaseWebConfig): boolean {
  return Boolean(
    cfg.apiKey.trim() &&
      cfg.authDomain.trim() &&
      cfg.projectId.trim() &&
      cfg.appId.trim() &&
      isValidFirebaseDatabaseUrl(cfg.databaseURL),
  );
}

export function isLiveSyncConfigured(): boolean {
  return validateFirebaseConfig(getFirebaseConfig());
}
