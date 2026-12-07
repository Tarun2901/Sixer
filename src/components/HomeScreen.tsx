import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  BarChart3,
  Calendar,
  Flame,
  HelpCircle,
  Infinity as InfinityIcon,
  Play,
  Plus,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { normalizeRoomCode } from '../engine/shareLinks';
import { StadiumCanvas } from './StadiumCanvas';
import {
  DIFFICULTY_META,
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
  stats: PlayerStats;
  selectedDifficulty: DifficultyMode;
  onSelectDifficulty: (diff: DifficultyMode) => void;
  activeRoomCode: string | null;
  supabaseConfigured: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onOpenCareerStats: () => void;
  onOpenHelp: () => void;
  onPlayDaily: () => void;
  onPlayEndless: () => void;
  onCreateRoom: () => void;
  onJoinRoomFromHome: (code: string) => void;
  onOpenMultiplayerModal: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  ready,
  dailyOverNumber,
  dailyDateKey,
  dailyCompleted,
  dailyScore,
  dailyBallsPlayed,
  stats,
  selectedDifficulty,
  onSelectDifficulty,
  activeRoomCode,
  supabaseConfigured,
  muted,
  onToggleMute,
  onOpenCareerStats,
  onOpenHelp,
  onPlayDaily,
  onPlayEndless,
  onCreateRoom,
  onJoinRoomFromHome,
  onOpenMultiplayerModal,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const cleanJoinCode = normalizeRoomCode(joinCode);
  const battingAverage =
    stats.totalOversPlayed > 0
      ? (stats.totalRuns / stats.totalOversPlayed).toFixed(1)
      : '0.0';

  return (
    <div className="min-h-dvh stadium-backdrop text-slate-100 flex flex-col justify-between relative overflow-x-hidden">
      {/* Pavilion Top Header */}
      <header className="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-3 sm:pt-4 z-20">
        <div className="glass-panel rounded-2xl px-4 py-2.5 sm:px-5 sm:py-3 flex items-center justify-between gap-3 shadow-[0_12px_40px_rgba(0,0,0,0.55)]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 via-cyan-400 to-purple-500 p-[1.5px] shadow-[0_0_20px_rgba(16,185,129,0.4)]">
              <div className="w-full h-full rounded-[10px] bg-[#070B14] flex items-center justify-center">
                <span className="font-display font-bold text-base bg-gradient-to-r from-emerald-300 to-cyan-300 bg-clip-text text-transparent">
                  6
                </span>
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display font-bold tracking-wider text-lg leading-none text-white">
                  SIXER
                </h1>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono-tabular uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  {ready ? 'MATCH PAVILION' : 'LOADING WASM...'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block mt-0.5">
                C++20 WebAssembly Reverse Cricket Trivia
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenCareerStats}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-xs font-medium text-slate-200 hover:text-white hover:border-cyan-400/40 transition cursor-pointer"
              aria-label="Career Stats"
            >
              <BarChart3 className="w-4 h-4 text-cyan-300" />
              <span className="hidden sm:inline">Career Stats</span>
              <span className="font-mono-tabular text-[11px] text-emerald-300 hidden md:inline">
                ({stats.totalOversPlayed} overs &bull; Avg {battingAverage})
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              className="p-2 rounded-xl bg-slate-900/80 border border-white/10 text-slate-300 hover:text-white hover:border-white/20 transition cursor-pointer"
              aria-label={muted ? 'Unmute stadium audio' : 'Mute stadium audio'}
            >
              {muted ? (
                <VolumeX className="w-4 h-4 text-slate-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenHelp}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 transition cursor-pointer"
              aria-label="How to play SIXER"
            >
              <HelpCircle className="w-4 h-4" />
              <span className="hidden sm:inline">Rules</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Hero Graphic + 3 Mode Cards */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col justify-center gap-5 z-10">
        {/* Floodlit Stadium Graphic Hero Card */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="glass-panel rounded-3xl border border-white/12 p-4 sm:p-6 relative overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            <div className="lg:col-span-7 space-y-3 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-mono-tabular uppercase tracking-widest bg-emerald-500/15 border border-emerald-400/35 text-emerald-200">
                <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
                <span>6 Balls &bull; Rarer Answers Score Higher</span>
              </div>

              <h2 className="font-display text-2xl sm:text-4xl font-bold text-white leading-tight">
                Think Past the Obvious.{' '}
                <span className="bg-gradient-to-r from-emerald-300 via-cyan-300 to-purple-300 bg-clip-text text-transparent">
                  Clear the Boundary.
                </span>
              </h2>

              <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto lg:mx-0 leading-relaxed">
                Household cricket names tap for a single. Deep-cut international trivia launches
                out of the park for <strong className="text-purple-200">6 runs</strong>. Pick
                your format below before the floodlights turn up.
              </p>

              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 pt-1 text-[11px] text-slate-300">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/75 border border-white/10">
                  <ShieldCheck className="w-3.5 h-3.5 text-cyan-300" />1 DRS Review / Over
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/75 border border-white/10">
                  <Award className="w-3.5 h-3.5 text-amber-300" />
                  1v1 Super Over Links
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/75 border border-white/10">
                  <Flame className="w-3.5 h-3.5 text-orange-400" />
                  Daily Streak: {stats.currentDailyStreak}
                </span>
              </div>
            </div>

            {/* Live Interactive Floodlit Stadium Graphic */}
            <div className="lg:col-span-5 h-44 sm:h-52 rounded-2xl bg-slate-950/60 border border-white/10 flex items-center justify-center overflow-hidden p-2">
              <StadiumCanvas event={{ id: 0, kind: 'idle' }} isTimeCritical={false} />
            </div>
          </div>
        </motion.section>

        {/* Three Mode Cards: Daily Over | Endless Nets | Live Party Room */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card 1: Daily Over */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.05 }}
            className="glass-panel rounded-3xl border border-emerald-400/25 p-5 flex flex-col justify-between gap-4 hover:border-emerald-400/50 transition-colors"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs font-semibold">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Daily Over #{dailyOverNumber}</span>
                </div>
                <span className="font-mono-tabular text-[11px] text-slate-400">
                  {dailyDateKey || 'Today'}
                </span>
              </div>

              <h3 className="font-display text-lg font-bold text-white">Solo Daily Challenge</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {dailyCompleted
                  ? `You finished today's curated 6-ball over with ${dailyScore} / 36 runs.`
                  : dailyBallsPlayed > 0
                    ? `Resume your in-progress Daily Over (${dailyBallsPlayed}/6 balls bowled, ${dailyScore} runs).`
                    : "Play today's curated 6-ball cricket over (25s clock) and build your daily streak."}
              </p>
            </div>

            <button
              type="button"
              disabled={!ready}
              onClick={onPlayDaily}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-display font-bold text-sm bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 hover:brightness-110 disabled:opacity-50 transition cursor-pointer shadow-[0_0_24px_rgba(16,185,129,0.28)]"
            >
              <Play className="w-4 h-4" />
              <span>
                {!ready
                  ? 'Loading Engine...'
                  : dailyCompleted
                    ? "View Today's Scorecard"
                    : dailyBallsPlayed > 0
                      ? 'Resume Daily Over'
                      : 'Play Daily Over'}
              </span>
            </button>
          </motion.div>

          {/* Card 2: Endless Nets + Difficulty Selector */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.1 }}
            className="glass-panel rounded-3xl border border-cyan-400/25 p-5 flex flex-col justify-between gap-4 hover:border-cyan-400/50 transition-colors"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-xs font-semibold">
                  <InfinityIcon className="w-3.5 h-3.5" />
                  <span>Endless Nets</span>
                </div>
                <span className="font-mono-tabular text-[11px] text-cyan-300">
                  {DIFFICULTY_META[selectedDifficulty].seconds}s Clock
                </span>
              </div>

              <div>
                <h3 className="font-display text-lg font-bold text-white">Practice & 1v1 Seed</h3>
                <p className="text-xs text-slate-400 mt-1">
                  {DIFFICULTY_META[selectedDifficulty].description}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Choose match difficulty">
                {(['easy', 'medium', 'hard'] as DifficultyMode[]).map((diffKey) => {
                  const meta = DIFFICULTY_META[diffKey];
                  const active = selectedDifficulty === diffKey;
                  return (
                    <button
                      key={diffKey}
                      type="button"
                      onClick={() => onSelectDifficulty(diffKey)}
                      className={`py-1.5 px-2 rounded-xl border text-center transition cursor-pointer ${
                        active
                          ? 'bg-cyan-500/25 border-cyan-400/65 text-cyan-100'
                          : 'bg-slate-900/75 border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      <div className="text-[11px] font-bold leading-tight">{meta.label}</div>
                      <div className="text-[10px] font-mono-tabular opacity-80">
                        {meta.seconds}s
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              disabled={!ready}
              onClick={onPlayEndless}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-display font-bold text-sm bg-gradient-to-r from-cyan-400 to-sky-400 text-slate-950 hover:brightness-110 disabled:opacity-50 transition cursor-pointer shadow-[0_0_24px_rgba(6,182,212,0.28)]"
            >
              <InfinityIcon className="w-4 h-4" />
              <span>{ready ? 'Enter the Nets' : 'Loading Engine...'}</span>
            </button>
          </motion.div>

          {/* Card 3: Live Party Room */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.15 }}
            className="glass-panel rounded-3xl border border-purple-400/25 p-5 flex flex-col justify-between gap-4 hover:border-purple-400/50 transition-colors"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-purple-500/15 border border-purple-400/35 text-purple-200 text-xs font-semibold">
                  <Users className="w-3.5 h-3.5" />
                  <span>Party Room (2-6)</span>
                </div>
                <span className="font-mono-tabular text-[11px] text-purple-300">
                  {activeRoomCode
                    ? `Active: ${activeRoomCode}`
                    : supabaseConfigured
                      ? 'Realtime Ready'
                      : 'Setup Needed'}
                </span>
              </div>

              <h3 className="font-display text-lg font-bold text-white">Play With Friends Live</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Host a 4-letter room code, share the invite link, and race through identical prompts
                with a live leaderboard.
              </p>
            </div>

            {activeRoomCode ? (
              <button
                type="button"
                onClick={onOpenMultiplayerModal}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-display font-bold text-sm bg-gradient-to-r from-purple-500 to-fuchsia-500 text-white hover:brightness-110 transition cursor-pointer"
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
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-display font-bold text-sm bg-gradient-to-r from-purple-500 to-fuchsia-500 text-white hover:brightness-110 disabled:opacity-50 transition cursor-pointer shadow-[0_0_24px_rgba(168,85,247,0.3)]"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Room</span>
                </button>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (cleanJoinCode.length === 4) {
                      onJoinRoomFromHome(cleanJoinCode);
                    } else {
                      onOpenMultiplayerModal();
                    }
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    maxLength={4}
                    value={joinCode}
                    onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                    placeholder="ROOM CODE"
                    aria-label="Join room code"
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-900/85 border border-white/15 font-mono-tabular uppercase tracking-widest text-xs text-center text-cyan-200 placeholder:text-slate-500 focus:outline-none focus:border-purple-400/60"
                  />
                  <button
                    type="submit"
                    disabled={!ready}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-display font-bold bg-white/10 hover:bg-white/15 border border-white/15 text-white transition cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <Radio className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Join</span>
                  </button>
                </form>
              </div>
            )}
          </motion.div>
        </section>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-4 pb-4 text-center text-[11px] text-slate-500">
        Powered locally in your browser by C++20 &amp; WebAssembly BK-Tree matching
      </footer>
    </div>
  );
};
