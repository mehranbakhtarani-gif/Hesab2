import { getTodayShamsi } from '../domain/accountingData';
import type {
  ChequeItem,
  CompanySettings,
  InventoryItem,
  InvoiceRecord,
  PartyRecord,
  UserRole,
} from '../domain/types';
import { computePartyCreditProfile } from './bikaranErpEngine';
import {
  computeSupplierRankings,
  CRM_STAGE_LABELS,
  evaluatePoThreeWayMatch,
  loadCrmLeads,
  loadProcurementState,
  loadSupportTickets,
} from './crmAndProcurementEngine';
import { exportAuditorPackXlsx } from './exportUtils';
import {
  canViewField,
  computeCashflowProjection,
  computeInventoryRunoutForecast,
  computeSalesForecast,
  loadCustomSchemaState,
} from './portalSchemaBiEngine';

export type AiExportReportKind =
  | 'full_erp'
  | 'parties'
  | 'invoices'
  | 'inventory'
  | 'crm'
  | 'support'
  | 'procurement'
  | 'predictive_bi';

export const AI_EXPORT_REPORT_LABELS: Record<AiExportReportKind, string> = {
  full_erp: 'گزارش جامع کل سامانه (ERP)',
  parties: 'اشخاص و اعتبارسنجی',
  invoices: 'فاکتورها و مطالبات',
  inventory: 'موجودی انبار و FIFO',
  crm: 'سرنخ‌ها و فرصت‌های فروش (CRM)',
  support: 'تیکت‌های خدمات پس از فروش',
  procurement: 'خرید، سفارش‌ها و تامین‌کنندگان',
  predictive_bi: 'هوش تجاری و پیش‌بینی (BI)',
};

export interface AiExcelExportInput {
  company: CompanySettings;
  parties: PartyRecord[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  currentRole?: UserRole;
}

type SheetSpec = {
  name: string;
  headers: string[];
  rows: (string | number)[][];
};

/**
 * Generates clean, RBAC-aware RTL `.xlsx` sheet arrays for AI chat exports.
 * Separated from browser download so unit tests can verify exact sheets/columns.
 */
export function buildErpExportSheets(
  reportKind: AiExportReportKind,
  input: AiExcelExportInput
): SheetSpec[] {
  const { parties, invoices, inventory, cheques } = input;
  const role: UserRole = input.currentRole ?? 'cfo';
  const schema = loadCustomSchemaState();
  const allowCredit = canViewField(schema, role, 'creditLimit');
  const allowPhone = canViewField(schema, role, 'phone');
  const allowFifoCost = canViewField(schema, role, 'fifoUnitCost');
  const todayShamsi = getTodayShamsi();

  const want = (kind: AiExportReportKind) => reportKind === 'full_erp' || reportKind === kind;
  const sheets: SheetSpec[] = [];

  if (want('parties')) {
    const headers = [
      'کد تفصیلی',
      'نام طرف‌حساب',
      'نوع',
      'شهر',
      ...(allowPhone ? ['تلفن'] : []),
      ...(allowCredit ? ['سقف اعتبار (ریال)', 'امتیاز اعتباری', 'رتبه ریسک'] : []),
      'وضعیت',
    ];
    const rows = parties.map((p) => {
      const cp = allowCredit ? computePartyCreditProfile(p, invoices, cheques) : null;
      return [
        p.code,
        p.name,
        p.partyType,
        p.city || '',
        ...(allowPhone ? [p.phone || ''] : []),
        ...(allowCredit ? [p.creditLimit, cp?.score ?? 0, cp?.tier ?? ''] : []),
        p.status,
      ];
    });
    sheets.push({ name: 'اشخاص و اعتبارسنجی', headers, rows });
  }

  if (want('invoices')) {
    sheets.push({
      name: 'فاکتورها',
      headers: [
        'شماره فاکتور',
        'نوع',
        'طرف‌حساب',
        'تاریخ',
        'سررسید',
        'مبلغ کل (ریال)',
        'پرداخت‌شده (ریال)',
        'مانده باز (ریال)',
        'روز تاخیر',
        'وضعیت',
      ],
      rows: invoices.map((inv) => [
        inv.invoiceNumber,
        inv.invoiceType,
        inv.partyName,
        inv.date,
        inv.dueDate,
        inv.amount,
        inv.paidAmount,
        inv.creditAmount,
        inv.daysOverdue || 0,
        inv.status,
      ]),
    });
  }

  if (want('inventory')) {
    sheets.push({
      name: 'انبار و موجودی',
      headers: [
        'کد کالا',
        'نام کالا',
        'انبار',
        'موجودی فعلی',
        'واحد',
        'نقطه سفارش',
        ...(allowFifoCost ? ['بهای واحد FIFO (ریال)', 'ارزش کل (ریال)'] : []),
      ],
      rows: inventory.map((item) => [
        item.sku,
        item.name,
        item.warehouse,
        item.qtyOnHand,
        item.unit,
        item.reorderPoint,
        ...(allowFifoCost ? [item.fifoUnitCost, item.totalValue] : []),
      ]),
    });
  }

  if (want('crm')) {
    const leads = loadCrmLeads();
    sheets.push({
      name: 'سرنخ‌های CRM',
      headers: [
        'کد',
        'نام سرنخ',
        'شرکت',
        'مرحله',
        'ارزش برآوردی (ریال)',
        'تاریخ پیگیری بعدی',
        ...(allowPhone ? ['تلفن'] : []),
        'شهر',
      ],
      rows: leads.map((l) => [
        l.code,
        l.name,
        l.company || '',
        CRM_STAGE_LABELS[l.stage],
        l.estimatedValueIrr,
        l.nextFollowupDate || '',
        ...(allowPhone ? [l.phone || ''] : []),
        l.city || '',
      ]),
    });
  }

  if (want('support')) {
    const tickets = loadSupportTickets();
    sheets.push({
      name: 'خدمات پس از فروش',
      headers: [
        'شماره تیکت',
        'طرف‌حساب',
        'موضوع',
        'نوع',
        'اولویت',
        'وضعیت',
        'تحت گارانتی',
        'امتیاز رضایت',
        'تاریخ ایجاد',
      ],
      rows: tickets.map((t) => [
        t.ticketNumber,
        t.partyName,
        t.subject,
        t.type,
        t.priority,
        t.status,
        t.warrantyCovered ? 'بله' : 'خیر',
        t.csatScore ?? '',
        t.createdAt,
      ]),
    });
  }

  if (want('procurement')) {
    const proc = loadProcurementState();
    sheets.push({
      name: 'درخواست‌های خرید PR',
      headers: ['شماره PR', 'واحد متقاضی', 'تاریخ', 'تعداد اقلام', 'وضعیت', 'توضیحات'],
      rows: proc.requisitions.map((r) => [
        r.prNumber,
        r.department,
        r.date,
        r.items.length,
        r.status,
        r.notes || '',
      ]),
    });
    sheets.push({
      name: 'سفارش خرید و تطبیق',
      headers: [
        'شماره PO',
        'تامین‌کننده',
        'تاریخ سفارش',
        'مبلغ کل (ریال)',
        'وضعیت سفارش',
        'وضعیت تطبیق سه‌جانبه',
        'اختلاف مبلغ (ریال)',
      ],
      rows: proc.purchaseOrders.map((po) => {
        const match = evaluatePoThreeWayMatch(po, invoices);
        return [
          po.poNumber,
          po.supplierName,
          po.date,
          po.agreedTotalIrr,
          po.status,
          match.status,
          match.amountDiffIrr,
        ];
      }),
    });
    const rankings = computeSupplierRankings(proc.purchaseOrders, proc.quotes, invoices);
    sheets.push({
      name: 'رتبه‌بندی تامین‌کنندگان',
      headers: ['تامین‌کننده', 'امتیاز کل', 'سطح', 'تحویل به‌موقع (٪)', 'تعداد سفارش'],
      rows: rankings.map((r) => [
        r.supplierName,
        r.compositeScore,
        r.tier,
        r.onTimePct,
        r.ordersCount,
      ]),
    });
  }

  if (want('predictive_bi')) {
    const fc = computeSalesForecast(invoices, 3);
    sheets.push({
      name: 'پیش‌بینی فروش BI',
      headers: ['دوره', 'نوع', 'فروش پایه (ریال)', 'سناریوی خوش‌بینانه', 'سناریوی محافظه‌کارانه'],
      rows: fc.points.map((pt) => [
        pt.period,
        pt.isForecast ? 'پیش‌بینی' : 'واقعی',
        pt.baseIrr,
        pt.optimisticIrr,
        pt.conservativeIrr,
      ]),
    });
    const runout = computeInventoryRunoutForecast(inventory, invoices);
    sheets.push({
      name: 'هشدار اتمام موجودی',
      headers: ['کد کالا', 'نام کالا', 'موجودی', 'روز تا اتمام', 'سطح ریسک', 'پیشنهاد سفارش مجدد'],
      rows: runout.map((r) => [
        r.sku,
        r.name,
        r.qtyOnHand,
        r.daysUntilStockout ?? 'نامشخص',
        r.riskLevel,
        r.suggestedReorderQty,
      ]),
    });
    const cf = computeCashflowProjection({ invoices, cheques, parties, todayShamsi });
    sheets.push({
      name: 'جریان نقدی ریسک‌محور',
      headers: ['بازه', 'ورودی تعدیل‌شده (ریال)', 'خروجی (ریال)', 'خالص مورد انتظار (ریال)'],
      rows: cf.map((b) => [b.label, b.riskAdjustedInflowIrr, b.outflowIrr, b.expectedNetIrr]),
    });
  }

  return sheets;
}

export async function exportErpModuleToXlsx(
  reportKind: AiExportReportKind,
  input: AiExcelExportInput
): Promise<{ filename: string; sheetCount: number }> {
  const sheets = buildErpExportSheets(reportKind, input);
  const safeKind = reportKind.replace(/[^a-z0-9_]/gi, '');
  const filename = `billion-hesab-${safeKind}-${getTodayShamsi().replace(/\//g, '-')}.xlsx`;
  await exportAuditorPackXlsx({
    filename,
    companyName: input.company.companyName || 'بیلیون حساب',
    fiscalYear: input.company.fiscalYear || '1404',
    sheets,
  });
  return { filename, sheetCount: sheets.length };
}
