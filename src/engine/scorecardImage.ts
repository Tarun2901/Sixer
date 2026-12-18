import {
  DIFFICULTY_META,
  type BallRuns,
  type GameStateSnapshot,
  type PlayerStats,
} from '../types';

function pipColors(runs: BallRuns): { bg: string; border: string; text: string } {
  switch (runs) {
    case 0:
      return { bg: 'rgba(225,29,72,0.18)', border: 'rgba(225,29,72,0.7)', text: '#FDA4AF' };
    case 1:
      return { bg: 'rgba(34,197,94,0.16)', border: 'rgba(34,197,94,0.55)', text: '#86EFAC' };
    case 2:
      return { bg: 'rgba(34,197,94,0.24)', border: 'rgba(34,197,94,0.72)', text: '#4ADE80' };
    case 3:
      return { bg: 'rgba(56,189,248,0.18)', border: 'rgba(56,189,248,0.65)', text: '#7DD3FC' };
    case 4:
      return { bg: 'rgba(245,158,11,0.22)', border: 'rgba(245,158,11,0.72)', text: '#FCD34D' };
    case 6:
      return { bg: 'rgba(139,92,246,0.26)', border: 'rgba(139,92,246,0.8)', text: '#DDD6FE' };
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

export async function generateScorecardPngBlob(
  gameState: GameStateSnapshot,
  stats: PlayerStats,
  options?: { isArchiveDaily?: boolean; percentileText?: string | null; includeAnswers?: boolean }
): Promise<Blob | null> {
  const width = 1200;
  const height = 675;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Broadcast dark slate background + radial pitch glow
  ctx.fillStyle = '#090C10';
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(920, 180, 30, 920, 180, 520);
  glow.addColorStop(0, 'rgba(34, 197, 94, 0.16)');
  glow.addColorStop(0.55, 'rgba(139, 92, 246, 0.08)');
  glow.addColorStop(1, 'rgba(9, 12, 16, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Outer card frame
  drawRoundedRect(ctx, 42, 42, width - 84, height - 84, 28);
  ctx.fillStyle = '#10151C';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.stroke();

  // Top accent bar
  drawRoundedRect(ctx, 42, 42, width - 84, 5, 3);
  ctx.fillStyle = gameState.mode === 'DAILY_OVER' ? '#22C55E' : '#8B5CF6';
  ctx.fill();

  // Header brand + mode badge
  ctx.fillStyle = '#F3F1EC';
  ctx.font = '700 42px "Barlow Condensed", "Inter", system-ui, sans-serif';
  ctx.fillText('SIXER', 86, 114);

  const modeBadge =
    gameState.mode === 'DAILY_OVER'
      ? options?.isArchiveDaily
        ? `DAILY OVER #${gameState.overNumber} • ARCHIVE`
        : `DAILY OVER #${gameState.overNumber} • ${gameState.dateKey}`
      : `ENDLESS NETS • ${DIFFICULTY_META[gameState.difficulty].label.toUpperCase()}${
          gameState.categoryFilter !== 'all' ? ` • ${gameState.categoryFilter.toUpperCase()}` : ''
        }`;

  ctx.fillStyle = '#4ADE80';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText(modeBadge, 86, 146);

  // Big score readout + Rank badge on top right
  ctx.textAlign = 'right';
  ctx.fillStyle = '#F3F1EC';
  ctx.font = '700 84px "JetBrains Mono", monospace';
  ctx.fillText(`${gameState.totalRuns} / 36`, width - 86, 142);

  ctx.fillStyle = '#DDD6FE';
  ctx.font = '700 24px "Barlow Condensed", system-ui, sans-serif';
  ctx.fillText(gameState.rankTitle.toUpperCase(), width - 86, 178);
  ctx.textAlign = 'left';

  // 6 Ball Pips row
  const pipW = 152;
  const pipH = 112;
  const pipGap = 20;
  const startX = 86;
  const pipY = 216;

  for (let i = 0; i < 6; i += 1) {
    const res = gameState.results[i];
    const x = startX + i * (pipW + pipGap);
    const runs = (res?.runs ?? 0) as BallRuns;
    const colors = pipColors(runs);

    drawRoundedRect(ctx, x, pipY, pipW, pipH, 16);
    ctx.fillStyle = colors.bg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = colors.border;
    ctx.stroke();

    ctx.fillStyle = '#9CA8B8';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText(`BALL ${i + 1}`, x + 16, pipY + 28);

    ctx.fillStyle = colors.text;
    ctx.font = '700 40px "JetBrains Mono", monospace';
    ctx.fillText(runs === 0 ? 'W' : `+${runs}${res?.usedDrs ? '*' : ''}`, x + 16, pipY + 76);

    const includeAnswers = options?.includeAnswers === true;
    const pickLabel = res
      ? includeAnswers
        ? res.canonicalName || 'Clean Bowled'
        : res.runs > 0
          ? res.tierLabel
          : 'Clean Bowled'
      : '—';
    ctx.fillStyle = '#F3F1EC';
    ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
    const clipped = pickLabel.length > 17 ? `${pickLabel.slice(0, 16)}…` : pickLabel;
    ctx.fillText(clipped, x + 16, pipY + 99);
  }

  // Telemetry stats bar
  const statY = 360;
  const sixes = gameState.results.filter((r) => r.runs === 6).length;
  const sr =
    gameState.results.length > 0
      ? ((gameState.totalRuns / gameState.results.length) * 100).toFixed(1)
      : '0.0';
  const cards = [
    { label: 'STRIKE RATE', value: sr, color: '#F3F1EC' },
    { label: 'SIXES HIT', value: `${sixes}`, color: '#DDD6FE' },
    { label: 'DAILY STREAK', value: `${stats.currentDailyStreak}`, color: '#FCD34D' },
  ];
  const cardW = 326;
  const cardGap = 24;
  for (let i = 0; i < cards.length; i += 1) {
    const x = 86 + i * (cardW + cardGap);
    drawRoundedRect(ctx, x, statY, cardW, 92, 16);
    ctx.fillStyle = '#0B0F15';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.stroke();

    ctx.fillStyle = '#647285';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText(cards[i].label, x + 22, statY + 32);

    ctx.fillStyle = cards[i].color;
    ctx.font = '700 34px "JetBrains Mono", monospace';
    ctx.fillText(cards[i].value, x + 22, statY + 72);
  }

  // Highlight shot + Percentile row
  const bestShot = [...gameState.results]
    .filter((r) => r.runs > 0 && r.canonicalName)
    .sort((a, b) => b.runs - a.runs)[0];

  drawRoundedRect(ctx, 86, 476, width - 172, 82, 16);
  ctx.fillStyle = 'rgba(139,92,246,0.09)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(139,92,246,0.32)';
  ctx.stroke();

  ctx.fillStyle = '#C4B5FD';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillText(
    options?.percentileText ? options.percentileText.toUpperCase() : 'BEST SHOT OF THE OVER',
    108,
    506
  );

  ctx.fillStyle = '#F3F1EC';
  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
  const includeAnswers = options?.includeAnswers === true;
  const highlightText = bestShot
    ? includeAnswers
      ? `${bestShot.canonicalName} (+${bestShot.runs} • ${bestShot.tierLabel}) — ${bestShot.prompt}`
      : `+${bestShot.runs} • ${bestShot.tierLabel} — ${bestShot.prompt}`
    : gameState.rankSubtitle;
  const maxHighlight = highlightText.length > 86 ? `${highlightText.slice(0, 85)}…` : highlightText;
  ctx.fillText(maxHighlight, 108, 538);

  // Footer
  ctx.fillStyle = '#647285';
  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.fillText('Reverse Cricket Trivia • tarun2901.github.io/Sixer', 86, 602);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export async function downloadScorecardPng(
  gameState: GameStateSnapshot,
  stats: PlayerStats,
  options?: { isArchiveDaily?: boolean; percentileText?: string | null; includeAnswers?: boolean }
): Promise<boolean> {
  const blob = await generateScorecardPngBlob(gameState, stats, options);
  if (!blob) return false;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug =
    gameState.mode === 'DAILY_OVER'
      ? `daily-${gameState.overNumber}-${gameState.dateKey}`
      : `endless-${gameState.difficulty}`;
  a.href = url;
  a.download = `sixer-${slug}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
