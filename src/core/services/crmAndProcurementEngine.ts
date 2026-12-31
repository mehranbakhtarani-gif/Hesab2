import type { InventoryItem, InvoiceRecord } from '../domain/types';
import { normalizeDigitsToAscii } from '../domain/accountingData';
import { loadStored, saveStored } from '../storage/localStorage';

// ============================================================================
// 1. CRM Leads & Opportunities Engine
// ============================================================================

export type CrmLeadStage = 'new' | 'contacted' | 'proposal' | 'won' | 'lost';

export interface CrmLeadRecord {
  id: string;
  code: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  city: string;
  source: 'معرفی' | 'وب‌سایت' | 'تماس سرد' | 'شبکه‌های اجتماعی' | 'نمایشگاه' | 'سایر';
  stage: CrmLeadStage;
  estimatedValueIrr: number;
  probabilityPct: number;
  owner: string;
  nextFollowupDate: string;
  notes: string;
  createdAt: string;
  convertedPartyId?: string;
}

export const CRM_STAGE_LABELS: Record<CrmLeadStage, string> = {
  new: 'سرنخ جدید',
  contacted: 'تماس و نیازسنجی',
  proposal: 'ارسال پیشنهاد',
  won: 'تبدیل‌شده',
  lost: 'از دست‌رفته',
};

export const CRM_STAGE_ORDER: CrmLeadStage[] = ['new', 'contacted', 'proposal', 'won', 'lost'];

export const CRM_SOURCES: CrmLeadRecord['source'][] = [
  'معرفی',
  'وب‌سایت',
  'تماس سرد',
  'شبکه‌های اجتماعی',
  'نمایشگاه',
  'سایر',
];

export const CRM_LEADS_STORAGE_KEY = 'bh_crm_leads_v1';

export function loadCrmLeads(): CrmLeadRecord[] {
  return loadStored<CrmLeadRecord[]>(CRM_LEADS_STORAGE_KEY, []);
}

export function saveCrmLeads(leads: CrmLeadRecord[]): void {
  saveStored(CRM_LEADS_STORAGE_KEY, leads);
}

function normShamsi(dateStr: string): string {
  return normalizeDigitsToAscii(String(dateStr || '')).replace(/-/g, '/').trim().slice(0, 10);
}

export function isFollowupOverdue(nextFollowupDate: string, todayShamsi: string): boolean {
  const f = normShamsi(nextFollowupDate);
  const t = normShamsi(todayShamsi);
  if (!f || !t) return false;
  return f < t;
}

export function computeCrmPipelineMetrics(leads: CrmLeadRecord[], todayShamsi: string) {
  const active = leads.filter((l) => l.stage !== 'won' && l.stage !== 'lost');
  const won = leads.filter((l) => l.stage === 'won');
  const totalPipelineValueIrr = active.reduce((s, l) => s + (l.estimatedValueIrr || 0), 0);
  const weightedValueIrr = active.reduce(
    (s, l) => s + Math.round(((l.estimatedValueIrr || 0) * Math.min(100, Math.max(0, l.probabilityPct || 0))) / 100),
    0
  );
  const overdueFollowupsCount = active.filter((l) => isFollowupOverdue(l.nextFollowupDate, todayShamsi)).length;
  const conversionRatePct =
    leads.length > 0 ? Math.round((won.length / leads.length) * 100) : 0;

  return {
    totalLeads: leads.length,
    activeCount: active.length,
    wonCount: won.length,
    overdueFollowupsCount,
    totalPipelineValueIrr,
    weightedValueIrr,
    conversionRatePct,
  };
}

// ============================================================================
// 2. After-Sales & Warranty Support Tickets Engine
// ============================================================================

export type SupportTicketType = 'فنی' | 'گارانتی' | 'شکایت' | 'سایر';
export type SupportTicketPriority = 'عادی' | 'فوری' | 'بحرانی';
export type SupportTicketStatus = 'باز' | 'در حال بررسی' | 'منتظر پاسخ' | 'بسته‌شده';

export interface SupportTicketNote {
  id: string;
  author: string;
  date: string;
  text: string;
}

export interface SupportTicketRecord {
  id: string;
  ticketNumber: string;
  partyName: string;
  partyCode?: string;
  invoiceNumber?: string;
  itemName?: string;
  warrantyCovered: boolean;
  type: SupportTicketType;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  subject: string;
  description: string;
  owner: string;
  csatScore?: number; // 1..5
  notes: SupportTicketNote[];
  createdAt: string;
  closedAt?: string;
}

export const SUPPORT_TICKETS_STORAGE_KEY = 'bh_support_tickets_v1';

export function loadSupportTickets(): SupportTicketRecord[] {
  return loadStored<SupportTicketRecord[]>(SUPPORT_TICKETS_STORAGE_KEY, []);
}

export function saveSupportTickets(tickets: SupportTicketRecord[]): void {
  saveStored(SUPPORT_TICKETS_STORAGE_KEY, tickets);
}

export function computeSupportMetrics(tickets: SupportTicketRecord[]) {
  const openTickets = tickets.filter((t) => t.status !== 'بسته‌شده');
  const urgentOpenCount = openTickets.filter((t) => t.priority === 'فوری' || t.priority === 'بحرانی').length;
  const warrantyCount = tickets.filter((t) => t.warrantyCovered).length;
  const rated = tickets.filter((t) => typeof t.csatScore === 'number' && t.csatScore >= 1 && t.csatScore <= 5);
  const avgCsat =
    rated.length > 0
      ? Math.round((rated.reduce((s, t) => s + (t.csatScore || 0), 0) / rated.length) * 10) / 10
      : 0;

  return {
    totalCount: tickets.length,
    openCount: openTickets.length,
    closedCount: tickets.length - openTickets.length,
    urgentOpenCount,
    warrantyCount,
    ratedCount: rated.length,
    avgCsat,
  };
}

// ============================================================================
// 3. Procurement (PR -> RFQ -> Comparison Matrix -> PO -> 3-Way Match)
// ============================================================================

export interface PurchaseLineItem {
  sku: string;
  productName: string;
  qty: number;
  unit: string;
}

export type PurchaseRequisitionStatus = 'باز' | 'در حال استعلام' | 'تبدیل به سفارش';

export interface PurchaseRequisition {
  id: string;
  prNumber: string;
  date: string;
  neededDate: string;
  department: string;
  notes: string;
  status: PurchaseRequisitionStatus;
  items: PurchaseLineItem[];
}

export interface SupplierQuote {
  id: string;
  prId: string;
  supplierName: string;
  supplierCode?: string;
  totalPriceIrr: number;
  freightIrr: number;
  deliveryDays: number;
  paymentTermsDays: number;
  notes: string;
  createdAt: string;
}

export interface ScoredSupplierQuote extends SupplierQuote {
  landedTotalIrr: number;
  priceScore: number; // 0..100
  deliveryScore: number; // 0..100
  paymentScore: number; // 0..100
  compositeScore: number; // 0..100
  isBestPrice: boolean;
  isFastest: boolean;
  isBestOverall: boolean;
}

export type PurchaseOrderStatus = 'صادرشده' | 'تاییدشده' | 'تحویل‌شده' | 'لغوشده';

export interface PurchaseOrderRecord {
  id: string;
  poNumber: string;
  prId?: string;
  prNumber?: string;
  quoteId?: string;
  date: string;
  expectedDeliveryDate: string;
  deliveredDate?: string;
  onTimeDelivery?: boolean;
  supplierName: string;
  supplierCode?: string;
  items: PurchaseLineItem[];
  agreedTotalIrr: number;
  freightIrr: number;
  paymentTermsDays: number;
  linkedInvoiceNumber?: string;
  status: PurchaseOrderStatus;
  notes: string;
}

export type ThreeWayMatchStatus = 'تطبیق کامل' | 'اختلاف مبلغ' | 'اختلاف تعداد' | 'منتظر فاکتور';

export interface ThreeWayMatchResult {
  status: ThreeWayMatchStatus;
  matchedInvoice?: InvoiceRecord;
  poTotalIrr: number;
  invoiceTotalIrr: number;
  amountDiffIrr: number;
  poQty: number;
  invoiceQty: number;
  qtyDiff: number;
  messageFa: string;
}

export interface SupplierRankingRow {
  supplierName: string;
  ordersCount: number;
  deliveredCount: number;
  onTimeCount: number;
  onTimePct: number;
  totalSpendIrr: number;
  quoteCount: number;
  avgPriceScore: number;
  compositeScore: number;
  tier: 'برتر' | 'استاندارد' | 'نیازمند بررسی';
}

export interface ProcurementStoreState {
  requisitions: PurchaseRequisition[];
  quotes: SupplierQuote[];
  purchaseOrders: PurchaseOrderRecord[];
}

export const PROCUREMENT_STORAGE_KEY = 'bh_procurement_state_v1';

export function loadProcurementState(): ProcurementStoreState {
  return loadStored<ProcurementStoreState>(PROCUREMENT_STORAGE_KEY, {
    requisitions: [],
    quotes: [],
    purchaseOrders: [],
  });
}

export function saveProcurementState(state: ProcurementStoreState): void {
  saveStored(PROCUREMENT_STORAGE_KEY, state);
}

export function buildLowStockRequisitionItems(inventory: InventoryItem[]): PurchaseLineItem[] {
  return inventory
    .filter((item) => item.reorderPoint > 0 && item.qtyOnHand <= item.reorderPoint)
    .map((item) => {
      const target = item.maxStockLevel && item.maxStockLevel > item.qtyOnHand
        ? item.maxStockLevel
        : Math.max(item.reorderPoint * 2, item.reorderPoint + 10);
      const qty = Math.max(1, Math.round(target - item.qtyOnHand));
      return {
        sku: item.sku,
        productName: item.name,
        qty,
        unit: item.unit || 'واحد',
      };
    });
}

/**
 * Scores quotes for the same PR using weighted criteria:
 * - Landed total price (price + freight): 55%
 * - Delivery speed (fewer days is better): 25%
 * - Payment terms (longer days is better): 20%
 */
export function scoreSupplierQuotes(quotes: SupplierQuote[]): ScoredSupplierQuote[] {
  if (quotes.length === 0) return [];

  const landedTotals = quotes.map((q) => Math.max(0, (q.totalPriceIrr || 0) + (q.freightIrr || 0)));
  const minLanded = Math.min(...landedTotals);
  const maxLanded = Math.max(...landedTotals);

  const deliveryDaysList = quotes.map((q) => Math.max(0, q.deliveryDays || 0));
  const minDays = Math.min(...deliveryDaysList);
  const maxDays = Math.max(...deliveryDaysList);

  const paymentDaysList = quotes.map((q) => Math.max(0, q.paymentTermsDays || 0));
  const minPay = Math.min(...paymentDaysList);
  const maxPay = Math.max(...paymentDaysList);

  const scored = quotes.map((q, idx) => {
    const landedTotalIrr = landedTotals[idx];
    const priceScore =
      maxLanded === minLanded
        ? 100
        : Math.round(((maxLanded - landedTotalIrr) / (maxLanded - minLanded)) * 100);
    const deliveryScore =
      maxDays === minDays
        ? 100
        : Math.round(((maxDays - deliveryDaysList[idx]) / (maxDays - minDays)) * 100);
    const paymentScore =
      maxPay === minPay
        ? 100
        : Math.round(((paymentDaysList[idx] - minPay) / (maxPay - minPay)) * 100);

    const compositeScore = Math.round(priceScore * 0.55 + deliveryScore * 0.25 + paymentScore * 0.2);

    return {
      ...q,
      landedTotalIrr,
      priceScore,
      deliveryScore,
      paymentScore,
      compositeScore,
      isBestPrice: landedTotalIrr === minLanded,
      isFastest: deliveryDaysList[idx] === minDays,
      isBestOverall: false,
    };
  });

  const bestScore = Math.max(...scored.map((s) => s.compositeScore));
  let marked = false;
  return scored
    .map((s) => {
      if (!marked && s.compositeScore === bestScore) {
        marked = true;
        return { ...s, isBestOverall: true };
      }
      return s;
    })
    .sort((a, b) => b.compositeScore - a.compositeScore);
}

export function evaluatePoThreeWayMatch(
  po: PurchaseOrderRecord,
  invoices: InvoiceRecord[]
): ThreeWayMatchResult {
  const poTotalIrr = Math.max(0, (po.agreedTotalIrr || 0) + (po.freightIrr || 0));
  const poQty = po.items.reduce((s, item) => s + (Number(item.qty) || 0), 0);

  const matched = po.linkedInvoiceNumber
    ? invoices.find((inv) => inv.invoiceNumber === po.linkedInvoiceNumber && inv.status !== 'ابطال‌شده')
    : undefined;

  if (!matched) {
    return {
      status: 'منتظر فاکتور',
      poTotalIrr,
      invoiceTotalIrr: 0,
      amountDiffIrr: 0,
      poQty,
      invoiceQty: 0,
      qtyDiff: 0,
      messageFa: 'هنوز فاکتور خرید به این سفارش متصل نشده است',
    };
  }

  const invoiceTotalIrr = matched.amount || 0;
  const invoiceQty = matched.items.reduce((s, item) => s + (Number(item.quantity) || 0), 0);
  const amountDiffIrr = invoiceTotalIrr - poTotalIrr;
  const qtyDiff = poQty > 0 && invoiceQty > 0 ? invoiceQty - poQty : 0;

  if (qtyDiff !== 0) {
    return {
      status: 'اختلاف تعداد',
      matchedInvoice: matched,
      poTotalIrr,
      invoiceTotalIrr,
      amountDiffIrr,
      poQty,
      invoiceQty,
      qtyDiff,
      messageFa: `اختلاف تعداد کالا: ${qtyDiff > 0 ? '+' : ''}${qtyDiff.toLocaleString('fa-IR')} واحد`,
    };
  }

  if (Math.abs(amountDiffIrr) > 1000) {
    return {
      status: 'اختلاف مبلغ',
      matchedInvoice: matched,
      poTotalIrr,
      invoiceTotalIrr,
      amountDiffIrr,
      poQty,
      invoiceQty,
      qtyDiff,
      messageFa: `اختلاف مبلغ با فاکتور ${matched.invoiceNumber}`,
    };
  }

  return {
    status: 'تطبیق کامل',
    matchedInvoice: matched,
    poTotalIrr,
    invoiceTotalIrr,
    amountDiffIrr: 0,
    poQty,
    invoiceQty,
    qtyDiff: 0,
    messageFa: `تطبیق کامل با فاکتور ${matched.invoiceNumber}`,
  };
}

export function computeSupplierRankings(
  purchaseOrders: PurchaseOrderRecord[],
  quotes: SupplierQuote[],
  invoices: InvoiceRecord[]
): SupplierRankingRow[] {
  const names = new Set<string>();
  for (const po of purchaseOrders) {
    if (po.supplierName.trim()) names.add(po.supplierName.trim());
  }
  for (const q of quotes) {
    if (q.supplierName.trim()) names.add(q.supplierName.trim());
  }
  for (const inv of invoices) {
    if (inv.invoiceType === 'purchase' && inv.status !== 'ابطال‌شده' && inv.partyName.trim()) {
      names.add(inv.partyName.trim());
    }
  }

  // Compute price scores grouped by PR
  const quotesByPr = new Map<string, SupplierQuote[]>();
  for (const q of quotes) {
    const list = quotesByPr.get(q.prId) ?? [];
    list.push(q);
    quotesByPr.set(q.prId, list);
  }
  const scoredBySupplier = new Map<string, number[]>();
  for (const group of quotesByPr.values()) {
    for (const s of scoreSupplierQuotes(group)) {
      const k = s.supplierName.trim();
      const arr = scoredBySupplier.get(k) ?? [];
      arr.push(s.priceScore);
      scoredBySupplier.set(k, arr);
    }
  }

  const rows: SupplierRankingRow[] = [];
  for (const name of names) {
    const supplierPos = purchaseOrders.filter(
      (po) => po.supplierName.trim() === name && po.status !== 'لغوشده'
    );
    const delivered = supplierPos.filter((po) => po.status === 'تحویل‌شده');
    const onTimeCount = delivered.filter((po) => po.onTimeDelivery !== false).length;
    const onTimePct = delivered.length > 0 ? Math.round((onTimeCount / delivered.length) * 100) : 100;

    const poSpend = supplierPos.reduce((s, po) => s + (po.agreedTotalIrr || 0) + (po.freightIrr || 0), 0);
    const invSpend = invoices
      .filter((inv) => inv.invoiceType === 'purchase' && inv.status !== 'ابطال‌شده' && inv.partyName.trim() === name)
      .reduce((s, inv) => s + (inv.amount || 0), 0);
    const totalSpendIrr = Math.max(poSpend, invSpend);

    const priceScores = scoredBySupplier.get(name) ?? [];
    const avgPriceScore =
      priceScores.length > 0
        ? Math.round(priceScores.reduce((s, v) => s + v, 0) / priceScores.length)
        : 75;

    const compositeScore = Math.round(onTimePct * 0.5 + avgPriceScore * 0.5);
    const tier: SupplierRankingRow['tier'] =
      compositeScore >= 80 ? 'برتر' : compositeScore >= 60 ? 'استاندارد' : 'نیازمند بررسی';

    rows.push({
      supplierName: name,
      ordersCount: supplierPos.length,
      deliveredCount: delivered.length,
      onTimeCount,
      onTimePct,
      totalSpendIrr,
      quoteCount: priceScores.length,
      avgPriceScore,
      compositeScore,
      tier,
    });
  }

  return rows.sort((a, b) => b.compositeScore - a.compositeScore || b.totalSpendIrr - a.totalSpendIrr);
}
