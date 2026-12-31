import type {
  ChequeItem,
  CurrencyUnit,
  InventoryItem,
  InvoiceRecord,
  InvoiceStatus,
  JournalEntry,
  PartyRecord,
} from '../domain/types';
import { formatCompactRial, normalizeDigitsToAscii } from '../domain/accountingData';
import { loadStored, saveStored } from '../storage/localStorage';

// ============================================================================
// 1. Dynamic Custom Report Builder Engine (گزارش‌ساز پویا بدون کدنویسی)
// ============================================================================

export type ReportDataSource = 'invoices' | 'journals' | 'parties' | 'cheques' | 'inventory';

export type ReportColumnKind = 'string' | 'number' | 'money' | 'date';

export interface ReportColumnDef {
  key: string;
  label: string;
  kind: ReportColumnKind;
  defaultVisible: boolean;
  groupable?: boolean;
  aggregatable?: boolean;
}

export interface SavedCustomReportTemplate {
  id: string;
  name: string;
  source: ReportDataSource;
  visibleColumns: string[];
  query: string;
  dateFrom: string;
  dateTo: string;
  statusFilter: string;
  groupBy: string;
  sortKey: string;
  sortDir: 'asc' | 'desc';
  updatedAtIso: string;
}

export interface CustomReportRow {
  __id: string;
  __count?: number;
  [key: string]: string | number | undefined;
}

export interface CustomReportResult {
  columns: ReportColumnDef[];
  rows: CustomReportRow[];
  totals: Record<string, number>;
  rawCount: number;
  isGrouped: boolean;
}

export const REPORT_SOURCE_LABELS: Record<ReportDataSource, string> = {
  invoices: 'فاکتورها و پیش‌فاکتورها',
  journals: 'اسناد حسابداری',
  parties: 'اشخاص و مشتریان',
  cheques: 'چک‌های دریافتی و پرداختی',
  inventory: 'موجودی انبار',
};

export const REPORT_SOURCE_COLUMNS: Record<ReportDataSource, ReportColumnDef[]> = {
  invoices: [
    { key: 'invoiceNumber', label: 'شماره فاکتور', kind: 'string', defaultVisible: true },
    { key: 'invoiceType', label: 'نوع', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'partyName', label: 'طرف‌حساب', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'warehouse', label: 'انبار', kind: 'string', defaultVisible: false, groupable: true },
    { key: 'date', label: 'تاریخ', kind: 'date', defaultVisible: true },
    { key: 'status', label: 'وضعیت', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'amount', label: 'مبلغ کل', kind: 'money', defaultVisible: true, aggregatable: true },
    { key: 'paidAmount', label: 'پرداخت‌شده', kind: 'money', defaultVisible: true, aggregatable: true },
    { key: 'creditAmount', label: 'مانده باز', kind: 'money', defaultVisible: true, aggregatable: true },
    { key: 'daysOverdue', label: 'روز تاخیر', kind: 'number', defaultVisible: false, aggregatable: false },
  ],
  journals: [
    { key: 'docNumber', label: 'شماره سند', kind: 'string', defaultVisible: true },
    { key: 'date', label: 'تاریخ', kind: 'date', defaultVisible: true },
    { key: 'voucherType', label: 'نوع سند', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'accountCode', label: 'کد حساب', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'accountName', label: 'نام حساب', kind: 'string', defaultVisible: true },
    { key: 'partyName', label: 'طرف‌حساب', kind: 'string', defaultVisible: false, groupable: true },
    { key: 'costCenter', label: 'مرکز هزینه', kind: 'string', defaultVisible: false, groupable: true },
    { key: 'debit', label: 'بدهکار', kind: 'money', defaultVisible: true, aggregatable: true },
    { key: 'credit', label: 'بستانکار', kind: 'money', defaultVisible: true, aggregatable: true },
    { key: 'status', label: 'وضعیت', kind: 'string', defaultVisible: true, groupable: true },
  ],
  parties: [
    { key: 'code', label: 'کد تفصیلی', kind: 'string', defaultVisible: true },
    { key: 'name', label: 'نام طرف‌حساب', kind: 'string', defaultVisible: true },
    { key: 'partyType', label: 'نوع', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'city', label: 'شهر', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'phone', label: 'تلفن', kind: 'string', defaultVisible: false },
    { key: 'status', label: 'وضعیت', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'creditLimit', label: 'سقف اعتبار', kind: 'money', defaultVisible: true, aggregatable: true },
    { key: 'openingBalance', label: 'مانده اول دوره', kind: 'money', defaultVisible: false, aggregatable: true },
    { key: 'openReceivable', label: 'مانده مطالبات باز', kind: 'money', defaultVisible: true, aggregatable: true },
    { key: 'creditScore', label: 'امتیاز اعتبار', kind: 'number', defaultVisible: true, aggregatable: false },
  ],
  cheques: [
    { key: 'sayadiId', label: 'شناسه صیادی', kind: 'string', defaultVisible: true },
    { key: 'direction', label: 'نوع چک', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'partyName', label: 'طرف‌حساب', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'bankName', label: 'بانک', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'dueDate', label: 'تاریخ سررسید', kind: 'date', defaultVisible: true },
    { key: 'status', label: 'وضعیت', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'amount', label: 'مبلغ', kind: 'money', defaultVisible: true, aggregatable: true },
  ],
  inventory: [
    { key: 'sku', label: 'کد کالا', kind: 'string', defaultVisible: true },
    { key: 'name', label: 'نام کالا', kind: 'string', defaultVisible: true },
    { key: 'category', label: 'دسته‌بندی', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'warehouse', label: 'انبار', kind: 'string', defaultVisible: true, groupable: true },
    { key: 'unit', label: 'واحد', kind: 'string', defaultVisible: false },
    { key: 'qtyOnHand', label: 'موجودی', kind: 'number', defaultVisible: true, aggregatable: true },
    { key: 'reorderPoint', label: 'نقطه سفارش', kind: 'number', defaultVisible: true, aggregatable: false },
    { key: 'fifoUnitCost', label: 'بهای واحد FIFO', kind: 'money', defaultVisible: false, aggregatable: false },
    { key: 'totalValue', label: 'ارزش کل', kind: 'money', defaultVisible: true, aggregatable: true },
    { key: 'stockStatus', label: 'وضعیت موجودی', kind: 'string', defaultVisible: true, groupable: true },
  ],
};

const INVOICE_TYPE_FA: Record<InvoiceRecord['invoiceType'], string> = {
  sale: 'فروش',
  purchase: 'خرید',
  proforma: 'پیش‌فاکتور',
  sale_return: 'برگشت فروش',
  purchase_return: 'برگشت خرید',
  waste: 'ضایعات',
};

const PARTY_TYPE_FA: Record<PartyRecord['partyType'], string> = {
  customer: 'مشتری',
  vendor: 'تامین‌کننده',
  both: 'مشتری و تامین‌کننده',
  broker: 'بازاریاب',
};

export const CUSTOM_REPORT_TEMPLATES_KEY = 'bh_custom_report_templates_v1';

export function loadCustomReportTemplates(): SavedCustomReportTemplate[] {
  return loadStored<SavedCustomReportTemplate[]>(CUSTOM_REPORT_TEMPLATES_KEY, []);
}

export function saveCustomReportTemplates(templates: SavedCustomReportTemplate[]): void {
  saveStored(CUSTOM_REPORT_TEMPLATES_KEY, templates);
}

function normalizeDateForCompare(d: string): string {
  return normalizeDigitsToAscii(String(d || '')).replace(/-/g, '/').trim().slice(0, 10);
}

export function buildSourceRows(params: {
  source: ReportDataSource;
  invoices: InvoiceRecord[];
  journals: JournalEntry[];
  parties: PartyRecord[];
  cheques: ChequeItem[];
  inventory: InventoryItem[];
}): CustomReportRow[] {
  const { source, invoices, journals, parties, cheques, inventory } = params;
  if (source === 'invoices') {
    return invoices.map((inv) => ({
      __id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceType: INVOICE_TYPE_FA[inv.invoiceType] ?? inv.invoiceType,
      partyName: inv.partyName || '—',
      warehouse: inv.warehouse || '—',
      date: inv.date || '',
      status: inv.status,
      amount: inv.amount || 0,
      paidAmount: inv.paidAmount || 0,
      creditAmount: inv.creditAmount || Math.max(0, (inv.amount || 0) - (inv.paidAmount || 0)),
      daysOverdue: inv.daysOverdue || 0,
    }));
  }
  if (source === 'journals') {
    return journals.map((j) => ({
      __id: j.id,
      docNumber: j.docNumber,
      date: j.date || '',
      voucherType: j.voucherType || 'عمومی',
      accountCode: j.accountCode || '',
      accountName: j.accountName || j.description || '',
      partyName: j.partyName || '—',
      costCenter: j.costCenter || '—',
      debit: j.debit || 0,
      credit: j.credit || 0,
      status: j.status,
    }));
  }
  if (source === 'parties') {
    return parties.map((p) => {
      const credit = computePartyCreditProfile(p, invoices, cheques);
      return {
        __id: p.id,
        code: p.code,
        name: p.name,
        partyType: PARTY_TYPE_FA[p.partyType] ?? p.partyType,
        city: p.city || '—',
        phone: p.phone || '—',
        status: p.status,
        creditLimit: p.creditLimit || 0,
        openingBalance: p.openingBalance || 0,
        openReceivable: credit.openReceivableIrr,
        creditScore: credit.score,
      };
    });
  }
  if (source === 'cheques') {
    return cheques.map((c) => ({
      __id: c.id,
      sayadiId: c.sayadiId || c.chequeNumber || '—',
      direction: c.type === 'دریافتنی' ? 'دریافتی' : 'پرداختی',
      partyName: c.party || '—',
      bankName: c.bank || '—',
      dueDate: c.dueDate || '',
      status: c.status,
      amount: c.amount || 0,
    }));
  }
  return inventory.map((item) => {
    const val =
      typeof item.totalValue === 'number' && item.totalValue > 0
        ? item.totalValue
        : (item.qtyOnHand || 0) * (item.fifoUnitCost || 0);
    return {
      __id: item.id,
      sku: item.sku,
      name: item.name,
      category: item.category || '—',
      warehouse: item.warehouse || 'انبار مرکزی',
      unit: item.unit || 'واحد',
      qtyOnHand: item.qtyOnHand || 0,
      reorderPoint: item.reorderPoint || 0,
      fifoUnitCost: item.fifoUnitCost || 0,
      totalValue: val,
      stockStatus: item.qtyOnHand <= item.reorderPoint ? 'نیاز به سفارش' : 'موجودی پایدار',
    };
  });
}

export function runCustomReport(params: {
  source: ReportDataSource;
  visibleColumns: string[];
  query?: string;
  dateFrom?: string;
  dateTo?: string;
  statusFilter?: string;
  groupBy?: string;
  sortKey?: string;
  sortDir?: 'asc' | 'desc';
  invoices: InvoiceRecord[];
  journals: JournalEntry[];
  parties: PartyRecord[];
  cheques: ChequeItem[];
  inventory: InventoryItem[];
}): CustomReportResult {
  const {
    source,
    visibleColumns,
    query = '',
    dateFrom = '',
    dateTo = '',
    statusFilter = '',
    groupBy = '',
    sortKey = '',
    sortDir = 'desc',
  } = params;

  const allCols = REPORT_SOURCE_COLUMNS[source];
  const selectedCols = allCols.filter((c) => visibleColumns.includes(c.key));
  const activeCols = selectedCols.length > 0 ? selectedCols : allCols.filter((c) => c.defaultVisible);

  const dateColKey = source === 'cheques' ? 'dueDate' : source === 'invoices' || source === 'journals' ? 'date' : '';
  const statusColKey = source === 'inventory' ? 'stockStatus' : 'status';
  const fromNorm = dateFrom ? normalizeDateForCompare(dateFrom) : '';
  const toNorm = dateTo ? normalizeDateForCompare(dateTo) : '';
  const qNorm = query.trim().toLowerCase();

  let rows = buildSourceRows(params);

  // Filter
  rows = rows.filter((row) => {
    if (statusFilter && statusFilter !== 'همه') {
      if (String(row[statusColKey] ?? '') !== statusFilter) return false;
    }
    if (dateColKey && (fromNorm || toNorm)) {
      const val = normalizeDateForCompare(String(row[dateColKey] ?? ''));
      if (fromNorm && val && val < fromNorm) return false;
      if (toNorm && val && val > toNorm) return false;
    }
    if (qNorm) {
      const hay = Object.values(row)
        .filter((v) => v !== undefined)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(qNorm)) return false;
    }
    return true;
  });

  const rawCount = rows.length;
  const totals: Record<string, number> = {};
  for (const col of activeCols) {
    if (col.aggregatable) {
      totals[col.key] = rows.reduce((sum, r) => sum + (Number(r[col.key]) || 0), 0);
    }
  }

  // Optional Grouping
  let outputCols = activeCols;
  let outputRows: CustomReportRow[] = rows;
  const isGrouped = Boolean(groupBy && allCols.some((c) => c.key === groupBy && c.groupable));

  if (isGrouped) {
    const groupCol = allCols.find((c) => c.key === groupBy)!;
    const aggCols = activeCols.filter((c) => c.aggregatable && c.key !== groupBy);
    const buckets = new Map<string, { count: number; sums: Record<string, number> }>();

    for (const r of rows) {
      const key = String(r[groupBy] ?? 'نامشخص') || 'نامشخص';
      const entry = buckets.get(key) ?? { count: 0, sums: {} };
      entry.count += 1;
      for (const ac of aggCols) {
        entry.sums[ac.key] = (entry.sums[ac.key] ?? 0) + (Number(r[ac.key]) || 0);
      }
      buckets.set(key, entry);
    }

    outputCols = [
      groupCol,
      { key: '__count', label: 'تعداد رکورد', kind: 'number', defaultVisible: true, aggregatable: true },
      ...aggCols,
    ];
    totals.__count = rawCount;
    outputRows = Array.from(buckets.entries()).map(([label, b]) => {
      const next: CustomReportRow = {
        __id: `grp-${label}`,
        [groupBy]: label,
        __count: b.count,
      };
      for (const ac of aggCols) {
        next[ac.key] = b.sums[ac.key] ?? 0;
      }
      return next;
    });
  }

  // Sort
  if (sortKey && outputCols.some((c) => c.key === sortKey)) {
    const col = outputCols.find((c) => c.key === sortKey)!;
    const sign = sortDir === 'asc' ? 1 : -1;
    outputRows = [...outputRows].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (col.kind === 'money' || col.kind === 'number') {
        return ((Number(av) || 0) - (Number(bv) || 0)) * sign;
      }
      return String(av ?? '').localeCompare(String(bv ?? ''), 'fa') * sign;
    });
  }

  return {
    columns: outputCols,
    rows: outputRows,
    totals,
    rawCount,
    isGrouped,
  };
}

export function formatReportCell(
  value: string | number | undefined,
  kind: ReportColumnKind,
  currencyUnit: CurrencyUnit
): string {
  if (value === undefined || value === null || value === '') return '—';
  if (kind === 'money') {
    return formatCompactRial(Number(value) || 0, currencyUnit);
  }
  if (kind === 'number') {
    return (Number(value) || 0).toLocaleString('fa-IR');
  }
  return String(value);
}

// ============================================================================
// 2. Automated Customer Credit Scoring Engine (اعتبارسنجی خودکار مشتریان)
// ============================================================================

export type CreditRiskTier = 'کم‌ریسک' | 'متوسط' | 'پرریسک' | 'مسدود اعتباری';

export interface PartyCreditProfile {
  partyId: string;
  partyName: string;
  score: number; // 0..100
  tier: CreditRiskTier;
  creditLimitIrr: number;
  openReceivableIrr: number;
  overdueIrr: number;
  overdueCount: number;
  maxOverdueDays: number;
  bouncedChequesCount: number;
  nearDueChequesCount: number;
  settledInvoicesCount: number;
  utilizationPct: number;
  remainingLimitIrr: number;
  recommendedLimitIrr: number;
  reasons: string[];
}

export function computePartyCreditProfile(
  party: PartyRecord,
  invoices: InvoiceRecord[],
  cheques: ChequeItem[]
): PartyCreditProfile {
  const normName = (party.name || '').trim();
  const normCode = (party.code || '').trim();

  const partyInvoices = invoices.filter(
    (inv) =>
      inv.invoiceType === 'sale' &&
      inv.status !== 'ابطال‌شده' &&
      ((normCode && inv.partyCode === normCode) || inv.partyName.trim() === normName)
  );

  const openInvoices = partyInvoices.filter((inv) => {
    const remaining = inv.creditAmount || Math.max(0, (inv.amount || 0) - (inv.paidAmount || 0));
    return inv.status !== 'تسویه شده' && remaining > 0;
  });

  const openReceivableIrr = openInvoices.reduce(
    (sum, inv) => sum + (inv.creditAmount || Math.max(0, (inv.amount || 0) - (inv.paidAmount || 0))),
    0
  );
  const overdueInvoices = openInvoices.filter((inv) => (inv.daysOverdue || 0) > 0);
  const overdueIrr = overdueInvoices.reduce(
    (sum, inv) => sum + (inv.creditAmount || Math.max(0, (inv.amount || 0) - (inv.paidAmount || 0))),
    0
  );
  const maxOverdueDays = overdueInvoices.reduce((max, inv) => Math.max(max, inv.daysOverdue || 0), 0);
  const settledInvoicesCount = partyInvoices.filter((inv) => inv.status === 'تسویه شده').length;

  const partyCheques = cheques.filter(
    (c) => c.type === 'دریافتنی' && c.party.trim() === normName
  );
  const bouncedChequesCount = partyCheques.filter((c) => c.status === 'برگشتی').length;
  const nearDueChequesCount = partyCheques.filter((c) => c.status === 'سررسید نزدیک').length;

  const creditLimitIrr = Math.max(0, party.creditLimit || 0);
  const utilizationPct =
    creditLimitIrr > 0 ? Math.round((openReceivableIrr / creditLimitIrr) * 100) : 0;
  const remainingLimitIrr =
    creditLimitIrr > 0 ? creditLimitIrr - openReceivableIrr : 0;

  let score = 100;
  const reasons: string[] = [];

  if (bouncedChequesCount > 0) {
    const penalty = Math.min(50, bouncedChequesCount * 22);
    score -= penalty;
    reasons.push(`${bouncedChequesCount.toLocaleString('fa-IR')} چک برگشتی ثبت‌شده`);
  }

  if (overdueInvoices.length > 0) {
    const dayPenalty = maxOverdueDays > 60 ? 14 : maxOverdueDays > 30 ? 9 : maxOverdueDays > 7 ? 4 : 2;
    const penalty = Math.min(30, overdueInvoices.length * 6 + dayPenalty);
    score -= penalty;
    reasons.push(
      `${overdueInvoices.length.toLocaleString('fa-IR')} فاکتور معوق (حداکثر ${maxOverdueDays.toLocaleString('fa-IR')} روز)`
    );
  }

  if (creditLimitIrr > 0) {
    if (utilizationPct > 100) {
      score -= 25;
      reasons.push(`عبور از سقف اعتبار (${utilizationPct.toLocaleString('fa-IR')}٪ مصرف)`);
    } else if (utilizationPct >= 80) {
      score -= 12;
      reasons.push(`نزدیک به سقف اعتبار (${utilizationPct.toLocaleString('fa-IR')}٪ مصرف)`);
    } else if (utilizationPct >= 60) {
      score -= 5;
      reasons.push(`مصرف متوسط سقف اعتبار (${utilizationPct.toLocaleString('fa-IR')}٪)`);
    }
  }

  if (settledInvoicesCount > 0) {
    const bonus = Math.min(10, settledInvoicesCount * 2);
    score = Math.min(100, score + bonus);
    if (reasons.length === 0) {
      reasons.push(`${settledInvoicesCount.toLocaleString('fa-IR')} تسویه به‌موقع و بدون سابقه منفی`);
    }
  } else if (reasons.length === 0) {
    reasons.push('بدون فاکتور معوق یا چک برگشتی');
  }

  if (party.status === 'مسدود') {
    score = Math.min(score, 25);
    reasons.unshift('وضعیت طرف‌حساب به‌صورت دستی مسدود است');
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  let tier: CreditRiskTier = 'کم‌ریسک';
  if (party.status === 'مسدود' || bouncedChequesCount >= 2 || score < 40) {
    tier = 'مسدود اعتباری';
  } else if (score < 65 || utilizationPct > 100) {
    tier = 'پرریسک';
  } else if (score < 82 || utilizationPct >= 80) {
    tier = 'متوسط';
  }

  const totalTurnoverIrr = partyInvoices.reduce((s, i) => s + (i.amount || 0), 0);
  const avgSale = partyInvoices.length > 0 ? totalTurnoverIrr / partyInvoices.length : 0;
  const recommendedLimitIrr =
    tier === 'مسدود اعتباری'
      ? 0
      : tier === 'پرریسک'
      ? Math.round(Math.max(0, creditLimitIrr * 0.5))
      : tier === 'کم‌ریسک'
      ? Math.round(Math.max(creditLimitIrr, avgSale * 2.5))
      : creditLimitIrr;

  return {
    partyId: party.id,
    partyName: party.name,
    score,
    tier,
    creditLimitIrr,
    openReceivableIrr,
    overdueIrr,
    overdueCount: overdueInvoices.length,
    maxOverdueDays,
    bouncedChequesCount,
    nearDueChequesCount,
    settledInvoicesCount,
    utilizationPct,
    remainingLimitIrr,
    recommendedLimitIrr,
    reasons,
  };
}

// ============================================================================
// 3. Sales Pipeline Engine (قیف فروش و تبدیل پیش‌فاکتور تا تسویه)
// ============================================================================

export type SalesPipelineStage =
  | 'proforma'
  | 'credit_review'
  | 'warehouse'
  | 'finalized'
  | 'settled';

export interface SalesPipelineStageMeta {
  id: SalesPipelineStage;
  title: string;
  subtitle: string;
  nextStage?: SalesPipelineStage;
  nextActionLabel?: string;
}

export const SALES_PIPELINE_STAGES: SalesPipelineStageMeta[] = [
  {
    id: 'proforma',
    title: 'پیش‌فاکتور',
    subtitle: 'در انتظار تایید مشتری',
    nextStage: 'credit_review',
    nextActionLabel: 'تبدیل به فروش',
  },
  {
    id: 'credit_review',
    title: 'بررسی اعتبار',
    subtitle: 'پیش‌نویس و تایید مالی',
    nextStage: 'warehouse',
    nextActionLabel: 'تایید مالی',
  },
  {
    id: 'warehouse',
    title: 'آماده تحویل',
    subtitle: 'تاییدشده و آماده خروج',
    nextStage: 'finalized',
    nextActionLabel: 'ثبت ارسال',
  },
  {
    id: 'finalized',
    title: 'فاکتور قطعی',
    subtitle: 'ارسال‌شده و در انتظار تسویه',
    nextStage: 'settled',
    nextActionLabel: 'ثبت تسویه کامل',
  },
  {
    id: 'settled',
    title: 'تسویه‌شده',
    subtitle: 'تکمیل چرخه وصول',
  },
];

export function deriveInvoicePipelineStage(inv: InvoiceRecord): SalesPipelineStage | null {
  if (inv.status === 'ابطال‌شده') return null;
  if (inv.invoiceType === 'proforma') return 'proforma';
  if (inv.invoiceType !== 'sale') return null;
  if (inv.status === 'تسویه شده') return 'settled';
  if (inv.status === 'ارسال شده') return 'finalized';
  if (inv.status === 'تایید شده') return 'warehouse';
  return 'credit_review';
}

export function getNextStatusForPipelineStage(stage: SalesPipelineStage): InvoiceStatus | null {
  switch (stage) {
    case 'warehouse':
      return 'تایید شده';
    case 'finalized':
      return 'ارسال شده';
    case 'settled':
      return 'تسویه شده';
    case 'credit_review':
      return 'در انتظار تایید';
    default:
      return null;
  }
}

// ============================================================================
// 4. Unified Multi-Step Approval Workflow Queue (کارتابل تایید یکپارچه)
// ============================================================================

export type ApprovalItemKind = 'journal' | 'invoice_pending' | 'invoice_credit';

export interface ApprovalDecisionRecord {
  itemId: string;
  kind: ApprovalItemKind;
  refNumber: string;
  decision: 'approved' | 'rejected';
  note: string;
  decidedBy: string;
  decidedAtIso: string;
}

export interface ApprovalQueueItem {
  id: string;
  sourceId: string;
  kind: ApprovalItemKind;
  refNumber: string;
  title: string;
  partyName: string;
  date: string;
  amountIrr: number;
  reason: string;
  riskTier?: CreditRiskTier;
  decision?: ApprovalDecisionRecord;
}

export const APPROVAL_DECISIONS_KEY = 'bh_approval_decisions_v1';

export function loadApprovalDecisions(): Record<string, ApprovalDecisionRecord> {
  return loadStored<Record<string, ApprovalDecisionRecord>>(APPROVAL_DECISIONS_KEY, {});
}

export function saveApprovalDecision(record: ApprovalDecisionRecord): Record<string, ApprovalDecisionRecord> {
  const prev = loadApprovalDecisions();
  const next = { ...prev, [record.itemId]: record };
  saveStored(APPROVAL_DECISIONS_KEY, next);
  return next;
}

export function buildUnifiedApprovalQueue(params: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  parties: PartyRecord[];
  cheques: ChequeItem[];
  decisions?: Record<string, ApprovalDecisionRecord>;
}): ApprovalQueueItem[] {
  const { journals, invoices, parties, cheques, decisions = {} } = params;
  const items: ApprovalQueueItem[] = [];

  for (const j of journals) {
    if (j.status === 'پیش‌نویس' || j.approvalStatus === 'pending') {
      const id = `journal:${j.id}`;
      items.push({
        id,
        sourceId: j.id,
        kind: 'journal',
        refNumber: j.docNumber,
        title: j.description || `سند حسابداری ${j.docNumber}`,
        partyName: j.partyName || j.accountName || 'سند عمومی',
        date: j.date,
        amountIrr: Math.max(j.debit || 0, j.credit || 0),
        reason: 'سند پیش‌نویس نیازمند قطعی‌سازی مدیر مالی',
        decision: decisions[id],
      });
    }
  }

  for (const inv of invoices) {
    if (inv.status === 'ابطال‌شده' || inv.status === 'تسویه شده') continue;
    const party = parties.find(
      (p) => (inv.partyCode && p.code === inv.partyCode) || p.name.trim() === inv.partyName.trim()
    );
    const credit = party ? computePartyCreditProfile(party, invoices, cheques) : null;

    if (inv.status === 'در انتظار تایید') {
      const id = `invoice_pending:${inv.id}`;
      items.push({
        id,
        sourceId: inv.id,
        kind: 'invoice_pending',
        refNumber: inv.invoiceNumber,
        title: `فاکتور ${INVOICE_TYPE_FA[inv.invoiceType]} — ${inv.partyName}`,
        partyName: inv.partyName,
        date: inv.date,
        amountIrr: inv.amount || 0,
        reason:
          credit && credit.utilizationPct > 100
            ? `در انتظار تایید (عبور از سقف اعتبار: ${credit.utilizationPct.toLocaleString('fa-IR')}٪)`
            : 'فاکتور در انتظار تایید نهایی مدیر',
        riskTier: credit?.tier,
        decision: decisions[id],
      });
      continue;
    }

    if (
      inv.invoiceType === 'sale' &&
      credit &&
      credit.creditLimitIrr > 0 &&
      credit.utilizationPct > 100 &&
      (inv.creditAmount || 0) > 0
    ) {
      const id = `invoice_credit:${inv.id}`;
      if (!decisions[id]) {
        items.push({
          id,
          sourceId: inv.id,
          kind: 'invoice_credit',
          refNumber: inv.invoiceNumber,
          title: `هشدار سقف اعتبار — ${inv.partyName}`,
          partyName: inv.partyName,
          date: inv.date,
          amountIrr: inv.creditAmount || inv.amount || 0,
          reason: `مانده باز مشتری (${credit.utilizationPct.toLocaleString('fa-IR')}٪) از سقف اعتبار عبور کرده است`,
          riskTier: credit.tier,
        });
      }
    }
  }

  return items;
}
