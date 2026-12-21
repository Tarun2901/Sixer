import React, { useState } from 'react';
import {
  BarChart3,
  Calendar,
  Hash,
  HelpCircle,
  History,
  Infinity as InfinityIcon,
  Layers,
  Play,
  Plus,
  Radio,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ROOM_CODE_LENGTH, normalizeRoomCode } from '../engine/shareLinks';
import { StadiumCanvas } from './StadiumCanvas';
import {
  CATEGORY_OPTIONS,
  DIFFICULTY_META,
  type CategoryFilter,
  type DifficultyMode,
  type PlayerStats,
} from '../types';

interface HomeScreenProps {
  ready: boolean;
  dailyOverNumber: number;
  dailyDateKey: string;
  dailyCompleted: boolean;
  dailyScore: number;
  dailyBallsPlayed: number;
  dailyStarted?: boolean;
  archiveCompletedCount: number;
  stats: PlayerStats;
  selectedDifficulty: DifficultyMode;
  onSelectDifficulty: (diff: DifficultyMode) => void;
  selectedCategory: CategoryFilter;
  onSelectCategory: (cat: CategoryFilter) => void;
  activeRoomCode: string | null;
  supabaseConfigured: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onOpenCareerStats: () => void;
  onOpenArchive: () => void;
  onOpenHelp: () => void;
  onPlayDaily: () => void;
  onPlayEndless: () => void;
  onCreateRoom: () => void;
  onJoinRoomFromHome: (code: string) => void;
  onOpenMultiplayerModal: () => void;
  savedEndlessSummary?: {
    ballsPlayed: number;
    totalRuns: number;
    difficulty: DifficultyMode;
    categoryFilter: CategoryFilter;
  } | null;
  onResumeEndless?: () => void;
  onEnterSeed?: (seed: number, difficulty: DifficultyMode, category: CategoryFilter) => void;
  cardCount?: number;
  onOpenAlbum?: () => void;
  presenceBadge?: React.ReactNode;
}

export const CricketBallMark: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="sixerLeather" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#EF4444" />
        <stop offset="60%" stopColor="#B91C1C" />
        <stop offset="100%" stopColor="#450A0A" />
      </radialGradient>
    </defs>
    <rect width="36" height="36" rx="10" fill="#10151C" stroke="rgba(255,255,255,0.12)" />
    <circle cx="18" cy="18" r="11" fill="url(#sixerLeather)" />
    <path
      d="M11 9.5 C16.5 14.5, 16.5 21.5, 11 26.5"
      fill="none"
      stroke="#F3F1EC"
      strokeWidth="1.25"
      strokeDasharray="2 1.8"
      strokeLinecap="round"
    />
    <path
      d="M25 9.5 C19.5 14.5, 19.5 21.5, 25 26.5"
      fill="none"
      stroke="#F3F1EC"
      strokeWidth="1.25"
      strokeDasharray="2 1.8"
      strokeLinecap="round"
    />
  </svg>
);

export const HomeScreen: React.FC<HomeScreenProps> = ({
  ready,
  dailyOverNumber,
  dailyDateKey,
  dailyCompleted,
  dailyScore,
  dailyBallsPlayed,
  dailyStarted = false,
  archiveCompletedCount,
  stats,
  selectedDifficulty,
  onSelectDifficulty,
  selectedCategory,
  onSelectCategory,
  activeRoomCode,
  supabaseConfigured,
  muted,
  onToggleMute,
  onOpenCareerStats,
  onOpenArchive,
  onOpenHelp,
  onPlayDaily,
  onPlayEndless,
  onCreateRoom,
  onJoinRoomFromHome,
  onOpenMultiplayerModal,
  savedEndlessSummary = null,
  onResumeEndless,
  onEnterSeed,
  cardCount = 0,
  onOpenAlbum,
  presenceBadge,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [seedOpen, setSeedOpen] = useState(false);
  const [seedInput, setSeedInput] = useState('');
  const [seedError, setSeedError] = useState<string | null>(null);
  const cleanJoinCode = normalizeRoomCode(joinCode);
  const battingAverage =
    stats.totalOversPlayed > 0
      ? (stats.totalRuns / stats.totalOversPlayed).toFixed(1)
      : '0.0';

  const handleSeedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onEnterSeed) return;
    const cleaned = seedInput.trim().replace(/^#/, '');
    if (!/^\d+$/.test(cleaned)) {
      setSeedError('Enter a numeric Seed # (0 – 4294967295).');
      return;
    }
    const parsed = Number(cleaned);
    if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 0xffffffff) {
      setSeedError('Seed must be between 0 and 4294967295.');
      return;
    }
    setSeedError(null);
    onEnterSeed(parsed >>> 0, selectedDifficulty, selectedCategory);
  };

  return (
    <div className="min-h-dvh stadium-backdrop text-[#F3F1EC] flex flex-col justify-between relative overflow-x-hidden">
      {/* Top Broadcast Bar */}
      <header className="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-3 sm:pt-4 z-20">
        <div className="broadcast-surface rounded-2xl px-2.5 py-2 sm:px-5 sm:py-3 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5 min-[360px]:gap-2 sm:gap-3 min-w-0">
            <CricketBallMark className="w-8 h-8 sm:w-9 sm:h-9 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="font-display font-bold tracking-wider text-xl sm:text-2xl leading-none text-[#F3F1EC] shrink-0">
                  SIXER
                </h1>
                <span
                  data-testid="pavilion-status-badge"
                  aria-label={ready ? 'Match Pavilion ready' : 'Preparing pitch'}
                  className={`inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-0.5 rounded text-[9px] sm:text-[10px] font-mono-tabular uppercase tracking-normal sm:tracking-wider border shrink-0 ${
                    ready
                      ? 'bg-[#22C55E]/10 text-[#4ADE80] border-[#22C55E]/25'
                      : 'bg-[#161D27] text-[#9CA8B8] border-white/10'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      ready ? 'bg-[#22C55E]' : 'bg-[#F59E0B] animate-pulse'
                    }`}
                  />
                  <span className="hidden min-[360px]:inline whitespace-nowrap">
                    <span className="hidden sm:inline">{ready ? 'MATCH ' : 'PREPARING '}</span>
                    {ready ? 'PAVILION' : 'PITCH'}
                  </span>
                </span>
              </div>
              <p className="text-[11px] text-[#9CA8B8] hidden sm:block mt-0.5">
                Reverse Cricket Trivia
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenCareerStats}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-[#161D27] hover:bg-[#1D2633] border border-white/10 text-xs font-medium text-[#F3F1EC] transition cursor-pointer active:scale-[0.985]"
              aria-label="Career Stats"
            >
              <BarChart3 className="w-4 h-4 text-[#9CA8B8]" />
              <span className="hidden sm:inline">Career Stats</span>
              <span className="font-mono-tabular text-[11px] text-[#4ADE80] hidden md:inline">
                ({stats.totalOversPlayed} overs &bull; Avg {battingAverage})
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              className="min-w-[44px] min-h-[44px] p-2 rounded-xl bg-[#161D27] hover:bg-[#1D2633] border border-white/10 text-[#9CA8B8] hover:text-[#F3F1EC] flex items-center justify-center transition cursor-pointer active:scale-[0.985]"
              aria-label={muted ? 'Unmute stadium audio' : 'Mute stadium audio'}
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
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-[#161D27] hover:bg-[#1D2633] border border-white/10 text-xs font-medium text-[#F3F1EC] transition cursor-pointer active:scale-[0.985]"
              aria-label="How to play SIXER"
            >
              <HelpCircle className="w-4 h-4 text-[#9CA8B8]" />
              <span className="hidden sm:inline">Rules</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col justify-center gap-4 sm:gap-5 z-10">
        {/* Editorial Floodlit Stadium Hero */}
        <section className="animate-pavilion-rise broadcast-surface rounded-2xl p-4 sm:p-6 relative overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            <div className="lg:col-span-7 space-y-3 text-center lg:text-left">
              <div className="text-[11px] font-mono-tabular uppercase tracking-[0.2em] text-[#9CA8B8]">
                Reverse Cricket Trivia &bull; <span className="whitespace-nowrap">Six-Ball Over</span>
              </div>

              <h2 className="font-display text-4xl sm:text-5xl font-bold uppercase tracking-tight text-[#F3F1EC] leading-[0.96]">
                Think Past the Obvious.{' '}
                <span className="text-[#22C55E] block sm:inline">Clear the Rope.</span>
              </h2>

              <p className="text-xs sm:text-sm text-[#9CA8B8] max-w-xl mx-auto lg:mx-0 leading-relaxed">
                Household superstars only tap for 1 run. Niche eras and deep cricket lore launch over
                the boundary for <strong className="text-[#F3F1EC]">6 runs</strong>. Pick your match
                format below before stepping to the crease.
              </p>

              <div className="pt-1 flex flex-wrap items-center justify-center lg:justify-start gap-x-2.5 sm:gap-x-3.5 gap-y-1.5 text-xs font-mono-tabular text-[#9CA8B8]">
                <span className="whitespace-nowrap">1 DRS Review / Over</span>
                <span className="text-white/25" aria-hidden="true">|</span>
                <span className="whitespace-nowrap">1v1 Challenge Links</span>
                <span className="hidden sm:inline text-white/25" aria-hidden="true">|</span>
                <span className="whitespace-nowrap text-[#F59E0B]">Daily Streak: {stats.currentDailyStreak}</span>
                {onOpenAlbum && (
                  <>
                    <span className="hidden sm:inline text-white/25" aria-hidden="true">|</span>
                    <button
                      type="button"
                      onClick={onOpenAlbum}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#161D27] hover:bg-[#1D2633] border border-white/12 text-[#F3F1EC] transition cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>Album ({cardCount})</span>
                    </button>
                  </>
                )}
                {presenceBadge}
              </div>
            </div>

            {/* Interactive Stadium Field Frame */}
            <div className="lg:col-span-5 h-44 sm:h-52 rounded-xl broadcast-inset relative flex items-center justify-center overflow-hidden p-2">
              <div
                aria-hidden="true"
                className="animate-floodlight-breathe absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'radial-gradient(ellipse 65% 55% at 50% 50%, rgba(34,197,94,0.12), transparent 70%)',
                }}
              />
              <StadiumCanvas event={{ id: 0, kind: 'idle' }} isTimeCritical={false} />
            </div>
          </div>
        </section>

        {/* Three Match Format Panels */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* 01: Daily Over */}
          <div className="animate-pavilion-delay-1 broadcast-surface rounded-2xl overflow-hidden flex flex-col justify-between transition-colors hover:border-white/16">
            <div className="h-[2px] w-full bg-[#22C55E]" />
            <div className="p-5 flex-1 flex flex-col justify-between gap-5">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular uppercase tracking-wider">
                  <span className="inline-flex items-center gap-1.5 text-[#4ADE80] font-semibold">
                    <Calendar className="w-3.5 h-3.5" />
                    01 / Daily #{dailyOverNumber}
                  </span>
                  <span className="text-[#8292A6]">{dailyDateKey || 'Today'}</span>
                </div>

                <h3 className="font-display text-2xl font-bold tracking-wide text-[#F3F1EC] leading-none">
                  Solo Daily Challenge
                </h3>

                <p className="text-xs text-[#9CA8B8] leading-relaxed">
                  {dailyCompleted
                    ? `Completed today's curated 6-ball over with ${dailyScore} / 36 runs.`
                    : dailyBallsPlayed > 0
                      ? `Resume your in-progress Daily Over (${dailyBallsPlayed}/6 balls bowled, ${dailyScore} ${dailyScore === 1 ? 'run' : 'runs'}).`
                      : "Today's curated 6-ball cricket over (25s clock). Build and defend your daily streak."}
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={!ready}
                  onClick={onPlayDaily}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-display text-base font-bold uppercase tracking-wider bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] disabled:opacity-45 transition cursor-pointer active:scale-[0.985]"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>
                    {!ready
                      ? 'Preparing Pitch...'
                      : dailyCompleted
                        ? "View Today's Scorecard"
                        : dailyBallsPlayed > 0 || dailyStarted
                          ? 'Resume Daily Over'
                          : 'Play Daily Over'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!ready}
                  onClick={onOpenArchive}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-medium bg-[#161D27] hover:bg-[#1D2633] border border-white/10 text-[#9CA8B8] hover:text-[#F3F1EC] disabled:opacity-45 transition cursor-pointer"
                >
                  <History className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Past Daily Archive</span>
                  {archiveCompletedCount > 0 && (
                    <span className="font-mono-tabular text-[10px] text-[#4ADE80]">
                      ({archiveCompletedCount} done)
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* 02: Endless Nets */}
          <div className="animate-pavilion-delay-2 broadcast-surface rounded-2xl overflow-hidden flex flex-col justify-between transition-colors hover:border-white/16">
            <div className="h-[2px] w-full bg-[#F3F1EC]/50" />
            <div className="p-5 flex-1 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular uppercase tracking-wider">
                  <span className="inline-flex items-center gap-1.5 text-[#F3F1EC] font-semibold">
                    <InfinityIcon className="w-3.5 h-3.5" />
                    02 / Endless Nets
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#9CA8B8]">
                    <span>{DIFFICULTY_META[selectedDifficulty].seconds}s Clock</span>
                    <span aria-hidden="true">&bull;</span>
                    <span className="text-[#FDE68A]">Cards On</span>
                  </span>
                </div>

                <div>
                  <h3 className="font-display text-2xl font-bold tracking-wide text-[#F3F1EC] leading-none">
                    Practice &amp; 1v1 Seed
                  </h3>
                  <p className="text-xs text-[#9CA8B8] mt-1.5 leading-snug">
                    {DIFFICULTY_META[selectedDifficulty].description}
                  </p>
                </div>

                <div
                  className="grid grid-cols-3 gap-1 p-1 rounded-xl broadcast-inset"
                  role="group"
                  aria-label="Choose match difficulty"
                >
                  {(['easy', 'medium', 'hard'] as DifficultyMode[]).map((diffKey) => {
                    const meta = DIFFICULTY_META[diffKey];
                    const active = selectedDifficulty === diffKey;
                    return (
                      <button
                        key={diffKey}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSelectDifficulty(diffKey)}
                        className={`py-1.5 px-2 rounded-lg border text-center transition cursor-pointer ${
                          active
                            ? 'bg-[#161D27] border-white/20 text-[#F3F1EC]'
                            : 'bg-transparent border-transparent text-[#8292A6] hover:text-[#9CA8B8]'
                        }`}
                      >
                        <div className="text-[11px] font-semibold leading-tight">{meta.label}</div>
                        <div className="text-[10px] font-mono-tabular opacity-80">
                          {meta.seconds}s
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div
                  className="flex flex-wrap gap-1"
                  role="group"
                  aria-label="Choose category pack"
                >
                  {CATEGORY_OPTIONS.map((opt) => {
                    const active = selectedCategory === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSelectCategory(opt.id)}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-[#161D27] border-[#22C55E]/45 text-[#4ADE80]'
                            : 'broadcast-inset text-[#8292A6] hover:text-[#9CA8B8]'
                        }`}
                      >
                        {opt.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                {savedEndlessSummary && onResumeEndless && (
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={onResumeEndless}
                    className="w-full min-h-[44px] inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 py-2.5 px-4 rounded-xl font-display text-base font-bold uppercase tracking-wider bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] disabled:opacity-45 transition cursor-pointer active:scale-[0.985]"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    <span>Resume Endless Over ({savedEndlessSummary.ballsPlayed}/6)</span>
                    <span className="text-[11px] font-mono-tabular opacity-80">
                      {DIFFICULTY_META[savedEndlessSummary.difficulty].label}
                      {savedEndlessSummary.categoryFilter !== 'all'
                        ? ` • ${savedEndlessSummary.categoryFilter}`
                        : ''}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!ready}
                  onClick={onPlayEndless}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-display text-base font-bold uppercase tracking-wider bg-[#F3F1EC] hover:bg-white text-[#090C10] disabled:opacity-45 transition cursor-pointer active:scale-[0.985]"
                >
                  <InfinityIcon className="w-4 h-4" />
                  <span>{ready ? 'Enter the Nets' : 'Preparing Pitch...'}</span>
                </button>

                {onEnterSeed && (
                  <div className="pt-0.5">
                    <button
                      type="button"
                      disabled={!ready}
                      onClick={() => {
                        setSeedOpen((prev) => !prev);
                        setSeedError(null);
                      }}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#161D27] hover:bg-[#1D2633] border border-white/10 text-[#9CA8B8] hover:text-[#F3F1EC] disabled:opacity-45 transition cursor-pointer"
                    >
                      <Hash className="w-3.5 h-3.5 text-[#4ADE80]" />
                      <span>{seedOpen ? 'Hide Seed Input' : 'Have a Seed?'}</span>
                    </button>

                    {seedOpen && (
                      <form onSubmit={handleSeedSubmit} className="mt-2 space-y-1.5">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={seedInput}
                            onChange={(e) => {
                              setSeedInput(e.target.value);
                              if (seedError) setSeedError(null);
                            }}
                            placeholder="Seed # (e.g. 123456)"
                            aria-label="Endless Seed number"
                            className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl broadcast-inset font-mono-tabular text-base sm:text-xs text-[#F3F1EC] placeholder:text-[#8292A6] focus:outline-none focus:border-white/30"
                          />
                          <button
                            type="submit"
                            disabled={!ready}
                            className="min-h-[44px] inline-flex items-center justify-center px-3.5 py-2 rounded-xl text-xs font-display font-bold uppercase tracking-wider bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] disabled:opacity-45 transition cursor-pointer shrink-0"
                          >
                            Play Seed
                          </button>
                        </div>
                        {seedError && (
                          <p className="text-[11px] text-[#FDA4AF] font-medium" role="alert">
                            {seedError}
                          </p>
                        )}
                      </form>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 03: Party Room */}
          <div className="animate-pavilion-delay-3 broadcast-surface rounded-2xl overflow-hidden flex flex-col justify-between transition-colors hover:border-white/16">
            <div className="h-[2px] w-full bg-[#8B5CF6]" />
            <div className="p-5 flex-1 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular uppercase tracking-wider">
                  <span className="inline-flex items-center gap-1.5 text-[#C4B5FD] font-semibold">
                    <Users className="w-3.5 h-3.5" />
                    03 / Party Room
                  </span>
                  <span className="text-[#9CA8B8]">
                    {activeRoomCode
                      ? `Room ${activeRoomCode}`
                      : supabaseConfigured
                        ? '2-6 Players'
                        : 'Setup Required'}
                  </span>
                </div>

                <h3 className="font-display text-2xl font-bold tracking-wide text-[#F3F1EC] leading-none">
                  Play With Friends Live
                </h3>

                <p className="text-xs text-[#9CA8B8] leading-relaxed">
                  Create a {ROOM_CODE_LENGTH}-character room code, share the link, and compete over identical prompts
                  with a live scoreboard.
                </p>
              </div>

              {activeRoomCode ? (
                <button
                  type="button"
                  onClick={onOpenMultiplayerModal}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-display text-base font-bold uppercase tracking-wider bg-[#7C3AED] hover:bg-[#6D28D9] text-white transition cursor-pointer active:scale-[0.985]"
                >
                  <Users className="w-4 h-4" />
                  <span>Reopen Room {activeRoomCode}</span>
                </button>
              ) : (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={onCreateRoom}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-display text-base font-bold uppercase tracking-wider bg-[#7C3AED] hover:bg-[#6D28D9] text-white disabled:opacity-45 transition cursor-pointer active:scale-[0.985]"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create Room</span>
                  </button>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (cleanJoinCode.length === ROOM_CODE_LENGTH) {
                        setJoinError(null);
                        onJoinRoomFromHome(cleanJoinCode);
                      } else {
                        setJoinError(`Enter a ${ROOM_CODE_LENGTH}-character room code.`);
                      }
                    }}
                    className="space-y-1.5"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={ROOM_CODE_LENGTH}
                        value={joinCode}
                        onChange={(e) => {
                          setJoinCode(normalizeRoomCode(e.target.value));
                          if (joinError) setJoinError(null);
                        }}
                        placeholder="ROOM CODE"
                        aria-label="Join room code"
                        className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl broadcast-inset font-mono-tabular uppercase tracking-widest text-base sm:text-xs text-center text-[#F3F1EC] placeholder:text-[#8292A6] focus:outline-none focus:border-white/30"
                      />
                      <button
                        type="submit"
                        disabled={!ready}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-display font-bold uppercase tracking-wider bg-[#161D27] hover:bg-[#1D2633] border border-white/12 text-[#F3F1EC] transition cursor-pointer shrink-0 disabled:opacity-45 active:scale-[0.985]"
                      >
                        <Radio className="w-3.5 h-3.5 text-[#A78BFA]" />
                        <span>Join</span>
                      </button>
                    </div>
                    {joinError && (
                      <p className="text-[11px] text-[#FDA4AF] font-medium" role="alert">
                        {joinError}
                      </p>
                    )}
                  </form>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-4 pb-4 text-center text-[11px] font-mono-tabular text-[#8292A6]">
        Client-side Wasm scorebook &bull; Daily Archive &amp; Live Party Rooms
      </footer>
    </div>
  );
};
