import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type {
  CategoryFilter,
  DailyLeaderboardData,
  DailyLeaderboardRow,
  DifficultyMode,
  MultiplayerPlayer,
  RarityStats,
} from '../types';
import { normalizeCategoryFilter, normalizeRoomCode } from './shareLinks';

const RAW_SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const SUPABASE_URL = RAW_SUPABASE_URL.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

let cachedClient: SupabaseClient | null | undefined;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      SUPABASE_URL.startsWith('http') &&
      !SUPABASE_URL.includes('your-project-id')
  );
}

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient !== undefined) return cachedClient;
  if (!isSupabaseConfigured()) {
    cachedClient = null;
    return null;
  }

  try {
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
  } catch {
    cachedClient = null;
  }

  return cachedClient;
}

export async function recordAnswerPick(
  questionId: string,
  entityId: string
): Promise<RarityStats | null> {
  if (!questionId || !entityId) return null;
  const client = getSupabaseClient();
  if (!client) return null;

  try {
    const { data, error } = await client.rpc('record_answer_pick', {
      p_question_id: questionId,
      p_entity_id: entityId,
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
  createdAt: string;
  synced: boolean;
}

function saveLocalMissingReport(entry: MissingAnswerReportRecord): void {
  try {
    const raw = window.localStorage.getItem(LOCAL_MISSING_REPORTS_KEY);
    const list: MissingAnswerReportRecord[] = raw ? JSON.parse(raw) : [];
    const safeList = Array.isArray(list) ? list : [];
    safeList.unshift(entry);
    window.localStorage.setItem(LOCAL_MISSING_REPORTS_KEY, JSON.stringify(safeList.slice(0, 50)));
  } catch {
    // Ignore storage quota/private browsing restrictions.
  }
}

export async function reportMissingAnswer(options: {
  questionId: string;
  submittedText: string;
  prompt?: string;
  deviceId?: string;
}): Promise<{ recorded: boolean; syncedRemotely: boolean }> {
  const questionId = options.questionId.trim();
  const submittedText = options.submittedText.trim();
  if (!questionId || !submittedText) {
    return { recorded: false, syncedRemotely: false };
  }

  let syncedRemotely = false;
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client.rpc('report_missing_answer', {
        p_question_id: questionId,
        p_submitted_text: submittedText,
        p_prompt: (options.prompt ?? '').trim(),
        p_device_id: (options.deviceId ?? '').trim(),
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
    createdAt: new Date().toISOString(),
    synced: syncedRemotely,
  });

  return { recorded: true, syncedRemotely };
}

export function sanitizeDisplayName(raw: string): string {
  return raw.replace(/[<>]/g, '').trim().slice(0, 18) || 'Batter';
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
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const runs = Number(row.total_runs);
    const sixes = Number(row.sixes_count);
    if (!Number.isFinite(runs)) continue;
    leaderboard.push({
      deviceId: typeof row.device_id === 'string' ? row.device_id : '',
      displayName:
        typeof row.display_name === 'string' ? sanitizeDisplayName(row.display_name) : 'Batter',
      totalRuns: Math.max(0, Math.min(36, Math.round(runs))),
      sixesCount: Number.isFinite(sixes) ? Math.max(0, Math.min(6, Math.round(sixes))) : 0,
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
  const client = getSupabaseClient();
  if (!client || !options.dateKey || !options.deviceId) return null;

  try {
    const { data, error } = await client.rpc('record_daily_score', {
      p_date_key: options.dateKey,
      p_device_id: options.deviceId,
      p_display_name: sanitizeDisplayName(options.displayName),
      p_total_runs: Math.max(0, Math.min(36, Math.round(options.totalRuns))),
      p_sixes_count: Math.max(0, Math.min(6, Math.round(options.sixesCount))),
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
  const client = getSupabaseClient();
  if (!client || !dateKey) return null;

  try {
    const { data, error } = await client.rpc('get_daily_leaderboard', {
      p_date_key: dateKey,
      p_device_id: deviceId ?? null,
    });
    if (error) return null;
    return normalizeLeaderboardPayload(data);
  } catch {
    return null;
  }
}

export function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export interface RoomStartMatchPayload {
  type: 'START_MATCH';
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

interface PresenceMeta {
  playerId: string;
  displayName: string;
  isHost: boolean;
  joinedAt: string;
}

export interface RoomController {
  roomCode: string;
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

export function connectMultiplayerRoom(options: {
  roomCode: string;
  playerId: string;
  displayName: string;
  isHost: boolean;
  onPlayersChange: (players: MultiplayerPlayer[]) => void;
  onStartMatch: (payload: RoomStartMatchPayload) => void;
  onBallResult: (payload: RoomBallResultPayload) => void;
  onStatusChange: (status: 'connecting' | 'connected' | 'error', errorMessage?: string) => void;
}): RoomController | null {
  const client = getSupabaseClient();
  if (!client) {
    options.onStatusChange(
      'error',
      'Supabase environment variables are not configured for live multiplayer.'
    );
    return null;
  }

  const code = normalizeRoomCode(options.roomCode);
  if (!code || code.length !== 4) {
    options.onStatusChange('error', 'Enter a valid 4-character room code.');
    return null;
  }

  const cleanDisplayName = sanitizeDisplayName(options.displayName);
  const channelName = `sixer:room:${code}`;
  options.onStatusChange('connecting');

  const knownScores = new Map<string, MultiplayerPlayer['balls']>();

  const channel: RealtimeChannel = client.channel(channelName, {
    config: {
      broadcast: { self: false },
      presence: { key: options.playerId },
    },
  });

  let closed = false;
  let subscribed = false;
  let notifiedConnected = false;
  let seenHost = options.isHost;
  let matchStarted = false;
  let connectTimeoutId: number | null = null;
  let hostVerifyTimeoutId: number | null = null;

  const cleanupTimers = () => {
    if (connectTimeoutId !== null) {
      window.clearTimeout(connectTimeoutId);
      connectTimeoutId = null;
    }
    if (hostVerifyTimeoutId !== null) {
      window.clearTimeout(hostVerifyTimeoutId);
      hostVerifyTimeoutId = null;
    }
  };

  const failAndClose = (message: string) => {
    if (closed) return;
    closed = true;
    cleanupTimers();
    options.onStatusChange('error', message);
    void channel.unsubscribe().catch(() => {});
    void client.removeChannel(channel).catch(() => {});
  };

  const syncPresencePlayers = () => {
    if (closed) return;
    const state = channel.presenceState<PresenceMeta>();
    const list: MultiplayerPlayer[] = [];
    for (const metas of Object.values(state)) {
      const latest = metas[0];
      if (!latest) continue;
      list.push({
        playerId: latest.playerId,
        displayName: sanitizeDisplayName(
          typeof latest.displayName === 'string' ? latest.displayName : ''
        ),
        isHost: Boolean(latest.isHost),
        joinedAt: latest.joinedAt,
        balls: knownScores.get(latest.playerId) ?? [],
      });
    }
    list.sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
    const hasHostNow = list.some((p) => p.isHost);
    options.onPlayersChange(list.slice(0, 6));

    if (!options.isHost) {
      if (hasHostNow) {
        seenHost = true;
        if (hostVerifyTimeoutId !== null) {
          window.clearTimeout(hostVerifyTimeoutId);
          hostVerifyTimeoutId = null;
        }
        if (subscribed && !notifiedConnected) {
          notifiedConnected = true;
          options.onStatusChange('connected');
        }
      } else if (seenHost && !matchStarted) {
        failAndClose('Host closed the room.');
      }
    }
  };

  channel
    .on('presence', { event: 'sync' }, () => {
      syncPresencePlayers();
    })
    .on('broadcast', { event: 'START_MATCH' }, ({ payload }) => {
      const msg = payload as Partial<RoomStartMatchPayload> | null;
      if (!msg || msg.type !== 'START_MATCH' || typeof msg.seed !== 'number') return;
      matchStarted = true;
      if (hostVerifyTimeoutId !== null) {
        window.clearTimeout(hostVerifyTimeoutId);
        hostVerifyTimeoutId = null;
      }
      const difficulty: DifficultyMode =
        msg.difficulty === 'easy' || msg.difficulty === 'hard' || msg.difficulty === 'medium'
          ? msg.difficulty
          : 'medium';
      const category = normalizeCategoryFilter(msg.category);
      knownScores.clear();
      syncPresencePlayers();
      options.onStartMatch({
        type: 'START_MATCH',
        seed: msg.seed >>> 0,
        difficulty,
        category,
      });
    })
    .on('broadcast', { event: 'BALL_RESULT' }, ({ payload }) => {
      const msg = payload as Partial<RoomBallResultPayload> | null;
      if (
        !msg ||
        msg.type !== 'BALL_RESULT' ||
        typeof msg.playerId !== 'string' ||
        typeof msg.ballIndex !== 'number' ||
        typeof msg.runs !== 'number'
      ) {
        return;
      }
      const existing = knownScores.get(msg.playerId) ?? [];
      const filtered = existing.filter((b) => b.ballIndex !== msg.ballIndex);
      filtered.push({
        ballIndex: msg.ballIndex,
        runs: msg.runs,
        tierLabel: typeof msg.tierLabel === 'string' ? msg.tierLabel : '',
        canonicalName: typeof msg.canonicalName === 'string' ? msg.canonicalName : undefined,
        reason: typeof msg.reason === 'string' ? msg.reason : undefined,
      });
      filtered.sort((a, b) => a.ballIndex - b.ballIndex);
      knownScores.set(msg.playerId, filtered);
      options.onBallResult({
        type: 'BALL_RESULT',
        playerId: msg.playerId,
        displayName:
          typeof msg.displayName === 'string' ? sanitizeDisplayName(msg.displayName) : 'Player',
        ballIndex: msg.ballIndex,
        runs: msg.runs,
        tierLabel: typeof msg.tierLabel === 'string' ? msg.tierLabel : '',
        canonicalName: typeof msg.canonicalName === 'string' ? msg.canonicalName : undefined,
        reason: typeof msg.reason === 'string' ? msg.reason : undefined,
      });
      syncPresencePlayers();
    });

  connectTimeoutId = window.setTimeout(() => {
    connectTimeoutId = null;
    if (!subscribed && !closed) {
      failAndClose('Connection timed out — check your network and try again.');
    }
  }, 8000);

  channel.subscribe(async (status) => {
    if (closed) return;
    if (status === 'SUBSCRIBED') {
      if (connectTimeoutId !== null) {
        window.clearTimeout(connectTimeoutId);
        connectTimeoutId = null;
      }
      subscribed = true;
      try {
        await channel.track({
          playerId: options.playerId,
          displayName: cleanDisplayName,
          isHost: options.isHost,
          joinedAt: new Date().toISOString(),
        });
        if (closed) return;

        if (options.isHost) {
          notifiedConnected = true;
          options.onStatusChange('connected');
        } else {
          syncPresencePlayers();
          if (!seenHost && !closed && hostVerifyTimeoutId === null) {
            hostVerifyTimeoutId = window.setTimeout(() => {
              hostVerifyTimeoutId = null;
              if (closed || seenHost) return;
              const state = channel.presenceState<PresenceMeta>();
              const hasHost = Object.values(state).some((metas) => Boolean(metas[0]?.isHost));
              if (hasHost) {
                seenHost = true;
                if (!notifiedConnected) {
                  notifiedConnected = true;
                  options.onStatusChange('connected');
                }
                return;
              }
              failAndClose(`Room "${code}" not found or host is offline.`);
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

  return {
    roomCode: code,
    sendStartMatch: async (
      seed: number,
      difficulty: DifficultyMode,
      category: CategoryFilter = 'all'
    ) => {
      matchStarted = true;
      const payload: RoomStartMatchPayload = {
        type: 'START_MATCH',
        seed: seed >>> 0,
        difficulty,
        category,
      };
      knownScores.clear();
      syncPresencePlayers();
      await channel.send({
        type: 'broadcast',
        event: 'START_MATCH',
        payload,
      });
      options.onStartMatch(payload);
    },
    sendBallResult: async (
      ballIndex: number,
      runs: number,
      tierLabel: string,
      canonicalName?: string,
      reason?: string
    ) => {
      const existing = knownScores.get(options.playerId) ?? [];
      const filtered = existing.filter((b) => b.ballIndex !== ballIndex);
      filtered.push({ ballIndex, runs, tierLabel, canonicalName, reason });
      filtered.sort((a, b) => a.ballIndex - b.ballIndex);
      knownScores.set(options.playerId, filtered);

      const payload: RoomBallResultPayload = {
        type: 'BALL_RESULT',
        playerId: options.playerId,
        displayName: cleanDisplayName,
        ballIndex,
        runs,
        tierLabel,
        canonicalName,
        reason,
      };
      options.onBallResult(payload);
      syncPresencePlayers();
      await channel.send({
        type: 'broadcast',
        event: 'BALL_RESULT',
        payload,
      });
    },
    leave: async () => {
      closed = true;
      cleanupTimers();
      try {
        await channel.untrack();
        await client.removeChannel(channel);
      } catch {
        // Ignore teardown errors
      }
    },
  };
}
