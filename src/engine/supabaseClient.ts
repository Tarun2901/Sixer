import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { DifficultyMode, MultiplayerPlayer, RarityStats } from '../types';
import { normalizeRoomCode } from './shareLinks';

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
}

export interface RoomBallResultPayload {
  type: 'BALL_RESULT';
  playerId: string;
  displayName: string;
  ballIndex: number;
  runs: number;
  tierLabel: string;
}

interface PresenceMeta {
  playerId: string;
  displayName: string;
  isHost: boolean;
  joinedAt: string;
}

export interface RoomController {
  roomCode: string;
  sendStartMatch: (seed: number, difficulty: DifficultyMode) => Promise<void>;
  sendBallResult: (ballIndex: number, runs: number, tierLabel: string) => Promise<void>;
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
  const channelName = `sixer:room:${code}`;
  options.onStatusChange('connecting');

  const knownScores = new Map<string, MultiplayerPlayer['balls']>();

  const channel: RealtimeChannel = client.channel(channelName, {
    config: {
      broadcast: { self: false },
      presence: { key: options.playerId },
    },
  });

  const syncPresencePlayers = () => {
    const state = channel.presenceState<PresenceMeta>();
    const list: MultiplayerPlayer[] = [];
    for (const metas of Object.values(state)) {
      const latest = metas[0];
      if (!latest) continue;
      list.push({
        playerId: latest.playerId,
        displayName: latest.displayName,
        isHost: Boolean(latest.isHost),
        joinedAt: latest.joinedAt,
        balls: knownScores.get(latest.playerId) ?? [],
      });
    }
    list.sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
    options.onPlayersChange(list.slice(0, 6));
  };

  channel
    .on('presence', { event: 'sync' }, () => {
      syncPresencePlayers();
    })
    .on('broadcast', { event: 'START_MATCH' }, ({ payload }) => {
      const msg = payload as Partial<RoomStartMatchPayload> | null;
      if (!msg || msg.type !== 'START_MATCH' || typeof msg.seed !== 'number') return;
      const difficulty: DifficultyMode =
        msg.difficulty === 'easy' || msg.difficulty === 'hard' || msg.difficulty === 'medium'
          ? msg.difficulty
          : 'medium';
      knownScores.clear();
      syncPresencePlayers();
      options.onStartMatch({
        type: 'START_MATCH',
        seed: msg.seed >>> 0,
        difficulty,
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
      });
      filtered.sort((a, b) => a.ballIndex - b.ballIndex);
      knownScores.set(msg.playerId, filtered);
      options.onBallResult({
        type: 'BALL_RESULT',
        playerId: msg.playerId,
        displayName: typeof msg.displayName === 'string' ? msg.displayName : 'Player',
        ballIndex: msg.ballIndex,
        runs: msg.runs,
        tierLabel: typeof msg.tierLabel === 'string' ? msg.tierLabel : '',
      });
      syncPresencePlayers();
    });

  channel.subscribe(async (status) => {
    if (status === 'SUBSCRIBED') {
      try {
        await channel.track({
          playerId: options.playerId,
          displayName: options.displayName,
          isHost: options.isHost,
          joinedAt: new Date().toISOString(),
        });
        options.onStatusChange('connected');
      } catch {
        options.onStatusChange('error', 'Unable to join room presence.');
      }
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      options.onStatusChange('error', 'Realtime connection interrupted.');
    }
  });

  return {
    roomCode: code,
    sendStartMatch: async (seed: number, difficulty: DifficultyMode) => {
      const payload: RoomStartMatchPayload = {
        type: 'START_MATCH',
        seed: seed >>> 0,
        difficulty,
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
    sendBallResult: async (ballIndex: number, runs: number, tierLabel: string) => {
      const existing = knownScores.get(options.playerId) ?? [];
      const filtered = existing.filter((b) => b.ballIndex !== ballIndex);
      filtered.push({ ballIndex, runs, tierLabel });
      filtered.sort((a, b) => a.ballIndex - b.ballIndex);
      knownScores.set(options.playerId, filtered);

      const payload: RoomBallResultPayload = {
        type: 'BALL_RESULT',
        playerId: options.playerId,
        displayName: options.displayName,
        ballIndex,
        runs,
        tierLabel,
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
      try {
        await channel.untrack();
        await client.removeChannel(channel);
      } catch {
        // Ignore teardown errors
      }
    },
  };
}
