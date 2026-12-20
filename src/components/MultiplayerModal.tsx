import React, { useState } from 'react';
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
} from 'lucide-react';
import {
  ROOM_CODE_LENGTH,
  buildRoomInviteUrl,
  normalizeRoomCode,
  sanitizeDisplayName,
  sanitizeDisplayNameInput,
} from '../engine/shareLinks';
import { ModalShell } from './ui/ModalShell';
import { CATEGORY_OPTIONS, DIFFICULTY_META, type CategoryFilter, type DifficultyMode, type MultiplayerPlayer } from '../types';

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
  selectedCategory: CategoryFilter;
  onSelectCategory: (cat: CategoryFilter) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onClose: () => void;
  roomSeed?: number | null;
  hostRoomConfig?: { difficulty: DifficultyMode; category: CategoryFilter } | null;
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
  selectedCategory,
  onSelectCategory,
  onCreateRoom,
  onJoinRoom,
  onStartMatch,
  onLeaveRoom,
  onClose,
  roomSeed = null,
  hostRoomConfig = null,
}) => {
  const [joinCode, setJoinCode] = useState<string>(initialJoinCode ?? '');
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const safeDisplayInput = sanitizeDisplayNameInput(displayName);
  const cleanDisplayName = sanitizeDisplayName(displayName);
  const activeError = localError || connectionError;

  const handleJoinClick = () => {
    const cleanCode = normalizeRoomCode(joinCode);
    if (!safeDisplayInput.trim()) {
      setLocalError('Enter your display name before joining a room.');
      return;
    }
    if (cleanCode.length !== ROOM_CODE_LENGTH) {
      setLocalError(`Enter a ${ROOM_CODE_LENGTH}-character room code.`);
      return;
    }
    setLocalError(null);
    onJoinRoom(cleanCode);
  };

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
    <ModalShell
      title="Live Party Room"
      subtitle="2–6 players synced live • Friendly-Trust honor mode (client-validated)"
      icon={<Users className="w-4 h-4 text-[#A78BFA]" />}
      closeLabel="Close multiplayer lobby"
      onClose={onClose}
    >
      {!supabaseConfigured ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/35 p-4 text-xs text-[#FDE68A] leading-relaxed flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-[#F59E0B] shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <div className="font-semibold text-[#F3F1EC]">
                Supabase Realtime Is Not Configured
              </div>
              <p className="text-[#9CA8B8]">
                Daily Over, Endless Nets, and asynchronous{' '}
                <strong className="text-[#F3F1EC]">Super Over 1v1</strong> challenge links remain
                100% playable offline. To enable live multiplayer party rooms, add{' '}
                <code className="px-1 py-0.5 rounded bg-black/40 text-[#F3F1EC]">
                  VITE_SUPABASE_URL
                </code>{' '}
                and{' '}
                <code className="px-1 py-0.5 rounded bg-black/40 text-[#F3F1EC]">
                  VITE_SUPABASE_ANON_KEY
                </code>{' '}
                to your environment (or GitHub Actions repository variables) and rebuild.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] py-2.5 rounded-xl font-display font-bold uppercase tracking-wider text-base bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] transition cursor-pointer"
          >
            Return to Match
          </button>
        </div>
      ) : !activeRoomCode ? (
        <div className="space-y-4">
          {activeError && (
            <div
              role="alert"
              className="rounded-xl bg-[#E11D48]/15 border border-[#E11D48]/45 px-3.5 py-2.5 text-xs text-[#FDA4AF] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-[#FB7185] shrink-0 mt-0.5" />
              <span>{activeError}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="sixer-display-name"
              className="block text-[11px] font-mono-tabular uppercase tracking-wider text-[#9CA8B8] mb-1.5"
            >
              Your Display Name
            </label>
            <input
              id="sixer-display-name"
              type="text"
              maxLength={18}
              value={safeDisplayInput}
              onChange={(e) => {
                setLocalError(null);
                onDisplayNameChange(sanitizeDisplayNameInput(e.target.value));
              }}
              placeholder="Enter name (e.g. KohliFan99)"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl broadcast-inset text-base sm:text-sm text-[#F3F1EC] placeholder:text-[#8292A6] focus:outline-none focus:border-[#22C55E]/70"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="rounded-xl broadcast-inset p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="text-sm font-display font-bold tracking-wide text-[#F3F1EC]">
                  HOST NEW ROOM
                </div>
                <p className="text-xs text-[#9CA8B8] mt-1">
                  Pick match speed and invite up to 5 friends with a 6-character code.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!cleanDisplayName.trim()) {
                    setLocalError('Enter your display name before hosting a room.');
                    return;
                  }
                  setLocalError(null);
                  onCreateRoom();
                }}
                disabled={!safeDisplayInput.trim()}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-display font-bold uppercase tracking-wider text-sm bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] disabled:opacity-45 cursor-pointer transition active:scale-[0.985]"
              >
                <Plus className="w-4 h-4" />
                <span>Create Room</span>
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleJoinClick();
              }}
              className="rounded-xl broadcast-inset p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="text-sm font-display font-bold tracking-wide text-[#F3F1EC]">
                  JOIN ROOM
                </div>
                <input
                  type="text"
                  maxLength={ROOM_CODE_LENGTH}
                  value={joinCode}
                  onChange={(e) => {
                    setLocalError(null);
                    setJoinCode(normalizeRoomCode(e.target.value));
                  }}
                  placeholder="CODE (e.g. X7K2P9)"
                  aria-label="Room code"
                  className="mt-2 w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#090C10] border border-white/12 font-mono-tabular uppercase tracking-widest text-base sm:text-sm text-center text-[#F3F1EC] placeholder:text-[#8292A6] focus:outline-none focus:border-[#8B5CF6]/70"
                />
              </div>
              <button
                type="submit"
                disabled={connectionStatus === 'connecting'}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-display font-bold uppercase tracking-wider text-sm bg-[#7C3AED] hover:bg-[#6D28D9] text-white disabled:opacity-45 cursor-pointer transition active:scale-[0.985]"
              >
                <Radio className="w-4 h-4" />
                <span>{connectionStatus === 'connecting' ? 'Joining...' : 'Join Match'}</span>
              </button>
            </form>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl broadcast-inset border border-[#8B5CF6]/40 px-4 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#9CA8B8]">
                    Room Code
                  </span>
                  {typeof roomSeed === 'number' && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono-tabular bg-[#161D27] border border-white/12 text-[#C4B5FD]">
                      Seed #{roomSeed}
                    </span>
                  )}
                </div>
                <div className="font-mono-tabular text-2xl font-bold tracking-[0.2em] text-[#DDD6FE]">
                  {activeRoomCode}
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopyInvite}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#161D27] hover:bg-[#1D2633] text-[#F3F1EC] border border-white/12 cursor-pointer transition"
              >
                {copiedInvite ? (
                  <Check className="w-3.5 h-3.5 text-[#22C55E]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedInvite ? 'Invite Copied!' : 'Copy Invite Link'}</span>
              </button>
            </div>

            <input
              type="text"
              readOnly
              value={buildRoomInviteUrl(activeRoomCode)}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Room invite link"
              className="w-full px-3 py-1.5 rounded-lg bg-[#090C10]/80 border border-white/10 font-mono-tabular text-[11px] text-[#9CA8B8] focus:outline-none focus:border-[#8B5CF6]/60"
            />
          </div>

          {connectionError && (
            <div
              role="alert"
              className="rounded-xl bg-[#E11D48]/15 border border-[#E11D48]/40 px-3 py-2 text-xs text-[#FDA4AF]"
            >
              {connectionError}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between text-[11px] font-mono-tabular uppercase tracking-wider text-[#9CA8B8] mb-2">
              <span>Squad Ready ({players.length}/6)</span>
              <span className="text-[#4ADE80]">
                {connectionStatus === 'connected' ? 'Synced Live' : 'Connecting...'}
              </span>
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {players.map((player) => (
                <div
                  key={player.playerId}
                  className="flex items-center justify-between px-3 py-2 rounded-xl broadcast-inset text-xs"
                >
                  <div className="flex items-center gap-2 font-medium text-[#F3F1EC]">
                    {player.isHost && <Crown className="w-3.5 h-3.5 text-[#F59E0B]" />}
                    <span>{sanitizeDisplayName(player.displayName)}</span>
                  </div>
                  <span className="font-mono-tabular text-[#9CA8B8]">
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
                <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#9CA8B8] mb-1.5">
                  Select Room Speed
                </div>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl broadcast-inset">
                  {(['easy', 'medium', 'hard'] as DifficultyMode[]).map((diff) => {
                    const meta = DIFFICULTY_META[diff];
                    const active = selectedDifficulty === diff;
                    return (
                      <button
                        key={diff}
                        type="button"
                        onClick={() => onSelectDifficulty(diff)}
                        className={`px-2 py-1.5 rounded-lg border text-center transition cursor-pointer ${
                          active
                            ? 'bg-[#161D27] border-white/20 text-[#F3F1EC]'
                            : 'bg-transparent border-transparent text-[#8292A6] hover:text-[#9CA8B8]'
                        }`}
                      >
                        <div className="text-xs font-semibold">{meta.label}</div>
                        <div className="text-[10px] font-mono-tabular opacity-80">
                          {meta.seconds}s
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#9CA8B8] mb-1.5">
                  Topic Pack
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORY_OPTIONS.map((opt) => {
                    const active = selectedCategory === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSelectCategory(opt.id)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-[#161D27] border-[#8B5CF6]/55 text-[#DDD6FE]'
                            : 'broadcast-inset text-[#8292A6] hover:text-[#9CA8B8]'
                        }`}
                      >
                        {opt.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onStartMatch}
                    disabled={connectionStatus !== 'connected' || players.length < 2}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-display font-bold uppercase tracking-wider text-base bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition active:scale-[0.985]"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Start Match</span>
                  </button>
                  <button
                    type="button"
                    onClick={onLeaveRoom}
                    className="min-h-[44px] inline-flex items-center gap-1.5 py-2.5 px-3.5 rounded-xl text-xs font-semibold bg-[#E11D48]/15 text-[#FDA4AF] border border-[#E11D48]/35 hover:bg-[#E11D48]/25 cursor-pointer transition"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Leave</span>
                  </button>
                </div>
                {players.length < 2 && (
                  <p className="text-[11px] font-mono-tabular text-[#FCD34D] text-center">
                    Need 2–6 players in the room to start
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              {hostRoomConfig && (
                <div className="px-3 py-2 rounded-xl broadcast-inset text-xs font-mono-tabular text-[#9CA8B8] flex flex-wrap items-center justify-between gap-2">
                  <span>Host Settings:</span>
                  <span className="text-[#F3F1EC] font-semibold">
                    {DIFFICULTY_META[hostRoomConfig.difficulty].label} ({DIFFICULTY_META[hostRoomConfig.difficulty].seconds}s) &bull;{' '}
                    {CATEGORY_OPTIONS.find((c) => c.id === hostRoomConfig.category)?.shortLabel ??
                      'All'}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs text-[#9CA8B8] animate-pulse">
                  {connectionStatus === 'connected'
                    ? 'Waiting for host to start the 6-ball match...'
                    : 'Checking room code and host availability...'}
                </div>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="min-h-[44px] inline-flex items-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold bg-[#E11D48]/15 text-[#FDA4AF] border border-[#E11D48]/35 hover:bg-[#E11D48]/25 cursor-pointer transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Leave</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
};
