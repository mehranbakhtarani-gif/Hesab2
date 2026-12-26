import { JournalEntry } from './types';
import { normalizeDigitsToAscii } from './accountingData';

/* ============================================================================
 * SHARED ACCOUNTING PRIMITIVES (Pure TS, zero UI / zero circular imports)
 * ============================================================================ */

export function normalizeBalancedLines(
  lines: NonNullable<JournalEntry['lineItems']>
): { lines: NonNullable<JournalEntry['lineItems']>; total: number } {
  const clean = lines.filter((l) => l.debit > 0 || l.credit > 0);
  const sumDr = clean.reduce((s, l) => s + Math.round(l.debit), 0);
  const sumCr = clean.reduce((s, l) => s + Math.round(l.credit), 0);
  if (sumDr !== sumCr && clean.length > 0) {
    const diff = sumDr - sumCr;
    // Correct 1-rial rounding differences cleanly on the final opposing line
    if (Math.abs(diff) <= 10) {
      const targetIdx = clean.findIndex((l) => (diff > 0 ? l.credit > 0 : l.debit > 0));
      if (targetIdx >= 0) {
        if (diff > 0) clean[targetIdx].credit += diff;
        else clean[targetIdx].debit += Math.abs(diff);
      }
    }
  }
  const finalTotal = clean.reduce((s, l) => s + Math.round(l.debit), 0);
  return {
    lines: clean.map((l) => ({
      ...l,
      debit: Math.round(l.debit),
      credit: Math.round(l.credit),
    })),
    total: finalTotal,
  };
}

export function parseShamsiParts(dateStr: string): { year: number; month: number; day: number } {
  const norm = normalizeDigitsToAscii(dateStr).trim();
  const [y, m, d] = norm.split('/').map((n) => parseInt(n, 10));
  return {
    year: Number.isFinite(y) && y > 1300 ? y : 1404,
    month: Number.isFinite(m) && m >= 1 && m <= 12 ? m : 9,
    day: Number.isFinite(d) && d >= 1 && d <= 31 ? d : 1,
  };
}
