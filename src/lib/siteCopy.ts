import { getFirebaseConfig, isLiveSyncConfigured } from './firebaseConfig';
import {
  ensureEditorOrCommandAuthReady,
  formatLiveSyncErrorZh,
  getFirebaseAuthLazy,
  getFirebaseDatabaseLazy,
  getStaffCloudRole,
  isFirebasePermissionDeniedError,
  isRecentStaffSignOut,
  isStaffSignOutInProgress,
  registerStaffRtdbCleanup,
  type LiveAuthUser,
} from './liveSync';
import {
  PHYSICAL_PUZZLES,
  buildAutoClueFromPostSolve,
  hashPhysicalAnswer,
  isPostTwistPuzzleSlug,
  parseContentBlock,
  parseIntroBlock,
  resolvePuzzleSlugFromNo,
  type AutoClueReward,
  type PhysicalPuzzleDef,
} from '../data/physicalPuzzles';
import { PUZZLE_REGISTRY, type PuzzleMeta } from '../puzzles/registry';
import { TIMELINE_STEPS, type TimelineStep } from '../data/handbook';
import { ASYMMETRIC_CONTROL_TABLE, INITIAL_CHECKPOINTS, OMEN_CARDS } from '../data/lore';
import { SITE_COPY_MAP } from '../data/siteCopyCatalog';
import type { CheckpointState } from './scoring';
import { parseTabularText, serializeCsv } from './csvCodec';

export const SITE_COPY_ROOT = 'siteCopy';
export const SITE_COPY_PUBLIC_CACHE_KEY = 'polar_site_copy_public_v1';
export const SITE_COPY_LOCAL_STAFF_KEY = 'polar_site_copy_staff_local_v1';
export const SITE_COPY_LOCAL_EVENT = 'polar-site-copy-local-change';

const SITE_COPY_KEY_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,79}$/;
const PUZZLE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,47}$/;

const VALID_STAGES = new Set<PhysicalPuzzleDef['stage']>(['R1', 'R2', 'R3', 'R4']);
const VALID_CATEGORIES = new Set<PhysicalPuzzleDef['category']>([
  '失落村史',
  '憶念迴響',
  '遁逃構想',
  '願力匯聚',
  '極地黑匣',
  '秘寶密令',
  '監獄字謎',
]);

export interface PublicPuzzleOverride {
  code?: string;
  lookupCode?: string;
  stage?: string;
  category?: string;
  title?: string;
  subtitle?: string;
  introText?: string;
  contentText?: string;
  prompt?: string;
  answerPlaceholder?: string;
  durationSec?: number;
  rewardText?: string;
  postSolveClue?: string;
  requiresTwist?: boolean;
  answerHashes?: string[];
  updatedAtMs: number;
  updatedBy?: string;
}

export interface StaffPuzzleOverride {
  acceptedAnswers?: string[];
  hint?: string;
  gmQuickAnswer?: string;
  updatedAtMs: number;
  updatedBy?: string;
}

export interface SiteCopyPublicState {
  texts: Record<string, string>;
  puzzles: Record<string, PublicPuzzleOverride>;
  updatedAtMs: number;
  updatedBy?: string;
}

export interface SiteCopyStaffState {
  puzzles: Record<string, StaffPuzzleOverride>;
}

export const EMPTY_SITE_COPY_PUBLIC: SiteCopyPublicState = {
  texts: {},
  puzzles: {},
  updatedAtMs: 0,
};

export const EMPTY_SITE_COPY_STAFF: SiteCopyStaffState = {
  puzzles: {},
};

export function isValidSiteCopyKey(key: string): boolean {
  return typeof key === 'string' && SITE_COPY_KEY_RE.test(key);
}

export function isValidPuzzleSlug(slug: string): boolean {
  return typeof slug === 'string' && PUZZLE_SLUG_RE.test(slug);
}

export function canUserEditSiteCopy(
  user: LiveAuthUser | null,
  cfg = getFirebaseConfig(),
): boolean {
  if (!user || user.isAnonymous === true) return false;
  const email = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
  if (!email) return false;
  const commandEmail = cfg.defaultStaffEmail.trim().toLowerCase();
  const editorEmail = (cfg.defaultEditorEmail || '').trim().toLowerCase();
  return email === commandEmail || (Boolean(editorEmail) && email === editorEmail);
}

export function isEditorOnlyAccount(
  user: LiveAuthUser | null,
  cfg = getFirebaseConfig(),
): boolean {
  if (!user || user.isAnonymous === true) return false;
  const email = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
  const commandEmail = cfg.defaultStaffEmail.trim().toLowerCase();
  const editorEmail = (cfg.defaultEditorEmail || '').trim().toLowerCase();
  return Boolean(email && editorEmail && email === editorEmail && email !== commandEmail);
}

function cleanStr(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

function parsePublicPuzzleOverride(raw: unknown): PublicPuzzleOverride | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : 0;
  const durationSec =
    typeof obj.durationSec === 'number' && Number.isFinite(obj.durationSec)
      ? Math.floor(obj.durationSec) <= 0
        ? 0
        : Math.max(60, Math.min(3600, Math.floor(obj.durationSec)))
      : undefined;
  const answerHashes = Array.isArray(obj.answerHashes)
    ? obj.answerHashes
        .filter((h): h is string => typeof h === 'string' && /^[a-f0-9]{8}$/i.test(h.trim()))
        .map((h) => h.trim().toLowerCase())
    : undefined;

  const out: PublicPuzzleOverride = {
    updatedAtMs,
    ...(cleanStr(obj.code, 40) ? { code: cleanStr(obj.code, 40) } : {}),
    ...(cleanStr(obj.lookupCode, 40) ? { lookupCode: cleanStr(obj.lookupCode, 40) } : {}),
    ...(cleanStr(obj.stage, 40) ? { stage: cleanStr(obj.stage, 40) } : {}),
    ...(cleanStr(obj.category, 40) ? { category: cleanStr(obj.category, 40) } : {}),
    ...(cleanStr(obj.title, 120) ? { title: cleanStr(obj.title, 120) } : {}),
    ...(cleanStr(obj.subtitle, 160) ? { subtitle: cleanStr(obj.subtitle, 160) } : {}),
    ...(cleanStr(obj.introText, 4000) ? { introText: cleanStr(obj.introText, 4000) } : {}),
    ...(cleanStr(obj.contentText, 4000) ? { contentText: cleanStr(obj.contentText, 4000) } : {}),
    ...(cleanStr(obj.prompt, 4000) ? { prompt: cleanStr(obj.prompt, 4000) } : {}),
    ...(cleanStr(obj.answerPlaceholder, 120)
      ? { answerPlaceholder: cleanStr(obj.answerPlaceholder, 120) }
      : {}),
    ...(durationSec !== undefined ? { durationSec } : {}),
    ...(cleanStr(obj.rewardText, 400) ? { rewardText: cleanStr(obj.rewardText, 400) } : {}),
    ...(cleanStr(obj.postSolveClue, 2000)
      ? { postSolveClue: cleanStr(obj.postSolveClue, 2000) }
      : {}),
    ...(typeof obj.requiresTwist === 'boolean' ? { requiresTwist: obj.requiresTwist } : {}),
    ...(answerHashes && answerHashes.length > 0 ? { answerHashes } : {}),
    ...(cleanStr(obj.updatedBy, 64) ? { updatedBy: cleanStr(obj.updatedBy, 64) } : {}),
  };
  return out;
}

function parseStaffPuzzleOverride(raw: unknown): StaffPuzzleOverride | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : 0;
  const acceptedAnswers = Array.isArray(obj.acceptedAnswers)
    ? obj.acceptedAnswers
        .filter((a): a is string => typeof a === 'string' && Boolean(a.trim()))
        .map((a) => a.trim().slice(0, 120))
    : undefined;

  return {
    updatedAtMs,
    ...(acceptedAnswers && acceptedAnswers.length > 0 ? { acceptedAnswers } : {}),
    ...(cleanStr(obj.hint, 1000) ? { hint: cleanStr(obj.hint, 1000) } : {}),
    ...(cleanStr(obj.gmQuickAnswer, 1000)
      ? { gmQuickAnswer: cleanStr(obj.gmQuickAnswer, 1000) }
      : {}),
    ...(cleanStr(obj.updatedBy, 64) ? { updatedBy: cleanStr(obj.updatedBy, 64) } : {}),
  };
}

export function parseSiteCopyPublicState(raw: unknown): SiteCopyPublicState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { texts: {}, puzzles: {}, updatedAtMs: 0 };
  }
  const obj = raw as Record<string, unknown>;
  const texts: Record<string, string> = {};
  if (obj.texts && typeof obj.texts === 'object' && !Array.isArray(obj.texts)) {
    for (const [k, v] of Object.entries(obj.texts as Record<string, unknown>)) {
      if (isValidSiteCopyKey(k) && typeof v === 'string' && v.trim()) {
        texts[k] = v.slice(0, 4000);
      }
    }
  }
  const puzzles: Record<string, PublicPuzzleOverride> = {};
  if (obj.puzzles && typeof obj.puzzles === 'object' && !Array.isArray(obj.puzzles)) {
    for (const [slug, val] of Object.entries(obj.puzzles as Record<string, unknown>)) {
      if (!isValidPuzzleSlug(slug)) continue;
      const parsed = parsePublicPuzzleOverride(val);
      if (parsed) puzzles[slug] = parsed;
    }
  }
  const metaObj =
    obj.meta && typeof obj.meta === 'object' && !Array.isArray(obj.meta)
      ? (obj.meta as Record<string, unknown>)
      : obj;
  const updatedAtMs =
    typeof metaObj.updatedAtMs === 'number' && Number.isFinite(metaObj.updatedAtMs)
      ? Math.max(0, Math.floor(metaObj.updatedAtMs))
      : 0;
  const updatedBy = cleanStr(metaObj.updatedBy, 64);
  return {
    texts,
    puzzles,
    updatedAtMs,
    ...(updatedBy ? { updatedBy } : {}),
  };
}

export function parseSiteCopyStaffState(raw: unknown): SiteCopyStaffState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { puzzles: {} };
  }
  const obj = raw as Record<string, unknown>;
  const puzzles: Record<string, StaffPuzzleOverride> = {};
  if (obj.puzzles && typeof obj.puzzles === 'object' && !Array.isArray(obj.puzzles)) {
    for (const [slug, val] of Object.entries(obj.puzzles as Record<string, unknown>)) {
      if (!isValidPuzzleSlug(slug)) continue;
      const parsed = parseStaffPuzzleOverride(val);
      if (parsed) puzzles[slug] = parsed;
    }
  }
  return { puzzles };
}

function readLocalPublicState(): SiteCopyPublicState {
  try {
    const raw = localStorage.getItem(SITE_COPY_PUBLIC_CACHE_KEY);
    if (!raw) return { texts: {}, puzzles: {}, updatedAtMs: 0 };
    return parseSiteCopyPublicState(JSON.parse(raw) as unknown);
  } catch {
    return { texts: {}, puzzles: {}, updatedAtMs: 0 };
  }
}

function writeLocalPublicState(state: SiteCopyPublicState): void {
  try {
    localStorage.setItem(SITE_COPY_PUBLIC_CACHE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function readLocalStaffState(): SiteCopyStaffState {
  try {
    const raw = localStorage.getItem(SITE_COPY_LOCAL_STAFF_KEY);
    if (!raw) return { puzzles: {} };
    return parseSiteCopyStaffState(JSON.parse(raw) as unknown);
  } catch {
    return { puzzles: {} };
  }
}

function writeLocalStaffState(state: SiteCopyStaffState): void {
  try {
    localStorage.setItem(SITE_COPY_LOCAL_STAFF_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function emitLocalSiteCopyEvent(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(SITE_COPY_LOCAL_EVENT));
  }
}

export function subscribeSiteCopyPublic(callbacks: {
  onData: (state: SiteCopyPublicState) => void;
  onError?: (err: string) => void;
}): () => void {
  callbacks.onData(readLocalPublicState());

  if (!isLiveSyncConfigured()) {
    if (typeof window === 'undefined') return () => {};
    const onLocal = () => callbacks.onData(readLocalPublicState());
    window.addEventListener(SITE_COPY_LOCAL_EVENT, onLocal);
    window.addEventListener('storage', onLocal);
    return () => {
      window.removeEventListener(SITE_COPY_LOCAL_EVENT, onLocal);
      window.removeEventListener('storage', onLocal);
    };
  }

  let disposed = false;
  let unsub: (() => void) | null = null;

  void Promise.all([getFirebaseDatabaseLazy(), import('firebase/database')])
    .then(([db, { onValue, ref }]) => {
      if (disposed) return;
      unsub = onValue(
        ref(db, `${SITE_COPY_ROOT}/public`),
        (snap) => {
          if (disposed) return;
          const parsed = parseSiteCopyPublicState(snap.val());
          writeLocalPublicState(parsed);
          callbacks.onData(parsed);
        },
        (err) => {
          if (!disposed && !(isFirebasePermissionDeniedError(err) && isRecentStaffSignOut())) {
            callbacks.onError?.(formatLiveSyncErrorZh(err));
          }
        },
      );
    })
    .catch((err) => {
      if (!disposed && !(isFirebasePermissionDeniedError(err) && isRecentStaffSignOut())) {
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

export function subscribeSiteCopyStaff(callbacks: {
  onData: (state: SiteCopyStaffState) => void;
  onError?: (err: string) => void;
}): () => void {
  if (!isLiveSyncConfigured()) {
    const emitLocal = () => callbacks.onData(readLocalStaffState());
    emitLocal();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(SITE_COPY_LOCAL_EVENT, emitLocal);
    window.addEventListener('storage', emitLocal);
    return () => {
      window.removeEventListener(SITE_COPY_LOCAL_EVENT, emitLocal);
      window.removeEventListener('storage', emitLocal);
    };
  }

  let disposed = false;
  let unsubscribeAuth: (() => void) | null = null;
  let unsubNode: (() => void) | null = null;
  let attachedUid: string | null = null;

  const detachNode = () => {
    try {
      unsubNode?.();
    } catch {
      // ignore
    }
    unsubNode = null;
    attachedUid = null;
  };

  const unregisterCleanup = registerStaffRtdbCleanup(detachNode);

  void Promise.all([
    getFirebaseAuthLazy(),
    getFirebaseDatabaseLazy(),
    import('firebase/auth'),
    import('firebase/database'),
  ])
    .then(([auth, db, { onIdTokenChanged }, { onValue, ref }]) => {
      if (disposed) return;
      unsubscribeAuth = onIdTokenChanged(auth, (fbUser) => {
        if (disposed) return;
        const cleanEmail = typeof fbUser?.email === 'string' ? fbUser.email.trim() : '';
        if (!fbUser || fbUser.isAnonymous || !cleanEmail || isStaffSignOutInProgress()) {
          detachNode();
          callbacks.onData({ puzzles: {} });
          return;
        }
        const liveUser: LiveAuthUser = {
          uid: fbUser.uid,
          email: cleanEmail,
          isAnonymous: false,
        };
        const staffRole = getStaffCloudRole(liveUser);
        const canReadSiteCopyStaff =
          staffRole === 'command' ||
          staffRole === 'staff' ||
          staffRole === 'jailer' ||
          canUserEditSiteCopy(liveUser);
        if (!canReadSiteCopyStaff) {
          detachNode();
          callbacks.onData({ puzzles: {} });
          return;
        }
        if (attachedUid === fbUser.uid && unsubNode) return;
        detachNode();
        attachedUid = fbUser.uid;
        void fbUser
          .getIdToken()
          .catch(() => {})
          .finally(() => {
            if (disposed || isStaffSignOutInProgress() || auth.currentUser?.uid !== fbUser.uid) {
              return;
            }
            unsubNode = onValue(
              ref(db, `${SITE_COPY_ROOT}/staff`),
              (snap) => {
                if (!disposed && !isStaffSignOutInProgress()) {
                  callbacks.onData(parseSiteCopyStaffState(snap.val()));
                }
              },
              (err) => {
                if (
                  disposed ||
                  isStaffSignOutInProgress() ||
                  !auth.currentUser ||
                  auth.currentUser.isAnonymous
                ) {
                  detachNode();
                  return;
                }
                callbacks.onError?.(formatLiveSyncErrorZh(err));
              },
            );
          });
      });
    })
    .catch((err) => {
      if (!disposed && !isStaffSignOutInProgress()) {
        callbacks.onError?.(formatLiveSyncErrorZh(err));
      }
    });

  return () => {
    disposed = true;
    unregisterCleanup();
    detachNode();
    try {
      unsubscribeAuth?.();
    } catch {
      // ignore
    }
  };
}

// ==================== Resolvers ====================

export function resolveSiteText(
  publicState: SiteCopyPublicState,
  key: string,
  fallback: string,
): string {
  const custom = publicState.texts[key];
  return typeof custom === 'string' && custom.trim().length > 0 ? custom : fallback;
}

export function resolveCheckpoints(publicState: SiteCopyPublicState): CheckpointState[] {
  return INITIAL_CHECKPOINTS.map((cp) => ({
    ...cp,
    name: resolveSiteText(publicState, `lore__cp_${cp.id}_name`, cp.name),
    location: resolveSiteText(publicState, `lore__cp_${cp.id}_location`, cp.location),
  }));
}

export function resolveOmenCards(publicState: SiteCopyPublicState) {
  return OMEN_CARDS.map((card) => ({
    ...card,
    title: resolveSiteText(publicState, `lore__omen_${card.id}_title`, card.title),
    effect: resolveSiteText(publicState, `lore__omen_${card.id}_effect`, card.effect),
  }));
}

export function resolveAsymmetricControlTable(publicState: SiteCopyPublicState) {
  return ASYMMETRIC_CONTROL_TABLE.map((row, idx) => ({
    role: resolveSiteText(publicState, `lore__ctrl_${idx}_role`, row.role),
    cost: resolveSiteText(publicState, `lore__ctrl_${idx}_cost`, row.cost),
    effect: resolveSiteText(publicState, `lore__ctrl_${idx}_effect`, row.effect),
    note: resolveSiteText(publicState, `lore__ctrl_${idx}_note`, row.note),
  }));
}

export function resolveTimelineSteps(publicState: SiteCopyPublicState): TimelineStep[] {
  return TIMELINE_STEPS.map((step) => {
    const safeId = step.id.replace(/[^a-zA-Z0-9_-]/g, '_');
    return {
      ...step,
      phaseLabel: resolveSiteText(publicState, `timeline__${safeId}__phaseLabel`, step.phaseLabel),
      meetingClock: resolveSiteText(
        publicState,
        `timeline__${safeId}__meetingClock`,
        step.meetingClock,
      ),
      summary: resolveSiteText(publicState, `timeline__${safeId}__summary`, step.summary),
      broadcastTemplate: resolveSiteText(
        publicState,
        `timeline__${safeId}__broadcast`,
        step.broadcastTemplate,
      ),
    };
  });
}

export interface ResolvedPhysicalPuzzle extends PhysicalPuzzleDef {
  subtitle: string;
  customRewardText?: string;
  answerHashes?: string[];
  requiresTwist: boolean;
  isOverridden: boolean;
  rawIntro: string;
  introHeading: string;
  introText: string;
  rawContent: string;
  contentHeading: string;
  contentBody: string;
  postSolveClue: string;
  resolvedAutoClue?: AutoClueReward;
}

export interface ResolvedWebPuzzle extends PuzzleMeta {
  lookupCode: string;
  requiresTwist: boolean;
  isOverridden: boolean;
  rawIntro: string;
  rawContent: string;
  rulesHeading: string;
  postSolveClue: string;
  autoClue?: AutoClueReward;
}

export function resolvePhysicalPuzzle(
  def: PhysicalPuzzleDef,
  publicState: SiteCopyPublicState,
  staffState?: SiteCopyStaffState,
): ResolvedPhysicalPuzzle {
  const pub = publicState.puzzles[def.slug];
  const stf = staffState?.puzzles[def.slug];
  const defaultStage = def.stage;
  const stage =
    pub?.stage && VALID_STAGES.has(pub.stage as PhysicalPuzzleDef['stage'])
      ? (pub.stage as PhysicalPuzzleDef['stage'])
      : defaultStage;
  const category =
    pub?.category && VALID_CATEGORIES.has(pub.category as PhysicalPuzzleDef['category'])
      ? (pub.category as PhysicalPuzzleDef['category'])
      : def.category;
  const code = pub?.code || def.code;
  const title = pub?.title || def.title;
  const lookupCode = pub?.lookupCode || def.lookupCode;
  const defaultSubtitle = def.directComplete
    ? `全流程測試任務・編號 ${lookupCode}`
    : `實體題紙作答・編號 ${lookupCode}`;

  const rawIntro = pub?.introText ?? def.introText ?? '';
  const rawContent = pub?.contentText ?? pub?.prompt ?? def.prompt;
  const postSolveClue = pub?.postSolveClue ?? def.postSolveClue ?? '';

  const introBlock = def.directComplete
    ? {
        heading: '【全流程測試任務・直接完成】',
        body: rawIntro || rawContent,
      }
    : rawIntro.trim()
    ? parseIntroBlock(rawIntro, '【任務導入】')
    : {
        heading: '【請領取現場實體題紙準備作答】',
        body: '請先向現場關主領取實體題紙並與隊友準備就緒；按下「開始挑戰」後將開啟本題內容並啟動倒數計時。',
      };

  const contentBlock = parseContentBlock(rawContent, '');
  const resolvedAutoClue = postSolveClue.trim()
    ? buildAutoClueFromPostSolve({
        slug: def.slug,
        code,
        title,
        category,
        postSolveClue,
      })
    : def.autoClue;

  const acceptedAnswers =
    stf?.acceptedAnswers && stf.acceptedAnswers.length > 0
      ? stf.acceptedAnswers
      : def.acceptedAnswers;
  const hint = stf?.hint || def.hint;
  const requiresTwist =
    typeof pub?.requiresTwist === 'boolean'
      ? pub.requiresTwist
      : isPostTwistPuzzleSlug(def.slug);

  return {
    ...def,
    code,
    lookupCode,
    stage,
    category,
    title,
    subtitle: pub?.subtitle || defaultSubtitle,
    prompt: rawContent,
    rawIntro,
    introHeading: introBlock.heading,
    introText: introBlock.body,
    rawContent,
    contentHeading: contentBlock.heading,
    contentBody: contentBlock.rawBody,
    postSolveClue,
    resolvedAutoClue,
    answerPlaceholder: pub?.answerPlaceholder || def.answerPlaceholder,
    durationSec: pub?.durationSec ?? def.durationSec,
    customRewardText: pub?.rewardText,
    answerHashes: pub?.answerHashes,
    acceptedAnswers,
    hint,
    requiresTwist,
    isOverridden: Boolean(pub || stf),
  };
}

export function resolveWebPuzzleMeta(
  meta: PuzzleMeta,
  publicState: SiteCopyPublicState,
  staffState?: SiteCopyStaffState,
): ResolvedWebPuzzle {
  const pub = publicState.puzzles[meta.slug];
  const stf = staffState?.puzzles[meta.slug];
  const requiresTwist =
    typeof pub?.requiresTwist === 'boolean'
      ? pub.requiresTwist
      : isPostTwistPuzzleSlug(meta.slug);

  const code = pub?.code || meta.code;
  const title = pub?.title || meta.title;
  const category =
    pub?.category && ['遁逃構想', '願力匯聚', '憶念迴響', '失落村史'].includes(pub.category)
      ? (pub.category as PuzzleMeta['category'])
      : meta.category;

  const defaultRawIntro = meta.introHeading
    ? `${meta.introHeading}\n${meta.introText}`
    : meta.introText;
  const rawIntro = pub?.introText ?? pub?.prompt ?? defaultRawIntro;
  const introBlock = parseIntroBlock(rawIntro, meta.introHeading);

  const defaultRawContent = `${meta.rulesHeading || '【作答規則】'}\n${meta.rulesBullets
    .map((b) => `• ${b}`)
    .join('\n')}`;
  const rawContent = pub?.contentText ?? defaultRawContent;
  const parsedContent = pub?.contentText
    ? parseContentBlock(pub.contentText, meta.rulesHeading || '作答規則')
    : null;
  const rulesHeading = parsedContent ? parsedContent.heading : meta.rulesHeading || '作答規則';
  const rulesBullets = parsedContent ? parsedContent.bullets : meta.rulesBullets;

  const postSolveClue = pub?.postSolveClue ?? meta.postSolveClue ?? '';
  const autoClue = buildAutoClueFromPostSolve({
    slug: meta.slug,
    code,
    title,
    category,
    postSolveClue,
  });

  return {
    ...meta,
    code,
    lookupCode: pub?.lookupCode || meta.lookupCode || meta.slug.toUpperCase(),
    stage: pub?.stage || meta.stage,
    category,
    title,
    subtitle: pub?.subtitle || meta.subtitle,
    durationSec: pub?.durationSec ?? meta.durationSec,
    rewardText: pub?.rewardText || meta.rewardText,
    introHeading: introBlock.heading,
    introText: introBlock.body,
    rawIntro,
    rawContent,
    rulesHeading,
    rulesBullets,
    postSolveClue,
    autoClue,
    gmQuickAnswer: stf?.gmQuickAnswer || meta.gmQuickAnswer,
    requiresTwist,
    isOverridden: Boolean(pub || stf),
  };
}

// ==================== Mutations ====================

export interface PuzzleOverrideInput {
  code?: string;
  lookupCode?: string;
  stage?: string;
  category?: string;
  title?: string;
  subtitle?: string;
  introText?: string;
  contentText?: string;
  prompt?: string;
  answerPlaceholder?: string;
  durationSec?: number;
  rewardText?: string;
  postSolveClue?: string;
  requiresTwist?: boolean;
  acceptedAnswers?: string[];
  hint?: string;
  gmQuickAnswer?: string;
}

function splitCleanPuzzleOverride(
  slug: string,
  input: PuzzleOverrideInput,
  nowMs: number,
  updatedBy: string,
): { pub: PublicPuzzleOverride | null; staff: StaffPuzzleOverride | null } {
  const pub: PublicPuzzleOverride = { updatedAtMs: nowMs, updatedBy };
  if (cleanStr(input.code, 40)) pub.code = cleanStr(input.code, 40);
  if (cleanStr(input.lookupCode, 40)) pub.lookupCode = cleanStr(input.lookupCode, 40);
  if (cleanStr(input.stage, 40)) pub.stage = cleanStr(input.stage, 40);
  if (cleanStr(input.category, 40)) pub.category = cleanStr(input.category, 40);
  if (cleanStr(input.title, 120)) pub.title = cleanStr(input.title, 120);
  if (cleanStr(input.subtitle, 160)) pub.subtitle = cleanStr(input.subtitle, 160);
  if (cleanStr(input.introText, 4000)) pub.introText = cleanStr(input.introText, 4000);
  if (cleanStr(input.contentText, 4000)) pub.contentText = cleanStr(input.contentText, 4000);
  if (cleanStr(input.prompt, 4000)) pub.prompt = cleanStr(input.prompt, 4000);
  if (cleanStr(input.answerPlaceholder, 120)) {
    pub.answerPlaceholder = cleanStr(input.answerPlaceholder, 120);
  }
  if (
    typeof input.durationSec === 'number' &&
    Number.isFinite(input.durationSec) &&
    (Math.floor(input.durationSec) === 0 ||
      (input.durationSec >= 60 && input.durationSec <= 3600))
  ) {
    pub.durationSec = Math.floor(input.durationSec);
  }
  if (cleanStr(input.rewardText, 400)) pub.rewardText = cleanStr(input.rewardText, 400);
  if (cleanStr(input.postSolveClue, 2000)) {
    pub.postSolveClue = cleanStr(input.postSolveClue, 2000);
  }
  if (typeof input.requiresTwist === 'boolean') pub.requiresTwist = input.requiresTwist;

  const cleanAnswers = (input.acceptedAnswers ?? [])
    .map((a) => a.trim().slice(0, 120))
    .filter(Boolean);
  if (cleanAnswers.length > 0) {
    const baseCaseSensitive = Boolean(
      PHYSICAL_PUZZLES.find((p) => p.slug === slug)?.caseSensitive,
    );
    const hashes = Array.from(
      new Set(cleanAnswers.map((ans) => hashPhysicalAnswer(ans, baseCaseSensitive)).filter(Boolean)),
    );
    if (hashes.length > 0) pub.answerHashes = hashes;
  }

  const staff: StaffPuzzleOverride = { updatedAtMs: nowMs, updatedBy };
  if (cleanAnswers.length > 0) staff.acceptedAnswers = cleanAnswers;
  if (cleanStr(input.hint, 1000)) staff.hint = cleanStr(input.hint, 1000);
  if (cleanStr(input.gmQuickAnswer, 1000)) {
    staff.gmQuickAnswer = cleanStr(input.gmQuickAnswer, 1000);
  }

  const hasPubFields = Object.keys(pub).some((k) => k !== 'updatedAtMs' && k !== 'updatedBy');
  const hasStaffFields = Object.keys(staff).some((k) => k !== 'updatedAtMs' && k !== 'updatedBy');
  if (!isValidPuzzleSlug(slug)) return { pub: null, staff: null };

  return {
    pub: hasPubFields ? pub : null,
    staff: hasStaffFields ? staff : null,
  };
}

export async function saveSiteCopyTextOverride(
  key: string,
  value: string,
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isValidSiteCopyKey(key)) {
    return { ok: false, error: '文案地址 ID 格式無效' };
  }
  const cleanVal = value.trim().slice(0, 4000);
  const catalogDefault = SITE_COPY_MAP[key]?.defaultValue?.trim();
  if (!cleanVal || (catalogDefault !== undefined && cleanVal === catalogDefault)) {
    return resetSiteCopyTextOverride(key, nowMs);
  }

  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));

  if (!isLiveSyncConfigured()) {
    const cur = readLocalPublicState();
    const next: SiteCopyPublicState = {
      ...cur,
      texts: { ...cur.texts, [key]: cleanVal },
      updatedAtMs: ts,
      updatedBy: 'local-editor',
    };
    writeLocalPublicState(next);
    emitLocalSiteCopyEvent();
    return { ok: true };
  }

  try {
    const authRes = await ensureEditorOrCommandAuthReady();
    if (!authRes.ok || !canUserEditSiteCopy(authRes.user)) {
      return { ok: false, error: '只有「總控」或「文案編輯」帳號可修改全站文案' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, SITE_COPY_ROOT), {
      [`public/texts/${key}`]: cleanVal,
      'public/meta': { updatedAtMs: ts, updatedBy: authRes.user.email },
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function resetSiteCopyTextOverride(
  key: string,
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isValidSiteCopyKey(key)) {
    return { ok: false, error: '文案地址 ID 格式無效' };
  }
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));

  if (!isLiveSyncConfigured()) {
    const cur = readLocalPublicState();
    const nextTexts = { ...cur.texts };
    delete nextTexts[key];
    writeLocalPublicState({
      ...cur,
      texts: nextTexts,
      updatedAtMs: ts,
      updatedBy: 'local-editor',
    });
    emitLocalSiteCopyEvent();
    return { ok: true };
  }

  try {
    const authRes = await ensureEditorOrCommandAuthReady();
    if (!authRes.ok || !canUserEditSiteCopy(authRes.user)) {
      return { ok: false, error: '只有「總控」或「文案編輯」帳號可還原文案' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, SITE_COPY_ROOT), {
      [`public/texts/${key}`]: null,
      'public/meta': { updatedAtMs: ts, updatedBy: authRes.user.email },
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function savePuzzleOverrideInCloud(
  slug: string,
  input: PuzzleOverrideInput,
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!isValidPuzzleSlug(cleanSlug)) {
    return { ok: false, error: '題目內部代碼（slug）無效' };
  }
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));

  if (!isLiveSyncConfigured()) {
    const { pub, staff } = splitCleanPuzzleOverride(cleanSlug, input, ts, 'local-editor');
    const curPub = readLocalPublicState();
    const curStaff = readLocalStaffState();
    const nextPubPuzzles = { ...curPub.puzzles };
    if (pub) nextPubPuzzles[cleanSlug] = pub;
    else delete nextPubPuzzles[cleanSlug];
    const nextStaffPuzzles = { ...curStaff.puzzles };
    if (staff) nextStaffPuzzles[cleanSlug] = staff;
    else delete nextStaffPuzzles[cleanSlug];
    writeLocalPublicState({ ...curPub, puzzles: nextPubPuzzles, updatedAtMs: ts, updatedBy: 'local-editor' });
    writeLocalStaffState({ puzzles: nextStaffPuzzles });
    emitLocalSiteCopyEvent();
    return { ok: true };
  }

  try {
    const authRes = await ensureEditorOrCommandAuthReady();
    if (!authRes.ok || !canUserEditSiteCopy(authRes.user)) {
      return { ok: false, error: '只有「總控」或「文案編輯」帳號可儲存題目修改' };
    }
    const { pub, staff } = splitCleanPuzzleOverride(cleanSlug, input, ts, authRes.user.email);
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, SITE_COPY_ROOT), {
      [`public/puzzles/${cleanSlug}`]: pub,
      [`staff/puzzles/${cleanSlug}`]: staff,
      'public/meta': { updatedAtMs: ts, updatedBy: authRes.user.email },
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function resetPuzzleOverrideInCloud(
  slug: string,
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!isValidPuzzleSlug(cleanSlug)) {
    return { ok: false, error: '題目內部代碼（slug）無效' };
  }
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));

  if (!isLiveSyncConfigured()) {
    const curPub = readLocalPublicState();
    const curStaff = readLocalStaffState();
    const nextPubPuzzles = { ...curPub.puzzles };
    delete nextPubPuzzles[cleanSlug];
    const nextStaffPuzzles = { ...curStaff.puzzles };
    delete nextStaffPuzzles[cleanSlug];
    writeLocalPublicState({ ...curPub, puzzles: nextPubPuzzles, updatedAtMs: ts, updatedBy: 'local-editor' });
    writeLocalStaffState({ puzzles: nextStaffPuzzles });
    emitLocalSiteCopyEvent();
    return { ok: true };
  }

  try {
    const authRes = await ensureEditorOrCommandAuthReady();
    if (!authRes.ok || !canUserEditSiteCopy(authRes.user)) {
      return { ok: false, error: '只有「總控」或「文案編輯」帳號可還原題目預設' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, SITE_COPY_ROOT), {
      [`public/puzzles/${cleanSlug}`]: null,
      [`staff/puzzles/${cleanSlug}`]: null,
      'public/meta': { updatedAtMs: ts, updatedBy: authRes.user.email },
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function resetAllPuzzleOverridesInCloud(
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));

  if (!isLiveSyncConfigured()) {
    const curPub = readLocalPublicState();
    writeLocalPublicState({ ...curPub, puzzles: {}, updatedAtMs: ts, updatedBy: 'local-editor' });
    writeLocalStaffState({ puzzles: {} });
    emitLocalSiteCopyEvent();
    return { ok: true };
  }

  try {
    const authRes = await ensureEditorOrCommandAuthReady();
    if (!authRes.ok || !canUserEditSiteCopy(authRes.user)) {
      return { ok: false, error: '只有「總控」或「文案編輯」帳號可清除全部題目覆寫' };
    }
    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, SITE_COPY_ROOT), {
      'public/puzzles': null,
      'staff/puzzles': null,
      'public/meta': { updatedAtMs: ts, updatedBy: authRes.user.email },
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

export async function bulkSaveSiteCopyInCloud(
  params: {
    texts?: Record<string, string | null>;
    puzzles?: Record<string, PuzzleOverrideInput | null>;
  },
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const ts = Math.max(1, Math.floor(Number.isFinite(nowMs) ? nowMs : Date.now()));

  if (!isLiveSyncConfigured()) {
    const curPub = readLocalPublicState();
    const curStaff = readLocalStaffState();
    const nextTexts = { ...curPub.texts };
    const nextPubPuzzles = { ...curPub.puzzles };
    const nextStaffPuzzles = { ...curStaff.puzzles };

    for (const [k, v] of Object.entries(params.texts ?? {})) {
      if (!isValidSiteCopyKey(k)) continue;
      if (v === null || !v.trim()) delete nextTexts[k];
      else nextTexts[k] = v.trim().slice(0, 4000);
    }
    for (const [slug, val] of Object.entries(params.puzzles ?? {})) {
      const cleanSlug = slug.trim().toLowerCase();
      if (!isValidPuzzleSlug(cleanSlug)) continue;
      if (val === null) {
        delete nextPubPuzzles[cleanSlug];
        delete nextStaffPuzzles[cleanSlug];
      } else {
        const { pub, staff } = splitCleanPuzzleOverride(cleanSlug, val, ts, 'local-editor');
        if (pub) nextPubPuzzles[cleanSlug] = pub;
        else delete nextPubPuzzles[cleanSlug];
        if (staff) nextStaffPuzzles[cleanSlug] = staff;
        else delete nextStaffPuzzles[cleanSlug];
      }
    }

    writeLocalPublicState({
      texts: nextTexts,
      puzzles: nextPubPuzzles,
      updatedAtMs: ts,
      updatedBy: 'local-editor',
    });
    writeLocalStaffState({ puzzles: nextStaffPuzzles });
    emitLocalSiteCopyEvent();
    return { ok: true };
  }

  try {
    const authRes = await ensureEditorOrCommandAuthReady();
    if (!authRes.ok || !canUserEditSiteCopy(authRes.user)) {
      return { ok: false, error: '只有「總控」或「文案編輯」帳號可批量同步文案與題庫' };
    }
    const patch: Record<string, unknown> = {
      'public/meta': { updatedAtMs: ts, updatedBy: authRes.user.email },
    };

    for (const [k, v] of Object.entries(params.texts ?? {})) {
      if (!isValidSiteCopyKey(k)) continue;
      patch[`public/texts/${k}`] = v === null || !v.trim() ? null : v.trim().slice(0, 4000);
    }
    for (const [slug, val] of Object.entries(params.puzzles ?? {})) {
      const cleanSlug = slug.trim().toLowerCase();
      if (!isValidPuzzleSlug(cleanSlug)) continue;
      if (val === null) {
        patch[`public/puzzles/${cleanSlug}`] = null;
        patch[`staff/puzzles/${cleanSlug}`] = null;
      } else {
        const { pub, staff } = splitCleanPuzzleOverride(cleanSlug, val, ts, authRes.user.email);
        patch[`public/puzzles/${cleanSlug}`] = pub;
        patch[`staff/puzzles/${cleanSlug}`] = staff;
      }
    }

    const [db, { ref, update }] = await Promise.all([
      getFirebaseDatabaseLazy(),
      import('firebase/database'),
    ]);
    await update(ref(db, SITE_COPY_ROOT), patch);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatLiveSyncErrorZh(err) };
  }
}

// ==================== CSV / Excel Export & Diff Preview ====================

const TEXTS_CSV_HEADERS = [
  '地址ID',
  '所屬分類',
  '頁面位置',
  '劇透分級',
  '預設文字',
  '目前顯示文字(請改此欄)',
];

const MISSIONS_CSV_HEADERS = [
  'No.',
  '階段',
  '名稱',
  '導入',
  '內容',
  '解謎後線索',
  'Code',
  '內部代碼(slug)',
  '類型',
  '分類(category)',
  '下半場限定(Y/N)',
  '限時秒數',
  '副標題',
  '輸入提示',
  '通關獎勵文字',
  '可接受答案(以|分隔)',
  'GM提示',
  'GM速查備註',
];

const CATEGORY_LABEL_ZH: Record<string, string> = {
  home: '首頁與規則手冊',
  lore: '據點與事件卡',
  timeline: '時段與廣播',
  pages: '各頁標題與說明',
};

export function exportSiteTextsToCsv(publicState: SiteCopyPublicState): string {
  const rows = Object.values(SITE_COPY_MAP).map((item) => [
    item.key,
    CATEGORY_LABEL_ZH[item.category] ?? item.category,
    `${item.section}｜${item.label}`,
    item.postTwist ? '下半場限定' : '全場／上半場',
    item.defaultValue,
    resolveSiteText(publicState, item.key, item.defaultValue),
  ]);
  return serializeCsv(TEXTS_CSV_HEADERS, rows);
}

export function exportMissionsToCsv(
  publicState: SiteCopyPublicState,
  staffState: SiteCopyStaffState,
): string {
  const rows: Array<Array<string | number>> = [];

  for (const w of PUZZLE_REGISTRY) {
    const r = resolveWebPuzzleMeta(w, publicState, staffState);
    rows.push([
      r.code,
      r.stage,
      r.title,
      r.rawIntro,
      r.rawContent,
      r.postSolveClue,
      r.lookupCode,
      r.slug,
      '網頁互動題',
      r.category,
      r.requiresTwist ? 'Y' : 'N',
      r.durationSec,
      r.subtitle,
      '',
      r.rewardText,
      '',
      r.gmHints.map((h) => `${h.stuck}：${h.tip}`).join(' | '),
      r.gmQuickAnswer,
    ]);
  }

  for (const p of PHYSICAL_PUZZLES) {
    const r = resolvePhysicalPuzzle(p, publicState, staffState);
    rows.push([
      r.code,
      r.stage,
      r.title,
      r.rawIntro,
      r.rawContent,
      r.postSolveClue,
      r.lookupCode,
      r.slug,
      p.directComplete ? '測試任務' : '實體題',
      r.category,
      r.requiresTwist ? 'Y' : 'N',
      r.durationSec,
      r.subtitle,
      r.answerPlaceholder,
      r.customRewardText ?? '',
      r.acceptedAnswers.join('|'),
      r.hint,
      '',
    ]);
  }

  return serializeCsv(MISSIONS_CSV_HEADERS, rows);
}

export interface CsvImportPreview {
  ok: boolean;
  kind: 'texts' | 'missions' | 'unknown';
  textChanges: Array<{ key: string; label: string; before: string; after: string }>;
  resetTextKeys: string[];
  puzzleChanges: Array<{
    slug: string;
    label: string;
    summary: string;
    override: PuzzleOverrideInput | null;
  }>;
  unchangedCount: number;
  errors: string[];
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const norm = headers.map((h) => h.trim().toLowerCase());
  for (const c of candidates) {
    const idx = norm.indexOf(c.toLowerCase());
    if (idx >= 0) return idx;
  }
  return -1;
}

function parseBooleanFlag(raw: string): boolean | undefined {
  const v = raw.trim().toUpperCase();
  if (!v) return undefined;
  if (v === 'Y' || v === 'YES' || v === 'TRUE' || v === '1' || v === '是') return true;
  if (v === 'N' || v === 'NO' || v === 'FALSE' || v === '0' || v === '否') return false;
  return undefined;
}

function normalizeImportStageForPhysical(raw: string): string {
  const clean = raw.trim().toUpperCase();
  if (clean === '1' || clean === '階段一') return 'R1';
  if (clean === '2' || clean === '階段二') return 'R2';
  if (clean === '3' || clean === '階段三') return 'R3';
  if (clean === '4' || clean === '階段四') return 'R4';
  return clean;
}

function normalizeImportStageForWeb(raw: string): string {
  const clean = raw.trim().toUpperCase();
  if (clean === '1' || clean === 'R1') return '階段一';
  if (clean === '2' || clean === 'R2') return '階段二';
  if (clean === '3' || clean === 'R3') return '階段三（R3–4）';
  if (clean === '4' || clean === 'R4') return '階段四（R4 決戰）';
  return raw.trim();
}

export function previewCsvImport(
  rawText: string,
  publicState: SiteCopyPublicState,
  staffState: SiteCopyStaffState,
): CsvImportPreview {
  const rows = parseTabularText(rawText);
  if (rows.length < 2) {
    return {
      ok: false,
      kind: 'unknown',
      textChanges: [],
      resetTextKeys: [],
      puzzleChanges: [],
      unchangedCount: 0,
      errors: ['請至少貼上或匯入包含標題列與 1 筆資料列的 CSV／Excel 內容。'],
    };
  }

  const headers = rows[0];
  const textKeyIdx = findColumnIndex(headers, ['地址ID', 'key', 'copyKey']);
  const textValIdx = findColumnIndex(headers, [
    '目前顯示文字(請改此欄)',
    '目前顯示文字',
    'text',
    'value',
  ]);
  if (textKeyIdx >= 0 && textValIdx >= 0) {
    const textChanges: CsvImportPreview['textChanges'] = [];
    const resetTextKeys: string[] = [];
    const errors: string[] = [];
    let unchangedCount = 0;

    for (let i = 1; i < rows.length; i += 1) {
      const r = rows[i];
      const key = (r[textKeyIdx] ?? '').trim();
      if (!key) continue;
      if (!isValidSiteCopyKey(key)) {
        errors.push(`第 ${i + 1} 行：無效的地址 ID「${key}」。`);
        continue;
      }
      const catalogItem = SITE_COPY_MAP[key];
      const nextVal = (r[textValIdx] ?? '').trim();
      if (nextVal.length > 4000) {
        errors.push(`第 ${i + 1} 行（${key}）：字數超過 4000 上限。`);
        continue;
      }
      const defaultVal = catalogItem?.defaultValue ?? '';
      const currentVal = resolveSiteText(publicState, key, defaultVal);

      if (!nextVal || nextVal === defaultVal) {
        if (publicState.texts[key]) {
          resetTextKeys.push(key);
          textChanges.push({
            key,
            label: catalogItem ? `${catalogItem.section}｜${catalogItem.label}` : key,
            before: currentVal,
            after: defaultVal || '（還原預設）',
          });
        } else {
          unchangedCount += 1;
        }
        continue;
      }

      if (nextVal === currentVal) {
        unchangedCount += 1;
        continue;
      }

      textChanges.push({
        key,
        label: catalogItem ? `${catalogItem.section}｜${catalogItem.label}` : key,
        before: currentVal,
        after: nextVal,
      });
    }

    return {
      ok: errors.length === 0,
      kind: 'texts',
      textChanges,
      resetTextKeys,
      puzzleChanges: [],
      unchangedCount,
      errors,
    };
  }

  const slugIdx = findColumnIndex(headers, ['內部代碼(slug)', 'slug']);
  const codeIdx = findColumnIndex(headers, ['No.', 'No', '題號(code)', '題號', 'code']);
  const titleIdx = findColumnIndex(headers, ['名稱', '任務標題', 'title']);
  if (titleIdx >= 0 && (slugIdx >= 0 || codeIdx >= 0)) {
    const lookupIdx = findColumnIndex(headers, ['Code', '入場碼', '掃碼短碼(lookupCode)', 'lookupCode']);
    const stageIdx = findColumnIndex(headers, ['階段', '回合(stage)', 'stage']);
    const catIdx = findColumnIndex(headers, ['分類(category)', 'category']);
    const twistIdx = findColumnIndex(headers, ['下半場限定(Y/N)', 'requiresTwist']);
    const durIdx = findColumnIndex(headers, ['限時秒數', 'durationSec']);
    const subIdx = findColumnIndex(headers, ['副標題', 'subtitle']);
    const introIdx = findColumnIndex(headers, ['導入', '導入故事', 'intro', 'introText']);
    const contentIdx = findColumnIndex(headers, ['內容', '操作備忘', '題幹故事', 'content', 'prompt']);
    const clueIdx = findColumnIndex(headers, ['解謎後線索', '通關線索', '線索', 'postSolveClue']);
    const placeholderIdx = findColumnIndex(headers, ['輸入提示', 'answerPlaceholder']);
    const rewardIdx = findColumnIndex(headers, ['通關獎勵文字', 'rewardText']);
    const answersIdx = findColumnIndex(headers, ['可接受答案(以|分隔)', 'acceptedAnswers']);
    const hintIdx = findColumnIndex(headers, ['GM提示', 'hint']);
    const gmNoteIdx = findColumnIndex(headers, ['GM速查備註', 'gmQuickAnswer']);

    const puzzleChanges: CsvImportPreview['puzzleChanges'] = [];
    const errors: string[] = [];
    let unchangedCount = 0;

    for (let i = 1; i < rows.length; i += 1) {
      const r = rows[i];
      const rawSlug = slugIdx >= 0 ? (r[slugIdx] ?? '').trim().toLowerCase() : '';
      const rawNo = codeIdx >= 0 ? (r[codeIdx] ?? '').trim() : '';
      if (!rawSlug && !rawNo) continue;

      const slug = rawSlug || resolvePuzzleSlugFromNo(rawNo) || '';
      const webBase = slug ? PUZZLE_REGISTRY.find((p) => p.slug === slug) : undefined;
      const physBase = slug ? PHYSICAL_PUZZLES.find((p) => p.slug === slug) : undefined;
      if (!webBase && !physBase) {
        errors.push(
          `第 ${i + 1} 行：找不到任務「${rawSlug || rawNo}」（請檢查 No. 或 slug 是否正確）。`,
        );
        continue;
      }

      const existingPub = publicState.puzzles[slug];
      const existingStaff = staffState.puzzles[slug];

      const durRaw = durIdx >= 0 ? (r[durIdx] ?? '').trim() : '';
      let durationSec: number | undefined;
      if (durRaw) {
        const parsedDur = Number(durRaw);
        if (!Number.isFinite(parsedDur) || parsedDur < 60 || parsedDur > 3600) {
          errors.push(`第 ${i + 1} 行（${slug}）：限時秒數須介乎 60 至 3600 秒。`);
          continue;
        }
        durationSec = Math.floor(parsedDur);
      }

      const twistFlag = twistIdx >= 0 ? parseBooleanFlag(r[twistIdx] ?? '') : undefined;
      const rawAnswers = answersIdx >= 0 ? (r[answersIdx] ?? '').trim() : '';
      const acceptedAnswers = rawAnswers
        ? rawAnswers
            .split(/[|｜]/)
            .map((a) => a.trim())
            .filter(Boolean)
        : undefined;

      const rawStage = stageIdx >= 0 ? (r[stageIdx] ?? '').trim() : '';
      const stageVal = physBase && rawStage ? normalizeImportStageForPhysical(rawStage) : rawStage;
      if (physBase && stageVal && !VALID_STAGES.has(stageVal as PhysicalPuzzleDef['stage'])) {
        errors.push(`第 ${i + 1} 行（${slug}）：實體題階段須為 1–4 或 R1–R4。`);
        continue;
      }
      const catVal = catIdx >= 0 ? (r[catIdx] ?? '').trim() : '';
      if (physBase && catVal && !VALID_CATEGORIES.has(catVal as PhysicalPuzzleDef['category'])) {
        errors.push(
          `第 ${i + 1} 行（${slug}）：分類須為 失落村史 / 憶念迴響 / 遁逃構想 / 願力匯聚 / 極地黑匣 / 秘寶密令 / 監獄字謎。`,
        );
        continue;
      }

      if (physBase) {
        const cur = resolvePhysicalPuzzle(physBase, publicState, staffState);
        const ov: PuzzleOverrideInput = {};
        const changedFields: string[] = [];

        if (codeIdx >= 0) {
          const nextCode = (r[codeIdx] ?? '').trim();
          if (nextCode && nextCode !== physBase.code) ov.code = nextCode;
          if (nextCode && nextCode !== cur.code) changedFields.push('No.');
        } else if (existingPub?.code) {
          ov.code = existingPub.code;
        }

        if (lookupIdx >= 0) {
          const nextLookup = (r[lookupIdx] ?? '').trim().toUpperCase();
          if (nextLookup && nextLookup !== physBase.lookupCode) ov.lookupCode = nextLookup;
          if (nextLookup && nextLookup !== cur.lookupCode) changedFields.push('Code');
        } else if (existingPub?.lookupCode) {
          ov.lookupCode = existingPub.lookupCode;
        }

        if (stageIdx >= 0) {
          if (stageVal && stageVal !== physBase.stage) ov.stage = stageVal;
          if (stageVal && stageVal !== cur.stage) changedFields.push('階段');
        } else if (existingPub?.stage) {
          ov.stage = existingPub.stage;
        }

        if (catIdx >= 0) {
          if (catVal && catVal !== physBase.category) ov.category = catVal;
          if (catVal && catVal !== cur.category) changedFields.push('分類');
        } else if (existingPub?.category) {
          ov.category = existingPub.category;
        }

        const nextTitle = (r[titleIdx] ?? '').trim();
        if (nextTitle && nextTitle !== physBase.title) ov.title = nextTitle;
        if (nextTitle && nextTitle !== cur.title) changedFields.push('名稱');

        if (subIdx >= 0) {
          const nextSub = (r[subIdx] ?? '').trim();
          const nextLookupEff = ov.lookupCode || physBase.lookupCode;
          const defaultSub = physBase.directComplete
            ? `全流程測試任務・編號 ${nextLookupEff}`
            : `實體題紙作答・編號 ${nextLookupEff}`;
          if (nextSub && nextSub !== defaultSub) ov.subtitle = nextSub;
          if (nextSub && nextSub !== cur.subtitle) changedFields.push('副標題');
        } else if (existingPub?.subtitle) {
          ov.subtitle = existingPub.subtitle;
        }

        if (introIdx >= 0) {
          const nextIntro = (r[introIdx] ?? '').trim();
          const defaultIntro = (physBase.introText ?? '').trim();
          if (nextIntro && nextIntro !== defaultIntro) ov.introText = nextIntro;
          if (nextIntro !== cur.rawIntro.trim()) changedFields.push('導入');
        } else if (existingPub?.introText) {
          ov.introText = existingPub.introText;
        }

        if (contentIdx >= 0) {
          const nextContent = (r[contentIdx] ?? '').trim();
          if (nextContent && nextContent !== physBase.prompt.trim()) ov.contentText = nextContent;
          if (nextContent && nextContent !== cur.rawContent.trim()) changedFields.push('內容');
        } else {
          if (existingPub?.contentText) ov.contentText = existingPub.contentText;
          else if (existingPub?.prompt) ov.prompt = existingPub.prompt;
        }

        if (clueIdx >= 0) {
          const nextClue = (r[clueIdx] ?? '').trim();
          const defaultClue = (physBase.postSolveClue ?? '').trim();
          if (nextClue && nextClue !== defaultClue) ov.postSolveClue = nextClue;
          if (nextClue !== cur.postSolveClue.trim()) changedFields.push('解謎後線索');
        } else if (existingPub?.postSolveClue) {
          ov.postSolveClue = existingPub.postSolveClue;
        }

        if (placeholderIdx >= 0) {
          const nextPlaceholder = (r[placeholderIdx] ?? '').trim();
          if (nextPlaceholder && nextPlaceholder !== physBase.answerPlaceholder) {
            ov.answerPlaceholder = nextPlaceholder;
          }
          if (nextPlaceholder && nextPlaceholder !== cur.answerPlaceholder) {
            changedFields.push('輸入提示');
          }
        } else if (existingPub?.answerPlaceholder) {
          ov.answerPlaceholder = existingPub.answerPlaceholder;
        }

        if (rewardIdx >= 0) {
          const nextReward = (r[rewardIdx] ?? '').trim();
          if (nextReward) ov.rewardText = nextReward;
          if (nextReward !== (cur.customRewardText ?? '')) changedFields.push('獎勵');
        } else if (existingPub?.rewardText) {
          ov.rewardText = existingPub.rewardText;
        }

        if (durIdx >= 0) {
          if (durationSec !== undefined && durationSec !== physBase.durationSec) {
            ov.durationSec = durationSec;
          }
          if (durationSec !== undefined && durationSec !== cur.durationSec) changedFields.push('秒數');
        } else if (existingPub?.durationSec !== undefined) {
          ov.durationSec = existingPub.durationSec;
        }

        if (twistIdx >= 0) {
          const defaultTwist = isPostTwistPuzzleSlug(physBase.slug);
          if (twistFlag !== undefined && twistFlag !== defaultTwist) {
            ov.requiresTwist = twistFlag;
          }
          if (twistFlag !== undefined && twistFlag !== cur.requiresTwist) {
            changedFields.push('下半場限制');
          }
        } else if (typeof existingPub?.requiresTwist === 'boolean') {
          ov.requiresTwist = existingPub.requiresTwist;
        }

        if (answersIdx >= 0) {
          if (acceptedAnswers && acceptedAnswers.length > 0) {
            const sameDefault =
              acceptedAnswers.join('|') === physBase.acceptedAnswers.join('|');
            if (!sameDefault) ov.acceptedAnswers = acceptedAnswers;
            if (acceptedAnswers.join('|') !== cur.acceptedAnswers.join('|')) {
              changedFields.push('答案');
            }
          }
        } else if (existingStaff?.acceptedAnswers && existingStaff.acceptedAnswers.length > 0) {
          ov.acceptedAnswers = existingStaff.acceptedAnswers;
        }

        if (hintIdx >= 0) {
          const nextHint = (r[hintIdx] ?? '').trim();
          if (nextHint && nextHint !== physBase.hint) ov.hint = nextHint;
          if (nextHint && nextHint !== cur.hint) changedFields.push('GM提示');
        } else if (existingStaff?.hint) {
          ov.hint = existingStaff.hint;
        }

        if (changedFields.length === 0) {
          unchangedCount += 1;
          continue;
        }

        const hasOv = Object.keys(ov).length > 0;
        puzzleChanges.push({
          slug,
          label: `${ov.code || cur.code}・${nextTitle || cur.title}`,
          summary: hasOv ? `更新：${changedFields.join('、')}` : '還原預設內容',
          override: hasOv ? ov : null,
        });
      } else if (webBase) {
        const cur = resolveWebPuzzleMeta(webBase, publicState, staffState);
        const ov: PuzzleOverrideInput = {};
        const changedFields: string[] = [];

        if (codeIdx >= 0) {
          const nextCode = (r[codeIdx] ?? '').trim();
          if (nextCode && nextCode !== webBase.code) ov.code = nextCode;
          if (nextCode && nextCode !== cur.code) changedFields.push('No.');
        } else if (existingPub?.code) {
          ov.code = existingPub.code;
        }

        const defaultLookup = (webBase.lookupCode || webBase.slug).toUpperCase();
        if (lookupIdx >= 0) {
          const nextLookup = (r[lookupIdx] ?? '').trim().toUpperCase();
          if (nextLookup && nextLookup !== defaultLookup) ov.lookupCode = nextLookup;
          if (nextLookup && nextLookup !== cur.lookupCode) changedFields.push('Code');
        } else if (existingPub?.lookupCode) {
          ov.lookupCode = existingPub.lookupCode;
        }

        if (stageIdx >= 0) {
          const webStageVal = rawStage ? normalizeImportStageForWeb(rawStage) : '';
          if (webStageVal && webStageVal !== webBase.stage) ov.stage = webStageVal;
          if (webStageVal && webStageVal !== cur.stage) changedFields.push('階段');
        } else if (existingPub?.stage) {
          ov.stage = existingPub.stage;
        }

        if (catIdx >= 0) {
          if (catVal && ['遁逃構想', '願力匯聚', '憶念迴響', '失落村史'].includes(catVal)) {
            if (catVal !== webBase.category) ov.category = catVal;
            if (catVal !== cur.category) changedFields.push('分類');
          }
        } else if (existingPub?.category) {
          ov.category = existingPub.category;
        }

        const nextTitle = (r[titleIdx] ?? '').trim();
        if (nextTitle && nextTitle !== webBase.title) ov.title = nextTitle;
        if (nextTitle && nextTitle !== cur.title) changedFields.push('名稱');

        if (subIdx >= 0) {
          const nextSub = (r[subIdx] ?? '').trim();
          if (nextSub && nextSub !== webBase.subtitle) ov.subtitle = nextSub;
          if (nextSub && nextSub !== cur.subtitle) changedFields.push('副標題');
        } else if (existingPub?.subtitle) {
          ov.subtitle = existingPub.subtitle;
        }

        const defaultRawIntro = (
          webBase.introHeading ? `${webBase.introHeading}\n${webBase.introText}` : webBase.introText
        ).trim();
        if (introIdx >= 0) {
          const nextIntro = (r[introIdx] ?? '').trim();
          if (nextIntro && nextIntro !== defaultRawIntro) ov.introText = nextIntro;
          if (nextIntro && nextIntro !== cur.rawIntro.trim()) changedFields.push('導入');
        } else if (existingPub?.introText) {
          ov.introText = existingPub.introText;
        }

        const defaultRawContent = `${webBase.rulesHeading || '【作答規則】'}\n${webBase.rulesBullets
          .map((b) => `• ${b}`)
          .join('\n')}`.trim();
        if (contentIdx >= 0) {
          const nextContent = (r[contentIdx] ?? '').trim();
          if (nextContent && nextContent !== defaultRawContent) ov.contentText = nextContent;
          if (nextContent && nextContent !== cur.rawContent.trim()) changedFields.push('內容');
        } else if (existingPub?.contentText) {
          ov.contentText = existingPub.contentText;
        }

        if (clueIdx >= 0) {
          const nextClue = (r[clueIdx] ?? '').trim();
          const defaultClue = (webBase.postSolveClue ?? '').trim();
          if (nextClue && nextClue !== defaultClue) ov.postSolveClue = nextClue;
          if (nextClue !== cur.postSolveClue.trim()) changedFields.push('解謎後線索');
        } else if (existingPub?.postSolveClue) {
          ov.postSolveClue = existingPub.postSolveClue;
        }

        if (rewardIdx >= 0) {
          const nextReward = (r[rewardIdx] ?? '').trim();
          if (nextReward && nextReward !== webBase.rewardText) ov.rewardText = nextReward;
          if (nextReward && nextReward !== cur.rewardText) changedFields.push('獎勵');
        } else if (existingPub?.rewardText) {
          ov.rewardText = existingPub.rewardText;
        }

        if (durIdx >= 0) {
          if (durationSec !== undefined && durationSec !== webBase.durationSec) {
            ov.durationSec = durationSec;
          }
          if (durationSec !== undefined && durationSec !== cur.durationSec) changedFields.push('秒數');
        } else if (existingPub?.durationSec !== undefined) {
          ov.durationSec = existingPub.durationSec;
        }

        if (twistIdx >= 0) {
          const defaultTwist = isPostTwistPuzzleSlug(webBase.slug);
          if (twistFlag !== undefined && twistFlag !== defaultTwist) {
            ov.requiresTwist = twistFlag;
          }
          if (twistFlag !== undefined && twistFlag !== cur.requiresTwist) {
            changedFields.push('下半場限制');
          }
        } else if (typeof existingPub?.requiresTwist === 'boolean') {
          ov.requiresTwist = existingPub.requiresTwist;
        }

        if (gmNoteIdx >= 0) {
          const nextGmNote = (r[gmNoteIdx] ?? '').trim();
          if (nextGmNote && nextGmNote !== webBase.gmQuickAnswer) ov.gmQuickAnswer = nextGmNote;
          if (nextGmNote && nextGmNote !== cur.gmQuickAnswer) changedFields.push('GM速查');
        } else if (existingStaff?.gmQuickAnswer) {
          ov.gmQuickAnswer = existingStaff.gmQuickAnswer;
        }

        if (changedFields.length === 0) {
          unchangedCount += 1;
          continue;
        }

        const hasOv = Object.keys(ov).length > 0;
        puzzleChanges.push({
          slug,
          label: `${ov.code || cur.code}・${nextTitle || cur.title}`,
          summary: hasOv ? `更新：${changedFields.join('、')}` : '還原預設內容',
          override: hasOv ? ov : null,
        });
      }
    }

    return {
      ok: errors.length === 0,
      kind: 'missions',
      textChanges: [],
      resetTextKeys: [],
      puzzleChanges,
      unchangedCount,
      errors,
    };
  }

  return {
    ok: false,
    kind: 'unknown',
    textChanges: [],
    resetTextKeys: [],
    puzzleChanges: [],
    unchangedCount: 0,
    errors: [
      '無法辨識欄位格式，請直接貼上包含「No. / 階段 / 名稱 / 導入 / 內容 / 解謎後線索 / Code」的 Excel 表格，或使用系統匯出的 CSV 範本（保留第一行標題列）。',
    ],
  };
}
