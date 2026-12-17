import { useCallback, useEffect, useState } from 'react';
import createSixerEngine, {
  type WasmAmbiguousCandidate,
  type WasmBallResult,
  type WasmGameEngine,
  type WasmGameStateSnapshot,
  type WasmMissedSixer,
  type WasmSubmissionResult,
  type WasmVector,
} from '../wasm/sixer_engine.js';
import { normalizeCategoryFilter } from './shareLinks';
import {
  DIFFICULTY_META,
  type AmbiguousCandidate,
  type BallResult,
  type BallRuns,
  type CategoryFilter,
  type CricketTierLabel,
  type DailyArchiveEntry,
  type DifficultyMode,
  type GameMode,
  type GameStateSnapshot,
  type MatchHistoryEntry,
  type MissedSixer,
  type PlayerStats,
  type SixRunVaultEntry,
  type StadiumSequenceKind,
  type SubmissionResult,
  type SubmitStatus,
} from '../types';

const DAILY_STORAGE_PREFIX = 'sixer_daily_v2_';
const ARCHIVE_COMPLETED_KEYS = 'sixer_archive_completed_v1';
const ACTIVE_DAILY_CLOCK_KEY = 'sixer_daily_active_clock_v1';
const STATS_STORAGE_KEY = 'sixer_stats_v2';
const VAULT_STORAGE_KEY = 'sixer_vault_v1';
const HISTORY_STORAGE_KEY = 'sixer_history_v1';
const DEVICE_ID_KEY = 'sixer_device_id';
const ROOM_SESSION_ID_KEY = 'sixer_room_session_id';

const DAILY_EPOCH_START = '2026-12-01';
const DAILY_EPOCH_UTC_MS = Date.UTC(2026, 11, 1);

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

export interface LocalDateParts {
  year: number;
  month: number;
  day: number;
  dateKey: string;
}

export function getLocalDateParts(now: Date = new Date()): LocalDateParts {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, dateKey };
}

export function parseDateKeyParts(dateKey: string): LocalDateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return { year, month, day, dateKey: `${match[1]}-${match[2]}-${match[3]}` };
}

export function getClientDailyOverNumber(dateKey?: string): number {
  const parts = dateKey ? parseDateKeyParts(dateKey) : getLocalDateParts();
  const target = parts ?? getLocalDateParts();
  const targetUtc = Date.UTC(target.year, target.month - 1, target.day);
  const diffDays = Math.floor((targetUtc - DAILY_EPOCH_UTC_MS) / 86_400_000);
  return Math.max(1, diffDays + 1);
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
    usedDrs: Boolean(raw.usedDrs),
  };
}

function toSubmissionResult(raw: WasmSubmissionResult): SubmissionResult {
  const candidates: AmbiguousCandidate[] = readAndFreeVector<WasmAmbiguousCandidate>(
    raw.candidates
  ).map((cand) => ({
    entityId: cand.entityId,
    canonicalName: cand.canonicalName,
  }));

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
    candidates,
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
    categoryFilter: normalizeCategoryFilter(raw.categoryFilter),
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

function loadCompletedArchiveKeys(): Set<string> {
  try {
    const raw = window.localStorage.getItem(ARCHIVE_COMPLETED_KEYS);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((k): k is string => typeof k === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function markArchiveKeyCompleted(dateKey: string): boolean {
  const existing = loadCompletedArchiveKeys();
  if (existing.has(dateKey)) return false;
  existing.add(dateKey);
  try {
    window.localStorage.setItem(ARCHIVE_COMPLETED_KEYS, JSON.stringify([...existing]));
  } catch {
    // Ignore storage errors
  }
  return true;
}

export interface PersistedDailyActiveClock {
  dateKey: string;
  ballIndex: number;
  deadlineMs: number;
}

export function loadDailyActiveClock(
  dateKey: string,
  ballIndex: number
): PersistedDailyActiveClock | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_DAILY_CLOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedDailyActiveClock;
    if (
      parsed &&
      parsed.dateKey === dateKey &&
      parsed.ballIndex === ballIndex &&
      Number.isFinite(parsed.deadlineMs)
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveDailyActiveClock(
  dateKey: string,
  ballIndex: number,
  deadlineMs: number
): void {
  try {
    const payload: PersistedDailyActiveClock = { dateKey, ballIndex, deadlineMs };
    window.localStorage.setItem(ACTIVE_DAILY_CLOCK_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
}

export function clearDailyActiveClock(): void {
  try {
    window.localStorage.removeItem(ACTIVE_DAILY_CLOCK_KEY);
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

export function getDailyArchiveList(
  curatedDates: string[],
  todayDateKey: string = getLocalDateParts().dateKey
): DailyArchiveEntry[] {
  const todayParts = parseDateKeyParts(todayDateKey) ?? getLocalDateParts();
  const todayUtc = Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day);
  const startParts = parseDateKeyParts(DAILY_EPOCH_START)!;
  const startUtc = Date.UTC(startParts.year, startParts.month - 1, startParts.day);
  const curatedSet = new Set(curatedDates);

  const entries: DailyArchiveEntry[] = [];
  for (let ts = todayUtc - 86_400_000; ts >= startUtc; ts -= 86_400_000) {
    const dt = new Date(ts);
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const d = dt.getUTCDate();
    const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const saved = loadDailyStorage(key);
    const ballsPlayed = saved?.results.length ?? 0;
    const totalRuns = saved?.results.reduce((s, r) => s + r.runs, 0) ?? 0;
    const status: DailyArchiveEntry['status'] =
      saved?.completed || ballsPlayed >= 6
        ? 'completed'
        : ballsPlayed > 0
          ? 'in_progress'
          : 'unplayed';

    entries.push({
      overNumber: getClientDailyOverNumber(key),
      dateKey: key,
      isCurated: curatedSet.has(key),
      status,
      totalRuns,
      ballsPlayed,
    });
  }
  return entries;
}

export function loadSixRunVault(): SixRunVaultEntry[] {
  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SixRunVaultEntry[]) : [];
  } catch {
    return [];
  }
}

function recordSixRunVaultUnlock(result: BallResult): SixRunVaultEntry[] {
  const existing = loadSixRunVault();
  if (result.runs !== 6 || !result.entityId || !result.canonicalName) {
    return existing;
  }
  const key = `${result.questionId}:${result.entityId}`;
  if (existing.some((entry) => entry.key === key)) {
    return existing;
  }
  const next: SixRunVaultEntry[] = [
    {
      key,
      entityId: result.entityId,
      canonicalName: result.canonicalName,
      questionId: result.questionId,
      prompt: result.prompt,
      fact: result.fact,
      unlockedAt: new Date().toISOString(),
    },
    ...existing,
  ];
  try {
    window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function loadMatchHistory(): MatchHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MatchHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function appendMatchHistory(snap: GameStateSnapshot, isArchiveDaily: boolean): MatchHistoryEntry[] {
  const existing = loadMatchHistory();
  const label =
    snap.mode === 'DAILY_OVER'
      ? isArchiveDaily
        ? `Daily #${snap.overNumber} (Archive)`
        : `Daily #${snap.overNumber}`
      : snap.categoryFilter !== 'all'
        ? `${DIFFICULTY_META[snap.difficulty].label} • ${snap.categoryFilter}`
        : `Endless (${DIFFICULTY_META[snap.difficulty].label})`;

  const entry: MatchHistoryEntry = {
    id: `${Date.now()}-${snap.seed}`,
    playedAt: new Date().toISOString(),
    mode: snap.mode,
    label,
    totalRuns: snap.totalRuns,
    sixesCount: snap.results.filter((r) => r.runs === 6).length,
    balls: snap.results.map((r) => r.runs),
    difficulty: snap.difficulty,
    categoryFilter: snap.categoryFilter,
    dateKey: snap.mode === 'DAILY_OVER' ? snap.dateKey : undefined,
  };

  const next = [entry, ...existing].slice(0, 20);
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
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
  dateKey: string,
  options?: { isArchiveDaily?: boolean }
): { stats: PlayerStats; recorded: boolean } {
  const prev = loadStats();
  const isArchiveDaily = Boolean(options?.isArchiveDaily);

  if (mode === 'DAILY_OVER' && !isArchiveDaily && prev.lastDailyDateKey === dateKey) {
    return { stats: prev, recorded: false };
  }

  if (mode === 'DAILY_OVER' && isArchiveDaily) {
    if (!markArchiveKeyCompleted(dateKey)) {
      return { stats: prev, recorded: false };
    }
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

  if (mode === 'DAILY_OVER' && !isArchiveDaily) {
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

  return { stats: next, recorded: true };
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

export function useCricketEngine(
  initialChallenge?: { seed: number; diff: DifficultyMode; cat?: CategoryFilter } | null
) {
  const [engine, setEngine] = useState<WasmGameEngine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gameState, setGameState] = useState<GameStateSnapshot | null>(null);
  const [curatedDailyDates, setCuratedDailyDates] = useState<string[]>([]);
  const [stats, setStats] = useState<PlayerStats>(() => loadStats());
  const [vaultEntries, setVaultEntries] = useState<SixRunVaultEntry[]>(() => loadSixRunVault());
  const [matchHistory, setMatchHistory] = useState<MatchHistoryEntry[]>(() => loadMatchHistory());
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
        setCuratedDailyDates(readAndFreeVector<string>(instance.getCuratedDailyDates()));
        if (initialChallenge) {
          instance.startEndlessNetsFiltered(
            initialChallenge.seed >>> 0,
            initialChallenge.diff,
            initialChallenge.cat ?? 'all'
          );
        }
        const snap = snapshotFromWasm(instance.getGameState());
        setGameState(snap);
        if (snap.mode === 'DAILY_OVER' && snap.dateKey === getLocalDateParts().dateKey && snap.results.length >= 6) {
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

    const lastBall = snap.results[snap.results.length - 1];
    if (lastBall && lastBall.runs === 6) {
      setVaultEntries(recordSixRunVaultUnlock(lastBall));
    }

    const todayDateKey = getLocalDateParts().dateKey;
    if (snap.mode === 'DAILY_OVER') {
      const completed = snap.results.length >= 6;
      const isTodayDaily = snap.dateKey === todayDateKey;
      const prevSaved = loadDailyStorage(snap.dateKey);
      saveDailyStorage(snap.dateKey, snap.results, completed);

      if (completed) {
        if (isTodayDaily) {
          setDailyCompleted(true);
        }
        if (isTodayDaily || !prevSaved?.completed) {
          const { stats: nextStats, recorded } = updateStatsOnOverComplete(
            'DAILY_OVER',
            snap.results,
            snap.dateKey,
            { isArchiveDaily: !isTodayDaily }
          );
          setStats(nextStats);
          if (recorded) {
            setMatchHistory(appendMatchHistory(snap, !isTodayDaily));
          }
        }
      }
    } else if (snap.results.length >= 6) {
      const { stats: nextStats, recorded } = updateStatsOnOverComplete(
        'ENDLESS_NETS',
        snap.results,
        snap.dateKey
      );
      setStats(nextStats);
      if (recorded) {
        setMatchHistory(appendMatchHistory(snap, false));
      }
    }

    return snap;
  }, []);

  const submitAnswer = useCallback(
    (rawInput: string): SubmissionResult => {
      if (!engine) {
        throw new Error('Engine not initialized.');
      }
      const raw = engine.submitAnswer(rawInput);
      const parsed = toSubmissionResult(raw);
      if (parsed.status === 'VALID') {
        syncAfterBallResolved(engine);
      }
      return parsed;
    },
    [engine, syncAfterBallResolved]
  );

  const recordTimeout = useCallback((): SubmissionResult => {
    if (!engine) {
      throw new Error('Engine not initialized.');
    }
    const raw = engine.recordTimeout();
    const parsed = toSubmissionResult(raw);
    syncAfterBallResolved(engine);
    return parsed;
  }, [engine, syncAfterBallResolved]);

  const recordSkip = useCallback((): SubmissionResult => {
    if (!engine) {
      throw new Error('Engine not initialized.');
    }
    const raw = engine.recordSkip();
    const parsed = toSubmissionResult(raw);
    syncAfterBallResolved(engine);
    return parsed;
  }, [engine, syncAfterBallResolved]);

  const nextBall = useCallback((): boolean => {
    if (!engine) return false;
    const hasMore = engine.nextBall();
    setGameState(snapshotFromWasm(engine.getGameState()));
    return hasMore;
  }, [engine]);

  const startDailyOver = useCallback(
    (targetDate?: LocalDateParts): GameStateSnapshot | null => {
      if (!engine) return null;
      const parts = targetDate ?? getLocalDateParts();
      const saved = loadDailyStorage(parts.dateKey);
      if (saved && saved.results.length > 0) {
        engine.restoreDailyOver(parts.year, parts.month, parts.day, JSON.stringify(saved.results));
      } else {
        engine.startDailyOver(parts.year, parts.month, parts.day);
      }
      const snap = snapshotFromWasm(engine.getGameState());
      setGameState(snap);
      return snap;
    },
    [engine]
  );

  const startEndlessNets = useCallback(
    (
      difficulty: DifficultyMode = 'medium',
      explicitSeed?: number,
      categoryFilter: CategoryFilter = 'all'
    ) => {
      if (!engine) return;
      const seed =
        typeof explicitSeed === 'number'
          ? explicitSeed >>> 0
          : Math.floor(Math.random() * 0xffffffff) >>> 0;
      engine.startEndlessNetsFiltered(seed, difficulty, categoryFilter);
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

  const markDrsUsedOnCurrentBall = useCallback(() => {
    if (!engine) return;
    engine.markDrsUsedOnCurrentBall();
  }, [engine]);

  const abandonOver = useCallback((): GameStateSnapshot | null => {
    if (!engine) return null;
    engine.abandonOver();
    clearDailyActiveClock();
    return syncAfterBallResolved(engine);
  }, [engine, syncAfterBallResolved]);

  return {
    ready: Boolean(engine && gameState),
    error,
    gameState,
    curatedDailyDates,
    stats,
    vaultEntries,
    matchHistory,
    dailyCompleted,
    submitAnswer,
    recordTimeout,
    recordSkip,
    nextBall,
    startDailyOver,
    startEndlessNets,
    getMissedSixers,
    getDrsHint,
    markDrsUsedOnCurrentBall,
    abandonOver,
  };
}
