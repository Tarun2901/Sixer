import React from 'react';
import {
  BarChart3,
  Calendar,
  Flame,
  HelpCircle,
  History,
  Infinity as InfinityIcon,
  Lock,
  LogOut,
  Swords,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CricketBallMark } from './HomeScreen';
import { sanitizeDisplayName } from '../engine/shareLinks';
import {
  CATEGORY_OPTIONS,
  DIFFICULTY_META,
  type BallResult,
  type BallRuns,
  type CategoryFilter,
  type ChallengePayload,
  type DifficultyMode,
  type GameMode,
  type MultiplayerPlayer,
} from '../types';

interface BroadcastHUDProps {
  mode: GameMode;
  difficulty: DifficultyMode;
  categoryFilter: CategoryFilter;
  selectedDifficulty: DifficultyMode;
  onSelectDifficulty: (diff: DifficultyMode) => void;
  selectedCategory: CategoryFilter;
  onSelectCategory: (cat: CategoryFilter) => void;
  dailyOverNumber: number;
  isArchiveDaily: boolean;
  dailyCompleted: boolean;
  onSelectMode: (mode: GameMode) => void;
  onOpenArchive: () => void;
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
  onLeaveRoom?: () => void;
  onOpenHome: () => void;
  onOpenHelp: () => void;
  onOpenScorecard: () => void;
  isOverComplete: boolean;
  isMatchLocked?: boolean;
  isReadyBeat?: boolean;
  pauseWarning?: boolean;
}

function getPipStyle(runs: BallRuns): string {
  switch (runs) {
    case 0:
      return 'bg-[#E11D48]/15 border-[#E11D48]/55 text-[#FDA4AF]';
    case 1:
      return 'bg-[#22C55E]/15 border-[#22C55E]/50 text-[#86EFAC]';
    case 2:
      return 'bg-[#22C55E]/22 border-[#22C55E]/65 text-[#4ADE80]';
    case 3:
      return 'bg-[#38BDF8]/15 border-[#38BDF8]/50 text-[#7DD3FC]';
    case 4:
      return 'bg-[#F59E0B]/20 border-[#F59E0B]/65 text-[#FCD34D]';
    case 6:
      return 'bg-[#8B5CF6]/25 border-[#8B5CF6]/75 text-[#DDD6FE]';
  }
}

export const BroadcastHUD: React.FC<BroadcastHUDProps> = ({
  mode,
  difficulty,
  categoryFilter,
  selectedDifficulty,
  onSelectDifficulty,
  selectedCategory,
  onSelectCategory,
  dailyOverNumber,
  isArchiveDaily,
  dailyCompleted,
  onSelectMode,
  onOpenArchive,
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
  onLeaveRoom,
  onOpenHome,
  onOpenHelp,
  onOpenScorecard,
  isOverComplete,
  isMatchLocked = false,
  isReadyBeat = false,
  pauseWarning = false,
}) => {
  const totalRuns = results.reduce((sum, r) => sum + r.runs, 0);
  const ballsBowled = results.length;
  const strikeRate = ballsBowled > 0 ? ((totalRuns / ballsBowled) * 100).toFixed(1) : '0.0';
  const secondsLeft = Math.max(0, timeRemainingMs / 1000);
  const progressPct = Math.max(0, Math.min(100, (timeRemainingMs / maxTimeMs) * 100));

  const isUrgent = isTimerActive && !isReadyBeat && secondsLeft <= 5.0;
  const isWarning = isTimerActive && !isReadyBeat && secondsLeft > 5.0 && secondsLeft <= 10.0;
  const useActiveMatchConfig = Boolean(isMatchLocked || activeChallenge || activeRoomCode);
  const activeDifficulty = useActiveMatchConfig ? difficulty : selectedDifficulty;
  const activeCategory = useActiveMatchConfig ? categoryFilter : selectedCategory;

  const sortedLeaderboard = [...roomPlayers].sort((a, b) => {
    const scoreA = a.balls.reduce((sum, x) => sum + x.runs, 0);
    const scoreB = b.balls.reduce((sum, x) => sum + x.runs, 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return b.balls.length - a.balls.length;
  });

  return (
    <header className="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-2.5 sm:pt-3 shrink-0 z-20">
      <div className="broadcast-surface rounded-2xl overflow-hidden relative">
        <div className="px-3.5 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center justify-between gap-2.5">
          {/* Brand Home Link + Mode Switcher */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={onOpenHome}
              title="Back to Match Pavilion"
              aria-label="Back to Match Pavilion"
              className="flex items-center gap-2 text-left hover:opacity-85 transition cursor-pointer"
            >
              <CricketBallMark className="w-8 h-8 shrink-0" />
              <div>
                <div className="flex items-center gap-1.5">
                  <h1 className="font-display font-bold tracking-wider text-xl leading-none text-[#F3F1EC]">
                    SIXER
                  </h1>
                  <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono-tabular uppercase tracking-wider bg-[#161D27] text-[#9CA8B8] border border-white/10">
                    HOME
                  </span>
                </div>
                <p className="text-[10px] text-[#8292A6] hidden sm:block leading-tight">
                  Match Pavilion
                </p>
              </div>
            </button>

            <div className="flex items-center rounded-xl broadcast-inset p-0.5">
              <button
                type="button"
                onClick={() => onSelectMode('DAILY_OVER')}
                className={`min-h-[44px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  mode === 'DAILY_OVER'
                    ? 'bg-[#161D27] text-[#4ADE80] border border-white/12'
                    : 'text-[#8292A6] hover:text-[#F3F1EC] border border-transparent'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Daily #{dailyOverNumber}</span>
                {isArchiveDaily && (
                  <span className="px-1 py-0.2 rounded text-[9px] font-mono-tabular uppercase bg-[#F59E0B]/15 text-[#FCD34D] border border-[#F59E0B]/35">
                    Practice
                  </span>
                )}
                {dailyCompleted && !isArchiveDaily && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" title="Completed" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onSelectMode('ENDLESS_NETS')}
                className={`min-h-[44px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  mode === 'ENDLESS_NETS'
                    ? 'bg-[#161D27] text-[#F3F1EC] border border-white/12'
                    : 'text-[#8292A6] hover:text-[#F3F1EC] border border-transparent'
                }`}
              >
                <InfinityIcon className="w-3.5 h-3.5" />
                <span>Endless</span>
              </button>
            </div>
          </div>

          {/* 6-Ball Scorebug Pips */}
          <div className="order-3 sm:order-2 w-full sm:w-auto flex items-center justify-center gap-1.5">
            {Array.from({ length: 6 }).map((_, idx) => {
              const result = results[idx];
              const isCurrent = isBallActive && !isOverComplete && idx === currentBallIndex && !result;

              return (
                <div
                  key={`${idx}-${result ? result.runs : 'empty'}`}
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center font-mono-tabular text-xs font-bold transition-colors ${
                    result
                      ? `animate-pip-lock ${getPipStyle(result.runs)}`
                      : isCurrent
                        ? 'bg-[#161D27] border-[#F3F1EC]/65 text-[#F3F1EC]'
                        : 'broadcast-inset text-[#8292A6]'
                  }`}
                  title={
                    result
                      ? `Ball ${idx + 1}: ${
                          result.runs === 0
                            ? 'Wicket'
                            : `${result.runs} ${result.runs === 1 ? 'run' : 'runs'}`
                        }`
                      : `Ball ${idx + 1}`
                  }
                >
                  {result ? (result.runs === 0 ? 'W' : result.runs) : idx + 1}
                </div>
              );
            })}
          </div>

          {/* Scoreboard Readout + Clock + Utility Actions */}
          <div className="order-2 sm:order-3 flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
            <div className="flex items-center gap-2.5 px-2.5 sm:px-3 py-1.5 rounded-xl broadcast-inset">
              <div className="text-right">
                <div className="text-[9px] uppercase tracking-widest text-[#8292A6] leading-none">
                  Runs
                </div>
                <div className="font-mono-tabular text-sm font-bold text-[#F3F1EC] leading-tight">
                  {totalRuns}
                  <span className="text-[#8292A6] text-[11px]">/36</span>
                </div>
              </div>
              <div className="w-px h-5 bg-white/10 hidden sm:block" />
              <div className="text-right hidden sm:block">
                <div className="text-[9px] uppercase tracking-widest text-[#8292A6] leading-none">
                  SR
                </div>
                <div className="font-mono-tabular text-sm font-semibold text-[#9CA8B8] leading-tight">
                  {strikeRate}
                </div>
              </div>
            </div>

            {/* Shot Clock */}
            <div className="flex items-center gap-1.5">
              <div
                className={`relative overflow-hidden flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-mono-tabular text-sm font-bold transition-colors ${
                  isReadyBeat
                    ? 'bg-[#8B5CF6]/18 border-[#8B5CF6]/55 text-[#DDD6FE]'
                    : isOverComplete
                      ? 'broadcast-inset text-[#9CA8B8]'
                      : isUrgent || secondsLeft <= 0
                        ? 'animate-clock-urgency bg-[#E11D48]/15 border-[#E11D48]/70 text-[#FDA4AF]'
                        : isWarning
                          ? 'bg-[#F59E0B]/12 border-[#F59E0B]/45 text-[#FCD34D]'
                          : 'broadcast-inset text-[#4ADE80]'
                } ${freeHitPulse && !isReadyBeat && !isOverComplete ? 'animate-free-hit-sweep' : ''}`}
                aria-label="Shot clock timer"
              >
                <Flame
                  className={`w-3.5 h-3.5 ${
                    isReadyBeat
                      ? 'text-[#C4B5FD]'
                      : isOverComplete
                        ? 'text-[#8292A6]'
                        : isUrgent || secondsLeft <= 0
                          ? 'text-[#FB7185]'
                          : 'text-current opacity-80'
                  }`}
                />
                <span>{isReadyBeat ? 'READY' : `${secondsLeft.toFixed(1)}s`}</span>
              </div>

              {pauseWarning && !isOverComplete && (
                <span
                  className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-mono-tabular font-semibold uppercase tracking-wide bg-[#F59E0B]/15 border border-[#F59E0B]/45 text-[#FCD34D]"
                  title="Ball pause budget used — clock is running"
                >
                  Pause Cap
                </span>
              )}
            </div>

            {isOverComplete && (
              <button
                type="button"
                onClick={onOpenScorecard}
                className="hidden md:inline-flex min-h-[44px] items-center px-3 py-2 rounded-xl text-xs font-semibold bg-[#161D27] text-[#F3F1EC] border border-white/15 hover:bg-[#1D2633] transition cursor-pointer"
              >
                Scorecard
              </button>
            )}

            <button
              type="button"
              onClick={onOpenMultiplayer}
              className={`min-w-[44px] min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                activeRoomCode
                  ? 'bg-[#8B5CF6]/20 border-[#8B5CF6]/55 text-[#DDD6FE]'
                  : 'bg-[#161D27] border-white/10 text-[#9CA8B8] hover:text-[#F3F1EC]'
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
              className="min-w-[44px] min-h-[44px] p-2 rounded-xl bg-[#161D27] border border-white/10 text-[#9CA8B8] hover:text-[#F3F1EC] flex items-center justify-center transition cursor-pointer"
              aria-label="Career Stats"
              title="Career Stats & Streaks"
            >
              <BarChart3 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              className="min-w-[44px] min-h-[44px] p-2 rounded-xl bg-[#161D27] border border-white/10 text-[#9CA8B8] hover:text-[#F3F1EC] flex items-center justify-center transition cursor-pointer"
              aria-label={muted ? 'Unmute stadium audio' : 'Mute stadium audio'}
              title={muted ? 'Unmute audio' : 'Mute audio'}
            >
              {muted ? (
                <VolumeX className="w-4 h-4 text-[#8292A6]" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#22C55E]" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenHelp}
              className="min-w-[44px] min-h-[44px] p-2 rounded-xl bg-[#161D27] border border-white/10 text-[#9CA8B8] hover:text-[#F3F1EC] flex items-center justify-center transition cursor-pointer"
              aria-label="How to play SIXER"
              title="Rules & Rarity Scoring"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-strip: Daily Archive / Endless Nets Pace & Category, VS RIVAL, or Room Badge */}
        <div className="px-3 py-1.5 sm:px-5 sm:py-2 border-t border-white/[0.06] bg-[#0B0F15] flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
          {mode === 'ENDLESS_NETS' ? (
            <div className="w-full flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-1.5 sm:gap-2.5">
              <div
                className="flex items-center gap-1.5 overflow-x-auto"
                role="group"
                aria-label="Endless Nets difficulty"
              >
                <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#8292A6] mr-0.5 inline-flex items-center gap-1">
                  {(isMatchLocked || activeRoomCode) && <Lock className="w-2.5 h-2.5" />}
                  Pace:
                </span>
                {(['easy', 'medium', 'hard'] as DifficultyMode[]).map((diffKey) => {
                  const meta = DIFFICULTY_META[diffKey];
                  const active = activeDifficulty === diffKey;
                  const locked = Boolean(activeRoomCode) || isMatchLocked;
                  return (
                    <button
                      key={diffKey}
                      type="button"
                      aria-pressed={active}
                      disabled={locked}
                      onClick={() => onSelectDifficulty(diffKey)}
                      title={
                        isMatchLocked
                          ? 'Pace locked during live over — finish over to switch'
                          : `${meta.description} (applies to next Endless over)`
                      }
                      className={`min-h-[44px] px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-medium border transition whitespace-nowrap ${
                        active
                          ? 'bg-[#161D27] border-white/22 text-[#F3F1EC]'
                          : 'bg-transparent border-white/8 text-[#8292A6] hover:text-[#9CA8B8]'
                      } ${locked ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      {diffKey === 'hard' ? (
                        <>
                          <span className="sm:hidden">Test</span>
                          <span className="hidden sm:inline">{meta.label}</span>
                        </>
                      ) : (
                        meta.label
                      )}{' '}
                      ({meta.seconds}s)
                    </button>
                  );
                })}
              </div>

              <div
                className="flex items-center gap-1 overflow-x-auto"
                role="group"
                aria-label="Endless Nets category pack"
              >
                <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#8292A6] mr-0.5">
                  Pack:
                </span>
                {CATEGORY_OPTIONS.map((opt) => {
                  const active = activeCategory === opt.id;
                  const locked = Boolean(activeRoomCode) || isMatchLocked;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      disabled={locked}
                      onClick={() => onSelectCategory(opt.id)}
                      title={
                        isMatchLocked
                          ? 'Pack locked during live over — finish over to switch'
                          : `${opt.label} (applies to next Endless over)`
                      }
                      className={`min-h-[44px] px-2.5 py-1.5 rounded-md text-[11px] font-medium border transition whitespace-nowrap ${
                        active
                          ? 'bg-[#161D27] border-[#22C55E]/45 text-[#4ADE80]'
                          : 'bg-transparent border-white/8 text-[#8292A6] hover:text-[#9CA8B8]'
                      } ${locked ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular text-[#9CA8B8]">
              <span>
                Daily Over #{dailyOverNumber} &bull;{' '}
                {isArchiveDaily ? 'Practice Archive (Streak Safe)' : 'Standard 25s Clock'}
              </span>
              <button
                type="button"
                onClick={onOpenArchive}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-[#161D27] hover:bg-[#1D2633] border border-white/12 text-[#F3F1EC] cursor-pointer transition"
              >
                <History className="w-3 h-3 text-[#22C55E]" />
                <span>Archive</span>
              </button>
              {isArchiveDaily && (
                <button
                  type="button"
                  onClick={() => onSelectMode('DAILY_OVER')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-[#22C55E]/15 hover:bg-[#22C55E]/25 border border-[#22C55E]/40 text-[#86EFAC] cursor-pointer transition"
                >
                  <span>Back to Today</span>
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            {activeChallenge && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-mono-tabular font-bold bg-[#F59E0B]/15 border border-[#F59E0B]/45 text-[#FCD34D]">
                <Swords className="w-3 h-3" />
                <span>VS RIVAL &bull; Target {activeChallenge.rivalScore}/36</span>
              </span>
            )}

            {activeRoomCode && (
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono-tabular font-semibold bg-[#8B5CF6]/15 border border-[#8B5CF6]/45 text-[#DDD6FE]">
                  <Users className="w-3 h-3" />
                  <span>ROOM {activeRoomCode}</span>
                </span>
                {onLeaveRoom && (
                  <button
                    type="button"
                    onClick={onLeaveRoom}
                    className="min-h-[44px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#E11D48]/15 border border-[#E11D48]/40 text-[#FDA4AF] hover:bg-[#E11D48]/25 transition cursor-pointer"
                    aria-label="Leave Party Room"
                    title="Leave Party Room"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>Leave Room</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Live Party Leaderboard Strip */}
        {activeRoomCode && sortedLeaderboard.length > 0 && (
          <div className="px-3.5 py-2 sm:px-5 border-t border-white/[0.06] bg-[#0B0F15] flex items-center gap-2 overflow-x-auto">
            <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#C4B5FD] shrink-0 font-semibold">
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
                      ? 'bg-[#161D27] border-[#8B5CF6]/50 text-[#F3F1EC]'
                      : 'bg-[#10151C] border-white/10 text-[#9CA8B8]'
                  }`}
                >
                  <span className="font-mono-tabular text-[#8292A6]">#{idx + 1}</span>
                  <span className="font-medium truncate max-w-[90px]">
                    {sanitizeDisplayName(p.displayName)}
                  </span>
                  <span className="font-mono-tabular font-bold text-[#F3F1EC]">{score}</span>
                  <span className="font-mono-tabular text-[10px] text-[#8292A6]">
                    ({p.balls.length}/6)
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Razor-thin Pinned Timer Progress Track */}
        <div
          className={`relative h-[3px] w-full bg-[#161D27] overflow-hidden ${
            freeHitPulse && !isReadyBeat ? 'animate-free-hit-sweep' : ''
          }`}
        >
          <div
            className={`h-full transition-[width] duration-100 ease-linear ${
              isReadyBeat
                ? 'bg-[#8B5CF6]'
                : isUrgent
                  ? 'bg-[#E11D48]'
                  : isWarning
                    ? 'bg-[#F59E0B]'
                    : 'bg-[#22C55E]'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </header>
  );
};
