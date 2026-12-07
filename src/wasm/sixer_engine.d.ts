export interface WasmVector<T> {
  size(): number;
  get(index: number): T;
  delete(): void;
}

export interface WasmBallResult {
  ballIndex: number;
  questionId: string;
  prompt: string;
  category: string;
  runs: number;
  tierLabel: string;
  entityId: string;
  canonicalName: string;
  fact: string;
  autoCorrectedFrom: string;
  reason: string;
}

export interface WasmSubmissionResult {
  status: string;
  runs: number;
  tierLabel: string;
  entityId: string;
  canonicalName: string;
  matchedInput: string;
  wasAutoCorrected: boolean;
  fact: string;
  animationType: string;
  message: string;
}

export interface WasmMissedSixer {
  entityId: string;
  canonicalName: string;
  fact: string;
}

export interface WasmGameStateSnapshot {
  mode: string;
  difficulty: string;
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
  questionIds: WasmVector<string>;
  results: WasmVector<WasmBallResult>;
  rankTitle: string;
  rankSubtitle: string;
  shareText: string;
}

export interface WasmGameEngine {
  init(entitiesJson: string, questionsJson: string, dailyOversJson: string): boolean;
  startDailyOver(year: number, month: number, day: number): void;
  restoreDailyOver(year: number, month: number, day: number, savedResultsJson: string): boolean;
  startEndlessNets(randomSeed: number, difficulty: string): void;
  submitAnswer(rawInput: string): WasmSubmissionResult;
  recordTimeout(): WasmSubmissionResult;
  recordSkip(): WasmSubmissionResult;
  nextBall(): boolean;
  getGameState(): WasmGameStateSnapshot;
  getMissedSixers(ballIndex: number): WasmVector<WasmMissedSixer>;
  getDrsHint(ballIndex: number): string;
  getShareText(): string;
  entityCount(): number;
  questionCount(): number;
  bkTreeSize(): number;
  delete(): void;
}

export interface SixerWasmModule {
  GameEngine: new () => WasmGameEngine;
}

export default function createSixerEngine(moduleArg?: Record<string, unknown>): Promise<SixerWasmModule>;
