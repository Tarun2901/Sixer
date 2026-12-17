import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import type { StadiumSequenceKind } from '../types';

export interface StadiumEvent {
  id: number;
  kind: StadiumSequenceKind;
  label?: string;
}

interface StadiumCanvasProps {
  event: StadiumEvent;
  isTimeCritical: boolean;
}

const W = 900;
const H = 520;
const CX = 450;
const CY = 266;
const BOUNDARY_RX = 325;
const BOUNDARY_RY = 182;
const INNER_RX = 162;
const INNER_RY = 94;

// Pitch coordinates (TV broadcast perspective)
const PITCH_TOP_Y = 216;
const PITCH_BOT_Y = 316;
const BOWLER_START_Y = 178;
const NON_STRIKER_CREASE_Y = 224;
const STRIKER_CREASE_Y = 308;

interface FielderPos {
  x: number;
  y: number;
}

const BASE_FIELDERS: FielderPos[] = [
  { x: 450, y: 342 }, // Wicketkeeper
  { x: 484, y: 336 }, // Slip
  { x: 325, y: 274 }, // Cover
  { x: 365, y: 192 }, // Mid-off
  { x: 540, y: 196 }, // Mid-on
  { x: 582, y: 278 }, // Mid-wicket
  { x: 245, y: 350 }, // Deep third / backward point
  { x: 645, y: 345 }, // Fine leg
  { x: 300, y: 145 }, // Long-off
  { x: 605, y: 148 }, // Long-on
];

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface StumpDebris {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  len: number;
  isBail: boolean;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function getBoundaryPoint(angleRad: number, scale: number = 1): { x: number; y: number } {
  return {
    x: CX + Math.cos(angleRad) * BOUNDARY_RX * scale,
    y: CY + Math.sin(angleRad) * BOUNDARY_RY * scale,
  };
}

function getBannerConfig(kind: StadiumSequenceKind): {
  title: string;
  subtitle: string;
  accentClass: string;
  glowStyle: string;
} | null {
  switch (kind) {
    case '0':
      return {
        title: 'CLEAN BOWLED!',
        subtitle: '0 RUNS • CLEAN BOWLED',
        accentClass: 'from-rose-500/95 via-red-600/95 to-rose-700/95 border-rose-300/40 text-white',
        glowStyle: '0 0 36px rgba(244, 63, 94, 0.55)',
      };
    case '1':
      return {
        title: 'SINGLE',
        subtitle: '+1 RUN • TAP & RUN',
        accentClass: 'from-emerald-500/90 to-teal-600/90 border-emerald-300/40 text-white',
        glowStyle: '0 0 28px rgba(16, 185, 129, 0.45)',
      };
    case '2':
      return {
        title: 'DOUBLE',
        subtitle: '+2 RUNS • QUICK DOUBLE',
        accentClass: 'from-lime-500/90 to-emerald-600/90 border-lime-300/40 text-slate-950',
        glowStyle: '0 0 28px rgba(132, 204, 22, 0.45)',
      };
    case '3':
      return {
        title: 'TRIPLE',
        subtitle: '+3 RUNS • ALL-RUN THREE',
        accentClass: 'from-cyan-500/90 to-sky-600/90 border-cyan-300/40 text-white',
        glowStyle: '0 0 32px rgba(6, 182, 212, 0.5)',
      };
    case '4':
      return {
        title: 'FOUR!',
        subtitle: 'VINTAGE CUT • BOUNDARY',
        accentClass: 'from-amber-400/95 via-orange-500/95 to-amber-500/95 border-amber-200/60 text-slate-950',
        glowStyle: '0 0 42px rgba(245, 158, 11, 0.65)',
      };
    case '6':
      return {
        title: 'MAXIMUM! 6',
        subtitle: 'OUT OF THE PARK',
        accentClass: 'from-purple-600/95 via-fuchsia-500/95 to-amber-400/95 border-purple-200/65 text-white',
        glowStyle: '0 0 54px rgba(168, 85, 247, 0.78)',
      };
    default:
      return null;
  }
}

export const StadiumCanvas: React.FC<StadiumCanvasProps> = ({ event, isTimeCritical }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [bannerVisible, setBannerVisible] = useState(false);
  const [bannerKind, setBannerKind] = useState<StadiumSequenceKind>('idle');
  const [shakeSix, setShakeSix] = useState(false);

  // Crowd spectator dots placed deterministically around the stadium bowl
  const crowdDots = useMemo(() => {
    const dots: Array<{ x: number; y: number; color: string; phase: number }> = [];
    const colors = ['#10B981', '#06B6D4', '#F59E0B', '#A855F7', '#E2E8F0', '#38BDF8'];
    for (let i = 0; i < 160; i++) {
      const ring = i % 3;
      const angle = (i / 160) * Math.PI * 2 + ring * 0.04;
      const rx = 352 + ring * 19;
      const ry = 198 + ring * 12;
      dots.push({
        x: CX + Math.cos(angle) * rx,
        y: CY + Math.sin(angle) * ry,
        color: colors[(i * 7 + ring) % colors.length],
        phase: (i * 0.37) % (Math.PI * 2),
      });
    }
    return dots;
  }, []);

  useEffect(() => {
    if (event.kind === 'idle') {
      setBannerVisible(false);
      setBannerKind('idle');
      return;
    }

    const bannerDelayMs = event.kind === '6' ? 880 : event.kind === '4' ? 680 : 520;
    const bannerTimer = window.setTimeout(() => {
      setBannerKind(event.kind);
      setBannerVisible(true);

      if (event.kind === '6') {
        setShakeSix(true);
        window.setTimeout(() => setShakeSix(false), 500);
        try {
          void confetti({
            particleCount: 45,
            spread: 64,
            origin: { x: 0.2, y: 0.88 },
            disableForReducedMotion: true,
            colors: ['#A855F7', '#F59E0B', '#06B6D4', '#FFFFFF'],
          });
          void confetti({
            particleCount: 45,
            spread: 64,
            origin: { x: 0.8, y: 0.88 },
            disableForReducedMotion: true,
            colors: ['#A855F7', '#F59E0B', '#10B981', '#FFFFFF'],
          });
        } catch {
          // Ignore confetti errors in headless/limited canvas contexts
        }
      }
    }, bannerDelayMs);

    return () => window.clearTimeout(bannerTimer);
  }, [event]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    const startTime = performance.now();

    // Pick a crisp shot direction angle per event id (spread across cover, midwicket, long-on, etc.)
    const shotAngles = [-2.55, -2.15, -1.05, -0.58, 0.32, 2.75, -1.65];
    const shotAngle = shotAngles[event.id % shotAngles.length];

    const sparks: Spark[] = [];
    const trail: Array<{ x: number; y: number; alpha: number; r: number }> = [];
    let stumpsInitialized = false;
    let sparksInitialized = false;
    let boundaryFlashTriggered = false;
    let boundaryRipple = 0;

    const stumpDebris: StumpDebris[] = [];

    const spawnSparks = (x: number, y: number, count: number, palette: string[], speedScale = 1) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = (1.5 + Math.random() * 4.5) * speedScale;
        sparks.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 1,
          maxLife: 0.4 + Math.random() * 0.45,
          color: palette[i % palette.length],
          size: 2 + Math.random() * 2.5,
        });
      }
    };

    const drawStumps = (x: number, y: number, shattered: boolean) => {
      if (!shattered) {
        ctx.strokeStyle = '#FEF3C7';
        ctx.lineWidth = 2.2;
        for (const dx of [-5, 0, 5]) {
          ctx.beginPath();
          ctx.moveTo(x + dx, y);
          ctx.lineTo(x + dx, y - 10);
          ctx.stroke();
        }
        // Bails
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x - 5.5, y - 10.5);
        ctx.lineTo(x + 5.5, y - 10.5);
        ctx.stroke();
      }
    };

    const drawBatterMarker = (
      x: number,
      y: number,
      label: string,
      activeGlow: boolean,
      color = '#38BDF8'
    ) => {
      if (activeGlow) {
        ctx.beginPath();
        ctx.arc(x, y, 12, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(x, y, 6.2, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#F8FAFC';
      ctx.stroke();

      if (label) {
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(label, x, y - 11);
      }
    };

    const drawFielders = (chaseTarget: { x: number; y: number } | null, tSec: number) => {
      let nearestIdx = -1;
      if (chaseTarget) {
        let bestDist = Infinity;
        BASE_FIELDERS.forEach((f, idx) => {
          if (idx === 0) return; // keep wicketkeeper at stumps
          const d = Math.hypot(f.x - chaseTarget.x, f.y - chaseTarget.y);
          if (d < bestDist) {
            bestDist = d;
            nearestIdx = idx;
          }
        });
      }

      BASE_FIELDERS.forEach((f, idx) => {
        let fx = f.x;
        let fy = f.y;
        if (idx === nearestIdx && chaseTarget) {
          const chaseT = Math.min(1, Math.max(0, (tSec - 0.55) / 0.85));
          fx = lerp(f.x, chaseTarget.x, easeOutCubic(chaseT) * 0.85);
          fy = lerp(f.y, chaseTarget.y, easeOutCubic(chaseT) * 0.85);
        } else if (event.kind === 'idle') {
          fx += Math.sin(tSec * 1.4 + idx) * 1.5;
          fy += Math.cos(tSec * 1.2 + idx) * 1.0;
        }

        ctx.beginPath();
        ctx.arc(fx, fy, idx === 0 ? 5.2 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = idx === 0 ? '#F59E0B' : 'rgba(226, 232, 240, 0.85)';
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = '#0F172A';
        ctx.stroke();
      });
    };

    const drawBall = (
      x: number,
      y: number,
      scale: number,
      elevation: number,
      glowColor: string,
      isCrimson = true
    ) => {
      // Ground shadow under elevated ball
      if (elevation > 1) {
        ctx.beginPath();
        ctx.ellipse(x, y + elevation, 5.5, 2.8, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.fill();
      }

      const r = 4.6 * scale;
      // Glow halo
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r * 3.1);
      grad.addColorStop(0, glowColor);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath();
      ctx.arc(x, y, r * 3.1, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      // Core ball
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = isCrimson ? '#F43F5E' : '#FBBF24';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#FEF3C7';
      ctx.stroke();
    };

    const render = (now: number) => {
      const elapsedSec = (now - startTime) / 1000;
      ctx.clearRect(0, 0, W, H);

      // 1. Dynamic boundary LED ring glow
      let ringStroke = isTimeCritical ? 'rgba(244, 63, 94, 0.75)' : 'rgba(16, 185, 129, 0.52)';
      let ringWidth = 3;

      if (event.kind === '4' && boundaryFlashTriggered) {
        const pulse = Math.max(0, 1 - boundaryRipple);
        ringStroke = `rgba(245, 158, 11, ${0.55 + pulse * 0.45})`;
        ringWidth = 4 + pulse * 5;
      } else if (event.kind === '6' && elapsedSec > 0.75) {
        const strobe = (Math.sin(elapsedSec * 22) + 1) * 0.5;
        ringStroke = strobe > 0.5 ? 'rgba(168, 85, 247, 0.95)' : 'rgba(245, 158, 11, 0.95)';
        ringWidth = 4.5 + strobe * 4;
      } else if (event.kind === '0' && elapsedSec > 0.48) {
        const fade = Math.max(0, 1 - (elapsedSec - 0.48) * 1.4);
        ringStroke = `rgba(244, 63, 94, ${0.45 + fade * 0.5})`;
        ringWidth = 3 + fade * 3;
      }

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(CX, CY, BOUNDARY_RX, BOUNDARY_RY, 0, 0, Math.PI * 2);
      ctx.strokeStyle = ringStroke;
      ctx.lineWidth = ringWidth;
      ctx.shadowColor = ringStroke;
      ctx.shadowBlur = event.kind === '4' || event.kind === '6' ? 20 : 10;
      ctx.stroke();
      ctx.restore();

      // Expanding LED shockwave on 4 / 6
      if ((event.kind === '4' || event.kind === '6') && boundaryFlashTriggered && boundaryRipple < 1) {
        boundaryRipple = Math.min(1, boundaryRipple + 0.024);
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(
          CX,
          CY,
          BOUNDARY_RX + boundaryRipple * 36,
          BOUNDARY_RY + boundaryRipple * 22,
          0,
          0,
          Math.PI * 2
        );
        ctx.strokeStyle =
          event.kind === '6'
            ? `rgba(168, 85, 247, ${(1 - boundaryRipple) * 0.75})`
            : `rgba(245, 158, 11, ${(1 - boundaryRipple) * 0.75})`;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }

      // 2. Crowd pulse ring on 4 and 6
      if ((event.kind === '4' || event.kind === '6') && elapsedSec > 0.65) {
        for (const d of crowdDots) {
          const wave = (Math.sin(elapsedSec * 12 + d.phase) + 1) * 0.5;
          if (wave > 0.4) {
            ctx.beginPath();
            ctx.arc(d.x, d.y, 1.8 + wave * 2.2, 0, Math.PI * 2);
            ctx.fillStyle = event.kind === '6' ? (wave > 0.75 ? '#E879F9' : '#FBBF24') : '#FBBF24';
            ctx.fill();
          }
        }
      }

      // 3. Idle state
      if (event.kind === 'idle') {
        const breathe = (Math.sin(elapsedSec * 2.2) + 1) * 0.5;
        ctx.fillStyle = `rgba(16, 185, 129, ${0.06 + breathe * 0.07})`;
        ctx.fillRect(CX - 18, PITCH_TOP_Y, 36, PITCH_BOT_Y - PITCH_TOP_Y);

        drawStumps(CX, PITCH_TOP_Y + 2, false);
        drawStumps(CX, STRIKER_CREASE_Y + 6, false);

        drawFielders(null, elapsedSec);

        // Bowler bobbing at run-up top
        drawBatterMarker(CX, BOWLER_START_Y + Math.sin(elapsedSec * 3) * 2.5, 'B', false, '#FB7185');
        // Non-striker
        drawBatterMarker(CX - 11, NON_STRIKER_CREASE_Y, '', false, '#34D399');
        // Striker pulsing at crease
        drawBatterMarker(CX, STRIKER_CREASE_Y, '', true, '#38BDF8');

        rafId = requestAnimationFrame(render);
        return;
      }

      // 4. Active Shot / Wicket Animation Phases
      // Phase A: Bowler run-up & ball delivery (0.0 -> 0.52s)
      const bowlerPhase = Math.min(1, elapsedSec / 0.28);
      const deliveryPhase = Math.min(1, Math.max(0, (elapsedSec - 0.22) / 0.3));
      const bowlerY = lerp(BOWLER_START_Y, PITCH_TOP_Y + 4, easeOutCubic(bowlerPhase));

      drawStumps(CX, PITCH_TOP_Y + 2, false);

      const impactSec = 0.52;
      const isWicketHit = event.kind === '0' && elapsedSec >= impactSec;
      drawStumps(CX, STRIKER_CREASE_Y + 6, isWicketHit);

      // Delivery before impact
      if (elapsedSec < impactSec) {
        drawFielders(null, elapsedSec);
        drawBatterMarker(CX, bowlerY, '', false, '#FB7185');
        drawBatterMarker(CX - 11, NON_STRIKER_CREASE_Y, '', false, '#34D399');
        drawBatterMarker(CX, STRIKER_CREASE_Y, '', true, '#38BDF8');

        if (elapsedSec >= 0.22) {
          const bx = CX + Math.sin(deliveryPhase * Math.PI) * 3;
          const by = lerp(PITCH_TOP_Y + 4, STRIKER_CREASE_Y + 2, deliveryPhase);
          drawBall(bx, by, 1.0, 0, 'rgba(244, 63, 94, 0.55)');
        }
      } else {
        const postSec = elapsedSec - impactSec;

        // --- WICKET / 0 RUNS ---
        if (event.kind === '0') {
          drawFielders(null, elapsedSec);
          drawBatterMarker(CX, bowlerY, '', false, '#FB7185');
          drawBatterMarker(CX - 11, NON_STRIKER_CREASE_Y, '', false, '#34D399');
          drawBatterMarker(CX - 8, STRIKER_CREASE_Y + 2, '', false, '#94A3B8');

          if (!stumpsInitialized) {
            stumpsInitialized = true;
            stumpDebris.push(
              { x: CX - 5, y: STRIKER_CREASE_Y + 2, vx: -1.9, vy: 1.5, angle: 0, vAngle: -0.22, len: 11, isBail: false },
              { x: CX, y: STRIKER_CREASE_Y + 2, vx: 0.4, vy: 2.6, angle: 0, vAngle: 0.3, len: 11, isBail: false },
              { x: CX + 5, y: STRIKER_CREASE_Y + 2, vx: 2.2, vy: 1.4, angle: 0, vAngle: 0.19, len: 11, isBail: false },
              { x: CX - 3, y: STRIKER_CREASE_Y - 5, vx: -2.8, vy: -1.6, angle: 0, vAngle: 0.42, len: 5, isBail: true },
              { x: CX + 3, y: STRIKER_CREASE_Y - 5, vx: 2.6, vy: -1.9, angle: 0, vAngle: -0.38, len: 5, isBail: true }
            );
            spawnSparks(CX, STRIKER_CREASE_Y + 4, 24, ['#F43F5E', '#FB7185', '#FDE047', '#FFFFFF'], 1.1);
          }

          // Crimson shockwave ring
          if (postSec < 0.7) {
            const p = postSec / 0.7;
            ctx.beginPath();
            ctx.arc(CX, STRIKER_CREASE_Y + 4, 10 + p * 48, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(244, 63, 94, ${1 - p})`;
            ctx.lineWidth = 3;
            ctx.stroke();
          }

          // Animate flying stumps & bails
          for (const d of stumpDebris) {
            d.x += d.vx;
            d.y += d.vy;
            d.vx *= 0.96;
            d.vy *= 0.96;
            d.angle += d.vAngle;
            d.vAngle *= 0.96;

            ctx.save();
            ctx.translate(d.x, d.y);
            ctx.rotate(d.angle);
            ctx.strokeStyle = d.isBail ? '#F59E0B' : '#FEF3C7';
            ctx.lineWidth = d.isBail ? 2 : 2.5;
            ctx.beginPath();
            ctx.moveTo(-d.len / 2, 0);
            ctx.lineTo(d.len / 2, 0);
            ctx.stroke();
            ctx.restore();
          }

          // Ball continues past stumps
          const ballDist = Math.min(34, postSec * 90);
          drawBall(CX + 4, STRIKER_CREASE_Y + 6 + ballDist, 1, 0, 'rgba(244, 63, 94, 0.5)');
        }

        // --- 1, 2, 3 RUNS (RUNNING BETWEEN WICKETS) ---
        if (event.kind === '1' || event.kind === '2' || event.kind === '3') {
          const runsCount = Number(event.kind);
          const targetScale = event.kind === '1' ? 0.56 : event.kind === '2' ? 0.78 : 0.94;
          const destination = getBoundaryPoint(shotAngle, targetScale);
          const flightDuration = event.kind === '1' ? 0.65 : event.kind === '2' ? 0.95 : 1.15;
          const ballOutT = Math.min(1, postSec / flightDuration);

          if (!sparksInitialized) {
            sparksInitialized = true;
            spawnSparks(CX, STRIKER_CREASE_Y, 14, ['#FDE047', '#34D399', '#FFFFFF'], 0.9);
          }

          const ballX = lerp(CX, destination.x, easeOutCubic(ballOutT));
          const ballY = lerp(STRIKER_CREASE_Y, destination.y, easeOutCubic(ballOutT));

          // Return throw after fielder reaches ball
          const returnStart = flightDuration + 0.25;
          let activeBallX = ballX;
          let activeBallY = ballY;
          if (postSec > returnStart) {
            const retT = Math.min(1, (postSec - returnStart) / 0.45);
            activeBallX = lerp(destination.x, CX, easeInOutQuad(retT));
            activeBallY = lerp(destination.y, STRIKER_CREASE_Y + 8, easeInOutQuad(retT));
          }

          drawFielders(destination, elapsedSec);

          // Bat contact flash
          if (postSec < 0.2) {
            ctx.beginPath();
            ctx.arc(CX, STRIKER_CREASE_Y, 6 + postSec * 95, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(253, 224, 71, ${0.65 * (1 - postSec / 0.2)})`;
            ctx.fill();
          }

          // Ball tracer trail
          trail.push({ x: activeBallX, y: activeBallY, alpha: 0.7, r: 3.5 });
          for (let i = trail.length - 1; i >= 0; i--) {
            trail[i].alpha -= 0.035;
            if (trail[i].alpha <= 0) {
              trail.splice(i, 1);
            } else {
              ctx.beginPath();
              ctx.arc(trail[i].x, trail[i].y, trail[i].r, 0, Math.PI * 2);
              ctx.fillStyle = `rgba(16, 185, 129, ${trail[i].alpha * 0.45})`;
              ctx.fill();
            }
          }

          drawBall(activeBallX, activeBallY, 1.0, 0, 'rgba(16, 185, 129, 0.55)');

          // Animate batters sprinting back and forth N times
          const legDuration = 0.52;
          const totalRunDur = runsCount * legDuration;
          const clampedRun = Math.min(totalRunDur, postSec);
          const completedRuns = Math.min(runsCount, Math.floor(clampedRun / legDuration + 0.001));
          const currentLeg = Math.min(runsCount - 1, Math.floor(clampedRun / legDuration));
          const legProgress =
            clampedRun >= totalRunDur ? 1 : (clampedRun % legDuration) / legDuration;

          const goingUp = currentLeg % 2 === 0;
          const s1Y =
            clampedRun >= totalRunDur
              ? runsCount % 2 === 1
                ? NON_STRIKER_CREASE_Y
                : STRIKER_CREASE_Y
              : goingUp
                ? lerp(STRIKER_CREASE_Y, NON_STRIKER_CREASE_Y, easeInOutQuad(legProgress))
                : lerp(NON_STRIKER_CREASE_Y, STRIKER_CREASE_Y, easeInOutQuad(legProgress));

          const s2Y =
            clampedRun >= totalRunDur
              ? runsCount % 2 === 1
                ? STRIKER_CREASE_Y
                : NON_STRIKER_CREASE_Y
              : goingUp
                ? lerp(NON_STRIKER_CREASE_Y, STRIKER_CREASE_Y, easeInOutQuad(legProgress))
                : lerp(STRIKER_CREASE_Y, NON_STRIKER_CREASE_Y, easeInOutQuad(legProgress));

          drawBatterMarker(CX, bowlerY, '', false, '#FB7185');
          drawBatterMarker(CX - 9, s1Y, completedRuns > 0 ? `+${completedRuns}` : '', true, '#38BDF8');
          drawBatterMarker(CX + 9, s2Y, '', false, '#34D399');
        }

        // --- 4 RUNS (BOUNDARY TRACER) ---
        if (event.kind === '4') {
          const edge = getBoundaryPoint(shotAngle, 1.0);
          const travelDur = 0.62;
          const t = Math.min(1, postSec / travelDur);
          const eased = easeOutCubic(t);

          const bx = lerp(CX, edge.x, eased);
          const by = lerp(STRIKER_CREASE_Y, edge.y, eased);

          if (!sparksInitialized) {
            sparksInitialized = true;
            spawnSparks(CX, STRIKER_CREASE_Y, 18, ['#06B6D4', '#F59E0B', '#FFFFFF'], 1.2);
          }

          if (t >= 0.96 && !boundaryFlashTriggered) {
            boundaryFlashTriggered = true;
            spawnSparks(edge.x, edge.y, 28, ['#F59E0B', '#FDE047', '#06B6D4', '#FFFFFF'], 1.35);
          }

          drawFielders(edge, elapsedSec);
          drawBatterMarker(CX, bowlerY, '', false, '#FB7185');
          drawBatterMarker(CX - 10, NON_STRIKER_CREASE_Y, '', false, '#34D399');
          drawBatterMarker(CX + 8, lerp(STRIKER_CREASE_Y, STRIKER_CREASE_Y - 22, Math.min(1, postSec / 0.8)), '', true, '#FBBF24');

          // High-velocity glowing cyan/gold tracer line
          const grad = ctx.createLinearGradient(CX, STRIKER_CREASE_Y, bx, by);
          grad.addColorStop(0, 'rgba(6, 182, 212, 0.08)');
          grad.addColorStop(0.55, 'rgba(6, 182, 212, 0.78)');
          grad.addColorStop(1, 'rgba(245, 158, 11, 0.98)');

          ctx.save();
          ctx.beginPath();
          ctx.moveTo(CX, STRIKER_CREASE_Y);
          ctx.lineTo(bx, by);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          ctx.shadowColor = '#F59E0B';
          ctx.shadowBlur = 14;
          ctx.stroke();
          ctx.restore();

          if (t < 1 || postSec < travelDur + 0.35) {
            drawBall(bx, by, 1.05, 0, 'rgba(245, 158, 11, 0.85)', false);
          }
        }

        // --- 6 RUNS (HIGH PARABOLIC ARC OVER BOUNDARY) ---
        if (event.kind === '6') {
          const standsTarget = getBoundaryPoint(shotAngle, 1.24);
          // Slight dramatic slow-mo freeze right on bat contact (0..0.16s)
          const slowMoDur = 0.16;
          const flightPost = Math.max(0, postSec - slowMoDur);
          const flightDur = 1.02;
          const t = Math.min(1, flightPost / flightDur);

          if (!sparksInitialized) {
            sparksInitialized = true;
            spawnSparks(CX, STRIKER_CREASE_Y, 26, ['#A855F7', '#F59E0B', '#FFFFFF', '#06B6D4'], 1.45);
          }

          if (t >= 0.78 && !boundaryFlashTriggered) {
            boundaryFlashTriggered = true;
            spawnSparks(standsTarget.x, standsTarget.y, 32, ['#A855F7', '#F59E0B', '#E879F9', '#FFFFFF'], 1.5);
          }

          drawFielders(null, elapsedSec);
          drawBatterMarker(CX, bowlerY, '', false, '#FB7185');
          drawBatterMarker(CX - 10, NON_STRIKER_CREASE_Y, '', false, '#34D399');
          drawBatterMarker(CX, STRIKER_CREASE_Y, '', true, '#C084FC');

          // Dramatic bat contact flash during slow-mo
          if (postSec < slowMoDur + 0.12) {
            ctx.beginPath();
            ctx.arc(CX, STRIKER_CREASE_Y, 10 + postSec * 120, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(168, 85, 247, ${0.7 * Math.max(0, 1 - postSec / (slowMoDur + 0.12))})`;
            ctx.fill();
          }

          const groundX = lerp(CX, standsTarget.x, t);
          const groundY = lerp(STRIKER_CREASE_Y, standsTarget.y, t);
          // Parabolic height arc peaking at 108px elevation
          const elevation = 4 * t * (1 - t) * 110;
          const ballX = groundX;
          const ballY = groundY - elevation;
          const ballScale = 1 + 4 * t * (1 - t) * 1.25; // Scales up to ~2.25x at apex!

          if (flightPost > 0 && t < 1) {
            trail.push({ x: ballX, y: ballY, alpha: 0.95, r: 4.2 * ballScale * 0.7 });
          }
          for (let i = trail.length - 1; i >= 0; i--) {
            trail[i].alpha -= 0.028;
            if (trail[i].alpha <= 0) {
              trail.splice(i, 1);
            } else {
              ctx.beginPath();
              ctx.arc(trail[i].x, trail[i].y, trail[i].r, 0, Math.PI * 2);
              ctx.fillStyle = `rgba(168, 85, 247, ${trail[i].alpha * 0.45})`;
              ctx.fill();
            }
          }

          if (t < 1 || flightPost < flightDur + 0.25) {
            drawBall(ballX, ballY, ballScale, elevation, 'rgba(168, 85, 247, 0.9)', false);
          }
        }
      }

      // 5. Render sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx;
        s.y += s.vy;
        s.vx *= 0.94;
        s.vy *= 0.94;
        s.life -= 0.025 / s.maxLife;
        if (s.life <= 0) {
          sparks.splice(i, 1);
        } else {
          ctx.globalAlpha = Math.max(0, s.life);
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }

      if (elapsedSec < 3.4) {
        rafId = requestAnimationFrame(render);
      }
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [event, isTimeCritical, crowdDots]);

  const banner = getBannerConfig(bannerKind);

  return (
    <div
      className={`relative w-full h-full flex items-center justify-center select-none overflow-hidden ${
        shakeSix ? 'animate-sixer-shake' : ''
      }`}
    >
      {/* Layered 2.5D Stadium Container keeping crisp 900:520 aspect ratio */}
      <div className="relative w-full max-w-[820px] aspect-[900/520] max-h-full flex items-center justify-center">
        {/* Static SVG Broadcast Cricket Ground */}
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="absolute inset-0 w-full h-full drop-shadow-[0_24px_60px_rgba(0,0,0,0.8)]"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="stadiumBowl" cx="50%" cy="50%" r="55%">
              <stop offset="68%" stopColor="#0B1325" />
              <stop offset="92%" stopColor="#0F172A" />
              <stop offset="100%" stopColor="#050811" />
            </radialGradient>

            <radialGradient id="turfBase" cx="50%" cy="50%" r="52%">
              <stop offset="0%" stopColor="#067655" />
              <stop offset="65%" stopColor="#055C43" />
              <stop offset="100%" stopColor="#034231" />
            </radialGradient>

            <radialGradient id="floodlightGlowTL" cx="0%" cy="0%" r="65%">
              <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#06B6D4" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="floodlightGlowTR" cx="100%" cy="0%" r="65%">
              <stop offset="0%" stopColor="#D1FAE5" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
            </radialGradient>

            <clipPath id="outfieldClip">
              <ellipse cx={CX} cy={CY} rx={BOUNDARY_RX} ry={BOUNDARY_RY} />
            </clipPath>
          </defs>

          {/* Outer stadium bowl & tiers */}
          <ellipse cx={CX} cy={CY} rx="428" ry="242" fill="url(#stadiumBowl)" stroke="rgba(255,255,255,0.08)" strokeWidth="2" />
          <ellipse cx={CX} cy={CY} rx="398" ry="224" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
          <ellipse cx={CX} cy={CY} rx="368" ry="207" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />

          {/* Ambient crowd dots */}
          {crowdDots.map((d, idx) => (
            <circle key={idx} cx={d.x} cy={d.y} r="1.45" fill={d.color} opacity="0.26" />
          ))}

          {/* Floodlight towers (4 stadium corners) */}
          {[
            { x: 65, y: 55 },
            { x: 835, y: 55 },
            { x: 65, y: 465 },
            { x: 835, y: 465 },
          ].map((tower, idx) => (
            <g key={idx}>
              <circle cx={tower.x} cy={tower.y} r="12" fill="rgba(224,242,254,0.12)" />
              <rect x={tower.x - 7} y={tower.y - 4} width="14" height="8" rx="2.5" fill="#E0F2FE" opacity="0.72" />
            </g>
          ))}

          {/* Outfield emerald base */}
          <ellipse cx={CX} cy={CY} rx={BOUNDARY_RX} ry={BOUNDARY_RY} fill="url(#turfBase)" />

          {/* Mowed emerald turf stripes clipped inside outfield */}
          <g clipPath="url(#outfieldClip)">
            {Array.from({ length: 18 }).map((_, i) => (
              <rect
                key={i}
                x={CX - BOUNDARY_RX + i * 38}
                y={CY - BOUNDARY_RY}
                width="19"
                height={BOUNDARY_RY * 2}
                fill="#10B981"
                opacity="0.065"
              />
            ))}
            <ellipse cx={CX} cy={CY} rx="245" ry="138" fill="none" stroke="#10B981" strokeOpacity="0.1" strokeWidth="26" />
            <rect x="0" y="0" width={W} height={H} fill="url(#floodlightGlowTL)" />
            <rect x="0" y="0" width={W} height={H} fill="url(#floodlightGlowTR)" />
          </g>

          {/* 30-yard fielding circle */}
          <ellipse
            cx={CX}
            cy={CY}
            rx={INNER_RX}
            ry={INNER_RY}
            fill="none"
            stroke="rgba(255, 255, 255, 0.34)"
            strokeWidth="1.5"
            strokeDasharray="6 6"
          />

          {/* Central 22-yard pitch strip & creases */}
          <g>
            <rect
              x={CX - 18}
              y={PITCH_TOP_Y - 12}
              width="36"
              height={PITCH_BOT_Y - PITCH_TOP_Y + 24}
              rx="4"
              fill="#B89B6C"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="1"
            />
            <rect
              x={CX - 13}
              y={PITCH_TOP_Y - 6}
              width="26"
              height={PITCH_BOT_Y - PITCH_TOP_Y + 12}
              rx="2"
              fill="#CDAE7E"
            />
            {/* Bowling & Popping Creases */}
            <line x1={CX - 22} y1={PITCH_TOP_Y + 4} x2={CX + 22} y2={PITCH_TOP_Y + 4} stroke="rgba(255,255,255,0.75)" strokeWidth="1.2" />
            <line x1={CX - 24} y1={NON_STRIKER_CREASE_Y} x2={CX + 24} y2={NON_STRIKER_CREASE_Y} stroke="rgba(255,255,255,0.85)" strokeWidth="1.4" />
            <line x1={CX - 24} y1={STRIKER_CREASE_Y} x2={CX + 24} y2={STRIKER_CREASE_Y} stroke="rgba(255,255,255,0.85)" strokeWidth="1.4" />
            <line x1={CX - 22} y1={STRIKER_CREASE_Y + 8} x2={CX + 22} y2={STRIKER_CREASE_Y + 8} stroke="rgba(255,255,255,0.75)" strokeWidth="1.2" />
          </g>
        </svg>

        {/* Live Animated HTML5 Canvas Actors & Physics */}
        <canvas
          ref={canvasRef}
          className="relative z-10 w-full h-full pointer-events-none"
        />

        {/* Kinetic Broadcast Result Banner */}
        <AnimatePresence>
          {bannerVisible && banner && (
            <motion.div
              key={`${event.id}-${bannerKind}`}
              initial={{ opacity: 0, scale: 0.72, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: -10 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              style={{ boxShadow: banner.glowStyle }}
              className={`absolute top-4 right-4 sm:top-6 sm:right-6 z-20 px-4 py-2 rounded-xl border bg-gradient-to-r ${banner.accentClass} backdrop-blur-md pointer-events-none`}
            >
              <div className="font-display text-lg sm:text-2xl font-bold tracking-wider leading-none">
                {banner.title}
              </div>
              <div className="font-mono-tabular text-[10px] sm:text-xs font-semibold tracking-widest opacity-90 mt-1">
                {banner.subtitle}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
