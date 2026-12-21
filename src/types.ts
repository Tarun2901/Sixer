export type BallRuns = 0 | 1 | 2 | 3 | 4 | 6;

export type CricketTierLabel =
  | 'Clean Bowled'
  | 'Tap & Run'
  | 'Quick Double'
  | 'All-Run Three'
  | 'Vintage Cut'
  | 'Out of the Park';

export type GameMode = 'DAILY_OVER' | 'ENDLESS_NETS';

export type DifficultyMode = 'easy' | 'medium' | 'hard';

export type CategoryFilter =
  | 'all'
  | 'Players'
  | 'Records & Tournaments'
  | 'Grounds'
  | 'Teams'
  | 'Coaches';

export const CATEGORY_OPTIONS: Array<{
  id: CategoryFilter;
  label: string;
  shortLabel: string;
}> = [
  { id: 'all', label: 'All Categories', shortLabel: 'All' },
  { id: 'Players', label: 'Players', shortLabel: 'Players' },
  { id: 'Records & Tournaments', label: 'Records & ICC', shortLabel: 'Records' },
  { id: 'Grounds', label: 'Grounds', shortLabel: 'Grounds' },
  { id: 'Teams', label: 'Teams', shortLabel: 'Teams' },
  { id: 'Coaches', label: 'Coaches', shortLabel: 'Coaches' },
];

export const DIFFICULTY_META: Record<
  DifficultyMode,
  { label: string; seconds: number; description: string }
> = {
  easy: {
    label: 'Powerplay',
    seconds: 30,
    description: '30s clock, accessible pool, generous spelling tolerance',
  },
  medium: {
    label: 'ODI',
    seconds: 25,
    description: '25s clock, balanced pool, standard spelling tolerance',
  },
  hard: {
    label: 'Test Match',
    seconds: 15,
    description: '15s clock, deep-cut pool, strict spelling tolerance',
  },
};

export type SubmitStatus =
  | 'VALID'
  | 'ALREADY_USED'
  | 'AMBIGUOUS'
  | 'WRONG_FOR_PROMPT'
  | 'NOT_FOUND'
  | 'EMPTY';

export interface AmbiguousCandidate {
  entityId: string;
  canonicalName: string;
}

export interface BallResult {
  ballIndex: number;
  questionId: string;
  prompt: string;
  category: string;
  runs: BallRuns;
  tierLabel: CricketTierLabel;
  entityId: string;
  canonicalName: string;
  fact: string;
  autoCorrectedFrom: string;
  reason: string;
  usedDrs?: boolean;
}

export interface SubmissionResult {
  status: SubmitStatus;
  runs: BallRuns;
  tierLabel: CricketTierLabel;
  entityId: string;
  canonicalName: string;
  matchedInput: string;
  wasAutoCorrected: boolean;
  fact: string;
  animationType: StadiumSequenceKind;
  message: string;
  candidates: AmbiguousCandidate[];
}

export interface MissedSixer {
  entityId: string;
  canonicalName: string;
  fact: string;
}

export interface GameStateSnapshot {
  mode: GameMode;
  difficulty: DifficultyMode;
  categoryFilter: CategoryFilter;
  timeLimitSeconds: number;
  seed: number;
  dateKey: string;
  overNumber: number;
  currentBallIndex: number;
  totalRuns: number;
  isOverComplete: boolean;
  currentQuestionId: string;
  currentPrompt: string;
  currentCategory: string;
  questionIds: string[];
  results: BallResult[];
  rankTitle: string;
  rankSubtitle: string;
  shareText: string;
}

export interface PlayerStats {
  deviceId: string;
  dailyOversPlayed: number;
  dailyBestScore: number;
  totalOversPlayed: number;
  totalBallsPlayed: number;
  totalSixes: number;
  totalRuns: number;
  currentDailyStreak: number;
  bestDailyStreak: number;
  lastDailyDateKey: string | null;
}

export interface ChallengePayload {
  seed: number;
  diff: DifficultyMode;
  cat?: CategoryFilter;
  rivalScore: number;
  rivalBalls: number[];
}

export interface MultiplayerBallScore {
  ballIndex: number;
  runs: number;
  tierLabel: string;
  canonicalName?: string;
  reason?: string;
}

export interface MultiplayerPlayer {
  playerId: string;
  displayName: string;
  isHost: boolean;
  joinedAt: string;
  balls: MultiplayerBallScore[];
}

export interface RarityStats {
  percentage: number;
  totalPicks: number;
}

export interface DailyLeaderboardRow {
  displayName: string;
  totalRuns: number;
  sixesCount: number;
  isMe: boolean;
}

export interface DailyLeaderboardData {
  totalPlayers: number;
  rank: number | null;
  percentile: number | null;
  leaderboard: DailyLeaderboardRow[];
}

export interface DailyArchiveEntry {
  overNumber: number;
  dateKey: string;
  isCurated: boolean;
  status: 'completed' | 'in_progress' | 'unplayed' | 'abandoned';
  totalRuns: number;
  ballsPlayed: number;
}

export interface SixRunVaultEntry {
  key: string;
  entityId: string;
  canonicalName: string;
  questionId: string;
  prompt: string;
  fact: string;
  unlockedAt: string;
  localDateKey?: string;
}

export interface MatchHistoryEntry {
  id: string;
  playedAt: string;
  mode: GameMode;
  label: string;
  totalRuns: number;
  sixesCount: number;
  balls: number[];
  difficulty: DifficultyMode;
  categoryFilter: CategoryFilter;
  dateKey?: string;
  abandoned?: boolean;
  ballsPlayed?: number;
  localDateKey?: string;
}

export type StadiumSequenceKind = 'idle' | '0' | '1' | '2' | '3' | '4' | '6';

export type PresenceMode = 'lobby' | 'daily' | 'endless' | 'party';

export interface LivePresenceSnapshot {
  totalOnline: number;
  byMode: Record<PresenceMode, number>;
  connected: boolean;
}

export type RewardCardTier = 'bronze' | 'silver' | 'gold' | 'icon';

export interface RewardCardStats {
  pow: number; // Sixes in the over
  bnd: number; // Total boundaries (4s + 6s)
  tot: number; // Total runs (0-36)
  spd: string; // Average answer seconds (e.g. "4.2s" or "—")
  rar: number; // Highest single-ball runs (0,1,2,3,4,6)
}

export interface RewardCardRecord {
  schemaVersion: number;
  id: string;
  tier: RewardCardTier;
  archetypeTitle: string;
  tierLabel: string;
  serial: number;
  serialCode: string; // e.g. "Gold #0042"
  balls: BallRuns[];
  stats: RewardCardStats;
  mode: GameMode | 'PARTY';
  modeLabel: string;
  dateKey: string;
  difficulty: DifficultyMode;
  categoryFilter: CategoryFilter;
  dailyOverNumber?: number;
  overInstanceId?: string;
  assisted: boolean;
  earnedAt: string;
}

export interface SponsorConfig {
  id: string;
  name: string;
  tagline?: string;
  url?: string;
  tiers: RewardCardTier[];
  activeFrom?: string;
  activeThrough?: string;
}
