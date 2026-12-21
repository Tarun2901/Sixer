import React, { useMemo, useState } from 'react';
import { ArrowLeft, Check, Layers, Share2 } from 'lucide-react';
import { shareOrDownloadRewardCard } from '../engine/cardShareImage';
import { getCardCountsByTier, recordCardTelemetryEvent } from '../engine/rewardCards';
import type { RewardCardRecord, RewardCardTier } from '../types';
import { RewardCardGraphic } from './RewardCardGraphic';
import { ModalShell } from './ui/ModalShell';

interface CardAlbumModalProps {
  cards: RewardCardRecord[];
  onClose: () => void;
}

type TierFilter = 'all' | RewardCardTier;
type ModeFilter = 'all' | 'DAILY_OVER' | 'ENDLESS_NETS' | 'PARTY';

export const CardAlbumModal: React.FC<CardAlbumModalProps> = ({ cards, onClose }) => {
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [selectedCard, setSelectedCard] = useState<RewardCardRecord | null>(null);
  const [shareStatus, setShareStatus] = useState<'idle' | 'shared' | 'downloaded'>('idle');

  const tierCounts = useMemo(() => getCardCountsByTier(cards), [cards]);

  const filtered = useMemo(() => {
    return cards.filter((c) => {
      if (tierFilter !== 'all' && c.tier !== tierFilter) return false;
      if (modeFilter !== 'all' && c.mode !== modeFilter) return false;
      return true;
    });
  }, [cards, tierFilter, modeFilter]);

  const handleShareSelected = async (card: RewardCardRecord) => {
    const res = await shareOrDownloadRewardCard(card);
    if (res === 'shared' || res === 'downloaded') {
      recordCardTelemetryEvent('card_shared');
      setShareStatus(res);
      window.setTimeout(() => setShareStatus('idle'), 2400);
    }
  };

  return (
    <ModalShell
      title="Player Card Album"
      subtitle={`${cards.length} collectible card${cards.length === 1 ? '' : 's'} earned`}
      icon={<Layers className="w-4 h-4 text-[#F59E0B]" />}
      maxWidthClass="max-w-2xl"
      closeLabel="Close card album"
      onClose={onClose}
    >
      {selectedCard ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedCard(null);
                setShareStatus('idle');
              }}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[#161D27] border border-white/12 text-[#F3F1EC] hover:bg-[#1D2633] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Album</span>
            </button>

            <button
              type="button"
              onClick={() => handleShareSelected(selectedCard)}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-xs bg-[#7C3AED] hover:bg-[#6D28D9] text-white cursor-pointer"
            >
              {shareStatus !== 'idle' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
              <span>
                {shareStatus === 'shared'
                  ? 'Shared Card!'
                  : shareStatus === 'downloaded'
                    ? 'Saved PNG!'
                    : 'Share Card PNG'}
              </span>
            </button>
          </div>

          <div className="max-w-[300px] mx-auto">
            <RewardCardGraphic card={selectedCard} />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Tier filter pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `All (${cards.length})`],
                ['icon', `Icon (${tierCounts.icon})`],
                ['gold', `Gold (${tierCounts.gold})`],
                ['silver', `Silver (${tierCounts.silver})`],
                ['bronze', `Bronze (${tierCounts.bronze})`],
              ] as Array<[TierFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTierFilter(key)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                  tierFilter === key
                    ? 'bg-[#161D27] border-[#F59E0B]/60 text-[#FDE68A]'
                    : 'broadcast-inset text-[#9CA8B8] hover:text-[#F3F1EC]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Mode filter pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'All Modes'],
                ['DAILY_OVER', 'Daily'],
                ['ENDLESS_NETS', 'Endless'],
                ['PARTY', 'Party'],
              ] as Array<[ModeFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setModeFilter(key)}
                className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-mono-tabular border transition cursor-pointer ${
                  modeFilter === key
                    ? 'bg-[#161D27] border-[#22C55E]/50 text-[#4ADE80]'
                    : 'bg-transparent border-white/10 text-[#8292A6] hover:text-[#F3F1EC]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl broadcast-inset p-6 text-center space-y-1.5">
              <div className="text-sm font-semibold text-[#F3F1EC]">
                {cards.length === 0 ? 'No Cards Collected Yet' : 'No Cards Match Filter'}
              </div>
              <p className="text-xs text-[#9CA8B8] max-w-sm mx-auto leading-relaxed">
                Hit 2+ boundaries (4s/6s) in Daily Over, Party Match, or Powerplay, ODI, and Test
                Endless Nets to mint Bronze, Silver, Gold, or Icon collectible cards (#0001, #0002...).
                Archive practice and resumed overs do not mint cards.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-[11px] text-[#8292A6] font-mono-tabular">
                Every qualifying live over mints a new serial (#0001, #0002...) in Daily (1/day),
                Party, or Powerplay/ODI/Test Endless Nets.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 max-h-[54vh] overflow-y-auto pr-0.5">
                {filtered.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setSelectedCard(card)}
                    className="text-left rounded-2xl focus-visible:outline-none cursor-pointer transition hover:scale-[1.02] active:scale-[0.99]"
                  >
                    <RewardCardGraphic card={card} enableTilt={false} compact />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
};
