import React, { useEffect, useRef, useState } from 'react';
import {
  LIVE_PRESENCE_DISPLAY_THRESHOLD,
  LIVE_PRESENCE_ENABLED,
  startLivePresence,
  type LivePresenceController,
} from '../engine/presenceClient';
import type { LivePresenceSnapshot, PresenceMode } from '../types';

interface LivePresenceBadgeProps {
  mode: PresenceMode;
  dailyCompletionsToday?: number | null;
}

/**
 * Isolated presence badge subscribing directly to `sixer-presence`.
 * Keeps Realtime updates scoped here so gameplay clocks & inputs never re-render.
 */
export const LivePresenceBadge: React.FC<LivePresenceBadgeProps> = ({
  mode,
  dailyCompletionsToday = null,
}) => {
  const [snapshot, setSnapshot] = useState<LivePresenceSnapshot | null>(null);
  const controllerRef = useRef<LivePresenceController | null>(null);

  useEffect(() => {
    if (!LIVE_PRESENCE_ENABLED) return undefined;
    let disposed = false;
    // Defer Realtime presence socket/vendor chunk until after initial paint & Wasm startup
    const timerId = window.setTimeout(() => {
      if (disposed) return;
      const ctrl = startLivePresence({
        initialMode: mode,
        onUpdate: setSnapshot,
      });
      controllerRef.current = ctrl;
    }, 2200);
    return () => {
      disposed = true;
      window.clearTimeout(timerId);
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
    // Mount once; mode updates go through controllerRef.setMode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controllerRef.current?.setMode(mode);
  }, [mode]);

  if (!LIVE_PRESENCE_ENABLED) return null;

  const totalOnline = snapshot?.totalOnline ?? 0;

  if (totalOnline >= LIVE_PRESENCE_DISPLAY_THRESHOLD) {
    const partyCount = snapshot?.byMode.party ?? 0;
    return (
      <span
        data-testid="live-presence-badge"
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono-tabular bg-[#22C55E]/10 border border-[#22C55E]/30 text-[#86EFAC]"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E] animate-pulse" />
        <span>
          {totalOnline} online
          {partyCount > 0 ? ` · ${partyCount} in Party` : ''}
        </span>
      </span>
    );
  }

  // Below threshold (default 20): never show 0 or single-digit live count
  if (
    typeof dailyCompletionsToday === 'number' &&
    dailyCompletionsToday > 0 &&
    dailyCompletionsToday > totalOnline
  ) {
    return (
      <span
        data-testid="live-presence-fallback"
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono-tabular bg-[#161D27] border border-white/10 text-[#9CA8B8]"
      >
        <span>{dailyCompletionsToday} Daily completions today</span>
      </span>
    );
  }

  return null;
};
