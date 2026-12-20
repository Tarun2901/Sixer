import { ARTWORK_BY_TIER, type ArtworkLayer } from './cardArtwork';
import { CARD_TIER_META } from './rewardCards';
import type { BallRuns, RewardCardRecord, RewardCardTier } from '../types';

function loadCardArtImage(tier: RewardCardTier): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const base = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : './';
    const timer = window.setTimeout(() => resolve(null), 2500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = `${base}cards/${tier}.jpg`;
  });
}

function pipStyle(runs: BallRuns): { bg: string; border: string; text: string } {
  switch (runs) {
    case 0:
      return { bg: 'rgba(225,29,72,0.22)', border: 'rgba(225,29,72,0.75)', text: '#FDA4AF' };
    case 1:
      return { bg: 'rgba(34,197,94,0.18)', border: 'rgba(34,197,94,0.58)', text: '#86EFAC' };
    case 2:
      return { bg: 'rgba(34,197,94,0.26)', border: 'rgba(34,197,94,0.76)', text: '#4ADE80' };
    case 3:
      return { bg: 'rgba(56,189,248,0.2)', border: 'rgba(56,189,248,0.68)', text: '#7DD3FC' };
    case 4:
      return { bg: 'rgba(245,158,11,0.24)', border: 'rgba(245,158,11,0.75)', text: '#FCD34D' };
    case 6:
      return { bg: 'rgba(124,58,237,0.32)', border: 'rgba(167,139,250,0.85)', text: '#EDE9FE' };
  }
}

export async function generateRewardCardPngBlob(card: RewardCardRecord): Promise<Blob | null> {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const meta = CARD_TIER_META[card.tier];
  const accentHex =
    card.tier === 'icon'
      ? '#A78BFA'
      : card.tier === 'gold'
        ? '#F59E0B'
        : card.tier === 'silver'
          ? '#CBD5E1'
          : '#D97706';

  ctx.fillStyle = '#090C10';
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width / 2, 420, 40, width / 2, 420, 620);
  glow.addColorStop(0, `rgba(${meta.glowRgb}, 0.25)`);
  glow.addColorStop(1, 'rgba(9, 12, 16, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Outer card frame
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.fillStyle = '#10151C';
  ctx.beginPath();
  ctx.roundRect(64, 56, width - 128, height - 112, 40);
  ctx.fill();
  ctx.stroke();

  // Header row: Tier badge & serial
  ctx.fillStyle = `rgba(${meta.glowRgb}, 0.22)`;
  ctx.beginPath();
  ctx.roundRect(112, 108, 180, 52, 12);
  ctx.fill();
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#F3F1EC';
  ctx.font = 'bold 26px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(meta.tierLabel, 202, 143);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillText(
    card.assisted ? `ASSISTED · ${card.serialCode}` : card.serialCode,
    width - 112,
    143
  );

  const artImg = await loadCardArtImage(card.tier);

  // Art panel
  const artBoxX = 112;
  const artBoxY = 188;
  const artBoxW = width - 224;
  const artBoxH = 532;
  const imgClipH = 408;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(artBoxX, artBoxY, artBoxW, artBoxH, 28);
  ctx.clip();

  ctx.fillStyle = '#090C10';
  ctx.fillRect(artBoxX, artBoxY, artBoxW, artBoxH);

  const lightHex =
    card.tier === 'icon'
      ? '#F5F3FF'
      : card.tier === 'gold'
        ? '#FDE68A'
        : card.tier === 'silver'
          ? '#F1F5F9'
          : '#FED7AA';

  if (artImg && artImg.naturalWidth > 0 && artImg.naturalHeight > 0) {
    // Cover-crop illustration strictly into top art area (zero overlap with title strip)
    const srcRatio = artImg.naturalWidth / artImg.naturalHeight;
    const dstRatio = artBoxW / imgClipH;
    let sx = 0;
    let sy = 0;
    let sw = artImg.naturalWidth;
    let sh = artImg.naturalHeight;
    if (srcRatio > dstRatio) {
      sw = artImg.naturalHeight * dstRatio;
      sx = (artImg.naturalWidth - sw) / 2;
    } else {
      sh = artImg.naturalWidth / dstRatio;
      sy = Math.max(0, (artImg.naturalHeight - sh) * 0.14);
    }
    ctx.drawImage(artImg, sx, sy, sw, sh, artBoxX, artBoxY, artBoxW, imgClipH);
  } else {
    // Vector Path2D fallback confined above title zone
    const artGlow = ctx.createRadialGradient(width / 2, artBoxY + 180, 20, width / 2, artBoxY + 180, 300);
    artGlow.addColorStop(0, `rgba(${meta.glowRgb}, 0.24)`);
    artGlow.addColorStop(1, 'rgba(9, 12, 16, 0)');
    ctx.fillStyle = artGlow;
    ctx.fillRect(artBoxX, artBoxY, artBoxW, imgClipH);

    const art = ARTWORK_BY_TIER[card.tier];
    const scale = Math.min((artBoxW - 96) / art.viewBoxW, (imgClipH - 28) / art.viewBoxH);
    const offsetX = artBoxX + (artBoxW - art.viewBoxW * scale) / 2;
    const offsetY = artBoxY + 16;

    const drawLayerCanvas = (layer: ArtworkLayer) => {
      const p = new Path2D(layer.d);
      ctx.save();
      ctx.globalAlpha = layer.opacity ?? 0.9;
      const strokeOrFillColor = layer.tint === 'light' ? lightHex : accentHex;
      if (layer.isStroke) {
        ctx.strokeStyle = strokeOrFillColor;
        ctx.lineWidth = layer.strokeWidth ?? 1.5;
        ctx.lineCap = layer.lineCap ?? 'round';
        ctx.setLineDash(layer.dash ?? []);
        ctx.stroke(p);
      } else {
        ctx.fillStyle = strokeOrFillColor;
        ctx.fill(p);
      }
      ctx.restore();
    };

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);
    art.backdropLayers.forEach(drawLayerCanvas);
    art.playerLayers.forEach(drawLayerCanvas);
    art.actionLayers.forEach(drawLayerCanvas);
    ctx.fillStyle = lightHex;
    ctx.beginPath();
    ctx.arc(art.ballPos.cx, art.ballPos.cy, art.ballPos.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Smooth bottom fade into dark title plate
  const fade = ctx.createLinearGradient(0, artBoxY + imgClipH - 68, 0, artBoxY + imgClipH + 6);
  fade.addColorStop(0, 'rgba(9, 12, 16, 0)');
  fade.addColorStop(1, '#090C10');
  ctx.fillStyle = fade;
  ctx.fillRect(artBoxX, artBoxY + imgClipH - 68, artBoxW, 74);

  // Archetype Title seated cleanly in dark bottom band (zero overlap over artwork)
  ctx.textAlign = 'center';
  ctx.fillStyle = lightHex;
  ctx.font = 'bold 60px "Barlow Condensed", sans-serif';
  ctx.fillText(card.archetypeTitle.toUpperCase(), width / 2, artBoxY + imgClipH + 54);

  ctx.fillStyle = '#9CA8B8';
  ctx.font = '500 23px "JetBrains Mono", monospace';
  ctx.fillText(meta.subtitle, width / 2, artBoxY + imgClipH + 94);
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(artBoxX, artBoxY, artBoxW, artBoxH, 28);
  ctx.stroke();

  // 6 Ball Pips (spoiler-free runs only)
  const pipW = 122;
  const pipGap = 20;
  const totalPipsW = 6 * pipW + 5 * pipGap;
  const pipStartX = (width - totalPipsW) / 2;
  card.balls.forEach((runs, idx) => {
    const x = pipStartX + idx * (pipW + pipGap);
    const y = 762;
    const ps = pipStyle(runs);
    ctx.fillStyle = ps.bg;
    ctx.strokeStyle = ps.border;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x, y, pipW, 96, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = ps.text;
    ctx.font = 'bold 40px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(runs === 0 ? 'W' : String(runs), x + pipW / 2, y + 62);
  });

  // 5-Stat Grid
  ctx.fillStyle = '#0B0F15';
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(112, 912, width - 224, 176, 24);
  ctx.fill();
  ctx.stroke();

  const stats = [
    ['POW', String(card.stats.pow)],
    ['BND', String(card.stats.bnd)],
    ['TOT', String(card.stats.tot)],
    ['SPD', card.stats.spd],
    ['RAR', String(card.stats.rar)],
  ];
  const colW = (width - 224) / 5;
  stats.forEach(([lbl, val], idx) => {
    const cx = 112 + colW * idx + colW / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9CA8B8';
    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.fillText(lbl, cx, 974);
    ctx.fillStyle = '#F3F1EC';
    ctx.font = 'bold 46px "JetBrains Mono", monospace';
    ctx.fillText(val, cx, 1044);
  });

  // Footer: Mode, date & game URL
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9CA8B8';
  ctx.font = '500 24px "JetBrains Mono", monospace';
  ctx.fillText(`${card.modeLabel} · ${card.dateKey}`, 112, 1170);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#4ADE80';
  ctx.font = 'bold 24px "JetBrains Mono", monospace';
  ctx.fillText('tarun2901.github.io/Sixer', width - 112, 1170);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export async function shareOrDownloadRewardCard(card: RewardCardRecord): Promise<'shared' | 'downloaded' | 'failed'> {
  const blob = await generateRewardCardPngBlob(card);
  if (!blob) return 'failed';

  const filename = `sixer-${card.tier}-${String(card.serial).padStart(4, '0')}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: `SIXER ${card.tierLabel}: ${card.archetypeTitle}`,
        text: `Earned ${card.serialCode} (${card.stats.tot}/36) on SIXER!`,
        files: [file],
      });
      return 'shared';
    } catch {
      // Fall back to direct download if Web Share is cancelled or blocked
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
