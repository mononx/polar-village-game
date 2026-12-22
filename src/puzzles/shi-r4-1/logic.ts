export const HEARTH_ANSWER = '5379';
export const HEARTH_WHEEL_COUNT = 4;
export const HEARTH_COOLDOWN_MS = 5000;
export const HEARTH_RANK_LABELS = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ'] as const;

export const HEARTH_CLUES = [
  '霧的名次高於霜。',
  '霜的名次緊接在嵐之後（即嵐比霜高 1 名）。',
  '獲得鈴鐺徽章者為第 2 名。',
  '獲得雪花徽章者，比獲得燭火徽章者高 2 名。',
  '獲得松果徽章者，名次低於霜。',
  '第 1 名獲得 5 枚薑餅幣。',
  '嵐的薑餅幣少於霧。',
  '柏的薑餅幣比霜多 2 枚。',
] as const;

export function mod10(n: number): number {
  return ((n % 10) + 10) % 10;
}

export function formatHearthCode(digits: readonly number[]): string {
  return digits.map((d) => String(mod10(Math.round(d)))).join('');
}

export function isCorrectHearthCode(digits: readonly number[]): boolean {
  return formatHearthCode(digits) === HEARTH_ANSWER;
}
