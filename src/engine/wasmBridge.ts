import { useCallback, useEffect, useState } from 'react';
import createSixerEngine, {
  type WasmBallResult,
  type WasmGameEngine,
  type WasmGameStateSnapshot,
  type WasmMissedSixer,
  type WasmVector,
} from '../wasm/sixer_engine.js';
import type {
  BallResult,
  BallRuns,
  CricketTierLabel,
  DifficultyMode,
  GameMode,
  GameStateSnapshot,
  MissedSixer,
  PlayerStats,
  StadiumSequenceKind,
  SubmissionResult,
  SubmitStatus,
} from '../types';

const DAILY_STORAGE_PREFIX = 'sixer_daily_v2_';
const STATS_STORAGE_KEY = 'sixer_stats_v2';
const DEVICE_ID_KEY = 'sixer_device_id';
const ROOM_SESSION_ID_KEY = 'sixer_room_session_id';

function createRandomUuid(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated = createRandomUuid();
    window.localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return 'local-device';
  }
}

export function getOrCreateRoomPlayerId(): string {
  try {
    const existing = window.sessionStorage.getItem(ROOM_SESSION_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated = createRandomUuid();
    window.sessionStorage.setItem(ROOM_SESSION_ID_KEY, generated);
    return generated;
  } catch {
    return createRandomUuid();
  }
}

function createDefaultStats(): PlayerStats {
  return {
    deviceId: getOrCreateDeviceId(),
    dailyOversPlayed: 0,
    dailyBestScore: 0,
    totalOversPlayed: 0,
    totalBallsPlayed: 0,
    totalSixes: 0,
    totalRuns: 0,
    currentDailyStreak: 0,
    bestDailyStreak: 0,
    lastDailyDateKey: null,
  };
}

interface PersistedDailyOver {
  dateKey: string;
  results: BallResult[];
  completed: boolean;
}

let sharedEnginePromise: Promise<WasmGameEngine> | null = null;

function getLocalDateParts(now: Date = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, dateKey };
}

function readAndFreeVector<T>(vec: WasmVector<T> | T[]): T[] {
  if (Array.isArray(vec)) return vec;
  const out: T[] = [];
  const len = vec.size();
  for (let i = 0; i < len; i++) {
    out.push(vec.get(i));
  }
  vec.delete();
  return out;
}

function toBallResult(raw: WasmBallResult): BallResult {
  return {
    ballIndex: raw.ballIndex,
    questionId: raw.questionId,
    prompt: raw.prompt,
    category: raw.category,
    runs: raw.runs as BallRuns,
    tierLabel: raw.tierLabel as CricketTierLabel,
    entityId: raw.entityId,
    canonicalName: raw.canonicalName,
    fact: raw.fact,
    autoCorrectedFrom: raw.autoCorrectedFrom,
    reason: raw.reason,
  };
}

function snapshotFromWasm(raw: WasmGameStateSnapshot): GameStateSnapshot {
  const questionIds = readAndFreeVector<string>(raw.questionIds);
  const results = readAndFreeVector<WasmBallResult>(raw.results).map(toBallResult);
  const difficulty: DifficultyMode =
    raw.difficulty === 'easy' || raw.difficulty === 'hard' || raw.difficulty === 'medium'
      ? raw.difficulty
      : 'medium';

  return {
    mode: raw.mode === 'ENDLESS_NETS' ? 'ENDLESS_NETS' : 'DAILY_OVER',
    difficulty,
    timeLimitSeconds: raw.timeLimitSeconds > 0 ? raw.timeLimitSeconds : 25,
    seed: raw.seed >>> 0,
    dateKey: raw.dateKey,
    overNumber: raw.overNumber,
    currentBallIndex: raw.currentBallIndex,
    totalRuns: raw.totalRuns,
    isOverComplete: raw.isOverComplete,
    currentQuestionId: raw.currentQuestionId,
    currentPrompt: raw.currentPrompt,
    currentCategory: raw.currentCategory,
    questionIds,
    results,
    rankTitle: raw.rankTitle,
    rankSubtitle: raw.rankSubtitle,
    shareText: raw.shareText,
  };
}

function loadDailyStorage(dateKey: string): PersistedDailyOver | null {
  try {
    const raw = window.localStorage.getItem(`${DAILY_STORAGE_PREFIX}${dateKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedDailyOver;
    if (parsed && parsed.dateKey === dateKey && Array.isArray(parsed.results)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveDailyStorage(dateKey: string, results: BallResult[], completed: boolean): void {
  try {
    const payload: PersistedDailyOver = { dateKey, results, completed };
    window.localStorage.setItem(`${DAILY_STORAGE_PREFIX}${dateKey}`, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
}

export function getTodayDailyProgress(): {
  dateKey: string;
  ballsPlayed: number;
  totalRuns: number;
  completed: boolean;
} {
  const { dateKey } = getLocalDateParts();
  const saved = loadDailyStorage(dateKey);
  if (!saved) {
    return { dateKey, ballsPlayed: 0, totalRuns: 0, completed: false };
  }
  return {
    dateKey,
    ballsPlayed: saved.results.length,
    totalRuns: saved.results.reduce((sum, r) => sum + r.runs, 0),
    completed: Boolean(saved.completed || saved.results.length >= 6),
  };
}

function loadStats(): PlayerStats {
  const base = createDefaultStats();
  try {
    const raw = window.localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<PlayerStats>;
    const legacyOvers = parsed.dailyOversPlayed ?? 0;
    const currentStreak = parsed.currentDailyStreak ?? 0;
    return {
      ...base,
      ...parsed,
      deviceId: base.deviceId,
      totalOversPlayed: parsed.totalOversPlayed ?? legacyOvers,
      totalBallsPlayed: parsed.totalBallsPlayed ?? legacyOvers * 6,
      bestDailyStreak: Math.max(parsed.bestDailyStreak ?? 0, currentStreak),
    };
  } catch {
    return base;
  }
}

function isPreviousCalendarDay(prevKey: string | null, currentKey: string): boolean {
  if (!prevKey) return false;
  const [py, pm, pd] = prevKey.split('-').map(Number);
  const [cy, cm, cd] = currentKey.split('-').map(Number);
  return Date.UTC(cy, cm - 1, cd) - Date.UTC(py, pm - 1, pd) === 86_400_000;
}

function updateStatsOnOverComplete(
  mode: GameMode,
  results: BallResult[],
  dateKey: string
): PlayerStats {
  const prev = loadStats();
  if (mode === 'DAILY_OVER' && prev.lastDailyDateKey === dateKey) {
    return prev;
  }

  const overRuns = results.reduce((sum, r) => sum + r.runs, 0);
  const overSixes = results.filter((r) => r.runs === 6).length;

  const next: PlayerStats = {
    ...prev,
    totalOversPlayed: prev.totalOversPlayed + 1,
    totalBallsPlayed: prev.totalBallsPlayed + results.length,
    totalRuns: prev.totalRuns + overRuns,
    totalSixes: prev.totalSixes + overSixes,
  };

  if (mode === 'DAILY_OVER') {
    next.dailyOversPlayed = prev.dailyOversPlayed + 1;
    next.dailyBestScore = Math.max(prev.dailyBestScore, overRuns);
    next.currentDailyStreak = isPreviousCalendarDay(prev.lastDailyDateKey, dateKey)
      ? prev.currentDailyStreak + 1
      : 1;
    next.bestDailyStreak = Math.max(prev.bestDailyStreak, next.currentDailyStreak);
    next.lastDailyDateKey = dateKey;
  }

  try {
    window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }

  return next;
}

async function getInitializedEngine(): Promise<WasmGameEngine> {
  if (!sharedEnginePromise) {
    sharedEnginePromise = (async () => {
      const dataUrl = `${import.meta.env.BASE_URL}data/sixer.dat`;
      const [wasmModule, dataBytes] = await Promise.all([
        createSixerEngine(),
        fetch(dataUrl).then(async (res) => {
          if (!res.ok) {
            throw new Error(`Failed to load encrypted match data (${res.status}).`);
          }
          return new Uint8Array(await res.arrayBuffer());
        }),
      ]);
      const engine = new wasmModule.GameEngine();
      const ok = engine.initEncrypted(dataBytes);
      dataBytes.fill(0);
      if (!ok) {
        throw new Error('Failed to initialize the match scorebook engine.');
      }

      const { year, month, day, dateKey } = getLocalDateParts();
      const saved = loadDailyStorage(dateKey);
      if (saved && saved.results.length > 0) {
        engine.restoreDailyOver(year, month, day, JSON.stringify(saved.results));
      } else {
        engine.startDailyOver(year, month, day);
      }

      return engine;
    })();
  }
  return sharedEnginePromise;
}

export function useCricketEngine(initialChallenge?: { seed: number; diff: DifficultyMode } | null) {
  const [engine, setEngine] = useState<WasmGameEngine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gameState, setGameState] = useState<GameStateSnapshot | null>(null);
  const [stats, setStats] = useState<PlayerStats>(() => loadStats());
  const [dailyCompleted, setDailyCompleted] = useState<boolean>(() => {
    const { dateKey } = getLocalDateParts();
    return Boolean(loadDailyStorage(dateKey)?.completed);
  });

  useEffect(() => {
    let active = true;
    getInitializedEngine()
      .then((instance) => {
        if (!active) return;
        setEngine(instance);
        if (initialChallenge) {
          instance.startEndlessNets(initialChallenge.seed >>> 0, initialChallenge.diff);
        }
        const snap = snapshotFromWasm(instance.getGameState());
        setGameState(snap);
        if (snap.mode === 'DAILY_OVER' && snap.results.length >= 6) {
          setDailyCompleted(true);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load the match engine.');
      });

    return () => {
      active = false;
    };
  }, [initialChallenge]);

  const syncAfterBallResolved = useCallback((instance: WasmGameEngine) => {
    const snap = snapshotFromWasm(instance.getGameState());
    setGameState(snap);

    if (snap.mode === 'DAILY_OVER') {
      const completed = snap.results.length >= 6;
      saveDailyStorage(snap.dateKey, snap.results, completed);
      if (completed) {
        setDailyCompleted(true);
        setStats(updateStatsOnOverComplete('DAILY_OVER', snap.results, snap.dateKey));
      }
    } else if (snap.results.length >= 6) {
      setStats(updateStatsOnOverComplete('ENDLESS_NETS', snap.results, snap.dateKey));
    }

    return snap;
  }, []);

  const submitAnswer = useCallback(
    (rawInput: string): SubmissionResult => {
      if (!engine) {
        throw new Error('Engine not initialized.');
      }
      const raw = engine.submitAnswer(rawInput);
      if (raw.status === 'VALID') {
        syncAfterBallResolved(engine);
      }
      return {
        status: raw.status as SubmitStatus,
        runs: raw.runs as BallRuns,
        tierLabel: raw.tierLabel as CricketTierLabel,
        entityId: raw.entityId,
        canonicalName: raw.canonicalName,
        matchedInput: raw.matchedInput,
        wasAutoCorrected: raw.wasAutoCorrected,
        fact: raw.fact,
        animationType: raw.animationType as StadiumSequenceKind,
        message: raw.message,
      };
    },
    [engine, syncAfterBallResolved]
  );

  const recordTimeout = useCallback((): SubmissionResult => {
    if (!engine) {
      throw new Error('Engine not initialized.');
    }
    const raw = engine.recordTimeout();
    syncAfterBallResolved(engine);
    return {
      status: raw.status as SubmitStatus,
      runs: raw.runs as BallRuns,
      tierLabel: raw.tierLabel as CricketTierLabel,
      entityId: raw.entityId,
      canonicalName: raw.canonicalName,
      matchedInput: raw.matchedInput,
      wasAutoCorrected: raw.wasAutoCorrected,
      fact: raw.fact,
      animationType: raw.animationType as StadiumSequenceKind,
      message: raw.message,
    };
  }, [engine, syncAfterBallResolved]);

  const recordSkip = useCallback((): SubmissionResult => {
    if (!engine) {
      throw new Error('Engine not initialized.');
    }
    const raw = engine.recordSkip();
    syncAfterBallResolved(engine);
    return {
      status: raw.status as SubmitStatus,
      runs: raw.runs as BallRuns,
      tierLabel: raw.tierLabel as CricketTierLabel,
      entityId: raw.entityId,
      canonicalName: raw.canonicalName,
      matchedInput: raw.matchedInput,
      wasAutoCorrected: raw.wasAutoCorrected,
      fact: raw.fact,
      animationType: raw.animationType as StadiumSequenceKind,
      message: raw.message,
    };
  }, [engine, syncAfterBallResolved]);

  const nextBall = useCallback((): boolean => {
    if (!engine) return false;
    const hasMore = engine.nextBall();
    setGameState(snapshotFromWasm(engine.getGameState()));
    return hasMore;
  }, [engine]);

  const startDailyOver = useCallback(() => {
    if (!engine) return;
    const { year, month, day, dateKey } = getLocalDateParts();
    const saved = loadDailyStorage(dateKey);
    if (saved && saved.results.length > 0) {
      engine.restoreDailyOver(year, month, day, JSON.stringify(saved.results));
    } else {
      engine.startDailyOver(year, month, day);
    }
    setGameState(snapshotFromWasm(engine.getGameState()));
  }, [engine]);

  const startEndlessNets = useCallback(
    (difficulty: DifficultyMode = 'medium', explicitSeed?: number) => {
      if (!engine) return;
      const seed =
        typeof explicitSeed === 'number'
          ? explicitSeed >>> 0
          : Math.floor(Math.random() * 0xffffffff) >>> 0;
      engine.startEndlessNets(seed, difficulty);
      setGameState(snapshotFromWasm(engine.getGameState()));
    },
    [engine]
  );

  const getMissedSixers = useCallback(
    (ballIndex: number): MissedSixer[] => {
      if (!engine) return [];
      const rawVec = engine.getMissedSixers(ballIndex);
      return readAndFreeVector<WasmMissedSixer>(rawVec).map((item) => ({
        entityId: item.entityId,
        canonicalName: item.canonicalName,
        fact: item.fact,
      }));
    },
    [engine]
  );

  const getDrsHint = useCallback(
    (ballIndex: number): string => {
      if (!engine) return '';
      return engine.getDrsHint(ballIndex);
    },
    [engine]
  );

  return {
    ready: Boolean(engine && gameState),
    error,
    gameState,
    stats,
    dailyCompleted,
    submitAnswer,
    recordTimeout,
    recordSkip,
    nextBall,
    startDailyOver,
    startEndlessNets,
    getMissedSixers,
    getDrsHint,
  };
}
