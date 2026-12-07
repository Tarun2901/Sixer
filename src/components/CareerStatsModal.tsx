import React from 'react';
import { motion } from 'framer-motion';
import { Award, BarChart3, Flame, Sparkles, Target, Trophy, X, Zap } from 'lucide-react';
import type { PlayerStats } from '../types';

interface CareerStatsModalProps {
  stats: PlayerStats;
  onClose: () => void;
}

export const CareerStatsModal: React.FC<CareerStatsModalProps> = ({ stats, onClose }) => {
  const battingAverage =
    stats.totalOversPlayed > 0
      ? (stats.totalRuns / stats.totalOversPlayed).toFixed(1)
      : '0.0';

  const careerStrikeRate =
    stats.totalBallsPlayed > 0
      ? ((stats.totalRuns / stats.totalBallsPlayed) * 100).toFixed(1)
      : '0.0';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        className="glass-panel w-full max-w-lg max-h-[88dvh] rounded-3xl border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-tight">
                Career Scorecard
              </h2>
              <p className="text-[11px] text-slate-400 truncate">Saved locally in your browser</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer shrink-0"
            aria-label="Close career stats"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 space-y-4 min-h-0">

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
          <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-3.5 text-center">
            <div className="flex items-center justify-center gap-1 text-[10px] uppercase tracking-wider text-slate-400 mb-1">
              <Target className="w-3 h-3 text-emerald-400" />
              <span>Overs Played</span>
            </div>
            <div className="font-mono-tabular text-2xl font-bold text-white">
              {stats.totalOversPlayed}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-3.5 text-center">
            <div className="flex items-center justify-center gap-1 text-[10px] uppercase tracking-wider text-slate-400 mb-1">
              <Award className="w-3 h-3 text-cyan-400" />
              <span>Batting Avg</span>
            </div>
            <div className="font-mono-tabular text-2xl font-bold text-cyan-300">
              {battingAverage}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-3.5 text-center col-span-2 sm:col-span-1">
            <div className="flex items-center justify-center gap-1 text-[10px] uppercase tracking-wider text-slate-400 mb-1">
              <Zap className="w-3 h-3 text-amber-400" />
              <span>Career SR</span>
            </div>
            <div className="font-mono-tabular text-2xl font-bold text-amber-300">
              {careerStrikeRate}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-5">
          <div className="rounded-2xl bg-purple-500/10 border border-purple-400/25 p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-purple-200/80">
                Total Sixes
              </div>
              <div className="font-mono-tabular text-2xl font-bold text-purple-200 mt-0.5">
                {stats.totalSixes}
              </div>
            </div>
            <Sparkles className="w-6 h-6 text-purple-300/75" />
          </div>

          <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-amber-200/80">
                Daily Streak
              </div>
              <div className="font-mono-tabular text-xl font-bold text-amber-200 mt-0.5">
                {stats.currentDailyStreak}{' '}
                <span className="text-xs font-normal text-amber-300/80">
                  (Best {stats.bestDailyStreak})
                </span>
              </div>
            </div>
            <Flame className="w-6 h-6 text-amber-400/85" />
          </div>
        </div>

        <div className="rounded-2xl bg-white/[0.03] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Daily Overs Completed:{' '}
              <strong className="font-mono-tabular text-white">{stats.dailyOversPlayed}</strong>
            </span>
          </div>
          <div>
            Best Daily:{' '}
            <strong className="font-mono-tabular text-emerald-300">
              {stats.dailyBestScore} / 36
            </strong>
          </div>
        </div>
        </div>

        <div className="px-4 py-3 sm:px-6 sm:py-4 border-t border-white/10 bg-slate-950/60 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[10px] font-mono-tabular text-slate-500 truncate">
            ID: {stats.deviceId.slice(0, 8)}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl font-display font-bold text-sm bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 hover:brightness-110 transition cursor-pointer"
          >
            Back to Crease
          </button>
        </div>
      </motion.div>
    </div>
  );
};
