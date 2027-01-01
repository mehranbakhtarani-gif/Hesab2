import {
  AccountNode,
  AutoAccountMapping,
  BankLoanRecord,
  BankTransaction,
  BomFormulaRecord,
  CashAccountRecord,
  ChequeItem,
  CompanySettings,
  CurrencyUnit,
  EmployeeRecord,
  FifoCostLayer,
  FixedAsset,
  FreshStoreSetupInput,
  ImportDossier,
  InventoryItem,
  InvoiceInitialSettlement,
  InvoiceRecord,
  JournalEntry,
  LedgerStatus,
  MonthlyAnalyticsPoint,
  NavTab,
  PartyRecord,
  SimpleCashflowEntryInput,
  TrialBalanceRow,
  WarehouseMovement,
} from './types';
import {
  formatCompactRial,
  formatMoney,
  getTodayShamsi,
  INITIAL_JOURNAL_ENTRIES,
  INITIAL_TRIAL_BALANCE,
  isDateInShamsiRange,
  normalizeDigitsToAscii,
  normalizeFuzzyText,
  toPersianDigits,
} from './accountingData';
import {
  assertBalancedJournal,
  assertPeriodUnlocked,
  assertValidShamsiDate,
  getFiscalYearEndDate,
  getNextFiscalYearStartDate,
  getAccountTitleFromChart,
  getShamsiMonthDays,
  getShamsiWeekdayIndex,
  isDateInFiscalYear,
  isShamsiDateLocked,
  normalizeBalancedLines,
  normalizeFiscalYearCode,
  normalizeShamsiDatePadded,
  parseShamsiParts,
  resolveAccountCode,
} from './accountingPrimitives';
import { computeRealizedFxOnSettlement } from '../services/fxRevaluationEngine';

export {
  assertBalancedJournal,
  assertPeriodUnlocked,
  assertValidShamsiDate,
  DEFAULT_AUTO_ACCOUNT_MAPPING,
  getAccountTitleFromChart,
  getFiscalYearDateBounds,
  getFiscalYearEndDate,
  getNextFiscalYearCode,
  getNextFiscalYearStartDate,
  getShamsiMonthDays,
  getShamsiWeekdayIndex,
  isDateInFiscalYear,
  isDateInLockedPeriod,
  isShamsiDateLocked,
  isShamsiLeapYear,
  isValidShamsiDate,
  normalizeBalancedLines,
  normalizeFiscalYearCode,
  normalizeShamsiDatePadded,
  parseShamsiParts,
  resolveAccountCode,
  validateJournalForPosting,
} from './accountingPrimitives';
export {
  type BankMatchCandidate,
  type BankTxMatchResult,
  matchBankTransactionsToLedger,
  parseBankStatementRows,
  buildBankReconciliationAdjustmentJournal,
} from './accountingBankReconcile';

export function normalizeAndValidateSayadiId(raw?: string): string | undefined {
  const cleaned = normalizeDigitsToAscii(raw ?? '').replace(/[\s\-_]+/g, '').trim();
  if (!cleaned) return undefined;
  if (!/^\d{16}$/.test(cleaned)) {
    throw new Error('شناسه صیادی چک باید دقیقاً ۱۶ رقم عددی معتبر باشد.');
  }
  return cleaned;
}

/* ============================================================================
 * 1. FIFO INVENTORY LOT & COGS ENGINE
 * ============================================================================ */

export function seedInitialFifoLayers(inventory: InventoryItem[]): FifoCostLayer[] {
  return inventory
    .filter((item) => item.qtyOnHand > 0)
    .map((item) => ({
      id: `fifo-seed-${item.sku}`,
      sku: item.sku,
      productName: item.name,
      warehouse: item.warehouse,
      date: item.lastBatchDate || '۱۴۰۴/۰۹/۰۱',
      lotNumber: item.lotNumber || 'LOT-BASE',
      initialQty: item.qtyOnHand,
      remainingQty: item.qtyOnHand,
      unitCost: item.fifoUnitCost || Math.round(item.totalValue / Math.max(1, item.qtyOnHand)),
      sourceDoc: 'OPENING-FIFO',
    }));
}

export interface FifoInvoiceResult {
  nextInventory: InventoryItem[];
  nextFifoLayers: FifoCostLayer[];
  newMovements: WarehouseMovement[];
  totalCogsIrr: number;
  lineCogsIrr: number[];
}

/**
 * Deterministic largest-remainder allocator so shares are never negative,
 * sum strictly to `totalLanded`, and rounding remainders distribute evenly.
 */
export function allocateInvoiceLandedCostsToLines(invoice: InvoiceRecord): number[] {
  const count = invoice.items.length;
  if (count === 0) return [];
  const totalLanded = Math.max(0, Math.round(invoice.landedCosts?.totalLandedIrr ?? 0));
  if (totalLanded <= 0) return invoice.items.map(() => 0);

  const method = invoice.landedCosts?.allocationMethod ?? 'value';
  const weights = invoice.items.map((it) => {
    if (method === 'qty') return Math.max(0, Number(it.quantity) || 0);
    const raw = (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0);
    const net = raw * (1 - (Number(it.discountPct) || 0) / 100);
    return Math.max(0, net);
  });
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  if (totalWeight <= 0) return invoice.items.map(() => 0);

  const exactShares = weights.map((w) => (totalLanded * w) / totalWeight);
  const floors = exactShares.map((v) => Math.floor(v));
  const assigned = floors.reduce((s, v) => s + v, 0);
  let remainder = totalLanded - assigned;

  const order = exactShares
    .map((v, idx) => ({ idx, frac: v - floors[idx], weight: weights[idx] }))
    .filter((entry) => entry.weight > 0)
    .sort((a, b) => b.frac - a.frac || b.weight - a.weight || a.idx - b.idx);

  for (let k = 0; k < order.length && remainder > 0; k += 1) {
    floors[order[k].idx] += 1;
    remainder -= 1;
  }

  return floors;
}

export function applyInvoiceInventoryAndFifo(params: {
  invoice: InvoiceRecord;
  inventory: InventoryItem[];
  fifoLayers: FifoCostLayer[];
  costingMethod?: 'fifo' | 'weighted_avg';
  allowNegativeInventory?: boolean;
  strictWarehouseIsolation?: boolean;
  fallbackUnitCostIrr?: number;
}): FifoInvoiceResult {
  const {
    invoice,
    inventory,
    fifoLayers,
    costingMethod = 'fifo',
    allowNegativeInventory = false,
    strictWarehouseIsolation = true,
    fallbackUnitCostIrr,
  } = params;

  // Proforma or voided invoices do not alter physical stock or FIFO/weighted-average cost layers
  if (invoice.invoiceType === 'proforma' || invoice.status === 'ابطال‌شده') {
    return {
      nextInventory: inventory,
      nextFifoLayers: fifoLayers,
      newMovements: [],
      totalCogsIrr: 0,
      lineCogsIrr: invoice.items.map(() => 0),
    };
  }

  const nextLayers = fifoLayers.map((l) => ({ ...l }));
  const nextInventory = inventory.map((i) => ({
    ...i,
    warehouseBalances: i.warehouseBalances ? { ...i.warehouseBalances } : undefined,
  }));
  const newMovements: WarehouseMovement[] = [];
  const lineCogsIrr: number[] = invoice.items.map(() => 0);
  let totalCogsIrr = 0;

  const isInbound = invoice.invoiceType === 'purchase' || invoice.invoiceType === 'sale_return';
  const isOutbound =
    invoice.invoiceType === 'sale' ||
    invoice.invoiceType === 'waste' ||
    invoice.invoiceType === 'purchase_return';

  const allocatedLanded =
    invoice.invoiceType === 'purchase' ? allocateInvoiceLandedCostsToLines(invoice) : [];

  const normSku = (v: string | undefined) => normalizeDigitsToAscii(v ?? '').trim().toLowerCase();

  for (let idx = 0; idx < invoice.items.length; idx += 1) {
    const line = invoice.items[idx];
    if (!line || line.quantity <= 0) continue;

    // Strict SKU or exact barcode matching only (no fuzzy name fallback)
    const lineSkuNorm = normSku(line.sku);
    const invIdx = nextInventory.findIndex(
      (it) =>
        (lineSkuNorm && normSku(it.sku) === lineSkuNorm) ||
        (lineSkuNorm && it.barcode && normSku(it.barcode) === lineSkuNorm)
    );
    const invItem = invIdx >= 0 ? nextInventory[invIdx] : null;
    const targetSku = invItem?.sku ?? line.sku;
    const targetWarehouse = (invoice.warehouse || invItem?.warehouse || 'انبار مرکزی FIFO').trim();

    if (isOutbound) {
      // Strictly isolate layers by (SKU + warehouse)
      const warehouseMatchingLayers = nextLayers.filter(
        (l) =>
          normSku(l.sku) === normSku(targetSku) &&
          l.remainingQty > 0 &&
          (l.warehouse || '').trim() === targetWarehouse
      );

      const candidateLayers =
        strictWarehouseIsolation || warehouseMatchingLayers.length > 0
          ? warehouseMatchingLayers
          : nextLayers.filter((l) => normSku(l.sku) === normSku(targetSku) && l.remainingQty > 0);

      const orderedLayers = [...candidateLayers].sort((a, b) => {
        if (invoice.invoiceType === 'purchase_return') {
          const aMatch =
            (line.sourceDocRef && a.sourceDoc === line.sourceDocRef) ||
            (line.lotNumber && a.lotNumber === line.lotNumber);
          const bMatch =
            (line.sourceDocRef && b.sourceDoc === line.sourceDocRef) ||
            (line.lotNumber && b.lotNumber === line.lotNumber);
          if (aMatch && !bMatch) return -1;
          if (!aMatch && bMatch) return 1;
        }
        return normalizeShamsiDatePadded(a.date).localeCompare(
          normalizeShamsiDatePadded(b.date),
          'en'
        );
      });

      const availableInWarehouse = orderedLayers.reduce((s, l) => s + l.remainingQty, 0);
      if (!allowNegativeInventory && availableInWarehouse < line.quantity) {
        if (invItem) {
          throw new Error(
            `موجودی کافی برای کالای «${invItem.name} (${targetSku})» در «${targetWarehouse}» وجود ندارد. موجودی قابل خروج: ${toPersianDigits(
              availableInWarehouse
            )} ${invItem.unit}، مقدار درخواستی: ${toPersianDigits(line.quantity)} ${invItem.unit}.`
          );
        }
      }

      // Moving weighted-average unit cost for the target warehouse
      const warehouseTotalValBefore = orderedLayers.reduce(
        (s, l) => s + l.remainingQty * l.unitCost,
        0
      );
      const explicitFallback =
        line.originalUnitCostIrr && line.originalUnitCostIrr > 0
          ? line.originalUnitCostIrr
          : fallbackUnitCostIrr && fallbackUnitCostIrr > 0
          ? fallbackUnitCostIrr
          : invItem && invItem.fifoUnitCost > 0
          ? invItem.fifoUnitCost
          : undefined;
      const weightedAvgBeforeIssue =
        availableInWarehouse > 0
          ? warehouseTotalValBefore / availableInWarehouse
          : explicitFallback;

      let qtyRemainingToIssue = line.quantity;
      let lineCogs = 0;

      if (costingMethod === 'weighted_avg') {
        if (weightedAvgBeforeIssue === undefined) {
          throw new Error(
            `بهای تمام‌شده برای کالای «${line.productName} (${targetSku})» در روش میانگین موزون موجود نیست.`
          );
        }
        // Exact decimal weighted-average depletion with zero Rial drift:
        // On full depletion, consume the exact remaining warehouse value so COGS sums strictly to total cost basis.
        const totalAvailBefore = availableInWarehouse;
        const isFullWhDepletion = totalAvailBefore > 0 && line.quantity >= totalAvailBefore;
        if (isFullWhDepletion) {
          lineCogs = Math.round(warehouseTotalValBefore);
        } else if (totalAvailBefore > 0) {
          lineCogs = Math.round(warehouseTotalValBefore * (line.quantity / totalAvailBefore));
        } else {
          lineCogs = Math.round(line.quantity * weightedAvgBeforeIssue);
        }
        for (const layer of orderedLayers) {
          if (qtyRemainingToIssue <= 0) break;
          const take = Math.min(layer.remainingQty, qtyRemainingToIssue);
          layer.remainingQty -= take;
          qtyRemainingToIssue -= take;
        }
        // Re-normalize remaining warehouse layers to 6-decimal exact residual unit cost so sum(qty * unitCost) === exact remaining value
        const remWhQty = orderedLayers.reduce((s, l) => s + l.remainingQty, 0);
        if (remWhQty > 0) {
          const exactRemainingVal = Math.max(0, warehouseTotalValBefore - lineCogs);
          const exactDecimalAvg = Math.round((exactRemainingVal / remWhQty) * 1_000_000) / 1_000_000;
          for (const layer of orderedLayers) {
            if (layer.remainingQty > 0) {
              layer.unitCost = exactDecimalAvg;
            }
          }
        }
      } else {
        for (const layer of orderedLayers) {
          if (qtyRemainingToIssue <= 0) break;
          const take = Math.min(layer.remainingQty, qtyRemainingToIssue);
          layer.remainingQty -= take;
          qtyRemainingToIssue -= take;
          lineCogs += take * layer.unitCost;
        }
      }

      if (qtyRemainingToIssue > 0) {
        if (!allowNegativeInventory && invItem) {
          throw new Error(
            `لایه بهای تمام‌شده FIFO برای خروج ${toPersianDigits(line.quantity)} واحد از «${targetSku}» در «${targetWarehouse}» کافی نیست.`
          );
        }
        if (weightedAvgBeforeIssue === undefined && explicitFallback === undefined) {
          throw new Error(
            `بهای تمام‌شده واقعی برای خروج منفی کالای «${line.productName} (${targetSku})» تعریف نشده است. مقدار originalUnitCostIrr یا بهای پایه کالا را مشخص کنید.`
          );
        }
        const fallbackCost =
          costingMethod === 'weighted_avg'
            ? (weightedAvgBeforeIssue ?? explicitFallback ?? 0)
            : (explicitFallback ?? 0);
        lineCogs += qtyRemainingToIssue * fallbackCost;
      }

      const roundedLineCogs = Math.round(lineCogs);
      lineCogsIrr[idx] = roundedLineCogs;
      totalCogsIrr += roundedLineCogs;
      const avgLineCost = Math.round(roundedLineCogs / Math.max(1, line.quantity));

      if (invItem && invIdx >= 0) {
        const nextQty = Math.max(0, invItem.qtyOnHand - line.quantity);
        const remainingWhLayers = nextLayers.filter(
          (l) =>
            normSku(l.sku) === normSku(targetSku) &&
            l.remainingQty > 0 &&
            (l.warehouse || '').trim() === targetWarehouse
        );
        const remainingAllLayers = nextLayers.filter(
          (l) => normSku(l.sku) === normSku(targetSku) && l.remainingQty > 0
        );
        const remainingAllQty = remainingAllLayers.reduce((s, l) => s + l.remainingQty, 0);
        const remainingAllVal = Math.round(
          remainingAllLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0)
        );
        const remainingWhQty = remainingWhLayers.reduce((s, l) => s + l.remainingQty, 0);
        const remainingWhVal = Math.round(
          remainingWhLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0)
        );

        const nextUnitCost =
          costingMethod === 'weighted_avg'
            ? remainingWhQty > 0
              ? Math.round((remainingWhVal / remainingWhQty) * 1_000_000) / 1_000_000
              : remainingAllQty > 0
              ? Math.round((remainingAllVal / remainingAllQty) * 1_000_000) / 1_000_000
              : invItem.fifoUnitCost
            : remainingWhLayers.length > 0
            ? remainingWhLayers[0].unitCost
            : remainingAllLayers.length > 0
            ? remainingAllLayers[0].unitCost
            : invItem.fifoUnitCost;

        const cartonFactor =
          invItem.netWeightPerCarton && invItem.netWeightPerCarton > 0
            ? invItem.netWeightPerCarton
            : invItem.unitConversionFactor && invItem.unitConversionFactor > 0
            ? invItem.unitConversionFactor
            : undefined;
        const cartonDelta =
          line.cartonCount !== undefined
            ? line.cartonCount
            : cartonFactor
            ? Math.round(line.quantity / cartonFactor)
            : 0;
        const nextCartons = Math.max(0, invItem.cartonCount - cartonDelta);

        const nextWhBalances: Record<string, number> = { ...(invItem.warehouseBalances ?? {}) };
        if (nextWhBalances[targetWarehouse] === undefined) {
          // Initialize target warehouse balance from prior matching layers (or item total if single warehouse)
          nextWhBalances[targetWarehouse] = availableInWarehouse > 0
            ? Math.max(0, availableInWarehouse - line.quantity)
            : Math.max(0, invItem.qtyOnHand - line.quantity);
        } else {
          nextWhBalances[targetWarehouse] = Math.max(0, nextWhBalances[targetWarehouse] - line.quantity);
        }

        nextInventory[invIdx] = {
          ...invItem,
          qtyOnHand: nextQty,
          cartonCount: nextCartons,
          fifoUnitCost: nextUnitCost,
          totalValue:
            remainingAllLayers.length > 0
              ? remainingAllVal
              : nextQty === 0
              ? 0
              : Math.round(nextQty * nextUnitCost),
          warehouseBalances: nextWhBalances,
          lastBatchDate: invoice.date || getTodayShamsi(),
        };
      }

      newMovements.push({
        id: `m-fifo-${Date.now()}-${idx}`,
        date: invoice.date || getTodayShamsi(),
        type: 'خروج',
        sku: targetSku,
        itemName: line.productName,
        qty: line.quantity,
        unitCost: avgLineCost,
        referenceDoc: invoice.invoiceNumber,
        warehouse: targetWarehouse,
      });
    } else if (isInbound) {
      let unitCost = 0;
      if (invoice.invoiceType === 'sale_return') {
        // Recover true original lot cost if linked, otherwise item FIFO cost from same warehouse
        const refLayer = nextLayers.find(
          (l) =>
            normSku(l.sku) === normSku(targetSku) &&
            ((line.sourceDocRef && l.sourceDoc === line.sourceDocRef) ||
              (line.lotNumber && l.lotNumber === line.lotNumber))
        );
        const whLayer = nextLayers
          .filter(
            (l) =>
              normSku(l.sku) === normSku(targetSku) &&
              (l.warehouse || '').trim() === targetWarehouse
          )
          .sort((a, b) =>
            normalizeShamsiDatePadded(b.date).localeCompare(normalizeShamsiDatePadded(a.date), 'en')
          )[0];
        const resolvedCost =
          (line.originalUnitCostIrr && line.originalUnitCostIrr > 0
            ? Math.round(line.originalUnitCostIrr)
            : undefined) ??
          refLayer?.unitCost ??
          whLayer?.unitCost ??
          (invItem && invItem.fifoUnitCost > 0 ? invItem.fifoUnitCost : undefined) ??
          (fallbackUnitCostIrr && fallbackUnitCostIrr > 0 ? Math.round(fallbackUnitCostIrr) : undefined);
        if (resolvedCost === undefined) {
          throw new Error(
            `بهای تمام‌شده اصلی برای برگشت از فروش کالای «${line.productName} (${targetSku})» مشخص نیست. لطفاً مقدار originalUnitCostIrr را تعیین کنید.`
          );
        }
        unitCost = resolvedCost;
      } else {
        const netLinePurchase =
          line.quantity * line.unitPrice * (1 - (line.discountPct || 0) / 100);
        const landedShare = allocatedLanded[idx] ?? 0;
        const exactInboundUnit = (netLinePurchase + landedShare) / Math.max(1, line.quantity);
        unitCost =
          costingMethod === 'weighted_avg'
            ? Math.round(exactInboundUnit * 1_000_000) / 1_000_000
            : Math.round(exactInboundUnit);
      }

      const prevWhLayers = nextLayers.filter(
        (l) =>
          normSku(l.sku) === normSku(targetSku) &&
          l.remainingQty > 0 &&
          (l.warehouse || '').trim() === targetWarehouse
      );
      const prevWhQty = prevWhLayers.reduce((s, l) => s + l.remainingQty, 0);
      const prevWhVal = prevWhLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0);

      nextLayers.push({
        id: `fifo-${invoice.invoiceNumber}-${idx}-${Date.now()}`,
        sku: targetSku,
        productName: line.productName,
        warehouse: targetWarehouse,
        date: invoice.date || getTodayShamsi(),
        lotNumber: line.lotNumber || invItem?.lotNumber || `LOT-${String(Date.now()).slice(-4)}`,
        initialQty: line.quantity,
        remainingQty: line.quantity,
        unitCost,
        sourceDoc: invoice.invoiceNumber,
      });

      if (costingMethod === 'weighted_avg') {
        // Store 6-decimal exact moving weighted-average unit cost on all active warehouse layers
        // so proportional COGS and remaining inventory value preserve exact Rial totals with zero drift.
        const newWhQty = prevWhQty + line.quantity;
        const newWhAvg =
          newWhQty > 0
            ? Math.round(((prevWhVal + line.quantity * unitCost) / newWhQty) * 1_000_000) / 1_000_000
            : unitCost;
        for (const l of nextLayers) {
          if (
            normSku(l.sku) === normSku(targetSku) &&
            l.remainingQty > 0 &&
            (l.warehouse || '').trim() === targetWarehouse
          ) {
            l.unitCost = newWhAvg;
          }
        }
      }

      if (invoice.invoiceType === 'sale_return') {
        const retCost = Math.round(line.quantity * unitCost);
        lineCogsIrr[idx] = retCost;
        totalCogsIrr += retCost;
      }

      if (invItem && invIdx >= 0) {
        const nextQty = invItem.qtyOnHand + line.quantity;
        const remainingAllLayers = nextLayers.filter(
          (l) => normSku(l.sku) === normSku(targetSku) && l.remainingQty > 0
        );
        const remainingWhLayers = remainingAllLayers.filter(
          (l) => (l.warehouse || '').trim() === targetWarehouse
        );
        const totalAllVal = Math.round(
          remainingAllLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0)
        );
        const totalWhQty = remainingWhLayers.reduce((s, l) => s + l.remainingQty, 0);
        const totalWhVal = remainingWhLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0);
        const nextUnitCost =
          costingMethod === 'weighted_avg'
            ? totalWhQty > 0
              ? Math.round((totalWhVal / totalWhQty) * 1_000_000) / 1_000_000
              : Math.round((totalAllVal / Math.max(1, nextQty)) * 1_000_000) / 1_000_000
            : remainingWhLayers.length > 0
            ? remainingWhLayers[0].unitCost
            : remainingAllLayers.length > 0
            ? remainingAllLayers[0].unitCost
            : unitCost;

        const cartonFactor =
          invItem.netWeightPerCarton && invItem.netWeightPerCarton > 0
            ? invItem.netWeightPerCarton
            : invItem.unitConversionFactor && invItem.unitConversionFactor > 0
            ? invItem.unitConversionFactor
            : undefined;
        const cartonDelta =
          line.cartonCount !== undefined
            ? line.cartonCount
            : cartonFactor
            ? Math.round(line.quantity / cartonFactor)
            : 0;

        const nextWhBalances: Record<string, number> = { ...(invItem.warehouseBalances ?? {}) };
        if (nextWhBalances[targetWarehouse] === undefined) {
          nextWhBalances[targetWarehouse] = prevWhQty + line.quantity;
        } else {
          nextWhBalances[targetWarehouse] += line.quantity;
        }

        nextInventory[invIdx] = {
          ...invItem,
          qtyOnHand: nextQty,
          cartonCount: invItem.cartonCount + cartonDelta,
          fifoUnitCost: nextUnitCost,
          purchasePrice: invoice.invoiceType === 'purchase' ? unitCost : invItem.purchasePrice,
          totalValue: totalAllVal,
          warehouseBalances: nextWhBalances,
          lastBatchDate: invoice.date || getTodayShamsi(),
        };
      }

      newMovements.push({
        id: `m-fifo-in-${Date.now()}-${idx}`,
        date: invoice.date || getTodayShamsi(),
        type: 'ورود',
        sku: targetSku,
        itemName: line.productName,
        qty: line.quantity,
        unitCost,
        referenceDoc: invoice.invoiceNumber,
        warehouse: targetWarehouse,
      });
    }
  }

  return {
    nextInventory,
    nextFifoLayers: nextLayers,
    newMovements,
    totalCogsIrr,
    lineCogsIrr,
  };
}

/* ============================================================================
 * 2. AUTOMATED DOUBLE-ENTRY VOUCHER BUILDERS (100% BALANCED DEBIT == CREDIT)
 * ============================================================================ */

export function buildInvoiceAutoJournal(params: {
  invoice: InvoiceRecord;
  docNumber: string;
  totalCogsIrr: number;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry | null {
  const { invoice, docNumber, totalCogsIrr, accountMapping, lockedPeriodUntilShamsi } = params;
  if (invoice.invoiceType === 'proforma' || invoice.status === 'ابطال‌شده') {
    return null;
  }

  const invoiceDate = invoice.date || getTodayShamsi();
  assertValidShamsiDate(invoiceDate, `فاکتور ${invoice.invoiceNumber}`);
  assertPeriodUnlocked(invoiceDate, lockedPeriodUntilShamsi, `فاکتور ${invoice.invoiceNumber}`);

  const accCash = resolveAccountCode('cash', accountMapping);
  const accBank = resolveAccountCode('bank', accountMapping);
  const accAr = resolveAccountCode('ar', accountMapping);
  const accAp = resolveAccountCode('ap', accountMapping);
  const accInv = resolveAccountCode('inventory', accountMapping);
  const accRev = resolveAccountCode('revenue', accountMapping);
  const accSaleRet = resolveAccountCode('salesReturn', accountMapping);
  const accVatSale = resolveAccountCode('vatSale', accountMapping);
  const accVatPur = resolveAccountCode('vatPurchase', accountMapping);
  const accCogs = resolveAccountCode('cogs', accountMapping);
  const accWaste = resolveAccountCode('wasteExpense', accountMapping);
  const accLandedClearing = resolveAccountCode('landedCostClearing', accountMapping);

  const landedTotal =
    invoice.invoiceType === 'purchase'
      ? Math.max(0, Math.round(invoice.landedCosts?.totalLandedIrr ?? 0))
      : 0;
  const landedCounterparty = invoice.landedCosts?.counterparty ?? 'clearing';
  const netSaleOrPurchase = Math.max(0, invoice.amount - invoice.vatAmount);
  const vat = Math.max(0, invoice.vatAmount);
  const paid = Math.min(invoice.amount, Math.max(0, invoice.paidAmount));
  const unpaid = Math.max(0, invoice.amount - paid);
  const descPrefix = `${invoice.invoiceNumber} — ${invoice.partyName}`;
  const rawLines: NonNullable<JournalEntry['lineItems']> = [];

  const paidAccountCode = invoice.paymentChannel === 'cash' ? accCash : accBank;
  const paidAccountTitle = invoice.paymentChannel === 'cash' ? 'صندوق مرکزی' : 'بانک‌ها و خزانه';
  const primarySku = invoice.items.length === 1 ? invoice.items[0].sku : undefined;

  if (invoice.invoiceType === 'sale') {
    if (paid > 0) {
      rawLines.push({
        accountCode: paidAccountCode,
        accountName: paidAccountTitle,
        description: `دریافت ${descPrefix}`,
        partyName: invoice.partyName,
        debit: paid,
        credit: 0,
      });
    }
    if (unpaid > 0) {
      rawLines.push({
        accountCode: accAr,
        accountName: 'حساب‌های دریافتنی تجاری',
        description: `بدهکار نسیه فروش ${descPrefix}`,
        partyName: invoice.partyName,
        debit: unpaid,
        credit: 0,
      });
    }
    if (netSaleOrPurchase > 0) {
      rawLines.push({
        accountCode: accRev,
        accountName: 'درآمد فروش کالا و خدمات',
        description: `فروش خالص ${descPrefix}`,
        partyName: invoice.partyName,
        itemSku: primarySku,
        debit: 0,
        credit: netSaleOrPurchase,
      });
    }
    if (vat > 0) {
      rawLines.push({
        accountCode: accVatSale,
        accountName: 'مالیات بر ارزش افزوده فروش',
        description: `مالیات فاکتور ${descPrefix}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: vat,
      });
    }
    if (totalCogsIrr > 0) {
      rawLines.push({
        accountCode: accCogs,
        accountName: 'بهای تمام‌شده کالای فروش‌رفته (COGS)',
        description: `شناسایی بهای تمام‌شده FIFO ${invoice.invoiceNumber}`,
        itemSku: primarySku,
        debit: totalCogsIrr,
        credit: 0,
      });
      rawLines.push({
        accountCode: accInv,
        accountName: 'موجودی کالا (FIFO)',
        description: `خروج موجودی انبار بابت ${invoice.invoiceNumber}`,
        itemSku: primarySku,
        debit: 0,
        credit: totalCogsIrr,
      });
    }
  } else if (invoice.invoiceType === 'purchase') {
    // Double-entry landed-cost treatment:
    // Capitalize landed costs into Inventory (Dr Inventory = net + landed).
    // Never credit an expense account directly without a source of payment/liability:
    //   - vendor_ap: owe landed cost to the goods supplier (Cr AP 30101)
    //   - cash / bank: paid directly from cash/bank (Cr Cash 10101 / Bank 10201)
    //   - clearing (default): accrue in landed-cost payable/clearing (Cr 30102)
    rawLines.push({
      accountCode: accInv,
      accountName: 'موجودی کالا (FIFO)',
      description: `ورود خرید کالا${landedTotal > 0 ? ' (شامل هزینه حمل/جانبی)' : ''} ${descPrefix}`,
      partyName: invoice.partyName,
      itemSku: primarySku,
      debit: netSaleOrPurchase + landedTotal,
      credit: 0,
    });
    if (vat > 0) {
      rawLines.push({
        accountCode: accVatPur,
        accountName: 'مالیات ارزش افزوده خرید (اعتبار مالیاتی)',
        description: `ارزش افزوده خرید ${descPrefix}`,
        partyName: invoice.partyName,
        debit: vat,
        credit: 0,
      });
    }
    if (paid > 0) {
      rawLines.push({
        accountCode: paidAccountCode,
        accountName: paidAccountTitle,
        description: `پرداخت وجه خرید ${descPrefix}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: paid,
      });
    }
    if (unpaid > 0) {
      rawLines.push({
        accountCode: accAp,
        accountName: 'حساب‌های پرداختنی تجاری',
        description: `بستانکاری تامین‌کننده ${descPrefix}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: unpaid,
      });
    }
    if (landedTotal > 0) {
      const landedCode =
        landedCounterparty === 'vendor_ap'
          ? accAp
          : landedCounterparty === 'cash'
          ? accCash
          : landedCounterparty === 'bank'
          ? accBank
          : accLandedClearing;
      const landedTitle =
        landedCounterparty === 'vendor_ap'
          ? 'حساب‌های پرداختنی تجاری (حمل و هزینه جانبی)'
          : landedCounterparty === 'cash'
          ? 'صندوق مرکزی (پرداخت حمل/جانبی)'
          : landedCounterparty === 'bank'
          ? 'بانک‌ها و خزانه (پرداخت حمل/جانبی)'
          : 'هزینه‌های حمل و جانبی پرداختنی (واسط)';
      rawLines.push({
        accountCode: landedCode,
        accountName: landedTitle,
        description: `کرایه، تخلیه و هزینه جانبی خرید ${descPrefix}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: landedTotal,
      });
    }
  } else if (invoice.invoiceType === 'sale_return') {
    rawLines.push({
      accountCode: accSaleRet,
      accountName: 'برگشت از فروش و تخفیفات',
      description: `برگشت از فروش ${descPrefix}`,
      partyName: invoice.partyName,
      itemSku: primarySku,
      debit: netSaleOrPurchase,
      credit: 0,
    });
    if (vat > 0) {
      rawLines.push({
        accountCode: accVatSale,
        accountName: 'مالیات بر ارزش افزوده فروش',
        description: `برگشت مالیات ارزش افزوده ${descPrefix}`,
        partyName: invoice.partyName,
        debit: vat,
        credit: 0,
      });
    }
    rawLines.push({
      accountCode: accAr,
      accountName: 'حساب‌های دریافتنی تجاری',
      description: `کاهش مانده بدهی مشتری بابت مرجوعی ${descPrefix}`,
      partyName: invoice.partyName,
      debit: 0,
      credit: invoice.amount,
    });
    if (totalCogsIrr > 0) {
      rawLines.push({
        accountCode: accInv,
        accountName: 'موجودی کالا (FIFO)',
        description: `بازگشت کالا به انبار ${invoice.invoiceNumber}`,
        itemSku: primarySku,
        debit: totalCogsIrr,
        credit: 0,
      });
      rawLines.push({
        accountCode: accCogs,
        accountName: 'بهای تمام‌شده کالای فروش‌رفته (COGS)',
        description: `اصلاح بهای تمام‌شده بابت مرجوعی ${invoice.invoiceNumber}`,
        itemSku: primarySku,
        debit: 0,
        credit: totalCogsIrr,
      });
    }
  } else if (invoice.invoiceType === 'purchase_return') {
    // Purchase-return GL/FIFO parity treatment:
    // - Dr AP for the supplier refund invoice amount (goods net + VAT).
    // - Cr VAT input for the VAT portion reversed.
    // - Cr Inventory for the ACTUAL FIFO/weighted-avg cost returned (`totalCogsIrr` from the same FIFO run).
    // - Reverse the capitalized landed-cost difference (`actualInvCost - netSaleOrPurchase`) against the
    //   same landed-cost clearing account (30102) used on purchase so Inventory GL === FIFO === 0 on full return.
    const actualInvCost = totalCogsIrr > 0 ? Math.round(totalCogsIrr) : netSaleOrPurchase;
    const landedDelta = actualInvCost - netSaleOrPurchase;

    rawLines.push({
      accountCode: accAp,
      accountName: 'حساب‌های پرداختنی تجاری',
      description: `کاهش بدهی تامین‌کننده بابت برگشت از خرید ${descPrefix}`,
      partyName: invoice.partyName,
      debit: invoice.amount,
      credit: 0,
    });
    if (landedDelta > 0) {
      rawLines.push({
        accountCode: accLandedClearing,
        accountName: 'هزینه‌های حمل و جانبی پرداختنی (واسط)',
        description: `برگشت هزینه جانبی تسهیم‌شده مرجوعی خرید ${descPrefix}`,
        partyName: invoice.partyName,
        debit: landedDelta,
        credit: 0,
      });
    }
    rawLines.push({
      accountCode: accInv,
      accountName: 'موجودی کالا (FIFO)',
      description: `خروج مرجوعی خرید به بهای واقعی FIFO ${descPrefix}`,
      itemSku: primarySku,
      debit: 0,
      credit: actualInvCost,
    });
    if (landedDelta < 0) {
      rawLines.push({
        accountCode: accLandedClearing,
        accountName: 'هزینه‌های حمل و جانبی پرداختنی (واسط)',
        description: `تعدیل اختلاف بهای مرجوعی خرید ${descPrefix}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: Math.abs(landedDelta),
      });
    }
    if (vat > 0) {
      rawLines.push({
        accountCode: accVatPur,
        accountName: 'مالیات ارزش افزوده خرید',
        description: `برگشت اعتبار مالیاتی خرید ${descPrefix}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: vat,
      });
    }
  } else if (invoice.invoiceType === 'waste') {
    const wasteCost = totalCogsIrr > 0 ? totalCogsIrr : invoice.amount;
    rawLines.push({
      accountCode: accWaste,
      accountName: 'هزینه ضایعات و کسری انبار',
      description: `ثبت ضایعات ${descPrefix}`,
      itemSku: primarySku,
      debit: wasteCost,
      credit: 0,
    });
    rawLines.push({
      accountCode: accInv,
      accountName: 'موجودی کالا (FIFO)',
      description: `کسر ضایعات از موجودی ${invoice.invoiceNumber}`,
      itemSku: primarySku,
      debit: 0,
      credit: wasteCost,
    });
  }

  const { lines, total } = normalizeBalancedLines(rawLines);
  if (total <= 0 || lines.length === 0) return null;

  return {
    id: `j-inv-${invoice.id}-${Date.now()}`,
    docNumber,
    date: invoiceDate,
    description: `سند اتوماتیک ${
      invoice.invoiceType === 'sale'
        ? 'فروش و بهای تمام‌شده FIFO'
        : invoice.invoiceType === 'purchase'
        ? 'خرید کالا'
        : invoice.invoiceType === 'sale_return'
        ? 'برگشت از فروش'
        : invoice.invoiceType === 'purchase_return'
        ? 'برگشت از خرید'
        : 'ضایعات انبار'
    } — ${descPrefix}`,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    partyName: invoice.partyName,
    costCenter: invoice.costCenter ?? (invoice.invoiceType === 'purchase' ? 'تامین و خرید' : 'فروش تهران'),
    voucherType: invoice.invoiceType === 'purchase' || invoice.invoiceType === 'purchase_return' ? 'خرید' : 'فروش',
    debit: total,
    credit: total,
    status: invoice.status === 'پیش‌نویس' ? 'پیش‌نویس' : 'قطعی',
    reference: invoice.invoiceNumber,
    lineItems: lines,
  };
}

export function buildInvoiceVoidReversalJournal(params: {
  invoice: InvoiceRecord;
  docNumber: string;
  effectiveDate?: string;
  totalCogsIrr?: number;
  originalJournals?: JournalEntry[];
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry | null {
  const {
    invoice,
    docNumber,
    effectiveDate,
    totalCogsIrr = 0,
    originalJournals,
    accountMapping,
    lockedPeriodUntilShamsi,
  } = params;
  if (invoice.invoiceType === 'proforma') return null;

  const reversalDate = effectiveDate || invoice.date || getTodayShamsi();
  assertValidShamsiDate(reversalDate, `ابطال فاکتور ${invoice.invoiceNumber}`);
  assertPeriodUnlocked(reversalDate, lockedPeriodUntilShamsi, `ابطال فاکتور ${invoice.invoiceNumber}`);
  const desc = `سند معکوس ابطال فاکتور ${invoice.invoiceNumber} — ${invoice.partyName}`;

  // If original posted journal(s) for this invoice exist, reverse every exact line item atomically
  const matchedOriginals = (originalJournals ?? []).filter(
    (j) =>
      j.reference === invoice.invoiceNumber &&
      !(j.reference || '').startsWith('VOID-') &&
      !(j.reference || '').startsWith('REV-')
  );

  let rawLines: NonNullable<JournalEntry['lineItems']> = [];

  if (matchedOriginals.length > 0) {
    for (const orig of matchedOriginals) {
      const srcLines =
        orig.lineItems && orig.lineItems.length > 0
          ? orig.lineItems
          : [
              {
                accountCode: orig.accountCode,
                accountName: orig.accountName,
                description: orig.description,
                partyName: orig.partyName,
                debit: orig.debit,
                credit: orig.credit,
              },
            ];
      for (const l of srcLines) {
        rawLines.push({
          accountCode: l.accountCode,
          accountName: l.accountName,
          description: `ابطال عطف ${orig.docNumber}: ${l.description}`,
          partyName: l.partyName ?? invoice.partyName,
          itemSku: l.itemSku,
          costCenter: l.costCenter,
          debit: l.credit,
          credit: l.debit,
        });
      }
    }
  } else {
    const amount = Math.max(0, invoice.amount);
    if (amount <= 0) return null;

    const accCash = resolveAccountCode('cash', accountMapping);
    const accBank = resolveAccountCode('bank', accountMapping);
    const accAr = resolveAccountCode('ar', accountMapping);
    const accAp = resolveAccountCode('ap', accountMapping);
    const accInv = resolveAccountCode('inventory', accountMapping);
    const accRev = resolveAccountCode('revenue', accountMapping);
    const accSaleRet = resolveAccountCode('salesReturn', accountMapping);
    const accVatSale = resolveAccountCode('vatSale', accountMapping);
    const accVatPur = resolveAccountCode('vatPurchase', accountMapping);
    const accCogs = resolveAccountCode('cogs', accountMapping);
    const accWaste = resolveAccountCode('wasteExpense', accountMapping);
    const accLandedClearing = resolveAccountCode('landedCostClearing', accountMapping);

    const vat = Math.max(0, invoice.vatAmount);
    const net = Math.max(0, amount - vat);
    const paid = Math.min(amount, Math.max(0, invoice.paidAmount));
    const unpaid = Math.max(0, amount - paid);
    const paidCode = invoice.paymentChannel === 'cash' ? accCash : accBank;
    const paidTitle = invoice.paymentChannel === 'cash' ? 'صندوق مرکزی' : 'بانک‌ها و خزانه';
    const landedTotal =
      invoice.invoiceType === 'purchase'
        ? Math.max(0, Math.round(invoice.landedCosts?.totalLandedIrr ?? 0))
        : 0;
    const landedCp = invoice.landedCosts?.counterparty ?? 'clearing';

    if (invoice.invoiceType === 'sale') {
      if (net > 0) {
        rawLines.push({
          accountCode: accRev,
          accountName: 'درآمد فروش کالا و خدمات',
          description: desc,
          partyName: invoice.partyName,
          debit: net,
          credit: 0,
        });
      }
      if (vat > 0) {
        rawLines.push({
          accountCode: accVatSale,
          accountName: 'مالیات بر ارزش افزوده فروش',
          description: desc,
          partyName: invoice.partyName,
          debit: vat,
          credit: 0,
        });
      }
      if (paid > 0) {
        rawLines.push({
          accountCode: paidCode,
          accountName: paidTitle,
          description: `برگشت وجه پرداختی ${desc}`,
          partyName: invoice.partyName,
          debit: 0,
          credit: paid,
        });
      }
      if (unpaid > 0) {
        rawLines.push({
          accountCode: accAr,
          accountName: 'حساب‌های دریافتنی تجاری',
          description: desc,
          partyName: invoice.partyName,
          debit: 0,
          credit: unpaid,
        });
      }
      if (totalCogsIrr > 0) {
        rawLines.push({
          accountCode: accInv,
          accountName: 'موجودی کالا (FIFO)',
          description: `بازگشت موجودی ابطال ${invoice.invoiceNumber}`,
          debit: totalCogsIrr,
          credit: 0,
        });
        rawLines.push({
          accountCode: accCogs,
          accountName: 'بهای تمام‌شده کالای فروش‌رفته (COGS)',
          description: `معکوس COGS ابطال ${invoice.invoiceNumber}`,
          debit: 0,
          credit: totalCogsIrr,
        });
      }
    } else if (invoice.invoiceType === 'purchase') {
      if (paid > 0) {
        rawLines.push({
          accountCode: paidCode,
          accountName: paidTitle,
          description: `برگشت وجه خرید ${desc}`,
          partyName: invoice.partyName,
          debit: paid,
          credit: 0,
        });
      }
      if (unpaid > 0) {
        rawLines.push({
          accountCode: accAp,
          accountName: 'حساب‌های پرداختنی تجاری',
          description: desc,
          partyName: invoice.partyName,
          debit: unpaid,
          credit: 0,
        });
      }
      if (landedTotal > 0) {
        const landedRevCode =
          landedCp === 'vendor_ap'
            ? accAp
            : landedCp === 'cash'
            ? accCash
            : landedCp === 'bank'
            ? accBank
            : accLandedClearing;
        rawLines.push({
          accountCode: landedRevCode,
          accountName:
            landedCp === 'vendor_ap'
              ? 'حساب‌های پرداختنی تجاری (برگشت حمل)'
              : 'هزینه‌های حمل و جانبی پرداختنی (واسط)',
          description: `برگشت هزینه جانبی ابطال ${invoice.invoiceNumber}`,
          partyName: invoice.partyName,
          debit: landedTotal,
          credit: 0,
        });
      }
      rawLines.push({
        accountCode: accInv,
        accountName: 'موجودی کالا (FIFO)',
        description: desc,
        debit: 0,
        credit: net + landedTotal,
      });
      if (vat > 0) {
        rawLines.push({
          accountCode: accVatPur,
          accountName: 'مالیات ارزش افزوده خرید',
          description: `ابطال اعتبار مالیاتی ${desc}`,
          partyName: invoice.partyName,
          debit: 0,
          credit: vat,
        });
      }
    } else if (invoice.invoiceType === 'sale_return') {
      rawLines.push({
        accountCode: accAr,
        accountName: 'حساب‌های دریافتنی تجاری',
        description: desc,
        partyName: invoice.partyName,
        debit: amount,
        credit: 0,
      });
      if (net > 0) {
        rawLines.push({
          accountCode: accSaleRet,
          accountName: 'برگشت از فروش و تخفیفات',
          description: desc,
          partyName: invoice.partyName,
          debit: 0,
          credit: net,
        });
      }
      if (vat > 0) {
        rawLines.push({
          accountCode: accVatSale,
          accountName: 'مالیات بر ارزش افزوده فروش',
          description: desc,
          partyName: invoice.partyName,
          debit: 0,
          credit: vat,
        });
      }
      if (totalCogsIrr > 0) {
        rawLines.push({
          accountCode: accCogs,
          accountName: 'بهای تمام‌شده کالای فروش‌رفته (COGS)',
          description: `معکوس اصلاح COGS ابطال مرجوعی ${invoice.invoiceNumber}`,
          debit: totalCogsIrr,
          credit: 0,
        });
        rawLines.push({
          accountCode: accInv,
          accountName: 'موجودی کالا (FIFO)',
          description: `کسر موجودی ابطال مرجوعی ${invoice.invoiceNumber}`,
          debit: 0,
          credit: totalCogsIrr,
        });
      }
    } else if (invoice.invoiceType === 'purchase_return') {
      rawLines.push({
        accountCode: accInv,
        accountName: 'موجودی کالا (FIFO)',
        description: desc,
        debit: net,
        credit: 0,
      });
      if (vat > 0) {
        rawLines.push({
          accountCode: accVatPur,
          accountName: 'مالیات ارزش افزوده خرید',
          description: desc,
          partyName: invoice.partyName,
          debit: vat,
          credit: 0,
        });
      }
      rawLines.push({
        accountCode: accAp,
        accountName: 'حساب‌های پرداختنی تجاری',
        description: desc,
        partyName: invoice.partyName,
        debit: 0,
        credit: amount,
      });
    } else if (invoice.invoiceType === 'waste') {
      const wasteCost = totalCogsIrr > 0 ? totalCogsIrr : amount;
      rawLines.push({
        accountCode: accInv,
        accountName: 'موجودی کالا (FIFO)',
        description: `برگشت موجودی ابطال ضایعات ${invoice.invoiceNumber}`,
        debit: wasteCost,
        credit: 0,
      });
      rawLines.push({
        accountCode: accWaste,
        accountName: 'هزینه ضایعات و کسری انبار',
        description: desc,
        debit: 0,
        credit: wasteCost,
      });
    }
  }

  const { lines: balanced, total } = normalizeBalancedLines(rawLines);
  if (total <= 0 || balanced.length === 0) return null;

  return {
    id: `j-void-${invoice.id}-${Date.now()}`,
    docNumber,
    date: reversalDate,
    description: desc,
    accountCode: balanced[0].accountCode,
    accountName: balanced[0].accountName,
    partyName: invoice.partyName,
    costCenter: invoice.costCenter ?? 'ستاد مرکزی',
    voucherType:
      invoice.invoiceType === 'purchase' || invoice.invoiceType === 'purchase_return'
        ? 'خرید'
        : 'فروش',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: `VOID-${invoice.invoiceNumber}`,
    reversalOfDocNumber: matchedOriginals[0]?.docNumber,
    lineItems: balanced,
  };
}

export interface AtomicInvoiceVoidResult {
  voidedInvoice: InvoiceRecord;
  reversalJournal: JournalEntry | null;
  nextInventory: InventoryItem[];
  nextFifoLayers: FifoCostLayer[];
  nextCheques: ChequeItem[];
  newMovements: WarehouseMovement[];
  voidedChequeCount: number;
}

export function executeInvoiceVoidAtomically(params: {
  invoice: InvoiceRecord;
  journals: JournalEntry[];
  inventory: InventoryItem[];
  fifoLayers: FifoCostLayer[];
  cheques: ChequeItem[];
  docNumber: string;
  effectiveDate?: string;
  lockedPeriodUntilShamsi?: string;
  accountMapping?: AutoAccountMapping;
}): AtomicInvoiceVoidResult {
  const {
    invoice,
    journals,
    inventory,
    fifoLayers,
    cheques,
    docNumber,
    effectiveDate,
    lockedPeriodUntilShamsi,
    accountMapping,
  } = params;

  const voidDate = effectiveDate || invoice.date || getTodayShamsi();
  if (invoice.invoiceType !== 'proforma' && isShamsiDateLocked(voidDate, lockedPeriodUntilShamsi)) {
    throw new Error(
      `دوره مالی تا تاریخ ${lockedPeriodUntilShamsi} قفل است و امکان ابطال فاکتور ${invoice.invoiceNumber} در تاریخ ${voidDate} وجود ندارد.`
    );
  }

  // Reverse physical stock & FIFO layers for non-proforma invoices
  const reverseMap: Partial<Record<InvoiceRecord['invoiceType'], InvoiceRecord['invoiceType']>> = {
    sale: 'sale_return',
    purchase: 'purchase_return',
    sale_return: 'sale',
    purchase_return: 'purchase',
  };
  let nextInventory = inventory;
  let nextFifoLayers = fifoLayers;
  let newMovements: WarehouseMovement[] = [];
  let reversedCogs = 0;

  if (invoice.invoiceType !== 'proforma' && invoice.items.length > 0) {
    if (invoice.invoiceType === 'waste') {
      // Restore waste quantity directly back to inventory & FIFO layers
      const cloneInv = inventory.map((i) => ({ ...i }));
      const cloneLayers = fifoLayers.map((l) => ({ ...l }));
      for (const line of invoice.items) {
        const idx = cloneInv.findIndex((it) => it.sku === line.sku);
        const unitCost =
          line.originalUnitCostIrr ??
          (idx >= 0 ? cloneInv[idx].fifoUnitCost : Math.round(line.unitPrice));
        reversedCogs += Math.round(line.quantity * unitCost);
        cloneLayers.push({
          id: `fifo-void-waste-${invoice.invoiceNumber}-${Date.now()}`,
          sku: line.sku,
          productName: line.productName,
          warehouse: invoice.warehouse || (idx >= 0 ? cloneInv[idx].warehouse : 'انبار مرکزی FIFO'),
          date: voidDate,
          lotNumber: line.lotNumber || 'VOID-WASTE',
          initialQty: line.quantity,
          remainingQty: line.quantity,
          unitCost,
          sourceDoc: `VOID-${invoice.invoiceNumber}`,
        });
        if (idx >= 0) {
          cloneInv[idx] = {
            ...cloneInv[idx],
            qtyOnHand: cloneInv[idx].qtyOnHand + line.quantity,
            totalValue: cloneInv[idx].totalValue + Math.round(line.quantity * unitCost),
          };
        }
        newMovements.push({
          id: `m-void-${Date.now()}-${line.sku}`,
          date: voidDate,
          type: 'ورود',
          sku: line.sku,
          itemName: `برگشت ابطال ضایعات ${line.productName}`,
          qty: line.quantity,
          unitCost,
          referenceDoc: `VOID-${invoice.invoiceNumber}`,
          warehouse: invoice.warehouse || 'انبار مرکزی FIFO',
        });
      }
      nextInventory = cloneInv;
      nextFifoLayers = cloneLayers;
    } else if (reverseMap[invoice.invoiceType]) {
      // Compute exact COGS from existing journals if present to pass into FIFO restore
      const accCogsCode = resolveAccountCode('cogs', accountMapping);
      const matched = journals.filter((j) => j.reference === invoice.invoiceNumber);
      for (const j of matched) {
        for (const l of j.lineItems ?? []) {
          if (l.accountCode === accCogsCode && l.debit > 0) reversedCogs += l.debit;
        }
      }
      const pseudoInvoice: InvoiceRecord = {
        ...invoice,
        id: `void-stock-${invoice.id}`,
        invoiceNumber: `VOID-${invoice.invoiceNumber}`,
        invoiceType: reverseMap[invoice.invoiceType]!,
        date: voidDate,
        status: 'تایید شده',
        items: invoice.items.map((it) => ({
          ...it,
          sourceDocRef: invoice.invoiceNumber,
          originalUnitCostIrr:
            it.originalUnitCostIrr ??
            (reversedCogs > 0 && invoice.items.length === 1
              ? Math.round(reversedCogs / Math.max(1, it.quantity))
              : undefined),
        })),
      };
      const invRes = applyInvoiceInventoryAndFifo({
        invoice: pseudoInvoice,
        inventory,
        fifoLayers,
        allowNegativeInventory: true,
        strictWarehouseIsolation: false,
      });
      nextInventory = invRes.nextInventory;
      nextFifoLayers = invRes.nextFifoLayers;
      newMovements = invRes.newMovements;
      if (reversedCogs === 0) reversedCogs = invRes.totalCogsIrr;
    }
  }

  // Cancel un-cleared cheques linked to this voided invoice
  let voidedChequeCount = 0;
  const nextCheques = cheques.map((chk) => {
    const linkedMatch =
      chk.linkedInvoiceNumber === invoice.invoiceNumber ||
      (chk.notes || '').includes(invoice.invoiceNumber) ||
      chk.id.includes(invoice.id);
    if (linkedMatch && chk.status !== 'پاس شده' && chk.status !== 'باطل شده') {
      voidedChequeCount += 1;
      return { ...chk, status: 'باطل شده' as const };
    }
    return chk;
  });

  const reversalJournal = buildInvoiceVoidReversalJournal({
    invoice,
    docNumber,
    effectiveDate: voidDate,
    totalCogsIrr: reversedCogs,
    originalJournals: journals,
    accountMapping,
  });

  const voidedInvoice: InvoiceRecord = {
    ...invoice,
    status: 'ابطال‌شده',
    creditAmount: 0,
    notes: `${invoice.notes ? `${invoice.notes} · ` : ''}ابطال‌شده در تاریخ ${voidDate}`,
  };

  return {
    voidedInvoice,
    reversalJournal,
    nextInventory,
    nextFifoLayers,
    nextCheques,
    newMovements,
    voidedChequeCount,
  };
}

export function buildInvoiceSettlementJournal(params: {
  invoice: InvoiceRecord;
  cashIrr: number;
  bankIrr: number;
  chequeIrr: number;
  docNumber: string;
  effectiveDate?: string;
  cashAccountCode?: string;
  cashAccountTitle?: string;
  bankAccountCode?: string;
  bankAccountTitle?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  settlementRateToIrr?: number;
}): JournalEntry | null {
  const {
    invoice,
    cashIrr,
    bankIrr,
    chequeIrr,
    docNumber,
    effectiveDate,
    accountMapping,
    lockedPeriodUntilShamsi,
    settlementRateToIrr,
  } = params;
  const sum = Math.round(cashIrr + bankIrr + chequeIrr);
  if (sum <= 0) return null;

  const settDate = effectiveDate || invoice.date || getTodayShamsi();
  assertValidShamsiDate(settDate, `تسویه فاکتور ${invoice.invoiceNumber}`);
  assertPeriodUnlocked(settDate, lockedPeriodUntilShamsi, `تسویه فاکتور ${invoice.invoiceNumber}`);

  const accCash = params.cashAccountCode?.trim() || resolveAccountCode('cash', accountMapping);
  const accCashTitle = params.cashAccountTitle?.trim() || 'صندوق مرکزی';
  const accBank = params.bankAccountCode?.trim() || resolveAccountCode('bank', accountMapping);
  const accBankTitle = params.bankAccountTitle?.trim() || 'بانک‌ها و خزانه';
  const accChkRec = resolveAccountCode('chequeReceivable', accountMapping);
  const accChkPay = resolveAccountCode('chequePayable', accountMapping);
  const accAr = resolveAccountCode('ar', accountMapping);
  const accAp = resolveAccountCode('ap', accountMapping);
  const accFxGain = resolveAccountCode('fxGain', accountMapping);
  const accFxLoss = resolveAccountCode('fxLoss', accountMapping);

  // Realized FX gain/loss when settling a foreign-currency invoice at a different rate
  const isForeignInvoice = Boolean(invoice.currencyCode && invoice.currencyCode !== 'IRR');
  if (isForeignInvoice && settlementRateToIrr !== undefined) {
    if (!Number.isFinite(settlementRateToIrr) || settlementRateToIrr <= 0) {
      throw new Error('نرخ ارز تسویه نامعتبر است؛ مقدار باید عدد مثبت و بزرگ‌تر از صفر باشد.');
    }
  }
  const hasFxDiff =
    isForeignInvoice &&
    typeof settlementRateToIrr === 'number' &&
    settlementRateToIrr > 0 &&
    invoice.exchangeRate > 0 &&
    Math.round(settlementRateToIrr) !== Math.round(invoice.exchangeRate);

  const fxRes = hasFxDiff
    ? computeRealizedFxOnSettlement({
        invoiceType: invoice.invoiceType,
        settlementIrr: sum,
        historicalRateToIrr: invoice.exchangeRate,
        settlementRateToIrr: settlementRateToIrr!,
      })
    : null;
  const controlSettlementIrr = fxRes ? fxRes.historicalIrr : sum;

  // TRUE ACCOUNTING NATURE:
  // - sale: Customer pays us -> Dr Cash/Bank/ChkRec (at settlement rate), Cr AR (at historical rate), Cr/Dr FX Gain/Loss
  // - purchase_return: Vendor refunds us -> Dr Cash/Bank/ChkRec, Cr AP, Cr/Dr FX Gain/Loss
  // - purchase: We pay vendor -> Dr AP (at historical rate), Cr Cash/Bank/ChkPay (at settlement rate), Dr/Cr FX Loss/Gain
  // - sale_return: We refund customer -> Dr AR, Cr Cash/Bank/ChkPay, Dr/Cr FX Loss/Gain
  const isCashInflow =
    invoice.invoiceType === 'sale' || invoice.invoiceType === 'purchase_return';
  const controlAccountCode =
    invoice.invoiceType === 'purchase' || invoice.invoiceType === 'purchase_return'
      ? accAp
      : accAr;
  const controlAccountName =
    controlAccountCode === accAp
      ? 'حساب‌های پرداختنی تجاری'
      : 'حساب‌های دریافتنی تجاری';

  const desc = `تسویه فاکتور ${invoice.invoiceNumber} — ${invoice.partyName}`;
  const rawLines: NonNullable<JournalEntry['lineItems']> = [];

  if (isCashInflow) {
    if (cashIrr > 0) {
      rawLines.push({
        accountCode: accCash,
        accountName: accCashTitle,
        description: `دریافت نقدی ${desc}`,
        partyName: invoice.partyName,
        debit: cashIrr,
        credit: 0,
      });
    }
    if (bankIrr > 0) {
      rawLines.push({
        accountCode: accBank,
        accountName: accBankTitle,
        description: `دریافت کارتخوان/حواله ${desc}`,
        partyName: invoice.partyName,
        debit: bankIrr,
        credit: 0,
      });
    }
    if (chequeIrr > 0) {
      rawLines.push({
        accountCode: accChkRec,
        accountName: 'اسناد دریافتنی (چک صیادی)',
        description: `دریافت چک بابت ${desc}`,
        partyName: invoice.partyName,
        debit: chequeIrr,
        credit: 0,
      });
    }
    if (fxRes && fxRes.fxLossIrr > 0) {
      rawLines.push({
        accountCode: accFxLoss,
        accountName: 'زیان تسعیر دارایی‌ها و بدهی‌های ارزی',
        description: `زیان تحقق‌یافته تسعیر ارز تسویه ${invoice.invoiceNumber}`,
        partyName: invoice.partyName,
        debit: fxRes.fxLossIrr,
        credit: 0,
      });
    }
    rawLines.push({
      accountCode: controlAccountCode,
      accountName: controlAccountName,
      description: desc,
      partyName: invoice.partyName,
      debit: 0,
      credit: controlSettlementIrr,
    });
    if (fxRes && fxRes.fxGainIrr > 0) {
      rawLines.push({
        accountCode: accFxGain,
        accountName: 'سود تسعیر دارایی‌ها و بدهی‌های ارزی',
        description: `سود تحقق‌یافته تسعیر ارز تسویه ${invoice.invoiceNumber}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: fxRes.fxGainIrr,
      });
    }
  } else {
    rawLines.push({
      accountCode: controlAccountCode,
      accountName: controlAccountName,
      description: desc,
      partyName: invoice.partyName,
      debit: controlSettlementIrr,
      credit: 0,
    });
    if (fxRes && fxRes.fxLossIrr > 0) {
      rawLines.push({
        accountCode: accFxLoss,
        accountName: 'زیان تسعیر دارایی‌ها و بدهی‌های ارزی',
        description: `زیان تحقق‌یافته تسعیر ارز تسویه ${invoice.invoiceNumber}`,
        partyName: invoice.partyName,
        debit: fxRes.fxLossIrr,
        credit: 0,
      });
    }
    if (cashIrr > 0) {
      rawLines.push({
        accountCode: accCash,
        accountName: accCashTitle,
        description: `پرداخت نقدی ${desc}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: cashIrr,
      });
    }
    if (bankIrr > 0) {
      rawLines.push({
        accountCode: accBank,
        accountName: accBankTitle,
        description: `پرداخت بانکی ${desc}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: bankIrr,
      });
    }
    if (chequeIrr > 0) {
      rawLines.push({
        accountCode: accChkPay,
        accountName: 'اسناد پرداختنی (چک‌ها)',
        description: `صدور چک پرداختنی ${desc}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: chequeIrr,
      });
    }
    if (fxRes && fxRes.fxGainIrr > 0) {
      rawLines.push({
        accountCode: accFxGain,
        accountName: 'سود تسعیر دارایی‌ها و بدهی‌های ارزی',
        description: `سود تحقق‌یافته تسعیر ارز تسویه ${invoice.invoiceNumber}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: fxRes.fxGainIrr,
      });
    }
  }

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-stl-${invoice.id}-${Date.now()}`,
    docNumber,
    date: settDate,
    description: desc,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    partyName: invoice.partyName,
    costCenter: 'خزانه‌داری',
    voucherType: 'خزانه‌داری',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: invoice.invoiceNumber,
    lineItems: lines,
  };
}

export interface PreparedInvoiceStatusSettlement {
  updatedInvoice: InvoiceRecord;
  settlementJournal: JournalEntry | null;
  realizedFx: ReturnType<typeof computeRealizedFxOnSettlement> | null;
}

/**
 * Pure atomic helper for settling an invoice (single status change, bulk status change,
 * or mixed settlement modal). Validates Shamsi date, period lock, and positive FX rate
 * before returning the updated invoice (including accumulated settledForeignAmount) and
 * its balanced double-entry settlement journal.
 */
export function prepareInvoiceStatusSettlement(params: {
  invoice: InvoiceRecord;
  cashIrr: number;
  bankIrr: number;
  chequeIrr: number;
  docNumber: string;
  effectiveDate?: string;
  settlementRateToIrr?: number;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  markFullySettled?: boolean;
}): PreparedInvoiceStatusSettlement {
  const {
    invoice,
    cashIrr,
    bankIrr,
    chequeIrr,
    docNumber,
    effectiveDate,
    settlementRateToIrr,
    accountMapping,
    lockedPeriodUntilShamsi,
    markFullySettled = false,
  } = params;

  const settDate = effectiveDate || invoice.date || getTodayShamsi();
  const totalPaidNow = Math.max(0, Math.round(cashIrr + bankIrr + chequeIrr));
  const isForeign = Boolean(invoice.currencyCode && invoice.currencyCode !== 'IRR');

  if (invoice.invoiceType !== 'proforma') {
    assertValidShamsiDate(settDate, `تسویه فاکتور ${invoice.invoiceNumber}`);
    assertPeriodUnlocked(settDate, lockedPeriodUntilShamsi, `تسویه فاکتور ${invoice.invoiceNumber}`);
  }

  let effectiveFxRate: number | undefined;
  let realizedFx: ReturnType<typeof computeRealizedFxOnSettlement> | null = null;

  if (isForeign && totalPaidNow > 0) {
    const histRate = invoice.exchangeRate;
    if (!Number.isFinite(histRate) || histRate <= 0) {
      throw new Error(`نرخ ارز تاریخی فاکتور ${invoice.invoiceNumber} نامعتبر است.`);
    }
    if (settlementRateToIrr !== undefined) {
      if (!Number.isFinite(settlementRateToIrr) || settlementRateToIrr <= 0) {
        throw new Error('نرخ ارز تسویه نامعتبر است؛ مقدار باید عدد مثبت و بزرگ‌تر از صفر باشد.');
      }
      effectiveFxRate = settlementRateToIrr;
    } else {
      effectiveFxRate = histRate;
    }
    realizedFx = computeRealizedFxOnSettlement({
      invoiceType: invoice.invoiceType,
      settlementIrr: totalPaidNow,
      historicalRateToIrr: histRate,
      settlementRateToIrr: effectiveFxRate,
    });
  } else if (settlementRateToIrr !== undefined) {
    if (!Number.isFinite(settlementRateToIrr) || settlementRateToIrr <= 0) {
      throw new Error('نرخ ارز تسویه نامعتبر است؛ مقدار باید عدد مثبت و بزرگ‌تر از صفر باشد.');
    }
  }

  const settlementJournal =
    totalPaidNow > 0
      ? buildInvoiceSettlementJournal({
          invoice,
          cashIrr,
          bankIrr,
          chequeIrr,
          docNumber,
          effectiveDate: settDate,
          settlementRateToIrr: effectiveFxRate,
          accountMapping,
          lockedPeriodUntilShamsi,
        })
      : null;

  const newPaid = markFullySettled
    ? invoice.amount
    : Math.min(invoice.amount, invoice.paidAmount + totalPaidNow);
  const newCredit = markFullySettled ? 0 : Math.max(0, invoice.amount - newPaid);

  const prevSettledForeign = invoice.settledForeignAmount ?? 0;
  let nextSettledForeign = invoice.settledForeignAmount;
  if (isForeign) {
    if (realizedFx && typeof invoice.foreignAmount === 'number') {
      nextSettledForeign = markFullySettled
        ? invoice.foreignAmount
        : Math.min(
            invoice.foreignAmount,
            Math.round((prevSettledForeign + realizedFx.settledForeignAmount) * 100) / 100
          );
    } else if (markFullySettled && typeof invoice.foreignAmount === 'number') {
      nextSettledForeign = invoice.foreignAmount;
    } else if (realizedFx) {
      nextSettledForeign =
        Math.round((prevSettledForeign + realizedFx.settledForeignAmount) * 100) / 100;
    }
  }

  const updatedInvoice: InvoiceRecord = {
    ...invoice,
    paidAmount: newPaid,
    creditAmount: newCredit,
    settledForeignAmount: nextSettledForeign,
    status: newCredit === 0 ? 'تسویه شده' : 'تایید شده',
  };

  return {
    updatedInvoice,
    settlementJournal,
    realizedFx,
  };
}

export interface PreparedInvoiceIssueResult {
  finalInvoice: InvoiceRecord;
  autoJournal: JournalEntry | null;
  settlementJournal: JournalEntry | null;
  newCheque: ChequeItem | null;
  paidCashIrr: number;
  paidBankIrr: number;
  paidChequeIrr: number;
}

export function prepareInvoiceIssueWithSettlement(params: {
  invoice: InvoiceRecord;
  initialSettlement?: InvoiceInitialSettlement;
  autoJournalDocNumber: string;
  settlementJournalDocNumber: string;
  totalCogsIrr?: number;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): PreparedInvoiceIssueResult {
  const {
    invoice,
    initialSettlement,
    autoJournalDocNumber,
    settlementJournalDocNumber,
    totalCogsIrr = 0,
    accountMapping,
    lockedPeriodUntilShamsi,
  } = params;

  const isSettleable =
    invoice.invoiceType !== 'proforma' &&
    invoice.invoiceType !== 'waste' &&
    !invoice.isReserved &&
    invoice.status !== 'پیش‌نویس';

  const hasSplitInput = Boolean(
    isSettleable &&
      initialSettlement &&
      (initialSettlement.cashIrr > 0 ||
        initialSettlement.bankIrr > 0 ||
        initialSettlement.chequeIrr > 0)
  );

  if (!hasSplitInput || !initialSettlement) {
    const autoJournal = buildInvoiceAutoJournal({
      invoice,
      docNumber: autoJournalDocNumber,
      totalCogsIrr,
      accountMapping,
      lockedPeriodUntilShamsi,
    });
    return {
      finalInvoice: invoice,
      autoJournal,
      settlementJournal: null,
      newCheque: null,
      paidCashIrr: 0,
      paidBankIrr: 0,
      paidChequeIrr: 0,
    };
  }

  const maxAmount = Math.max(0, Math.round(invoice.amount));
  const paidCashIrr = Math.min(maxAmount, Math.max(0, Math.round(initialSettlement.cashIrr || 0)));
  const paidBankIrr = Math.min(
    Math.max(0, maxAmount - paidCashIrr),
    Math.max(0, Math.round(initialSettlement.bankIrr || 0))
  );
  const paidChequeIrr = Math.min(
    Math.max(0, maxAmount - paidCashIrr - paidBankIrr),
    Math.max(0, Math.round(initialSettlement.chequeIrr || 0))
  );
  const paidTotal = paidCashIrr + paidBankIrr + paidChequeIrr;
  const creditAmount = Math.max(0, maxAmount - paidTotal);

  const paymentParts: string[] = [];
  if (paidCashIrr > 0) paymentParts.push('نقد');
  if (paidBankIrr > 0) paymentParts.push('کارتخوان/بانک');
  if (paidChequeIrr > 0) paymentParts.push('چک');
  if (creditAmount > 0) paymentParts.push('مانده نسیه');

  const finalInvoice: InvoiceRecord = {
    ...invoice,
    paidAmount: paidTotal,
    creditAmount,
    paymentAccountId: initialSettlement.paymentAccountId || invoice.paymentAccountId,
    status: creditAmount === 0 ? 'تسویه شده' : 'تایید شده',
    paymentTerms:
      paymentParts.length > 0 ? paymentParts.join(' + ') : invoice.paymentTerms,
  };

  // Book accrual with paidAmount=0 so 10401/30101 carries gross obligation cleanly,
  // then split-settle into Cash, Bank/POS, and Cheque without double-counting.
  const autoJournal = buildInvoiceAutoJournal({
    invoice: { ...finalInvoice, paidAmount: 0, creditAmount: maxAmount },
    docNumber: autoJournalDocNumber,
    totalCogsIrr,
    accountMapping,
    lockedPeriodUntilShamsi,
  });

  const settlementJournal = buildInvoiceSettlementJournal({
    invoice: finalInvoice,
    cashIrr: paidCashIrr,
    bankIrr: paidBankIrr,
    chequeIrr: paidChequeIrr,
    docNumber: settlementJournalDocNumber,
    cashAccountCode: initialSettlement.cashAccountCode,
    cashAccountTitle: initialSettlement.cashAccountTitle,
    bankAccountCode: initialSettlement.bankAccountCode,
    bankAccountTitle: initialSettlement.bankAccountTitle,
    accountMapping,
    lockedPeriodUntilShamsi,
  });

  const isOutgoingCheque =
    finalInvoice.invoiceType === 'purchase' || finalInvoice.invoiceType === 'sale_return';
  const validatedSayadiId =
    paidChequeIrr > 0
      ? normalizeAndValidateSayadiId(initialSettlement.chequeSayadiId)
      : undefined;
  const newCheque: ChequeItem | null =
    paidChequeIrr > 0
      ? {
          id: `chk-inv-${finalInvoice.id}-${Date.now()}`,
          chequeNumber:
            initialSettlement.chequeNumber?.trim() ||
            `CHK-${String(Date.now()).slice(-5)}`,
          sayadiId: validatedSayadiId,
          party: finalInvoice.partyName,
          bank: initialSettlement.chequeBank?.trim() || 'بانک ملت',
          dueDate: initialSettlement.chequeDueDate?.trim() || finalInvoice.dueDate || getTodayShamsi(),
          amount: paidChequeIrr,
          type: isOutgoingCheque ? 'پرداختنی' : 'دریافتنی',
          status: isOutgoingCheque ? 'در جریان' : 'نزد صندوق',
        }
      : null;

  return {
    finalInvoice,
    autoJournal,
    settlementJournal,
    newCheque,
    paidCashIrr,
    paidBankIrr,
    paidChequeIrr,
  };
}

export function buildChequeLifecycleJournal(params: {
  cheque: ChequeItem;
  nextStatus: ChequeItem['status'];
  docNumber: string;
  effectiveDate?: string;
  endorsedToParty?: string;
  linkedPayableInvoiceNumber?: string;
  partialAmountIrr?: number;
  bankAccountCode?: string;
  bankAccountTitle?: string;
  discountFeeIrr?: number;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry | null {
  const { cheque, nextStatus, docNumber, effectiveDate, accountMapping, lockedPeriodUntilShamsi } = params;
  const availableAmt = Math.max(0, Math.round(cheque.remainingAmount ?? cheque.amount));
  if (availableAmt <= 0) return null;

  let amt = availableAmt;
  if (params.partialAmountIrr !== undefined) {
    const requested = Math.round(params.partialAmountIrr);
    if (!Number.isFinite(requested) || requested <= 0) {
      throw new Error('مبلغ جزئی چک باید بزرگ‌تر از صفر باشد.');
    }
    if (requested > availableAmt) {
      throw new Error(
        `مبلغ درخواستی (${requested.toLocaleString('en-US')}) از مانده قابل عملیات چک (${availableAmt.toLocaleString('en-US')}) بیشتر است.`
      );
    }
    amt = requested;
  }

  const txDate = effectiveDate || getTodayShamsi();
  assertValidShamsiDate(txDate, `چک ${cheque.chequeNumber}`);
  assertPeriodUnlocked(txDate, lockedPeriodUntilShamsi, `چک ${cheque.chequeNumber}`);

  const targetBankCode = params.bankAccountCode?.trim() || resolveAccountCode('bank', accountMapping);
  const targetBankTitle = params.bankAccountTitle?.trim() || 'بانک‌ها و خزانه';
  const accChkRec = resolveAccountCode('chequeReceivable', accountMapping);
  const accChkTransit = resolveAccountCode('chequeInTransit', accountMapping);
  const accChkPay = resolveAccountCode('chequePayable', accountMapping);
  const accGuarantee = resolveAccountCode('guaranteeCheque', accountMapping);
  const accAr = resolveAccountCode('ar', accountMapping);
  const accAp = resolveAccountCode('ap', accountMapping);
  const accDiscFee = resolveAccountCode('discountFeeExpense', accountMapping);
  const endorsedParty = (params.endorsedToParty ?? cheque.endorsedToParty ?? '').trim();
  const linkedInv = (params.linkedPayableInvoiceNumber ?? cheque.linkedInvoiceNumber ?? '').trim();

  let lines: NonNullable<JournalEntry['lineItems']> = [];
  let title = '';
  let headerParty = cheque.party;

  if (nextStatus === 'پاس شده') {
    if (cheque.type === 'دریافتنی') {
      const sourceChkCode = cheque.status === 'در جریان' ? accChkTransit : accChkRec;
      title = `وصول و پاس شدن چک دریافتنی ${cheque.chequeNumber} — ${cheque.party}`;
      lines = [
        { accountCode: targetBankCode, accountName: targetBankTitle, description: title, partyName: cheque.party, debit: amt, credit: 0 },
        { accountCode: sourceChkCode, accountName: sourceChkCode === accChkTransit ? 'اسناد در جریان وصول' : 'اسناد دریافتنی (چک صیادی)', description: title, partyName: cheque.party, debit: 0, credit: amt },
      ];
    } else {
      title = `پاس شدن چک پرداختنی ${cheque.chequeNumber} — ${cheque.party}`;
      lines = [
        { accountCode: accChkPay, accountName: 'اسناد پرداختنی (چک‌ها)', description: title, partyName: cheque.party, debit: amt, credit: 0 },
        { accountCode: targetBankCode, accountName: targetBankTitle, description: title, partyName: cheque.party, debit: 0, credit: amt },
      ];
    }
  } else if (nextStatus === 'برگشتی') {
    if (cheque.type === 'دریافتنی') {
      const sourceChkCode = cheque.status === 'در جریان' ? accChkTransit : accChkRec;
      title = `برگشت چک دریافتنی ${cheque.chequeNumber} و انتقال به حساب بدهکاران — ${cheque.party}`;
      lines = [
        { accountCode: accAr, accountName: 'حساب‌های دریافتنی تجاری', description: title, partyName: cheque.party, debit: amt, credit: 0 },
        { accountCode: sourceChkCode, accountName: 'اسناد دریافتنی (چک صیادی)', description: title, partyName: cheque.party, debit: 0, credit: amt },
      ];
    } else {
      title = `برگشت چک پرداختنی ${cheque.chequeNumber} و بازگشت به بستانکاران — ${cheque.party}`;
      lines = [
        { accountCode: accChkPay, accountName: 'اسناد پرداختنی (چک‌ها)', description: title, partyName: cheque.party, debit: amt, credit: 0 },
        { accountCode: accAp, accountName: 'حساب‌های پرداختنی تجاری', description: title, partyName: cheque.party, debit: 0, credit: amt },
      ];
    }
  } else if (nextStatus === 'خرج شده' && cheque.type === 'دریافتنی') {
    const recipient = endorsedParty || 'بستانکار / شخص ثالث';
    headerParty = recipient;
    title = `خرج / واگذاری چک دریافتنی ${cheque.chequeNumber} (از ${cheque.party}) به ${recipient}${linkedInv ? ` بابت فاکتور ${linkedInv}` : ''}${amt < availableAmt ? ' (جزئی)' : ''}`;
    lines = [
      { accountCode: accAp, accountName: 'حساب‌های پرداختنی تجاری', description: title, partyName: recipient, debit: amt, credit: 0 },
      { accountCode: accChkRec, accountName: 'اسناد دریافتنی (چک صیادی)', description: title, partyName: cheque.party, debit: 0, credit: amt },
    ];
  } else if (nextStatus === 'در جریان' && cheque.type === 'دریافتنی' && (cheque.status === 'نزد صندوق' || cheque.status === 'برگشتی')) {
    title = `واگذاری چک دریافتنی ${cheque.chequeNumber} به حساب وصول (${targetBankTitle})`;
    lines = [
      { accountCode: accChkTransit, accountName: `اسناد در جریان وصول — ${targetBankTitle}`, description: title, partyName: cheque.party, debit: amt, credit: 0 },
      { accountCode: cheque.status === 'برگشتی' ? accAr : accChkRec, accountName: cheque.status === 'برگشتی' ? 'حساب‌های دریافتنی تجاری' : 'اسناد دریافتنی نزد صندوق', description: title, partyName: cheque.party, debit: 0, credit: amt },
    ];
  } else if (nextStatus === 'تضمینی' && cheque.type === 'دریافتنی') {
    title = `ثبت چک دریافتنی تضمینی ${cheque.chequeNumber} — ${cheque.party}`;
    lines = [
      { accountCode: accGuarantee, accountName: 'اسناد دریافتنی تضمینی', description: title, partyName: cheque.party, debit: amt, credit: 0 },
      { accountCode: accChkRec, accountName: 'اسناد دریافتنی نزد صندوق', description: title, partyName: cheque.party, debit: 0, credit: amt },
    ];
  } else if (nextStatus === 'تنزیل شده' && cheque.type === 'دریافتنی') {
    const fee = Math.min(amt, Math.max(0, Math.round(params.discountFeeIrr ?? cheque.discountFeeIrr ?? 0)));
    const proceeds = amt - fee;
    title = `تنزیل چک دریافتنی ${cheque.chequeNumber} نزد ${targetBankTitle} — ${cheque.party}`;
    lines = [
      ...(proceeds > 0
        ? [{ accountCode: targetBankCode, accountName: targetBankTitle, description: title, partyName: cheque.party, debit: proceeds, credit: 0 }]
        : []),
      ...(fee > 0
        ? [{ accountCode: accDiscFee, accountName: 'هزینه تنزیل اسناد و چک‌ها', description: `کارمزد تنزیل ${cheque.chequeNumber}`, partyName: cheque.party, debit: fee, credit: 0 }]
        : []),
      { accountCode: cheque.status === 'در جریان' ? accChkTransit : accChkRec, accountName: 'اسناد دریافتنی (چک صیادی)', description: title, partyName: cheque.party, debit: 0, credit: amt },
    ];
  } else {
    return null;
  }

  const { lines: balanced, total } = normalizeBalancedLines(lines);
  return {
    id: `j-chk-${cheque.id}-${Date.now()}`,
    docNumber,
    date: txDate,
    description: title,
    accountCode: balanced[0].accountCode,
    accountName: balanced[0].accountName,
    partyName: headerParty,
    costCenter: 'خزانه‌داری',
    voucherType: 'خزانه‌داری',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: linkedInv || cheque.chequeNumber,
    lineItems: balanced,
  };
}

export function buildDepreciationJournal(params: {
  assets: FixedAsset[];
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  dayConvention?: 'actual' | '30_day';
}): { journal: JournalEntry | null; monthlyByAssetId: Record<string, number> } {
  const {
    assets,
    docNumber,
    date,
    accountMapping,
    lockedPeriodUntilShamsi,
    dayConvention = 'actual',
  } = params;
  const accDepExp = resolveAccountCode('depreciationExpense', accountMapping);
  const accAccumDep = resolveAccountCode('accumulatedDepreciation', accountMapping);
  const dStr = date || getTodayShamsi();
  assertValidShamsiDate(dStr, 'سند استهلاک');
  assertPeriodUnlocked(dStr, lockedPeriodUntilShamsi, 'سند استهلاک');
  const runParts = parseShamsiParts(dStr);
  const runMonthIndex = runParts.year * 12 + runParts.month;

  const monthlyByAssetId: Record<string, number> = {};
  const assetLines: NonNullable<JournalEntry['lineItems']> = [];
  let totalDep = 0;

  for (const a of assets) {
    if (a.status !== 'فعال') continue;
    // Skip assets not yet in service at the depreciation run date
    const serviceDate = a.inServiceDate || a.acquisitionDate;
    if (serviceDate) {
      const svcParts = parseShamsiParts(serviceDate);
      const svcMonthIndex = svcParts.year * 12 + svcParts.month;
      if (svcMonthIndex > runMonthIndex) continue;
    }

    const salvage = Math.max(0, Math.min(a.cost, Math.round(a.salvageValue ?? 0)));
    const depreciableBase = Math.max(0, a.cost - salvage);
    const remaining = Math.max(0, depreciableBase - a.accumulatedDepreciation);
    if (remaining <= 0) continue;

    const lifeMonths = Math.max(1, a.usefulLifeYears * 12);
    const bookValue = Math.max(0, a.cost - a.accumulatedDepreciation);

    let monthlyRaw = 0;
    if (a.method === 'خط مستقیم') {
      monthlyRaw = Math.round(depreciableBase / lifeMonths);
    } else if (a.method === 'نزولی مضاعف') {
      const annualRate = 2 / Math.max(1, a.usefulLifeYears);
      monthlyRaw = Math.round((bookValue * annualRate) / 12);
    } else {
      const annualRate =
        a.decliningRatePct && a.decliningRatePct > 0
          ? a.decliningRatePct / 100
          : Math.min(0.5, 1.5 / Math.max(1, a.usefulLifeYears));
      monthlyRaw = Math.round((bookValue * annualRate) / 12);
    }

    // Prorate first month if in-service date is mid-month in the exact run month
    if (serviceDate) {
      const svcParts = parseShamsiParts(serviceDate);
      if (svcParts.year === runParts.year && svcParts.month === runParts.month && svcParts.day > 1) {
        const monthDays =
          dayConvention === '30_day'
            ? 30
            : getShamsiMonthDays(svcParts.year, svcParts.month);
        const activeDays = Math.max(1, Math.min(monthDays, monthDays - svcParts.day + 1));
        monthlyRaw = Math.round((monthlyRaw * activeDays) / monthDays);
      }
    }

    const inc = Math.min(remaining, Math.max(0, monthlyRaw));
    if (inc > 0) {
      monthlyByAssetId[a.id] = inc;
      totalDep += inc;
      assetLines.push({
        accountCode: accDepExp,
        accountName: 'هزینه استهلاک اموال و ماشین‌آلات',
        description: `استهلاک ${a.code} — ${a.name} (${a.method})`,
        costCenter: a.costCenter || 'ستاد مرکزی',
        debit: inc,
        credit: 0,
      });
    }
  }

  if (totalDep <= 0) {
    return { journal: null, monthlyByAssetId };
  }

  const desc = `شناسایی استهلاک ماهانه دارایی‌های ثابت (${dStr})`;
  assetLines.push({
    accountCode: accAccumDep,
    accountName: 'استهلاک انباشته دارایی‌های ثابت',
    description: desc,
    debit: 0,
    credit: totalDep,
  });

  const { lines, total } = normalizeBalancedLines(assetLines);
  return {
    journal: {
      id: `j-dep-${Date.now()}`,
      docNumber,
      date: dStr,
      description: desc,
      accountCode: accDepExp,
      accountName: 'هزینه استهلاک اموال و ماشین‌آلات',
      costCenter: 'ستاد مرکزی',
      voucherType: 'استهلاک',
      debit: total,
      credit: total,
      status: 'قطعی',
      lineItems: lines,
    },
    monthlyByAssetId,
  };
}

export function buildLoanInstallmentJournal(params: {
  loan: BankLoanRecord;
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  bankAccountCode?: string;
  bankAccountTitle?: string;
  /** Optional exact principal split from the bank amortization schedule (IRR). */
  principalAmountIrr?: number;
  /** Optional exact interest split from the bank amortization schedule (IRR). */
  interestAmountIrr?: number;
}): JournalEntry {
  const {
    loan,
    docNumber,
    date,
    accountMapping,
    lockedPeriodUntilShamsi,
    bankAccountCode,
    bankAccountTitle,
    principalAmountIrr,
    interestAmountIrr,
  } = params;
  const dStr = date || getTodayShamsi();
  assertValidShamsiDate(dStr, 'سند قسط تسهیلات');
  assertPeriodUnlocked(dStr, lockedPeriodUntilShamsi, 'سند قسط تسهیلات');
  const accBank = bankAccountCode?.trim() || resolveAccountCode('bank', accountMapping);
  const accLoan = resolveAccountCode('loansPayable', accountMapping);
  const accInterest = resolveAccountCode('interestExpense', accountMapping);
  const totalInst = Math.max(0, Math.round(loan.monthlyInstallmentIrr));

  let principalPart: number;
  let monthlyInterest: number;
  if (principalAmountIrr !== undefined || interestAmountIrr !== undefined) {
    const p = principalAmountIrr !== undefined ? Math.max(0, Math.round(principalAmountIrr)) : Math.max(0, totalInst - Math.round(interestAmountIrr ?? 0));
    const i = interestAmountIrr !== undefined ? Math.max(0, Math.round(interestAmountIrr)) : Math.max(0, totalInst - p);
    if (totalInst > 0 && Math.abs(p + i - totalInst) > 1) {
      throw new Error('مجموع اصل و سود قسط باید برابر مبلغ کل قسط تسهیلات باشد.');
    }
    principalPart = p;
    monthlyInterest = i;
  } else {
    // Standard reducing-balance periodic interest calculation (no arbitrary percentage cap).
    const r = Math.max(0, Number(loan.interestRatePct || 0)) / 100 / 12;
    const n = Math.max(1, Math.round(loan.totalInstallments || 1));
    const k = Math.max(0, Math.min(n - 1, Math.round(loan.paidInstallments || 0)));
    let remainingPrincipal = Math.max(0, Math.round(loan.principalIrr || 0));
    if (r > 0 && remainingPrincipal > 0) {
      // Amortization balance after k paid installments
      const powN = Math.pow(1 + r, n);
      const powK = Math.pow(1 + r, k);
      const denom = powN - 1;
      remainingPrincipal = denom > 0 ? Math.round((loan.principalIrr * (powN - powK)) / denom) : remainingPrincipal;
    } else if (remainingPrincipal > 0) {
      remainingPrincipal = Math.round((loan.principalIrr * (n - k)) / n);
    }
    const rawInterest = Math.round(remainingPrincipal * r);
    monthlyInterest = Math.min(totalInst, Math.max(0, rawInterest));
    principalPart = Math.max(0, totalInst - monthlyInterest);
  }

  const desc = `پرداخت قسط ${loan.paidInstallments + 1} تسهیلات ${loan.bankName} (${loan.contractNumber})`;
  const rawLines = [
    ...(principalPart > 0
      ? [{ accountCode: accLoan, accountName: 'تسهیلات مالی دریافتی', description: desc, debit: principalPart, credit: 0 }]
      : []),
    ...(monthlyInterest > 0
      ? [{ accountCode: accInterest, accountName: 'هزینه سود و کارمزد تسهیلات', description: desc, debit: monthlyInterest, credit: 0 }]
      : []),
    { accountCode: accBank, accountName: bankAccountTitle?.trim() || 'بانک‌ها و خزانه', description: desc, debit: 0, credit: totalInst },
  ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-loan-${loan.id}-${Date.now()}`,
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
    reference: loan.contractNumber,
    lineItems: lines,
  };
}

export interface PayrollStatutoryTable {
  employeeInsuranceRate: number;
  employerInsuranceRate: number;
  monthlyInsuranceCeilingIrr: number;
  childAllowancePerChildIrr: number;
  overtimeMultiplier: number;
  monthlyWorkHours: number;
  monthlyAbsenceDivisor: number;
  taxBrackets: Array<{ upToIrr: number | null; rate: number }>;
}

export const DEFAULT_PAYROLL_STATUTORY_1404: PayrollStatutoryTable = {
  employeeInsuranceRate: 0.07,
  employerInsuranceRate: 0.23,
  monthlyInsuranceCeilingIrr: 727_641_600,
  childAllowancePerChildIrr: 10_300_000,
  overtimeMultiplier: 1.4,
  monthlyWorkHours: 220,
  monthlyAbsenceDivisor: 30,
  taxBrackets: [
    { upToIrr: 240_000_000, rate: 0 },
    { upToIrr: 300_000_000, rate: 0.1 },
    { upToIrr: 380_000_000, rate: 0.15 },
    { upToIrr: 500_000_000, rate: 0.2 },
    { upToIrr: null, rate: 0.3 },
  ],
};

function computeBracketTax(taxableIrr: number, brackets: PayrollStatutoryTable['taxBrackets']): number {
  let prev = 0;
  let tax = 0;
  for (const b of brackets) {
    if (taxableIrr <= prev) break;
    const cap = b.upToIrr ?? Number.POSITIVE_INFINITY;
    const slice = Math.min(taxableIrr, cap) - prev;
    if (slice > 0) tax += slice * b.rate;
    prev = cap;
  }
  return Math.round(tax);
}

export function buildPayrollRunJournal(params: {
  employees: EmployeeRecord[];
  docNumber: string;
  date?: string;
  statutoryTable?: PayrollStatutoryTable;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry | null {
  const {
    employees,
    docNumber,
    date,
    statutoryTable = DEFAULT_PAYROLL_STATUTORY_1404,
    accountMapping,
    lockedPeriodUntilShamsi,
  } = params;
  const activeEmps = employees.filter((e) => e.active);
  if (activeEmps.length === 0) return null;

  const dStr = date || getTodayShamsi();
  assertValidShamsiDate(dStr, 'سند حقوق و دستمزد');
  assertPeriodUnlocked(dStr, lockedPeriodUntilShamsi, 'سند حقوق و دستمزد');

  const accPayrollExp = resolveAccountCode('payrollExpense', accountMapping);
  const accPayrollPay = resolveAccountCode('payrollPayable', accountMapping);
  const accInsurance = resolveAccountCode('socialInsurancePayable', accountMapping);
  const accTax = resolveAccountCode('salaryTaxPayable', accountMapping);
  const accEmpLoans = resolveAccountCode('employeeLoans', accountMapping);

  let totalEmployerExpense = 0;
  let totalTamin30 = 0;
  let totalIncomeTax = 0;
  let totalLoanAdvances = 0;
  const employeePayableLines: NonNullable<JournalEntry['lineItems']> = [];

  for (const emp of activeEmps) {
    const hourlyRate = emp.baseMonthlySalaryIrr / Math.max(1, statutoryTable.monthlyWorkHours);
    const overtimePay = Math.round((emp.overtimeHours ?? 0) * hourlyRate * statutoryTable.overtimeMultiplier);
    const absenceDeduction = Math.round(
      (emp.absenceDays ?? 0) * (emp.baseMonthlySalaryIrr / Math.max(1, statutoryTable.monthlyAbsenceDivisor))
    );
    const childBonus = emp.childrenCount * statutoryTable.childAllowancePerChildIrr;
    const otherBenefits = Math.round(emp.otherBenefitsIrr ?? 0);

    const gross = Math.max(
      0,
      emp.baseMonthlySalaryIrr +
        emp.housingAllowanceIrr +
        emp.groceryBonusIrr +
        childBonus +
        overtimePay +
        otherBenefits -
        absenceDeduction
    );
    // Child allowance is non-insurable under Iranian Social Security law
    const insurableEarnings = Math.max(0, gross - childBonus);
    const insurableBase = Math.min(insurableEarnings, statutoryTable.monthlyInsuranceCeilingIrr);
    const empTamin7 = Math.round(insurableBase * statutoryTable.employeeInsuranceRate);
    const empEmployer23 = Math.round(insurableBase * statutoryTable.employerInsuranceRate);
    const taxable = Math.max(0, gross - empTamin7);
    const tax =
      emp.taxExemptionOverrideIrr !== undefined
        ? computeBracketTax(
            Math.max(0, taxable - emp.taxExemptionOverrideIrr),
            statutoryTable.taxBrackets
          )
        : computeBracketTax(taxable, statutoryTable.taxBrackets);
    const loanAdvance = Math.round(
      (emp.loanInstallmentDeductionIrr ?? 0) + (emp.advanceDeductionIrr ?? 0)
    );
    const net = Math.max(0, gross - empTamin7 - tax - loanAdvance);

    totalEmployerExpense += gross + empEmployer23;
    totalTamin30 += empTamin7 + empEmployer23;
    totalIncomeTax += tax;
    totalLoanAdvances += loanAdvance;

    if (net > 0) {
      employeePayableLines.push({
        accountCode: accPayrollPay,
        accountName: 'حقوق و دستمزد پرداختنی پرسنل',
        description: `خالص پرداختی ${emp.fullName} (${emp.personnelCode})`,
        partyName: emp.fullName,
        debit: 0,
        credit: net,
      });
    }
  }

  const desc = `سند لیست حقوق و دستمزد ماهانه (${activeEmps.length} نفر پرسنل فعال)`;
  const rawLines: NonNullable<JournalEntry['lineItems']> = [
    {
      accountCode: accPayrollExp,
      accountName: 'هزینه حقوق، مزایا و بیمه ۲۳٪ کارفرما',
      description: desc,
      debit: totalEmployerExpense,
      credit: 0,
    },
    ...employeePayableLines,
    {
      accountCode: accInsurance,
      accountName: 'سازمان تامین اجتماعی پرداختنی (۳۰٪)',
      description: 'حق بیمه ۷٪ سهم کارگر + ۲۳٪ سهم کارفرما',
      debit: 0,
      credit: totalTamin30,
    },
    ...(totalIncomeTax > 0
      ? [
          {
            accountCode: accTax,
            accountName: 'مالیات حقوق پرداختنی (TTMS)',
            description: 'مالیات تکلیفی حقوق پرسنل',
            debit: 0,
            credit: totalIncomeTax,
          },
        ]
      : []),
    ...(totalLoanAdvances > 0
      ? [
          {
            accountCode: accEmpLoans,
            accountName: 'مساعده و وام کارکنان',
            description: 'کسر اقساط وام و مساعده پرسنل',
            debit: 0,
            credit: totalLoanAdvances,
          },
        ]
      : []),
  ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-pay-${Date.now()}`,
    docNumber,
    date: date || getTodayShamsi(),
    description: desc,
    accountCode: accPayrollExp,
    accountName: 'هزینه حقوق، مزایا و بیمه ۲۳٪ کارفرما',
    costCenter: 'ستاد مرکزی',
    voucherType: 'حقوق',
    debit: total,
    credit: total,
    status: 'قطعی',
    lineItems: lines,
  };
}

/* ============================================================================
 * 4. LIVE TRIAL BALANCE & REAL FISCAL YEAR CLOSING ENGINE
 * ============================================================================ */

const SEED_JOURNAL_ID_SET = new Set(INITIAL_JOURNAL_ENTRIES.map((j) => j.id));

function inferAccountGroup(code: string): TrialBalanceRow['group'] {
  const c = normalizeDigitsToAscii(code).trim();
  if (c.startsWith('1') || c.startsWith('2')) return 'دارایی';
  if (c.startsWith('3') || c.startsWith('4')) return 'بدهی';
  if (c.startsWith('5')) return 'سرمایه';
  if (c.startsWith('6')) return 'درآمد';
  return 'هزینه';
}

export function computeLiveTrialBalance(
  journals: JournalEntry[],
  options?: {
    includeDrafts?: boolean;
    dateFrom?: string;
    dateTo?: string;
    /** Opt-in legacy seed baseline (disabled by default — reports are strictly GL-driven). */
    useSeedOpeningBaseline?: boolean;
    /** Exclude closing vouchers (e.g. for closed-year pre-closing Profit & Loss performance reports). */
    excludeClosingEntries?: boolean;
  }
): TrialBalanceRow[] {
  const includeDrafts = options?.includeDrafts ?? false;
  const dateFrom = options?.dateFrom ? normalizeShamsiDatePadded(options.dateFrom) : '';
  const dateTo = options?.dateTo ? normalizeShamsiDatePadded(options.dateTo) : '';
  const useSeedBaseline = options?.useSeedOpeningBaseline ?? false;
  const excludeClosingEntries = options?.excludeClosingEntries ?? false;

  const map = new Map<string, TrialBalanceRow>();

  if (useSeedBaseline) {
    for (const row of INITIAL_TRIAL_BALANCE) {
      map.set(row.code, {
        ...row,
        turnoverDebit: 0,
        turnoverCredit: 0,
      });
    }
  }

  const getOrCreate = (codeRaw: string, titleRaw: string): TrialBalanceRow => {
    const code = normalizeDigitsToAscii(codeRaw || '10101').trim();
    let existing = map.get(code);
    if (!existing) {
      existing = {
        code,
        title: titleRaw || `حساب ${code}`,
        group: inferAccountGroup(code),
        openingDebit: 0,
        openingCredit: 0,
        turnoverDebit: 0,
        turnoverCredit: 0,
        closingDebit: 0,
        closingCredit: 0,
      };
      map.set(code, existing);
    }
    return existing;
  };

  const applyPosting = (
    bucket: 'opening' | 'turnover',
    codeRaw: string,
    titleRaw: string,
    dr: number,
    cr: number
  ) => {
    const row = getOrCreate(codeRaw, titleRaw);
    if (bucket === 'opening') {
      row.openingDebit += Math.round(dr);
      row.openingCredit += Math.round(cr);
    } else {
      row.turnoverDebit += Math.round(dr);
      row.turnoverCredit += Math.round(cr);
    }
  };

  // Canonical post-closing rule (prevents double-counting permanent accounts & 50102):
  // 1) Exclude any journal dated after `dateTo` (including future `isOpeningEntry` vouchers).
  // 2) If there is an `isOpeningEntry` dated <= `dateFrom` (or <= `dateTo` when `dateFrom` is empty),
  //    treat the latest such opening date as the canonical `anchorOpeningDate`.
  //    - All journals dated strictly BEFORE `anchorOpeningDate` (including prior closing vouchers)
  //      are already carried inside that opening entry and MUST be skipped.
  //    - Opening entries at `anchorOpeningDate` go strictly into the 'opening' bucket.
  // 3) For range queries that span ACROSS a closing boundary (where `isClosingEntry` and/or a newer
  //    `isOpeningEntry` falls strictly between `dateFrom` and `dateTo`), skip BOTH the intermediate
  //    closing and opening vouchers so neither temporary nor permanent accounts are double-counted.
  const eligible = journals.filter((j) => {
    if (useSeedBaseline && SEED_JOURNAL_ID_SET.has(j.id)) return false;
    if (!includeDrafts && j.status === 'پیش‌نویس') return false;
    const jDate = normalizeShamsiDatePadded(j.date || '');
    if (dateTo && jDate && jDate > dateTo) return false;
    return true;
  });

  let anchorOpeningDate = '';
  for (const j of eligible) {
    if (!j.isOpeningEntry) continue;
    const jDate = normalizeShamsiDatePadded(j.date || '');
    if (!jDate) continue;
    if (dateFrom && jDate > dateFrom) continue;
    if (!anchorOpeningDate || jDate > anchorOpeningDate) {
      anchorOpeningDate = jDate;
    }
  }

  for (const j of eligible) {
    const jDate = normalizeShamsiDatePadded(j.date || '');

    // Skip anything superseded by the canonical opening voucher
    if (anchorOpeningDate && jDate && jDate < anchorOpeningDate) {
      continue;
    }

    // Skip intermediate closing/opening vouchers inside a date range spanning across a year boundary
    if (j.isOpeningEntry) {
      if (anchorOpeningDate && jDate === anchorOpeningDate) {
        // Canonical opening voucher goes into opening bucket
        const bucket = 'opening' as const;
        if (j.lineItems && j.lineItems.length > 0) {
          for (const line of j.lineItems) {
            applyPosting(bucket, line.accountCode, line.accountName, line.debit, line.credit);
          }
        } else {
          applyPosting(bucket, j.accountCode, j.accountName, j.debit, j.credit);
        }
      }
      // Any other opening entry inside (dateFrom, dateTo] is skipped to avoid double-counting
      continue;
    }

    if (j.isClosingEntry) {
      if (excludeClosingEntries) {
        continue;
      }
      // Closing vouchers are only meaningful when viewing a period that explicitly stops on/after closing
      // with NO paired next-year opening voucher; if an opening voucher exists or we're spanning across
      // years, skip closing entries so permanent/temp balances remain mathematically exact.
      const hasLaterOpeningInEligible = eligible.some(
        (other) =>
          other.isOpeningEntry &&
          normalizeShamsiDatePadded(other.date || '') >= jDate
      );
      if (hasLaterOpeningInEligible || (dateFrom && jDate < dateFrom) || (dateTo && jDate < dateTo)) {
        continue;
      }
    }

    let bucket: 'opening' | 'turnover' = 'turnover';
    if (dateFrom && jDate && jDate < dateFrom) {
      bucket = 'opening';
    }

    if (j.lineItems && j.lineItems.length > 0) {
      for (const line of j.lineItems) {
        applyPosting(bucket, line.accountCode, line.accountName, line.debit, line.credit);
      }
    } else {
      applyPosting(bucket, j.accountCode, j.accountName, j.debit, j.credit);
    }
  }

  const rows = Array.from(map.values()).map((r) => {
    const netOpening = r.openingDebit - r.openingCredit;
    const netClosing =
      r.openingDebit + r.turnoverDebit - (r.openingCredit + r.turnoverCredit);
    return {
      ...r,
      openingDebit: netOpening > 0 ? netOpening : 0,
      openingCredit: netOpening < 0 ? Math.abs(netOpening) : 0,
      closingDebit: netClosing > 0 ? netClosing : 0,
      closingCredit: netClosing < 0 ? Math.abs(netClosing) : 0,
    };
  });

  return rows.sort((a, b) => a.code.localeCompare(b.code, 'en'));
}

export interface FiscalClosingPreview {
  closingTempVoucher: JournalEntry;
  openingNextYearVoucher: JournalEntry;
  summary: {
    totalRevenueIrr: number;
    totalExpenseIrr: number;
    netIncomeIrr: number;
    tempAccountsClosed: number;
    permanentAccountsCarried: number;
  };
}

export function computeFiscalYearClosing(params: {
  journals: JournalEntry[];
  company: CompanySettings;
  nextFiscalYear: string;
  closingDocNumber: string;
  openingDocNumber: string;
  allowDraftsPending?: boolean;
  lockedPeriodUntilShamsi?: string;
}): FiscalClosingPreview {
  const {
    journals,
    company,
    nextFiscalYear,
    closingDocNumber,
    openingDocNumber,
    allowDraftsPending = false,
    lockedPeriodUntilShamsi,
  } = params;

  const fiscalYearAscii = normalizeDigitsToAscii(company.fiscalYear || '').trim();
  const nextYearAscii = normalizeDigitsToAscii(nextFiscalYear || '').trim();
  const retainedCode = resolveAccountCode('retainedEarnings', company.autoAccountMapping);

  // Re-run protection
  if (
    (company.closedFiscalYears ?? []).some(
      (y) => normalizeDigitsToAscii(y).trim() === fiscalYearAscii
    ) ||
    journals.some(
      (j) =>
        j.isClosingEntry &&
        normalizeDigitsToAscii(j.reference || '').includes(`CLOSE-${fiscalYearAscii}`)
    ) ||
    journals.some(
      (j) => normalizeDigitsToAscii(j.reference || '') === `CLOSE-${fiscalYearAscii}`
    )
  ) {
    throw new Error(
      `سال مالی ${company.fiscalYear} قبلاً بسته شده است و امکان اجرای مجدد بستن سال مالی وجود ندارد.`
    );
  }

  const closingDateRaw =
    company.fiscalYearEndDate?.trim() || getFiscalYearEndDate(company.fiscalYear);
  const closingDate = assertValidShamsiDate(closingDateRaw, 'پایان سال مالی');
  const openingDate = assertValidShamsiDate(
    getNextFiscalYearStartDate(nextFiscalYear),
    'افتتاحیه سال مالی جدید'
  );
  assertPeriodUnlocked(
    closingDate,
    lockedPeriodUntilShamsi ?? company.lockedPeriodUntilShamsi,
    'سند اختتامیه سال مالی'
  );

  // Restrict pending draft check & trial balance strictly to <= closingDate (never include later years)
  const journalsInOrBeforeYear = journals.filter((j) => {
    const jDate = normalizeShamsiDatePadded(j.date || '');
    return !jDate || jDate <= closingDate;
  });

  if (!allowDraftsPending) {
    const pendingDrafts = journalsInOrBeforeYear.filter((j) => j.status === 'پیش‌نویس');
    if (pendingDrafts.length > 0) {
      throw new Error(
        `پیش از بستن سال مالی، باید تمام ${toPersianDigits(pendingDrafts.length)} سند پیش‌نویس قطعی یا ابطال شوند.`
      );
    }
  }

  const trial = computeLiveTrialBalance(journalsInOrBeforeYear, {
    includeDrafts: false,
    dateTo: closingDate,
  });

  const closingLines: NonNullable<JournalEntry['lineItems']> = [];
  let totalRevenueIrr = 0;
  let totalExpenseIrr = 0;
  let tempAccountsClosed = 0;

  for (const row of trial) {
    const isTemp =
      row.group === 'درآمد' ||
      row.group === 'هزینه' ||
      row.code.startsWith('6') ||
      row.code.startsWith('7');
    if (!isTemp) continue;

    if (row.closingCredit > 0) {
      closingLines.push({
        accountCode: row.code,
        accountName: row.title,
        description: `بستن حساب موقت سال ${company.fiscalYear}`,
        debit: row.closingCredit,
        credit: 0,
      });
      totalRevenueIrr += row.closingCredit;
      tempAccountsClosed += 1;
    } else if (row.closingDebit > 0) {
      closingLines.push({
        accountCode: row.code,
        accountName: row.title,
        description: `بستن حساب موقت سال ${company.fiscalYear}`,
        debit: 0,
        credit: row.closingDebit,
      });
      totalExpenseIrr += row.closingDebit;
      tempAccountsClosed += 1;
    }
  }

  const netIncomeIrr = totalRevenueIrr - totalExpenseIrr;
  if (netIncomeIrr > 0) {
    closingLines.push({
      accountCode: retainedCode,
      accountName: 'سود و زیان انباشته دوره جاری',
      description: `انتقال سود خالص سال ${company.fiscalYear} به سود انباشته`,
      debit: 0,
      credit: netIncomeIrr,
    });
  } else if (netIncomeIrr < 0) {
    closingLines.push({
      accountCode: retainedCode,
      accountName: 'سود و زیان انباشته دوره جاری',
      description: `انتقال زیان خالص سال ${company.fiscalYear} به سود انباشته`,
      debit: Math.abs(netIncomeIrr),
      credit: 0,
    });
  }

  const { lines: balancedCloseLines, total: closeTotal } = normalizeBalancedLines(closingLines);
  const closingTempVoucher: JournalEntry = {
    id: `j-close-${Date.now()}`,
    docNumber: closingDocNumber,
    date: closingDate,
    description: `سند بستن حساب‌های موقت سال مالی ${company.fiscalYear} و انتقال سود/زیان به ${retainedCode}`,
    accountCode: balancedCloseLines[0]?.accountCode ?? retainedCode,
    accountName: balancedCloseLines[0]?.accountName ?? 'سود و زیان انباشته دوره جاری',
    costCenter: 'ستاد مرکزی',
    voucherType: 'عمومی',
    debit: closeTotal,
    credit: closeTotal,
    status: 'قطعی',
    isClosingEntry: true,
    reference: `CLOSE-${fiscalYearAscii}`,
    lineItems: balancedCloseLines,
  };

  if (balancedCloseLines.length > 0) {
    assertBalancedJournal(closingTempVoucher);
  }

  // Opening voucher for next fiscal year carries forward all permanent accounts (1*-5*) + closed netIncome into retainedEarnings (50102)
  const openingLines: NonNullable<JournalEntry['lineItems']> = [];
  for (const row of trial) {
    const isPerm = row.group === 'دارایی' || row.group === 'بدهی' || row.group === 'سرمایه';
    if (!isPerm) continue;
    if (row.closingDebit > 0) {
      openingLines.push({
        accountCode: row.code,
        accountName: row.title,
        description: `نقل مانده بدهکار به سال ${nextFiscalYear}`,
        debit: row.closingDebit,
        credit: 0,
      });
    } else if (row.closingCredit > 0) {
      openingLines.push({
        accountCode: row.code,
        accountName: row.title,
        description: `نقل مانده بستانکار به سال ${nextFiscalYear}`,
        debit: 0,
        credit: row.closingCredit,
      });
    }
  }

  if (netIncomeIrr !== 0) {
    const existingRetained = openingLines.find((l) => l.accountCode === retainedCode);
    if (existingRetained) {
      const signed = existingRetained.credit - existingRetained.debit + netIncomeIrr;
      existingRetained.debit = signed < 0 ? Math.abs(signed) : 0;
      existingRetained.credit = signed > 0 ? signed : 0;
    } else {
      openingLines.push({
        accountCode: retainedCode,
        accountName: 'سود و زیان انباشته دوره جاری',
        description: `سود/زیان انتقالی از سال ${company.fiscalYear}`,
        debit: netIncomeIrr < 0 ? Math.abs(netIncomeIrr) : 0,
        credit: netIncomeIrr > 0 ? netIncomeIrr : 0,
      });
    }
  }

  const { lines: balancedOpenLines, total: openTotal } = normalizeBalancedLines(openingLines);
  const openingNextYearVoucher: JournalEntry = {
    id: `j-open-${Date.now() + 1}`,
    docNumber: openingDocNumber,
    date: openingDate,
    description: `سند افتتاحیه سال مالی ${nextFiscalYear} (نقل تراز حساب‌های دائمی و سود انباشته)`,
    accountCode: balancedOpenLines[0]?.accountCode ?? '10101',
    accountName: balancedOpenLines[0]?.accountName ?? 'صندوق مرکزی',
    costCenter: 'ستاد مرکزی',
    voucherType: 'عمومی',
    debit: openTotal,
    credit: openTotal,
    status: 'قطعی',
    isOpeningEntry: true,
    reference: `OPEN-${nextYearAscii}`,
    lineItems: balancedOpenLines,
  };

  if (balancedOpenLines.length > 0) {
    assertBalancedJournal(openingNextYearVoucher);
  }

  return {
    closingTempVoucher,
    openingNextYearVoucher,
    summary: {
      totalRevenueIrr,
      totalExpenseIrr,
      netIncomeIrr,
      tempAccountsClosed,
      permanentAccountsCarried: balancedOpenLines.length,
    },
  };
}

/* ============================================================================
 * 5. MANUAL WAREHOUSE / STOCKTAKE FIFO ENGINE & VARIANCE AUTO-JOURNALS
 * ============================================================================ */

export interface ManualMovementFifoResult {
  updatedItem: InventoryItem;
  nextFifoLayers: FifoCostLayer[];
  movement: WarehouseMovement;
  totalValueDeltaIrr: number;
}

export function applyManualInventoryMovementAndFifo(params: {
  item: InventoryItem;
  type: 'ورود' | 'خروج' | 'انتقال';
  qty: number;
  cartons?: number;
  bobbins?: number;
  targetWarehouse?: string;
  unitCost: number;
  referenceDoc: string;
  date?: string;
  fifoLayers: FifoCostLayer[];
  costingMethod?: 'fifo' | 'weighted_avg';
  lockedPeriodUntilShamsi?: string;
  sourceWarehouse?: string;
}): ManualMovementFifoResult {
  const {
    item,
    type,
    qty,
    cartons,
    bobbins,
    targetWarehouse,
    unitCost,
    referenceDoc,
    date,
    fifoLayers,
    costingMethod = 'fifo',
    lockedPeriodUntilShamsi,
    sourceWarehouse,
  } = params;
  const moveDate = date || getTodayShamsi();
  assertValidShamsiDate(moveDate, 'حواله انبار');
  assertPeriodUnlocked(moveDate, lockedPeriodUntilShamsi, 'حواله انبار');
  const srcWh = (sourceWarehouse || item.warehouse || 'انبار مرکزی').trim();
  const cleanTargetWh = targetWarehouse?.trim();
  const cleanQty = Math.max(0, Number(qty) || 0);
  const cleanCost = Math.max(0, Math.round(Number(unitCost) || item.fifoUnitCost || 0));
  const nextLayers = fifoLayers.map((l) => ({ ...l }));
  let totalValueDeltaIrr = Math.round(cleanQty * cleanCost);
  let effectiveUnitCost = cleanCost;

  const isSameWh = (layerWh: string | undefined) =>
    normalizeFuzzyText(layerWh || item.warehouse || '') === normalizeFuzzyText(srcWh);

  const srcSkuLayers = nextLayers
    .filter((l) => l.sku === item.sku && l.remainingQty > 0 && isSameWh(l.warehouse))
    .sort((a, b) =>
      normalizeDigitsToAscii(a.date).localeCompare(normalizeDigitsToAscii(b.date), 'en')
    );

  if (type === 'ورود') {
    if (costingMethod === 'weighted_avg') {
      const existingQty = srcSkuLayers.reduce((s, l) => s + l.remainingQty, 0);
      const existingVal = srcSkuLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0);
      const newTotalQty = existingQty + cleanQty;
      const newAvg =
        newTotalQty > 0
          ? Math.round(((existingVal + cleanQty * cleanCost) / newTotalQty) * 1_000_000) / 1_000_000
          : cleanCost;
      nextLayers.push({
        id: `fifo-wh-${item.sku}-${Date.now()}`,
        sku: item.sku,
        productName: item.name,
        warehouse: srcWh,
        date: moveDate,
        lotNumber: item.lotNumber || `LOT-${String(Date.now()).slice(-4)}`,
        initialQty: cleanQty,
        remainingQty: cleanQty,
        unitCost: newAvg,
        sourceDoc: referenceDoc,
      });
      for (const layer of srcSkuLayers) {
        layer.unitCost = newAvg;
      }
      effectiveUnitCost = cleanCost;
    } else {
      nextLayers.push({
        id: `fifo-wh-${item.sku}-${Date.now()}`,
        sku: item.sku,
        productName: item.name,
        warehouse: srcWh,
        date: moveDate,
        lotNumber: item.lotNumber || `LOT-${String(Date.now()).slice(-4)}`,
        initialQty: cleanQty,
        remainingQty: cleanQty,
        unitCost: cleanCost,
        sourceDoc: referenceDoc,
      });
    }
  } else if (type === 'خروج') {
    let remToDeduct = cleanQty;
    let cogsIrr = 0;
    if (costingMethod === 'weighted_avg') {
      const existingQty = srcSkuLayers.reduce((s, l) => s + l.remainingQty, 0);
      const existingVal = srcSkuLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0);
      const avgUnitCost =
        existingQty > 0 ? existingVal / existingQty : item.fifoUnitCost || cleanCost;
      if (existingQty > 0 && cleanQty >= existingQty) {
        cogsIrr = Math.round(existingVal);
      } else if (existingQty > 0) {
        cogsIrr = Math.round(existingVal * (cleanQty / existingQty));
      } else {
        cogsIrr = Math.round(cleanQty * avgUnitCost);
      }
      for (const layer of srcSkuLayers) {
        if (remToDeduct <= 0) break;
        const take = Math.min(layer.remainingQty, remToDeduct);
        layer.remainingQty -= take;
        remToDeduct -= take;
      }
      if (remToDeduct > 0) {
        cogsIrr += Math.round(remToDeduct * avgUnitCost);
      }
      const remQtyAfter = srcSkuLayers.reduce((s, l) => s + l.remainingQty, 0);
      if (remQtyAfter > 0) {
        const remValAfter = Math.max(0, existingVal - cogsIrr);
        const exactDecimalAvg = Math.round((remValAfter / remQtyAfter) * 1_000_000) / 1_000_000;
        for (const layer of srcSkuLayers) {
          if (layer.remainingQty > 0) layer.unitCost = exactDecimalAvg;
        }
      }
    } else {
      for (const layer of srcSkuLayers) {
        if (remToDeduct <= 0) break;
        const take = Math.min(layer.remainingQty, remToDeduct);
        layer.remainingQty -= take;
        remToDeduct -= take;
        cogsIrr += take * layer.unitCost;
      }
      if (remToDeduct > 0) {
        cogsIrr += remToDeduct * (item.fifoUnitCost || cleanCost);
      }
    }
    totalValueDeltaIrr = Math.round(cogsIrr);
    effectiveUnitCost = Math.round(totalValueDeltaIrr / Math.max(1, cleanQty));
  } else if (type === 'انتقال' && cleanTargetWh && normalizeFuzzyText(cleanTargetWh) !== normalizeFuzzyText(srcWh)) {
    let remToMove = cleanQty;
    for (const layer of srcSkuLayers) {
      if (remToMove <= 0) break;
      const take = Math.min(layer.remainingQty, remToMove);
      if (take >= layer.remainingQty) {
        layer.warehouse = cleanTargetWh;
      } else {
        layer.remainingQty -= take;
        nextLayers.push({
          ...layer,
          id: `${layer.id}-tr-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          warehouse: cleanTargetWh,
          initialQty: take,
          remainingQty: take,
          sourceDoc: referenceDoc,
        });
      }
      remToMove -= take;
    }
    totalValueDeltaIrr = 0;
  }

  const nextWhBalances: Record<string, number> = { ...(item.warehouseBalances ?? {}) };
  if (Object.keys(nextWhBalances).length === 0) {
    nextWhBalances[item.warehouse || srcWh] = item.qtyOnHand;
  }
  if (type === 'ورود') {
    nextWhBalances[srcWh] = (nextWhBalances[srcWh] ?? 0) + cleanQty;
  } else if (type === 'خروج') {
    nextWhBalances[srcWh] = Math.max(0, (nextWhBalances[srcWh] ?? 0) - cleanQty);
  } else if (type === 'انتقال' && cleanTargetWh && normalizeFuzzyText(cleanTargetWh) !== normalizeFuzzyText(srcWh)) {
    const moved = Math.min(Math.max(0, nextWhBalances[srcWh] ?? item.qtyOnHand), cleanQty);
    nextWhBalances[srcWh] = Math.max(0, (nextWhBalances[srcWh] ?? item.qtyOnHand) - moved);
    nextWhBalances[cleanTargetWh] = (nextWhBalances[cleanTargetWh] ?? 0) + moved;
  }

  const nextQty =
    type === 'ورود'
      ? item.qtyOnHand + cleanQty
      : type === 'خروج'
      ? Math.max(0, item.qtyOnHand - cleanQty)
      : item.qtyOnHand;

  const remainingSkuLayers = nextLayers.filter(
    (l) => l.sku === item.sku && l.remainingQty > 0
  );
  const nextTotalValue =
    nextQty === 0
      ? 0
      : remainingSkuLayers.length > 0
      ? Math.round(
          remainingSkuLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0)
        )
      : Math.round(nextQty * (type === 'ورود' ? cleanCost : item.fifoUnitCost));
  const nextFifoUnitCost =
    remainingSkuLayers.length > 0
      ? costingMethod === 'weighted_avg'
        ? Math.round(
            (remainingSkuLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0) /
              Math.max(1, remainingSkuLayers.reduce((s, l) => s + l.remainingQty, 0))) *
              1_000_000
          ) / 1_000_000
        : remainingSkuLayers[0].unitCost
      : type === 'ورود'
      ? cleanCost
      : item.fifoUnitCost;

  const cartonDelta = cartons ?? 0;
  const bobbinDelta = bobbins ?? 0;
  const moveAllToTarget =
    type === 'انتقال' &&
    Boolean(cleanTargetWh) &&
    (nextWhBalances[item.warehouse] ?? 0) === 0;

  const updatedItem: InventoryItem = {
    ...item,
    qtyOnHand: nextQty,
    warehouse: moveAllToTarget && cleanTargetWh ? cleanTargetWh : item.warehouse,
    warehouseBalances: nextWhBalances,
    cartonCount:
      cartons !== undefined
        ? type === 'ورود'
          ? item.cartonCount + cartonDelta
          : type === 'خروج'
          ? Math.max(0, item.cartonCount - cartonDelta)
          : item.cartonCount
        : item.cartonCount,
    bobbinCount:
      bobbins !== undefined
        ? type === 'ورود'
          ? (item.bobbinCount ?? 0) + bobbinDelta
          : type === 'خروج'
          ? Math.max(0, (item.bobbinCount ?? 0) - bobbinDelta)
          : item.bobbinCount
        : item.bobbinCount,
    fifoUnitCost: nextFifoUnitCost,
    totalValue: nextTotalValue,
    lastBatchDate: moveDate,
  };

  const movement: WarehouseMovement = {
    id: `m-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    date: moveDate,
    type,
    sku: item.sku,
    itemName: item.name,
    qty: cleanQty,
    unitCost: effectiveUnitCost,
    referenceDoc,
    warehouse:
      type === 'انتقال' && cleanTargetWh
        ? `${srcWh} ← ${cleanTargetWh}`
        : srcWh,
  };

  return {
    updatedItem,
    nextFifoLayers: nextLayers,
    movement,
    totalValueDeltaIrr,
  };
}

export function buildInventoryVarianceJournal(params: {
  item: InventoryItem;
  direction: 'surplus' | 'shortage';
  qty: number;
  totalValueIrr: number;
  docNumber: string;
  referenceDoc: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry | null {
  const { item, direction, qty, totalValueIrr, docNumber, referenceDoc, date, accountMapping, lockedPeriodUntilShamsi } = params;
  const amt = Math.round(totalValueIrr);
  if (amt <= 0 || qty <= 0) return null;

  const dStr = date || getTodayShamsi();
  assertValidShamsiDate(dStr, 'سند انبارگردانی');
  assertPeriodUnlocked(dStr, lockedPeriodUntilShamsi, 'سند انبارگردانی');
  const accInv = resolveAccountCode('inventory', accountMapping);
  const accWaste = resolveAccountCode('wasteExpense', accountMapping);
  const accOtherIncome = resolveAccountCode('otherOperatingIncome', accountMapping);
  const isSurplus = direction === 'surplus';
  const desc = isSurplus
    ? `تعدیل اضافی انبارگردانی فیزیکی — ${item.name} (${toPersianDigits(qty)} ${item.unit})`
    : `ثبت کسری و ضایعات انبارگردانی فیزیکی — ${item.name} (${toPersianDigits(qty)} ${item.unit})`;

  const rawLines = isSurplus
    ? [
        {
          accountCode: accInv,
          accountName: 'موجودی کالا (FIFO)',
          description: desc,
          debit: amt,
          credit: 0,
        },
        {
          accountCode: accOtherIncome,
          accountName: 'سایر درآمدهای عملیاتی — اضافات انبار',
          description: desc,
          debit: 0,
          credit: amt,
        },
      ]
    : [
        {
          accountCode: accWaste,
          accountName: 'هزینه ضایعات و کسری انبار',
          description: desc,
          debit: amt,
          credit: 0,
        },
        {
          accountCode: accInv,
          accountName: 'موجودی کالا (FIFO)',
          description: desc,
          debit: 0,
          credit: amt,
        },
      ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-stk-${item.id}-${Date.now()}`,
    docNumber,
    date: dStr,
    description: desc,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    costCenter: item.warehouse,
    voucherType: 'عمومی',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: referenceDoc,
    lineItems: lines,
  };
}

export function buildReversalJournalEntry(params: {
  original: JournalEntry;
  docNumber: string;
  date?: string;
  reason?: string;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry {
  const { original, docNumber, date, reason, lockedPeriodUntilShamsi } = params;
  if (original.status === 'پیش‌نویس') {
    throw new Error('برای سند پیش‌نویس نیازی به سند معکوس نیست؛ آن را مستقیماً ویرایش یا حذف کنید.');
  }
  if (original.reversalOfDocNumber || original.reference?.startsWith('REV-')) {
    throw new Error(`سند ${original.docNumber} خود یک سند معکوس است و قابل برگشت مجدد نیست.`);
  }
  const revDate = date || getTodayShamsi();
  assertValidShamsiDate(revDate, 'سند معکوس');
  assertPeriodUnlocked(revDate, lockedPeriodUntilShamsi, 'سند معکوس');
  const sourceLines =
    original.lineItems && original.lineItems.length > 0
      ? original.lineItems
      : [
          {
            accountCode: original.accountCode,
            accountName: original.accountName,
            description: original.description,
            partyName: original.partyName,
            debit: original.debit,
            credit: original.credit,
          },
        ];

  const reversedRaw = sourceLines.map((l) => ({
    accountCode: l.accountCode,
    accountName: l.accountName,
    description: `برگشت عطف ${original.docNumber}: ${l.description}`,
    partyName: l.partyName,
    debit: l.credit,
    credit: l.debit,
  }));

  const { lines, total } = normalizeBalancedLines(reversedRaw);
  const firstAcc = lines[0] ?? {
    accountCode: original.accountCode,
    accountName: original.accountName,
  };

  return {
    id: `j-rev-${original.id}-${Date.now()}`,
    docNumber,
    date: revDate,
    description: `سند معکوس / برگشتی عطف به ${original.docNumber}${reason ? ` — ${reason}` : ` — ${original.description}`}`,
    accountCode: firstAcc.accountCode,
    accountName: firstAcc.accountName,
    partyName: original.partyName,
    costCenter: original.costCenter ?? 'ستاد مرکزی',
    voucherType: original.voucherType ?? 'عمومی',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: `REV-${original.docNumber}`,
    reversalOfDocNumber: original.docNumber,
    lineItems: lines,
  };
}

/* ============================================================================
 * 6. LIVE OVERVIEW KPI, SPARKLINE, LEDGER HEALTH & JALALI DUE-DATE HEATMAP
 * ============================================================================ */

export interface LiveCashflowModeMetric {
  id: 'inflow' | 'outflow' | 'net';
  label: string;
  valueIrr: number;
  delta: string;
  tone: string;
  path: string;
  area: string;
  cx: number;
  cy: number;
}

export interface LiveLiquidityDayPoint {
  day: string;
  short: string;
  amountIrr: number;
  heightClass: string;
  tone: string;
}

export interface LiveMatrixGroup {
  code: string;
  title: string;
  cells: number[];
}

export interface LiveDueDateHeatmapItem {
  id: string;
  kind: 'cheque' | 'invoice';
  direction: 'receivable' | 'payable';
  title: string;
  partyName: string;
  amountIrr: number;
  dueDate: string;
  status: string;
  targetTab: NavTab;
}

export interface LiveDueDateHeatmapDay {
  day: number;
  dateStr: string;
  receivableIrr: number;
  payableIrr: number;
  netIrr: number;
  intensity: 0 | 1 | 2 | 3 | 4;
  items: LiveDueDateHeatmapItem[];
}

export interface LiveOverviewMetrics {
  totalJournalsCount: number;
  postedJournalsCount: number;
  draftJournalsCount: number;
  invoicesCount: number;
  openReceivablesIrr: number;
  openPayablesIrr: number;
  bankReconcilePct: number;
  reconciledBankCount: number;
  totalBankCount: number;
  activeBankAccountsCount: number;
  totalTrialDebitIrr: number;
  totalTrialCreditIrr: number;
  isTrialBalanced: boolean;
  cashflowModes: LiveCashflowModeMetric[];
  liquidity7Days: LiveLiquidityDayPoint[];
  sixMonthTurnover: { month: string; debitM: number; creditM: number }[];
  ledgerCards: LedgerStatus[];
  matrixGroups: LiveMatrixGroup[];
  hotspots: {
    fifoQty: number;
    fifoValueIrr: number;
    lowStockCount: number;
    fxCustomsCount: number;
    customsQty: number;
    activeAssetsCount: number;
    nearDueChequesCount: number;
  };
  dueDateHeatmap: {
    yearMonth: string;
    monthTitle: string;
    totalReceivableIrr: number;
    totalPayableIrr: number;
    days: LiveDueDateHeatmapDay[];
  };
}

function buildSparklineGeometry(values: number[]): {
  path: string;
  area: string;
  cx: number;
  cy: number;
} {
  const pts = values.length >= 2 ? values : [0, 1];
  const minVal = Math.min(...pts);
  const maxVal = Math.max(...pts);
  const span = Math.max(1, maxVal - minVal);
  const xs = pts.map((_, idx) => Math.round(2 + (idx / (pts.length - 1)) * 39));
  const ys = pts.map((v) => Math.round(19 - ((v - minVal) / span) * 14));
  const path = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x} ${ys[i]}`).join('');
  const area = `${path}V22H${xs[0]}V${ys[0]}Z`;
  return { path, area, cx: xs[xs.length - 1], cy: ys[ys.length - 1] };
}

const SHAMSI_MONTH_NAMES: Record<number, string> = {
  1: 'فروردین',
  2: 'اردیبهشت',
  3: 'خرداد',
  4: 'تیر',
  5: 'مرداد',
  6: 'شهریور',
  7: 'مهر',
  8: 'آبان',
  9: 'آذر',
  10: 'دی',
  11: 'بهمن',
  12: 'اسفند',
};


export function computeOverviewMetrics(params: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  bankTxs: BankTransaction[];
  inventory: InventoryItem[];
  assets: FixedAsset[];
  currencyUnit?: CurrencyUnit;
  targetHeatmapYearMonth?: string;
  accountMapping?: AutoAccountMapping;
  accounts?: AccountNode[];
  fiscalYear?: string;
  includeAllFiscalYears?: boolean;
}): LiveOverviewMetrics {
  const {
    journals: rawJournals,
    invoices: rawInvoices,
    cheques: rawCheques,
    bankTxs: rawBankTxs,
    inventory,
    assets,
    currencyUnit = 'IRR',
    targetHeatmapYearMonth,
    accountMapping,
    accounts,
    fiscalYear,
    includeAllFiscalYears = false,
  } = params;

  const shouldScopeYear = Boolean(fiscalYear && fiscalYear.trim() && !includeAllFiscalYears);
  const journals = shouldScopeYear
    ? rawJournals.filter((j) => isDateInFiscalYear(j.date, fiscalYear))
    : rawJournals;
  const invoices = shouldScopeYear
    ? rawInvoices.filter((inv) => isDateInFiscalYear(inv.date, fiscalYear))
    : rawInvoices;
  const cheques = shouldScopeYear
    ? rawCheques.filter(
        (c) =>
          isDateInFiscalYear(c.dueDate, fiscalYear) ||
          (c.issueDate ? isDateInFiscalYear(c.issueDate, fiscalYear) : false)
      )
    : rawCheques;
  const bankTxs = shouldScopeYear
    ? rawBankTxs.filter((b) => isDateInFiscalYear(b.date, fiscalYear))
    : rawBankTxs;

  const postedJournalsCount = journals.filter((j) => j.status === 'قطعی').length;
  const draftJournalsCount = journals.filter((j) => j.status === 'پیش‌نویس').length;

  const trialRows = computeLiveTrialBalance(journals, { includeDrafts: true });
  const totalTrialDebitIrr = trialRows.reduce((s, r) => s + r.closingDebit, 0);
  const totalTrialCreditIrr = trialRows.reduce((s, r) => s + r.closingCredit, 0);
  const isTrialBalanced = Math.abs(totalTrialDebitIrr - totalTrialCreditIrr) <= 100;

  // Bank reconciliation metrics
  const totalBankCount = bankTxs.length;
  const reconciledBankCount = bankTxs.filter((b) => b.reconciled).length;
  const bankReconcilePct =
    totalBankCount > 0 ? Math.round((reconciledBankCount / totalBankCount) * 100) : 100;
  const activeBankAccountsCount = new Set(
    bankTxs.map((b) => b.bankName.split('—')[0].trim()).filter(Boolean)
  ).size;

  // Open AR & AP from invoices + active cheques
  let openReceivablesIrr = 0;
  let openPayablesIrr = 0;
  for (const inv of invoices) {
    if (inv.status === 'ابطال‌شده' || inv.invoiceType === 'proforma') continue;
    if (inv.invoiceType === 'sale' || inv.invoiceType === 'purchase_return') {
      openReceivablesIrr += Math.max(0, inv.creditAmount);
    } else if (inv.invoiceType === 'purchase' || inv.invoiceType === 'sale_return') {
      openPayablesIrr += Math.max(0, inv.creditAmount);
    }
  }

  // Cashflow calculations (bank inflows/outflows + passed cheques + settled cash invoices)
  const bankInflow = bankTxs
    .filter((b) => b.type === 'واریز')
    .reduce((s, b) => s + b.amount, 0);
  const bankOutflow = bankTxs
    .filter((b) => b.type === 'برداشت')
    .reduce((s, b) => s + b.amount, 0);
  const clearedChequeIn = cheques
    .filter((c) => c.type === 'دریافتنی' && c.status === 'پاس شده')
    .reduce((s, c) => s + c.amount, 0);
  const clearedChequeOut = cheques
    .filter((c) => c.type === 'پرداختنی' && c.status === 'پاس شده')
    .reduce((s, c) => s + c.amount, 0);

  const inflowIrr = bankInflow + clearedChequeIn;
  const outflowIrr = bankOutflow + clearedChequeOut;
  const netIrr = inflowIrr - outflowIrr;

  // Build 5 chronological buckets for sparkline paths strictly from actual bankTxs & cleared cheques
  const inflowSeries = [0, 0, 0, 0, 0];
  const outflowSeries = [0, 0, 0, 0, 0];
  const dayToSparkSlot = (dateStr: string): number => {
    const d = parseShamsiParts(dateStr).day;
    return Math.min(4, Math.floor((Math.max(1, d) - 1) / 6.2));
  };
  for (const b of bankTxs) {
    const slot = dayToSparkSlot(b.date);
    if (b.type === 'واریز') inflowSeries[slot] += b.amount;
    else outflowSeries[slot] += b.amount;
  }
  for (const ch of cheques) {
    if (ch.status !== 'پاس شده') continue;
    const slot = dayToSparkSlot(ch.dueDate);
    if (ch.type === 'دریافتنی') inflowSeries[slot] += ch.amount;
    else outflowSeries[slot] += ch.amount;
  }
  const netSeries = inflowSeries.map((v, idx) => v - outflowSeries[idx]);

  const inGeo = buildSparklineGeometry(inflowSeries);
  const outGeo = buildSparklineGeometry(outflowSeries);
  const netGeo = buildSparklineGeometry(netSeries);

  const cashflowModes: LiveCashflowModeMetric[] = [
    {
      id: 'inflow',
      label: 'ورودی نقدی',
      valueIrr: inflowIrr,
      delta: `${toPersianDigits(bankTxs.filter((b) => b.type === 'واریز').length + cheques.filter((c) => c.type === 'دریافتنی' && c.status === 'پاس شده').length)} تراکنش واریزی/وصولی`,
      tone: 'text-on-success-container dark:text-emerald-300',
      ...inGeo,
    },
    {
      id: 'outflow',
      label: 'خروجی نقدی',
      valueIrr: outflowIrr,
      delta: `${toPersianDigits(bankTxs.filter((b) => b.type === 'برداشت').length + cheques.filter((c) => c.type === 'پرداختنی' && c.status === 'پاس شده').length)} فقره پرداخت و کارمزد`,
      tone: 'text-light-primary dark:text-dark-primary',
      ...outGeo,
    },
    {
      id: 'net',
      label: 'خالص نقدینگی',
      valueIrr: netIrr,
      delta: netIrr >= 0 ? 'تراز جریان نقد مثبت و پایدار' : 'هشدار کسری جریان نقد',
      tone: 'text-light-tertiary dark:text-dark-tertiary',
      ...netGeo,
    },
  ];

  // 7-day liquidity series strictly from real Persian weekday dates & actual amounts (no synthetic multipliers)
  const weekdayMeta = [
    { day: 'شنبه', short: 'ش' },
    { day: 'یکشنبه', short: 'ی' },
    { day: 'دوشنبه', short: 'د' },
    { day: 'سه‌شنبه', short: 'س' },
    { day: 'چهارشنبه', short: 'چ' },
    { day: 'پنج‌شنبه', short: 'پ' },
    { day: 'جمعه', short: 'ج' },
  ];
  const dayBuckets = new Array<number>(7).fill(0);
  for (const bt of bankTxs) {
    const slot = getShamsiWeekdayIndex(bt.date);
    dayBuckets[slot] += bt.type === 'واریز' ? bt.amount : 0;
  }
  for (const ch of cheques) {
    if (ch.status !== 'پاس شده' || ch.type !== 'دریافتنی') continue;
    const slot = getShamsiWeekdayIndex(ch.dueDate);
    dayBuckets[slot] += ch.amount;
  }
  const maxDayVal = Math.max(1, ...dayBuckets);
  const heightSteps = ['h-2', 'h-3', 'h-4', 'h-5', 'h-6', 'h-7'];
  const liquidity7Days: LiveLiquidityDayPoint[] = weekdayMeta.map((wm, idx) => {
    const amt = dayBuckets[idx];
    const ratio = amt / maxDayVal;
    const stepIdx = amt === 0 ? 0 : Math.min(heightSteps.length - 1, Math.floor(ratio * (heightSteps.length - 1)));
    return {
      day: wm.day,
      short: wm.short,
      amountIrr: amt,
      heightClass: heightSteps[stepIdx],
      tone:
        ratio >= 0.78
          ? 'bg-light-primary dark:bg-dark-primary'
          : ratio <= 0.35
          ? 'bg-warning/80'
          : 'bg-light-tertiary/75 dark:bg-dark-tertiary/75',
    };
  });

  // 6-Month Debit/Credit Turnover — 100% pure GL driven (zero hardcoded synthetic baselines)
  const PERSIAN_MONTHS = [
    'فروردین',
    'اردیبهشت',
    'خرداد',
    'تیر',
    'مرداد',
    'شهریور',
    'مهر',
    'آبان',
    'آذر',
    'دی',
    'بهمن',
    'اسفند',
  ];
  const monthTurnover = new Map<number, { dr: number; cr: number }>();
  for (const j of journals) {
    if (j.status === 'پیش‌نویس') continue;
    const { month } = parseShamsiParts(j.date);
    const cur = monthTurnover.get(month) ?? { dr: 0, cr: 0 };
    if (j.lineItems && j.lineItems.length > 0) {
      for (const l of j.lineItems) {
        cur.dr += l.debit;
        cur.cr += l.credit;
      }
    } else {
      cur.dr += j.debit;
      cur.cr += j.credit;
    }
    monthTurnover.set(month, cur);
  }
  const activeMonths = Array.from(monthTurnover.keys()).sort((a, b) => a - b);
  const maxActiveMonth = activeMonths.length > 0 ? activeMonths[activeMonths.length - 1] : 11;
  const endMonth = Math.max(6, Math.min(12, maxActiveMonth));
  const startMonth = endMonth - 5;
  const windowMonths = Array.from({ length: 6 }, (_, idx) => startMonth + idx);
  const sixMonthTurnover = windowMonths.map((monthNum) => {
    const t = monthTurnover.get(monthNum) ?? { dr: 0, cr: 0 };
    return {
      month: PERSIAN_MONTHS[monthNum - 1],
      debitM: Math.round(t.dr / 1_000_000),
      creditM: Math.round(t.cr / 1_000_000),
    };
  });

  // Live Ledger Cards from live Trial Balance rows (resolved via accountMapping / chart metadata)
  const accCash = normalizeDigitsToAscii(resolveAccountCode('cash', accountMapping)).trim();
  const accPettyCash = normalizeDigitsToAscii(resolveAccountCode('pettyCash', accountMapping)).trim();
  const accBank = normalizeDigitsToAscii(resolveAccountCode('bank', accountMapping)).trim();
  const accAr = normalizeDigitsToAscii(resolveAccountCode('ar', accountMapping)).trim();
  const accInv = normalizeDigitsToAscii(resolveAccountCode('inventory', accountMapping)).trim();
  const accAp = normalizeDigitsToAscii(resolveAccountCode('ap', accountMapping)).trim();
  const accRev = normalizeDigitsToAscii(resolveAccountCode('revenue', accountMapping)).trim();

  const findRow = (code: string) => {
    const norm = normalizeDigitsToAscii(code).trim();
    return trialRows.find((r) => normalizeDigitsToAscii(r.code).trim() === norm);
  };
  const rollupGroupBalance = (code: string) => {
    const norm = normalizeDigitsToAscii(code).trim();
    const targetNode = accounts?.find((a) => normalizeDigitsToAscii(a.code).trim() === norm);
    const parentPrefix = targetNode?.parentCode
      ? normalizeDigitsToAscii(targetNode.parentCode).trim()
      : norm.length >= 3
        ? norm.slice(0, 3)
        : norm;
    let totalDr = 0;
    let totalCr = 0;
    let matchedAny = false;
    for (const r of trialRows) {
      const rCode = normalizeDigitsToAscii(r.code).trim();
      const rNode = accounts?.find((a) => normalizeDigitsToAscii(a.code).trim() === rCode);
      const sameParent =
        rCode === norm ||
        (parentPrefix.length >= 3 &&
          (rNode?.parentCode
            ? normalizeDigitsToAscii(rNode.parentCode).trim() === parentPrefix
            : rCode.startsWith(parentPrefix)));
      if (sameParent) {
        totalDr += r.closingDebit || 0;
        totalCr += r.closingCredit || 0;
        matchedAny = true;
      }
    }
    if (!matchedAny) return 0;
    return Math.abs(totalDr - totalCr);
  };
  const netRowBalance = (code: string) => {
    const r = findRow(code);
    if (!r) return 0;
    return r.closingDebit > 0 ? r.closingDebit : r.closingCredit;
  };
  const openChequeAlerts = cheques.filter(
    (c) => c.status === 'سررسید نزدیک' || c.status === 'برگشتی'
  ).length;
  const lowStockCount = inventory.filter((i) => i.qtyOnHand <= i.reorderPoint).length;

  const ledgerCards: LedgerStatus[] = [
    {
      id: 'ld-cash-ar',
      title: 'نقد، بانک و مطالبات تجاری',
      codeRange: `${toPersianDigits(accCash)}-${toPersianDigits(accAr)}`,
      percent: bankReconcilePct,
      status: bankReconcilePct >= 75 && openChequeAlerts === 0 ? 'active' : 'full',
      icon: 'account_balance',
      subRows: [
        {
          title: getAccountTitleFromChart(accCash, 'صندوق مرکزی', accounts),
          code: accCash,
          balance: formatCompactRial(rollupGroupBalance(accCash), currencyUnit),
          status: 'متوازن',
          statusTone: 'success',
        },
        {
          title: getAccountTitleFromChart(accBank, 'بانک‌ها و خزانه', accounts),
          code: accBank,
          balance: formatCompactRial(rollupGroupBalance(accBank), currencyUnit),
          status: `${toPersianDigits(reconciledBankCount)}/${toPersianDigits(totalBankCount)} تطبیق`,
          statusTone: bankReconcilePct >= 50 ? 'success' : 'error',
        },
        {
          title: getAccountTitleFromChart(accAr, 'حساب‌های دریافتنی', accounts),
          code: accAr,
          balance: formatCompactRial(netRowBalance(accAr), currencyUnit),
          status: openReceivablesIrr > 0 ? 'مطالبه باز' : 'تسویه',
          statusTone: openChequeAlerts > 0 ? 'error' : 'success',
        },
      ],
    },
    {
      id: 'ld-inv-ap',
      title: 'موجودی کالا FIFO و تعهدات',
      codeRange: `${toPersianDigits(accInv)}-${toPersianDigits(accRev)}`,
      percent:
        inventory.length === 0
          ? 100
          : Math.round(((inventory.length - lowStockCount) / inventory.length) * 100),
      status: lowStockCount > 0 || draftJournalsCount > 2 ? 'full' : 'active',
      icon: 'inventory_2',
      subRows: [
        {
          title: getAccountTitleFromChart(accInv, 'موجودی کالا (FIFO)', accounts),
          code: accInv,
          balance: formatCompactRial(netRowBalance(accInv), currencyUnit),
          status: lowStockCount > 0 ? `${toPersianDigits(lowStockCount)} کمبود` : 'کافی',
          statusTone: lowStockCount > 0 ? 'error' : 'success',
        },
        {
          title: getAccountTitleFromChart(accAp, 'حساب‌های پرداختنی', accounts),
          code: accAp,
          balance: formatCompactRial(netRowBalance(accAp), currencyUnit),
          status: openPayablesIrr > 0 ? 'جاری' : 'تسویه',
          statusTone: 'success',
        },
        {
          title: getAccountTitleFromChart(accRev, 'درآمد فروش خالص', accounts),
          code: accRev,
          balance: formatCompactRial(netRowBalance(accRev), currencyUnit),
          status: 'متوازن',
          statusTone: 'success',
        },
      ],
    },
  ];

  // Matrix Coding Activity Heatmap (4 account groups × 9 real Shamsi day-range buckets scaled to actual max)
  const dayBucketIndex = (day: number): number => {
    const d = Math.min(31, Math.max(1, day));
    if (d <= 3) return 0;
    if (d <= 7) return 1;
    if (d <= 10) return 2;
    if (d <= 14) return 3;
    if (d <= 17) return 4;
    if (d <= 21) return 5;
    if (d <= 24) return 6;
    if (d <= 28) return 7;
    return 8;
  };
  const resolveMatrixGroup = (
    primaryCode: string,
    defaultCode: string,
    defaultTitle: string,
    defaultPrefix: string,
    extraCodes: string[] = []
  ) => {
    const cleanCode = normalizeDigitsToAscii(primaryCode).trim();
    const chartNode = accounts?.find((a) => normalizeDigitsToAscii(a.code).trim() === cleanCode);
    const rawParent = chartNode?.parentCode ? normalizeDigitsToAscii(chartNode.parentCode).trim() : '';
    const parentNode = rawParent
      ? accounts?.find((a) => normalizeDigitsToAscii(a.code).trim() === rawParent)
      : undefined;
    const childCodes = new Set(
      (accounts ?? [])
        .filter((a) => rawParent && normalizeDigitsToAscii(a.parentCode || '').trim() === rawParent)
        .map((a) => normalizeDigitsToAscii(a.code).trim())
    );
    const derivedPrefix =
      rawParent.length >= 3 && rawParent.endsWith('00')
        ? rawParent.slice(0, -2)
        : rawParent
        ? rawParent
        : cleanCode.length >= 3
        ? cleanCode.slice(0, 3)
        : defaultPrefix;
    const groupCode =
      rawParent || (cleanCode.length >= 5 ? `${cleanCode.slice(0, 3)}00` : cleanCode || defaultCode);
    const groupTitle = parentNode?.title || defaultTitle;
    const extraSet = new Set(extraCodes.map((c) => normalizeDigitsToAscii(c).trim()).filter(Boolean));
    return {
      code: groupCode,
      title: groupTitle,
      matches: (lineCode: string) => {
        const lc = normalizeDigitsToAscii(lineCode).trim();
        return lc === cleanCode || extraSet.has(lc) || childCodes.has(lc) || lc.startsWith(derivedPrefix);
      },
    };
  };
  const groupSpecs = [
    resolveMatrixGroup(accCash, '10100', 'صندوق و تنخواه', '101', [accPettyCash]),
    resolveMatrixGroup(accBank, '10200', 'حساب‌های بانکی', '102'),
    resolveMatrixGroup(accAp, '30100', 'حساب‌های پرداختنی', '301'),
    resolveMatrixGroup(accRev, '60100', 'درآمد فروش و خدمات', '601'),
  ];
  const rawAmounts = groupSpecs.map((gp) => {
    const buckets = new Array<number>(9).fill(0);
    for (const j of journals) {
      if (j.isOpeningEntry || j.isClosingEntry) continue;
      const lines =
        j.lineItems && j.lineItems.length > 0
          ? j.lineItems
          : [{ accountCode: j.accountCode, debit: j.debit, credit: j.credit }];
      const daySlot = dayBucketIndex(parseShamsiParts(j.date).day);
      for (const l of lines) {
        if (gp.matches(l.accountCode)) {
          buckets[daySlot] += Math.max(0, l.debit, l.credit);
        }
      }
    }
    return buckets;
  });
  const maxBucketAmount = Math.max(
    0,
    ...rawAmounts.flatMap((buckets) => buckets)
  );
  const matrixGroups: LiveMatrixGroup[] = groupSpecs.map((gp, idx) => ({
    code: gp.code,
    title: gp.title,
    cells: rawAmounts[idx].map((amt) =>
      amt <= 0 || maxBucketAmount <= 0
        ? 0
        : Math.max(1, Math.round((amt / maxBucketAmount) * 100))
    ),
  }));

  // Live Spatial Hotspots Metrics
  const fifoQty = inventory.reduce((s, it) => s + it.qtyOnHand, 0);
  const fifoValueIrr = inventory.reduce((s, it) => s + it.totalValue, 0);
  const customsQty = inventory
    .filter((it) => it.warehouse.includes('گمرک') || it.warehouse.includes('رجایی'))
    .reduce((s, it) => s + it.qtyOnHand, 0);
  const fxCustomsCount = invoices.filter(
    (inv) => inv.currencyCode !== 'IRR' || inv.warehouse.includes('گمرک')
  ).length;
  const activeAssetsCount = assets.filter((a) => a.status === 'فعال').length;
  const nearDueChequesCount = cheques.filter(
    (c) => c.status === 'سررسید نزدیک' || c.status === 'برگشتی'
  ).length;

  // Live Jalali Due-Date Receivable/Payable Heatmap
  const activeYm = targetHeatmapYearMonth
    ? normalizeDigitsToAscii(targetHeatmapYearMonth)
    : (() => {
        const cur = parseShamsiParts(getTodayShamsi());
        const scopedFyNum = shouldScopeYear ? Number(normalizeFiscalYearCode(fiscalYear)) : cur.year;
        const curKey =
          cur.year === scopedFyNum
            ? `${cur.year}/${String(cur.month).padStart(2, '0')}`
            : `${scopedFyNum}/09`;
        const activeMonths = new Set<string>();
        for (const ch of cheques) {
          if (ch.status === 'پاس شده') continue;
          const p = parseShamsiParts(ch.dueDate);
          activeMonths.add(`${p.year}/${String(p.month).padStart(2, '0')}`);
        }
        for (const inv of invoices) {
          if (inv.status === 'تسویه شده' || inv.status === 'ابطال‌شده' || inv.creditAmount <= 0) continue;
          const p = parseShamsiParts(inv.dueDate);
          activeMonths.add(`${p.year}/${String(p.month).padStart(2, '0')}`);
        }
        if (activeMonths.has(curKey) || activeMonths.size === 0) return curKey;
        return Array.from(activeMonths).sort((a, b) => a.localeCompare(b, 'en'))[0];
      })();
  const { year: hmYear, month: hmMonth } = parseShamsiParts(`${activeYm}/01`);
  const daysCount = getShamsiMonthDays(hmYear, hmMonth);
  const monthTitle = `${SHAMSI_MONTH_NAMES[hmMonth] ?? 'آذر'} ${toPersianDigits(hmYear)}`;

  const dayItemsMap = new Map<number, LiveDueDateHeatmapItem[]>();

  for (const ch of cheques) {
    if (ch.status === 'پاس شده') continue;
    const p = parseShamsiParts(ch.dueDate);
    if (p.year === hmYear && p.month === hmMonth) {
      const list = dayItemsMap.get(p.day) ?? [];
      list.push({
        id: ch.id,
        kind: 'cheque',
        direction: ch.type === 'دریافتنی' ? 'receivable' : 'payable',
        title: `چک ${ch.chequeNumber} (${ch.bank})`,
        partyName: ch.party,
        amountIrr: ch.amount,
        dueDate: ch.dueDate,
        status: ch.status,
        targetTab: 'assets',
      });
      dayItemsMap.set(p.day, list);
    }
  }

  for (const inv of invoices) {
    if (inv.status === 'تسویه شده' || inv.status === 'ابطال‌شده' || inv.creditAmount <= 0) {
      continue;
    }
    const p = parseShamsiParts(inv.dueDate);
    if (p.year === hmYear && p.month === hmMonth) {
      const isReceivable =
        inv.invoiceType === 'sale' ||
        inv.invoiceType === 'proforma' ||
        inv.invoiceType === 'purchase_return';
      const list = dayItemsMap.get(p.day) ?? [];
      list.push({
        id: inv.id,
        kind: 'invoice',
        direction: isReceivable ? 'receivable' : 'payable',
        title: `فاکتور ${inv.invoiceNumber}`,
        partyName: inv.partyName,
        amountIrr: inv.creditAmount,
        dueDate: inv.dueDate,
        status: inv.status,
        targetTab: 'invoices',
      });
      dayItemsMap.set(p.day, list);
    }
  }

  let totalReceivableIrr = 0;
  let totalPayableIrr = 0;
  const maxDayVolume = Math.max(
    1,
    ...Array.from(dayItemsMap.values()).map((items) =>
      items.reduce((s, it) => s + it.amountIrr, 0)
    )
  );

  const days: LiveDueDateHeatmapDay[] = [];
  for (let d = 1; d <= daysCount; d += 1) {
    const items = dayItemsMap.get(d) ?? [];
    const receivableIrr = items
      .filter((x) => x.direction === 'receivable')
      .reduce((s, x) => s + x.amountIrr, 0);
    const payableIrr = items
      .filter((x) => x.direction === 'payable')
      .reduce((s, x) => s + x.amountIrr, 0);
    totalReceivableIrr += receivableIrr;
    totalPayableIrr += payableIrr;
    const vol = receivableIrr + payableIrr;
    const ratio = vol / maxDayVolume;
    const intensity: 0 | 1 | 2 | 3 | 4 =
      vol === 0 ? 0 : ratio > 0.72 ? 4 : ratio > 0.45 ? 3 : ratio > 0.18 ? 2 : 1;

    days.push({
      day: d,
      dateStr: `${toPersianDigits(hmYear)}/${toPersianDigits(String(hmMonth).padStart(2, '0'))}/${toPersianDigits(String(d).padStart(2, '0'))}`,
      receivableIrr,
      payableIrr,
      netIrr: receivableIrr - payableIrr,
      intensity,
      items,
    });
  }

  return {
    totalJournalsCount: journals.length,
    postedJournalsCount,
    draftJournalsCount,
    invoicesCount: invoices.length,
    openReceivablesIrr,
    openPayablesIrr,
    bankReconcilePct,
    reconciledBankCount,
    totalBankCount,
    activeBankAccountsCount,
    totalTrialDebitIrr,
    totalTrialCreditIrr,
    isTrialBalanced,
    cashflowModes,
    liquidity7Days,
    sixMonthTurnover,
    ledgerCards,
    matrixGroups,
    hotspots: {
      fifoQty,
      fifoValueIrr,
      lowStockCount,
      fxCustomsCount,
      customsQty,
      activeAssetsCount,
      nearDueChequesCount,
    },
    dueDateHeatmap: {
      yearMonth: `${hmYear}/${String(hmMonth).padStart(2, '0')}`,
      monthTitle,
      totalReceivableIrr,
      totalPayableIrr,
      days,
    },
  };
}

/* ============================================================================
 * 7. SMART BANK RECONCILIATION MATCHER & BANK STATEMENT PARSER
 * Extracted to ./accountingBankReconcile.ts and re-exported at top of this file.
 * ============================================================================ */

/* ============================================================================
 * 8. CUSTOMS CLEARANCE LANDED COST & BOM PRODUCTION & INSTALLMENT ENGINES
 * ============================================================================ */

export interface CustomsClearanceResult {
  updatedDossier: ImportDossier;
  nextInventory: InventoryItem[];
  nextFifoLayers: FifoCostLayer[];
  movement: WarehouseMovement;
  journal: JournalEntry;
  landedCostIrr: number;
  unitLandedCostIrr: number;
}

export function clearImportDossierToFifo(params: {
  dossier: ImportDossier;
  exchangeRateIrr: number;
  freightIrr: number;
  targetWarehouse: string;
  sku: string;
  productName: string;
  unit: string;
  qty: number;
  inventory: InventoryItem[];
  fifoLayers: FifoCostLayer[];
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): CustomsClearanceResult {
  const {
    dossier,
    exchangeRateIrr,
    freightIrr,
    targetWarehouse,
    sku,
    productName,
    unit,
    qty,
    inventory,
    fifoLayers,
    docNumber,
    date,
    accountMapping,
    lockedPeriodUntilShamsi,
  } = params;

  const cleanDate = date || getTodayShamsi();
  assertValidShamsiDate(cleanDate, `ترخیص کوتاژ ${dossier.cotageNumber}`);
  assertPeriodUnlocked(cleanDate, lockedPeriodUntilShamsi, `ترخیص کوتاژ ${dossier.cotageNumber}`);
  if (!Number.isFinite(exchangeRateIrr) || exchangeRateIrr <= 0) {
    throw new Error('نرخ ارز ترخیص نامعتبر است؛ مقدار باید عدد مثبت و بزرگ‌تر از صفر باشد.');
  }
  const cleanQty = Math.max(1, Number(qty) || 1);
  const cleanFxRate = Math.round(exchangeRateIrr);
  const cleanFreight = Math.max(0, Math.round(freightIrr));
  const cifIrr = Math.round(dossier.foreignTotal * cleanFxRate);
  const dutyIrr = Math.max(0, Math.round(dossier.customsDutyIrr));
  const landedCostIrr = cifIrr + dutyIrr + cleanFreight;
  const unitLandedCostIrr = Math.round(landedCostIrr / cleanQty);

  const cleanSku = normalizeDigitsToAscii(sku).trim() || `IMP-${dossier.cotageNumber}`;
  const cleanName = productName.trim() || dossier.goodsDescription;
  const cleanWarehouse = targetWarehouse.trim() || 'انبار مرکزی تهران';

  const nextLayers = fifoLayers.map((l) => ({ ...l }));
  nextLayers.push({
    id: `fifo-imp-${cleanSku}-${Date.now()}`,
    sku: cleanSku,
    productName: cleanName,
    warehouse: cleanWarehouse,
    date: cleanDate,
    lotNumber: `COT-${dossier.cotageNumber}`,
    initialQty: cleanQty,
    remainingQty: cleanQty,
    unitCost: unitLandedCostIrr,
    sourceDoc: dossier.cotageNumber,
  });

  const existingIdx = inventory.findIndex(
    (it) => normalizeDigitsToAscii(it.sku).toLowerCase() === cleanSku.toLowerCase()
  );
  const nextInventory = inventory.map((it) => ({ ...it }));
  if (existingIdx >= 0) {
    const cur = nextInventory[existingIdx];
    const skuLayers = nextLayers.filter((l) => l.sku === cur.sku && l.remainingQty > 0);
    const nextQty = cur.qtyOnHand + cleanQty;
    const nextTotalVal = Math.round(
      skuLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0)
    );
    nextInventory[existingIdx] = {
      ...cur,
      warehouse: cleanWarehouse,
      qtyOnHand: nextQty,
      fifoUnitCost: skuLayers[0]?.unitCost ?? unitLandedCostIrr,
      purchasePrice: unitLandedCostIrr,
      totalValue: nextTotalVal,
      lastBatchDate: cleanDate,
      lotNumber: `COT-${dossier.cotageNumber}`,
    };
  } else {
    nextInventory.unshift({
      id: `inv-imp-${Date.now()}`,
      sku: cleanSku,
      name: cleanName,
      category: 'واردات مستقیم',
      warehouse: cleanWarehouse,
      qtyOnHand: cleanQty,
      unit: unit || 'کیلوگرم',
      reorderPoint: Math.max(100, Math.round(cleanQty * 0.15)),
      fifoUnitCost: unitLandedCostIrr,
      purchasePrice: unitLandedCostIrr,
      salePriceWholesale: Math.round(unitLandedCostIrr * 1.24),
      salePricePartner: Math.round(unitLandedCostIrr * 1.18),
      salePriceRetail: Math.round(unitLandedCostIrr * 1.32),
      salePriceVip: Math.round(unitLandedCostIrr * 1.14),
      totalValue: landedCostIrr,
      lastBatchDate: cleanDate,
      lotNumber: `COT-${dossier.cotageNumber}`,
      cartonCount: Math.max(1, Math.round(cleanQty / 25)),
    });
  }

  const movement: WarehouseMovement = {
    id: `m-imp-${Date.now()}`,
    date: cleanDate,
    type: 'ورود',
    sku: cleanSku,
    itemName: cleanName,
    qty: cleanQty,
    unitCost: unitLandedCostIrr,
    referenceDoc: dossier.cotageNumber,
    warehouse: cleanWarehouse,
  };

  const accInv = resolveAccountCode('inventory', accountMapping);
  const accAp = resolveAccountCode('ap', accountMapping);
  const accBank = resolveAccountCode('bank', accountMapping);
  const desc = `ترخیص قطعی کوتاژ ${dossier.cotageNumber} (${cleanName} — ${toPersianDigits(cleanQty)} ${unit || 'کیلوگرم'})`;
  const rawLines = [
    {
      accountCode: accInv,
      accountName: 'موجودی کالا (بهای تمام‌شده FIFO)',
      description: `${desc} — بهای تمام‌شده با حقوق گمرکی و کرایه`,
      debit: landedCostIrr,
      credit: 0,
    },
    {
      accountCode: accAp,
      accountName: 'حساب‌های پرداختنی ارزی تامین‌کننده',
      description: `بهای ارزی ${toPersianDigits(dossier.foreignTotal)} ${dossier.currencyCode} × نرخ ${toPersianDigits(cleanFxRate)}`,
      partyName: dossier.supplierName,
      debit: 0,
      credit: cifIrr,
    },
    ...(dutyIrr + cleanFreight > 0
      ? [
          {
            accountCode: accBank,
            accountName: 'بانک و خزانه — پرداخت حقوق گمرکی و حمل',
            description: `حقوق ورودی گمرک ${dossier.customsOffice} + کرایه حمل ترخیص`,
            debit: 0,
            credit: dutyIrr + cleanFreight,
          },
        ]
      : []),
  ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  const journal: JournalEntry = {
    id: `j-cot-${dossier.id}-${Date.now()}`,
    docNumber,
    date: cleanDate,
    description: desc,
    accountCode: accInv,
    accountName: 'موجودی کالا (بهای تمام‌شده FIFO)',
    partyName: dossier.supplierName,
    costCenter: cleanWarehouse,
    voucherType: 'خرید',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: dossier.cotageNumber,
    lineItems: lines,
  };

  const updatedDossier: ImportDossier = {
    ...dossier,
    status: 'ترخیص شده',
    clearedDate: cleanDate,
    clearedSku: cleanSku,
    clearedQty: cleanQty,
    exchangeRateIrr: cleanFxRate,
    freightIrr: cleanFreight,
    landedCostIrr,
  };

  return {
    updatedDossier,
    nextInventory,
    nextFifoLayers: nextLayers,
    movement,
    journal,
    landedCostIrr,
    unitLandedCostIrr,
  };
}

export interface BomExecutionResult {
  nextInventory: InventoryItem[];
  nextFifoLayers: FifoCostLayer[];
  movements: WarehouseMovement[];
  journal: JournalEntry;
  rawCostIrr: number;
  finishedValueIrr: number;
  wasteCostIrr: number;
  goodOutputQty: number;
  finishedUnitCostIrr: number;
  outputSku: string;
}

export function executeBomProductionRun(params: {
  formula: BomFormulaRecord;
  batches: number;
  targetWarehouse: string;
  inventory: InventoryItem[];
  fifoLayers: FifoCostLayer[];
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): BomExecutionResult {
  const {
    formula,
    batches,
    targetWarehouse,
    inventory,
    fifoLayers,
    docNumber,
    date,
    accountMapping,
    lockedPeriodUntilShamsi,
  } = params;
  const prodDate = date || getTodayShamsi();
  assertValidShamsiDate(prodDate, `تولید کارگاهی BOM ${formula.outputSku}`);
  assertPeriodUnlocked(prodDate, lockedPeriodUntilShamsi, `تولید کارگاهی BOM ${formula.outputSku}`);
  const cleanBatches = Math.max(1, Number(batches) || 1);
  const cleanWarehouse = targetWarehouse.trim() || 'انبار مرکزی تهران';

  let curInventory = inventory.map((it) => ({ ...it }));
  let curLayers = fifoLayers.map((l) => ({ ...l }));
  const movements: WarehouseMovement[] = [];
  let rawCostIrr = 0;

  for (const comp of formula.components) {
    const consumeQty = Number((comp.qtyPerBatch * cleanBatches).toFixed(3));
    if (consumeQty <= 0) continue;

    const compSkuNorm = normalizeDigitsToAscii(comp.sku).toLowerCase();
    const compNameNorm = normalizeFuzzyText(comp.name);
    const invIdx = curInventory.findIndex(
      (it) =>
        normalizeDigitsToAscii(it.sku).toLowerCase() === compSkuNorm ||
        normalizeFuzzyText(it.name).includes(compNameNorm)
    );

    if (invIdx >= 0) {
      const target = curInventory[invIdx];
      const fifoOut = applyManualInventoryMovementAndFifo({
        item: target,
        type: 'خروج',
        qty: consumeQty,
        unitCost: target.fifoUnitCost,
        referenceDoc: `BOM-${formula.outputSku}`,
        date: prodDate,
        fifoLayers: curLayers,
      });
      curInventory[invIdx] = fifoOut.updatedItem;
      curLayers = fifoOut.nextFifoLayers;
      movements.push(fifoOut.movement);
      rawCostIrr += fifoOut.totalValueDeltaIrr;
    } else {
      const fallbackCost = Math.round(consumeQty * 850_000);
      rawCostIrr += fallbackCost;
      movements.push({
        id: `m-bom-raw-${Date.now()}-${comp.sku}`,
        date: prodDate,
        type: 'خروج',
        sku: comp.sku,
        itemName: comp.name,
        qty: consumeQty,
        unitCost: 850_000,
        referenceDoc: `BOM-${formula.outputSku}`,
        warehouse: cleanWarehouse,
      });
    }
  }

  rawCostIrr = Math.max(0, Math.round(rawCostIrr));
  const grossOutputQty = cleanBatches * formula.batchSizeKg;
  const goodOutputQty = Math.max(
    1,
    Number((grossOutputQty * Math.max(0.05, 1 - formula.wastePct / 100)).toFixed(2))
  );
  const wasteCostIrr = Math.round(rawCostIrr * (Math.min(50, Math.max(0, formula.wastePct)) / 100));
  const finishedValueIrr = Math.max(0, rawCostIrr - wasteCostIrr);
  const finishedUnitCostIrr = Math.round(finishedValueIrr / Math.max(1, goodOutputQty));

  const outSku = normalizeDigitsToAscii(formula.outputSku).trim();
  const outIdx = curInventory.findIndex(
    (it) => normalizeDigitsToAscii(it.sku).toLowerCase() === outSku.toLowerCase()
  );

  if (outIdx >= 0) {
    const fifoIn = applyManualInventoryMovementAndFifo({
      item: curInventory[outIdx],
      type: 'ورود',
      qty: goodOutputQty,
      unitCost: finishedUnitCostIrr,
      referenceDoc: `PROD-${docNumber}`,
      date: prodDate,
      fifoLayers: curLayers,
    });
    curInventory[outIdx] = fifoIn.updatedItem;
    curLayers = fifoIn.nextFifoLayers;
    movements.unshift(fifoIn.movement);
  } else {
    curLayers.push({
      id: `fifo-bom-${outSku}-${Date.now()}`,
      sku: outSku,
      productName: formula.outputName,
      warehouse: cleanWarehouse,
      date: prodDate,
      lotNumber: `BOM-${String(Date.now()).slice(-4)}`,
      initialQty: goodOutputQty,
      remainingQty: goodOutputQty,
      unitCost: finishedUnitCostIrr,
      sourceDoc: `PROD-${docNumber}`,
    });
    curInventory.unshift({
      id: `inv-bom-${Date.now()}`,
      sku: outSku,
      name: formula.outputName,
      category: 'محصول ساخته شده',
      warehouse: cleanWarehouse,
      qtyOnHand: goodOutputQty,
      unit: 'کیلوگرم',
      reorderPoint: Math.max(50, Math.round(goodOutputQty * 0.2)),
      fifoUnitCost: finishedUnitCostIrr,
      purchasePrice: finishedUnitCostIrr,
      salePriceWholesale: Math.round(finishedUnitCostIrr * 1.28),
      salePricePartner: Math.round(finishedUnitCostIrr * 1.22),
      salePriceRetail: Math.round(finishedUnitCostIrr * 1.38),
      salePriceVip: Math.round(finishedUnitCostIrr * 1.18),
      totalValue: finishedValueIrr,
      lastBatchDate: prodDate,
      lotNumber: `BOM-${String(Date.now()).slice(-4)}`,
      cartonCount: Math.max(1, Math.round(goodOutputQty / 25)),
    });
    movements.unshift({
      id: `m-bom-out-${Date.now()}`,
      date: prodDate,
      type: 'ورود',
      sku: outSku,
      itemName: formula.outputName,
      qty: goodOutputQty,
      unitCost: finishedUnitCostIrr,
      referenceDoc: `PROD-${docNumber}`,
      warehouse: cleanWarehouse,
    });
  }

  const accFinished =
    accountMapping?.finishedGoodsInventory?.trim() || resolveAccountCode('inventory', accountMapping);
  const accRaw =
    accountMapping?.rawMaterialsInventory?.trim() || resolveAccountCode('inventory', accountMapping);
  const accWaste = resolveAccountCode('wasteExpense', accountMapping);
  const desc = `تولید کارگاهی BOM (${formula.outputName} — ${toPersianDigits(cleanBatches)} بچ / خروجی خالص ${toPersianDigits(goodOutputQty)} کیلوگرم)`;
  const rawLines = [
    {
      accountCode: accFinished,
      accountName: 'موجودی کالای ساخته‌شده (FIFO)',
      description: `${desc} — ورود محصول سالم به انبار`,
      debit: finishedValueIrr,
      credit: 0,
    },
    ...(wasteCostIrr > 0
      ? [
          {
            accountCode: accWaste,
            accountName: 'هزینه ضایعات نرمال خط تولید',
            description: `ضایعات تولیدی (${toPersianDigits(formula.wastePct)}٪ از مصرف مواد)`,
            debit: wasteCostIrr,
            credit: 0,
          },
        ]
      : []),
    {
      accountCode: accRaw,
      accountName: 'موجودی مواد اولیه مصرفی (FIFO)',
      description: `مصرف مواد اولیه مطابق فرمول ${formula.outputSku}`,
      debit: 0,
      credit: rawCostIrr,
    },
  ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  const journal: JournalEntry = {
    id: `j-bom-${formula.id}-${Date.now()}`,
    docNumber,
    date: prodDate,
    description: desc,
    accountCode: accFinished,
    accountName: 'موجودی کالای ساخته‌شده (FIFO)',
    costCenter: cleanWarehouse,
    voucherType: 'عمومی',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: `BOM-${formula.outputSku}`,
    lineItems: lines,
  };

  return {
    nextInventory: curInventory,
    nextFifoLayers: curLayers,
    movements,
    journal,
    rawCostIrr,
    finishedValueIrr,
    wasteCostIrr,
    goodOutputQty,
    finishedUnitCostIrr,
    outputSku: outSku,
  };
}

export function buildInstallmentReceiptJournal(params: {
  contractNumber: string;
  customerName: string;
  installmentAmountIrr: number;
  installmentIndex: number;
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry {
  const {
    contractNumber,
    customerName,
    installmentAmountIrr,
    installmentIndex,
    docNumber,
    date,
    accountMapping,
    lockedPeriodUntilShamsi,
  } = params;
  const txDate = date || getTodayShamsi();
  assertValidShamsiDate(txDate, `وصول قسط ${contractNumber}`);
  assertPeriodUnlocked(txDate, lockedPeriodUntilShamsi, `وصول قسط ${contractNumber}`);
  const accBank = resolveAccountCode('bank', accountMapping);
  const accAr = resolveAccountCode('ar', accountMapping);
  const amt = Math.max(0, Math.round(installmentAmountIrr));
  const desc = `وصول قسط ${toPersianDigits(installmentIndex)} قرارداد اقساط ${contractNumber} — ${customerName}`;
  const { lines, total } = normalizeBalancedLines([
    {
      accountCode: accBank,
      accountName: 'بانک و خزانه',
      description: desc,
      debit: amt,
      credit: 0,
    },
    {
      accountCode: accAr,
      accountName: 'حساب‌های دریافتنی تجاری (اقساط)',
      description: desc,
      partyName: customerName,
      debit: 0,
      credit: amt,
    },
  ]);

  return {
    id: `j-inst-${contractNumber}-${Date.now()}`,
    docNumber,
    date: txDate,
    description: desc,
    accountCode: accBank,
    accountName: 'بانک و خزانه',
    partyName: customerName,
    costCenter: 'فروش تهران',
    voucherType: 'خزانه‌داری',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: contractNumber,
    lineItems: lines,
  };
}

/* ============================================================================
 * 9. LIVE 12-MONTH ANALYTICS & FINANCIAL RATIOS
 * ============================================================================ */

export interface LiveFinancialRatios {
  currentRatio: number;
  quickRatio: number;
  netMarginPct: number;
  grossMarginPct: number;
  totalRevenueIrr: number;
  totalExpenseIrr: number;
  netProfitIrr: number;
}

export function computeLiveFinancialRatios(trialRows: TrialBalanceRow[]): LiveFinancialRatios {
  const sumDebitsByPrefix = (prefixes: string[]) =>
    trialRows
      .filter((r) => prefixes.some((p) => r.code.startsWith(p)))
      .reduce((s, r) => s + Math.max(0, r.closingDebit - r.closingCredit), 0);
  const sumCreditsByPrefix = (prefixes: string[]) =>
    trialRows
      .filter((r) => prefixes.some((p) => r.code.startsWith(p)))
      .reduce((s, r) => s + Math.max(0, r.closingCredit - r.closingDebit), 0);

  const cashBankAr = sumDebitsByPrefix(['101', '102', '103', '104']);
  const inventoryVal = sumDebitsByPrefix(['105']);
  const currentAssets = cashBankAr + inventoryVal;
  const currentLiabilities = Math.max(1, sumCreditsByPrefix(['301', '302', '305']));

  // Net revenue subtracts contra-revenue debit balances (e.g. 60102 sales returns & discounts)
  const totalRevenueIrr = Math.max(
    0,
    trialRows
      .filter((r) => r.code.startsWith('6'))
      .reduce((s, r) => s + (r.closingCredit - r.closingDebit), 0)
  );
  const cogsIrr = sumDebitsByPrefix(['701']);
  const totalExpenseIrr = sumDebitsByPrefix(['7']);
  const netProfitIrr = totalRevenueIrr - totalExpenseIrr;

  return {
    currentRatio: Number((currentAssets / currentLiabilities).toFixed(2)),
    quickRatio: Number((cashBankAr / currentLiabilities).toFixed(2)),
    netMarginPct:
      totalRevenueIrr > 0 ? Number(((netProfitIrr / totalRevenueIrr) * 100).toFixed(1)) : 0,
    grossMarginPct:
      totalRevenueIrr > 0
        ? Number((((totalRevenueIrr - cogsIrr) / totalRevenueIrr) * 100).toFixed(1))
        : 0,
    totalRevenueIrr,
    totalExpenseIrr,
    netProfitIrr,
  };
}

export function computeLive12MonthAnalytics(params: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  includeDrafts?: boolean;
  dateFrom?: string;
  dateTo?: string;
  accounts?: AccountNode[];
  accountMapping?: AutoAccountMapping;
}): MonthlyAnalyticsPoint[] {
  const {
    journals,
    includeDrafts = true,
    dateFrom,
    dateTo,
    accounts,
    accountMapping,
  } = params;
  const MONTH_NAMES = [
    'فروردین',
    'اردیبهشت',
    'خرداد',
    'تیر',
    'مرداد',
    'شهریور',
    'مهر',
    'آبان',
    'آذر',
    'دی',
    'بهمن',
    'اسفند',
  ];

  const acctLookup = new Map<string, AccountNode>();
  for (const a of accounts ?? []) {
    const c = normalizeDigitsToAscii(a.code || '').trim();
    if (c) acctLookup.set(c, a);
  }
  const findMeta = (code: string): AccountNode | undefined => {
    const direct = acctLookup.get(code);
    if (direct) return direct;
    let cur = code;
    while (cur.length > 1) {
      cur = cur.slice(0, -1);
      const p = acctLookup.get(cur);
      if (p) return p;
    }
    return undefined;
  };
  const salesReturnCode = resolveAccountCode('salesReturn', accountMapping);
  const cogsCode = resolveAccountCode('cogs', accountMapping);
  const cogsPrefix = cogsCode.slice(0, 3);

  // Pure GL-driven 12-month analytics (zero hardcoded synthetic baselines!)
  // Skips opening/closing vouchers so monthly performance remains intact on closed years.
  const glByMonth = new Map<
    number,
    { dr: number; cr: number; sales: number; cogs: number; expense: number }
  >();

  for (const j of journals) {
    if (!includeDrafts && j.status === 'پیش‌نویس') continue;
    if (j.isOpeningEntry || j.isClosingEntry) continue;
    if ((dateFrom || dateTo) && !isDateInShamsiRange(j.date, dateFrom, dateTo)) continue;
    const { month } = parseShamsiParts(j.date);
    const cur = glByMonth.get(month) ?? { dr: 0, cr: 0, sales: 0, cogs: 0, expense: 0 };
    const lines =
      j.lineItems && j.lineItems.length > 0
        ? j.lineItems
        : [
            {
              accountCode: j.accountCode,
              accountName: j.accountName,
              debit: j.debit,
              credit: j.credit,
            },
          ];
    for (const l of lines) {
      const code = normalizeDigitsToAscii(l.accountCode || '').trim();
      const meta = findMeta(code);
      const group = meta?.group;
      const titleNorm = normalizeFuzzyText(meta?.title || (l as { accountName?: string }).accountName || '');
      cur.dr += l.debit || 0;
      cur.cr += l.credit || 0;
      if (group === 'درآمد' || (!group && code.startsWith('6'))) {
        if (
          code === salesReturnCode ||
          (!meta && code.startsWith('60102')) ||
          titleNorm.includes('برگشت از فروش') ||
          titleNorm.includes('تخفیفات نقدی فروش')
        ) {
          cur.sales -= (l.debit || 0) - (l.credit || 0);
        } else {
          cur.sales += (l.credit || 0) - (l.debit || 0);
        }
      } else if (group === 'هزینه' || (!group && code.startsWith('7'))) {
        const isCogs =
          code === cogsCode ||
          code.startsWith(cogsPrefix) ||
          titleNorm.includes('بهای تمام') ||
          titleNorm.includes('cogs');
        if (isCogs) {
          cur.cogs += (l.debit || 0) - (l.credit || 0);
        } else {
          cur.expense += (l.debit || 0) - (l.credit || 0);
        }
      }
    }
    glByMonth.set(month, cur);
  }

  const fromMonth = dateFrom ? parseShamsiParts(dateFrom).month : 1;
  const toMonth = dateTo ? parseShamsiParts(dateTo).month : 12;

  return MONTH_NAMES.map((monthLabel, idx) => {
    const m = idx + 1;
    if (m < fromMonth || m > toMonth) {
      return {
        month: monthLabel,
        debit: 0,
        credit: 0,
        revenue: 0,
        cogs: 0,
        expense: 0,
        netProfit: 0,
      };
    }
    const row = glByMonth.get(m);
    if (!row) {
      return {
        month: monthLabel,
        debit: 0,
        credit: 0,
        revenue: 0,
        cogs: 0,
        expense: 0,
        netProfit: 0,
      };
    }
    const debit = Math.round(row.dr / 1_000_000);
    const credit = Math.round(row.cr / 1_000_000);
    const revenue = Math.round(Math.max(0, row.sales) / 1_000_000);
    const cogs = Math.round(Math.max(0, row.cogs) / 1_000_000);
    const expense = Math.round(Math.max(0, row.expense) / 1_000_000);
    return {
      month: monthLabel,
      debit,
      credit,
      revenue,
      cogs,
      expense,
      netProfit: revenue - cogs - expense,
    };
  });
}

/* ============================================================================
 * 10. REAL DOUBLE-ENTRY OPS, ACCOUNTING INTEGRITY AUDIT & SMART RISK ALERTS
 * ============================================================================ */

export function buildFundTransferJournal(params: {
  fromAccountName: string;
  toAccountName: string;
  amountIrr: number;
  note?: string;
  docNumber: string;
  date?: string;
  fromAccountCode?: string;
  toAccountCode?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry {
  const {
    fromAccountName,
    toAccountName,
    amountIrr,
    note,
    docNumber,
    date,
    accountMapping,
    lockedPeriodUntilShamsi,
  } = params;
  const txDate = date || getTodayShamsi();
  assertValidShamsiDate(txDate, 'انتقال وجه بین‌حسابی');
  assertPeriodUnlocked(txDate, lockedPeriodUntilShamsi, 'انتقال وجه بین‌حسابی');
  const amt = Math.max(0, Math.round(amountIrr));
  const accCash = resolveAccountCode('cash', accountMapping);
  const accPetty = resolveAccountCode('pettyCash', accountMapping);
  const accBank = resolveAccountCode('bank', accountMapping);
  const accPos = resolveAccountCode('pos', accountMapping);
  const parseCodeSuffix = (label: string): string | undefined => {
    const ascii = normalizeDigitsToAscii(label).trim();
    const match = ascii.match(/\((\d{4,12})\)\s*$/);
    return match?.[1];
  };
  const fromCode =
    params.fromAccountCode?.trim() ||
    parseCodeSuffix(fromAccountName) ||
    (fromAccountName.includes('صندوق')
      ? accCash
      : fromAccountName.includes('تنخواه')
      ? accPetty
      : accBank);
  const toCode =
    params.toAccountCode?.trim() ||
    parseCodeSuffix(toAccountName) ||
    (toAccountName.includes('صندوق')
      ? accCash
      : toAccountName.includes('تنخواه')
      ? accPetty
      : accPos);
  const desc = `انتقال وجه بین‌حسابی: ${fromAccountName} ← ${toAccountName}${note ? ` (${note})` : ''}`;
  const { lines, total } = normalizeBalancedLines([
    { accountCode: toCode, accountName: toAccountName, description: desc, debit: amt, credit: 0 },
    { accountCode: fromCode, accountName: fromAccountName, description: desc, debit: 0, credit: amt },
  ]);
  return {
    id: `j-tr-${Date.now()}`,
    docNumber,
    date: txDate,
    description: desc,
    accountCode: toCode,
    accountName: toAccountName,
    voucherType: 'خزانه‌داری',
    costCenter: 'خزانه‌داری',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: `TRF-${String(Date.now()).slice(-4)}`,
    lineItems: lines,
  };
}

export function buildPettyCashJournal(params: {
  fundTitle: string;
  deltaIrr: number;
  reason: string;
  counterAccountCode?: string;
  counterAccountName?: string;
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry {
  const {
    fundTitle,
    deltaIrr,
    reason,
    counterAccountCode,
    counterAccountName,
    docNumber,
    date,
    accountMapping,
    lockedPeriodUntilShamsi,
  } = params;
  const txDate = date || getTodayShamsi();
  assertValidShamsiDate(txDate, 'سند تنخواه‌گردان');
  assertPeriodUnlocked(txDate, lockedPeriodUntilShamsi, 'سند تنخواه‌گردان');
  const accPetty = resolveAccountCode('pettyCash', accountMapping);
  const accBank = resolveAccountCode('bank', accountMapping);
  const accGeneralExp = resolveAccountCode('generalExpense', accountMapping);
  const amt = Math.max(0, Math.round(Math.abs(deltaIrr)));
  const isReplenish = deltaIrr > 0;
  const desc = isReplenish
    ? `شارژ مجدد تنخواه «${fundTitle}»: ${reason}`
    : `ثبت هزینه از تنخواه «${fundTitle}»: ${reason}`;

  const rawLines = isReplenish
    ? [
        { accountCode: accPetty, accountName: `تنخواه‌گردان — ${fundTitle}`, description: desc, debit: amt, credit: 0 },
        {
          accountCode: counterAccountCode?.trim() || accBank,
          accountName: counterAccountName || 'بانک و خزانه',
          description: desc,
          debit: 0,
          credit: amt,
        },
      ]
    : [
        {
          accountCode: counterAccountCode?.trim() || accGeneralExp,
          accountName: counterAccountName || 'هزینه‌های عمومی و اداری',
          description: desc,
          debit: amt,
          credit: 0,
        },
        { accountCode: accPetty, accountName: `تنخواه‌گردان — ${fundTitle}`, description: desc, debit: 0, credit: amt },
      ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-pc-${Date.now()}`,
    docNumber,
    date: txDate,
    description: desc,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    voucherType: 'خزانه‌داری',
    costCenter: 'تنخواه‌گردان',
    debit: total,
    credit: total,
    status: 'قطعی',
    lineItems: lines,
  };
}

export function buildRecurringVoucherJournal(params: {
  title: string;
  accountCode: string;
  accountName: string;
  amountIrr: number;
  costCenter: string;
  counterAccountCode?: string;
  counterAccountName?: string;
  docNumber: string;
  date?: string;
  accounts?: AccountNode[];
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry {
  const {
    title,
    accountCode,
    accountName,
    amountIrr,
    costCenter,
    counterAccountCode,
    counterAccountName,
    docNumber,
    date,
    accounts,
    accountMapping,
    lockedPeriodUntilShamsi,
  } = params;
  const txDate = date || getTodayShamsi();
  assertValidShamsiDate(txDate, 'سند تکرارشونده');
  assertPeriodUnlocked(txDate, lockedPeriodUntilShamsi, 'سند تکرارشونده');
  const accBank = resolveAccountCode('bank', accountMapping);
  const accAp = resolveAccountCode('ap', accountMapping);
  const amt = Math.max(0, Math.round(amountIrr));
  const codeNorm = normalizeDigitsToAscii(accountCode).trim();
  const chartNode = accounts?.find((a) => normalizeDigitsToAscii(a.code).trim() === codeNorm);
  const isRevenue = chartNode ? chartNode.group === 'درآمد' : codeNorm.startsWith('6');
  const isExpense = chartNode ? chartNode.group === 'هزینه' : codeNorm.startsWith('7');
  const desc = `اجرای خودکار سند تکرارشونده: ${title}`;

  const rawLines = isRevenue
    ? [
        {
          accountCode: counterAccountCode?.trim() || accBank,
          accountName: counterAccountName || 'بانک و خزانه',
          description: desc,
          debit: amt,
          credit: 0,
        },
        { accountCode, accountName, description: desc, debit: 0, credit: amt },
      ]
    : [
        { accountCode, accountName, description: desc, debit: amt, credit: 0 },
        {
          accountCode: counterAccountCode?.trim() || (isExpense ? accAp : accBank),
          accountName:
            counterAccountName || (isExpense ? 'حساب‌های پرداختنی تجاری' : 'بانک و خزانه'),
          description: desc,
          debit: 0,
          credit: amt,
        },
      ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-rec-${Date.now()}`,
    docNumber,
    date: txDate,
    description: desc,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    voucherType: 'عمومی',
    costCenter,
    debit: total,
    credit: total,
    status: 'پیش‌نویس',
    lineItems: lines,
  };
}

export function buildDyeLotReworkJournal(params: {
  lotCode: string;
  shadeName: string;
  productName: string;
  weightKg: number;
  reworkCostIrr: number;
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry {
  const {
    lotCode,
    shadeName,
    productName,
    weightKg,
    reworkCostIrr,
    docNumber,
    date,
    accountMapping,
    lockedPeriodUntilShamsi,
  } = params;
  const txDate = date || getTodayShamsi();
  assertValidShamsiDate(txDate, `سند تکرار رنگ لات ${lotCode}`);
  assertPeriodUnlocked(txDate, lockedPeriodUntilShamsi, `سند تکرار رنگ لات ${lotCode}`);
  const accWaste = resolveAccountCode('wasteExpense', accountMapping);
  const accAp = resolveAccountCode('ap', accountMapping);
  const amt = Math.max(0, Math.round(reworkCostIrr));
  const desc = `هزینه تکرار رنگ / ضایعات لات ${lotCode} (${shadeName} — ${productName}، ${toPersianDigits(weightKg)} کیلوگرم)`;
  const { lines, total } = normalizeBalancedLines([
    {
      accountCode: accWaste,
      accountName: 'هزینه ضایعات و اصلاح کیفیت تولید',
      description: desc,
      debit: amt,
      credit: 0,
    },
    {
      accountCode: accAp,
      accountName: 'حساب‌های پرداختنی کارخانه رنگرزی',
      description: desc,
      debit: 0,
      credit: amt,
    },
  ]);
  return {
    id: `j-dye-${lotCode}-${Date.now()}`,
    docNumber,
    date: txDate,
    description: desc,
    accountCode: accWaste,
    accountName: 'هزینه ضایعات و اصلاح کیفیت تولید',
    costCenter: 'تولید و رنگرزی',
    voucherType: 'عمومی',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: `DYE-${lotCode}`,
    lineItems: lines,
  };
}

export interface IntegrityFinding {
  id: string;
  severity: 'error' | 'warning' | 'pass';
  category: string;
  title: string;
  count: number;
  details: string;
  targetTab: 'ledger' | 'invoices' | 'inventory' | 'assets' | 'parties' | 'reports';
  repairAction?: 'upgrade_single_line' | 'sync_fifo_values' | 'renumber_journals';
  affectedRefs?: string[];
}

export interface AccountingIntegrityAuditResult {
  scorePct: number;
  errorCount: number;
  warningCount: number;
  passCount: number;
  findings: IntegrityFinding[];
  unbalancedJournalIds: string[];
  singleLineJournalIds: string[];
  fifoMismatchSkus: string[];
}

export function runAccountingIntegrityAudit(params: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  fifoLayers: FifoCostLayer[];
  cheques: ChequeItem[];
  bankTxs: BankTransaction[];
  parties: PartyRecord[];
}): AccountingIntegrityAuditResult {
  const { journals, invoices, inventory, fifoLayers, cheques, bankTxs, parties } = params;
  const findings: IntegrityFinding[] = [];

  const unbalancedIds: string[] = [];
  const unbalancedRefs: string[] = [];
  for (const j of journals) {
    let dr = j.debit;
    let cr = j.credit;
    if (j.lineItems && j.lineItems.length > 0) {
      dr = j.lineItems.reduce((s, l) => s + Math.round(l.debit), 0);
      cr = j.lineItems.reduce((s, l) => s + Math.round(l.credit), 0);
    }
    if (Math.abs(dr - cr) > 1 || Math.abs(j.debit - j.credit) > 1) {
      unbalancedIds.push(j.id);
      unbalancedRefs.push(j.docNumber);
    }
  }
  findings.push({
    id: 'audit-unbalanced',
    severity: unbalancedIds.length > 0 ? 'error' : 'pass',
    category: 'توازن دفتر روزنامه',
    title: 'کنترل توازن دوطرفه اسناد حسابداری (Dr = Cr)',
    count: unbalancedIds.length,
    details:
      unbalancedIds.length > 0
        ? `اسناد نامتوازن شناسایی شدند: ${unbalancedRefs.slice(0, 5).join('، ')}`
        : `تمامی ${toPersianDigits(journals.length)} سند حسابداری کاملاً متوازن هستند.`,
    targetTab: 'ledger',
    affectedRefs: unbalancedRefs.slice(0, 6),
  });

  const singleLineIds = journals
    .filter((j) => !j.lineItems || j.lineItems.length < 2)
    .map((j) => j.id);
  findings.push({
    id: 'audit-single-line',
    severity: singleLineIds.length > 0 ? 'warning' : 'pass',
    category: 'کیفیت آرتیکل‌ها',
    title: 'اسناد تک‌خطی فاقد آرتیکل مقابل (Counter-Account)',
    count: singleLineIds.length,
    details:
      singleLineIds.length > 0
        ? `${toPersianDigits(singleLineIds.length)} سند قدیمی فقط یک سرفصل دارند و بهتر است به سند دوطرفه کامل ارتقا یابند.`
        : 'تمامی اسناد دارای حداقل دو آرتیکل بدهکار و بستانکار شفاف هستند.',
    targetTab: 'ledger',
    repairAction: singleLineIds.length > 0 ? 'upgrade_single_line' : undefined,
  });

  const seenDoc = new Map<string, number>();
  for (const j of journals) seenDoc.set(j.docNumber, (seenDoc.get(j.docNumber) ?? 0) + 1);
  const dupDocs = Array.from(seenDoc.entries()).filter(([, c]) => c > 1).map(([k]) => k);

  const seenInv = new Map<string, number>();
  for (const inv of invoices) seenInv.set(inv.invoiceNumber, (seenInv.get(inv.invoiceNumber) ?? 0) + 1);
  const dupInvs = Array.from(seenInv.entries()).filter(([, c]) => c > 1).map(([k]) => k);

  const dupTotal = dupDocs.length + dupInvs.length;
  findings.push({
    id: 'audit-duplicates',
    severity: dupTotal > 0 ? 'error' : 'pass',
    category: 'یکتایی شماره اسناد',
    title: 'کشف شماره سند یا شماره فاکتور تکراری',
    count: dupTotal,
    details:
      dupTotal > 0
        ? `موارد تکراری: ${[...dupDocs, ...dupInvs].slice(0, 5).join('، ')}`
        : 'هیچ شماره سند یا فاکتور تکراری در سامانه وجود ندارد.',
    targetTab: dupDocs.length > 0 ? 'ledger' : 'invoices',
    repairAction: dupDocs.length > 0 ? 'renumber_journals' : undefined,
    affectedRefs: [...dupDocs, ...dupInvs].slice(0, 6),
  });

  const draftCount = journals.filter((j) => j.status === 'پیش‌نویس').length;
  findings.push({
    id: 'audit-drafts',
    severity: draftCount > 0 ? 'warning' : 'pass',
    category: 'آمادگی بستن دوره',
    title: 'اسناد پیش‌نویس نیازمند قطعی‌سازی',
    count: draftCount,
    details:
      draftCount > 0
        ? `${toPersianDigits(draftCount)} سند پیش‌نویس هنوز قطعی نشده‌اند و ممکن است در تراز نهایی محاسبه نشوند.`
        : 'تمامی اسناد در وضعیت قطعی قرار دارند.',
    targetTab: 'ledger',
  });

  const fifoMismatchSkus: string[] = [];
  for (const item of inventory) {
    const skuLayers = fifoLayers.filter((l) => l.sku === item.sku && l.remainingQty > 0);
    if (skuLayers.length === 0) continue;
    const layerVal = Math.round(skuLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0));
    if (Math.abs(layerVal - Math.round(item.totalValue)) > 1000) {
      fifoMismatchSkus.push(item.sku);
    }
  }
  findings.push({
    id: 'audit-fifo-drift',
    severity: fifoMismatchSkus.length > 0 ? 'warning' : 'pass',
    category: 'انطباق انبار و FIFO',
    title: 'مغایرت ارزش کاردکس کالا با مجموع لایه‌های FIFO',
    count: fifoMismatchSkus.length,
    details:
      fifoMismatchSkus.length > 0
        ? `کدهای کالا با اختلاف ارزش لایه‌ای: ${fifoMismatchSkus.slice(0, 5).join('، ')}`
        : 'ارزش تمامی کالاها با لایه‌های فعال FIFO منطبق است.',
    targetTab: 'inventory',
    repairAction: fifoMismatchSkus.length > 0 ? 'sync_fifo_values' : undefined,
    affectedRefs: fifoMismatchSkus.slice(0, 6),
  });

  const unreconciledBank = bankTxs.filter((b) => !b.reconciled).length;
  findings.push({
    id: 'audit-bank-recon',
    severity: unreconciledBank > 0 ? 'warning' : 'pass',
    category: 'خزانه‌داری و بانک',
    title: 'تراکنش‌های بانکی تطبیق‌نشده',
    count: unreconciledBank,
    details:
      unreconciledBank > 0
        ? `${toPersianDigits(unreconciledBank)} تراکنش بانکی هنوز با دفتر کل تطبیق داده نشده‌اند.`
        : 'تمام تراکنش‌های بانکی با اسناد حسابداری تطبیق داده شده‌اند.',
    targetTab: 'assets',
  });

  const riskyCheques = cheques.filter(
    (c) => c.status === 'برگشتی' || c.status === 'سررسید نزدیک'
  ).length;
  const overdueInvoices = invoices.filter(
    (i) => i.status !== 'تسویه شده' && i.status !== 'ابطال‌شده' && i.daysOverdue > 0
  ).length;
  findings.push({
    id: 'audit-receivables-cheques',
    severity: riskyCheques + overdueInvoices > 0 ? 'warning' : 'pass',
    category: 'کنترل مطالبات و چک‌ها',
    title: 'چک‌های نزدیک سررسید / برگشتی و فاکتورهای معوق',
    count: riskyCheques + overdueInvoices,
    details:
      riskyCheques + overdueInvoices > 0
        ? `${toPersianDigits(riskyCheques)} فقره چک حساس و ${toPersianDigits(overdueInvoices)} فاکتور سررسیدگذشته ثبت شده است.`
        : 'چک حساس یا فاکتور معوقی وجود ندارد.',
    targetTab: overdueInvoices > 0 ? 'invoices' : 'assets',
  });

  let overCreditCount = 0;
  for (const p of parties) {
    if (p.creditLimit <= 0) continue;
    const openBal = invoices
      .filter((i) => i.partyName === p.name && i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
      .reduce((s, i) => s + i.creditAmount, 0);
    if (openBal > p.creditLimit) overCreditCount += 1;
  }
  findings.push({
    id: 'audit-credit-limit',
    severity: overCreditCount > 0 ? 'warning' : 'pass',
    category: 'سقف اعتبار مشتریان',
    title: 'مشتریان دارای عبور از سقف اعتبار مصوب',
    count: overCreditCount,
    details:
      overCreditCount > 0
        ? `${toPersianDigits(overCreditCount)} طرف‌حساب بدهی باز بیشتر از سقف اعتبار تعریف‌شده دارند.`
        : 'تمامی مشتریان در محدوده مجاز اعتبار خود هستند.',
    targetTab: 'parties',
  });

  const errorCount = findings.filter((f) => f.severity === 'error').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;
  const passCount = findings.filter((f) => f.severity === 'pass').length;
  const scorePct = Math.max(
    0,
    Math.min(100, Math.round(100 - errorCount * 18 - warningCount * 6))
  );

  return {
    scorePct,
    errorCount,
    warningCount,
    passCount,
    findings,
    unbalancedJournalIds: unbalancedIds,
    singleLineJournalIds: singleLineIds,
    fifoMismatchSkus,
  };
}

// One-time legacy migration heuristic for pre-double-entry single-line vouchers; not used for new journals.
export function upgradeLegacySingleLineJournals(journals: JournalEntry[]): {
  nextJournals: JournalEntry[];
  upgradedCount: number;
} {
  let upgradedCount = 0;
  const nextJournals = journals.map((j) => {
    if (j.lineItems && j.lineItems.length >= 2) return j;
    const amt = Math.max(0, Math.round(Math.max(j.debit, j.credit)));
    if (amt <= 0) return j;
    const code = normalizeDigitsToAscii(j.accountCode || '10101');
    const counterCode =
      code.startsWith('10102') || code.startsWith('102')
        ? '10201'
        : code.startsWith('7')
        ? '30101'
        : code.startsWith('6')
        ? '10401'
        : '10201';
    const counterName =
      counterCode === '30101'
        ? 'حساب‌های پرداختنی تجاری'
        : counterCode === '10401'
        ? 'حساب‌های دریافتنی تجاری'
        : 'بانک و خزانه';
    const safeCounterCode = counterCode === code ? '10101' : counterCode;
    const safeCounterName = counterCode === code ? 'صندوق مرکزی' : counterName;

    upgradedCount += 1;
    return {
      ...j,
      debit: amt,
      credit: amt,
      lineItems: [
        {
          accountCode: code,
          accountName: j.accountName,
          partyName: j.partyName,
          description: j.description,
          debit: amt,
          credit: 0,
        },
        {
          accountCode: safeCounterCode,
          accountName: safeCounterName,
          partyName: j.partyName,
          description: `آرتیکل مقابل (${j.description})`,
          debit: 0,
          credit: amt,
        },
      ],
    };
  });

  return { nextJournals, upgradedCount };
}

export function reconcileInventoryValuesFromFifo(
  inventory: InventoryItem[],
  fifoLayers: FifoCostLayer[]
): { nextInventory: InventoryItem[]; repairedCount: number } {
  let repairedCount = 0;
  const nextInventory = inventory.map((item) => {
    const skuLayers = fifoLayers.filter((l) => l.sku === item.sku && l.remainingQty > 0);
    if (skuLayers.length === 0) return item;
    const layerVal = Math.round(skuLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0));
    const firstUnit = skuLayers[0].unitCost;
    if (Math.abs(layerVal - Math.round(item.totalValue)) <= 1000) return item;
    repairedCount += 1;
    return {
      ...item,
      totalValue: layerVal,
      fifoUnitCost: firstUnit,
    };
  });
  return { nextInventory, repairedCount };
}

export interface SmartRiskAlert {
  id: string;
  tone: 'danger' | 'warning' | 'info';
  icon: string;
  title: string;
  detail: string;
  targetTab: 'assets' | 'inventory' | 'parties' | 'invoices' | 'audit';
}

export function computeSmartRiskAlerts(params: {
  cheques: ChequeItem[];
  inventory: InventoryItem[];
  invoices: InvoiceRecord[];
  parties?: PartyRecord[];
  bankTxs?: BankTransaction[];
}): SmartRiskAlert[] {
  const { cheques, inventory, invoices, parties = [], bankTxs = [] } = params;
  const alerts: SmartRiskAlert[] = [];

  const bounced = cheques.filter((c) => c.status === 'برگشتی');
  if (bounced.length > 0) {
    alerts.push({
      id: 'risk-bounced',
      tone: 'danger',
      icon: 'money_off',
      title: `${toPersianDigits(bounced.length)} فقره چک برگشتی فعال`,
      detail: `نیاز به پیگیری حقوقی یا صدور سند برگشت چک (${bounced[0].party})`,
      targetTab: 'assets',
    });
  }

  const nearCheques = cheques.filter((c) => c.status === 'سررسید نزدیک');
  if (nearCheques.length > 0) {
    alerts.push({
      id: 'risk-near-cheques',
      tone: 'warning',
      icon: 'schedule',
      title: `${toPersianDigits(nearCheques.length)} فقره چک در آستانه سررسید`,
      detail: `اولین سررسید: ${nearCheques[0].dueDate} — ${nearCheques[0].party}`,
      targetTab: 'assets',
    });
  }

  const lowStock = inventory.filter((i) => i.qtyOnHand <= i.reorderPoint);
  if (lowStock.length > 0) {
    alerts.push({
      id: 'risk-low-stock',
      tone: 'warning',
      icon: 'inventory_2',
      title: `${toPersianDigits(lowStock.length)} قلم کالا زیر نقطه سفارش`,
      detail: `${lowStock[0].name} (موجودی ${toPersianDigits(lowStock[0].qtyOnHand)} ${lowStock[0].unit})`,
      targetTab: 'inventory',
    });
  }

  const overCreditParties = parties.filter((p) => {
    if (p.creditLimit <= 0) return false;
    const openBal = invoices
      .filter((i) => i.partyName === p.name && i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
      .reduce((s, i) => s + i.creditAmount, 0);
    return openBal > p.creditLimit;
  });
  if (overCreditParties.length > 0) {
    alerts.push({
      id: 'risk-over-credit',
      tone: 'danger',
      icon: 'credit_card_off',
      title: `${toPersianDigits(overCreditParties.length)} مشتری با بدهی بیش از سقف اعتبار`,
      detail: `مشتری اول: ${overCreditParties[0].name}`,
      targetTab: 'parties',
    });
  }

  const overdueInvs = invoices.filter(
    (i) => i.status !== 'تسویه شده' && i.status !== 'ابطال‌شده' && i.daysOverdue > 0
  );
  if (overdueInvs.length > 0) {
    alerts.push({
      id: 'risk-overdue-inv',
      tone: 'info',
      icon: 'receipt_long',
      title: `${toPersianDigits(overdueInvs.length)} فاکتور باز سررسیدگذشته`,
      detail: `بیشترین تاخیر: ${toPersianDigits(Math.max(...overdueInvs.map((i) => i.daysOverdue)))} روز`,
      targetTab: 'invoices',
    });
  }

  const unreconciled = bankTxs.filter((b) => !b.reconciled).length;
  if (unreconciled > 0) {
    alerts.push({
      id: 'risk-bank-unrecon',
      tone: 'info',
      icon: 'account_balance',
      title: `${toPersianDigits(unreconciled)} تراکنش بانکی تطبیق‌نشده`,
      detail: 'برای تطبیق هوشمند و صدور سند کارمزد به بخش خزانه مراجعه کنید.',
      targetTab: 'assets',
    });
  }

  return alerts;
}

export async function hashOperatorPin(pin: string): Promise<string> {
  const clean = normalizeDigitsToAscii(pin).trim();
  if (!clean) return '';
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(`bh-pin-v1:${clean}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < clean.length; i += 1) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fb-${(h >>> 0).toString(16)}`;
}

export function buildCommissionSettlementJournal(params: {
  brokerName: string;
  amountIrr: number;
  ratePct: number;
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry {
  const {
    brokerName,
    amountIrr,
    ratePct,
    docNumber,
    date,
    accountMapping,
    lockedPeriodUntilShamsi,
  } = params;
  const txDate = date || getTodayShamsi();
  assertValidShamsiDate(txDate, 'سند تسویه پورسانت');
  assertPeriodUnlocked(txDate, lockedPeriodUntilShamsi, 'سند تسویه پورسانت');
  const accCommission = resolveAccountCode('commissionExpense', accountMapping);
  const accBank = resolveAccountCode('bank', accountMapping);
  const amt = Math.max(0, Math.round(amountIrr));
  const desc = `تسویه پورسانت فروش واسطه/بازاریاب: ${brokerName} (نرخ ${toPersianDigits(ratePct)}٪)`;
  const { lines, total } = normalizeBalancedLines([
    {
      accountCode: accCommission,
      accountName: 'هزینه پورسانت و کارمزد فروش',
      partyName: brokerName,
      description: desc,
      debit: amt,
      credit: 0,
    },
    {
      accountCode: accBank,
      accountName: 'بانک و خزانه',
      partyName: brokerName,
      description: desc,
      debit: 0,
      credit: amt,
    },
  ]);
  return {
    id: `j-comm-${Date.now()}`,
    docNumber,
    date: txDate,
    description: desc,
    accountCode: accCommission,
    accountName: 'هزینه پورسانت و کارمزد فروش',
    partyName: brokerName,
    costCenter: 'فروش تهران',
    voucherType: 'خزانه‌داری',
    debit: total,
    credit: total,
    status: 'قطعی',
    lineItems: lines,
  };
}

export function buildSubcontractFeeJournal(params: {
  job: {
    orderNumber: string;
    contractorName: string;
    processType: string;
    outputWeightKg: number;
    wagePerKgIrr: number;
  };
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry {
  const { job, docNumber, date, accountMapping, lockedPeriodUntilShamsi } = params;
  const txDate = date || getTodayShamsi();
  assertValidShamsiDate(txDate, `سند کارمزد برون‌سپاری ${job.orderNumber}`);
  assertPeriodUnlocked(txDate, lockedPeriodUntilShamsi, `سند کارمزد برون‌سپاری ${job.orderNumber}`);
  const accSubcontract = resolveAccountCode('subcontractExpense', accountMapping);
  const accAp = resolveAccountCode('ap', accountMapping);
  const amt = Math.max(0, Math.round(job.outputWeightKg * job.wagePerKgIrr));
  const desc = `ثبت هزینه کارمزد برون‌سپاری ${job.orderNumber} (${job.processType} — ${job.contractorName}، ${toPersianDigits(job.outputWeightKg)} ک‌گ)`;
  const { lines, total } = normalizeBalancedLines([
    {
      accountCode: accSubcontract,
      accountName: 'هزینه دستمزد و خدمات تولید کارمزدی',
      partyName: job.contractorName,
      description: desc,
      debit: amt,
      credit: 0,
    },
    {
      accountCode: accAp,
      accountName: 'حساب‌های پرداختنی پیمانکاران',
      partyName: job.contractorName,
      description: desc,
      debit: 0,
      credit: amt,
    },
  ]);
  return {
    id: `j-sub-${job.orderNumber}-${Date.now()}`,
    docNumber,
    date: txDate,
    description: desc,
    accountCode: accSubcontract,
    accountName: 'هزینه دستمزد و خدمات تولید کارمزدی',
    partyName: job.contractorName,
    costCenter: 'تولید و کارمزد',
    voucherType: 'عمومی',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: job.orderNumber,
    lineItems: lines,
  };
}

export function computeLiveCostCenterActuals(
  costCenters: Array<{ id: string; code: string; name: string; monthlyBudgetIrr: number; actualExpenseIrr: number }>,
  journals: JournalEntry[]
): Record<string, { liveExpenseIrr: number; journalCount: number; variancePct: number }> {
  const result: Record<string, { liveExpenseIrr: number; journalCount: number; variancePct: number }> = {};
  for (const cc of costCenters) {
    const keyName = cc.name.trim().toLowerCase();
    const keyCode = cc.code.trim().toLowerCase();
    let expenseSum = 0;
    let journalCount = 0;

    for (const j of journals) {
      const jc = (j.costCenter ?? '').trim().toLowerCase();
      const matched = jc && (jc === keyName || jc === keyCode || jc.includes(keyName) || keyName.includes(jc));
      if (!matched) continue;
      journalCount += 1;
      if (j.lineItems && j.lineItems.length > 0) {
        let lineExp = 0;
        for (const li of j.lineItems) {
          if (li.accountCode.startsWith('7')) {
            lineExp += li.debit - li.credit;
          }
        }
        expenseSum += lineExp > 0 ? lineExp : 0;
      } else if (j.accountCode.startsWith('7')) {
        expenseSum += j.debit - j.credit;
      }
    }

    const liveExpenseIrr = expenseSum > 0 ? Math.round(expenseSum) : Math.max(0, cc.actualExpenseIrr);
    const budget = Math.max(1, cc.monthlyBudgetIrr);
    const variancePct = Math.round(((liveExpenseIrr - budget) / budget) * 100);
    result[cc.id] = { liveExpenseIrr, journalCount, variancePct };
  }
  return result;
}

export function buildAssetDisposalJournal(params: {
  asset: {
    id: string;
    code: string;
    name: string;
    cost: number;
    accumulatedDepreciation: number;
  };
  disposalKind: 'sale' | 'scrap';
  proceedsIrr: number;
  docNumber: string;
  date?: string;
  settlementChannel?: 'bank' | 'cash' | 'receivable';
  buyerPartyName?: string;
  vatRatePct?: number;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): {
  journal: JournalEntry;
  bookValueIrr: number;
  gainLossIrr: number;
  vatAmountIrr: number;
} {
  const {
    asset,
    disposalKind,
    proceedsIrr,
    docNumber,
    date,
    settlementChannel = 'bank',
    buyerPartyName,
    vatRatePct = 0,
    accountMapping,
    lockedPeriodUntilShamsi,
  } = params;
  const txDate = date || getTodayShamsi();
  assertValidShamsiDate(txDate, `واگذاری دارایی ${asset.code}`);
  assertPeriodUnlocked(txDate, lockedPeriodUntilShamsi, `واگذاری دارایی ${asset.code}`);

  const accFixedAssets = resolveAccountCode('fixedAssets', accountMapping);
  const accAccumDep = resolveAccountCode('accumulatedDepreciation', accountMapping);
  const accSettlement =
    settlementChannel === 'cash'
      ? resolveAccountCode('cash', accountMapping)
      : settlementChannel === 'receivable'
      ? resolveAccountCode('ar', accountMapping)
      : resolveAccountCode('bank', accountMapping);
  const accSettlementTitle =
    settlementChannel === 'cash'
      ? 'صندوق مرکزی'
      : settlementChannel === 'receivable'
      ? 'حساب‌های دریافتنی تجاری'
      : 'بانک و خزانه';
  const accGain = resolveAccountCode('assetDisposalGain', accountMapping);
  const accLoss = resolveAccountCode('assetDisposalLoss', accountMapping);
  const accVatSale = resolveAccountCode('vatSale', accountMapping);

  const cost = Math.max(0, Math.round(asset.cost));
  const accum = Math.min(cost, Math.max(0, Math.round(asset.accumulatedDepreciation)));
  const bookValueIrr = cost - accum;
  const proceeds = disposalKind === 'sale' ? Math.max(0, Math.round(proceedsIrr)) : 0;
  const cleanVatRate = disposalKind === 'sale' ? Math.max(0, Number(vatRatePct) || 0) : 0;
  const vatAmountIrr = cleanVatRate > 0 ? Math.round((proceeds * cleanVatRate) / 100) : 0;
  const totalProceedsWithVat = proceeds + vatAmountIrr;
  const gainLossIrr = proceeds - bookValueIrr;

  const desc =
    disposalKind === 'sale'
      ? `فروش و خروج دارایی ثابت ${asset.code} — ${asset.name} (${gainLossIrr >= 0 ? 'سود واگذاری' : 'زیان واگذاری'})`
      : `اسقاط و خارج از رده کردن دارایی ثابت ${asset.code} — ${asset.name}`;

  const rawLines: NonNullable<JournalEntry['lineItems']> = [];
  if (totalProceedsWithVat > 0) {
    rawLines.push({
      accountCode: accSettlement,
      accountName: accSettlementTitle,
      description: desc,
      partyName: buyerPartyName || undefined,
      debit: totalProceedsWithVat,
      credit: 0,
    });
  }
  if (accum > 0) {
    rawLines.push({
      accountCode: accAccumDep,
      accountName: 'استهلاک انباشته دارایی‌های ثابت',
      description: desc,
      debit: accum,
      credit: 0,
    });
  }
  if (gainLossIrr < 0) {
    rawLines.push({
      accountCode: accLoss,
      accountName: 'زیان فروش و اسقاط دارایی‌های ثابت',
      description: desc,
      debit: Math.abs(gainLossIrr),
      credit: 0,
    });
  }
  if (cost > 0) {
    rawLines.push({
      accountCode: accFixedAssets,
      accountName: 'دارایی‌های ثابت مشهود',
      description: desc,
      debit: 0,
      credit: cost,
    });
  }
  if (gainLossIrr > 0) {
    rawLines.push({
      accountCode: accGain,
      accountName: 'سود فروش دارایی‌های ثابت',
      description: desc,
      debit: 0,
      credit: gainLossIrr,
    });
  }
  if (vatAmountIrr > 0) {
    rawLines.push({
      accountCode: accVatSale,
      accountName: 'مالیات بر ارزش افزوده فروش',
      description: `مالیات ارزش افزوده فروش دارایی ${asset.code}`,
      partyName: buyerPartyName || undefined,
      debit: 0,
      credit: vatAmountIrr,
    });
  }

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    bookValueIrr,
    gainLossIrr,
    vatAmountIrr,
    journal: {
      id: `j-disp-${asset.code}-${Date.now()}`,
      docNumber,
      date: txDate,
      description: desc,
      accountCode: accFixedAssets,
      accountName: 'دارایی‌های ثابت مشهود',
      partyName: buyerPartyName || undefined,
      voucherType: 'عمومی',
      debit: total,
      credit: total,
      status: 'قطعی',
      reference: asset.code,
      lineItems: lines,
    },
  };
}

/* ============================================================================
 * SIMPLE DAILY CASHFLOW (RECEIPT / PAYMENT / SHOP EXPENSE) & FRESH STORE SETUP
 * ============================================================================ */

export interface ShopExpenseCategory {
  code: string;
  title: string;
}

export const SHOP_EXPENSE_CATEGORIES: readonly ShopExpenseCategory[] = [
  { code: '70401', title: 'اجاره و شارژ مغازه / انبار' },
  { code: '70201', title: 'کرایه حمل، پیک و باربری' },
  { code: '70301', title: 'حقوق و دستمزد روزمزد' },
  { code: '70404', title: 'قبوض آب، برق، گاز و اینترنت' },
  { code: '70501', title: 'پذیرایی و ملزومات مصرفی' },
  { code: '70901', title: 'تعمیرات، بسته‌بندی و سایر هزینه‌ها' },
];

export interface SimpleCashflowEntryResult {
  journal: JournalEntry;
  newCheque?: ChequeItem;
  newBankTx?: BankTransaction;
  updatedInvoices: InvoiceRecord[];
  settledInvoiceNumbers: string[];
}

export function buildSimpleCashflowEntry(params: {
  input: SimpleCashflowEntryInput;
  docNumber: string;
  invoices: InvoiceRecord[];
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): SimpleCashflowEntryResult {
  const { input, docNumber, invoices, accountMapping, lockedPeriodUntilShamsi } = params;
  const amountIrr = Math.max(0, Math.round(input.amountIrr || 0));
  if (amountIrr <= 0) {
    throw new Error('مبلغ تراکنش باید بزرگ‌تر از صفر باشد.');
  }

  const dateStr = (input.date || getTodayShamsi()).trim();
  assertValidShamsiDate(dateStr, 'تراکنش نقدی روزانه');
  assertPeriodUnlocked(dateStr, lockedPeriodUntilShamsi, 'تراکنش نقدی روزانه');

  const cleanNote = (input.note || '').trim();
  const partyName = (input.partyName || '').trim();
  const bankTitle = (input.bankTitle || input.cashAccountTitle || 'بانک ملت — جاری').trim();
  const cashTitle = (input.cashAccountTitle || 'صندوق مرکزی').trim();

  const effectiveChannel =
    input.kind === 'shop_expense' && input.channel === 'cheque' ? 'bank' : input.channel;

  const treasuryAccountCode =
    effectiveChannel === 'cash'
      ? (input.cashAccountCode || '').trim() || resolveAccountCode('cash', accountMapping)
      : effectiveChannel === 'bank'
      ? (input.cashAccountCode || '').trim() || resolveAccountCode('bank', accountMapping)
      : input.kind === 'receipt_from_party'
      ? resolveAccountCode('chequeReceivable', accountMapping)
      : resolveAccountCode('chequePayable', accountMapping);

  const treasuryAccountName =
    effectiveChannel === 'cash'
      ? cashTitle
      : effectiveChannel === 'bank'
      ? bankTitle
      : input.kind === 'receipt_from_party'
      ? 'اسناد دریافتنی (چک صیادی)'
      : 'اسناد پرداختنی (چک‌های صادره)';

  let journalDesc = '';
  let voucherType: JournalEntry['voucherType'] = 'خزانه‌داری';
  let mainAccountCode = treasuryAccountCode;
  let mainAccountName = treasuryAccountName;
  const rawLines: NonNullable<JournalEntry['lineItems']> = [];

  const accAr = resolveAccountCode('ar', accountMapping);
  const accAp = resolveAccountCode('ap', accountMapping);

  if (input.kind === 'receipt_from_party') {
    const resolvedParty = partyName || 'مشتری مغازه';
    journalDesc =
      cleanNote ||
      `دریافت ${
        effectiveChannel === 'cash' ? 'نقدی' : effectiveChannel === 'bank' ? 'کارتخوان/واریز' : 'چک'
      } از ${resolvedParty}`;
    rawLines.push(
      {
        accountCode: treasuryAccountCode,
        accountName: treasuryAccountName,
        description: journalDesc,
        partyName: resolvedParty,
        debit: amountIrr,
        credit: 0,
      },
      {
        accountCode: accAr,
        accountName: 'حساب‌های دریافتنی تجاری',
        description: `بستانکاری بابت دریافت از ${resolvedParty}`,
        partyName: resolvedParty,
        debit: 0,
        credit: amountIrr,
      }
    );
  } else if (input.kind === 'payment_to_party') {
    const resolvedParty = partyName || 'تأمین‌کننده / طرف‌حساب';
    journalDesc =
      cleanNote ||
      `پرداخت ${
        effectiveChannel === 'cash' ? 'نقدی' : effectiveChannel === 'bank' ? 'کارت به کارت/حواله' : 'چک'
      } به ${resolvedParty}`;
    rawLines.push(
      {
        accountCode: accAp,
        accountName: 'حساب‌های پرداختنی تجاری',
        description: `بدهکاری بابت پرداخت به ${resolvedParty}`,
        partyName: resolvedParty,
        debit: amountIrr,
        credit: 0,
      },
      {
        accountCode: treasuryAccountCode,
        accountName: treasuryAccountName,
        description: journalDesc,
        partyName: resolvedParty,
        debit: 0,
        credit: amountIrr,
      }
    );
  } else {
    voucherType = 'عمومی';
    const catCode = input.expenseCategoryCode || SHOP_EXPENSE_CATEGORIES[0].code;
    const catTitle =
      input.expenseCategoryTitle ||
      SHOP_EXPENSE_CATEGORIES.find((c) => c.code === catCode)?.title ||
      'هزینه‌های جاری مغازه';
    mainAccountCode = catCode;
    mainAccountName = catTitle;
    journalDesc = cleanNote ? `${catTitle} — ${cleanNote}` : catTitle;
    rawLines.push(
      {
        accountCode: catCode,
        accountName: catTitle,
        description: journalDesc,
        partyName: partyName || undefined,
        debit: amountIrr,
        credit: 0,
      },
      {
        accountCode: treasuryAccountCode,
        accountName: treasuryAccountName,
        description: `پرداخت ${effectiveChannel === 'cash' ? 'نقدی از صندوق' : 'از حساب بانکی'} بابت ${catTitle}`,
        debit: 0,
        credit: amountIrr,
      }
    );
  }

  const { lines, total } = normalizeBalancedLines(rawLines);
  const journal: JournalEntry = {
    id: `j-cf-${Date.now()}`,
    docNumber,
    date: dateStr,
    description: journalDesc,
    accountCode: mainAccountCode,
    accountName: mainAccountName,
    partyName: partyName || undefined,
    voucherType,
    debit: total,
    credit: total,
    status: 'قطعی',
    lineItems: lines,
  };

  let newCheque: ChequeItem | undefined;
  if (effectiveChannel === 'cheque' && (input.kind === 'receipt_from_party' || input.kind === 'payment_to_party')) {
    const chkNo = (input.chequeNumber || '').trim() || `CHK-${String(Date.now()).slice(-5)}`;
    const explicitSayadi = normalizeAndValidateSayadiId(input.chequeSayadiId);
    const digitsOnlyChkNo = normalizeDigitsToAscii(chkNo).replace(/[\s\-_]+/g, '');
    newCheque = {
      id: `chk-cf-${Date.now()}`,
      chequeNumber: chkNo,
      sayadiId: explicitSayadi ?? (/^\d{16}$/.test(digitsOnlyChkNo) ? digitsOnlyChkNo : undefined),
      party: partyName || 'طرف‌حساب',
      bank: (input.chequeBank || 'بانک ملت').trim(),
      issueDate: dateStr,
      dueDate: (input.chequeDueDate || dateStr).trim(),
      reason: journalDesc,
      amount: amountIrr,
      type: input.kind === 'receipt_from_party' ? 'دریافتنی' : 'پرداختنی',
      status: input.kind === 'receipt_from_party' ? 'نزد صندوق' : 'در جریان',
    };
  }

  let newBankTx: BankTransaction | undefined;
  if (effectiveChannel === 'bank') {
    newBankTx = {
      id: `btx-cf-${Date.now()}`,
      date: dateStr,
      bankName: bankTitle,
      description: journalDesc,
      amount: amountIrr,
      type: input.kind === 'receipt_from_party' ? 'واریز' : 'برداشت',
      reconciled: true,
      matchedDocNumber: docNumber,
    };
  }

  const settledInvoiceNumbers: string[] = [];
  let updatedInvoices = invoices;
  if (
    input.autoSettleOpenInvoices &&
    partyName &&
    (input.kind === 'receipt_from_party' || input.kind === 'payment_to_party')
  ) {
    const normParty = normalizeFuzzyText(partyName);
    let remainingIrr = amountIrr;
    const targetTypes: InvoiceRecord['invoiceType'][] =
      input.kind === 'receipt_from_party'
        ? ['sale', 'purchase_return']
        : ['purchase', 'sale_return'];

    updatedInvoices = invoices.map((inv) => {
      if (
        remainingIrr <= 0 ||
        !targetTypes.includes(inv.invoiceType) ||
        inv.status === 'ابطال‌شده' ||
        inv.status === 'تسویه شده' ||
        inv.creditAmount <= 0
      ) {
        return inv;
      }
      if (normalizeFuzzyText(inv.partyName) !== normParty) {
        return inv;
      }
      const applyIrr = Math.min(remainingIrr, inv.creditAmount);
      remainingIrr -= applyIrr;
      const nextPaid = inv.paidAmount + applyIrr;
      const nextCredit = Math.max(0, inv.amount - nextPaid);
      settledInvoiceNumbers.push(inv.invoiceNumber);
      return {
        ...inv,
        paidAmount: nextPaid,
        creditAmount: nextCredit,
        status: nextCredit === 0 ? 'تسویه شده' : 'تایید شده',
      };
    });
  }

  return {
    journal,
    newCheque,
    newBankTx,
    updatedInvoices,
    settledInvoiceNumbers,
  };
}

export interface FreshStoreOpeningResult {
  openingJournal: JournalEntry | null;
  cashAccounts: CashAccountRecord[];
  keptInventory: InventoryItem[];
  keptParties: PartyRecord[];
}

// Seed/initial opening defaults only for brand-new fresh workspaces.
export function buildFreshStoreOpeningData(params: {
  setup: FreshStoreSetupInput;
  existingInventory: InventoryItem[];
  existingParties: PartyRecord[];
  date?: string;
}): FreshStoreOpeningResult {
  const { setup, existingInventory, existingParties, date } = params;
  const effectiveDate = (date || `${normalizeDigitsToAscii(setup.fiscalYear) || '1404'}/01/01`).trim();

  const cashIrr = Math.max(0, Math.round(setup.cashOpeningIrr || 0));
  const bankIrr = Math.max(0, Math.round(setup.bankOpeningIrr || 0));
  const posIrr = Math.max(0, Math.round(setup.posOpeningIrr || 0));

  const cashAccounts: CashAccountRecord[] = [
    {
      id: 'ca-cash-main',
      code: '10101',
      title: 'صندوق مرکزی فروشگاه',
      kind: 'cashbox',
      openingBalanceIrr: cashIrr,
      active: true,
    },
    {
      id: 'ca-bank-main',
      code: '10201',
      title: 'حساب بانکی اصلی فروشگاه',
      kind: 'bank',
      bankName: 'بانک اصلی',
      openingBalanceIrr: bankIrr,
      active: true,
    },
    {
      id: 'ca-pos-shop',
      code: '10202',
      title: 'کارت‌خوان پیشخوان مغازه (POS)',
      kind: 'pos',
      bankName: 'پایانه فروش',
      openingBalanceIrr: posIrr,
      active: true,
    },
  ];

  const keptInventory = setup.keepInventory ? existingInventory : [];
  const keptParties = setup.keepParties ? existingParties : [];

  const rawLines: NonNullable<JournalEntry['lineItems']> = [];
  if (cashIrr > 0) {
    rawLines.push({
      accountCode: '10101',
      accountName: 'صندوق مرکزی فروشگاه',
      description: 'موجودی نقدی اول دوره صندوق',
      debit: cashIrr,
      credit: 0,
    });
  }
  if (bankIrr > 0) {
    rawLines.push({
      accountCode: '10201',
      accountName: 'حساب بانکی اصلی فروشگاه',
      description: 'موجودی اول دوره حساب بانکی',
      debit: bankIrr,
      credit: 0,
    });
  }
  if (posIrr > 0) {
    rawLines.push({
      accountCode: '10202',
      accountName: 'کارت‌خوان پیشخوان مغازه (POS)',
      description: 'مانده اول دوره کارت‌خوان',
      debit: posIrr,
      credit: 0,
    });
  }
  for (const item of keptInventory) {
    const val = Math.round(item.totalValue || item.qtyOnHand * item.fifoUnitCost || 0);
    if (val > 0) {
      rawLines.push({
        accountCode: '10501',
        accountName: 'موجودی کالا',
        description: `موجودی اول دوره ${item.name} (${item.sku})`,
        debit: val,
        credit: 0,
      });
    }
  }
  for (const party of keptParties) {
    const bal = Math.round(party.openingBalance || 0);
    if (bal !== 0) {
      rawLines.push({
        accountCode: bal > 0 ? '10401' : '30101',
        accountName: bal > 0 ? 'حساب‌های دریافتنی تجاری' : 'حساب‌های پرداختنی تجاری',
        description: `مانده اول دوره ${party.name}`,
        partyName: party.name,
        debit: bal > 0 ? bal : 0,
        credit: bal < 0 ? Math.abs(bal) : 0,
      });
    }
  }

  const diff = rawLines.reduce((s, l) => s + l.debit - l.credit, 0);
  if (diff !== 0) {
    rawLines.push({
      accountCode: '50101',
      accountName: 'سرمایه اول دوره',
      description: 'تراز حساب سرمایه اول دوره مغازه',
      debit: diff < 0 ? Math.abs(diff) : 0,
      credit: diff > 0 ? diff : 0,
    });
  }

  let openingJournal: JournalEntry | null = null;
  if (rawLines.length > 0) {
    const { lines, total } = normalizeBalancedLines(rawLines);
    openingJournal = {
      id: `j-fresh-open-${Date.now()}`,
      docNumber: `OPEN-${normalizeDigitsToAscii(setup.fiscalYear) || '1404'}-001`,
      date: effectiveDate,
      description: `سند افتتاحیه شروع کار واقعی — ${setup.companyName.trim() || 'مغازه'}`,
      accountCode: '50101',
      accountName: 'سرمایه اول دوره',
      costCenter: 'افتتاحیه',
      voucherType: 'عمومی',
      debit: total,
      credit: total,
      status: 'قطعی',
      lineItems: lines,
    };
  }

  return {
    openingJournal,
    cashAccounts,
    keptInventory,
    keptParties,
  };
}

export function buildChequeReminderMessage(params: {
  cheque: ChequeItem;
  currencyUnit: CurrencyUnit;
  companyName: string;
}): string {
  const { cheque, currencyUnit, companyName } = params;
  const amountLabel = formatMoney(cheque.amount, currencyUnit);
  const directionLabel = cheque.type === 'دریافتنی' ? 'در وجه' : 'به نام';
  return [
    `با سلام و احترام (${companyName})`,
    `یادآوری سررسید چک ${cheque.type === 'دریافتنی' ? 'شما' : ''} به شماره ${toPersianDigits(cheque.chequeNumber)} (${cheque.bank})`,
    `مبلغ: ${amountLabel}`,
    `تاریخ سررسید: ${toPersianDigits(cheque.dueDate)} (${directionLabel} ${cheque.party})`,
    cheque.sayadiId ? `شناسه صیادی: ${toPersianDigits(cheque.sayadiId)}` : '',
    `با تشکر از همکاری شما`,
  ]
    .filter(Boolean)
    .join('\n');
}

