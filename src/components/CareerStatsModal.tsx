import React from 'react';
import { Award, BarChart3, Flame, Target, Trophy, Zap } from 'lucide-react';
import { ModalShell } from './ui/ModalShell';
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
    <ModalShell
      title="Career Scorecard"
      subtitle="Saved locally in your browser scorebook"
      icon={<BarChart3 className="w-4 h-4 text-[#22C55E]" />}
      closeLabel="Close career stats"
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] font-mono-tabular text-[#647285] truncate">
            ID: {stats.deviceId.slice(0, 8)}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-5 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-sm bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] transition cursor-pointer active:scale-[0.985]"
          >
            Back to Crease
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <div className="rounded-xl broadcast-inset p-3.5 text-center">
            <div className="flex items-center justify-center gap-1 text-[10px] font-mono-tabular uppercase tracking-wider text-[#647285] mb-1">
              <Target className="w-3 h-3 text-[#22C55E]" />
              <span>Overs Played</span>
            </div>
            <div className="font-mono-tabular text-2xl font-bold text-[#F3F1EC]">
              {stats.totalOversPlayed}
            </div>
          </div>

          <div className="rounded-xl broadcast-inset p-3.5 text-center">
            <div className="flex items-center justify-center gap-1 text-[10px] font-mono-tabular uppercase tracking-wider text-[#647285] mb-1">
              <Award className="w-3 h-3 text-[#9CA8B8]" />
              <span>Batting Avg</span>
            </div>
            <div className="font-mono-tabular text-2xl font-bold text-[#F3F1EC]">
              {battingAverage}
            </div>
          </div>

          <div className="rounded-xl broadcast-inset p-3.5 text-center col-span-2 sm:col-span-1">
            <div className="flex items-center justify-center gap-1 text-[10px] font-mono-tabular uppercase tracking-wider text-[#647285] mb-1">
              <Zap className="w-3 h-3 text-[#F59E0B]" />
              <span>Career SR</span>
            </div>
            <div className="font-mono-tabular text-2xl font-bold text-[#FCD34D]">
              {careerStrikeRate}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl broadcast-inset border border-[#8B5CF6]/30 p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#C4B5FD]">
                Total Sixes
              </div>
              <div className="font-mono-tabular text-2xl font-bold text-[#DDD6FE] mt-0.5">
                {stats.totalSixes}
              </div>
            </div>
            <Trophy className="w-5 h-5 text-[#A78BFA]" />
          </div>

          <div className="rounded-xl broadcast-inset border border-[#F59E0B]/30 p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#FCD34D]">
                Daily Streak
              </div>
              <div className="font-mono-tabular text-xl font-bold text-[#F3F1EC] mt-0.5">
                {stats.currentDailyStreak}{' '}
                <span className="text-xs font-normal text-[#9CA8B8]">
                  (Best {stats.bestDailyStreak})
                </span>
              </div>
            </div>
            <Flame className="w-5 h-5 text-[#F59E0B]" />
          </div>
        </div>

        <div className="rounded-xl broadcast-inset px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9CA8B8]">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#22C55E] shrink-0" />
            <span>
              Daily Overs Completed:{' '}
              <strong className="font-mono-tabular text-[#F3F1EC]">{stats.dailyOversPlayed}</strong>
            </span>
          </div>
          <div>
            Best Daily:{' '}
            <strong className="font-mono-tabular text-[#4ADE80]">
              {stats.dailyBestScore} / 36
            </strong>
          </div>
        </div>
      </div>
    </ModalShell>
  );
};
