import React, { useState } from 'react';
import { Icon } from '../Icon';
import { formatMoney, toPersianDigits } from '../../../core/domain/accountingData';
import type { CurrencyUnit, InvoiceRecord } from '../../../core/domain/types';

interface InvoiceSummaryCardModalProps {
  invoice: InvoiceRecord | null;
  currencyUnit: CurrencyUnit;
  onClose: () => void;
  onPrint: (inv: InvoiceRecord) => void;
  onNotify: (msg: string) => void;
}

export const InvoiceSummaryCardModal: React.FC<InvoiceSummaryCardModalProps> = ({
  invoice,
  currencyUnit,
  onClose,
  onPrint,
  onNotify,
}) => {
  const [copied, setCopied] = useState(false);

  if (!invoice) return null;

  const summaryText = [
    `خلاصه صورتحساب بیلیون حساب`,
    `شماره: ${invoice.invoiceNumber}`,
    `طرف‌حساب: ${invoice.partyName}`,
    `تاریخ صدور: ${invoice.date} | سررسید: ${invoice.dueDate}`,
    `تعداد اقلام: ${toPersianDigits(invoice.items.length)} ردیف`,
    `مبلغ کل: ${formatMoney(invoice.amount, currencyUnit)}`,
    invoice.creditAmount > 0
      ? `مانده قابل پرداخت: ${formatMoney(invoice.creditAmount, currencyUnit)}`
      : `وضعیت: تسویه شده`,
  ].join('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      onNotify('متن خلاصه صورتحساب برای ارسال کپی شد.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('کپی خودکار در دسترس نیست.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="کارت خلاصه قابل اشتراک صورتحساب"
      onClick={onClose}
      className="no-print fixed inset-0 z-[115] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] rounded-3xl overflow-hidden border border-white/20 bg-light-surface-container-lowest dark:bg-dark-surface-container shadow-2xl bh-dialog-pop"
      >
        {/* Visual Shareable Header Card */}
        <div className="bg-gradient-to-br from-indigo-600 via-sky-600 to-teal-500 text-white p-5 space-y-3 relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="absolute top-3 end-3 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
          >
            <Icon name="close" className="w-[16px] h-[16px]" aria-hidden="true" />
          </button>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-white/18 px-2.5 py-1 rounded-full">
            <Icon name="receipt_long" className="w-[14px] h-[14px]" aria-hidden="true" />
            <span>کارت خلاصه صورتحساب</span>
          </div>
          <div>
            <div className="text-[12px] text-white/80">طرف‌حساب</div>
            <div className="text-[18px] font-bold leading-snug">{invoice.partyName}</div>
          </div>
          <div className="flex items-end justify-between gap-2 pt-2 border-t border-white/20">
            <div>
              <div className="text-[11px] text-white/80">مبلغ کل</div>
              <div className="text-[20px] font-bold tabular-nums sensitive-money">
                {formatMoney(invoice.amount, currencyUnit)}
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-white/20 text-[11px] font-bold">
              {invoice.status}
            </span>
          </div>
        </div>

        {/* Clean Metadata Body */}
        <div className="p-4 space-y-3 text-[12px]">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 border border-light-outline-variant/50 dark:border-dark-outline-variant/50 p-2.5">
              <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">شماره فاکتور</div>
              <div className="font-mono font-bold mt-0.5 text-light-on-surface dark:text-dark-on-surface" dir="ltr">{invoice.invoiceNumber}</div>
            </div>
            <div className="rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 border border-light-outline-variant/50 dark:border-dark-outline-variant/50 p-2.5">
              <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">سررسید</div>
              <div className="font-bold mt-0.5 tabular-nums text-light-on-surface dark:text-dark-on-surface">{invoice.dueDate}</div>
            </div>
            <div className="rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 border border-light-outline-variant/50 dark:border-dark-outline-variant/50 p-2.5">
              <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">تعداد اقلام</div>
              <div className="font-bold mt-0.5 tabular-nums text-light-on-surface dark:text-dark-on-surface">{toPersianDigits(invoice.items.length)} ردیف</div>
            </div>
            <div className="rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 border border-light-outline-variant/50 dark:border-dark-outline-variant/50 p-2.5">
              <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">مانده باز</div>
              <div className="font-bold mt-0.5 tabular-nums sensitive-money text-light-on-surface dark:text-dark-on-surface">
                {invoice.creditAmount > 0 ? formatMoney(invoice.creditAmount, currencyUnit) : 'تسویه شده'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Icon name={copied ? 'check' : 'content_copy'} className="w-[16px] h-[16px]" aria-hidden="true" />
              <span>{copied ? 'کپی شد' : 'کپی متن ارسال'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onPrint(invoice);
                onClose();
              }}
              className="min-h-[42px] rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:border-light-primary dark:hover:border-dark-primary"
            >
              <Icon name="print" className="w-[16px] h-[16px]" aria-hidden="true" />
              <span>چاپ PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
