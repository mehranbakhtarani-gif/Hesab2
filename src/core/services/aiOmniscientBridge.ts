import { formatCompactRial, formatMoney, getTodayShamsi, normalizeDigitsToAscii, toPersianDigits } from '../domain/accountingData';
import type {
  AccountNode,
  ChequeItem,
  CompanySettings,
  CurrencyRate,
  CurrencyUnit,
  EmployeeRecord,
  FixedAsset,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  NavTab,
  PartyRecord,
  UserRole,
} from '../domain/types';
import type { AiAppCommand } from './enterpriseEngines';
import {
  buildUnifiedApprovalQueue,
  computePartyCreditProfile,
  loadApprovalDecisions,
  loadCustomReportTemplates,
} from './bikaranErpEngine';
import {
  computeCrmPipelineMetrics,
  computeSupplierRankings,
  computeSupportMetrics,
  CRM_STAGE_LABELS,
  evaluatePoThreeWayMatch,
  isFollowupOverdue,
  loadCrmLeads,
  loadProcurementState,
  loadSupportTickets,
  type CrmLeadRecord,
  type ProcurementStoreState,
  type SupportTicketPriority,
  type SupportTicketRecord,
  type SupportTicketType,
} from './crmAndProcurementEngine';
import {
  buildCustomerPortalSnapshot,
  canViewField,
  computeCashflowProjection,
  computeInventoryRunoutForecast,
  computeSalesForecast,
  loadCustomSchemaState,
  ROLE_LABELS_FA,
  SCHEMA_ENTITY_LABELS,
  SENSITIVE_FIELD_KEYS,
  SENSITIVE_FIELD_LABELS,
  type CustomFieldType,
  type CustomSchemaStoreState,
  type SchemaEntityKey,
} from './portalSchemaBiEngine';

export interface OmniscientErpInput {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  currencies: CurrencyRate[];
  currencyUnit: CurrencyUnit;
  employees?: EmployeeRecord[];
  assets?: FixedAsset[];
  accounts?: AccountNode[];
  company?: CompanySettings;
  currentRole?: UserRole;
  /** Optional explicit overrides for deterministic testing (otherwise read from localStorage) */
  overrides?: {
    crmLeads?: CrmLeadRecord[];
    supportTickets?: SupportTicketRecord[];
    procurement?: ProcurementStoreState;
    schema?: CustomSchemaStoreState;
    approvalDecisions?: ReturnType<typeof loadApprovalDecisions>;
    reportTemplatesCount?: number;
  };
}

export interface ProactiveErpNudge {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  moduleLabel: string;
  title: string;
  detail: string;
  actionLabel: string;
  prompt?: string;
  commands?: AiAppCommand[];
}

export interface OmniscientLocalResult {
  matched: boolean;
  engineLabel: string;
  reply: string;
  commands?: AiAppCommand[];
  actions?: {
    type: 'navigate' | 'finalize_clean_drafts' | 'generate_debtor_reminders' | 'open_vision_scanner';
    label: string;
    module?: NavTab;
  }[];
}

export const SENSITIVE_AI_COMMAND_TYPES = new Set<AiAppCommand['type']>([
  'create_crm_lead',
  'create_support_ticket',
  'create_reorder_pr',
  'add_custom_field',
  'finalize_drafts',
]);

export function isSensitiveAiCommand(cmd: AiAppCommand): boolean {
  return SENSITIVE_AI_COMMAND_TYPES.has(cmd.type);
}

const EXPORT_KIND_LABELS: Record<
  'full_erp' | 'parties' | 'invoices' | 'inventory' | 'crm' | 'support' | 'procurement' | 'predictive_bi',
  string
> = {
  full_erp: 'گزارش جامع کل سامانه (ERP)',
  parties: 'اشخاص و اعتبارسنجی',
  invoices: 'فاکتورها و مطالبات',
  inventory: 'موجودی انبار و FIFO',
  crm: 'سرنخ‌های CRM',
  support: 'تیکت‌های خدمات پس از فروش',
  procurement: 'خرید، سفارش‌ها و تامین‌کنندگان',
  predictive_bi: 'هوش تجاری و پیش‌بینی (BI)',
};

function normQuery(raw: string): string {
  return normalizeDigitsToAscii(String(raw ?? ''))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function parseMoneyIrrFromText(raw: string): number {
  const s = normQuery(raw).replace(/[,،_]/g, '');
  const m = s.match(/(\d+(?:\.\d+)?)\s*(میلیارد|ملیارد|میلیون|ملیون|هزار)?\s*(تومان|تومن|ریال)?/);
  if (!m) return 0;
  let num = Number(m[1]);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const scale = m[2] ?? '';
  const unit = m[3] ?? '';
  if (scale.includes('میلیارد') || scale.includes('ملیارد')) num *= 1_000_000_000;
  else if (scale.includes('میلیون') || scale.includes('ملیون')) num *= 1_000_000;
  else if (scale.includes('هزار')) num *= 1_000;
  if (unit === 'تومان' || unit === 'تومن') num *= 10;
  return Math.round(num);
}

function resolveSnapshotData(input: OmniscientErpInput) {
  const todayShamsi = getTodayShamsi();
  const role: UserRole = input.currentRole ?? 'cfo';
  const crmLeads = input.overrides?.crmLeads ?? loadCrmLeads();
  const supportTickets = input.overrides?.supportTickets ?? loadSupportTickets();
  const procurement = input.overrides?.procurement ?? loadProcurementState();
  const schema = input.overrides?.schema ?? loadCustomSchemaState();
  const approvalDecisions = input.overrides?.approvalDecisions ?? loadApprovalDecisions();
  const reportTemplatesCount =
    input.overrides?.reportTemplatesCount ?? loadCustomReportTemplates().length;

  return {
    todayShamsi,
    role,
    crmLeads,
    supportTickets,
    procurement,
    schema,
    approvalDecisions,
    reportTemplatesCount,
  };
}

/**
 * Builds a compact, live, RBAC-aware cross-module snapshot covering every module
 * in the ERP so server-side Gemini has full awareness of the entire system.
 */
export function buildOmniscientErpContext(input: OmniscientErpInput) {
  const {
    journals,
    invoices,
    inventory,
    cheques,
    parties,
    currencies,
    currencyUnit,
    employees = [],
    assets = [],
    accounts = [],
    company,
  } = input;

  const {
    todayShamsi,
    role,
    crmLeads,
    supportTickets,
    procurement,
    schema,
    approvalDecisions,
    reportTemplatesCount,
  } = resolveSnapshotData(input);

  const allowCredit = canViewField(schema, role, 'creditLimit');
  const allowCost = canViewField(schema, role, 'fifoUnitCost');
  const allowPhone = canViewField(schema, role, 'phone');
  const allowCustom = canViewField(schema, role, 'customFields');

  const usdRate = currencies.find((c) => c.code === 'USD')?.rateToIrr ?? 685_000;

  // Accounting & Ledger
  const draftJournals = journals.filter((j) => j.status === 'پیش‌نویس').length;
  const unbalancedJournals = journals.filter((j) => {
    const items = j.lineItems ?? [];
    const deb = items.length > 0 ? items.reduce((s, li) => s + (li.debit || 0), 0) : j.debit || 0;
    const cred = items.length > 0 ? items.reduce((s, li) => s + (li.credit || 0), 0) : j.credit || 0;
    return Math.abs(deb - cred) > 1;
  }).length;

  // Invoices & Sales Pipeline
  const activeInvoices = invoices.filter((i) => i.status !== 'ابطال‌شده');
  const openReceivablesIrr = activeInvoices
    .filter((i) => i.invoiceType === 'sale')
    .reduce((s, i) => s + (i.creditAmount || 0), 0);
  const overdueInvoices = activeInvoices.filter(
    (i) => i.invoiceType === 'sale' && i.status !== 'تسویه شده' && (i.daysOverdue || 0) > 0
  );
  const proformas = activeInvoices.filter((i) => i.invoiceType === 'proforma');

  // Inventory & Runout Velocity
  const runout = computeInventoryRunoutForecast(inventory, invoices);
  const lowStockItems = inventory
    .filter((i) => i.qtyOnHand <= i.reorderPoint)
    .slice(0, 12)
    .map((i) => ({
      sku: i.sku,
      name: i.name,
      qty: i.qtyOnHand,
      reorderPoint: i.reorderPoint,
      ...(allowCost ? { fifoUnitCostIrr: i.fifoUnitCost } : {}),
    }));
  const totalInventoryValueIrr = allowCost
    ? inventory.reduce((s, i) => s + (i.totalValue || i.qtyOnHand * i.fifoUnitCost || 0), 0)
    : undefined;
  const criticalRunoutSkus = runout
    .filter((r) => r.riskLevel === 'بحرانی' || r.riskLevel === 'هشدار')
    .slice(0, 10)
    .map((r) => ({
      sku: r.sku,
      name: r.name,
      qtyOnHand: r.qtyOnHand,
      daysUntilStockout: r.daysUntilStockout,
      riskLevel: r.riskLevel,
      suggestedReorderQty: r.suggestedReorderQty,
    }));

  // Cheques & Treasury
  const urgentCheques = cheques
    .filter((c) => c.status === 'سررسید نزدیک' || c.status === 'برگشتی')
    .slice(0, 12)
    .map((c) => ({
      number: c.chequeNumber,
      type: c.type,
      party: c.party,
      amountIrr: c.amount,
      due: c.dueDate,
      status: c.status,
    }));
  const bouncedChequesCount = cheques.filter((c) => c.status === 'برگشتی').length;
  const receivablePendingIrr = cheques
    .filter((c) => c.type === 'دریافتنی' && c.status !== 'پاس شده' && c.status !== 'باطل شده' && c.status !== 'خرج شده')
    .reduce((s, c) => s + (c.amount || 0), 0);
  const payablePendingIrr = cheques
    .filter((c) => c.type === 'پرداختنی' && c.status !== 'پاس شده' && c.status !== 'باطل شده')
    .reduce((s, c) => s + (c.amount || 0), 0);

  // Credit Risk Engine (RBAC-aware)
  const creditProfiles = parties.map((p) => computePartyCreditProfile(p, invoices, cheques));
  const highRiskParties = allowCredit
    ? creditProfiles
        .filter((cp) => cp.tier === 'پرریسک' || cp.tier === 'مسدود اعتباری')
        .slice(0, 10)
        .map((cp) => ({
          name: cp.partyName,
          score: cp.score,
          tier: cp.tier,
          openReceivableIrr: cp.openReceivableIrr,
          creditLimitIrr: cp.creditLimitIrr,
        }))
    : [];

  // Unified Approvals Queue
  const approvalQueue = buildUnifiedApprovalQueue({
    journals,
    invoices,
    parties,
    cheques,
    decisions: approvalDecisions,
  });
  const pendingApprovals = approvalQueue.filter((q) => !q.decision);

  // CRM Pipeline
  const crmMetrics = computeCrmPipelineMetrics(crmLeads, todayShamsi);
  const topCrmLeads = crmLeads
    .filter((l) => l.stage !== 'won' && l.stage !== 'lost')
    .slice(0, 8)
    .map((l) => ({
      code: l.code,
      name: l.name,
      company: l.company,
      stage: CRM_STAGE_LABELS[l.stage],
      valueIrr: l.estimatedValueIrr,
      overdue: isFollowupOverdue(l.nextFollowupDate, todayShamsi),
      nextFollowupDate: l.nextFollowupDate,
      ...(allowPhone ? { phone: l.phone } : {}),
    }));

  // After-Sales Support Tickets
  const supportMetrics = computeSupportMetrics(supportTickets);
  const openTickets = supportTickets
    .filter((t) => t.status !== 'بسته‌شده')
    .slice(0, 8)
    .map((t) => ({
      ticketNumber: t.ticketNumber,
      partyName: t.partyName,
      subject: t.subject,
      priority: t.priority,
      status: t.status,
      type: t.type,
      warranty: t.warrantyCovered,
    }));

  // Procurement PR / RFQ / PO & Suppliers
  const openRequisitions = procurement.requisitions
    .filter((r) => r.status !== 'تبدیل به سفارش')
    .slice(0, 8)
    .map((r) => ({
      prNumber: r.prNumber,
      department: r.department,
      status: r.status,
      itemsCount: r.items.length,
    }));
  const poWithMatch = procurement.purchaseOrders.map((po) => ({
    po,
    match: evaluatePoThreeWayMatch(po, invoices),
  }));
  const mismatchedPos = poWithMatch
    .filter((x) => x.match.status === 'اختلاف مبلغ' || x.match.status === 'اختلاف تعداد')
    .slice(0, 8)
    .map((x) => ({
      poNumber: x.po.poNumber,
      supplierName: x.po.supplierName,
      matchStatus: x.match.status,
      amountDiffIrr: x.match.amountDiffIrr,
      qtyDiff: x.match.qtyDiff,
    }));
  const topSuppliers = computeSupplierRankings(
    procurement.purchaseOrders,
    procurement.quotes,
    invoices
  )
    .slice(0, 6)
    .map((s) => ({
      name: s.supplierName,
      compositeScore: s.compositeScore,
      tier: s.tier,
      onTimePct: s.onTimePct,
      ordersCount: s.ordersCount,
    }));

  // Predictive BI
  const salesForecast = computeSalesForecast(invoices, 3);
  const cashflowProjection = computeCashflowProjection({
    invoices,
    cheques,
    parties,
    todayShamsi,
  });

  // Portal counts
  const portalCustomersCount = parties.filter(
    (p) => p.partyType === 'customer' || p.partyType === 'both'
  ).length;
  const portalSuppliersCount = parties.filter(
    (p) => p.partyType === 'vendor' || p.partyType === 'both'
  ).length;

  // No-Code Schema & Active Role Field RBAC
  const rolePolicy = schema.policies[role];
  const visibleCustomFields = allowCustom
    ? schema.fields.map((f) => ({
        entity: f.entity,
        key: f.key,
        label: f.label,
        type: f.type,
        required: f.required,
      }))
    : [];

  return {
    todayShamsi,
    companyName: company?.companyName ?? 'بیلیون حساب',
    fiscalYear: company?.fiscalYear ?? '1404',
    lockedPeriodUntilShamsi: company?.lockedPeriodUntilShamsi ?? '',
    currentRole: role,
    currentRoleLabel: ROLE_LABELS_FA[role],
    currencyDisplayUnit: currencyUnit,
    usdToIrr: usdRate,
    accounting: {
      journalCount: journals.length,
      draftJournals,
      unbalancedJournals,
      accountsCount: accounts.length,
    },
    invoices: {
      invoiceCount: invoices.length,
      openReceivablesIrr,
      overdueCount: overdueInvoices.length,
      overdueTotalIrr: overdueInvoices.reduce((s, i) => s + (i.creditAmount || 0), 0),
      proformaCount: proformas.length,
      proformaTotalIrr: proformas.reduce((s, i) => s + (i.amount || 0), 0),
    },
    inventory: {
      skuCount: inventory.length,
      totalInventoryValueIrr,
      outOfStockCount: inventory.filter((i) => i.qtyOnHand <= 0).length,
      lowStockItems,
    },
    treasury: {
      receivablePendingIrr,
      payablePendingIrr,
      bouncedChequesCount,
      urgentCheques,
    },
    partiesAndCredit: {
      partyCount: parties.length,
      highRiskCount: highRiskParties.length,
      highRiskParties,
    },
    approvals: {
      totalQueue: approvalQueue.length,
      pendingCount: pendingApprovals.length,
      decidedCount: approvalQueue.length - pendingApprovals.length,
    },
    crm: {
      ...crmMetrics,
      topActiveLeads: topCrmLeads,
    },
    support: {
      ...supportMetrics,
      openTickets,
    },
    procurement: {
      openPrCount: openRequisitions.length,
      quoteCount: procurement.quotes.length,
      poCount: procurement.purchaseOrders.length,
      mismatchedPoCount: mismatchedPos.length,
      openRequisitions,
      mismatchedPos,
      topSuppliers,
    },
    portal: {
      customersReady: portalCustomersCount,
      suppliersReady: portalSuppliersCount,
    },
    customSchemaAndRbac: {
      recordScope: rolePolicy?.recordScope ?? 'all',
      hiddenFieldsForCurrentRole: SENSITIVE_FIELD_KEYS.filter(
        (k) => rolePolicy?.fields[k] === 'hidden'
      ),
      customFieldsCount: allowCustom ? schema.fields.length : 0,
      customFields: visibleCustomFields,
    },
    predictiveBi: {
      salesForecast: {
        sampleCount: salesForecast.sampleCount,
        slopePerMonthIrr: salesForecast.slopePerMonthIrr,
        growthRatePct: salesForecast.growthRatePct,
        rSquared: salesForecast.rSquared,
        confidenceLabel: salesForecast.confidenceLabel,
        projectedQuarterTotalIrr: salesForecast.projectedQuarterTotalIrr,
        nextPeriods: salesForecast.points
          .filter((p) => p.isForecast)
          .map((p) => ({
            period: p.period,
            baseIrr: p.baseIrr,
            optimisticIrr: p.optimisticIrr,
            conservativeIrr: p.conservativeIrr,
          })),
      },
      criticalRunoutSkus,
      cashflowProjection,
    },
    hrAndAssets: {
      employeesCount: employees.length,
      assetsCount: assets.length,
      savedReportTemplatesCount: reportTemplatesCount,
    },
  };
}

/**
 * Generates live, zero-mock proactive cross-module nudges with 1-click actions
 * so the AI assistant actively spots issues and helps across the whole ERP.
 */
export function computeProactiveErpNudges(input: OmniscientErpInput): ProactiveErpNudge[] {
  const { journals, invoices, inventory, cheques, parties, currencyUnit } = input;
  const {
    todayShamsi,
    role,
    crmLeads,
    supportTickets,
    procurement,
    schema,
    approvalDecisions,
  } = resolveSnapshotData(input);

  const nudges: ProactiveErpNudge[] = [];

  // 1. Critical inventory run-out velocity -> 1-click PR creation
  const runout = computeInventoryRunoutForecast(inventory, invoices);
  const atRiskSkus = runout.filter((r) => r.riskLevel === 'بحرانی' || r.riskLevel === 'هشدار');
  if (atRiskSkus.length > 0) {
    nudges.push({
      id: 'nudge-reorder-pr',
      severity: atRiskSkus.some((r) => r.riskLevel === 'بحرانی') ? 'critical' : 'warning',
      moduleLabel: 'انبار و BI',
      title: `${toPersianDigits(atRiskSkus.length)} کالا در آستانه اتمام موجودی`,
      detail: `کالای شاخص: ${atRiskSkus[0].name} (${
        atRiskSkus[0].daysUntilStockout !== null
          ? `${toPersianDigits(atRiskSkus[0].daysUntilStockout)} روز`
          : 'زیر نقطه سفارش'
      })`,
      actionLabel: 'ساخت درخواست خرید (PR)',
      commands: [{ type: 'create_reorder_pr', label: 'ایجاد درخواست خرید برای کالاهای پرریسک' }],
    });
  }

  // 2. PO 3-way match discrepancies
  const mismatchedPos = procurement.purchaseOrders
    .map((po) => ({ po, match: evaluatePoThreeWayMatch(po, invoices) }))
    .filter((x) => x.match.status === 'اختلاف مبلغ' || x.match.status === 'اختلاف تعداد');
  if (mismatchedPos.length > 0) {
    nudges.push({
      id: 'nudge-po-mismatch',
      severity: 'critical',
      moduleLabel: 'خرید و تدارکات',
      title: `${toPersianDigits(mismatchedPos.length)} سفارش خرید دارای اختلاف سه‌جانبه`,
      detail: `${mismatchedPos[0].po.poNumber} · ${mismatchedPos[0].match.status}`,
      actionLabel: 'بررسی سفارش‌ها',
      prompt: 'وضعیت خرید و تطبیق سه‌جانبه سفارش‌ها را بگو',
    });
  }

  // 3. Urgent open support tickets
  const supportMetrics = computeSupportMetrics(supportTickets);
  if (supportMetrics.urgentOpenCount > 0) {
    nudges.push({
      id: 'nudge-urgent-tickets',
      severity: 'critical',
      moduleLabel: 'خدمات پس از فروش',
      title: `${toPersianDigits(supportMetrics.urgentOpenCount)} تیکت فوری/بحرانی باز`,
      detail: `مجموع تیکت‌های باز: ${toPersianDigits(supportMetrics.openCount)}`,
      actionLabel: 'نمایش تیکت‌ها',
      prompt: 'وضعیت تیکت‌ها و خدمات پس از فروش را بگو',
    });
  }

  // 4. Overdue CRM follow-ups
  const crmMetrics = computeCrmPipelineMetrics(crmLeads, todayShamsi);
  if (crmMetrics.overdueFollowupsCount > 0) {
    nudges.push({
      id: 'nudge-crm-overdue',
      severity: 'warning',
      moduleLabel: 'CRM',
      title: `${toPersianDigits(crmMetrics.overdueFollowupsCount)} پیگیری سرنخ عقب‌افتاده`,
      detail: `ارزش وزنی قیف فروش: ${formatCompactRial(crmMetrics.weightedValueIrr, currencyUnit)}`,
      actionLabel: 'تحلیل CRM',
      prompt: 'وضعیت سرنخ‌ها و فرصت‌های CRM را بگو',
    });
  }

  // 5. High-risk credit customers (only if current role can view creditLimit)
  if (canViewField(schema, role, 'creditLimit')) {
    const risky = parties
      .map((p) => computePartyCreditProfile(p, invoices, cheques))
      .filter((cp) => cp.tier === 'پرریسک' || cp.tier === 'مسدود اعتباری');
    if (risky.length > 0) {
      nudges.push({
        id: 'nudge-credit-risk',
        severity: 'warning',
        moduleLabel: 'اعتبارسنجی',
        title: `${toPersianDigits(risky.length)} مشتری پرریسک یا مسدود اعتباری`,
        detail: `${risky[0].partyName} · امتیاز ${toPersianDigits(risky[0].score)}`,
        actionLabel: 'بررسی اعتبارسنجی',
        prompt: 'مشتریان پرریسک و وضعیت اعتبارسنجی را نشان بده',
      });
    }
  }

  // 6. Pending unified approvals
  const queue = buildUnifiedApprovalQueue({
    journals,
    invoices,
    parties,
    cheques,
    decisions: approvalDecisions,
  });
  const pendingCount = queue.filter((q) => !q.decision).length;
  if (pendingCount > 0) {
    nudges.push({
      id: 'nudge-approvals',
      severity: 'info',
      moduleLabel: 'گردش‌کار تایید',
      title: `${toPersianDigits(pendingCount)} سند منتظر بررسی و تایید`,
      detail: 'اسناد پیش‌نویس، فاکتورهای پرریسک یا چک‌های حساس',
      actionLabel: 'مشاهده صف تایید',
      prompt: 'وضعیت گردش‌کار تایید و اسناد منتظر تایید را بگو',
    });
  }

  return nudges.slice(0, 5);
}

/**
 * Handles omniscient local queries AND direct action commands across ALL ERP
 * modules (CRM, Support, Procurement, Credit Risk, Approvals, Portal,
 * No-Code Schema/RBAC, Predictive BI, HR, Assets, and Full Brief).
 */
export function tryAnswerOmniscientLocalQuery(
  rawQuery: string,
  input: OmniscientErpInput
): OmniscientLocalResult | null {
  const q = normQuery(rawQuery);
  if (!q) return null;

  const {
    journals,
    invoices,
    inventory,
    cheques,
    parties,
    currencyUnit,
    employees = [],
    assets = [],
    accounts = [],
  } = input;

  const {
    todayShamsi,
    role,
    crmLeads,
    supportTickets,
    procurement,
    schema,
    approvalDecisions,
    reportTemplatesCount,
  } = resolveSnapshotData(input);

  // ---- ACTION 1: Create CRM Lead ----
  if (/(ثبت|ایجاد|بساز|اضافه).*(سرنخ|فرصت|lead)/.test(q)) {
    const valIrr = parseMoneyIrrFromText(rawQuery);
    const cleaned = rawQuery
      .replace(/(ثبت|ایجاد|بساز|اضافه\s*کن|سرنخ|جدید|فرصت|فروش|به\s*نام|برای|با\s*مبلغ|به\s*مبلغ|مبلغ|حدود|میلیارد|ملیارد|میلیون|ملیون|هزار|تومان|تومن|ریال|[\d۰-۹.,،]+)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const leadName = cleaned.length >= 2 ? cleaned.slice(0, 60) : 'سرنخ جدید دستیار';
    return {
      matched: true,
      engineLabel: 'فرمان مستقیم CRM',
      reply: `سرنخ فروش «${leadName}»${
        valIrr > 0 ? ` با ارزش برآوردی ${formatMoney(valIrr, currencyUnit)}` : ''
      } در بخش CRM ثبت شد.`,
      commands: [
        {
          type: 'create_crm_lead',
          leadName,
          estimatedValueIrr: valIrr,
          label: `ثبت سرنخ «${leadName}»`,
        },
      ],
      actions: [{ type: 'navigate', module: 'parties', label: 'مشاهده در بخش اشخاص و CRM' }],
    };
  }

  // ---- ACTION 2: Create Support Ticket ----
  if (/(ثبت|ایجاد|بساز|باز\s*کن).*(تیکت|پشتیبانی|شکایت|گارانتی)/.test(q)) {
    const matchedParty = parties.find((p) => q.includes(normQuery(p.name)));
    const priority: SupportTicketPriority = /بحرانی/.test(q)
      ? 'بحرانی'
      : /فوری|اضطراری/.test(q)
      ? 'فوری'
      : 'عادی';
    const ticketType: SupportTicketType = /گارانتی/.test(q)
      ? 'گارانتی'
      : /شکایت/.test(q)
      ? 'شکایت'
      : /فنی|خراب|ایراد/.test(q)
      ? 'فنی'
      : 'سایر';
    const subjectMatch = rawQuery.match(/(?:موضوع|بابت|درباره)\s*[:：]?\s*(.+)$/);
    const subject = subjectMatch?.[1]?.trim().slice(0, 80) || `پیگیری ${ticketType} ثبت‌شده از دستیار`;
    const partyName = matchedParty?.name ?? parties[0]?.name ?? 'مشتری عمومی';

    return {
      matched: true,
      engineLabel: 'فرمان مستقیم خدمات پس از فروش',
      reply: `تیکت پشتیبانی «${subject}» برای «${partyName}» با اولویت «${priority}» و نوع «${ticketType}» ثبت شد.`,
      commands: [
        {
          type: 'create_support_ticket',
          ticketPartyName: partyName,
          ticketSubject: subject,
          ticketPriority: priority,
          ticketType,
          label: `ثبت تیکت «${subject}»`,
        },
      ],
      actions: [{ type: 'navigate', module: 'parties', label: 'باز کردن بخش خدمات پس از فروش' }],
    };
  }

  // ---- ACTION 3: Create Reorder Purchase Requisition (PR) ----
  if (/(ساخت|ایجاد|ثبت|بساز|ارسال).*(درخواست خرید|سفارش خرید|\bpr\b|شارژ انبار|تامین کالا)/.test(q)) {
    return {
      matched: true,
      engineLabel: 'فرمان مستقیم خرید و تدارکات',
      reply: 'درخواست خرید (PR) خودکار از روی کالاهای زیر نقطه سفارش و پرریسک در بخش بازرگانی و خرید ثبت شد.',
      commands: [
        {
          type: 'create_reorder_pr',
          label: 'ایجاد درخواست خرید (PR) برای کالاهای کم‌موجود',
        },
      ],
      actions: [{ type: 'navigate', module: 'commercial', label: 'باز کردن بازرگانی و خرید' }],
    };
  }

  // ---- ACTION 4: Add No-Code Custom Field ----
  if (/(افزودن|اضافه|ایجاد|تعریف|بساز).*(فیلد سفارشی|فیلد جدید|فیلد)/.test(q)) {
    const fieldEntity: SchemaEntityKey = /(فاکتور|فروش)/.test(q)
      ? 'invoices'
      : /(کالا|انبار)/.test(q)
      ? 'inventory'
      : 'parties';
    const fieldType: CustomFieldType = /(عدد|عددی)/.test(q)
      ? 'number'
      : /(تاریخ)/.test(q)
      ? 'date'
      : /(تیک|بله|خیر|منطقی)/.test(q)
      ? 'boolean'
      : 'text';
    const cleanLabel = rawQuery
      .replace(/(افزودن|اضافه\s*کن|ایجاد|تعریف|بساز|فیلد\s*سفارشی|فیلد\s*جدید|فیلد|برای|در|بخش|اشخاص|مشتریان|طرف.?حساب.?ها|فاکتورها|فاکتور|انبار|کالاها|کالا|از\s*نوع|متنی|عددی|عدد|تاریخ|تیک|بله\/خیر)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const fieldLabel = cleanLabel.length >= 2 ? cleanLabel.slice(0, 50) : 'یادداشت سفارشی';

    return {
      matched: true,
      engineLabel: 'فرمان مستقیم No-Code Schema',
      reply: `فیلد سفارشی «${fieldLabel}» برای بخش «${SCHEMA_ENTITY_LABELS[fieldEntity]}» اضافه شد و بلافاصله فعال است.`,
      commands: [
        {
          type: 'add_custom_field',
          fieldEntity,
          fieldLabel,
          fieldType,
          label: `افزودن فیلد «${fieldLabel}»`,
        },
      ],
    };
  }

  // ---- ACTION 5: Open No-Code Settings Tab directly ----
  if (/(باز کن|برو به|نمایش|تنظیمات).*(فیلدها و دسترسی|ماتریس دسترسی|no.?code|دسترسی فیلدی)/.test(q)) {
    return {
      matched: true,
      engineLabel: 'کنترل مستقیم تنظیمات',
      reply: 'تب «فیلدها و دسترسی (No-Code)» در تنظیمات باز شد.',
      commands: [{ type: 'open_settings_tab', settingsTab: 'schema', label: 'باز کردن فیلدها و دسترسی' }],
    };
  }

  // ---- ACTION 6: Direct RTL Excel (.xlsx) Report Export ----
  if (/(اکسل|excel|xlsx|خروجی.*گزارش|دانلود.*گزارش|فایل.*اکسل)/.test(q)) {
    const reportKind:
      | 'full_erp'
      | 'parties'
      | 'invoices'
      | 'inventory'
      | 'crm'
      | 'support'
      | 'procurement'
      | 'predictive_bi' = /(crm|سرنخ|فرصت)/.test(q)
      ? 'crm'
      : /(تیکت|پشتیبانی|خدمات پس از فروش|گارانتی)/.test(q)
      ? 'support'
      : /(خرید|تدارکات|سفارش|تامین|rfq|\bpr\b|\bpo\b)/.test(q)
      ? 'procurement'
      : /(bi|پیش.?بینی|هوش تجاری|اتمام موجودی)/.test(q)
      ? 'predictive_bi'
      : /(انبار|موجودی|کالا|fifo)/.test(q)
      ? 'inventory'
      : /(فاکتور|فروش|مطالبات)/.test(q)
      ? 'invoices'
      : /(اشخاص|مشتری|طرف.?حساب|اعتبارسنجی)/.test(q)
      ? 'parties'
      : 'full_erp';

    const title = EXPORT_KIND_LABELS[reportKind];
    return {
      matched: true,
      engineLabel: 'خروجی مستقیم اکسل (RTL)',
      reply: `فایل اکسل راست‌به‌چپ «${title}» آماده و دانلود شد.`,
      commands: [
        {
          type: 'export_report',
          reportKind,
          label: `دانلود اکسل: ${title}`,
        },
      ],
    };
  }

  // ---- QUERY 1: Comprehensive Full-ERP Cross-Module Brief ----
  if (/(گزارش کل|کل برنامه|همه ماژول|همه بخش|خلاصه جامع|وضعیت کل|دسترسی.*همه|چی بلدی)/.test(q)) {
    const ctx = buildOmniscientErpContext(input);
    const lines = [
      `گزارش زنده کل سامانه «${ctx.companyName}» (سال مالی ${toPersianDigits(ctx.fiscalYear)} · نقش فعال: ${ctx.currentRoleLabel}):`,
      `• دفتر کل: ${toPersianDigits(ctx.accounting.journalCount)} سند (${toPersianDigits(ctx.accounting.draftJournals)} پیش‌نویس · ${toPersianDigits(ctx.accounting.accountsCount)} سرفصل حساب)`,
      `• فاکتورها: ${toPersianDigits(ctx.invoices.invoiceCount)} فاکتور · مطالبات باز ${formatCompactRial(ctx.invoices.openReceivablesIrr, currencyUnit)} · ${toPersianDigits(ctx.invoices.overdueCount)} معوق`,
      `• انبار: ${toPersianDigits(ctx.inventory.skuCount)} کالا (${toPersianDigits(ctx.inventory.lowStockItems.length)} زیر نقطه سفارش · ${toPersianDigits(ctx.predictiveBi.criticalRunoutSkus.length)} پرریسک اتمام)`,
      `• چک و خزانه: دریافتنی در جریان ${formatCompactRial(ctx.treasury.receivablePendingIrr, currencyUnit)} · ${toPersianDigits(ctx.treasury.bouncedChequesCount)} برگشتی`,
      `• اعتبارسنجی اشخاص: ${toPersianDigits(ctx.partiesAndCredit.partyCount)} طرف‌حساب (${toPersianDigits(ctx.partiesAndCredit.highRiskCount)} پرریسک اعتباری)`,
      `• گردش‌کار تایید: ${toPersianDigits(ctx.approvals.pendingCount)} مورد منتظر تایید`,
      `• CRM و خدمات پس از فروش: ${toPersianDigits(ctx.crm.activeCount)} سرنخ فعال (${toPersianDigits(ctx.crm.overdueFollowupsCount)} پیگیری عقب‌افتاده) · ${toPersianDigits(ctx.support.openCount)} تیکت باز`,
      `• خرید و تدارکات: ${toPersianDigits(ctx.procurement.openPrCount)} PR باز · ${toPersianDigits(ctx.procurement.poCount)} PO (${toPersianDigits(ctx.procurement.mismatchedPoCount)} اختلاف تطبیق سه‌جانبه)`,
      `• پیش‌بینی BI: فروش ۳ ماه آینده ${formatCompactRial(ctx.predictiveBi.salesForecast.projectedQuarterTotalIrr, currencyUnit)} (رشد ${ctx.predictiveBi.salesForecast.growthRatePct.toLocaleString('fa-IR')}٪)`,
      `• پورتال و No-Code: ${toPersianDigits(ctx.portal.customersReady)} مشتری / ${toPersianDigits(ctx.portal.suppliersReady)} تامین‌کننده آماده · ${toPersianDigits(ctx.customSchemaAndRbac.customFieldsCount)} فیلد سفارشی`,
      `• پرسنل و دارایی ثابت: ${toPersianDigits(ctx.hrAndAssets.employeesCount)} کارمند · ${toPersianDigits(ctx.hrAndAssets.assetsCount)} دارایی ثابت · ${toPersianDigits(ctx.hrAndAssets.savedReportTemplatesCount)} قالب گزارش`,
    ];
    return {
      matched: true,
      engineLabel: 'دستیار متصل به تمام ماژول‌ها',
      reply: lines.join('\n'),
      actions: [
        { type: 'navigate', module: 'reports', label: 'هوش تجاری و گزارش‌ها' },
        { type: 'navigate', module: 'parties', label: 'اشخاص، CRM و پورتال' },
        { type: 'navigate', module: 'commercial', label: 'خرید و تامین‌کنندگان' },
      ],
    };
  }

  // ---- QUERY 2: CRM Pipeline ----
  if (/(crm|سرنخ|فرصت|قیف فروش جدید|پیگیری فروش)/.test(q)) {
    const m = computeCrmPipelineMetrics(crmLeads, todayShamsi);
    const active = crmLeads.filter((l) => l.stage !== 'won' && l.stage !== 'lost').slice(0, 5);
    const lines = [
      `وضعیت زنده CRM:`,
      `• کل سرنخ‌ها: ${toPersianDigits(m.totalLeads)} · فعال: ${toPersianDigits(m.activeCount)} · تبدیل‌شده: ${toPersianDigits(m.wonCount)} (نرخ تبدیل ${toPersianDigits(m.conversionRatePct)}٪)`,
      `• ارزش کل قیف: ${formatMoney(m.totalPipelineValueIrr, currencyUnit)} · ارزش وزنی: ${formatMoney(m.weightedValueIrr, currencyUnit)}`,
      `• پیگیری‌های عقب‌افتاده: ${toPersianDigits(m.overdueFollowupsCount)} مورد`,
      ...active.map(
        (l) => `  - ${l.name} (${CRM_STAGE_LABELS[l.stage]}) · ${formatCompactRial(l.estimatedValueIrr, currencyUnit)}${isFollowupOverdue(l.nextFollowupDate, todayShamsi) ? ' [عقب‌افتاده]' : ''}`
      ),
    ];
    return {
      matched: true,
      engineLabel: 'تحلیلگر زنده CRM',
      reply: lines.join('\n'),
      actions: [{ type: 'navigate', module: 'parties', label: 'باز کردن تب اشخاص و CRM' }],
    };
  }

  // ---- QUERY 3: Support Tickets / After-Sales ----
  if (/(تیکت|خدمات پس از فروش|پشتیبانی|گارانتی|شکایت|csat|رضایت)/.test(q)) {
    const m = computeSupportMetrics(supportTickets);
    const openList = supportTickets.filter((t) => t.status !== 'بسته‌شده').slice(0, 5);
    const lines = [
      `وضعیت زنده خدمات پس از فروش:`,
      `• کل تیکت‌ها: ${toPersianDigits(m.totalCount)} · باز: ${toPersianDigits(m.openCount)} · فوری/بحرانی باز: ${toPersianDigits(m.urgentOpenCount)} · بسته‌شده: ${toPersianDigits(m.closedCount)}`,
      `• تحت گارانتی: ${toPersianDigits(m.warrantyCount)} · میانگین رضایت (CSAT): ${m.avgCsat > 0 ? m.avgCsat.toLocaleString('fa-IR') : 'ثبت‌نشده'} از ۵`,
      ...openList.map((t) => `  - ${t.ticketNumber} · ${t.partyName}: ${t.subject} [${t.priority}]`),
    ];
    return {
      matched: true,
      engineLabel: 'تحلیلگر زنده خدمات پس از فروش',
      reply: lines.join('\n'),
      actions: [{ type: 'navigate', module: 'parties', label: 'باز کردن خدمات پس از فروش' }],
    };
  }

  // ---- QUERY 4: Procurement PR / RFQ / PO / 3-Way Match / Supplier Rankings ----
  if (/(خرید و تدارکات|درخواست خرید|استعلام|rfq|سفارش خرید|\bpo\b|تطبیق سه.?جانبه|رتبه تامین|بهترین تامین|تامین.?کننده)/.test(q)) {
    const openPrs = procurement.requisitions.filter((r) => r.status !== 'تبدیل به سفارش');
    const mismatches = procurement.purchaseOrders
      .map((po) => ({ po, match: evaluatePoThreeWayMatch(po, invoices) }))
      .filter((x) => x.match.status === 'اختلاف مبلغ' || x.match.status === 'اختلاف تعداد');
    const rankings = computeSupplierRankings(procurement.purchaseOrders, procurement.quotes, invoices).slice(0, 4);
    const lines = [
      `وضعیت زنده خرید و تدارکات:`,
      `• درخواست‌های خرید (PR) باز: ${toPersianDigits(openPrs.length)} · پیشنهادهای استعلام (RFQ): ${toPersianDigits(procurement.quotes.length)} · سفارش‌های خرید (PO): ${toPersianDigits(procurement.purchaseOrders.length)}`,
      `• اختلاف تطبیق سه‌جانبه (PO ↔ فاکتور): ${toPersianDigits(mismatches.length)} مورد`,
      ...mismatches.slice(0, 3).map((x) => `  - ${x.po.poNumber} (${x.po.supplierName}): ${x.match.status}`),
      ...(rankings.length > 0
        ? [
            `• برترین تامین‌کنندگان:`,
            ...rankings.map(
              (r) => `  - ${r.supplierName}: امتیاز ${toPersianDigits(r.compositeScore)} (${r.tier}) · تحویل به‌موقع ${toPersianDigits(r.onTimePct)}٪`
            ),
          ]
        : ['• هنوز سابقه‌ای برای رتبه‌بندی تامین‌کنندگان ثبت نشده است.']),
    ];
    return {
      matched: true,
      engineLabel: 'تحلیلگر زنده خرید و تدارکات',
      reply: lines.join('\n'),
      actions: [{ type: 'navigate', module: 'commercial', label: 'باز کردن بازرگانی و خرید' }],
    };
  }

  // ---- QUERY 5: Predictive BI (Sales Forecast, Runout, Risk-Adjusted Cashflow) ----
  if (/(پیش.?بینی فروش|رگرسیون|هوش تجاری|\bbi\b|اتمام موجودی|سرعت مصرف|ریسک.?محور|90 روز|۹۰ روز|60 روز|۶۰ روز)/.test(q)) {
    const fc = computeSalesForecast(invoices, 3);
    const runout = computeInventoryRunoutForecast(inventory, invoices).filter(
      (r) => r.riskLevel === 'بحرانی' || r.riskLevel === 'هشدار'
    );
    const buckets = computeCashflowProjection({ invoices, cheques, parties, todayShamsi });
    const lines = [
      `تحلیل زنده هوش تجاری و پیش‌بینی (BI):`,
      `• پیش‌بینی فروش ۳ ماه آینده: ${formatMoney(fc.projectedQuarterTotalIrr, currencyUnit)} (رشد ماهانه ${fc.growthRatePct.toLocaleString('fa-IR')}٪ · دقت ${fc.confidenceLabel} · R² = ${fc.rSquared.toLocaleString('fa-IR')})`,
      ...fc.points
        .filter((p) => p.isForecast)
        .map((p) => `  - ${toPersianDigits(p.period)}: ${formatCompactRial(p.baseIrr, currencyUnit)} (بازه ${formatCompactRial(p.conservativeIrr, currencyUnit)} تا ${formatCompactRial(p.optimisticIrr, currencyUnit)})`),
      `• کالاهای پرریسک اتمام موجودی: ${toPersianDigits(runout.length)} کالا`,
      ...runout.slice(0, 4).map(
        (r) => `  - ${r.name}: ${r.daysUntilStockout !== null ? `${toPersianDigits(r.daysUntilStockout)} روز` : 'زیر نقطه سفارش'} · پیشنهاد سفارش ${toPersianDigits(r.suggestedReorderQty)} ${r.unit}`
      ),
      `• جریان نقدی تعدیل‌شده با ریسک اعتباری:`,
      ...buckets.map(
        (b) => `  - ${b.label}: ورودی مورد انتظار ${formatCompactRial(b.riskAdjustedInflowIrr, currencyUnit)} · خروجی ${formatCompactRial(b.outflowIrr, currencyUnit)} · خالص ${formatCompactRial(b.expectedNetIrr, currencyUnit)}`
      ),
    ];
    return {
      matched: true,
      engineLabel: 'موتور پیش‌بینی هوشمند BI',
      reply: lines.join('\n'),
      actions: [{ type: 'navigate', module: 'reports', label: 'باز کردن تب هوش تجاری (BI)' }],
    };
  }

  // ---- QUERY 6: Credit Risk Scoring ----
  if (/(اعتبارسنجی|ریسک مشتری|پرریسک|مسدود اعتباری|امتیاز اعتباری)/.test(q)) {
    if (!canViewField(schema, role, 'creditLimit')) {
      return {
        matched: true,
        engineLabel: 'کنترل دسترسی فیلدی (RBAC)',
        reply: `نقش فعلی شما (${ROLE_LABELS_FA[role]}) اجازه مشاهده اطلاعات سقف اعتبار و ریسک اعتباری را ندارد.`,
      };
    }
    const profiles = parties
      .map((p) => computePartyCreditProfile(p, invoices, cheques))
      .sort((a, b) => a.score - b.score);
    const risky = profiles.filter((c) => c.tier === 'پرریسک' || c.tier === 'مسدود اعتباری');
    const lines = [
      `گزارش اعتبارسنجی هوشمند مشتریان (${toPersianDigits(risky.length)} پرریسک از ${toPersianDigits(profiles.length)}):`,
      ...profiles.slice(0, 6).map(
        (c) => `• ${c.partyName}: امتیاز ${toPersianDigits(c.score)} (${c.tier}) · مانده باز ${formatCompactRial(c.openReceivableIrr, currencyUnit)} / سقف ${formatCompactRial(c.creditLimitIrr, currencyUnit)}`
      ),
    ];
    return {
      matched: true,
      engineLabel: 'موتور اعتبارسنجی هوشمند',
      reply: lines.join('\n'),
      actions: [{ type: 'navigate', module: 'parties', label: 'مشاهده در بخش اشخاص' }],
    };
  }

  // ---- QUERY 7: Approvals Workflow ----
  if (/(تاییدیه|گردش.?کار|صف تایید|منتظر تایید)/.test(q)) {
    const queue = buildUnifiedApprovalQueue({
      journals,
      invoices,
      parties,
      cheques,
      decisions: approvalDecisions,
    });
    const pending = queue.filter((item) => !item.decision);
    const lines = [
      `وضعیت گردش‌کار تایید اسناد:`,
      `• منتظر تصمیم: ${toPersianDigits(pending.length)} مورد · تعیین تکلیف‌شده: ${toPersianDigits(queue.length - pending.length)} مورد`,
      ...pending.slice(0, 5).map(
        (p) => `  - ${p.refNumber} (${p.partyName}): ${p.title} · ${formatCompactRial(p.amountIrr, currencyUnit)}`
      ),
    ];
    return {
      matched: true,
      engineLabel: 'موتور گردش‌کار تایید',
      reply: lines.join('\n'),
      actions: [{ type: 'navigate', module: 'ledger', label: 'باز کردن دفتر کل و تاییدیه‌ها' }],
    };
  }

  // ---- QUERY 8: Portal Customers & Suppliers ----
  if (/(پورتال|کد دسترسی|لینک مشتری|لینک تامین)/.test(q)) {
    const firstCust = parties.find((p) => p.partyType === 'customer' || p.partyType === 'both');
    const custSnap = firstCust
      ? buildCustomerPortalSnapshot({ party: firstCust, invoices, cheques, tickets: supportTickets })
      : null;
    const lines = [
      `وضعیت پورتال اختصاصی مشتریان و تامین‌کنندگان:`,
      `• مشتریان آماده دسترسی: ${toPersianDigits(parties.filter((p) => p.partyType === 'customer' || p.partyType === 'both').length)}`,
      `• تامین‌کنندگان آماده دسترسی: ${toPersianDigits(parties.filter((p) => p.partyType === 'vendor' || p.partyType === 'both').length)}`,
      ...(custSnap
        ? [`• نمونه کد دسترسی پیش‌نمایش (${custSnap.party.name}): ${custSnap.accessToken}`]
        : []),
    ];
    return {
      matched: true,
      engineLabel: 'پورتال سلف‌سرویس اشخاص',
      reply: lines.join('\n'),
      actions: [{ type: 'navigate', module: 'parties', label: 'باز کردن پورتال مشتری/تامین‌کننده' }],
    };
  }

  // ---- QUERY 9: No-Code Schema & Field-Level RBAC ----
  if (/(فیلد سفارشی|فیلدهای سفارشی|ماتریس دسترسی|دسترسی فیلدی|no.?code|سطح دسترسی)/.test(q)) {
    const policy = schema.policies[role];
    const hiddenLabels = SENSITIVE_FIELD_KEYS.filter((k) => policy?.fields[k] === 'hidden').map(
      (k) => SENSITIVE_FIELD_LABELS[k]
    );
    const lines = [
      `وضعیت ساختار No-Code و دسترسی فیلدی (نقش فعال: ${ROLE_LABELS_FA[role]}):`,
      `• تعداد فیلدهای سفارشی تعریف‌شده: ${toPersianDigits(schema.fields.length)}`,
      ...schema.fields.slice(0, 6).map((f) => `  - ${f.label} (${SCHEMA_ENTITY_LABELS[f.entity]} · ${f.type})`),
      `• فیلدهای مخفی برای نقش شما: ${hiddenLabels.length > 0 ? hiddenLabels.join('، ') : 'هیچ‌کدام (دسترسی کامل)'}`,
    ];
    return {
      matched: true,
      engineLabel: 'مدیریت ساختار No-Code و RBAC',
      reply: lines.join('\n'),
      commands: [{ type: 'open_settings_tab', settingsTab: 'schema', label: 'نمایش تنظیمات فیلدها و دسترسی' }],
    };
  }

  // ---- QUERY 10: HR, Fixed Assets, Accounts, Saved Report Templates ----
  if (/(پرسنل|کارمند|کارکنان|حقوق|دارایی ثابت|استهلاک|سرفصل|کدینگ حساب|گزارش ذخیره)/.test(q)) {
    const totalAssetsBookIrr = assets.reduce((s, a) => s + (a.cost || 0), 0);
    const lines = [
      `خلاصه ماژول‌های پایه سازمانی:`,
      `• پرسنل و کارکنان ثبت‌شده: ${toPersianDigits(employees.length)} نفر`,
      `• دارایی‌های ثابت: ${toPersianDigits(assets.length)} فقره (بهای تمام‌شده: ${formatCompactRial(totalAssetsBookIrr, currencyUnit)})`,
      `• سرفصل‌های کدینگ حسابداری: ${toPersianDigits(accounts.length)} حساب`,
      `• قالب‌های ذخیره‌شده گزارش‌ساز پویا: ${toPersianDigits(reportTemplatesCount)} قالب`,
    ];
    return {
      matched: true,
      engineLabel: 'دستیار یکپارچه ماژول‌ها',
      reply: lines.join('\n'),
      actions: [
        { type: 'navigate', module: 'assets', label: 'دارایی‌ها و چک‌ها' },
        { type: 'navigate', module: 'accounts', label: 'کدینگ حساب‌ها' },
      ],
    };
  }

  return null;
}
