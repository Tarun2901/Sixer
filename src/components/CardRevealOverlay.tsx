import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, ExternalLink, Layers, Share2, Sparkles, X } from 'lucide-react';
import { shareOrDownloadRewardCard } from '../engine/cardShareImage';
import {
  CARD_TIER_META,
  recordCardTelemetryEvent,
  shouldUseCompactReveal,
} from '../engine/rewardCards';
import { soundEngine } from '../engine/sound';
import {
  markSponsorBeatShown,
  shouldShowSponsorAnticipation,
} from '../engine/sponsorConfig';
import type { RewardCardRecord } from '../types';
import { RewardCardBack, RewardCardGraphic } from './RewardCardGraphic';

interface CardRevealOverlayProps {
  card: RewardCardRecord;
  onOpenAlbum: () => void;
  onClose: () => void;
}

type RevealStage = 'anticipation' | 'flip' | 'cascade' | 'settled';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const CardRevealOverlay: React.FC<CardRevealOverlayProps> = ({
  card,
  onOpenAlbum,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const compactReveal = useMemo(() => shouldUseCompactReveal(), []);
  const sponsor = useMemo(() => shouldShowSponsorAnticipation(card.tier), [card.tier]);

  const initialStage: RevealStage = prefersReducedMotion ? 'settled' : 'anticipation';
  const [stage, setStage] = useState<RevealStage>(initialStage);
  const [visiblePips, setVisiblePips] = useState<number>(prefersReducedMotion ? 6 : 0);
  const [statProgress, setStatProgress] = useState<number>(prefersReducedMotion ? 1 : 0);
  const [shareFeedback, setShareFeedback] = useState<'idle' | 'shared' | 'downloaded'>('idle');
  const [canSkip, setCanSkip] = useState<boolean>(Boolean(prefersReducedMotion));

  const overlayRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const completedRef = useRef<boolean>(false);

  const meta = CARD_TIER_META[card.tier];
  const lowEndDevice =
    typeof navigator !== 'undefined' &&
    typeof navigator.hardwareConcurrency === 'number' &&
    navigator.hardwareConcurrency <= 4;
  const particleCount = prefersReducedMotion ? 0 : lowEndDevice ? 6 : card.tier === 'icon' ? 18 : 10;

  useEffect(() => {
    if (sponsor) {
      markSponsorBeatShown(sponsor.id);
    }
  }, [sponsor]);

  // Sequence timeline (~3.8s standard, ~2.2s compact, instant on reduced motion)
  useEffect(() => {
    if (prefersReducedMotion) {
      if (!completedRef.current) {
        completedRef.current = true;
        recordCardTelemetryEvent('reveal_completed');
      }
      return undefined;
    }

    const skipEnableMs = 1000;
    const flipAtMs = compactReveal ? 450 : 1200;
    const cascadeAtMs = compactReveal ? 900 : 1800;
    const settleAtMs = compactReveal ? 1800 : 3100;

    soundEngine.playCardWhoosh();

    const timers: number[] = [];
    timers.push(window.setTimeout(() => setCanSkip(true), skipEnableMs));
    timers.push(
      window.setTimeout(() => {
        setStage('flip');
        soundEngine.playCardRevealCrack(card.tier);
      }, flipAtMs)
    );
    timers.push(
      window.setTimeout(() => {
        setStage('cascade');
        for (let i = 1; i <= 6; i += 1) {
          timers.push(
            window.setTimeout(() => {
              setVisiblePips(i);
              setStatProgress(i / 6);
            }, i * 160)
          );
        }
      }, cascadeAtMs)
    );
    timers.push(
      window.setTimeout(() => {
        setStage('settled');
        setVisiblePips(6);
        setStatProgress(1);
        if (!completedRef.current) {
          completedRef.current = true;
          recordCardTelemetryEvent('reveal_completed');
        }
      }, settleAtMs)
    );

    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [card.tier, compactReveal, prefersReducedMotion]);

  const skipToSettled = (force = false) => {
    if (stageRef.current === 'settled') return;
    if (!force && !canSkipRef.current) return;
    stageRef.current = 'settled';
    setStage('settled');
    setVisiblePips(6);
    setStatProgress(1);
    if (!completedRef.current) {
      completedRef.current = true;
      recordCardTelemetryEvent('reveal_skipped');
    }
  };

  const stageRef = useRef<RevealStage>(stage);
  stageRef.current = stage;
  const canSkipRef = useRef<boolean>(canSkip);
  canSkipRef.current = canSkip;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const skipToSettledRef = useRef(skipToSettled);
  skipToSettledRef.current = skipToSettled;

  // Focus trap + Escape handler + opener restore (mount/unmount only)
  useEffect(() => {
    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    overlayRef.current?.focus({ preventScroll: true });

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (stageRef.current !== 'settled') {
          skipToSettledRef.current(true);
        } else {
          onCloseRef.current();
        }
        return;
      }
      if (stageRef.current !== 'settled' && canSkipRef.current && e.key !== 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        skipToSettledRef.current(false);
        return;
      }
      if (e.key === 'Tab' && overlayRef.current) {
        const focusables = Array.from(
          overlayRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (focusables.length === 0) {
          e.preventDefault();
          overlayRef.current.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !overlayRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !overlayRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKey, true);
    return () => {
      window.removeEventListener('keydown', handleKey, true);
      const prev = prevFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        window.requestAnimationFrame(() => prev.focus({ preventScroll: true }));
      }
    };
  }, []);

  const handleShare = async () => {
    const res = await shareOrDownloadRewardCard(card);
    if (res === 'shared' || res === 'downloaded') {
      recordCardTelemetryEvent('card_shared');
      setShareFeedback(res);
      window.setTimeout(() => setShareFeedback('idle'), 2400);
    }
  };

  return (
    <div
      ref={overlayRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`${card.tierLabel} Reward Card Earned: ${card.archetypeTitle}`}
      onClick={() => {
        if (stage !== 'settled' && canSkip) skipToSettled();
      }}
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center p-4 bg-black/88 backdrop-blur-md focus:outline-none overflow-y-auto"
    >
      {/* Rarity ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 transition-opacity duration-500"
        style={{
          background: `radial-gradient(circle at 50% 45%, rgba(${meta.glowRgb}, ${
            stage === 'anticipation' ? 0.34 : 0.22
          }), transparent 62%)`,
        }}
      />

      {/* Capped celebration particles */}
      {particleCount > 0 && stage !== 'anticipation' && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          {Array.from({ length: particleCount }).map((_, idx) => (
            <span
              key={idx}
              className="absolute w-1.5 h-1.5 rounded-full animate-ping"
              style={{
                left: `${12 + ((idx * 37) % 76)}%`,
                top: `${16 + ((idx * 29) % 64)}%`,
                backgroundColor: `rgba(${meta.glowRgb}, 0.75)`,
                animationDuration: `${1.4 + (idx % 3) * 0.4}s`,
              }}
            />
          ))}
        </div>
      )}

      {/* Top close/skip bar */}
      <div className="relative z-10 w-full max-w-[330px] flex items-center justify-between mb-2">
        <div
          data-testid="reveal-status-pill"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#090C10]/95 border border-white/20 shadow-sm text-[11px] font-mono-tabular uppercase tracking-widest text-[#F3F1EC]"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#FACC15]" />
          <span>{stage === 'settled' ? 'Added to Album' : 'Reward Drop'}</span>
        </div>
        {stage === 'settled' ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close card reveal"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#161D27]/90 border border-white/15 text-[#9CA8B8] hover:text-[#F3F1EC] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          canSkip && (
            <button
              type="button"
              onClick={() => skipToSettled(false)}
              className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#161D27]/90 border border-white/15 text-[11px] font-mono-tabular uppercase tracking-wider text-[#F3F1EC] cursor-pointer"
            >
              Tap to Skip
            </button>
          )
        )}
      </div>

      {/* 3D Flip Stage */}
      <div className="relative z-10 w-full max-w-[310px] sm:max-w-[330px]">
        {stage === 'anticipation' ? (
          <motion.div
            initial={prefersReducedMotion ? false : { scale: 0.85, y: 24, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          >
            <RewardCardBack tier={card.tier} sponsor={sponsor} />
          </motion.div>
        ) : (
          <motion.div
            initial={prefersReducedMotion ? false : { rotateY: 95, scale: 0.94 }}
            animate={{ rotateY: 0, scale: 1 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            <RewardCardGraphic
              card={card}
              visiblePipCount={visiblePips}
              statProgress={statProgress}
              enableTilt={stage === 'settled'}
            />
          </motion.div>
        )}
      </div>

      {/* Settled Actions + Optional Sponsor Link */}
      {stage === 'settled' && (
        <div className="relative z-10 w-full max-w-[330px] mt-4 space-y-2.5">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleShare}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-xs bg-[#7C3AED] hover:bg-[#6D28D9] text-white transition cursor-pointer"
            >
              {shareFeedback !== 'idle' ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>
                {shareFeedback === 'shared'
                  ? 'Shared'
                  : shareFeedback === 'downloaded'
                    ? 'Saved'
                    : 'Share'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenAlbum}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-xs bg-[#161D27] hover:bg-[#1D2633] border border-white/15 text-[#F3F1EC] transition cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>Album</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] inline-flex items-center justify-center px-3 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-xs bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] transition cursor-pointer"
            >
              Continue
            </button>
          </div>

          {sponsor && sponsor.url && (
            <div className="text-center">
              <a
                href={sponsor.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-[#9CA8B8] hover:text-[#F3F1EC] transition"
              >
                <span>Sponsored by {sponsor.name}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
