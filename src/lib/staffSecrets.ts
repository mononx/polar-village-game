/**
 * Staff-only secrets for 《聖誕極地山村》.
 * IMPORTANT: Import ONLY from lazy-loaded staff pages (e.g. GmDashboardPage.tsx).
 * Never import this module from participant-facing pages or shared bundles.
 */

export const STAFF_TWIST_UNLOCK_TOKEN = 'NORTHSTAR-9206';

export function buildTwistUnlockUrl(): string {
  const base =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';
  return `${base}#/awaken/${STAFF_TWIST_UNLOCK_TOKEN}`;
}
