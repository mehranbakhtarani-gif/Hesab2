import React, { useMemo, useState } from 'react';
import { Icon } from '../Icon';
import { HoldToConfirmButton } from '../MotionPrimitives';
import {
  buildLowStockRequisitionItems,
  scoreSupplierQuotes,
  type ProcurementStoreState,
  type PurchaseLineItem,
  type PurchaseOrderRecord,
  type PurchaseRequisition,
  type ScoredSupplierQuote,
  type SupplierQuote,
} from '../../../core/services/crmAndProcurementEngine';
import { formatCompactRial, getTodayShamsi, toPersianDigits } from '../../../core/domain/accountingData';
import type { CurrencyUnit, InventoryItem, PartyRecord } from '../../../core/domain/types';

interface ProcurementRfqPanelProps {
  state: ProcurementStoreState;
  onUpdateState: (next: ProcurementStoreState) => void;
  inventory: InventoryItem[];
  parties: PartyRecord[];
  currencyUnit: CurrencyUnit;
  onNotify: (msg: string) => void;
  onAwardedPo?: () => void;
}

export const ProcurementRfqPanel: React.FC<ProcurementRfqPanelProps> = ({
  state,
  onUpdateState,
  inventory,
  parties,
  currencyUnit,
  onNotify,
  onAwardedPo,
}) => {
  const today = getTodayShamsi();
  const [selectedPrId, setSelectedPrId] = useState<string | null>(state.requisitions[0]?.id ?? null);
  const [department, setDepartment] = useState('واحد انبار و تولید');
  const [neededDate, setNeededDate] = useState(today);
  const [prNotes, setPrNotes] = useState('');
  const [draftItems, setDraftItems] = useState<PurchaseLineItem[]>([
    { sku: '', productName: '', qty: 10, unit: 'واحد' },
  ]);

  const [quoteSupplier, setQuoteSupplier] = useState('');
  const [quotePrice, setQuotePrice] = useState('');
  const [quoteFreight, setQuoteFreight] = useState('0');
  const [quoteDays, setQuoteDays] = useState('5');
  const [quotePayDays, setQuotePayDays] = useState('30');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [exporting, setExporting] = useState(false);

  const suppliers = useMemo(
    () => parties.filter((p) => p.partyType === 'vendor' || p.partyType === 'both'),
    [parties]
  );

  const lowStockCount = useMemo(() => buildLowStockRequisitionItems(inventory).length, [inventory]);

  const activePr = state.requisitions.find((r) => r.id === selectedPrId) ?? state.requisitions[0] ?? null;

  const activeQuotesScored: ScoredSupplierQuote[] = useMemo(() => {
    if (!activePr) return [];
    const raw = state.quotes.filter((q) => q.prId === activePr.id);
    return scoreSupplierQuotes(raw);
  }, [activePr, state.quotes]);

  const handleLoadLowStock = () => {
    const items = buildLowStockRequisitionItems(inventory);
    if (items.length === 0) {
      onNotify('هیچ کالایی در حال حاضر زیر نقطه سفارش انبار نیست.');
      return;
    }
    setDraftItems(items);
    onNotify(`${toPersianDigits(items.length)} کالای زیر نقطه سفارش از انبار بارگذاری شد.`);
  };

  const handleCreatePr = (e: React.FormEvent) => {
    e.preventDefault();
    const valid = draftItems.filter((i) => i.productName.trim() && Number(i.qty) > 0);
    if (valid.length === 0) {
      onNotify('حداقل یک ردیف کالا با مقدار معتبر وارد کنید.');
      return;
    }
    const pr: PurchaseRequisition = {
      id: `pr-${Date.now()}`,
      prNumber: `PR-${toPersianDigits(1000 + state.requisitions.length + 1)}`,
      date: today,
      neededDate: neededDate.trim() || today,
      department: department.trim() || 'واحد خرید',
      notes: prNotes.trim(),
      status: 'باز',
      items: valid.map((i) => ({ ...i, qty: Number(i.qty) || 1 })),
    };
    onUpdateState({
      ...state,
      requisitions: [pr, ...state.requisitions],
    });
    setSelectedPrId(pr.id);
    setPrNotes('');
    setDraftItems([{ sku: '', productName: '', qty: 10, unit: 'واحد' }]);
    onNotify(`درخواست خرید ${pr.prNumber} ثبت شد.`);
  };

  const handleAddQuote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePr) return;
    const priceNum = Math.max(0, Math.round(Number(quotePrice) || 0));
    if (!quoteSupplier.trim() || priceNum <= 0) {
      onNotify('نام تامین‌کننده و مبلغ پیشنهادی معتبر الزامی است.');
      return;
    }
    const matched = parties.find((p) => p.name.trim() === quoteSupplier.trim());
    const q: SupplierQuote = {
      id: `qt-${Date.now()}`,
      prId: activePr.id,
      supplierName: quoteSupplier.trim(),
      supplierCode: matched?.code,
      totalPriceIrr: priceNum,
      freightIrr: Math.max(0, Math.round(Number(quoteFreight) || 0)),
      deliveryDays: Math.max(0, Math.round(Number(quoteDays) || 0)),
      paymentTermsDays: Math.max(0, Math.round(Number(quotePayDays) || 0)),
      notes: quoteNotes.trim(),
      createdAt: today,
    };
    const nextReqs = state.requisitions.map((r) =>
      r.id === activePr.id && r.status === 'باز' ? { ...r, status: 'در حال استعلام' as const } : r
    );
    onUpdateState({
      ...state,
      requisitions: nextReqs,
      quotes: [...state.quotes, q],
    });
    setQuoteSupplier('');
    setQuotePrice('');
    setQuoteFreight('0');
    setQuoteNotes('');
    onNotify(`پیشنهاد قیمت «${q.supplierName}» به ماتریس مقایسه اضافه شد.`);
  };

  const handleAwardQuote = (quote: ScoredSupplierQuote) => {
    if (!activePr) return;
    const po: PurchaseOrderRecord = {
      id: `po-${Date.now()}`,
      poNumber: `PO-${toPersianDigits(2000 + state.purchaseOrders.length + 1)}`,
      prId: activePr.id,
      prNumber: activePr.prNumber,
      quoteId: quote.id,
      date: today,
      expectedDeliveryDate: activePr.neededDate || today,
      supplierName: quote.supplierName,
      supplierCode: quote.supplierCode,
      items: activePr.items,
      agreedTotalIrr: quote.totalPriceIrr,
      freightIrr: quote.freightIrr,
      paymentTermsDays: quote.paymentTermsDays,
      status: 'صادرشده',
      notes: `برنده استعلام ${activePr.prNumber} با امتیاز ترکیبی ${quote.compositeScore}`,
    };
    onUpdateState({
      ...state,
      requisitions: state.requisitions.map((r) =>
        r.id === activePr.id ? { ...r, status: 'تبدیل به سفارش' } : r
      ),
      purchaseOrders: [po, ...state.purchaseOrders],
    });
    onNotify(`سفارش خرید ${po.poNumber} برای «${po.supplierName}» صادر شد.`);
    if (onAwardedPo) onAwardedPo();
  };

  const handleExportRfqXlsx = async () => {
    if (!activePr || activeQuotesScored.length === 0) return;
    setExporting(true);
    try {
      const { default: writeXlsxFile } = await import('write-excel-file/universal');
      const header = [
        { value: 'تامین‌کننده', fontWeight: 'bold' as const },
        { value: 'مبلغ پیشنهاد', fontWeight: 'bold' as const },
        { value: 'کرایه حمل', fontWeight: 'bold' as const },
        { value: 'بهای تمام‌شده', fontWeight: 'bold' as const },
        { value: 'زمان تحویل (روز)', fontWeight: 'bold' as const },
        { value: 'مهلت پرداخت (روز)', fontWeight: 'bold' as const },
        { value: 'امتیاز کل (از ۱۰۰)', fontWeight: 'bold' as const },
      ];
      const rows = activeQuotesScored.map((q) => [
        { value: q.supplierName },
        { value: currencyUnit === 'IRT' ? Math.round(q.totalPriceIrr / 10) : q.totalPriceIrr },
        { value: currencyUnit === 'IRT' ? Math.round(q.freightIrr / 10) : q.freightIrr },
        { value: currencyUnit === 'IRT' ? Math.round(q.landedTotalIrr / 10) : q.landedTotalIrr },
        { value: q.deliveryDays },
        { value: q.paymentTermsDays },
        { value: q.compositeScore },
      ]);
      const blob = await writeXlsxFile([
        {
          sheet: `RFQ ${activePr.prNumber}`.slice(0, 28),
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
      a.download = `rfq-matrix-${activePr.prNumber}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('فایل اکسل ماتریس مقایسه استعلام دریافت شد.');
    } catch {
      onNotify('خطا در ساخت فایل اکسل ماتریس مقایسه.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Create PR Card */}
      <article className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-title text-[14px] font-bold">ثبت درخواست خرید داخلی (PR)</h2>
            <p className="text-[11.5px] text-light-on-surface-variant">
              اقلام مورد نیاز را وارد کنید یا کالاهای زیر نقطه سفارش انبار ({toPersianDigits(lowStockCount)} کالا) را یک‌جا بارگذاری کنید.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLoadLowStock}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30 text-[11.5px] font-semibold cursor-pointer"
          >
            <Icon name="inventory" className="w-4 h-4" />
            بارگذاری کالاهای زیر نقطه سفارش ({toPersianDigits(lowStockCount)})
          </button>
        </div>

        <form onSubmit={handleCreatePr} className="flex flex-col gap-3 text-[12px]">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="واحد متقاضی..."
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <input
              type="text"
              dir="ltr"
              value={neededDate}
              onChange={(e) => setNeededDate(e.target.value)}
              placeholder="تاریخ نیاز (1404/10/20)"
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
            <input
              type="text"
              value={prNotes}
              onChange={(e) => setPrNotes(e.target.value)}
              placeholder="توضیحات درخواست خرید..."
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
          </div>

          <div className="flex flex-col gap-2">
            {draftItems.map((item, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  value={item.productName}
                  onChange={(e) => {
                    const next = [...draftItems];
                    next[idx] = { ...next[idx], productName: e.target.value };
                    setDraftItems(next);
                  }}
                  placeholder="نام کالا یا ماده اولیه..."
                  className="col-span-5 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={item.sku}
                  onChange={(e) => {
                    const next = [...draftItems];
                    next[idx] = { ...next[idx], sku: e.target.value };
                    setDraftItems(next);
                  }}
                  placeholder="SKU"
                  className="col-span-2 px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
                <input
                  type="number"
                  min={1}
                  dir="ltr"
                  value={item.qty}
                  onChange={(e) => {
                    const next = [...draftItems];
                    next[idx] = { ...next[idx], qty: Number(e.target.value) || 0 };
                    setDraftItems(next);
                  }}
                  className="col-span-2 px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono tabular-nums"
                />
                <input
                  type="text"
                  value={item.unit}
                  onChange={(e) => {
                    const next = [...draftItems];
                    next[idx] = { ...next[idx], unit: e.target.value };
                    setDraftItems(next);
                  }}
                  placeholder="واحد"
                  className="col-span-2 px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <button
                  type="button"
                  onClick={() =>
                    setDraftItems(draftItems.length > 1 ? draftItems.filter((_, i) => i !== idx) : draftItems)
                  }
                  aria-label="حذف ردیف"
                  className="col-span-1 text-rose-600 cursor-pointer flex justify-center"
                >
                  <Icon name="close" className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setDraftItems([...draftItems, { sku: '', productName: '', qty: 1, unit: 'واحد' }])}
              className="text-[11.5px] font-semibold text-light-primary cursor-pointer"
            >
              + افزودن ردیف کالا
            </button>
            <button type="submit" className="bh-btn-primary px-4 py-1.5 rounded-xl font-bold cursor-pointer">
              ثبت درخواست خرید
            </button>
          </div>
        </form>
      </article>

      {/* PR List + RFQ Comparison Matrix */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        <article className="xl:col-span-4 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-col gap-3">
          <h2 className="font-title text-[14px] font-bold">
            درخواست‌های خرید ({toPersianDigits(state.requisitions.length)})
          </h2>
          {state.requisitions.length === 0 ? (
            <div className="text-[12px] text-light-on-surface-variant py-6 text-center">
              هنوز درخواست خریدی ثبت نشده است.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {state.requisitions.map((pr) => {
                const quoteCount = state.quotes.filter((q) => q.prId === pr.id).length;
                const active = activePr?.id === pr.id;
                return (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => setSelectedPrId(pr.id)}
                    className={`text-right w-full rounded-xl border p-3 cursor-pointer flex flex-col gap-1 text-[11.5px] ${
                      active
                        ? 'border-light-primary bg-light-primary/5 dark:bg-dark-primary-container/15'
                        : 'border-light-outline-variant/80 bg-light-surface-container-low/40 dark:bg-dark-surface-container/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold">{pr.prNumber}</span>
                      <span className="text-light-on-surface-variant tabular-nums">{pr.date}</span>
                    </div>
                    <div className="text-light-on-surface-variant">
                      {pr.department} · {toPersianDigits(pr.items.length)} ردیف · {toPersianDigits(quoteCount)} استعلام
                    </div>
                    <div className="font-semibold text-light-primary">{pr.status}</div>
                  </button>
                );
              })}
            </div>
          )}
        </article>

        <article className="xl:col-span-8 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-col gap-3">
          {!activePr ? (
            <div className="py-10 text-center text-[12px] text-light-on-surface-variant">
              یک درخواست خرید را برای ثبت استعلام و مشاهده ماتریس مقایسه تامین‌کنندگان انتخاب کنید.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant">
                <div>
                  <h2 className="font-title text-[14px] font-bold">
                    ماتریس مقایسه استعلام قیمت — {activePr.prNumber}
                  </h2>
                  <div className="text-[11.5px] text-light-on-surface-variant">
                    {activePr.items.map((i) => `${i.productName} (${toPersianDigits(i.qty)} ${i.unit})`).join(' · ')}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {activePr.status !== 'تبدیل به سفارش' && (
                    <HoldToConfirmButton
                      label="حذف PR"
                      holdLabel="نگه دارید..."
                      icon="delete"
                      tone="danger"
                      onConfirm={() => {
                        const remaining = state.requisitions.filter((r) => r.id !== activePr.id);
                        onUpdateState({
                          ...state,
                          requisitions: remaining,
                          quotes: state.quotes.filter((q) => q.prId !== activePr.id),
                        });
                        setSelectedPrId(remaining[0]?.id ?? null);
                        onNotify(`درخواست خرید ${activePr.prNumber} حذف شد.`);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold"
                    />
                  )}
                  <button
                    type="button"
                    disabled={activeQuotesScored.length === 0 || exporting}
                    onClick={handleExportRfqXlsx}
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

              {activePr.status !== 'تبدیل به سفارش' && (
                <form onSubmit={handleAddQuote} className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-[11.5px] items-end">
                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="font-semibold">تامین‌کننده</span>
                    <input
                      list="rfq-suppliers-list"
                      required
                      value={quoteSupplier}
                      onChange={(e) => setQuoteSupplier(e.target.value)}
                      placeholder="نام تامین‌کننده..."
                      className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
                    />
                    <datalist id="rfq-suppliers-list">
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.name} />
                      ))}
                    </datalist>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">مبلغ کل (ریال)</span>
                    <input
                      type="number"
                      required
                      dir="ltr"
                      value={quotePrice}
                      onChange={(e) => setQuotePrice(e.target.value)}
                      className="px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">کرایه حمل</span>
                    <input
                      type="number"
                      dir="ltr"
                      value={quoteFreight}
                      onChange={(e) => setQuoteFreight(e.target.value)}
                      className="px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">تحویل / تسویه (روز)</span>
                    <div className="flex gap-1">
                      <input
                        type="number"
                        dir="ltr"
                        title="زمان تحویل (روز)"
                        value={quoteDays}
                        onChange={(e) => setQuoteDays(e.target.value)}
                        className="w-1/2 px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono tabular-nums"
                      />
                      <input
                        type="number"
                        dir="ltr"
                        title="مهلت پرداخت (روز)"
                        value={quotePayDays}
                        onChange={(e) => setQuotePayDays(e.target.value)}
                        className="w-1/2 px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono tabular-nums"
                      />
                    </div>
                  </label>
                  <button
                    type="submit"
                    className="bh-btn-primary py-1.5 px-3 rounded-lg font-bold cursor-pointer h-[34px]"
                  >
                    ثبت پیشنهاد
                  </button>
                </form>
              )}

              {activeQuotesScored.length === 0 ? (
                <div className="py-8 text-center text-[12px] text-light-on-surface-variant">
                  پیشنهاد قیمت تامین‌کنندگان را ثبت کنید تا سیستم بهترین گزینه را بر اساس بهای تمام‌شده (۵۵٪)، زمان تحویل (۲۵٪) و شرایط تسویه (۲۰٪) رتبه‌بندی کند.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-right border-collapse text-[12px]">
                    <thead>
                      <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                        <th className="py-2 px-2 font-bold">تامین‌کننده</th>
                        <th className="py-2 px-2 text-end font-bold">بهای تمام‌شده</th>
                        <th className="py-2 px-2 text-center font-bold">تحویل</th>
                        <th className="py-2 px-2 text-center font-bold">تسویه</th>
                        <th className="py-2 px-2 text-center font-bold">امتیاز ترکیبی</th>
                        <th className="py-2 px-2 text-end font-bold">اقدام</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant/60">
                      {activeQuotesScored.map((q) => (
                        <tr
                          key={q.id}
                          className={q.isBestOverall ? 'bg-emerald-500/5 dark:bg-emerald-500/10' : ''}
                        >
                          <td className="py-2.5 px-2">
                            <div className="font-bold">{q.supplierName}</div>
                            <div className="text-[10.5px] text-light-on-surface-variant">
                              {[
                                q.isBestOverall ? 'بهترین گزینه ترکیبی' : '',
                                q.isBestPrice ? 'کمترین قیمت' : '',
                                q.isFastest ? 'سریع‌ترین تحویل' : '',
                              ]
                                .filter(Boolean)
                                .join(' · ') || 'پیشنهاد ثبت‌شده'}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-end tabular-nums font-bold sensitive-money">
                            {formatCompactRial(q.landedTotalIrr, currencyUnit)}
                          </td>
                          <td className="py-2.5 px-2 text-center tabular-nums">
                            {toPersianDigits(q.deliveryDays)} روز
                          </td>
                          <td className="py-2.5 px-2 text-center tabular-nums">
                            {toPersianDigits(q.paymentTermsDays)} روز
                          </td>
                          <td className="py-2.5 px-2 text-center tabular-nums font-bold text-emerald-700 dark:text-emerald-300">
                            {toPersianDigits(q.compositeScore)} / ۱۰۰
                          </td>
                          <td className="py-2.5 px-2 text-end">
                            {activePr.status !== 'تبدیل به سفارش' ? (
                              <div className="inline-flex items-center gap-1.5 justify-end">
                                <button
                                  type="button"
                                  onClick={() => handleAwardQuote(q)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  انتخاب برنده و صدور PO
                                </button>
                                <HoldToConfirmButton
                                  label="حذف"
                                  holdLabel="نگه دارید..."
                                  icon="delete"
                                  tone="danger"
                                  title={`حذف پیشنهاد ${q.supplierName}`}
                                  onConfirm={() => {
                                    onUpdateState({
                                      ...state,
                                      quotes: state.quotes.filter((x) => x.id !== q.id),
                                    });
                                    onNotify(`پیشنهاد قیمت «${q.supplierName}» حذف شد.`);
                                  }}
                                  className="px-2 py-1 rounded-lg text-[11px] font-semibold"
                                />
                              </div>
                            ) : (
                              <span className="text-[11px] text-light-on-surface-variant">سفارش صادر شده</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </article>
      </div>
    </div>
  );
};
