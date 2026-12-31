import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toPersianDigits } from '../../core/domain/accountingData';
import {
  BulkTemplateKind,
  exportBulkImportTemplateXlsx,
  parseDelimitedTextRows,
  parseSpreadsheetOrCsvRows,
} from '../../core/services/exportUtils';
import { ExcelImportParseResult } from '../../core/services/holooExcelImport';
import { motion } from 'motion/react';
import { Icon } from './Icon';
import { BottomSheetGrabHandle } from './UiPrimitives';
import { BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

export interface BulkExcelPreviewColumn<T> {
  header: string;
  render: (item: T) => React.ReactNode;
}

interface BulkExcelImportModalProps<T> {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  templateKind: BulkTemplateKind;
  entityUnitLabel: string;
  parseRows: (rows: string[][]) => ExcelImportParseResult<T>;
  previewColumns: BulkExcelPreviewColumn<T>[];
  onConfirm: (items: T[]) => void;
  confirmLabel?: (count: number) => string;
  placeholder?: string;
}

export function BulkExcelImportModal<T>({
  open,
  onClose,
  title,
  subtitle = 'تشخیص خودکار ستون‌های فارسی اکسل و هلو (بدون نیاز به ترتیب ثابت ستون‌ها)',
  templateKind,
  entityUnitLabel,
  parseRows,
  previewColumns,
  onConfirm,
  confirmLabel,
  placeholder = 'ردیف‌های اکسل، CSV یا TSV را اینجا بچسبانید یا فایل را بارگذاری کنید...',
}: BulkExcelImportModalProps<T>) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pasteText, setPasteText] = useState('');
  const [uploadedRows, setUploadedRows] = useState<string[][] | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [loadingFile, setLoadingFile] = useState(false);
  const motionAllowed = useMotionAllowed();

  const parsedResult = useMemo(() => {
    const rows = uploadedRows ?? parseDelimitedTextRows(pasteText);
    return parseRows(rows);
  }, [uploadedRows, pasteText, parseRows]);

  if (!open) return null;

  const handleClose = () => {
    setErrorMsg('');
    onClose();
  };

  const dialog = (
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[95] bh-dialog-child flex items-end md:items-center justify-center md:p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      onClick={handleClose}
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, y: 24, scale: 0.97 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 18, scale: 0.97 } : undefined}
        transition={BH_SPRING_SOFT}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] md:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
      >
        <BottomSheetGrabHandle />
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-title text-[15px] font-bold">{title}</h2>
            <p className="text-[11px] text-light-on-surface-variant mt-0.5">{subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void exportBulkImportTemplateXlsx(templateKind)}
              className="inline-flex items-center gap-1 px-2.5 py-2 md:py-1.5 rounded-lg bg-emerald-600/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 text-[11px] font-bold cursor-pointer min-h-[38px] md:min-h-[36px]"
            >
              <Icon name="download" className="w-[15px] h-[15px]" />
              فایل نمونه اکسل (.xlsx)
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.csv,.tsv,.txt"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setErrorMsg('');
                setLoadingFile(true);
                try {
                  const rows = await parseSpreadsheetOrCsvRows(file);
                  if (rows.length > 0) {
                    setUploadedRows(rows);
                    setPasteText(rows.slice(0, 80).map((r) => r.join(',')).join('\n'));
                  } else {
                    setErrorMsg('فایل انتخابی ردیف معتبری ندارد؛ مطمئن شوید ردیف اول شامل عنوان ستون‌ها و ردیف‌های بعدی دارای داده هستند.');
                  }
                } catch (err) {
                  setErrorMsg(
                    err instanceof Error && err.message
                      ? err.message
                      : 'خطا در خواندن فایل. اگر فایل با فرمت قدیمی .xls است، آن را با فرمت .xlsx یا CSV (UTF-8) ذخیره کرده و دوباره بارگذاری کنید.'
                  );
                } finally {
                  setLoadingFile(false);
                }
              }}
            />
            <button
              type="button"
              disabled={loadingFile}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 px-3 py-2 md:py-1.5 rounded-lg bg-light-tertiary text-white text-[11px] font-bold cursor-pointer disabled:opacity-60 min-h-[38px] md:min-h-[36px]"
            >
              <Icon name="upload_file" className="w-[15px] h-[15px]" />
              {loadingFile ? 'در حال خواندن...' : 'بارگذاری فایل اکسل / CSV'}
            </button>
          </div>
        </div>

        {/* Compact 3-step import guide */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px]">
          <div className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/60 flex items-center gap-1.5">
            <span className="w-5 h-5 rounded-full bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 font-bold inline-flex items-center justify-center shrink-0">۱</span>
            <span>فایل نمونه <span dir="ltr" className="font-mono">.xlsx</span> را دریافت کنید</span>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/60 flex items-center gap-1.5">
            <span className="w-5 h-5 rounded-full bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 font-bold inline-flex items-center justify-center shrink-0">۲</span>
            <span>فایل را بارگذاری یا ردیف‌ها را کپی کنید</span>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/60 flex items-center gap-1.5">
            <span className="w-5 h-5 rounded-full bg-light-primary/15 text-light-primary dark:text-dark-primary font-bold inline-flex items-center justify-center shrink-0">۳</span>
            <span>پیش‌نمایش را چک کرده و ثبت نهایی بزنید</span>
          </div>
        </div>

        {errorMsg && (
          <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-[11px] font-semibold">
            {errorMsg}
          </div>
        )}

        <textarea
          rows={4}
          dir="ltr"
          value={pasteText}
          onChange={(e) => {
            setUploadedRows(null);
            setPasteText(e.target.value);
          }}
          placeholder={placeholder}
          className="w-full p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]"
        />

        <div className="rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant p-2.5 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-indigo-700 dark:text-indigo-300">
              {parsedResult.usedHeaderMapping
                ? `تشخیص هوشمند ستون‌ها (${parsedResult.matchedColumns.join(' · ')})`
                : parsedResult.matchedColumns[0] || 'حالت ترتیب استاندارد ستون‌ها'}
            </span>
            <span className="tabular-nums font-semibold">
              آماده ثبت: <strong>{toPersianDigits(parsedResult.items.length)}</strong> {entityUnitLabel}
              {parsedResult.skippedCount > 0 && (
                <span className="text-amber-700 dark:text-amber-300 ms-2">
                  ({toPersianDigits(parsedResult.skippedCount)} ردیف ناقص نادیده گرفته شد)
                </span>
              )}
            </span>
          </div>

          {parsedResult.items.length > 0 && previewColumns.length > 0 && (
            <div className="overflow-x-auto overflow-y-auto max-h-56 bh-table-sticky-head rounded-lg border border-light-outline-variant/60">
              <table className="w-full text-right text-[11px]">
                <thead className="bg-light-surface-container dark:bg-dark-surface-container-high font-bold">
                  <tr>
                    {previewColumns.map((col, idx) => (
                      <th key={idx} className="px-2 py-1.5 whitespace-nowrap">
                        {col.header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/40">
                  {parsedResult.items.slice(0, 6).map((row, rIdx) => (
                    <tr key={rIdx}>
                      {previewColumns.map((col, cIdx) => (
                        <td key={cIdx} className="px-2 py-1 whitespace-nowrap">
                          {col.render(row)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <motion.button
            type="button"
            whileTap={motionAllowed ? { scale: 0.96 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={handleClose}
            className="min-h-[44px] md:min-h-[36px] px-3.5 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container cursor-pointer font-semibold"
          >
            انصراف
          </motion.button>
          <motion.button
            type="button"
            disabled={parsedResult.items.length === 0}
            whileHover={motionAllowed && parsedResult.items.length > 0 ? { scale: 1.015 } : undefined}
            whileTap={motionAllowed && parsedResult.items.length > 0 ? { scale: 0.97 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={() => {
              if (parsedResult.items.length === 0) return;
              onConfirm(parsedResult.items);
              setUploadedRows(null);
              setPasteText('');
              onClose();
            }}
            className="min-h-[44px] md:min-h-[36px] px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold disabled:opacity-50 cursor-pointer"
          >
            {confirmLabel
              ? confirmLabel(parsedResult.items.length)
              : `ثبت ${toPersianDigits(parsedResult.items.length)} ${entityUnitLabel}`}
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );

  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
}
