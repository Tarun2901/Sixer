import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  Copy,
  Crown,
  LogOut,
  Play,
  Plus,
  Radio,
  Users,
  X,
} from 'lucide-react';
import { buildRoomInviteUrl, normalizeRoomCode } from '../engine/shareLinks';
import { DIFFICULTY_META, type DifficultyMode, type MultiplayerPlayer } from '../types';

interface MultiplayerModalProps {
  supabaseConfigured: boolean;
  displayName: string;
  onDisplayNameChange: (name: string) => void;
  activeRoomCode: string | null;
  isHost: boolean;
  connectionStatus: 'idle' | 'connecting' | 'connected' | 'error';
  connectionError: string | null;
  players: MultiplayerPlayer[];
  initialJoinCode: string | null;
  selectedDifficulty: DifficultyMode;
  onSelectDifficulty: (diff: DifficultyMode) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  supabaseConfigured,
  displayName,
  onDisplayNameChange,
  activeRoomCode,
  isHost,
  connectionStatus,
  connectionError,
  players,
  initialJoinCode,
  selectedDifficulty,
  onSelectDifficulty,
  onCreateRoom,
  onJoinRoom,
  onStartMatch,
  onLeaveRoom,
  onClose,
}) => {
  const [joinCode, setJoinCode] = useState<string>(initialJoinCode ?? '');
  const [copiedInvite, setCopiedInvite] = useState(false);

  const handleCopyInvite = async () => {
    if (!activeRoomCode) return;
    const url = buildRoomInviteUrl(activeRoomCode);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2400);
    } catch {
      const el = document.createElement('textarea');
      el.value = url;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2400);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        className="glass-panel w-full max-w-lg max-h-[88dvh] rounded-3xl border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-tight">
                Live Party Room
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                2 to 6 players synced via Supabase Realtime (No login)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer shrink-0"
            aria-label="Close multiplayer lobby"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 min-h-0">

        {!supabaseConfigured ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-amber-500/10 border border-amber-400/35 p-4 text-xs sm:text-sm text-amber-100 leading-relaxed flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <div className="font-semibold text-amber-200">
                  Supabase Realtime Is Not Configured
                </div>
                <p className="text-slate-300 text-xs">
                  Daily Over, Endless Nets, and asynchronous{' '}
                  <strong className="text-white">Super Over 1v1</strong> challenge links remain
                  100% playable offline. To enable live multiplayer party rooms, add{' '}
                  <code className="px-1 py-0.5 rounded bg-black/40 text-cyan-300">
                    VITE_SUPABASE_URL
                  </code>{' '}
                  and{' '}
                  <code className="px-1 py-0.5 rounded bg-black/40 text-cyan-300">
                    VITE_SUPABASE_ANON_KEY
                  </code>{' '}
                  to your environment (or GitHub Actions repository variables) and rebuild.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl font-display font-bold text-sm bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 hover:brightness-110 transition cursor-pointer"
            >
              Return to Match
            </button>
          </div>
        ) : !activeRoomCode ? (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="sixer-display-name"
                className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1.5"
              >
                Your Display Name
              </label>
              <input
                id="sixer-display-name"
                type="text"
                maxLength={18}
                value={displayName}
                onChange={(e) => onDisplayNameChange(e.target.value)}
                placeholder="Enter name (e.g. KohliFan99)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/85 border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="rounded-2xl bg-slate-900/65 border border-white/10 p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="text-sm font-display font-bold text-white">Host New Room</div>
                  <p className="text-xs text-slate-400 mt-1">
                    Pick match speed and invite up to 5 friends with a 4-character code.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onCreateRoom}
                  disabled={!displayName.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-display font-bold text-xs sm:text-sm bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 hover:brightness-110 disabled:opacity-45 cursor-pointer transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Room</span>
                </button>
              </div>

              <div className="rounded-2xl bg-slate-900/65 border border-white/10 p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="text-sm font-display font-bold text-white">Join Room</div>
                  <input
                    type="text"
                    maxLength={4}
                    value={joinCode}
                    onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                    placeholder="CODE (e.g. X7K2)"
                    aria-label="Room code"
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 font-mono-tabular uppercase tracking-widest text-sm text-center text-cyan-300 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/60"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onJoinRoom(normalizeRoomCode(joinCode))}
                  disabled={!displayName.trim() || normalizeRoomCode(joinCode).length !== 4}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-display font-bold text-xs sm:text-sm bg-purple-500/25 text-purple-200 border border-purple-400/45 hover:bg-purple-500/35 disabled:opacity-45 cursor-pointer transition"
                >
                  <Radio className="w-4 h-4" />
                  <span>Join Match</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl bg-slate-900/80 border border-cyan-400/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Room Code</div>
                <div className="font-mono-tabular text-2xl font-bold tracking-[0.2em] text-cyan-300">
                  {activeRoomCode}
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 text-white border border-white/15 cursor-pointer transition"
              >
                {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedInvite ? 'Invite Copied!' : 'Copy Invite Link'}</span>
              </button>
            </div>

            {connectionError && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2 text-xs text-rose-200">
                {connectionError}
              </div>
            )}

            <div>
              <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400 mb-2">
                <span>Squad Ready ({players.length}/6)</span>
                <span className="font-mono-tabular text-emerald-300">
                  {connectionStatus === 'connected' ? 'Synced Live' : 'Connecting...'}
                </span>
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {players.map((player) => (
                  <div
                    key={player.playerId}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs"
                  >
                    <div className="flex items-center gap-2 font-medium text-white">
                      {player.isHost && <Crown className="w-3.5 h-3.5 text-amber-400" />}
                      <span>{player.displayName}</span>
                    </div>
                    <span className="font-mono-tabular text-slate-400">
                      {player.balls.length > 0
                        ? `${player.balls.reduce((s, b) => s + b.runs, 0)} runs (${player.balls.length}/6)`
                        : player.isHost
                          ? 'Host'
                          : 'Ready'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {isHost ? (
              <div className="space-y-3 pt-1">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-1.5">
                    Select Room Speed
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['easy', 'medium', 'hard'] as DifficultyMode[]).map((diff) => {
                      const meta = DIFFICULTY_META[diff];
                      const active = selectedDifficulty === diff;
                      return (
                        <button
                          key={diff}
                          type="button"
                          onClick={() => onSelectDifficulty(diff)}
                          className={`px-2.5 py-2 rounded-xl border text-center transition cursor-pointer ${
                            active
                              ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                              : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white'
                          }`}
                        >
                          <div className="text-xs font-bold">{meta.label}</div>
                          <div className="text-[10px] font-mono-tabular opacity-80">
                            {meta.seconds}s
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onStartMatch}
                    disabled={connectionStatus !== 'connected'}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-display font-bold text-sm bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 hover:brightness-110 disabled:opacity-45 cursor-pointer transition"
                  >
                    <Play className="w-4 h-4" />
                    <span>Start Match</span>
                  </button>
                  <button
                    type="button"
                    onClick={onLeaveRoom}
                    className="inline-flex items-center gap-1.5 py-2.5 px-3.5 rounded-xl text-xs font-semibold bg-rose-500/15 text-rose-200 border border-rose-400/35 hover:bg-rose-500/25 cursor-pointer transition"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Leave</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="text-xs text-cyan-200 animate-pulse">
                  Waiting for host to start the 6-ball match...
                </div>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="inline-flex items-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold bg-rose-500/15 text-rose-200 border border-rose-400/35 hover:bg-rose-500/25 cursor-pointer transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Leave</span>
                </button>
              </div>
            )}
          </div>
        )}
        </div>
      </motion.div>
    </div>
  );
};
