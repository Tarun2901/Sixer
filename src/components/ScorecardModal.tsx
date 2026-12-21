import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  Globe,
  History,
  Home,
  ImageDown,
  Infinity as InfinityIcon,
  Layers,
  RotateCcw,
  Share2,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { downloadScorecardPng, generateScorecardPngBlob } from '../engine/scorecardImage';
import { buildChallengeUrl, sanitizeDisplayName } from '../engine/shareLinks';
import { ModalShell } from './ui/ModalShell';
import {
  DIFFICULTY_META,
  type CategoryFilter,
  type ChallengePayload,
  type DailyLeaderboardData,
  type DifficultyMode,
  type GameStateSnapshot,
  type MissedSixer,
  type MultiplayerPlayer,
  type PlayerStats,
  type RewardCardRecord,
} from '../types';

interface ScorecardModalProps {
  gameState: GameStateSnapshot;
  stats: PlayerStats;
  isArchiveDaily: boolean;
  dailyLeaderboard: DailyLeaderboardData | null;
  leaderboardLoading: boolean;
  activeChallenge: ChallengePayload | null;
  activeRoomCode: string | null;
  isRoomHost: boolean;
  roomPlayers: MultiplayerPlayer[];
  currentPlayerId: string;
  getMissedSixers: (ballIndex: number) => MissedSixer[];
  onPlayEndless: () => void;
  onOpenArchive: () => void;
  onHostRematch: () => void;
  onOpenMultiplayer: () => void;
  onGoHome: () => void;
  onClose: () => void;
  onReplaySeed?: (seed: number, diff: DifficultyMode, cat: CategoryFilter) => void;
  onDomMountChange?: (mounted: boolean) => void;
  earnedCard?: RewardCardRecord | null;
  cardStatusNote?: string | null;
  onOpenEarnedCard?: () => void;
}

const RANK_BADGE_STYLES: Record<string, string> = {
  'Sir Garfield Sobers Club': 'text-[#DDD6FE] border-[#8B5CF6]/55 bg-[#8B5CF6]/18',
  'World Class': 'text-[#FCD34D] border-[#F59E0B]/50 bg-[#F59E0B]/15',
  Finisher: 'text-[#7DD3FC] border-[#38BDF8]/45 bg-[#38BDF8]/15',
  Anchor: 'text-[#86EFAC] border-[#22C55E]/45 bg-[#22C55E]/15',
  Nightwatchman: 'text-[#F3F1EC] border-white/20 bg-[#161D27]',
  Tailender: 'text-[#FDA4AF] border-[#E11D48]/45 bg-[#E11D48]/15',
};

export const ScorecardModal: React.FC<ScorecardModalProps> = ({
  gameState,
  stats,
  isArchiveDaily,
  dailyLeaderboard,
  leaderboardLoading,
  activeChallenge,
  activeRoomCode,
  isRoomHost,
  roomPlayers,
  currentPlayerId,
  getMissedSixers,
  onPlayEndless,
  onOpenArchive,
  onHostRematch,
  onOpenMultiplayer,
  onGoHome,
  onClose,
  onReplaySeed,
  onDomMountChange,
  earnedCard = null,
  cardStatusNote = null,
  onOpenEarnedCard,
}) => {
  const [expandedBall, setExpandedBall] = useState<number | null>(null);
  const [showSharePreview, setShowSharePreview] = useState(false);
  const [pngPreviewUrl, setPngPreviewUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedChallenge, setCopiedChallenge] = useState(false);
  const [savedPng, setSavedPng] = useState(false);
  const [savingPng, setSavingPng] = useState(false);

  useEffect(() => {
    onDomMountChange?.(true);
    return () => onDomMountChange?.(false);
  }, [onDomMountChange]);

  useEffect(() => {
    if (!showSharePreview) {
      setPngPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    let cancelled = false;
    let generatedUrl: string | null = null;
    void generateScorecardPngBlob(gameState, stats, {
      isArchiveDaily,
      includeAnswers: false,
    }).then((blob) => {
      if (cancelled || !blob) return;
      generatedUrl = URL.createObjectURL(blob);
      setPngPreviewUrl((prev) => {
        if (prev && prev !== generatedUrl) URL.revokeObjectURL(prev);
        return generatedUrl;
      });
    });

    return () => {
      cancelled = true;
      if (generatedUrl) URL.revokeObjectURL(generatedUrl);
    };
  }, [showSharePreview, gameState, stats, isArchiveDaily]);

  const {
    mode,
    difficulty,
    categoryFilter,
    seed,
    overNumber,
    results,
    totalRuns,
    rankTitle,
    rankSubtitle,
    shareText,
  } = gameState;
  const sixesCount = results.filter((r) => r.runs === 6).length;
  const strikeRate = results.length > 0 ? ((totalRuns / results.length) * 100).toFixed(1) : '0.0';
  const badgeStyle = RANK_BADGE_STYLES[rankTitle] ?? RANK_BADGE_STYLES.Nightwatchman;

  const challengeVerdict = useMemo(() => {
    if (!activeChallenge) return null;
    if (totalRuns > activeChallenge.rivalScore) {
      return {
        tag: 'WIN',
        label: `YOU WIN BY ${totalRuns - activeChallenge.rivalScore} RUNS!`,
        style: 'bg-[#22C55E]/12 border-[#22C55E]/45 text-[#86EFAC]',
      };
    }
    if (totalRuns < activeChallenge.rivalScore) {
      return {
        tag: 'LOSS',
        label: `RIVAL WINS BY ${activeChallenge.rivalScore - totalRuns} RUNS`,
        style: 'bg-[#E11D48]/12 border-[#E11D48]/45 text-[#FDA4AF]',
      };
    }
    return {
      tag: 'TIE',
      label: `MATCH TIED (${totalRuns} - ${activeChallenge.rivalScore})`,
      style: 'bg-[#F59E0B]/12 border-[#F59E0B]/45 text-[#FCD34D]',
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

  const percentileSummary = useMemo(() => {
    if (!dailyLeaderboard || dailyLeaderboard.totalPlayers <= 0 || dailyLeaderboard.percentile === null) {
      return null;
    }
    if (dailyLeaderboard.totalPlayers === 1) {
      return `Ranked #1 of 1 batter today`;
    }
    return `Better than ${dailyLeaderboard.percentile}% of today's ${dailyLeaderboard.totalPlayers} batters (Rank #${dailyLeaderboard.rank ?? 1})`;
  }, [dailyLeaderboard]);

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

  const challengeUrl = useMemo(() => {
    if (mode !== 'ENDLESS_NETS') return null;
    return buildChallengeUrl({
      seed,
      diff: difficulty,
      cat: categoryFilter,
      rivalScore: totalRuns,
      rivalBalls: results.map((r) => r.runs),
    });
  }, [mode, seed, difficulty, categoryFilter, totalRuns, results]);

  const handleShare = () => copyText(shareText, setCopied);

  const handleChallengeFriend = () => {
    if (!challengeUrl) return;
    copyText(challengeUrl, setCopiedChallenge);
  };

  const handleDownloadPng = async () => {
    if (savingPng) return;
    setSavingPng(true);
    try {
      const ok = await downloadScorecardPng(gameState, stats, {
        isArchiveDaily,
        percentileText: percentileSummary,
      });
      if (ok) {
        setSavedPng(true);
        window.setTimeout(() => setSavedPng(false), 2600);
      }
    } finally {
      setSavingPng(false);
    }
  };

  const eyebrowLabel = activeRoomCode
    ? `Party Match • Room ${activeRoomCode} (${DIFFICULTY_META[difficulty].label}${
        categoryFilter !== 'all' ? ` • ${categoryFilter}` : ''
      }) • Innings Summary`
    : mode === 'DAILY_OVER'
      ? isArchiveDaily
        ? `Daily Over #${overNumber} (Archive • Practice) • Innings Summary`
        : `Daily Over #${overNumber} • Innings Summary`
      : `Endless Nets (${DIFFICULTY_META[difficulty].label}${
          categoryFilter !== 'all' ? ` • ${categoryFilter}` : ''
        }) • Innings Summary`;

  return (
    <ModalShell
      maxWidthClass="max-w-2xl"
      eyebrow={eyebrowLabel}
      title={`${totalRuns} / 36`}
      subtitle={rankSubtitle}
      headerExtra={
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold border ${badgeStyle}`}
          >
            <Award className="w-3.5 h-3.5" />
            {rankTitle}
          </span>
          {isArchiveDaily && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-mono-tabular bg-[#22C55E]/10 border border-[#22C55E]/35 text-[#86EFAC]">
              Practice Mode • Streak Safe
            </span>
          )}
          {(mode === 'ENDLESS_NETS' || Boolean(activeRoomCode)) && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-mono-tabular bg-[#161D27] border border-white/12 text-[#9CA8B8]">
              Seed #{seed}
            </span>
          )}
        </div>
      }
      closeLabel="Close scorecard"
      onClose={onClose}
      footer={
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-between gap-2">
          <button
            type="button"
            onClick={handleShare}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-xs sm:text-[13px] bg-[#7C3AED] hover:bg-[#6D28D9] text-white transition cursor-pointer active:scale-[0.985] whitespace-nowrap"
          >
            {copied ? <Check className="w-4 h-4 shrink-0" /> : <Share2 className="w-4 h-4 shrink-0" />}
            <span>{copied ? 'Copied!' : 'Share Text'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={savingPng}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-xs sm:text-[13px] bg-[#161D27] hover:bg-[#1D2633] text-[#F3F1EC] border border-white/15 transition cursor-pointer active:scale-[0.985] whitespace-nowrap disabled:opacity-50"
          >
            {savedPng ? (
              <Check className="w-4 h-4 text-[#22C55E] shrink-0" />
            ) : (
              <ImageDown className="w-4 h-4 text-[#9CA8B8] shrink-0" />
            )}
            <span>{savedPng ? 'Saved PNG!' : 'Save PNG'}</span>
          </button>

          {mode === 'ENDLESS_NETS' && !activeRoomCode && (
            <button
              type="button"
              onClick={handleChallengeFriend}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-xs sm:text-[13px] bg-[#F59E0B]/15 text-[#FCD34D] border border-[#F59E0B]/45 hover:bg-[#F59E0B]/25 transition cursor-pointer active:scale-[0.985] whitespace-nowrap"
            >
              {copiedChallenge ? <Check className="w-4 h-4 shrink-0" /> : <Swords className="w-4 h-4 shrink-0" />}
              <span>{copiedChallenge ? 'Copied Link!' : '1v1 Challenge'}</span>
            </button>
          )}

          {mode === 'ENDLESS_NETS' && !activeRoomCode && onReplaySeed && (
            <button
              type="button"
              onClick={() => onReplaySeed(seed, difficulty, categoryFilter)}
              title={`Replay identical prompts (Seed #${seed})`}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-xs sm:text-[13px] bg-[#161D27] hover:bg-[#1D2633] text-[#F3F1EC] border border-white/15 transition cursor-pointer active:scale-[0.985] whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4 text-[#4ADE80] shrink-0" />
              <span>Replay Seed</span>
            </button>
          )}

          {mode === 'DAILY_OVER' && (
            <button
              type="button"
              onClick={onOpenArchive}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl font-display font-semibold uppercase tracking-wider text-xs sm:text-[13px] bg-[#161D27] text-[#F3F1EC] border border-white/12 hover:bg-[#1D2633] transition cursor-pointer whitespace-nowrap"
            >
              <History className="w-4 h-4 text-[#22C55E] shrink-0" />
              <span>Archive</span>
            </button>
          )}

          {activeRoomCode ? (
            isRoomHost ? (
              <button
                type="button"
                onClick={onHostRematch}
                title={`Rematch Same Prompts (Seed #${seed})`}
                className="col-span-2 sm:col-span-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-xs sm:text-[13px] bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] transition cursor-pointer active:scale-[0.985]"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Rematch Same Prompts (Seed #{seed})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenMultiplayer}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-xs sm:text-[13px] bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] transition cursor-pointer active:scale-[0.985] whitespace-nowrap"
              >
                <Users className="w-4 h-4 shrink-0" />
                <span>Room {activeRoomCode}</span>
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={onPlayEndless}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl font-display font-bold uppercase tracking-wider text-xs sm:text-[13px] bg-[#22C55E] hover:bg-[#16A34A] text-[#090C10] transition cursor-pointer active:scale-[0.985] whitespace-nowrap"
            >
              <InfinityIcon className="w-4 h-4 shrink-0" />
              <span>{mode === 'DAILY_OVER' ? 'Play Endless Nets' : 'New Endless Over'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onGoHome}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl font-display font-semibold uppercase tracking-wider text-xs sm:text-[13px] bg-[#161D27] text-[#F3F1EC] border border-white/12 hover:bg-[#1D2633] transition cursor-pointer whitespace-nowrap"
          >
            <Home className="w-4 h-4 shrink-0" />
            <span>Pavilion</span>
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        {earnedCard && onOpenEarnedCard && (
          <div className="rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/40 px-3.5 py-2.5 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Layers className="w-4 h-4 text-[#F59E0B] shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#FCD34D]">
                  Reward Card Unlocked
                </div>
                <div className="text-xs font-semibold text-[#F3F1EC] whitespace-normal break-words leading-snug">
                  {earnedCard.serialCode} &bull; {earnedCard.archetypeTitle}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenEarnedCard}
              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-display font-bold uppercase tracking-wider bg-[#F59E0B] hover:bg-[#D97706] text-[#090C10] cursor-pointer shrink-0"
            >
              Reveal Card
            </button>
          </div>
        )}

        {!earnedCard && cardStatusNote && (
          <div
            data-testid="scorecard-card-status-note"
            className="rounded-xl bg-[#161D27] border border-white/12 px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#CBD5E1] leading-snug"
          >
            <Layers className="w-4 h-4 text-[#9CA8B8] shrink-0" />
            <span>{cardStatusNote}</span>
          </div>
        )}

        {/* Innings Telemetry Row */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl broadcast-inset px-3 py-2 text-center">
            <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#8292A6]">
              Strike Rate
            </div>
            <div className="font-mono-tabular text-base font-bold text-[#F3F1EC]">{strikeRate}</div>
          </div>
          <div className="rounded-xl broadcast-inset px-3 py-2 text-center">
            <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#8292A6]">
              Sixes Hit
            </div>
            <div className="font-mono-tabular text-base font-bold text-[#DDD6FE]">
              {sixesCount}
            </div>
          </div>
          <div className="rounded-xl broadcast-inset px-3 py-2 text-center">
            <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#8292A6] flex items-center justify-center gap-1">
              <Flame className="w-3 h-3 text-[#F59E0B]" />
              Daily Streak
            </div>
            <div className="font-mono-tabular text-base font-bold text-[#FCD34D]">
              {stats.currentDailyStreak}
            </div>
          </div>
        </div>

        {/* Collapsible Spoiler-Free Share Preview */}
        <div className="rounded-xl broadcast-inset border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowSharePreview((prev) => !prev)}
            aria-expanded={showSharePreview}
            className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-[#F3F1EC] hover:bg-[#161D27]/60 transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Share2 className="w-3.5 h-3.5 text-[#A78BFA]" />
              <span>Preview Share Text &amp; Card PNG</span>
            </span>
            {showSharePreview ? (
              <ChevronUp className="w-4 h-4 text-[#8292A6]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#8292A6]" />
            )}
          </button>

          {showSharePreview && (
            <div className="px-3.5 pb-3.5 pt-2 border-t border-white/[0.06] space-y-2.5">
              <pre className="text-[11px] font-mono-tabular text-[#F3F1EC] whitespace-pre-wrap break-words rounded-lg bg-[#090C10] border border-white/10 p-3">
                {shareText}
              </pre>
              {pngPreviewUrl && (
                <div className="space-y-1">
                  <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#9CA8B8]">
                    Spoiler-Free PNG Preview (answer names hidden)
                  </div>
                  <img
                    src={pngPreviewUrl}
                    alt="Spoiler-free scorecard PNG preview"
                    className="w-full rounded-lg border border-white/10"
                  />
                </div>
              )}
              {challengeUrl && (
                <div className="space-y-1">
                  <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#FCD34D]">
                    1v1 Challenge Link (Seed #{seed})
                  </div>
                  <input
                    type="text"
                    readOnly
                    value={challengeUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="1v1 Challenge URL"
                    className="w-full px-3 py-1.5 rounded-lg bg-[#090C10] border border-white/10 font-mono-tabular text-[11px] text-[#9CA8B8] focus:outline-none focus:border-[#F59E0B]/60"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Today's Community Friendly-Trust Daily Standings */}
        {mode === 'DAILY_OVER' && !isArchiveDaily && (leaderboardLoading || dailyLeaderboard) && (
          <div className="rounded-xl broadcast-inset border border-[#22C55E]/30 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-display font-bold uppercase tracking-wider text-[#86EFAC]">
                  <Globe className="w-4 h-4 text-[#22C55E]" />
                  <span>Community Daily Standings (Friendly Trust)</span>
                </div>
                <p className="text-[10px] text-[#8292A6] mt-0.5">
                  Honor-system daily board &bull; scores validated within bounds per device
                </p>
              </div>
              {leaderboardLoading ? (
                <span className="text-[11px] font-mono-tabular text-[#9CA8B8]">Syncing...</span>
              ) : percentileSummary ? (
                <span className="text-[11px] font-mono-tabular font-semibold text-[#4ADE80]">
                  {percentileSummary}
                </span>
              ) : null}
            </div>

            {dailyLeaderboard && dailyLeaderboard.leaderboard.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {dailyLeaderboard.leaderboard.map((row, idx) => {
                  const isYou = row.isMe;
                  return (
                    <div
                      key={`${row.displayName}-${idx}`}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-[11px] ${
                        isYou
                          ? 'bg-[#22C55E]/12 border-[#22C55E]/45 text-[#F3F1EC]'
                          : 'bg-[#090C10]/55 border-white/8 text-[#9CA8B8]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono-tabular font-bold text-[#F59E0B]">
                          #{idx + 1}
                        </span>
                        <span className="truncate font-medium">
                          {sanitizeDisplayName(row.displayName)} {isYou ? '(You)' : ''}
                        </span>
                      </div>
                      <span className="font-mono-tabular font-bold text-[#F3F1EC] shrink-0">
                        {row.totalRuns}/36
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeChallenge && challengeVerdict && (
          <div className={`rounded-xl border p-4 ${challengeVerdict.style}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 font-display font-bold tracking-wide text-base">
                <Swords className="w-4 h-4" />
                <span>
                  {challengeVerdict.tag}: {challengeVerdict.label}
                </span>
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
                    className="rounded-lg bg-[#090C10]/60 border border-white/10 py-1.5 px-1 text-[11px] font-mono-tabular"
                  >
                    <div className="text-[9px] text-[#8292A6]">B{idx + 1}</div>
                    <div className="text-[#F3F1EC] font-bold">{yours === 0 ? 'W' : yours}</div>
                    <div className="text-[10px] text-[#9CA8B8]">vs {rival === 0 ? 'W' : rival}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {sortedPodium.length > 0 && (
          <div className="rounded-xl broadcast-inset border border-[#8B5CF6]/35 p-4">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 text-xs font-display font-bold uppercase tracking-wider text-[#DDD6FE]">
                <Trophy className="w-4 h-4 text-[#F59E0B]" />
                <span>Multiplayer Podium (Friendly Trust)</span>
              </div>
              {!isRoomHost && (
                <span className="text-[11px] font-mono-tabular text-[#9CA8B8]">
                  Host can start a rematch anytime
                </span>
              )}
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
                        ? 'bg-[#161D27] border-[#8B5CF6]/50 text-[#F3F1EC]'
                        : 'bg-[#090C10]/55 border-white/8 text-[#9CA8B8]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono-tabular font-bold text-[#F59E0B]">
                        #{rankIdx + 1}
                      </span>
                      <span className="font-semibold">
                        {sanitizeDisplayName(player.displayName)} {isSelf ? '(You)' : ''}
                      </span>
                    </div>
                    <div className="font-mono-tabular">
                      <strong className="text-[#F3F1EC]">{pScore}</strong> / 36{' '}
                      <span className="text-[10px] text-[#8292A6]">({player.balls.length}/6)</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#8292A6]">
          Tap any ball to inspect 6-run (&ldquo;Out of the Park&rdquo;) answers
          {sortedPodium.length > 0 ? ' & squad picks' : ''}
        </div>

        <div className="space-y-2 pb-2">
          {results.map((r, idx) => {
            const isExpanded = expandedBall === idx;
            const gems = sixRunGemsByBall[idx] ?? [];
            const squadPicks = sortedPodium
              .map((player) => {
                const ball = player.balls.find((b) => b.ballIndex === idx);
                return ball ? { player, ball } : null;
              })
              .filter((x): x is { player: MultiplayerPlayer; ball: MultiplayerPlayer['balls'][number] } => Boolean(x));

            return (
              <div
                key={`${r.questionId}-${idx}`}
                className="rounded-xl broadcast-inset border border-white/10 overflow-hidden transition-colors hover:border-white/18"
              >
                <button
                  type="button"
                  onClick={() => setExpandedBall(isExpanded ? null : idx)}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-lg shrink-0 flex items-center justify-center font-mono-tabular text-xs font-bold border ${
                        r.runs === 6
                          ? 'bg-[#8B5CF6]/20 border-[#8B5CF6]/65 text-[#DDD6FE]'
                          : r.runs === 4
                            ? 'bg-[#F59E0B]/18 border-[#F59E0B]/60 text-[#FCD34D]'
                            : r.runs === 0
                              ? 'bg-[#E11D48]/15 border-[#E11D48]/55 text-[#FDA4AF]'
                              : 'bg-[#22C55E]/15 border-[#22C55E]/50 text-[#86EFAC]'
                      }`}
                    >
                      {r.runs === 0 ? 'W' : `+${r.runs}${r.usedDrs ? '*' : ''}`}
                    </span>

                    <div className="min-w-0">
                      <div
                        className={`text-xs text-[#9CA8B8] leading-snug ${
                          isExpanded ? '' : 'line-clamp-2'
                        }`}
                      >
                        {r.prompt}
                      </div>
                      <div className="text-sm font-semibold text-[#F3F1EC] flex flex-wrap items-center gap-1.5">
                        <span className="truncate">
                          {r.canonicalName ||
                            (r.reason === 'abandoned'
                              ? 'Innings Abandoned (0 Runs)'
                              : 'Clean Bowled (0 Runs)')}
                        </span>
                        <span className="text-xs font-normal text-[#8292A6]">
                          &bull; {r.tierLabel}
                        </span>
                        {r.usedDrs && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono-tabular bg-[#8B5CF6]/15 border border-[#8B5CF6]/45 text-[#DDD6FE]">
                            <ShieldCheck className="w-2.5 h-2.5" />
                            DRS &bull; Max 4
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4 text-[#8292A6] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#8292A6] shrink-0" />
                  )}
                </button>

                {isExpanded && (
                  <div className="px-4 pb-3.5 pt-2 border-t border-white/[0.06] bg-[#090C10]/60 space-y-2.5">
                    {squadPicks.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular font-semibold uppercase tracking-wider text-[#9CA8B8]">
                          <Users className="w-3.5 h-3.5 text-[#A78BFA]" />
                          <span>Squad Picks</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {squadPicks.map(({ player, ball }) => (
                            <span
                              key={player.playerId}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#161D27] border border-white/10 text-[11px] text-[#F3F1EC]"
                            >
                              <span className="text-[#9CA8B8]">
                                {sanitizeDisplayName(player.displayName)}:
                              </span>
                              <span className="font-semibold">
                                {ball.canonicalName ||
                                  (ball.reason === 'timeout' ? 'Timed out' : 'Left')}
                              </span>
                              <span className="font-mono-tabular text-[#4ADE80]">
                                ({ball.runs === 0 ? 'W' : `+${ball.runs}`})
                              </span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular font-semibold uppercase tracking-wider text-[#C4B5FD]">
                      <Trophy className="w-3.5 h-3.5" />
                      <span>Sample 6-Run Answers (Out of the Park)</span>
                    </div>
                    <div className="space-y-1.5">
                      {gems.map((gem) => (
                        <div
                          key={gem.entityId}
                          className="rounded-lg bg-[#8B5CF6]/10 border border-[#8B5CF6]/25 px-3 py-2"
                        >
                          <div className="text-xs font-semibold text-[#DDD6FE]">
                            {gem.canonicalName}
                          </div>
                          <div className="text-[11px] text-[#9CA8B8] leading-snug mt-0.5">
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
      </div>
    </ModalShell>
  );
};
