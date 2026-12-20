import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Clock, History, Play, Sparkles } from 'lucide-react';
import { getDailyArchiveList } from '../engine/wasmBridge';
import { ModalShell } from './ui/ModalShell';
import type { DailyArchiveEntry } from '../types';

interface DailyArchiveModalProps {
  curatedDailyDates: string[];
  todayDateKey: string;
  todayOverNumber: number;
  activeDateKey: string | null;
  onSelectArchiveDate: (dateKey: string) => void;
  onSelectTodayDaily: () => void;
  onClose: () => void;
}

type ArchiveFilter = 'all' | 'unplayed' | 'completed';

export const DailyArchiveModal: React.FC<DailyArchiveModalProps> = ({
  curatedDailyDates,
  todayDateKey,
  todayOverNumber,
  activeDateKey,
  onSelectArchiveDate,
  onSelectTodayDaily,
  onClose,
}) => {
  const [filter, setFilter] = useState<ArchiveFilter>('all');

  const entries = useMemo(
    () => getDailyArchiveList(curatedDailyDates, todayDateKey),
    [curatedDailyDates, todayDateKey]
  );

  const completedCount = useMemo(
    () => entries.filter((e) => e.status === 'completed').length,
    [entries]
  );

  const filtered = useMemo(() => {
    if (filter === 'unplayed') {
      return entries.filter((e) => e.status !== 'completed' && e.status !== 'abandoned');
    }
    if (filter === 'completed') return entries.filter((e) => e.status === 'completed');
    return entries;
  }, [entries, filter]);

  const unplayedCount = useMemo(
    () => entries.filter((e) => e.status !== 'completed' && e.status !== 'abandoned').length,
    [entries]
  );

  const statusBadge = (entry: DailyArchiveEntry) => {
    if (entry.status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-semibold bg-[#22C55E]/15 border border-[#22C55E]/40 text-[#86EFAC]">
          <CheckCircle2 className="w-3 h-3" />
          {entry.totalRuns}/36
        </span>
      );
    }
    if (entry.status === 'abandoned') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-semibold bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[#FCD34D]">
          Abandoned
        </span>
      );
    }
    if (entry.status === 'in_progress') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-semibold bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[#FCD34D]">
          <Clock className="w-3 h-3" />
          {entry.ballsPlayed}/6 ({entry.totalRuns})
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono-tabular text-[#9CA8B8] bg-[#161D27] border border-white/10">
        Unplayed
      </span>
    );
  };

  return (
    <ModalShell
      maxWidthClass="max-w-xl"
      title="Daily Over Archive"
      subtitle="Replay past 6-ball dailies in Practice mode (Streak-safe)"
      icon={<History className="w-4 h-4 text-[#22C55E]" />}
      closeLabel="Close daily archive"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <span className="text-[11px] font-mono-tabular text-[#9CA8B8]">
            {completedCount} / {entries.length} archived overs completed
          </span>
          <button
            type="button"
            onClick={onSelectTodayDaily}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-sm bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] transition cursor-pointer active:scale-[0.985]"
          >
            <Calendar className="w-4 h-4" />
            <span>Today&apos;s Daily #{todayOverNumber}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        <div className="rounded-xl bg-[#22C55E]/8 border border-[#22C55E]/25 px-3.5 py-2.5 text-xs text-[#9CA8B8] leading-relaxed">
          Past Daily Overs let you catch up on missed curated pitches without altering your{' '}
          <strong className="text-[#F3F1EC]">Daily Streak</strong> or live daily leaderboard score.
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl broadcast-inset overflow-x-auto">
          {(
            [
              { id: 'all', label: `All (${entries.length})` },
              {
                id: 'unplayed',
                label: `Unplayed (${unplayedCount})`,
              },
              { id: 'completed', label: `Done (${completedCount})` },
            ] as Array<{ id: ArchiveFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                filter === tab.id
                  ? 'bg-[#161D27] text-[#F3F1EC] border border-white/15'
                  : 'text-[#8292A6] hover:text-[#9CA8B8] border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl broadcast-inset p-6 text-center text-xs text-[#9CA8B8]">
            {entries.length === 0
              ? 'No archived days available yet — check back tomorrow!'
              : 'No archived daily overs match this filter.'}
          </div>
        ) : (
          <div className="space-y-2 max-h-[45vh] overflow-y-auto pr-0.5">
            {filtered.map((entry) => {
              const isActive = activeDateKey === entry.dateKey;
              return (
                <div
                  key={entry.dateKey}
                  className={`rounded-xl broadcast-inset px-3.5 py-2.5 flex items-center justify-between gap-3 border transition ${
                    isActive ? 'border-[#22C55E]/55 bg-[#22C55E]/8' : 'border-white/10'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-bold text-base tracking-wide text-[#F3F1EC]">
                        Daily #{entry.overNumber}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-[#8292A6]">
                        {entry.dateKey}
                      </span>
                      {entry.isCurated && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono-tabular uppercase tracking-wider bg-[#8B5CF6]/15 border border-[#8B5CF6]/35 text-[#C4B5FD]">
                          <Sparkles className="w-2.5 h-2.5" />
                          Curated
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {statusBadge(entry)}
                    <button
                      type="button"
                      onClick={() => onSelectArchiveDate(entry.dateKey)}
                      className="min-h-[44px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-display font-bold uppercase tracking-wider bg-[#161D27] hover:bg-[#22C55E] text-[#F3F1EC] hover:text-[#090C10] border border-white/15 transition cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>
                        {entry.status === 'completed' || entry.status === 'abandoned'
                          ? 'Review'
                          : entry.status === 'in_progress'
                            ? 'Resume'
                            : 'Play'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalShell>
  );
};
