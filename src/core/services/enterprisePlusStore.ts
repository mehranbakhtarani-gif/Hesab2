import { getTodayShamsi, normalizeFuzzyText } from '../domain/accountingData';
import {
  assertPeriodUnlocked,
  assertValidShamsiDate,
  getAccountTitleFromChart,
  resolveAccountCode,
} from '../domain/accountingPrimitives';
import type { AccountNode, AutoAccountMapping, CurrencyRate, EmployeeRecord, ForeignCurrencyCode, InvoiceRecord, JournalEntry, PartyRecord, PriceTierKey } from '../domain/types';

type JournalLineItem = NonNullable<JournalEntry['lineItems']>[number];

/* ============================================================================
 * 1. CONTRACTING & PROGRESS STATEMENTS (پیمانکاری و صورت وضعیت)
 * ============================================================================ */

export interface ContractRecord {
  id: string;
  contractNumber: string;
  title: string;
  employerName: string;
  totalAmountIrr: number;
  startDate: string;
  endDate: string;
  retentionPct: number; // سپرده حسن انجام کار (%)
  insurancePct: number; // سپرده بیمه پیمانکار (%)
  prepaymentIrr: number;
  actualCostIrr: number;
  status: 'فعال' | 'تکمیل شده' | 'معلق';
  notes?: string;
}

export interface ProgressStatementRecord {
  id: string;
  contractId: string;
  statementNumber: string;
  date: string;
  cumulativePct: number;
  periodWorkIrr: number;
  retentionWithheldIrr: number;
  insuranceWithheldIrr: number;
  prepaymentAmortizationIrr: number;
  netPayableIrr: number;
  status: 'پیش‌نویس' | 'در انتظار تایید' | 'تایید شده' | 'تسویه شده';
}

export function calculateProgressStatement(params: {
  contract: ContractRecord;
  periodWorkIrr: number;
  cumulativePct: number;
  prepaymentAmortizationIrr?: number;
}): {
  retentionWithheldIrr: number;
  insuranceWithheldIrr: number;
  prepaymentAmortizationIrr: number;
  netPayableIrr: number;
} {
  const work = Math.max(0, Math.round(params.periodWorkIrr));
  const retentionWithheldIrr = Math.round((work * Math.max(0, params.contract.retentionPct)) / 100);
  const insuranceWithheldIrr = Math.round((work * Math.max(0, params.contract.insurancePct)) / 100);
  const prepay = Math.max(0, Math.round(params.prepaymentAmortizationIrr ?? 0));
  const netPayableIrr = Math.max(0, work - retentionWithheldIrr - insuranceWithheldIrr - prepay);
  return {
    retentionWithheldIrr,
    insuranceWithheldIrr,
    prepaymentAmortizationIrr: prepay,
    netPayableIrr,
  };
}

/* ============================================================================
 * 2. SALES ORDERS & APPROVAL CARTABLE (سفارش فروش و کارتابل تاییدات)
 * ============================================================================ */

export type SalesOrderStage = 'پیش‌فاکتور' | 'سفارش فروش' | 'حواله خروج' | 'تبدیل به فاکتور' | 'رد شده';

export interface SalesOrderLine {
  sku: string;
  productName: string;
  qty: number;
  unitPriceIrr: number;
  discountPct?: number;
}

export interface SalesOrderRecord {
  id: string;
  orderNumber: string;
  date: string;
  customerName: string;
  warehouse: string;
  stage: SalesOrderStage;
  approvalStatus: 'در انتظار' | 'تایید شده' | 'رد شده';
  lines: SalesOrderLine[];
  totalAmountIrr: number;
  notes?: string;
}

export interface ApprovalItemRecord {
  id: string;
  module: 'سفارش فروش' | 'قرارداد پیمانکاری' | 'انبارگردانی' | 'سفارش تولید' | 'سند مالی' | 'تسویه امانی';
  refNumber: string;
  title: string;
  requestedBy: string;
  date: string;
  amountIrr: number;
  status: 'در انتظار' | 'تایید شده' | 'رد شده';
  comment?: string;
}

/* ============================================================================
 * 3. CONSIGNMENT INVOICES (فاکتورهای امانی و حق‌العمل‌کاری)
 * ============================================================================ */

export interface ConsignmentRecord {
  id: string;
  docNumber: string;
  direction: 'outgoing' | 'incoming'; // امانی خروجی (نزد مشتری) / امانی ورودی (نزد ما)
  partyName: string;
  sku: string;
  productName: string;
  date: string;
  deliveredQty: number;
  soldQty: number;
  returnedQty: number;
  unitPriceIrr: number;
  commissionPct: number;
  status: 'باز' | 'تسویه جزئی' | 'تسویه شده';
}

export function computeConsignmentSummary(rec: ConsignmentRecord) {
  const remainingQty = Math.max(0, rec.deliveredQty - rec.soldQty - rec.returnedQty);
  const grossSoldIrr = rec.soldQty * rec.unitPriceIrr;
  const commissionIrr = Math.round((grossSoldIrr * rec.commissionPct) / 100);
  const netSettleIrr = Math.max(0, grossSoldIrr - commissionIrr);
  return { remainingQty, grossSoldIrr, commissionIrr, netSettleIrr };
}

/* ============================================================================
 * 4. PROMISSORY NOTES, GUARANTEE CHEQUES & PRINT TEMPLATES (سفته و قالب چاپ چک)
 * ============================================================================ */

export interface PromissoryNoteRecord {
  id: string;
  serialNumber: string;
  kind: 'سفته' | 'چک تضمینی' | 'چک امانی';
  direction: 'پرداختنی' | 'دریافتنی';
  partyName: string;
  faceValueIrr: number;
  issueDate: string;
  dueDate: string;
  purpose: string;
  contractRef?: string;
  status: 'فعال نزد طرف' | 'فعال نزد صندوق' | 'آزاد شده' | 'ضبط / مطالبه شده';
}

export interface ChequeFieldOffset {
  xMm: number;
  yMm: number;
  fontSizePt: number;
}

export interface ChequePrintTemplate {
  id: string;
  bankName: string;
  widthMm: number;
  heightMm: number;
  fields: {
    date: ChequeFieldOffset;
    amountWords: ChequeFieldOffset;
    payee: ChequeFieldOffset;
    amountNumeric: ChequeFieldOffset;
    sayadiId: ChequeFieldOffset;
  };
}

export const DEFAULT_CHEQUE_PRINT_TEMPLATES: ChequePrintTemplate[] = [
  {
    id: 'mellat',
    bankName: 'بانک ملت',
    widthMm: 170,
    heightMm: 80,
    fields: {
      date: { xMm: 128, yMm: 12, fontSizePt: 11 },
      amountWords: { xMm: 22, yMm: 26, fontSizePt: 10 },
      payee: { xMm: 22, yMm: 38, fontSizePt: 11 },
      amountNumeric: { xMm: 122, yMm: 52, fontSizePt: 12 },
      sayadiId: { xMm: 12, yMm: 12, fontSizePt: 9 },
    },
  },
  {
    id: 'melli',
    bankName: 'بانک ملی',
    widthMm: 170,
    heightMm: 80,
    fields: {
      date: { xMm: 130, yMm: 11, fontSizePt: 11 },
      amountWords: { xMm: 20, yMm: 25, fontSizePt: 10 },
      payee: { xMm: 20, yMm: 37, fontSizePt: 11 },
      amountNumeric: { xMm: 120, yMm: 50, fontSizePt: 12 },
      sayadiId: { xMm: 12, yMm: 10, fontSizePt: 9 },
    },
  },
  {
    id: 'saman',
    bankName: 'بانک سامان',
    widthMm: 170,
    heightMm: 80,
    fields: {
      date: { xMm: 126, yMm: 13, fontSizePt: 11 },
      amountWords: { xMm: 24, yMm: 28, fontSizePt: 10 },
      payee: { xMm: 24, yMm: 40, fontSizePt: 11 },
      amountNumeric: { xMm: 118, yMm: 54, fontSizePt: 12 },
      sayadiId: { xMm: 14, yMm: 13, fontSizePt: 9 },
    },
  },
  {
    id: 'tejarat',
    bankName: 'بانک تجارت',
    widthMm: 170,
    heightMm: 80,
    fields: {
      date: { xMm: 129, yMm: 12, fontSizePt: 11 },
      amountWords: { xMm: 20, yMm: 27, fontSizePt: 10 },
      payee: { xMm: 20, yMm: 39, fontSizePt: 11 },
      amountNumeric: { xMm: 121, yMm: 53, fontSizePt: 12 },
      sayadiId: { xMm: 12, yMm: 11, fontSizePt: 9 },
    },
  },
];

/* ============================================================================
 * 5. 3-LEVEL PRODUCT CATEGORIES, PRICE LISTS, STOCKTAKING & SERIALS
 * ============================================================================ */

export interface ProductCategoryNode {
  id: string;
  code: string; // e.g. "01", "0102", "010203"
  name: string;
  level: 1 | 2 | 3;
  parentId?: string;
}

export function generateNextCategoryCode(
  categories: ProductCategoryNode[],
  level: 1 | 2 | 3,
  parentId?: string
): string {
  const siblings = categories.filter((c) => c.level === level && (c.parentId ?? '') === (parentId ?? ''));
  const maxNum = siblings.reduce((mx, c) => {
    const tail = Number(c.code.slice(-2)) || 0;
    return Math.max(mx, tail);
  }, 0);
  const nextTail = String(maxNum + 1).padStart(2, '0');
  if (level === 1 || !parentId) return nextTail;
  const parent = categories.find((c) => c.id === parentId);
  return `${parent?.code ?? '00'}${nextTail}`;
}

export interface CustomPriceListTier {
  minQty: number;
  discountPct: number;
}

export interface CustomPriceListRecord {
  id: string;
  title: string;
  targetType: 'tier' | 'party';
  targetValue: string; // e.g. "vip" or party name
  validFrom: string;
  validTo: string;
  active: boolean;
  overrides: Array<{
    sku: string;
    productName: string;
    specialUnitPriceIrr: number;
    tiers: CustomPriceListTier[];
  }>;
}

export interface StocktakingCountLine {
  sku: string;
  productName: string;
  systemQty: number;
  unitCostIrr: number;
  count1: number | null;
  count2: number | null;
  count3: number | null;
  finalQty: number | null;
}

export interface StocktakingSessionRecord {
  id: string;
  sessionCode: string;
  warehouse: string;
  date: string;
  frozen: boolean;
  committeeMembers: string;
  status: 'شمارش اول' | 'شمارش دوم' | 'شمارش سوم' | 'نهایی شده';
  lines: StocktakingCountLine[];
}

export function computeStocktakingVariance(session: StocktakingSessionRecord) {
  let shortageValueIrr = 0;
  let surplusValueIrr = 0;
  let discrepancyCount = 0;
  for (const line of session.lines) {
    const measured = line.finalQty ?? line.count3 ?? line.count2 ?? line.count1;
    if (measured === null) continue;
    const diff = measured - line.systemQty;
    if (diff !== 0) discrepancyCount += 1;
    if (diff < 0) shortageValueIrr += Math.abs(diff) * line.unitCostIrr;
    if (diff > 0) surplusValueIrr += diff * line.unitCostIrr;
  }
  return {
    shortageValueIrr: Math.round(shortageValueIrr),
    surplusValueIrr: Math.round(surplusValueIrr),
    netVarianceIrr: Math.round(surplusValueIrr - shortageValueIrr),
    discrepancyCount,
  };
}

export interface SerialLotRecord {
  id: string;
  sku: string;
  productName: string;
  serialOrImei: string;
  batchCode?: string;
  expiryDate?: string;
  warrantyUntil?: string;
  warehouse: string;
  status: 'موجود' | 'فروخته شده' | 'مرجوعی' | 'منقضی';
}

/* ============================================================================
 * 6. MULTI-LEVEL COST & INCOME CENTERS (مراکز هزینه و درآمد چندسطحی)
 * ============================================================================ */

export interface MultiLevelCenterNode {
  id: string;
  code: string;
  name: string;
  kind: 'cost' | 'income';
  level: 1 | 2 | 3;
  parentId?: string;
  budgetIrr: number;
  directActualIrr: number;
  manager?: string;
}

export function computeCenterRollupIrr(
  nodeId: string,
  nodes: MultiLevelCenterNode[]
): number {
  const self = nodes.find((n) => n.id === nodeId);
  if (!self) return 0;
  const children = nodes.filter((n) => n.parentId === nodeId);
  const childrenTotal = children.reduce(
    (sum, child) => sum + computeCenterRollupIrr(child.id, nodes),
    0
  );
  return self.directActualIrr + childrenTotal;
}

/* ============================================================================
 * 7. PRODUCTION ORDERS, WIP, VARIANCE & REVERSAL (تولید پیشرفته)
 * ============================================================================ */

export interface ProductionOrderRecord {
  id: string;
  orderNumber: string;
  productSku: string;
  productName: string;
  date: string;
  plannedQty: number;
  completedQty: number;
  wipQty: number;
  standardMaterialCostIrr: number;
  actualMaterialCostIrr: number;
  overheadCostIrr: number;
  status: 'برنامه‌ریزی شده' | 'در جریان ساخت (WIP)' | 'تکمیل شده' | 'برگشت خورده';
  reversalReason?: string;
}

export function computeProductionVariance(order: ProductionOrderRecord) {
  const varianceIrr = order.actualMaterialCostIrr - order.standardMaterialCostIrr;
  const variancePct =
    order.standardMaterialCostIrr > 0
      ? Number(((varianceIrr / order.standardMaterialCostIrr) * 100).toFixed(1))
      : 0;
  const totalUnitCostIrr =
    order.completedQty > 0
      ? Math.round((order.actualMaterialCostIrr + order.overheadCostIrr) / order.completedQty)
      : 0;
  return { varianceIrr, variancePct, totalUnitCostIrr };
}

/* ============================================================================
 * 8. PAYROLL TIMESHEET & BANK PAYMENT FILE (پایا / ساتنا)
 * ============================================================================ */

export interface PayrollTimesheetRow {
  employeeId: string;
  fullName: string;
  personnelCode: string;
  iban: string;
  baseSalaryIrr: number;
  overtimeHours: number;
  shiftHours: number;
  missionDays: number;
  loanDeductionIrr: number;
}

export interface PayrollTimesheetPolicy {
  monthlyStandardHours: number;
  overtimeMultiplier: number;
  shiftBonusMultiplier: number;
  daysInMonth: number;
}

export const DEFAULT_TIMESHEET_POLICY_1404: PayrollTimesheetPolicy = {
  monthlyStandardHours: 220,
  overtimeMultiplier: 1.4,
  shiftBonusMultiplier: 0.225,
  daysInMonth: 30,
};

export function computeTimesheetNetPay(
  row: PayrollTimesheetRow,
  policy: Partial<PayrollTimesheetPolicy> = {}
) {
  const monthlyHours =
    policy.monthlyStandardHours && policy.monthlyStandardHours > 0
      ? policy.monthlyStandardHours
      : DEFAULT_TIMESHEET_POLICY_1404.monthlyStandardHours;
  const overtimeMult =
    policy.overtimeMultiplier && policy.overtimeMultiplier >= 0
      ? policy.overtimeMultiplier
      : DEFAULT_TIMESHEET_POLICY_1404.overtimeMultiplier;
  const shiftMult =
    policy.shiftBonusMultiplier && policy.shiftBonusMultiplier >= 0
      ? policy.shiftBonusMultiplier
      : DEFAULT_TIMESHEET_POLICY_1404.shiftBonusMultiplier;
  const daysInMonth =
    policy.daysInMonth && policy.daysInMonth > 0
      ? policy.daysInMonth
      : DEFAULT_TIMESHEET_POLICY_1404.daysInMonth;

  const hourly = row.baseSalaryIrr / monthlyHours;
  const overtimePayIrr = Math.round(row.overtimeHours * hourly * overtimeMult);
  const shiftPayIrr = Math.round(row.shiftHours * hourly * shiftMult);
  const missionPayIrr = Math.round(row.missionDays * (row.baseSalaryIrr / daysInMonth));
  const grossIrr = row.baseSalaryIrr + overtimePayIrr + shiftPayIrr + missionPayIrr;
  const netPayableIrr = Math.max(0, grossIrr - row.loanDeductionIrr);
  return { overtimePayIrr, shiftPayIrr, missionPayIrr, grossIrr, netPayableIrr };
}

export function buildBankPayaCsv(rows: PayrollTimesheetRow[], periodLabel: string): string {
  const header = 'ROW,PERIOD,PERSONNEL_CODE,FULL_NAME,IBAN,NET_PAYABLE_IRR,DESCRIPTION';
  const lines = rows.map((row, idx) => {
    const calc = computeTimesheetNetPay(row);
    const esc = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
    return [
      idx + 1,
      esc(periodLabel),
      esc(row.personnelCode),
      esc(row.fullName),
      esc(row.iban),
      calc.netPayableIrr,
      esc(`واریز حقوق ${periodLabel}`),
    ].join(',');
  });
  return `\uFEFF${header}\n${lines.join('\n')}`;
}

/* ============================================================================
 * 9. FIXED ASSET LIFECYCLE EVENTS (پلاک، تحویل، تجدید ارزیابی و انبارگردانی)
 * ============================================================================ */

export interface AssetLifecycleEvent {
  id: string;
  assetCode: string;
  assetName: string;
  kind: 'انتقال تحویل‌گیرنده' | 'تجدید ارزیابی' | 'مخارج سرمایه‌ای' | 'انبارگردانی اموال';
  date: string;
  fromLocation?: string;
  toLocation?: string;
  custodian?: string;
  amountDeltaIrr?: number;
  notes: string;
}

/* ============================================================================
 * 10. SMS TEMPLATES & LOGS (سامانه پیامک واقعی)
 * ============================================================================ */

export interface SmsTemplateRecord {
  id: string;
  title: string;
  category: 'سررسید چک' | 'یادآور بدهی' | 'صدور فاکتور' | 'عمومی';
  body: string;
}

export interface SmsLogRecord {
  id: string;
  timestamp: string;
  recipients: string[];
  message: string;
  provider?: string;
  ok: boolean;
  detail: string;
}

/* ============================================================================
 * 11. HARDWARE ADAPTERS & BANK STATEMENT PRESETS (سخت‌افزار و بانک‌های ایران)
 * ============================================================================ */

export interface HardwareDeviceConfig {
  id: string;
  kind: 'pos' | 'scale' | 'label_printer' | 'receipt_printer' | 'cash_drawer' | 'caller_id';
  label: string;
  vendor: string;
  connection: 'serial' | 'usb_hid' | 'lan_ip' | 'browser_print';
  endpoint: string; // COM3 or 192.168.1.50:9100
  enabled: boolean;
}

export interface BankCsvPreset {
  id: string;
  bankName: string;
  dateCol: string;
  descCol: string;
  debitCol: string;
  creditCol: string;
  refCol: string;
}

export const IRAN_BANK_CSV_PRESETS: BankCsvPreset[] = [
  { id: 'mellat', bankName: 'بانک ملت', dateCol: 'تاریخ', descCol: 'شرح عملیات', debitCol: 'برداشت', creditCol: 'واریز', refCol: 'شماره پیگیری' },
  { id: 'melli', bankName: 'بانک ملی', dateCol: 'تاریخ سند', descCol: 'توضیحات', debitCol: 'بدهکار', creditCol: 'بستانکار', refCol: 'کد پیگیری' },
  { id: 'saderat', bankName: 'بانک صادرات', dateCol: 'تاریخ', descCol: 'شرح', debitCol: 'برداشت', creditCol: 'واریز', refCol: 'سریال' },
  { id: 'tejarat', bankName: 'بانک تجارت', dateCol: 'تاریخ تراکنش', descCol: 'شرح سند', debitCol: 'مبلغ برداشت', creditCol: 'مبلغ واریز', refCol: 'شماره ارجاع' },
  { id: 'saman', bankName: 'بانک سامان', dateCol: 'تاریخ', descCol: 'شرح تراکنش', debitCol: 'بدهکار (ریال)', creditCol: 'بستانکار (ریال)', refCol: 'شناسه' },
  { id: 'pasargad', bankName: 'بانک پاسارگاد', dateCol: 'تاریخ', descCol: 'توضیحات', debitCol: 'مبلغ برداشت', creditCol: 'مبلغ واریز', refCol: 'شماره مرجع' },
  { id: 'sepah', bankName: 'بانک سپه', dateCol: 'تاریخ', descCol: 'شرح عملیات', debitCol: 'برداشت', creditCol: 'واریز', refCol: 'شماره فیش' },
  { id: 'ayandeh', bankName: 'بانک آینده', dateCol: 'تاریخ', descCol: 'شرح', debitCol: 'برداشت', creditCol: 'واریز', refCol: 'کد رهگیری' },
];

/* ============================================================================
 * 12. MULTI-CURRENCY BALANCE REPORT (تراز ارزی تفکیکی)
 * ============================================================================ */

export interface FxBalanceRow {
  currencyCode: ForeignCurrencyCode;
  partyName: string;
  invoiceCount: number;
  foreignOpenAmount: number;
  bookValueIrr: number;
  currentRateIrr: number;
  revaluedIrr: number;
  unrealizedDiffIrr: number;
}

export function computeMultiCurrencyBalances(
  invoices: InvoiceRecord[],
  currencies: CurrencyRate[]
): FxBalanceRow[] {
  const rateMap = new Map<ForeignCurrencyCode, number>();
  for (const c of currencies) rateMap.set(c.code, c.rateToIrr);

  const agg = new Map<string, FxBalanceRow>();
  for (const inv of invoices) {
    if (inv.currencyCode === 'IRR' || inv.status === 'ابطال‌شده' || inv.invoiceType === 'proforma') continue;
    const openIrr = Math.max(0, inv.creditAmount);
    if (openIrr <= 0) continue;
    const sign = inv.invoiceType === 'purchase' || inv.invoiceType === 'sale_return' ? -1 : 1;
    const bookRate = inv.exchangeRate > 0 ? inv.exchangeRate : rateMap.get(inv.currencyCode) ?? 1;
    const currentRate = rateMap.get(inv.currencyCode) ?? bookRate;
    const openForeign = openIrr / bookRate;
    const revalued = Math.round(openForeign * currentRate);
    const key = `${inv.currencyCode}::${inv.partyName}`;
    const existing = agg.get(key) ?? {
      currencyCode: inv.currencyCode,
      partyName: inv.partyName,
      invoiceCount: 0,
      foreignOpenAmount: 0,
      bookValueIrr: 0,
      currentRateIrr: currentRate,
      revaluedIrr: 0,
      unrealizedDiffIrr: 0,
    };
    existing.invoiceCount += 1;
    existing.foreignOpenAmount = Number((existing.foreignOpenAmount + sign * openForeign).toFixed(2));
    existing.bookValueIrr += sign * openIrr;
    existing.revaluedIrr += sign * revalued;
    existing.unrealizedDiffIrr = existing.revaluedIrr - existing.bookValueIrr;
    agg.set(key, existing);
  }
  return Array.from(agg.values()).sort((a, b) => Math.abs(b.revaluedIrr) - Math.abs(a.revaluedIrr));
}

/* ============================================================================
 * LOCAL STORAGE PERSISTENCE & INITIAL SEED STATE
 * ============================================================================ */

export interface EnterprisePlusState {
  contracts: ContractRecord[];
  statements: ProgressStatementRecord[];
  salesOrders: SalesOrderRecord[];
  approvals: ApprovalItemRecord[];
  consignments: ConsignmentRecord[];
  promissoryNotes: PromissoryNoteRecord[];
  chequeTemplates: ChequePrintTemplate[];
  categories: ProductCategoryNode[];
  priceLists: CustomPriceListRecord[];
  productImages: Record<string, string>; // sku -> dataUrl
  stocktakings: StocktakingSessionRecord[];
  serialLots: SerialLotRecord[];
  centers: MultiLevelCenterNode[];
  productionOrders: ProductionOrderRecord[];
  timesheets: PayrollTimesheetRow[];
  assetEvents: AssetLifecycleEvent[];
  smsTemplates: SmsTemplateRecord[];
  smsLogs: SmsLogRecord[];
  hardwareDevices: HardwareDeviceConfig[];
}

export const ENTERPRISE_PLUS_STORAGE_KEY = 'billion_hesab_enterprise_plus_v1';

export function buildDefaultEnterprisePlusState(
  employees: EmployeeRecord[] = [],
  parties: PartyRecord[] = []
): EnterprisePlusState {
  const today = getTodayShamsi();
  const sampleParty1 = parties[0]?.name || 'مجتمع صنعتی کاوه';
  const sampleParty2 = parties[1]?.name || 'شرکت نگین بافت';

  return {
    contracts: [
      {
        id: 'cnt-1',
        contractNumber: 'CT-1404-01',
        title: 'قرارداد تجهیز و تامین نخ پروژه صنعتی کاوه',
        employerName: sampleParty1,
        totalAmountIrr: 4_500_000_000,
        startDate: '۱۴۰۴/۰۱/۲۰',
        endDate: '۱۴۰۴/۱۲/۲۰',
        retentionPct: 10,
        insurancePct: 5,
        prepaymentIrr: 600_000_000,
        actualCostIrr: 1_950_000_000,
        status: 'فعال',
      },
    ],
    statements: [
      {
        id: 'st-1',
        contractId: 'cnt-1',
        statementNumber: 'PS-01',
        date: today,
        cumulativePct: 40,
        periodWorkIrr: 1_800_000_000,
        retentionWithheldIrr: 180_000_000,
        insuranceWithheldIrr: 90_000_000,
        prepaymentAmortizationIrr: 200_000_000,
        netPayableIrr: 1_330_000_000,
        status: 'تایید شده',
      },
    ],
    salesOrders: [
      {
        id: 'so-1',
        orderNumber: 'SO-1404-101',
        date: today,
        customerName: sampleParty2,
        warehouse: 'انبار مرکزی FIFO',
        stage: 'سفارش فروش',
        approvalStatus: 'در انتظار',
        lines: [
          { sku: 'YRN-POY-150', productName: 'نخ پلی‌استر POY 150/48', qty: 500, unitPriceIrr: 420_000 },
        ],
        totalAmountIrr: 210_000_000,
        notes: 'تحویل فاز اول هفته آینده',
      },
    ],
    approvals: [
      {
        id: 'ap-1',
        module: 'سفارش فروش',
        refNumber: 'SO-1404-101',
        title: `تایید سفارش فروش ${sampleParty2}`,
        requestedBy: 'واحد فروش',
        date: today,
        amountIrr: 210_000_000,
        status: 'در انتظار',
      },
    ],
    consignments: [
      {
        id: 'cs-1',
        docNumber: 'CNG-1404-01',
        direction: 'outgoing',
        partyName: sampleParty2,
        sku: 'YRN-DTY-300',
        productName: 'نخ DTY 300/96 سفید',
        date: today,
        deliveredQty: 400,
        soldQty: 180,
        returnedQty: 20,
        unitPriceIrr: 480_000,
        commissionPct: 5,
        status: 'تسویه جزئی',
      },
    ],
    promissoryNotes: [
      {
        id: 'pn-1',
        serialNumber: 'SFT-884210',
        kind: 'سفته',
        direction: 'پرداختنی',
        partyName: sampleParty1,
        faceValueIrr: 500_000_000,
        issueDate: '۱۴۰۴/۰۲/۱۰',
        dueDate: '۱۴۰۴/۱۲/۲۹',
        purpose: 'تضمین حسن انجام تعهدات قرارداد CT-1404-01',
        contractRef: 'CT-1404-01',
        status: 'فعال نزد طرف',
      },
    ],
    chequeTemplates: DEFAULT_CHEQUE_PRINT_TEMPLATES,
    categories: [
      { id: 'cat-1', code: '01', name: 'نخ و الیاف', level: 1 },
      { id: 'cat-1-1', code: '0101', name: 'نخ پلی‌استر', level: 2, parentId: 'cat-1' },
      { id: 'cat-1-1-1', code: '010101', name: 'POY خام', level: 3, parentId: 'cat-1-1' },
      { id: 'cat-1-1-2', code: '010102', name: 'DTY تابیده', level: 3, parentId: 'cat-1-1' },
      { id: 'cat-2', code: '02', name: 'مواد شیمیایی و رنگ', level: 1 },
      { id: 'cat-2-1', code: '0201', name: 'رنگ دیسپرس', level: 2, parentId: 'cat-2' },
    ],
    priceLists: [
      {
        id: 'pl-vip',
        title: 'لیست قیمت ویژه مشتریان VIP',
        targetType: 'tier',
        targetValue: 'vip',
        validFrom: '۱۴۰۴/۰۱/۰۱',
        validTo: '۱۴۰۴/۱۲/۲۹',
        active: true,
        overrides: [
          {
            sku: 'YRN-POY-150',
            productName: 'نخ پلی‌استر POY 150/48',
            specialUnitPriceIrr: 398_000,
            tiers: [
              { minQty: 500, discountPct: 2 },
              { minQty: 1500, discountPct: 4.5 },
            ],
          },
        ],
      },
    ],
    productImages: {},
    stocktakings: [
      {
        id: 'stk-1',
        sessionCode: 'INV-CNT-1404-01',
        warehouse: 'انبار مرکزی FIFO',
        date: today,
        frozen: false,
        committeeMembers: 'مدیر انبار · حسابرس داخلی',
        status: 'شمارش اول',
        lines: [
          {
            sku: 'YRN-POY-150',
            productName: 'نخ پلی‌استر POY 150/48',
            systemQty: 1200,
            unitCostIrr: 310_000,
            count1: 1192,
            count2: null,
            count3: null,
            finalQty: null,
          },
        ],
      },
    ],
    serialLots: [
      {
        id: 'ser-1',
        sku: 'YRN-POY-150',
        productName: 'نخ پلی‌استر POY 150/48',
        serialOrImei: 'SN-1404-000188',
        batchCode: 'BATCH-A9',
        expiryDate: '۱۴۰۶/۰۶/۳۰',
        warrantyUntil: '۱۴۰۵/۰۶/۳۰',
        warehouse: 'انبار مرکزی FIFO',
        status: 'موجود',
      },
    ],
    centers: [
      { id: 'cc-1', code: '10', name: 'واحد تولید', kind: 'cost', level: 1, budgetIrr: 1_200_000_000, directActualIrr: 320_000_000, manager: 'مدیر تولید' },
      { id: 'cc-1-1', code: '1010', name: 'سالن تکسچرینگ', kind: 'cost', level: 2, parentId: 'cc-1', budgetIrr: 700_000_000, directActualIrr: 540_000_000 },
      { id: 'cc-1-1-1', code: '101010', name: 'خط دوک‌پیچی ۱', kind: 'cost', level: 3, parentId: 'cc-1-1', budgetIrr: 260_000_000, directActualIrr: 190_000_000 },
      { id: 'ic-1', code: '20', name: 'درآمد فروش داخلی', kind: 'income', level: 1, budgetIrr: 5_000_000_000, directActualIrr: 0, manager: 'مدیر فروش' },
      { id: 'ic-1-1', code: '2010', name: 'شعبه تهران', kind: 'income', level: 2, parentId: 'ic-1', budgetIrr: 3_200_000_000, directActualIrr: 2_650_000_000 },
      { id: 'ic-1-2', code: '2020', name: 'فروش عمده شهرستان', kind: 'income', level: 2, parentId: 'ic-1', budgetIrr: 1_800_000_000, directActualIrr: 1_410_000_000 },
    ],
    productionOrders: [
      {
        id: 'po-1',
        orderNumber: 'PRD-1404-041',
        productSku: 'YRN-DTY-300',
        productName: 'نخ DTY 300/96 سفید',
        date: today,
        plannedQty: 1000,
        completedQty: 750,
        wipQty: 250,
        standardMaterialCostIrr: 320_000_000,
        actualMaterialCostIrr: 334_000_000,
        overheadCostIrr: 48_000_000,
        status: 'در جریان ساخت (WIP)',
      },
    ],
    timesheets: employees.slice(0, 5).map((e, i) => ({
      employeeId: e.id,
      fullName: e.fullName,
      personnelCode: e.personnelCode,
      iban: `IR060120020000000${String(10001 + i)}`,
      baseSalaryIrr: e.baseMonthlySalaryIrr,
      overtimeHours: e.overtimeHours ?? 8,
      shiftHours: 0,
      missionDays: 1,
      loanDeductionIrr: e.loanInstallmentDeductionIrr ?? 0,
    })),
    assetEvents: [],
    smsTemplates: [
      {
        id: 'tpl-cheque',
        title: 'یادآور سررسید چک',
        category: 'سررسید چک',
        body: '{{party}} گرامی، یادآور می‌شود چک شماره {{ref}} به مبلغ {{amount}} در تاریخ {{date}} سررسید می‌شود.',
      },
      {
        id: 'tpl-debt',
        title: 'یادآور تسویه حساب',
        category: 'یادآور بدهی',
        body: '{{party}} محترم، مانده بدهی شما مبلغ {{amount}} است. لطفاً جهت تسویه اقدام فرمایید.',
      },
      {
        id: 'tpl-invoice',
        title: 'اعلام صدور فاکتور',
        category: 'صدور فاکتور',
        body: '{{party}} عزیز، فاکتور شماره {{ref}} به مبلغ {{amount}} صادر گردید. با تشکر از خرید شما.',
      },
    ],
    smsLogs: [],
    hardwareDevices: [
      { id: 'hw-pos', kind: 'pos', label: 'کارتخوان بانکی (POS)', vendor: 'به‌پرداخت ملت / سامان‌کیش / ایران‌کیش', connection: 'serial', endpoint: 'COM3', enabled: false },
      { id: 'hw-scale', kind: 'scale', label: 'ترازوی دیجیتال / بارکدزن', vendor: 'پند / محک / توزین صدر', connection: 'serial', endpoint: 'COM4', enabled: false },
      { id: 'hw-label', kind: 'label_printer', label: 'چاپگر لیبل بارکد', vendor: 'Bixolon / Zebra / TSC', connection: 'browser_print', endpoint: '58x40mm', enabled: true },
      { id: 'hw-receipt', kind: 'receipt_printer', label: 'فیش‌پرینتر حرارتی', vendor: 'Epson / Bixolon', connection: 'browser_print', endpoint: '80mm', enabled: true },
      { id: 'hw-drawer', kind: 'cash_drawer', label: 'کشوی پول فروشگاهی', vendor: 'RJ11 via POS Printer', connection: 'serial', endpoint: 'COM1', enabled: false },
      { id: 'hw-cid', kind: 'caller_id', label: 'نمایشگر شماره تماس (Caller ID)', vendor: 'USB HID / TCI', connection: 'usb_hid', endpoint: 'USB-CID', enabled: false },
    ],
  };
}

export function createEmptyEnterprisePlusState(): EnterprisePlusState {
  return {
    contracts: [],
    statements: [],
    salesOrders: [],
    approvals: [],
    consignments: [],
    promissoryNotes: [],
    chequeTemplates: DEFAULT_CHEQUE_PRINT_TEMPLATES,
    categories: [],
    priceLists: [],
    productImages: {},
    stocktakings: [],
    serialLots: [],
    centers: [],
    productionOrders: [],
    timesheets: [],
    assetEvents: [],
    smsTemplates: [
      {
        id: 'tpl-cheque',
        title: 'یادآور سررسید چک',
        category: 'سررسید چک',
        body: '{{party}} گرامی، یادآور می‌شود چک شماره {{ref}} به مبلغ {{amount}} در تاریخ {{date}} سررسید می‌شود.',
      },
      {
        id: 'tpl-debt',
        title: 'یادآور تسویه حساب',
        category: 'یادآور بدهی',
        body: '{{party}} محترم، مانده بدهی شما مبلغ {{amount}} است. لطفاً جهت تسویه اقدام فرمایید.',
      },
      {
        id: 'tpl-invoice',
        title: 'اعلام صدور فاکتور',
        category: 'صدور فاکتور',
        body: '{{party}} عزیز، فاکتور شماره {{ref}} به مبلغ {{amount}} صادر گردید. با تشکر از خرید شما.',
      },
    ],
    smsLogs: [],
    hardwareDevices: [
      { id: 'hw-pos', kind: 'pos', label: 'کارتخوان بانکی (POS)', vendor: 'به‌پرداخت ملت / سامان‌کیش / ایران‌کیش', connection: 'serial', endpoint: 'COM3', enabled: false },
      { id: 'hw-scale', kind: 'scale', label: 'ترازوی دیجیتال / بارکدزن', vendor: 'پند / محک / توزین صدر', connection: 'serial', endpoint: 'COM4', enabled: false },
      { id: 'hw-label', kind: 'label_printer', label: 'چاپگر لیبل بارکد', vendor: 'Bixolon / Zebra / TSC', connection: 'browser_print', endpoint: '58x40mm', enabled: true },
      { id: 'hw-receipt', kind: 'receipt_printer', label: 'فیش‌پرینتر حرارتی', vendor: 'Epson / Bixolon', connection: 'browser_print', endpoint: '80mm', enabled: true },
      { id: 'hw-drawer', kind: 'cash_drawer', label: 'کشوی پول فروشگاهی', vendor: 'RJ11 via POS Printer', connection: 'serial', endpoint: 'COM1', enabled: false },
      { id: 'hw-cid', kind: 'caller_id', label: 'نمایشگر شماره تماس (Caller ID)', vendor: 'USB HID / TCI', connection: 'usb_hid', endpoint: 'USB-CID', enabled: false },
    ],
  };
}

export function loadEnterprisePlusState(
  employees: EmployeeRecord[] = [],
  parties: PartyRecord[] = [],
  seedDemo = false
): EnterprisePlusState {
  const defaults = seedDemo
    ? buildDefaultEnterprisePlusState(employees, parties)
    : createEmptyEnterprisePlusState();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(ENTERPRISE_PLUS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && (parsed.__bhEnv === 1 || parsed.__bhEnc === 1)) {
      return defaults;
    }
    const typed = parsed as Partial<EnterprisePlusState>;
    return {
      ...defaults,
      ...typed,
      chequeTemplates:
        Array.isArray(typed.chequeTemplates) && typed.chequeTemplates.length > 0
          ? typed.chequeTemplates
          : defaults.chequeTemplates,
      smsTemplates:
        Array.isArray(typed.smsTemplates) && typed.smsTemplates.length > 0
          ? typed.smsTemplates
          : defaults.smsTemplates,
      hardwareDevices:
        Array.isArray(typed.hardwareDevices) && typed.hardwareDevices.length > 0
          ? typed.hardwareDevices
          : defaults.hardwareDevices,
    };
  } catch {
    return defaults;
  }
}

export function saveEnterprisePlusState(state: EnterprisePlusState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ENTERPRISE_PLUS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

/* ============================================================================
 * 13. UNIFIED CROSS-MODULE INTEGRATION BUILDERS (CORE ACCOUNTING ENGINE)
 * Every enterprise module posts balanced double-entry journals and resolves
 * live data directly against the core accounting engine.
 * ============================================================================ */

function finalizeBalancedJournal(params: {
  idPrefix: string;
  docNumber: string;
  date: string;
  description: string;
  partyName?: string;
  referenceDoc?: string;
  sourceModule: string;
  lines: JournalLineItem[];
}): JournalEntry {
  const validLines = params.lines.filter((l) => l.debit > 0 || l.credit > 0);
  const totalDebit = validLines.reduce((s, l) => s + Math.round(l.debit), 0);
  const totalCredit = validLines.reduce((s, l) => s + Math.round(l.credit), 0);
  const diff = totalDebit - totalCredit;
  const adjustedLines = validLines.map((l) => ({
    ...l,
    debit: Math.round(l.debit),
    credit: Math.round(l.credit),
  }));
  if (diff !== 0 && adjustedLines.length > 0) {
    const last = adjustedLines[adjustedLines.length - 1];
    if (diff > 0) last.credit += diff;
    else last.debit += Math.abs(diff);
  }
  const primary = adjustedLines[0];
  const balancedSum = adjustedLines.reduce((s, l) => s + l.debit, 0);
  return {
    id: `${params.idPrefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    docNumber: params.docNumber,
    date: params.date,
    accountCode: primary?.accountCode ?? '10101',
    accountName: primary?.accountName ?? 'حساب کل',
    description: params.description,
    partyName: params.partyName,
    debit: balancedSum,
    credit: balancedSum,
    status: 'قطعی',
    reference: params.referenceDoc,
    costCenter: params.sourceModule,
    lineItems: adjustedLines,
  };
}

export function resolveEffectiveProductPrice(params: {
  sku: string;
  basePriceIrr: number;
  partyName?: string;
  partyTier?: PriceTierKey;
  qty: number;
  priceLists: CustomPriceListRecord[];
}): {
  effectivePriceIrr: number;
  discountPct: number;
  matchedListTitle?: string;
} {
  const activeLists = params.priceLists.filter((pl) => pl.active);
  const normParty = normalizeFuzzyText(params.partyName ?? '');
  // Party-specific lists take priority over tier lists
  const ordered = [
    ...activeLists.filter(
      (pl) =>
        pl.targetType === 'party' &&
        normParty.length > 0 &&
        normalizeFuzzyText(pl.targetValue) === normParty
    ),
    ...activeLists.filter(
      (pl) =>
        pl.targetType === 'tier' &&
        params.partyTier &&
        pl.targetValue.toLowerCase() === params.partyTier.toLowerCase()
    ),
  ];

  for (const list of ordered) {
    const override = list.overrides.find((o) => o.sku === params.sku);
    if (!override) continue;
    const matchedTier = [...override.tiers]
      .filter((t) => params.qty >= t.minQty)
      .sort((a, b) => b.minQty - a.minQty)[0];
    return {
      effectivePriceIrr:
        override.specialUnitPriceIrr > 0 ? override.specialUnitPriceIrr : params.basePriceIrr,
      discountPct: matchedTier?.discountPct ?? 0,
      matchedListTitle: list.title,
    };
  }
  return { effectivePriceIrr: params.basePriceIrr, discountPct: 0 };
}

export function detectBankCsvPreset(headers: string[]): BankCsvPreset | null {
  const normHeaders = headers.map((h) => normalizeFuzzyText(h));
  let bestPreset: BankCsvPreset | null = null;
  let bestScore = 0;
  for (const preset of IRAN_BANK_CSV_PRESETS) {
    const cols = [preset.dateCol, preset.descCol, preset.debitCol, preset.creditCol, preset.refCol];
    let score = 0;
    for (const col of cols) {
      const nc = normalizeFuzzyText(col);
      if (normHeaders.some((h) => h === nc || h.includes(nc) || nc.includes(h))) score += 1;
    }
    if (score >= 3 && score > bestScore) {
      bestScore = score;
      bestPreset = preset;
    }
  }
  return bestPreset;
}

export function buildProgressStatementJournal(params: {
  contract: ContractRecord;
  statement: ProgressStatementRecord;
  docNumber: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  accounts?: AccountNode[];
}): JournalEntry {
  const {
    contract,
    statement,
    docNumber,
    accountMapping,
    lockedPeriodUntilShamsi,
    accounts,
  } = params;
  assertValidShamsiDate(statement.date, `صورت‌وضعیت ${statement.statementNumber}`);
  assertPeriodUnlocked(statement.date, lockedPeriodUntilShamsi, `صورت‌وضعیت ${statement.statementNumber}`);

  const accAr = resolveAccountCode('ar', accountMapping);
  const accRetention = resolveAccountCode('contractRetentionReceivable', accountMapping);
  const accInsurance = resolveAccountCode('contractInsuranceReceivable', accountMapping);
  const accPrepay = resolveAccountCode('contractPrepayment', accountMapping);
  const accRevenue = resolveAccountCode('contractServiceRevenue', accountMapping);

  return finalizeBalancedJournal({
    idPrefix: 'j-cnt',
    docNumber,
    date: statement.date,
    description: `ثبت صورت‌وضعیت ${statement.statementNumber} قرارداد ${contract.contractNumber} (${contract.employerName})`,
    partyName: contract.employerName,
    referenceDoc: statement.statementNumber,
    sourceModule: 'پیمانکاری',
    lines: [
      { accountCode: accAr, accountName: getAccountTitleFromChart(accAr, 'حساب‌های دریافتنی پیمانکاری', accounts), description: `خالص قابل مطالبه ${statement.statementNumber}`, partyName: contract.employerName, debit: statement.netPayableIrr, credit: 0 },
      { accountCode: accRetention, accountName: getAccountTitleFromChart(accRetention, 'سپرده حسن انجام کار نزد کارفرما', accounts), description: `کسر ${contract.retentionPct}٪ حسن انجام کار`, partyName: contract.employerName, debit: statement.retentionWithheldIrr, credit: 0 },
      { accountCode: accInsurance, accountName: getAccountTitleFromChart(accInsurance, 'سپرده بیمه نزد کارفرما', accounts), description: `کسر ${contract.insurancePct}٪ سپرده بیمه`, partyName: contract.employerName, debit: statement.insuranceWithheldIrr, credit: 0 },
      { accountCode: accPrepay, accountName: getAccountTitleFromChart(accPrepay, 'پیش‌دریافت پیمانکاری', accounts), description: 'استهلاک پیش‌دریافت قرارداد', partyName: contract.employerName, debit: statement.prepaymentAmortizationIrr, credit: 0 },
      { accountCode: accRevenue, accountName: getAccountTitleFromChart(accRevenue, 'درآمد خدمات پیمانکاری', accounts), description: `کارکرد دوره ${statement.statementNumber}`, partyName: contract.employerName, debit: 0, credit: statement.periodWorkIrr },
    ],
  });
}

export function buildConsignmentSettlementJournal(params: {
  rec: ConsignmentRecord;
  settleQty: number;
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  accounts?: AccountNode[];
}): JournalEntry {
  const { rec, settleQty, docNumber, accountMapping, lockedPeriodUntilShamsi, accounts } = params;
  const date = params.date ?? getTodayShamsi();
  assertValidShamsiDate(date, `تسویه امانی ${rec.docNumber}`);
  assertPeriodUnlocked(date, lockedPeriodUntilShamsi, `تسویه امانی ${rec.docNumber}`);

  const gross = Math.round(Math.max(0, settleQty) * rec.unitPriceIrr);
  const commission = Math.round((gross * rec.commissionPct) / 100);
  const net = Math.max(0, gross - commission);

  if (rec.direction === 'outgoing') {
    const accAr = resolveAccountCode('ar', accountMapping);
    const accCommExp = resolveAccountCode('consignmentCommissionExpense', accountMapping);
    const accRevenue = resolveAccountCode('revenue', accountMapping);
    return finalizeBalancedJournal({
      idPrefix: 'j-cng',
      docNumber,
      date,
      description: `تسویه فروش امانی خروجی ${rec.docNumber} (${rec.productName} × ${settleQty})`,
      partyName: rec.partyName,
      referenceDoc: rec.docNumber,
      sourceModule: 'امانی',
      lines: [
        { accountCode: accAr, accountName: getAccountTitleFromChart(accAr, 'حساب‌های دریافتنی تجاری', accounts), description: 'خالص قابل دریافت امانی', partyName: rec.partyName, debit: net, credit: 0 },
        { accountCode: accCommExp, accountName: getAccountTitleFromChart(accCommExp, 'هزینه حق‌العمل فروش امانی', accounts), description: `حق‌العمل ${rec.commissionPct}٪`, partyName: rec.partyName, debit: commission, credit: 0 },
        { accountCode: accRevenue, accountName: getAccountTitleFromChart(accRevenue, 'فروش کالا', accounts), description: `فروش امانی ${rec.productName}`, partyName: rec.partyName, debit: 0, credit: gross },
      ],
    });
  }
  const accCogs = resolveAccountCode('consignmentCogs', accountMapping);
  const accCommInc = resolveAccountCode('consignmentCommissionIncome', accountMapping);
  const accAp = resolveAccountCode('ap', accountMapping);
  return finalizeBalancedJournal({
    idPrefix: 'j-cng',
    docNumber,
    date,
    description: `تسویه امانی ورودی ${rec.docNumber} (${rec.productName} × ${settleQty})`,
    partyName: rec.partyName,
    referenceDoc: rec.docNumber,
    sourceModule: 'امانی',
    lines: [
      { accountCode: accCogs, accountName: getAccountTitleFromChart(accCogs, 'بهای تمام‌شده کالای فروش‌رفته امانی', accounts), description: `تسویه ${rec.productName}`, partyName: rec.partyName, debit: gross, credit: 0 },
      { accountCode: accCommInc, accountName: getAccountTitleFromChart(accCommInc, 'درآمد حق‌العمل‌کاری', accounts), description: `کمیسیون ${rec.commissionPct}٪`, partyName: rec.partyName, debit: 0, credit: commission },
      { accountCode: accAp, accountName: getAccountTitleFromChart(accAp, 'حساب‌های پرداختنی تجاری', accounts), description: 'خالص بدهی به امانت‌گذار', partyName: rec.partyName, debit: 0, credit: net },
    ],
  });
}

export function buildStocktakingAdjustmentJournal(params: {
  session: StocktakingSessionRecord;
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  accounts?: AccountNode[];
}): JournalEntry | null {
  const variance = computeStocktakingVariance(params.session);
  if (variance.shortageValueIrr === 0 && variance.surplusValueIrr === 0) return null;

  const effectiveDate = params.date ?? params.session.date;
  assertValidShamsiDate(effectiveDate, `سند انبارگردانی ${params.session.sessionCode}`);
  assertPeriodUnlocked(effectiveDate, params.lockedPeriodUntilShamsi, `سند انبارگردانی ${params.session.sessionCode}`);

  const accInv = resolveAccountCode('inventory', params.accountMapping);
  const accShortage = resolveAccountCode('inventoryShortageExpense', params.accountMapping);
  const accSurplus = resolveAccountCode('inventorySurplusIncome', params.accountMapping);
  const invTitle = getAccountTitleFromChart(accInv, 'موجودی کالا و مواد', params.accounts);

  const lines: JournalLineItem[] = [];
  if (variance.shortageValueIrr > 0) {
    lines.push(
      { accountCode: accShortage, accountName: getAccountTitleFromChart(accShortage, 'هزینه کسری انبارگردانی', params.accounts), description: `کسری جلسه ${params.session.sessionCode}`, debit: variance.shortageValueIrr, credit: 0 },
      { accountCode: accInv, accountName: invTitle, description: `تعدیل کسری ${params.session.warehouse}`, debit: 0, credit: variance.shortageValueIrr }
    );
  }
  if (variance.surplusValueIrr > 0) {
    lines.push(
      { accountCode: accInv, accountName: invTitle, description: `تعدیل اضافی ${params.session.warehouse}`, debit: variance.surplusValueIrr, credit: 0 },
      { accountCode: accSurplus, accountName: getAccountTitleFromChart(accSurplus, 'درآمد اضافی انبارگردانی', params.accounts), description: `اضافی جلسه ${params.session.sessionCode}`, debit: 0, credit: variance.surplusValueIrr }
    );
  }
  return finalizeBalancedJournal({
    idPrefix: 'j-stk',
    docNumber: params.docNumber,
    date: effectiveDate,
    description: `تعدیل نهایی انبارگردانی ${params.session.sessionCode} — ${params.session.warehouse}`,
    referenceDoc: params.session.sessionCode,
    sourceModule: 'انبارگردانی',
    lines,
  });
}

export function buildProductionCompletionJournal(params: {
  order: ProductionOrderRecord;
  docNumber: string;
  isReversal?: boolean;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  accounts?: AccountNode[];
}): JournalEntry {
  const { order, docNumber, isReversal = false, accountMapping, lockedPeriodUntilShamsi, accounts } = params;
  const date = params.date ?? getTodayShamsi();
  assertValidShamsiDate(date, `سند تولید ${order.orderNumber}`);
  assertPeriodUnlocked(date, lockedPeriodUntilShamsi, `سند تولید ${order.orderNumber}`);

  const accFinished = resolveAccountCode('productionFinishedGoods', accountMapping);
  const accWip = resolveAccountCode('wipInventory', accountMapping);
  const accOverhead = resolveAccountCode('overheadAbsorbed', accountMapping);
  const finishedTitle = getAccountTitleFromChart(accFinished, 'موجودی کالای ساخته‌شده', accounts);
  const wipTitle = getAccountTitleFromChart(accWip, 'موجودی کالای در جریان ساخت (WIP)', accounts);
  const overheadTitle = getAccountTitleFromChart(accOverhead, 'سربار جذب‌شده تولید', accounts);

  const totalCost = Math.round(order.actualMaterialCostIrr + order.overheadCostIrr);
  const signNote = isReversal ? 'سند برگشت تولید' : 'تکمیل سفارش تولید';
  const lines: JournalLineItem[] = isReversal
    ? [
        { accountCode: accWip, accountName: wipTitle, description: `${signNote} ${order.orderNumber} (مواد)`, debit: order.actualMaterialCostIrr, credit: 0 },
        { accountCode: accOverhead, accountName: overheadTitle, description: `${signNote} ${order.orderNumber} (سربار)`, debit: order.overheadCostIrr, credit: 0 },
        { accountCode: accFinished, accountName: finishedTitle, description: `برگشت ${order.productName}`, debit: 0, credit: totalCost },
      ]
    : [
        { accountCode: accFinished, accountName: finishedTitle, description: `ورود ${order.productName} (${order.completedQty})`, debit: totalCost, credit: 0 },
        { accountCode: accWip, accountName: wipTitle, description: `مصرف مواد ${order.orderNumber}`, debit: 0, credit: order.actualMaterialCostIrr },
        { accountCode: accOverhead, accountName: overheadTitle, description: `تسهیم سربار ${order.orderNumber}`, debit: 0, credit: order.overheadCostIrr },
      ];
  return finalizeBalancedJournal({
    idPrefix: 'j-prd',
    docNumber,
    date,
    description: `${signNote} ${order.orderNumber} — ${order.productName}`,
    referenceDoc: order.orderNumber,
    sourceModule: 'تولید و WIP',
    lines,
  });
}

export function buildPromissoryNoteJournal(params: {
  note: PromissoryNoteRecord;
  docNumber: string;
  isRelease?: boolean;
  date?: string;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry {
  const { note, docNumber, isRelease = false, lockedPeriodUntilShamsi } = params;
  const date = params.date ?? getTodayShamsi();
  assertValidShamsiDate(date, `سند انتظامی سفته ${note.serialNumber}`);
  assertPeriodUnlocked(date, lockedPeriodUntilShamsi, `سند انتظامی سفته ${note.serialNumber}`);
  const isPayable = note.direction === 'پرداختنی';
  const label = isRelease ? 'آزادسازی / ابطال' : 'صدور / دریافت';
  // Off-balance-sheet memo accounts (حساب‌های انتظامی) — intentionally outside 10xxx–70xxx chart
  const debitAcc = isPayable
    ? { code: '90201', name: 'حساب انتظامی — اسناد تضمینی نزد دیگران' }
    : { code: '90101', name: 'حساب انتظامی — اسناد تضمینی نزد صندوق' };
  const creditAcc = isPayable
    ? { code: '90202', name: 'طرف حساب انتظامی — تعهدات تضمینی ما' }
    : { code: '90102', name: 'طرف حساب انتظامی — وثایق دیگران نزد ما' };

  const lines: JournalLineItem[] = isRelease
    ? [
        { accountCode: creditAcc.code, accountName: creditAcc.name, description: `${label} ${note.kind} ${note.serialNumber}`, partyName: note.partyName, debit: note.faceValueIrr, credit: 0 },
        { accountCode: debitAcc.code, accountName: debitAcc.name, description: `${label} ${note.kind} ${note.serialNumber}`, partyName: note.partyName, debit: 0, credit: note.faceValueIrr },
      ]
    : [
        { accountCode: debitAcc.code, accountName: debitAcc.name, description: `${label} ${note.kind} ${note.serialNumber}`, partyName: note.partyName, debit: note.faceValueIrr, credit: 0 },
        { accountCode: creditAcc.code, accountName: creditAcc.name, description: `${label} ${note.kind} ${note.serialNumber}`, partyName: note.partyName, debit: 0, credit: note.faceValueIrr },
      ];
  return finalizeBalancedJournal({
    idPrefix: 'j-pnote',
    docNumber,
    date,
    description: `${label} ${note.kind} ${note.serialNumber} (${note.partyName})`,
    partyName: note.partyName,
    referenceDoc: note.serialNumber,
    sourceModule: 'سفته و تضمینات',
    lines,
  });
}

export function buildPayrollTimesheetJournal(params: {
  rows: PayrollTimesheetRow[];
  periodLabel: string;
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry {
  const date = params.date ?? getTodayShamsi();
  assertValidShamsiDate(date, 'سند حقوق و دستمزد کارکرد');
  assertPeriodUnlocked(date, params.lockedPeriodUntilShamsi, 'سند حقوق و دستمزد کارکرد');
  const accPayrollExp = resolveAccountCode('payrollExpense', params.accountMapping);
  const accEmpLoans = resolveAccountCode('employeeLoans', params.accountMapping);
  const accPayrollPay = resolveAccountCode('payrollPayable', params.accountMapping);
  const totalGross = params.rows.reduce((s, r) => s + computeTimesheetNetPay(r).grossIrr, 0);
  const totalLoan = params.rows.reduce((s, r) => s + Math.round(r.loanDeductionIrr), 0);
  const totalNet = Math.max(0, totalGross - totalLoan);
  return finalizeBalancedJournal({
    idPrefix: 'j-pay',
    docNumber: params.docNumber,
    date,
    description: `سند حقوق و دستمزد پرسنل — ${params.periodLabel}`,
    referenceDoc: params.periodLabel,
    sourceModule: 'حقوق و پایا',
    lines: [
      { accountCode: accPayrollExp, accountName: 'هزینه حقوق، اضافه‌کاری و ماموریت', description: `کارکرد ${params.periodLabel}`, debit: totalGross, credit: 0 },
      { accountCode: accEmpLoans, accountName: 'مساعده و وام کارکنان', description: 'کسر اقساط وام از حقوق', debit: 0, credit: totalLoan },
      { accountCode: accPayrollPay, accountName: 'حقوق و دستمزد پرداختنی پرسنل', description: `خالص قابل پرداخت پایا ${params.periodLabel}`, debit: 0, credit: totalNet },
    ],
  });
}

export function buildAssetLifecycleJournal(params: {
  event: AssetLifecycleEvent;
  docNumber: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry | null {
  const delta = Math.round(params.event.amountDeltaIrr ?? 0);
  if (delta <= 0) return null;
  assertValidShamsiDate(params.event.date, 'سند رویداد دارایی ثابت');
  assertPeriodUnlocked(params.event.date, params.lockedPeriodUntilShamsi, 'سند رویداد دارایی ثابت');
  const accFixedAssets = resolveAccountCode('fixedAssets', params.accountMapping);
  const accRevalSurplus = resolveAccountCode('revaluationSurplus', params.accountMapping);
  const accBank = resolveAccountCode('bank', params.accountMapping);
  if (params.event.kind === 'تجدید ارزیابی') {
    return finalizeBalancedJournal({
      idPrefix: 'j-ast',
      docNumber: params.docNumber,
      date: params.event.date,
      description: `تجدید ارزیابی دارایی ${params.event.assetCode} — ${params.event.assetName}`,
      referenceDoc: params.event.assetCode,
      sourceModule: 'اموال و دارایی',
      lines: [
        { accountCode: accFixedAssets, accountName: 'دارایی‌های ثابت مشهود', description: params.event.notes, debit: delta, credit: 0 },
        { accountCode: accRevalSurplus, accountName: 'مازاد تجدید ارزیابی دارایی‌ها', description: params.event.assetName, debit: 0, credit: delta },
      ],
    });
  }
  if (params.event.kind === 'مخارج سرمایه‌ای') {
    return finalizeBalancedJournal({
      idPrefix: 'j-ast',
      docNumber: params.docNumber,
      date: params.event.date,
      description: `مخارج سرمایه‌ای دارایی ${params.event.assetCode} — ${params.event.assetName}`,
      referenceDoc: params.event.assetCode,
      sourceModule: 'اموال و دارایی',
      lines: [
        { accountCode: accFixedAssets, accountName: 'دارایی‌های ثابت مشهود', description: params.event.notes, debit: delta, credit: 0 },
        { accountCode: accBank, accountName: 'بانک و نقدینگی', description: `پرداخت مخارج سرمایه‌ای ${params.event.assetName}`, debit: 0, credit: delta },
      ],
    });
  }
  return null;
}

export function computeLiveCenterRollupDetailed(
  nodeId: string,
  nodes: MultiLevelCenterNode[],
  journals: JournalEntry[]
): { totalIrr: number; matchedJournalCount: number; unstructuredWarning: boolean } {
  const self = nodes.find((n) => n.id === nodeId);
  if (!self) return { totalIrr: 0, matchedJournalCount: 0, unstructuredWarning: false };
  const selfCodeNorm = normalizeFuzzyText(self.code);
  const selfNameNorm = normalizeFuzzyText(self.name);

  let journalTotal = 0;
  let matchedJournalCount = 0;
  let hasUnstructuredCandidates = false;

  for (const j of journals) {
    if (j.status === 'پیش‌نویس') continue;
    const headerCenterNorm = normalizeFuzzyText(j.costCenter ?? '');
    const headerMatches =
      Boolean(headerCenterNorm) &&
      ((selfCodeNorm && headerCenterNorm === selfCodeNorm) ||
        (selfNameNorm && headerCenterNorm === selfNameNorm));

    if (headerMatches) {
      matchedJournalCount += 1;
      const lines = j.lineItems ?? [];
      if (lines.length > 0) {
        for (const line of lines) {
          journalTotal += self.kind === 'cost' ? (line.debit || 0) : (line.credit || 0);
        }
      } else {
        journalTotal += self.kind === 'cost' ? (j.debit || 0) : (j.credit || 0);
      }
      continue;
    }

    if (!headerCenterNorm) {
      const descNorm = normalizeFuzzyText(j.description ?? '');
      if (selfNameNorm && descNorm.includes(selfNameNorm)) {
        hasUnstructuredCandidates = true;
      }
    }
  }

  const children = nodes.filter((n) => n.parentId === nodeId);
  let childrenTotal = 0;
  for (const child of children) {
    const cr = computeLiveCenterRollupDetailed(child.id, nodes, journals);
    childrenTotal += cr.totalIrr;
    matchedJournalCount += cr.matchedJournalCount;
    if (cr.unstructuredWarning) hasUnstructuredCandidates = true;
  }

  return {
    totalIrr: self.directActualIrr + journalTotal + childrenTotal,
    matchedJournalCount,
    unstructuredWarning: hasUnstructuredCandidates,
  };
}

export function computeLiveCenterRollupIrr(
  nodeId: string,
  nodes: MultiLevelCenterNode[],
  journals: JournalEntry[]
): number {
  return computeLiveCenterRollupDetailed(nodeId, nodes, journals).totalIrr;
}

