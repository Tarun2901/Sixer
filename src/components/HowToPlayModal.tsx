import React from 'react';
import { BookOpen } from 'lucide-react';
import { ModalShell } from './ui/ModalShell';

interface HowToPlayModalProps {
  onClose: () => void;
}

const TIERS = [
  {
    runs: '6',
    label: 'Out of the Park',
    desc: 'Ultra-obscure deep trivia reserved for the rarest answers',
    style: 'bg-[#8B5CF6]/20 border-[#8B5CF6]/60 text-[#DDD6FE]',
  },
  {
    runs: '4',
    label: 'Vintage Cut',
    desc: 'Niche, era-specific, or lesser-cited cricket lore',
    style: 'bg-[#F59E0B]/18 border-[#F59E0B]/55 text-[#FCD34D]',
  },
  {
    runs: '3',
    label: 'All-Run Three',
    desc: 'Sharp cricket-fan knowledge and uncommon picks',
    style: 'bg-[#38BDF8]/15 border-[#38BDF8]/50 text-[#7DD3FC]',
  },
  {
    runs: '2',
    label: 'Quick Double',
    desc: 'Well-known, mainstream cricket pick',
    style: 'bg-[#22C55E]/22 border-[#22C55E]/60 text-[#4ADE80]',
  },
  {
    runs: '1',
    label: 'Tap & Run',
    desc: 'Obvious immediate household superstar or venue',
    style: 'bg-[#22C55E]/12 border-[#22C55E]/40 text-[#86EFAC]',
  },
  {
    runs: 'W',
    label: 'Clean Bowled',
    desc: '0 runs on Leave Ball (Wicket), shot-clock timeout, or abandoned delivery',
    style: 'bg-[#E11D48]/15 border-[#E11D48]/55 text-[#FDA4AF]',
  },
];

export const HowToPlayModal: React.FC<HowToPlayModalProps> = ({ onClose }) => {
  return (
    <ModalShell
      title="How to Play SIXER"
      subtitle="6-ball reverse trivia: rarer valid picks score bigger"
      icon={<BookOpen className="w-4 h-4 text-[#22C55E]" />}
      closeLabel="Close rules"
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] py-2.5 rounded-xl font-display font-bold uppercase tracking-wider text-base bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] transition cursor-pointer active:scale-[0.985]"
        >
          Take Guard
        </button>
      }
    >
      <div className="space-y-4">
        <p className="text-xs sm:text-sm text-[#9CA8B8] leading-relaxed">
          Think outside the obvious. Each match is a{' '}
          <strong className="text-[#F3F1EC]">6-ball over</strong> (25s Daily Over, or pick
          Powerplay 30s, ODI 25s, or Test Match 15s in Endless Nets). Obvious answers score 1 run;
          deeper cricket lore clears the rope for six!
        </p>

        <div className="space-y-2">
          {TIERS.map((tier) => (
            <div
              key={tier.label}
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 px-3 py-2.5 rounded-xl broadcast-inset"
            >
              <div className="flex items-center gap-2.5 shrink-0">
                <span
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center font-mono-tabular text-xs font-bold shrink-0 ${tier.style}`}
                >
                  {tier.runs}
                </span>
                <span className="text-xs font-semibold text-[#F3F1EC]">{tier.label}</span>
              </div>
              <span className="text-[11px] sm:text-xs text-[#9CA8B8] sm:text-right leading-snug">
                {tier.desc}
              </span>
            </div>
          ))}
        </div>

        <div className="rounded-xl broadcast-inset border border-white/10 p-3.5 text-xs text-[#9CA8B8] leading-relaxed space-y-2">
          <div>
            <strong className="text-[#F3F1EC]">Forgiving Scorekeeper:</strong> Fan nicknames (
            <code className="text-[#4ADE80]">Thala</code>,{' '}
            <code className="text-[#4ADE80]">Chepauk</code>,{' '}
            <code className="text-[#4ADE80]">Koach</code>,{' '}
            <code className="text-[#4ADE80]">MCG</code>), unambiguous surnames, and minor typos
            automatically resolve. Invalid guesses keep the ball alive while time remains.
          </div>
          <div>
            <strong className="text-[#DDD6FE]">1 DRS Review per Over:</strong> Spend your single
            tactical review on either a <strong className="text-[#F3F1EC]">Third Umpire Hint</strong>{' '}
            (era/country clue) or a <strong className="text-[#FCD34D]">Free Hit (+10s)</strong>{' '}
            clock boost. Either DRS option carries the same cost: that ball is capped at{' '}
            <strong className="text-[#F3F1EC]">4 runs</strong> (confirmed before committing).
          </div>
          <div>
            <strong className="text-[#F3F1EC]">Leave Ball &amp; Report:</strong> Clicking{' '}
            <strong className="text-[#F3F1EC]">Leave</strong> scores{' '}
            <strong className="text-[#FDA4AF]">0 runs (Wicket / Clean Bowled &bull; W)</strong>.
            Closed records include every verified member through Dec 2026, while broad historical
            packs feature curated notable sets &mdash; if a valid answer isn&apos;t listed yet, use{' '}
            <strong className="text-[#F3F1EC]">Think this counts? Report</strong>.
          </div>
          <div>
            <strong className="text-[#F3F1EC]">Clock &amp; Pause Policy:</strong> Controls lock once
            an over starts, and a new over&apos;s clock never starts until any open scorecard closes and
            the ball screen renders. Each ball opens in an off-clock{' '}
            <strong className="text-[#F3F1EC]">READY</strong> intro (prompt visible and input
            focused); the countdown begins after <strong className="text-[#F3F1EC]">0.9s</strong> or
            on your first keystroke, whichever comes first. All open dialogs, DRS menus, and
            missing-answer reports (<strong className="text-[#F3F1EC]">+2.5s</strong> grace window)
            share one single <strong className="text-[#F3F1EC]">8s</strong> total pause budget per
            ball (then the clock resumes with a live{' '}
            <strong className="text-[#FCD34D]">Pause Cap</strong> notice). Switching tabs keeps the
            clock running.
          </div>
          <div>
            <strong className="text-[#F3F1EC]">Daily Reset, Streak &amp; Party Rooms:</strong>{' '}
            Daily Over resets at <strong className="text-[#F3F1EC]">midnight local time</strong>{' '}
            (streaks require consecutive local calendar days). Archive and Abandoned overs are marked
            Practice/Abandoned and excluded from Career averages. Party Rooms support{' '}
            <strong className="text-[#F3F1EC]">2&ndash;6 players</strong> over shared prompts and
            deterministic Rematch Seeds.
          </div>
        </div>
      </div>
    </ModalShell>
  );
};
