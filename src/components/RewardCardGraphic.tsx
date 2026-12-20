import React, { useState } from 'react';
import { CARD_TIER_META } from '../engine/rewardCards';
import type { BallRuns, RewardCardRecord, RewardCardTier, SponsorConfig } from '../types';

function pipChipClasses(runs: BallRuns): string {
  switch (runs) {
    case 0:
      return 'bg-[#E11D48]/18 border-[#E11D48]/55 text-[#FDA4AF]';
    case 1:
      return 'bg-[#22C55E]/15 border-[#22C55E]/45 text-[#86EFAC]';
    case 2:
      return 'bg-[#22C55E]/22 border-[#22C55E]/60 text-[#4ADE80]';
    case 3:
      return 'bg-[#38BDF8]/15 border-[#38BDF8]/50 text-[#7DD3FC]';
    case 4:
      return 'bg-[#F59E0B]/20 border-[#F59E0B]/65 text-[#FCD34D]';
    case 6:
      return 'bg-[#7C3AED]/30 border-[#A78BFA]/75 text-[#EDE9FE]';
  }
}

/**
 * Original vector cricket silhouette artwork (no photos, no player likeness, no team/league marks).
 */
const CardSilhouetteArt: React.FC<{ tier: RewardCardTier }> = ({ tier }) => {
  const strokeColor =
    tier === 'icon'
      ? '#DDD6FE'
      : tier === 'gold'
        ? '#FDE68A'
        : tier === 'silver'
          ? '#E2E8F0'
          : '#FDBA74';

  return (
    <svg
      viewBox="0 0 220 140"
      className="w-full h-full"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`card-aura-${tier}`} cx="50%" cy="48%" r="55%">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
          <stop offset="70%" stopColor={strokeColor} stopOpacity="0.06" />
          <stop offset="100%" stopColor="#090C10" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="220" height="140" fill={`url(#card-aura-${tier})`} />
      {/* Stadium boundary arc */}
      <ellipse
        cx="110"
        cy="120"
        rx="94"
        ry="24"
        fill="none"
        stroke={strokeColor}
        strokeOpacity="0.25"
        strokeWidth="1.2"
        strokeDasharray="4 4"
      />
      {/* Crease & stumps */}
      <line x1="78" y1="112" x2="142" y2="112" stroke={strokeColor} strokeOpacity="0.4" strokeWidth="1.5" />
      <g stroke={strokeColor} strokeOpacity="0.65" strokeWidth="2" strokeLinecap="round">
        <line x1="142" y1="86" x2="142" y2="112" />
        <line x1="147" y1="86" x2="147" y2="112" />
        <line x1="152" y1="86" x2="152" y2="112" />
      </g>
      {/* Original stylized batter lofted-drive silhouette */}
      <g fill={strokeColor} fillOpacity="0.88">
        <circle cx="101" cy="39" r="8.5" />
        <path d="M95 50 L114 55 L119 78 L106 83 L103 111 L93 111 L96 81 L86 108 L76 105 L89 72 Z" />
        <path d="M95 52 L73 41 L78 34 L100 46 Z" />
        <path d="M113 55 L129 44 L125 38 L108 49 Z" />
      </g>
      {/* Willow bat + lofted ball arc */}
      <path
        d="M74 39 L47 16 L53 11 L79 34 Z"
        fill={strokeColor}
        fillOpacity="0.95"
      />
      <path
        d="M52 14 Q95 4 176 26"
        fill="none"
        stroke={strokeColor}
        strokeOpacity="0.55"
        strokeWidth="1.5"
        strokeDasharray="3 4"
      />
      <circle cx="178" cy="27" r="4" fill={strokeColor} />
    </svg>
  );
};

interface RewardCardGraphicProps {
  card: RewardCardRecord;
  visiblePipCount?: number;
  statProgress?: number; // 0..1 for stats cascade
  enableTilt?: boolean;
  compact?: boolean;
}

export const RewardCardGraphic: React.FC<RewardCardGraphicProps> = ({
  card,
  visiblePipCount = 6,
  statProgress = 1,
  enableTilt = true,
  compact = false,
}) => {
  const meta = CARD_TIER_META[card.tier];
  const [tilt, setTilt] = useState<{ rx: number; ry: number; px: number; py: number }>({
    rx: 0,
    ry: 0,
    px: 50,
    py: 50,
  });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enableTilt || typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = (e.clientX - rect.left) / rect.width;
    const yPct = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - yPct) * 10,
      ry: (xPct - 0.5) * 12,
      px: Math.round(xPct * 100),
      py: Math.round(yPct * 100),
    });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0, px: 50, py: 50 });

  const statItems = [
    { label: 'POW', value: Math.round(card.stats.pow * statProgress) },
    { label: 'BND', value: Math.round(card.stats.bnd * statProgress) },
    { label: 'TOT', value: Math.round(card.stats.tot * statProgress) },
    { label: 'SPD', value: statProgress < 0.8 ? '…' : card.stats.spd },
    { label: 'RAR', value: Math.round(card.stats.rar * statProgress) },
  ];

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      style={
        enableTilt
          ? {
              transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
              transition: 'transform 160ms ease-out',
            }
          : undefined
      }
      className={`relative aspect-[3/4] w-full rounded-2xl border-2 ${meta.border} bg-gradient-to-b ${meta.frameBg} shadow-[0_20px_50px_rgba(0,0,0,0.75)] overflow-hidden select-none flex flex-col justify-between ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      {/* Icon tier holographic sheen + pointer shimmer */}
      {card.tier === 'icon' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30 mix-blend-screen"
          style={{
            background:
              'linear-gradient(125deg, rgba(167,139,250,0.35) 0%, rgba(56,189,248,0.22) 38%, rgba(245,158,11,0.28) 72%, rgba(34,197,94,0.25) 100%)',
          }}
        />
      )}
      {enableTilt && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-35"
          style={{
            background: `radial-gradient(circle at ${tilt.px}% ${tilt.py}%, rgba(${meta.glowRgb}, 0.25), transparent 55%)`,
          }}
        />
      )}

      {/* Top row: Tier badge + Serial + Assisted stamp */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-mono-tabular font-bold uppercase tracking-widest ${meta.badgeBg}`}
        >
          {meta.tierLabel}
        </span>

        <div className="flex items-center gap-1.5">
          {card.assisted && (
            <span className="px-1.5 py-0.5 rounded bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[9px] font-mono-tabular uppercase text-[#FCD34D]">
              Assisted
            </span>
          )}
          <span className="font-mono-tabular text-[10px] text-[#CBD5E1] font-semibold">
            {card.serialCode}
          </span>
        </div>
      </div>

      {/* Original silhouette art */}
      <div className="relative z-10 flex-1 min-h-0 my-1.5 rounded-xl bg-[#090C10]/65 border border-white/10 overflow-hidden flex flex-col justify-between">
        <div className="flex-1 min-h-0">
          <CardSilhouetteArt tier={card.tier} />
        </div>
        <div className="px-3 pb-2 pt-1 bg-gradient-to-t from-[#090C10] via-[#090C10]/90 to-transparent text-center">
          <h3
            className={`font-display font-bold uppercase tracking-wide leading-none ${
              compact ? 'text-xl' : 'text-2xl sm:text-[26px]'
            } ${meta.accentText}`}
          >
            {card.archetypeTitle}
          </h3>
          <p className="text-[10px] font-mono-tabular text-[#9CA8B8] mt-0.5 truncate">
            {meta.subtitle}
          </p>
        </div>
      </div>

      {/* Six ball pips */}
      <div className="relative z-10 grid grid-cols-6 gap-1.5 my-1">
        {card.balls.map((runs, idx) => {
          const lit = idx < visiblePipCount;
          return (
            <div
              key={idx}
              className={`h-7 rounded-md border flex items-center justify-center font-mono-tabular text-xs font-bold transition-all duration-200 ${
                lit
                  ? pipChipClasses(runs)
                  : 'bg-[#090C10]/70 border-white/10 text-[#8292A6]/40 scale-95'
              }`}
            >
              {runs === 0 ? 'W' : runs}
            </div>
          );
        })}
      </div>

      {/* 5-Stat Player Card Bar */}
      <div className="relative z-10 grid grid-cols-5 gap-1 rounded-xl bg-[#090C10]/85 border border-white/10 px-2 py-2 text-center">
        {statItems.map((s) => (
          <div key={s.label}>
            <div className="text-[9px] font-mono-tabular uppercase tracking-wider text-[#9CA8B8]">
              {s.label}
            </div>
            <div
              className={`font-mono-tabular font-bold leading-tight mt-0.5 ${
                compact ? 'text-xs' : 'text-sm'
              } text-[#F3F1EC]`}
            >
              {s.value}
            </div>
          </div>
        ))}
      </div>

      {/* Footer metadata */}
      <div className="relative z-10 mt-1.5 flex items-center justify-between text-[10px] font-mono-tabular text-[#9CA8B8]">
        <span className="truncate">{card.modeLabel}</span>
        <span className="shrink-0">{card.dateKey}</span>
      </div>
    </div>
  );
};

export const RewardCardBack: React.FC<{
  tier: RewardCardTier;
  sponsor?: SponsorConfig | null;
}> = ({ tier, sponsor }) => {
  const meta = CARD_TIER_META[tier];
  return (
    <div
      className={`relative aspect-[3/4] w-full rounded-2xl border-2 ${meta.border} bg-gradient-to-b from-[#111722] via-[#090C10] to-[#111722] shadow-[0_24px_60px_rgba(0,0,0,0.85)] p-5 flex flex-col items-center justify-between overflow-hidden`}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-30"
        style={{
          background: `radial-gradient(circle at 50% 45%, rgba(${meta.glowRgb}, 0.35), transparent 65%)`,
        }}
      />
      <div className="relative z-10 text-[10px] font-mono-tabular uppercase tracking-[0.25em] text-[#9CA8B8]">
        SIXER COLLECTIBLE
      </div>
      <div className="relative z-10 flex flex-col items-center gap-2">
        <div
          className={`w-16 h-16 rounded-2xl border ${meta.border} bg-[#161D27]/90 flex items-center justify-center font-display text-3xl font-bold ${meta.accentText}`}
        >
          6
        </div>
        <div className={`font-display text-lg font-bold uppercase tracking-widest ${meta.accentText}`}>
          {meta.tierLabel} EDITION
        </div>
      </div>
      <div className="relative z-10 text-center min-h-[20px]">
        {sponsor ? (
          <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-[#CBD5E1]">
            Powered by <span className="font-bold text-[#F3F1EC]">{sponsor.name}</span>
          </div>
        ) : (
          <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-[#8292A6]">
            Reverse Cricket Trivia
          </div>
        )}
      </div>
    </div>
  );
};
