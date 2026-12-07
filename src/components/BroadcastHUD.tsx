import React from 'react';
import {
  BarChart3,
  Calendar,
  Flame,
  HelpCircle,
  Infinity as InfinityIcon,
  Swords,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DIFFICULTY_META,
  type BallResult,
  type BallRuns,
  type ChallengePayload,
  type DifficultyMode,
  type GameMode,
  type MultiplayerPlayer,
} from '../types';

interface BroadcastHUDProps {
  mode: GameMode;
  difficulty: DifficultyMode;
  selectedDifficulty: DifficultyMode;
  onSelectDifficulty: (diff: DifficultyMode) => void;
  dailyOverNumber: number;
  dailyCompleted: boolean;
  onSelectMode: (mode: GameMode) => void;
  results: BallResult[];
  currentBallIndex: number;
  timeRemainingMs: number;
  maxTimeMs: number;
  isTimerActive: boolean;
  isBallActive: boolean;
  freeHitPulse: boolean;
  activeChallenge: ChallengePayload | null;
  activeRoomCode: string | null;
  roomPlayers: MultiplayerPlayer[];
  currentPlayerId: string;
  muted: boolean;
  onToggleMute: () => void;
  onOpenCareerStats: () => void;
  onOpenMultiplayer: () => void;
  onOpenHome: () => void;
  onOpenHelp: () => void;
  onOpenScorecard: () => void;
  isOverComplete: boolean;
}

function getPipStyle(runs: BallRuns): string {
  switch (runs) {
    case 0:
      return 'bg-rose-500/20 border-rose-400/60 text-rose-300';
    case 1:
      return 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300';
    case 2:
      return 'bg-lime-500/20 border-lime-400/60 text-lime-300';
    case 3:
      return 'bg-cyan-500/20 border-cyan-400/60 text-cyan-300';
    case 4:
      return 'bg-amber-500/25 border-amber-400/75 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.35)]';
    case 6:
      return 'bg-purple-500/30 border-purple-400/80 text-purple-200 shadow-[0_0_14px_rgba(168,85,247,0.5)]';
  }
}

export const BroadcastHUD: React.FC<BroadcastHUDProps> = ({
  mode,
  difficulty,
  selectedDifficulty,
  onSelectDifficulty,
  dailyOverNumber,
  dailyCompleted,
  onSelectMode,
  results,
  currentBallIndex,
  timeRemainingMs,
  maxTimeMs,
  isTimerActive,
  isBallActive,
  freeHitPulse,
  activeChallenge,
  activeRoomCode,
  roomPlayers,
  currentPlayerId,
  muted,
  onToggleMute,
  onOpenCareerStats,
  onOpenMultiplayer,
  onOpenHome,
  onOpenHelp,
  onOpenScorecard,
  isOverComplete,
}) => {
  const totalRuns = results.reduce((sum, r) => sum + r.runs, 0);
  const ballsBowled = results.length;
  const strikeRate = ballsBowled > 0 ? ((totalRuns / ballsBowled) * 100).toFixed(1) : '0.0';
  const secondsLeft = Math.max(0, timeRemainingMs / 1000);
  const progressPct = Math.max(0, Math.min(100, (timeRemainingMs / maxTimeMs) * 100));

  const isUrgent = isTimerActive && secondsLeft <= 5.0;
  const isWarning = isTimerActive && secondsLeft > 5.0 && secondsLeft <= 10.0;

  const sortedLeaderboard = [...roomPlayers].sort((a, b) => {
    const scoreA = a.balls.reduce((sum, x) => sum + x.runs, 0);
    const scoreB = b.balls.reduce((sum, x) => sum + x.runs, 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return b.balls.length - a.balls.length;
  });

  return (
    <header className="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-2.5 sm:pt-3 shrink-0 z-20">
      <div className="glass-panel rounded-2xl px-3.5 py-2.5 sm:px-5 sm:py-3 shadow-[0_12px_40px_rgba(0,0,0,0.55)]">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Brand + Mode Switcher */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenHome}
              title="Back to Match Pavilion"
              aria-label="Back to Match Pavilion"
              className="flex items-center gap-2 text-left hover:opacity-85 transition cursor-pointer"
            >
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 via-cyan-400 to-purple-500 p-[1.5px] shadow-[0_0_18px_rgba(16,185,129,0.4)]">
                <div className="w-full h-full rounded-[10px] bg-[#070B14] flex items-center justify-center">
                  <span className="font-display font-bold text-sm bg-gradient-to-r from-emerald-300 to-cyan-300 bg-clip-text text-transparent">
                    6
                  </span>
                </div>
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h1 className="font-display font-bold tracking-wider text-base sm:text-lg leading-none text-white">
                    SIXER
                  </h1>
                  <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono-tabular uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    HOME
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 hidden sm:block leading-tight mt-0.5">
                  Match Pavilion
                </p>
              </div>
            </button>

            <div className="flex items-center rounded-xl bg-slate-900/90 p-0.5 border border-white/10">
              <button
                type="button"
                onClick={() => onSelectMode('DAILY_OVER')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  mode === 'DAILY_OVER'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Daily #{dailyOverNumber}</span>
                {dailyCompleted && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" title="Completed" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onSelectMode('ENDLESS_NETS')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  mode === 'ENDLESS_NETS'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 shadow-[0_0_12px_rgba(6,182,212,0.2)]'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <InfinityIcon className="w-3.5 h-3.5" />
                <span>Endless Nets</span>
              </button>
            </div>
          </div>

          {/* 6-Ball Over Tracker */}
          <div className="order-3 sm:order-2 w-full sm:w-auto flex items-center justify-center gap-1.5 sm:gap-2">
            {Array.from({ length: 6 }).map((_, idx) => {
              const result = results[idx];
              const isCurrent = isBallActive && !isOverComplete && idx === currentBallIndex && !result;

              return (
                <div
                  key={idx}
                  className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-full border flex items-center justify-center font-mono-tabular text-xs font-bold transition-all ${
                    result
                      ? getPipStyle(result.runs)
                      : isCurrent
                        ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200 ring-2 ring-cyan-400/30 animate-pulse'
                        : 'bg-slate-900/60 border-white/10 text-slate-500'
                  }`}
                  title={
                    result
                      ? `Ball ${idx + 1}: ${result.runs === 0 ? 'Wicket' : `${result.runs} runs`}`
                      : `Ball ${idx + 1}`
                  }
                >
                  {result ? (result.runs === 0 ? 'W' : result.runs) : idx + 1}
                </div>
              );
            })}
          </div>

          {/* Scoreboard + Pressure Clock + Actions */}
          <div className="order-2 sm:order-3 flex items-center gap-2.5 sm:gap-3">
            <div className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-slate-900/85 border border-white/10">
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 leading-none">
                  Runs
                </div>
                <div className="font-mono-tabular text-sm sm:text-base font-bold text-white leading-tight">
                  {totalRuns}
                  <span className="text-slate-500 text-xs">/36</span>
                </div>
              </div>
              <div className="w-px h-6 bg-white/10 hidden sm:block" />
              <div className="text-right hidden sm:block">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 leading-none">
                  SR
                </div>
                <div className="font-mono-tabular text-sm font-semibold text-cyan-300 leading-tight">
                  {strikeRate}
                </div>
              </div>
            </div>

            {/* Shot Clock */}
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-mono-tabular text-sm sm:text-base font-bold transition-all ${
                freeHitPulse
                  ? 'bg-cyan-500/25 border-cyan-300 text-cyan-200 ring-2 ring-cyan-400/50 shadow-[0_0_20px_rgba(6,182,212,0.5)] animate-pulse'
                  : isUrgent
                    ? 'bg-rose-500/20 border-rose-400/70 text-rose-300 animate-pulse'
                    : isWarning
                      ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                      : 'bg-slate-900/85 border-white/10 text-emerald-300'
              }`}
              aria-label="Shot clock timer"
            >
              <Flame
                className={`w-3.5 h-3.5 ${
                  freeHitPulse
                    ? 'text-cyan-300'
                    : isUrgent
                      ? 'text-rose-400'
                      : 'text-current opacity-80'
                }`}
              />
              <span>{secondsLeft.toFixed(1)}s</span>
            </div>

            {isOverComplete && (
              <button
                type="button"
                onClick={onOpenScorecard}
                className="hidden md:inline-flex px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-purple-500/20 text-purple-200 border border-purple-400/40 hover:bg-purple-500/30 transition cursor-pointer"
              >
                Scorecard
              </button>
            )}

            <button
              type="button"
              onClick={onOpenMultiplayer}
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                activeRoomCode
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                  : 'bg-slate-900/80 border-white/10 text-slate-300 hover:text-white hover:border-white/20'
              }`}
              aria-label="Live Multiplayer Party Room"
              title="Live Party Room (2-6 players)"
            >
              <Users className="w-4 h-4" />
              <span className="hidden lg:inline">{activeRoomCode ? activeRoomCode : 'Party'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenCareerStats}
              className="p-2 rounded-xl bg-slate-900/80 border border-white/10 text-slate-300 hover:text-white hover:border-white/20 transition cursor-pointer"
              aria-label="Career Stats"
              title="Career Stats & Streaks"
            >
              <BarChart3 className="w-4 h-4 text-cyan-300" />
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              className="p-2 rounded-xl bg-slate-900/80 border border-white/10 text-slate-300 hover:text-white hover:border-white/20 transition cursor-pointer"
              aria-label={muted ? 'Unmute stadium audio' : 'Mute stadium audio'}
              title={muted ? 'Unmute audio' : 'Mute audio'}
            >
              {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
            </button>

            <button
              type="button"
              onClick={onOpenHelp}
              className="p-2 rounded-xl bg-slate-900/80 border border-white/10 text-slate-300 hover:text-white hover:border-white/20 transition cursor-pointer"
              aria-label="How to play SIXER"
              title="Rules & Rarity Scoring"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-row: Difficulty modes (Endless Nets), VS RIVAL badge, or Party Room indicator */}
        {(mode === 'ENDLESS_NETS' || activeChallenge || activeRoomCode) && (
          <div className="mt-2 pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
            {mode === 'ENDLESS_NETS' ? (
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Endless Nets difficulty">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 mr-1">
                  Pace:
                </span>
                {(['easy', 'medium', 'hard'] as DifficultyMode[]).map((diffKey) => {
                  const meta = DIFFICULTY_META[diffKey];
                  const active = (activeChallenge || activeRoomCode ? difficulty : selectedDifficulty) === diffKey;
                  return (
                    <button
                      key={diffKey}
                      type="button"
                      disabled={Boolean(activeRoomCode)}
                      onClick={() => onSelectDifficulty(diffKey)}
                      title={meta.description}
                      className={`px-2.5 py-0.5 rounded-lg text-[11px] font-medium border transition ${
                        active
                          ? 'bg-cyan-500/20 border-cyan-400/55 text-cyan-200'
                          : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white'
                      } ${activeRoomCode ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      {meta.label} ({meta.seconds}s)
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-[11px] text-slate-400">
                Daily Over #{dailyOverNumber} &bull; Standard ODI Rules (25s)
              </div>
            )}

            <div className="flex items-center gap-2">
              {activeChallenge && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono-tabular font-bold bg-amber-500/20 border border-amber-400/50 text-amber-200">
                  <Swords className="w-3 h-3 text-amber-300" />
                  <span>VS RIVAL &bull; Target {activeChallenge.rivalScore}/36</span>
                </span>
              )}

              {activeRoomCode && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono-tabular font-semibold bg-emerald-500/15 border border-emerald-400/45 text-emerald-200">
                  <Users className="w-3 h-3" />
                  <span>ROOM {activeRoomCode}</span>
                </span>
              )}
            </div>
          </div>
        )}

        {/* Compact Live Leaderboard Strip during multiplayer matches */}
        {activeRoomCode && sortedLeaderboard.length > 0 && (
          <div className="mt-2 pt-2 border-t border-white/[0.06] flex items-center gap-2 overflow-x-auto pb-0.5">
            <span className="text-[10px] uppercase tracking-wider text-cyan-300 shrink-0 font-semibold">
              Live Table:
            </span>
            {sortedLeaderboard.map((p, idx) => {
              const score = p.balls.reduce((s, b) => s + b.runs, 0);
              const isSelf = p.playerId === currentPlayerId;
              return (
                <div
                  key={p.playerId}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] shrink-0 ${
                    isSelf
                      ? 'bg-cyan-500/15 border-cyan-400/45 text-cyan-100'
                      : 'bg-slate-900/75 border-white/10 text-slate-300'
                  }`}
                >
                  <span className="font-mono-tabular text-slate-400">#{idx + 1}</span>
                  <span className="font-medium truncate max-w-[90px]">{p.displayName}</span>
                  <span className="font-mono-tabular font-bold text-white">{score}</span>
                  <span className="font-mono-tabular text-[10px] text-slate-400">
                    ({p.balls.length}/6)
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Sleek Pressure Timer Bar */}
        <div className="mt-2.5 h-1 w-full rounded-full bg-slate-800/90 overflow-hidden">
          <div
            className={`h-full transition-[width] duration-100 ease-linear rounded-full ${
              freeHitPulse
                ? 'bg-gradient-to-r from-cyan-400 via-sky-300 to-cyan-400 shadow-[0_0_12px_#22d3ee]'
                : isUrgent
                  ? 'bg-gradient-to-r from-rose-500 to-red-400 shadow-[0_0_10px_#f43f5e]'
                  : isWarning
                    ? 'bg-gradient-to-r from-amber-500 to-yellow-400'
                    : 'bg-gradient-to-r from-emerald-500 via-cyan-400 to-purple-500'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </header>
  );
};
