/**
 * Deterministic PRNG (Mulberry32) & salted FNV-1a hashing for
 * zero-backend seeded puzzles, GM PIN verification, and anti-counterfeit cards.
 */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fnv1aHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const GM_SALT = 'POLAR_GM_2026:';
// Precomputed salted FNV-1a hash of the production staff PIN (zero plaintext in source)
export const GM_PIN_HASH = '15206e3a';

export function verifyGmPin(pin: string): boolean {
  return fnv1aHash(`${GM_SALT}${pin.trim()}`) === GM_PIN_HASH;
}

const JAILER_SALT = 'POLAR_JAILER_2026:';
// Precomputed salted FNV-1a hash of the production local Jailer passcode (zero plaintext in source)
export const JAILER_PIN_HASH = 'cb0f26de';

export function verifyJailerPin(pin: string): boolean {
  return fnv1aHash(`${JAILER_SALT}${pin.trim()}`) === JAILER_PIN_HASH;
}

const TWIST_SALT = 'POLAR_TWIST_2026:';
// Precomputed salted FNV-1a hash of the production midgame twist token
export const TWIST_CODE_HASHES = new Set<string>([
  'e996a783',
]);

export function verifyTwistCode(code: string): boolean {
  const normalized = code.trim().toUpperCase();
  return TWIST_CODE_HASHES.has(fnv1aHash(`${TWIST_SALT}${normalized}`));
}

export function randomSeed4(avoidSeed?: number | null): number {
  let s = 1000 + Math.floor(Math.random() * 9000);
  if (avoidSeed && s === avoidSeed) {
    s = s >= 9999 ? 1000 : s + 1;
  }
  return s;
}
