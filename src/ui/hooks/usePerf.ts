import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * Debounces rapidly changing values (e.g. search/filter queries)
 * to prevent wasted recomputations and re-renders on large tables.
 */
export function useDebouncedValue<T>(value: T, delayMs = 180): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

export interface WindowedRowsResult<T> {
  isVirtualized: boolean;
  visibleRows: T[];
  paddingTop: number;
  paddingBottom: number;
  onScroll: (scrollTop: number) => void;
  startIndex: number;
  endIndex: number;
  totalCount: number;
}

/**
 * Lightweight zero-dependency row windowing hook for smooth 60fps scrolling
 * on tables with thousands of accounting records (invoices, journals, parties, kardex).
 * Throttles scroll updates via rAF and only triggers a React render when the
 * quantized startIndex actually changes. Automatically bypasses virtualization
 * when row count is below `threshold`.
 */
export function useWindowedRows<T>(
  rows: readonly T[],
  options?: {
    rowHeight?: number;
    viewportHeight?: number;
    overscan?: number;
    threshold?: number;
  }
): WindowedRowsResult<T> {
  const rowHeight = options?.rowHeight ?? 52;
  const viewportHeight = options?.viewportHeight ?? 560;
  const overscan = options?.overscan ?? 8;
  const threshold = options?.threshold ?? 100;

  const [startIndexState, setStartIndexState] = useState(0);
  const rafRef = useRef<number | null>(null);
  const latestScrollTopRef = useRef(0);
  const totalCount = rows.length;
  const isVirtualized = totalCount > threshold;

  const computeStartIndex = useCallback(
    (scrollTop: number) => {
      if (totalCount <= threshold) return 0;
      const rawStart = Math.floor(scrollTop / rowHeight) - overscan;
      return Math.max(0, Math.min(rawStart, Math.max(0, totalCount - 1)));
    },
    [totalCount, threshold, rowHeight, overscan]
  );

  useEffect(() => {
    if (!isVirtualized) {
      setStartIndexState((prev) => (prev === 0 ? prev : 0));
      return;
    }
    const maxStart = Math.max(0, totalCount - 1);
    setStartIndexState((prev) => (prev > maxStart ? maxStart : prev));
  }, [isVirtualized, totalCount]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const onScroll = useCallback(
    (nextScrollTop: number) => {
      latestScrollTopRef.current = nextScrollTop;
      if (!isVirtualized) return;
      if (typeof window === 'undefined') {
        const nextIdx = computeStartIndex(nextScrollTop);
        setStartIndexState((prev) => (prev === nextIdx ? prev : nextIdx));
        return;
      }
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const nextIdx = computeStartIndex(latestScrollTopRef.current);
        setStartIndexState((prev) => (prev === nextIdx ? prev : nextIdx));
      });
    },
    [isVirtualized, computeStartIndex]
  );

  const slice = useMemo(() => {
    if (!isVirtualized) {
      return {
        visibleRows: rows as T[],
        paddingTop: 0,
        paddingBottom: 0,
        startIndex: 0,
        endIndex: totalCount,
      };
    }
    const visibleCount = Math.ceil(viewportHeight / rowHeight);
    const startIndex = Math.max(0, Math.min(startIndexState, Math.max(0, totalCount - 1)));
    const endIndex = Math.min(totalCount, startIndex + visibleCount + overscan * 2);
    return {
      visibleRows: rows.slice(startIndex, endIndex),
      paddingTop: startIndex * rowHeight,
      paddingBottom: Math.max(0, (totalCount - endIndex) * rowHeight),
      startIndex,
      endIndex,
    };
  }, [rows, isVirtualized, totalCount, startIndexState, rowHeight, viewportHeight, overscan]);

  return {
    isVirtualized,
    ...slice,
    onScroll,
    totalCount,
  };
}
