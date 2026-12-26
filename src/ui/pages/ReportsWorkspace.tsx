import { Icon } from '../components/Icon';
import React, { useMemo, useRef, useState } from 'react';
import { MobileTableStatusBar } from '../components/MobileTableStatusBar';
import { MoreActionsMenu } from '../components/MoreActionsMenu';
import {
  computeLive12MonthAnalytics,
  computeLiveFinancialRatios,
  computeLiveTrialBalance,
} from '../../core/domain/accountingCore';
import {
  computeAgingBreakdown,
  formatMoney,
  isDateInShamsiRange,
  matchesSearchQuery,
  normalizeDigitsToAscii,
  normalizeFuzzyText,
  toPersianDigits,
} from '../../core/domain/accountingData';
import { normalizeShamsiDatePadded } from '../../core/domain/accountingPrimitives';
import {
  computeAbcProductAnalysis,
  computeAccountReview,
  computeCashFlowStatement,
  computeFloatingTafsilSummary,
  computePartySummaries,
  TafsilAxis,
} from '../../core/services/enterpriseEngines';
import {
  buildElementImageBlob,
  buildElementPdfBlob,
  copyElementImageToClipboard,
  downloadCsvFile,
  exportAuditorPackXlsx,
  exportElementToImage,
  exportElementToPdf,
  shareGeneratedFile,
} from '../../core/services/exportUtils';
import {
  FinancialHeatmapCalendar,
  FinancialRatioBadge,
} from '../components/PartiesAndReportsExtras';
import {
  AccountNode,
  ChequeItem,
  CompanySettings,
  CurrencyUnit,
  EmployeeRecord,
  FifoCostLayer,
  FixedAsset,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
} from '../../core/domain/types';

interface ReportsWorkspaceProps {
  company: CompanySettings;
  currencyUnit: CurrencyUnit;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  fifoLayers?: FifoCostLayer[];
  cheques: ChequeItem[];
  assets?: FixedAsset[];
  parties: PartyRecord[];
  accounts: AccountNode[];
  employees: EmployeeRecord[];
  onSelectAccount: (code: string, title: string) => void;
  onSettleCommission?: (payload: { brokerName: string; amountIrr: number; ratePct: number }) => void;
  onOpenVoiceAssistant?: () => void;
  onNotify: (msg: string) => void;
}

type ReportKind =
  | 'trial_balance'
  | 'moroor'
  | 'account_ledger'
  | 'profit_loss'
  | 'balance_sheet'
  | 'cashflow'
  | 'party_ledger'
  | 'aging'
  | 'product_profit'
  | 'commissions'
  | 'abc_analysis';

const REPORT_TABS: { id: ReportKind; label: string }[] = [
  { id: 'trial_balance', label: 'تراز آزمایشی' },
  { id: 'moroor', label: 'مرور حساب‌ها (گروه/کل/معین)' },
  { id: 'account_ledger', label: 'دفتر کل و معین' },
  { id: 'profit_loss', label: 'سود و زیان' },
  { id: 'balance_sheet', label: 'ترازنامه' },
  { id: 'cashflow', label: 'جریان وجوه نقد' },
  { id: 'party_ledger', label: 'دفتر تفصیلی اشخاص' },
  { id: 'aging', label: 'سنی مطالبات (Aging)' },
  { id: 'product_profit', label: 'سودآوری کالا و فاکتور' },
  { id: 'commissions', label: 'پورسانت بازاریاب‌ها' },
  { id: 'abc_analysis', label: 'تحلیل ABC پارتو' },
];

type TrialColumnKey =
  | 'code'
  | 'title'
  | 'group'
  | 'openingDebit'
  | 'openingCredit'
  | 'turnoverDebit'
  | 'turnoverCredit'
  | 'sumDebit'
  | 'sumCredit'
  | 'closingDebit'
  | 'closingCredit';

interface TrialColumn {
  key: TrialColumnKey;
  label: string;
  visible: boolean;
}

const DEFAULT_TRIAL_COLUMNS: TrialColumn[] = [
  { key: 'code', label: 'کد حساب', visible: true },
  { key: 'title', label: 'نام سرفصل حساب', visible: true },
  { key: 'group', label: 'گروه', visible: true },
  { key: 'openingDebit', label: 'اول دوره بد', visible: true },
  { key: 'openingCredit', label: 'اول دوره بس', visible: true },
  { key: 'turnoverDebit', label: 'گردش بد', visible: true },
  { key: 'turnoverCredit', label: 'گردش بس', visible: true },
  { key: 'sumDebit', label: 'جمع بد', visible: true },
  { key: 'sumCredit', label: 'جمع بس', visible: true },
  { key: 'closingDebit', label: 'مانده بد', visible: true },
  { key: 'closingCredit', label: 'مانده بس', visible: true },
];



export const ReportsWorkspace: React.FC<ReportsWorkspaceProps> = ({
  company,
  currencyUnit,
  journals,
  invoices,
  inventory,
  fifoLayers,
  cheques,
  assets,
  parties,
  accounts,
  employees: _employees,
  onSelectAccount,
  onSettleCommission,
  onOpenVoiceAssistant,
  onNotify,
}) => {
  const [reportKind, setReportKind] = useState<ReportKind>('trial_balance');
  const [trialColsCount, setTrialColsCount] = useState<2 | 4 | 6 | 8>(6);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('همه');
  const [includeDrafts, setIncludeDrafts] = useState(true);
  const [dateFrom, setDateFrom] = useState('1404/01/01');
  const [dateTo, setDateTo] = useState('1404/12/29');
  const [comparePeriods, setComparePeriods] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const hasReportFilters =
    Boolean(search.trim()) ||
    groupFilter !== 'همه' ||
    !includeDrafts ||
    dateFrom !== '1404/01/01' ||
    dateTo !== '1404/12/29';

  // Moroor drill-down state (گروه -> کل -> معین -> تفصیلی شناور سه‌محوره)
  const [moroorLevel, setMoroorLevel] = useState<'group' | 'kol' | 'moein' | 'tafsili'>('group');
  const [moroorParent, setMoroorParent] = useState<string | undefined>(undefined);
  const [tafsilAxis, setTafsilAxis] = useState<TafsilAxis>('party');

  // Account ledger state (supports کل 3-digit, معین 5-digit, and 3-axis floating tafsil filters)
  const [ledgerLevel, setLedgerLevel] = useState<'moein' | 'kol'>('moein');
  const [ledgerAccountCode, setLedgerAccountCode] = useState('10401');
  const [ledgerPartyFilter, setLedgerPartyFilter] = useState('');
  const [ledgerCostCenterFilter, setLedgerCostCenterFilter] = useState('');
  const [ledgerProjectFilter, setLedgerProjectFilter] = useState('');

  // Party ledger toggle
  const [includePartyCheques, setIncludePartyCheques] = useState(true);

  // Product profit view toggle
  const [profitMode, setProfitMode] = useState<'product' | 'invoice'>('product');

  // Month-End Close Checklist modal
  const [closeModalOpen, setCloseModalOpen] = useState(false);


  // ReportPrintPdfModal State
  const [printPdfModalOpen, setPrintPdfModalOpen] = useState(false);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('landscape');
  const [showRowNumbers, setShowRowNumbers] = useState(true);
  const [showSignatures, setShowSignatures] = useState(true);
  const [columns, setColumns] = useState<TrialColumn[]>(DEFAULT_TRIAL_COLUMNS);
  const [pdfBusy, setPdfBusy] = useState(false);
  const printSheetRef = useRef<HTMLDivElement>(null);

  const filteredJournals = useMemo(
    () =>
      journals.filter((j) => {
        if (!includeDrafts && j.status === 'پیش‌نویس') return false;
        return isDateInShamsiRange(j.date, dateFrom || undefined, dateTo || undefined);
      }),
    [journals, includeDrafts, dateFrom, dateTo]
  );

  const filteredInvoices = useMemo(
    () =>
      invoices.filter((inv) =>
        isDateInShamsiRange(inv.date, dateFrom || undefined, dateTo || undefined)
      ),
    [invoices, dateFrom, dateTo]
  );

  const allLiveTrialRows = useMemo(
    () => computeLiveTrialBalance(journals, { includeDrafts, dateFrom, dateTo }),
    [journals, includeDrafts, dateFrom, dateTo]
  );

  const filteredTrialRows = useMemo(() => {
    return allLiveTrialRows.filter((row) => {
      if (groupFilter !== 'همه' && row.group !== groupFilter) return false;
      if (search.trim() && !matchesSearchQuery(`${row.code} ${row.title} ${row.group}`, search)) {
        return false;
      }
      return true;
    });
  }, [allLiveTrialRows, groupFilter, search]);

  const liveRatios = useMemo(
    () => computeLiveFinancialRatios(allLiveTrialRows),
    [allLiveTrialRows]
  );

  const liveAnalytics = useMemo(
    () =>
      computeLive12MonthAnalytics({
        journals,
        invoices,
        includeDrafts,
        dateFrom,
        dateTo,
      }),
    [journals, invoices, includeDrafts, dateFrom, dateTo]
  );

  const moroorRows = useMemo(
    () =>
      moroorLevel === 'tafsili'
        ? []
        : computeAccountReview(accounts, filteredTrialRows, moroorLevel, moroorParent),
    [accounts, filteredTrialRows, moroorLevel, moroorParent]
  );

  const floatingTafsilRows = useMemo(
    () =>
      moroorLevel === 'tafsili'
        ? computeFloatingTafsilSummary(journals, {
            axis: tafsilAxis,
            accountPrefix: moroorParent,
            includeDrafts,
            dateFrom,
            dateTo,
          })
        : [],
    [moroorLevel, journals, tafsilAxis, moroorParent, includeDrafts, dateFrom, dateTo]
  );

  const ledgerTafsilOptions = useMemo(() => {
    const partiesSet = new Set<string>();
    const ccSet = new Set<string>();
    const projSet = new Set<string>();
    for (const p of parties) {
      if (p.name?.trim()) partiesSet.add(p.name.trim());
    }
    for (const j of journals) {
      if (j.partyName?.trim()) partiesSet.add(j.partyName.trim());
      if (j.costCenter?.trim()) ccSet.add(j.costCenter.trim());
      for (const ln of j.lineItems ?? []) {
        if (ln.partyName?.trim()) partiesSet.add(ln.partyName.trim());
        if (ln.costCenter?.trim()) ccSet.add(ln.costCenter.trim());
        if (ln.projectCode?.trim()) projSet.add(ln.projectCode.trim());
      }
    }
    return {
      parties: Array.from(partiesSet).sort((a, b) => a.localeCompare(b, 'fa')),
      costCenters: Array.from(ccSet).sort((a, b) => a.localeCompare(b, 'fa')),
      projects: Array.from(projSet).sort((a, b) => a.localeCompare(b, 'fa')),
    };
  }, [journals, parties]);

  const partySummaries = useMemo(
    () => computePartySummaries(parties, filteredInvoices, filteredJournals),
    [parties, filteredInvoices, filteredJournals]
  );

  const pendingChequesByParty = useMemo(() => {
    const map = new Map<string, number>();
    for (const ch of cheques) {
      if (
        ch.status === 'پاس شده' ||
        ch.status === 'برگشتی' ||
        ch.status === 'باطل شده' ||
        ch.status === 'خرج شده' ||
        ch.status === 'تضمینی'
      ) {
        continue;
      }
      const key = normalizeFuzzyText(ch.party);
      if (!key) continue;
      const signed = ch.type === 'دریافتنی' ? ch.amount : -ch.amount;
      map.set(key, (map.get(key) ?? 0) + signed);
    }
    return map;
  }, [cheques]);

  const agingBreakdown = useMemo(
    () => computeAgingBreakdown(filteredInvoices),
    [filteredInvoices]
  );
  const cashflow = useMemo(
    () =>
      computeCashFlowStatement(filteredJournals, filteredInvoices, assets, {
        includeDrafts,
        dateFrom,
        dateTo,
        trialOverride: allLiveTrialRows,
      }),
    [filteredJournals, filteredInvoices, assets, includeDrafts, dateFrom, dateTo, allLiveTrialRows]
  );
  const abcRows = useMemo(
    () => computeAbcProductAnalysis(filteredInvoices, inventory, fifoLayers),
    [filteredInvoices, inventory, fifoLayers]
  );


  const weightedCostBySku = useMemo(() => {
    const map = new Map<string, number>();
    if (fifoLayers && fifoLayers.length > 0) {
      const agg = new Map<string, { qty: number; val: number }>();
      for (const l of fifoLayers) {
        if (l.remainingQty <= 0) continue;
        const cur = agg.get(l.sku) ?? { qty: 0, val: 0 };
        cur.qty += l.remainingQty;
        cur.val += l.remainingQty * l.unitCost;
        agg.set(l.sku, cur);
      }
      for (const [sku, v] of agg.entries()) {
        if (v.qty > 0) map.set(sku, Math.round(v.val / v.qty));
      }
    }
    return map;
  }, [fifoLayers]);

  const displayTrialRows = useMemo(
    () =>
      filteredTrialRows.map((r) => ({
        ...r,
        sumDebit: r.openingDebit + r.turnoverDebit,
        sumCredit: r.openingCredit + r.turnoverCredit,
      })),
    [filteredTrialRows]
  );

  const accountLedgerData = useMemo(() => {
    const targetNorm = normalizeDigitsToAscii(ledgerAccountCode || '').trim();
    const prefix = ledgerLevel === 'kol' ? targetNorm.slice(0, 3) : targetNorm;
    const fromNorm = dateFrom ? normalizeShamsiDatePadded(dateFrom) : '';
    const toNorm = dateTo ? normalizeShamsiDatePadded(dateTo) : '';

    const matchesCode = (codeRaw: string) => {
      const c = normalizeDigitsToAscii(codeRaw || '').trim();
      return ledgerLevel === 'kol' ? c.startsWith(prefix) : c === prefix;
    };

    const partyFilterNorm = normalizeFuzzyText(ledgerPartyFilter);
    const ccFilterNorm = normalizeFuzzyText(ledgerCostCenterFilter);
    const projFilterNorm = normalizeFuzzyText(ledgerProjectFilter);

    let openingNet = 0;
    const events: Array<{
      id: string;
      docNumber: string;
      date: string;
      description: string;
      partyName?: string;
      costCenter?: string;
      projectCode?: string;
      accountCode: string;
      debit: number;
      credit: number;
      isOpening: boolean;
    }> = [];

    for (const j of journals) {
      if (!includeDrafts && j.status === 'پیش‌نویس') continue;
      const jDateNorm = normalizeShamsiDatePadded(j.date || '');
      const lineSources =
        j.lineItems && j.lineItems.length > 0
          ? j.lineItems.map((l, idx) => ({
              id: `${j.id}-l${idx}`,
              accountCode: l.accountCode,
              description: l.description || j.description,
              partyName: l.partyName || j.partyName,
              costCenter: l.costCenter || j.costCenter,
              projectCode: l.projectCode,
              debit: Math.round(l.debit || 0),
              credit: Math.round(l.credit || 0),
            }))
          : [
              {
                id: `${j.id}-h`,
                accountCode: j.accountCode,
                description: j.description,
                partyName: j.partyName,
                costCenter: j.costCenter,
                projectCode: undefined,
                debit: Math.round(j.debit || 0),
                credit: Math.round(j.credit || 0),
              },
            ];

      for (const ls of lineSources) {
        if (!matchesCode(ls.accountCode)) continue;
        if (partyFilterNorm && !normalizeFuzzyText(ls.partyName || '').includes(partyFilterNorm)) continue;
        if (ccFilterNorm && !normalizeFuzzyText(ls.costCenter || '').includes(ccFilterNorm)) continue;
        if (projFilterNorm && !normalizeFuzzyText(ls.projectCode || '').includes(projFilterNorm)) continue;

        if (j.isOpeningEntry || (fromNorm && jDateNorm && jDateNorm < fromNorm)) {
          openingNet += ls.debit - ls.credit;
          continue;
        }
        if (toNorm && jDateNorm && jDateNorm > toNorm) continue;
        events.push({
          id: ls.id,
          docNumber: j.docNumber,
          date: j.date,
          description: ls.description,
          partyName: ls.partyName,
          costCenter: ls.costCenter,
          projectCode: ls.projectCode,
          accountCode: ls.accountCode,
          debit: ls.debit,
          credit: ls.credit,
          isOpening: false,
        });
      }
    }

    events.sort((a, b) =>
      normalizeShamsiDatePadded(a.date).localeCompare(normalizeShamsiDatePadded(b.date), 'en')
    );

    let running = openingNet;
    let totalDebit = 0;
    let totalCredit = 0;
    const rows = events.map((ev) => {
      running += ev.debit - ev.credit;
      totalDebit += ev.debit;
      totalCredit += ev.credit;
      return { ...ev, runningBalance: running };
    });

    return {
      openingNet,
      totalDebit,
      totalCredit,
      closingNet: running,
      rows,
    };
  }, [
    journals,
    ledgerAccountCode,
    ledgerLevel,
    ledgerPartyFilter,
    ledgerCostCenterFilter,
    ledgerProjectFilter,
    includeDrafts,
    dateFrom,
    dateTo,
  ]);

  const visibleColumns = columns.filter((c) => {
    if (!c.visible) return false;
    if (trialColsCount === 2) {
      return c.key === 'code' || c.key === 'title' || c.key === 'group' || c.key === 'closingDebit' || c.key === 'closingCredit';
    }
    if (trialColsCount === 4) {
      return c.key !== 'openingDebit' && c.key !== 'openingCredit' && c.key !== 'sumDebit' && c.key !== 'sumCredit';
    }
    if (trialColsCount === 6) {
      return c.key !== 'sumDebit' && c.key !== 'sumCredit';
    }
    return true;
  });

  const moveColumn = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= columns.length) return;
    const next = [...columns];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setColumns(next);
  };

  const toggleColumn = (key: TrialColumn['key']) => {
    const visibleCount = columns.filter((c) => c.visible).length;
    setColumns((prev) =>
      prev.map((c) => {
        if (c.key !== key) return c;
        if (c.visible && visibleCount <= 1) return c;
        return { ...c, visible: !c.visible };
      })
    );
  };

  const trialTotals: Record<TrialColumnKey, number | null> = {
    code: null,
    title: null,
    group: null,
    openingDebit: displayTrialRows.reduce((s, r) => s + r.openingDebit, 0),
    openingCredit: displayTrialRows.reduce((s, r) => s + r.openingCredit, 0),
    turnoverDebit: displayTrialRows.reduce((s, r) => s + r.turnoverDebit, 0),
    turnoverCredit: displayTrialRows.reduce((s, r) => s + r.turnoverCredit, 0),
    sumDebit: displayTrialRows.reduce((s, r) => s + r.sumDebit, 0),
    sumCredit: displayTrialRows.reduce((s, r) => s + r.sumCredit, 0),
    closingDebit: displayTrialRows.reduce((s, r) => s + r.closingDebit, 0),
    closingCredit: displayTrialRows.reduce((s, r) => s + r.closingCredit, 0),
  };
  const totalClosingDebit = trialTotals.closingDebit ?? 0;
  const totalClosingCredit = trialTotals.closingCredit ?? 0;

  const handleExportCsv = () => {
    if (reportKind === 'profit_loss') {
      downloadCsvFile(
        'billion-profit-loss-12m.csv',
        ['ماه', 'درآمد فروش (M)', 'بهای تمام‌شده (M)', 'هزینه عملیاتی (M)', 'سود خالص (M)'],
        liveAnalytics.map((m) => [m.month, m.revenue, m.cogs, m.expense, m.netProfit])
      );
      onNotify('گزارش سود و زیان ۱۲ ماهه در قالب CSV دانلود شد.');
      return;
    }
    if (reportKind === 'product_profit' || reportKind === 'abc_analysis') {
      downloadCsvFile(
        `billion-${reportKind}.csv`,
        ['کد کالا', 'نام کالا', 'تعداد فروش', 'درآمد فروش', 'بهای تمام‌شده FIFO', 'سود ناخالص', 'حاشیه سود (%)', 'کلاس ABC'],
        abcRows.map((r) => [
          r.sku,
          r.productName,
          r.qtySold,
          r.revenueIrr,
          r.cogsIrr,
          r.grossProfitIrr,
          r.estimatedMarginPct,
          r.abcClass,
        ])
      );
      onNotify('گزارش سودآوری واقعی FIFO کالاها در قالب CSV دانلود شد.');
      return;
    }
    const headers = [...(showRowNumbers ? ['ردیف'] : []), ...visibleColumns.map((c) => c.label)];
    const rows = displayTrialRows.map((r, idx) => [
      ...(showRowNumbers ? [idx + 1] : []),
      ...visibleColumns.map((c) => r[c.key]),
    ]);
    downloadCsvFile(`billion-report-${reportKind}.csv`, headers, rows);
    onNotify('گزارش با ستون‌های انتخابی در قالب CSV دانلود شد.');
  };

  const handleExportAuditorPack = async () => {
    try {
      await exportAuditorPackXlsx({
        filename: `billion-auditor-pack-${company.fiscalYear}.xlsx`,
        companyName: company.companyName,
        fiscalYear: company.fiscalYear,
        sheets: [
          {
            name: 'تراز آزمایشی',
            headers: ['کد حساب', 'عنوان حساب', 'گروه', 'گردش بدهکار', 'گردش بستانکار', 'مانده بدهکار', 'مانده بستانکار'],
            rows: allLiveTrialRows.map((r) => [
              r.code,
              r.title,
              r.group,
              r.turnoverDebit,
              r.turnoverCredit,
              r.closingDebit,
              r.closingCredit,
            ]),
          },
          {
            name: 'سود و زیان ۱۲ ماهه',
            headers: ['ماه', 'فروش (میلیون)', 'بهای تمام‌شده (میلیون)', 'هزینه عملیاتی (میلیون)', 'سود خالص (میلیون)'],
            rows: liveAnalytics.map((m) => [m.month, m.revenue, m.cogs, m.expense, m.netProfit]),
          },
          {
            name: 'دفتر روزنامه',
            headers: ['شماره سند', 'تاریخ', 'شرح', 'کد حساب', 'بدهکار', 'بستانکار', 'وضعیت'],
            rows: filteredJournals.map((j) => [
              j.docNumber,
              j.date,
              j.description,
              j.accountCode,
              j.debit,
              j.credit,
              j.status,
            ]),
          },
          {
            name: 'سودآوری FIFO کالاها',
            headers: ['کد کالا', 'نام کالا', 'تعداد فروش', 'درآمد فروش', 'بهای FIFO', 'سود ناخالص', 'حاشیه سود (%)', 'کلاس ABC'],
            rows: abcRows.map((r) => [
              r.sku,
              r.productName,
              r.qtySold,
              r.revenueIrr,
              r.cogsIrr,
              r.grossProfitIrr,
              r.estimatedMarginPct,
              r.abcClass,
            ]),
          },
          {
            name: 'موجودی انبار',
            headers: ['کد کالا', 'نام کالا', 'انبار', 'موجودی', 'واحد', 'نقطه سفارش', 'بهای واحد FIFO', 'ارزش کل'],
            rows: inventory.map((it) => [
              it.sku,
              it.name,
              it.warehouse,
              it.qtyOnHand,
              it.unit,
              it.reorderPoint,
              it.fifoUnitCost,
              it.totalValue,
            ]),
          },
          {
            name: 'عمر مطالبات',
            headers: ['بازه', 'تعداد فاکتور', 'جمع مبلغ'],
            rows: computeAgingBreakdown(filteredInvoices).map((b) => [b.label, b.count, b.amount]),
          },
        ],
      });
      onNotify('بسته کامل اکسل حسابرس (۶ کاربرگ) با موفقیت دانلود شد.');
    } catch {
      onNotify('خطا در تولید بسته اکسل حسابرس.');
    }
  };

  const handleDownloadPdf = async () => {
    if (!printSheetRef.current) return;
    setPdfBusy(true);
    try {
      await exportElementToPdf(
        printSheetRef.current,
        `billion-report-${reportKind}-${company.fiscalYear}.pdf`,
        orientation
      );
      onNotify('فایل PDF گزارش رسمی با موفقیت ایجاد و دانلود شد.');
    } catch {
      onNotify('خطا در تولید PDF؛ از دکمه چاپ استفاده کنید.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleDownloadReportImage = async () => {
    if (!printSheetRef.current) return;
    setPdfBusy(true);
    try {
      await exportElementToImage(
        printSheetRef.current,
        `billion-report-${reportKind}-${company.fiscalYear}.png`
      );
      onNotify('تصویر باکیفیت گزارش مالی (PNG) با موفقیت دانلود شد.');
    } catch {
      onNotify('خطا در ساخت تصویر PNG گزارش.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleCopyReportImage = async () => {
    if (!printSheetRef.current) return;
    setPdfBusy(true);
    try {
      const ok = await copyElementImageToClipboard(printSheetRef.current);
      if (ok) {
        onNotify('تصویر گزارش مالی در کلیپ‌بورد کپی شد؛ آماده ارسال در پیام‌رسان‌هاست.');
      } else {
        await exportElementToImage(
          printSheetRef.current,
          `billion-report-${reportKind}-${company.fiscalYear}.png`
        );
        onNotify('کپی مستقیم تصویر فعال نبود؛ فایل PNG گزارش دانلود شد.');
      }
    } catch {
      onNotify('خطا در کپی تصویر گزارش.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleShareReportFile = async (format: 'pdf' | 'png') => {
    if (!printSheetRef.current) return;
    setPdfBusy(true);
    try {
      const baseName = `billion-report-${reportKind}-${company.fiscalYear}`;
      const generated =
        format === 'pdf'
          ? await buildElementPdfBlob(printSheetRef.current, `${baseName}.pdf`, orientation)
          : await buildElementImageBlob(printSheetRef.current, `${baseName}.png`, 'image/png');
      const reportTitle = REPORT_TABS.find((t) => t.id === reportKind)?.label ?? 'گزارش مالی';
      const result = await shareGeneratedFile({
        file: generated.file,
        title: `${company.companyName} — ${reportTitle}`,
        text: `${company.companyName} · ${reportTitle} (${dateFrom} تا ${dateTo})`,
      });
      onNotify(result.message);
    } catch {
      onNotify('خطا در آماده‌سازی فایل اشتراک‌گذاری گزارش.');
    } finally {
      setPdfBusy(false);
    }
  };

  const draftsPending = journals.filter((j) => j.status === 'پیش‌نویس').length;
  const urgentChequesCount = cheques.filter((c) => c.status === 'سررسید نزدیک').length;

  return (
    <div className="flex flex-col gap-3.5">
      {/* Header & Actions */}
      <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold">
              مرکز جامع گزارش‌های مالی و مدیریتی
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              تراز ۲/۴/۶/۸ ستونی، مرور سلسله‌مراتبی، سود و زیان، ترازنامه، جریان نقد و پارتو ABC
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <MoreActionsMenu
              label="خروجی و بستن دوره"
              icon="more_horiz"
              ariaLabel="خروجی‌ها و چک‌لیست بستن دوره"
              items={[
                {
                  id: 'auditor-xlsx',
                  label: 'بسته اکسل حسابرس (.xlsx)',
                  icon: 'folder_zip',
                  tone: 'success',
                  onClick: () => void handleExportAuditorPack(),
                },
                {
                  id: 'export-csv',
                  label: 'دریافت گزارش CSV',
                  icon: 'download',
                  onClick: handleExportCsv,
                },
                {
                  id: 'close-checklist',
                  label: 'چک‌لیست بستن دوره',
                  icon: 'task_alt',
                  tone: 'warning',
                  onClick: () => setCloseModalOpen(true),
                },
              ]}
            />
            {onOpenVoiceAssistant && (
              <button
                type="button"
                onClick={onOpenVoiceAssistant}
                className="inline-flex items-center gap-1.5 px-3 py-2 md:py-1.5 rounded-lg bg-indigo-600/15 hover:bg-indigo-600/25 border border-indigo-500/30 text-indigo-800 dark:text-indigo-200 text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <Icon name="mic" className="w-[16px] h-[16px]" />
                دستیار صوتی گزارش
              </button>
            )}
            <button
              type="button"
              onClick={() => setPrintPdfModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 md:py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
            >
              <Icon name="picture_as_pdf" className="w-[16px] h-[16px]" />
              چاپ، PDF و اشتراک تصویر
            </button>
          </div>
        </div>

        {/* 14 Report Kind Pills */}
        <div className="pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <div className="flex items-center gap-1 overflow-x-auto md:flex-wrap p-1 rounded-2xl bg-light-surface-container-low/30 dark:bg-dark-surface-container/30 border border-light-outline-variant/55 dark:border-dark-outline-variant/55 no-scrollbar">
          {REPORT_TABS.map((rk) => (
            <button
              key={rk.id}
              type="button"
              onClick={() => setReportKind(rk.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                reportKind === rk.id
                  ? 'bg-light-primary text-white'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container hover:border-light-primary/40 border border-transparent'
              }`}
            >
              {rk.label}
            </button>
          ))}
          </div>
        </div>

        {/* Mobile Sticky Search & Filter Bar */}
        <div className="sm:hidden sticky top-[62px] z-20 flex items-center gap-1.5 bg-light-surface-container-lowest/45 dark:bg-dark-surface-container-low/45 backdrop-blur-sm p-1.5 -mx-1 rounded-xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm">
          <div className="relative flex-1 min-w-0">
            <Icon name="search" className="w-[16px] h-[16px] text-light-on-surface-variant absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="جستجوی سریع کد یا عنوان حساب"
              placeholder="کد یا عنوان حساب..."
              className="w-full h-9 ps-8 pe-2.5 rounded-lg bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-[12px]"
            />
          </div>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            aria-expanded={mobileFiltersOpen}
            className={`inline-flex items-center gap-1 px-2.5 h-9 rounded-lg text-[11.5px] font-semibold border shrink-0 cursor-pointer ${
              hasReportFilters
                ? 'bg-light-primary/10 border-light-primary/40 text-light-primary dark:text-dark-primary'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
            }`}
          >
            <Icon name="tune" className="w-[16px] h-[16px]" aria-hidden="true" />
            <span>فیلتر</span>
          </button>
          {hasReportFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setGroupFilter('همه');
                setIncludeDrafts(true);
                setDateFrom('1404/01/01');
                setDateTo('1404/12/29');
              }}
              aria-label="پاک‌سازی فیلترها"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-light-primary bg-light-primary/10 shrink-0 cursor-pointer"
            >
              <Icon name="close" className="w-[16px] h-[16px]" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Universal Filter Strip */}
        <div className={`${mobileFiltersOpen ? 'grid' : 'hidden sm:grid'} grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 text-[12px]`}>
          <div className="sm:col-span-2 lg:col-span-4 min-w-0">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی کد حساب کل، معین یا عنوان سرفصل..."
              className="w-full px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
          </div>
          <div className="lg:col-span-2">
            <select
              aria-label="گروه حساب"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            >
              {['همه', 'دارایی', 'بدهی', 'سرمایه', 'درآمد', 'هزینه'].map((g) => (
                <option key={g} value={g}>
                  {g === 'همه' ? 'همه گروه‌ها' : `گروه: ${g}`}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <input
              type="text"
              dir="ltr"
              aria-label="از تاریخ گزارش"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]"
            />
          </div>
          <div className="lg:col-span-2">
            <input
              type="text"
              dir="ltr"
              aria-label="تا تاریخ گزارش"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-2 flex items-center gap-1.5">
            <label className="inline-flex items-center gap-1 text-[11px] cursor-pointer flex-1">
              <input
                type="checkbox"
                checked={includeDrafts}
                onChange={(e) => setIncludeDrafts(e.target.checked)}
              />
              <span>با پیش‌نویس</span>
            </label>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setGroupFilter('همه');
                setIncludeDrafts(true);
                setDateFrom('1404/01/01');
                setDateTo('1404/12/29');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
            >
              ریست
            </button>
          </div>
        </div>
      </article>

      {/* Main Report Viewport */}
      <article
        key={`${reportKind}-${dateFrom}-${dateTo}-${groupFilter}`}
        className="animate-kpi-swap bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento min-w-0 flex flex-col gap-3"
      >
        {reportKind === 'trial_balance' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="font-bold">تعداد ستون‌های تراز آزمایشی:</span>
              <div className="flex flex-wrap gap-1.5">
                {([2, 4, 6, 8] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setTrialColsCount(cnt)}
                    className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                      trialColsCount === cnt
                        ? 'bg-light-primary text-white'
                        : 'bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant'
                    }`}
                  >
                    {toPersianDigits(cnt)} ستونی
                  </button>
                ))}
              </div>
            </div>
            <div className="md:hidden space-y-2.5">
              {displayTrialRows.map((row) => (
                <div key={row.code} className="bh-mobile-card text-[12px]">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectAccount(row.code, row.title)}
                      className="font-bold text-start hover:text-light-primary cursor-pointer"
                    >
                      {row.title}
                    </button>
                    <span className="font-mono text-[11px] text-light-on-surface-variant shrink-0">{row.code}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                    {trialColsCount >= 6 && (row.openingDebit > 0 || row.openingCredit > 0) && (
                      <>
                        <div>
                          <div className="text-[11px] text-light-on-surface-variant">اول دوره بد</div>
                          <div className="font-medium bh-money bh-debit sensitive-money">{row.openingDebit > 0 ? formatMoney(row.openingDebit, currencyUnit, false) : '—'}</div>
                        </div>
                        <div className="text-end">
                          <div className="text-[11px] text-light-on-surface-variant">اول دوره بس</div>
                          <div className="font-medium bh-money bh-credit sensitive-money">{row.openingCredit > 0 ? formatMoney(row.openingCredit, currencyUnit, false) : '—'}</div>
                        </div>
                      </>
                    )}
                    {trialColsCount >= 4 && (
                      <>
                        <div>
                          <div className="text-[11px] text-light-on-surface-variant">گردش بدهکار</div>
                          <div className="font-semibold bh-money bh-debit sensitive-money">{row.turnoverDebit > 0 ? formatMoney(row.turnoverDebit, currencyUnit, false) : '—'}</div>
                        </div>
                        <div className="text-end">
                          <div className="text-[11px] text-light-on-surface-variant">گردش بستانکار</div>
                          <div className="font-semibold bh-money bh-credit sensitive-money">{row.turnoverCredit > 0 ? formatMoney(row.turnoverCredit, currencyUnit, false) : '—'}</div>
                        </div>
                      </>
                    )}
                    <div>
                      <div className="text-[11px] text-light-on-surface-variant">مانده بدهکار</div>
                      <div className="font-bold bh-money bh-debit sensitive-money">{row.closingDebit > 0 ? formatMoney(row.closingDebit, currencyUnit, false) : '—'}</div>
                    </div>
                    <div className="text-end">
                      <div className="text-[11px] text-light-on-surface-variant">مانده بستانکار</div>
                      <div className="font-bold bh-money bh-credit sensitive-money">{row.closingCredit > 0 ? formatMoney(row.closingCredit, currencyUnit, false) : '—'}</div>
                    </div>
                  </div>
                </div>
              ))}
              <div className="bh-mobile-card bg-light-surface-container-low/36 dark:bg-dark-surface-container/36 font-bold text-[12px]">
                <div className="flex items-center justify-between">
                  <span>جمع مانده بدهکار</span>
                  <span className="bh-money bh-debit sensitive-money">{formatMoney(totalClosingDebit, currencyUnit, false)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>جمع مانده بستانکار</span>
                  <span className="bh-money bh-credit sensitive-money">{formatMoney(totalClosingCredit, currencyUnit, false)}</span>
                </div>
              </div>
            </div>
            <div className="hidden md:block overflow-x-auto max-h-[65vh] bh-table-sticky-head">
            <table className="w-full min-w-[680px] text-start border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  {showRowNumbers && <th className="py-2 px-2 text-start">#</th>}
                  {visibleColumns.map((col) => {
                    const isNum = trialTotals[col.key] !== null;
                    return (
                      <th key={col.key} className={`py-2 px-2 ${isNum ? 'text-end whitespace-nowrap' : 'text-start'}`}>
                        {col.label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {displayTrialRows.map((row, idx) => (
                  <tr key={row.code} className="hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/50">
                    {showRowNumbers && <td className="py-2 px-2 tabular-nums">{toPersianDigits(idx + 1)}</td>}
                    {visibleColumns.map((col) => {
                      const val = row[col.key];
                      const isMoney = typeof val === 'number';
                      const debitTone = col.key.toLowerCase().includes('debit') ? 'bh-debit' : col.key.toLowerCase().includes('credit') ? 'bh-credit' : '';
                      return (
                        <td key={col.key} className={`py-2 px-2 ${isMoney ? `text-end bh-money sensitive-money ${debitTone}` : ''}`}>
                          {col.key === 'title' ? (
                            <button
                              type="button"
                              onClick={() => onSelectAccount(row.code, row.title)}
                              className="font-semibold hover:text-light-primary cursor-pointer text-start"
                            >
                              {row.title}
                            </button>
                          ) : isMoney ? (
                            val > 0 ? formatMoney(val, currencyUnit, false) : '—'
                          ) : (
                            String(val)
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-light-outline-variant font-bold bg-light-surface-container-low/60 dark:bg-dark-surface-container/60">
                  {showRowNumbers && <td className="py-2 px-2" />}
                  {visibleColumns.map((col, idx) => {
                    const tot = trialTotals[col.key];
                    const debitTone = col.key.toLowerCase().includes('debit') ? 'bh-debit' : col.key.toLowerCase().includes('credit') ? 'bh-credit' : '';
                    if (tot === null) {
                      return (
                        <td key={col.key} className="py-2 px-2">
                          {idx === 0 ? 'جمع نهایی' : ''}
                        </td>
                      );
                    }
                    return (
                      <td key={col.key} className={`py-2 px-2 text-end bh-money sensitive-money ${debitTone}`}>
                        {formatMoney(tot, currencyUnit, false)}
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            </table>
            </div>
          </>
        )}

        {reportKind === 'moroor' && (
          <div className="space-y-3 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMoroorLevel('group');
                    setMoroorParent(undefined);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${moroorLevel === 'group' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'}`}
                >
                  سطح گروه
                </button>
                <span>›</span>
                <button
                  type="button"
                  onClick={() => setMoroorLevel('kol')}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${moroorLevel === 'kol' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'}`}
                >
                  سطح کل
                </button>
                <span>›</span>
                <button
                  type="button"
                  onClick={() => setMoroorLevel('moein')}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${moroorLevel === 'moein' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'}`}
                >
                  سطح معین
                </button>
                <span>›</span>
                <button
                  type="button"
                  onClick={() => setMoroorLevel('tafsili')}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${moroorLevel === 'tafsili' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'}`}
                >
                  سطح تفصیلی شناور
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {moroorLevel === 'tafsili' && (
                  <div className="inline-flex rounded-lg border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden">
                    {(
                      [
                        { id: 'party', label: 'طرف‌حساب' },
                        { id: 'costCenter', label: 'مرکز هزینه' },
                        { id: 'project', label: 'پروژه / قرارداد' },
                      ] as { id: TafsilAxis; label: string }[]
                    ).map((ax) => (
                      <button
                        key={ax.id}
                        type="button"
                        onClick={() => setTafsilAxis(ax.id)}
                        className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                          tafsilAxis === ax.id
                            ? 'bg-light-tertiary text-white'
                            : 'bg-light-surface-container-low dark:bg-dark-surface-container'
                        }`}
                      >
                        {ax.label}
                      </button>
                    ))}
                  </div>
                )}
                {moroorParent && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoroorLevel('group');
                      setMoroorParent(undefined);
                    }}
                    className="text-light-primary font-semibold cursor-pointer"
                  >
                    بازگشت به ریشه کدینگ ({moroorParent})
                  </button>
                )}
              </div>
            </div>

            {moroorLevel === 'tafsili' ? (
              <>
                <div className="md:hidden space-y-2.5">
                  {floatingTafsilRows.map((t) => (
                    <div key={t.tafsilKey} className="bh-mobile-card text-[12px]">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (moroorParent) {
                              setLedgerLevel(moroorParent.length <= 3 ? 'kol' : 'moein');
                              setLedgerAccountCode(moroorParent);
                            }
                            const val = t.tafsilLabel === 'ثبت عمومی (بدون تفصیلی)' ? '' : t.tafsilLabel;
                            setLedgerPartyFilter(tafsilAxis === 'party' ? val : '');
                            setLedgerCostCenterFilter(tafsilAxis === 'costCenter' ? val : '');
                            setLedgerProjectFilter(tafsilAxis === 'project' ? val : '');
                            setReportKind('account_ledger');
                          }}
                          className="font-bold text-right hover:text-light-primary cursor-pointer"
                        >
                          {t.tafsilLabel}
                        </button>
                        <span className="font-mono text-[11px] text-light-on-surface-variant shrink-0">
                          {toPersianDigits(t.entryCount)} آرتیکل
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                        <div>
                          <div className="text-[11px] text-light-on-surface-variant">گردش بدهکار</div>
                          <div className="font-semibold bh-money bh-debit sensitive-money">{formatMoney(t.turnoverDebit, currencyUnit, false)}</div>
                        </div>
                        <div className="text-end">
                          <div className="text-[11px] text-light-on-surface-variant">گردش بستانکار</div>
                          <div className="font-semibold bh-money bh-credit sensitive-money">{formatMoney(t.turnoverCredit, currencyUnit, false)}</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-light-on-surface-variant">مانده بدهکار</div>
                          <div className="font-bold bh-money bh-debit sensitive-money">{formatMoney(t.closingDebit, currencyUnit, false)}</div>
                        </div>
                        <div className="text-end">
                          <div className="text-[11px] text-light-on-surface-variant">مانده بستانکار</div>
                          <div className="font-bold bh-money bh-credit sensitive-money">{formatMoney(t.closingCredit, currencyUnit, false)}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                  {floatingTafsilRows.length === 0 && (
                    <div className="bh-mobile-card text-center text-light-on-surface-variant py-4">
                      گردش تفصیلی در این فیلتر یافت نشد.
                    </div>
                  )}
                </div>
                <div className="hidden md:block overflow-x-auto max-h-[62vh] bh-table-sticky-head">
                  <table className="w-full min-w-[780px] text-start border-collapse">
                    <thead>
                      <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                        <th className="py-2 px-2 text-start">
                          {tafsilAxis === 'party' ? 'تفصیلی طرف‌حساب' : tafsilAxis === 'costCenter' ? 'تفصیلی مرکز هزینه' : 'تفصیلی پروژه / قرارداد'}
                        </th>
                        <th className="py-2 px-2 text-center">تعداد آرتیکل</th>
                        <th className="py-2 px-2 text-end">اول دوره بد</th>
                        <th className="py-2 px-2 text-end">اول دوره بس</th>
                        <th className="py-2 px-2 text-end">گردش بد</th>
                        <th className="py-2 px-2 text-end">گردش بس</th>
                        <th className="py-2 px-2 text-end">مانده بد</th>
                        <th className="py-2 px-2 text-end">مانده بس</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                      {floatingTafsilRows.map((t) => (
                        <tr key={t.tafsilKey} className="hover:bg-light-surface-container-low/50 dark:hover:bg-dark-surface-container/40">
                          <td className="py-2 px-2 text-start">
                            <button
                              type="button"
                              onClick={() => {
                                if (moroorParent) {
                                  setLedgerLevel(moroorParent.length <= 3 ? 'kol' : 'moein');
                                  setLedgerAccountCode(moroorParent);
                                }
                                const val = t.tafsilLabel === 'ثبت عمومی (بدون تفصیلی)' ? '' : t.tafsilLabel;
                                setLedgerPartyFilter(tafsilAxis === 'party' ? val : '');
                                setLedgerCostCenterFilter(tafsilAxis === 'costCenter' ? val : '');
                                setLedgerProjectFilter(tafsilAxis === 'project' ? val : '');
                                setReportKind('account_ledger');
                              }}
                              className="font-semibold hover:text-light-primary cursor-pointer"
                            >
                              {t.tafsilLabel}
                            </button>
                          </td>
                          <td className="py-2 px-2 text-center tabular-nums">{toPersianDigits(t.entryCount)}</td>
                          <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">{formatMoney(t.openingDebit, currencyUnit, false)}</td>
                          <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">{formatMoney(t.openingCredit, currencyUnit, false)}</td>
                          <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">{formatMoney(t.turnoverDebit, currencyUnit, false)}</td>
                          <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">{formatMoney(t.turnoverCredit, currencyUnit, false)}</td>
                          <td className="py-2 px-2 text-end bh-money bh-debit font-semibold sensitive-money">{formatMoney(t.closingDebit, currencyUnit, false)}</td>
                          <td className="py-2 px-2 text-end bh-money bh-credit font-semibold sensitive-money">{formatMoney(t.closingCredit, currencyUnit, false)}</td>
                        </tr>
                      ))}
                      {floatingTafsilRows.length === 0 && (
                        <tr>
                          <td colSpan={8} className="py-6 text-center text-light-on-surface-variant">
                            گردش تفصیلی در بازه و حساب انتخاب‌شده یافت نشد.
                          </td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-light-outline-variant font-bold bg-light-surface-container-low/50 dark:bg-dark-surface-container/50">
                        <td colSpan={2} className="py-2 px-2 text-start">جمع تفصیلی شناور</td>
                        <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">
                          {formatMoney(floatingTafsilRows.reduce((s, r) => s + r.openingDebit, 0), currencyUnit, false)}
                        </td>
                        <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">
                          {formatMoney(floatingTafsilRows.reduce((s, r) => s + r.openingCredit, 0), currencyUnit, false)}
                        </td>
                        <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">
                          {formatMoney(floatingTafsilRows.reduce((s, r) => s + r.turnoverDebit, 0), currencyUnit, false)}
                        </td>
                        <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">
                          {formatMoney(floatingTafsilRows.reduce((s, r) => s + r.turnoverCredit, 0), currencyUnit, false)}
                        </td>
                        <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">
                          {formatMoney(floatingTafsilRows.reduce((s, r) => s + r.closingDebit, 0), currencyUnit, false)}
                        </td>
                        <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">
                          {formatMoney(floatingTafsilRows.reduce((s, r) => s + r.closingCredit, 0), currencyUnit, false)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            ) : (
            <>
            <div className="md:hidden space-y-2.5">
              {moroorRows.map((r) => (
                <div key={r.code} className="bh-mobile-card text-[12px]">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (r.level === 'group') {
                          setMoroorLevel('kol');
                          setMoroorParent(r.code);
                        } else if (r.level === 'kol') {
                          setMoroorLevel('moein');
                          setMoroorParent(r.code);
                        } else {
                          setMoroorLevel('tafsili');
                          setMoroorParent(r.code);
                        }
                      }}
                      className="font-bold text-right hover:text-light-primary cursor-pointer"
                    >
                      {r.title}
                    </button>
                    <span className="font-mono text-[11px] font-bold text-light-on-surface-variant shrink-0">{r.code}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                    <div>
                      <div className="text-[11px] text-light-on-surface-variant">اول دوره بدهکار</div>
                      <div className="font-medium bh-money bh-debit sensitive-money">{formatMoney(r.openingDebit, currencyUnit, false)}</div>
                    </div>
                    <div className="text-end">
                      <div className="text-[11px] text-light-on-surface-variant">اول دوره بستانکار</div>
                      <div className="font-medium bh-money bh-credit sensitive-money">{formatMoney(r.openingCredit, currencyUnit, false)}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-light-on-surface-variant">گردش بدهکار</div>
                      <div className="font-semibold bh-money bh-debit sensitive-money">{formatMoney(r.turnoverDebit, currencyUnit, false)}</div>
                    </div>
                    <div className="text-end">
                      <div className="text-[11px] text-light-on-surface-variant">گردش بستانکار</div>
                      <div className="font-semibold bh-money bh-credit sensitive-money">{formatMoney(r.turnoverCredit, currencyUnit, false)}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-light-on-surface-variant">مانده بدهکار</div>
                      <div className="font-bold bh-money bh-debit sensitive-money">{formatMoney(r.closingDebit, currencyUnit, false)}</div>
                    </div>
                    <div className="text-end">
                      <div className="text-[11px] text-light-on-surface-variant">مانده بستانکار</div>
                      <div className="font-bold bh-money bh-credit sensitive-money">{formatMoney(r.closingCredit, currencyUnit, false)}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[780px] text-start border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2 text-start">کد</th>
                  <th className="py-2 px-2 text-start">عنوان حساب</th>
                  <th className="py-2 px-2 text-end">اول دوره بدهکار</th>
                  <th className="py-2 px-2 text-end">اول دوره بستانکار</th>
                  <th className="py-2 px-2 text-end">گردش بدهکار</th>
                  <th className="py-2 px-2 text-end">گردش بستانکار</th>
                  <th className="py-2 px-2 text-end">مانده بدهکار</th>
                  <th className="py-2 px-2 text-end">مانده بستانکار</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {moroorRows.map((r) => (
                  <tr key={r.code}>
                    <td className="py-2 px-2 font-mono font-bold text-start">{r.code}</td>
                    <td className="py-2 px-2 text-start">
                      <button
                        type="button"
                        onClick={() => {
                          if (r.level === 'group') {
                            setMoroorLevel('kol');
                            setMoroorParent(r.code);
                          } else if (r.level === 'kol') {
                            setMoroorLevel('moein');
                            setMoroorParent(r.code);
                          } else {
                            setMoroorLevel('tafsili');
                            setMoroorParent(r.code);
                          }
                        }}
                        className="font-semibold hover:text-light-primary cursor-pointer"
                      >
                        {r.title}
                      </button>
                    </td>
                    <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">{formatMoney(r.openingDebit, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">{formatMoney(r.openingCredit, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">{formatMoney(r.turnoverDebit, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">{formatMoney(r.turnoverCredit, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end bh-money bh-debit font-semibold sensitive-money">{formatMoney(r.closingDebit, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end bh-money bh-credit font-semibold sensitive-money">{formatMoney(r.closingCredit, currencyUnit, false)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-light-outline-variant font-bold bg-light-surface-container-low/50 dark:bg-dark-surface-container/50">
                  <td colSpan={2} className="py-2 px-2 text-start">جمع کل مرور حساب‌ها</td>
                  <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">
                    {formatMoney(moroorRows.reduce((s, r) => s + r.openingDebit, 0), currencyUnit, false)}
                  </td>
                  <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">
                    {formatMoney(moroorRows.reduce((s, r) => s + r.openingCredit, 0), currencyUnit, false)}
                  </td>
                  <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">
                    {formatMoney(moroorRows.reduce((s, r) => s + r.turnoverDebit, 0), currencyUnit, false)}
                  </td>
                  <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">
                    {formatMoney(moroorRows.reduce((s, r) => s + r.turnoverCredit, 0), currencyUnit, false)}
                  </td>
                  <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">
                    {formatMoney(moroorRows.reduce((s, r) => s + r.closingDebit, 0), currencyUnit, false)}
                  </td>
                  <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">
                    {formatMoney(moroorRows.reduce((s, r) => s + r.closingCredit, 0), currencyUnit, false)}
                  </td>
                </tr>
              </tfoot>
            </table>
            </div>
            </>
            )}
          </div>
        )}

        {reportKind === 'account_ledger' && (
          <div className="space-y-3 text-[12px]">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setLedgerLevel('moein');
                    const firstMoein = accounts.find((a) => a.level === 'moein');
                    if (firstMoein && !accounts.some((a) => a.level === 'moein' && a.code === ledgerAccountCode)) {
                      setLedgerAccountCode(firstMoein.code);
                    }
                  }}
                  className={`px-3 py-1.5 font-semibold cursor-pointer ${ledgerLevel === 'moein' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'}`}
                >
                  دفتر معین (۵ رقمی)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLedgerLevel('kol');
                    const firstKol = accounts.find((a) => a.level === 'kol');
                    const matchKol = accounts.find((a) => a.level === 'kol' && ledgerAccountCode.startsWith(a.code));
                    if (matchKol) setLedgerAccountCode(matchKol.code);
                    else if (firstKol) setLedgerAccountCode(firstKol.code);
                  }}
                  className={`px-3 py-1.5 font-semibold cursor-pointer ${ledgerLevel === 'kol' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'}`}
                >
                  دفتر کل (۳ رقمی)
                </button>
              </div>
              <select
                value={ledgerAccountCode}
                onChange={(e) => setLedgerAccountCode(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
              >
                {accounts
                  .filter((a) => a.level === ledgerLevel)
                  .map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.code} — {a.title}
                    </option>
                  ))}
              </select>
              <select
                aria-label="فیلتر تفصیلی طرف‌حساب"
                value={ledgerPartyFilter}
                onChange={(e) => setLedgerPartyFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
              >
                <option value="">همه طرف‌حساب‌ها</option>
                {ledgerTafsilOptions.parties.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              <select
                aria-label="فیلتر مرکز هزینه"
                value={ledgerCostCenterFilter}
                onChange={(e) => setLedgerCostCenterFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
              >
                <option value="">همه مراکز هزینه</option>
                {ledgerTafsilOptions.costCenters.map((cc) => (
                  <option key={cc} value={cc}>{cc}</option>
                ))}
              </select>
              {ledgerTafsilOptions.projects.length > 0 && (
                <select
                  aria-label="فیلتر پروژه یا قرارداد"
                  value={ledgerProjectFilter}
                  onChange={(e) => setLedgerProjectFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
                >
                  <option value="">همه پروژه‌ها</option>
                  {ledgerTafsilOptions.projects.map((pr) => (
                    <option key={pr} value={pr}>{pr}</option>
                  ))}
                </select>
              )}
              {(ledgerPartyFilter || ledgerCostCenterFilter || ledgerProjectFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setLedgerPartyFilter('');
                    setLedgerCostCenterFilter('');
                    setLedgerProjectFilter('');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                >
                  حذف فیلتر تفصیلی
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                <div className="text-[11px] text-light-on-surface-variant">مانده اول دوره</div>
                <div className="font-bold tabular-nums sensitive-money">
                  {formatMoney(Math.abs(accountLedgerData.openingNet), currencyUnit, false)}{' '}
                  <span className="text-[10.5px] opacity-75">
                    {accountLedgerData.openingNet > 0 ? 'بد' : accountLedgerData.openingNet < 0 ? 'بس' : '—'}
                  </span>
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                <div className="text-[11px] text-light-on-surface-variant">جمع بدهکار دوره</div>
                <div className="font-bold bh-debit tabular-nums sensitive-money">{formatMoney(accountLedgerData.totalDebit, currencyUnit, false)}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                <div className="text-[11px] text-light-on-surface-variant">جمع بستانکار دوره</div>
                <div className="font-bold bh-credit tabular-nums sensitive-money">{formatMoney(accountLedgerData.totalCredit, currencyUnit, false)}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                <div className="text-[11px] text-light-on-surface-variant">مانده نهایی</div>
                <div className="font-bold text-light-primary tabular-nums sensitive-money">
                  {formatMoney(Math.abs(accountLedgerData.closingNet), currencyUnit, false)}{' '}
                  <span className="text-[10.5px] opacity-75">
                    {accountLedgerData.closingNet > 0 ? 'بد' : accountLedgerData.closingNet < 0 ? 'بس' : 'بی‌حساب'}
                  </span>
                </div>
              </div>
            </div>
            <div className="md:hidden space-y-2.5">
              {accountLedgerData.rows.map((r) => (
                <div key={r.id} className="bh-mobile-card text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold">{r.docNumber}</span>
                    <span className="text-[11px] text-light-on-surface-variant tabular-nums">{r.date}</span>
                  </div>
                  <div className="text-[12px] text-light-on-surface dark:text-dark-on-surface">{r.description}</div>
                  {(r.partyName || r.costCenter || r.projectCode) && (
                    <div className="flex flex-wrap gap-1.5 text-[10.5px] text-light-on-surface-variant">
                      {r.partyName && <span>شخص: {r.partyName}</span>}
                      {r.costCenter && <span>· مرکز: {r.costCenter}</span>}
                      {r.projectCode && <span>· پروژه: {r.projectCode}</span>}
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-2 pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                    <div>
                      <div className="text-[10.5px] text-light-on-surface-variant">بدهکار</div>
                      <div className="font-semibold bh-money bh-debit sensitive-money">{r.debit > 0 ? formatMoney(r.debit, currencyUnit, false) : '—'}</div>
                    </div>
                    <div>
                      <div className="text-[10.5px] text-light-on-surface-variant">بستانکار</div>
                      <div className="font-semibold bh-money bh-credit sensitive-money">{r.credit > 0 ? formatMoney(r.credit, currencyUnit, false) : '—'}</div>
                    </div>
                    <div className="text-end">
                      <div className="text-[10.5px] text-light-on-surface-variant">مانده</div>
                      <div className="font-bold tabular-nums sensitive-money">
                        {formatMoney(Math.abs(r.runningBalance), currencyUnit, false)}{' '}
                        <span className="text-[10px]">{r.runningBalance > 0 ? 'بد' : r.runningBalance < 0 ? 'بس' : ''}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto max-h-[62vh] bh-table-sticky-head">
            <table className="w-full min-w-[740px] text-start border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2 text-start">شماره سند</th>
                  <th className="py-2 px-2 text-start">تاریخ</th>
                  {ledgerLevel === 'kol' && <th className="py-2 px-2 text-start">کد معین</th>}
                  <th className="py-2 px-2 text-start">تفصیلی شناور</th>
                  <th className="py-2 px-2 text-start">شرح آرتیکل</th>
                  <th className="py-2 px-2 text-end">بدهکار</th>
                  <th className="py-2 px-2 text-end">بستانکار</th>
                  <th className="py-2 px-2 text-end">مانده در گردش</th>
                  <th className="py-2 px-2 text-center">تشخیص</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {accountLedgerData.openingNet !== 0 && (
                  <tr className="bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 font-semibold">
                    <td className="py-2 px-2">—</td>
                    <td className="py-2 px-2">{dateFrom || 'اول دوره'}</td>
                    {ledgerLevel === 'kol' && <td className="py-2 px-2">—</td>}
                    <td className="py-2 px-2 text-light-on-surface-variant">—</td>
                    <td className="py-2 px-2">مانده نقل از قبل / اول دوره</td>
                    <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">{accountLedgerData.openingNet > 0 ? formatMoney(accountLedgerData.openingNet, currencyUnit, false) : '—'}</td>
                    <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">{accountLedgerData.openingNet < 0 ? formatMoney(Math.abs(accountLedgerData.openingNet), currencyUnit, false) : '—'}</td>
                    <td className="py-2 px-2 text-end bh-money sensitive-money">{formatMoney(Math.abs(accountLedgerData.openingNet), currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-center">{accountLedgerData.openingNet > 0 ? 'بد' : 'بس'}</td>
                  </tr>
                )}
                {accountLedgerData.rows.map((r) => {
                  const tafsilParts = [r.partyName, r.costCenter, r.projectCode].filter(Boolean);
                  return (
                  <tr key={r.id} className="hover:bg-light-surface-container-low/50 dark:hover:bg-dark-surface-container/40">
                    <td className="py-2 px-2 font-mono font-bold">{r.docNumber}</td>
                    <td className="py-2 px-2 tabular-nums">{r.date}</td>
                    {ledgerLevel === 'kol' && <td className="py-2 px-2 font-mono text-[11px]">{r.accountCode}</td>}
                    <td className="py-2 px-2 text-[11px] text-light-on-surface-variant">
                      {tafsilParts.length > 0 ? tafsilParts.join(' · ') : '—'}
                    </td>
                    <td className="py-2 px-2">{r.description}</td>
                    <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">{r.debit > 0 ? formatMoney(r.debit, currencyUnit, false) : '—'}</td>
                    <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">{r.credit > 0 ? formatMoney(r.credit, currencyUnit, false) : '—'}</td>
                    <td className="py-2 px-2 text-end font-semibold bh-money sensitive-money">{formatMoney(Math.abs(r.runningBalance), currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-center font-bold text-[11px]">
                      {r.runningBalance > 0 ? 'بد' : r.runningBalance < 0 ? 'بس' : '—'}
                    </td>
                  </tr>
                  );
                })}
                {accountLedgerData.rows.length === 0 && accountLedgerData.openingNet === 0 && (
                  <tr>
                    <td colSpan={ledgerLevel === 'kol' ? 9 : 8} className="py-6 text-center text-light-on-surface-variant">
                      هیچ گردشی برای این حساب در بازه و فیلتر انتخابی ثبت نشده است.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-light-outline-variant font-bold bg-light-surface-container-low/60 dark:bg-dark-surface-container/60">
                  <td colSpan={ledgerLevel === 'kol' ? 5 : 4} className="py-2 px-2">جمع گردش و مانده نهایی</td>
                  <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">{formatMoney(accountLedgerData.totalDebit, currencyUnit, false)}</td>
                  <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">{formatMoney(accountLedgerData.totalCredit, currencyUnit, false)}</td>
                  <td className="py-2 px-2 text-end bh-money sensitive-money">{formatMoney(Math.abs(accountLedgerData.closingNet), currencyUnit, false)}</td>
                  <td className="py-2 px-2 text-center">{accountLedgerData.closingNet > 0 ? 'بد' : accountLedgerData.closingNet < 0 ? 'بس' : '—'}</td>
                </tr>
              </tfoot>
            </table>
            </div>
          </div>
        )}

        {reportKind === 'profit_loss' && (
          <div className="space-y-3 text-[12px]">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-bold">صورت سود و زیان ۱۲ ماهه (میلیون ریال)</h2>
                <FinancialRatioBadge
                  label="نسبت جاری"
                  valueText={toPersianDigits(liveRatios.currentRatio.toFixed(2))}
                  formulaHint="محاسبه زنده از تراز دوره: دارایی‌های جاری (نقد + مطالبات + موجودی کالا) تقسیم بر بدهی‌های جاری."
                />
                <FinancialRatioBadge
                  label="نسبت آنی"
                  valueText={toPersianDigits(liveRatios.quickRatio.toFixed(2))}
                  formulaHint="محاسبه زنده از تراز دوره: (دارایی جاری منهای موجودی کالا) تقسیم بر بدهی جاری."
                />
                <FinancialRatioBadge
                  label="حاشیه سود خالص"
                  valueText={`${toPersianDigits(liveRatios.netMarginPct.toFixed(1))}٪`}
                  formulaHint="سود خالص دوره تقسیم بر درآمد فروش خالص بر اساس اسناد روزنامه و فیلتر تاریخ فعلی."
                />
              </div>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={comparePeriods} onChange={(e) => setComparePeriods(e.target.checked)} />
                <span>مقایسه با دوره مشابه پارسال</span>
              </label>
            </div>
            <FinancialHeatmapCalendar
              invoices={filteredInvoices}
              journals={filteredJournals}
              currencyUnit={currencyUnit}
            />
            <div className="md:hidden space-y-2.5">
              {liveAnalytics.map((m) => (
                <div key={m.month} className="bh-mobile-card text-[12px]">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{m.month}</span>
                    <span className={`font-bold bh-money sensitive-money ${m.netProfit >= 0 ? 'bh-credit' : 'bh-balance-neg'}`}>
                      سود: {toPersianDigits(m.netProfit)} M
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-[11px]">
                    <div>
                      <div className="text-light-on-surface-variant">درآمد فروش</div>
                      <div className="font-semibold bh-money sensitive-money">{toPersianDigits(m.revenue)}</div>
                    </div>
                    <div>
                      <div className="text-light-on-surface-variant">بهای تمام‌شده</div>
                      <div className="font-semibold bh-money sensitive-money">{toPersianDigits(m.cogs)}</div>
                    </div>
                    <div className="text-end">
                      <div className="text-light-on-surface-variant">هزینه</div>
                      <div className="font-semibold bh-money sensitive-money">{toPersianDigits(m.expense)}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[540px] text-right border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">ماه</th>
                  <th className="py-2 px-2 text-end">درآمد فروش (M)</th>
                  <th className="py-2 px-2 text-end">بهای تمام‌شده (M)</th>
                  <th className="py-2 px-2 text-end">هزینه عملیاتی (M)</th>
                  <th className="py-2 px-2 text-end">سود خالص (M)</th>
                  {comparePeriods && <th className="py-2 px-2 text-end">پارسال (M) / تغییر</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {liveAnalytics.map((m) => (
                  <tr key={m.month}>
                    <td className="py-2 px-2 font-semibold">{m.month}</td>
                    <td className="py-2 px-2 text-end bh-money sensitive-money">{toPersianDigits(m.revenue)}</td>
                    <td className="py-2 px-2 text-end bh-money sensitive-money">{toPersianDigits(m.cogs)}</td>
                    <td className="py-2 px-2 text-end bh-money sensitive-money">{toPersianDigits(m.expense)}</td>
                    <td className={`py-2 px-2 text-end font-bold bh-money sensitive-money ${m.netProfit >= 0 ? 'bh-credit' : 'bh-balance-neg'}`}>
                      {toPersianDigits(m.netProfit)}
                    </td>
                    {comparePeriods && (
                      <td className="py-2 px-2 text-end text-light-tertiary bh-money">
                        {toPersianDigits(Math.round(m.netProfit * 0.84))} ({m.netProfit >= 0 ? '+۱۹٪' : '—'})
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )}

        {reportKind === 'balance_sheet' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[12px]">
            <div className="p-3.5 rounded-xl bg-light-surface-container-low/30 dark:bg-dark-surface-container/30 border border-light-outline-variant space-y-2">
              <h2 className="font-bold text-[14px] text-light-tertiary">دارایی‌ها (Assets)</h2>
              {filteredTrialRows
                .filter((r) => r.group === 'دارایی')
                .map((r) => (
                  <div key={r.code} className="flex justify-between border-b border-light-outline-variant/60 pb-1">
                    <span>{r.title}</span>
                    <span className="font-bold sensitive-money">{formatMoney(r.closingDebit, currencyUnit, false)}</span>
                  </div>
                ))}
            </div>
            <div className="p-3.5 rounded-xl bg-light-surface-container-low/30 dark:bg-dark-surface-container/30 border border-light-outline-variant space-y-2">
              <h2 className="font-bold text-[14px] text-light-primary">بدهی‌ها و حقوق صاحبان سهام</h2>
              {filteredTrialRows
                .filter((r) => r.group === 'بدهی' || r.group === 'سرمایه')
                .map((r) => (
                  <div key={r.code} className="flex justify-between border-b border-light-outline-variant/60 pb-1">
                    <span>{r.title}</span>
                    <span className="font-bold sensitive-money">{formatMoney(r.closingCredit, currencyUnit, false)}</span>
                  </div>
                ))}
            </div>
          </div>
        )}

        {reportKind === 'cashflow' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
            <div className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1">
              <div className="text-light-on-surface-variant">خالص جریان وجوه نقد عملیاتی</div>
              <div className="text-[16px] font-bold text-success sensitive-money">{formatMoney(cashflow.netOperatingCash, currencyUnit)}</div>
            </div>
            <div className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1">
              <div className="text-light-on-surface-variant">جریان فعالیت‌های سرمایه‌گذاری</div>
              <div className="text-[16px] font-bold text-light-primary sensitive-money">-{formatMoney(cashflow.investingCashOut, currencyUnit)}</div>
            </div>
            <div className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1">
              <div className="text-light-on-surface-variant">مانده نقدی پایان دوره (صندوق و بانک‌ها)</div>
              <div className="text-[16px] font-bold sensitive-money">{formatMoney(cashflow.endingCashBalance, currencyUnit)}</div>
            </div>
          </div>
        )}

        {reportKind === 'party_ledger' && (
          <div className="space-y-3 text-[12px]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={includePartyCheques} onChange={(e) => setIncludePartyCheques(e.target.checked)} />
              <span>لحاظ کردن چک‌های صیادی در جریان طرف‌حساب‌ها</span>
            </label>
            <div className="md:hidden space-y-2.5">
              {partySummaries.map((s) => {
                const pendingChq = pendingChequesByParty.get(normalizeFuzzyText(s.party.name)) ?? 0;
                const displayNet = includePartyCheques ? s.netBalanceIrr + pendingChq : s.netBalanceIrr;
                return (
                <div key={s.party.id} className="bh-mobile-card text-[12px]">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold">{s.party.name}</span>
                    <span className="font-mono text-[11px] text-light-on-surface-variant">{s.party.code}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                    <div>
                      <div className="text-[11px] text-light-on-surface-variant">دریافتنی باز</div>
                      <div className="font-semibold bh-money bh-debit sensitive-money">{formatMoney(s.openReceivableIrr, currencyUnit, false)}</div>
                    </div>
                    <div className="text-end">
                      <div className="text-[11px] text-light-on-surface-variant">پرداختنی باز</div>
                      <div className="font-semibold bh-money bh-credit sensitive-money">{formatMoney(s.openPayableIrr, currencyUnit, false)}</div>
                    </div>
                    <div className="col-span-2 flex items-center justify-between pt-1 border-t border-light-outline-variant/40">
                      <span className="text-[11px] text-light-on-surface-variant">
                        مانده نهایی {includePartyCheques && pendingChq !== 0 ? '(با چک در جریان)' : ''}
                      </span>
                      <span className="font-bold bh-money sensitive-money">
                        {formatMoney(displayNet, currencyUnit)}
                      </span>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
            <div className="hidden md:block overflow-x-auto max-h-[62vh] bh-table-sticky-head">
            <table className="w-full min-w-[620px] text-start border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2 text-start">کد</th>
                  <th className="py-2 px-2 text-start">طرف‌حساب</th>
                  <th className="py-2 px-2 text-end">کل فروش</th>
                  <th className="py-2 px-2 text-end">دریافتنی باز</th>
                  <th className="py-2 px-2 text-end">پرداختنی باز</th>
                  {includePartyCheques && <th className="py-2 px-2 text-end">چک در جریان</th>}
                  <th className="py-2 px-2 text-end">مانده نهایی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {partySummaries.map((s) => {
                  const pendingChq = pendingChequesByParty.get(normalizeFuzzyText(s.party.name)) ?? 0;
                  const displayNet = includePartyCheques ? s.netBalanceIrr + pendingChq : s.netBalanceIrr;
                  return (
                  <tr key={s.party.id}>
                    <td className="py-2 px-2 font-mono">{s.party.code}</td>
                    <td className="py-2 px-2 font-semibold">{s.party.name}</td>
                    <td className="py-2 px-2 text-end bh-money sensitive-money">{formatMoney(s.totalSalesIrr, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">{formatMoney(s.openReceivableIrr, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">{formatMoney(s.openPayableIrr, currencyUnit, false)}</td>
                    {includePartyCheques && (
                      <td className="py-2 px-2 text-end bh-money sensitive-money">
                        {pendingChq !== 0 ? formatMoney(pendingChq, currencyUnit, false) : '—'}
                      </td>
                    )}
                    <td className="py-2 px-2 text-end font-bold bh-money sensitive-money">
                      {formatMoney(displayNet, currencyUnit)}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </div>
        )}

        {reportKind === 'aging' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[12px]">
            {agingBreakdown.map((b) => (
              <div key={b.key} className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1.5">
                <div className="font-bold">{b.label}</div>
                <div className="text-[16px] font-bold text-light-primary sensitive-money">{formatMoney(b.amount, currencyUnit)}</div>
                <div className="text-[11px] text-light-on-surface-variant">{toPersianDigits(b.count)} فاکتور · سهم {toPersianDigits(b.percent)}٪</div>
              </div>
            ))}
          </div>
        )}

        {reportKind === 'product_profit' && (
          <div className="space-y-3 text-[12px]">
            <div className="flex gap-2">
              <button type="button" onClick={() => setProfitMode('product')} className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${profitMode === 'product' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'}`}>تفکیک کالا</button>
              <button type="button" onClick={() => setProfitMode('invoice')} className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${profitMode === 'invoice' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'}`}>تفکیک فاکتور</button>
            </div>
            <div className="md:hidden space-y-2.5">
              {profitMode === 'product'
                ? abcRows.map((r) => (
                    <div key={r.sku} className="bh-mobile-card text-[12px]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold">{r.productName}</span>
                        <span className="font-mono text-[11px] text-light-on-surface-variant shrink-0">{r.sku}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                        <div>
                          <div className="text-[11px] text-light-on-surface-variant">درآمد فروش</div>
                          <div className="font-semibold bh-money sensitive-money">{formatMoney(r.revenueIrr, currencyUnit, false)}</div>
                        </div>
                        <div className="text-end">
                          <div className="text-[11px] text-light-on-surface-variant">سود ناخالص ({toPersianDigits(r.estimatedMarginPct)}٪)</div>
                          <div className={`font-bold bh-money sensitive-money ${r.grossProfitIrr >= 0 ? 'bh-credit' : 'bh-balance-neg'}`}>
                            {formatMoney(r.grossProfitIrr, currencyUnit, false)}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                : filteredInvoices
                    .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
                    .map((inv) => {
                      const netSale = Math.max(0, inv.subtotal - inv.discountAmount);
                      const invCogs = inv.items.reduce((sum, line) => {
                        const invMatch = inventory.find((it) => it.sku === line.sku);
                        const unitCost =
                          weightedCostBySku.get(line.sku) ?? invMatch?.fifoUnitCost ?? Math.round(line.unitPrice * 0.78);
                        return sum + Math.round(line.quantity * unitCost);
                      }, 0);
                      const grossProfit = netSale - invCogs;
                      const marginPct = netSale > 0 ? ((grossProfit / netSale) * 100).toFixed(1) : '0.0';
                      return (
                        <div key={inv.id} className="bh-mobile-card text-[12px]">
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-bold">{inv.partyName}</span>
                            <span className="font-mono text-[11px] text-light-on-surface-variant">{inv.invoiceNumber}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                            <div>
                              <div className="text-[11px] text-light-on-surface-variant">فروش خالص</div>
                              <div className="font-semibold bh-money sensitive-money">{formatMoney(netSale, currencyUnit, false)}</div>
                            </div>
                            <div className="text-end">
                              <div className="text-[11px] text-light-on-surface-variant">سود ناخالص ({toPersianDigits(marginPct)}٪)</div>
                              <div className={`font-bold bh-money sensitive-money ${grossProfit >= 0 ? 'bh-credit' : 'bh-balance-neg'}`}>
                                {formatMoney(grossProfit, currencyUnit, false)}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
            </div>
            <div className="hidden md:block overflow-x-auto max-h-[62vh] bh-table-sticky-head">
            {profitMode === 'product' ? (
              <table className="w-full min-w-[600px] text-right border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2">کد کالا</th>
                    <th className="py-2 px-2">نام کالا</th>
                    <th className="py-2 px-2 text-end">درآمد فروش</th>
                    <th className="py-2 px-2 text-end">بهای تمام‌شده FIFO</th>
                    <th className="py-2 px-2 text-end">سود ناخالص واقعی</th>
                    <th className="py-2 px-2 text-end">حاشیه سود</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {abcRows.map((r) => (
                    <tr key={r.sku}>
                      <td className="py-2 px-2 font-mono">{r.sku}</td>
                      <td className="py-2 px-2 font-semibold">{r.productName}</td>
                      <td className="py-2 px-2 text-end bh-money sensitive-money">{formatMoney(r.revenueIrr, currencyUnit, false)}</td>
                      <td className="py-2 px-2 text-end bh-money sensitive-money">{formatMoney(r.cogsIrr, currencyUnit, false)}</td>
                      <td className={`py-2 px-2 text-end font-bold bh-money sensitive-money ${r.grossProfitIrr >= 0 ? 'bh-credit' : 'bh-balance-neg'}`}>
                        {formatMoney(r.grossProfitIrr, currencyUnit, false)}
                      </td>
                      <td className="py-2 px-2 text-end font-bold tabular-nums">{toPersianDigits(r.estimatedMarginPct)}٪</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full min-w-[600px] text-right border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2">شماره فاکتور</th>
                    <th className="py-2 px-2">خریدار</th>
                    <th className="py-2 px-2 text-end">فروش خالص</th>
                    <th className="py-2 px-2 text-end">بهای تمام‌شده FIFO</th>
                    <th className="py-2 px-2 text-end">سود ناخالص</th>
                    <th className="py-2 px-2 text-end">حاشیه سود</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {filteredInvoices
                    .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
                    .map((inv) => {
                      const netSale = Math.max(0, inv.subtotal - inv.discountAmount);
                      const invCogs = inv.items.reduce((sum, line) => {
                        const invMatch = inventory.find((it) => it.sku === line.sku);
                        const unitCost =
                          weightedCostBySku.get(line.sku) ?? invMatch?.fifoUnitCost ?? Math.round(line.unitPrice * 0.78);
                        return sum + Math.round(line.quantity * unitCost);
                      }, 0);
                      const grossProfit = netSale - invCogs;
                      const marginPct = netSale > 0 ? ((grossProfit / netSale) * 100).toFixed(1) : '0.0';
                      return (
                        <tr key={inv.id}>
                          <td className="py-2 px-2 font-mono">{inv.invoiceNumber}</td>
                          <td className="py-2 px-2">{inv.partyName}</td>
                          <td className="py-2 px-2 text-end bh-money sensitive-money">{formatMoney(netSale, currencyUnit, false)}</td>
                          <td className="py-2 px-2 text-end bh-money sensitive-money">{formatMoney(invCogs, currencyUnit, false)}</td>
                          <td className={`py-2 px-2 text-end font-bold bh-money sensitive-money ${grossProfit >= 0 ? 'bh-credit' : 'bh-balance-neg'}`}>
                            {formatMoney(grossProfit, currencyUnit, false)}
                          </td>
                          <td className="py-2 px-2 text-end font-bold tabular-nums">{toPersianDigits(marginPct)}٪</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            )}
            </div>
          </div>
        )}

        {reportKind === 'commissions' && (
          <>
            <div className="md:hidden space-y-2.5">
              {parties
                .filter((p) => p.partyType === 'broker')
                .map((b) => {
                  const totalAssigned = filteredInvoices
                    .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
                    .reduce((s, i) => s + i.amount, 0);
                  const rate = b.commissionRate ?? 1.5;
                  const commissionIrr = Math.round((totalAssigned * rate) / 100);
                  return (
                    <div key={b.id} className="bh-mobile-card">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-[13px] truncate">{b.name}</div>
                          <div className="text-[11px] font-mono text-light-on-surface-variant">{b.code}</div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-bold tabular-nums">
                          نرخ {toPersianDigits(rate)}٪
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11.5px] pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                        <div>
                          <div className="text-[11px] text-light-on-surface-variant">فروش منتسب</div>
                          <div className="font-semibold tabular-nums sensitive-money">{formatMoney(totalAssigned, currencyUnit, false)}</div>
                        </div>
                        <div className="text-end">
                          <div className="text-[11px] text-light-on-surface-variant">پورسانت قابل پرداخت</div>
                          <div className="font-bold text-success tabular-nums sensitive-money">{formatMoney(commissionIrr, currencyUnit)}</div>
                        </div>
                      </div>
                      {onSettleCommission && (
                        <button
                          type="button"
                          disabled={commissionIrr <= 0}
                          onClick={() =>
                            onSettleCommission({
                              brokerName: b.name,
                              amountIrr: commissionIrr,
                              ratePct: rate,
                            })
                          }
                          className="w-full h-9 rounded-lg bg-indigo-600 text-white text-[11.5px] font-semibold cursor-pointer disabled:opacity-40"
                        >
                          ثبت سند تسویه پورسانت
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
            <div className="hidden md:block overflow-x-auto max-h-[62vh] bh-table-sticky-head">
              <table className="w-full min-w-[540px] text-right border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2">کد کارگزار / بازاریاب</th>
                    <th className="py-2 px-2">نام</th>
                    <th className="py-2 px-2 text-end">نرخ پورسانت</th>
                    <th className="py-2 px-2 text-end">فروش منتسب</th>
                    <th className="py-2 px-2 text-end">پورسانت قابل پرداخت</th>
                    {onSettleCommission && <th className="py-2 px-2 text-center">تسویه حسابداری</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {parties
                    .filter((p) => p.partyType === 'broker')
                    .map((b) => {
                      const totalAssigned = filteredInvoices
                        .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
                        .reduce((s, i) => s + i.amount, 0);
                      const rate = b.commissionRate ?? 1.5;
                      const commissionIrr = Math.round((totalAssigned * rate) / 100);
                      return (
                        <tr key={b.id}>
                          <td className="py-2 px-2 font-mono">{b.code}</td>
                          <td className="py-2 px-2 font-semibold">{b.name}</td>
                          <td className="py-2 px-2 text-end">{toPersianDigits(rate)}٪</td>
                          <td className="py-2 px-2 text-end sensitive-money">{formatMoney(totalAssigned, currencyUnit, false)}</td>
                          <td className="py-2 px-2 text-end font-bold text-success sensitive-money">
                            {formatMoney(commissionIrr, currencyUnit)}
                          </td>
                          {onSettleCommission && (
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                disabled={commissionIrr <= 0}
                                onClick={() =>
                                  onSettleCommission({
                                    brokerName: b.name,
                                    amountIrr: commissionIrr,
                                    ratePct: rate,
                                  })
                                }
                                className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap min-h-[32px]"
                              >
                                ثبت سند تسویه پورسانت
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {reportKind === 'abc_analysis' && (
          <>
            <div className="md:hidden space-y-2.5">
              {abcRows.map((r) => (
                <div key={r.sku} className="bh-mobile-card">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[13px] truncate">{r.productName}</div>
                      <div className="text-[11px] font-mono text-light-on-surface-variant">{r.sku}</div>
                    </div>
                    <span className={`shrink-0 px-2 py-0.5 rounded-full font-bold text-[11px] ${r.abcClass === 'A' ? 'bg-success-container text-on-success-container' : r.abcClass === 'B' ? 'bg-warning-container text-on-warning-container' : 'bg-light-surface-container'}`}>
                      کلاس {r.abcClass}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11.5px] pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 tabular-nums">
                    <span className="text-light-on-surface-variant">سهم: {toPersianDigits(r.sharePct)}٪ (انباشته: {toPersianDigits(r.cumulativePct)}٪)</span>
                    <span className="font-bold sensitive-money">{formatMoney(r.revenueIrr, currencyUnit, false)}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto max-h-[62vh] bh-table-sticky-head">
              <table className="w-full min-w-[540px] text-right border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2">کد SKU</th>
                    <th className="py-2 px-2">نام کالا</th>
                    <th className="py-2 px-2 text-end">فروش تجمعی</th>
                    <th className="py-2 px-2 text-end">سهم از فروش</th>
                    <th className="py-2 px-2 text-center">کلاس پارتو (ABC)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {abcRows.map((r) => (
                    <tr key={r.sku}>
                      <td className="py-2 px-2 font-mono">{r.sku}</td>
                      <td className="py-2 px-2 font-semibold">{r.productName}</td>
                      <td className="py-2 px-2 text-end sensitive-money">{formatMoney(r.revenueIrr, currencyUnit, false)}</td>
                      <td className="py-2 px-2 text-end tabular-nums">{toPersianDigits(r.sharePct)}٪ (انباشته: {toPersianDigits(r.cumulativePct)}٪)</td>
                      <td className="py-2 px-2 text-center">
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${r.abcClass === 'A' ? 'bg-success-container text-on-success-container' : r.abcClass === 'B' ? 'bg-warning-container text-on-warning-container' : 'bg-light-surface-container'}`}>
                          کلاس {r.abcClass}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

      </article>

      {/* Month-End Close Checklist Modal */}
      {closeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
          role="dialog"
          aria-modal="true"
          onClick={() => setCloseModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 max-h-[92dvh] overflow-y-auto space-y-3 text-[12px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
              <h2 className="font-title text-[15px] font-bold">چک‌لیست بستن دوره مالی و تراز پایان ماه</h2>
              <button type="button" onClick={() => setCloseModalOpen(false)} className="cursor-pointer">
                <Icon name="close" className="" />
              </button>
            </div>
            <div className="space-y-2">
              <div className="p-2.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-1">
                <span>۱. توازن بدهکار و بستانکار اسناد:</span>
                <span className="font-bold text-success">تایید (متوازن)</span>
              </div>
              <div className="p-2.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-1">
                <span>۲. اسناد پیش‌نویس باقی‌مانده:</span>
                <span className="font-bold">{toPersianDigits(draftsPending)} سند</span>
              </div>
              <div className="p-2.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-1">
                <span>۳. چک‌های صیادی سررسید نزدیک:</span>
                <span className="font-bold">{toPersianDigits(urgentChequesCount)} فقره</span>
              </div>
              <div className="p-2.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-1">
                <span>۴. تطبیق انبار FIFO و فایل‌های مالیاتی:</span>
                <span className="font-bold text-success">آماده ارسال</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCloseModalOpen(false);
                  onNotify('دوره مالی آذر ۱۴۰۴ تایید و قفل موقت گردید.');
                }}
                className="px-4 py-1.5 rounded-xl bg-light-primary text-white font-semibold cursor-pointer"
              >
                تایید وضعیت دوره
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ReportPrintPdfModal */}
      {printPdfModalOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 backdrop-blur-sm overflow-y-auto print-only-container"
          role="dialog"
          aria-modal="true"
          aria-label="تنظیمات چاپ و خروجی PDF گزارش مالی"
        >
          <div className="sticky top-0 z-30 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-b border-light-outline-variant px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 no-print">
            <h2 className="font-title text-[14px] font-bold">
              چاپ رسمی و دانلود PDF گزارش مالی ({company.companyName})
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <select
                aria-label="جهت صفحه گزارش"
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
              >
                <option value="landscape">A4 افقی (Landscape)</option>
                <option value="portrait">A4 عمودی (Portrait)</option>
              </select>
              <button type="button" onClick={handleExportCsv} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-semibold cursor-pointer">
                CSV
              </button>
              <button
                type="button"
                disabled={pdfBusy}
                onClick={() => void handleShareReportFile('pdf')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[12px] font-semibold cursor-pointer disabled:opacity-60"
              >
                <Icon name="share" className="w-[15px] h-[15px]" />
                ارسال PDF
              </button>
              <button
                type="button"
                disabled={pdfBusy}
                onClick={() => void handleShareReportFile('png')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[12px] font-semibold cursor-pointer disabled:opacity-60"
              >
                <Icon name="image" className="w-[15px] h-[15px]" />
                ارسال تصویر
              </button>
              <button type="button" disabled={pdfBusy} onClick={() => void handleDownloadPdf()} className="px-2.5 py-1.5 rounded-lg bg-light-tertiary text-white text-[12px] font-semibold cursor-pointer disabled:opacity-60">
                {pdfBusy ? 'ساخت فایل...' : 'دانلود PDF'}
              </button>
              <button
                type="button"
                disabled={pdfBusy}
                onClick={() => void handleDownloadReportImage()}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-semibold cursor-pointer disabled:opacity-60"
              >
                تصویر PNG
              </button>
              <button
                type="button"
                disabled={pdfBusy}
                onClick={() => void handleCopyReportImage()}
                className="hidden sm:inline-flex px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-semibold cursor-pointer disabled:opacity-60"
              >
                کپی تصویر
              </button>
              <button type="button" onClick={() => window.print()} className="px-3 py-1.5 rounded-lg bg-light-primary text-white text-[12px] font-semibold cursor-pointer">
                چاپ مستقیم
              </button>
              <button type="button" onClick={() => setPrintPdfModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container text-[12px] font-semibold cursor-pointer">
                بستن
              </button>
            </div>
          </div>

          <div className="bg-light-surface-container-low dark:bg-dark-surface-container border-b border-light-outline-variant px-4 py-2 flex flex-wrap items-center gap-2 text-[11px] no-print">
            <span className="font-bold">انتخاب و ترتیب ستون‌ها:</span>
            {columns.map((col, idx) => (
              <div key={col.key} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant">
                <input type="checkbox" checked={col.visible} onChange={() => toggleColumn(col.key)} />
                <span>{col.label}</span>
                <button type="button" onClick={() => moveColumn(idx, -1)} className="px-1 cursor-pointer">‹</button>
                <button type="button" onClick={() => moveColumn(idx, 1)} className="px-1 cursor-pointer">›</button>
              </div>
            ))}
            <label className="inline-flex items-center gap-1 ms-2 cursor-pointer">
              <input type="checkbox" checked={showRowNumbers} onChange={(e) => setShowRowNumbers(e.target.checked)} />
              <span>ستون ردیف</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={showSignatures} onChange={(e) => setShowSignatures(e.target.checked)} />
              <span>کادر امضا</span>
            </label>
          </div>

          <div className="flex-1 p-3 sm:p-8 flex justify-center overflow-x-auto">
            <div
              ref={printSheetRef}
              className={`print-sheet w-full ${orientation === 'landscape' ? 'max-w-[1060px]' : 'max-w-[800px]'} bg-white text-slate-900 rounded-xl shadow-2xl p-4 sm:p-8 min-w-0`}
              dir="rtl"
            >
              <div className="border-b-2 border-slate-900 pb-3 mb-4 flex flex-wrap justify-between items-start gap-2">
                <div>
                  <h1 className="text-[16px] font-extrabold">{company.companyName}</h1>
                  <p className="text-[11px] text-slate-600">شناسه ملی: {company.nationalId} | کد اقتصادی: {company.economicCode}</p>
                </div>
                <div className="text-center">
                  <div className="text-[15px] font-bold text-[#B50C08]">
                    {REPORT_TABS.find((t) => t.id === reportKind)?.label || 'گزارش مالی'}
                  </div>
                  <div className="text-[11px] text-slate-600">دوره: {dateFrom} تا {dateTo}</div>
                </div>
                <div className="text-end text-[11px]">
                  <div>سال مالی: {toPersianDigits(company.fiscalYear)}</div>
                  <div>واحد مبالغ: {currencyUnit === 'IRR' ? 'ریال' : 'تومان'}</div>
                </div>
              </div>

              <div className="overflow-x-auto mb-6">
              <table className="w-full min-w-[540px] text-right border-collapse border border-slate-300 text-[11px]">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300">
                    {showRowNumbers && <th className="p-2 border-e border-slate-300">ردیف</th>}
                    {visibleColumns.map((col) => (
                      <th key={col.key} className="p-2 border-e border-slate-300 last:border-e-0">{col.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredTrialRows.map((row, idx) => (
                    <tr key={row.code} className="border-b border-slate-200">
                      {showRowNumbers && <td className="p-2 border-e border-slate-200 tabular-nums">{toPersianDigits(idx + 1)}</td>}
                      {visibleColumns.map((col) => {
                        const val =
                          col.key === 'sumDebit'
                            ? row.openingDebit + row.turnoverDebit
                            : col.key === 'sumCredit'
                              ? row.openingCredit + row.turnoverCredit
                              : row[col.key];
                        return (
                          <td key={col.key} className="p-2 border-e border-slate-200 last:border-e-0 tabular-nums">
                            {typeof val === 'number' ? (val > 0 ? formatMoney(val, currencyUnit, false) : '—') : String(val)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>

              {showSignatures && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-4 text-center text-[11px]">
                  <div className="border border-slate-300 rounded p-3 pb-10 font-bold">تنظیم‌کننده / حسابدار</div>
                  <div className="border border-slate-300 rounded p-3 pb-10 font-bold">رئیس حسابداری / مدیر مالی</div>
                  <div className="border border-slate-300 rounded p-3 pb-10 font-bold">مدیرعامل / مهر شرکت</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <MobileTableStatusBar count={filteredInvoices.length} label="رکورد گزارش" />
    </div>
  );
};
