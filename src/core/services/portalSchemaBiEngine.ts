import type {
  ChequeItem,
  InventoryItem,
  InvoiceRecord,
  PartyRecord,
  UserRole,
} from '../domain/types';
import { normalizeDigitsToAscii } from '../domain/accountingData';
import { loadStored, saveStored } from '../storage/localStorage';
import {
  computePartyCreditProfile,
  type CreditRiskTier,
  type PartyCreditProfile,
} from './bikaranErpEngine';
import {
  evaluatePoThreeWayMatch,
  type ProcurementStoreState,
  type PurchaseOrderRecord,
  type PurchaseRequisition,
  type SupportTicketRecord,
  type ThreeWayMatchResult,
} from './crmAndProcurementEngine';

// ============================================================================
// 1. Option 6: No-Code Custom Fields & Field-Level RBAC Engine
// ============================================================================

export type SchemaEntityKey = 'parties' | 'invoices' | 'inventory';
export type CustomFieldType = 'text' | 'number' | 'date' | 'select' | 'boolean';
export type FieldAccessLevel = 'edit' | 'view' | 'hidden';
export type RecordAccessScope = 'all' | 'department' | 'own';

export type SensitiveFieldKey =
  | 'creditLimit'
  | 'phone'
  | 'nationalId'
  | 'fifoUnitCost'
  | 'profitMargin'
  | 'customFields';

export const SCHEMA_ENTITY_LABELS: Record<SchemaEntityKey, string> = {
  parties: 'اشخاص و طرف‌حساب‌ها',
  invoices: 'فاکتورها',
  inventory: 'کالاها و انبار',
};

export const SENSITIVE_FIELD_LABELS: Record<SensitiveFieldKey, string> = {
  creditLimit: 'سقف اعتبار و ریسک مشتری',
  phone: 'شماره تماس و ایمیل',
  nationalId: 'شناسه ملی / کد اقتصادی',
  fifoUnitCost: 'بهای تمام‌شده (FIFO)',
  profitMargin: 'حاشیه سود و بهای خرید',
  customFields: 'فیلدهای سفارشی (No-Code)',
};

export const SENSITIVE_FIELD_KEYS: SensitiveFieldKey[] = [
  'creditLimit',
  'phone',
  'nationalId',
  'fifoUnitCost',
  'profitMargin',
  'customFields',
];

export const ROLE_LABELS_FA: Record<UserRole, string> = {
  chief_accountant: 'حسابدار ارشد',
  cfo: 'مدیر مالی (CFO)',
  warehouse: 'انباردار',
  auditor: 'حسابرس (فقط خواندنی)',
};

export const ACCESS_SCOPE_LABELS: Record<RecordAccessScope, string> = {
  all: 'همه رکوردها',
  department: 'فقط واحد سازمانی خود',
  own: 'فقط رکوردهای ایجادشده',
};

export interface CustomFieldDef {
  id: string;
  entity: SchemaEntityKey;
  key: string;
  label: string;
  type: CustomFieldType;
  options?: string[];
  required: boolean;
  defaultValue?: string;
}

export interface FieldAccessPolicy {
  role: UserRole;
  recordScope: RecordAccessScope;
  fields: Record<SensitiveFieldKey, FieldAccessLevel>;
}

export interface CustomSchemaStoreState {
  fields: CustomFieldDef[];
  /** recordCompositeKey = `${entity}:${recordId}` */
  values: Record<string, Record<string, string | number | boolean>>;
  policies: Record<UserRole, FieldAccessPolicy>;
}

export const CUSTOM_SCHEMA_STORAGE_KEY = 'bh_custom_schema_v1';

export const DEFAULT_FIELD_POLICIES: Record<UserRole, FieldAccessPolicy> = {
  cfo: {
    role: 'cfo',
    recordScope: 'all',
    fields: {
      creditLimit: 'edit',
      phone: 'edit',
      nationalId: 'edit',
      fifoUnitCost: 'edit',
      profitMargin: 'edit',
      customFields: 'edit',
    },
  },
  chief_accountant: {
    role: 'chief_accountant',
    recordScope: 'all',
    fields: {
      creditLimit: 'edit',
      phone: 'edit',
      nationalId: 'edit',
      fifoUnitCost: 'view',
      profitMargin: 'view',
      customFields: 'edit',
    },
  },
  warehouse: {
    role: 'warehouse',
    recordScope: 'department',
    fields: {
      creditLimit: 'hidden',
      phone: 'hidden',
      nationalId: 'hidden',
      fifoUnitCost: 'view',
      profitMargin: 'hidden',
      customFields: 'edit',
    },
  },
  auditor: {
    role: 'auditor',
    recordScope: 'all',
    fields: {
      creditLimit: 'view',
      phone: 'view',
      nationalId: 'view',
      fifoUnitCost: 'view',
      profitMargin: 'view',
      customFields: 'view',
    },
  },
};

export function loadCustomSchemaState(): CustomSchemaStoreState {
  const fallback: CustomSchemaStoreState = {
    fields: [],
    values: {},
    policies: DEFAULT_FIELD_POLICIES,
  };
  const loaded = loadStored<Partial<CustomSchemaStoreState>>(CUSTOM_SCHEMA_STORAGE_KEY, fallback);
  return {
    fields: Array.isArray(loaded.fields) ? loaded.fields : [],
    values: loaded.values && typeof loaded.values === 'object' ? loaded.values : {},
    policies: {
      cfo: loaded.policies?.cfo ?? DEFAULT_FIELD_POLICIES.cfo,
      chief_accountant: loaded.policies?.chief_accountant ?? DEFAULT_FIELD_POLICIES.chief_accountant,
      warehouse: loaded.policies?.warehouse ?? DEFAULT_FIELD_POLICIES.warehouse,
      auditor: loaded.policies?.auditor ?? DEFAULT_FIELD_POLICIES.auditor,
    },
  };
}

export function saveCustomSchemaState(state: CustomSchemaStoreState): void {
  saveStored(CUSTOM_SCHEMA_STORAGE_KEY, state);
}

export function sanitizeFieldKey(raw: string): string {
  const cleaned = normalizeDigitsToAscii(raw)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || `field_${Date.now().toString(36)}`;
}

export function getFieldAccessLevel(
  state: CustomSchemaStoreState,
  role: UserRole,
  fieldKey: SensitiveFieldKey
): FieldAccessLevel {
  return state.policies[role]?.fields[fieldKey] ?? DEFAULT_FIELD_POLICIES[role].fields[fieldKey];
}

export function canViewField(
  state: CustomSchemaStoreState,
  role: UserRole,
  fieldKey: SensitiveFieldKey
): boolean {
  return getFieldAccessLevel(state, role, fieldKey) !== 'hidden';
}

export function canEditField(
  state: CustomSchemaStoreState,
  role: UserRole,
  fieldKey: SensitiveFieldKey
): boolean {
  return getFieldAccessLevel(state, role, fieldKey) === 'edit';
}

export function getEntityCustomValues(
  state: CustomSchemaStoreState,
  entity: SchemaEntityKey,
  recordId: string
): Record<string, string | number | boolean> {
  return state.values[`${entity}:${recordId}`] ?? {};
}

export function setEntityCustomValue(
  state: CustomSchemaStoreState,
  entity: SchemaEntityKey,
  recordId: string,
  fieldKey: string,
  value: string | number | boolean
): CustomSchemaStoreState {
  const ck = `${entity}:${recordId}`;
  return {
    ...state,
    values: {
      ...state.values,
      [ck]: {
        ...(state.values[ck] ?? {}),
        [fieldKey]: value,
      },
    },
  };
}

// ============================================================================
// 2. Option 1: Customer & Supplier Self-Service Portal Snapshots
// ============================================================================

export function buildPortalAccessToken(kind: 'customer' | 'supplier', code: string): string {
  const cleanCode = normalizeDigitsToAscii(code || 'NA').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 12);
  let hash = 0;
  const seed = `${kind}:${cleanCode}`;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return `BH-${kind === 'customer' ? 'CUST' : 'SUP'}-${cleanCode}-${hash.toString(36).toUpperCase().slice(0, 6)}`;
}

export interface CustomerPortalSnapshot {
  party: PartyRecord;
  credit: PartyCreditProfile;
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  tickets: SupportTicketRecord[];
  totalSalesIrr: number;
  totalPaidIrr: number;
  openReceivableIrr: number;
  accessToken: string;
}

export function buildCustomerPortalSnapshot(params: {
  party: PartyRecord;
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  tickets: SupportTicketRecord[];
}): CustomerPortalSnapshot {
  const { party, invoices, cheques, tickets } = params;
  const normName = party.name.trim();
  const normCode = party.code.trim();

  const partyInvoices = invoices.filter(
    (inv) =>
      inv.status !== 'ابطال‌شده' &&
      (inv.invoiceType === 'sale' || inv.invoiceType === 'proforma') &&
      ((normCode && inv.partyCode === normCode) || inv.partyName.trim() === normName)
  );
  const partyCheques = cheques.filter(
    (c) => c.type === 'دریافتنی' && c.party.trim() === normName
  );
  const partyTickets = tickets.filter(
    (t) => (normCode && t.partyCode === normCode) || t.partyName.trim() === normName
  );
  const credit = computePartyCreditProfile(party, invoices, cheques);

  const salesOnly = partyInvoices.filter((i) => i.invoiceType === 'sale');
  const totalSalesIrr = salesOnly.reduce((s, i) => s + (i.amount || 0), 0);
  const totalPaidIrr = salesOnly.reduce((s, i) => s + (i.paidAmount || 0), 0);

  return {
    party,
    credit,
    invoices: partyInvoices,
    cheques: partyCheques,
    tickets: partyTickets,
    totalSalesIrr,
    totalPaidIrr,
    openReceivableIrr: credit.openReceivableIrr,
    accessToken: buildPortalAccessToken('customer', party.code || party.id),
  };
}

export interface SupplierPortalSnapshot {
  supplierName: string;
  supplierCode?: string;
  openRequisitions: Array<{ pr: PurchaseRequisition; alreadyQuoted: boolean }>;
  purchaseOrders: Array<{ po: PurchaseOrderRecord; match: ThreeWayMatchResult }>;
  purchaseInvoices: InvoiceRecord[];
  totalPoValueIrr: number;
  accessToken: string;
}

export function buildSupplierPortalSnapshot(params: {
  supplierName: string;
  supplierCode?: string;
  procurementState: ProcurementStoreState;
  invoices: InvoiceRecord[];
}): SupplierPortalSnapshot {
  const { supplierName, supplierCode, procurementState, invoices } = params;
  const normName = supplierName.trim();

  const openRequisitions = procurementState.requisitions
    .filter((pr) => pr.status !== 'تبدیل به سفارش')
    .map((pr) => ({
      pr,
      alreadyQuoted: procurementState.quotes.some(
        (q) => q.prId === pr.id && q.supplierName.trim() === normName
      ),
    }));

  const purchaseOrders = procurementState.purchaseOrders
    .filter((po) => po.supplierName.trim() === normName)
    .map((po) => ({
      po,
      match: evaluatePoThreeWayMatch(po, invoices),
    }));

  const purchaseInvoices = invoices.filter(
    (inv) =>
      inv.invoiceType === 'purchase' &&
      inv.status !== 'ابطال‌شده' &&
      inv.partyName.trim() === normName
  );

  const totalPoValueIrr = purchaseOrders
    .filter((x) => x.po.status !== 'لغوشده')
    .reduce((s, x) => s + (x.po.agreedTotalIrr || 0) + (x.po.freightIrr || 0), 0);

  return {
    supplierName: normName,
    supplierCode,
    openRequisitions,
    purchaseOrders,
    purchaseInvoices,
    totalPoValueIrr,
    accessToken: buildPortalAccessToken('supplier', supplierCode || normName),
  };
}

// ============================================================================
// 3. Option 9: Predictive BI Analytics Engine (OLS Regression + Velocity)
// ============================================================================

export interface MonthlyForecastPoint {
  period: string; // e.g. "1404/02" or "1404/05 (پیش‌بینی)"
  isForecast: boolean;
  actualIrr: number;
  baseIrr: number;
  optimisticIrr: number;
  conservativeIrr: number;
}

export interface SalesForecastReport {
  points: MonthlyForecastPoint[];
  sampleCount: number;
  slopePerMonthIrr: number;
  growthRatePct: number;
  rSquared: number;
  stdErrorIrr: number;
  projectedQuarterTotalIrr: number;
  confidenceLabel: 'بالا' | 'متوسط' | 'داده محدود';
}

function parseYearMonth(dateStr: string): { y: number; m: number } | null {
  const norm = normalizeDigitsToAscii(String(dateStr || '')).replace(/-/g, '/').trim();
  const match = /^(\d{4})\/(\d{1,2})/.exec(norm);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return null;
  return { y, m };
}

function formatYearMonth(y: number, m: number): string {
  return `${y}/${String(m).padStart(2, '0')}`;
}

function addMonths(y: number, m: number, delta: number): { y: number; m: number } {
  const total = y * 12 + (m - 1) + delta;
  return { y: Math.floor(total / 12), m: (total % 12) + 1 };
}

function shamsiApproxDayNumber(dateStr: string): number | null {
  const norm = normalizeDigitsToAscii(String(dateStr || '')).replace(/-/g, '/').trim();
  const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2})/.exec(norm);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const monthOffset = m <= 6 ? (m - 1) * 31 : 6 * 31 + (m - 7) * 30;
  return y * 365 + monthOffset + d;
}

export function computeSalesForecast(invoices: InvoiceRecord[], horizonMonths = 3): SalesForecastReport {
  const buckets = new Map<string, number>();
  for (const inv of invoices) {
    if (inv.invoiceType !== 'sale' || inv.status === 'ابطال‌شده') continue;
    const ym = parseYearMonth(inv.date);
    if (!ym) continue;
    const key = formatYearMonth(ym.y, ym.m);
    buckets.set(key, (buckets.get(key) ?? 0) + (inv.amount || 0));
  }

  const sortedKeys = Array.from(buckets.keys()).sort();
  if (sortedKeys.length === 0) {
    return {
      points: [],
      sampleCount: 0,
      slopePerMonthIrr: 0,
      growthRatePct: 0,
      rSquared: 0,
      stdErrorIrr: 0,
      projectedQuarterTotalIrr: 0,
      confidenceLabel: 'داده محدود',
    };
  }

  const ys = sortedKeys.map((k) => buckets.get(k)!);
  const n = ys.length;
  const xs = ys.map((_, i) => i);

  const meanX = xs.reduce((s, x) => s + x, 0) / n;
  const meanY = ys.reduce((s, y) => s + y, 0) / n;

  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    sxx += dx * dx;
    sxy += dx * (ys[i] - meanY);
  }

  const slope = sxx > 0 ? sxy / sxx : 0;
  const intercept = meanY - slope * meanX;

  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i += 1) {
    const pred = intercept + slope * xs[i];
    ssRes += (ys[i] - pred) ** 2;
    ssTot += (ys[i] - meanY) ** 2;
  }

  const rSquared =
    n >= 2 && ssTot > 0 ? Math.max(0, Math.min(1, Math.round((1 - ssRes / ssTot) * 100) / 100)) : 0;
  const stdErrorIrr = n >= 3 ? Math.round(Math.sqrt(ssRes / (n - 2))) : Math.round(meanY * 0.15);
  const growthRatePct =
    meanY > 0 ? Math.round((slope / meanY) * 1000) / 10 : 0;

  const points: MonthlyForecastPoint[] = sortedKeys.map((k, i) => ({
    period: k,
    isForecast: false,
    actualIrr: ys[i],
    baseIrr: ys[i],
    optimisticIrr: ys[i],
    conservativeIrr: ys[i],
  }));

  const lastYm = parseYearMonth(sortedKeys[sortedKeys.length - 1])!;
  let projectedQuarterTotalIrr = 0;

  for (let step = 1; step <= horizonMonths; step += 1) {
    const nextYm = addMonths(lastYm.y, lastYm.m, step);
    const xFuture = n - 1 + step;
    const rawBase = Math.max(0, Math.round(intercept + slope * xFuture));
    const margin = Math.max(stdErrorIrr, Math.round(rawBase * 0.08));
    projectedQuarterTotalIrr += rawBase;
    points.push({
      period: formatYearMonth(nextYm.y, nextYm.m),
      isForecast: true,
      actualIrr: 0,
      baseIrr: rawBase,
      optimisticIrr: rawBase + margin,
      conservativeIrr: Math.max(0, rawBase - margin),
    });
  }

  const confidenceLabel: SalesForecastReport['confidenceLabel'] =
    n >= 6 && rSquared >= 0.6 ? 'بالا' : n >= 3 ? 'متوسط' : 'داده محدود';

  return {
    points,
    sampleCount: n,
    slopePerMonthIrr: Math.round(slope),
    growthRatePct,
    rSquared,
    stdErrorIrr,
    projectedQuarterTotalIrr,
    confidenceLabel,
  };
}

export interface InventoryRunoutRow {
  sku: string;
  name: string;
  qtyOnHand: number;
  reorderPoint: number;
  unit: string;
  soldQty: number;
  dailyDemand: number;
  daysUntilStockout: number | null;
  riskLevel: 'بحرانی' | 'هشدار' | 'پایش' | 'پایدار';
  suggestedReorderQty: number;
}

export function computeInventoryRunoutForecast(
  inventory: InventoryItem[],
  invoices: InvoiceRecord[]
): InventoryRunoutRow[] {
  const soldBySku = new Map<string, number>();
  let minDay = Number.POSITIVE_INFINITY;
  let maxDay = Number.NEGATIVE_INFINITY;

  for (const inv of invoices) {
    if (inv.invoiceType !== 'sale' || inv.status === 'ابطال‌شده') continue;
    const dn = shamsiApproxDayNumber(inv.date);
    if (dn !== null) {
      if (dn < minDay) minDay = dn;
      if (dn > maxDay) maxDay = dn;
    }
    for (const item of inv.items) {
      if (!item.sku) continue;
      soldBySku.set(item.sku, (soldBySku.get(item.sku) ?? 0) + (Number(item.quantity) || 0));
    }
  }

  const spanDays =
    Number.isFinite(minDay) && Number.isFinite(maxDay) && maxDay > minDay
      ? Math.max(30, maxDay - minDay)
      : 30;

  return inventory
    .map((item): InventoryRunoutRow => {
      const soldQty = soldBySku.get(item.sku) ?? 0;
      const dailyDemand = soldQty > 0 ? Math.round((soldQty / spanDays) * 100) / 100 : 0;
      const daysUntilStockout =
        dailyDemand > 0 ? Math.max(0, Math.round(item.qtyOnHand / dailyDemand)) : null;

      let riskLevel: InventoryRunoutRow['riskLevel'] = 'پایدار';
      if (item.qtyOnHand <= 0 || (daysUntilStockout !== null && daysUntilStockout <= 14)) {
        riskLevel = 'بحرانی';
      } else if (
        item.qtyOnHand <= item.reorderPoint ||
        (daysUntilStockout !== null && daysUntilStockout <= 30)
      ) {
        riskLevel = 'هشدار';
      } else if (daysUntilStockout !== null && daysUntilStockout <= 60) {
        riskLevel = 'پایش';
      }

      const targetCover = Math.max(item.reorderPoint * 2, Math.ceil(dailyDemand * 45));
      const suggestedReorderQty =
        riskLevel === 'پایدار' ? 0 : Math.max(1, Math.round(targetCover - item.qtyOnHand));

      return {
        sku: item.sku,
        name: item.name,
        qtyOnHand: item.qtyOnHand,
        reorderPoint: item.reorderPoint,
        unit: item.unit || 'واحد',
        soldQty,
        dailyDemand,
        daysUntilStockout,
        riskLevel,
        suggestedReorderQty,
      };
    })
    .sort((a, b) => {
      const rank = { 'بحرانی': 0, 'هشدار': 1, 'پایش': 2, 'پایدار': 3 };
      if (rank[a.riskLevel] !== rank[b.riskLevel]) return rank[a.riskLevel] - rank[b.riskLevel];
      return (a.daysUntilStockout ?? 9999) - (b.daysUntilStockout ?? 9999);
    });
}

export interface CashflowProjectionBucket {
  key: '0_30' | '31_60' | '61_90';
  label: string;
  nominalInflowIrr: number;
  riskAdjustedInflowIrr: number;
  outflowIrr: number;
  expectedNetIrr: number;
}

const TIER_COLLECTION_WEIGHT: Record<CreditRiskTier, number> = {
  'کم‌ریسک': 0.95,
  'متوسط': 0.82,
  'پرریسک': 0.6,
  'مسدود اعتباری': 0.35,
};

export function computeCashflowProjection(params: {
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  todayShamsi: string;
}): CashflowProjectionBucket[] {
  const { invoices, cheques, parties, todayShamsi } = params;
  const todayDay = shamsiApproxDayNumber(todayShamsi) ?? 0;

  const creditByName = new Map<string, CreditRiskTier>();
  for (const p of parties) {
    creditByName.set(p.name.trim(), computePartyCreditProfile(p, invoices, cheques).tier);
  }

  const buckets: CashflowProjectionBucket[] = [
    { key: '0_30', label: '۰ تا ۳۰ روز آینده', nominalInflowIrr: 0, riskAdjustedInflowIrr: 0, outflowIrr: 0, expectedNetIrr: 0 },
    { key: '31_60', label: '۳۱ تا ۶۰ روز آینده', nominalInflowIrr: 0, riskAdjustedInflowIrr: 0, outflowIrr: 0, expectedNetIrr: 0 },
    { key: '61_90', label: '۶۱ تا ۹۰ روز آینده', nominalInflowIrr: 0, riskAdjustedInflowIrr: 0, outflowIrr: 0, expectedNetIrr: 0 },
  ];

  const pickBucket = (dueDate: string): CashflowProjectionBucket => {
    const d = shamsiApproxDayNumber(dueDate);
    if (d === null || todayDay === 0) return buckets[0];
    const diff = d - todayDay;
    if (diff <= 30) return buckets[0];
    if (diff <= 60) return buckets[1];
    return buckets[2];
  };

  for (const inv of invoices) {
    if (inv.status === 'ابطال‌شده' || inv.status === 'تسویه شده') continue;
    const rem = inv.creditAmount || Math.max(0, (inv.amount || 0) - (inv.paidAmount || 0));
    if (rem <= 0) continue;
    const bucket = pickBucket(inv.dueDate);
    if (inv.invoiceType === 'sale') {
      const tier = creditByName.get(inv.partyName.trim()) ?? 'متوسط';
      bucket.nominalInflowIrr += rem;
      bucket.riskAdjustedInflowIrr += Math.round(rem * TIER_COLLECTION_WEIGHT[tier]);
    } else if (inv.invoiceType === 'purchase') {
      bucket.outflowIrr += rem;
    }
  }

  for (const chq of cheques) {
    if (chq.status === 'پاس شده' || chq.status === 'باطل شده' || chq.status === 'خرج شده') continue;
    const bucket = pickBucket(chq.dueDate);
    if (chq.type === 'دریافتنی') {
      const tier = creditByName.get(chq.party.trim()) ?? 'متوسط';
      const w = chq.status === 'برگشتی' ? 0.25 : TIER_COLLECTION_WEIGHT[tier];
      bucket.nominalInflowIrr += chq.amount || 0;
      bucket.riskAdjustedInflowIrr += Math.round((chq.amount || 0) * w);
    } else {
      bucket.outflowIrr += chq.amount || 0;
    }
  }

  for (const b of buckets) {
    b.expectedNetIrr = b.riskAdjustedInflowIrr - b.outflowIrr;
  }
  return buckets;
}
