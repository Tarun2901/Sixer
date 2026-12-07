import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  Home,
  Infinity as InfinityIcon,
  Share2,
  Sparkles,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import { buildChallengeUrl } from '../engine/shareLinks';
import {
  DIFFICULTY_META,
  type ChallengePayload,
  type GameStateSnapshot,
  type MissedSixer,
  type MultiplayerPlayer,
  type PlayerStats,
} from '../types';

interface ScorecardModalProps {
  gameState: GameStateSnapshot;
  stats: PlayerStats;
  activeChallenge: ChallengePayload | null;
  roomPlayers: MultiplayerPlayer[];
  currentPlayerId: string;
  getMissedSixers: (ballIndex: number) => MissedSixer[];
  onPlayEndless: () => void;
  onGoHome: () => void;
  onClose: () => void;
}

const RANK_BADGE_STYLES: Record<string, string> = {
  'Sir Garfield Sobers Club': 'text-purple-300 border-purple-400/50 bg-purple-500/20',
  'World Class': 'text-amber-300 border-amber-400/40 bg-amber-500/15',
  Finisher: 'text-cyan-300 border-cyan-400/40 bg-cyan-500/15',
  Anchor: 'text-emerald-300 border-emerald-400/40 bg-emerald-500/15',
  Nightwatchman: 'text-slate-200 border-slate-400/30 bg-slate-500/15',
  Tailender: 'text-rose-300 border-rose-400/40 bg-rose-500/15',
};

export const ScorecardModal: React.FC<ScorecardModalProps> = ({
  gameState,
  stats,
  activeChallenge,
  roomPlayers,
  currentPlayerId,
  getMissedSixers,
  onPlayEndless,
  onGoHome,
  onClose,
}) => {
  const [expandedBall, setExpandedBall] = useState<number | null>(0);
  const [copied, setCopied] = useState(false);
  const [copiedChallenge, setCopiedChallenge] = useState(false);

  const { mode, difficulty, seed, overNumber, results, totalRuns, rankTitle, rankSubtitle, shareText } = gameState;
  const sixesCount = results.filter((r) => r.runs === 6).length;
  const strikeRate = results.length > 0 ? ((totalRuns / results.length) * 100).toFixed(1) : '0.0';
  const badgeStyle = RANK_BADGE_STYLES[rankTitle] ?? RANK_BADGE_STYLES.Nightwatchman;

  const challengeVerdict = useMemo(() => {
    if (!activeChallenge) return null;
    if (totalRuns > activeChallenge.rivalScore) {
      return {
        tag: 'WIN',
        label: `YOU WIN BY ${totalRuns - activeChallenge.rivalScore} RUNS!`,
        style: 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200',
      };
    }
    if (totalRuns < activeChallenge.rivalScore) {
      return {
        tag: 'LOSS',
        label: `RIVAL WINS BY ${activeChallenge.rivalScore - totalRuns} RUNS`,
        style: 'bg-rose-500/20 border-rose-400/55 text-rose-200',
      };
    }
    return {
      tag: 'TIE',
      label: `MATCH TIED (${totalRuns} - ${activeChallenge.rivalScore})`,
      style: 'bg-amber-500/20 border-amber-400/55 text-amber-200',
    };
  }, [activeChallenge, totalRuns]);

  const sortedPodium = useMemo(() => {
    if (roomPlayers.length === 0) return [];
    return [...roomPlayers].sort((a, b) => {
      const scoreA = a.balls.reduce((s, x) => s + x.runs, 0);
      const scoreB = b.balls.reduce((s, x) => s + x.runs, 0);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return b.balls.length - a.balls.length;
    });
  }, [roomPlayers]);

  const sixRunGemsByBall = useMemo(() => {
    return results.map((_, idx) => getMissedSixers(idx));
  }, [results, getMissedSixers]);

  const copyText = async (text: string, setFlag: React.Dispatch<React.SetStateAction<boolean>>) => {
    try {
      await navigator.clipboard.writeText(text);
      setFlag(true);
      window.setTimeout(() => setFlag(false), 2600);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setFlag(true);
      window.setTimeout(() => setFlag(false), 2600);
    }
  };

  const handleShare = () => copyText(shareText, setCopied);

  const handleChallengeFriend = () => {
    const challengeUrl = buildChallengeUrl({
      seed,
      diff: difficulty,
      rivalScore: totalRuns,
      rivalBalls: results.map((r) => r.runs),
    });
    copyText(challengeUrl, setCopiedChallenge);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        transition={{ type: 'spring', stiffness: 340, damping: 28 }}
        className="glass-panel w-full max-w-2xl max-h-[90dvh] rounded-3xl border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 sm:px-7 sm:py-5 border-b border-white/10 flex items-start justify-between gap-4 bg-gradient-to-r from-emerald-500/10 via-cyan-500/5 to-purple-500/10">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono-tabular uppercase tracking-widest text-slate-400">
              <span>
                {mode === 'DAILY_OVER'
                  ? `Daily Over #${overNumber}`
                  : `Endless Nets (${DIFFICULTY_META[difficulty].label})`}
              </span>
              <span>&bull;</span>
              <span>Innings Summary</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-1.5">
              <div className="font-mono-tabular text-3xl sm:text-4xl font-bold text-white">
                {totalRuns}
                <span className="text-lg text-slate-400 font-medium"> / 36</span>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${badgeStyle}`}
              >
                <Award className="w-3.5 h-3.5" />
                {rankTitle}
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-1">{rankSubtitle}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
            aria-label="Close scorecard"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5 px-5 py-3 sm:px-7 bg-slate-900/50 border-b border-white/10">
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2 text-center">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Strike Rate</div>
            <div className="font-mono-tabular text-base font-bold text-cyan-300">{strikeRate}</div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2 text-center">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Sixes Hit</div>
            <div className="font-mono-tabular text-base font-bold text-purple-300">{sixesCount}</div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2 text-center">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center justify-center gap-1">
              <Flame className="w-3 h-3 text-amber-400" />
              Daily Streak
            </div>
            <div className="font-mono-tabular text-base font-bold text-amber-300">
              {stats.currentDailyStreak}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-7 space-y-2.5">
          {activeChallenge && challengeVerdict && (
            <div className={`rounded-2xl border p-4 mb-2 ${challengeVerdict.style}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2 font-display font-bold text-sm">
                  <Swords className="w-4 h-4" />
                  <span>{challengeVerdict.tag}: {challengeVerdict.label}</span>
                </div>
                <span className="font-mono-tabular text-xs">
                  You <strong>{totalRuns}</strong> vs Rival <strong>{activeChallenge.rivalScore}</strong>
                </span>
              </div>

              <div className="grid grid-cols-6 gap-1.5 text-center">
                {Array.from({ length: 6 }).map((_, idx) => {
                  const yours = results[idx]?.runs ?? 0;
                  const rival = activeChallenge.rivalBalls[idx] ?? 0;
                  return (
                    <div
                      key={idx}
                      className="rounded-xl bg-black/30 border border-white/10 py-1.5 px-1 text-[11px] font-mono-tabular"
                    >
                      <div className="text-[9px] text-slate-400">B{idx + 1}</div>
                      <div className="text-white font-bold">{yours === 0 ? 'W' : yours}</div>
                      <div className="text-[10px] text-slate-400">
                        vs {rival === 0 ? 'W' : rival}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {sortedPodium.length > 0 && (
            <div className="rounded-2xl bg-cyan-500/10 border border-cyan-400/35 p-4 mb-2">
              <div className="flex items-center gap-2 text-xs font-display font-bold uppercase tracking-wider text-cyan-200 mb-2.5">
                <Trophy className="w-4 h-4 text-amber-300" />
                <span>Multiplayer Podium</span>
              </div>
              <div className="space-y-1.5">
                {sortedPodium.map((player, rankIdx) => {
                  const pScore = player.balls.reduce((s, b) => s + b.runs, 0);
                  const isSelf = player.playerId === currentPlayerId;
                  return (
                    <div
                      key={player.playerId}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs ${
                        isSelf
                          ? 'bg-cyan-500/15 border-cyan-400/45 text-white'
                          : 'bg-slate-900/75 border-white/10 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono-tabular font-bold text-amber-300">
                          #{rankIdx + 1}
                        </span>
                        <span className="font-semibold">
                          {player.displayName} {isSelf ? '(You)' : ''}
                        </span>
                      </div>
                      <div className="font-mono-tabular">
                        <strong className="text-white">{pScore}</strong> / 36{' '}
                        <span className="text-[10px] text-slate-400">
                          ({player.balls.length}/6)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1">
            Tap any ball to inspect 6-run (&ldquo;Out of the Park&rdquo;) answers
          </div>

          {results.map((r, idx) => {
            const isExpanded = expandedBall === idx;
            const gems = sixRunGemsByBall[idx] ?? [];

            return (
              <div
                key={`${r.questionId}-${idx}`}
                className="rounded-2xl bg-slate-900/75 border border-white/10 overflow-hidden transition-colors hover:border-white/20"
              >
                <button
                  type="button"
                  onClick={() => setExpandedBall(isExpanded ? null : idx)}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-full shrink-0 flex items-center justify-center font-mono-tabular text-xs font-bold border ${
                        r.runs === 6
                          ? 'bg-purple-500/25 border-purple-400/70 text-purple-200'
                          : r.runs === 4
                            ? 'bg-amber-500/25 border-amber-400/70 text-amber-200'
                            : r.runs === 0
                              ? 'bg-rose-500/20 border-rose-400/60 text-rose-300'
                              : 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                      }`}
                    >
                      {r.runs === 0 ? 'W' : `+${r.runs}`}
                    </span>

                    <div className="min-w-0">
                      <div className="text-xs text-slate-400 truncate">{r.prompt}</div>
                      <div className="text-sm font-semibold text-white truncate">
                        {r.canonicalName || 'Clean Bowled (0 Runs)'}{' '}
                        <span className="text-xs font-normal text-slate-400">
                          &bull; {r.tierLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>

                {isExpanded && (
                  <div className="px-4 pb-3.5 pt-1 border-t border-white/[0.06] bg-black/25 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-purple-300">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Sample 6-Run Answers (Out of the Park)</span>
                    </div>
                    <div className="space-y-1.5">
                      {gems.map((gem) => (
                        <div
                          key={gem.entityId}
                          className="rounded-xl bg-purple-500/10 border border-purple-400/25 px-3 py-2"
                        >
                          <div className="text-xs font-semibold text-purple-200">
                            {gem.canonicalName}
                          </div>
                          <div className="text-[11px] text-slate-300 leading-snug mt-0.5">
                            {gem.fact}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="px-5 py-4 sm:px-7 border-t border-white/10 bg-slate-950/60 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={handleShare}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-display font-bold text-xs sm:text-sm bg-gradient-to-r from-purple-500 via-fuchsia-500 to-amber-400 text-white hover:brightness-110 shadow-[0_0_24px_rgba(168,85,247,0.4)] transition cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
            <span>{copied ? 'Copied Scorecard!' : 'Share Result'}</span>
          </button>

          {mode === 'ENDLESS_NETS' && (
            <button
              type="button"
              onClick={handleChallengeFriend}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-display font-bold text-xs sm:text-sm bg-amber-500/20 text-amber-200 border border-amber-400/50 hover:bg-amber-500/30 transition cursor-pointer"
            >
              {copiedChallenge ? <Check className="w-4 h-4" /> : <Swords className="w-4 h-4" />}
              <span>{copiedChallenge ? 'Copied 1v1 Link!' : 'Challenge a Friend (1v1)'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onPlayEndless}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-display font-semibold text-xs sm:text-sm bg-cyan-500/20 text-cyan-200 border border-cyan-400/45 hover:bg-cyan-500/30 transition cursor-pointer"
          >
            <InfinityIcon className="w-4 h-4" />
            <span>{mode === 'DAILY_OVER' ? 'Play Endless Nets' : 'New Endless Over'}</span>
          </button>

          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl font-display font-semibold text-xs sm:text-sm bg-white/5 text-slate-200 border border-white/15 hover:bg-white/10 transition cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Pavilion</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
};
