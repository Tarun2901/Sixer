import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Award, Infinity as InfinityIcon } from 'lucide-react';
import {
  clearUrlQueryParams,
  parseChallengeFromUrl,
  parseRoomCodeFromUrl,
} from './engine/shareLinks';
import { soundEngine } from './engine/sound';
import {
  connectMultiplayerRoom,
  generateRoomCode,
  getDailyLeaderboard,
  isSupabaseConfigured,
  recordAnswerPick,
  recordDailyScore,
  type RoomController,
} from './engine/supabaseClient';
import {
  getClientDailyOverNumber,
  getDailyArchiveList,
  getLocalDateParts,
  getOrCreateRoomPlayerId,
  getTodayDailyProgress,
  parseDateKeyParts,
  useCricketEngine,
} from './engine/wasmBridge';
import { AnswerInput, type UsedEntityChip } from './components/AnswerInput';
import { BroadcastHUD } from './components/BroadcastHUD';
import { HomeScreen } from './components/HomeScreen';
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
  type RarityStats,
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

const DAILY_DRS_PREFIX = 'sixer_daily_drs_';
const DISPLAY_NAME_KEY = 'sixer_display_name';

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
    if (saved && saved.trim()) return saved;
  } catch {
    // Ignore storage errors
  }
  return `Batter ${deviceId.slice(0, 4).toUpperCase()}`;
}

type PlayPhase = 'home' | 'playing' | 'animating' | 'reveal' | 'complete';

export function App() {
  const initialChallenge = useMemo(() => parseChallengeFromUrl(), []);
  const initialRoomCode = useMemo(() => parseRoomCodeFromUrl(), []);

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
    getMissedSixers,
    getDrsHint,
  } = useCricketEngine(initialChallenge);

  const [phase, setPhase] = useState<PlayPhase>(() => (initialChallenge ? 'playing' : 'home'));
  const [showScorecard, setShowScorecard] = useState<boolean>(false);
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [showCareerStats, setShowCareerStats] = useState<boolean>(false);
  const [showArchive, setShowArchive] = useState<boolean>(false);
  const [showMultiplayer, setShowMultiplayer] = useState<boolean>(() =>
    Boolean(initialRoomCode && !initialChallenge)
  );
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());

  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyMode>(
    () => initialChallenge?.diff ?? 'medium'
  );
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>(
    () => initialChallenge?.cat ?? 'all'
  );
  const [activeChallenge, setActiveChallenge] = useState<ChallengePayload | null>(
    () => initialChallenge
  );

  const [drsUsedInOver, setDrsUsedInOver] = useState<boolean>(false);
  const [activeBallHint, setActiveBallHint] = useState<string | null>(null);
  const [freeHitPulse, setFreeHitPulse] = useState<boolean>(false);

  const [displayName, setDisplayName] = useState<string>(() => loadDisplayName(stats.deviceId));
  const roomPlayerId = useMemo(() => getOrCreateRoomPlayerId(), []);
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [isRoomHost, setIsRoomHost] = useState<boolean>(false);
  const [roomStatus, setRoomStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [roomError, setRoomError] = useState<string | null>(null);
  const [roomPlayers, setRoomPlayers] = useState<MultiplayerPlayer[]>([]);
  const roomControllerRef = useRef<RoomController | null>(null);

  const [inputValue, setInputValue] = useState('');
  const [feedback, setFeedback] = useState<{
    text: string;
    tone: 'error' | 'hint';
    shakeKey: number;
    candidates?: AmbiguousCandidate[];
  } | null>(null);

  const initialDurationMs = (initialChallenge ? DIFFICULTY_META[initialChallenge.diff].seconds : 25) * 1000;
  const [clockMaxMs, setClockMaxMs] = useState<number>(initialDurationMs);
  const [timeRemainingMs, setTimeRemainingMs] = useState<number>(initialDurationMs);
  const [stadiumEvent, setStadiumEvent] = useState<StadiumEvent>({ id: 0, kind: 'idle' });
  const [lastRevealedResult, setLastRevealedResult] = useState<BallResult | null>(null);
  const [lastRevealRarity, setLastRevealRarity] = useState<RarityStats | null>(null);
  const [dailyLeaderboard, setDailyLeaderboard] = useState<DailyLeaderboardData | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState<boolean>(false);

  const initializedViewRef = useRef(false);
  const eventCounterRef = useRef(1);
  const revealTimeoutRef = useRef<number | null>(null);
  const freeHitTimeoutRef = useRef<number | null>(null);
  const revealRequestKeyRef = useRef<string>('');
  const leaderboardKeyRef = useRef<string>('');
  const lastTickSecRef = useRef<number | null>(null);
  const timerRemainingRef = useRef<number>(initialDurationMs);
  const lastFrameTimeRef = useRef<number | null>(null);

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
  }, []);

  const resetBallClock = useCallback((durationMs: number) => {
    timerRemainingRef.current = durationMs;
    setClockMaxMs(durationMs);
    setTimeRemainingMs(durationMs);
    setFreeHitPulse(false);
    lastFrameTimeRef.current = performance.now();
    lastTickSecRef.current = null;
  }, []);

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
    if (
      !supabaseConfigured ||
      !gameState ||
      gameState.mode !== 'DAILY_OVER' ||
      isArchiveDaily ||
      !gameState.isOverComplete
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
      displayName,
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
    showHelp || showScorecard || showCareerStats || showMultiplayer || showArchive;

  useEffect(() => {
    if (!ready || !gameState || phase !== 'playing' || modalsOpen || gameState.isOverComplete) {
      lastFrameTimeRef.current = null;
      return;
    }

    lastFrameTimeRef.current = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const prev = lastFrameTimeRef.current ?? now;
      const delta = now - prev;
      lastFrameTimeRef.current = now;

      const nextMs = Math.max(0, timerRemainingRef.current - delta);
      timerRemainingRef.current = nextMs;
      setTimeRemainingMs(nextMs);

      const ceilSec = Math.ceil(nextMs / 1000);
      if (ceilSec >= 1 && ceilSec <= 5 && lastTickSecRef.current !== ceilSec) {
        lastTickSecRef.current = ceilSec;
        soundEngine.playTimerTick(ceilSec <= 2);
      }

      if (nextMs <= 0) {
        soundEngine.playWicketRattle();
        const res = recordTimeout();
        const ballIndex = gameState.results.length;
        startBallRevealSequence(
          {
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
          },
          '0',
          1250
        );
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [ready, gameState, phase, modalsOpen, recordTimeout, startBallRevealSequence]);

  useEffect(() => {
    return () => clearRevealTimer();
  }, [clearRevealTimer]);

  const handleSubmitAnswer = (overrideValue?: string) => {
    if (!ready || !gameState || phase !== 'playing') return;

    const textToSubmit = overrideValue !== undefined ? overrideValue : inputValue;
    if (overrideValue !== undefined) {
      setInputValue(overrideValue);
    }

    const res = submitAnswer(textToSubmit);
    if (res.status !== 'VALID') {
      soundEngine.playErrorBuzz();
      setFeedback({
        text: res.message,
        tone: res.status === 'WRONG_FOR_PROMPT' ? 'hint' : 'error',
        shakeKey: Date.now(),
        candidates: res.status === 'AMBIGUOUS' ? res.candidates : undefined,
      });
      return;
    }

    const runs = res.runs as Exclude<BallRuns, 0>;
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

    startBallRevealSequence(
      {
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
      },
      res.animationType,
      delayMs
    );
  };

  const handleLeaveBall = () => {
    if (!ready || !gameState || phase !== 'playing') return;
    soundEngine.playWicketRattle();
    const res = recordSkip();
    startBallRevealSequence(
      {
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
      },
      '0',
      1200
    );
  };

  const handleNextBall = useCallback(() => {
    const hasMore = nextBall();
    setStadiumEvent((prev) => ({ id: prev.id + 1, kind: 'idle' }));
    setLastRevealedResult(null);
    setLastRevealRarity(null);
    setActiveBallHint(null);
    setFeedback(null);
    setInputValue('');

    if (!hasMore) {
      setPhase('complete');
      setShowScorecard(true);
      return;
    }

    const baseDurationMs = (gameState?.timeLimitSeconds ?? 25) * 1000;
    resetBallClock(baseDurationMs);
    setPhase('playing');
  }, [nextBall, gameState, resetBallClock]);

  const handlePlayEndless = useCallback(
    (
      overrideDifficulty?: DifficultyMode,
      explicitSeed?: number,
      keepChallenge?: boolean,
      overrideCategory?: CategoryFilter
    ) => {
      const targetDiff = overrideDifficulty ?? selectedDifficulty;
      const targetCat = overrideCategory ?? selectedCategory;
      if (overrideDifficulty) {
        setSelectedDifficulty(overrideDifficulty);
      }
      if (overrideCategory) {
        setSelectedCategory(overrideCategory);
      }
      if (!keepChallenge) {
        setActiveChallenge(null);
        clearUrlQueryParams();
      }
      clearRevealTimer();
      startEndlessNets(targetDiff, explicitSeed, targetCat);
      setDrsUsedInOver(false);
      setActiveBallHint(null);
      setLastRevealRarity(null);
      setLastRevealedResult(null);
      setFeedback(null);
      setInputValue('');
      setShowScorecard(false);
      setShowArchive(false);
      setStadiumEvent((prev) => ({ id: prev.id + 1, kind: 'idle' }));
      resetBallClock(DIFFICULTY_META[targetDiff].seconds * 1000);
      setPhase('playing');
    },
    [selectedDifficulty, selectedCategory, clearRevealTimer, startEndlessNets, resetBallClock]
  );

  const handleSelectDifficulty = useCallback(
    (diff: DifficultyMode) => {
      if (activeRoomCode) return;
      handlePlayEndless(diff, undefined, false, selectedCategory);
    },
    [activeRoomCode, selectedCategory, handlePlayEndless]
  );

  const handleSelectCategory = useCallback(
    (cat: CategoryFilter) => {
      if (activeRoomCode) return;
      handlePlayEndless(selectedDifficulty, undefined, false, cat);
    },
    [activeRoomCode, selectedDifficulty, handlePlayEndless]
  );

  const leaveActiveRoomIfNeeded = useCallback(() => {
    if (activeRoomCode) {
      void roomControllerRef.current?.leave();
      roomControllerRef.current = null;
      setActiveRoomCode(null);
      setRoomPlayers([]);
      setIsRoomHost(false);
      setRoomStatus('idle');
    }
  }, [activeRoomCode]);

  const enterDailyDate = useCallback(
    (targetDateKey?: string) => {
      if (!ready || !gameState) return;
      leaveActiveRoomIfNeeded();
      setActiveChallenge(null);
      clearUrlQueryParams();
      clearRevealTimer();
      setFeedback(null);
      setInputValue('');
      setActiveBallHint(null);
      setLastRevealRarity(null);
      setLastRevealedResult(null);
      setShowArchive(false);
      setStadiumEvent((prev) => ({ id: prev.id + 1, kind: 'idle' }));

      const parts = targetDateKey ? parseDateKeyParts(targetDateKey) ?? getLocalDateParts() : getLocalDateParts();
      const snap = startDailyOver(parts);
      setDrsUsedInOver(hasUsedDailyDrs(parts.dateKey));

      if (snap?.isOverComplete) {
        setPhase('complete');
        setShowScorecard(true);
        setClockMaxMs(25_000);
        setTimeRemainingMs(0);
      } else {
        setShowScorecard(false);
        resetBallClock(25_000);
        setPhase('playing');
      }
    },
    [ready, gameState, leaveActiveRoomIfNeeded, clearRevealTimer, startDailyOver, resetBallClock]
  );

  const handleSelectMode = (targetMode: GameMode) => {
    if (!gameState) return;
    if (targetMode === 'DAILY_OVER') {
      if (gameState.mode === 'DAILY_OVER' && !isArchiveDaily) return;
      enterDailyDate();
    } else {
      if (gameState.mode === 'ENDLESS_NETS') return;
      leaveActiveRoomIfNeeded();
      handlePlayEndless(selectedDifficulty, undefined, false, selectedCategory);
    }
  };

  const handleUseDrsHint = useCallback(() => {
    if (!ready || !gameState || phase !== 'playing' || drsUsedInOver) return;
    const hint = getDrsHint(gameState.currentBallIndex);
    setActiveBallHint(hint || 'Look past obvious superstars for an era or country specialist.');
    setDrsUsedInOver(true);
    if (gameState.mode === 'DAILY_OVER') {
      markDailyDrsUsed(gameState.dateKey);
    }
  }, [ready, gameState, phase, drsUsedInOver, getDrsHint]);

  const handleUseDrsFreeHit = useCallback(() => {
    if (!ready || !gameState || phase !== 'playing' || drsUsedInOver) return;
    const boostedMs = timerRemainingRef.current + 10_000;
    timerRemainingRef.current = boostedMs;
    setClockMaxMs((prev) => Math.max(prev, boostedMs));
    setTimeRemainingMs(boostedMs);
    lastTickSecRef.current = null;
    setFreeHitPulse(true);
    if (freeHitTimeoutRef.current !== null) {
      window.clearTimeout(freeHitTimeoutRef.current);
    }
    freeHitTimeoutRef.current = window.setTimeout(() => {
      setFreeHitPulse(false);
    }, 1500);

    setDrsUsedInOver(true);
    if (gameState.mode === 'DAILY_OVER') {
      markDailyDrsUsed(gameState.dateKey);
    }
  }, [ready, gameState, phase, drsUsedInOver]);

  const handleDisplayNameChange = useCallback((name: string) => {
    setDisplayName(name);
    try {
      window.localStorage.setItem(DISPLAY_NAME_KEY, name);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const connectToRoom = useCallback(
    (code: string, host: boolean) => {
      void roomControllerRef.current?.leave();
      setActiveRoomCode(code);
      setIsRoomHost(host);
      setRoomError(null);

      const controller = connectMultiplayerRoom({
        roomCode: code,
        playerId: roomPlayerId,
        displayName: displayName.trim() || 'Batter',
        isHost: host,
        onPlayersChange: setRoomPlayers,
        onStartMatch: ({ seed, difficulty, category }) => {
          setShowMultiplayer(false);
          handlePlayEndless(difficulty, seed, false, category ?? 'all');
        },
        onBallResult: () => {
          // Player scoreboard state syncs via presence update callback
        },
        onStatusChange: (status, errMsg) => {
          setRoomStatus(status);
          if (errMsg) setRoomError(errMsg);
        },
      });
      roomControllerRef.current = controller;
    },
    [roomPlayerId, displayName, handlePlayEndless]
  );

  const handleCreateRoom = useCallback(() => {
    const code = generateRoomCode();
    connectToRoom(code, true);
  }, [connectToRoom]);

  const handleJoinRoom = useCallback(
    (code: string) => {
      if (code.length !== 4) return;
      connectToRoom(code, false);
    },
    [connectToRoom]
  );

  const handleStartRoomMatch = useCallback(() => {
    if (!roomControllerRef.current) return;
    const matchSeed = Math.floor(Math.random() * 0xffffffff) >>> 0;
    void roomControllerRef.current.sendStartMatch(matchSeed, selectedDifficulty, selectedCategory);
  }, [selectedDifficulty, selectedCategory]);

  const handleLeaveRoom = useCallback(() => {
    void roomControllerRef.current?.leave();
    roomControllerRef.current = null;
    setActiveRoomCode(null);
    setIsRoomHost(false);
    setRoomStatus('idle');
    setRoomError(null);
    setRoomPlayers([]);
    clearUrlQueryParams();
  }, []);

  const handleGoHome = useCallback(() => {
    clearRevealTimer();
    setShowScorecard(false);
    setFeedback(null);
    setInputValue('');
    setActiveBallHint(null);
    setStadiumEvent((prev) => ({ id: prev.id + 1, kind: 'idle' }));
    setPhase('home');
  }, [clearRevealTimer]);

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
            onPlayEndless={() => handlePlayEndless(selectedDifficulty, undefined, false, selectedCategory)}
            onOpenArchive={() => {
              setShowScorecard(false);
              setShowArchive(true);
            }}
            onHostRematch={handleStartRoomMatch}
            onOpenMultiplayer={() => {
              setShowScorecard(false);
              setShowMultiplayer(true);
            }}
            onGoHome={handleGoHome}
            onClose={() => setShowScorecard(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showCareerStats && (
          <CareerStatsModal
            stats={stats}
            vaultEntries={vaultEntries}
            matchHistory={matchHistory}
            onClose={() => setShowCareerStats(false)}
          />
        )}
      </AnimatePresence>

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
            selectedDifficulty={selectedDifficulty}
            onSelectDifficulty={setSelectedDifficulty}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onStartMatch={handleStartRoomMatch}
            onLeaveRoom={handleLeaveRoom}
            onClose={() => setShowMultiplayer(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showHelp && <HowToPlayModal onClose={() => setShowHelp(false)} />}
      </AnimatePresence>
    </Suspense>
  );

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
          archiveCompletedCount={archiveCompletedCount}
          stats={stats}
          selectedDifficulty={selectedDifficulty}
          onSelectDifficulty={setSelectedDifficulty}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          activeRoomCode={activeRoomCode}
          supabaseConfigured={supabaseConfigured}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenCareerStats={() => setShowCareerStats(true)}
          onOpenArchive={() => setShowArchive(true)}
          onOpenHelp={() => setShowHelp(true)}
          onPlayDaily={handleEnterDailyOver}
          onPlayEndless={() =>
            handlePlayEndless(selectedDifficulty, undefined, false, selectedCategory)
          }
          onCreateRoom={handleCreateRoomFromHome}
          onJoinRoomFromHome={handleJoinRoomFromHome}
          onOpenMultiplayerModal={() => setShowMultiplayer(true)}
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

  const isTimeCritical = phase === 'playing' && timeRemainingMs <= 5000;

  return (
    <div className="min-h-dvh lg:h-dvh lg:overflow-hidden stadium-backdrop flex flex-col justify-between relative text-[#F3F1EC]">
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
        onOpenArchive={() => setShowArchive(true)}
        results={gameState.results}
        currentBallIndex={gameState.currentBallIndex}
        timeRemainingMs={
          phase === 'playing' ? timeRemainingMs : gameState.isOverComplete ? 0 : timeRemainingMs
        }
        maxTimeMs={clockMaxMs}
        isTimerActive={phase === 'playing' && !modalsOpen}
        isBallActive={phase === 'playing'}
        freeHitPulse={freeHitPulse}
        activeChallenge={activeChallenge}
        activeRoomCode={activeRoomCode}
        roomPlayers={roomPlayers}
        currentPlayerId={roomPlayerId}
        muted={muted}
        onToggleMute={handleToggleMute}
        onOpenCareerStats={() => setShowCareerStats(true)}
        onOpenMultiplayer={() => setShowMultiplayer(true)}
        onOpenHome={handleGoHome}
        onOpenHelp={() => setShowHelp(true)}
        onOpenScorecard={() => setShowScorecard(true)}
        isOverComplete={gameState.isOverComplete}
      />

      <main className="flex-1 min-h-0 w-full max-w-6xl mx-auto px-3 sm:px-6 py-2 flex flex-col items-center justify-between gap-1.5 sm:gap-2">
        {gameState.currentPrompt && (
          <motion.div
            key={gameState.currentQuestionId}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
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

        <div className="flex-1 min-h-[210px] w-full flex items-center justify-center">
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
                  onClick={() =>
                    handlePlayEndless(selectedDifficulty, undefined, false, selectedCategory)
                  }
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
            shouldAutofocus={phase === 'playing' && !modalsOpen}
            drsAvailable={!drsUsedInOver}
            activeHint={activeBallHint}
            usedEntities={usedEntities}
            onUseDrsHint={handleUseDrsHint}
            onUseDrsFreeHit={handleUseDrsFreeHit}
            feedback={feedback}
          />
        )}
      </AnimatePresence>

      {renderModals()}
    </div>
  );
}

export default App;
