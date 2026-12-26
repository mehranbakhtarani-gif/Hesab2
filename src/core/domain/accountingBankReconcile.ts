import { BankTransaction, ChequeItem, JournalEntry } from './types';
import { getTodayShamsi, normalizeDigitsToAscii, normalizeFuzzyText } from './accountingData';
import { normalizeBalancedLines, parseShamsiParts } from './accountingPrimitives';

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

function shamsiSerialDay(dateStr: string): number {
  const p = parseShamsiParts(dateStr);
  return p.year * 372 + p.month * 31 + p.day;
}

export function matchBankTransactionsToLedger(params: {
  bankTxs: BankTransaction[];
  journals: JournalEntry[];
  cheques: ChequeItem[];
}): Record<string, BankTxMatchResult> {
  const { bankTxs, journals, cheques } = params;
  const results: Record<string, BankTxMatchResult> = {};

  for (const tx of bankTxs) {
    const candidates: BankMatchCandidate[] = [];
    const txDescNorm = normalizeFuzzyText(`${tx.description} ${tx.bankName}`);
    const txDay = shamsiSerialDay(tx.date);

    for (const j of journals) {
      const amtDiff = Math.abs(j.debit - tx.amount);
      const lineBankMatch = (j.lineItems ?? []).some((l) =>
        normalizeDigitsToAscii(l.accountCode).startsWith('102')
      );
      const amtExact = amtDiff === 0;
      const amtClose = !amtExact && tx.amount > 0 && amtDiff / tx.amount <= 0.025;
      if (!amtExact && !amtClose) continue;

      let score = amtExact ? 65 : 42;
      const reasons: string[] = [amtExact ? 'تطابق دقیق مبلغ' : 'مبلغ نزدیک (±۲.۵٪)'];

      if (lineBankMatch || normalizeDigitsToAscii(j.accountCode).startsWith('102')) {
        score += 12;
        reasons.push('درگیر با حساب بانکی');
      }

      const dayDiff = Math.abs(shamsiSerialDay(j.date) - txDay);
      if (dayDiff === 0) {
        score += 15;
        reasons.push('هم‌تاریخ دقیق');
      } else if (dayDiff <= 4) {
        score += 9;
        reasons.push('بازه زمانی نزدیک');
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
        amountIrr: j.debit,
        score: Math.min(100, score),
        reason: reasons.join(' · '),
      });
    }

    for (const ch of cheques) {
      const amtDiff = Math.abs(ch.amount - tx.amount);
      if (amtDiff !== 0) continue;
      const dirMatches =
        (tx.type === 'واریز' && ch.type === 'دریافتنی') ||
        (tx.type === 'برداشت' && ch.type === 'پرداختنی');
      let score = dirMatches ? 74 : 52;
      const reasons: string[] = ['تطابق مبلغ چک'];
      if (dirMatches) reasons.push(tx.type === 'واریز' ? 'چک دریافتنی' : 'چک پرداختنی');
      const dayDiff = Math.abs(shamsiSerialDay(ch.dueDate) - txDay);
      if (dayDiff <= 4) {
        score += 16;
        reasons.push('سررسید نزدیک');
      }
      if (txDescNorm.includes(normalizeFuzzyText(ch.party)) || txDescNorm.includes(normalizeFuzzyText(ch.chequeNumber))) {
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

export function parseBankStatementRows(rows: string[][]): BankTransaction[] {
  const result: BankTransaction[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i].map((c) => c.trim());
    if (row.length < 3) continue;
    const joinedHeader = normalizeFuzzyText(row.join(' '));
    if (
      i === 0 &&
      (joinedHeader.includes('تاریخ') || joinedHeader.includes('date') || joinedHeader.includes('مبلغ'))
    ) {
      continue;
    }

    // Supported column layouts:
    // 1) [date, bankName, description, type(واریز/برداشت), amount]
    // 2) [date, description, deposit, withdrawal] or [bankName, date, description, type, amount]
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
}): JournalEntry {
  const { tx, adjustmentKind, docNumber, counterAccountCode, counterAccountName } = params;
  const amt = Math.max(0, Math.round(tx.amount));
  const isWithdrawal = tx.type === 'برداشت';

  const acctCode =
    counterAccountCode ||
    (adjustmentKind === 'bank_fee'
      ? '70405'
      : isWithdrawal
      ? '30101'
      : '10401');
  const acctName =
    counterAccountName ||
    (adjustmentKind === 'bank_fee'
      ? 'هزینه کارمزد و خدمات بانکی'
      : isWithdrawal
      ? 'حساب‌های پرداختنی تجاری'
      : 'حساب‌های دریافتنی تجاری');

  const desc =
    adjustmentKind === 'bank_fee'
      ? `ثبت کارمزد / هزینه بانکی تطبیق مغایرت (${tx.bankName}) — ${tx.description}`
      : `تسویه مغایرت صورتحساب بانکی (${tx.bankName}) — ${tx.description}`;

  const rawLines = isWithdrawal
    ? [
        { accountCode: acctCode, accountName: acctName, description: desc, debit: amt, credit: 0 },
        { accountCode: '10201', accountName: tx.bankName, description: desc, debit: 0, credit: amt },
      ]
    : [
        { accountCode: '10201', accountName: tx.bankName, description: desc, debit: amt, credit: 0 },
        { accountCode: acctCode, accountName: acctName, description: desc, debit: 0, credit: amt },
      ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-brec-${tx.id}-${Date.now()}`,
    docNumber,
    date: tx.date || getTodayShamsi(),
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
