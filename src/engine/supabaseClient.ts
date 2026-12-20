import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type {
  CategoryFilter,
  DailyLeaderboardData,
  DailyLeaderboardRow,
  DifficultyMode,
  MultiplayerBallScore,
  MultiplayerPlayer,
  RarityStats,
} from '../types';
import {
  ROOM_CODE_LENGTH,
  normalizeCategoryFilter,
  normalizeRoomCode,
  sanitizeDisplayName,
} from './shareLinks';

export { sanitizeDisplayName };

const RAW_SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const SUPABASE_URL = RAW_SUPABASE_URL.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const MAX_PARTY_PLAYERS = 6;
const MAX_HOST_COLLISION_RETRIES = 5;
const VALID_DEVICE_OR_PLAYER_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const VALID_ID_TOKEN_RE = /^[a-z0-9_]{2,80}$/;
const VALID_BALL_RUNS = new Set([0, 1, 2, 3, 4, 6]);
const VALID_BALL_REASONS = new Set(['answered', 'timeout', 'skipped']);
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 chars (exact divisor of 256 -> zero modulo bias)

let cachedClient: SupabaseClient | null | undefined;
let clientPromise: Promise<SupabaseClient | null> | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      SUPABASE_URL.startsWith('http') &&
      !SUPABASE_URL.includes('your-project-id')
  );
}

export async function getSupabaseClientAsync(): Promise<SupabaseClient | null> {
  if (cachedClient !== undefined) return cachedClient;
  if (!isSupabaseConfigured()) {
    cachedClient = null;
    return null;
  }

  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js')
      .then(({ createClient }) => {
        cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
          realtime: {
            params: {
              eventsPerSecond: 10,
            },
          },
        });
        return cachedClient;
      })
      .catch(() => {
        cachedClient = null;
        return null;
      });
  }

  return clientPromise;
}

export function getSupabaseClient(): SupabaseClient | null {
  return cachedClient ?? null;
}

export async function recordAnswerPick(
  questionId: string,
  entityId: string
): Promise<RarityStats | null> {
  const cleanQid = questionId.trim();
  const cleanEid = entityId.trim();
  if (!VALID_ID_TOKEN_RE.test(cleanQid) || !VALID_ID_TOKEN_RE.test(cleanEid)) return null;
  const client = await getSupabaseClientAsync();
  if (!client) return null;

  try {
    const { data, error } = await client.rpc('record_answer_pick', {
      p_question_id: cleanQid,
      p_entity_id: cleanEid,
    });

    if (error || !data || typeof data !== 'object') return null;

    const rawPct = Number((data as Record<string, unknown>).percentage);
    const rawTotal = Number((data as Record<string, unknown>).total_picks);
    if (!Number.isFinite(rawPct) || !Number.isFinite(rawTotal) || rawTotal <= 0) {
      return null;
    }

    return {
      percentage: Math.max(0.1, Math.min(100, Number(rawPct.toFixed(1)))),
      totalPicks: Math.max(1, Math.round(rawTotal)),
    };
  } catch {
    return null;
  }
}

export const MIN_RARITY_SAMPLE_SIZE = 50;

export function isRarityDisplayHonest(runs: number, rarity: RarityStats | null | undefined): boolean {
  if (!rarity || runs <= 0) return false;
  if (!Number.isFinite(rarity.totalPicks) || rarity.totalPicks < MIN_RARITY_SAMPLE_SIZE) {
    return false;
  }
  if (!Number.isFinite(rarity.percentage)) return false;
  if (runs >= 4 && rarity.percentage > 35) return false;
  if (runs === 1 && rarity.percentage < 10) return false;
  return true;
}

const LOCAL_MISSING_REPORTS_KEY = 'sixer_missing_reports_v1';

export interface MissingAnswerReportRecord {
  questionId: string;
  prompt: string;
  submittedText: string;
  normalizedText: string;
  count?: number;
  createdAt: string;
  synced: boolean;
}

export function normalizeReportText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildMissingReportGitHubUrl(params: {
  questionId: string;
  prompt: string;
  submittedText: string;
}): string {
  const title = `[Pool Report] ${params.questionId}: ${params.submittedText}`.slice(0, 120);
  const body = [
    `Question ID: \`${params.questionId}\``,
    `Prompt: ${params.prompt}`,
    `Submitted Entity: ${params.submittedText}`,
    '',
    'Source / reference link (ESPNcricinfo / ICC / Wikipedia): ',
  ].join('\n');
  return `https://github.com/Tarun2901/Sixer/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

function getLocalMissingReport(
  questionId: string,
  normalizedText: string
): MissingAnswerReportRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_MISSING_REPORTS_KEY);
    const list: MissingAnswerReportRecord[] = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return null;
    return (
      list.find(
        (item) =>
          item?.questionId === questionId &&
          normalizeReportText(item?.normalizedText || item?.submittedText || '') === normalizedText
      ) ?? null
    );
  } catch {
    return null;
  }
}

function saveLocalMissingReport(entry: MissingAnswerReportRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(LOCAL_MISSING_REPORTS_KEY);
    const list: MissingAnswerReportRecord[] = raw ? JSON.parse(raw) : [];
    const safeList = Array.isArray(list) ? list : [];
    const idx = safeList.findIndex(
      (item) =>
        item?.questionId === entry.questionId &&
        normalizeReportText(item?.normalizedText || item?.submittedText || '') === entry.normalizedText
    );
    if (idx >= 0) {
      const prev = safeList[idx];
      safeList[idx] = {
        ...entry,
        count: Number(prev?.count || 1) + 1,
        synced: Boolean(entry.synced || prev?.synced),
      };
    } else {
      safeList.unshift({ ...entry, count: 1 });
    }
    window.localStorage.setItem(LOCAL_MISSING_REPORTS_KEY, JSON.stringify(safeList.slice(0, 80)));
  } catch {
    // Ignore storage quota/private browsing restrictions.
  }
}

export async function reportMissingAnswer(options: {
  questionId: string;
  submittedText: string;
  prompt?: string;
  deviceId?: string;
}): Promise<{ recorded: boolean; syncedRemotely: boolean; deduplicated: boolean }> {
  const questionId = options.questionId.trim();
  const submittedText = options.submittedText.trim().slice(0, 160);
  const normalizedText = normalizeReportText(submittedText);
  const deviceId = (options.deviceId ?? '').trim();
  if (!VALID_ID_TOKEN_RE.test(questionId) || !submittedText || !normalizedText) {
    return { recorded: false, syncedRemotely: false, deduplicated: false };
  }
  if (deviceId && !VALID_DEVICE_OR_PLAYER_ID_RE.test(deviceId)) {
    return { recorded: false, syncedRemotely: false, deduplicated: false };
  }

  const existingLocal = getLocalMissingReport(questionId, normalizedText);
  if (existingLocal?.synced) {
    saveLocalMissingReport({
      questionId,
      prompt: (options.prompt ?? '').trim(),
      submittedText,
      normalizedText,
      createdAt: new Date().toISOString(),
      synced: true,
    });
    return { recorded: true, syncedRemotely: true, deduplicated: true };
  }

  let syncedRemotely = false;
  const client = await getSupabaseClientAsync();
  if (client) {
    try {
      const { data, error } = await client.rpc('report_missing_answer', {
        p_question_id: questionId,
        p_submitted_text: submittedText,
        p_prompt: (options.prompt ?? '').trim().slice(0, 260),
        p_device_id: deviceId,
      });
      if (!error && data && typeof data === 'object' && (data as { ok?: boolean }).ok) {
        syncedRemotely = true;
      }
    } catch {
      syncedRemotely = false;
    }
  }

  saveLocalMissingReport({
    questionId,
    prompt: (options.prompt ?? '').trim(),
    submittedText,
    normalizedText,
    createdAt: new Date().toISOString(),
    synced: syncedRemotely,
  });

  return { recorded: true, syncedRemotely, deduplicated: Boolean(existingLocal) };
}

function isValidCalendarDateKey(dateKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const [y, m, d] = dateKey.split('-').map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() + 1 === m &&
    probe.getUTCDate() === d
  );
}

export function isDateKeyWithinWindow(
  dateKey: string,
  nowMs: number = Date.now()
): boolean {
  if (!isValidCalendarDateKey(dateKey)) return false;
  const [y, m, d] = dateKey.split('-').map(Number);
  const targetUtcMid = Date.UTC(y, m - 1, d);
  const now = new Date(nowMs);
  const todayUtcMid = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  // Match SQL current_date ± 1 day window covering all UTC-12..UTC+14 client timezones
  const diffDays = Math.abs(targetUtcMid - todayUtcMid) / 86_400_000;
  return diffDays <= 1.01;
}

export function validateDailyScoreSubmission(
  options: {
    dateKey: string;
    deviceId: string;
    displayName: string;
    totalRuns: number;
    sixesCount: number;
  },
  nowMs: number = Date.now()
):
  | {
      valid: true;
      dateKey: string;
      deviceId: string;
      displayName: string;
      totalRuns: number;
      sixesCount: number;
    }
  | { valid: false; reason: string } {
  const dateKey = (options.dateKey ?? '').trim();
  const deviceId = (options.deviceId ?? '').trim();
  if (!isValidCalendarDateKey(dateKey)) {
    return { valid: false, reason: 'invalid_date_format' };
  }
  if (!isDateKeyWithinWindow(dateKey, nowMs)) {
    return { valid: false, reason: 'date_out_of_window' };
  }
  if (!VALID_DEVICE_OR_PLAYER_ID_RE.test(deviceId)) {
    return { valid: false, reason: 'invalid_device_id' };
  }

  const runs = options.totalRuns;
  const sixes = options.sixesCount;
  if (!Number.isInteger(runs) || !Number.isInteger(sixes)) {
    return { valid: false, reason: 'non_integer_score' };
  }
  if (runs < 0 || runs > 36 || sixes < 0 || sixes > 6) {
    return { valid: false, reason: 'score_out_of_range' };
  }
  // Sixes + remaining max-4 balls invariant: 6*S <= R <= 24 + 2*S
  if (runs < sixes * 6 || runs > 24 + 2 * sixes) {
    return { valid: false, reason: 'inconsistent_runs_sixes' };
  }

  return {
    valid: true,
    dateKey,
    deviceId,
    displayName: sanitizeDisplayName(options.displayName),
    totalRuns: runs,
    sixesCount: sixes,
  };
}

function normalizeLeaderboardPayload(data: unknown): DailyLeaderboardData | null {
  if (!data || typeof data !== 'object') return null;
  const rec = data as Record<string, unknown>;
  const totalPlayers = Number(rec.total_players);
  if (!Number.isFinite(totalPlayers) || totalPlayers < 0) return null;

  const rawRank = rec.rank === null || rec.rank === undefined ? null : Number(rec.rank);
  const rawPct = rec.percentile === null || rec.percentile === undefined ? null : Number(rec.percentile);
  const rawList = Array.isArray(rec.leaderboard) ? rec.leaderboard : [];

  const leaderboard: DailyLeaderboardRow[] = [];
  for (const item of rawList.slice(0, 10)) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const runs = Number(row.total_runs);
    const sixes = Number(row.sixes_count);
    if (!Number.isInteger(runs) || runs < 0 || runs > 36) continue;
    const safeSixes = Number.isInteger(sixes) && sixes >= 0 && sixes <= 6 ? sixes : 0;
    if (runs < safeSixes * 6 || runs > 24 + 2 * safeSixes) continue;
    leaderboard.push({
      displayName: sanitizeDisplayName(row.display_name),
      totalRuns: runs,
      sixesCount: safeSixes,
      isMe: Boolean(row.is_me),
    });
  }

  return {
    totalPlayers: Math.max(0, Math.round(totalPlayers)),
    rank: rawRank !== null && Number.isFinite(rawRank) ? Math.max(1, Math.round(rawRank)) : null,
    percentile:
      rawPct !== null && Number.isFinite(rawPct)
        ? Math.max(0, Math.min(100, Number(rawPct.toFixed(1))))
        : null,
    leaderboard,
  };
}

export async function recordDailyScore(options: {
  dateKey: string;
  deviceId: string;
  displayName: string;
  totalRuns: number;
  sixesCount: number;
}): Promise<DailyLeaderboardData | null> {
  const checked = validateDailyScoreSubmission(options);
  if (!checked.valid) return null;

  const client = await getSupabaseClientAsync();
  if (!client) return null;

  try {
    const { data, error } = await client.rpc('record_daily_score', {
      p_date_key: checked.dateKey,
      p_device_id: checked.deviceId,
      p_display_name: checked.displayName,
      p_total_runs: checked.totalRuns,
      p_sixes_count: checked.sixesCount,
    });
    if (error) return null;
    return normalizeLeaderboardPayload(data);
  } catch {
    return null;
  }
}

export async function getDailyLeaderboard(
  dateKey: string,
  deviceId?: string
): Promise<DailyLeaderboardData | null> {
  const client = await getSupabaseClientAsync();
  if (!client || !isValidCalendarDateKey(dateKey)) return null;

  const cleanDevice =
    typeof deviceId === 'string' && VALID_DEVICE_OR_PLAYER_ID_RE.test(deviceId.trim())
      ? deviceId.trim()
      : null;

  try {
    const { data, error } = await client.rpc('get_daily_leaderboard', {
      p_date_key: dateKey,
      p_device_id: cleanDevice,
    });
    if (error) return null;
    return normalizeLeaderboardPayload(data);
  } catch {
    return null;
  }
}

export function generateRoomCode(
  randomBytesProvider: (buf: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (buf) => {
    globalThis.crypto.getRandomValues(buf);
    return buf;
  }
): string {
  const bytes = randomBytesProvider(new Uint8Array(new ArrayBuffer(ROOM_CODE_LENGTH)));
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    code += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return code;
}

export interface RoomStartMatchPayload {
  type: 'START_MATCH';
  senderId: string;
  seed: number;
  difficulty: DifficultyMode;
  category?: CategoryFilter;
}

export interface RoomBallResultPayload {
  type: 'BALL_RESULT';
  playerId: string;
  displayName: string;
  ballIndex: number;
  runs: number;
  tierLabel: string;
  canonicalName?: string;
  reason?: string;
}

export interface PresenceMeta {
  playerId: string;
  displayName: string;
  isHost: boolean;
  joinedAt: string;
  roomDifficulty?: DifficultyMode;
  roomCategory?: CategoryFilter;
}

export interface RoomController {
  roomCode: string;
  updateRoomConfig: (difficulty: DifficultyMode, category: CategoryFilter) => Promise<void>;
  sendStartMatch: (seed: number, difficulty: DifficultyMode, category?: CategoryFilter) => Promise<void>;
  sendBallResult: (
    ballIndex: number,
    runs: number,
    tierLabel: string,
    canonicalName?: string,
    reason?: string
  ) => Promise<void>;
  leave: () => Promise<void>;
}

/**
 * Stateful Party Room validation layer (pure TS, host-authoritative on receipt).
 *
 * Security model note: SIXER operates without user accounts or Supabase Auth JWTs
 * (Friendly-Trust architecture), so channel-level Supabase Realtime `private: true`
 * RLS (`realtime.messages` policies on `auth.uid()`) cannot enforce per-sender identity
 * at the broker. Instead, every client validates presence rosters, locked host ownership,
 * 6-player logic caps, and strict ball/score invariants locally on every frame.
 */
export class PartyRoomStateTracker {
  private readonly knownScores = new Map<string, MultiplayerBallScore[]>();
  private readonly admittedPlayerIds = new Set<string>();
  private readonly firstSeenOrder = new Map<string, number>();
  private nextSeenSeq = 1;
  private lockedHostId: string | null = null;
  private matchStarted = false;

  getHostId(): string | null {
    return this.lockedHostId;
  }

  hasMatchStarted(): boolean {
    return this.matchStarted;
  }

  isPlayerAdmitted(playerId: string): boolean {
    return this.admittedPlayerIds.has(playerId);
  }

  reconcilePresence(
    presenceState: Record<string, Array<Partial<PresenceMeta>>>
  ): {
    players: MultiplayerPlayer[];
    hasHost: boolean;
    rejectedOverflowIds: string[];
    hostConfig: { difficulty: DifficultyMode; category: CategoryFilter } | null;
  } {
    const candidates: Array<{
      playerId: string;
      displayName: string;
      claimsHost: boolean;
      joinedAt: string;
      seenSeq: number;
      roomDifficulty?: DifficultyMode;
      roomCategory?: CategoryFilter;
    }> = [];
    const seenIds = new Set<string>();

    for (const [presenceKey, metas] of Object.entries(presenceState)) {
      if (!Array.isArray(metas) || metas.length === 0) continue;
      const latest = metas[0];
      if (!latest || typeof latest !== 'object') continue;

      const rawId = typeof latest.playerId === 'string' ? latest.playerId.trim() : '';
      if (!VALID_DEVICE_OR_PLAYER_ID_RE.test(rawId)) continue;
      // Enforce presence key matches payload playerId and deduplicate duplicate claims
      if (presenceKey !== rawId || seenIds.has(rawId)) continue;
      seenIds.add(rawId);

      const joinedAt =
        typeof latest.joinedAt === 'string' && latest.joinedAt.length <= 40
          ? latest.joinedAt
          : '';

      const roomDifficulty: DifficultyMode | undefined =
        latest.roomDifficulty === 'easy' ||
        latest.roomDifficulty === 'medium' ||
        latest.roomDifficulty === 'hard'
          ? latest.roomDifficulty
          : undefined;
      const roomCategory =
        latest.roomCategory !== undefined ? normalizeCategoryFilter(latest.roomCategory) : undefined;

      candidates.push({
        playerId: rawId,
        displayName: sanitizeDisplayName(latest.displayName),
        claimsHost: Boolean(latest.isHost),
        joinedAt,
        seenSeq: this.firstSeenOrder.get(rawId) ?? Number.MAX_SAFE_INTEGER,
        roomDifficulty,
        roomCategory,
      });
    }

    // Deterministic admission order: prior seen occupants first (resists backdated joinedAt spoofing),
    // then timestamp/lexical tie-break for brand-new entrants within the same snapshot.
    candidates.sort((a, b) => {
      if (a.seenSeq !== b.seenSeq) return a.seenSeq - b.seenSeq;
      const timeCmp = a.joinedAt.localeCompare(b.joinedAt);
      return timeCmp !== 0 ? timeCmp : a.playerId.localeCompare(b.playerId);
    });

    for (const c of candidates) {
      if (!this.firstSeenOrder.has(c.playerId)) {
        this.firstSeenOrder.set(c.playerId, this.nextSeenSeq++);
      }
    }
    for (const trackedSeenId of Array.from(this.firstSeenOrder.keys())) {
      if (!seenIds.has(trackedSeenId)) {
        this.firstSeenOrder.delete(trackedSeenId);
      }
    }

    const admitted = candidates.slice(0, MAX_PARTY_PLAYERS);
    const rejectedOverflowIds = candidates.slice(MAX_PARTY_PLAYERS).map((c) => c.playerId);

    // Lock host identity once to the original verified host; ignore second-host claims
    if (this.lockedHostId === null) {
      const firstHost = admitted.find((c) => c.claimsHost);
      if (firstHost) {
        this.lockedHostId = firstHost.playerId;
      }
    }

    this.admittedPlayerIds.clear();
    for (const member of admitted) {
      this.admittedPlayerIds.add(member.playerId);
    }

    // Prune score state for departed or overflowed players
    for (const trackedId of Array.from(this.knownScores.keys())) {
      if (!this.admittedPlayerIds.has(trackedId)) {
        this.knownScores.delete(trackedId);
      }
    }

    const players: MultiplayerPlayer[] = admitted.map((member) => ({
      playerId: member.playerId,
      displayName: member.displayName,
      isHost: this.lockedHostId !== null && member.playerId === this.lockedHostId,
      joinedAt: member.joinedAt,
      balls: this.knownScores.get(member.playerId) ?? [],
    }));

    const hasHost =
      this.lockedHostId !== null && this.admittedPlayerIds.has(this.lockedHostId);
    const hostCandidate = hasHost
      ? admitted.find((c) => c.playerId === this.lockedHostId)
      : undefined;
    const hostConfig =
      hostCandidate && hostCandidate.roomDifficulty
        ? {
            difficulty: hostCandidate.roomDifficulty,
            category: hostCandidate.roomCategory ?? ('all' as CategoryFilter),
          }
        : null;

    return { players, hasHost, rejectedOverflowIds, hostConfig };
  }

  acceptStartMatch(rawPayload: unknown): RoomStartMatchPayload | null {
    if (!rawPayload || typeof rawPayload !== 'object') return null;
    const msg = rawPayload as Record<string, unknown>;
    if (msg.type !== 'START_MATCH') return null;
    if (typeof msg.seed !== 'number' || !Number.isFinite(msg.seed)) return null;

    const senderId = typeof msg.senderId === 'string' ? msg.senderId.trim() : '';
    if (!VALID_DEVICE_OR_PLAYER_ID_RE.test(senderId)) return null;

    // Ignore START_MATCH unless sender is the admitted locked host
    if (
      this.lockedHostId === null ||
      senderId !== this.lockedHostId ||
      !this.admittedPlayerIds.has(senderId)
    ) {
      return null;
    }

    const difficulty: DifficultyMode =
      msg.difficulty === 'easy' || msg.difficulty === 'hard' || msg.difficulty === 'medium'
        ? msg.difficulty
        : 'medium';
    const category = normalizeCategoryFilter(msg.category);

    this.matchStarted = true;
    this.knownScores.clear();

    return {
      type: 'START_MATCH',
      senderId,
      seed: msg.seed >>> 0,
      difficulty,
      category,
    };
  }

  acceptBallResult(rawPayload: unknown): RoomBallResultPayload | null {
    if (!rawPayload || typeof rawPayload !== 'object') return null;
    const msg = rawPayload as Record<string, unknown>;
    if (msg.type !== 'BALL_RESULT') return null;

    const playerId = typeof msg.playerId === 'string' ? msg.playerId.trim() : '';
    if (!VALID_DEVICE_OR_PLAYER_ID_RE.test(playerId)) return null;
    // Ignore broadcasts from unknown or non-present/overflow players
    if (!this.admittedPlayerIds.has(playerId)) return null;

    const ballIndex = msg.ballIndex;
    const runs = msg.runs;
    if (!Number.isInteger(ballIndex) || (ballIndex as number) < 0 || (ballIndex as number) > 5) {
      return null;
    }
    if (!Number.isInteger(runs) || !VALID_BALL_RUNS.has(runs as number)) {
      return null;
    }

    const rawTier = typeof msg.tierLabel === 'string' ? msg.tierLabel : '';
    const tierLabel = rawTier.replace(/[<>]/g, '').trim().slice(0, 32);

    const rawCanonical = typeof msg.canonicalName === 'string' ? msg.canonicalName : undefined;
    const canonicalName =
      rawCanonical !== undefined
        ? rawCanonical.replace(/[<>]/g, '').trim().slice(0, 64)
        : undefined;

    const rawReason = typeof msg.reason === 'string' ? msg.reason.trim().slice(0, 16) : undefined;
    const reason = rawReason && VALID_BALL_REASONS.has(rawReason) ? rawReason : undefined;

    const displayName = sanitizeDisplayName(msg.displayName);
    const existing = this.knownScores.get(playerId) ?? [];
    // Lock each ball slot after reveal: ignore duplicate/overwrite frames for an already-recorded ballIndex
    if (existing.some((b) => b.ballIndex === ballIndex)) return null;
    if (existing.length >= 6) return null;

    const updated = [
      ...existing,
      {
        ballIndex: ballIndex as number,
        runs: runs as number,
        tierLabel,
        canonicalName,
        reason,
      },
    ];
    updated.sort((a, b) => a.ballIndex - b.ballIndex);
    this.knownScores.set(playerId, updated.slice(0, 6));

    return {
      type: 'BALL_RESULT',
      playerId,
      displayName,
      ballIndex: ballIndex as number,
      runs: runs as number,
      tierLabel,
      canonicalName,
      reason,
    };
  }
}

export function connectMultiplayerRoom(options: {
  roomCode: string;
  playerId: string;
  displayName: string;
  isHost: boolean;
  initialDifficulty?: DifficultyMode;
  initialCategory?: CategoryFilter;
  onPlayersChange: (players: MultiplayerPlayer[]) => void;
  onRoomConfigChange?: (config: { difficulty: DifficultyMode; category: CategoryFilter }) => void;
  onStartMatch: (payload: RoomStartMatchPayload) => void;
  onBallResult: (payload: RoomBallResultPayload) => void;
  onStatusChange: (status: 'connecting' | 'connected' | 'error', errorMessage?: string) => void;
  onRoomCodeAssigned?: (code: string) => void;
}): RoomController | null {
  if (!isSupabaseConfigured()) {
    options.onStatusChange(
      'error',
      'Supabase environment variables are not configured for live multiplayer.'
    );
    return null;
  }

  const initialCode = normalizeRoomCode(options.roomCode);
  if (!initialCode || initialCode.length !== ROOM_CODE_LENGTH) {
    options.onStatusChange('error', `Enter a valid ${ROOM_CODE_LENGTH}-character room code.`);
    return null;
  }
  if (!VALID_DEVICE_OR_PLAYER_ID_RE.test(options.playerId)) {
    options.onStatusChange('error', 'Invalid player session ID.');
    return null;
  }

  const cleanDisplayName = sanitizeDisplayName(options.displayName);
  options.onStatusChange('connecting');

  let activeCode = initialCode;
  let activeChannel: RealtimeChannel | null = null;
  let clientRef: SupabaseClient | null = null;
  let tracker = new PartyRoomStateTracker();
  let closed = false;
  let notifiedConnected = false;
  let seenHost = options.isHost;
  let currentDifficulty: DifficultyMode = options.initialDifficulty ?? 'medium';
  let currentCategory: CategoryFilter = options.initialCategory ?? 'all';
  const selfJoinedAt = new Date().toISOString();
  let connectTimeoutId: number | null = null;
  let hostVerifyTimeoutId: number | null = null;
  let collisionCheckTimeoutId: number | null = null;

  const cleanupTimers = () => {
    if (connectTimeoutId !== null) {
      window.clearTimeout(connectTimeoutId);
      connectTimeoutId = null;
    }
    if (hostVerifyTimeoutId !== null) {
      window.clearTimeout(hostVerifyTimeoutId);
      hostVerifyTimeoutId = null;
    }
    if (collisionCheckTimeoutId !== null) {
      window.clearTimeout(collisionCheckTimeoutId);
      collisionCheckTimeoutId = null;
    }
  };

  const teardownChannel = (ch: RealtimeChannel | null) => {
    if (!ch) return;
    void ch.untrack().catch(() => {});
    void ch.unsubscribe().catch(() => {});
    if (clientRef) {
      void clientRef.removeChannel(ch).catch(() => {});
    }
  };

  const failAndClose = (message: string) => {
    if (closed) return;
    closed = true;
    cleanupTimers();
    options.onStatusChange('error', message);
    teardownChannel(activeChannel);
    activeChannel = null;
  };

  const syncPresencePlayers = () => {
    if (closed || !activeChannel) return;
    const state = activeChannel.presenceState<Partial<PresenceMeta>>();
    const { players, hasHost, rejectedOverflowIds, hostConfig } = tracker.reconcilePresence(state);

    if (rejectedOverflowIds.includes(options.playerId)) {
      failAndClose(`Room "${activeCode}" is full (max ${MAX_PARTY_PLAYERS} players).`);
      return;
    }

    options.onPlayersChange(players);
    if (!options.isHost && hostConfig) {
      options.onRoomConfigChange?.(hostConfig);
    }

    if (!options.isHost) {
      if (hasHost) {
        seenHost = true;
        if (hostVerifyTimeoutId !== null) {
          window.clearTimeout(hostVerifyTimeoutId);
          hostVerifyTimeoutId = null;
        }
        if (!notifiedConnected) {
          notifiedConnected = true;
          options.onStatusChange('connected');
        }
      } else if (seenHost && !tracker.hasMatchStarted()) {
        failAndClose('Host closed the room.');
      }
    }
  };

  const attachAttempt = (code: string, attempt: number, client: SupabaseClient) => {
    if (closed) return;
    activeCode = code;
    tracker = new PartyRoomStateTracker();
    let subscribed = false;
    let collisionResolved = false;

    const channel = client.channel(`sixer:room:${code}`, {
      config: {
        broadcast: { self: false },
        presence: { key: options.playerId },
      },
    });
    activeChannel = channel;

    const trackSelf = async () => {
      if (closed || activeChannel !== channel) return;
      await channel.track({
        playerId: options.playerId,
        displayName: cleanDisplayName,
        isHost: options.isHost,
        joinedAt: selfJoinedAt,
        ...(options.isHost
          ? { roomDifficulty: currentDifficulty, roomCategory: currentCategory }
          : {}),
      });
    };

    channel
      .on('presence', { event: 'sync' }, () => {
        if (closed || activeChannel !== channel) return;
        if (options.isHost && !collisionResolved) {
          // Resolve host collision before tracking if existing occupants already sync
          const existingKeys = Object.keys(channel.presenceState()).filter(
            (k) => k !== options.playerId
          );
          if (existingKeys.length > 0 && attempt < MAX_HOST_COLLISION_RETRIES) {
            collisionResolved = true;
            cleanupTimers();
            teardownChannel(channel);
            const nextCode = generateRoomCode();
            options.onRoomCodeAssigned?.(nextCode);
            attachAttempt(nextCode, attempt + 1, client);
            return;
          }
        }
        syncPresencePlayers();
      })
      .on('broadcast', { event: 'START_MATCH' }, ({ payload }) => {
        if (closed || activeChannel !== channel) return;
        const accepted = tracker.acceptStartMatch(payload);
        if (!accepted) return;
        if (hostVerifyTimeoutId !== null) {
          window.clearTimeout(hostVerifyTimeoutId);
          hostVerifyTimeoutId = null;
        }
        syncPresencePlayers();
        options.onStartMatch(accepted);
      })
      .on('broadcast', { event: 'BALL_RESULT' }, ({ payload }) => {
        if (closed || activeChannel !== channel) return;
        const accepted = tracker.acceptBallResult(payload);
        if (!accepted) return;
        options.onBallResult(accepted);
        syncPresencePlayers();
      });

    cleanupTimers();
    connectTimeoutId = window.setTimeout(() => {
      connectTimeoutId = null;
      if (!subscribed && !closed && activeChannel === channel) {
        failAndClose('Connection timed out — check your network and try again.');
      }
    }, 8000);

    channel.subscribe(async (status) => {
      if (closed || activeChannel !== channel) return;
      if (status === 'SUBSCRIBED') {
        if (connectTimeoutId !== null) {
          window.clearTimeout(connectTimeoutId);
          connectTimeoutId = null;
        }
        subscribed = true;

        try {
          if (options.isHost) {
            // Brief pre-track presence collision check; regenerate code if channel is occupied
            collisionCheckTimeoutId = window.setTimeout(async () => {
              collisionCheckTimeoutId = null;
              if (closed || activeChannel !== channel || collisionResolved) return;
              const existingKeys = Object.keys(channel.presenceState()).filter(
                (k) => k !== options.playerId
              );
              if (existingKeys.length > 0) {
                if (attempt < MAX_HOST_COLLISION_RETRIES) {
                  collisionResolved = true;
                  teardownChannel(channel);
                  const nextCode = generateRoomCode();
                  options.onRoomCodeAssigned?.(nextCode);
                  attachAttempt(nextCode, attempt + 1, client);
                  return;
                }
                failAndClose('Could not allocate an empty room — please try again.');
                return;
              }
              collisionResolved = true;
              await trackSelf();
              if (closed || activeChannel !== channel) return;
              syncPresencePlayers();
              notifiedConnected = true;
              options.onStatusChange('connected');
            }, 250);
          } else {
            await trackSelf();
            if (closed || activeChannel !== channel) return;
            syncPresencePlayers();
            if (!seenHost && !closed && hostVerifyTimeoutId === null) {
              hostVerifyTimeoutId = window.setTimeout(() => {
                hostVerifyTimeoutId = null;
                if (closed || seenHost || activeChannel !== channel) return;
                syncPresencePlayers();
                if (!seenHost && !closed) {
                  failAndClose(`Room "${code}" not found or host is offline.`);
                }
              }, 2800);
            }
          }
        } catch {
          failAndClose('Unable to join room presence.');
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        failAndClose('Realtime connection interrupted.');
      }
    });
  };

  void getSupabaseClientAsync().then((loadedClient) => {
    if (closed) return;
    if (!loadedClient) {
      failAndClose('Supabase client failed to initialize.');
      return;
    }
    clientRef = loadedClient;
    attachAttempt(initialCode, 0, loadedClient);
  });

  return {
    get roomCode() {
      return activeCode;
    },
    updateRoomConfig: async (difficulty: DifficultyMode, category: CategoryFilter) => {
      currentDifficulty = difficulty;
      currentCategory = category;
      if (!activeChannel || closed || !options.isHost) return;
      await activeChannel.track({
        playerId: options.playerId,
        displayName: cleanDisplayName,
        isHost: true,
        joinedAt: selfJoinedAt,
        roomDifficulty: difficulty,
        roomCategory: category,
      });
    },
    sendStartMatch: async (
      seed: number,
      difficulty: DifficultyMode,
      category: CategoryFilter = 'all'
    ) => {
      if (!activeChannel || closed) return;
      const startPayload: RoomStartMatchPayload = {
        type: 'START_MATCH',
        senderId: options.playerId,
        seed: seed >>> 0,
        difficulty,
        category,
      };
      const localAccepted = tracker.acceptStartMatch(startPayload);
      if (!localAccepted) return;
      syncPresencePlayers();
      await activeChannel.send({
        type: 'broadcast',
        event: 'START_MATCH',
        payload: localAccepted,
      });
      options.onStartMatch(localAccepted);
    },
    sendBallResult: async (
      ballIndex: number,
      runs: number,
      tierLabel: string,
      canonicalName?: string,
      reason?: string
    ) => {
      if (!activeChannel || closed) return;
      const rawPayload: RoomBallResultPayload = {
        type: 'BALL_RESULT',
        playerId: options.playerId,
        displayName: cleanDisplayName,
        ballIndex,
        runs,
        tierLabel,
        canonicalName,
        reason,
      };
      const validated = tracker.acceptBallResult(rawPayload);
      if (!validated) return;
      options.onBallResult(validated);
      syncPresencePlayers();
      await activeChannel.send({
        type: 'broadcast',
        event: 'BALL_RESULT',
        payload: validated,
      });
    },
    leave: async () => {
      closed = true;
      cleanupTimers();
      teardownChannel(activeChannel);
      activeChannel = null;
    },
  };
}
