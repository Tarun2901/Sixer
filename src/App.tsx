import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Award, Infinity as InfinityIcon, Sparkles } from 'lucide-react';
import { soundEngine } from './engine/sound';
import { useCricketEngine } from './engine/wasmBridge';
import { AnswerInput } from './components/AnswerInput';
import { BroadcastHUD } from './components/BroadcastHUD';
import { PostBallReveal } from './components/PostBallReveal';
import { StadiumCanvas, type StadiumEvent } from './components/StadiumCanvas';
import type { BallResult, BallRuns, GameMode, StadiumSequenceKind } from './types';

const ScorecardModal = lazy(() =>
  import('./components/ScorecardModal').then((m) => ({ default: m.ScorecardModal }))
);
const HowToPlayModal = lazy(() =>
  import('./components/HowToPlayModal').then((m) => ({ default: m.HowToPlayModal }))
);

const BALL_DURATION_MS = 25_000;

type PlayPhase = 'playing' | 'animating' | 'reveal' | 'complete';

export function App() {
  const {
    ready,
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
  } = useCricketEngine();

  const [phase, setPhase] = useState<PlayPhase>('playing');
  const [showScorecard, setShowScorecard] = useState<boolean>(false);
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());

  const [inputValue, setInputValue] = useState('');
  const [feedback, setFeedback] = useState<{
    text: string;
    tone: 'error' | 'hint';
    shakeKey: number;
  } | null>(null);

  const [timeRemainingMs, setTimeRemainingMs] = useState<number>(BALL_DURATION_MS);
  const [stadiumEvent, setStadiumEvent] = useState<StadiumEvent>({ id: 0, kind: 'idle' });
  const [lastRevealedResult, setLastRevealedResult] = useState<BallResult | null>(null);

  const initializedViewRef = useRef(false);
  const eventCounterRef = useRef(1);
  const revealTimeoutRef = useRef<number | null>(null);
  const lastTickSecRef = useRef<number | null>(null);
  const timerRemainingRef = useRef<number>(BALL_DURATION_MS);
  const lastFrameTimeRef = useRef<number | null>(null);

  const clearRevealTimer = useCallback(() => {
    if (revealTimeoutRef.current !== null) {
      window.clearTimeout(revealTimeoutRef.current);
      revealTimeoutRef.current = null;
    }
  }, []);

  const resetBallClock = useCallback(() => {
    timerRemainingRef.current = BALL_DURATION_MS;
    setTimeRemainingMs(BALL_DURATION_MS);
    lastFrameTimeRef.current = performance.now();
    lastTickSecRef.current = null;
  }, []);

  // Sync initial completion state once Wasm finishes loading
  useEffect(() => {
    if (!ready || !gameState || initializedViewRef.current) return;
    initializedViewRef.current = true;
    if (gameState.isOverComplete) {
      setPhase('complete');
      setShowScorecard(true);
      setTimeRemainingMs(0);
    } else {
      resetBallClock();
      setPhase('playing');
    }
  }, [ready, gameState, resetBallClock]);

  const startBallRevealSequence = useCallback(
    (result: BallResult, sequenceKind: StadiumSequenceKind, revealDelayMs: number) => {
      clearRevealTimer();
      setFeedback(null);
      setInputValue('');
      setLastRevealedResult(result);
      setPhase('animating');

      eventCounterRef.current += 1;
      setStadiumEvent({ id: eventCounterRef.current, kind: sequenceKind });

      revealTimeoutRef.current = window.setTimeout(() => {
        setPhase('reveal');
      }, revealDelayMs);
    },
    [clearRevealTimer]
  );

  useEffect(() => {
    if (!ready || !gameState || phase !== 'playing' || showHelp || showScorecard || gameState.isOverComplete) {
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
  }, [ready, gameState, phase, showHelp, showScorecard, recordTimeout, startBallRevealSequence]);

  useEffect(() => {
    return () => clearRevealTimer();
  }, [clearRevealTimer]);

  const handleSubmitAnswer = () => {
    if (!ready || !gameState || phase !== 'playing') return;

    const res = submitAnswer(inputValue);
    if (res.status !== 'VALID') {
      soundEngine.playErrorBuzz();
      setFeedback({
        text: res.message,
        tone: res.status === 'WRONG_FOR_PROMPT' ? 'hint' : 'error',
        shakeKey: Date.now(),
      });
      return;
    }

    const runs = res.runs as Exclude<BallRuns, 0>;
    soundEngine.playBatThwack(runs);
    soundEngine.playCrowdSwell(runs);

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
    setFeedback(null);
    setInputValue('');

    if (!hasMore) {
      setPhase('complete');
      setShowScorecard(true);
      return;
    }

    resetBallClock();
    setPhase('playing');
  }, [nextBall, resetBallClock]);

  const handlePlayEndless = useCallback(() => {
    clearRevealTimer();
    startEndlessNets();
    setLastRevealedResult(null);
    setFeedback(null);
    setInputValue('');
    setShowScorecard(false);
    setStadiumEvent((prev) => ({ id: prev.id + 1, kind: 'idle' }));
    resetBallClock();
    setPhase('playing');
  }, [clearRevealTimer, startEndlessNets, resetBallClock]);

  const handleSelectMode = (targetMode: GameMode) => {
    if (!gameState || targetMode === gameState.mode) return;
    clearRevealTimer();
    setFeedback(null);
    setInputValue('');
    setLastRevealedResult(null);
    setStadiumEvent((prev) => ({ id: prev.id + 1, kind: 'idle' }));

    if (targetMode === 'DAILY_OVER') {
      startDailyOver();
      if (dailyCompleted) {
        setPhase('complete');
        setShowScorecard(true);
        setTimeRemainingMs(0);
      } else {
        setShowScorecard(false);
        resetBallClock();
        setPhase('playing');
      }
    } else {
      handlePlayEndless();
    }
  };

  const handleToggleMute = () => {
    setMuted(soundEngine.toggleMute());
  };

  const missedSampleGem = useMemo(() => {
    if (!lastRevealedResult || lastRevealedResult.runs !== 0) return null;
    const gems = getMissedSixers(lastRevealedResult.ballIndex);
    return gems[0] ?? null;
  }, [lastRevealedResult, getMissedSixers]);

  if (error) {
    return (
      <div className="min-h-dvh stadium-backdrop flex items-center justify-center p-6 text-center">
        <div className="glass-panel rounded-2xl p-6 max-w-md border border-rose-500/40">
          <h1 className="font-display text-xl font-bold text-rose-300 mb-2">
            WebAssembly Engine Error
          </h1>
          <p className="text-sm text-slate-300">{error}</p>
        </div>
      </div>
    );
  }

  if (!ready || !gameState) {
    return (
      <div className="min-h-dvh stadium-backdrop flex items-center justify-center p-6">
        <div className="glass-panel rounded-2xl px-6 py-4 text-sm font-mono-tabular text-emerald-300 animate-pulse">
          Initializing SIXER C++ Wasm Engine...
        </div>
      </div>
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
    <div className="min-h-dvh lg:h-dvh lg:overflow-hidden stadium-backdrop flex flex-col justify-between relative text-slate-100">
      <BroadcastHUD
        mode={gameState.mode}
        dailyOverNumber={gameState.overNumber || 1}
        dailyCompleted={dailyCompleted}
        onSelectMode={handleSelectMode}
        results={gameState.results}
        currentBallIndex={gameState.currentBallIndex}
        timeRemainingMs={
          phase === 'playing' ? timeRemainingMs : gameState.isOverComplete ? 0 : timeRemainingMs
        }
        maxTimeMs={BALL_DURATION_MS}
        isTimerActive={phase === 'playing' && !showHelp && !showScorecard}
        isBallActive={phase === 'playing'}
        muted={muted}
        onToggleMute={handleToggleMute}
        onOpenHelp={() => setShowHelp(true)}
        onOpenScorecard={() => setShowScorecard(true)}
        isOverComplete={gameState.isOverComplete}
      />

      <main className="flex-1 min-h-0 w-full max-w-6xl mx-auto px-3 sm:px-6 py-2 flex flex-col items-center justify-between gap-1.5 sm:gap-2">
        {gameState.currentPrompt && (
          <motion.div
            key={gameState.currentQuestionId}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="w-full max-w-3xl glass-panel rounded-2xl px-4 py-2.5 sm:px-6 sm:py-3 text-center shadow-[0_8px_32px_rgba(0,0,0,0.45)] shrink-0"
          >
            <div className="flex items-center justify-center gap-2 text-[11px] font-mono-tabular uppercase tracking-widest mb-1">
              <span className="text-emerald-300 font-semibold">
                Ball {displayedBallNumber} of 6
              </span>
              <span className="text-slate-600">&bull;</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-cyan-300 font-sans font-medium tracking-normal">
                <Sparkles className="w-3 h-3" />
                {gameState.currentCategory}
              </span>
            </div>

            <h2 className="font-display text-base sm:text-xl lg:text-2xl font-bold text-white leading-snug">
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
            onNext={handleNextBall}
          />
        ) : phase === 'complete' ? (
          <motion.div
            key="complete-bar"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-3xl mx-auto px-3 sm:px-6 pb-4 shrink-0 z-20"
          >
            <div className="glass-panel rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 border border-white/15">
              <div className="text-sm text-slate-300">
                <span className="font-display font-bold text-white">Over Complete!</span> Final Score:{' '}
                <span className="font-mono-tabular font-bold text-emerald-300">
                  {gameState.totalRuns} / 36
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowScorecard(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-display font-semibold text-xs sm:text-sm bg-purple-500/25 text-purple-200 border border-purple-400/45 hover:bg-purple-500/35 transition cursor-pointer"
                >
                  <Award className="w-4 h-4" />
                  <span>Open Scorecard</span>
                </button>
                <button
                  type="button"
                  onClick={handlePlayEndless}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-display font-bold text-xs sm:text-sm bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 hover:brightness-110 transition cursor-pointer"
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
            onSubmit={handleSubmitAnswer}
            onLeaveBall={handleLeaveBall}
            disabled={phase !== 'playing'}
            shouldAutofocus={phase === 'playing' && !showHelp && !showScorecard}
            feedback={feedback}
          />
        )}
      </AnimatePresence>

      <Suspense fallback={null}>
        <AnimatePresence>
          {showScorecard && gameState.isOverComplete && (
            <ScorecardModal
              gameState={gameState}
              stats={stats}
              getMissedSixers={getMissedSixers}
              onPlayEndless={handlePlayEndless}
              onClose={() => setShowScorecard(false)}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showHelp && <HowToPlayModal onClose={() => setShowHelp(false)} />}
        </AnimatePresence>
      </Suspense>
    </div>
  );
}

export default App;
