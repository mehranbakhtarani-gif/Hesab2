import {
  AccountNode,
  AutoAccountMapping,
  JournalEntry,
  PartyRecord,
  TrialBalanceRow,
} from '../domain/types';
import { normalizeDigitsToAscii, normalizeFuzzyText } from '../domain/accountingData';
import { buildPartyStatement } from './holooCorporateEngine';
import { MAX_ROUNDING_TOLERANCE_IRR, resolveAccountCode } from '../domain/accountingPrimitives';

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

function buildAccountLookup(accounts?: AccountNode[]): Map<string, AccountNode> {
  const map = new Map<string, AccountNode>();
  for (const a of accounts ?? []) {
    const code = normalizeDigitsToAscii(a.code || '').trim();
    if (code) map.set(code, a);
  }
  return map;
}

function findAccountMeta(code: string, lookup: Map<string, AccountNode>): AccountNode | undefined {
  const direct = lookup.get(code);
  if (direct) return direct;
  let cur = code;
  while (cur.length > 1) {
    cur = cur.slice(0, -1);
    const parent = lookup.get(cur);
    if (parent) return parent;
  }
  return undefined;
}

function isCogsAccount(code: string, meta: AccountNode | undefined, cogsCode: string): boolean {
  if (code === cogsCode || code.startsWith(cogsCode.slice(0, 3))) return true;
  if (meta) {
    const t = normalizeFuzzyText(meta.title || '');
    if (t.includes('بهای تمام') || t.includes('cogs')) return true;
  }
  return false;
}

/**
 * Computes Balance Sheet, P&L, and Cash/Bank movement summary strictly from GL rows & journals.
 * Uses chart-of-accounts metadata (`group`/`level`/`parentCode`/titles) when provided, falling back to standard prefixes.
 */
export function computeFinancialStatementsFromGL(params: {
  trialRows: TrialBalanceRow[];
  /** Optional pre-closing trial rows used strictly for Profit & Loss on closed fiscal years. */
  performanceTrialRows?: TrialBalanceRow[];
  journals: JournalEntry[];
  includeDrafts?: boolean;
  accounts?: AccountNode[];
  accountMapping?: AutoAccountMapping;
}): FinancialStatementsFromGL {
  const {
    trialRows,
    performanceTrialRows,
    journals,
    includeDrafts = false,
    accounts,
    accountMapping,
  } = params;
  const acctLookup = buildAccountLookup(accounts);
  const hasChart = acctLookup.size > 0;
  const cogsCode = resolveAccountCode('cogs', accountMapping);
  const salesReturnCode = resolveAccountCode('salesReturn', accountMapping);
  const cashCode = resolveAccountCode('cash', accountMapping);
  const pettyCashCode = resolveAccountCode('pettyCash', accountMapping);
  const bankCode = resolveAccountCode('bank', accountMapping);
  const posCode = resolveAccountCode('pos', accountMapping);
  const fixedAssetsCode = resolveAccountCode('fixedAssets', accountMapping);
  const accumDepCode = resolveAccountCode('accumulatedDepreciation', accountMapping);
  const loansPayableCode = resolveAccountCode('loansPayable', accountMapping);

  const isCashOrBankAccount = (code: string, meta: AccountNode | undefined, titleRaw?: string): boolean => {
    if (
      code === cashCode ||
      code === pettyCashCode ||
      code === bankCode ||
      code === posCode
    ) {
      return true;
    }
    if (hasChart && meta) {
      if (meta.group !== 'دارایی') return false;
      const t = normalizeFuzzyText(meta.title || titleRaw || '');
      if (
        t.includes('صندوق') ||
        t.includes('تنخواه') ||
        t.includes('بانک') ||
        t.includes('پوز') ||
        t.includes('کارتخوان') ||
        t.includes('نقد')
      ) {
        return true;
      }
      if (meta.parentCode) {
        const p = normalizeDigitsToAscii(meta.parentCode).trim();
        if (p === cashCode.slice(0, 3) || p === bankCode.slice(0, 3)) return true;
      }
      return false;
    }
    return (
      code.startsWith(cashCode.slice(0, 3)) ||
      code.startsWith(bankCode.slice(0, 3))
    );
  };

  let currentAssetsIrr = 0;
  let nonCurrentAssetsIrr = 0;
  let currentLiabilitiesIrr = 0;
  let nonCurrentLiabilitiesIrr = 0;
  let equityBeforeIncomeIrr = 0;
  let bsCurrentIncomeIrr = 0;

  let openingCashAndBankIrr = 0;
  let closingCashAndBankIrr = 0;

  for (const r of trialRows) {
    const code = normalizeDigitsToAscii(r.code || '').trim();
    if (!code) continue;
    const meta = findAccountMeta(code, acctLookup);
    const group = meta?.group;
    const titleNorm = normalizeFuzzyText(meta?.title || r.title || '');
    const isCashOrBank = isCashOrBankAccount(code, meta, r.title);

    if (group === 'دارایی' || (!group && (code.startsWith('1') || code.startsWith('2')))) {
      const isNonCurrent =
        code === fixedAssetsCode ||
        code === accumDepCode ||
        titleNorm.includes('ثابت') ||
        titleNorm.includes('غیرجاری') ||
        titleNorm.includes('نامشهود') ||
        titleNorm.includes('استهلاک انباشته') ||
        (!hasChart || !meta
          ? code.startsWith('2') || code.startsWith('106')
          : (meta.parentCode?.startsWith('2') ?? false) ||
            code.startsWith(fixedAssetsCode.slice(0, 3)) ||
            code.startsWith('2'));
      if (isNonCurrent) {
        nonCurrentAssetsIrr += rowNetDebit(r);
      } else {
        currentAssetsIrr += rowNetDebit(r);
      }
      if (isCashOrBank) {
        openingCashAndBankIrr += (r.openingDebit || 0) - (r.openingCredit || 0);
        closingCashAndBankIrr += rowNetDebit(r);
      }
    } else if (group === 'بدهی' || (!group && (code.startsWith('3') || code.startsWith('4')))) {
      const isNonCurrent =
        titleNorm.includes('غیرجاری') ||
        titleNorm.includes('بلندمدت') ||
        (meta?.parentCode?.startsWith('4') ?? false) ||
        (!hasChart || !meta
          ? code.startsWith('4')
          : code.startsWith('4') && code !== loansPayableCode);
      if (isNonCurrent) {
        nonCurrentLiabilitiesIrr += rowNetCredit(r);
      } else {
        currentLiabilitiesIrr += rowNetCredit(r);
      }
    } else if (group === 'سرمایه' || (!group && code.startsWith('5'))) {
      equityBeforeIncomeIrr += rowNetCredit(r);
    } else if (group === 'درآمد' || (!group && code.startsWith('6'))) {
      // Track net income directly from the BS trial rows so BS never double-counts closed years
      if (
        code === salesReturnCode ||
        (!meta && code.startsWith('60102')) ||
        titleNorm.includes('برگشت از فروش') ||
        titleNorm.includes('تخفیفات نقدی فروش')
      ) {
        bsCurrentIncomeIrr -= rowNetDebit(r);
      } else {
        bsCurrentIncomeIrr += rowNetCredit(r);
      }
    } else if (group === 'هزینه' || (!group && code.startsWith('7'))) {
      bsCurrentIncomeIrr -= rowNetDebit(r);
    }
  }

  let grossRevenueIrr = 0;
  let salesReturnsIrr = 0;
  let cogsIrr = 0;
  let operatingExpensesIrr = 0;

  const pnlRows = performanceTrialRows ?? trialRows;
  for (const r of pnlRows) {
    const code = normalizeDigitsToAscii(r.code || '').trim();
    if (!code) continue;
    const meta = findAccountMeta(code, acctLookup);
    const group = meta?.group;
    const titleNorm = normalizeFuzzyText(meta?.title || r.title || '');

    if (group === 'درآمد' || (!group && code.startsWith('6'))) {
      if (
        code === salesReturnCode ||
        (!meta && code.startsWith('60102')) ||
        titleNorm.includes('برگشت از فروش') ||
        titleNorm.includes('تخفیفات نقدی فروش')
      ) {
        salesReturnsIrr += rowNetDebit(r);
      } else {
        grossRevenueIrr += rowNetCredit(r);
      }
    } else if (group === 'هزینه' || (!group && code.startsWith('7'))) {
      if (isCogsAccount(code, meta, cogsCode)) {
        cogsIrr += rowNetDebit(r);
      } else {
        operatingExpensesIrr += rowNetDebit(r);
      }
    }
  }

  let totalInflowIrr = 0;
  let totalOutflowIrr = 0;
  for (const j of journals) {
    if (!includeDrafts && j.status === 'پیش‌نویس') continue;
    if (j.isOpeningEntry || j.isClosingEntry) continue;
    const lines =
      j.lineItems && j.lineItems.length > 0
        ? j.lineItems
        : [{ accountCode: j.accountCode, debit: j.debit, credit: j.credit }];
    for (const l of lines) {
      const code = normalizeDigitsToAscii(l.accountCode || '').trim();
      const meta = findAccountMeta(code, acctLookup);
      if (isCashOrBankAccount(code, meta, (l as { accountName?: string }).accountName)) {
        totalInflowIrr += l.debit || 0;
        totalOutflowIrr += l.credit || 0;
      }
    }
  }

  const netRevenueIrr = grossRevenueIrr - salesReturnsIrr;
  const grossProfitIrr = netRevenueIrr - cogsIrr;
  const netIncomeIrr = grossProfitIrr - operatingExpensesIrr;

  // Balance Sheet uses bsCurrentIncomeIrr from `trialRows`:
  // - On an open year, it equals P&L netIncomeIrr.
  // - On a closed year (closing entries included in `trialRows`), bsCurrentIncomeIrr is 0 because
  //   revenue/expense balances were already closed into retained earnings (no double count!).
  const totalAssetsIrr = Math.round(currentAssetsIrr + nonCurrentAssetsIrr);
  const totalLiabilitiesIrr = Math.round(currentLiabilitiesIrr + nonCurrentLiabilitiesIrr);
  const totalEquityWithIncomeIrr = Math.round(equityBeforeIncomeIrr + bsCurrentIncomeIrr);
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
      netIncomeIrr: Math.round(bsCurrentIncomeIrr),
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
  accountMapping?: AutoAccountMapping;
  includeDrafts?: boolean;
}): SubsidiaryReconciliationReport {
  const {
    parties,
    journals,
    trialRows,
    accountMapping,
    includeDrafts = false,
  } = params;
  const arControlCode = normalizeDigitsToAscii(
    params.arControlCode || accountMapping?.ar || '10401'
  ).trim();
  const apControlCode = normalizeDigitsToAscii(
    params.apControlCode || accountMapping?.ap || '30101'
  ).trim();

  const arRow = trialRows.find((r) => normalizeDigitsToAscii(r.code) === arControlCode);
  const apRow = trialRows.find((r) => normalizeDigitsToAscii(r.code) === apControlCode);
  const arGlNetDebitIrr = arRow ? rowNetDebit(arRow) : 0;
  const apGlNetCreditIrr = apRow ? rowNetCredit(apRow) : 0;

  let partySubLedgerNetDebitIrr = 0;
  const details: SubsidiaryReconciliationReport['details'] = [];

  const effectiveMapping: AutoAccountMapping = {
    ...accountMapping,
    ar: arControlCode,
    ap: apControlCode,
  };

  for (const party of parties) {
    const stmt = buildPartyStatement({
      party,
      invoices: [],
      journals,
      glOnly: true,
      includeDrafts,
      accountMapping: effectiveMapping,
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

export interface IndirectCashFlowLineItem {
  id: string;
  label: string;
  amountIrr: number;
}

export interface IndirectCashFlowStatement {
  netIncomeIrr: number;
  depreciationAddbackIrr: number;
  deltaReceivablesIrr: number;
  deltaInventoryIrr: number;
  deltaOtherCurrentAssetsIrr: number;
  deltaPayablesIrr: number;
  deltaVatAndTaxesIrr: number;
  deltaOtherCurrentLiabilitiesIrr: number;
  operatingItems: IndirectCashFlowLineItem[];
  netOperatingCashIrr: number;
  investingItems: IndirectCashFlowLineItem[];
  netInvestingCashIrr: number;
  financingItems: IndirectCashFlowLineItem[];
  netFinancingCashIrr: number;
  openingCashAndBankIrr: number;
  netCashChangeIrr: number;
  closingCashAndBankIrr: number;
  glNetCashChangeIrr: number;
  reconciliationDiffIrr: number;
  isReconciled: boolean;
}

/**
 * Computes the Indirect Method Cash Flow Statement strictly from GL Trial Balance rows.
 * Starts from Net Income (performanceTrialRows when fiscal year is closed), adds back
 * non-cash depreciation, applies period changes in working capital accounts, then
 * investing (non-current assets) and financing (loans & equity), and reconciles to GL cash/bank change.
 */
export function computeIndirectCashFlowStatement(params: {
  trialRows: TrialBalanceRow[];
  performanceTrialRows?: TrialBalanceRow[];
  journals: JournalEntry[];
  includeDrafts?: boolean;
  accounts?: AccountNode[];
  accountMapping?: AutoAccountMapping;
}): IndirectCashFlowStatement {
  const {
    trialRows,
    performanceTrialRows,
    journals,
    includeDrafts = false,
    accounts,
    accountMapping,
  } = params;

  const gl = computeFinancialStatementsFromGL({
    trialRows,
    performanceTrialRows,
    journals,
    includeDrafts,
    accounts,
    accountMapping,
  });

  const acctLookup = buildAccountLookup(accounts);
  const hasChart = acctLookup.size > 0;

  const cashCode = resolveAccountCode('cash', accountMapping);
  const pettyCashCode = resolveAccountCode('pettyCash', accountMapping);
  const bankCode = resolveAccountCode('bank', accountMapping);
  const posCode = resolveAccountCode('pos', accountMapping);
  const arCode = resolveAccountCode('ar', accountMapping);
  const invCode = resolveAccountCode('inventory', accountMapping);
  const rawMatCode = resolveAccountCode('rawMaterialsInventory', accountMapping);
  const finishedCode = resolveAccountCode('finishedGoodsInventory', accountMapping);
  const wipCode = resolveAccountCode('wipInventory', accountMapping);
  const apCode = resolveAccountCode('ap', accountMapping);
  const vatOutCode = resolveAccountCode('vatSale', accountMapping);
  const vatInCode = resolveAccountCode('vatPurchase', accountMapping);
  const fixedAssetsCode = resolveAccountCode('fixedAssets', accountMapping);
  const accumDepCode = resolveAccountCode('accumulatedDepreciation', accountMapping);
  const depExpCode = resolveAccountCode('depreciationExpense', accountMapping);
  const loansCode = resolveAccountCode('loansPayable', accountMapping);

  const isCashOrBank = (code: string, meta: AccountNode | undefined, titleRaw?: string): boolean => {
    if (code === cashCode || code === pettyCashCode || code === bankCode || code === posCode) {
      return true;
    }
    if (hasChart && meta) {
      if (meta.group !== 'دارایی') return false;
      const t = normalizeFuzzyText(meta.title || titleRaw || '');
      if (
        t.includes('صندوق') ||
        t.includes('تنخواه') ||
        t.includes('بانک') ||
        t.includes('پوز') ||
        t.includes('کارتخوان') ||
        t.includes('نقد')
      ) {
        return true;
      }
      if (meta.parentCode) {
        const p = normalizeDigitsToAscii(meta.parentCode).trim();
        if (p === cashCode.slice(0, 3) || p === bankCode.slice(0, 3)) return true;
      }
      return false;
    }
    return code.startsWith(cashCode.slice(0, 3)) || code.startsWith(bankCode.slice(0, 3));
  };

  // Period change helper (positive = asset increased / cash outflow; positive = liability/equity increased / cash inflow)
  const deltaDebit = (r: TrialBalanceRow) => (r.turnoverDebit || 0) - (r.turnoverCredit || 0);
  const deltaCredit = (r: TrialBalanceRow) => (r.turnoverCredit || 0) - (r.turnoverDebit || 0);

  // Depreciation expense from performance rows (so closed years keep depreciation addback intact)
  let depreciationAddbackIrr = 0;
  for (const r of performanceTrialRows ?? trialRows) {
    const code = normalizeDigitsToAscii(r.code || '').trim();
    const meta = findAccountMeta(code, acctLookup);
    const titleNorm = normalizeFuzzyText(meta?.title || r.title || '');
    if (code === depExpCode || (titleNorm.includes('هزینه استهلاک') && (meta?.group === 'هزینه' || !meta))) {
      depreciationAddbackIrr += rowNetDebit(r);
    }
  }

  let deltaReceivablesIrr = 0; // cash effect = -delta(AR)
  let deltaInventoryIrr = 0; // cash effect = -delta(Inventory)
  let deltaOtherCurrentAssetsIrr = 0;
  let deltaPayablesIrr = 0; // cash effect = +delta(AP)
  let deltaVatAndTaxesIrr = 0;
  let deltaOtherCurrentLiabilitiesIrr = 0;
  let netInvestingCashIrr = 0;
  let deltaAccumDepOnBS = 0;
  let deltaLoansIrr = 0;
  let deltaEquityIrr = 0;

  for (const r of trialRows) {
    const code = normalizeDigitsToAscii(r.code || '').trim();
    if (!code) continue;
    const meta = findAccountMeta(code, acctLookup);
    const group = meta?.group;
    const titleNorm = normalizeFuzzyText(meta?.title || r.title || '');
    if (isCashOrBank(code, meta, r.title)) continue;

    if (group === 'دارایی' || (!group && (code.startsWith('1') || code.startsWith('2')))) {
      const isAccumDep = code === accumDepCode || titleNorm.includes('استهلاک انباشته');
      const isNonCurrent =
        code === fixedAssetsCode ||
        isAccumDep ||
        titleNorm.includes('ثابت') ||
        titleNorm.includes('غیرجاری') ||
        titleNorm.includes('نامشهود') ||
        (!hasChart || !meta
          ? code.startsWith('2') || code.startsWith('106')
          : (meta.parentCode?.startsWith('2') ?? false) ||
            code.startsWith(fixedAssetsCode.slice(0, 3)) ||
            code.startsWith('2'));

      if (isAccumDep) {
        // Track non-cash accumulated depreciation movement separately so we don't double-count against addback
        deltaAccumDepOnBS += deltaCredit(r);
      } else if (isNonCurrent) {
        // Increase in fixed/non-current asset is investing cash outflow
        netInvestingCashIrr -= deltaDebit(r);
      } else if (code === vatInCode) {
        deltaVatAndTaxesIrr -= deltaDebit(r);
      } else if (code === arCode || titleNorm.includes('دریافتنی')) {
        deltaReceivablesIrr -= deltaDebit(r);
      } else if (
        code === invCode ||
        code === rawMatCode ||
        code === finishedCode ||
        code === wipCode ||
        titleNorm.includes('موجودی کالا') ||
        titleNorm.includes('مواد اولیه') ||
        titleNorm.includes('محصول ساخته‌شده') ||
        titleNorm.includes('در جریان ساخت')
      ) {
        deltaInventoryIrr -= deltaDebit(r);
      } else {
        deltaOtherCurrentAssetsIrr -= deltaDebit(r);
      }
    } else if (group === 'بدهی' || (!group && (code.startsWith('3') || code.startsWith('4')))) {
      const isLoan =
        code === loansCode ||
        titleNorm.includes('تسهیلات') ||
        titleNorm.includes('وام') ||
        (meta?.parentCode?.startsWith('4') ?? false) ||
        (!hasChart || !meta ? code.startsWith('4') : code.startsWith('4'));
      if (isLoan) {
        deltaLoansIrr += deltaCredit(r);
      } else if (code === vatOutCode || titleNorm.includes('ارزش افزوده') || titleNorm.includes('مالیات')) {
        deltaVatAndTaxesIrr += deltaCredit(r);
      } else if (code === apCode || titleNorm.includes('پرداختنی')) {
        deltaPayablesIrr += deltaCredit(r);
      } else {
        deltaOtherCurrentLiabilitiesIrr += deltaCredit(r);
      }
    } else if (group === 'سرمایه' || (!group && code.startsWith('5'))) {
      deltaEquityIrr += deltaCredit(r);
    }
  }

  // Reconcile non-cash depreciation adjustment if accumulated depreciation moved on BS directly (e.g. disposals/opening)
  const netDepAdjustmentIrr =
    depreciationAddbackIrr !== 0 ? depreciationAddbackIrr : deltaAccumDepOnBS;
  const residualNonCashDepDiff = deltaAccumDepOnBS - netDepAdjustmentIrr;

  // Use period income derived from trialRows turnover (opening-adjusted) so closed years reconcile cleanly
  const periodIncomeFromTrial = (() => {
    let rev = 0;
    let exp = 0;
    for (const r of trialRows) {
      const code = normalizeDigitsToAscii(r.code || '').trim();
      const meta = findAccountMeta(code, acctLookup);
      const group = meta?.group;
      if (group === 'درآمد' || (!group && code.startsWith('6'))) {
        rev += deltaCredit(r);
      } else if (group === 'هزینه' || (!group && code.startsWith('7'))) {
        exp += deltaDebit(r);
      }
    }
    return rev - exp;
  })();

  const netIncomeIrr =
    performanceTrialRows && performanceTrialRows.length > 0
      ? gl.profitAndLoss.netIncomeIrr
      : periodIncomeFromTrial;

  // On closed fiscal years, closing vouchers transfer net income from P&L to equity/retained earnings.
  // Subtract that transfer so netIncomeIrr is never double-counted in Financing cash flows.
  const closingTransferToEquityIrr =
    performanceTrialRows && performanceTrialRows.length > 0
      ? netIncomeIrr - periodIncomeFromTrial
      : 0;
  const deltaEquityExClosingIrr = deltaEquityIrr - closingTransferToEquityIrr;

  const operatingItems: IndirectCashFlowLineItem[] = [
    { id: 'net_income', label: 'سود (زیان) خالص دوره', amountIrr: Math.round(netIncomeIrr) },
    { id: 'depreciation', label: 'تعدیل هزینه غیرنقدی استهلاک', amountIrr: Math.round(netDepAdjustmentIrr) },
    ...(residualNonCashDepDiff !== 0
      ? [{ id: 'accum_dep_adj', label: 'تعدیل تغییرات استهلاک انباشته (واگذاری/تجدید)', amountIrr: Math.round(residualNonCashDepDiff) }]
      : []),
    { id: 'delta_ar', label: 'تغییر حساب‌ها و اسناد دریافتنی', amountIrr: Math.round(deltaReceivablesIrr) },
    { id: 'delta_inv', label: 'تغییر موجودی کالا و مواد', amountIrr: Math.round(deltaInventoryIrr) },
    { id: 'delta_other_ca', label: 'تغییر سایر دارایی‌های جاری', amountIrr: Math.round(deltaOtherCurrentAssetsIrr) },
    { id: 'delta_ap', label: 'تغییر حساب‌ها و اسناد پرداختنی', amountIrr: Math.round(deltaPayablesIrr) },
    { id: 'delta_vat_tax', label: 'تغییر مالیات و ارزش افزوده (خالص)', amountIrr: Math.round(deltaVatAndTaxesIrr) },
    { id: 'delta_other_cl', label: 'تغییر سایر بدهی‌های جاری', amountIrr: Math.round(deltaOtherCurrentLiabilitiesIrr) },
  ];

  const netOperatingCashIrr = operatingItems.reduce((s, x) => s + x.amountIrr, 0);

  const investingItems: IndirectCashFlowLineItem[] = [
    { id: 'fixed_assets', label: 'خالص خرید/واگذاری دارایی‌های ثابت و غیرجاری', amountIrr: Math.round(netInvestingCashIrr) },
  ];

  const financingItems: IndirectCashFlowLineItem[] = [
    { id: 'loans', label: 'خالص دریافت/بازپرداخت تسهیلات مالی', amountIrr: Math.round(deltaLoansIrr) },
    { id: 'equity', label: 'خالص تغییر سرمایه و حقوق مالکانه', amountIrr: Math.round(deltaEquityExClosingIrr) },
  ];

  const netFinancingCashIrr = financingItems.reduce((s, x) => s + x.amountIrr, 0);
  const netCashChangeIrr = Math.round(netOperatingCashIrr + netInvestingCashIrr + netFinancingCashIrr);

  const openingCashAndBankIrr = Math.round(gl.cashFlowSummary.openingCashAndBankIrr);
  const closingCashAndBankIrr = Math.round(gl.cashFlowSummary.closingCashAndBankIrr);
  const glNetCashChangeIrr = Math.round(closingCashAndBankIrr - openingCashAndBankIrr);
  const reconciliationDiffIrr = netCashChangeIrr - glNetCashChangeIrr;

  return {
    netIncomeIrr: Math.round(netIncomeIrr),
    depreciationAddbackIrr: Math.round(netDepAdjustmentIrr),
    deltaReceivablesIrr: Math.round(deltaReceivablesIrr),
    deltaInventoryIrr: Math.round(deltaInventoryIrr),
    deltaOtherCurrentAssetsIrr: Math.round(deltaOtherCurrentAssetsIrr),
    deltaPayablesIrr: Math.round(deltaPayablesIrr),
    deltaVatAndTaxesIrr: Math.round(deltaVatAndTaxesIrr),
    deltaOtherCurrentLiabilitiesIrr: Math.round(deltaOtherCurrentLiabilitiesIrr),
    operatingItems,
    netOperatingCashIrr,
    investingItems,
    netInvestingCashIrr: Math.round(netInvestingCashIrr),
    financingItems,
    netFinancingCashIrr,
    openingCashAndBankIrr,
    netCashChangeIrr,
    closingCashAndBankIrr,
    glNetCashChangeIrr,
    reconciliationDiffIrr,
    isReconciled: Math.abs(reconciliationDiffIrr) <= MAX_ROUNDING_TOLERANCE_IRR,
  };
}
