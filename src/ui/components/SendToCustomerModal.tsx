import { Icon } from './Icon';
import React, { useEffect, useRef, useState } from 'react';
import {
  buildInvoiceShareLink,
  buildMessengerShareUrls,
  DEFAULT_INVOICE_SETTINGS,
  formatInvoiceShareMessage,
  formatMoney,
  normalizeIranianPhoneForWhatsApp,
  toPersianDigits,
} from '../../core/domain/accountingData';
import {
  buildElementImageBlob,
  buildElementPdfBlob,
  copyElementImageToClipboard,
  exportElementToImage,
  exportElementToPdf,
  shareGeneratedFile,
} from '../../core/services/exportUtils';
import {
  CompanySettings,
  CurrencyUnit,
  InvoicePrintSettings,
  InvoiceRecord,
} from '../../core/domain/types';
import { motion } from 'motion/react';
import { PrintableDocumentSheet } from './PrintableDocumentSheet';
import { BH_SPRING, BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

interface SendToCustomerModalProps {
  invoice: InvoiceRecord | null;
  company: CompanySettings;
  invoiceSettings?: InvoicePrintSettings;
  currencyUnit: CurrencyUnit;
  onClose: () => void;
  onMarkSent: (invoiceId: string, channelLabel: string) => void;
  onNotify: (msg: string) => void;
}

type RichShareFormat = 'pdf' | 'png';

export const SendToCustomerModal: React.FC<SendToCustomerModalProps> = ({
  invoice,
  company,
  invoiceSettings = DEFAULT_INVOICE_SETTINGS,
  currencyUnit,
  onClose,
  onMarkSent,
  onNotify,
}) => {
  const offscreenSheetRef = useRef<HTMLDivElement>(null);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [smsText, setSmsText] = useState('');
  const [shareFormat, setShareFormat] = useState<RichShareFormat>('pdf');
  const [copiedLink, setCopiedLink] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const motionAllowed = useMotionAllowed();

  useEffect(() => {
    if (!invoice) return;
    setPhone(invoice.partyPhone ?? '');
    setEmail(invoice.partyEmail ?? '');
    setSmsText(formatInvoiceShareMessage(invoice, company, currencyUnit));
    setCopiedLink(false);
    setBusyAction(null);
  }, [invoice, company, currencyUnit]);

  if (!invoice) return null;

  const shareLink = buildInvoiceShareLink(invoice);
  const cleanPhoneDigits = phone.replace(/[^\d+]/g, '');
  const waDigits = normalizeIranianPhoneForWhatsApp(phone);
  const shortCaption = `${company.companyName} — فاکتور ${invoice.invoiceNumber} (${invoice.partyName}) · مبلغ: ${formatMoney(invoice.amount, currencyUnit)}`;
  const messengerBaseUrls = buildMessengerShareUrls(shortCaption, phone);
  const smsHref = `sms:${cleanPhoneDigits}?body=${encodeURIComponent(smsText)}`;
  const emailSubject = encodeURIComponent(
    `${company.companyName} — فاکتور ${invoice.invoiceNumber} (${invoice.partyName})`
  );
  const mailtoHref = `mailto:${encodeURIComponent(email)}?subject=${emailSubject}&body=${encodeURIComponent(smsText)}`;

  const generateDocumentFile = async (format: RichShareFormat) => {
    if (!offscreenSheetRef.current) {
      throw new Error('برگه فاکتور آماده نیست.');
    }
    const baseName = `${invoice.invoiceNumber}`;
    if (format === 'pdf') {
      return buildElementPdfBlob(offscreenSheetRef.current, `${baseName}.pdf`, 'portrait');
    }
    return buildElementImageBlob(offscreenSheetRef.current, `${baseName}.png`, 'image/png');
  };

  const handleMessengerRichShare = async (
    channelLabel: string,
    fallbackUrl?: string
  ) => {
    setBusyAction(channelLabel);
    try {
      const { file } = await generateDocumentFile(shareFormat);
      const res = await shareGeneratedFile({
        file,
        title: shortCaption,
        text: shortCaption,
        fallbackMessengerUrl: fallbackUrl,
      });
      if (res.method !== 'cancelled') {
        onMarkSent(invoice.id, `${channelLabel} (${shareFormat === 'pdf' ? 'PDF' : 'تصویر'})`);
      }
      onNotify(res.message);
    } catch {
      onNotify(`خطا در آماده‌سازی ${shareFormat === 'pdf' ? 'فایل PDF' : 'تصویر PNG'} برای ${channelLabel}.`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDirectDownload = async (format: RichShareFormat) => {
    if (!offscreenSheetRef.current) return;
    setBusyAction(`download-${format}`);
    try {
      if (format === 'pdf') {
        await exportElementToPdf(offscreenSheetRef.current, `${invoice.invoiceNumber}.pdf`, 'portrait');
        onNotify(`فایل رسمی PDF فاکتور ${invoice.invoiceNumber} دانلود شد.`);
      } else {
        await exportElementToImage(offscreenSheetRef.current, `${invoice.invoiceNumber}.png`);
        onNotify(`تصویر باکیفیت PNG فاکتور ${invoice.invoiceNumber} دانلود شد.`);
      }
    } catch {
      onNotify('خطا در تولید فایل خروجی فاکتور.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyImage = async () => {
    if (!offscreenSheetRef.current) return;
    setBusyAction('copy-image');
    try {
      const copied = await copyElementImageToClipboard(offscreenSheetRef.current);
      if (copied) {
        onMarkSent(invoice.id, 'کپی تصویر PNG');
        onNotify('تصویر فاکتور در کلیپ‌بورد کپی شد؛ در واتساپ یا تلگرام مستقیم Paste کنید.');
      } else {
        await exportElementToImage(offscreenSheetRef.current, `${invoice.invoiceNumber}.png`);
        onNotify('کپی مستقیم تصویر در این مرورگر فعال نبود؛ فایل PNG دانلود شد.');
      }
    } catch {
      onNotify('امکان کپی تصویر فراهم نشد؛ از دکمه دانلود استفاده کنید.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyShareLink = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareLink);
      }
      setCopiedLink(true);
      onMarkSent(invoice.id, 'لینک فاکتور');
      onNotify(`لینک اشتراک‌گذاری فاکتور ${invoice.invoiceNumber} کپی شد.`);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onNotify('امکان دسترسی خودکار به کلیپ‌بورد نبود؛ لینک را به صورت دستی کپی کنید.');
    }
  };

  const handleCopySmsText = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(smsText);
      }
      onNotify('متن پیامک (SMS) کپی شد.');
    } catch {
      onNotify('متن برای کپی آماده نشد.');
    }
  };

  const whatsappDirectBase = waDigits
    ? `https://wa.me/${waDigits}`
    : messengerBaseUrls.whatsappUrl;

  return (
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="ارسال فایل و تصویر فاکتور به مشتری"
      onClick={onClose}
    >
      {/* Offscreen crisp white A4 sheet rendered with full opacity for clean html2canvas-pro capture */}
      <div
        aria-hidden="true"
        className="fixed -left-[12000px] top-0 w-[820px] pointer-events-none z-[-1] opacity-100"
      >
        <PrintableDocumentSheet
          sheetRef={offscreenSheetRef}
          invoice={invoice}
          company={company}
          invoiceSettings={invoiceSettings}
          currencyUnit={currencyUnit}
          paperSize="A4"
          orientation="portrait"
        />
      </div>

      <motion.div
        initial={motionAllowed ? { opacity: 0, y: 18, scale: 0.96 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 12, scale: 0.96 } : undefined}
        transition={BH_SPRING_SOFT}
        className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/90 backdrop-blur-xl border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 flex flex-col gap-4 max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3">
          <div>
            <h2 className="font-title text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface">
              ارسال فایل رسمی PDF و تصویر فاکتور به مشتری
            </h2>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              فاکتور <span className="font-mono font-bold tabular-nums">{invoice.invoiceNumber}</span> ·{' '}
              {invoice.partyName} · مبلغ:{' '}
              <span className="font-bold sensitive-money tabular-nums">{formatMoney(invoice.amount, currencyUnit)}</span>
            </p>
          </div>
          <motion.button
            type="button"
            whileTap={motionAllowed ? { scale: 0.9 } : undefined}
            onClick={onClose}
            aria-label="بستن"
            className="w-9 h-9 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container flex items-center justify-center hover:text-light-primary cursor-pointer"
          >
            <Icon name="close" className="w-[18px] h-[18px]" />
          </motion.button>
        </div>

        {/* Rich Format Toggle + Direct Messenger Share */}
        <div className="rounded-xl bg-light-surface-container-low/55 dark:bg-dark-surface-container/55 border border-light-outline-variant dark:border-dark-outline-variant p-3.5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[12.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                ارسال فایل یا تصویر در پیام‌رسان‌ها (واتساپ، تلگرام، بله، روبیکا)
              </h3>
              <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                روی موبایل فایل واقعی مستقیماً به شیت اشتراک‌گذاری فرستاده می‌شود؛ در دسکتاپ فایل آماده پیوست دانلود می‌گردد.
              </p>
            </div>
            <div className="inline-flex rounded-xl p-1 bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
              <button
                type="button"
                onClick={() => setShareFormat('pdf')}
                className={`relative px-3 py-1 rounded-lg text-[11.5px] font-bold cursor-pointer transition-colors ${
                  shareFormat === 'pdf'
                    ? 'text-white'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {shareFormat === 'pdf' && (
                  <motion.span
                    layoutId={motionAllowed ? 'send-customer-format-pill' : undefined}
                    transition={BH_SPRING}
                    className="absolute inset-0 rounded-lg bg-light-primary"
                  />
                )}
                <span className="relative z-10">فایل PDF رسمی</span>
              </button>
              <button
                type="button"
                onClick={() => setShareFormat('png')}
                className={`relative px-3 py-1 rounded-lg text-[11.5px] font-bold cursor-pointer transition-colors ${
                  shareFormat === 'png'
                    ? 'text-white'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {shareFormat === 'png' && (
                  <motion.span
                    layoutId={motionAllowed ? 'send-customer-format-pill' : undefined}
                    transition={BH_SPRING}
                    className="absolute inset-0 rounded-lg bg-sky-600"
                  />
                )}
                <span className="relative z-10">تصویر PNG فاکتور</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleMessengerRichShare('اشتراک مستقیم موبایل')}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-bold hover:opacity-95 disabled:opacity-60 cursor-pointer"
            >
              <Icon name="share" className="w-[16px] h-[16px]" aria-hidden="true" />
              <span>
                {busyAction === 'اشتراک مستقیم موبایل'
                  ? 'در حال آماده‌سازی...'
                  : `اشتراک‌گذاری ${shareFormat === 'pdf' ? 'PDF' : 'تصویر'} در موبایل`}
              </span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleMessengerRichShare('واتساپ', whatsappDirectBase)}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Icon name="chat" className="w-[16px] h-[16px]" aria-hidden="true" />
              <span>{busyAction === 'واتساپ' ? 'ساخت فایل...' : `واتساپ (${shareFormat.toUpperCase()})`}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleMessengerRichShare('تلگرام', 'https://t.me/')}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[12px] font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Icon name="send" className="w-[16px] h-[16px]" aria-hidden="true" />
              <span>{busyAction === 'تلگرام' ? 'ساخت فایل...' : `تلگرام (${shareFormat.toUpperCase()})`}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleMessengerRichShare('بله', 'https://web.bale.ai/')}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-[12px] font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Icon name="forum" className="w-[16px] h-[16px]" aria-hidden="true" />
              <span>{busyAction === 'بله' ? 'ساخت فایل...' : `بله (${shareFormat.toUpperCase()})`}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleMessengerRichShare('روبیکا', 'https://web.rubika.ir/')}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[12px] font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Icon name="perm_media" className="w-[16px] h-[16px]" aria-hidden="true" />
              <span>{busyAction === 'روبیکا' ? 'ساخت فایل...' : `روبیکا (${shareFormat.toUpperCase()})`}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleDirectDownload('pdf')}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-semibold hover:border-light-primary/50 cursor-pointer"
            >
              <Icon name="picture_as_pdf" className="w-[15px] h-[15px] text-light-primary" />
              <span>{busyAction === 'download-pdf' ? 'در حال ساخت...' : 'دانلود مستقیم PDF'}</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleDirectDownload('png')}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-semibold hover:border-sky-500/50 cursor-pointer"
            >
              <Icon name="image" className="w-[15px] h-[15px] text-sky-600" />
              <span>{busyAction === 'download-png' ? 'در حال ساخت...' : 'دانلود تصویر PNG'}</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleCopyImage()}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-semibold hover:border-emerald-500/50 cursor-pointer"
            >
              <Icon name="content_copy" className="w-[15px] h-[15px] text-emerald-600" />
              <span>{busyAction === 'copy-image' ? 'کپی...' : 'کپی تصویر در کلیپ‌بورد (Paste در چت)'}</span>
            </button>
          </div>
        </div>

        {/* Shareable Link Copy */}
        <div className="rounded-xl bg-light-surface-container-low/45 dark:bg-dark-surface-container/45 border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
              لینک اختصاصی مشاهده فاکتور
            </span>
            {invoice.sentAt && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-success-container text-on-success-container font-semibold tabular-nums">
                آخرین ارسال: {invoice.sentVia} ({toPersianDigits(invoice.sentAt)})
              </span>
            )}
          </div>
          <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            این لینک فقط خلاصه اطلاعات فاکتور را منتقل می‌کند؛ برای ظاهر رسمی با مهر و جدول کالا از فایل PDF یا تصویر PNG استفاده کنید.
          </p>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              type="text"
              readOnly
              dir="ltr"
              value={shareLink}
              aria-label="لینک اشتراک‌گذاری فاکتور"
              className="w-full sm:flex-1 min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px]"
            />
            <button
              type="button"
              onClick={handleCopyShareLink}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-white text-[12px] font-semibold hover:opacity-95 cursor-pointer shrink-0 transition-colors ${
                copiedLink ? 'bg-emerald-600' : 'bg-light-tertiary dark:bg-dark-tertiary-container'
              }`}
            >
              <Icon name={copiedLink ? 'check' : 'content_copy'} className="w-[16px] h-[16px]" aria-hidden="true" />
              <span>{copiedLink ? 'کپی شد' : 'کپی لینک'}</span>
            </button>
          </div>
        </div>

        {/* Recipient Phone & Email */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-[12px]">
            <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
              شماره موبایل مشتری (واتساپ / پیامک SMS)
            </span>
            <input
              type="tel"
              inputMode="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="09123456789"
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[12px]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px]">
            <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
              ایمیل مشتری
            </span>
            <input
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="finance@customer.ir"
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[12px]"
            />
          </label>
        </div>

        {/* Strictly Plain Text for SMS Only */}
        <div className="rounded-xl bg-amber-500/8 border border-amber-500/25 p-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
              ارسال پیامک متنی (فقط مخصوص SMS)
            </span>
            <button
              type="button"
              onClick={handleCopySmsText}
              className="text-[11px] text-light-tertiary dark:text-dark-tertiary hover:underline cursor-pointer"
            >
              کپی متن پیامک
            </button>
          </div>
          <textarea
            rows={4}
            value={smsText}
            onChange={(e) => setSmsText(e.target.value)}
            aria-label="متن پیامک فاکتور"
            className="w-full p-2.5 rounded-xl bg-light-surface-container-lowest/90 dark:bg-dark-surface-container/90 border border-light-outline-variant dark:border-dark-outline-variant text-[12px] leading-relaxed"
          />
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={smsHref}
              onClick={() => {
                onMarkSent(invoice.id, 'پیامک (SMS)');
                onNotify(`اپلیکیشن پیامک برای فاکتور ${invoice.invoiceNumber} باز شد.`);
              }}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[12px] font-semibold"
            >
              <Icon name="sms" className="w-[16px] h-[16px]" aria-hidden="true" />
              <span>ارسال پیامک (SMS)</span>
            </a>
            <a
              href={mailtoHref}
              onClick={() => {
                onMarkSent(invoice.id, 'ایمیل');
                onNotify(`پیش‌نویس ایمیل فاکتور ${invoice.invoiceNumber} آماده شد.`);
              }}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-800 text-white text-[12px] font-semibold"
            >
              <Icon name="mail" className="w-[16px] h-[16px]" aria-hidden="true" />
              <span>ارسال ایمیل</span>
            </a>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
