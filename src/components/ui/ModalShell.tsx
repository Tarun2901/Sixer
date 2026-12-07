import React, { useEffect, useId } from 'react';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  icon?: React.ReactNode;
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  closeLabel: string;
  onClose: () => void;
  children: React.ReactNode;
}

export const ModalShell: React.FC<ModalShellProps> = ({
  title,
  subtitle,
  eyebrow,
  icon,
  headerExtra,
  footer,
  maxWidthClass = 'max-w-lg',
  closeLabel,
  onClose,
  children,
}) => {
  const titleId = useId();

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className={`broadcast-surface w-full ${maxWidthClass} max-h-[86dvh] rounded-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden`}
      >
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/[0.08] bg-[#0B0F15] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            {icon && (
              <div className="w-9 h-9 rounded-xl bg-[#161D27] border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              {eyebrow && (
                <div className="text-[11px] font-mono-tabular uppercase tracking-widest text-[#9CA8B8] mb-0.5">
                  {eyebrow}
                </div>
              )}
              <h2
                id={titleId}
                className="font-display text-2xl font-bold tracking-wide text-[#F3F1EC] leading-none"
              >
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs text-[#9CA8B8] mt-1 leading-snug">{subtitle}</p>
              )}
              {headerExtra}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[#161D27] hover:bg-[#1E2736] border border-white/10 text-[#9CA8B8] hover:text-[#F3F1EC] flex items-center justify-center transition cursor-pointer shrink-0"
            aria-label={closeLabel}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 min-h-0">
          {children}
        </div>

        {footer && (
          <div className="px-4 py-3 sm:px-6 sm:py-3.5 border-t border-white/[0.08] bg-[#0B0F15] shrink-0">
            {footer}
          </div>
        )}
      </motion.div>
    </div>
  );
};
