import { useEffect, useMemo, useState } from 'react';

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
 * Automatically bypasses virtualization when row count is below `threshold`.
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

  const [scrollTop, setScrollTop] = useState(0);
  const totalCount = rows.length;
  const isVirtualized = totalCount > threshold;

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
    const rawStart = Math.floor(scrollTop / rowHeight) - overscan;
    const startIndex = Math.max(0, Math.min(rawStart, Math.max(0, totalCount - 1)));
    const endIndex = Math.min(totalCount, startIndex + visibleCount + overscan * 2);
    return {
      visibleRows: rows.slice(startIndex, endIndex),
      paddingTop: startIndex * rowHeight,
      paddingBottom: Math.max(0, (totalCount - endIndex) * rowHeight),
      startIndex,
      endIndex,
    };
  }, [rows, isVirtualized, totalCount, scrollTop, rowHeight, viewportHeight, overscan]);

  return {
    isVirtualized,
    ...slice,
    onScroll: setScrollTop,
    totalCount,
  };
}
