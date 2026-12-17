import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Globe, ShieldCheck, Trophy, Wand2 } from 'lucide-react';
import { isRarityDisplayHonest } from '../engine/supabaseClient';
import type { BallResult, BallRuns, MissedSixer, RarityStats } from '../types';

interface PostBallRevealProps {
  result: BallResult;
  isLastBall: boolean;
  sampleGem: MissedSixer | null;
  rarity: RarityStats | null;
  disableKeyShortcut?: boolean;
  onNext: () => void;
}

function getTierBadgeStyle(runs: BallRuns): string {
  switch (runs) {
    case 0:
      return 'bg-[#E11D48]/15 border-[#E11D48]/55 text-[#FDA4AF]';
    case 1:
      return 'bg-[#22C55E]/15 border-[#22C55E]/45 text-[#86EFAC]';
    case 2:
      return 'bg-[#22C55E]/22 border-[#22C55E]/65 text-[#4ADE80]';
    case 3:
      return 'bg-[#38BDF8]/15 border-[#38BDF8]/50 text-[#7DD3FC]';
    case 4:
      return 'bg-[#F59E0B]/18 border-[#F59E0B]/60 text-[#FCD34D]';
    case 6:
      return 'bg-[#8B5CF6]/22 border-[#8B5CF6]/70 text-[#DDD6FE]';
  }
}

export const PostBallReveal: React.FC<PostBallRevealProps> = ({
  result,
  isLastBall,
  sampleGem,
  rarity,
  disableKeyShortcut = false,
  onNext,
}) => {
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (disableKeyShortcut) return;
    const focusId = window.setTimeout(() => {
      nextBtnRef.current?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(focusId);
  }, [disableKeyShortcut]);

  useEffect(() => {
    if (disableKeyShortcut) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onNext, disableKeyShortcut]);

  const showHonestRarity = Boolean(rarity && isRarityDisplayHonest(result.runs, rarity));

  return (
    <motion.div
      initial={{ y: 24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 16, opacity: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="w-full max-w-3xl mx-auto px-3 sm:px-6 pb-3 sm:pb-4 z-30 shrink-0"
    >
      <div className="broadcast-surface rounded-2xl p-3.5 sm:p-5 border border-white/12 shadow-[0_-12px_40px_rgba(0,0,0,0.6)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="space-y-2 flex-1 min-w-0" aria-live="polite">
            {result.autoCorrectedFrom && result.canonicalName && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-medium broadcast-inset text-[#9CA8B8]">
                <Wand2 className="w-3 h-3 text-[#F59E0B]" />
                <span>
                  Matched: &ldquo;{result.autoCorrectedFrom}&rdquo; &rarr; {result.canonicalName}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono-tabular text-xs font-bold ${getTierBadgeStyle(
                  result.runs
                )}`}
              >
                <span>
                  {result.runs === 0
                    ? '0 RUNS • W'
                    : `+${result.runs} ${result.runs === 1 ? 'RUN' : 'RUNS'}`}
                </span>
                <span className="opacity-45">&bull;</span>
                <span className="font-sans tracking-normal">{result.tierLabel}</span>
              </span>

              <h3 className="font-display text-2xl font-bold tracking-wide text-[#F3F1EC] leading-none">
                {result.canonicalName ||
                  (result.reason === 'timeout'
                    ? 'Time Expired: Clean Bowled!'
                    : result.reason === 'abandoned'
                      ? 'Innings Abandoned'
                      : 'Left Delivery (Clean Bowled • W)')}
              </h3>

              {result.usedDrs && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono-tabular bg-[#8B5CF6]/15 border border-[#8B5CF6]/45 text-[#DDD6FE]">
                  <ShieldCheck className="w-3 h-3" />
                  <span>DRS &bull; Max 4</span>
                </span>
              )}

              {showHonestRarity && rarity && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-mono-tabular broadcast-inset text-[#9CA8B8]">
                  <Globe className="w-3 h-3 text-[#22C55E]" />
                  <span>
                    Picked by {rarity.percentage}% ({rarity.totalPicks} picks)
                  </span>
                </span>
              )}
            </div>

            {result.fact ? (
              <p className="text-xs sm:text-sm text-[#9CA8B8] leading-relaxed">{result.fact}</p>
            ) : sampleGem ? (
              <p className="text-xs sm:text-sm text-[#9CA8B8] leading-relaxed flex items-start gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-[#A78BFA] shrink-0 mt-0.5" />
                <span>
                  <span className="text-[#DDD6FE] font-semibold">
                    Out of the Park Pick: {sampleGem.canonicalName}
                  </span>
                  : {sampleGem.fact}
                </span>
              </p>
            ) : null}
          </div>

          <button
            ref={nextBtnRef}
            type="button"
            onClick={onNext}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-display font-bold uppercase tracking-wider text-base bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] transition shrink-0 cursor-pointer active:scale-[0.985]"
          >
            <span>{isLastBall ? 'View Scorecard' : 'Next Ball'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </motion.div>
  );
};
