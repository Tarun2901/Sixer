import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Globe, Sparkles, Wand2 } from 'lucide-react';
import type { BallResult, BallRuns, MissedSixer, RarityStats } from '../types';

interface PostBallRevealProps {
  result: BallResult;
  isLastBall: boolean;
  sampleGem: MissedSixer | null;
  rarity: RarityStats | null;
  onNext: () => void;
}

function getTierBadgeStyle(runs: BallRuns): string {
  switch (runs) {
    case 0:
      return 'bg-rose-500/20 border-rose-400/50 text-rose-200';
    case 1:
      return 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200';
    case 2:
      return 'bg-lime-500/20 border-lime-400/50 text-lime-200';
    case 3:
      return 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200';
    case 4:
      return 'bg-amber-500/25 border-amber-400/60 text-amber-200';
    case 6:
      return 'bg-purple-500/25 border-purple-400/70 text-purple-200 shadow-[0_0_18px_rgba(168,85,247,0.35)]';
  }
}

export const PostBallReveal: React.FC<PostBallRevealProps> = ({
  result,
  isLastBall,
  sampleGem,
  rarity,
  onNext,
}) => {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onNext]);

  return (
    <motion.div
      initial={{ y: 48, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 36, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 360, damping: 28 }}
      className="w-full max-w-3xl mx-auto px-3 sm:px-6 pb-3 sm:pb-4 z-30 shrink-0"
    >
      <div className="glass-panel rounded-2xl p-4 sm:p-5 border border-white/15 shadow-[0_-8px_45px_rgba(0,0,0,0.75)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="space-y-1.5 flex-1">
            {result.autoCorrectedFrom && result.canonicalName && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 mb-1">
                <Wand2 className="w-3 h-3 text-cyan-300" />
                <span>
                  Auto-corrected: &ldquo;{result.autoCorrectedFrom}&rdquo; &rarr; {result.canonicalName}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border font-mono-tabular text-sm font-bold ${getTierBadgeStyle(
                  result.runs
                )}`}
              >
                <span>{result.runs === 0 ? '0 RUNS • W' : `+${result.runs} ${result.runs === 1 ? 'RUN' : 'RUNS'}`}</span>
                <span className="opacity-50">&bull;</span>
                <span className="font-sans text-xs tracking-wide">{result.tierLabel}</span>
              </span>

              <h3 className="font-display text-lg sm:text-xl font-bold text-white">
                {result.canonicalName ||
                  (result.reason === 'timeout'
                    ? 'Time Expired: Clean Bowled!'
                    : 'Left Alone: Clean Bowled!')}
              </h3>

              {rarity && result.runs > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white/[0.06] border border-white/15 text-cyan-200">
                  <Globe className="w-3 h-3 text-cyan-300" />
                  <span>Picked by {rarity.percentage}% of players</span>
                </span>
              )}
            </div>

            {result.fact ? (
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {result.fact}
              </p>
            ) : sampleGem ? (
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed flex items-start gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-purple-300 shrink-0 mt-0.5" />
                <span>
                  <span className="text-purple-200 font-semibold">
                    Out of the Park Gem: {sampleGem.canonicalName}
                  </span>
                  : {sampleGem.fact}
                </span>
              </p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onNext}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-display font-bold text-sm bg-gradient-to-r from-emerald-400 via-cyan-400 to-teal-400 text-slate-950 hover:brightness-110 shadow-[0_0_24px_rgba(6,182,212,0.35)] transition shrink-0 cursor-pointer"
          >
            <span>{isLastBall ? 'View Scorecard' : 'Next Ball'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </motion.div>
  );
};
