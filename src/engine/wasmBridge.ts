import { useCallback, useEffect, useRef, useState } from 'react';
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

const PERSISTENCE_SCHEMA_VERSION = 2;
const DAILY_STORAGE_PREFIX = 'sixer_daily_v2_';
const LEGACY_DAILY_STORAGE_PREFIX = 'sixer_daily_v1_';
const MAX_STORED_DAILY_KEYS = 180;
const STALE_INCOMPLETE_DAYS = 7;
const ARCHIVE_COMPLETED_KEYS = 'sixer_archive_completed_v1';
const ACTIVE_DAILY_CLOCK_KEY = 'sixer_daily_active_clock_v1';
const STATS_STORAGE_KEY = 'sixer_stats_v2';
const VAULT_STORAGE_KEY = 'sixer_vault_v1';
const HISTORY_STORAGE_KEY = 'sixer_history_v1';
const USER_PREFS_KEY = 'sixer_prefs_v1';
const ACTIVE_ENDLESS_KEY = 'sixer_active_endless_v1';
const DAILY_DRS_PREFIX = 'sixer_daily_drs_';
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
  schemaVersion?: number;
  dateKey: string;
  results: BallResult[];
  completed: boolean;
  abandoned?: boolean;
  started?: boolean;
}

export interface UserPrefs {
  schemaVersion?: number;
  difficulty: DifficultyMode;
  category: CategoryFilter;
}

export interface PersistedEndlessOver {
  schemaVersion?: number;
  seed: number;
  difficulty: DifficultyMode;
  categoryFilter: CategoryFilter;
  results: BallResult[];
  drsUsed: boolean;
  drsActiveBallIndex?: number | null;
  deadlineMs: number;
  ballIndex: number;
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

export function formatLocalDateKey(isoOrDate?: string | Date): string {
  if (isoOrDate === undefined) {
    return getLocalDateParts().dateKey;
  }
  if (isoOrDate instanceof Date) {
    return Number.isNaN(isoOrDate.getTime())
      ? getLocalDateParts().dateKey
      : getLocalDateParts(isoOrDate).dateKey;
  }
  const trimmed = isoOrDate.trim();
  if (!trimmed) return getLocalDateParts().dateKey;
  // Preserve pure calendar date keys without UTC-midnight timezone shift
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return getLocalDateParts(parsed).dateKey;
  }
  return trimmed.slice(0, 10);
}

export function loadUserPrefs(): UserPrefs {
  try {
    const raw = window.localStorage.getItem(USER_PREFS_KEY);
    if (!raw) return { difficulty: 'medium', category: 'all' };
    const parsed = JSON.parse(raw) as Partial<UserPrefs>;
    const difficulty: DifficultyMode =
      parsed.difficulty === 'easy' || parsed.difficulty === 'hard' || parsed.difficulty === 'medium'
        ? parsed.difficulty
        : 'medium';
    const category = normalizeCategoryFilter(parsed.category);
    return { difficulty, category };
  } catch {
    return { difficulty: 'medium', category: 'all' };
  }
}

export function saveUserPrefs(prefs: Partial<UserPrefs>): UserPrefs {
  const current = loadUserPrefs();
  const next: UserPrefs = {
    difficulty:
      prefs.difficulty === 'easy' || prefs.difficulty === 'hard' || prefs.difficulty === 'medium'
        ? prefs.difficulty
        : current.difficulty,
    category:
      prefs.category !== undefined ? normalizeCategoryFilter(prefs.category) : current.category,
  };
  try {
    window.localStorage.setItem(USER_PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function loadEndlessProgress(): PersistedEndlessOver | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_ENDLESS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedEndlessOver>;
    if (
      !parsed ||
      (parsed.schemaVersion !== undefined &&
        parsed.schemaVersion !== PERSISTENCE_SCHEMA_VERSION) ||
      typeof parsed.seed !== 'number' ||
      !Number.isFinite(parsed.seed) ||
      !Array.isArray(parsed.results) ||
      parsed.results.length >= 6 ||
      !parsed.results.every(
        (r) =>
          r &&
          typeof r === 'object' &&
          typeof r.runs === 'number' &&
          VALID_BALL_RUN_SET.has(r.runs)
      )
    ) {
      window.localStorage.removeItem(ACTIVE_ENDLESS_KEY);
      return null;
    }
    const difficulty: DifficultyMode =
      parsed.difficulty === 'easy' || parsed.difficulty === 'hard' || parsed.difficulty === 'medium'
        ? parsed.difficulty
        : 'medium';
    return {
      schemaVersion: PERSISTENCE_SCHEMA_VERSION,
      seed: parsed.seed >>> 0,
      difficulty,
      categoryFilter: normalizeCategoryFilter(parsed.categoryFilter),
      results: parsed.results,
      drsUsed: Boolean(parsed.drsUsed),
      drsActiveBallIndex:
        typeof parsed.drsActiveBallIndex === 'number' && Number.isInteger(parsed.drsActiveBallIndex)
          ? Math.max(0, Math.min(5, parsed.drsActiveBallIndex))
          : null,
      deadlineMs:
        typeof parsed.deadlineMs === 'number' && Number.isFinite(parsed.deadlineMs)
          ? parsed.deadlineMs
          : 0,
      ballIndex:
        typeof parsed.ballIndex === 'number' && Number.isFinite(parsed.ballIndex)
          ? Math.max(0, Math.min(5, Math.floor(parsed.ballIndex)))
          : parsed.results.length,
    };
  } catch {
    return null;
  }
}

export function saveEndlessProgress(progress: PersistedEndlessOver): void {
  if (!progress.results || progress.results.length >= 6) {
    return;
  }
  try {
    const payload: PersistedEndlessOver = {
      schemaVersion: PERSISTENCE_SCHEMA_VERSION,
      seed: progress.seed >>> 0,
      difficulty: progress.difficulty,
      categoryFilter: normalizeCategoryFilter(progress.categoryFilter),
      results: progress.results,
      drsUsed: Boolean(progress.drsUsed),
      drsActiveBallIndex:
        typeof progress.drsActiveBallIndex === 'number' && Number.isInteger(progress.drsActiveBallIndex)
          ? Math.max(0, Math.min(5, progress.drsActiveBallIndex))
          : null,
      deadlineMs: Number.isFinite(progress.deadlineMs) ? progress.deadlineMs : 0,
      ballIndex: Math.max(0, Math.min(5, Math.floor(progress.ballIndex))),
    };
    window.localStorage.setItem(ACTIVE_ENDLESS_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
}

export function clearEndlessProgress(): void {
  try {
    window.localStorage.removeItem(ACTIVE_ENDLESS_KEY);
  } catch {
    // Ignore storage errors
  }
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

const VALID_BALL_RUN_SET = new Set([0, 1, 2, 3, 4, 6]);

function loadDailyStorage(dateKey: string): PersistedDailyOver | null {
  try {
    const raw = window.localStorage.getItem(`${DAILY_STORAGE_PREFIX}${dateKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedDailyOver;
    if (
      parsed &&
      (parsed.schemaVersion === undefined || parsed.schemaVersion === PERSISTENCE_SCHEMA_VERSION) &&
      parsed.dateKey === dateKey &&
      Array.isArray(parsed.results) &&
      parsed.results.length <= 6 &&
      parsed.results.every(
        (r) =>
          r &&
          typeof r === 'object' &&
          typeof r.runs === 'number' &&
          VALID_BALL_RUN_SET.has(r.runs)
      )
    ) {
      return parsed;
    }
    window.localStorage.removeItem(`${DAILY_STORAGE_PREFIX}${dateKey}`);
    return null;
  } catch {
    return null;
  }
}

export function pruneOldDailyStorageKeys(
  storage: Pick<Storage, 'length' | 'key' | 'getItem' | 'removeItem'> | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : undefined,
  todayKey: string = getLocalDateParts().dateKey,
  curatedDates: readonly string[] = []
): number {
  if (!storage) return 0;
  let removed = 0;
  const curatedSet = new Set(curatedDates);
  const allKeys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k) allKeys.push(k);
  }

  const todayParts = parseDateKeyParts(todayKey);
  const todayUtcMs = todayParts
    ? Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day)
    : Date.now();

  // Clean up stale daily active clock if it belongs to a past date
  try {
    const rawClock = storage.getItem(ACTIVE_DAILY_CLOCK_KEY);
    if (rawClock) {
      const clockParsed = JSON.parse(rawClock) as { dateKey?: unknown; ballIndex?: unknown; deadlineMs?: unknown };
      if (
        !clockParsed ||
        typeof clockParsed !== 'object' ||
        clockParsed.dateKey !== todayKey ||
        !Number.isFinite(clockParsed.ballIndex) ||
        !Number.isFinite(clockParsed.deadlineMs)
      ) {
        storage.removeItem(ACTIVE_DAILY_CLOCK_KEY);
        removed += 1;
      }
    }
  } catch {
    storage.removeItem(ACTIVE_DAILY_CLOCK_KEY);
    removed += 1;
  }

  const validDatedKeys: Array<{ key: string; dateKey: string; isCurated: boolean }> = [];
  for (const key of allKeys) {
    if (key.startsWith(LEGACY_DAILY_STORAGE_PREFIX)) {
      storage.removeItem(key);
      removed += 1;
      continue;
    }
    if (!key.startsWith(DAILY_STORAGE_PREFIX)) continue;
    const dateKey = key.slice(DAILY_STORAGE_PREFIX.length);
    const parts = parseDateKeyParts(dateKey);
    if (!parts) {
      storage.removeItem(key);
      removed += 1;
      continue;
    }
    const raw = storage.getItem(key);
    if (!raw) {
      storage.removeItem(key);
      removed += 1;
      continue;
    }
    let parsed: PersistedDailyOver | null = null;
    try {
      parsed = JSON.parse(raw) as PersistedDailyOver;
    } catch {
      parsed = null;
    }
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.dateKey !== dateKey ||
      !Array.isArray(parsed.results) ||
      parsed.results.length > 6
    ) {
      storage.removeItem(key);
      removed += 1;
      continue;
    }
    const entryUtcMs = Date.UTC(parts.year, parts.month - 1, parts.day);
    const ageDays = Math.floor((todayUtcMs - entryUtcMs) / 86_400_000);
    if (!parsed.completed && dateKey !== todayKey && ageDays > STALE_INCOMPLETE_DAYS) {
      storage.removeItem(key);
      removed += 1;
      continue;
    }
    validDatedKeys.push({ key, dateKey, isCurated: curatedSet.has(dateKey) });
  }

  if (validDatedKeys.length > MAX_STORED_DAILY_KEYS) {
    validDatedKeys.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    let excess = validDatedKeys.length - MAX_STORED_DAILY_KEYS;
    for (const item of validDatedKeys) {
      if (excess <= 0) break;
      if (item.dateKey === todayKey || item.isCurated) continue;
      storage.removeItem(item.key);
      removed += 1;
      excess -= 1;
    }
    for (const item of validDatedKeys) {
      if (excess <= 0) break;
      if (item.dateKey === todayKey) continue;
      storage.removeItem(item.key);
      removed += 1;
      excess -= 1;
    }
  }

  for (const key of allKeys) {
    if (!key.startsWith(DAILY_DRS_PREFIX)) continue;
    const dateKey = key.slice(DAILY_DRS_PREFIX.length);
    const parts = parseDateKeyParts(dateKey);
    if (!parts) {
      storage.removeItem(key);
      removed += 1;
      continue;
    }
    if (dateKey === todayKey) continue;
    const entryUtcMs = Date.UTC(parts.year, parts.month - 1, parts.day);
    const ageDays = Math.floor((todayUtcMs - entryUtcMs) / 86_400_000);
    if (ageDays > STALE_INCOMPLETE_DAYS && storage.getItem(`${DAILY_STORAGE_PREFIX}${dateKey}`) === null) {
      storage.removeItem(key);
      removed += 1;
    }
  }

  return removed;
}

function saveDailyStorage(
  dateKey: string,
  results: BallResult[],
  completed: boolean,
  abandoned?: boolean,
  started?: boolean
): void {
  try {
    const payload: PersistedDailyOver = {
      schemaVersion: PERSISTENCE_SCHEMA_VERSION,
      dateKey,
      results,
      completed,
      ...(abandoned ? { abandoned: true } : {}),
      ...(started ? { started: true } : {}),
    };
    window.localStorage.setItem(`${DAILY_STORAGE_PREFIX}${dateKey}`, JSON.stringify(payload));
    pruneOldDailyStorageKeys(window.localStorage, getLocalDateParts().dateKey);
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
  abandoned: boolean;
  started: boolean;
} {
  const { dateKey } = getLocalDateParts();
  const saved = loadDailyStorage(dateKey);
  if (!saved) {
    return {
      dateKey,
      ballsPlayed: 0,
      totalRuns: 0,
      completed: false,
      abandoned: false,
      started: false,
    };
  }
  return {
    dateKey,
    ballsPlayed: saved.results.length,
    totalRuns: saved.results.reduce((sum, r) => sum + r.runs, 0),
    completed: Boolean(saved.completed || saved.results.length >= 6),
    abandoned: Boolean(saved.abandoned),
    started: Boolean(saved.started || saved.results.length > 0),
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
    const status: DailyArchiveEntry['status'] = saved?.abandoned
      ? 'abandoned'
      : saved?.completed || ballsPlayed >= 6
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
    if (!Array.isArray(parsed)) return [];
    return (parsed as SixRunVaultEntry[]).map((entry) => ({
      ...entry,
      localDateKey: entry.localDateKey || formatLocalDateKey(entry.unlockedAt),
    }));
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
      localDateKey: getLocalDateParts().dateKey,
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

function normalizeAndSortHistory(entries: MatchHistoryEntry[]): MatchHistoryEntry[] {
  const normalized = entries
    .filter((entry): entry is MatchHistoryEntry => Boolean(entry && typeof entry.id === 'string'))
    .map((entry) => ({
      ...entry,
      localDateKey: entry.localDateKey || formatLocalDateKey(entry.playedAt),
    }))
    .sort((a, b) => {
      const tb = Date.parse(b.playedAt);
      const ta = Date.parse(a.playedAt);
      return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
    });

  const seenIds = new Set<string>();
  const seenDailyDates = new Set<string>();
  const deduped: MatchHistoryEntry[] = [];

  for (const entry of normalized) {
    if (seenIds.has(entry.id)) continue;
    seenIds.add(entry.id);
    if (entry.mode === 'DAILY_OVER' && entry.dateKey) {
      if (seenDailyDates.has(entry.dateKey)) continue;
      seenDailyDates.add(entry.dateKey);
    }
    deduped.push(entry);
  }

  return deduped;
}

export function loadMatchHistory(): MatchHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeAndSortHistory(parsed as MatchHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function appendMatchHistory(
  snap: GameStateSnapshot,
  isArchiveDaily: boolean,
  options?: { abandoned?: boolean; ballsPlayed?: number; roomCode?: string | null }
): MatchHistoryEntry[] {
  const existing = loadMatchHistory();
  const baseLabel =
    snap.mode === 'DAILY_OVER'
      ? isArchiveDaily
        ? `Daily #${snap.overNumber} (Archive)`
        : `Daily #${snap.overNumber}`
      : options?.roomCode
        ? `Party • Room ${options.roomCode}`
        : snap.categoryFilter !== 'all'
          ? `${DIFFICULTY_META[snap.difficulty].label} • ${snap.categoryFilter}`
          : `Endless (${DIFFICULTY_META[snap.difficulty].label})`;
  const label = options?.abandoned ? `${baseLabel} (Abandoned)` : baseLabel;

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
    localDateKey: getLocalDateParts().dateKey,
    ...(options?.abandoned
      ? {
          abandoned: true,
          ...(typeof options.ballsPlayed === 'number'
            ? { ballsPlayed: Math.max(0, Math.min(6, options.ballsPlayed)) }
            : {}),
        }
      : {}),
  };

  const next = normalizeAndSortHistory([entry, ...existing]).slice(0, 20);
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
    // Archive Practice overs record completion & history badge only — excluded from Career totals/averages
    return { stats: prev, recorded: true };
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
      const datRelPath =
        typeof __SIXER_DAT_PATH__ !== 'undefined' ? __SIXER_DAT_PATH__ : 'data/sixer.dat';
      const dataUrl = `${import.meta.env.BASE_URL}${datRelPath}`;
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
        const restored = engine.restoreDailyOver(year, month, day, JSON.stringify(saved.results));
        if (!restored) {
          try {
            window.localStorage.removeItem(`${DAILY_STORAGE_PREFIX}${dateKey}`);
          } catch {
            // Ignore storage errors
          }
          engine.startDailyOver(year, month, day);
        }
      } else {
        engine.startDailyOver(year, month, day);
      }

      return engine;
    })();
  }
  return sharedEnginePromise;
}

export function useCricketEngine(
  initialChallenge?: { seed: number; diff: DifficultyMode; cat?: CategoryFilter } | null,
  activeRoomCode?: string | null
) {
  const [engine, setEngine] = useState<WasmGameEngine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gameState, setGameState] = useState<GameStateSnapshot | null>(null);
  const [curatedDailyDates, setCuratedDailyDates] = useState<string[]>([]);
  const [stats, setStats] = useState<PlayerStats>(() => loadStats());
  const [vaultEntries, setVaultEntries] = useState<SixRunVaultEntry[]>(() => loadSixRunVault());
  const [matchHistory, setMatchHistory] = useState<MatchHistoryEntry[]>(() => loadMatchHistory());
  const activeRoomCodeRef = useRef<string | null>(activeRoomCode ?? null);
  activeRoomCodeRef.current = activeRoomCode ?? null;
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
        const curated = readAndFreeVector<string>(instance.getCuratedDailyDates());
        setCuratedDailyDates(curated);
        if (typeof window !== 'undefined') {
          pruneOldDailyStorageKeys(window.localStorage, getLocalDateParts().dateKey, curated);
        }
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

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return;
      const { dateKey } = getLocalDateParts();
      const todayStorageKey = `${DAILY_STORAGE_PREFIX}${dateKey}`;
      if (!event.key || event.key === STATS_STORAGE_KEY) {
        setStats(loadStats());
      }
      if (!event.key || event.key === VAULT_STORAGE_KEY) {
        setVaultEntries(loadSixRunVault());
      }
      if (!event.key || event.key === HISTORY_STORAGE_KEY) {
        setMatchHistory(loadMatchHistory());
      }
      if (!event.key || event.key === todayStorageKey) {
        setDailyCompleted(Boolean(loadDailyStorage(dateKey)?.completed));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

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
      clearEndlessProgress();
      const { stats: nextStats, recorded } = updateStatsOnOverComplete(
        'ENDLESS_NETS',
        snap.results,
        snap.dateKey
      );
      setStats(nextStats);
      if (recorded) {
        setMatchHistory(
          appendMatchHistory(snap, false, { roomCode: activeRoomCodeRef.current })
        );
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
      const isTodayDaily = parts.dateKey === getLocalDateParts().dateKey;
      const saved = loadDailyStorage(parts.dateKey);
      if (saved && saved.results.length > 0) {
        const restored = engine.restoreDailyOver(
          parts.year,
          parts.month,
          parts.day,
          JSON.stringify(saved.results)
        );
        if (!restored) {
          try {
            window.localStorage.removeItem(`${DAILY_STORAGE_PREFIX}${parts.dateKey}`);
          } catch {
            // Ignore storage errors
          }
          engine.startDailyOver(parts.year, parts.month, parts.day);
          if (isTodayDaily) {
            saveDailyStorage(parts.dateKey, [], false, false, true);
          }
        }
      } else {
        engine.startDailyOver(parts.year, parts.month, parts.day);
        if (isTodayDaily && !saved?.completed) {
          saveDailyStorage(parts.dateKey, [], false, false, true);
        }
      }
      const snap = snapshotFromWasm(engine.getGameState());
      setGameState(snap);
      return snap;
    },
    [engine]
  );

  const lastEndlessQuestionIdsRef = useRef<string[]>([]);

  const startEndlessNets = useCallback(
    (
      difficulty: DifficultyMode = 'medium',
      explicitSeed?: number,
      categoryFilter: CategoryFilter = 'all'
    ) => {
      if (!engine) return;
      if (typeof explicitSeed === 'number') {
        engine.startEndlessNetsFiltered(explicitSeed >>> 0, difficulty, categoryFilter);
        const snap = snapshotFromWasm(engine.getGameState());
        lastEndlessQuestionIdsRef.current = snap.questionIds;
        setGameState(snap);
        return;
      }

      const recentSet = new Set(lastEndlessQuestionIdsRef.current);
      let bestSeed = Math.floor(Math.random() * 0xffffffff) >>> 0;
      let bestScore = Number.POSITIVE_INFINITY;

      const maxAttempts = recentSet.size > 0 ? 8 : 1;
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        const candidateSeed = Math.floor(Math.random() * 0xffffffff) >>> 0;
        engine.startEndlessNetsFiltered(candidateSeed, difficulty, categoryFilter);
        const candidateSnap = snapshotFromWasm(engine.getGameState());
        const overlapCount = candidateSnap.questionIds.filter((qid) => recentSet.has(qid)).length;
        const firstRepeatPenalty =
          candidateSnap.questionIds[0] && recentSet.has(candidateSnap.questionIds[0]) ? 10 : 0;
        const penalty = overlapCount + firstRepeatPenalty;
        if (penalty === 0) {
          bestSeed = candidateSeed;
          bestScore = 0;
          break;
        }
        if (penalty < bestScore) {
          bestScore = penalty;
          bestSeed = candidateSeed;
        }
      }

      if (bestScore > 0 && bestScore < Number.POSITIVE_INFINITY) {
        engine.startEndlessNetsFiltered(bestSeed, difficulty, categoryFilter);
      }
      const finalSnap = snapshotFromWasm(engine.getGameState());
      lastEndlessQuestionIdsRef.current = finalSnap.questionIds;
      setGameState(finalSnap);
    },
    [engine]
  );

  const restoreEndlessOver = useCallback(
    (saved: PersistedEndlessOver): GameStateSnapshot | null => {
      if (!engine) return null;
      try {
        const ok = engine.restoreEndlessOver(
          saved.seed >>> 0,
          saved.difficulty,
          saved.categoryFilter ?? 'all',
          JSON.stringify(saved.results)
        );
        if (!ok) {
          clearEndlessProgress();
          return null;
        }
        if (
          typeof saved.drsActiveBallIndex === 'number' &&
          saved.drsActiveBallIndex === saved.results.length &&
          saved.results.length < 6
        ) {
          engine.markDrsUsedOnCurrentBall();
        }
        const restoredSnap = snapshotFromWasm(engine.getGameState());
        setGameState(restoredSnap);
        return restoredSnap;
      } catch {
        clearEndlessProgress();
        return null;
      }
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
    const prevSnap = snapshotFromWasm(engine.getGameState());
    const preAbandonBalls = prevSnap.results.length;
    if (preAbandonBalls >= 6) {
      engine.abandonOver();
      clearDailyActiveClock();
      if (prevSnap.mode === 'ENDLESS_NETS') {
        clearEndlessProgress();
      }
      const snap = snapshotFromWasm(engine.getGameState());
      setGameState(snap);
      return snap;
    }

    engine.abandonOver();
    clearDailyActiveClock();
    const snap = snapshotFromWasm(engine.getGameState());
    setGameState(snap);

    const hasAbandoned = snap.results.some((r) => r.reason === 'abandoned');
    if (hasAbandoned) {
      const todayDateKey = getLocalDateParts().dateKey;
      if (snap.mode === 'DAILY_OVER') {
        const isTodayDaily = snap.dateKey === todayDateKey;
        saveDailyStorage(snap.dateKey, snap.results, true, true);
        if (isTodayDaily) {
          setDailyCompleted(true);
        }
        setMatchHistory(
          appendMatchHistory(snap, !isTodayDaily, {
            abandoned: true,
            ballsPlayed: preAbandonBalls,
          })
        );
      } else {
        clearEndlessProgress();
        setMatchHistory(
          appendMatchHistory(snap, false, {
            abandoned: true,
            ballsPlayed: preAbandonBalls,
            roomCode: activeRoomCodeRef.current,
          })
        );
      }
      return snap;
    }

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
    restoreEndlessOver,
    getMissedSixers,
    getDrsHint,
    markDrsUsedOnCurrentBall,
    abandonOver,
  };
}
