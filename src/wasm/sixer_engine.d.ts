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
  usedDrs: boolean;
}

export interface WasmAmbiguousCandidate {
  entityId: string;
  canonicalName: string;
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
  candidates: WasmVector<WasmAmbiguousCandidate> | WasmAmbiguousCandidate[];
}

export interface WasmMissedSixer {
  entityId: string;
  canonicalName: string;
  fact: string;
}

export interface WasmGameStateSnapshot {
  mode: string;
  difficulty: string;
  categoryFilter: string;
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
  initEncrypted(bytes: Uint8Array): boolean;
  startDailyOver(year: number, month: number, day: number): void;
  restoreDailyOver(year: number, month: number, day: number, savedResultsJson: string): boolean;
  startEndlessNets(randomSeed: number, difficulty: string): void;
  startEndlessNetsFiltered(randomSeed: number, difficulty: string, categoryFilter: string): void;
  restoreEndlessOver(
    randomSeed: number,
    difficulty: string,
    categoryFilter: string,
    savedResultsJson: string
  ): boolean;
  submitAnswer(rawInput: string): WasmSubmissionResult;
  recordTimeout(): WasmSubmissionResult;
  recordSkip(): WasmSubmissionResult;
  markDrsUsedOnCurrentBall(): void;
  abandonOver(): void;
  nextBall(): boolean;
  getGameState(): WasmGameStateSnapshot;
  getCuratedDailyDates(): WasmVector<string>;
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
