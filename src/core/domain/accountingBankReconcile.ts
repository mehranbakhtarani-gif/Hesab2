import { AccountNode, AutoAccountMapping, BankTransaction, ChequeItem, JournalEntry } from './types';
import { getTodayShamsi, normalizeDigitsToAscii, normalizeFuzzyText } from './accountingData';
import {
  assertPeriodUnlocked,
  assertValidShamsiDate,
  getAccountTitleFromChart,
  normalizeBalancedLines,
  parseShamsiParts,
  resolveAccountCode,
} from './accountingPrimitives';

/* ============================================================================
 * SMART BANK RECONCILIATION MATCHER & BANK STATEMENT PARSER
 * Extracted from accountingCore.ts for clean modularity (pure TS, zero UI).
 * ============================================================================ */

export interface BankMatchCandidate {
  refCode: string;
  sourceKind: 'journal' | 'cheque';
  title: string;
  date: string;
  amountIrr: number;
  score: number;
  reason: string;
}

export interface BankTxMatchResult {
  bankTxId: string;
  candidates: BankMatchCandidate[];
  bestMatch: BankMatchCandidate | null;
}

export interface BankReconciliationSummary {
  bankAccountCode: string;
  statementEndingBalanceIrr: number;
  bookEndingBalanceIrr: number;
  depositsInTransitIrr: number;
  outstandingChequesIrr: number;
  unreconciledBankDepositsIrr: number;
  unreconciledBankWithdrawalsIrr: number;
  adjustedStatementBalanceIrr: number;
  adjustedBookBalanceIrr: number;
  differenceIrr: number;
  isMatched: boolean;
}

function shamsiSerialDay(dateStr: string): number {
  const p = parseShamsiParts(dateStr);
  return p.year * 372 + p.month * 31 + p.day;
}

function isBankAccountCode(accountCode: string | undefined, targetBankCode?: string): boolean {
  const norm = normalizeDigitsToAscii(accountCode ?? '').trim();
  if (targetBankCode) {
    const tNorm = normalizeDigitsToAscii(targetBankCode).trim();
    return norm === tNorm || norm.startsWith(tNorm);
  }
  return norm.startsWith('102');
}

function extractDirectionalBankAmounts(
  j: JournalEntry,
  txType: 'واریز' | 'برداشت',
  targetBankCode?: string
): number[] {
  const lines = Array.isArray(j.lineItems) ? j.lineItems : [];
  if (lines.length > 0) {
    const flows: number[] = [];
    for (const l of lines) {
      if (!isBankAccountCode(l.accountCode, targetBankCode)) continue;
      const debit = Math.max(0, Number(l.debit) || 0);
      const credit = Math.max(0, Number(l.credit) || 0);
      const flow = txType === 'واریز' ? debit - credit : credit - debit;
      if (flow > 0) {
        flows.push(flow);
      }
    }
    if (flows.length > 1) {
      const totalFlow = flows.reduce((s, v) => s + v, 0);
      if (totalFlow > 0) flows.push(totalFlow);
    }
    return flows;
  }

  // Legacy single-line fallback only if summary accountCode itself is a matching bank account
  if (!isBankAccountCode(j.accountCode, targetBankCode)) return [];
  const debit = Math.max(0, Number(j.debit) || 0);
  const credit = Math.max(0, Number(j.credit) || 0);
  const flow = txType === 'واریز' ? debit - credit : credit - debit;
  return flow > 0 ? [flow] : [];
}

const SETTLED_CHEQUE_STATUSES = new Set(['پاس شده', 'برگشتی', 'خرج شده']);

export function matchBankTransactionsToLedger(params: {
  bankTxs: BankTransaction[];
  journals: JournalEntry[];
  cheques: ChequeItem[];
  /** Relative amount tolerance in percent (0..25) for fee-adjusted matching (default 2.5 = ±2.5%, pass 0 for exact match). */
  amountTolerancePct?: number;
  /** Maximum day distance allowed for a fuzzy (non-exact) amount match (default 10 days). */
  maxDateGapDaysForFuzzy?: number;
  /** Optional specific GL bank account code (e.g. '10201') to restrict matching. */
  bankAccountCode?: string;
}): Record<string, BankTxMatchResult> {
  const {
    bankTxs,
    journals,
    cheques,
    amountTolerancePct = 2.5,
    maxDateGapDaysForFuzzy = 10,
    bankAccountCode,
  } = params;
  const safeTolerancePct = Number.isFinite(amountTolerancePct)
    ? Math.max(0, Math.min(25, amountTolerancePct))
    : 0;
  const safeToleranceRatio = safeTolerancePct / 100;
  const results: Record<string, BankTxMatchResult> = {};

  const settledDocNumbers = new Set(
    bankTxs
      .filter((b) => b.reconciled && Boolean(b.matchedDocNumber))
      .map((b) => normalizeDigitsToAscii(b.matchedDocNumber ?? '').trim().toUpperCase())
      .filter(Boolean)
  );

  for (const tx of bankTxs) {
    if (tx.reconciled) {
      results[tx.id] = {
        bankTxId: tx.id,
        candidates: [],
        bestMatch: null,
      };
      continue;
    }

    const candidates: BankMatchCandidate[] = [];
    const txDescNorm = normalizeFuzzyText(`${tx.description} ${tx.bankName}`);
    const txDay = shamsiSerialDay(tx.date);
    const txRefTokens = normalizeDigitsToAscii(`${tx.description} ${tx.matchedDocNumber ?? ''}`)
      .match(/\d{4,}/g) ?? [];

    for (const j of journals) {
      // Exclude draft / non-finalized vouchers
      if (j.status !== 'قطعی') continue;

      // Exclude journals already matched/settled against reconciled bank transactions
      const docNorm = normalizeDigitsToAscii(j.docNumber).trim().toUpperCase();
      if (settledDocNumbers.has(docNorm)) continue;

      // Compare strictly against matching bank line(s) in deposit/withdrawal direction
      const directionalAmounts = extractDirectionalBankAmounts(j, tx.type, bankAccountCode);
      if (directionalAmounts.length === 0) continue;

      let bestBankLineAmt = directionalAmounts[0];
      let bestDiff = Math.abs(bestBankLineAmt - tx.amount);
      for (let idx = 1; idx < directionalAmounts.length; idx += 1) {
        const candAmt = directionalAmounts[idx];
        const diff = Math.abs(candAmt - tx.amount);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestBankLineAmt = candAmt;
        }
      }

      const amtExact = bestDiff === 0;
      const amtClose =
        !amtExact &&
        safeToleranceRatio > 0 &&
        tx.amount > 0 &&
        bestDiff / tx.amount <= safeToleranceRatio;
      if (!amtExact && !amtClose) continue;

      const dayDiff = Math.abs(shamsiSerialDay(j.date) - txDay);
      const jRefNorm = normalizeDigitsToAscii(`${j.docNumber} ${j.reference ?? ''} ${j.description}`);
      const hasConflictingRef =
        txRefTokens.length > 0 &&
        (jRefNorm.match(/\d{4,}/g) ?? []).length > 0 &&
        !txRefTokens.some((tok) => jRefNorm.includes(tok)) &&
        !normalizeFuzzyText(tx.description).includes(normalizeFuzzyText(j.docNumber));

      // Guard against fuzzy amount matches with large date drift or conflicting reference numbers
      if (amtClose && dayDiff > maxDateGapDaysForFuzzy) continue;
      if (amtClose && hasConflictingRef && dayDiff > 4) continue;

      let score = amtExact ? 77 : 54;
      const reasons: string[] = [
        amtExact
          ? `تطابق دقیق خط بانکی (${bankAccountCode || '۱۰۲'})`
          : `مبلغ نزدیک خط بانکی (±${safeTolerancePct.toFixed(1)}٪)`,
        tx.type === 'واریز' ? 'جهت واریز (بدهکار بانک)' : 'جهت برداشت (بستانکار بانک)',
      ];

      if (dayDiff === 0) {
        score += 15;
        reasons.push('هم‌تاریخ دقیق');
      } else if (dayDiff <= 4) {
        score += 9;
        reasons.push('بازه زمانی نزدیک');
      } else if (dayDiff > 30) {
        score -= 10;
        reasons.push('فاصله تاریخی زیاد');
      }

      if (hasConflictingRef) {
        score -= 15;
        reasons.push('هشدار عدم تطابق شماره پیگیری');
      }

      const jWords = normalizeFuzzyText(`${j.description} ${j.partyName ?? ''} ${j.docNumber}`)
        .split(/\s+/)
        .filter((w) => w.length >= 3);
      if (jWords.some((w) => txDescNorm.includes(w))) {
        score += 8;
        reasons.push('هم‌پوشانی شرح/طرف‌حساب');
      }

      candidates.push({
        refCode: j.docNumber,
        sourceKind: 'journal',
        title: `${j.docNumber} — ${j.description}`,
        date: j.date,
        amountIrr: bestBankLineAmt,
        score: Math.max(0, Math.min(100, score)),
        reason: reasons.join(' · '),
      });
    }

    for (const ch of cheques) {
      // Exclude settled/bounced/endorsed cheques or already matched cheque numbers
      if (SETTLED_CHEQUE_STATUSES.has(ch.status)) continue;
      const chNorm = normalizeDigitsToAscii(ch.chequeNumber).trim().toUpperCase();
      if (settledDocNumbers.has(chNorm)) continue;

      // Enforce strict deposit/withdrawal direction match
      const dirMatches =
        (tx.type === 'واریز' && ch.type === 'دریافتنی') ||
        (tx.type === 'برداشت' && ch.type === 'پرداختنی');
      if (!dirMatches) continue;

      const amtDiff = Math.abs(ch.amount - tx.amount);
      if (amtDiff !== 0) continue;

      let score = 74;
      const reasons: string[] = [
        'تطابق مبلغ چک',
        tx.type === 'واریز' ? 'چک دریافتنی' : 'چک پرداختنی',
      ];
      const dayDiff = Math.abs(shamsiSerialDay(ch.dueDate) - txDay);
      if (dayDiff <= 4) {
        score += 16;
        reasons.push('سررسید نزدیک');
      }
      if (
        txDescNorm.includes(normalizeFuzzyText(ch.party)) ||
        txDescNorm.includes(normalizeFuzzyText(ch.chequeNumber))
      ) {
        score += 10;
        reasons.push('تطابق طرف‌حساب/شماره چک');
      }
      candidates.push({
        refCode: ch.chequeNumber,
        sourceKind: 'cheque',
        title: `چک ${ch.chequeNumber} — ${ch.party}`,
        date: ch.dueDate,
        amountIrr: ch.amount,
        score: Math.min(100, score),
        reason: reasons.join(' · '),
      });
    }

    candidates.sort((a, b) => b.score - a.score);
    results[tx.id] = {
      bankTxId: tx.id,
      candidates: candidates.slice(0, 4),
      bestMatch: candidates[0] ?? null,
    };
  }

  return results;
}

/**
 * Computes formal bank reconciliation summary (Statement vs. Book balance).
 */
export function computeBankReconciliationSummary(params: {
  bankAccountCode?: string;
  bankNameFilter?: string;
  statementEndingBalanceIrr: number;
  bankTxs: BankTransaction[];
  journals: JournalEntry[];
  cheques?: ChequeItem[];
  includeDrafts?: boolean;
}): BankReconciliationSummary {
  const {
    bankAccountCode = '10201',
    bankNameFilter,
    statementEndingBalanceIrr,
    bankTxs,
    journals,
    cheques = [],
    includeDrafts = false,
  } = params;
  const targetCode = normalizeDigitsToAscii(bankAccountCode).trim() || '10201';
  const normalizedBankFilter = normalizeDigitsToAscii(bankNameFilter ?? '')
    .trim()
    .toLowerCase();

  let bookEndingBalanceIrr = 0;
  const matchedDocs = new Set(
    bankTxs
      .filter((t) => t.reconciled && t.matchedDocNumber)
      .map((t) => normalizeDigitsToAscii(t.matchedDocNumber ?? '').trim().toUpperCase())
  );

  for (const j of journals) {
    if (!includeDrafts && j.status !== 'قطعی') continue;
    const lines =
      j.lineItems && j.lineItems.length > 0
        ? j.lineItems
        : [{ accountCode: j.accountCode, debit: j.debit, credit: j.credit }];
    for (const l of lines) {
      if (isBankAccountCode(l.accountCode, targetCode)) {
        bookEndingBalanceIrr += (l.debit || 0) - (l.credit || 0);
      }
    }
  }

  const scopedTxs = normalizedBankFilter
    ? bankTxs.filter((t) =>
        normalizeDigitsToAscii(t.bankName || '')
          .trim()
          .toLowerCase()
          .includes(normalizedBankFilter)
      )
    : bankTxs;

  const unreconciledBankDepositsIrr = scopedTxs
    .filter((t) => !t.reconciled && t.type === 'واریز')
    .reduce((s, t) => s + (t.amount || 0), 0);
  const unreconciledBankWithdrawalsIrr = scopedTxs
    .filter((t) => !t.reconciled && t.type === 'برداشت')
    .reduce((s, t) => s + (t.amount || 0), 0);

  let depositsInTransitIrr = 0;
  let outstandingChequesIrr = 0;
  for (const ch of cheques) {
    const chNorm = normalizeDigitsToAscii(ch.chequeNumber).trim().toUpperCase();
    if (matchedDocs.has(chNorm)) continue;
    if (ch.type === 'دریافتنی' && ch.status === 'در جریان') {
      depositsInTransitIrr += ch.remainingAmount ?? ch.amount;
    } else if (ch.type === 'پرداختنی' && (ch.status === 'نزد صندوق' || ch.status === 'در جریان')) {
      outstandingChequesIrr += ch.remainingAmount ?? ch.amount;
    }
  }

  const adjustedStatementBalanceIrr = Math.round(
    statementEndingBalanceIrr + depositsInTransitIrr - outstandingChequesIrr
  );
  const adjustedBookBalanceIrr = Math.round(
    bookEndingBalanceIrr + unreconciledBankDepositsIrr - unreconciledBankWithdrawalsIrr
  );
  const differenceIrr = adjustedStatementBalanceIrr - adjustedBookBalanceIrr;

  return {
    bankAccountCode: targetCode,
    statementEndingBalanceIrr: Math.round(statementEndingBalanceIrr),
    bookEndingBalanceIrr: Math.round(bookEndingBalanceIrr),
    depositsInTransitIrr: Math.round(depositsInTransitIrr),
    outstandingChequesIrr: Math.round(outstandingChequesIrr),
    unreconciledBankDepositsIrr: Math.round(unreconciledBankDepositsIrr),
    unreconciledBankWithdrawalsIrr: Math.round(unreconciledBankWithdrawalsIrr),
    adjustedStatementBalanceIrr,
    adjustedBookBalanceIrr,
    differenceIrr,
    isMatched: Math.abs(differenceIrr) <= 1,
  };
}

const BANK_HEADER_PRESETS: Array<{ bankName: string; dateCol: string; descCol: string; debitCol: string; creditCol: string; refCol: string }> = [
  { bankName: 'بانک ملت', dateCol: 'تاریخ', descCol: 'شرح عملیات', debitCol: 'برداشت', creditCol: 'واریز', refCol: 'شماره پیگیری' },
  { bankName: 'بانک ملی', dateCol: 'تاریخ سند', descCol: 'توضیحات', debitCol: 'بدهکار', creditCol: 'بستانکار', refCol: 'کد پیگیری' },
  { bankName: 'بانک صادرات', dateCol: 'تاریخ', descCol: 'شرح', debitCol: 'برداشت', creditCol: 'واریز', refCol: 'سریال' },
  { bankName: 'بانک تجارت', dateCol: 'تاریخ تراکنش', descCol: 'شرح سند', debitCol: 'مبلغ برداشت', creditCol: 'مبلغ واریز', refCol: 'شماره ارجاع' },
  { bankName: 'بانک سامان', dateCol: 'تاریخ', descCol: 'شرح تراکنش', debitCol: 'بدهکار (ریال)', creditCol: 'بستانکار (ریال)', refCol: 'شناسه' },
  { bankName: 'بانک پاسارگاد', dateCol: 'تاریخ', descCol: 'توضیحات', debitCol: 'مبلغ برداشت', creditCol: 'مبلغ واریز', refCol: 'شماره مرجع' },
  { bankName: 'بانک سپه', dateCol: 'تاریخ', descCol: 'شرح عملیات', debitCol: 'برداشت', creditCol: 'واریز', refCol: 'شماره فیش' },
  { bankName: 'بانک آینده', dateCol: 'تاریخ', descCol: 'شرح', debitCol: 'برداشت', creditCol: 'واریز', refCol: 'کد رهگیری' },
];

export function parseBankStatementRows(rows: string[][]): BankTransaction[] {
  const result: BankTransaction[] = [];
  if (rows.length === 0) return result;

  // Detect Iranian bank CSV preset from header row when available
  const firstRowNorm = rows[0].map((c) => normalizeFuzzyText(c.trim()));
  let detectedBank: string | null = null;
  let colMap: { date: number; desc: number; debit: number; credit: number } | null = null;
  let bestScore = 0;
  for (const preset of BANK_HEADER_PRESETS) {
    const findIdx = (label: string) => {
      const nl = normalizeFuzzyText(label);
      return firstRowNorm.findIndex((h) => h === nl || (nl.length >= 3 && (h.includes(nl) || nl.includes(h))));
    };
    const dateIdx = findIdx(preset.dateCol);
    const descIdx = findIdx(preset.descCol);
    const debitIdx = findIdx(preset.debitCol);
    const creditIdx = findIdx(preset.creditCol);
    const refIdx = findIdx(preset.refCol);
    const score = [dateIdx, descIdx, debitIdx, creditIdx, refIdx].filter((x) => x >= 0).length;
    if (score >= 3 && debitIdx >= 0 && creditIdx >= 0 && score > bestScore) {
      bestScore = score;
      detectedBank = preset.bankName;
      colMap = { date: dateIdx, desc: descIdx, debit: debitIdx, credit: creditIdx };
    }
  }

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i].map((c) => c.trim());
    if (row.length < 3) continue;
    const joinedHeader = normalizeFuzzyText(row.join(' '));
    if (
      i === 0 &&
      (colMap !== null || joinedHeader.includes('تاریخ') || joinedHeader.includes('date') || joinedHeader.includes('مبلغ'))
    ) {
      continue;
    }

    if (colMap && detectedBank) {
      const dateRaw = colMap.date >= 0 ? row[colMap.date] || getTodayShamsi() : getTodayShamsi();
      const dateNorm = normalizeDigitsToAscii(dateRaw).replace(/-/g, '/');
      const description = colMap.desc >= 0 ? row[colMap.desc] || 'تراکنش صورتحساب بانکی' : 'تراکنش صورتحساب بانکی';
      const debitVal = Math.abs(Number(normalizeDigitsToAscii(row[colMap.debit] || '0').replace(/[^0-9.-]/g, '')) || 0);
      const creditVal = Math.abs(Number(normalizeDigitsToAscii(row[colMap.credit] || '0').replace(/[^0-9.-]/g, '')) || 0);
      const amount = debitVal > 0 ? debitVal : creditVal;
      if (amount <= 0) continue;
      result.push({
        id: `bt-imp-${Date.now()}-${i}`,
        bankName: `${detectedBank} — صورتحساب CSV`,
        date: /^\d{4}\/\d{1,2}\/\d{1,2}$/.test(dateNorm) ? dateNorm : getTodayShamsi(),
        description,
        amount,
        type: debitVal > 0 ? 'برداشت' : 'واریز',
        reconciled: false,
      });
      continue;
    }

    // Fallback positional column layouts:
    const looksLikeDateFirst = /\d{4}[/-]\d{1,2}[/-]\d{1,2}/.test(normalizeDigitsToAscii(row[0]));
    const dateRaw = looksLikeDateFirst ? row[0] : row[1] || getTodayShamsi();
    const dateNorm = normalizeDigitsToAscii(dateRaw).replace(/-/g, '/');

    let bankName = looksLikeDateFirst ? row[1] || 'بانک ملت — جاری' : row[0] || 'بانک ملت — جاری';
    let description = row[2] || 'تراکنش صورتحساب بانکی';
    let type: 'واریز' | 'برداشت' = 'واریز';
    let amount = 0;

    if (row.length >= 5) {
      const typeNorm = normalizeFuzzyText(row[3]);
      type = typeNorm.includes('برداشت') || typeNorm.includes('debit') || typeNorm.includes('out') ? 'برداشت' : 'واریز';
      amount = Math.abs(Number(normalizeDigitsToAscii(row[4]).replace(/[^0-9.-]/g, '')) || 0);
    } else if (row.length === 4) {
      const maybeDeposit = Math.abs(Number(normalizeDigitsToAscii(row[2]).replace(/[^0-9.-]/g, '')) || 0);
      const maybeWithdraw = Math.abs(Number(normalizeDigitsToAscii(row[3]).replace(/[^0-9.-]/g, '')) || 0);
      if (maybeDeposit > 0 || maybeWithdraw > 0) {
        description = row[1] || description;
        bankName = 'بانک وارداتی (CSV/Excel)';
        if (maybeWithdraw > maybeDeposit) {
          type = 'برداشت';
          amount = maybeWithdraw;
        } else {
          type = 'واریز';
          amount = maybeDeposit;
        }
      } else {
        const typeNorm = normalizeFuzzyText(row[2]);
        type = typeNorm.includes('برداشت') ? 'برداشت' : 'واریز';
        amount = Math.abs(Number(normalizeDigitsToAscii(row[3]).replace(/[^0-9.-]/g, '')) || 0);
      }
    } else {
      amount = Math.abs(Number(normalizeDigitsToAscii(row[row.length - 1]).replace(/[^0-9.-]/g, '')) || 0);
    }

    if (amount <= 0) continue;
    result.push({
      id: `bt-imp-${Date.now()}-${i}`,
      bankName,
      date: /^\d{4}\/\d{1,2}\/\d{1,2}$/.test(dateNorm) ? dateNorm : getTodayShamsi(),
      description,
      amount,
      type,
      reconciled: false,
    });
  }
  return result;
}

export function buildBankReconciliationAdjustmentJournal(params: {
  tx: BankTransaction;
  adjustmentKind: 'bank_fee' | 'unmatched_clearing';
  docNumber: string;
  counterAccountCode?: string;
  counterAccountName?: string;
  bankAccountCode?: string;
  bankAccountTitle?: string;
  lockedPeriodUntilShamsi?: string;
  accountMapping?: AutoAccountMapping;
  accounts?: AccountNode[];
}): JournalEntry {
  const {
    tx,
    adjustmentKind,
    docNumber,
    counterAccountCode,
    counterAccountName,
    bankAccountCode,
    bankAccountTitle,
    lockedPeriodUntilShamsi,
    accountMapping,
    accounts,
  } = params;
  const dStr = tx.date || getTodayShamsi();
  assertValidShamsiDate(dStr, 'سند تعدیل مغایرت بانکی');
  assertPeriodUnlocked(dStr, lockedPeriodUntilShamsi, 'سند تعدیل مغایرت بانکی');

  const resolvedBankCode =
    normalizeDigitsToAscii(bankAccountCode || '').trim() ||
    resolveAccountCode('bank', accountMapping);
  const resolvedBankTitle =
    bankAccountTitle?.trim() ||
    getAccountTitleFromChart(resolvedBankCode, tx.bankName, accounts);
  const amt = Math.max(0, Math.round(tx.amount));
  const isWithdrawal = tx.type === 'برداشت';

  const acctCode =
    normalizeDigitsToAscii(counterAccountCode || '').trim() ||
    (adjustmentKind === 'bank_fee'
      ? resolveAccountCode('bankFeeExpense', accountMapping)
      : isWithdrawal
      ? resolveAccountCode('ap', accountMapping)
      : resolveAccountCode('ar', accountMapping));
  const defaultCounterName =
    adjustmentKind === 'bank_fee'
      ? 'هزینه کارمزد و خدمات بانکی'
      : isWithdrawal
      ? 'حساب‌های پرداختنی تجاری'
      : 'حساب‌های دریافتنی تجاری';
  const acctName =
    counterAccountName?.trim() ||
    getAccountTitleFromChart(acctCode, defaultCounterName, accounts);

  const desc =
    adjustmentKind === 'bank_fee'
      ? `ثبت کارمزد / هزینه بانکی تطبیق مغایرت (${resolvedBankTitle}) — ${tx.description}`
      : `تسویه مغایرت صورتحساب بانکی (${resolvedBankTitle}) — ${tx.description}`;

  const rawLines = isWithdrawal
    ? [
        { accountCode: acctCode, accountName: acctName, description: desc, debit: amt, credit: 0 },
        { accountCode: resolvedBankCode, accountName: resolvedBankTitle, description: desc, debit: 0, credit: amt },
      ]
    : [
        { accountCode: resolvedBankCode, accountName: resolvedBankTitle, description: desc, debit: amt, credit: 0 },
        { accountCode: acctCode, accountName: acctName, description: desc, debit: 0, credit: amt },
      ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-brec-${tx.id}-${Date.now()}`,
    docNumber,
    date: dStr,
    description: desc,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    costCenter: 'خزانه‌داری',
    voucherType: 'خزانه‌داری',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: `BREC-${tx.id}`,
    lineItems: lines,
  };
}
