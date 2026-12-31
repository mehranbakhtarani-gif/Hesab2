import {
  formatMoney,
  getTodayShamsi,
  toPersianDigits,
} from '../domain/accountingData';
import type {
  ChequeItem,
  CurrencyUnit,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  NavTab,
  PartyRecord,
} from '../domain/types';

export type DebtReminderTone = 'friendly' | 'polite' | 'formal';

export interface MorningBriefingData {
  todayShamsi: string;
  liquidCashIrr: number;
  receivableChequesDueSoon: ChequeItem[];
  payableChequesDueSoon: ChequeItem[];
  overdueInvoices: InvoiceRecord[];
  lowStockItems: InventoryItem[];
  totalOverdueIrr: number;
  totalPayableDueIrr: number;
  headline: string;
  healthTone: 'safe' | 'warning' | 'danger';
}

export interface DebtReminderCandidate {
  partyName: string;
  partyPhone: string;
  overdueAmountIrr: number;
  openInvoiceNumbers: string[];
  maxDaysOverdue: number;
  bouncedChequesCount: number;
  reliabilityLabel: 'خوش‌حساب' | 'نیازمند پیگیری' | 'پرریسک';
}

export interface CashflowWindowForecast {
  days: 30 | 60;
  inflowChequesIrr: number;
  inflowInvoicesIrr: number;
  outflowChequesIrr: number;
  outflowInvoicesIrr: number;
  projectedCashIrr: number;
  netDeltaIrr: number;
  hasShortfall: boolean;
  shortfallIrr: number;
  recommendation: string;
}

export interface CashflowForecastReport {
  todayShamsi: string;
  currentCashIrr: number;
  window30: CashflowWindowForecast;
  window60: CashflowWindowForecast;
}

export interface RestockSuggestion {
  sku: string;
  name: string;
  warehouse: string;
  unit: string;
  qtyOnHand: number;
  reorderPoint: number;
  dailyVelocity: number;
  estimatedDaysLeft: number | null;
  suggestedOrderQty: number;
  estimatedCostIrr: number;
  urgency: 'critical' | 'soon' | 'watch';
}

export interface SlowMoverItem {
  sku: string;
  name: string;
  qtyOnHand: number;
  unit: string;
  tiedCapitalIrr: number;
  soldQtyRecent: number;
}

export interface RestockPlanReport {
  urgentOrders: RestockSuggestion[];
  slowMovers: SlowMoverItem[];
  totalEstimatedOrderCostIrr: number;
}

export interface CustomerProfitabilityRow {
  partyName: string;
  invoiceCount: number;
  totalSalesIrr: number;
  totalDiscountIrr: number;
  discountRatePct: number;
  openReceivableIrr: number;
  maxDaysOverdue: number;
  segment: 'vip' | 'margin_squeeze' | 'regular';
}

export interface ProductProfitabilityRow {
  sku: string;
  name: string;
  soldQty: number;
  revenueIrr: number;
  estimatedCostIrr: number;
  grossProfitIrr: number;
  marginPct: number;
}

export interface ProfitabilityReport {
  topCustomers: CustomerProfitabilityRow[];
  squeezeCustomers: CustomerProfitabilityRow[];
  topProducts: ProductProfitabilityRow[];
  dormantCustomers: string[];
}

export interface PreCloseAnomaly {
  id: string;
  severity: 'high' | 'medium' | 'low';
  category: 'duplicate' | 'sayadi' | 'price_spike' | 'expense_spike' | 'draft';
  title: string;
  detail: string;
  navigateTab: NavTab;
}

export interface ParsedChatVoucherAction {
  kind: 'receipt' | 'expense';
  title: string;
  description: string;
  partyName?: string;
  amountIrr: number;
  dateShamsi: string;
  accountDebitCode: string;
  accountDebitName: string;
  accountCreditCode: string;
  accountCreditName: string;
  summaryLines: string[];
}

export interface BusinessSearchAnswer {
  matched: boolean;
  reply: string;
  actions?: {
    type: 'navigate';
    module: NavTab;
    label: string;
  }[];
  pendingVoucher?: ParsedChatVoucherAction;
}

export interface SupplierPriceQuote {
  partyName: string;
  lastUnitPriceIrr: number;
  avgUnitPriceIrr: number;
  lastDate: string;
  totalQty: number;
  orderCount: number;
}

export interface SupplierNegotiationItem {
  sku: string;
  name: string;
  unit: string;
  minUnitPriceIrr: number;
  maxUnitPriceIrr: number;
  avgUnitPriceIrr: number;
  lastUnitPriceIrr: number;
  lastSupplierName: string;
  bestSupplierName: string;
  spreadPct: number;
  targetPriceIrr: number;
  potentialSavingPct: number;
  suppliers: SupplierPriceQuote[];
  negotiationTip: string;
}

export interface CollectionCallItem {
  partyName: string;
  partyPhone: string;
  totalAmountIrr: number;
  invoiceAmountIrr: number;
  chequeAmountIrr: number;
  bouncedChequesCount: number;
  dueChequesCount: number;
  maxDaysOverdue: number;
  urgency: 'فوری' | 'اولویت بالا' | 'یادآوری ملایم';
  priorityScore: number;
  suggestedTone: DebtReminderTone;
  reasons: string[];
  openInvoiceNumbers: string[];
}

export interface SlowMoverBundleOffer {
  sku: string;
  name: string;
  unit: string;
  qtyOnHand: number;
  tiedCapitalIrr: number;
  unitCostIrr: number;
  salePriceIrr: number;
  marginPct: number;
  breakEvenMaxDiscountPct: number;
  recommendedDiscountPct: number;
  minSafeUnitPriceIrr: number;
  recommendedUnitPriceIrr: number;
  bundlePartnerName: string | null;
  bundlePartnerSku: string | null;
  offerSummary: string;
}

export interface WeeklyComparisonMetric {
  label: string;
  currentIrr: number;
  previousIrr: number;
  deltaIrr: number;
  deltaPct: number | null;
  goodWhenUp: boolean;
}

export interface WeeklyComparisonReport {
  todayShamsi: string;
  currentWeekStart: string;
  previousWeekStart: string;
  sales: WeeklyComparisonMetric;
  collections: WeeklyComparisonMetric;
  expenses: WeeklyComparisonMetric;
  currentInvoiceCount: number;
  previousInvoiceCount: number;
  summary: string;
  tone: 'good' | 'warning' | 'neutral';
}

export interface CustomerBehaviorShift {
  partyName: string;
  partyPhone: string;
  severity: 'high' | 'medium';
  shiftKind: 'order_drop' | 'payment_delay' | 'both';
  daysSinceLastOrder: number | null;
  avgGapDays: number | null;
  maxDaysOverdue: number;
  overdueAmountIrr: number;
  bouncedChequesCount: number;
  historicalOrdersCount: number;
  totalHistoricalSalesIrr: number;
  headline: string;
  suggestedAction: string;
}

const PERSIAN_DIGITS_MAP: Record<string, string> = {
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

function toAsciiDigits(raw: string): string {
  return String(raw || '').replace(/[۰-۹٠-٩]/g, (ch) => PERSIAN_DIGITS_MAP[ch] ?? ch);
}

/**
 * Converts a Jalali YYYY/MM/DD string to an approximate sequential day index
 * suitable for relative day differences (exact within year/month boundaries).
 */
export function shamsiToDayIndex(raw?: string): number | null {
  if (!raw) return null;
  const clean = toAsciiDigits(raw).trim().replace(/-/g, '/');
  const m = clean.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const daysBeforeMonth =
    mo <= 6 ? (mo - 1) * 31 : 6 * 31 + (mo - 7) * 30;
  return y * 365 + Math.floor(y / 4) + daysBeforeMonth + d;
}

export function diffShamsiDays(fromShamsi: string, toShamsi: string): number | null {
  const a = shamsiToDayIndex(fromShamsi);
  const b = shamsiToDayIndex(toShamsi);
  if (a === null || b === null) return null;
  return b - a;
}

function isFinalJournal(j: JournalEntry): boolean {
  return j.status === 'قطعی';
}

export function computeLiquidCashIrr(journals: JournalEntry[]): number {
  let cash = 0;
  for (const j of journals) {
    if (!isFinalJournal(j)) continue;
    const lines = j.lineItems && j.lineItems.length > 0
      ? j.lineItems
      : [{ accountCode: j.accountCode, debit: j.debit, credit: 0 }];
    for (const li of lines) {
      const code = String(li.accountCode || '');
      if (code.startsWith('101') || code.startsWith('102')) {
        cash += (li.debit || 0) - (li.credit || 0);
      }
    }
  }
  return Math.round(cash);
}

const OPEN_CHEQUE_STATUSES = new Set<ChequeItem['status']>([
  'نزد صندوق',
  'سررسید نزدیک',
  'در جریان',
]);

/* 1. Morning CEO Briefing */
export function buildMorningBriefing(params: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  todayShamsi?: string;
}): MorningBriefingData {
  const today = params.todayShamsi || getTodayShamsi();
  const liquidCashIrr = computeLiquidCashIrr(params.journals);

  const receivableChequesDueSoon: ChequeItem[] = [];
  const payableChequesDueSoon: ChequeItem[] = [];
  for (const ch of params.cheques) {
    if (!OPEN_CHEQUE_STATUSES.has(ch.status)) continue;
    const diff = diffShamsiDays(today, ch.dueDate);
    const isUrgent = ch.status === 'سررسید نزدیک' || (diff !== null && diff <= 7);
    if (!isUrgent) continue;
    if (ch.type === 'دریافتنی') receivableChequesDueSoon.push(ch);
    else payableChequesDueSoon.push(ch);
  }

  const overdueInvoices = params.invoices
    .filter(
      (i) =>
        i.invoiceType === 'sale' &&
        i.status !== 'ابطال‌شده' &&
        i.status !== 'تسویه شده' &&
        i.creditAmount > 0 &&
        i.daysOverdue > 0
    )
    .sort((a, b) => b.creditAmount - a.creditAmount);

  const lowStockItems = params.inventory
    .filter((it) => it.qtyOnHand <= it.reorderPoint)
    .sort((a, b) => a.qtyOnHand - b.qtyOnHand);

  const totalOverdueIrr = overdueInvoices.reduce((s, i) => s + i.creditAmount, 0);
  const totalPayableDueIrr = payableChequesDueSoon.reduce((s, c) => s + c.amount, 0);

  const healthTone: MorningBriefingData['healthTone'] =
    liquidCashIrr < totalPayableDueIrr && totalPayableDueIrr > 0
      ? 'danger'
      : overdueInvoices.length > 0 || lowStockItems.length > 0 || payableChequesDueSoon.length > 0
        ? 'warning'
        : 'safe';

  const headline =
    healthTone === 'danger'
      ? 'هشدار فوری نقدینگی: موجودی نقد کمتر از چک‌های پرداختی ۷ روز آینده است.'
      : healthTone === 'warning'
        ? 'امروز چند مورد پیگیری چک، وصول مطالبات یا شارژ انبار نیاز به توجه شما دارد.'
        : 'وضعیت امروز کسب‌وکار متعادل و بدون هشدار فوری است.';

  return {
    todayShamsi: today,
    liquidCashIrr,
    receivableChequesDueSoon,
    payableChequesDueSoon,
    overdueInvoices,
    lowStockItems,
    totalOverdueIrr,
    totalPayableDueIrr,
    headline,
    healthTone,
  };
}

/* 2. Smart Debt Reminder Composer with Tone Picker */
export function getDebtReminderCandidates(
  invoices: InvoiceRecord[],
  cheques: ChequeItem[],
  parties: PartyRecord[]
): DebtReminderCandidate[] {
  const map = new Map<string, DebtReminderCandidate>();
  const partyByName = new Map(parties.map((p) => [p.name.trim(), p]));

  for (const inv of invoices) {
    if (inv.invoiceType !== 'sale' || inv.status === 'ابطال‌شده' || inv.creditAmount <= 0) {
      continue;
    }
    const key = inv.partyName.trim();
    if (!key) continue;
    const p = partyByName.get(key);
    const cur = map.get(key) ?? {
      partyName: key,
      partyPhone: inv.partyPhone || p?.phone || '',
      overdueAmountIrr: 0,
      openInvoiceNumbers: [],
      maxDaysOverdue: 0,
      bouncedChequesCount: 0,
      reliabilityLabel: 'خوش‌حساب' as const,
    };
    cur.overdueAmountIrr += inv.creditAmount;
    if (!cur.openInvoiceNumbers.includes(inv.invoiceNumber)) {
      cur.openInvoiceNumbers.push(inv.invoiceNumber);
    }
    if (inv.daysOverdue > cur.maxDaysOverdue) {
      cur.maxDaysOverdue = inv.daysOverdue;
    }
    map.set(key, cur);
  }

  for (const ch of cheques) {
    if (ch.type !== 'دریافتنی' || ch.status !== 'برگشتی') continue;
    const key = ch.party.trim();
    const cur = map.get(key);
    if (cur) cur.bouncedChequesCount += 1;
  }

  return Array.from(map.values())
    .map((row): DebtReminderCandidate => ({
      ...row,
      reliabilityLabel:
        row.bouncedChequesCount > 0 || row.maxDaysOverdue >= 30
          ? 'پرریسک'
          : row.maxDaysOverdue >= 7
            ? 'نیازمند پیگیری'
            : 'خوش‌حساب',
    }))
    .sort((a, b) => b.overdueAmountIrr - a.overdueAmountIrr);
}

export function buildSmartDebtReminder(
  candidate: DebtReminderCandidate,
  tone: DebtReminderTone,
  currencyUnit: CurrencyUnit,
  companyName?: string
): string {
  const amtText = formatMoney(candidate.overdueAmountIrr, currencyUnit);
  const invList = candidate.openInvoiceNumbers.slice(0, 3).join('، ');
  const sender = companyName?.trim() || 'واحد مالی';
  const overduePart =
    candidate.maxDaysOverdue > 0
      ? ` (${toPersianDigits(candidate.maxDaysOverdue)} روز از سررسید گذشته)`
      : '';

  if (tone === 'friendly') {
    return `سلام ${candidate.partyName} عزیز، امیدواریم کارها عالی پیش بره. جهت یادآوری دوستانه، مانده حساب فاکتورهای ${invList} به مبلغ ${amtText}${overduePart} باز مونده. ممنون می‌شیم هر وقت فرصت داشتید برای تسویه یا هماهنگی زمانش بهمون خبر بدید. با تشکر — ${sender}`;
  }
  if (tone === 'formal') {
    const bouncedNote =
      candidate.bouncedChequesCount > 0
        ? ` همچنین ${toPersianDigits(candidate.bouncedChequesCount)} فقره چک برگشتی در سوابق ثبت شده است.`
        : '';
    return `با سلام و احترام، به استحضار می‌رساند مانده بدهی قطعی ${candidate.partyName} بابت فاکتور(های) شماره ${invList} جمعاً به مبلغ ${amtText}${overduePart} تاکنون تسویه نشده است.${bouncedNote} خواهشمند است حداکثر ظرف ۴۸ ساعت آینده نسبت به واریز مبلغ و ارسال رسید اقدام فرمایید. با تقدیم احترام — ${sender}`;
  }
  return `با سلام و وقت بخیر خدمت ${candidate.partyName}، یادآور می‌شویم مانده فاکتور(های) شماره ${invList} به مبلغ ${amtText}${overduePart} در حساب‌های باز ثبت است. سپاسگزار می‌شویم در صورت واریز رسید را ارسال فرمایید یا زمان تسویه را اعلام کنید. با احترام — ${sender}`;
}

/* 3. 30 & 60-Day Cashflow Forecast */
export function buildCashflowForecast(params: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  todayShamsi?: string;
}): CashflowForecastReport {
  const today = params.todayShamsi || getTodayShamsi();
  const currentCashIrr = computeLiquidCashIrr(params.journals);

  const computeWindow = (days: 30 | 60): CashflowWindowForecast => {
    let inflowChequesIrr = 0;
    let outflowChequesIrr = 0;
    for (const ch of params.cheques) {
      if (!OPEN_CHEQUE_STATUSES.has(ch.status)) continue;
      const diff = diffShamsiDays(today, ch.dueDate);
      if (diff !== null && diff <= days) {
        if (ch.type === 'دریافتنی') inflowChequesIrr += ch.amount;
        else outflowChequesIrr += ch.amount;
      }
    }

    let inflowInvoicesIrr = 0;
    let outflowInvoicesIrr = 0;
    for (const inv of params.invoices) {
      if (inv.status === 'ابطال‌شده' || inv.status === 'تسویه شده' || inv.creditAmount <= 0) {
        continue;
      }
      const diff = diffShamsiDays(today, inv.dueDate);
      const dueInWindow = inv.daysOverdue > 0 || (diff !== null && diff <= days);
      if (!dueInWindow) continue;
      if (inv.invoiceType === 'sale') inflowInvoicesIrr += inv.creditAmount;
      else if (inv.invoiceType === 'purchase') outflowInvoicesIrr += inv.creditAmount;
    }

    const netDeltaIrr =
      inflowChequesIrr + inflowInvoicesIrr - outflowChequesIrr - outflowInvoicesIrr;
    const projectedCashIrr = currentCashIrr + netDeltaIrr;
    const cashAfterPayablesOnly = currentCashIrr + inflowChequesIrr - outflowChequesIrr;
    const hasShortfall = projectedCashIrr < 0 || cashAfterPayablesOnly < 0;
    const shortfallIrr = hasShortfall
      ? Math.max(
          projectedCashIrr < 0 ? Math.abs(projectedCashIrr) : 0,
          cashAfterPayablesOnly < 0 ? Math.abs(cashAfterPayablesOnly) : 0
        )
      : 0;

    let recommendation = `جریان نقدی ${toPersianDigits(days)} روز آینده با حاشیه امن پیش‌بینی می‌شود.`;
    if (projectedCashIrr < 0) {
      recommendation = `احتمال کسری نقدینگی در ${toPersianDigits(days)} روز آینده وجود دارد؛ وصول سریع فاکتورهای فروش باز یا جابه‌جایی سررسید پرداخت‌ها را در اولویت بگذارید.`;
    } else if (cashAfterPayablesOnly < 0) {
      recommendation = `بدون وصول فاکتورهای فروش نسیه، چک‌های پرداختی ${toPersianDigits(days)} روز آینده از نقدینگی فعلی بیشتر است. پیگیری بدهکاران را زودتر شروع کنید.`;
    }

    return {
      days,
      inflowChequesIrr,
      inflowInvoicesIrr,
      outflowChequesIrr,
      outflowInvoicesIrr,
      projectedCashIrr,
      netDeltaIrr,
      hasShortfall,
      shortfallIrr,
      recommendation,
    };
  };

  return {
    todayShamsi: today,
    currentCashIrr,
    window30: computeWindow(30),
    window60: computeWindow(60),
  };
}

/* 4. Smart Restock & Slow-Mover Advisor */
export function buildSmartRestockPlan(params: {
  inventory: InventoryItem[];
  invoices: InvoiceRecord[];
  lookbackDays?: number;
}): RestockPlanReport {
  const lookbackDays = params.lookbackDays ?? 90;
  const soldQtyBySku = new Map<string, number>();

  for (const inv of params.invoices) {
    if (inv.invoiceType !== 'sale' || inv.status === 'ابطال‌شده') continue;
    for (const item of inv.items || []) {
      const prev = soldQtyBySku.get(item.sku) ?? 0;
      soldQtyBySku.set(item.sku, prev + (item.quantity || 0));
    }
  }

  const urgentOrders: RestockSuggestion[] = [];
  const slowMovers: SlowMoverItem[] = [];

  for (const it of params.inventory) {
    const soldQty = soldQtyBySku.get(it.sku) ?? 0;
    const dailyVelocity = soldQty > 0 ? Math.round((soldQty / lookbackDays) * 100) / 100 : 0;
    const estimatedDaysLeft =
      dailyVelocity > 0 ? Math.max(0, Math.round(it.qtyOnHand / dailyVelocity)) : null;

    const belowReorder = it.qtyOnHand <= it.reorderPoint;
    const runningOutSoon = estimatedDaysLeft !== null && estimatedDaysLeft <= 21;

    if (belowReorder || runningOutSoon) {
      const targetStock =
        it.maxStockLevel && it.maxStockLevel > it.reorderPoint
          ? it.maxStockLevel
          : Math.max(it.reorderPoint * 2, Math.ceil(dailyVelocity * 30), 10);
      const suggestedOrderQty = Math.max(1, Math.ceil(targetStock - it.qtyOnHand));
      const unitCost = it.purchasePrice || it.fifoUnitCost || 0;
      const urgency: RestockSuggestion['urgency'] =
        it.qtyOnHand <= 0 || (estimatedDaysLeft !== null && estimatedDaysLeft <= 7)
          ? 'critical'
          : belowReorder || (estimatedDaysLeft !== null && estimatedDaysLeft <= 14)
            ? 'soon'
            : 'watch';

      urgentOrders.push({
        sku: it.sku,
        name: it.name,
        warehouse: it.warehouse,
        unit: it.unit,
        qtyOnHand: it.qtyOnHand,
        reorderPoint: it.reorderPoint,
        dailyVelocity,
        estimatedDaysLeft,
        suggestedOrderQty,
        estimatedCostIrr: Math.round(suggestedOrderQty * unitCost),
        urgency,
      });
    } else if (it.qtyOnHand > it.reorderPoint && soldQty === 0) {
      slowMovers.push({
        sku: it.sku,
        name: it.name,
        qtyOnHand: it.qtyOnHand,
        unit: it.unit,
        tiedCapitalIrr: Math.round(it.qtyOnHand * (it.fifoUnitCost || it.purchasePrice || 0)),
        soldQtyRecent: soldQty,
      });
    }
  }

  const urgencyRank: Record<RestockSuggestion['urgency'], number> = {
    critical: 0,
    soon: 1,
    watch: 2,
  };
  urgentOrders.sort((a, b) => urgencyRank[a.urgency] - urgencyRank[b.urgency]);
  slowMovers.sort((a, b) => b.tiedCapitalIrr - a.tiedCapitalIrr);

  return {
    urgentOrders,
    slowMovers,
    totalEstimatedOrderCostIrr: urgentOrders.reduce((s, o) => s + o.estimatedCostIrr, 0),
  };
}

/* 6. Customer & Product Profitability Advisor */
export function buildProfitabilityInsights(params: {
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  parties: PartyRecord[];
  todayShamsi?: string;
}): ProfitabilityReport {
  const today = params.todayShamsi || getTodayShamsi();
  const invCostBySku = new Map(
    params.inventory.map((it) => [it.sku, it.fifoUnitCost || it.purchasePrice || 0])
  );

  const custMap = new Map<
    string,
    {
      invoiceCount: number;
      totalSalesIrr: number;
      totalDiscountIrr: number;
      openReceivableIrr: number;
      maxDaysOverdue: number;
      lastSaleDate: string;
    }
  >();

  const prodMap = new Map<
    string,
    { name: string; soldQty: number; revenueIrr: number; estimatedCostIrr: number }
  >();

  for (const inv of params.invoices) {
    if (inv.invoiceType !== 'sale' || inv.status === 'ابطال‌شده') continue;
    const key = inv.partyName.trim();
    if (key) {
      const c = custMap.get(key) ?? {
        invoiceCount: 0,
        totalSalesIrr: 0,
        totalDiscountIrr: 0,
        openReceivableIrr: 0,
        maxDaysOverdue: 0,
        lastSaleDate: inv.date,
      };
      c.invoiceCount += 1;
      c.totalSalesIrr += inv.amount || 0;
      c.totalDiscountIrr += inv.discountAmount || 0;
      c.openReceivableIrr += inv.creditAmount || 0;
      if (inv.daysOverdue > c.maxDaysOverdue) c.maxDaysOverdue = inv.daysOverdue;
      if ((shamsiToDayIndex(inv.date) ?? 0) > (shamsiToDayIndex(c.lastSaleDate) ?? 0)) {
        c.lastSaleDate = inv.date;
      }
      custMap.set(key, c);
    }

    for (const item of inv.items || []) {
      const p = prodMap.get(item.sku) ?? {
        name: item.productName,
        soldQty: 0,
        revenueIrr: 0,
        estimatedCostIrr: 0,
      };
      const qty = item.quantity || 0;
      const lineRev = Math.max(0, (item.unitPrice || 0) * qty * (1 - (item.discountPct || 0) / 100));
      const unitCost = invCostBySku.get(item.sku) ?? 0;
      p.soldQty += qty;
      p.revenueIrr += lineRev;
      p.estimatedCostIrr += unitCost * qty;
      prodMap.set(item.sku, p);
    }
  }

  const allCustomers: CustomerProfitabilityRow[] = Array.from(custMap.entries()).map(
    ([partyName, v]) => {
      const gross = v.totalSalesIrr + v.totalDiscountIrr;
      const discountRatePct =
        gross > 0 ? Math.round((v.totalDiscountIrr / gross) * 1000) / 10 : 0;
      const segment: CustomerProfitabilityRow['segment'] =
        discountRatePct >= 8 || v.maxDaysOverdue >= 30
          ? 'margin_squeeze'
          : v.totalSalesIrr > 0
            ? 'vip'
            : 'regular';
      return {
        partyName,
        invoiceCount: v.invoiceCount,
        totalSalesIrr: Math.round(v.totalSalesIrr),
        totalDiscountIrr: Math.round(v.totalDiscountIrr),
        discountRatePct,
        openReceivableIrr: Math.round(v.openReceivableIrr),
        maxDaysOverdue: v.maxDaysOverdue,
        segment,
      };
    }
  );

  const topCustomers = [...allCustomers]
    .sort((a, b) => b.totalSalesIrr - a.totalSalesIrr)
    .slice(0, 5);

  const squeezeCustomers = allCustomers
    .filter((c) => c.segment === 'margin_squeeze')
    .sort((a, b) => b.discountRatePct - a.discountRatePct || b.maxDaysOverdue - a.maxDaysOverdue)
    .slice(0, 5);

  const topProducts: ProductProfitabilityRow[] = Array.from(prodMap.entries())
    .map(([sku, p]) => {
      const grossProfitIrr = Math.round(p.revenueIrr - p.estimatedCostIrr);
      const marginPct =
        p.revenueIrr > 0 ? Math.round((grossProfitIrr / p.revenueIrr) * 1000) / 10 : 0;
      return {
        sku,
        name: p.name,
        soldQty: p.soldQty,
        revenueIrr: Math.round(p.revenueIrr),
        estimatedCostIrr: Math.round(p.estimatedCostIrr),
        grossProfitIrr,
        marginPct,
      };
    })
    .sort((a, b) => b.grossProfitIrr - a.grossProfitIrr)
    .slice(0, 6);

  const dormantCustomers = params.parties
    .filter((p) => p.partyType === 'customer' || p.partyType === 'both')
    .filter((p) => {
      const stats = custMap.get(p.name.trim());
      if (!stats) return true;
      const diff = diffShamsiDays(stats.lastSaleDate, today);
      return diff !== null && diff >= 60;
    })
    .map((p) => p.name)
    .slice(0, 6);

  return { topCustomers, squeezeCustomers, topProducts, dormantCustomers };
}

/* 7. Pre-Close Anomaly Scanner */
export function detectPreCloseAnomalies(params: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  currencyUnit: CurrencyUnit;
}): PreCloseAnomaly[] {
  const anomalies: PreCloseAnomaly[] = [];

  // Duplicate invoice detector
  const dupGroups = new Map<string, InvoiceRecord[]>();
  for (const inv of params.invoices) {
    if (inv.status === 'ابطال‌شده') continue;
    const key = `${inv.partyName.trim()}|${inv.date.trim()}|${Math.round(inv.amount)}`;
    const list = dupGroups.get(key) ?? [];
    list.push(inv);
    dupGroups.set(key, list);
  }
  for (const list of dupGroups.values()) {
    if (list.length > 1) {
      anomalies.push({
        id: `dup-${list[0].id}`,
        severity: 'high',
        category: 'duplicate',
        title: `احتمال ثبت تکراری فاکتور (${toPersianDigits(list.length)} مورد)`,
        detail: `${list[0].partyName} در تاریخ ${toPersianDigits(list[0].date)} به مبلغ ${formatMoney(list[0].amount, params.currencyUnit)} (${list.map((x) => x.invoiceNumber).join('، ')})`,
        navigateTab: 'invoices',
      });
    }
  }

  // Cheques missing valid 16-digit Sayadi ID
  const missingSayadi = params.cheques.filter((c) => {
    if (c.status === 'باطل شده' || c.status === 'پاس شده') return false;
    const clean = toAsciiDigits(c.sayadiId || '').replace(/\D/g, '');
    return clean.length !== 16;
  });
  if (missingSayadi.length > 0) {
    anomalies.push({
      id: 'sayadi-missing',
      severity: 'medium',
      category: 'sayadi',
      title: `${toPersianDigits(missingSayadi.length)} چک فعال بدون شناسه صیادی ۱۶ رقمی معتبر`,
      detail: missingSayadi
        .slice(0, 3)
        .map((c) => `${c.chequeNumber} (${c.party})`)
        .join('، '),
      navigateTab: 'assets',
    });
  }

  // Purchase price spikes (>15%)
  const purchasePricesBySku = new Map<string, { name: string; prices: number[] }>();
  for (const inv of params.invoices) {
    if (inv.invoiceType !== 'purchase' || inv.status === 'ابطال‌شده') continue;
    for (const item of inv.items || []) {
      if (!item.unitPrice || item.unitPrice <= 0) continue;
      const entry = purchasePricesBySku.get(item.sku) ?? { name: item.productName, prices: [] };
      entry.prices.push(item.unitPrice);
      purchasePricesBySku.set(item.sku, entry);
    }
  }
  for (const [sku, info] of purchasePricesBySku.entries()) {
    if (info.prices.length < 2) continue;
    const minP = Math.min(...info.prices);
    const maxP = Math.max(...info.prices);
    if (minP > 0 && (maxP - minP) / minP >= 0.15) {
      const jumpPct = Math.round(((maxP - minP) / minP) * 100);
      anomalies.push({
        id: `spike-${sku}`,
        severity: 'medium',
        category: 'price_spike',
        title: `جهش ${toPersianDigits(jumpPct)}٪ قیمت خرید «${info.name}»`,
        detail: `از ${formatMoney(minP, params.currencyUnit)} تا ${formatMoney(maxP, params.currencyUnit)} در فاکتورهای خرید`,
        navigateTab: 'inventory',
      });
    }
  }

  // Unusual expense spike (> 2.5x average expense)
  const expenseEntries = params.journals.filter(
    (j) =>
      (String(j.accountCode || '').startsWith('7') || j.description.includes('هزینه')) &&
      j.debit > 0
  );
  if (expenseEntries.length >= 3) {
    const avg = expenseEntries.reduce((s, j) => s + j.debit, 0) / expenseEntries.length;
    const outliers = expenseEntries.filter((j) => j.debit > avg * 2.5).slice(0, 2);
    for (const out of outliers) {
      anomalies.push({
        id: `exp-${out.id}`,
        severity: 'medium',
        category: 'expense_spike',
        title: `هزینه غیرمعمول: ${out.description.slice(0, 42)}`,
        detail: `مبلغ ${formatMoney(out.debit, params.currencyUnit)} (بیش از ۲.۵ برابر میانگین هزینه‌ها)`,
        navigateTab: 'ledger',
      });
    }
  }

  // Draft journals pending before closing
  const drafts = params.journals.filter((j) => j.status === 'پیش‌نویس');
  if (drafts.length > 0) {
    anomalies.push({
      id: 'drafts-open',
      severity: 'low',
      category: 'draft',
      title: `${toPersianDigits(drafts.length)} سند حسابداری پیش‌نویس منتظر قطعی‌شدن`,
      detail: 'پیش از بستن ماه یا گزارش مالیاتی بهتر است اسناد پیش‌نویس بررسی و قطعی شوند.',
      navigateTab: 'ledger',
    });
  }

  return anomalies;
}

/* 5. Action Confirmation Card Parser (Receipt / Expense from chat) */
function extractPersianAmountIrr(rawQuery: string): number | null {
  const q = toAsciiDigits(rawQuery).replace(/,/g, '').replace(/٬/g, '');
  const m = q.match(/(\d+(?:\.\d+)?)\s*(میلیارد|میلیون|هزار)?\s*(تومان|تومن|ریال)/);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const scale = m[2] === 'میلیارد' ? 1_000_000_000 : m[2] === 'میلیون' ? 1_000_000 : m[2] === 'هزار' ? 1_000 : 1;
  const unitFactor = m[3] === 'ریال' ? 1 : 10;
  return Math.round(num * scale * unitFactor);
}

export function parseChatVoucherAction(
  query: string,
  parties: PartyRecord[],
  currencyUnit: CurrencyUnit
): ParsedChatVoucherAction | null {
  const q = query.trim();
  const amountIrr = extractPersianAmountIrr(q);
  if (!amountIrr) return null;

  const today = getTodayShamsi();
  const matchedParty = parties.find((p) => p.name.trim() && q.includes(p.name.trim()));
  const useBank = /بانک|کارتخوان|کارت|حواله|پایا|ساتنا|شبا/.test(q);
  const cashCode = useBank ? '10201' : '10101';
  const cashName = useBank ? 'بانک عملیاتی' : 'صندوق مرکزی';

  // Receipt action
  if (/(دریافت|رسید|واریز از|وصول از)/.test(q) && /(ثبت|آماده|بزن|بنویس|ایجاد|کن)/.test(q)) {
    const partyLabel = matchedParty?.name || (() => {
      const m = q.match(/از\s+([^\d]+?)(?:\s+به|\s+در|\s+بابت|$)/);
      return m ? m[1].trim() : 'مشتری';
    })();
    const desc = `دریافت وجه از ${partyLabel} به ${cashName} (ثبت از طریق دستیار هوشمند)`;
    return {
      kind: 'receipt',
      title: `پیش‌نویس سند دریافت وجه`,
      description: desc,
      partyName: partyLabel,
      amountIrr,
      dateShamsi: today,
      accountDebitCode: cashCode,
      accountDebitName: cashName,
      accountCreditCode: '10401',
      accountCreditName: 'حساب‌های دریافتنی تجاری',
      summaryLines: [
        `طرف‌حساب: ${partyLabel}`,
        `مبلغ: ${formatMoney(amountIrr, currencyUnit)}`,
        `مسیر: بدهکار ${cashName} (${cashCode}) / بستانکار دریافتنی تجاری (10401)`,
      ],
    };
  }

  // Expense action
  if (/(هزینه|کرایه|اجاره|قبض|پرداخت)/.test(q) && /(ثبت|آماده|بزن|بنویس|ایجاد|کن)/.test(q) && !/فروش|خرید/.test(q)) {
    const descClean = q
      .replace(/(ثبت|آماده کن|آماده|بزن|بنویس|ایجاد کن|کن)/g, '')
      .trim();
    const desc = descClean || 'هزینه عملیاتی ثبت‌شده از طریق دستیار هوشمند';
    return {
      kind: 'expense',
      title: `پیش‌نویس سند هزینه`,
      description: desc,
      amountIrr,
      dateShamsi: today,
      accountDebitCode: '70201',
      accountDebitName: 'هزینه‌های عمومی و عملیاتی',
      accountCreditCode: cashCode,
      accountCreditName: cashName,
      summaryLines: [
        `شرح: ${desc.slice(0, 60)}`,
        `مبلغ: ${formatMoney(amountIrr, currencyUnit)}`,
        `مسیر: بدهکار هزینه‌های عمومی (70201) / بستانکار ${cashName} (${cashCode})`,
      ],
    };
  }

  return null;
}

/* 8. Natural-Language Offline Business Search */
export function answerBusinessSearchQuery(params: {
  query: string;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  currencyUnit: CurrencyUnit;
  companyName?: string;
}): BusinessSearchAnswer {
  const q = params.query.trim();
  const { journals, invoices, inventory, cheques, parties, currencyUnit } = params;

  // Check actionable voucher confirmation cards first
  const pendingVoucher = parseChatVoucherAction(q, parties, currencyUnit);
  if (pendingVoucher) {
    return {
      matched: true,
      reply: `کارت تأیید «${pendingVoucher.title}» آماده شد. پیش از ثبت در دفتر کل، اطلاعات زیر را بررسی و تأیید کنید:`,
      pendingVoucher,
    };
  }

  // Morning briefing
  if (/(گزارش صبحگاهی|امروز چه خبر|خلاصه امروز|وضعیت امروز)/.test(q)) {
    const b = buildMorningBriefing({ journals, invoices, inventory, cheques });
    return {
      matched: true,
      reply: [
        `گزارش صبحگاهی (${toPersianDigits(b.todayShamsi)}):`,
        b.headline,
        `• نقدینگی فعلی: ${formatMoney(b.liquidCashIrr, currencyUnit)}`,
        `• چک‌های پرداختی ۷ روز آینده: ${toPersianDigits(b.payableChequesDueSoon.length)} فقره (${formatMoney(b.totalPayableDueIrr, currencyUnit)})`,
        `• چک‌های دریافتی ۷ روز آینده: ${toPersianDigits(b.receivableChequesDueSoon.length)} فقره`,
        `• فاکتورهای معوق نیازمند پیگیری: ${toPersianDigits(b.overdueInvoices.length)} فاکتور (${formatMoney(b.totalOverdueIrr, currencyUnit)})`,
        `• کالاهای در آستانه اتمام: ${toPersianDigits(b.lowStockItems.length)} قلم`,
      ].join('\n'),
      actions: [
        { type: 'navigate', module: 'assets', label: 'چک‌ها و خزانه' },
        { type: 'navigate', module: 'invoices', label: 'پیگیری فاکتورها' },
        { type: 'navigate', module: 'inventory', label: 'شارژ انبار' },
      ],
    };
  }

  // Cashflow forecast
  if (/(پیش.?بینی نقدینگی|۳۰ روز آینده|30 روز آینده|۶۰ روز آینده|60 روز آینده|کسری نقدینگی)/.test(q)) {
    const f = buildCashflowForecast({ journals, invoices, cheques });
    return {
      matched: true,
      reply: [
        `پیش‌بینی نقدینگی از امروز (${toPersianDigits(f.todayShamsi)}):`,
        `• نقدینگی فعلی (صندوق و بانک): ${formatMoney(f.currentCashIrr, currencyUnit)}`,
        `• پیش‌بینی ۳۰ روزه: ${formatMoney(f.window30.projectedCashIrr, currencyUnit)} (چک دریافتی: ${formatMoney(f.window30.inflowChequesIrr, currencyUnit)} / چک پرداختی: ${formatMoney(f.window30.outflowChequesIrr, currencyUnit)})`,
        `• پیش‌بینی ۶۰ روزه: ${formatMoney(f.window60.projectedCashIrr, currencyUnit)}`,
        `توصیه: ${f.window30.recommendation}`,
      ].join('\n'),
      actions: [
        { type: 'navigate', module: 'assets', label: 'مدیریت چک‌ها' },
        { type: 'navigate', module: 'reports', label: 'گزارش‌های مالی' },
      ],
    };
  }

  // Restock & slow movers
  if (/(چی بخرم|سفارش انبار|شارژ انبار|کالاهای راکد|پیشنهاد خرید)/.test(q)) {
    const r = buildSmartRestockPlan({ inventory, invoices });
    const topOrders = r.urgentOrders.slice(0, 4);
    const lines = [
      topOrders.length > 0
        ? `پیشنهاد خرید هوشمند (${toPersianDigits(r.urgentOrders.length)} قلم نیازمند شارژ):`
        : 'همه کالاها فعلاً بالاتر از نقطه سفارش هستند.',
      ...topOrders.map(
        (o) =>
          `• ${o.name}: موجودی ${toPersianDigits(o.qtyOnHand)} ${o.unit} — پیشنهاد سفارش: ${toPersianDigits(o.suggestedOrderQty)} ${o.unit} (حدود ${formatMoney(o.estimatedCostIrr, currencyUnit)})`
      ),
    ];
    if (r.slowMovers.length > 0) {
      lines.push(
        `• کالاهای بدون فروش اخیر (راکد): ${r.slowMovers.slice(0, 3).map((s) => s.name).join('، ')}`
      );
    }
    return {
      matched: true,
      reply: lines.join('\n'),
      actions: [{ type: 'navigate', module: 'inventory', label: 'رفتن به انبار و سفارش' }],
    };
  }

  // Pre-close anomalies
  if (/(اشتباهات ماه|قبل از بستن|بستن ماه|تکراری|خطای صیادی|هزینه غیرمعمول|ناهنجاری)/.test(q)) {
    const list = detectPreCloseAnomalies({ journals, invoices, cheques, currencyUnit });
    if (list.length === 0) {
      return {
        matched: true,
        reply: 'بررسی قبل از بستن ماه انجام شد: هیچ فاکتور تکراری، چک بدون صیادی، جهش قیمت خرید یا هزینه غیرمعمولی پیدا نشد.',
      };
    }
    return {
      matched: true,
      reply: [
        `یافته‌های هوشمند قبل از بستن ماه (${toPersianDigits(list.length)} مورد):`,
        ...list.slice(0, 5).map((a) => `• ${a.title} — ${a.detail}`),
      ].join('\n'),
      actions: [
        { type: 'navigate', module: list[0].navigateTab, label: 'بررسی مورد اول' },
      ],
    };
  }

  // Smart debt reminder message
  if (/(پیام بدهی|پیامک وصول|چه پیامی بفرستم|یادآوری بدهی)/.test(q)) {
    const candidates = getDebtReminderCandidates(invoices, cheques, parties);
    const chosen =
      candidates.find((c) => q.includes(c.partyName)) ?? candidates[0];
    if (!chosen) {
      return {
        matched: true,
        reply: 'در حال حاضر هیچ مشتری با فاکتور فروش باز برای ارسال پیام یادآوری وجود ندارد.',
      };
    }
    const tone: DebtReminderTone = /رسمی/.test(q) ? 'formal' : /دوستانه/.test(q) ? 'friendly' : 'polite';
    const msg = buildSmartDebtReminder(chosen, tone, currencyUnit, params.companyName);
    return {
      matched: true,
      reply: `متن پیشنهادی (${tone === 'formal' ? 'رسمی' : tone === 'friendly' ? 'دوستانه' : 'محترمانه'}) برای «${chosen.partyName}» (${chosen.reliabilityLabel}):\n\n${msg}`,
      actions: [{ type: 'navigate', module: 'parties', label: 'طرف‌حساب‌ها' }],
    };
  }

  // Profitability & dormant customers
  if (/(پرسودترین|سودآورترین|مشتری.{0,8}سودآور|مشتری.{0,12}خرید نکرد)/.test(q)) {
    const p = buildProfitabilityInsights({ invoices, inventory, parties });
    if (/خرید نکرد/.test(q)) {
      return {
        matched: true,
        reply:
          p.dormantCustomers.length > 0
            ? `مشتریانی که بیش از ۶۰ روز خرید ثبت‌شده ندارند (${toPersianDigits(p.dormantCustomers.length)} مورد):\n• ${p.dormantCustomers.join('\n• ')}`
            : 'همه مشتریان فعال شما طی ۶۰ روز اخیر خرید داشته‌اند.',
        actions: [{ type: 'navigate', module: 'parties', label: 'مشاهده طرف‌حساب‌ها' }],
      };
    }
    return {
      matched: true,
      reply: [
        'تحلیل سودآوری مشتریان و کالاها:',
        ...(p.topCustomers.slice(0, 3).map(
          (c) => `• مشتری برتر: ${c.partyName} — فروش ${formatMoney(c.totalSalesIrr, currencyUnit)} (تخفیف: ${toPersianDigits(c.discountRatePct)}٪)`
        )),
        ...(p.topProducts.slice(0, 3).map(
          (pr) => `• کالای پرسود: ${pr.name} — سود ناخالص حدود ${formatMoney(pr.grossProfitIrr, currencyUnit)} (${toPersianDigits(pr.marginPct)}٪)`
        )),
      ].join('\n'),
      actions: [{ type: 'navigate', module: 'reports', label: 'گزارش‌های تحلیلی' }],
    };
  }

  // Largest expense query
  if (/(بیشترین هزینه|بزرگ.?ترین هزینه)/.test(q)) {
    const exps = journals
      .filter(
        (j) =>
          j.status === 'قطعی' &&
          (String(j.accountCode || '').startsWith('7') || j.description.includes('هزینه')) &&
          j.debit > 0
      )
      .sort((a, b) => b.debit - a.debit)
      .slice(0, 3);
    if (exps.length === 0) {
      return { matched: true, reply: 'هنوز سند هزینه فعالی در دفتر کل ثبت نشده است.' };
    }
    return {
      matched: true,
      reply: [
        'بیشترین هزینه‌های ثبت‌شده:',
        ...exps.map(
          (e) => `• ${e.description} (${toPersianDigits(e.date)}): ${formatMoney(e.debit, currencyUnit)}`
        ),
      ].join('\n'),
      actions: [{ type: 'navigate', module: 'ledger', label: 'دفتر کل' }],
    };
  }

  // Weekly comparison (this week vs last week)
  if (/(این هفته|هفته قبل|هفته گذشته|مقایسه هفتگی|گزارش هفتگی)/.test(q)) {
    const w = buildWeeklyComparisonReport({ journals, invoices });
    const fmtDelta = (pct: number | null) =>
      pct === null ? 'بدون مبنای هفته قبل' : `${pct >= 0 ? '+' : ''}${toPersianDigits(pct)}٪`;
    return {
      matched: true,
      reply: [
        `گزارش مقایسه هفتگی (${toPersianDigits(w.todayShamsi)}):`,
        `• فروش این هفته: ${formatMoney(w.sales.currentIrr, currencyUnit)} (هفته قبل: ${formatMoney(w.sales.previousIrr, currencyUnit)} | ${fmtDelta(w.sales.deltaPct)})`,
        `• وصول نقدی/بانکی: ${formatMoney(w.collections.currentIrr, currencyUnit)} (هفته قبل: ${formatMoney(w.collections.previousIrr, currencyUnit)} | ${fmtDelta(w.collections.deltaPct)})`,
        `• هزینه‌ها: ${formatMoney(w.expenses.currentIrr, currencyUnit)} (هفته قبل: ${formatMoney(w.expenses.previousIrr, currencyUnit)} | ${fmtDelta(w.expenses.deltaPct)})`,
        `جمع‌بندی: ${w.summary}`,
      ].join('\n'),
      actions: [{ type: 'navigate', module: 'reports', label: 'گزارش‌های مالی' }],
    };
  }

  // Weekly/daily collection call planner
  if (/(برنامه تماس|لیست تماس|اولویت وصول|امروز به کی زنگ|برنامه وصول)/.test(q)) {
    const calls = buildCollectionCallPlan({ invoices, cheques, parties });
    if (calls.length === 0) {
      return {
        matched: true,
        reply: 'در حال حاضر هیچ تماس وصول فوری برای فاکتور معوق یا چک نزدیک سررسید وجود ندارد.',
      };
    }
    return {
      matched: true,
      reply: [
        `فهرست اولویت‌بندی‌شده تماس‌های وصول (${toPersianDigits(calls.length)} مورد):`,
        ...calls.slice(0, 5).map(
          (c, i) =>
            `${toPersianDigits(i + 1)}. ${c.partyName} [${c.urgency}] — ${formatMoney(c.totalAmountIrr, currencyUnit)} (${c.reasons.join('، ')})`
        ),
      ].join('\n'),
      actions: [
        { type: 'navigate', module: 'assets', label: 'چک‌ها و خزانه' },
        { type: 'navigate', module: 'parties', label: 'طرف‌حساب‌ها' },
      ],
    };
  }

  // Supplier negotiation & price comparison
  if (/(مذاکره|چانه|تأمین.?کننده|تامین.?کننده|مقایسه قیمت خرید|ارزان.?ترین خرید)/.test(q)) {
    const list = buildSupplierNegotiationInsights({ invoices, inventory, currencyUnit });
    if (list.length === 0) {
      return {
        matched: true,
        reply: 'برای مقایسه نرخ خرید تأمین‌کننده‌ها حداقل یک فاکتور خرید دارای اقلام کالا لازم است.',
      };
    }
    return {
      matched: true,
      reply: [
        `پیشنهاد مذاکره با تأمین‌کننده‌ها (${toPersianDigits(list.length)} کالا):`,
        ...list.slice(0, 4).map(
          (s) =>
            `• ${s.name}: بهترین نرخ ${formatMoney(s.minUnitPriceIrr, currencyUnit)} (${s.bestSupplierName}) | قیمت هدف مذاکره: ${formatMoney(s.targetPriceIrr, currencyUnit)}`
        ),
      ].join('\n'),
      actions: [{ type: 'navigate', module: 'invoices', label: 'فاکتورهای خرید' }],
    };
  }

  // Slow-mover discount & bundle offers
  if (/(تخفیف.*راکد|باندل|پیشنهاد تخفیف|فروش.*راکد|سربه.?سر|سر.?به.?سر)/.test(q)) {
    const offers = buildSlowMoverDiscountAndBundlePlan({ inventory, invoices, currencyUnit });
    if (offers.length === 0) {
      return {
        matched: true,
        reply: 'کالای راکد با موجودی فعال برای پیشنهاد تخفیف یا باندل پیدا نشد.',
      };
    }
    return {
      matched: true,
      reply: [
        `پیشنهاد تخفیف بی‌ضرر و باندل برای کالاهای راکد:`,
        ...offers.slice(0, 4).map(
          (o) =>
            `• ${o.name}: تخفیف پیشنهادی ${toPersianDigits(o.recommendedDiscountPct)}٪ (حداکثر سربه‌سر: ${toPersianDigits(o.breakEvenMaxDiscountPct)}٪)${o.bundlePartnerName ? ` + باندل با «${o.bundlePartnerName}»` : ''}`
        ),
      ].join('\n'),
      actions: [{ type: 'navigate', module: 'inventory', label: 'انبار و قیمت‌گذاری' }],
    };
  }

  // Customer behavior shift warnings
  if (/(تغییر رفتار|کم.?سفارش|ریزش مشتری|مشتری.{0,12}دیرپرداخت|مشتری.{0,12}بدحساب شد)/.test(q)) {
    const shifts = detectCustomerBehaviorShifts({ invoices, cheques, parties });
    if (shifts.length === 0) {
      return {
        matched: true,
        reply: 'تغییر رفتار نگران‌کننده‌ای در الگوی خرید یا پرداخت مشتریان قدیمی دیده نشد.',
      };
    }
    return {
      matched: true,
      reply: [
        `هشدار تغییر رفتار مشتریان خوش‌حساب (${toPersianDigits(shifts.length)} مورد):`,
        ...shifts.slice(0, 4).map((sh) => `• ${sh.partyName}: ${sh.headline} — ${sh.suggestedAction}`),
      ].join('\n'),
      actions: [{ type: 'navigate', module: 'parties', label: 'طرف‌حساب‌ها' }],
    };
  }

  // Purchase total from specific party
  const partyMatch = parties.find((p) => p.name.trim() && q.includes(p.name.trim()));
  if (partyMatch && /خرید/.test(q)) {
    const totalPurchase = invoices
      .filter(
        (i) =>
          i.invoiceType === 'purchase' &&
          i.status !== 'ابطال‌شده' &&
          i.partyName.trim() === partyMatch.name.trim()
      )
      .reduce((s, i) => s + (i.amount || 0), 0);
    return {
      matched: true,
      reply: `جمع کل خریدهای ثبت‌شده از «${partyMatch.name}»: ${formatMoney(totalPurchase, currencyUnit)}`,
      actions: [{ type: 'navigate', module: 'invoices', label: 'مشاهده فاکتورها' }],
    };
  }

  return { matched: false, reply: '' };
}

/* 9. Supplier Negotiation & Historical Price Comparison */
export function buildSupplierNegotiationInsights(params: {
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  currencyUnit: CurrencyUnit;
}): SupplierNegotiationItem[] {
  const unitBySku = new Map<string, string>();
  for (const invItem of params.inventory) {
    if (invItem.sku) unitBySku.set(invItem.sku, invItem.unit || 'عدد');
  }

  interface AggProduct {
    sku: string;
    name: string;
    unit: string;
    bySupplier: Map<
      string,
      {
        sumPriceWeighted: number;
        totalQty: number;
        orderCount: number;
        lastDate: string;
        lastDayIdx: number;
        lastUnitPriceIrr: number;
      }
    >;
    minP: number;
    maxP: number;
    sumWeighted: number;
    totalQty: number;
    lastDate: string;
    lastDayIdx: number;
    lastUnitPriceIrr: number;
    lastSupplierName: string;
    bestSupplierName: string;
  }

  const products = new Map<string, AggProduct>();

  for (const inv of params.invoices) {
    if (inv.invoiceType !== 'purchase' || inv.status === 'ابطال‌شده') continue;
    const supplier = inv.partyName.trim() || 'تأمین‌کننده نامشخص';
    const dayIdx = shamsiToDayIndex(inv.date) ?? 0;

    for (const item of inv.items || []) {
      const price = Number(item.unitPrice) || 0;
      const qty = Number(item.quantity) || 0;
      if (price <= 0 || qty <= 0) continue;
      const key = (item.sku || item.productName || '').trim();
      if (!key) continue;

      const cur: AggProduct = products.get(key) ?? {
        sku: item.sku || key,
        name: item.productName || item.sku || key,
        unit: item.unit || unitBySku.get(item.sku) || 'عدد',
        bySupplier: new Map(),
        minP: price,
        maxP: price,
        sumWeighted: 0,
        totalQty: 0,
        lastDate: inv.date,
        lastDayIdx: dayIdx,
        lastUnitPriceIrr: price,
        lastSupplierName: supplier,
        bestSupplierName: supplier,
      };

      if (price < cur.minP) {
        cur.minP = price;
        cur.bestSupplierName = supplier;
      }
      if (price > cur.maxP) cur.maxP = price;
      cur.sumWeighted += price * qty;
      cur.totalQty += qty;

      if (dayIdx >= cur.lastDayIdx) {
        cur.lastDayIdx = dayIdx;
        cur.lastDate = inv.date;
        cur.lastUnitPriceIrr = price;
        cur.lastSupplierName = supplier;
      }

      const sup = cur.bySupplier.get(supplier) ?? {
        sumPriceWeighted: 0,
        totalQty: 0,
        orderCount: 0,
        lastDate: inv.date,
        lastDayIdx: dayIdx,
        lastUnitPriceIrr: price,
      };
      sup.sumPriceWeighted += price * qty;
      sup.totalQty += qty;
      sup.orderCount += 1;
      if (dayIdx >= sup.lastDayIdx) {
        sup.lastDayIdx = dayIdx;
        sup.lastDate = inv.date;
        sup.lastUnitPriceIrr = price;
      }
      cur.bySupplier.set(supplier, sup);
      products.set(key, cur);
    }
  }

  return Array.from(products.values())
    .map((p): SupplierNegotiationItem => {
      const avg = Math.round(p.sumWeighted / Math.max(1, p.totalQty));
      const spreadPct =
        p.minP > 0 ? Math.round(((p.maxP - p.minP) / p.minP) * 100) : 0;
      const targetPriceIrr =
        p.bySupplier.size > 1 && p.lastUnitPriceIrr > p.minP
          ? Math.round(p.minP)
          : Math.round(Math.min(p.minP, avg) * 0.96);
      const potentialSavingPct =
        p.lastUnitPriceIrr > 0
          ? Math.max(
              0,
              Math.round(((p.lastUnitPriceIrr - targetPriceIrr) / p.lastUnitPriceIrr) * 100)
            )
          : 0;

      const suppliers: SupplierPriceQuote[] = Array.from(p.bySupplier.entries())
        .map(([partyName, s]) => ({
          partyName,
          lastUnitPriceIrr: Math.round(s.lastUnitPriceIrr),
          avgUnitPriceIrr: Math.round(s.sumPriceWeighted / Math.max(1, s.totalQty)),
          lastDate: s.lastDate,
          totalQty: s.totalQty,
          orderCount: s.orderCount,
        }))
        .sort((a, b) => a.lastUnitPriceIrr - b.lastUnitPriceIrr);

      const negotiationTip =
        p.bySupplier.size > 1 && p.lastUnitPriceIrr > p.minP
          ? `آخرین خرید از «${p.lastSupplierName}» ${toPersianDigits(spreadPct)}٪ بالاتر از نرخ «${p.bestSupplierName}» بوده است؛ پیشنهاد می‌شود با ارجاع به نرخ ${formatMoney(p.minP, params.currencyUnit)} مذاکره کنید.`
          : `فقط یک نرخ یا دامنه قیمت مشابه ثبت شده است؛ هدف مذاکره پیشنهادی حدود ${formatMoney(targetPriceIrr, params.currencyUnit)} (۴٪ تخفیف حجمی یا تسویه نقدی) است.`;

      return {
        sku: p.sku,
        name: p.name,
        unit: p.unit,
        minUnitPriceIrr: Math.round(p.minP),
        maxUnitPriceIrr: Math.round(p.maxP),
        avgUnitPriceIrr: avg,
        lastUnitPriceIrr: Math.round(p.lastUnitPriceIrr),
        lastSupplierName: p.lastSupplierName,
        bestSupplierName: p.bestSupplierName,
        spreadPct,
        targetPriceIrr,
        potentialSavingPct,
        suppliers,
        negotiationTip,
      };
    })
    .sort((a, b) => b.spreadPct - a.spreadPct || b.suppliers.length - a.suppliers.length);
}

/* 10. Weekly / Daily Prioritized Collection Call Planner */
export function buildCollectionCallPlan(params: {
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  todayShamsi?: string;
}): CollectionCallItem[] {
  const today = params.todayShamsi || getTodayShamsi();
  const partyByName = new Map<string, PartyRecord>();
  for (const p of params.parties) {
    partyByName.set(p.name.trim(), p);
  }

  interface Agg {
    partyName: string;
    partyPhone: string;
    invoiceAmountIrr: number;
    chequeAmountIrr: number;
    bouncedChequesCount: number;
    dueChequesCount: number;
    maxDaysOverdue: number;
    openInvoiceNumbers: string[];
    reasons: string[];
  }

  const map = new Map<string, Agg>();
  const ensure = (name: string, phoneFallback?: string): Agg => {
    const key = name.trim();
    const existing = map.get(key);
    if (existing) {
      if (!existing.partyPhone && phoneFallback) existing.partyPhone = phoneFallback;
      return existing;
    }
    const created: Agg = {
      partyName: key,
      partyPhone: phoneFallback || partyByName.get(key)?.phone || '',
      invoiceAmountIrr: 0,
      chequeAmountIrr: 0,
      bouncedChequesCount: 0,
      dueChequesCount: 0,
      maxDaysOverdue: 0,
      openInvoiceNumbers: [],
      reasons: [],
    };
    map.set(key, created);
    return created;
  };

  for (const inv of params.invoices) {
    if (inv.invoiceType !== 'sale' || inv.status === 'ابطال‌شده' || inv.creditAmount <= 0) continue;
    const dueDiff = diffShamsiDays(today, inv.dueDate);
    const isOverdueOrSoon = inv.daysOverdue > 0 || (dueDiff !== null && dueDiff <= 7);
    if (!isOverdueOrSoon) continue;
    const row = ensure(inv.partyName, inv.partyPhone);
    row.invoiceAmountIrr += inv.creditAmount;
    if (!row.openInvoiceNumbers.includes(inv.invoiceNumber)) {
      row.openInvoiceNumbers.push(inv.invoiceNumber);
    }
    const overdue = inv.daysOverdue > 0 ? inv.daysOverdue : dueDiff !== null && dueDiff < 0 ? Math.abs(dueDiff) : 0;
    if (overdue > row.maxDaysOverdue) row.maxDaysOverdue = overdue;
  }

  for (const ch of params.cheques) {
    if (ch.type !== 'دریافتنی') continue;
    if (ch.status === 'برگشتی') {
      const row = ensure(ch.party);
      row.bouncedChequesCount += 1;
      row.chequeAmountIrr += ch.amount;
    } else if (OPEN_CHEQUE_STATUSES.has(ch.status)) {
      const daysUntil = diffShamsiDays(today, ch.dueDate);
      if (daysUntil !== null && daysUntil <= 7) {
        const row = ensure(ch.party);
        row.dueChequesCount += 1;
        row.chequeAmountIrr += ch.amount;
        if (daysUntil < 0 && Math.abs(daysUntil) > row.maxDaysOverdue) {
          row.maxDaysOverdue = Math.abs(daysUntil);
        }
      }
    }
  }

  return Array.from(map.values())
    .map((r): CollectionCallItem => {
      const totalAmountIrr = Math.round(r.invoiceAmountIrr + r.chequeAmountIrr);
      const reasons: string[] = [];
      if (r.bouncedChequesCount > 0) {
        reasons.push(`${toPersianDigits(r.bouncedChequesCount)} چک برگشتی`);
      }
      if (r.dueChequesCount > 0) {
        reasons.push(`${toPersianDigits(r.dueChequesCount)} چک سررسید ۷ روز آینده`);
      }
      if (r.openInvoiceNumbers.length > 0) {
        reasons.push(`${toPersianDigits(r.openInvoiceNumbers.length)} فاکتور باز`);
      }
      if (r.maxDaysOverdue > 0) {
        reasons.push(`${toPersianDigits(r.maxDaysOverdue)} روز تأخیر`);
      }

      const priorityScore =
        r.bouncedChequesCount * 1000 +
        Math.min(500, r.maxDaysOverdue * 10) +
        r.dueChequesCount * 180 +
        Math.min(400, Math.round(totalAmountIrr / 10_000_000));

      const urgency: CollectionCallItem['urgency'] =
        r.bouncedChequesCount > 0 || r.maxDaysOverdue >= 30
          ? 'فوری'
          : r.maxDaysOverdue >= 7 || r.dueChequesCount > 0
            ? 'اولویت بالا'
            : 'یادآوری ملایم';

      const suggestedTone: DebtReminderTone =
        urgency === 'فوری' ? 'formal' : urgency === 'اولویت بالا' ? 'polite' : 'friendly';

      return {
        partyName: r.partyName,
        partyPhone: r.partyPhone,
        totalAmountIrr,
        invoiceAmountIrr: Math.round(r.invoiceAmountIrr),
        chequeAmountIrr: Math.round(r.chequeAmountIrr),
        bouncedChequesCount: r.bouncedChequesCount,
        dueChequesCount: r.dueChequesCount,
        maxDaysOverdue: r.maxDaysOverdue,
        urgency,
        priorityScore,
        suggestedTone,
        reasons,
        openInvoiceNumbers: r.openInvoiceNumbers,
      };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore || b.totalAmountIrr - a.totalAmountIrr);
}

/* 11. Slow-Mover Break-Even Discount & Bundle Advisor */
export function buildSlowMoverDiscountAndBundlePlan(params: {
  inventory: InventoryItem[];
  invoices: InvoiceRecord[];
  currencyUnit: CurrencyUnit;
  todayShamsi?: string;
}): SlowMoverBundleOffer[] {
  const restock = buildSmartRestockPlan({
    inventory: params.inventory,
    invoices: params.invoices,
  });

  if (restock.slowMovers.length === 0) return [];

  // Identify real fast-moving bundle partners by sold qty
  const soldBySku = new Map<string, { sku: string; name: string; qty: number }>();
  for (const inv of params.invoices) {
    if (inv.invoiceType !== 'sale' || inv.status === 'ابطال‌شده') continue;
    for (const item of inv.items || []) {
      const sku = (item.sku || item.productName || '').trim();
      if (!sku) continue;
      const cur = soldBySku.get(sku) ?? { sku, name: item.productName || sku, qty: 0 };
      cur.qty += Number(item.quantity) || 0;
      soldBySku.set(sku, cur);
    }
  }
  const slowSet = new Set(restock.slowMovers.map((s) => s.sku));
  const fastPartners = Array.from(soldBySku.values())
    .filter((f) => !slowSet.has(f.sku) && f.qty > 0)
    .sort((a, b) => b.qty - a.qty);

  const itemBySku = new Map<string, InventoryItem>();
  for (const item of params.inventory) {
    itemBySku.set(item.sku, item);
  }

  return restock.slowMovers.map((sm, idx): SlowMoverBundleOffer => {
    const invItem = itemBySku.get(sm.sku);
    const unitCostIrr = Math.max(
      0,
      Math.round(invItem?.fifoUnitCost || invItem?.purchasePrice || 0)
    );
    const rawSalePrice = Math.max(
      0,
      Math.round(
        invItem?.salePriceRetail ||
          invItem?.salePriceWholesale ||
          invItem?.salePricePartner ||
          invItem?.salePriceVip ||
          Math.round(unitCostIrr * 1.25)
      )
    );
    const salePriceIrr = Math.max(rawSalePrice, unitCostIrr);
    const breakEvenMaxDiscountPct =
      salePriceIrr > 0 && unitCostIrr > 0 && salePriceIrr > unitCostIrr
        ? Math.max(0, Math.floor(((salePriceIrr - unitCostIrr) / salePriceIrr) * 100))
        : 0;
    const marginPct =
      salePriceIrr > 0
        ? Math.max(0, Math.round(((salePriceIrr - unitCostIrr) / salePriceIrr) * 100))
        : 0;
    const recommendedDiscountPct =
      breakEvenMaxDiscountPct > 0
        ? Math.min(25, Math.max(3, Math.floor(breakEvenMaxDiscountPct * 0.55)))
        : 0;
    const minSafeUnitPriceIrr = unitCostIrr > 0 ? unitCostIrr : salePriceIrr;
    const recommendedUnitPriceIrr = Math.max(
      minSafeUnitPriceIrr,
      Math.round(salePriceIrr * (1 - recommendedDiscountPct / 100))
    );
    const partner = fastPartners.length > 0 ? fastPartners[idx % fastPartners.length] : null;
    const offerSummary =
      recommendedDiscountPct > 0
        ? partner
          ? `فروش ترکیبی با کالای پرفروش «${partner.name}» با ${toPersianDigits(recommendedDiscountPct)}٪ تخفیف روی «${sm.name}» (بدون ضرر؛ حداقل قیمت سربه‌سر: ${formatMoney(minSafeUnitPriceIrr, params.currencyUnit)})`
          : `تخفیف پیشنهادی ${toPersianDigits(recommendedDiscountPct)}٪ روی «${sm.name}» (سقف تخفیف بدون ضرر: ${toPersianDigits(breakEvenMaxDiscountPct)}٪)`
        : partner
          ? `حاشیه سود پایین است؛ بهتر است به‌جای تخفیف، در بسته ترکیبی با «${partner.name}» عرضه شود.`
          : `حاشیه سود محدود است؛ پیش از تخفیف، قیمت تمام‌شده و نرخ فروش را بازنگری کنید.`;

    return {
      sku: sm.sku,
      name: sm.name,
      unit: sm.unit,
      qtyOnHand: sm.qtyOnHand,
      tiedCapitalIrr: sm.tiedCapitalIrr,
      unitCostIrr,
      salePriceIrr,
      marginPct,
      breakEvenMaxDiscountPct,
      recommendedDiscountPct,
      minSafeUnitPriceIrr,
      recommendedUnitPriceIrr,
      bundlePartnerName: partner?.name ?? null,
      bundlePartnerSku: partner?.sku ?? null,
      offerSummary,
    };
  });
}

/* 12. This Week vs Last Week Comparison Report */
function calcDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? null : 0;
  return Math.round(((current - previous) / previous) * 100);
}

export function buildWeeklyComparisonReport(params: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  todayShamsi?: string;
}): WeeklyComparisonReport {
  const today = params.todayShamsi || getTodayShamsi();
  const todayIdx = shamsiToDayIndex(today) ?? 0;

  let curSales = 0;
  let prevSales = 0;
  let curInvCount = 0;
  let prevInvCount = 0;

  for (const inv of params.invoices) {
    if (inv.invoiceType !== 'sale' || inv.status === 'ابطال‌شده') continue;
    const d = shamsiToDayIndex(inv.date);
    if (d === null) continue;
    const age = todayIdx - d;
    if (age >= 0 && age <= 6) {
      curSales += inv.amount || 0;
      curInvCount += 1;
    } else if (age >= 7 && age <= 13) {
      prevSales += inv.amount || 0;
      prevInvCount += 1;
    }
  }

  let curCollections = 0;
  let prevCollections = 0;
  let curExpenses = 0;
  let prevExpenses = 0;

  for (const j of params.journals) {
    if (!isFinalJournal(j)) continue;
    const d = shamsiToDayIndex(j.date);
    if (d === null) continue;
    const age = todayIdx - d;
    const inCur = age >= 0 && age <= 6;
    const inPrev = age >= 7 && age <= 13;
    if (!inCur && !inPrev) continue;

    const lines =
      j.lineItems && j.lineItems.length > 0
        ? j.lineItems
        : [{ accountCode: j.accountCode, description: j.description, debit: j.debit, credit: 0 }];

    for (const li of lines) {
      const code = String(li.accountCode || '');
      const desc = String(li.description || j.description || '');
      if ((code.startsWith('101') || code.startsWith('102')) && (li.debit || 0) > 0) {
        if (inCur) curCollections += li.debit;
        else prevCollections += li.debit;
      }
      if ((code.startsWith('7') || desc.includes('هزینه')) && (li.debit || 0) > 0) {
        if (inCur) curExpenses += li.debit;
        else prevExpenses += li.debit;
      }
    }
  }

  const sales: WeeklyComparisonMetric = {
    label: 'فروش',
    currentIrr: Math.round(curSales),
    previousIrr: Math.round(prevSales),
    deltaIrr: Math.round(curSales - prevSales),
    deltaPct: calcDeltaPct(curSales, prevSales),
    goodWhenUp: true,
  };
  const collections: WeeklyComparisonMetric = {
    label: 'وصول نقدی و بانکی',
    currentIrr: Math.round(curCollections),
    previousIrr: Math.round(prevCollections),
    deltaIrr: Math.round(curCollections - prevCollections),
    deltaPct: calcDeltaPct(curCollections, prevCollections),
    goodWhenUp: true,
  };
  const expenses: WeeklyComparisonMetric = {
    label: 'هزینه‌ها',
    currentIrr: Math.round(curExpenses),
    previousIrr: Math.round(prevExpenses),
    deltaIrr: Math.round(curExpenses - prevExpenses),
    deltaPct: calcDeltaPct(curExpenses, prevExpenses),
    goodWhenUp: false,
  };

  const parts: string[] = [];
  if (sales.deltaPct !== null && sales.deltaPct !== 0) {
    parts.push(
      `فروش ${sales.deltaPct > 0 ? 'رشد' : 'کاهش'} ${toPersianDigits(Math.abs(sales.deltaPct))}٪ داشته`
    );
  }
  if (collections.deltaPct !== null && collections.deltaPct !== 0) {
    parts.push(
      `وصول نقدی ${collections.deltaPct > 0 ? 'بهتر' : 'کمتر'} (${toPersianDigits(Math.abs(collections.deltaPct))}٪) شده`
    );
  }
  if (expenses.deltaPct !== null && expenses.deltaPct > 15) {
    parts.push(`هزینه‌ها ${toPersianDigits(expenses.deltaPct)}٪ بالاتر رفته است`);
  }

  const tone: WeeklyComparisonReport['tone'] =
    (sales.deltaPct !== null && sales.deltaPct < -15) ||
    (expenses.deltaPct !== null && expenses.deltaPct > 25)
      ? 'warning'
      : (sales.deltaPct !== null && sales.deltaPct > 0) ||
          (collections.deltaPct !== null && collections.deltaPct > 0)
        ? 'good'
        : 'neutral';

  const summary =
    parts.length > 0
      ? `در مقایسه ۷ روز اخیر با هفته قبل: ${parts.join(' و ')}.`
      : 'در دو هفته اخیر، فروش و هزینه‌ها روندی پایدار و مشابه داشته‌اند (یا داده هفته قبل ثبت نشده است).';

  return {
    todayShamsi: today,
    currentWeekStart: '۷ روز اخیر',
    previousWeekStart: '۷ تا ۱۳ روز قبل',
    sales,
    collections,
    expenses,
    currentInvoiceCount: curInvCount,
    previousInvoiceCount: prevInvCount,
    summary,
    tone,
  };
}

/* 13. Customer Behavior Shift / Churn & Late-Payment Warnings */
export function detectCustomerBehaviorShifts(params: {
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  todayShamsi?: string;
}): CustomerBehaviorShift[] {
  const today = params.todayShamsi || getTodayShamsi();
  const todayIdx = shamsiToDayIndex(today) ?? 0;

  const partyByName = new Map<string, PartyRecord>();
  for (const p of params.parties) {
    partyByName.set(p.name.trim(), p);
  }

  const bouncedByParty = new Map<string, number>();
  for (const ch of params.cheques) {
    if (ch.type === 'دریافتنی' && ch.status === 'برگشتی') {
      const k = ch.party.trim();
      bouncedByParty.set(k, (bouncedByParty.get(k) || 0) + 1);
    }
  }

  interface CustHistory {
    partyName: string;
    partyPhone: string;
    orderDays: number[];
    totalSalesIrr: number;
    settledCount: number;
    overdueAmountIrr: number;
    maxDaysOverdue: number;
  }

  const map = new Map<string, CustHistory>();
  for (const inv of params.invoices) {
    if (inv.invoiceType !== 'sale' || inv.status === 'ابطال‌شده') continue;
    const key = inv.partyName.trim();
    if (!key) continue;
    const row = map.get(key) ?? {
      partyName: key,
      partyPhone: inv.partyPhone || partyByName.get(key)?.phone || '',
      orderDays: [],
      totalSalesIrr: 0,
      settledCount: 0,
      overdueAmountIrr: 0,
      maxDaysOverdue: 0,
    };
    const d = shamsiToDayIndex(inv.date);
    if (d !== null) row.orderDays.push(d);
    row.totalSalesIrr += inv.amount || 0;
    if (inv.creditAmount <= 0 || inv.status === 'تسویه شده') row.settledCount += 1;
    if (inv.creditAmount > 0) {
      row.overdueAmountIrr += inv.creditAmount;
      if (inv.daysOverdue > row.maxDaysOverdue) row.maxDaysOverdue = inv.daysOverdue;
    }
    map.set(key, row);
  }

  const shifts: CustomerBehaviorShift[] = [];

  for (const c of map.values()) {
    const sorted = Array.from(new Set(c.orderDays)).sort((a, b) => a - b);
    const lastDay = sorted.length > 0 ? sorted[sorted.length - 1] : null;
    const daysSinceLast = lastDay !== null ? Math.max(0, todayIdx - lastDay) : null;
    let avgGapDays: number | null = null;
    if (sorted.length >= 2) {
      const gaps = sorted.slice(1).map((d, i) => d - sorted[i]);
      avgGapDays = Math.round(gaps.reduce((s, g) => s + g, 0) / gaps.length);
    }

    const bounced = bouncedByParty.get(c.partyName) || 0;
    const isHistoricallyActive = c.orderDays.length >= 2 || c.settledCount >= 1;
    if (!isHistoricallyActive) continue;

    const orderDrop =
      daysSinceLast !== null &&
      ((avgGapDays !== null && avgGapDays > 0 && daysSinceLast > Math.max(30, avgGapDays * 1.8)) ||
        (avgGapDays === null && daysSinceLast >= 45));

    const paymentDelay =
      (c.settledCount >= 1 && c.maxDaysOverdue >= 14) || bounced > 0;

    if (!orderDrop && !paymentDelay) continue;

    const shiftKind: CustomerBehaviorShift['shiftKind'] =
      orderDrop && paymentDelay ? 'both' : orderDrop ? 'order_drop' : 'payment_delay';

    const severity: CustomerBehaviorShift['severity'] =
      bounced > 0 || c.maxDaysOverdue >= 30 || (orderDrop && paymentDelay)
        ? 'high'
        : 'medium';

    const headline =
      shiftKind === 'both'
        ? `توقف سفارش (${toPersianDigits(daysSinceLast ?? 0)} روز) همزمان با تأخیر پرداخت`
        : shiftKind === 'order_drop'
          ? `فاصله خرید غیرعادی: ${toPersianDigits(daysSinceLast ?? 0)} روز بدون سفارش جدید`
          : bounced > 0
            ? `تغییر الگوی پرداخت: ثبت ${toPersianDigits(bounced)} چک برگشتی برای مشتری قدیمی`
            : `تأخیر ${toPersianDigits(c.maxDaysOverdue)} روزه برای مشتری با سابقه خوش‌حساب`;

    const suggestedAction =
      shiftKind === 'order_drop'
        ? 'یک تماس دوستانه برای پیگیری رضایت یا ارائه پیشنهاد خرید بعدی بگیرید.'
        : 'پیش از فروش نسیه جدید، وضعیت تسویه را محترمانه بررسی و سقف اعتبار را پایش کنید.';

    shifts.push({
      partyName: c.partyName,
      partyPhone: c.partyPhone,
      severity,
      shiftKind,
      daysSinceLastOrder: daysSinceLast,
      avgGapDays,
      maxDaysOverdue: c.maxDaysOverdue,
      overdueAmountIrr: Math.round(c.overdueAmountIrr),
      bouncedChequesCount: bounced,
      historicalOrdersCount: c.orderDays.length,
      totalHistoricalSalesIrr: Math.round(c.totalSalesIrr),
      headline,
      suggestedAction,
    });
  }

  return shifts.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'high' ? -1 : 1;
    return b.totalHistoricalSalesIrr - a.totalHistoricalSalesIrr;
  });
}
