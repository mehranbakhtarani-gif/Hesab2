import React, { useCallback, useId, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { BH_EASE, useMotionAllowed } from '../MotionPrimitives';

export interface MiniSparklinePoint {
  label: string;
  value: number;
  secondaryValue?: number;
  subLabel?: string;
}

export type SparklineTone = 'accent' | 'emerald' | 'cyan' | 'amber' | 'cashflow';

interface MiniCashflowSparklineProps {
  points: MiniSparklinePoint[];
  /** Optional comparison series (e.g., outflow vs inflow) */
  comparePoints?: number[];
  tone?: SparklineTone;
  /** Render split positive/negative fill around zero baseline */
  zeroBaseline?: boolean;
  /** Delay before draw animation begins (seconds) */
  delay?: number;
  /** Height class for the chart container */
  heightClass?: string;
  /** Accessible label describing the miniature chart */
  ariaLabel: string;
  /** Called when the user hovers/scrubs a data point (or leaves) */
  onActivePointChange?: (point: MiniSparklinePoint | null, index: number | null) => void;
  /** Optional compact label shown when there is no movement yet */
  emptyLabel?: string;
}

const TONE_PALETTE: Record<
  Exclude<SparklineTone, 'cashflow'>,
  { stroke: string; fillTop: string; dot: string; glow: string }
> = {
  accent: {
    stroke: '#6760FD',
    fillTop: '#6760FD',
    dot: '#817BFF',
    glow: 'rgba(103, 96, 253, 0.35)',
  },
  emerald: {
    stroke: '#10B981',
    fillTop: '#10B981',
    dot: '#34D399',
    glow: 'rgba(16, 185, 129, 0.35)',
  },
  cyan: {
    stroke: '#0EA5E9',
    fillTop: '#38BDF8',
    dot: '#38BDF8',
    glow: 'rgba(14, 165, 233, 0.34)',
  },
  amber: {
    stroke: '#D97706',
    fillTop: '#F59E0B',
    dot: '#FBBF24',
    glow: 'rgba(217, 119, 6, 0.34)',
  },
};

const SVG_W = 200;
const SVG_H = 52;
const PAD_X = 6;
const PAD_TOP = 8;
const PAD_BOTTOM = 7;

/**
 * Generates a smooth monotone-safe cubic Bezier SVG path that avoids
 * unrealistic vertical overshoots between adjacent data points.
 */
function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M${coords[0].x.toFixed(1)},${coords[0].y.toFixed(1)}`;
  if (coords.length === 2) {
    return `M${coords[0].x.toFixed(1)},${coords[0].y.toFixed(1)} L${coords[1].x.toFixed(1)},${coords[1].y.toFixed(1)}`;
  }

  let d = `M${coords[0].x.toFixed(1)},${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];

    const tension = 0.22;
    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const rawCp1y = p1.y + (p2.y - p0.y) * tension;
    const rawCp2y = p2.y - (p3.y - p1.y) * tension;

    const minY = Math.min(p1.y, p2.y);
    const maxY = Math.max(p1.y, p2.y);
    const cp1y = Math.max(minY, Math.min(maxY, rawCp1y));
    const cp2y = Math.max(minY, Math.min(maxY, rawCp2y));

    d += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

export const MiniCashflowSparkline: React.FC<MiniCashflowSparklineProps> = ({
  points,
  comparePoints,
  tone = 'accent',
  zeroBaseline = false,
  delay = 0.08,
  heightClass = 'h-12',
  ariaLabel,
  onActivePointChange,
  emptyLabel = 'بدون گردش ثبت‌شده',
}) => {
  const allowed = useMotionAllowed();
  const rawId = useId();
  const uid = rawId.replace(/:/g, '');
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const hasData = useMemo(() => {
    if (points.length === 0) return false;
    return points.some((p) => p.value !== 0) || (comparePoints?.some((v) => v !== 0) ?? false);
  }, [points, comparePoints]);

  const geometry = useMemo(() => {
    const plotW = SVG_W - PAD_X * 2;
    const plotH = SVG_H - PAD_TOP - PAD_BOTTOM;

    if (!hasData || points.length === 0) {
      const midY = PAD_TOP + plotH * 0.62;
      return {
        isFlat: true,
        coords: [] as Array<{ x: number; y: number }>,
        compareCoords: [] as Array<{ x: number; y: number }>,
        linePath: `M${PAD_X},${midY.toFixed(1)} L${SVG_W - PAD_X},${midY.toFixed(1)}`,
        areaPath: '',
        comparePath: '',
        baselineY: midY,
        zeroPct: 100,
      };
    }

    const effectivePoints =
      points.length === 1
        ? [{ ...points[0] }, { ...points[0] }]
        : points;

    const allVals = effectivePoints.map((p) => p.value);
    if (comparePoints && comparePoints.length > 0) {
      allVals.push(...comparePoints);
    }
    if (zeroBaseline) {
      allVals.push(0);
    }

    let minVal = Math.min(...allVals);
    let maxVal = Math.max(...allVals);
    if (minVal === maxVal) {
      if (maxVal === 0) {
        minVal = -1;
        maxVal = 1;
      } else {
        minVal = minVal > 0 ? 0 : minVal * 1.2;
        maxVal = maxVal > 0 ? maxVal * 1.15 : 0;
      }
    }
    const span = Math.max(1e-6, maxVal - minVal);

    const toY = (v: number) => PAD_TOP + plotH - ((v - minVal) / span) * plotH;
    const toX = (idx: number, len: number) =>
      len <= 1 ? PAD_X + plotW / 2 : PAD_X + (idx / (len - 1)) * plotW;

    const coords = effectivePoints.map((p, idx) => ({
      x: toX(idx, effectivePoints.length),
      y: toY(p.value),
    }));

    const linePath = buildSmoothPath(coords);
    const baselineY = zeroBaseline ? toY(0) : SVG_H - PAD_BOTTOM;
    const clampedBase = Math.max(PAD_TOP, Math.min(SVG_H - PAD_BOTTOM, baselineY));

    const first = coords[0];
    const last = coords[coords.length - 1];
    const areaPath = `${linePath} L${last.x.toFixed(1)},${clampedBase.toFixed(1)} L${first.x.toFixed(1)},${clampedBase.toFixed(1)} Z`;

    let compareCoords: Array<{ x: number; y: number }> = [];
    let comparePath = '';
    if (comparePoints && comparePoints.length >= 2) {
      compareCoords = comparePoints.map((v, idx) => ({
        x: toX(idx, comparePoints.length),
        y: toY(v),
      }));
      comparePath = buildSmoothPath(compareCoords);
    }

    const zeroPct = Math.max(5, Math.min(95, (clampedBase / SVG_H) * 100));

    return {
      isFlat: false,
      coords: points.length === 1 ? [coords[1]] : coords,
      compareCoords,
      linePath,
      areaPath,
      comparePath,
      baselineY: clampedBase,
      zeroPct,
    };
  }, [hasData, points, comparePoints, zeroBaseline]);

  const handlePointerUpdate = useCallback(
    (clientX: number) => {
      if (!hasData || points.length === 0 || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      // Map screen X (left -> right matches SVG coordinate space even inside RTL)
      const rel = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const idx =
        points.length === 1 ? 0 : Math.min(points.length - 1, Math.round(rel * (points.length - 1)));
      if (idx !== activeIdx) {
        setActiveIdx(idx);
        onActivePointChange?.(points[idx], idx);
      }
    },
    [hasData, points, activeIdx, onActivePointChange]
  );

  const handlePointerLeave = useCallback(() => {
    if (activeIdx !== null) {
      setActiveIdx(null);
      onActivePointChange?.(null, null);
    }
  }, [activeIdx, onActivePointChange]);

  const isCashflowMode = tone === 'cashflow';
  const staticPalette = TONE_PALETTE[isCashflowMode ? 'emerald' : tone];
  const lastCoord = geometry.coords[geometry.coords.length - 1] ?? null;
  const activeCoord =
    activeIdx !== null && geometry.coords[activeIdx] ? geometry.coords[activeIdx] : null;
  const activePoint = activeIdx !== null ? points[activeIdx] : null;

  const activeDotColor = isCashflowMode
    ? (activePoint?.value ?? 0) >= 0
      ? '#10B981'
      : '#F43F5E'
    : staticPalette.dot;

  const endDotColor = isCashflowMode
    ? (points[points.length - 1]?.value ?? 0) >= 0
      ? '#10B981'
      : '#F43F5E'
    : staticPalette.dot;

  return (
    <div
      ref={containerRef}
      dir="ltr"
      role="img"
      aria-label={ariaLabel}
      onPointerMove={(e) => handlePointerUpdate(e.clientX)}
      onPointerDown={(e) => {
        if (e.pointerType !== 'mouse') handlePointerUpdate(e.clientX);
      }}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={handlePointerLeave}
      className={`relative w-full ${heightClass} select-none touch-pan-y`}
    >
      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible"
      >
        <defs>
          {isCashflowMode ? (
            <>
              <linearGradient id={`cf-stroke-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10B981" />
                <stop offset={`${geometry.zeroPct}%`} stopColor="#10B981" />
                <stop offset={`${geometry.zeroPct}%`} stopColor="#F43F5E" />
                <stop offset="100%" stopColor="#F43F5E" />
              </linearGradient>
              <linearGradient id={`cf-fill-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.34" />
                <stop offset={`${geometry.zeroPct}%`} stopColor="#10B981" stopOpacity="0.04" />
                <stop offset={`${geometry.zeroPct}%`} stopColor="#F43F5E" stopOpacity="0.06" />
                <stop offset="100%" stopColor="#F43F5E" stopOpacity="0.32" />
              </linearGradient>
            </>
          ) : (
            <linearGradient id={`sp-fill-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={staticPalette.fillTop} stopOpacity="0.32" />
              <stop offset="100%" stopColor={staticPalette.fillTop} stopOpacity="0.0" />
            </linearGradient>
          )}
        </defs>

        {/* Subtle reference zero/base line */}
        <line
          x1={PAD_X}
          y1={geometry.baselineY}
          x2={SVG_W - PAD_X}
          y2={geometry.baselineY}
          stroke="var(--aura-divider)"
          strokeWidth={zeroBaseline ? 1 : 0.85}
          strokeDasharray={geometry.isFlat || zeroBaseline ? '3 3' : undefined}
          opacity={geometry.isFlat ? 0.8 : 0.65}
          vectorEffect="non-scaling-stroke"
        />

        {!geometry.isFlat && (
          <>
            {/* Optional secondary comparison curve (e.g. outflow reference) */}
            {geometry.comparePath && (
              <motion.path
                d={geometry.comparePath}
                fill="none"
                stroke="#F43F5E"
                strokeWidth="1.25"
                strokeDasharray="2.5 3"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                initial={allowed ? { pathLength: 0, opacity: 0 } : false}
                animate={{ pathLength: 1, opacity: 0.45 }}
                transition={
                  allowed
                    ? { duration: 0.72, delay: delay + 0.08, ease: BH_EASE }
                    : { duration: 0 }
                }
              />
            )}

            {/* Soft gradient area fill */}
            {geometry.areaPath && (
              <motion.path
                d={geometry.areaPath}
                fill={isCashflowMode ? `url(#cf-fill-${uid})` : `url(#sp-fill-${uid})`}
                initial={allowed ? { opacity: 0, y: 4 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={
                  allowed
                    ? { duration: 0.55, delay: delay + 0.14, ease: BH_EASE }
                    : { duration: 0 }
                }
              />
            )}

            {/* Primary crisp Bezier curve with draw-in animation */}
            <motion.path
              d={geometry.linePath}
              fill="none"
              stroke={isCashflowMode ? `url(#cf-stroke-${uid})` : staticPalette.stroke}
              strokeWidth="2.15"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              initial={allowed ? { pathLength: 0, opacity: 0.35 } : false}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={
                allowed
                  ? { duration: 0.75, delay, ease: BH_EASE }
                  : { duration: 0 }
              }
            />

            {/* Vertical scrub hairline when inspecting a point */}
            {activeCoord && (
              <line
                x1={activeCoord.x}
                y1={PAD_TOP - 3}
                x2={activeCoord.x}
                y2={SVG_H - PAD_BOTTOM + 2}
                stroke={activeDotColor}
                strokeWidth="1"
                strokeDasharray="2 2"
                opacity="0.55"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </>
        )}
      </svg>

      {/* Non-distorting HTML resting endpoint dot */}
      {lastCoord && !geometry.isFlat && activeIdx === null && (
        <motion.span
          aria-hidden="true"
          initial={allowed ? { opacity: 0, scale: 0.35 } : false}
          animate={{ opacity: 1, scale: 1 }}
          transition={
            allowed
              ? { duration: 0.28, delay: delay + 0.62, ease: BH_EASE }
              : { duration: 0 }
          }
          style={{
            left: `${(lastCoord.x / SVG_W) * 100}%`,
            top: `${(lastCoord.y / SVG_H) * 100}%`,
            backgroundColor: endDotColor,
            boxShadow: `0 0 0 3.5px color-mix(in srgb, ${endDotColor} 22%, transparent)`,
          }}
          className="pointer-events-none absolute w-2 h-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-white/80 dark:ring-slate-900/70"
        />
      )}

      {/* Non-distorting HTML dot marker for scrubbed active point */}
      {activeCoord && !geometry.isFlat && (
        <span
          aria-hidden="true"
          style={{
            left: `${(activeCoord.x / SVG_W) * 100}%`,
            top: `${(activeCoord.y / SVG_H) * 100}%`,
            backgroundColor: activeDotColor,
            boxShadow: `0 0 0 4px color-mix(in srgb, ${activeDotColor} 26%, transparent)`,
          }}
          className="pointer-events-none absolute w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white transition-[left,top] duration-100 ease-out"
        />
      )}

      {/* Subtle flat-state label when no movement exists yet */}
      {geometry.isFlat && (
        <>
          <span
            aria-hidden="true"
            style={{
              right: `${(PAD_X / SVG_W) * 100}%`,
              top: `${(geometry.baselineY / SVG_H) * 100}%`,
            }}
            className="pointer-events-none absolute w-1.5 h-1.5 translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--aura-text-muted)] opacity-45"
          />
          <span
            dir="rtl"
            className="pointer-events-none absolute inset-x-0 bottom-0 text-[10px] font-medium text-[var(--aura-text-muted)] text-center opacity-80"
          >
            {emptyLabel}
          </span>
        </>
      )}
    </div>
  );
};
