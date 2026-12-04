import React, { useEffect, useRef } from 'react';
import { CornerDownLeft, Flag, Sparkles } from 'lucide-react';

interface AnswerInputProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit: () => void;
  onLeaveBall: () => void;
  disabled: boolean;
  shouldAutofocus: boolean;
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
  feedback,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (shouldAutofocus && !disabled) {
      const id = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 40);
      return () => window.clearTimeout(id);
    }
  }, [shouldAutofocus, disabled]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!disabled) {
      onSubmit();
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto px-3 sm:px-6 pb-3 sm:pb-4 shrink-0 z-20">
      {/* Inline validation / out-of-prompt feedback pill */}
      <div className="min-h-[26px] mb-1.5 flex items-center justify-center">
        {feedback && (
          <div
            key={feedback.shakeKey}
            className={`animate-shake inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border backdrop-blur-md ${
              feedback.tone === 'hint'
                ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                : 'bg-rose-500/15 border-rose-400/45 text-rose-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}
      </div>

      <form
        onSubmit={handleFormSubmit}
        key={feedback ? `form-${feedback.shakeKey}` : 'form-steady'}
        className={`${feedback ? 'animate-shake' : ''} glass-panel rounded-2xl p-1.5 sm:p-2 flex items-center gap-2 shadow-[0_14px_45px_rgba(0,0,0,0.65)] focus-within:border-cyan-400/50 focus-within:shadow-[0_0_25px_rgba(6,182,212,0.2)] transition-all`}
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
          className="flex-1 bg-transparent px-3 py-2 sm:py-2.5 text-sm sm:text-base text-white placeholder:text-slate-500 focus:outline-none disabled:opacity-50"
        />

        {!disabled && (
          <button
            type="button"
            onClick={onLeaveBall}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition shrink-0 cursor-pointer"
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
          className="inline-flex items-center gap-1.5 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl font-display font-semibold text-xs sm:text-sm bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 hover:from-emerald-400 hover:to-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed shadow-[0_0_18px_rgba(16,185,129,0.3)] transition shrink-0 cursor-pointer"
        >
          <span>Play Shot</span>
          <CornerDownLeft className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
