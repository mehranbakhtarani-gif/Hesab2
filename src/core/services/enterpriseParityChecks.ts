import {
  JournalEntry,
  PartyRecord,
  TrialBalanceRow,
} from '../domain/types';
import { normalizeDigitsToAscii } from '../domain/accountingData';
import { buildPartyStatement } from './holooCorporateEngine';
import { MAX_ROUNDING_TOLERANCE_IRR } from '../domain/accountingPrimitives';

/* ============================================================================
 * ENTERPRISE REPORTING, GL RECONCILIATION & MULTI-COMPANY CONSOLIDATION
 * Pure TypeScript, zero UI dependencies, 100% GL-driven.
 * ============================================================================ */

export interface FinancialStatementsFromGL {
  balanceSheet: {
    currentAssetsIrr: number;
    nonCurrentAssetsIrr: number;
    totalAssetsIrr: number;
    currentLiabilitiesIrr: number;
    nonCurrentLiabilitiesIrr: number;
    totalLiabilitiesIrr: number;
    equityBeforeIncomeIrr: number;
    netIncomeIrr: number;
    totalEquityWithIncomeIrr: number;
    differenceIrr: number;
    isBalanced: boolean;
  };
  profitAndLoss: {
    grossRevenueIrr: number;
    salesReturnsIrr: number;
    netRevenueIrr: number;
    cogsIrr: number;
    grossProfitIrr: number;
    operatingExpensesIrr: number;
    netIncomeIrr: number;
  };
  cashFlowSummary: {
    openingCashAndBankIrr: number;
    totalInflowIrr: number;
    totalOutflowIrr: number;
    netChangeIrr: number;
    closingCashAndBankIrr: number;
  };
}

function rowNetDebit(r: TrialBalanceRow): number {
  return (r.closingDebit || 0) - (r.closingCredit || 0);
}

function rowNetCredit(r: TrialBalanceRow): number {
  return (r.closingCredit || 0) - (r.closingDebit || 0);
}

/**
 * Computes Balance Sheet, P&L, and Cash/Bank movement summary strictly from GL rows & journals.
 */
export function computeFinancialStatementsFromGL(params: {
  trialRows: TrialBalanceRow[];
  journals: JournalEntry[];
  includeDrafts?: boolean;
}): FinancialStatementsFromGL {
  const { trialRows, journals, includeDrafts = false } = params;

  let currentAssetsIrr = 0;
  let nonCurrentAssetsIrr = 0;
  let currentLiabilitiesIrr = 0;
  let nonCurrentLiabilitiesIrr = 0;
  let equityBeforeIncomeIrr = 0;

  let grossRevenueIrr = 0;
  let salesReturnsIrr = 0;
  let cogsIrr = 0;
  let operatingExpensesIrr = 0;

  let openingCashAndBankIrr = 0;
  let closingCashAndBankIrr = 0;

  for (const r of trialRows) {
    const code = normalizeDigitsToAscii(r.code || '').trim();
    if (!code) continue;

    // 1xx: Current Assets, 2xx: Non-Current Assets (contra 20199 is naturally negative debit)
    if (code.startsWith('1')) {
      currentAssetsIrr += rowNetDebit(r);
      if (code.startsWith('101') || code.startsWith('102')) {
        openingCashAndBankIrr += (r.openingDebit || 0) - (r.openingCredit || 0);
        closingCashAndBankIrr += rowNetDebit(r);
      }
    } else if (code.startsWith('2')) {
      nonCurrentAssetsIrr += rowNetDebit(r);
    } else if (code.startsWith('3')) {
      currentLiabilitiesIrr += rowNetCredit(r);
    } else if (code.startsWith('4')) {
      nonCurrentLiabilitiesIrr += rowNetCredit(r);
    } else if (code.startsWith('5')) {
      equityBeforeIncomeIrr += rowNetCredit(r);
    } else if (code.startsWith('60102')) {
      salesReturnsIrr += rowNetDebit(r);
    } else if (code.startsWith('6')) {
      grossRevenueIrr += rowNetCredit(r);
    } else if (code.startsWith('701')) {
      cogsIrr += rowNetDebit(r);
    } else if (code.startsWith('7')) {
      operatingExpensesIrr += rowNetDebit(r);
    }
  }

  let totalInflowIrr = 0;
  let totalOutflowIrr = 0;
  for (const j of journals) {
    if (!includeDrafts && j.status === 'پیش‌نویس') continue;
    if (j.isOpeningEntry) continue;
    const lines =
      j.lineItems && j.lineItems.length > 0
        ? j.lineItems
        : [{ accountCode: j.accountCode, debit: j.debit, credit: j.credit }];
    for (const l of lines) {
      const code = normalizeDigitsToAscii(l.accountCode || '').trim();
      if (code.startsWith('101') || code.startsWith('102')) {
        totalInflowIrr += l.debit || 0;
        totalOutflowIrr += l.credit || 0;
      }
    }
  }

  const netRevenueIrr = grossRevenueIrr - salesReturnsIrr;
  const grossProfitIrr = netRevenueIrr - cogsIrr;
  const netIncomeIrr = grossProfitIrr - operatingExpensesIrr;

  const totalAssetsIrr = Math.round(currentAssetsIrr + nonCurrentAssetsIrr);
  const totalLiabilitiesIrr = Math.round(currentLiabilitiesIrr + nonCurrentLiabilitiesIrr);
  const totalEquityWithIncomeIrr = Math.round(equityBeforeIncomeIrr + netIncomeIrr);
  const differenceIrr = totalAssetsIrr - (totalLiabilitiesIrr + totalEquityWithIncomeIrr);

  return {
    balanceSheet: {
      currentAssetsIrr: Math.round(currentAssetsIrr),
      nonCurrentAssetsIrr: Math.round(nonCurrentAssetsIrr),
      totalAssetsIrr,
      currentLiabilitiesIrr: Math.round(currentLiabilitiesIrr),
      nonCurrentLiabilitiesIrr: Math.round(nonCurrentLiabilitiesIrr),
      totalLiabilitiesIrr,
      equityBeforeIncomeIrr: Math.round(equityBeforeIncomeIrr),
      netIncomeIrr: Math.round(netIncomeIrr),
      totalEquityWithIncomeIrr,
      differenceIrr,
      isBalanced: Math.abs(differenceIrr) <= MAX_ROUNDING_TOLERANCE_IRR,
    },
    profitAndLoss: {
      grossRevenueIrr: Math.round(grossRevenueIrr),
      salesReturnsIrr: Math.round(salesReturnsIrr),
      netRevenueIrr: Math.round(netRevenueIrr),
      cogsIrr: Math.round(cogsIrr),
      grossProfitIrr: Math.round(grossProfitIrr),
      operatingExpensesIrr: Math.round(operatingExpensesIrr),
      netIncomeIrr: Math.round(netIncomeIrr),
    },
    cashFlowSummary: {
      openingCashAndBankIrr: Math.round(openingCashAndBankIrr),
      totalInflowIrr: Math.round(totalInflowIrr),
      totalOutflowIrr: Math.round(totalOutflowIrr),
      netChangeIrr: Math.round(totalInflowIrr - totalOutflowIrr),
      closingCashAndBankIrr: Math.round(closingCashAndBankIrr),
    },
  };
}

export interface SubsidiaryReconciliationReport {
  arControlCode: string;
  apControlCode: string;
  arGlNetDebitIrr: number;
  apGlNetCreditIrr: number;
  partySubLedgerNetDebitIrr: number;
  unassignedArIrr: number;
  unassignedApIrr: number;
  isReconciled: boolean;
  details: Array<{
    partyId: string;
    partyName: string;
    glBalanceIrr: number;
    rowCount: number;
  }>;
}

/**
 * Reconciles GL control accounts (10401 AR & 30101 AP) against per-party GL-only sub-ledgers.
 */
export function reconcileSubsidiaryControlAccounts(params: {
  parties: PartyRecord[];
  journals: JournalEntry[];
  trialRows: TrialBalanceRow[];
  arControlCode?: string;
  apControlCode?: string;
  includeDrafts?: boolean;
}): SubsidiaryReconciliationReport {
  const {
    parties,
    journals,
    trialRows,
    arControlCode = '10401',
    apControlCode = '30101',
    includeDrafts = false,
  } = params;

  const arRow = trialRows.find((r) => normalizeDigitsToAscii(r.code) === arControlCode);
  const apRow = trialRows.find((r) => normalizeDigitsToAscii(r.code) === apControlCode);
  const arGlNetDebitIrr = arRow ? rowNetDebit(arRow) : 0;
  const apGlNetCreditIrr = apRow ? rowNetCredit(apRow) : 0;

  let partySubLedgerNetDebitIrr = 0;
  const details: SubsidiaryReconciliationReport['details'] = [];

  for (const party of parties) {
    const stmt = buildPartyStatement({
      party,
      invoices: [],
      journals,
      glOnly: true,
      includeDrafts,
    });
    partySubLedgerNetDebitIrr += stmt.closingBalance;
    details.push({
      partyId: party.id,
      partyName: party.name,
      glBalanceIrr: Math.round(stmt.closingBalance),
      rowCount: stmt.rows.length,
    });
  }

  // Sum AR/AP lines without a matching party in `parties`
  const partyNames = new Set(parties.map((p) => p.name.trim().toLowerCase()));
  let unassignedArIrr = 0;
  let unassignedApIrr = 0;
  for (const j of journals) {
    if (!includeDrafts && j.status === 'پیش‌نویس') continue;
    const lines = j.lineItems ?? [];
    for (const l of lines) {
      const code = normalizeDigitsToAscii(l.accountCode || '').trim();
      if (code !== arControlCode && code !== apControlCode) continue;
      const name = (l.partyName || j.partyName || '').trim().toLowerCase();
      if (!name || !partyNames.has(name)) {
        if (code === arControlCode) unassignedArIrr += (l.debit || 0) - (l.credit || 0);
        if (code === apControlCode) unassignedApIrr += (l.credit || 0) - (l.debit || 0);
      }
    }
  }

  const expectedGlNetDebit = arGlNetDebitIrr - apGlNetCreditIrr;
  const diff = Math.abs(
    expectedGlNetDebit - (partySubLedgerNetDebitIrr + unassignedArIrr - unassignedApIrr)
  );

  return {
    arControlCode,
    apControlCode,
    arGlNetDebitIrr: Math.round(arGlNetDebitIrr),
    apGlNetCreditIrr: Math.round(apGlNetCreditIrr),
    partySubLedgerNetDebitIrr: Math.round(partySubLedgerNetDebitIrr),
    unassignedArIrr: Math.round(unassignedArIrr),
    unassignedApIrr: Math.round(unassignedApIrr),
    isReconciled: diff <= MAX_ROUNDING_TOLERANCE_IRR,
    details,
  };
}

export interface ConsolidatedTrialBalanceResult {
  companyIds: string[];
  rows: TrialBalanceRow[];
  eliminatedAccountCodes: string[];
  totalClosingDebitIrr: number;
  totalClosingCreditIrr: number;
  isBalanced: boolean;
}

/**
 * Multi-company consolidated 6-column Trial Balance combiner with optional intercompany elimination.
 */
export function computeConsolidatedTrialBalance(params: {
  entities: Array<{
    companyId: string;
    trialRows: TrialBalanceRow[];
  }>;
  intercompanyPrefixes?: string[];
}): ConsolidatedTrialBalanceResult {
  const { entities, intercompanyPrefixes = [] } = params;
  const cleanPrefixes = intercompanyPrefixes.map((p) => normalizeDigitsToAscii(p).trim()).filter(Boolean);
  const map = new Map<string, TrialBalanceRow>();
  const eliminatedSet = new Set<string>();

  for (const entity of entities) {
    for (const r of entity.trialRows) {
      const code = normalizeDigitsToAscii(r.code || '').trim();
      if (!code) continue;
      if (cleanPrefixes.some((p) => code.startsWith(p))) {
        eliminatedSet.add(code);
        continue;
      }
      const existing = map.get(code);
      if (!existing) {
        map.set(code, { ...r, code });
      } else {
        const od = (existing.openingDebit || 0) + (r.openingDebit || 0);
        const oc = (existing.openingCredit || 0) + (r.openingCredit || 0);
        const pd = (existing.turnoverDebit || 0) + (r.turnoverDebit || 0);
        const pc = (existing.turnoverCredit || 0) + (r.turnoverCredit || 0);
        const net = od + pd - (oc + pc);
        map.set(code, {
          ...existing,
          openingDebit: od,
          openingCredit: oc,
          turnoverDebit: pd,
          turnoverCredit: pc,
          closingDebit: net > 0 ? net : 0,
          closingCredit: net < 0 ? Math.abs(net) : 0,
        });
      }
    }
  }

  const rows = Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code, 'en'));
  const totalClosingDebitIrr = rows.reduce((s, r) => s + (r.closingDebit || 0), 0);
  const totalClosingCreditIrr = rows.reduce((s, r) => s + (r.closingCredit || 0), 0);

  return {
    companyIds: entities.map((e) => e.companyId),
    rows,
    eliminatedAccountCodes: Array.from(eliminatedSet).sort(),
    totalClosingDebitIrr: Math.round(totalClosingDebitIrr),
    totalClosingCreditIrr: Math.round(totalClosingCreditIrr),
    isBalanced: Math.abs(totalClosingDebitIrr - totalClosingCreditIrr) <= MAX_ROUNDING_TOLERANCE_IRR,
  };
}
