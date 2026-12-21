import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, Award, Infinity as InfinityIcon } from 'lucide-react';
import {
  ROOM_CODE_LENGTH,
  clearUrlQueryParams,
  normalizeRoomCode,
  parseChallengeFromUrl,
  parseRoomCodeFromUrl,
  sanitizeDisplayName,
  sanitizeDisplayNameInput,
} from './engine/shareLinks';
import { MUTE_STORAGE_KEY, soundEngine } from './engine/sound';
import {
  loadCardAlbum,
  tryMintRewardCardFromOver,
} from './engine/rewardCards';
import {
  buildMissingReportGitHubUrl,
  connectMultiplayerRoom,
  generateRoomCode,
  getDailyLeaderboard,
  isSupabaseConfigured,
  recordAnswerPick,
  recordDailyScore,
  reportMissingAnswer,
  type RoomController,
} from './engine/supabaseClient';
import {
  clearDailyActiveClock,
  clearEndlessProgress,
  getClientDailyOverNumber,
  getDailyArchiveList,
  getLocalDateParts,
  getOrCreateRoomPlayerId,
  getTodayDailyProgress,
  loadDailyActiveClock,
  loadEndlessProgress,
  loadUserPrefs,
  parseDateKeyParts,
  saveDailyActiveClock,
  saveEndlessProgress,
  saveUserPrefs,
  useCricketEngine,
  type PersistedEndlessOver,
} from './engine/wasmBridge';
import { AnswerInput, type UsedEntityChip } from './components/AnswerInput';
import { BroadcastHUD } from './components/BroadcastHUD';
import { HomeScreen } from './components/HomeScreen';
import { LivePresenceBadge } from './components/LivePresenceBadge';
import { PostBallReveal } from './components/PostBallReveal';
import { StadiumCanvas, type StadiumEvent } from './components/StadiumCanvas';
import {
  DIFFICULTY_META,
  type AmbiguousCandidate,
  type BallResult,
  type BallRuns,
  type CategoryFilter,
  type ChallengePayload,
  type DailyLeaderboardData,
  type DifficultyMode,
  type GameMode,
  type MultiplayerPlayer,
  type PresenceMode,
  type RarityStats,
  type RewardCardRecord,
  type StadiumSequenceKind,
} from './types';

const ScorecardModal = lazy(() =>
  import('./components/ScorecardModal').then((m) => ({ default: m.ScorecardModal }))
);
const HowToPlayModal = lazy(() =>
  import('./components/HowToPlayModal').then((m) => ({ default: m.HowToPlayModal }))
);
const CareerStatsModal = lazy(() =>
  import('./components/CareerStatsModal').then((m) => ({ default: m.CareerStatsModal }))
);
const MultiplayerModal = lazy(() =>
  import('./components/MultiplayerModal').then((m) => ({ default: m.MultiplayerModal }))
);
const DailyArchiveModal = lazy(() =>
  import('./components/DailyArchiveModal').then((m) => ({ default: m.DailyArchiveModal }))
);
const CardAlbumModal = lazy(() =>
  import('./components/CardAlbumModal').then((m) => ({ default: m.CardAlbumModal }))
);
const CardRevealOverlay = lazy(() =>
  import('./components/CardRevealOverlay').then((m) => ({ default: m.CardRevealOverlay }))
);

const DAILY_DRS_PREFIX = 'sixer_daily_drs_';
const DISPLAY_NAME_KEY = 'sixer_display_name';
const MAX_MODAL_PAUSE_MS = 8_000;
const REPORT_GRACE_MS = 2_500;
const READY_BEAT_MS = 900;
const REDUCED_READY_BEAT_MS = 150;

function hasUsedDailyDrs(dateKey: string): boolean {
  try {
    return window.localStorage.getItem(`${DAILY_DRS_PREFIX}${dateKey}`) === '1';
  } catch {
    return false;
  }
}

function markDailyDrsUsed(dateKey: string): void {
  try {
    window.localStorage.setItem(`${DAILY_DRS_PREFIX}${dateKey}`, '1');
  } catch {
    // Ignore storage errors
  }
}

function loadDisplayName(deviceId: string): string {
  try {
    const saved = window.localStorage.getItem(DISPLAY_NAME_KEY);
    if (saved && saved.trim()) return sanitizeDisplayName(saved);
  } catch {
    // Ignore storage errors
  }
  return `Batter ${deviceId.slice(0, 4).toUpperCase()}`;
}

type PlayPhase = 'home' | 'playing' | 'animating' | 'reveal' | 'complete';

export function App() {
  const initialChallenge = useMemo(() => parseChallengeFromUrl(), []);
  const initialRoomCode = useMemo(() => parseRoomCodeFromUrl(), []);
  const initialPrefs = useMemo(() => loadUserPrefs(), []);
  const prefersReducedMotion = useReducedMotion();
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);

  const {
    ready,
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
  } = useCricketEngine(initialChallenge, activeRoomCode);

  const [phase, setPhase] = useState<PlayPhase>(() => (initialChallenge ? 'playing' : 'home'));
  const [showScorecard, setShowScorecard] = useState<boolean>(false);
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [showCareerStats, setShowCareerStats] = useState<boolean>(false);
  const [showArchive, setShowArchive] = useState<boolean>(false);
  const [showAlbum, setShowAlbum] = useState<boolean>(false);
  const [cardAlbum, setCardAlbum] = useState<RewardCardRecord[]>(() => loadCardAlbum());
  const [revealedCard, setRevealedCard] = useState<RewardCardRecord | null>(null);
  const [pendingEarnedCard, setPendingEarnedCard] = useState<RewardCardRecord | null>(null);
  const [cardStatusNote, setCardStatusNote] = useState<string | null>(null);
  const wasRestoredOverRef = useRef<boolean>(false);
  const overAnswerTimeSecRef = useRef<number[]>([]);
  const overInstanceSeqRef = useRef<number>(1);
  const currentOverInstanceIdRef = useRef<string>(`over_${Date.now()}_1`);
  const [showMultiplayer, setShowMultiplayer] = useState<boolean>(() =>
    Boolean(initialRoomCode && !initialChallenge)
  );
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());

  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyMode>(
    () => initialChallenge?.diff ?? initialPrefs.difficulty
  );
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>(
    () => initialChallenge?.cat ?? initialPrefs.category
  );
  const [partyDifficulty, setPartyDifficulty] = useState<DifficultyMode>(() => initialPrefs.difficulty);
  const [partyCategory, setPartyCategory] = useState<CategoryFilter>(() => initialPrefs.category);
  const [activeChallenge, setActiveChallenge] = useState<ChallengePayload | null>(
    () => initialChallenge
  );
  const [savedEndless, setSavedEndless] = useState<PersistedEndlessOver | null>(() =>
    initialChallenge ? null : loadEndlessProgress()
  );

  const [drsUsedInOver, setDrsUsedInOver] = useState<boolean>(false);
  const [drsOpen, setDrsOpen] = useState<boolean>(false);
  const [drsActiveBallIdx, setDrsActiveBallIdx] = useState<number | null>(null);
  const [activeBallHint, setActiveBallHint] = useState<string | null>(null);
  const [freeHitPulse, setFreeHitPulse] = useState<boolean>(false);

  const [displayName, setDisplayName] = useState<string>(() => loadDisplayName(stats.deviceId));
  const roomPlayerId = useMemo(() => getOrCreateRoomPlayerId(), []);
  const [isRoomHost, setIsRoomHost] = useState<boolean>(false);
  const [roomStatus, setRoomStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [roomError, setRoomError] = useState<string | null>(null);
  const [roomPlayers, setRoomPlayers] = useState<MultiplayerPlayer[]>([]);
  const [guestRoomConfig, setGuestRoomConfig] = useState<{
    difficulty: DifficultyMode;
    category: CategoryFilter;
  } | null>(null);
  const roomControllerRef = useRef<RoomController | null>(null);
  const activeRoomCodeRef = useRef<string | null>(null);
  const roomMatchStartedRef = useRef<boolean>(false);

  const [inputValue, setInputValue] = useState('');
  const [feedback, setFeedback] = useState<{
    text: string;
    tone: 'error' | 'hint';
    shakeKey: number;
    candidates?: AmbiguousCandidate[];
  } | null>(null);

  const initialDurationMs =
    (initialChallenge ? DIFFICULTY_META[initialChallenge.diff].seconds : 25) * 1000;
  const [clockMaxMs, setClockMaxMs] = useState<number>(initialDurationMs);
  const [timeRemainingMs, setTimeRemainingMs] = useState<number>(initialDurationMs);
  const [stadiumEvent, setStadiumEvent] = useState<StadiumEvent>({ id: 0, kind: 'idle' });
  const [lastRevealedResult, setLastRevealedResult] = useState<BallResult | null>(null);
  const [lastRevealRarity, setLastRevealRarity] = useState<RarityStats | null>(null);
  const [dailyLeaderboard, setDailyLeaderboard] = useState<DailyLeaderboardData | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState<boolean>(false);
  const [isReadyBeat, setIsReadyBeat] = useState<boolean>(false);
  const [scorecardDomMounted, setScorecardDomMounted] = useState<boolean>(false);
  const [awaitingOverPaint, setAwaitingOverPaint] = useState<boolean>(false);
  const [pauseCapExhausted, setPauseCapExhausted] = useState<boolean>(false);
  const [isReportPause, setIsReportPause] = useState<boolean>(false);
  const [pendingAbandonAction, setPendingAbandonAction] = useState<
    | { type: 'home' }
    | { type: 'mode'; target: GameMode }
    | { type: 'daily_date'; dateKey?: string }
    | { type: 'party' }
    | { type: 'party_leave' }
    | { type: 'browser_back' }
    | null
  >(null);
  const abandonDialogRef = useRef<HTMLDivElement | null>(null);
  const abandonPrevFocusRef = useRef<HTMLElement | null>(null);
  const [lastRejectedAttempt, setLastRejectedAttempt] = useState<{
    questionId: string;
    prompt: string;
    submittedText: string;
  } | null>(null);
  const [reportStatus, setReportStatus] = useState<'idle' | 'submitting' | 'synced' | 'local-only'>('idle');
  const reportRequestKeyRef = useRef<string>('');

  const initializedViewRef = useRef(false);
  const eventCounterRef = useRef(1);
  const revealTimeoutRef = useRef<number | null>(null);
  const readyBeatTimeoutRef = useRef<number | null>(null);
  const reportPauseTimeoutRef = useRef<number | null>(null);
  const settlingBallRef = useRef<boolean>(false);
  const freeHitTimeoutRef = useRef<number | null>(null);
  const revealRequestKeyRef = useRef<string>('');
  const leaderboardKeyRef = useRef<string>('');
  const lastTickSecRef = useRef<number | null>(null);
  const timerRemainingRef = useRef<number>(initialDurationMs);
  const pauseBudgetRemainingRef = useRef<number>(MAX_MODAL_PAUSE_MS);
  const pauseCapExhaustedRef = useRef<boolean>(false);
  const pauseActiveRef = useRef<boolean>(false);
  const readyBeatRef = useRef<boolean>(false);
  const awaitingOverPaintRef = useRef<boolean>(false);
  const showScorecardRef = useRef<boolean>(false);
  const scorecardDomMountedRef = useRef<boolean>(false);
  const pendingReadyContextRef = useRef<{
    mode?: GameMode;
    dateKey?: string;
    ballIndex?: number;
  } | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);
  const historyGuardActiveRef = useRef<boolean>(false);
  const bypassNextPopstateRef = useRef<boolean>(false);
  const isLiveOverRef = useRef<boolean>(false);
  const modalsOpenRef = useRef<boolean>(false);

  showScorecardRef.current = showScorecard;
  scorecardDomMountedRef.current = scorecardDomMounted;
  readyBeatRef.current = isReadyBeat;
  awaitingOverPaintRef.current = awaitingOverPaint;

  const supabaseConfigured = useMemo(() => isSupabaseConfigured(), []);
  const todayParts = getLocalDateParts();
  const todayDateKey = todayParts.dateKey;
  const todayOverNumber = getClientDailyOverNumber(todayDateKey);
  const isArchiveDaily = Boolean(
    gameState && gameState.mode === 'DAILY_OVER' && gameState.dateKey !== todayDateKey
  );

  const clearRevealTimer = useCallback(() => {
    if (revealTimeoutRef.current !== null) {
      window.clearTimeout(revealTimeoutRef.current);
      revealTimeoutRef.current = null;
    }
    if (readyBeatTimeoutRef.current !== null) {
      window.clearTimeout(readyBeatTimeoutRef.current);
      readyBeatTimeoutRef.current = null;
    }
    if (reportPauseTimeoutRef.current !== null) {
      window.clearTimeout(reportPauseTimeoutRef.current);
      reportPauseTimeoutRef.current = null;
    }
    readyBeatRef.current = false;
    awaitingOverPaintRef.current = false;
    pendingReadyContextRef.current = null;
    setIsReadyBeat(false);
    setAwaitingOverPaint(false);
    setIsReportPause(false);
  }, []);

  const closeAllModals = useCallback(() => {
    pauseActiveRef.current = false;
    setShowScorecard(false);
    setShowHelp(false);
    setShowCareerStats(false);
    setShowArchive(false);
    setShowAlbum(false);
    setShowMultiplayer(false);
    setDrsOpen(false);
    setPendingAbandonAction(null);
  }, []);

  const finishReadyBeatNow = useCallback(() => {
    if (readyBeatTimeoutRef.current !== null) {
      window.clearTimeout(readyBeatTimeoutRef.current);
      readyBeatTimeoutRef.current = null;
    }
    if (!readyBeatRef.current) return;
    readyBeatRef.current = false;
    setIsReadyBeat(false);
    const now = performance.now();
    lastFrameTimeRef.current = now;
    const ctx = pendingReadyContextRef.current;
    if (ctx?.mode === 'DAILY_OVER' && ctx.dateKey && typeof ctx.ballIndex === 'number') {
      saveDailyActiveClock(ctx.dateKey, ctx.ballIndex, Date.now() + timerRemainingRef.current);
    }
  }, []);

  const activatePauseSync = useCallback(() => {
    const now = performance.now();
    if (readyBeatRef.current && !awaitingOverPaintRef.current) {
      if (readyBeatTimeoutRef.current !== null) {
        window.clearTimeout(readyBeatTimeoutRef.current);
        readyBeatTimeoutRef.current = null;
      }
      readyBeatRef.current = false;
      setIsReadyBeat(false);
      lastFrameTimeRef.current = now;
    } else if (lastFrameTimeRef.current !== null && !pauseActiveRef.current) {
      // Anchor clock stamp right at click time so zero extra frames leak before commit
      const elapsed = Math.max(0, now - lastFrameTimeRef.current);
      if (!settlingBallRef.current && elapsed > 0) {
        const nextMs = Math.max(0, timerRemainingRef.current - elapsed);
        timerRemainingRef.current = nextMs;
        setTimeRemainingMs(nextMs);
      }
      lastFrameTimeRef.current = now;
    }
    if (pauseBudgetRemainingRef.current <= 0 && !pauseCapExhaustedRef.current) {
      pauseCapExhaustedRef.current = true;
      setPauseCapExhausted(true);
    }
    pauseActiveRef.current = true;
  }, []);

  const resetBallClock = useCallback(
    (
      durationMs: number,
      opts?: {
        mode?: GameMode;
        dateKey?: string;
        ballIndex?: number;
        skipReadyBeat?: boolean;
        initialRemainingMs?: number;
      }
    ) => {
      if (readyBeatTimeoutRef.current !== null) {
        window.clearTimeout(readyBeatTimeoutRef.current);
        readyBeatTimeoutRef.current = null;
      }
      if (reportPauseTimeoutRef.current !== null) {
        window.clearTimeout(reportPauseTimeoutRef.current);
        reportPauseTimeoutRef.current = null;
      }
      settlingBallRef.current = false;
      pauseBudgetRemainingRef.current = MAX_MODAL_PAUSE_MS;
      pauseCapExhaustedRef.current = false;
      pauseActiveRef.current = false;
      setPauseCapExhausted(false);
      setDrsOpen(false);
      setIsReportPause(false);

      const overlayBlocking = showScorecardRef.current || scorecardDomMountedRef.current;

      if (typeof opts?.initialRemainingMs === 'number') {
        const remaining = Math.max(0, Math.min(durationMs + 10_000, opts.initialRemainingMs));
        timerRemainingRef.current = remaining;
        setClockMaxMs(Math.max(durationMs, remaining));
        setTimeRemainingMs(remaining);
        setFreeHitPulse(false);
        pendingReadyContextRef.current = opts ?? null;
        readyBeatRef.current = false;
        setIsReadyBeat(false);
        awaitingOverPaintRef.current = overlayBlocking;
        setAwaitingOverPaint(overlayBlocking);
        lastFrameTimeRef.current = overlayBlocking ? null : performance.now();
        lastTickSecRef.current = null;
        return;
      }

      if (
        opts?.mode === 'DAILY_OVER' &&
        opts.dateKey &&
        typeof opts.ballIndex === 'number'
      ) {
        const persisted = loadDailyActiveClock(opts.dateKey, opts.ballIndex);
        if (persisted) {
          const remaining = Math.max(0, Math.min(durationMs + 10_000, persisted.deadlineMs - Date.now()));
          timerRemainingRef.current = remaining;
          setClockMaxMs(Math.max(durationMs, remaining));
          setTimeRemainingMs(remaining);
          setFreeHitPulse(false);
          pendingReadyContextRef.current = opts;
          readyBeatRef.current = false;
          setIsReadyBeat(false);
          awaitingOverPaintRef.current = overlayBlocking;
          setAwaitingOverPaint(overlayBlocking);
          lastFrameTimeRef.current = overlayBlocking ? null : performance.now();
          lastTickSecRef.current = null;
          return;
        }
      }

      timerRemainingRef.current = durationMs;
      setClockMaxMs(durationMs);
      setTimeRemainingMs(durationMs);
      setFreeHitPulse(false);
      lastTickSecRef.current = null;
      pendingReadyContextRef.current = opts ?? null;

      if (opts?.skipReadyBeat) {
        readyBeatRef.current = false;
        setIsReadyBeat(false);
        awaitingOverPaintRef.current = overlayBlocking;
        setAwaitingOverPaint(overlayBlocking);
        lastFrameTimeRef.current = overlayBlocking ? null : performance.now();
        if (!overlayBlocking && opts?.mode === 'DAILY_OVER' && opts.dateKey && typeof opts.ballIndex === 'number') {
          saveDailyActiveClock(opts.dateKey, opts.ballIndex, Date.now() + durationMs);
        }
        return;
      }

      // Gate READY beat and clock strictly on scorecard unmount + next painted frame
      readyBeatRef.current = true;
      awaitingOverPaintRef.current = true;
      setIsReadyBeat(true);
      setAwaitingOverPaint(true);
      lastFrameTimeRef.current = null;
    },
    []
  );

  // Sync initial completion state once Wasm finishes loading
  useEffect(() => {
    if (!ready || !gameState || initializedViewRef.current) return;
    initializedViewRef.current = true;
    const ms = gameState.timeLimitSeconds * 1000;
    if (gameState.mode === 'DAILY_OVER') {
      setDrsUsedInOver(hasUsedDailyDrs(gameState.dateKey));
    } else {
      setDrsUsedInOver(false);
    }
    setDrsActiveBallIdx(null);

    if (initialChallenge) {
      resetBallClock(ms);
      setPhase('playing');
      return;
    }

    setClockMaxMs(ms);
    setTimeRemainingMs(gameState.isOverComplete ? 0 : ms);
    setPhase('home');
  }, [ready, gameState, initialChallenge, resetBallClock]);

  useEffect(() => {
    return () => {
      if (freeHitTimeoutRef.current !== null) {
        window.clearTimeout(freeHitTimeoutRef.current);
      }
      void roomControllerRef.current?.leave();
    };
  }, []);

  // Submit/fetch today's global Daily Leaderboard standings once over completes
  useEffect(() => {
    const isAbandonedOver = Boolean(
      gameState?.results.some((r) => r.reason === 'abandoned')
    );
    if (
      !supabaseConfigured ||
      !gameState ||
      gameState.mode !== 'DAILY_OVER' ||
      isArchiveDaily ||
      !gameState.isOverComplete ||
      isAbandonedOver
    ) {
      return;
    }

    const reqKey = `${gameState.dateKey}:${gameState.totalRuns}`;
    if (leaderboardKeyRef.current === reqKey) return;
    leaderboardKeyRef.current = reqKey;

    let active = true;
    setLeaderboardLoading(true);
    const sixesCount = gameState.results.filter((r) => r.runs === 6).length;

    recordDailyScore({
      dateKey: gameState.dateKey,
      deviceId: stats.deviceId,
      displayName: sanitizeDisplayName(displayName),
      totalRuns: gameState.totalRuns,
      sixesCount,
    })
      .then((res) => res ?? getDailyLeaderboard(gameState.dateKey, stats.deviceId))
      .then((res) => {
        if (active && res) {
          setDailyLeaderboard(res);
        }
      })
      .finally(() => {
        if (active) setLeaderboardLoading(false);
      });

    return () => {
      active = false;
    };
  }, [supabaseConfigured, gameState, isArchiveDaily, stats.deviceId, displayName]);

  const syncEndlessPersistenceOnResolve = useCallback(
    (resolvedResult: BallResult) => {
      if (!gameState || gameState.mode !== 'ENDLESS_NETS') return;
      if (activeRoomCodeRef.current || activeChallenge) return;

      const nextResults = [...gameState.results, resolvedResult];
      if (nextResults.length >= 6) {
        clearEndlessProgress();
        setSavedEndless(null);
        return;
      }

      const nextSaved: PersistedEndlessOver = {
        seed: gameState.seed,
        difficulty: gameState.difficulty,
        categoryFilter: gameState.categoryFilter,
        results: nextResults,
        drsUsed: drsUsedInOver || Boolean(resolvedResult.usedDrs),
        drsActiveBallIndex: null,
        deadlineMs: 0,
        ballIndex: resolvedResult.ballIndex,
      };
      saveEndlessProgress(nextSaved);
      setSavedEndless(nextSaved);
    },
    [gameState, activeChallenge, drsUsedInOver]
  );

  const startBallRevealSequence = useCallback(
    (result: BallResult, sequenceKind: StadiumSequenceKind, revealDelayMs: number) => {
      clearRevealTimer();
      setFeedback(null);
      setInputValue('');
      setActiveBallHint(null);
      setLastRevealRarity(null);
      setLastRevealedResult(result);
      setPhase('animating');

      if (roomControllerRef.current) {
        void roomControllerRef.current.sendBallResult(
          result.ballIndex,
          result.runs,
          result.tierLabel,
          result.canonicalName,
          result.reason
        );
      }

      eventCounterRef.current += 1;
      setStadiumEvent({ id: eventCounterRef.current, kind: sequenceKind });

      revealTimeoutRef.current = window.setTimeout(() => {
        setPhase('reveal');
      }, revealDelayMs);
    },
    [clearRevealTimer]
  );

  const modalsOpen =
    showHelp ||
    showScorecard ||
    showCareerStats ||
    showMultiplayer ||
    showArchive ||
    showAlbum ||
    Boolean(revealedCard) ||
    drsOpen ||
    Boolean(pendingAbandonAction);

  const pauseRequested = modalsOpen || isReportPause;
  modalsOpenRef.current = modalsOpen;
  pauseActiveRef.current = pauseRequested;
  const isModalPauseActive = pauseRequested && !pauseCapExhausted;
  const isClockPaused =
    awaitingOverPaint || isReadyBeat || showScorecard || scorecardDomMounted || isModalPauseActive;
  const isLiveOver = Boolean(ready && gameState && phase !== 'home' && !gameState.isOverComplete);
  isLiveOverRef.current = isLiveOver;

  useEffect(() => {
    if (isLiveOver) {
      if (!historyGuardActiveRef.current) {
        if (!window.history.state?.sixerLive) {
          try {
            window.history.pushState({ sixerLive: true }, '');
          } catch {
            // Ignore history API errors
          }
        }
        historyGuardActiveRef.current = true;
      }
      return;
    }

    if (historyGuardActiveRef.current) {
      historyGuardActiveRef.current = false;
      if (window.history.state?.sixerLive) {
        bypassNextPopstateRef.current = true;
        window.setTimeout(() => {
          bypassNextPopstateRef.current = false;
        }, 350);
        try {
          window.history.back();
        } catch {
          bypassNextPopstateRef.current = false;
        }
      }
    }
  }, [isLiveOver]);

  useEffect(() => {
    const handlePopState = () => {
      if (bypassNextPopstateRef.current) {
        bypassNextPopstateRef.current = false;
        return;
      }
      if (isLiveOverRef.current) {
        activatePauseSync();
        try {
          window.history.pushState({ sixerLive: true }, '');
        } catch {
          // Ignore history API errors
        }
        historyGuardActiveRef.current = true;
        setPendingAbandonAction({ type: 'browser_back' });
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activatePauseSync]);

  useEffect(() => {
    if (phase === 'playing' || phase === 'reveal' || phase === 'complete') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [phase, gameState?.currentBallIndex]);

  // Gate READY beat and clock strictly on Scorecard unmount + 2 painted frames
  useEffect(() => {
    if (!ready || phase !== 'playing' || !awaitingOverPaint) return;
    if (showScorecard || scorecardDomMounted) return;

    let cancelled = false;
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        if (cancelled) return;
        awaitingOverPaintRef.current = false;
        setAwaitingOverPaint(false);
        if (readyBeatRef.current) {
          if (pauseActiveRef.current) {
            finishReadyBeatNow();
          } else if (readyBeatTimeoutRef.current === null) {
            const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const beatMs = reducedMotion ? REDUCED_READY_BEAT_MS : READY_BEAT_MS;
            readyBeatTimeoutRef.current = window.setTimeout(() => {
              readyBeatTimeoutRef.current = null;
              finishReadyBeatNow();
            }, beatMs);
          }
        } else {
          lastFrameTimeRef.current = performance.now();
          const ctx = pendingReadyContextRef.current;
          if (ctx?.mode === 'DAILY_OVER' && ctx.dateKey && typeof ctx.ballIndex === 'number') {
            saveDailyActiveClock(
              ctx.dateKey,
              ctx.ballIndex,
              Date.now() + timerRemainingRef.current
            );
          }
        }
      });
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [ready, phase, awaitingOverPaint, showScorecard, scorecardDomMounted, finishReadyBeatNow]);

  // Keep mute toggle synchronized across open tabs of the same browser profile
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return;
      if (!event.key || event.key === MUTE_STORAGE_KEY) {
        setMuted(soundEngine.syncFromStorage());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Keep persisted Daily & Endless progress/deadline accurate from Ball 1 onwards
  useEffect(() => {
    if (!ready || !gameState || phase !== 'playing' || gameState.isOverComplete) {
      return;
    }

    const clockStarted = !isReadyBeat && !awaitingOverPaint;
    const deadlineMs = clockStarted ? Date.now() + timerRemainingRef.current : 0;

    if (gameState.mode === 'DAILY_OVER') {
      if (clockStarted) {
        saveDailyActiveClock(gameState.dateKey, gameState.currentBallIndex, deadlineMs);
      }
    } else if (
      !activeRoomCodeRef.current &&
      !activeChallenge &&
      gameState.results.length < 6
    ) {
      const nextSaved: PersistedEndlessOver = {
        seed: gameState.seed,
        difficulty: gameState.difficulty,
        categoryFilter: gameState.categoryFilter,
        results: gameState.results,
        drsUsed: drsUsedInOver,
        drsActiveBallIndex: drsActiveBallIdx,
        deadlineMs,
        ballIndex: gameState.currentBallIndex,
      };
      saveEndlessProgress(nextSaved);
      setSavedEndless(nextSaved);
    }
  }, [
    ready,
    gameState,
    phase,
    isReadyBeat,
    awaitingOverPaint,
    isModalPauseActive,
    activeChallenge,
    drsUsedInOver,
    drsActiveBallIdx,
  ]);

  // Persist accurate remaining wall-clock deadline right before tab unload/hide
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const flushClockOnHide = () => {
      if (
        !ready ||
        !gameState ||
        phase !== 'playing' ||
        gameState.isOverComplete ||
        isReadyBeat ||
        awaitingOverPaint
      ) {
        return;
      }
      const nextDeadline = Date.now() + Math.max(0, timerRemainingRef.current);
      if (gameState.mode === 'DAILY_OVER') {
        saveDailyActiveClock(gameState.dateKey, gameState.currentBallIndex, nextDeadline);
      } else if (!activeRoomCodeRef.current && !activeChallenge && gameState.results.length < 6) {
        saveEndlessProgress({
          seed: gameState.seed,
          difficulty: gameState.difficulty,
          categoryFilter: gameState.categoryFilter,
          results: gameState.results,
          drsUsed: drsUsedInOver,
          drsActiveBallIndex: drsActiveBallIdx,
          deadlineMs: nextDeadline,
          ballIndex: gameState.currentBallIndex,
        });
      }
    };
    window.addEventListener('pagehide', flushClockOnHide);
    window.addEventListener('beforeunload', flushClockOnHide);
    return () => {
      window.removeEventListener('pagehide', flushClockOnHide);
      window.removeEventListener('beforeunload', flushClockOnHide);
    };
  }, [
    ready,
    gameState,
    phase,
    isReadyBeat,
    awaitingOverPaint,
    activeChallenge,
    drsUsedInOver,
    drsActiveBallIdx,
  ]);

  // Sync host-chosen Party Room speed & pack to connected guests
  useEffect(() => {
    if (!isRoomHost || !roomControllerRef.current) return;
    void roomControllerRef.current.updateRoomConfig(partyDifficulty, partyCategory);
  }, [isRoomHost, partyDifficulty, partyCategory]);

  // Accessibility focus trap, Escape handling, and focus restoration for Abandon dialog
  useEffect(() => {
    if (!pendingAbandonAction) return undefined;
    abandonPrevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const dialog = abandonDialogRef.current;
    if (dialog) {
      const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
      (buttons[0] ?? dialog).focus({ preventScroll: true });
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPendingAbandonAction(null);
        return;
      }
      if (e.key === 'Tab' && abandonDialogRef.current) {
        const focusables = Array.from(
          abandonDialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !abandonDialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !abandonDialogRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      const prev = abandonPrevFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        window.requestAnimationFrame(() => prev.focus({ preventScroll: true }));
      }
    };
  }, [pendingAbandonAction]);

  // Unified high-precision clock & pause-budget loop (sub-0.2s pause-budget precision)
  useEffect(() => {
    if (
      !ready ||
      !gameState ||
      phase !== 'playing' ||
      gameState.isOverComplete ||
      isReadyBeat ||
      awaitingOverPaint ||
      showScorecard ||
      scorecardDomMounted
    ) {
      lastFrameTimeRef.current = null;
      return;
    }

    lastFrameTimeRef.current = performance.now();
    let rafId = 0;

    const triggerTimeoutOnce = () => {
      if (settlingBallRef.current) return;
      settlingBallRef.current = true;
      clearDailyActiveClock();
      setLastRejectedAttempt(null);
      setReportStatus('idle');
      setDrsOpen(false);
      setIsReportPause(false);
      setShowHelp(false);
      setShowCareerStats(false);
      setShowArchive(false);
      setShowMultiplayer(false);
      setPendingAbandonAction(null);
      soundEngine.playWicketRattle();
      const res = recordTimeout();
      const ballIndex = gameState.results.length;
      const resolvedResult: BallResult = {
        ballIndex,
        questionId: gameState.currentQuestionId,
        prompt: gameState.currentPrompt,
        category: gameState.currentCategory,
        runs: 0,
        tierLabel: res.tierLabel,
        entityId: '',
        canonicalName: '',
        fact: '',
        autoCorrectedFrom: '',
        reason: 'timeout',
        usedDrs: drsActiveBallIdx === ballIndex,
      };
      syncEndlessPersistenceOnResolve(resolvedResult);
      startBallRevealSequence(resolvedResult, '0', 1250);
    };

    const advanceClock = (now: number): boolean => {
      if (settlingBallRef.current) return false;
      const prev = lastFrameTimeRef.current ?? now;
      const delta = Math.max(0, now - prev);
      lastFrameTimeRef.current = now;

      let clockDelta = delta;
      if (pauseActiveRef.current && pauseBudgetRemainingRef.current > 0) {
        const absorbed = Math.min(delta, pauseBudgetRemainingRef.current);
        pauseBudgetRemainingRef.current -= absorbed;
        clockDelta = delta - absorbed;
        if (pauseBudgetRemainingRef.current <= 0 && !pauseCapExhaustedRef.current) {
          pauseCapExhaustedRef.current = true;
          setPauseCapExhausted(true);
        }
      }

      if (clockDelta <= 0) {
        return true;
      }

      const nextMs = Math.max(0, timerRemainingRef.current - clockDelta);
      timerRemainingRef.current = nextMs;
      setTimeRemainingMs(nextMs);

      const ceilSec = Math.ceil(nextMs / 1000);
      if (ceilSec >= 1 && ceilSec <= 5 && lastTickSecRef.current !== ceilSec) {
        lastTickSecRef.current = ceilSec;
        soundEngine.playTimerTick(ceilSec <= 2);
      }

      if (nextMs <= 0) {
        triggerTimeoutOnce();
        return false;
      }
      return true;
    };

    const tick = (now: number) => {
      if (advanceClock(now)) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const handleVisibility = () => {
      if (!document.hidden && lastFrameTimeRef.current !== null) {
        advanceClock(performance.now());
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    const intervalId = window.setInterval(() => {
      advanceClock(performance.now());
    }, 100);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    ready,
    gameState,
    phase,
    isReadyBeat,
    awaitingOverPaint,
    showScorecard,
    scorecardDomMounted,
    activeChallenge,
    drsUsedInOver,
    drsActiveBallIdx,
    recordTimeout,
    syncEndlessPersistenceOnResolve,
    startBallRevealSequence,
  ]);

  useEffect(() => {
    return () => clearRevealTimer();
  }, [clearRevealTimer]);

  const handleSubmitAnswer = (overrideValue?: string) => {
    if (!ready || !gameState || phase !== 'playing' || settlingBallRef.current) return;
    finishReadyBeatNow();
    setDrsOpen(false);

    const textToSubmit = overrideValue !== undefined ? overrideValue : inputValue;
    if (overrideValue !== undefined) {
      setInputValue(overrideValue);
    }

    const res = submitAnswer(textToSubmit);
    if (res.status !== 'VALID') {
      soundEngine.playErrorBuzz();
      const canReport =
        res.status === 'WRONG_FOR_PROMPT' &&
        Boolean(textToSubmit.trim());
      if (canReport) {
        setLastRejectedAttempt({
          questionId: gameState.currentQuestionId,
          prompt: gameState.currentPrompt,
          submittedText: res.canonicalName || textToSubmit.trim(),
        });
        setReportStatus('idle');
      } else {
        setLastRejectedAttempt(null);
        setReportStatus('idle');
      }
      setFeedback({
        text: res.message,
        tone: res.status === 'WRONG_FOR_PROMPT' ? 'hint' : 'error',
        shakeKey: Date.now(),
        candidates: res.status === 'AMBIGUOUS' ? res.candidates : undefined,
      });
      return;
    }

    settlingBallRef.current = true;
    clearDailyActiveClock();
    setLastRejectedAttempt(null);
    setReportStatus('idle');
    const runs = res.runs as Exclude<BallRuns, 0>;
    const ballLimitSec = gameState.timeLimitSeconds ?? 25;
    const elapsedSec = Math.max(0.2, ballLimitSec - timerRemainingRef.current / 1000);
    overAnswerTimeSecRef.current.push(elapsedSec);
    soundEngine.playBatThwack(runs);
    soundEngine.playCrowdSwell(runs);

    const requestKey = `${gameState.currentQuestionId}:${res.entityId}:${gameState.currentBallIndex}`;
    revealRequestKeyRef.current = requestKey;
    void recordAnswerPick(gameState.currentQuestionId, res.entityId).then((rarity) => {
      if (rarity && revealRequestKeyRef.current === requestKey) {
        setLastRevealRarity(rarity);
      }
    });

    const delayMs = runs === 6 ? 1650 : runs === 4 ? 1400 : runs >= 2 ? 1450 : 1200;

    const resolvedResult: BallResult = {
      ballIndex: gameState.currentBallIndex,
      questionId: gameState.currentQuestionId,
      prompt: gameState.currentPrompt,
      category: gameState.currentCategory,
      runs: res.runs,
      tierLabel: res.tierLabel,
      entityId: res.entityId,
      canonicalName: res.canonicalName,
      fact: res.fact,
      autoCorrectedFrom: res.wasAutoCorrected ? res.matchedInput : '',
      reason: 'answered',
      usedDrs: drsActiveBallIdx === gameState.currentBallIndex,
    };
    syncEndlessPersistenceOnResolve(resolvedResult);
    startBallRevealSequence(resolvedResult, res.animationType, delayMs);
  };

  const handleLeaveBall = () => {
    if (!ready || !gameState || phase !== 'playing' || settlingBallRef.current) return;
    finishReadyBeatNow();
    setDrsOpen(false);
    settlingBallRef.current = true;
    clearDailyActiveClock();
    setLastRejectedAttempt(null);
    setReportStatus('idle');
    soundEngine.playWicketRattle();
    const res = recordSkip();
    const resolvedResult: BallResult = {
      ballIndex: gameState.results.length,
      questionId: gameState.currentQuestionId,
      prompt: gameState.currentPrompt,
      category: gameState.currentCategory,
      runs: 0,
      tierLabel: res.tierLabel,
      entityId: '',
      canonicalName: '',
      fact: '',
      autoCorrectedFrom: '',
      reason: 'skipped',
      usedDrs: drsActiveBallIdx === gameState.results.length,
    };
    syncEndlessPersistenceOnResolve(resolvedResult);
    startBallRevealSequence(resolvedResult, '0', 1200);
  };

  const handleNextBall = useCallback(() => {
    const hasMore = nextBall();
    setStadiumEvent((prev) => ({ id: prev.id + 1, kind: 'idle' }));
    setLastRevealedResult(null);
    setLastRevealRarity(null);
    setActiveBallHint(null);
    setFeedback(null);
    setLastRejectedAttempt(null);
    setReportStatus('idle');
    setInputValue('');

    if (!hasMore) {
      clearDailyActiveClock();
      if (gameState?.mode === 'ENDLESS_NETS') {
        clearEndlessProgress();
        setSavedEndless(null);
      }
      if (gameState) {
        const ansTimes = overAnswerTimeSecRef.current;
        const avgAns =
          ansTimes.length > 0
            ? ansTimes.reduce((s, v) => s + v, 0) / ansTimes.length
            : null;
        const { card, album, statusNote } = tryMintRewardCardFromOver({
          results: gameState.results,
          mode: activeRoomCodeRef.current ? 'PARTY' : gameState.mode,
          difficulty: gameState.difficulty,
          categoryFilter: gameState.categoryFilter,
          dateKey: gameState.dateKey,
          overNumber: gameState.overNumber,
          overInstanceId: currentOverInstanceIdRef.current,
          isArchiveDaily,
          wasRestored: wasRestoredOverRef.current,
          avgAnswerSeconds: avgAns,
        });
        setCardAlbum(album);
        setPendingEarnedCard(card);
        setCardStatusNote(statusNote ?? null);
        if (card) {
          setRevealedCard(card);
        }
      }
      setPhase('complete');
      setShowScorecard(true);
      return;
    }

    const baseDurationMs = (gameState?.timeLimitSeconds ?? 25) * 1000;
    const nextIdx = gameState?.results.length ?? 0;
    if (gameState?.mode === 'ENDLESS_NETS' && !activeRoomCodeRef.current && !activeChallenge) {
      const nextSaved: PersistedEndlessOver = {
        seed: gameState.seed,
        difficulty: gameState.difficulty,
        categoryFilter: gameState.categoryFilter,
        results: gameState.results,
        drsUsed: drsUsedInOver,
        drsActiveBallIndex: null,
        deadlineMs: 0,
        ballIndex: nextIdx,
      };
      saveEndlessProgress(nextSaved);
      setSavedEndless(nextSaved);
    }
    resetBallClock(baseDurationMs, {
      mode: gameState?.mode,
      dateKey: gameState?.dateKey,
      ballIndex: nextIdx,
    });
    setPhase('playing');
  }, [nextBall, gameState, activeChallenge, drsUsedInOver, resetBallClock]);

  const updateSelectedDifficulty = useCallback((diff: DifficultyMode) => {
    setSelectedDifficulty(diff);
    saveUserPrefs({ difficulty: diff });
  }, []);

  const updateSelectedCategory = useCallback((cat: CategoryFilter) => {
    setSelectedCategory(cat);
    saveUserPrefs({ category: cat });
  }, []);

  const handlePlayEndless = useCallback(
    (
      overrideDifficulty?: DifficultyMode,
      explicitSeed?: number,
      keepChallenge?: boolean,
      overrideCategory?: CategoryFilter
    ) => {
      const targetDiff = overrideDifficulty ?? selectedDifficulty;
      const targetCat = overrideCategory ?? selectedCategory;
      if (!activeRoomCodeRef.current && !keepChallenge) {
        setSelectedDifficulty(targetDiff);
        setSelectedCategory(targetCat);
        saveUserPrefs({ difficulty: targetDiff, category: targetCat });
        clearEndlessProgress();
        setSavedEndless(null);
      }
      if (!keepChallenge) {
        setActiveChallenge(null);
        clearUrlQueryParams();
      }
      clearRevealTimer();
      closeAllModals();
      wasRestoredOverRef.current = false;
      overAnswerTimeSecRef.current = [];
      overInstanceSeqRef.current += 1;
      currentOverInstanceIdRef.current = `over_${Date.now()}_${overInstanceSeqRef.current}`;
      setPendingEarnedCard(null);
      setCardStatusNote(null);
      setRevealedCard(null);
      startEndlessNets(targetDiff, explicitSeed, targetCat);
      setDrsUsedInOver(false);
      setDrsActiveBallIdx(null);
      setActiveBallHint(null);
      setLastRevealRarity(null);
      setLastRevealedResult(null);
      setFeedback(null);
      setLastRejectedAttempt(null);
      setReportStatus('idle');
      setInputValue('');
      setStadiumEvent((prev) => ({ id: prev.id + 1, kind: 'idle' }));
      resetBallClock(DIFFICULTY_META[targetDiff].seconds * 1000, {
        mode: 'ENDLESS_NETS',
      });
      setPhase('playing');
    },
    [
      selectedDifficulty,
      selectedCategory,
      clearRevealTimer,
      closeAllModals,
      startEndlessNets,
      resetBallClock,
    ]
  );

  const handlePlayEndlessRef = useRef(handlePlayEndless);
  handlePlayEndlessRef.current = handlePlayEndless;
  const closeAllModalsRef = useRef(closeAllModals);
  closeAllModalsRef.current = closeAllModals;

  const leaveActiveRoomIfNeeded = useCallback(() => {
    if (activeRoomCodeRef.current || roomControllerRef.current) {
      void roomControllerRef.current?.leave();
      roomControllerRef.current = null;
      activeRoomCodeRef.current = null;
      roomMatchStartedRef.current = false;
      setActiveRoomCode(null);
      setRoomPlayers([]);
      setIsRoomHost(false);
      setRoomStatus('idle');
      setRoomError(null);
      setGuestRoomConfig(null);
    }
  }, []);

  const handleResumeEndless = useCallback(() => {
    const saved = loadEndlessProgress();
    if (!saved || saved.results.length >= 6) {
      clearEndlessProgress();
      setSavedEndless(null);
      return;
    }
    leaveActiveRoomIfNeeded();
    setActiveChallenge(null);
    clearUrlQueryParams();
    clearRevealTimer();
    closeAllModals();

    const snap = restoreEndlessOver(saved);
    if (!snap) {
      setSavedEndless(null);
      handlePlayEndless(saved.difficulty, saved.seed, false, saved.categoryFilter);
      return;
    }
    wasRestoredOverRef.current = true;
    overAnswerTimeSecRef.current = [];
    overInstanceSeqRef.current += 1;
    currentOverInstanceIdRef.current = `over_${Date.now()}_${overInstanceSeqRef.current}`;
    setPendingEarnedCard(null);
    setCardStatusNote(null);
    setRevealedCard(null);

    setSelectedDifficulty(snap.difficulty);
    setSelectedCategory(snap.categoryFilter);
    saveUserPrefs({ difficulty: snap.difficulty, category: snap.categoryFilter });

    const drsUsed = Boolean(saved.drsUsed || snap.results.some((r) => r.usedDrs));
    setDrsUsedInOver(drsUsed);
    setDrsActiveBallIdx(
      typeof saved.drsActiveBallIndex === 'number' ? saved.drsActiveBallIndex : null
    );
    setActiveBallHint(null);
    setLastRevealRarity(null);
    setLastRevealedResult(null);
    setFeedback(null);
    setLastRejectedAttempt(null);
    setReportStatus('idle');
    setInputValue('');
    setStadiumEvent((prev) => ({ id: prev.id + 1, kind: 'idle' }));

    const baseDurationMs = DIFFICULTY_META[snap.difficulty].seconds * 1000;
    const resumedMidBall = saved.ballIndex === snap.results.length && saved.deadlineMs > 0;
    if (resumedMidBall) {
      const remaining = Math.max(
        0,
        Math.min(baseDurationMs + 10_000, saved.deadlineMs - Date.now())
      );
      resetBallClock(baseDurationMs, {
        mode: 'ENDLESS_NETS',
        skipReadyBeat: true,
        initialRemainingMs: remaining,
      });
    } else {
      resetBallClock(baseDurationMs, { mode: 'ENDLESS_NETS' });
    }
    setPhase('playing');
  }, [
    leaveActiveRoomIfNeeded,
    clearRevealTimer,
    closeAllModals,
    restoreEndlessOver,
    handlePlayEndless,
    resetBallClock,
  ]);

  const handleReplaySeed = useCallback(
    (
      seed?: number,
      overrideDifficulty?: DifficultyMode,
      overrideCategory?: CategoryFilter
    ) => {
      const rawSeed = seed ?? gameState?.seed;
      if (typeof rawSeed !== 'number' || !Number.isFinite(rawSeed)) return;
      const cleanSeed = rawSeed >>> 0;
      const targetDiff =
        overrideDifficulty ??
        (gameState?.mode === 'ENDLESS_NETS' && seed === undefined
          ? gameState.difficulty
          : selectedDifficulty);
      const targetCat =
        overrideCategory ??
        (gameState?.mode === 'ENDLESS_NETS' && seed === undefined
          ? gameState.categoryFilter
          : selectedCategory);

      leaveActiveRoomIfNeeded();
      handlePlayEndless(targetDiff, cleanSeed, false, targetCat);
    },
    [
      gameState,
      selectedDifficulty,
      selectedCategory,
      leaveActiveRoomIfNeeded,
      handlePlayEndless,
    ]
  );

  const handleSelectDifficulty = useCallback(
    (diff: DifficultyMode) => {
      if (
        activeRoomCode ||
        (phase !== 'home' && gameState && !gameState.isOverComplete && gameState.results.length < 6)
      ) {
        return;
      }
      updateSelectedDifficulty(diff);
    },
    [activeRoomCode, phase, gameState, updateSelectedDifficulty]
  );

  const handleSelectCategory = useCallback(
    (cat: CategoryFilter) => {
      if (
        activeRoomCode ||
        (phase !== 'home' && gameState && !gameState.isOverComplete && gameState.results.length < 6)
      ) {
        return;
      }
      updateSelectedCategory(cat);
    },
    [activeRoomCode, phase, gameState, updateSelectedCategory]
  );

  const enterDailyDate = useCallback(
    (targetDateKey?: string, skipAbandonCheck?: boolean) => {
      if (!ready || !gameState) return;
      if (
        skipAbandonCheck !== true &&
        phase !== 'home' &&
        !gameState.isOverComplete &&
        gameState.results.length < 6
      ) {
        activatePauseSync();
        setShowArchive(false);
        setPendingAbandonAction({ type: 'daily_date', dateKey: targetDateKey });
        return;
      }
      leaveActiveRoomIfNeeded();
      setActiveChallenge(null);
      clearUrlQueryParams();
      clearRevealTimer();
      closeAllModals();
      setFeedback(null);
      setLastRejectedAttempt(null);
      setReportStatus('idle');
      setInputValue('');
      setActiveBallHint(null);
      setLastRevealRarity(null);
      setLastRevealedResult(null);
      setStadiumEvent((prev) => ({ id: prev.id + 1, kind: 'idle' }));

      const parts = targetDateKey ? parseDateKeyParts(targetDateKey) ?? getLocalDateParts() : getLocalDateParts();
      const snap = startDailyOver(parts);
      wasRestoredOverRef.current = Boolean(snap && snap.results.length > 0);
      overAnswerTimeSecRef.current = [];
      overInstanceSeqRef.current += 1;
      currentOverInstanceIdRef.current = `over_${Date.now()}_${overInstanceSeqRef.current}`;
      setPendingEarnedCard(null);
      setCardStatusNote(null);
      setRevealedCard(null);
      setDrsUsedInOver(hasUsedDailyDrs(parts.dateKey));
      setDrsActiveBallIdx(null);

      if (snap?.isOverComplete) {
        clearDailyActiveClock();
        setPhase('complete');
        setShowScorecard(true);
        setClockMaxMs(25_000);
        setTimeRemainingMs(0);
      } else {
        setShowScorecard(false);
        resetBallClock(25_000, {
          mode: 'DAILY_OVER',
          dateKey: parts.dateKey,
          ballIndex: snap?.results.length ?? 0,
        });
        setPhase('playing');
      }
    },
    [
      ready,
      gameState,
      phase,
      leaveActiveRoomIfNeeded,
      clearRevealTimer,
      closeAllModals,
      startDailyOver,
      resetBallClock,
    ]
  );

  const handleSelectMode = (targetMode: GameMode) => {
    if (!gameState) return;
    if (targetMode === 'DAILY_OVER') {
      if (gameState.mode === 'DAILY_OVER' && !isArchiveDaily) return;
      if (phase !== 'home' && !gameState.isOverComplete && gameState.results.length < 6) {
        activatePauseSync();
        setPendingAbandonAction({ type: 'mode', target: 'DAILY_OVER' });
        return;
      }
      enterDailyDate(undefined, true);
    } else {
      if (gameState.mode === 'ENDLESS_NETS') return;
      if (phase !== 'home' && !gameState.isOverComplete) {
        activatePauseSync();
        setPendingAbandonAction({ type: 'mode', target: 'ENDLESS_NETS' });
        return;
      }
      leaveActiveRoomIfNeeded();
      handlePlayEndless(selectedDifficulty, undefined, false, selectedCategory);
    }
  };

  const handleDrsOpenChange = useCallback(
    (open: boolean) => {
      if (open) {
        activatePauseSync();
      }
      setDrsOpen(open);
    },
    [activatePauseSync]
  );

  const handleUseDrsHint = useCallback(() => {
    if (!ready || !gameState || phase !== 'playing' || drsUsedInOver) return;
    setDrsOpen(false);
    finishReadyBeatNow();
    markDrsUsedOnCurrentBall();
    setDrsActiveBallIdx(gameState.currentBallIndex);
    const hint = getDrsHint(gameState.currentBallIndex);
    setActiveBallHint(hint || 'Look past obvious superstars for an era or country specialist.');
    setDrsUsedInOver(true);
    if (gameState.mode === 'DAILY_OVER') {
      markDailyDrsUsed(gameState.dateKey);
    } else if (
      !activeRoomCodeRef.current &&
      !activeChallenge &&
      gameState.results.length < 6
    ) {
      const nextSaved: PersistedEndlessOver = {
        seed: gameState.seed,
        difficulty: gameState.difficulty,
        categoryFilter: gameState.categoryFilter,
        results: gameState.results,
        drsUsed: true,
        drsActiveBallIndex: gameState.currentBallIndex,
        deadlineMs: Date.now() + timerRemainingRef.current,
        ballIndex: gameState.currentBallIndex,
      };
      saveEndlessProgress(nextSaved);
      setSavedEndless(nextSaved);
    }
  }, [ready, gameState, phase, drsUsedInOver, activeChallenge, markDrsUsedOnCurrentBall, getDrsHint]);

  const handleUseDrsFreeHit = useCallback(() => {
    if (!ready || !gameState || phase !== 'playing' || drsUsedInOver) return;
    setDrsOpen(false);
    if (readyBeatTimeoutRef.current !== null) {
      window.clearTimeout(readyBeatTimeoutRef.current);
      readyBeatTimeoutRef.current = null;
    }
    readyBeatRef.current = false;
    setIsReadyBeat(false);
    if (!awaitingOverPaintRef.current) {
      lastFrameTimeRef.current = performance.now();
    }
    markDrsUsedOnCurrentBall();
    setDrsActiveBallIdx(gameState.currentBallIndex);
    const boostedMs = timerRemainingRef.current + 10_000;
    timerRemainingRef.current = boostedMs;
    setClockMaxMs((prev) => Math.max(prev, boostedMs));
    setTimeRemainingMs(boostedMs);
    lastTickSecRef.current = null;
    if (gameState.mode === 'DAILY_OVER') {
      saveDailyActiveClock(gameState.dateKey, gameState.currentBallIndex, Date.now() + boostedMs);
      markDailyDrsUsed(gameState.dateKey);
    } else if (
      !activeRoomCodeRef.current &&
      !activeChallenge &&
      gameState.results.length < 6
    ) {
      const nextSaved: PersistedEndlessOver = {
        seed: gameState.seed,
        difficulty: gameState.difficulty,
        categoryFilter: gameState.categoryFilter,
        results: gameState.results,
        drsUsed: true,
        drsActiveBallIndex: gameState.currentBallIndex,
        deadlineMs: Date.now() + boostedMs,
        ballIndex: gameState.currentBallIndex,
      };
      saveEndlessProgress(nextSaved);
      setSavedEndless(nextSaved);
    }
    setFreeHitPulse(true);
    if (freeHitTimeoutRef.current !== null) {
      window.clearTimeout(freeHitTimeoutRef.current);
    }
    freeHitTimeoutRef.current = window.setTimeout(() => {
      setFreeHitPulse(false);
    }, 1500);

    setDrsUsedInOver(true);
  }, [ready, gameState, phase, drsUsedInOver, activeChallenge, markDrsUsedOnCurrentBall]);

  const handleDisplayNameChange = useCallback((name: string) => {
    const cleanInput = sanitizeDisplayNameInput(name);
    setDisplayName(cleanInput);
    try {
      window.localStorage.setItem(DISPLAY_NAME_KEY, cleanInput);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const connectToRoom = useCallback(
    (code: string, host: boolean) => {
      const cleanCode = normalizeRoomCode(code);
      if (cleanCode.length !== ROOM_CODE_LENGTH) {
        setRoomStatus('error');
        setRoomError(`Enter a valid ${ROOM_CODE_LENGTH}-character room code.`);
        return;
      }

      void roomControllerRef.current?.leave();
      roomControllerRef.current = null;
      roomMatchStartedRef.current = false;
      activeRoomCodeRef.current = cleanCode;
      setActiveRoomCode(cleanCode);
      setIsRoomHost(host);
      setRoomError(null);
      setRoomPlayers([]);
      setRoomStatus('connecting');

      let everConnected = false;
      const controller = connectMultiplayerRoom({
        roomCode: cleanCode,
        playerId: roomPlayerId,
        displayName: sanitizeDisplayName(displayName),
        isHost: host,
        initialDifficulty: partyDifficulty,
        initialCategory: partyCategory,
        onRoomCodeAssigned: (assignedCode) => {
          activeRoomCodeRef.current = assignedCode;
          setActiveRoomCode(assignedCode);
        },
        onPlayersChange: setRoomPlayers,
        onRoomConfigChange: setGuestRoomConfig,
        onStartMatch: ({ seed, difficulty, category }) => {
          roomMatchStartedRef.current = true;
          closeAllModalsRef.current();
          handlePlayEndlessRef.current(difficulty, seed, false, category ?? 'all');
        },
        onBallResult: () => {
          // Player scoreboard state syncs via presence update callback
        },
        onStatusChange: (status, errMsg) => {
          if (status === 'error') {
            setRoomStatus('error');
            if (errMsg) setRoomError(errMsg);
            if (
              (!host && !roomMatchStartedRef.current) ||
              (host && !everConnected && !roomMatchStartedRef.current)
            ) {
              activeRoomCodeRef.current = null;
              roomControllerRef.current = null;
              setActiveRoomCode(null);
              setRoomPlayers([]);
              setIsRoomHost(false);
            }
            return;
          }
          if (status === 'connected') {
            everConnected = true;
            setRoomError(null);
            clearUrlQueryParams();
          }
          setRoomStatus(status);
        },
      });
      if (controller) {
        roomControllerRef.current = controller;
      } else {
        activeRoomCodeRef.current = null;
        setActiveRoomCode(null);
        setIsRoomHost(false);
      }
    },
    [roomPlayerId, displayName]
  );

  const handleCreateRoom = useCallback(() => {
    const code = generateRoomCode();
    connectToRoom(code, true);
  }, [connectToRoom]);

  const handleJoinRoom = useCallback(
    (code: string) => {
      const cleanCode = normalizeRoomCode(code);
      if (cleanCode.length !== ROOM_CODE_LENGTH) {
        setRoomStatus('error');
        setRoomError(`Enter a valid ${ROOM_CODE_LENGTH}-character room code.`);
        return;
      }
      connectToRoom(cleanCode, false);
    },
    [connectToRoom]
  );

  const handleStartRoomMatch = useCallback(() => {
    if (!roomControllerRef.current) return;
    if (roomPlayers.length < 2) {
      setRoomError('Need at least 2 players in the room to start.');
      return;
    }
    setRoomError(null);
    const matchSeed = Math.floor(Math.random() * 0xffffffff) >>> 0;
    void roomControllerRef.current.sendStartMatch(matchSeed, partyDifficulty, partyCategory);
  }, [roomPlayers.length, partyDifficulty, partyCategory]);

  const handleRematchRoomMatch = useCallback(() => {
    if (!roomControllerRef.current) return;
    if (roomPlayers.length < 2) {
      setRoomError('Need at least 2 players in the room for a rematch.');
      setShowScorecard(false);
      setShowMultiplayer(true);
      return;
    }
    setRoomError(null);
    const rematchSeed =
      gameState && Number.isFinite(gameState.seed)
        ? gameState.seed >>> 0
        : Math.floor(Math.random() * 0xffffffff) >>> 0;
    const rematchDiff = gameState?.difficulty ?? partyDifficulty;
    const rematchCat = gameState?.categoryFilter ?? partyCategory;
    void roomControllerRef.current.sendStartMatch(rematchSeed, rematchDiff, rematchCat);
  }, [roomPlayers.length, gameState, partyDifficulty, partyCategory]);

  const handleLeaveRoom = useCallback(() => {
    void roomControllerRef.current?.leave();
    roomControllerRef.current = null;
    activeRoomCodeRef.current = null;
    roomMatchStartedRef.current = false;
    setActiveRoomCode(null);
    setIsRoomHost(false);
    setRoomStatus('idle');
    setRoomError(null);
    setRoomPlayers([]);
    setGuestRoomConfig(null);
    clearUrlQueryParams();
  }, []);

  const handleOpenMultiplayer = useCallback(() => {
    if (phase !== 'home' && gameState && !gameState.isOverComplete && gameState.results.length < 6) {
      activatePauseSync();
      setPendingAbandonAction({ type: 'party' });
      return;
    }
    setRoomError(null);
    setShowMultiplayer(true);
  }, [phase, gameState, activatePauseSync]);

  const handleGoHome = useCallback(
    (skipAbandonCheck?: boolean) => {
      if (
        skipAbandonCheck !== true &&
        phase !== 'home' &&
        gameState &&
        !gameState.isOverComplete &&
        gameState.results.length < 6
      ) {
        activatePauseSync();
        setPendingAbandonAction({ type: 'home' });
        return;
      }
      clearRevealTimer();
      closeAllModals();
      setFeedback(null);
      setLastRejectedAttempt(null);
      setReportStatus('idle');
      setInputValue('');
      setActiveBallHint(null);
      setStadiumEvent((prev) => ({ id: prev.id + 1, kind: 'idle' }));
      setSavedEndless(loadEndlessProgress());
      setPhase('home');
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [clearRevealTimer, closeAllModals, phase, gameState]
  );

  const confirmAbandonAndProceed = useCallback(() => {
    const action = pendingAbandonAction;
    setPendingAbandonAction(null);
    if (!action) return;

    clearRevealTimer();
    abandonOver();
    clearEndlessProgress();
    setSavedEndless(null);
    leaveActiveRoomIfNeeded();

    if (action.type === 'home' || action.type === 'browser_back' || action.type === 'party_leave') {
      handleGoHome(true);
    } else if (action.type === 'party') {
      handleGoHome(true);
      setRoomError(null);
      setShowMultiplayer(true);
    } else if (action.type === 'mode') {
      if (action.target === 'DAILY_OVER') {
        enterDailyDate(undefined, true);
      } else {
        handlePlayEndless(selectedDifficulty, undefined, false, selectedCategory);
      }
    } else if (action.type === 'daily_date') {
      enterDailyDate(action.dateKey, true);
    }
  }, [
    pendingAbandonAction,
    clearRevealTimer,
    abandonOver,
    leaveActiveRoomIfNeeded,
    handleGoHome,
    enterDailyDate,
    handlePlayEndless,
    selectedDifficulty,
    selectedCategory,
  ]);

  const handleReportMissingAnswer = useCallback(() => {
    if (!lastRejectedAttempt || reportStatus !== 'idle') return;
    setReportStatus('submitting');
    const reqKey = `${lastRejectedAttempt.questionId}:${lastRejectedAttempt.submittedText}:${Date.now()}`;
    reportRequestKeyRef.current = reqKey;
    if (phase === 'playing' && !settlingBallRef.current) {
      activatePauseSync();
      if (!pauseCapExhaustedRef.current && pauseBudgetRemainingRef.current > 0) {
        if (reportPauseTimeoutRef.current !== null) {
          window.clearTimeout(reportPauseTimeoutRef.current);
        }
        setIsReportPause(true);
        reportPauseTimeoutRef.current = window.setTimeout(() => {
          reportPauseTimeoutRef.current = null;
          if (!modalsOpenRef.current) {
            pauseActiveRef.current = false;
          }
          setIsReportPause(false);
        }, REPORT_GRACE_MS);
      }
    }
    void reportMissingAnswer({
      questionId: lastRejectedAttempt.questionId,
      submittedText: lastRejectedAttempt.submittedText,
      prompt: lastRejectedAttempt.prompt,
      deviceId: stats.deviceId,
    }).then((res) => {
      if (reportRequestKeyRef.current !== reqKey) return;
      setReportStatus(res.syncedRemotely ? 'synced' : 'local-only');
    });
  }, [lastRejectedAttempt, reportStatus, phase, stats.deviceId, activatePauseSync]);

  const handleEnterDailyOver = useCallback(() => {
    enterDailyDate();
  }, [enterDailyDate]);

  const handleCreateRoomFromHome = useCallback(() => {
    setShowMultiplayer(true);
    handleCreateRoom();
  }, [handleCreateRoom]);

  const handleJoinRoomFromHome = useCallback(
    (code: string) => {
      setShowMultiplayer(true);
      handleJoinRoom(code);
    },
    [handleJoinRoom]
  );

  const handleToggleMute = () => {
    setMuted(soundEngine.toggleMute());
  };

  const missedSampleGem = useMemo(() => {
    if (!lastRevealedResult || lastRevealedResult.runs !== 0) return null;
    const gems = getMissedSixers(lastRevealedResult.ballIndex);
    return gems[0] ?? null;
  }, [lastRevealedResult, getMissedSixers]);

  const usedEntities: UsedEntityChip[] = useMemo(() => {
    return (gameState?.results ?? [])
      .filter((r) => Boolean(r.entityId && r.canonicalName))
      .map((r) => ({
        entityId: r.entityId,
        canonicalName: r.canonicalName,
        runs: r.runs,
      }));
  }, [gameState?.results]);

  const archiveCompletedCount = useMemo(() => {
    return getDailyArchiveList(curatedDailyDates, todayDateKey).filter(
      (e) => e.status === 'completed'
    ).length;
  }, [curatedDailyDates, todayDateKey, gameState?.results.length]);

  const savedEndlessSummary = useMemo(() => {
    if (!savedEndless || savedEndless.results.length >= 6) {
      return null;
    }
    return {
      ballsPlayed: savedEndless.results.length,
      totalRuns: savedEndless.results.reduce((sum, r) => sum + r.runs, 0),
      difficulty: savedEndless.difficulty,
      categoryFilter: savedEndless.categoryFilter,
    };
  }, [savedEndless]);

  if (error) {
    return (
      <div className="min-h-dvh stadium-backdrop flex items-center justify-center p-6 text-center">
        <div className="broadcast-surface rounded-2xl p-6 max-w-md border border-[#E11D48]/40">
          <h1 className="font-display text-2xl font-bold uppercase tracking-wide text-[#FDA4AF] mb-2">
            Match Engine Error
          </h1>
          <p className="text-sm text-[#9CA8B8]">{error}</p>
        </div>
      </div>
    );
  }

  const renderModals = () => (
    <Suspense fallback={null}>
      <AnimatePresence>
        {showScorecard && gameState && gameState.isOverComplete && (
          <ScorecardModal
            gameState={gameState}
            stats={stats}
            isArchiveDaily={isArchiveDaily}
            dailyLeaderboard={dailyLeaderboard}
            leaderboardLoading={leaderboardLoading}
            activeChallenge={activeChallenge}
            activeRoomCode={activeRoomCode}
            isRoomHost={isRoomHost}
            roomPlayers={roomPlayers}
            currentPlayerId={roomPlayerId}
            getMissedSixers={getMissedSixers}
            onPlayEndless={() => {
              leaveActiveRoomIfNeeded();
              handlePlayEndless(selectedDifficulty, undefined, false, selectedCategory);
            }}
            onReplaySeed={handleReplaySeed}
            onOpenArchive={() => {
              setShowScorecard(false);
              setShowArchive(true);
            }}
            onHostRematch={handleRematchRoomMatch}
            onOpenMultiplayer={() => {
              setShowScorecard(false);
              setShowMultiplayer(true);
            }}
            onGoHome={() => handleGoHome()}
            onClose={() => setShowScorecard(false)}
            onDomMountChange={setScorecardDomMounted}
            earnedCard={pendingEarnedCard}
            cardStatusNote={cardStatusNote}
            onOpenEarnedCard={
              pendingEarnedCard ? () => setRevealedCard(pendingEarnedCard) : undefined
            }
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showCareerStats && (
          <CareerStatsModal
            stats={stats}
            vaultEntries={vaultEntries}
            matchHistory={matchHistory}
            cardAlbum={cardAlbum}
            onOpenAlbum={() => {
              setShowCareerStats(false);
              setShowAlbum(true);
            }}
            onClose={() => setShowCareerStats(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAlbum && (
          <CardAlbumModal
            cards={cardAlbum}
            onClose={() => setShowAlbum(false)}
          />
        )}
      </AnimatePresence>

      {revealedCard && (
        <CardRevealOverlay
          card={revealedCard}
          onOpenAlbum={() => {
            setRevealedCard(null);
            setShowScorecard(false);
            setShowAlbum(true);
          }}
          onClose={() => setRevealedCard(null)}
        />
      )}

      <AnimatePresence>
        {showArchive && (
          <DailyArchiveModal
            curatedDailyDates={curatedDailyDates}
            todayDateKey={todayDateKey}
            todayOverNumber={todayOverNumber}
            activeDateKey={gameState?.mode === 'DAILY_OVER' ? gameState.dateKey : null}
            onSelectArchiveDate={(dateKey) => enterDailyDate(dateKey)}
            onSelectTodayDaily={() => enterDailyDate()}
            onClose={() => setShowArchive(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showMultiplayer && (
          <MultiplayerModal
            supabaseConfigured={supabaseConfigured}
            displayName={displayName}
            onDisplayNameChange={handleDisplayNameChange}
            activeRoomCode={activeRoomCode}
            isHost={isRoomHost}
            connectionStatus={roomStatus}
            connectionError={roomError}
            players={roomPlayers}
            initialJoinCode={initialRoomCode}
            selectedDifficulty={partyDifficulty}
            onSelectDifficulty={setPartyDifficulty}
            selectedCategory={partyCategory}
            onSelectCategory={setPartyCategory}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onStartMatch={handleStartRoomMatch}
            onLeaveRoom={handleLeaveRoom}
            onClose={() => setShowMultiplayer(false)}
            roomSeed={
              activeRoomCode && gameState?.mode === 'ENDLESS_NETS' ? gameState.seed : null
            }
            hostRoomConfig={
              isRoomHost ? { difficulty: partyDifficulty, category: partyCategory } : guestRoomConfig
            }
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showHelp && <HowToPlayModal onClose={() => setShowHelp(false)} />}
      </AnimatePresence>

      <AnimatePresence>
        {pendingAbandonAction && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="abandon-dialog-title"
          >
            <div
              ref={abandonDialogRef}
              tabIndex={-1}
              className="w-full max-w-sm rounded-2xl broadcast-surface border border-white/15 p-5 space-y-4 shadow-2xl focus:outline-none"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                </div>
                <div>
                  <h2
                    id="abandon-dialog-title"
                    className="font-display text-xl font-bold uppercase tracking-wide text-[#F3F1EC]"
                  >
                    {activeRoomCode ? 'Leave Party Match?' : 'Abandon this innings?'}
                  </h2>
                  <p className="text-xs text-[#9CA8B8] leading-relaxed mt-1">
                    {activeRoomCode
                      ? `Leaving mid-over exits Party Room ${activeRoomCode} and ends this match for you.`
                      : gameState?.mode === 'DAILY_OVER'
                        ? isArchiveDaily
                          ? 'Leaving mid-over will forfeit remaining balls in this Archive over.'
                          : 'Leaving mid-over forfeits the remaining balls and locks today’s scored Daily attempt.'
                        : 'Leaving mid-over ends this Endless Nets innings without finishing the 6-ball over.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingAbandonAction(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-[#161D27] border border-white/12 text-[#F3F1EC] hover:bg-[#1D2633] cursor-pointer transition"
                >
                  Keep Playing
                </button>
                <button
                  type="button"
                  onClick={confirmAbandonAndProceed}
                  className="min-h-[44px] px-4 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-xs bg-[#E11D48] hover:bg-[#BE123C] text-white cursor-pointer transition"
                >
                  {activeRoomCode ? 'Leave Match' : 'Abandon Innings'}
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>
    </Suspense>
  );

  const presenceMode: PresenceMode = activeRoomCode
    ? 'party'
    : phase === 'home'
      ? 'lobby'
      : gameState?.mode === 'DAILY_OVER'
        ? 'daily'
        : 'endless';

  if (phase === 'home' || !ready || !gameState) {
    const todayProgress = getTodayDailyProgress();
    const isViewingTodayState =
      gameState?.mode === 'DAILY_OVER' && gameState.dateKey === todayDateKey;
    const dailyScore = isViewingTodayState ? gameState.totalRuns : todayProgress.totalRuns;
    const dailyBallsPlayed = isViewingTodayState
      ? gameState.results.length
      : todayProgress.ballsPlayed;

    return (
      <>
        <HomeScreen
          ready={Boolean(ready && gameState)}
          dailyOverNumber={todayOverNumber}
          dailyDateKey={todayDateKey}
          dailyCompleted={dailyCompleted || todayProgress.completed}
          dailyScore={dailyScore}
          dailyBallsPlayed={dailyBallsPlayed}
          dailyStarted={todayProgress.started || dailyBallsPlayed > 0}
          archiveCompletedCount={archiveCompletedCount}
          stats={stats}
          selectedDifficulty={selectedDifficulty}
          onSelectDifficulty={updateSelectedDifficulty}
          selectedCategory={selectedCategory}
          onSelectCategory={updateSelectedCategory}
          activeRoomCode={activeRoomCode}
          supabaseConfigured={supabaseConfigured}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenCareerStats={() => setShowCareerStats(true)}
          onOpenArchive={() => setShowArchive(true)}
          onOpenHelp={() => setShowHelp(true)}
          cardCount={cardAlbum.length}
          onOpenAlbum={() => setShowAlbum(true)}
          presenceBadge={
            <LivePresenceBadge
              mode={presenceMode}
              dailyCompletionsToday={dailyLeaderboard?.totalPlayers ?? null}
            />
          }
          onPlayDaily={handleEnterDailyOver}
          onPlayEndless={() => {
            leaveActiveRoomIfNeeded();
            handlePlayEndless(selectedDifficulty, undefined, false, selectedCategory);
          }}
          savedEndlessSummary={savedEndlessSummary}
          onResumeEndless={handleResumeEndless}
          onEnterSeed={handleReplaySeed}
          onCreateRoom={handleCreateRoomFromHome}
          onJoinRoomFromHome={handleJoinRoomFromHome}
          onOpenMultiplayerModal={() => {
            setRoomError(null);
            setShowMultiplayer(true);
          }}
        />
        {renderModals()}
      </>
    );
  }

  const displayedBallNumber =
    phase === 'reveal' && lastRevealedResult
      ? lastRevealedResult.ballIndex + 1
      : gameState.isOverComplete
        ? 6
        : gameState.currentBallIndex + 1;

  const isTimeCritical = phase === 'playing' && !isClockPaused && timeRemainingMs <= 5000;

  return (
    <div className="sixer-play-shell stadium-backdrop flex flex-col justify-between relative text-[#F3F1EC]">
      <BroadcastHUD
        mode={gameState.mode}
        difficulty={gameState.difficulty}
        categoryFilter={gameState.categoryFilter}
        selectedDifficulty={selectedDifficulty}
        onSelectDifficulty={handleSelectDifficulty}
        selectedCategory={selectedCategory}
        onSelectCategory={handleSelectCategory}
        dailyOverNumber={gameState.overNumber || todayOverNumber}
        isArchiveDaily={isArchiveDaily}
        dailyCompleted={dailyCompleted}
        onSelectMode={handleSelectMode}
        onOpenArchive={() => {
          activatePauseSync();
          setShowArchive(true);
        }}
        results={gameState.results}
        currentBallIndex={gameState.currentBallIndex}
        timeRemainingMs={
          phase === 'playing' ? timeRemainingMs : gameState.isOverComplete ? 0 : timeRemainingMs
        }
        maxTimeMs={clockMaxMs}
        isTimerActive={phase === 'playing' && !isClockPaused}
        isBallActive={phase === 'playing'}
        freeHitPulse={freeHitPulse}
        activeChallenge={activeChallenge}
        activeRoomCode={activeRoomCode}
        roomPlayers={roomPlayers}
        currentPlayerId={roomPlayerId}
        muted={muted}
        onToggleMute={handleToggleMute}
        onOpenCareerStats={() => {
          activatePauseSync();
          setShowCareerStats(true);
        }}
        onOpenMultiplayer={handleOpenMultiplayer}
        onLeaveRoom={
          activeRoomCode
            ? () => {
                if (!gameState.isOverComplete && gameState.results.length < 6) {
                  activatePauseSync();
                  setPendingAbandonAction({ type: 'party_leave' });
                } else {
                  handleLeaveRoom();
                }
              }
            : undefined
        }
        onOpenHome={() => handleGoHome()}
        onOpenHelp={() => {
          activatePauseSync();
          setShowHelp(true);
        }}
        onOpenScorecard={() => setShowScorecard(true)}
        isOverComplete={gameState.isOverComplete}
        isMatchLocked={!gameState.isOverComplete}
        isReadyBeat={isReadyBeat}
        pauseWarning={pauseCapExhausted}
      />

      <main className="flex-1 min-h-0 w-full max-w-6xl mx-auto px-3 sm:px-6 py-1.5 sm:py-2 flex flex-col items-center justify-between gap-1 sm:gap-2">
        {gameState.currentPrompt && (
          <motion.div
            key={gameState.currentQuestionId}
            initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-3xl broadcast-surface rounded-2xl px-4 py-3 sm:px-6 sm:py-3.5 text-center shrink-0"
          >
            <div className="flex items-center justify-center gap-2 text-[11px] font-mono-tabular uppercase tracking-widest mb-1.5">
              <span className="text-[#4ADE80] font-semibold">
                Ball {displayedBallNumber} of 6
              </span>
              <span className="text-white/20">&bull;</span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded broadcast-inset text-[#9CA8B8]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" />
                {gameState.currentCategory}
              </span>
            </div>

            <h2 className="font-sans text-base sm:text-xl font-semibold text-[#F3F1EC] leading-snug">
              {gameState.currentPrompt}
            </h2>
          </motion.div>
        )}

        <div className="sixer-stadium-stage flex-1 min-h-[84px] sm:min-h-[160px] w-full flex items-center justify-center">
          <StadiumCanvas event={stadiumEvent} isTimeCritical={isTimeCritical} />
        </div>
      </main>

      <AnimatePresence mode="wait">
        {phase === 'reveal' && lastRevealedResult ? (
          <PostBallReveal
            key={`reveal-${lastRevealedResult.ballIndex}`}
            result={lastRevealedResult}
            isLastBall={gameState.results.length >= 6}
            sampleGem={missedSampleGem}
            rarity={lastRevealRarity}
            disableKeyShortcut={modalsOpen}
            onNext={handleNextBall}
          />
        ) : phase === 'complete' ? (
          <motion.div
            key="complete-bar"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-3xl mx-auto px-3 sm:px-6 pb-4 shrink-0 z-20"
          >
            <div className="broadcast-surface rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 border border-white/12">
              <div className="text-sm text-[#9CA8B8]">
                <span className="font-display text-lg font-bold tracking-wide text-[#F3F1EC] mr-1.5">
                  OVER COMPLETE
                </span>
                Final Score:{' '}
                <span className="font-mono-tabular font-bold text-[#4ADE80]">
                  {gameState.totalRuns} / 36
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowScorecard(true)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-sm bg-[#161D27] hover:bg-[#1D2633] text-[#F3F1EC] border border-white/12 transition cursor-pointer active:scale-[0.985]"
                >
                  <Award className="w-4 h-4 text-[#F59E0B]" />
                  <span>Open Scorecard</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    leaveActiveRoomIfNeeded();
                    handlePlayEndless(selectedDifficulty, undefined, false, selectedCategory);
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-sm bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] transition cursor-pointer active:scale-[0.985]"
                >
                  <InfinityIcon className="w-4 h-4" />
                  <span>{gameState.mode === 'DAILY_OVER' ? 'Play Endless Nets' : 'New Endless Over'}</span>
                </button>
              </div>
            </div>
          </motion.div>
        ) : (
          <AnswerInput
            key="input-bar"
            value={inputValue}
            onChange={(val) => {
              setInputValue(val);
              if (feedback) setFeedback(null);
            }}
            onSubmit={() => handleSubmitAnswer()}
            onPickAmbiguousCandidate={(name) => handleSubmitAnswer(name)}
            onLeaveBall={handleLeaveBall}
            disabled={phase !== 'playing'}
            shouldAutofocus={
              phase === 'playing' &&
              !modalsOpen &&
              !showScorecard &&
              !scorecardDomMounted
            }
            focusKey={`${gameState.currentBallIndex}-${gameState.currentQuestionId}`}
            drsAvailable={!drsUsedInOver}
            drsOpen={drsOpen}
            onDrsOpenChange={handleDrsOpenChange}
            onFirstKeystroke={finishReadyBeatNow}
            activeHint={activeBallHint}
            usedEntities={usedEntities}
            onUseDrsHint={handleUseDrsHint}
            onUseDrsFreeHit={handleUseDrsFreeHit}
            canReportMissing={Boolean(lastRejectedAttempt)}
            reportStatus={reportStatus}
            reportFallbackUrl={
              lastRejectedAttempt ? buildMissingReportGitHubUrl(lastRejectedAttempt) : null
            }
            onReportMissingAnswer={handleReportMissingAnswer}
            feedback={feedback}
          />
        )}
      </AnimatePresence>

      {renderModals()}
    </div>
  );
}

export default App;
