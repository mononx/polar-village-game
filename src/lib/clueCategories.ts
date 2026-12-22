import { TEST_TASK_T000_ID, type PlayerUnlockedClue } from './personalPlot';

export type ClueCategoryKey = 'KEY' | 'BOX' | 'BLK' | 'HIS' | 'ESC' | 'ID' | 'WSH';
export type ClueBucketKey = ClueCategoryKey | 'TEST';

export interface ClueCategoryMeta {
  key: ClueCategoryKey;
  title: string;
  shortLabel: string;
  badgePrefix: string;
  mysteryQuote?: string;
}

export const BLACKBOX_MYSTERY_QUOTE =
  '「黑匣之中封存著不為人知的密語——唯有在『鑰匙印記之處』，方能解開其中的真相。」';

export const CLUE_CATEGORIES: readonly ClueCategoryMeta[] = [
  {
    key: 'KEY',
    title: '命運樞紐（關鍵）',
    shortLabel: '命運樞紐',
    badgePrefix: 'KEY',
  },
  {
    key: 'BOX',
    title: '秘寶密令（難題）',
    shortLabel: '秘寶密令',
    badgePrefix: 'BOX',
  },
  {
    key: 'BLK',
    title: '極地黑匣（鎖匙）',
    shortLabel: '極地黑匣',
    badgePrefix: 'BLK',
    mysteryQuote: BLACKBOX_MYSTERY_QUOTE,
  },
  {
    key: 'HIS',
    title: '失落村史（劇情）',
    shortLabel: '失落村史',
    badgePrefix: 'HIS',
  },
  {
    key: 'ESC',
    title: '遁逃構想（部件）',
    shortLabel: '遁逃構想',
    badgePrefix: 'ESC',
  },
  {
    key: 'ID',
    title: '憶念迴響（身份）',
    shortLabel: '憶念迴響',
    badgePrefix: 'ID',
  },
  {
    key: 'WSH',
    title: '願力匯聚（願力）',
    shortLabel: '願力匯聚',
    badgePrefix: 'WSH',
  },
];

export const TEST_CLUE_BUCKET_META = {
  key: 'TEST' as const,
  title: '測試任務（T000）',
  shortLabel: '測試任務',
  badgePrefix: 'T000',
};

const VALID_PREFIX_SET = new Set<ClueCategoryKey>([
  'KEY',
  'BOX',
  'BLK',
  'HIS',
  'ESC',
  'ID',
  'WSH',
]);

const LEADING_PREFIX_RE =
  /^(?:[\s【\[（(#「『]+)?(KEY|BOX|BLK|HIS|ESC|ID|WSH)(?=$|[\d\-_.:：·・/\s】\]）)「『」』]|R[1-4](?=$|[\d\-_.:：·・/\s】\]）)]))/;

const EMBEDDED_PREFIX_RE =
  /(?:^|[\s：:｜|【\[（(·・/])(KEY|BOX|BLK|HIS|ESC|ID|WSH)(?=[\-_.\s]?(?:\d|R[1-4](?=$|[\d\-_.:：·・/\s】\]）)]))|(?=$|[\s\-_.:：·・/】\]）)]))/;

function normalizeText(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/\u3000/g, ' ')
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .trim()
    .toUpperCase();
}

function matchCodePrefix(raw?: string): ClueCategoryKey | null {
  const norm = normalizeText(raw);
  if (!norm) return null;

  const lead = norm.match(LEADING_PREFIX_RE);
  if (lead?.[1] && VALID_PREFIX_SET.has(lead[1] as ClueCategoryKey)) {
    return lead[1] as ClueCategoryKey;
  }

  const embedded = norm.match(EMBEDDED_PREFIX_RE);
  if (embedded?.[1] && VALID_PREFIX_SET.has(embedded[1] as ClueCategoryKey)) {
    return embedded[1] as ClueCategoryKey;
  }

  return null;
}

function matchCategoryKeyword(raw?: string): ClueCategoryKey | null {
  const fromPrefix = matchCodePrefix(raw);
  if (fromPrefix) return fromPrefix;

  const norm = normalizeText(raw);
  if (!norm) return null;

  // Explicit Chinese titles / keywords
  if (norm.includes('命運樞紐') || norm.includes('關鍵')) return 'KEY';
  if (norm.includes('秘寶密令') || norm.includes('難題')) return 'BOX';
  if (norm.includes('極地黑匣') || norm.includes('黑匣') || norm.includes('鎖匙')) return 'BLK';
  if (norm.includes('失落村史') || norm.includes('劇情')) return 'HIS';
  if (norm.includes('遁逃構想') || norm.includes('部件')) return 'ESC';
  if (norm.includes('憶念迴響') || norm.includes('身份')) return 'ID';
  if (norm.includes('願力匯聚') || norm.includes('願力')) return 'WSH';

  // Legacy puzzle slugs, Chinese round labels & lookup codes
  if (/^SHI-R[1-4]-/.test(norm) || /^[史失]\s*R?[1-4]/.test(norm) || /^S[1-4]0\d\b/.test(norm)) {
    return 'HIS';
  }
  if (/^TAO-R[1-4]-/.test(norm) || /^逃\s*R?[1-4]/.test(norm) || /^T[1-4]0\d\b/.test(norm)) {
    return 'ESC';
  }
  if (/^YI-R[1-4]-/.test(norm) || /^憶\s*R?[1-4]/.test(norm) || /^Y[1-4]0\d\b/.test(norm)) {
    return 'ID';
  }
  if (/^YUAN-R[1-4]-/.test(norm) || /^願\s*R?[1-4]/.test(norm) || /^W[1-4]0\d\b/.test(norm)) {
    return 'WSH';
  }
  if (/^BLK-?0?\d/.test(norm) || /^極\s*0?\d/.test(norm)) {
    return 'BLK';
  }
  if (/^BOX-?0?\d/.test(norm) || /^寶\s*0?\d/.test(norm)) {
    return 'BOX';
  }

  return null;
}

export type ClassifiableClue = Pick<
  PlayerUnlockedClue,
  'missionId' | 'missionTitle' | 'clueTitle' | 'clueTag'
> & {
  category?: string;
};

export function classifyClueCategory(clue: ClassifiableClue): ClueBucketKey {
  if (clue.missionId.trim().toLowerCase() === TEST_TASK_T000_ID) {
    return 'TEST';
  }

  if (clue.category && clue.category.trim()) {
    const fromExplicitCategory = matchCategoryKeyword(clue.category);
    if (fromExplicitCategory) return fromExplicitCategory;
  }

  const fromPrefix =
    matchCodePrefix(clue.missionId) ??
    matchCodePrefix(clue.missionTitle) ??
    matchCodePrefix(clue.clueTitle) ??
    matchCodePrefix(clue.clueTag);
  if (fromPrefix) return fromPrefix;

  const fromTagKeyword = matchCategoryKeyword(clue.clueTag);
  if (fromTagKeyword) return fromTagKeyword;

  const fromLegacyOrKeyword =
    matchCategoryKeyword(clue.missionId) ??
    matchCategoryKeyword(clue.missionTitle) ??
    matchCategoryKeyword(clue.clueTitle);
  if (fromLegacyOrKeyword) return fromLegacyOrKeyword;

  return 'HIS';
}

export function groupUnlockedCluesByCategory(
  clues: readonly PlayerUnlockedClue[],
): Record<ClueBucketKey, PlayerUnlockedClue[]> {
  const buckets: Record<ClueBucketKey, PlayerUnlockedClue[]> = {
    KEY: [],
    BOX: [],
    BLK: [],
    HIS: [],
    ESC: [],
    ID: [],
    WSH: [],
    TEST: [],
  };

  for (const clue of clues) {
    const bucket = classifyClueCategory(clue);
    buckets[bucket].push(clue);
  }

  return buckets;
}
