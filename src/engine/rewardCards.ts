import type {
  BallResult,
  BallRuns,
  CategoryFilter,
  DifficultyMode,
  GameMode,
  RewardCardRecord,
  RewardCardStats,
  RewardCardTier,
} from '../types';

export const CARD_ALBUM_SCHEMA_VERSION = 1;
export const CARD_ALBUM_STORAGE_KEY = 'sixer_card_album_v1';
export const CARD_SERIALS_STORAGE_KEY = 'sixer_card_serials_v1';
export const CARD_DAILY_MINT_KEY = 'sixer_card_daily_mint_v1';
export const CARD_ENDLESS_COOLDOWN_KEY = 'sixer_card_endless_cooldown_v1';
export const CARD_TELEMETRY_KEY = 'sixer_card_telemetry_v1';
export const MAX_STORED_CARDS = 250;
export const ENDLESS_TIER_COOLDOWN_MS = 60 * 60 * 1000; // 1 card per rolling hour per tier

export const CARD_TIER_META: Record<
  RewardCardTier,
  {
    tierLabel: string;
    archetypeTitle: string;
    subtitle: string;
    frameBg: string;
    border: string;
    accentText: string;
    glowRgb: string;
    badgeBg: string;
  }
> = {
  icon: {
    tierLabel: 'ICON',
    archetypeTitle: 'The Invincible',
    subtitle: 'Perfect 36/36 or 4+ Sixes',
    frameBg: 'from-[#1B122E] via-[#0F172A] to-[#1A1025]',
    border: 'border-[#A78BFA]/85',
    accentText: 'text-[#DDD6FE]',
    glowRgb: '167, 139, 250',
    badgeBg: 'bg-[#7C3AED]/30 border-[#A78BFA]/65 text-[#EDE9FE]',
  },
  gold: {
    tierLabel: 'GOLD',
    archetypeTitle: 'The Master Blaster',
    subtitle: '2+ Sixes in an Over',
    frameBg: 'from-[#221908] via-[#12161E] to-[#1E1608]',
    border: 'border-[#F59E0B]/80',
    accentText: 'text-[#FDE68A]',
    glowRgb: '245, 158, 11',
    badgeBg: 'bg-[#F59E0B]/20 border-[#F59E0B]/60 text-[#FDE68A]',
  },
  silver: {
    tierLabel: 'SILVER',
    archetypeTitle: 'The Chase Master',
    subtitle: '3+ Boundaries in an Over',
    frameBg: 'from-[#171E29] via-[#0E131A] to-[#161D28]',
    border: 'border-[#CBD5E1]/65',
    accentText: 'text-[#E2E8F0]',
    glowRgb: '203, 213, 225',
    badgeBg: 'bg-[#CBD5E1]/15 border-[#CBD5E1]/45 text-[#F1F5F9]',
  },
  bronze: {
    tierLabel: 'BRONZE',
    archetypeTitle: 'Boundary Striker',
    subtitle: '2 Boundaries in an Over',
    frameBg: 'from-[#21150F] via-[#11141B] to-[#1B120C]',
    border: 'border-[#D97706]/65',
    accentText: 'text-[#FDBA74]',
    glowRgb: '217, 119, 6',
    badgeBg: 'bg-[#D97706]/20 border-[#D97706]/55 text-[#FED7AA]',
  },
};

export interface CardEvaluationInput {
  results: BallResult[];
  mode: GameMode | 'PARTY';
  difficulty: DifficultyMode;
  categoryFilter: CategoryFilter;
  dateKey: string;
  overNumber?: number;
  isArchiveDaily?: boolean;
  wasRestored?: boolean;
  avgAnswerSeconds?: number | null;
  nowMs?: number;
  dailyMintedDateKey?: string | null;
  endlessCooldowns?: Partial<Record<RewardCardTier, number>>;
}

export type CardEvaluationResult =
  | { eligible: true; tier: RewardCardTier; assisted: boolean; stats: RewardCardStats; balls: BallRuns[] }
  | { eligible: false; reason: string };

/**
 * Pure deterministic reward card trigger & anti-farm evaluator.
 *
 * Security / trust note: For local collectible albums, client-side evaluation
 * from live session ball events (never from restored localStorage overs) is
 * sufficient. If cards ever gain tradeable or leaderboard value, minting must
 * move server-side.
 */
export function evaluateOverRewardCard(input: CardEvaluationInput): CardEvaluationResult {
  if (input.wasRestored) {
    return { eligible: false, reason: 'restored_over_excluded' };
  }
  if (input.isArchiveDaily) {
    return { eligible: false, reason: 'archive_replay_excluded' };
  }
  if (!Array.isArray(input.results) || input.results.length !== 6) {
    return { eligible: false, reason: 'incomplete_over' };
  }
  if (input.results.some((r) => r.reason === 'abandoned')) {
    return { eligible: false, reason: 'abandoned_over_excluded' };
  }
  // Endless Nets cards require ODI (25s) or Test Match (15s) — Powerplay (30s) earns nothing
  if (input.mode === 'ENDLESS_NETS' && input.difficulty === 'easy') {
    return { eligible: false, reason: 'slow_pace_excluded' };
  }
  // Daily mode allows at most 1 card per local calendar day
  if (input.mode === 'DAILY_OVER' && input.dailyMintedDateKey === input.dateKey) {
    return { eligible: false, reason: 'daily_already_minted' };
  }

  const balls: BallRuns[] = input.results.map((r) => r.runs);
  const totalRuns = balls.reduce<number>((sum, r) => sum + r, 0);
  const sixesCount = balls.filter((r) => r === 6).length;
  const boundariesCount = balls.filter((r) => r === 4 || r === 6).length;
  const rarestBall = balls.reduce<number>((max, r) => (r > max ? r : max), 0);
  const assisted = input.results.some((r) => Boolean(r.usedDrs));

  let tier: RewardCardTier | null = null;
  if ((totalRuns === 36 || sixesCount >= 4) && !assisted) {
    tier = 'icon';
  } else if (sixesCount >= 2) {
    tier = 'gold';
  } else if (boundariesCount >= 3) {
    tier = 'silver';
  } else if (boundariesCount >= 2) {
    tier = 'bronze';
  }

  if (!tier) {
    return { eligible: false, reason: 'threshold_not_met' };
  }

  // Endless anti-farm: maximum 1 card per rolling hour per tier
  if (input.mode === 'ENDLESS_NETS') {
    const nowMs = input.nowMs ?? Date.now();
    const lastMintedAt = input.endlessCooldowns?.[tier] ?? 0;
    if (lastMintedAt > 0 && nowMs - lastMintedAt < ENDLESS_TIER_COOLDOWN_MS) {
      return { eligible: false, reason: 'endless_tier_cooldown' };
    }
  }

  const spd =
    typeof input.avgAnswerSeconds === 'number' &&
    Number.isFinite(input.avgAnswerSeconds) &&
    input.avgAnswerSeconds > 0
      ? `${input.avgAnswerSeconds.toFixed(1)}s`
      : '—';

  return {
    eligible: true,
    tier,
    assisted,
    balls,
    stats: {
      pow: sixesCount,
      bnd: boundariesCount,
      tot: totalRuns,
      spd,
      rar: rarestBall,
    },
  };
}

export function loadCardAlbum(): RewardCardRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(CARD_ALBUM_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is RewardCardRecord =>
        Boolean(c && typeof c === 'object' && typeof c.id === 'string' && typeof c.tier === 'string')
    );
  } catch {
    return [];
  }
}

function loadCardSerials(): Record<RewardCardTier, number> {
  const base: Record<RewardCardTier, number> = { bronze: 0, silver: 0, gold: 0, icon: 0 };
  try {
    const raw = window.localStorage.getItem(CARD_SERIALS_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<Record<RewardCardTier, number>>;
    return {
      bronze: Math.max(0, Math.floor(parsed.bronze ?? 0)),
      silver: Math.max(0, Math.floor(parsed.silver ?? 0)),
      gold: Math.max(0, Math.floor(parsed.gold ?? 0)),
      icon: Math.max(0, Math.floor(parsed.icon ?? 0)),
    };
  } catch {
    return base;
  }
}

function loadDailyMintedDate(): string | null {
  try {
    return window.localStorage.getItem(CARD_DAILY_MINT_KEY) || null;
  } catch {
    return null;
  }
}

function loadEndlessCooldowns(): Partial<Record<RewardCardTier, number>> {
  try {
    const raw = window.localStorage.getItem(CARD_ENDLESS_COOLDOWN_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<Record<RewardCardTier, number>>) : {};
  } catch {
    return {};
  }
}

export function getCardCountsByTier(cards: RewardCardRecord[]): Record<RewardCardTier, number> {
  const counts: Record<RewardCardTier, number> = { bronze: 0, silver: 0, gold: 0, icon: 0 };
  for (const card of cards) {
    if (card.tier in counts) {
      counts[card.tier] += 1;
    }
  }
  return counts;
}

export interface CardTelemetryState {
  earned: number;
  completed: number;
  skipped: number;
  shared: number;
}

export function loadCardTelemetry(): CardTelemetryState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { earned: 0, completed: 0, skipped: 0, shared: 0 };
    }
    const raw = window.localStorage.getItem(CARD_TELEMETRY_KEY);
    if (!raw) return { earned: 0, completed: 0, skipped: 0, shared: 0 };
    const parsed = JSON.parse(raw) as Partial<CardTelemetryState>;
    return {
      earned: Math.max(0, Math.floor(parsed.earned ?? 0)),
      completed: Math.max(0, Math.floor(parsed.completed ?? 0)),
      skipped: Math.max(0, Math.floor(parsed.skipped ?? 0)),
      shared: Math.max(0, Math.floor(parsed.shared ?? 0)),
    };
  } catch {
    return { earned: 0, completed: 0, skipped: 0, shared: 0 };
  }
}

export function recordCardTelemetryEvent(
  event: 'card_earned' | 'reveal_completed' | 'reveal_skipped' | 'card_shared'
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const prev = loadCardTelemetry();
    const next: CardTelemetryState = {
      earned: prev.earned + (event === 'card_earned' ? 1 : 0),
      completed: prev.completed + (event === 'reveal_completed' ? 1 : 0),
      skipped: prev.skipped + (event === 'reveal_skipped' ? 1 : 0),
      shared: prev.shared + (event === 'card_shared' ? 1 : 0),
    };
    window.localStorage.setItem(CARD_TELEMETRY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

/**
 * If a returning player has earned >= 10 cards and skips > 60% of reveals,
 * shorten the anticipation sequence automatically so reveals stay snappy.
 */
export function shouldUseCompactReveal(): boolean {
  const t = loadCardTelemetry();
  const totalReveals = t.completed + t.skipped;
  return totalReveals >= 10 && t.skipped / totalReveals > 0.6;
}

export function tryMintRewardCardFromOver(params: {
  results: BallResult[];
  mode: GameMode | 'PARTY';
  difficulty: DifficultyMode;
  categoryFilter: CategoryFilter;
  dateKey: string;
  overNumber?: number;
  isArchiveDaily?: boolean;
  wasRestored?: boolean;
  avgAnswerSeconds?: number | null;
}): { card: RewardCardRecord | null; album: RewardCardRecord[]; skippedReason?: string } {
  const existingAlbum = loadCardAlbum();
  const nowMs = Date.now();
  const evalResult = evaluateOverRewardCard({
    ...params,
    nowMs,
    dailyMintedDateKey: loadDailyMintedDate(),
    endlessCooldowns: loadEndlessCooldowns(),
  });

  if (!evalResult.eligible) {
    return { card: null, album: existingAlbum, skippedReason: evalResult.reason };
  }

  const serials = loadCardSerials();
  const nextSerial = serials[evalResult.tier] + 1;
  serials[evalResult.tier] = nextSerial;

  const meta = CARD_TIER_META[evalResult.tier];
  const padded = String(nextSerial).padStart(4, '0');
  const tierNameCap =
    evalResult.tier.charAt(0).toUpperCase() + evalResult.tier.slice(1);
  const modeLabel =
    params.mode === 'DAILY_OVER'
      ? `Daily #${params.overNumber ?? ''}`.trim()
      : params.mode === 'PARTY'
        ? 'Party Match'
        : params.difficulty === 'hard'
          ? 'Test Nets'
          : 'ODI Nets';

  const card: RewardCardRecord = {
    schemaVersion: CARD_ALBUM_SCHEMA_VERSION,
    id: `card_${nowMs}_${nextSerial}`,
    tier: evalResult.tier,
    archetypeTitle: meta.archetypeTitle,
    tierLabel: meta.tierLabel,
    serial: nextSerial,
    serialCode: `${tierNameCap} #${padded}`,
    balls: evalResult.balls,
    stats: evalResult.stats,
    mode: params.mode,
    modeLabel,
    dateKey: params.dateKey,
    difficulty: params.difficulty,
    categoryFilter: params.categoryFilter,
    ...(params.overNumber ? { dailyOverNumber: params.overNumber } : {}),
    assisted: evalResult.assisted,
    earnedAt: new Date(nowMs).toISOString(),
  };

  const nextAlbum = [card, ...existingAlbum].slice(0, MAX_STORED_CARDS);

  try {
    window.localStorage.setItem(CARD_ALBUM_STORAGE_KEY, JSON.stringify(nextAlbum));
    window.localStorage.setItem(CARD_SERIALS_STORAGE_KEY, JSON.stringify(serials));
    if (params.mode === 'DAILY_OVER') {
      window.localStorage.setItem(CARD_DAILY_MINT_KEY, params.dateKey);
    } else if (params.mode === 'ENDLESS_NETS') {
      const cooldowns = loadEndlessCooldowns();
      cooldowns[evalResult.tier] = nowMs;
      window.localStorage.setItem(CARD_ENDLESS_COOLDOWN_KEY, JSON.stringify(cooldowns));
    }
  } catch {
    // Ignore storage errors
  }

  recordCardTelemetryEvent('card_earned');
  return { card, album: nextAlbum };
}
