import type {
  AccountNode,
  AutoAccountMapping,
  CurrencyRate,
  ForeignCurrencyCode,
  InvoiceRecord,
  JournalEntry,
} from '../domain/types';
import {
  assertPeriodUnlocked,
  assertValidShamsiDate,
  getAccountTitleFromChart,
  resolveAccountCode,
  validateJournalForPosting,
} from '../domain/accountingPrimitives';

export const FX_GAIN_ACCOUNT = {
  code: '60210',
  name: 'سود تسعیر دارایی‌ها و بدهی‌های ارزی',
};

export const FX_LOSS_ACCOUNT = {
  code: '70410',
  name: 'زیان تسعیر دارایی‌ها و بدهی‌های ارزی',
};

export const FX_RECEIVABLE_ACCOUNT = {
  code: '10401',
  name: 'حساب‌های دریافتنی تجاری',
};

export const FX_PAYABLE_ACCOUNT = {
  code: '30101',
  name: 'حساب‌های پرداختنی تجاری',
};

export function resolveFxAccounts(
  accountMapping?: AutoAccountMapping,
  accounts?: AccountNode[]
): {
  receivable: { code: string; name: string };
  payable: { code: string; name: string };
  gain: { code: string; name: string };
  loss: { code: string; name: string };
} {
  const arCode = resolveAccountCode('ar', accountMapping);
  const apCode = resolveAccountCode('ap', accountMapping);
  const gainCode = resolveAccountCode('fxGain', accountMapping);
  const lossCode = resolveAccountCode('fxLoss', accountMapping);

  return {
    receivable: {
      code: arCode,
      name: getAccountTitleFromChart(arCode, FX_RECEIVABLE_ACCOUNT.name, accounts),
    },
    payable: {
      code: apCode,
      name: getAccountTitleFromChart(apCode, FX_PAYABLE_ACCOUNT.name, accounts),
    },
    gain: {
      code: gainCode,
      name: getAccountTitleFromChart(gainCode, FX_GAIN_ACCOUNT.name, accounts),
    },
    loss: {
      code: lossCode,
      name: getAccountTitleFromChart(lossCode, FX_LOSS_ACCOUNT.name, accounts),
    },
  };
}

export interface ForeignMonetaryPosition {
  id: string;
  currencyCode: Exclude<ForeignCurrencyCode, 'IRR'>;
  direction: 'receivable' | 'payable';
  invoiceNumber: string;
  partyName: string;
  date: string;
  openForeignAmount: number;
  historicalRateToIrr: number;
  carryingIrr: number;
}

export interface FxRevaluationCurrencySummary {
  currencyCode: Exclude<ForeignCurrencyCode, 'IRR'>;
  receivableForeign: number;
  payableForeign: number;
  netForeignExposure: number;
  weightedHistoricalRate: number;
  closingRateToIrr: number;
  carryingNetIrr: number;
  revaluedNetIrr: number;
  unrealizedGainIrr: number;
  unrealizedLossIrr: number;
  netImpactIrr: number; // + = profit, - = loss
}

export interface FxRevaluationLinePreview {
  positionId: string;
  invoiceNumber: string;
  partyName: string;
  currencyCode: Exclude<ForeignCurrencyCode, 'IRR'>;
  direction: 'receivable' | 'payable';
  openForeignAmount: number;
  historicalRateToIrr: number;
  closingRateToIrr: number;
  carryingIrr: number;
  revaluedIrr: number;
  gainIrr: number;
  lossIrr: number;
  netImpactIrr: number;
}

export interface FxRevaluationPreview {
  fiscalYear: string;
  reference: string;
  alreadyRevalued: boolean;
  existingDocNumber?: string;
  positions: ForeignMonetaryPosition[];
  lines: FxRevaluationLinePreview[];
  byCurrency: FxRevaluationCurrencySummary[];
  totalReceivableDeltaGainIrr: number;
  totalReceivableDeltaLossIrr: number;
  totalPayableDeltaGainIrr: number;
  totalPayableDeltaLossIrr: number;
  totalGainIrr: number;
  totalLossIrr: number;
  netImpactIrr: number;
}

export function getFxRevaluationReference(fiscalYear: string): string {
  const cleanYear = String(fiscalYear || '1404').replace(/[^\dA-Za-z-]/g, '').trim() || '1404';
  return `FXREV-${cleanYear}`;
}

export function findExistingFxRevaluationVoucher(
  journals: JournalEntry[],
  fiscalYear: string
): JournalEntry | undefined {
  const ref = getFxRevaluationReference(fiscalYear);
  return journals.find((j) => j.reference === ref && j.status === 'قطعی');
}

/**
 * Extracts open monetary foreign-currency balances (receivables & payables)
 * from confirmed non-settled invoices according to Sepidar Standard #16 rules.
 */
export function computeForeignMonetaryBalances(
  invoices: InvoiceRecord[]
): ForeignMonetaryPosition[] {
  const positions: ForeignMonetaryPosition[] = [];

  for (const inv of invoices) {
    if (!inv.currencyCode || inv.currencyCode === 'IRR') continue;
    if (inv.status === 'ابطال‌شده' || inv.status === 'پیش‌نویس' || inv.status === 'تسویه شده') {
      continue;
    }

    let direction: 'receivable' | 'payable' | null = null;
    if (inv.invoiceType === 'sale') {
      direction = 'receivable';
    } else if (inv.invoiceType === 'purchase') {
      direction = 'payable';
    }
    if (!direction) continue;

    const totalIrr = Math.max(0, Number(inv.amount) || 0);
    const paidIrr = Math.max(0, Number(inv.paidAmount) || 0);
    const remainingIrr = Math.max(0, totalIrr - paidIrr);
    if (remainingIrr <= 0) continue;

    const rate = Math.max(1, Number(inv.exchangeRate) || 1);
    const totalForeign =
      typeof inv.foreignAmount === 'number' && inv.foreignAmount > 0
        ? inv.foreignAmount
        : totalIrr / rate;

    const openForeignAmount =
      typeof inv.settledForeignAmount === 'number' && Number.isFinite(inv.settledForeignAmount)
        ? Math.round(Math.max(0, totalForeign - inv.settledForeignAmount) * 100) / 100
        : Math.round(totalForeign * (totalIrr > 0 ? remainingIrr / totalIrr : 1) * 100) / 100;
    if (openForeignAmount <= 0) continue;

    positions.push({
      id: inv.id,
      currencyCode: inv.currencyCode,
      direction,
      invoiceNumber: inv.invoiceNumber,
      partyName: inv.partyName,
      date: inv.date,
      openForeignAmount,
      historicalRateToIrr: Math.round(
        typeof inv.settledForeignAmount === 'number' && Number.isFinite(inv.settledForeignAmount)
          ? rate
          : remainingIrr / openForeignAmount
      ),
      carryingIrr: Math.round(remainingIrr),
    });
  }

  return positions;
}

export interface RealizedFxResult {
  settledForeignAmount: number;
  historicalIrr: number;
  settlementIrr: number;
  /** Positive = FX gain, Negative = FX loss */
  realizedDiffIrr: number;
  fxGainIrr: number;
  fxLossIrr: number;
}

/**
 * Computes realized FX gain/loss when settling a foreign-currency invoice at `settlementRate`.
 * - Receivable (sale): higher settlement rate = gain (we receive more IRR).
 * - Payable (purchase): higher settlement rate = loss (we pay more IRR).
 */
export function computeRealizedFxOnSettlement(params: {
  invoiceType: InvoiceRecord['invoiceType'];
  settlementIrr: number;
  historicalRateToIrr: number;
  settlementRateToIrr: number;
}): RealizedFxResult {
  const { invoiceType, settlementIrr, historicalRateToIrr, settlementRateToIrr } = params;
  const cleanSettlementIrr = Math.max(0, Math.round(settlementIrr));
  if (!Number.isFinite(historicalRateToIrr) || historicalRateToIrr <= 0) {
    throw new Error('نرخ ارز تاریخی فاکتور نامعتبر است؛ مقدار باید عدد مثبت و بزرگ‌تر از صفر باشد.');
  }
  if (!Number.isFinite(settlementRateToIrr) || settlementRateToIrr <= 0) {
    throw new Error('نرخ ارز تسویه نامعتبر است؛ مقدار باید عدد مثبت و بزرگ‌تر از صفر باشد.');
  }
  const histRate = historicalRateToIrr;
  const settRate = settlementRateToIrr;
  if (cleanSettlementIrr <= 0 || histRate === settRate) {
    return {
      settledForeignAmount: Math.round((cleanSettlementIrr / settRate) * 100) / 100,
      historicalIrr: cleanSettlementIrr,
      settlementIrr: cleanSettlementIrr,
      realizedDiffIrr: 0,
      fxGainIrr: 0,
      fxLossIrr: 0,
    };
  }
  const settledForeignAmount = Math.round((cleanSettlementIrr / settRate) * 10000) / 10000;
  const historicalIrr = Math.round(settledForeignAmount * histRate);
  const rawDelta = cleanSettlementIrr - historicalIrr;
  const isReceivable = invoiceType === 'sale' || invoiceType === 'purchase_return';
  const realizedDiffIrr = isReceivable ? rawDelta : -rawDelta;
  return {
    settledForeignAmount: Math.round(settledForeignAmount * 100) / 100,
    historicalIrr,
    settlementIrr: cleanSettlementIrr,
    realizedDiffIrr,
    fxGainIrr: realizedDiffIrr > 0 ? realizedDiffIrr : 0,
    fxLossIrr: realizedDiffIrr < 0 ? Math.abs(realizedDiffIrr) : 0,
  };
}

export function buildClosingRateMap(
  currencies: CurrencyRate[],
  overrides?: Partial<Record<ForeignCurrencyCode, number>>
): Partial<Record<ForeignCurrencyCode, number>> {
  const map: Partial<Record<ForeignCurrencyCode, number>> = {};
  for (const c of currencies) {
    if (c.code !== 'IRR' && Number.isFinite(c.rateToIrr) && c.rateToIrr > 0) {
      map[c.code] = Math.round(c.rateToIrr);
    }
  }
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) {
      if (k !== 'IRR' && typeof v === 'number' && Number.isFinite(v) && v > 0) {
        map[k as Exclude<ForeignCurrencyCode, 'IRR'>] = Math.round(v);
      }
    }
  }
  return map;
}

export function previewFxRevaluation(params: {
  invoices: InvoiceRecord[];
  existingJournals: JournalEntry[];
  closingRates: Partial<Record<ForeignCurrencyCode, number>>;
  fiscalYear: string;
}): FxRevaluationPreview {
  const { invoices, existingJournals, closingRates, fiscalYear } = params;
  const reference = getFxRevaluationReference(fiscalYear);
  const existing = findExistingFxRevaluationVoucher(existingJournals, fiscalYear);
  const positions = computeForeignMonetaryBalances(invoices);

  const lines: FxRevaluationLinePreview[] = [];
  const summaryMap = new Map<
    Exclude<ForeignCurrencyCode, 'IRR'>,
    {
      recFx: number;
      payFx: number;
      weightedCarrySum: number;
      totalAbsFx: number;
      closingRate: number;
      carryingNetIrr: number;
      revaluedNetIrr: number;
      gainIrr: number;
      lossIrr: number;
    }
  >();

  let totalReceivableDeltaGainIrr = 0;
  let totalReceivableDeltaLossIrr = 0;
  let totalPayableDeltaGainIrr = 0;
  let totalPayableDeltaLossIrr = 0;

  for (const pos of positions) {
    const closingRate = Math.max(
      1,
      Math.round(Number(closingRates[pos.currencyCode]) || pos.historicalRateToIrr)
    );
    const revaluedIrr = Math.round(pos.openForeignAmount * closingRate);
    // Receivables (assets): higher closing rate = FX gain. Payables (liabilities): higher closing rate = FX loss.
    const rawDiff = revaluedIrr - pos.carryingIrr;
    const netImpactIrr = pos.direction === 'receivable' ? rawDiff : -rawDiff;
    const gainIrr = netImpactIrr > 0 ? netImpactIrr : 0;
    const lossIrr = netImpactIrr < 0 ? Math.abs(netImpactIrr) : 0;

    if (pos.direction === 'receivable') {
      totalReceivableDeltaGainIrr += gainIrr;
      totalReceivableDeltaLossIrr += lossIrr;
    } else {
      totalPayableDeltaGainIrr += gainIrr;
      totalPayableDeltaLossIrr += lossIrr;
    }

    lines.push({
      positionId: pos.id,
      invoiceNumber: pos.invoiceNumber,
      partyName: pos.partyName,
      currencyCode: pos.currencyCode,
      direction: pos.direction,
      openForeignAmount: pos.openForeignAmount,
      historicalRateToIrr: pos.historicalRateToIrr,
      closingRateToIrr: closingRate,
      carryingIrr: pos.carryingIrr,
      revaluedIrr,
      gainIrr,
      lossIrr,
      netImpactIrr,
    });

    const cur = summaryMap.get(pos.currencyCode) ?? {
      recFx: 0,
      payFx: 0,
      weightedCarrySum: 0,
      totalAbsFx: 0,
      closingRate,
      carryingNetIrr: 0,
      revaluedNetIrr: 0,
      gainIrr: 0,
      lossIrr: 0,
    };
    if (pos.direction === 'receivable') {
      cur.recFx += pos.openForeignAmount;
      cur.carryingNetIrr += pos.carryingIrr;
      cur.revaluedNetIrr += revaluedIrr;
    } else {
      cur.payFx += pos.openForeignAmount;
      cur.carryingNetIrr -= pos.carryingIrr;
      cur.revaluedNetIrr -= revaluedIrr;
    }
    cur.weightedCarrySum += pos.carryingIrr;
    cur.totalAbsFx += pos.openForeignAmount;
    cur.closingRate = closingRate;
    cur.gainIrr += gainIrr;
    cur.lossIrr += lossIrr;
    summaryMap.set(pos.currencyCode, cur);
  }

  const byCurrency: FxRevaluationCurrencySummary[] = Array.from(summaryMap.entries()).map(
    ([currencyCode, agg]) => ({
      currencyCode,
      receivableForeign: Math.round(agg.recFx * 100) / 100,
      payableForeign: Math.round(agg.payFx * 100) / 100,
      netForeignExposure: Math.round((agg.recFx - agg.payFx) * 100) / 100,
      weightedHistoricalRate:
        agg.totalAbsFx > 0 ? Math.round(agg.weightedCarrySum / agg.totalAbsFx) : agg.closingRate,
      closingRateToIrr: agg.closingRate,
      carryingNetIrr: Math.round(agg.carryingNetIrr),
      revaluedNetIrr: Math.round(agg.revaluedNetIrr),
      unrealizedGainIrr: Math.round(agg.gainIrr),
      unrealizedLossIrr: Math.round(agg.lossIrr),
      netImpactIrr: Math.round(agg.gainIrr - agg.lossIrr),
    })
  );

  const totalGainIrr = Math.round(totalReceivableDeltaGainIrr + totalPayableDeltaGainIrr);
  const totalLossIrr = Math.round(totalReceivableDeltaLossIrr + totalPayableDeltaLossIrr);

  return {
    fiscalYear,
    reference,
    alreadyRevalued: Boolean(existing),
    existingDocNumber: existing?.docNumber,
    positions,
    lines,
    byCurrency,
    totalReceivableDeltaGainIrr: Math.round(totalReceivableDeltaGainIrr),
    totalReceivableDeltaLossIrr: Math.round(totalReceivableDeltaLossIrr),
    totalPayableDeltaGainIrr: Math.round(totalPayableDeltaGainIrr),
    totalPayableDeltaLossIrr: Math.round(totalPayableDeltaLossIrr),
    totalGainIrr,
    totalLossIrr,
    netImpactIrr: totalGainIrr - totalLossIrr,
  };
}

/**
 * Generates a strictly balanced double-entry FX Revaluation journal voucher.
 * Enforces locked-period and duplicate-run guards.
 */
export function buildFxRevaluationJournal(params: {
  preview: FxRevaluationPreview;
  docNumber: string;
  date: string;
  isPeriodLocked?: boolean;
  lockedPeriodUntilShamsi?: string;
  accountMapping?: AutoAccountMapping;
  accounts?: AccountNode[];
  requirePartyDimensions?: boolean;
}): JournalEntry | null {
  const {
    preview,
    docNumber,
    date,
    isPeriodLocked = false,
    lockedPeriodUntilShamsi,
    accountMapping,
    accounts,
    requirePartyDimensions = true,
  } = params;

  const validDate = assertValidShamsiDate(date, 'سند تسعیر ارز');
  if (isPeriodLocked) {
    throw new Error('دوره مالی جاری قفل است. برای صدور سند تسعیر ارز پایان دوره ابتدا دوره را باز کنید.');
  }
  assertPeriodUnlocked(validDate, lockedPeriodUntilShamsi, 'سند تسعیر ارز');
  if (preview.alreadyRevalued) {
    throw new Error(
      `سند تسعیر ارز پایان دوره سال مالی ${preview.fiscalYear} قبلاً با شماره ${preview.existingDocNumber || preview.reference} ثبت قطعی شده است.`
    );
  }

  const fxAccounts = resolveFxAccounts(accountMapping, accounts);
  const lineItems: NonNullable<JournalEntry['lineItems']> = [];

  for (const line of preview.lines) {
    if (line.netImpactIrr === 0) continue;
    const fxLabel = `${line.openForeignAmount.toLocaleString('en-US')} ${line.currencyCode}`;
    const rateLabel = `${line.historicalRateToIrr.toLocaleString('en-US')} → ${line.closingRateToIrr.toLocaleString('en-US')}`;

    if (line.direction === 'receivable') {
      if (line.gainIrr > 0) {
        lineItems.push({
          accountCode: fxAccounts.receivable.code,
          accountName: fxAccounts.receivable.name,
          description: `تسعیر دریافتنی فاکتور ${line.invoiceNumber} (${fxLabel} · ${rateLabel})`,
          partyName: line.partyName,
          debit: line.gainIrr,
          credit: 0,
        });
        lineItems.push({
          accountCode: fxAccounts.gain.code,
          accountName: fxAccounts.gain.name,
          description: `سود تسعیر ارز دریافتنی ${line.invoiceNumber} (${fxLabel})`,
          partyName: line.partyName,
          debit: 0,
          credit: line.gainIrr,
        });
      } else if (line.lossIrr > 0) {
        lineItems.push({
          accountCode: fxAccounts.loss.code,
          accountName: fxAccounts.loss.name,
          description: `زیان تسعیر ارز دریافتنی ${line.invoiceNumber} (${fxLabel})`,
          partyName: line.partyName,
          debit: line.lossIrr,
          credit: 0,
        });
        lineItems.push({
          accountCode: fxAccounts.receivable.code,
          accountName: fxAccounts.receivable.name,
          description: `کاهش ریالی دریافتنی فاکتور ${line.invoiceNumber} (${fxLabel} · ${rateLabel})`,
          partyName: line.partyName,
          debit: 0,
          credit: line.lossIrr,
        });
      }
    } else {
      // Payable (liability)
      if (line.lossIrr > 0) {
        lineItems.push({
          accountCode: fxAccounts.loss.code,
          accountName: fxAccounts.loss.name,
          description: `زیان تسعیر ارز پرداختنی ${line.invoiceNumber} (${fxLabel})`,
          partyName: line.partyName,
          debit: line.lossIrr,
          credit: 0,
        });
        lineItems.push({
          accountCode: fxAccounts.payable.code,
          accountName: fxAccounts.payable.name,
          description: `افزایش ریالی بدهی ارزی فاکتور ${line.invoiceNumber} (${fxLabel} · ${rateLabel})`,
          partyName: line.partyName,
          debit: 0,
          credit: line.lossIrr,
        });
      } else if (line.gainIrr > 0) {
        lineItems.push({
          accountCode: fxAccounts.payable.code,
          accountName: fxAccounts.payable.name,
          description: `کاهش ریالی بدهی ارزی فاکتور ${line.invoiceNumber} (${fxLabel} · ${rateLabel})`,
          partyName: line.partyName,
          debit: line.gainIrr,
          credit: 0,
        });
        lineItems.push({
          accountCode: fxAccounts.gain.code,
          accountName: fxAccounts.gain.name,
          description: `سود تسعیر ارز پرداختنی ${line.invoiceNumber} (${fxLabel})`,
          partyName: line.partyName,
          debit: 0,
          credit: line.gainIrr,
        });
      }
    }
  }

  if (lineItems.length === 0) {
    return null;
  }

  const totalDebit = lineItems.reduce((sum, li) => sum + li.debit, 0);
  const totalCredit = lineItems.reduce((sum, li) => sum + li.credit, 0);

  if (totalDebit !== totalCredit) {
    throw new Error(
      `خطای توازن در سند تسعیر ارز: جمع بدهکار (${totalDebit}) با جمع بستانکار (${totalCredit}) برابر نیست.`
    );
  }

  const entry: JournalEntry = {
    id: `j-fxrev-${Date.now()}`,
    docNumber,
    date: validDate,
    voucherType: 'عمومی',
    description: `سند تسعیر خودکار دارایی‌ها و بدهی‌های ارزی پایان دوره سال مالی ${preview.fiscalYear} (استاندارد ۱۶)`,
    accountCode: lineItems[0].accountCode,
    accountName: lineItems[0].accountName,
    debit: totalDebit,
    credit: totalCredit,
    status: 'قطعی',
    reference: preview.reference,
    lineItems,
  };

  if (accounts && accounts.length > 0) {
    const check = validateJournalForPosting({
      entry,
      accounts,
      lockedPeriodUntilShamsi,
      requirePartyDimensions,
    });
    if (!check.valid) {
      throw new Error(check.errors.join(' | '));
    }
  }

  return entry;
}
