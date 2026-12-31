import React, { useMemo, useState } from 'react';
import { Icon } from '../Icon';
import {
  formatReportCell,
  loadCustomReportTemplates,
  REPORT_SOURCE_COLUMNS,
  REPORT_SOURCE_LABELS,
  runCustomReport,
  saveCustomReportTemplates,
  type ReportDataSource,
  type SavedCustomReportTemplate,
} from '../../../core/services/bikaranErpEngine';
import { toPersianDigits } from '../../../core/domain/accountingData';
import type {
  ChequeItem,
  CurrencyUnit,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
} from '../../../core/domain/types';

interface DynamicReportBuilderPanelProps {
  companyName: string;
  fiscalYear: string;
  currencyUnit: CurrencyUnit;
  invoices: InvoiceRecord[];
  journals: JournalEntry[];
  parties: PartyRecord[];
  cheques: ChequeItem[];
  inventory: InventoryItem[];
  onNotify: (msg: string) => void;
}

const SOURCES: ReportDataSource[] = ['invoices', 'journals', 'parties', 'cheques', 'inventory'];

export const DynamicReportBuilderPanel: React.FC<DynamicReportBuilderPanelProps> = ({
  companyName,
  fiscalYear,
  currencyUnit,
  invoices,
  journals,
  parties,
  cheques,
  inventory,
  onNotify,
}) => {
  const [source, setSource] = useState<ReportDataSource>('invoices');
  const [visibleColumns, setVisibleColumns] = useState<string[]>(() =>
    REPORT_SOURCE_COLUMNS.invoices.filter((c) => c.defaultVisible).map((c) => c.key)
  );
  const [query, setQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [statusFilter, setStatusFilter] = useState('همه');
  const [groupBy, setGroupBy] = useState('');
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [templateName, setTemplateName] = useState('');
  const [templates, setTemplates] = useState<SavedCustomReportTemplate[]>(() =>
    loadCustomReportTemplates()
  );
  const [exporting, setExporting] = useState(false);

  const allColumns = REPORT_SOURCE_COLUMNS[source];
  const groupableCols = allColumns.filter((c) => c.groupable);

  const statusOptions = useMemo(() => {
    const base = new Set<string>(['همه']);
    if (source === 'invoices') {
      invoices.forEach((i) => base.add(i.status));
    } else if (source === 'journals') {
      journals.forEach((j) => base.add(j.status));
    } else if (source === 'parties') {
      parties.forEach((p) => base.add(p.status));
    } else if (source === 'cheques') {
      cheques.forEach((c) => base.add(c.status));
    } else {
      base.add('موجودی پایدار');
      base.add('نیاز به سفارش');
    }
    return Array.from(base);
  }, [source, invoices, journals, parties, cheques]);

  const result = useMemo(
    () =>
      runCustomReport({
        source,
        visibleColumns,
        query,
        dateFrom,
        dateTo,
        statusFilter,
        groupBy,
        sortKey,
        sortDir,
        invoices,
        journals,
        parties,
        cheques,
        inventory,
      }),
    [source, visibleColumns, query, dateFrom, dateTo, statusFilter, groupBy, sortKey, sortDir, invoices, journals, parties, cheques, inventory]
  );

  const handleSourceChange = (next: ReportDataSource) => {
    setSource(next);
    setVisibleColumns(REPORT_SOURCE_COLUMNS[next].filter((c) => c.defaultVisible).map((c) => c.key));
    setStatusFilter('همه');
    setGroupBy('');
    setSortKey('');
  };

  const toggleColumn = (key: string) => {
    setVisibleColumns((prev) => {
      if (prev.includes(key)) {
        if (prev.length <= 1) {
          onNotify('حداقل یک ستون باید در گزارش فعال بماند.');
          return prev;
        }
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const handleSaveTemplate = () => {
    const name = templateName.trim();
    if (!name) {
      onNotify('ابتدا یک نام برای قالب گزارش وارد کنید.');
      return;
    }
    const nextItem: SavedCustomReportTemplate = {
      id: `tpl-${Date.now()}`,
      name,
      source,
      visibleColumns,
      query,
      dateFrom,
      dateTo,
      statusFilter,
      groupBy,
      sortKey,
      sortDir,
      updatedAtIso: new Date().toISOString(),
    };
    const nextList = [nextItem, ...templates.filter((t) => t.name !== name)].slice(0, 20);
    setTemplates(nextList);
    saveCustomReportTemplates(nextList);
    setTemplateName('');
    onNotify(`قالب گزارش «${name}» ذخیره شد.`);
  };

  const handleApplyTemplate = (tpl: SavedCustomReportTemplate) => {
    setSource(tpl.source);
    setVisibleColumns(tpl.visibleColumns);
    setQuery(tpl.query);
    setDateFrom(tpl.dateFrom);
    setDateTo(tpl.dateTo);
    setStatusFilter(tpl.statusFilter || 'همه');
    setGroupBy(tpl.groupBy || '');
    setSortKey(tpl.sortKey || '');
    setSortDir(tpl.sortDir || 'desc');
    onNotify(`قالب «${tpl.name}» بارگذاری شد.`);
  };

  const handleDeleteTemplate = (id: string) => {
    const nextList = templates.filter((t) => t.id !== id);
    setTemplates(nextList);
    saveCustomReportTemplates(nextList);
    onNotify('قالب گزارش حذف شد.');
  };

  const handleExportXlsx = async () => {
    if (result.rows.length === 0) {
      onNotify('رکوردی برای خروجی اکسل وجود ندارد.');
      return;
    }
    setExporting(true);
    try {
      const { default: writeXlsxFile } = await import('write-excel-file/universal');
      const headerRow = result.columns.map((c) => ({ value: c.label, fontWeight: 'bold' as const }));
      const dataRows = result.rows.map((r) =>
        result.columns.map((c) => {
          const val = r[c.key];
          if (c.kind === 'money') {
            const num = Number(val) || 0;
            return { value: currencyUnit === 'IRT' ? Math.round(num / 10) : num };
          }
          if (c.kind === 'number') {
            return { value: Number(val) || 0 };
          }
          return { value: String(val ?? '') };
        })
      );
      const totalsRow = result.columns.map((c, idx) => {
        if (idx === 0) return { value: 'جمع کل', fontWeight: 'bold' as const };
        if (c.aggregatable && result.totals[c.key] !== undefined) {
          const num = result.totals[c.key];
          return {
            value: c.kind === 'money' && currencyUnit === 'IRT' ? Math.round(num / 10) : num,
            fontWeight: 'bold' as const,
          };
        }
        return { value: '' };
      });
      const blob = await writeXlsxFile(
        [
          {
            sheet: REPORT_SOURCE_LABELS[source].slice(0, 28),
            data: [headerRow, ...dataRows, totalsRow],
            rightToLeft: true,
          },
        ]
      );
      const ab = await blob.toArrayBuffer();
      const dlBlob = new Blob([ab], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(dlBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `billion-custom-${source}-${fiscalYear}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('فایل اکسل گزارش پویا با موفقیت دانلود شد.');
    } catch {
      onNotify('خطا در تولید فایل اکسل.');
    } finally {
      setExporting(false);
    }
  };

  const handleSortClick = (key: string) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Builder Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start no-print">
        <div className="lg:col-span-8 flex flex-col gap-3">
          {/* Source Selector */}
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  گزارش‌ساز پویا بدون کدنویسی
                </h2>
                <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  منبع داده، ستون‌ها، فیلتر و گروه‌بندی را انتخاب کنید · {toPersianDigits(result.rawCount)} رکورد منطبق
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportXlsx}
                  disabled={exporting || result.rows.length === 0}
                  className="bh-btn-secondary inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl text-[11.5px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Icon name="table_view" className="w-4 h-4" />
                  {exporting ? 'در حال ساخت اکسل...' : 'خروجی اکسل'}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="bh-btn-primary inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl text-[11.5px] font-bold cursor-pointer whitespace-nowrap"
                >
                  <Icon name="print" className="w-4 h-4" />
                  چاپ رسمی
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {SOURCES.map((src) => {
                const active = source === src;
                return (
                  <button
                    key={src}
                    type="button"
                    onClick={() => handleSourceChange(src)}
                    className={`px-3 py-1.5 rounded-xl text-[11.5px] font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-light-primary text-white border-transparent'
                        : 'bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary/50'
                    }`}
                  >
                    {REPORT_SOURCE_LABELS[src]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filters Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-[11.5px]">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجوی زنده..."
              className="lg:col-span-2 px-3 py-2 rounded-xl bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 border border-light-outline-variant dark:border-dark-outline-variant focus:outline-none focus:ring-2 focus:ring-light-primary/40"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-2 rounded-xl bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 border border-light-outline-variant dark:border-dark-outline-variant"
            >
              {statusOptions.map((st) => (
                <option key={st} value={st}>
                  وضعیت: {st}
                </option>
              ))}
            </select>
            <select
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value)}
              className="px-2.5 py-2 rounded-xl bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 border border-light-outline-variant dark:border-dark-outline-variant"
            >
              <option value="">بدون گروه‌بندی</option>
              {groupableCols.map((gc) => (
                <option key={gc.key} value={gc.key}>
                  گروه‌بندی: {gc.label}
                </option>
              ))}
            </select>
            {(source === 'invoices' || source === 'journals' || source === 'cheques') && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  placeholder="از 1404/01/01"
                  dir="ltr"
                  className="w-1/2 px-2 py-2 rounded-xl bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[10.5px]"
                />
                <input
                  type="text"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  placeholder="تا 1404/12/29"
                  dir="ltr"
                  className="w-1/2 px-2 py-2 rounded-xl bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[10.5px]"
                />
              </div>
            )}
          </div>

          {/* Column Picker */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
            <span className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant ms-1">
              ستون‌ها:
            </span>
            {allColumns.map((col) => {
              const active = visibleColumns.includes(col.key);
              return (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => toggleColumn(col.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                    active
                      ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                      : 'border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  {col.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Saved Templates Box */}
        <div className="lg:col-span-4 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/40 dark:bg-dark-surface-container/40 p-4 flex flex-col gap-2.5">
          <div className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
            قالب‌های ذخیره‌شده ({toPersianDigits(templates.length)})
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="نام قالب جدید..."
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white/70 dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[11.5px]"
            />
            <button
              type="button"
              onClick={handleSaveTemplate}
              className="px-3 py-1.5 rounded-lg bg-light-primary text-white text-[11.5px] font-bold cursor-pointer whitespace-nowrap"
            >
              ذخیره
            </button>
          </div>
          {templates.length === 0 ? (
            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
              تنظیمات فعلی را با یک نام دلخواه ذخیره کنید تا در مراجعات بعدی با یک کلیک باز شود.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5 max-h-36 overflow-y-auto">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-white/40 dark:bg-dark-surface-container-low/40 text-[11.5px]"
                >
                  <button
                    type="button"
                    onClick={() => handleApplyTemplate(tpl)}
                    className="text-right min-w-0 flex-1 cursor-pointer hover:text-light-primary"
                  >
                    <div className="font-semibold truncate">{tpl.name}</div>
                    <div className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {REPORT_SOURCE_LABELS[tpl.source]}
                      {tpl.groupBy ? ' · گروه‌بندی‌شده' : ''}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(tpl.id)}
                    aria-label="حذف قالب"
                    className="p-1 text-light-on-surface-variant hover:text-rose-600 cursor-pointer shrink-0"
                  >
                    <Icon name="delete" className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Print Header */}
      <div className="hidden print:block border-b border-slate-300 pb-2 mb-2 text-slate-900">
        <div className="font-bold text-[15px]">{companyName} — گزارش سفارشی {REPORT_SOURCE_LABELS[source]}</div>
        <div className="text-[11px] text-slate-600">
          سال مالی {toPersianDigits(fiscalYear)} · تعداد رکورد: {toPersianDigits(result.rawCount)}
        </div>
      </div>

      {/* Dynamic Output Table */}
      <div className="overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant">
        {result.rows.length === 0 ? (
          <div className="py-10 px-4 text-center text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            هیچ رکوردی با فیلترهای انتخاب‌شده پیدا نشد. فیلترها را تغییر دهید یا جستجو را پاک کنید.
          </div>
        ) : (
          <table className="w-full text-right text-[12px] border-collapse">
            <thead>
              <tr className="bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border-b border-light-outline-variant dark:border-dark-outline-variant text-[11px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {result.columns.map((col) => (
                  <th key={col.key} className="px-3 py-2.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSortClick(col.key)}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-light-on-surface dark:hover:text-dark-on-surface"
                    >
                      <span>{col.label}</span>
                      {sortKey === col.key &&
                        (sortDir === 'asc' ? (
                          <Icon name="arrow_upward" className="w-3 h-3" />
                        ) : (
                          <Icon name="arrow_downward" className="w-3 h-3" />
                        ))}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
              {result.rows.map((row) => (
                <tr
                  key={row.__id}
                  className="hover:bg-light-surface-container-low/45 dark:hover:bg-dark-surface-container/45 transition-colors"
                >
                  {result.columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-3 py-2 whitespace-nowrap ${
                        col.kind === 'money' || col.kind === 'number' || col.kind === 'date'
                          ? 'tabular-nums font-medium sensitive-money'
                          : ''
                      }`}
                    >
                      {formatReportCell(row[col.key], col.kind, currencyUnit)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border-t border-light-outline-variant dark:border-dark-outline-variant font-bold text-[11.5px]">
                {result.columns.map((col, idx) => (
                  <td key={col.key} className="px-3 py-2.5 tabular-nums whitespace-nowrap sensitive-money">
                    {idx === 0
                      ? `جمع کل (${toPersianDigits(result.rows.length)} ردیف)`
                      : col.aggregatable && result.totals[col.key] !== undefined
                      ? formatReportCell(result.totals[col.key], col.kind, currencyUnit)
                      : ''}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        )}
      </div>
    </div>
  );
};
