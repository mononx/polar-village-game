import { PUZZLE_REGISTRY } from '../puzzles/registry';

export interface AutoClueReward {
  missionId: string;
  missionTitle: string;
  clueTitle: string;
  clueBody: string;
  clueTag: string;
}

export interface PhysicalPuzzleDef {
  slug: string;
  code: string;
  lookupCode: string;
  stage: 'R1' | 'R2' | 'R3' | 'R4';
  category: '失落村史' | '憶念迴響' | '遁逃構想' | '願力匯聚';
  title: string;
  prompt: string;
  answerPlaceholder: string;
  acceptedAnswers: string[];
  durationSec: number;
  hint: string;
  directComplete?: boolean;
  autoClue?: AutoClueReward;
}

/**
 * Physical A4 laminated puzzle verification definitions for 《聖誕極地山村》.
 * Players scan the QR code or enter the lookup code from the laminated sheet,
 * run the unified 5-minute anti-F5 timer, submit their physical-sheet answer,
 * and present the live GM reward-redemption & claim-stamp screen to staff.
 */
export const PHYSICAL_PUZZLES: PhysicalPuzzleDef[] = [
  {
    slug: 't000',
    code: 'T000',
    lookupCode: 'T000',
    stage: 'R1',
    category: '失落村史',
    title: '測試任務（全流程驗證）',
    prompt:
      '【全流程測試任務】此為系統測試專用題目，無須現場解謎。確認綁定臨時村民證與參加者名稱後點擊下方「完成任務」，系統將自動把測試線索寫入 Firebase 線索庫並跳轉兌獎畫面。',
    answerPlaceholder: '輸入 T000 或 PASS 快速通過',
    acceptedAnswers: ['T000', 'PASS', '完成任務'],
    durationSec: 300,
    hint: '點擊下方「完成任務」按鈕或輸入 T000 即可完成全流程測試。',
    directComplete: true,
    autoClue: {
      missionId: 't000',
      missionTitle: 'T000・測試任務（全流程驗證）',
      clueTitle: '測試線索：極地雪印認證（T000）',
      clueBody:
        '【全流程測試完成】你已透過任務 T000 自動解鎖此筆測試線索，並已同步寫入個人 Firebase 線索庫。請向現場 GM 出示任務完成兌獎畫面進行核銷領獎。',
      clueTag: '測試線索',
    },
  },
  {
    slug: 'shi-r1-1',
    code: '史 R1.1',
    lookupCode: 'S101',
    stage: 'R1',
    category: '失落村史',
    title: '炎公畫中字',
    prompt: '細看「炎公雪具」舊掛畫中白鬚與帽簷暗藏的筆畫，拼出畫中暗藏之字詞並輸入下方核對。',
    answerPlaceholder: '輸入畫中暗藏字詞',
    acceptedAnswers: ['炎公', '炎', '炎公雪具'],
    durationSec: 300,
    hint: '將白鬚上下兩組火焰紋拆開再疊看，留意「炎公」二字。',
  },
  {
    slug: 'shi-r2-1',
    code: '史 R2.1',
    lookupCode: 'S201',
    stage: 'R2',
    category: '失落村史',
    title: '鐘樓古碑',
    prompt: '對照實體題紙上的山村鐘樓石碑拓印，推算出封雪之夜的關鍵四位數字日期。',
    answerPlaceholder: '輸入 4 位數字日期',
    acceptedAnswers: ['1225', '聖誕夜', '平安夜'],
    durationSec: 300,
    hint: '將碑文左右殘缺羅馬數字依月份與日子順序合併。',
  },
  {
    slug: 'shi-r3-1',
    code: '史 R3.1',
    lookupCode: 'S301',
    stage: 'R3',
    category: '失落村史',
    title: '封雪村誌',
    prompt: '根據實體題紙上的舊村誌索引與門牌殘片，找出極地山村補給商號所在的房號。',
    answerPlaceholder: '輸入房號或商號名稱',
    acceptedAnswers: ['202', '龐萬倫202', '炎公雪具'],
    durationSec: 300,
    hint: '對照山村地圖上崇基湖畔商號的房間編號（3 位數字）。',
  },
  {
    slug: 'shi-r4-1',
    code: '史 R4.1',
    lookupCode: 'S401',
    stage: 'R4',
    category: '失落村史',
    title: '星門密錄',
    prompt: '依據實體題紙上的山村終端卷宗編號，解讀底層禁室的最終門號代碼。',
    answerPlaceholder: '輸入 3 位門號或代號',
    acceptedAnswers: ['330', 'INNO330', '大學站'],
    durationSec: 300,
    hint: '留意大學站旁反省室所在的建築與房間編號。',
  },
  {
    slug: 'yi-r1-2',
    code: '憶 R1.2',
    lookupCode: 'Y102',
    stage: 'R1',
    category: '憶念迴響',
    title: '雪地殘印',
    prompt: '閱讀實體題紙上的剪報殘頁與足跡圖譜，寫出該名被圍獵的傳說盜賊名號。',
    answerPlaceholder: '輸入剪報中的人物名稱',
    acceptedAnswers: ['羅賓', 'ROBIN', '紅毛飛鳥'],
    durationSec: 300,
    hint: '留意舊報紙內文中反覆提及的紅毛飛鳥盜賊名字。',
  },
  {
    slug: 'yi-r2-1',
    code: '憶 R2.1',
    lookupCode: 'Y201',
    stage: 'R2',
    category: '憶念迴響',
    title: '鐘響回聲',
    prompt: '按照實體題紙上的雪夜鐘聲節拍與回音規律，推算出三組重音對應的三位密碼。',
    answerPlaceholder: '輸入 3 位數字密碼',
    acceptedAnswers: ['369', '0369'],
    durationSec: 300,
    hint: '數算每段節拍中大鐘響起的次數，依序由左至右排列。',
  },
  {
    slug: 'tao-r2-1',
    code: '逃 R2.1',
    lookupCode: 'T201',
    stage: 'R2',
    category: '遁逃構想',
    title: '索道齒輪',
    prompt: '觀察實體題紙上的山道絞盤齒輪咬合圖，計出啟動煞車鎖所需的四位刻度代碼。',
    answerPlaceholder: '輸入 4 位刻度數字',
    acceptedAnswers: ['4826', '48-26'],
    durationSec: 300,
    hint: '相鄰咬合齒輪轉向相反，由主動輪依齒數比順推至末輪。',
  },
  {
    slug: 'tao-r3-1',
    code: '逃 R3.1',
    lookupCode: 'T301',
    stage: 'R3',
    category: '遁逃構想',
    title: '風雪航向',
    prompt: '結合實體題紙的極地風向玫瑰圖與羅盤偏角修正，輸入正確的突圍航向代號。',
    answerPlaceholder: '輸入航向或方位代號',
    acceptedAnswers: ['NORTH', 'N35', '正北'],
    durationSec: 300,
    hint: '抵銷側風偏角後，確認羅盤指針最終鎖定的方位。',
  },
  {
    slug: 'yuan-r4-2',
    code: '願 R4.2',
    lookupCode: 'W402',
    stage: 'R4',
    category: '願力匯聚',
    title: '極光星陣',
    prompt: '對照實體題紙上的極光折射星圖，依星等連線順序讀出高階願力寶庫的四位密鑰。',
    answerPlaceholder: '輸入 4 位密鑰或代號',
    acceptedAnswers: ['7319', 'AURORA'],
    durationSec: 300,
    hint: '由最亮的一等星連至四等星，折線穿過的數字即為答案。',
  },
  {
    slug: 'yuan-r4-3',
    code: '願 R4.3',
    lookupCode: 'W403',
    stage: 'R4',
    category: '願力匯聚',
    title: '終焉鐘聲',
    prompt: '解讀實體題紙上最後一道極地鐘樓樂譜暗碼，輸入四位終局解封數字。',
    answerPlaceholder: '輸入 4 位終局密鑰',
    acceptedAnswers: ['2412', 'POLAR'],
    durationSec: 300,
    hint: '將每小節休止符前後的音符時值相加，得出四組數字。',
  },
];

function toHalfWidth(str: string): string {
  return str
    .replace(/\u3000/g, ' ')
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

function normalizeAnswer(raw: string): string {
  return toHalfWidth(raw).replace(/\s+/g, '').toUpperCase();
}

export function extractTaskCodeFromScan(raw: string): string {
  let s = toHalfWidth(raw).trim();
  if (!s) return '';

  const hashIdx = s.indexOf('#');
  if (hashIdx >= 0) {
    let hashPart = s.slice(hashIdx);
    const qInHash = hashPart.indexOf('?');
    if (qInHash >= 0) {
      hashPart = hashPart.slice(0, qInHash);
    }
    const routeMatch = hashPart.match(/^#?\/?(?:p|q|claim|awaken)\/([^/?#]+)/i);
    if (routeMatch?.[1]) {
      try {
        return decodeURIComponent(routeMatch[1]).trim();
      } catch {
        return routeMatch[1].trim();
      }
    }
    return hashPart.replace(/^#?\/?/, '').replace(/\/+$/, '').trim();
  }

  const queryIdx = s.indexOf('?');
  if (queryIdx >= 0) {
    try {
      const params = new URLSearchParams(s.slice(queryIdx + 1));
      const paramCode =
        params.get('code') || params.get('task') || params.get('puzzle') || params.get('id');
      if (paramCode && paramCode.trim()) {
        return paramCode.trim();
      }
    } catch {
      // fall through
    }
    s = s.slice(0, queryIdx).trim();
  }

  return s.replace(/\/+$/, '').trim();
}

function normalizeCodeStrict(raw: string): string {
  const extracted = extractTaskCodeFromScan(raw);
  return toHalfWidth(extracted)
    .replace(/^#?\/?(?:p|q|claim|awaken)\//i, '')
    .replace(/\s+/g, '')
    .toUpperCase();
}

function normalizeCodeLoose(raw: string): string {
  return normalizeCodeStrict(raw).replace(/[-._·・/#]/g, '');
}

export function isPostTwistPuzzleSlug(slug: string): boolean {
  return /^yuan-r[34]-/i.test(slug.trim());
}

export function getPhysicalPuzzle(slug: string): PhysicalPuzzleDef | undefined {
  const clean = slug.trim().toLowerCase();
  return PHYSICAL_PUZZLES.find(
    (p) => p.slug === clean || p.lookupCode.toLowerCase() === clean,
  );
}

export function verifyPhysicalAnswer(puzzle: PhysicalPuzzleDef, input: string): boolean {
  const norm = normalizeAnswer(input);
  if (!norm) return false;
  return puzzle.acceptedAnswers.some((ans) => normalizeAnswer(ans) === norm);
}

export function findPuzzleRouteByCode(rawInput: string): { route: string; label: string } | null {
  const strict = normalizeCodeStrict(rawInput);
  if (!strict) return null;
  const loose = normalizeCodeLoose(rawInput);

  for (const p of PUZZLE_REGISTRY) {
    const slugStrict = normalizeCodeStrict(p.slug);
    const codeStrict = normalizeCodeStrict(p.code);
    const slugLoose = normalizeCodeLoose(p.slug);
    const codeLoose = normalizeCodeLoose(p.code);
    const shortNoR = codeLoose.replace(/R/g, '');
    if (
      strict === slugStrict ||
      strict === codeStrict ||
      loose === slugLoose ||
      loose === codeLoose ||
      loose === shortNoR
    ) {
      return { route: `#/p/${p.slug}`, label: `${p.code}・${p.title}` };
    }
  }

  for (const p of PHYSICAL_PUZZLES) {
    const slugStrict = normalizeCodeStrict(p.slug);
    const lookupStrict = normalizeCodeStrict(p.lookupCode);
    const codeStrict = normalizeCodeStrict(p.code);
    const slugLoose = normalizeCodeLoose(p.slug);
    const lookupLoose = normalizeCodeLoose(p.lookupCode);
    const codeLoose = normalizeCodeLoose(p.code);
    const shortNoR = codeLoose.replace(/R/g, '');
    if (
      strict === slugStrict ||
      strict === lookupStrict ||
      strict === codeStrict ||
      loose === slugLoose ||
      loose === lookupLoose ||
      loose === codeLoose ||
      loose === shortNoR
    ) {
      return { route: `#/q/${p.slug}`, label: `${p.code}・${p.title}` };
    }
  }

  return null;
}
