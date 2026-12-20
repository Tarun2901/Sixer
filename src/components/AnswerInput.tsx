import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  Eye,
  Flag,
  Lightbulb,
  Lock,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import type { AmbiguousCandidate, BallRuns } from '../types';

export interface UsedEntityChip {
  entityId: string;
  canonicalName: string;
  runs: BallRuns;
}

interface AnswerInputProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit: () => void;
  onPickAmbiguousCandidate: (canonicalName: string) => void;
  onLeaveBall: () => void;
  disabled: boolean;
  shouldAutofocus: boolean;
  focusKey?: string;
  drsAvailable: boolean;
  drsOpen?: boolean;
  onDrsOpenChange?: (open: boolean) => void;
  onFirstKeystroke?: () => void;
  activeHint: string | null;
  usedEntities: UsedEntityChip[];
  onUseDrsHint: () => void;
  onUseDrsFreeHit: () => void;
  canReportMissing?: boolean;
  reportStatus?: 'idle' | 'submitting' | 'synced' | 'local-only';
  reportFallbackUrl?: string | null;
  onReportMissingAnswer?: () => void;
  feedback: {
    text: string;
    tone: 'error' | 'hint';
    shakeKey: number;
    candidates?: AmbiguousCandidate[];
  } | null;
}

export const AnswerInput: React.FC<AnswerInputProps> = ({
  value,
  onChange,
  onSubmit,
  onPickAmbiguousCandidate,
  onLeaveBall,
  disabled,
  shouldAutofocus,
  focusKey = '',
  drsAvailable,
  drsOpen: controlledDrsOpen,
  onDrsOpenChange,
  onFirstKeystroke,
  activeHint,
  usedEntities,
  onUseDrsHint,
  onUseDrsFreeHit,
  canReportMissing = false,
  reportStatus = 'idle',
  reportFallbackUrl = null,
  onReportMissingAnswer,
  feedback,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [localDrsOpen, setLocalDrsOpen] = useState(false);
  const [pendingDrsChoice, setPendingDrsChoice] = useState<'hint' | 'free_hit' | null>(null);

  const drsOpen = controlledDrsOpen !== undefined ? controlledDrsOpen : localDrsOpen;
  const setDrsOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === 'function' ? next(drsOpen) : next;
      if (onDrsOpenChange) {
        onDrsOpenChange(resolved);
      } else {
        setLocalDrsOpen(resolved);
      }
    },
    [drsOpen, onDrsOpenChange]
  );

  const usedIdSet = useMemo(() => new Set(usedEntities.map((u) => u.entityId)), [usedEntities]);

  useEffect(() => {
    if (!shouldAutofocus || disabled) return;
    inputRef.current?.focus({ preventScroll: true });
    const rafId = window.requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [shouldAutofocus, disabled, focusKey]);

  useEffect(() => {
    if (!drsAvailable || disabled) {
      if (drsOpen) setDrsOpen(false);
      setPendingDrsChoice(null);
    }
  }, [drsAvailable, disabled, drsOpen, setDrsOpen]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!disabled) {
      onSubmit();
    }
  };

  const focusInputDeferred = () => {
    window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 20);
  };

  return (
    <div className="w-full max-w-3xl mx-auto px-3 sm:px-6 pb-3 sm:pb-4 shrink-0 z-20">
      {/* Used-in-over chips so players don't accidentally repeat a burned pick */}
      {usedEntities.length > 0 && !disabled && (
        <div className="mb-1.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#8292A6] shrink-0">
            Used:
          </span>
          {usedEntities.map((item) => (
            <span
              key={item.entityId}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-[#10151C]/90 border border-white/8 text-[#9CA8B8] shrink-0"
              title={`${item.canonicalName} already played this over (+${item.runs})`}
            >
              <Lock className="w-2.5 h-2.5 text-[#8292A6]" />
              <span className="line-through decoration-[#8292A6]/70">{item.canonicalName}</span>
            </span>
          ))}
        </div>
      )}

      {/* DRS tactical choice drawer + Third Umpire Hint banner */}
      {(drsOpen || activeHint) && !disabled && (
        <div className="mb-2 flex flex-wrap items-center justify-center gap-2">
          {activeHint && (
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-medium bg-[#8B5CF6]/15 border border-[#8B5CF6]/45 text-[#DDD6FE]">
              <Eye className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
              <span>
                <strong className="text-[#F3F1EC]">Third Umpire Hint:</strong> {activeHint}
              </span>
            </div>
          )}

          {drsOpen && drsAvailable && (
            <div className="inline-flex flex-wrap items-center justify-center gap-2 p-2 rounded-xl broadcast-surface-elevated border border-white/12">
              {pendingDrsChoice ? (
                <>
                  <span className="text-xs text-[#F3F1EC] px-1">
                    Use{' '}
                    <strong className="text-[#DDD6FE]">
                      {pendingDrsChoice === 'hint' ? 'Third Umpire Hint' : 'Free Hit (+10s)'}
                    </strong>
                    ? <span className="text-[#FCD34D] font-semibold">Max 4 runs on this ball.</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const choice = pendingDrsChoice;
                      setPendingDrsChoice(null);
                      setDrsOpen(false);
                      if (choice === 'hint') {
                        onUseDrsHint();
                      } else {
                        onUseDrsFreeHit();
                      }
                      focusInputDeferred();
                    }}
                    className="min-h-[44px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] transition cursor-pointer"
                  >
                    Confirm DRS
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingDrsChoice(null);
                      focusInputDeferred();
                    }}
                    className="min-h-[44px] inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-medium bg-[#161D27] border border-white/10 text-[#9CA8B8] hover:text-[#F3F1EC] transition cursor-pointer"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setPendingDrsChoice('hint')}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#8B5CF6]/20 border border-[#8B5CF6]/50 text-[#DDD6FE] hover:bg-[#8B5CF6]/30 transition cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Hint (Max 4 runs)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDrsChoice('free_hit')}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#F59E0B]/15 border border-[#F59E0B]/45 text-[#FCD34D] hover:bg-[#F59E0B]/25 transition cursor-pointer"
                  >
                    <Timer className="w-3.5 h-3.5" />
                    <span>Free Hit +10s (Max 4)</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Quick-pick surname disambiguation buttons when AMBIGUOUS */}
      {!disabled && feedback?.candidates && feedback.candidates.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center justify-center gap-1.5">
          <span className="text-[11px] font-mono-tabular text-[#9CA8B8] mr-1">Pick full name:</span>
          {feedback.candidates.map((cand) => {
            const alreadyUsed = usedIdSet.has(cand.entityId);
            return (
              <button
                key={cand.entityId}
                type="button"
                disabled={alreadyUsed}
                onClick={() => onPickAmbiguousCandidate(cand.canonicalName)}
                className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-medium border transition ${
                  alreadyUsed
                    ? 'broadcast-inset text-[#8292A6] line-through cursor-not-allowed opacity-60'
                    : 'bg-[#161D27] hover:bg-[#22C55E] text-[#F3F1EC] hover:text-[#090C10] border-white/15 cursor-pointer active:scale-[0.985]'
                }`}
              >
                {cand.canonicalName}
              </button>
            );
          })}
        </div>
      )}

      {/* Inline validation / hint + missing-answer report + DRS trigger */}
      <div className="min-h-[44px] mb-1.5 flex items-center justify-between gap-2">
        <div
          className="flex-1 flex flex-wrap items-center justify-start sm:justify-center gap-1.5 min-w-0"
          aria-live="polite"
        >
          {feedback && (
            <div
              key={feedback.shakeKey}
              className={`animate-shake inline-flex items-start sm:items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border max-w-full ${
                feedback.tone === 'hint'
                  ? 'bg-[#F59E0B]/12 border-[#F59E0B]/45 text-[#FCD34D]'
                  : 'bg-[#E11D48]/12 border-[#E11D48]/45 text-[#FDA4AF]'
              }`}
            >
              {feedback.tone === 'hint' ? (
                <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5 sm:mt-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 sm:mt-0" />
              )}
              <span className="whitespace-normal break-words text-left leading-snug">
                {feedback.text}
              </span>
            </div>
          )}

          {!disabled && canReportMissing && onReportMissingAnswer && (
            <div className="flex flex-wrap items-center gap-1.5 w-full mt-0.5">
              <button
                type="button"
                disabled={reportStatus !== 'idle'}
                onClick={onReportMissingAnswer}
                className={`px-2 py-1 rounded-md text-[11px] font-medium border transition shrink-0 ${
                  reportStatus === 'synced'
                    ? 'bg-[#22C55E]/12 border-[#22C55E]/35 text-[#86EFAC] cursor-default'
                    : reportStatus === 'local-only'
                    ? 'bg-[#F59E0B]/12 border-[#F59E0B]/35 text-[#FCD34D] cursor-default'
                    : 'bg-[#161D27] border-white/12 text-[#9CA8B8] hover:text-[#F3F1EC] hover:border-white/25 cursor-pointer'
                }`}
              >
                {reportStatus === 'submitting'
                  ? 'Sending report...'
                  : reportStatus === 'synced'
                  ? 'Sent to review queue ✓'
                  : reportStatus === 'local-only'
                  ? 'Saved locally only — not sent'
                  : 'Think this counts? Report'}
              </button>
              {reportStatus === 'local-only' && reportFallbackUrl && (
                <a
                  href={reportFallbackUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2 py-1 rounded-md text-[11px] font-medium border border-[#38BDF8]/35 bg-[#38BDF8]/10 text-[#7DD3FC] hover:text-white transition"
                >
                  Open GitHub Issue ↗
                </a>
              )}
              <span className="text-[10px] text-[#8E9BA8]">
                {reportStatus === 'local-only'
                  ? 'Offline / server unconfigured — stored only on this device.'
                  : 'Queued to maintainer review log (checked vs Statsguru/ICC).'}
              </span>
            </div>
          )}
        </div>

        {!disabled && (
          <button
            type="button"
            aria-expanded={drsOpen}
            aria-pressed={drsOpen}
            onClick={() => {
              const next = !drsOpen;
              if (!next) {
                setPendingDrsChoice(null);
                focusInputDeferred();
              }
              setDrsOpen(next);
            }}
            disabled={!drsAvailable}
            className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-display tracking-wide uppercase font-bold border transition shrink-0 ${
              !drsAvailable
                ? 'broadcast-inset text-[#8292A6] cursor-not-allowed'
                : drsOpen
                  ? 'bg-[#8B5CF6]/25 border-[#8B5CF6] text-[#F3F1EC] cursor-pointer shadow-[0_0_0_1px_rgba(139,92,246,0.35)]'
                  : 'bg-[#161D27] border-[#8B5CF6]/55 text-[#DDD6FE] hover:border-[#8B5CF6] cursor-pointer'
            }`}
            title={
              drsAvailable
                ? 'Use your 1 DRS Review per over (Hint or +10s Free Hit; max 4 runs; pauses under dialog budget)'
                : 'DRS Review already used this over'
            }
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{drsAvailable ? 'DRS (Max 4)' : 'DRS Used'}</span>
            {drsAvailable &&
              (drsOpen ? (
                <ChevronUp className="w-3.5 h-3.5 opacity-80" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 opacity-80" />
              ))}
          </button>
        )}
      </div>

      <form
        onSubmit={handleFormSubmit}
        autoComplete="off"
        className="broadcast-surface rounded-2xl p-1.5 sm:p-2 flex items-center gap-2 focus-within:border-[#22C55E]/70 transition-colors"
      >
        <input
          ref={inputRef}
          name="sixer-cricket-answer"
          type="text"
          value={value}
          onChange={(e) => {
            onFirstKeystroke?.();
            onChange(e.target.value);
          }}
          disabled={disabled}
          placeholder={disabled ? 'Ball complete — continue...' : 'Enter cricket answer...'}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="send"
          aria-label="Cricket trivia answer"
          className="flex-1 min-w-0 min-h-[44px] bg-transparent px-3 py-2 text-base text-[#F3F1EC] placeholder:text-[#8292A6] focus:outline-none disabled:opacity-50"
        />

        {!disabled && (
          <button
            type="button"
            onClick={onLeaveBall}
            title="Leave delivery (Wicket • 0 runs)"
            aria-label="Leave delivery (Wicket)"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-[#9CA8B8] hover:text-[#F3F1EC] hover:bg-[#161D27] border border-transparent hover:border-white/10 transition cursor-pointer shrink-0"
          >
            <Flag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        )}

        <button
          type="submit"
          disabled={disabled || !value.trim()}
          className="min-h-[44px] inline-flex items-center gap-1.5 px-4 sm:px-5 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-sm bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] disabled:bg-[#161D27] disabled:text-[#8292A6] disabled:cursor-not-allowed transition cursor-pointer shrink-0 active:scale-[0.985]"
        >
          <span>Play Shot</span>
          <CornerDownLeft className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
