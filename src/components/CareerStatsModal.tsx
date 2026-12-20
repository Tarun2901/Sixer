import React, { useState } from 'react';
import { Award, BarChart3, Flame, History, Layers, Sparkles, Target, Trophy, Zap } from 'lucide-react';
import { getCardCountsByTier } from '../engine/rewardCards';
import { ModalShell } from './ui/ModalShell';
import type { MatchHistoryEntry, PlayerStats, RewardCardRecord, SixRunVaultEntry } from '../types';

interface CareerStatsModalProps {
  stats: PlayerStats;
  vaultEntries: SixRunVaultEntry[];
  matchHistory: MatchHistoryEntry[];
  cardAlbum?: RewardCardRecord[];
  onOpenAlbum?: () => void;
  onClose: () => void;
}

type CareerTab = 'overview' | 'vault' | 'history';

function formatLocalDateKeySafe(isoOrDate?: string): string {
  if (!isoOrDate) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return isoOrDate.slice(0, 10);
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const CareerStatsModal: React.FC<CareerStatsModalProps> = ({
  stats,
  vaultEntries,
  matchHistory,
  cardAlbum = [],
  onOpenAlbum,
  onClose,
}) => {
  const [tab, setTab] = useState<CareerTab>('overview');
  const cardCounts = getCardCountsByTier(cardAlbum);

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
      maxWidthClass="max-w-xl"
      title="Career Scorecard"
      subtitle="Saved locally in your browser scorebook"
      icon={<BarChart3 className="w-4 h-4 text-[#22C55E]" />}
      closeLabel="Close career stats"
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] font-mono-tabular text-[#8292A6] truncate">
            ID: {stats.deviceId.slice(0, 8)}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-sm bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] transition cursor-pointer active:scale-[0.985]"
          >
            Back to Crease
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl broadcast-inset">
          {(
            [
              { id: 'overview', label: 'Overview', icon: BarChart3 },
              { id: 'vault', label: `6s Vault (${vaultEntries.length})`, icon: Sparkles },
              { id: 'history', label: `History (${matchHistory.length})`, icon: History },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`py-2 px-2 rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  active
                    ? 'bg-[#161D27] text-[#F3F1EC] border border-white/15'
                    : 'text-[#8292A6] hover:text-[#9CA8B8] border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {tab === 'overview' && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl broadcast-inset p-3.5 text-center">
                <div className="flex items-center justify-center gap-1 text-[10px] font-mono-tabular uppercase tracking-wider text-[#8292A6] mb-1">
                  <Target className="w-3 h-3 text-[#22C55E]" />
                  <span>Overs Played</span>
                </div>
                <div className="font-mono-tabular text-2xl font-bold text-[#F3F1EC]">
                  {stats.totalOversPlayed}
                </div>
              </div>

              <div className="rounded-xl broadcast-inset p-3.5 text-center">
                <div className="flex items-center justify-center gap-1 text-[10px] font-mono-tabular uppercase tracking-wider text-[#8292A6] mb-1">
                  <Award className="w-3 h-3 text-[#9CA8B8]" />
                  <span>Batting Avg</span>
                </div>
                <div className="font-mono-tabular text-2xl font-bold text-[#F3F1EC]">
                  {battingAverage}
                </div>
              </div>

              <div className="rounded-xl broadcast-inset p-3.5 text-center col-span-2 sm:col-span-1">
                <div className="flex items-center justify-center gap-1 text-[10px] font-mono-tabular uppercase tracking-wider text-[#8292A6] mb-1">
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
                  <div className="text-[10px] text-[#8292A6]">Across completed overs</div>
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
                  <strong className="font-mono-tabular text-[#F3F1EC]">
                    {stats.dailyOversPlayed}
                  </strong>
                </span>
              </div>
              <div>
                Best Daily:{' '}
                <strong className="font-mono-tabular text-[#4ADE80]">
                  {stats.dailyBestScore} / 36
                </strong>
              </div>
            </div>

            <div className="rounded-xl broadcast-inset p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular uppercase tracking-wider text-[#9CA8B8]">
                  <Layers className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>Reward Card Album ({cardAlbum.length})</span>
                </div>
                {onOpenAlbum && (
                  <button
                    type="button"
                    onClick={onOpenAlbum}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#161D27] hover:bg-[#1D2633] border border-white/12 text-[#F3F1EC] cursor-pointer"
                  >
                    Open Album
                  </button>
                )}
              </div>
              <div className="grid grid-cols-4 gap-2 text-center font-mono-tabular">
                <div className="rounded-lg bg-[#090C10]/70 border border-[#A78BFA]/30 py-1.5">
                  <div className="text-[10px] text-[#DDD6FE]">ICON</div>
                  <div className="text-sm font-bold text-[#F3F1EC]">{cardCounts.icon}</div>
                </div>
                <div className="rounded-lg bg-[#090C10]/70 border border-[#F59E0B]/30 py-1.5">
                  <div className="text-[10px] text-[#FDE68A]">GOLD</div>
                  <div className="text-sm font-bold text-[#F3F1EC]">{cardCounts.gold}</div>
                </div>
                <div className="rounded-lg bg-[#090C10]/70 border border-[#CBD5E1]/25 py-1.5">
                  <div className="text-[10px] text-[#E2E8F0]">SILVER</div>
                  <div className="text-sm font-bold text-[#F3F1EC]">{cardCounts.silver}</div>
                </div>
                <div className="rounded-lg bg-[#090C10]/70 border border-[#D97706]/30 py-1.5">
                  <div className="text-[10px] text-[#FDBA74]">BRONZE</div>
                  <div className="text-sm font-bold text-[#F3F1EC]">{cardCounts.bronze}</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'vault' && (
          <div className="space-y-2 max-h-[46vh] overflow-y-auto pr-0.5">
            {vaultEntries.length === 0 ? (
              <div className="rounded-xl broadcast-inset p-6 text-center text-xs text-[#9CA8B8]">
                Hit an <strong className="text-[#DDD6FE]">Out of the Park (+6)</strong> answer in any
                mode to unlock deep cricket lore here.
              </div>
            ) : (
              <>
                <div className="text-[11px] text-[#8292A6] px-0.5">
                  {vaultEntries.length} unique deep-cut discovery
                  {vaultEntries.length === 1 ? '' : 's'} unlocked (repeat hits count toward Career Total Sixes).
                </div>
                {vaultEntries.map((item) => {
                  const itemDate = item.localDateKey ?? formatLocalDateKeySafe(item.unlockedAt);
                  return (
                    <div
                      key={item.key}
                      className="rounded-xl bg-[#8B5CF6]/10 border border-[#8B5CF6]/30 px-3.5 py-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#DDD6FE]">
                          {item.canonicalName}
                        </span>
                        <span className="text-[10px] font-mono-tabular text-[#9CA8B8]">
                          {itemDate}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#9CA8B8]">{item.prompt}</div>
                      <div className="text-xs text-[#F3F1EC]/90 leading-snug">{item.fact}</div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        )}

        {tab === 'history' && (
          <div className="space-y-2 max-h-[46vh] overflow-y-auto pr-0.5">
            {matchHistory.length === 0 ? (
              <div className="rounded-xl broadcast-inset p-6 text-center text-xs text-[#9CA8B8]">
                Complete your first 6-ball over to build your recent match scorebook.
              </div>
            ) : (
              matchHistory.map((m) => {
                const matchDate = m.localDateKey ?? formatLocalDateKeySafe(m.playedAt);
                const isAbandoned = Boolean(m.abandoned);
                return (
                  <div
                    key={m.id}
                    className="rounded-xl broadcast-inset border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#F3F1EC] truncate">{m.label}</div>
                      <div className="flex items-center gap-1 mt-1">
                        {m.balls.map((r, idx) => {
                          const unbowled =
                            isAbandoned && typeof m.ballsPlayed === 'number' && idx >= m.ballsPlayed;
                          return (
                            <span
                              key={idx}
                              title={unbowled ? 'Not played (abandoned)' : undefined}
                              className={`w-5 h-5 rounded text-[10px] font-mono-tabular font-bold flex items-center justify-center border ${
                                unbowled
                                  ? 'bg-[#10151C] border-white/10 text-[#647285]'
                                  : r === 6
                                    ? 'bg-[#8B5CF6]/20 border-[#8B5CF6]/55 text-[#DDD6FE]'
                                    : r === 4
                                      ? 'bg-[#F59E0B]/18 border-[#F59E0B]/55 text-[#FCD34D]'
                                      : r === 0
                                        ? 'bg-[#E11D48]/15 border-[#E11D48]/50 text-[#FDA4AF]'
                                        : 'bg-[#22C55E]/15 border-[#22C55E]/45 text-[#86EFAC]'
                              }`}
                            >
                              {unbowled ? '—' : r === 0 ? 'W' : r}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-0.5">
                      {isAbandoned ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-semibold bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[#FCD34D]">
                          Abandoned
                        </span>
                      ) : (
                        <div className="font-mono-tabular text-sm font-bold text-[#F3F1EC]">
                          {m.totalRuns}
                          <span className="text-xs font-normal text-[#8292A6]">/36</span>
                        </div>
                      )}
                      <div className="text-[10px] font-mono-tabular text-[#8292A6]">
                        {matchDate}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
};
