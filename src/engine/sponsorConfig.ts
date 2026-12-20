import type { RewardCardTier, SponsorConfig } from '../types';

const SPONSOR_FREQUENCY_KEY = 'sixer_sponsor_last_shown_v1';
const SPONSOR_COOLDOWN_MS = 60 * 60 * 1000; // Once per rolling hour or per session

/**
 * Config-driven sponsor definition.
 * Shipped with a dummy placeholder ("Monster29") per user decision;
 * set `DEFAULT_SPONSOR = null` or override via VITE_SIXER_SPONSOR_JSON to swap/disable cleanly.
 */
const DEFAULT_SPONSOR: SponsorConfig = {
  id: 'monster29_demo',
  name: 'Monster29',
  tagline: 'Matchday Energy',
  tiers: ['bronze', 'silver', 'gold', 'icon'],
};

let sessionSponsorShown = false;

export function parseSponsorConfig(rawJson?: string | null): SponsorConfig | null {
  try {
    const candidate: unknown = rawJson ? JSON.parse(rawJson) : DEFAULT_SPONSOR;
    if (!candidate || typeof candidate !== 'object') return null;
    const obj = candidate as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 32) : '';
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 40) : '';
    if (!name || !id) return null;

    const now = Date.now();
    if (typeof obj.activeFrom === 'string' && obj.activeFrom.trim()) {
      const fromMs = Date.parse(obj.activeFrom);
      if (Number.isFinite(fromMs) && now < fromMs) return null;
    }
    if (typeof obj.activeThrough === 'string' && obj.activeThrough.trim()) {
      const throughMs = Date.parse(obj.activeThrough);
      if (Number.isFinite(throughMs) && now > throughMs) return null;
    }

    const validTiers = new Set<RewardCardTier>(['bronze', 'silver', 'gold', 'icon']);
    const tiers = Array.isArray(obj.tiers)
      ? obj.tiers.filter((t): t is RewardCardTier => validTiers.has(t as RewardCardTier))
      : (['bronze', 'silver', 'gold', 'icon'] as RewardCardTier[]);
    if (tiers.length === 0) return null;

    const rawUrl = typeof obj.url === 'string' ? obj.url.trim() : '';
    const url = /^https:\/\//i.test(rawUrl) ? rawUrl : undefined;

    return {
      id,
      name,
      tagline: typeof obj.tagline === 'string' ? obj.tagline.trim().slice(0, 48) : undefined,
      url,
      tiers,
      activeFrom: typeof obj.activeFrom === 'string' ? obj.activeFrom : undefined,
      activeThrough: typeof obj.activeThrough === 'string' ? obj.activeThrough : undefined,
    };
  } catch {
    return null;
  }
}

export function getActiveSponsorForTier(tier: RewardCardTier): SponsorConfig | null {
  const envRaw =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_SIXER_SPONSOR_JSON as string | undefined)
      : undefined;
  const config = parseSponsorConfig(envRaw);
  if (!config || !config.tiers.includes(tier)) return null;
  return config;
}

export function shouldShowSponsorAnticipation(
  tier: RewardCardTier,
  nowMs: number = Date.now()
): SponsorConfig | null {
  const sponsor = getActiveSponsorForTier(tier);
  if (!sponsor) return null;
  if (sessionSponsorShown) return null;

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SPONSOR_FREQUENCY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { id?: string; shownAt?: number };
        if (
          parsed.id === sponsor.id &&
          typeof parsed.shownAt === 'number' &&
          nowMs - parsed.shownAt < SPONSOR_COOLDOWN_MS
        ) {
          return null;
        }
      }
    }
  } catch {
    // Ignore storage errors and allow fallback
  }

  return sponsor;
}

export function markSponsorBeatShown(sponsorId: string, nowMs: number = Date.now()): void {
  sessionSponsorShown = true;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        SPONSOR_FREQUENCY_KEY,
        JSON.stringify({ id: sponsorId, shownAt: nowMs })
      );
    }
  } catch {
    // Ignore storage errors
  }
}

export function resetSponsorSessionForTest(): void {
  sessionSponsorShown = false;
}
