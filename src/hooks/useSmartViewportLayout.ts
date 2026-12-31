import { useEffect, useState } from 'react';

export type SmartDeviceScope = 'mobile' | 'tablet' | 'desktop';

export interface SmartViewportLayout {
  deviceScope: SmartDeviceScope;
  viewportWidth: number;
  viewportHeight: number;
  dockWidthPx: number;
  dockHeightPx: number;
  dockBottomGapPx: number;
  sideClearancePx: number;
  canAlignBesideDock: boolean;
  fabBottomPx: number;
  minimizedAiBottomPx: number;
}

const DEFAULT_LAYOUT: SmartViewportLayout = {
  deviceScope: 'desktop',
  viewportWidth: 1280,
  viewportHeight: 800,
  dockWidthPx: 0,
  dockHeightPx: 54,
  dockBottomGapPx: 12,
  sideClearancePx: 0,
  canAlignBesideDock: false,
  fabBottomPx: 78,
  minimizedAiBottomPx: 20,
};

function readCssPxVar(name: string, fallback: number): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return fallback;
  const raw = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const parsed = parseFloat(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function getDeviceScope(width: number): SmartDeviceScope {
  if (width >= 1024) return 'desktop';
  if (width >= 768) return 'tablet';
  return 'mobile';
}

function measureLayout(): SmartViewportLayout {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return DEFAULT_LAYOUT;
  }

  const viewportWidth = window.innerWidth || 1280;
  const viewportHeight = window.innerHeight || 800;
  const deviceScope = getDeviceScope(viewportWidth);
  const dockBottomGapPx = readCssPxVar('--bh-dock-bottom-gap', 12);

  if (deviceScope === 'desktop') {
    return {
      deviceScope,
      viewportWidth,
      viewportHeight,
      dockWidthPx: 0,
      dockHeightPx: 0,
      dockBottomGapPx,
      sideClearancePx: viewportWidth,
      canAlignBesideDock: false,
      fabBottomPx: 20,
      minimizedAiBottomPx: 20,
    };
  }

  const dockEl = document.querySelector<HTMLElement>('.bh-bottom-dock');
  const dockRect = dockEl ? dockEl.getBoundingClientRect() : null;
  const fallbackHeight = readCssPxVar('--bh-dock-height', 54);
  const dockWidthPx = dockRect ? Math.round(dockRect.width) : 0;
  const dockHeightPx = dockRect && dockRect.height > 0 ? Math.round(dockRect.height) : fallbackHeight;

  // Compute remaining horizontal space on each side of the centered dock
  const sideClearancePx = dockWidthPx > 0 ? Math.max(0, Math.round((viewportWidth - dockWidthPx) / 2)) : 0;
  // Minimum space for a 48px circular FAB + outer edge padding (20px) + clean gap to dock (12px) = 80px
  const edgePaddingPx = viewportWidth >= 640 ? 20 : 12;
  const fabSizePx = 48;
  const minGapToDockPx = 12;
  const canAlignBesideDock =
    viewportWidth >= 640 &&
    dockWidthPx > 0 &&
    sideClearancePx >= fabSizePx + edgePaddingPx + minGapToDockPx;

  const fabBottomPx = canAlignBesideDock
    ? Math.round(dockBottomGapPx + Math.max(0, (dockHeightPx - fabSizePx) / 2))
    : Math.round(dockHeightPx + dockBottomGapPx + 12);

  // Minimized AI pill needs ~230px width to sit beside the dock without touching it
  const minAiWidthPx = 230;
  const canAlignAiBesideDock =
    deviceScope === 'tablet' &&
    dockWidthPx > 0 &&
    sideClearancePx >= minAiWidthPx + edgePaddingPx + minGapToDockPx;

  const minimizedAiBottomPx = canAlignAiBesideDock
    ? Math.round(dockBottomGapPx + Math.max(0, (dockHeightPx - 50) / 2))
    : Math.round(dockHeightPx + dockBottomGapPx + 12);

  return {
    deviceScope,
    viewportWidth,
    viewportHeight,
    dockWidthPx,
    dockHeightPx,
    dockBottomGapPx,
    sideClearancePx,
    canAlignBesideDock,
    fabBottomPx,
    minimizedAiBottomPx,
  };
}

function layoutsEqual(a: SmartViewportLayout, b: SmartViewportLayout): boolean {
  return (
    a.deviceScope === b.deviceScope &&
    a.dockWidthPx === b.dockWidthPx &&
    a.dockHeightPx === b.dockHeightPx &&
    a.dockBottomGapPx === b.dockBottomGapPx &&
    a.canAlignBesideDock === b.canAlignBesideDock &&
    a.fabBottomPx === b.fabBottomPx &&
    a.minimizedAiBottomPx === b.minimizedAiBottomPx
  );
}

/**
 * Observes actual rendered viewport and bottom-dock geometry so floating controls
 * (Quick-Add FAB, minimized AI bar, tooltips) align cleanly across mobile, tablet,
 * and desktop without overlapping the navigation dock or floating too high.
 */
export function useSmartViewportLayout(): SmartViewportLayout {
  const [layout, setLayout] = useState<SmartViewportLayout>(() => measureLayout());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    let rafId: number | null = null;
    let dockObserver: ResizeObserver | null = null;
    let observedDock: HTMLElement | null = null;

    const sync = () => {
      const next = measureLayout();
      setLayout((prev) => (layoutsEqual(prev, next) ? prev : next));
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--bh-smart-fab-bottom', `${next.fabBottomPx}px`);
      rootStyle.setProperty('--bh-smart-ai-min-bottom', `${next.minimizedAiBottomPx}px`);

      const currentDock = document.querySelector<HTMLElement>('.bh-bottom-dock');
      if (currentDock !== observedDock) {
        dockObserver?.disconnect();
        observedDock = currentDock;
        if (currentDock && typeof ResizeObserver !== 'undefined') {
          dockObserver = new ResizeObserver(scheduleSync);
          dockObserver.observe(currentDock);
        }
      }
    };

    const scheduleSync = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        sync();
      });
    };

    sync();
    window.addEventListener('resize', scheduleSync, { passive: true });
    window.addEventListener('orientationchange', scheduleSync, { passive: true });
    // Re-sync shortly after mount in case CSS variables/dock animations finish
    const t1 = window.setTimeout(scheduleSync, 150);
    const t2 = window.setTimeout(scheduleSync, 450);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      dockObserver?.disconnect();
      window.removeEventListener('resize', scheduleSync);
      window.removeEventListener('orientationchange', scheduleSync);
    };
  }, []);

  return layout;
}
