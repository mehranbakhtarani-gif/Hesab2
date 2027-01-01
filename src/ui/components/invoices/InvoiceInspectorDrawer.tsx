import React, { useEffect, useState } from 'react';
import {
  formatMoney,
  getTodayShamsi,
  numberToPersianWords,
  toPersianDigits,
} from '../../../core/domain/accountingData';
import type {
  CurrencyUnit,
  InvoiceRecord,
  InvoiceStatus,
  RbacPermissions,
  UserRole,
} from '../../../core/domain/types';
import { Icon } from '../Icon';
import { HoldToConfirmButton } from '../MotionPrimitives';
import { CustomFieldsEditorCard } from '../settings/CustomFieldsEditorCard';

interface InvoiceNoteEntry {
  id: string;
  text: string;
  dateLabel: string;
}

const NOTES_STORAGE_PREFIX = 'bh_invoice_notes_v1_';

function loadInvoiceNotes(invoiceId: string): InvoiceNoteEntry[] {
  try {
    const raw = localStorage.getItem(`${NOTES_STORAGE_PREFIX}${invoiceId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as InvoiceNoteEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveInvoiceNotes(invoiceId: string, notes: InvoiceNoteEntry[]): void {
  try {
    localStorage.setItem(`${NOTES_STORAGE_PREFIX}${invoiceId}`, JSON.stringify(notes));
  } catch {
    // ignore storage quota errors
  }
}

interface InvoiceInspectorDrawerProps {
  invoice: InvoiceRecord;
  currencyUnit: CurrencyUnit;
  permissions: RbacPermissions;
  currentRole?: UserRole;
  embedded?: boolean;
  onClose: () => void;
  onPrintInvoice: (invoice: InvoiceRecord) => void;
  onPrintThermalInvoice?: (invoice: InvoiceRecord, size: 'thermal_80mm' | 'thermal_58mm') => void;
  onSendToCustomer: (invoice: InvoiceRecord) => void;
  onOpenSummaryCard?: (invoice: InvoiceRecord) => void;
  onCreateCorrectiveInvoice: (invoice: InvoiceRecord) => void;
  onCreateReturnInvoice?: (invoice: InvoiceRecord) => void;
  onConvertProformaToSale?: (invoice: InvoiceRecord) => void;
  onEditInvoice?: (invoice: InvoiceRecord) => void;
  onDeleteDraftInvoice?: (invoice: InvoiceRecord) => void;
  onUpdateInvoiceStatus: (id: string, status: InvoiceStatus) => void;
}

export const InvoiceInspectorDrawer: React.FC<InvoiceInspectorDrawerProps> = ({
  invoice,
  currencyUnit,
  permissions,
  currentRole = 'cfo',
  embedded = false,
  onClose,
  onPrintInvoice,
  onPrintThermalInvoice,
  onSendToCustomer,
  onOpenSummaryCard,
  onCreateCorrectiveInvoice,
  onCreateReturnInvoice,
  onConvertProformaToSale,
  onEditInvoice,
  onDeleteDraftInvoice,
  onUpdateInvoiceStatus,
}) => {
  const [notes, setNotes] = useState<InvoiceNoteEntry[]>(() => loadInvoiceNotes(invoice.id));
  const [noteInput, setNoteInput] = useState('');

  useEffect(() => {
    setNotes(loadInvoiceNotes(invoice.id));
    setNoteInput('');
  }, [invoice.id]);

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    const text = noteInput.trim();
    if (!text) return;
    const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
    const entry: InvoiceNoteEntry = {
      id: `n-${Date.now()}`,
      text,
      dateLabel: `${getTodayShamsi()} · ${nowTime}`,
    };
    const next = [entry, ...notes].slice(0, 20);
    setNotes(next);
    saveInvoiceNotes(invoice.id, next);
    setNoteInput('');
  };

  const handleDeleteNote = (id: string) => {
    const next = notes.filter((n) => n.id !== id);
    setNotes(next);
    saveInvoiceNotes(invoice.id, next);
  };

  const canDeleteDraft =
    (invoice.status === 'پیش‌نویس' || invoice.invoiceType === 'proforma') &&
    invoice.status !== 'ابطال‌شده' &&
    permissions.canIssueInvoice;

  const statusToneClass =
    invoice.status === 'تسویه شده' || invoice.status === 'تایید شده'
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
      : invoice.status === 'ابطال‌شده' || invoice.status === 'نیازمند اقدام'
        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35'
        : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35';

  return (
    <aside
      className={
        embedded
          ? 'flex flex-col gap-3'
          : 'bh-drawer-in self-start bg-light-surface-container-lowest/78 dark:bg-dark-surface-container-low/86 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3'
      }
    >
      <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="font-title text-[14px] font-bold">
              جزئیات فاکتور <span className="font-mono" dir="ltr">{invoice.invoiceNumber}</span>
            </h2>
            <span className={`px-2 py-0.5 rounded-full border text-[10.5px] font-bold whitespace-nowrap ${statusToneClass}`}>
              {invoice.status}
            </span>
          </div>
          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {invoice.partyName}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="بستن جزئیات فاکتور"
          className="p-1.5 rounded-full hover:bg-light-surface-container cursor-pointer shrink-0"
        >
          <Icon name="close" className="w-[18px] h-[18px]" />
        </button>
      </div>

      {invoice.status === 'ابطال‌شده' && (
        <div className="p-2.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-800 dark:text-rose-200 text-[11px] leading-relaxed flex items-start gap-2">
          <Icon name="warning" className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            این فاکتور <strong>ابطال شده است</strong>. سند معکوس حسابداری صادر، موجودی و لایه‌های FIFO برگشت داده شده و چک‌های مرتبط ابطال شده‌اند.
          </span>
        </div>
      )}

      {invoice.isCorrective && (
        <div className="p-2.5 rounded-xl bg-amber-500/12 border border-amber-500/35 text-amber-800 dark:text-amber-200 text-[11px] leading-relaxed">
          فاکتور اصلاحی {invoice.referenceTaxId ? `عطف به فاکتور ${invoice.referenceTaxId}` : ''} · وضعیت فعلی: <strong>{invoice.status}</strong>
        </div>
      )}

      <div className="text-[12px] space-y-1.5">
        <div className="flex justify-between">
          <span className="text-light-on-surface-variant">شماره فاکتور:</span>
          <span className="font-mono" dir="ltr">{invoice.invoiceNumber}</span>
        </div>
        {invoice.referenceInvoiceNumber && (
          <div className="flex justify-between">
            <span className="text-light-on-surface-variant">عطف به فاکتور مرجع:</span>
            <span className="font-mono font-semibold text-amber-700 dark:text-amber-300" dir="ltr">
              {invoice.referenceInvoiceNumber}
            </span>
          </div>
        )}
        <div className="flex justify-between">
          <span className="text-light-on-surface-variant">شرایط پرداخت:</span>
          <span>{invoice.paymentTerms}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-light-on-surface-variant">مبلغ کل:</span>
          <span className="font-bold tabular-nums sensitive-money">
            {formatMoney(invoice.amount, currencyUnit)}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-light-on-surface-variant">مانده باز:</span>
          <span className="font-bold tabular-nums sensitive-money">
            {formatMoney(invoice.creditAmount, currencyUnit)}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-light-on-surface-variant">مالیات و تخفیف:</span>
          <span className="tabular-nums sensitive-money">
            مالیات {formatMoney(invoice.vatAmount, currencyUnit)} · تخفیف{' '}
            {formatMoney(invoice.discountAmount, currencyUnit)}
          </span>
        </div>
        <div className="p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container text-[11px]">
          <strong>به حروف:</strong> {numberToPersianWords(invoice.amount, currencyUnit)}
        </div>
      </div>

      <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-2">
        <div className="text-[11px] font-bold mb-1.5">
          اقلام کالا ({toPersianDigits(invoice.items.length)} ردیف):
        </div>
        <div className="space-y-1.5">
          {invoice.items.map((it) => (
            <div
              key={it.id}
              className="p-2 rounded-lg bg-light-surface-container-low/34 dark:bg-dark-surface-container/30 border border-light-outline-variant dark:border-dark-outline-variant text-[11px]"
            >
              <div className="font-semibold">{it.productName}</div>
              <div className="flex justify-between text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 tabular-nums">
                <span>
                  {toPersianDigits(it.quantity)} {it.unit} · {it.lotNumber ?? '-'}
                </span>
                <span className="font-bold text-light-on-surface dark:text-dark-on-surface sensitive-money">
                  {formatMoney(it.lineTotal, currencyUnit)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 pt-2">
        <button
          type="button"
          onClick={() => onPrintInvoice(invoice)}
          className="min-h-[40px] py-2 rounded-xl bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold cursor-pointer"
        >
          چاپ و دانلود PDF
        </button>
        <button
          type="button"
          onClick={() => onSendToCustomer(invoice)}
          className="min-h-[40px] py-2 rounded-xl bg-emerald-600 text-white text-[12px] font-semibold cursor-pointer"
        >
          ارسال به مشتری
        </button>
        {onOpenSummaryCard && (
          <button
            type="button"
            onClick={() => onOpenSummaryCard(invoice)}
            className="col-span-2 min-h-[38px] py-1.5 px-2 rounded-xl bg-indigo-500/12 border border-indigo-500/35 text-indigo-700 dark:text-indigo-300 text-[11.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-indigo-600 hover:text-white transition-colors"
          >
            <Icon name="share" className="w-[15px] h-[15px]" aria-hidden="true" />
            <span>کارت خلاصه قابل اشتراک</span>
          </button>
        )}
        {onPrintThermalInvoice && (
          <>
            <button
              type="button"
              onClick={() => onPrintThermalInvoice(invoice, 'thermal_80mm')}
              className="min-h-[38px] py-1.5 px-2 rounded-xl bg-sky-600/12 border border-sky-500/35 text-sky-800 dark:text-sky-200 text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer hover:bg-sky-600 hover:text-white transition-colors"
            >
              <Icon name="receipt_long" className="w-4 h-4" />
              <span>فیش ۸۰ م.م</span>
            </button>
            <button
              type="button"
              onClick={() => onPrintThermalInvoice(invoice, 'thermal_58mm')}
              className="min-h-[38px] py-1.5 px-2 rounded-xl bg-sky-600/12 border border-sky-500/35 text-sky-800 dark:text-sky-200 text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer hover:bg-sky-600 hover:text-white transition-colors"
            >
              <Icon name="receipt_long" className="w-4 h-4" />
              <span>فیش ۵۸ م.م</span>
            </button>
          </>
        )}
        {invoice.invoiceType === 'proforma' && invoice.status !== 'ابطال‌شده' && permissions.canIssueInvoice && onConvertProformaToSale && (
          <button
            type="button"
            onClick={() => onConvertProformaToSale(invoice)}
            className="col-span-2 min-h-[38px] py-1.5 rounded-xl bg-indigo-600 text-white text-[11.5px] font-bold cursor-pointer"
          >
            تبدیل پیش‌فاکتور به فاکتور فروش رسمی
          </button>
        )}
        {invoice.status !== 'ابطال‌شده' && permissions.canIssueInvoice && onEditInvoice && (
          <button
            type="button"
            onClick={() => onEditInvoice(invoice)}
            className="col-span-2 min-h-[38px] py-1.5 px-2 rounded-xl bg-sky-500/12 border border-sky-500/35 text-sky-800 dark:text-sky-200 text-[11.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-sky-600 hover:text-white transition-colors"
          >
            <Icon name="edit" className="w-[15px] h-[15px]" aria-hidden="true" />
            <span>
              {invoice.status === 'پیش‌نویس' || invoice.invoiceType === 'proforma'
                ? 'ویرایش پیش‌نویس / پیش‌فاکتور'
                : 'ویرایش و بازصدور فاکتور'}
            </span>
          </button>
        )}
        {invoice.invoiceType === 'sale' && invoice.status !== 'ابطال‌شده' && permissions.canIssueInvoice && (
          <button
            type="button"
            onClick={() => onCreateCorrectiveInvoice(invoice)}
            className="col-span-2 min-h-[38px] py-1.5 rounded-xl bg-amber-600/15 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11.5px] font-semibold cursor-pointer"
          >
            صدور فاکتور اصلاحی
          </button>
        )}
        {(invoice.invoiceType === 'sale' || invoice.invoiceType === 'purchase') &&
          invoice.status !== 'ابطال‌شده' &&
          invoice.status !== 'پیش‌نویس' &&
          permissions.canIssueInvoice &&
          onCreateReturnInvoice && (
            <button
              type="button"
              onClick={() => onCreateReturnInvoice(invoice)}
              className="col-span-2 min-h-[38px] py-1.5 px-2 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-rose-600 hover:text-white transition-colors"
            >
              <Icon name="assignment_return" className="w-[15px] h-[15px]" aria-hidden="true" />
              <span>
                {invoice.invoiceType === 'purchase' ? 'ثبت برگشت از خرید' : 'ثبت برگشت از فروش'}
              </span>
            </button>
          )}
        {invoice.status !== 'تسویه شده' &&
          invoice.status !== 'ابطال‌شده' &&
          invoice.invoiceType !== 'proforma' &&
          invoice.status !== 'پیش‌نویس' &&
          permissions.canIssueInvoice && (
          <button
            type="button"
            onClick={() => onUpdateInvoiceStatus(invoice.id, 'تسویه شده')}
            className="col-span-2 min-h-[38px] py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-semibold cursor-pointer"
          >
            تسویه یکجا نقدی
          </button>
        )}
        {canDeleteDraft && onDeleteDraftInvoice ? (
          <HoldToConfirmButton
            label={invoice.invoiceType === 'proforma' ? 'حذف پیش‌فاکتور' : 'حذف فاکتور پیش‌نویس'}
            holdLabel="در حال حذف..."
            tone="danger"
            icon="delete"
            className="col-span-2 min-h-[38px]"
            onConfirm={() => {
              onDeleteDraftInvoice(invoice);
              onClose();
            }}
          />
        ) : (
          invoice.status !== 'ابطال‌شده' && permissions.canIssueInvoice && (
            <HoldToConfirmButton
              label="ابطال اتمی فاکتور (برگشت سند و انبار)"
              holdLabel="در حال ابطال..."
              tone="danger"
              icon="warning"
              title="ابطال کامل فاکتور، صدور سند معکوس، برگشت موجودی/FIFO و ابطال چک‌های مرتبط"
              className="col-span-2 min-h-[38px]"
              onConfirm={() => onUpdateInvoiceStatus(invoice.id, 'ابطال‌شده')}
            />
          )
        )}
      </div>

      <CustomFieldsEditorCard entity="invoices" recordId={invoice.id} currentRole={currentRole} />

      {/* Persistent Follow-Up Notes & Timeline */}
      <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-3 space-y-2">
        <div className="flex items-center justify-between text-[11.5px] font-bold">
          <span className="inline-flex items-center gap-1.5">
            <Icon name="forum" className="w-[15px] h-[15px] text-light-primary" aria-hidden="true" />
            <span>یادداشت و پیگیری فاکتور</span>
          </span>
          {notes.length > 0 && (
            <span className="text-[10.5px] text-light-on-surface-variant tabular-nums">
              {toPersianDigits(notes.length)} مورد
            </span>
          )}
        </div>
        <form onSubmit={handleAddNote} className="flex items-center gap-1.5">
          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="مثلاً: تماس با مشتری برای وصول چک..."
            className="flex-1 min-w-0 h-9 px-2.5 rounded-xl border border-light-outline-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 text-[11.5px]"
          />
          <button
            type="submit"
            disabled={!noteInput.trim()}
            className="h-9 px-3 rounded-xl bg-light-primary text-white text-[11.5px] font-bold disabled:opacity-45 cursor-pointer shrink-0"
          >
            ثبت
          </button>
        </form>
        {notes.length > 0 && (
          <div className="space-y-1.5 max-h-[160px] overflow-y-auto pe-0.5">
            {notes.map((n) => (
              <div
                key={n.id}
                className="relative ps-3 py-1.5 pe-2 rounded-xl bg-light-surface-container-low/45 dark:bg-dark-surface-container/45 border-s-2 border-light-primary/60 text-[11px] flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-light-on-surface dark:text-dark-on-surface leading-snug break-words">
                    {n.text}
                  </div>
                  <div className="text-[10px] text-light-on-surface-variant mt-0.5 tabular-nums">
                    {n.dateLabel}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteNote(n.id)}
                  aria-label="حذف یادداشت"
                  className="text-light-on-surface-variant hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0"
                >
                  <Icon name="close" className="w-[13px] h-[13px]" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
