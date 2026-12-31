import React from 'react';
import {
  formatMoney,
  INVOICE_TYPE_LABELS,
  numberToPersianWords,
  toPersianDigits,
} from '../../core/domain/accountingData';
import type {
  CompanySettings,
  CurrencyUnit,
  InvoicePaperSize,
  InvoicePrintSettings,
  InvoiceRecord,
  JournalEntry,
} from '../../core/domain/types';

export type ReceiptVoucherKind =
  | 'receipt_in'
  | 'receipt_out'
  | 'transfer'
  | 'journal';

export function classifyJournalReceiptKind(journal: JournalEntry): {
  kind: ReceiptVoucherKind;
  title: string;
} {
  const lines = journal.lineItems ?? [
    {
      accountCode: journal.accountCode,
      accountName: journal.accountName,
      description: journal.description,
      debit: journal.debit,
      credit: journal.credit,
    },
  ];
  const isCashOrBank = (code: string) =>
    code.startsWith('101') || code.startsWith('102') || code.startsWith('103');
  const hasCashDebit = lines.some((l) => isCashOrBank(l.accountCode) && l.debit > 0);
  const hasCashCredit = lines.some((l) => isCashOrBank(l.accountCode) && l.credit > 0);

  if (hasCashDebit && hasCashCredit) {
    return { kind: 'transfer', title: 'رسید انتقال وجه بین حساب‌ها' };
  }
  if (hasCashDebit) {
    return { kind: 'receipt_in', title: 'رسید دریافت وجه' };
  }
  if (hasCashCredit) {
    return { kind: 'receipt_out', title: 'رسید پرداخت وجه' };
  }
  return { kind: 'journal', title: 'رسید / سند حسابداری' };
}

interface ThermalReceiptSheetProps {
  sheetRef: React.RefObject<HTMLDivElement | null>;
  invoice?: InvoiceRecord | null;
  journal?: JournalEntry | null;
  company: CompanySettings;
  invoiceSettings: InvoicePrintSettings;
  currencyUnit: CurrencyUnit;
  paperSize: Extract<InvoicePaperSize, 'thermal_80mm' | 'thermal_58mm'>;
  watermarkText?: string;
}

export const ThermalReceiptSheet: React.FC<ThermalReceiptSheetProps> = ({
  sheetRef,
  invoice,
  journal,
  company,
  invoiceSettings,
  currencyUnit,
  paperSize,
  watermarkText = '',
}) => {
  if (!invoice && !journal) return null;

  const is58 = paperSize === 'thermal_58mm';
  const rollWidthMm = is58 ? 58 : 80;
  const contentWidthMm = is58 ? 48 : 72;
  const baseFontSize = is58 ? '9.5px' : '10.5px';
  const receiptMeta = journal ? classifyJournalReceiptKind(journal) : null;

  const journalLines = journal
    ? journal.lineItems ?? [
        {
          accountCode: journal.accountCode,
          accountName: journal.accountName,
          description: journal.description,
          debit: journal.debit,
          credit: journal.credit,
        },
      ]
    : [];

  return (
    <div
      ref={sheetRef}
      dir="rtl"
      data-thermal-size={is58 ? '58mm' : '80mm'}
      style={{
        width: `${rollWidthMm}mm`,
        maxWidth: '100%',
        padding: is58 ? '3mm 4mm' : '4mm 4mm',
        fontFamily: 'Vazirmatn, Tahoma, sans-serif',
        fontSize: baseFontSize,
      }}
      className="print-sheet bh-thermal-sheet relative bg-white text-black rounded-lg shadow-xl border border-slate-300 mx-auto leading-snug print:shadow-none print:border-0 print:rounded-none"
    >
      {watermarkText.trim() && (
        <div className="text-center font-extrabold border border-dashed border-black py-0.5 mb-2 text-[10px]">
          *** {watermarkText.trim()} ***
        </div>
      )}

      {/* Header */}
      <div className="text-center border-b border-dashed border-black pb-2 mb-2" style={{ maxWidth: `${contentWidthMm}mm`, marginInline: 'auto' }}>
        {invoiceSettings.logoDataUrl && (
          <img
            src={invoiceSettings.logoDataUrl}
            alt="لوگو"
            className="mx-auto mb-1 object-contain grayscale"
            style={{ maxHeight: is58 ? '28px' : '36px' }}
          />
        )}
        <div className={`font-extrabold ${is58 ? 'text-[11.5px]' : 'text-[13px]'}`}>
          {company.companyName}
        </div>
        {(invoiceSettings.sellerPhone || company.phone) && (
          <div className="text-[9px] mt-0.5">
            تلفن: <span dir="ltr" className="font-mono">{toPersianDigits(invoiceSettings.sellerPhone || company.phone)}</span>
          </div>
        )}
        {!is58 && (invoiceSettings.sellerAddress || company.address) && (
          <div className="text-[8.5px] mt-0.5 break-words">
            {invoiceSettings.sellerAddress || company.address}
          </div>
        )}
        <div className="mt-1.5 inline-block border border-black px-2 py-0.5 font-bold text-[10px]">
          {invoice
            ? invoiceSettings.customTitle || INVOICE_TYPE_LABELS[invoice.invoiceType]
            : receiptMeta?.title}
        </div>
      </div>

      {/* Document Meta */}
      <div className="border-b border-dashed border-black pb-1.5 mb-2 space-y-0.5 text-[9.5px]">
        <div className="flex justify-between gap-2">
          <span>شماره:</span>
          <span className="font-mono font-bold" dir="ltr">
            {invoice ? invoice.invoiceNumber : journal?.docNumber}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span>تاریخ:</span>
          <span className="tabular-nums">{invoice ? toPersianDigits(invoice.date) : toPersianDigits(journal?.date ?? '')}</span>
        </div>
        {invoice && (
          <>
            <div className="flex justify-between gap-2">
              <span>مشتری:</span>
              <span className="font-bold text-end break-words max-w-[68%]">{invoice.partyName}</span>
            </div>
            {invoice.partyPhone && (
              <div className="flex justify-between gap-2">
                <span>تلفن مشتری:</span>
                <span className="font-mono" dir="ltr">{invoice.partyPhone}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span>شرایط:</span>
              <span className="text-end">{invoice.paymentTerms}</span>
            </div>
          </>
        )}
        {journal && (
          <div className="flex justify-between gap-2">
            <span>وضعیت:</span>
            <span className="font-bold">{journal.status}</span>
          </div>
        )}
      </div>

      {/* Body: Invoice Items OR Receipt/Payment Lines */}
      {invoice ? (
        <>
          <div className="border-b border-dashed border-black pb-1 mb-1.5 flex justify-between font-bold text-[9px]">
            <span>شرح کالا / تعداد × فی</span>
            <span>مبلغ ({currencyUnit === 'IRT' ? 'تومان' : 'ریال'})</span>
          </div>
          <div className="space-y-1.5 border-b border-dashed border-black pb-2 mb-2">
            {invoice.items.map((item, idx) => (
              <div key={item.id} className="break-inside-avoid border-b border-dotted border-black/40 last:border-b-0 pb-1 last:pb-0">
                <div className="font-semibold break-words">
                  {toPersianDigits(idx + 1)}. {item.productName}
                </div>
                <div className="flex justify-between items-baseline gap-1 mt-0.5 tabular-nums text-[9px]">
                  <span>
                    {toPersianDigits(item.quantity)} {item.unit} × {formatMoney(item.unitPrice, currencyUnit, false)}
                    {item.discountPct > 0 ? ` (تخفیف ${toPersianDigits(item.discountPct)}٪)` : ''}
                  </span>
                  <span className="font-bold whitespace-nowrap">
                    {formatMoney(item.lineTotal, currencyUnit, false)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-0.5 border-b border-dashed border-black pb-2 mb-2 tabular-nums">
            <div className="flex justify-between">
              <span>جمع اقلام:</span>
              <span>{formatMoney(invoice.subtotal, currencyUnit, false)}</span>
            </div>
            {invoice.discountAmount > 0 && (
              <div className="flex justify-between">
                <span>تخفیف:</span>
                <span>{formatMoney(invoice.discountAmount, currencyUnit, false)}</span>
              </div>
            )}
            {invoice.vatAmount > 0 && (
              <div className="flex justify-between">
                <span>مالیات ارزش افزوده:</span>
                <span>{formatMoney(invoice.vatAmount, currencyUnit, false)}</span>
              </div>
            )}
            <div className={`flex justify-between font-extrabold pt-1 mt-1 border-t border-black ${is58 ? 'text-[11px]' : 'text-[12px]'}`}>
              <span>قابل پرداخت:</span>
              <span>{formatMoney(invoice.amount, currencyUnit)}</span>
            </div>
            {invoice.creditAmount > 0 && (
              <div className="flex justify-between text-[9px] pt-0.5">
                <span>مانده نسیه / باز:</span>
                <span className="font-bold">{formatMoney(invoice.creditAmount, currencyUnit)}</span>
              </div>
            )}
            {invoice.creditAmount === 0 && (
              <div className="text-center font-bold text-[9.5px] pt-1">
                [ تسویه کامل ]
              </div>
            )}
          </div>

          {invoiceSettings.showAmountInWords && (
            <div className="text-[8.5px] border-b border-dashed border-black pb-1.5 mb-2 break-words">
              <strong>به حروف:</strong> {numberToPersianWords(invoice.amount, currencyUnit)}
            </div>
          )}
        </>
      ) : journal ? (
        <>
          <div className="border-b border-dashed border-black pb-1.5 mb-2 text-[9.5px] break-words">
            <strong>شرح:</strong> {journal.description}
          </div>

          <div className="space-y-1.5 border-b border-dashed border-black pb-2 mb-2">
            {journalLines.map((line, idx) => (
              <div key={idx} className="break-inside-avoid border-b border-dotted border-black/40 last:border-b-0 pb-1 last:pb-0">
                <div className="font-semibold break-words">
                  {line.accountName} <span className="font-mono text-[8.5px]">({line.accountCode})</span>
                </div>
                {line.description && line.description !== journal.description && (
                  <div className="text-[8.5px] opacity-90 break-words">{line.description}</div>
                )}
                <div className="flex justify-between tabular-nums text-[9px] mt-0.5">
                  <span>{line.debit > 0 ? 'بدهکار' : 'بستانکار'}</span>
                  <span className="font-bold">
                    {formatMoney(line.debit > 0 ? line.debit : line.credit, currencyUnit)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className={`flex justify-between font-extrabold border-b border-black pb-1.5 mb-1.5 tabular-nums ${is58 ? 'text-[11px]' : 'text-[12px]'}`}>
            <span>مبلغ کل رسید:</span>
            <span>{formatMoney(Math.max(journal.debit, journal.credit), currencyUnit)}</span>
          </div>

          <div className="text-[8.5px] border-b border-dashed border-black pb-2 mb-2 break-words">
            <strong>به حروف:</strong> {numberToPersianWords(Math.max(journal.debit, journal.credit), currencyUnit)}
          </div>

          <div className="grid grid-cols-2 gap-3 text-center text-[8.5px] pt-2 pb-1 break-inside-avoid">
            <div className="border-t border-dotted border-black pt-1">
              {receiptMeta?.kind === 'receipt_in' ? 'امضای دریافت‌کننده' : 'امضای صندوق‌دار'}
            </div>
            <div className="border-t border-dotted border-black pt-1">
              {receiptMeta?.kind === 'receipt_in' ? 'امضای پرداخت‌کننده' : 'امضای گیرنده'}
            </div>
          </div>
        </>
      ) : null}

      {/* Footer */}
      <div className="text-center text-[8.5px] pt-1 space-y-0.5">
        {invoice && invoiceSettings.footerTerms && (
          <div className="break-words">{invoiceSettings.footerTerms}</div>
        )}
        <div className="font-semibold">
          {invoice ? 'با تشکر از خرید شما' : 'این رسید جهت ثبت و بایگانی مالی صادر شده است'}
        </div>
        {!is58 && company.economicCode && (
          <div className="font-mono text-[8px]">کد اقتصادی: {toPersianDigits(company.economicCode)}</div>
        )}
      </div>
    </div>
  );
};
