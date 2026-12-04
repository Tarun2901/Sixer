export type BallRuns = 0 | 1 | 2 | 3 | 4 | 6;

export type CricketTierLabel =
  | 'Clean Bowled'
  | 'Tap & Run'
  | 'Quick Double'
  | 'All-Run Three'
  | 'Vintage Cut'
  | 'Out of the Park';

export type GameMode = 'DAILY_OVER' | 'ENDLESS_NETS';

export type SubmitStatus =
  | 'VALID'
  | 'ALREADY_USED'
  | 'AMBIGUOUS'
  | 'WRONG_FOR_PROMPT'
  | 'NOT_FOUND'
  | 'EMPTY';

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
}

export interface MissedSixer {
  entityId: string;
  canonicalName: string;
  fact: string;
}

export interface GameStateSnapshot {
  mode: GameMode;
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
  dailyOversPlayed: number;
  dailyBestScore: number;
  totalSixes: number;
  totalRuns: number;
  currentDailyStreak: number;
  lastDailyDateKey: string | null;
}

export type StadiumSequenceKind = 'idle' | '0' | '1' | '2' | '3' | '4' | '6';
