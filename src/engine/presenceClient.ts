import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { LivePresenceSnapshot, PresenceMode } from '../types';
import { getSupabaseClientAsync, isSupabaseConfigured } from './supabaseClient';

export const LIVE_PRESENCE_ENABLED = true;
export const LIVE_PRESENCE_DISPLAY_THRESHOLD = 20;
export const PRESENCE_CHANNEL_NAME = 'sixer-presence';

const PRESENCE_DEVICE_KEY = 'sixer_presence_device_id_v1';
const UI_DEBOUNCE_MS = 500;
const EXTENDED_HIDE_UNTRACK_MS = 60_000;
const DISCONNECT_HIDE_GRACE_MS = 12_000;
const VALID_MODES = new Set<PresenceMode>(['lobby', 'daily', 'endless', 'party']);

function generatePresenceKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `pr_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
  return `pr_${Math.random().toString(36).slice(2, 14)}${Date.now().toString(36)}`;
}

export function getOrCreatePresenceDeviceKey(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return generatePresenceKey();
    }
    const existing = window.localStorage.getItem(PRESENCE_DEVICE_KEY);
    if (existing && /^pr_[A-Za-z0-9]{10,40}$/.test(existing)) {
      return existing;
    }
    const created = generatePresenceKey();
    window.localStorage.setItem(PRESENCE_DEVICE_KEY, created);
    return created;
  } catch {
    return generatePresenceKey();
  }
}

export function normalizePresenceMode(raw: unknown): PresenceMode {
  return typeof raw === 'string' && VALID_MODES.has(raw as PresenceMode)
    ? (raw as PresenceMode)
    : 'lobby';
}

/**
 * Pure aggregator for presenceState() snapshots.
 * Counts unique presence keys (one device = one key across tabs) and groups by mode.
 */
export function aggregatePresenceState(
  presenceState: Record<string, Array<Record<string, unknown>>>
): Omit<LivePresenceSnapshot, 'connected'> {
  const byMode: Record<PresenceMode, number> = {
    lobby: 0,
    daily: 0,
    endless: 0,
    party: 0,
  };
  let totalOnline = 0;

  for (const [key, metas] of Object.entries(presenceState || {})) {
    if (!key || !Array.isArray(metas) || metas.length === 0) continue;
    // Multiple tabs on one device share one key; take latest tab's mode
    const latest = metas[metas.length - 1] ?? metas[0];
    const mode = normalizePresenceMode(latest?.mode);
    totalOnline += 1;
    byMode[mode] += 1;
  }

  return { totalOnline, byMode };
}

export interface LivePresenceController {
  setMode: (mode: PresenceMode) => void;
  dispose: () => void;
}

export function startLivePresence(options: {
  initialMode: PresenceMode;
  onUpdate: (snapshot: LivePresenceSnapshot | null) => void;
}): LivePresenceController {
  if (!LIVE_PRESENCE_ENABLED || !isSupabaseConfigured() || typeof window === 'undefined') {
    options.onUpdate(null);
    return {
      setMode: () => {},
      dispose: () => {},
    };
  }

  const presenceKey = getOrCreatePresenceDeviceKey();
  let currentMode: PresenceMode = normalizePresenceMode(options.initialMode);
  let disposed = false;
  let subscribed = false;
  let channel: RealtimeChannel | null = null;
  let clientRef: SupabaseClient | null = null;
  let debounceTimer: number | null = null;
  let hideTimer: number | null = null;
  let disconnectGraceTimer: number | null = null;
  let lastSnapshot: LivePresenceSnapshot | null = null;
  const joinedAt = new Date().toISOString();

  const clearTimers = () => {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (disconnectGraceTimer !== null) {
      window.clearTimeout(disconnectGraceTimer);
      disconnectGraceTimer = null;
    }
  };

  const trackCurrent = async () => {
    if (disposed || !channel || !subscribed) return;
    try {
      // Strictly anonymous payload: mode + joined_at only (no name, no device_id, no location)
      await channel.track({
        mode: currentMode,
        joined_at: joinedAt,
      });
    } catch {
      // Ignore transient track failures; reconnect handler will re-track
    }
  };

  const scheduleEmit = () => {
    if (disposed || !channel) return;
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      if (disposed || !channel) return;
      const agg = aggregatePresenceState(
        channel.presenceState() as Record<string, Array<Record<string, unknown>>>
      );
      lastSnapshot = { ...agg, connected: subscribed };
      options.onUpdate(lastSnapshot);
    }, UI_DEBOUNCE_MS);
  };

  const handleVisibility = () => {
    if (disposed) return;
    if (document.hidden) {
      if (hideTimer === null) {
        hideTimer = window.setTimeout(() => {
          hideTimer = null;
          if (!disposed && channel && subscribed && document.hidden) {
            void channel.untrack().catch(() => {});
          }
        }, EXTENDED_HIDE_UNTRACK_MS);
      }
    } else {
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
      void trackCurrent();
    }
  };

  document.addEventListener('visibilitychange', handleVisibility);

  void getSupabaseClientAsync().then((client) => {
    if (disposed || !client) return;
    clientRef = client;

    const ch = client.channel(PRESENCE_CHANNEL_NAME, {
      config: {
        presence: { key: presenceKey },
      },
    });
    channel = ch;

    ch.on('presence', { event: 'sync' }, () => {
      scheduleEmit();
    });

    ch.subscribe((status) => {
      if (disposed || channel !== ch) return;
      if (status === 'SUBSCRIBED') {
        subscribed = true;
        if (disconnectGraceTimer !== null) {
          window.clearTimeout(disconnectGraceTimer);
          disconnectGraceTimer = null;
        }
        void trackCurrent();
        scheduleEmit();
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        subscribed = false;
        if (disconnectGraceTimer === null) {
          disconnectGraceTimer = window.setTimeout(() => {
            disconnectGraceTimer = null;
            if (!disposed && !subscribed) {
              lastSnapshot = null;
              options.onUpdate(null);
            }
          }, DISCONNECT_HIDE_GRACE_MS);
        }
      }
    });
  });

  return {
    setMode: (nextMode: PresenceMode) => {
      const normalized = normalizePresenceMode(nextMode);
      if (normalized === currentMode) return;
      currentMode = normalized;
      void trackCurrent();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      clearTimers();
      if (channel) {
        void channel.untrack().catch(() => {});
        void channel.unsubscribe().catch(() => {});
        if (clientRef) {
          void clientRef.removeChannel(channel).catch(() => {});
        }
        channel = null;
      }
    },
  };
}
