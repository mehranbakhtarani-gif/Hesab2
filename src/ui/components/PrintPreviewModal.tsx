import { Icon } from './Icon';
import React, { useEffect, useRef, useState } from 'react';
import { toPersianDigits } from '../../core/domain/accountingData';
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
  InvoicePaperSize,
  InvoicePrintSettings,
  InvoiceRecord,
  JournalEntry,
} from '../../core/domain/types';
import { motion } from 'motion/react';
import { PrintableDocumentSheet } from './PrintableDocumentSheet';
import { ThermalReceiptSheet } from './ThermalReceiptSheet';
import { BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

interface PrintPreviewModalProps {
  invoice?: InvoiceRecord | null;
  journal?: JournalEntry | null;
  company: CompanySettings;
  invoiceSettings: InvoicePrintSettings;
  currencyUnit: CurrencyUnit;
  initialPaperSize?: InvoicePaperSize;
  onClose: () => void;
  onOpenSendToCustomer?: (inv: InvoiceRecord) => void;
  onNotify: (msg: string) => void;
}

const WATERMARK_PRESETS = ['', 'پیش‌نویس', 'محرمانه', 'کپی برابر اصل', 'ابطال‌شده', 'تسویه‌شده'];

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  invoice,
  journal,
  company,
  invoiceSettings,
  currencyUnit,
  initialPaperSize,
  onClose,
  onOpenSendToCustomer,
  onNotify,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [paperSize, setPaperSize] = useState<InvoicePaperSize>(
    initialPaperSize ?? invoiceSettings.paperSize
  );
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [watermarkText, setWatermarkText] = useState('');
  const [watermarkOpacity, setWatermarkOpacity] = useState(14);
  const [showStampSvg, setShowStampSvg] = useState(true);
  const [stampDataUrl, setStampDataUrl] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [busyMode, setBusyMode] = useState<'pdf' | 'png' | 'share_pdf' | 'share_png' | 'copy_png' | null>(null);
  const motionAllowed = useMotionAllowed();

  useEffect(() => {
    setPaperSize(initialPaperSize ?? invoiceSettings.paperSize);
  }, [initialPaperSize, invoice?.id, journal?.id, invoiceSettings.paperSize]);

  const isThermal = paperSize === 'thermal_80mm' || paperSize === 'thermal_58mm';

  useEffect(() => {
    if (!invoice && !journal) return;
    const mode =
      paperSize === 'thermal_80mm'
        ? 'thermal-80'
        : paperSize === 'thermal_58mm'
        ? 'thermal-58'
        : 'sheet';
    document.body.dataset.printMode = mode;

    const styleId = 'bh-dynamic-page-size';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (isThermal) {
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
      }
      const w = paperSize === 'thermal_58mm' ? '58mm' : '80mm';
      styleEl.textContent = `@media print { @page { size: ${w} auto; margin: 0; } }`;
    } else if (styleEl) {
      styleEl.textContent = '';
    }

    return () => {
      delete document.body.dataset.printMode;
      const el = document.getElementById(styleId);
      if (el) el.remove();
    };
  }, [invoice, journal, paperSize, isThermal]);

  if (!invoice && !journal) return null;

  const docCode = invoice ? invoice.invoiceNumber : journal?.docNumber ?? 'document';
  const docLabel = invoice ? `فاکتور ${invoice.invoiceNumber} (${invoice.partyName})` : `سند حسابداری ${journal?.docNumber ?? ''}`;

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setter(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadPdf = async () => {
    if (!sheetRef.current) return;
    setBusyMode('pdf');
    try {
      const name = `${docCode}.pdf`;
      await exportElementToPdf(sheetRef.current, name, orientation);
      onNotify(`فایل PDF (${name}) با موفقیت ایجاد و دانلود شد.`);
    } catch {
      onNotify('خطا در تولید فایل PDF؛ از دکمه چاپ مرورگر استفاده کنید.');
    } finally {
      setBusyMode(null);
    }
  };

  const handleDownloadImage = async () => {
    if (!sheetRef.current) return;
    setBusyMode('png');
    try {
      const name = `${docCode}.png`;
      await exportElementToImage(sheetRef.current, name);
      onNotify(`تصویر رسمی (${name}) با کیفیت بالا دانلود شد.`);
    } catch {
      onNotify('خطا در ساخت تصویر PNG برگه.');
    } finally {
      setBusyMode(null);
    }
  };

  const handleCopyImage = async () => {
    if (!sheetRef.current) return;
    setBusyMode('copy_png');
    try {
      const ok = await copyElementImageToClipboard(sheetRef.current);
      if (ok) {
        onNotify('تصویر برگه در کلیپ‌بورد کپی شد؛ می‌توانید مستقیم در واتساپ یا تلگرام Paste کنید.');
      } else {
        await exportElementToImage(sheetRef.current, `${docCode}.png`);
        onNotify('کپی مستقیم تصویر پشتیبانی نشد؛ فایل PNG دانلود شد.');
      }
    } catch {
      onNotify('امکان کپی تصویر فراهم نشد؛ از دکمه دانلود یا ارسال فایل استفاده کنید.');
    } finally {
      setBusyMode(null);
    }
  };

  const handleShareRichDocument = async (format: 'pdf' | 'png') => {
    if (!sheetRef.current) return;
    setBusyMode(format === 'pdf' ? 'share_pdf' : 'share_png');
    try {
      const generated =
        format === 'pdf'
          ? await buildElementPdfBlob(sheetRef.current, `${docCode}.pdf`, orientation)
          : await buildElementImageBlob(sheetRef.current, `${docCode}.png`, 'image/png');
      const result = await shareGeneratedFile({
        file: generated.file,
        title: `${company.companyName} — ${docLabel}`,
        text: `${company.companyName}\n${docLabel}`,
      });
      onNotify(result.message);
    } catch {
      onNotify('خطا در آماده‌سازی فایل اشتراک‌گذاری.');
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[95] flex flex-col bg-slate-950/75 backdrop-blur-sm overflow-y-auto print-only-container"
      role="dialog"
      aria-modal="true"
      aria-label="پیش‌نمایش چاپ و خروجی PDF"
    >
      {/* Top Toolbar (Hidden when printing) */}
      <motion.div
        initial={motionAllowed ? { opacity: 0, y: -12 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={BH_SPRING_SOFT}
        className="sticky top-0 z-30 bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 backdrop-blur-xl border-b border-light-outline-variant dark:border-dark-outline-variant px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 no-print"
      >
        <div className="flex items-center gap-2">
          <Icon name="print" className="text-light-primary dark:text-dark-primary" />
          <h2 className="font-title text-[14px] font-bold">
            پیش‌نمایش چاپ رسمی و اشتراک‌گذاری ({docCode})
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <select
            aria-label="اندازه کاغذ چاپ"
            value={paperSize}
            onChange={(e) => setPaperSize(e.target.value as InvoicePaperSize)}
            className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
          >
            <option value="A4">برگه رسمی A4</option>
            <option value="A5">نیم‌برگ A5</option>
            <option value="thermal_80mm">فیش پرینتر ۸۰ میلی‌متری</option>
            <option value="thermal_58mm">فیش پرینتر ۵۸ میلی‌متری</option>
          </select>

          {!isThermal && (
            <select
              aria-label="جهت چاپ"
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
            >
              <option value="portrait">عمودی (Portrait)</option>
              <option value="landscape">افقی (Landscape)</option>
            </select>
          )}

          {invoice && onOpenSendToCustomer && (
            <button
              type="button"
              onClick={() => onOpenSendToCustomer(invoice)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-semibold cursor-pointer"
            >
              <Icon name="send" className="w-[16px] h-[16px]" />
              ارسال فایل به مشتری
            </button>
          )}

          <button
            type="button"
            disabled={busyMode !== null}
            onClick={() => void handleShareRichDocument('pdf')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[12px] font-semibold disabled:opacity-60 cursor-pointer"
          >
            <Icon name="share" className="w-[15px] h-[15px]" />
            {busyMode === 'share_pdf' ? 'آماده‌سازی...' : 'ارسال PDF'}
          </button>

          <button
            type="button"
            disabled={busyMode !== null}
            onClick={() => void handleShareRichDocument('png')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[12px] font-semibold disabled:opacity-60 cursor-pointer"
          >
            <Icon name="image" className="w-[15px] h-[15px]" />
            {busyMode === 'share_png' ? 'ساخت تصویر...' : 'ارسال تصویر'}
          </button>

          <button
            type="button"
            disabled={busyMode !== null}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-light-tertiary dark:bg-dark-tertiary-container text-white text-[12px] font-semibold hover:opacity-95 disabled:opacity-60 cursor-pointer"
          >
            <Icon name="picture_as_pdf" className="w-[15px] h-[15px]" />
            {busyMode === 'pdf' ? 'ساخت PDF...' : 'دانلود PDF'}
          </button>

          <button
            type="button"
            disabled={busyMode !== null}
            onClick={() => void handleDownloadImage()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-semibold hover:border-light-primary/50 disabled:opacity-60 cursor-pointer"
          >
            <Icon name="download" className="w-[15px] h-[15px]" />
            {busyMode === 'png' ? 'ساخت PNG...' : 'تصویر PNG'}
          </button>

          <button
            type="button"
            disabled={busyMode !== null}
            onClick={() => void handleCopyImage()}
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-semibold hover:border-light-primary/50 disabled:opacity-60 cursor-pointer"
          >
            <Icon name="content_copy" className="w-[15px] h-[15px]" />
            {busyMode === 'copy_png' ? 'کپی...' : 'کپی تصویر'}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold hover:opacity-95 cursor-pointer"
          >
            <Icon name="print" className="w-[16px] h-[16px]" />
            چاپ مستقیم
          </button>

          <motion.button
            type="button"
            whileTap={motionAllowed ? { scale: 0.96 } : undefined}
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-[12px] font-semibold cursor-pointer"
          >
            بستن
          </motion.button>
        </div>
      </motion.div>

      {/* Controls Strip: Watermark + Stamp + Signature */}
      <div className="bg-light-surface-container-low/95 dark:bg-dark-surface-container/95 border-b border-light-outline-variant dark:border-dark-outline-variant px-3 sm:px-4 py-2 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 text-[11px] no-print">
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <span className="font-semibold">واترمارک:</span>
          {WATERMARK_PRESETS.map((wm) => (
            <button
              key={wm || 'none'}
              type="button"
              onClick={() => setWatermarkText(wm)}
              className={`min-h-[28px] px-2 py-0.5 rounded border cursor-pointer ${
                watermarkText === wm
                  ? 'bg-light-primary text-white border-light-primary'
                  : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              {wm || 'بدون واترمارک'}
            </button>
          ))}
          <input
            type="text"
            value={watermarkText}
            onChange={(e) => setWatermarkText(e.target.value)}
            placeholder="متن دلخواه..."
            className="min-h-[28px] w-28 px-2 py-0.5 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
          />
          {watermarkText && (
            <label className="inline-flex items-center gap-1">
              <span>شفافیت {toPersianDigits(watermarkOpacity)}٪</span>
              <input
                type="range"
                min={5}
                max={35}
                value={watermarkOpacity}
                onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
              />
            </label>
          )}
        </div>

        {!isThermal && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={showStampSvg}
                onChange={(e) => setShowStampSvg(e.target.checked)}
              />
              <span>مهر سیستمی</span>
            </label>
            <label className="min-h-[28px] inline-flex items-center px-2 py-0.5 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer">
              آپلود تصویر مهر
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleImageUpload(e, setStampDataUrl)}
              />
            </label>
            <label className="min-h-[28px] inline-flex items-center px-2 py-0.5 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer">
              آپلود امضا
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleImageUpload(e, setSignatureDataUrl)}
              />
            </label>
          </div>
        )}
        {isThermal && (
          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            حالت فیش حرارتی تک‌رنگ ({paperSize === 'thermal_58mm' ? '۵۸ میلی‌متر' : '۸۰ میلی‌متر'}) — سازگار با چاپگرهای رول حرارتی در همه مرورگرها
          </span>
        )}
      </div>

      {/* Printable Sheet Stage */}
      <motion.div
        initial={motionAllowed ? { opacity: 0, y: 12, scale: 0.985 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={BH_SPRING_SOFT}
        className="flex-1 p-3 sm:p-8 flex justify-center items-start overflow-x-auto"
      >
        {isThermal ? (
          <ThermalReceiptSheet
            sheetRef={sheetRef}
            invoice={invoice}
            journal={journal}
            company={company}
            invoiceSettings={invoiceSettings}
            currencyUnit={currencyUnit}
            paperSize={paperSize}
            watermarkText={watermarkText}
          />
        ) : (
          <PrintableDocumentSheet
            sheetRef={sheetRef}
            invoice={invoice}
            journal={journal}
            company={company}
            invoiceSettings={invoiceSettings}
            currencyUnit={currencyUnit}
            paperSize={paperSize}
            orientation={orientation}
            watermarkText={watermarkText}
            watermarkOpacity={watermarkOpacity}
            showStampSvg={showStampSvg}
            stampDataUrl={stampDataUrl}
            signatureDataUrl={signatureDataUrl}
          />
        )}
      </motion.div>
    </motion.div>
  );
};
