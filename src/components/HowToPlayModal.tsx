import React from 'react';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';

interface HowToPlayModalProps {
  onClose: () => void;
}

const TIERS = [
  { runs: '6', label: 'Out of the Park', desc: 'Ultra-obscure deep trivia reserved for the rarest answers', style: 'bg-purple-500/25 border-purple-400/60 text-purple-200' },
  { runs: '4', label: 'Vintage Cut', desc: 'Niche, era-specific, or lesser-cited cricket lore', style: 'bg-amber-500/25 border-amber-400/60 text-amber-200' },
  { runs: '3', label: 'All-Run Three', desc: 'Sharp cricket-fan knowledge and uncommon picks', style: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200' },
  { runs: '2', label: 'Quick Double', desc: 'Well-known, mainstream cricket pick', style: 'bg-lime-500/20 border-lime-400/50 text-lime-200' },
  { runs: '1', label: 'Tap & Run', desc: 'Obvious immediate household superstar or venue', style: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200' },
  { runs: 'W', label: 'Clean Bowled', desc: '0 runs on shot-clock timeout or left delivery', style: 'bg-rose-500/20 border-rose-400/50 text-rose-200' },
];

export const HowToPlayModal: React.FC<HowToPlayModalProps> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        className="glass-panel w-full max-w-lg rounded-3xl border border-white/15 p-5 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-xl font-bold text-white">How to Play SIXER</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
            aria-label="Close rules"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed mb-4">
          Think outside the obvious. Each match is a <strong className="text-white">6-ball over</strong>{' '}
          (25s Daily Over, or pick Powerplay 30s, ODI 25s, or Test Match 15s in Endless Nets). Obvious answers score 1 run; rarer cricket lore clears the rope for six!
        </p>

        <div className="space-y-2 mb-5">
          {TIERS.map((tier) => (
            <div
              key={tier.label}
              className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10"
            >
              <div className="flex items-center gap-2.5 shrink-0">
                <span
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center font-mono-tabular text-xs font-bold ${tier.style}`}
                >
                  {tier.runs}
                </span>
                <span className="text-xs font-semibold text-white">{tier.label}</span>
              </div>
              <span className="text-xs text-slate-400 text-right">{tier.desc}</span>
            </div>
          ))}
        </div>

        <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/25 p-3 text-xs text-cyan-100 leading-relaxed mb-5 space-y-1.5">
          <div>
            <strong className="text-cyan-300">Forgiving Scorekeeper:</strong> Fan nicknames (
            <code>Thala</code>, <code>Chepauk</code>, <code>Koach</code>, <code>MCG</code>), unambiguous surnames, and minor typos automatically resolve via our WebAssembly BK-Tree engine. Invalid guesses keep the ball alive while time remains.
          </div>
          <div>
            <strong className="text-purple-200">1 DRS Review per Over:</strong> Spend your tactical review on either a{' '}
            <strong className="text-white">Third Umpire Hint</strong> (era/country clue for a 4 or 6) or a{' '}
            <strong className="text-cyan-200">Free Hit (+10s)</strong> clock boost.
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl font-display font-bold text-sm bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 hover:brightness-110 transition cursor-pointer"
        >
          Take Guard
        </button>
      </motion.div>
    </div>
  );
};
