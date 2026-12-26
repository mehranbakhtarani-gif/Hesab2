import React from 'react';
import {
  formatMoney,
  INVOICE_TYPE_LABELS,
  numberToPersianWords,
  toPersianDigits,
} from '../../core/domain/accountingData';
import {
  CompanySettings,
  CurrencyUnit,
  InvoiceColumnKey,
  InvoicePaperSize,
  InvoicePrintSettings,
  InvoiceRecord,
  JournalEntry,
} from '../../core/domain/types';

export const PRINT_ACCENT_CLASSES: Record<
  InvoicePrintSettings['accentColor'],
  { headerBg: string; border: string; badge: string }
> = {
  rose: { headerBg: 'bg-[#B50C08] text-white', border: 'border-[#B50C08]', badge: 'bg-rose-50 text-rose-900' },
  teal: { headerBg: 'bg-teal-800 text-white', border: 'border-teal-700', badge: 'bg-teal-50 text-teal-900' },
  navy: { headerBg: 'bg-blue-950 text-white', border: 'border-blue-900', badge: 'bg-blue-50 text-blue-950' },
  emerald: { headerBg: 'bg-emerald-800 text-white', border: 'border-emerald-700', badge: 'bg-emerald-50 text-emerald-900' },
  slate: { headerBg: 'bg-slate-900 text-white', border: 'border-slate-900', badge: 'bg-slate-100 text-slate-900' },
};

interface PrintableDocumentSheetProps {
  sheetRef: React.RefObject<HTMLDivElement | null>;
  invoice?: InvoiceRecord | null;
  journal?: JournalEntry | null;
  company: CompanySettings;
  invoiceSettings: InvoicePrintSettings;
  currencyUnit: CurrencyUnit;
  paperSize?: InvoicePaperSize;
  orientation?: 'portrait' | 'landscape';
  watermarkText?: string;
  watermarkOpacity?: number;
  showStampSvg?: boolean;
  stampDataUrl?: string;
  signatureDataUrl?: string;
}

export const PrintableDocumentSheet: React.FC<PrintableDocumentSheetProps> = ({
  sheetRef,
  invoice,
  journal,
  company,
  invoiceSettings,
  currencyUnit,
  paperSize = invoiceSettings.paperSize,
  orientation = 'portrait',
  watermarkText = '',
  watermarkOpacity = 14,
  showStampSvg = true,
  stampDataUrl = '',
  signatureDataUrl = '',
}) => {
  if (!invoice && !journal) return null;

  const accent = PRINT_ACCENT_CLASSES[invoiceSettings.accentColor] ?? PRINT_ACCENT_CLASSES.rose;
  const visibleColumns = invoiceSettings.columnOrder.filter((col) => {
    if (!col.visible) return false;
    if (col.key === 'carton' && invoiceSettings.unitDisplayMode === '1_unit') return false;
    if (col.key === 'bobbin' && invoiceSettings.unitDisplayMode !== '3_units') return false;
    return true;
  });

  const sheetWidthClass =
    paperSize === 'thermal_58mm'
      ? 'max-w-[280px]'
      : paperSize === 'thermal_80mm'
      ? 'max-w-[360px]'
      : paperSize === 'A5'
      ? 'max-w-[580px]'
      : orientation === 'landscape'
      ? 'max-w-[1060px]'
      : 'max-w-[820px]';

  const renderCell = (colKey: InvoiceColumnKey, idx: number) => {
    if (!invoice) return null;
    const item = invoice.items[idx];
    if (!item) return null;
    switch (colKey) {
      case 'rowNum':
        return toPersianDigits(idx + 1);
      case 'sku':
        return <span className="font-mono text-[11px]">{item.sku}</span>;
      case 'productName':
        return item.productName;
      case 'lot':
        return <span className="font-mono text-[11px]">{item.lotNumber ?? '-'}</span>;
      case 'carton':
        return item.cartonCount ? `${toPersianDigits(item.cartonCount)} کارتن` : '—';
      case 'bobbin':
        return item.bobbinCount ? `${toPersianDigits(item.bobbinCount)} بوبین` : '—';
      case 'quantity':
        return `${toPersianDigits(item.quantity)} ${item.unit}`;
      case 'unitPrice':
        return formatMoney(item.unitPrice, currencyUnit, false);
      case 'discount':
        return item.discountPct > 0 ? `${toPersianDigits(item.discountPct)}٪` : '—';
      case 'vat':
        return item.vatPct > 0 ? `${toPersianDigits(item.vatPct)}٪` : '۰٪';
      case 'lineTotal':
        return <span className="font-bold">{formatMoney(item.lineTotal, currencyUnit, false)}</span>;
      default:
        return '';
    }
  };

  const fontFamilyStyle =
    invoiceSettings.fontFamily === 'tahoma'
      ? 'Tahoma, Vazirmatn, sans-serif'
      : invoiceSettings.fontFamily === 'naskh'
      ? '"B Nazanin", Vazirmatn, serif'
      : invoiceSettings.fontFamily === 'shabnam'
      ? 'Shabnam, Vazirmatn, sans-serif'
      : invoiceSettings.fontFamily === 'iransans'
      ? 'IRANSans, Vazirmatn, sans-serif'
      : 'Vazirmatn, sans-serif';

  const fontSizeStyle =
    invoiceSettings.fontSizeScale === 'sm'
      ? '11px'
      : invoiceSettings.fontSizeScale === 'lg'
      ? '14px'
      : '12.5px';

  return (
    <div
      ref={sheetRef}
      style={{ fontFamily: fontFamilyStyle, fontSize: fontSizeStyle }}
      className={`print-sheet relative w-full ${sheetWidthClass} bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 p-4 sm:p-8 overflow-hidden`}
      dir="rtl"
    >
      {watermarkText.trim() && (
        <div
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-10"
          style={{ opacity: watermarkOpacity / 100 }}
        >
          <span className="text-[36px] sm:text-[68px] font-black text-slate-800 -rotate-24 tracking-wider border-4 border-slate-800 px-5 sm:px-6 py-2 rounded-2xl text-center">
            {watermarkText}
          </span>
        </div>
      )}

      {/* Sheet Header */}
      <div className={`rounded-lg p-4 mb-4 flex flex-wrap items-center justify-between gap-3 ${accent.headerBg}`}>
        <div className="flex items-center gap-3">
          {invoiceSettings.logoDataUrl && (
            <img
              src={invoiceSettings.logoDataUrl}
              alt="لوگوی شرکت"
              style={{ height: `${invoiceSettings.logoSizePx}px` }}
              className="rounded bg-white/95 p-1 object-contain"
            />
          )}
          <div>
            <h1 className="text-[16px] font-extrabold">{company.companyName}</h1>
            <p className="text-[11px] opacity-90">
              شناسه ملی: {company.nationalId} · کد اقتصادی: {company.economicCode}
            </p>
          </div>
        </div>
        <div className="text-end text-[11px] space-y-0.5">
          <div className="font-bold text-[13px]">
            {invoice ? invoiceSettings.customTitle || INVOICE_TYPE_LABELS[invoice.invoiceType] : 'سند حسابداری روزنامه'}
          </div>
          <div>
            شماره: <span className="font-mono font-bold">{invoice ? invoice.invoiceNumber : journal?.docNumber}</span>
          </div>
          <div>تاریخ صدور: {invoice ? invoice.date : journal?.date}</div>
        </div>
      </div>

      {invoice ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 text-[11.5px]">
            <div className="border border-slate-300 rounded-lg p-3 bg-slate-50/70">
              <div className="font-bold text-slate-800 mb-1">مشخصات فروشنده:</div>
              <div>{company.companyName}</div>
              <div>تلفن: {invoiceSettings.sellerPhone || company.phone}</div>
              <div className="text-slate-600">{invoiceSettings.sellerAddress || company.address}</div>
            </div>
            <div className="border border-slate-300 rounded-lg p-3 bg-slate-50/70">
              <div className="font-bold text-slate-800 mb-1">مشخصات خریدار / طرف‌حساب:</div>
              <div className="font-bold">{invoice.partyName}</div>
              <div>
                کد مشتری: {invoice.partyCode ?? '-'} · شناسه ملی: {invoice.partyNationalId ?? 'ثبت‌نشده'}
              </div>
              <div>
                تلفن: {invoice.partyPhone ?? '-'} · سررسید: {invoice.dueDate}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto mb-4">
            <table className="w-full text-right border-collapse border border-slate-300 text-[11.5px]">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300">
                  {visibleColumns.map((col) => (
                    <th key={col.key} className="p-2 border-e border-slate-300 last:border-e-0 font-bold">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((item, idx) => (
                  <tr key={item.id} className="border-b border-slate-200 break-inside-avoid">
                    {visibleColumns.map((col) => (
                      <td key={col.key} className="p-2 border-e border-slate-200 last:border-e-0 tabular-nums">
                        {renderCell(col.key, idx)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {invoice.items.length > 1 && (
                <tfoot>
                  <tr className="bg-slate-100/90 border-t border-slate-300 font-bold text-[11px]">
                    <td colSpan={visibleColumns.length} className="p-2">
                      خلاصه {toPersianDigits(invoice.items.length)} ردیف کالا · جمع کل مقدار:{' '}
                      <span className="tabular-nums">
                        {toPersianDigits(
                          invoice.items.reduce((s, it) => s + it.quantity, 0).toLocaleString('en-US')
                        )}
                      </span>{' '}
                      · جمع کارتن/عدل:{' '}
                      <span className="tabular-nums">
                        {toPersianDigits(
                          invoice.items.reduce((s, it) => s + (it.cartonCount ?? 0), 0)
                        )}
                      </span>
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 mb-4 items-start break-inside-avoid">
            <div className="sm:col-span-7 border border-slate-300 rounded-lg p-3 text-[11.5px] space-y-1.5 bg-slate-50/60">
              {invoiceSettings.showAmountInWords && (
                <div>
                  <span className="font-bold">مبلغ به حروف: </span>
                  <span>{numberToPersianWords(invoice.amount, currencyUnit)}</span>
                </div>
              )}
              <div>
                <span className="font-bold">شرایط پرداخت: </span>
                <span>{invoice.paymentTerms}</span>
              </div>
              <div>
                <span className="font-bold">حساب بانکی: </span>
                <span>{invoiceSettings.bankInfo || company.bankInfo}</span>
              </div>
              {invoiceSettings.footerTerms && (
                <div className="text-[10.5px] text-slate-600 pt-1 border-t border-slate-200">
                  {invoiceSettings.footerTerms}
                </div>
              )}
            </div>

            <div className="sm:col-span-5 border border-slate-300 rounded-lg p-3 text-[11.5px] space-y-1.5">
              <div className="flex justify-between">
                <span>جمع قبل از تخفیف:</span>
                <span className="tabular-nums">{formatMoney(invoice.subtotal, currencyUnit)}</span>
              </div>
              <div className="flex justify-between">
                <span>تخفیف:</span>
                <span className="tabular-nums">{formatMoney(invoice.discountAmount, currencyUnit)}</span>
              </div>
              <div className="flex justify-between">
                <span>مالیات بر ارزش افزوده:</span>
                <span className="tabular-nums">{formatMoney(invoice.vatAmount, currencyUnit)}</span>
              </div>
              <div className={`flex justify-between pt-1.5 border-t font-extrabold text-[13px] ${accent.border}`}>
                <span>مبلغ قابل پرداخت:</span>
                <span className="tabular-nums">{formatMoney(invoice.amount, currencyUnit)}</span>
              </div>
              {invoiceSettings.showPartyBalance && (
                <div className="flex justify-between text-[11px] text-slate-600">
                  <span>مانده تسویه‌نشده فاکتور:</span>
                  <span className="tabular-nums">{formatMoney(invoice.creditAmount, currencyUnit)}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4 pt-3 border-t border-slate-200 break-inside-avoid">
            {invoiceSettings.showTaxQrBox && (
              <div className="flex items-center gap-2 border border-slate-300 rounded-lg p-2 bg-slate-50">
                <svg className="w-14 h-14 text-slate-900 shrink-0" viewBox="0 0 36 36" aria-label="کد QR سامانه مودیان">
                  <rect x="2" y="2" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" />
                  <rect x="5" y="5" width="4" height="4" fill="currentColor" />
                  <rect x="24" y="2" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" />
                  <rect x="27" y="5" width="4" height="4" fill="currentColor" />
                  <rect x="2" y="24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" />
                  <rect x="5" y="27" width="4" height="4" fill="currentColor" />
                  <path d="M16 4h4v4h-4zm0 8h4v4h-4zm-4 4h4v4h-4zm8 0h4v4h-4zm-4 8h8v4h-8zm10-4h4v8h-4z" fill="currentColor" />
                </svg>
                <div className="text-[10px] space-y-0.5">
                  <div className="font-bold">شناسه یکتای مالیاتی (مودیان)</div>
                  <div className="font-mono">{invoice.moadianTaxId ?? company.moadianMemoryId}</div>
                  <div className="text-slate-500">تایید اصالت صورتحساب الکترونیکی</div>
                </div>
              </div>
            )}

            {invoiceSettings.showSignatures && (
              <div className="flex flex-wrap items-center justify-center sm:justify-end gap-4 sm:gap-6 text-[11px]">
                <div className="text-center">
                  <div className="font-bold mb-1">مهر و امضای فروشنده</div>
                  <div className="h-14 flex items-center justify-center gap-2">
                    {stampDataUrl ? (
                      <img src={stampDataUrl} alt="مهر شرکت" className="h-12 object-contain" />
                    ) : showStampSvg ? (
                      <div className={`px-3 py-1 rounded-full border-2 text-[10px] font-extrabold -rotate-6 ${accent.border}`}>
                        {company.companyName.slice(0, 18)} · تایید شد
                      </div>
                    ) : null}
                    {signatureDataUrl && (
                      <img src={signatureDataUrl} alt="امضا" className="h-10 object-contain" />
                    )}
                  </div>
                </div>
                <div className="text-center">
                  <div className="font-bold mb-1">امضای خریدار / تحویل‌گیرنده</div>
                  <div className="h-14 w-32 border-b border-dashed border-slate-400" />
                </div>
              </div>
            )}
          </div>
        </>
      ) : journal ? (
        <div className="space-y-4 text-[12px]">
          <div className="border border-slate-300 rounded-lg p-3 bg-slate-50 flex flex-wrap justify-between gap-2">
            <div>
              <span className="font-bold">شرح سند: </span>
              {journal.description}
            </div>
            <div>
              <span className="font-bold">وضعیت: </span>
              {journal.status}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-right border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300">
                  <th className="p-2 border-e border-slate-300">کد حساب</th>
                  <th className="p-2 border-e border-slate-300">نام حساب</th>
                  <th className="p-2 border-e border-slate-300">شرح آرتیکل</th>
                  <th className="p-2 border-e border-slate-300 text-end">بدهکار</th>
                  <th className="p-2 text-end">بستانکار</th>
                </tr>
              </thead>
              <tbody>
                {(journal.lineItems ?? [
                  {
                    accountCode: journal.accountCode,
                    accountName: journal.accountName,
                    description: journal.description,
                    debit: journal.debit,
                    credit: journal.credit,
                  },
                ]).map((line, i) => (
                  <tr key={i} className="border-b border-slate-200 break-inside-avoid">
                    <td className="p-2 border-e border-slate-200 font-mono">{line.accountCode}</td>
                    <td className="p-2 border-e border-slate-200">{line.accountName}</td>
                    <td className="p-2 border-e border-slate-200">{line.description}</td>
                    <td className="p-2 border-e border-slate-200 text-end tabular-nums">
                      {line.debit > 0 ? formatMoney(line.debit, currencyUnit, false) : '—'}
                    </td>
                    <td className="p-2 text-end tabular-nums">
                      {line.credit > 0 ? formatMoney(line.credit, currencyUnit, false) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-400 font-extrabold">
                  <td colSpan={3} className="p-2 border-e border-slate-300">
                    جمع کل سند متوازن ({toPersianDigits(journal.lineItems?.length ?? 1)} آرتیکل)
                  </td>
                  <td className="p-2 border-e border-slate-300 text-end tabular-nums">
                    {formatMoney(journal.debit, currencyUnit, false)}
                  </td>
                  <td className="p-2 text-end tabular-nums">
                    {formatMoney(journal.credit, currencyUnit, false)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
};
