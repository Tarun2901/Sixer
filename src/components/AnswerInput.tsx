import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CornerDownLeft,
  Eye,
  Flag,
  Lightbulb,
  ShieldCheck,
  Timer,
} from 'lucide-react';

interface AnswerInputProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit: () => void;
  onLeaveBall: () => void;
  disabled: boolean;
  shouldAutofocus: boolean;
  drsAvailable: boolean;
  activeHint: string | null;
  onUseDrsHint: () => void;
  onUseDrsFreeHit: () => void;
  feedback: {
    text: string;
    tone: 'error' | 'hint';
    shakeKey: number;
  } | null;
}

export const AnswerInput: React.FC<AnswerInputProps> = ({
  value,
  onChange,
  onSubmit,
  onLeaveBall,
  disabled,
  shouldAutofocus,
  drsAvailable,
  activeHint,
  onUseDrsHint,
  onUseDrsFreeHit,
  feedback,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [drsOpen, setDrsOpen] = useState(false);

  useEffect(() => {
    if (shouldAutofocus && !disabled && window.matchMedia('(min-width: 640px)').matches) {
      const id = window.setTimeout(() => {
        inputRef.current?.focus({ preventScroll: true });
      }, 40);
      return () => window.clearTimeout(id);
    }
  }, [shouldAutofocus, disabled]);

  useEffect(() => {
    if (!drsAvailable || disabled) {
      setDrsOpen(false);
    }
  }, [drsAvailable, disabled]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!disabled) {
      onSubmit();
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto px-3 sm:px-6 pb-3 sm:pb-4 shrink-0 z-20">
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
            <div className="inline-flex flex-wrap items-center justify-center gap-2 p-1.5 rounded-xl broadcast-surface-elevated">
              <button
                type="button"
                onClick={() => {
                  setDrsOpen(false);
                  onUseDrsHint();
                }}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#8B5CF6]/20 border border-[#8B5CF6]/50 text-[#DDD6FE] hover:bg-[#8B5CF6]/30 transition cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Third Umpire Hint</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrsOpen(false);
                  onUseDrsFreeHit();
                }}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#F59E0B]/15 border border-[#F59E0B]/45 text-[#FCD34D] hover:bg-[#F59E0B]/25 transition cursor-pointer"
              >
                <Timer className="w-3.5 h-3.5" />
                <span>Free Hit (+10s)</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Inline validation / hint + DRS trigger */}
      <div className="min-h-[32px] mb-1.5 flex items-center justify-between gap-2">
        <div className="flex-1 flex items-center justify-start sm:justify-center min-w-0">
          {feedback && (
            <div
              key={feedback.shakeKey}
              className={`animate-shake inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium border truncate max-w-full ${
                feedback.tone === 'hint'
                  ? 'bg-[#F59E0B]/12 border-[#F59E0B]/45 text-[#FCD34D]'
                  : 'bg-[#E11D48]/12 border-[#E11D48]/45 text-[#FDA4AF]'
              }`}
            >
              {feedback.tone === 'hint' ? (
                <Lightbulb className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">{feedback.text}</span>
            </div>
          )}
        </div>

        {!disabled && (
          <button
            type="button"
            onClick={() => setDrsOpen((prev) => !prev)}
            disabled={!drsAvailable}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-display tracking-wide uppercase font-bold border transition shrink-0 ${
              drsAvailable
                ? 'bg-[#161D27] border-[#8B5CF6]/55 text-[#DDD6FE] hover:border-[#8B5CF6] cursor-pointer'
                : 'broadcast-inset text-[#647285] cursor-not-allowed'
            }`}
            title={
              drsAvailable
                ? 'Use your 1 DRS Review per over (Hint or +10s Free Hit)'
                : 'DRS Review already used this over'
            }
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{drsAvailable ? 'DRS Review (1)' : 'DRS Used'}</span>
          </button>
        )}
      </div>

      <form
        onSubmit={handleFormSubmit}
        key={feedback ? `form-${feedback.shakeKey}` : 'form-steady'}
        className={`${feedback ? 'animate-shake' : ''} broadcast-surface rounded-2xl p-1.5 sm:p-2 flex items-center gap-2 focus-within:border-[#22C55E]/70 transition-colors`}
      >
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          placeholder={
            disabled
              ? 'Ball complete. Review scorecard or advance...'
              : 'Enter cricket answer (rarer picks score higher)...'
          }
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Cricket trivia answer"
          className="flex-1 min-w-0 bg-transparent px-3 py-2 text-sm sm:text-base text-[#F3F1EC] placeholder:text-[#647285] focus:outline-none disabled:opacity-50"
        />

        {!disabled && (
          <button
            type="button"
            onClick={onLeaveBall}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#9CA8B8] hover:text-[#FDA4AF] hover:bg-[#E11D48]/12 transition shrink-0 cursor-pointer"
            aria-label="Leave delivery for 0 runs"
            title="Leave delivery for 0 runs (Clean Bowled)"
          >
            <Flag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        )}

        <button
          type="submit"
          disabled={disabled || !value.trim()}
          className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 sm:px-5 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-sm bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] disabled:opacity-40 disabled:cursor-not-allowed transition shrink-0 cursor-pointer active:scale-[0.985]"
        >
          <span>Play Shot</span>
          <CornerDownLeft className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
