import React, { useMemo, useState } from 'react';
import { Icon } from '../Icon';
import { HoldToConfirmButton } from '../MotionPrimitives';
import {
  computeSupplierRankings,
  evaluatePoThreeWayMatch,
  type ProcurementStoreState,
  type PurchaseOrderStatus,
} from '../../../core/services/crmAndProcurementEngine';
import { formatCompactRial, getTodayShamsi, toPersianDigits } from '../../../core/domain/accountingData';
import type { CurrencyUnit, InvoiceRecord } from '../../../core/domain/types';

interface PurchaseOrdersAndSuppliersPanelProps {
  state: ProcurementStoreState;
  onUpdateState: (next: ProcurementStoreState) => void;
  invoices: InvoiceRecord[];
  currencyUnit: CurrencyUnit;
  onNotify: (msg: string) => void;
}

function matchToneClass(status: string): string {
  if (status === 'تطبیق کامل') return 'text-emerald-700 dark:text-emerald-300 font-bold';
  if (status === 'اختلاف مبلغ' || status === 'اختلاف تعداد') return 'text-rose-700 dark:text-rose-300 font-bold';
  return 'text-amber-700 dark:text-amber-300 font-semibold';
}

export const PurchaseOrdersAndSuppliersPanel: React.FC<PurchaseOrdersAndSuppliersPanelProps> = ({
  state,
  onUpdateState,
  invoices,
  currencyUnit,
  onNotify,
}) => {
  const today = getTodayShamsi();
  const [exporting, setExporting] = useState(false);

  const purchaseInvoices = useMemo(
    () => invoices.filter((inv) => inv.invoiceType === 'purchase' && inv.status !== 'ابطال‌شده'),
    [invoices]
  );

  const rankings = useMemo(
    () => computeSupplierRankings(state.purchaseOrders, state.quotes, invoices),
    [state.purchaseOrders, state.quotes, invoices]
  );

  const updatePo = (poId: string, patch: Partial<ProcurementStoreState['purchaseOrders'][number]>) => {
    onUpdateState({
      ...state,
      purchaseOrders: state.purchaseOrders.map((po) => (po.id === poId ? { ...po, ...patch } : po)),
    });
  };

  const handleExportSuppliersXlsx = async () => {
    if (rankings.length === 0) return;
    setExporting(true);
    try {
      const { default: writeXlsxFile } = await import('write-excel-file/universal');
      const header = [
        { value: 'تامین‌کننده', fontWeight: 'bold' as const },
        { value: 'تعداد سفارش', fontWeight: 'bold' as const },
        { value: 'درصد تحویل به‌موقع', fontWeight: 'bold' as const },
        { value: 'امتیاز قیمتی', fontWeight: 'bold' as const },
        { value: 'امتیاز کل', fontWeight: 'bold' as const },
        { value: 'رتبه', fontWeight: 'bold' as const },
        { value: 'حجم خرید', fontWeight: 'bold' as const },
      ];
      const rows = rankings.map((r) => [
        { value: r.supplierName },
        { value: r.ordersCount },
        { value: r.onTimePct },
        { value: r.avgPriceScore },
        { value: r.compositeScore },
        { value: r.tier },
        { value: currencyUnit === 'IRT' ? Math.round(r.totalSpendIrr / 10) : r.totalSpendIrr },
      ]);
      const blob = await writeXlsxFile([
        {
          sheet: 'ارزیابی تامین‌کنندگان',
          data: [header, ...rows],
          rightToLeft: true,
        },
      ]);
      const ab = await blob.toArrayBuffer();
      const dlBlob = new Blob([ab], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(dlBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'supplier-rankings.xlsx';
      a.click();
      URL.revokeObjectURL(url);
      onNotify('فایل اکسل ارزیابی تامین‌کنندگان دریافت شد.');
    } catch {
      onNotify('خطا در ساخت فایل اکسل ارزیابی تامین‌کنندگان.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Purchase Orders & 3-Way Match */}
      <article className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant">
          <div>
            <h2 className="font-title text-[14px] font-bold">
              سفارش‌های خرید (PO) و تطبیق سه‌جانبه با فاکتور خرید ({toPersianDigits(state.purchaseOrders.length)})
            </h2>
            <p className="text-[11.5px] text-light-on-surface-variant">
              هر سفارش خرید را به فاکتور خرید ثبت‌شده متصل کنید تا اختلاف مبلغ یا تعداد به‌طور خودکار شناسایی شود.
            </p>
          </div>
        </div>

        {state.purchaseOrders.length === 0 ? (
          <div className="py-8 text-center text-[12px] text-light-on-surface-variant">
            هنوز سفارش خریدی صادر نشده است. از تب «درخواست و استعلام خرید (PR / RFQ)» یک برنده استعلام انتخاب کنید تا سفارش خرید صادر شود.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2 font-bold">شماره PO / مرجع</th>
                  <th className="py-2 px-2 font-bold">تامین‌کننده</th>
                  <th className="py-2 px-2 text-end font-bold">مبلغ مصوب</th>
                  <th className="py-2 px-2 font-bold">اتصال فاکتور خرید</th>
                  <th className="py-2 px-2 font-bold">نتیجه تطبیق سه‌جانبه</th>
                  <th className="py-2 px-2 font-bold">تحویل / وضعیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/60">
                {state.purchaseOrders.map((po) => {
                  const match = evaluatePoThreeWayMatch(po, invoices);
                  return (
                    <tr key={po.id}>
                      <td className="py-2.5 px-2">
                        <div className="font-mono font-bold">{po.poNumber}</div>
                        <div className="text-[10.5px] text-light-on-surface-variant tabular-nums">
                          {po.prNumber ? `از ${po.prNumber} · ` : ''}{po.date}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 font-semibold">{po.supplierName}</td>
                      <td className="py-2.5 px-2 text-end tabular-nums font-bold sensitive-money">
                        {formatCompactRial(match.poTotalIrr, currencyUnit)}
                      </td>
                      <td className="py-2.5 px-2">
                        <select
                          aria-label={`اتصال فاکتور خرید به ${po.poNumber}`}
                          value={po.linkedInvoiceNumber ?? ''}
                          onChange={(e) => {
                            updatePo(po.id, { linkedInvoiceNumber: e.target.value || undefined });
                            onNotify('وضعیت تطبیق سه‌جانبه به‌روزرسانی شد.');
                          }}
                          className="w-full max-w-[180px] px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
                        >
                          <option value="">انتخاب فاکتور خرید...</option>
                          {purchaseInvoices.map((inv) => (
                            <option key={inv.id} value={inv.invoiceNumber}>
                              {inv.invoiceNumber} — {inv.partyName}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className={`text-[11.5px] ${matchToneClass(match.status)}`}>{match.status}</div>
                        <div className="text-[10.5px] text-light-on-surface-variant tabular-nums">
                          {match.status === 'اختلاف مبلغ'
                            ? `اختلاف: ${formatCompactRial(match.amountDiffIrr, currencyUnit)}`
                            : match.messageFa}
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            aria-label={`وضعیت ${po.poNumber}`}
                            value={po.status}
                            onChange={(e) => {
                              const nextSt = e.target.value as PurchaseOrderStatus;
                              updatePo(po.id, {
                                status: nextSt,
                                deliveredDate: nextSt === 'تحویل‌شده' ? today : po.deliveredDate,
                                onTimeDelivery: nextSt === 'تحویل‌شده' ? po.onTimeDelivery ?? true : po.onTimeDelivery,
                              });
                            }}
                            className="px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
                          >
                            <option value="صادرشده">صادرشده</option>
                            <option value="تاییدشده">تاییدشده</option>
                            <option value="تحویل‌شده">تحویل‌شده</option>
                            <option value="لغوشده">لغوشده</option>
                          </select>
                          {po.status === 'تحویل‌شده' && (
                            <button
                              type="button"
                              onClick={() => updatePo(po.id, { onTimeDelivery: !(po.onTimeDelivery !== false) })}
                              className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold cursor-pointer border ${
                                po.onTimeDelivery !== false
                                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                  : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30'
                              }`}
                            >
                              {po.onTimeDelivery !== false ? 'به‌موقع' : 'با تاخیر'}
                            </button>
                          )}
                          {po.status === 'لغوشده' && (
                            <HoldToConfirmButton
                              label="حذف"
                              holdLabel="نگه دارید..."
                              icon="delete"
                              tone="danger"
                              onConfirm={() => {
                                onUpdateState({
                                  ...state,
                                  purchaseOrders: state.purchaseOrders.filter((x) => x.id !== po.id),
                                });
                                onNotify(`سفارش لغوشده ${po.poNumber} حذف شد.`);
                              }}
                              className="px-2 py-1 rounded-lg text-[10.5px] font-semibold"
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {/* Supplier Evaluation Ranking */}
      <article className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant">
          <div>
            <h2 className="font-title text-[14px] font-bold">ارزیابی و رتبه‌بندی خودکار تامین‌کنندگان</h2>
            <p className="text-[11.5px] text-light-on-surface-variant">
              محاسبه از روی به‌موقع بودن تحویل سفارش‌های خرید (۵۰٪) و رقابت قیمتی در استعلام‌ها (۵۰٪).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={rankings.length === 0 || exporting}
              onClick={handleExportSuppliersXlsx}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 text-[11.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              <Icon name="download" className="w-3.5 h-3.5" />
              خروجی اکسل
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-semibold cursor-pointer"
            >
              <Icon name="print" className="w-3.5 h-3.5" />
              چاپ
            </button>
          </div>
        </div>

        {rankings.length === 0 ? (
          <div className="py-6 text-center text-[12px] text-light-on-surface-variant">
            با ثبت استعلام قیمت، سفارش خرید یا فاکتور خرید، رتبه‌بندی تامین‌کنندگان به‌طور خودکار در اینجا محاسبه می‌شود.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2 font-bold">تامین‌کننده</th>
                  <th className="py-2 px-2 text-center font-bold">سفارش / استعلام</th>
                  <th className="py-2 px-2 text-center font-bold">تحویل به‌موقع</th>
                  <th className="py-2 px-2 text-center font-bold">امتیاز قیمتی</th>
                  <th className="py-2 px-2 text-center font-bold">امتیاز کل</th>
                  <th className="py-2 px-2 text-end font-bold">حجم خرید</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/60">
                {rankings.map((r) => (
                  <tr key={r.supplierName}>
                    <td className="py-2.5 px-2">
                      <div className="font-bold">{r.supplierName}</div>
                      <div
                        className={`text-[10.5px] font-semibold ${
                          r.tier === 'برتر'
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : r.tier === 'نیازمند بررسی'
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        سطح: {r.tier}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      {toPersianDigits(r.ordersCount)} / {toPersianDigits(r.quoteCount)}
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">{toPersianDigits(r.onTimePct)}٪</td>
                    <td className="py-2.5 px-2 text-center tabular-nums">{toPersianDigits(r.avgPriceScore)}</td>
                    <td className="py-2.5 px-2 text-center tabular-nums font-bold">{toPersianDigits(r.compositeScore)} / ۱۰۰</td>
                    <td className="py-2.5 px-2 text-end tabular-nums font-bold sensitive-money">
                      {formatCompactRial(r.totalSpendIrr, currencyUnit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </div>
  );
};
