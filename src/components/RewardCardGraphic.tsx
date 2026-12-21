import React, { useState } from 'react';
import { ARTWORK_BY_TIER, type ArtworkLayer } from '../engine/cardArtwork';
import { CARD_TIER_META } from '../engine/rewardCards';
import type { BallRuns, RewardCardRecord, RewardCardTier, SponsorConfig } from '../types';

function pipChipClasses(runs: BallRuns): string {
  switch (runs) {
    case 0:
      return 'bg-[#220B12] border-[#FB7185]/80 text-[#FFE4E6]';
    case 1:
      return 'bg-[#0B2014] border-[#22C55E]/70 text-[#86EFAC]';
    case 2:
      return 'bg-[#0D2618] border-[#4ADE80]/80 text-[#BBF7D0]';
    case 3:
      return 'bg-[#0B1E2E] border-[#38BDF8]/75 text-[#BAE6FD]';
    case 4:
      return 'bg-[#241706] border-[#F59E0B]/85 text-[#FDE68A]';
    case 6:
      return 'bg-[#1E1038] border-[#A78BFA]/85 text-[#F5F3FF]';
  }
}

/**
 * Original vector cricket silhouette artwork per tier (no photos, no player likeness, no team/league marks).
 */
const CardSilhouetteArt: React.FC<{ tier: RewardCardTier }> = ({ tier }) => {
  const accentColor =
    tier === 'icon'
      ? '#DDD6FE'
      : tier === 'gold'
        ? '#FACC15'
        : tier === 'silver'
          ? '#CBD5E1'
          : '#C26D3A';
  const lightColor =
    tier === 'icon'
      ? '#F5F3FF'
      : tier === 'gold'
        ? '#FEF08A'
        : tier === 'silver'
          ? '#F1F5F9'
          : '#FED7AA';

  const art = ARTWORK_BY_TIER[tier];
  const resolveColor = (tint?: ArtworkLayer['tint']) =>
    tint === 'light' ? lightColor : accentColor;

  const renderLayer = (layer: ArtworkLayer, key: string) => {
    const color = resolveColor(layer.tint);
    if (layer.isStroke) {
      return (
        <path
          key={key}
          d={layer.d}
          fill="none"
          stroke={color}
          strokeOpacity={layer.opacity ?? 0.6}
          strokeWidth={layer.strokeWidth ?? 1.5}
          strokeLinecap={layer.lineCap ?? 'round'}
          strokeDasharray={layer.dash ? layer.dash.join(' ') : undefined}
        />
      );
    }
    return <path key={key} d={layer.d} fill={color} fillOpacity={layer.opacity ?? 0.9} />;
  };

  return (
    <svg
      viewBox={`0 0 ${art.viewBoxW} ${art.viewBoxH}`}
      className="w-full h-full"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`card-aura-${tier}`} cx="50%" cy="46%" r="55%">
          <stop offset="0%" stopColor={accentColor} stopOpacity="0.28" />
          <stop offset="68%" stopColor={accentColor} stopOpacity="0.06" />
          <stop offset="100%" stopColor="#090C10" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={art.viewBoxW} height={art.viewBoxH} fill={`url(#card-aura-${tier})`} />
      {art.backdropLayers.map((l, idx) => renderLayer(l, `bg-${idx}`))}
      {art.playerLayers.map((l, idx) => renderLayer(l, `pl-${idx}`))}
      {art.actionLayers.map((l, idx) => renderLayer(l, `ac-${idx}`))}
      <circle
        cx={art.ballPos.cx}
        cy={art.ballPos.cy}
        r={art.ballPos.r}
        fill={lightColor}
      />
      <circle
        cx={art.ballPos.cx}
        cy={art.ballPos.cy}
        r={art.ballPos.r + 3.2}
        fill={accentColor}
        fillOpacity="0.22"
      />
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
  const [imgFailed, setImgFailed] = useState(false);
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

  const statItems = compact
    ? [
        { label: 'POW', value: Math.round(card.stats.pow * statProgress) },
        { label: 'BND', value: Math.round(card.stats.bnd * statProgress) },
        { label: 'TOT', value: Math.round(card.stats.tot * statProgress) },
      ]
    : [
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
      className={`relative w-full rounded-2xl border-2 ${meta.border} bg-gradient-to-b ${meta.frameBg} shadow-[0_20px_50px_rgba(0,0,0,0.75)] overflow-hidden select-none flex flex-col justify-between ${
        compact ? 'h-full p-2.5 gap-1.5' : 'aspect-[3/4] p-3.5 sm:p-4'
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
      <div className="relative z-10 flex items-center justify-between gap-2 shrink-0">
        <span
          className={`inline-flex items-center rounded-md border font-mono-tabular font-bold uppercase tracking-widest ${meta.badgeBg} ${
            compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'
          }`}
        >
          {meta.tierLabel}
        </span>

        <div className="flex items-center gap-1.5">
          {card.assisted && (
            <span className="px-1.5 py-0.5 rounded bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[9px] font-mono-tabular uppercase text-[#FCD34D]">
              Assisted
            </span>
          )}
          <span className={`font-mono-tabular text-[#CBD5E1] font-semibold ${compact ? 'text-[9px]' : 'text-[10px]'}`}>
            {card.serialCode}
          </span>
        </div>
      </div>

      {/* Original cricket sports-noir art panel */}
      <div
        className={`relative z-10 rounded-xl bg-[#090C10] border border-white/10 overflow-hidden flex flex-col justify-between ${
          compact ? 'shrink-0' : 'flex-1 min-h-0 my-1.5'
        }`}
      >
        <div
          className={`relative w-full overflow-hidden bg-[#080B10] ${
            compact ? 'aspect-[4/3] shrink-0' : 'flex-1 min-h-0'
          }`}
        >
          {!imgFailed ? (
            <img
              src={`${import.meta.env.BASE_URL}cards/${card.tier}.jpg`}
              alt={`${card.archetypeTitle} cricket illustration`}
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover object-[50%_20%]"
            />
          ) : (
            <CardSilhouetteArt tier={card.tier} />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-[#090C10] to-transparent"
          />
        </div>
        <div className={`shrink-0 bg-[#090C10] text-center ${compact ? 'px-1.5 pb-1.5 pt-0.5' : 'px-3 pb-2 pt-0.5'}`}>
          <h3
            className={`font-display font-bold uppercase tracking-wide leading-tight ${
              compact ? 'text-[15px]' : 'text-2xl sm:text-[25px]'
            } ${meta.accentText}`}
          >
            {card.archetypeTitle}
          </h3>
          {!compact && (
            <p className="text-[10px] font-mono-tabular text-[#9CA8B8] mt-0.5 truncate">
              {meta.subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Six ball pips */}
      <div className={`relative z-10 grid grid-cols-6 shrink-0 ${compact ? 'gap-0.5' : 'gap-1.5 my-1'}`}>
        {card.balls.map((runs, idx) => {
          const lit = idx < visiblePipCount;
          return (
            <div
              key={idx}
              className={`${compact ? 'h-5 text-[10px]' : 'h-7 text-xs'} rounded-md border flex items-center justify-center font-mono-tabular font-bold transition-all duration-200 ${
                lit
                  ? pipChipClasses(runs)
                  : 'bg-[#090C10] border-white/15 text-[#8292A6]/50 scale-95'
              }`}
            >
              {runs === 0 ? 'W' : runs}
            </div>
          );
        })}
      </div>

      {/* Stat Player Card Bar */}
      <div
        className={`relative z-10 grid gap-1 rounded-xl bg-[#090C10]/90 border border-white/10 text-center shrink-0 ${
          compact ? 'grid-cols-3 px-1.5 py-1' : 'grid-cols-5 px-2 py-2'
        }`}
      >
        {statItems.map((s) => (
          <div key={s.label}>
            <div className={`${compact ? 'text-[8px]' : 'text-[9px]'} font-mono-tabular uppercase tracking-wider text-[#9CA8B8]`}>
              {s.label}
            </div>
            <div
              className={`font-mono-tabular font-bold leading-tight mt-0.5 ${
                compact ? 'text-[11px]' : 'text-sm'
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
