import React, { useEffect, useState } from 'react';
import { getTodayShamsi, toPersianDigits } from '../../core/domain/accountingData';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  isEncryptedBackupEnvelope,
} from '../../core/services/parityEngines';
import {
  createFullBackupSnapshot,
  EncryptedBackupMeta,
  getLastEncryptedBackupMeta,
  recordEncryptedBackupMeta,
} from '../../core/storage/localStorage';
import { getActiveDeviceShortCode } from '../../core/sync/types';
import { AnimatePresence, motion } from 'motion/react';
import { Icon } from './Icon';
import { BottomSheetGrabHandle } from './UiPrimitives';
import { BH_SPRING, BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

interface EncryptedBackupModalProps {
  open: boolean;
  onClose: () => void;
  companyName: string;
  fiscalYear: string;
  journalsCount: number;
  invoicesCount: number;
  inventoryCount: number;
  partiesCount: number;
  onImportBackup: (jsonText: string) => void;
  onNotify: (msg: string) => void;
}

export const EncryptedBackupModal: React.FC<EncryptedBackupModalProps> = ({
  open,
  onClose,
  companyName,
  fiscalYear,
  journalsCount,
  invoicesCount,
  inventoryCount,
  partiesCount,
  onImportBackup,
  onNotify,
}) => {
  const [exportPass, setExportPass] = useState('');
  const [restorePass, setRestorePass] = useState('');
  const [pendingEncryptedRaw, setPendingEncryptedRaw] = useState<string | null>(null);
  const [busyExport, setBusyExport] = useState(false);
  const [busyRestore, setBusyRestore] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastMeta, setLastMeta] = useState<EncryptedBackupMeta | null>(() =>
    getLastEncryptedBackupMeta()
  );
  const motionAllowed = useMotionAllowed();

  useEffect(() => {
    if (open) {
      setLastMeta(getLastEncryptedBackupMeta());
      setStatusMsg(null);
      setErrorMsg(null);
    }
  }, [open]);

  if (!open) return null;

  const lastBackupMs = lastMeta?.exportedAtIso ? Date.parse(lastMeta.exportedAtIso) : NaN;
  const daysSinceBackup = Number.isFinite(lastBackupMs)
    ? Math.max(0, Math.floor((Date.now() - lastBackupMs) / 86_400_000))
    : null;
  const isStaleBackup = lastMeta !== null && daysSinceBackup !== null && daysSinceBackup >= 7;
  const isMissingBackup = lastMeta === null;
  const newJournalsDelta = lastMeta ? Math.max(0, journalsCount - lastMeta.journalsCount) : 0;
  const newInvoicesDelta = lastMeta ? Math.max(0, invoicesCount - lastMeta.invoicesCount) : 0;
  const hasUnsavedChanges = newJournalsDelta > 0 || newInvoicesDelta > 0;
  const backupAgeLabel =
    daysSinceBackup === null
      ? ''
      : daysSinceBackup === 0
      ? 'امروز'
      : `${toPersianDigits(daysSinceBackup)} روز پیش`;

  const handleExportEncrypted = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (exportPass.trim().length < 4) {
      setErrorMsg('برای امنیت فایل پشتیبان، رمز عبور حداقل ۴ کاراکتر وارد کنید.');
      return;
    }
    setBusyExport(true);
    try {
      const snap = createFullBackupSnapshot();
      const envelope = await encryptBackupPayload(JSON.stringify(snap), exportPass.trim());
      const blob = new Blob([JSON.stringify(envelope, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().slice(0, 10);
      const a = document.createElement('a');
      a.href = url;
      a.download = `billion-hesab-${fiscalYear}-${stamp}.bhesab.enc.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      const meta: EncryptedBackupMeta = {
        exportedAtIso: new Date().toISOString(),
        exportedAtShamsi: getTodayShamsi(),
        deviceId: getActiveDeviceShortCode() ?? 'LP',
        journalsCount,
        invoicesCount,
        inventoryCount,
        partiesCount,
      };
      recordEncryptedBackupMeta(meta);
      setLastMeta(meta);
      setExportPass('');
      setStatusMsg('فایل پشتیبان رمزگذاری‌شده AES-256-GCM با موفقیت دانلود شد.');
      onNotify('فایل پشتیبان رمزگذاری‌شده با موفقیت تهیه و دانلود شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در رمزگذاری فایل پشتیبان.');
    } finally {
      setBusyExport(false);
    }
  };

  const handleSelectRestoreFile = (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      try {
        const parsed = JSON.parse(reader.result);
        if (isEncryptedBackupEnvelope(parsed)) {
          if (restorePass.trim().length >= 4) {
            setBusyRestore(true);
            const plain = await decryptBackupPayload(parsed, restorePass.trim());
            onImportBackup(plain);
            setPendingEncryptedRaw(null);
            setRestorePass('');
            setStatusMsg('فایل رمزگذاری‌شده رمزگشایی و تمام اطلاعات بازیابی شد.');
            onClose();
          } else {
            setPendingEncryptedRaw(reader.result);
            setStatusMsg('فایل رمزگذاری‌شده شناسایی شد؛ رمز عبور فایل را وارد و تایید کنید.');
          }
        } else {
          onImportBackup(reader.result);
          setPendingEncryptedRaw(null);
          onClose();
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'فایل پشتیبان معتبر نیست یا رمز عبور نادرست است.'
        );
      } finally {
        setBusyRestore(false);
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmEncryptedRestore = async () => {
    if (!pendingEncryptedRaw) return;
    setErrorMsg(null);
    if (restorePass.trim().length < 4) {
      setErrorMsg('رمز عبور فایل را وارد کنید.');
      return;
    }
    setBusyRestore(true);
    try {
      const env = JSON.parse(pendingEncryptedRaw);
      const plain = await decryptBackupPayload(env, restorePass.trim());
      onImportBackup(plain);
      setPendingEncryptedRaw(null);
      setRestorePass('');
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'رمز عبور فایل نادرست است.');
    } finally {
      setBusyRestore(false);
    }
  };

  return (
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[90] flex items-end md:items-center justify-center md:p-4 bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="پشتیبان‌گیری رمزگذاری‌شده و انتقال بین دستگاه‌ها"
      onClick={onClose}
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, y: 24, scale: 0.97 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 18, scale: 0.97 } : undefined}
        transition={BH_SPRING_SOFT}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 sm:p-5 pb-[calc(1.1rem+env(safe-area-inset-bottom,0px))] max-h-[92dvh] overflow-y-auto flex flex-col gap-3.5 text-[12px]"
      >
        <BottomSheetGrabHandle />
        <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
          <div>
            <h2 className="font-title text-[15.5px] font-bold flex items-center gap-1.5">
              <Icon name="enhanced_encryption" className="w-[18px] h-[18px] text-indigo-600 dark:text-indigo-400" />
              <span>پشتیبان‌گیری رمزگذاری‌شده مطمئن (AES-256)</span>
            </h2>
            <p className="text-[11px] text-light-on-surface-variant mt-0.5">
              {companyName} · انتقال امن اطلاعات بین لپ‌تاپ مغازه و موبایل‌های احسان و مهران بدون وابستگی به سرور
            </p>
          </div>
          <motion.button
            type="button"
            whileTap={motionAllowed ? { scale: 0.92 } : undefined}
            onClick={onClose}
            aria-label="بستن پنجره پشتیبان‌گیری"
            className="p-1.5 rounded-lg hover:bg-light-surface-container cursor-pointer"
          >
            <Icon name="close" className="w-[18px] h-[18px]" />
          </motion.button>
        </div>

        {/* Live Data Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          <div className="p-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60">
            <div className="text-[10.5px] text-light-on-surface-variant">اسناد مالی</div>
            <div className="font-bold text-[14px] tabular-nums">{toPersianDigits(journalsCount)}</div>
          </div>
          <div className="p-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60">
            <div className="text-[10.5px] text-light-on-surface-variant">فاکتورها</div>
            <div className="font-bold text-[14px] tabular-nums">{toPersianDigits(invoicesCount)}</div>
          </div>
          <div className="p-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60">
            <div className="text-[10.5px] text-light-on-surface-variant">کالاهای انبار</div>
            <div className="font-bold text-[14px] tabular-nums">{toPersianDigits(inventoryCount)}</div>
          </div>
          <div className="p-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60">
            <div className="text-[10.5px] text-light-on-surface-variant">طرف‌حساب‌ها</div>
            <div className="font-bold text-[14px] tabular-nums">{toPersianDigits(partiesCount)}</div>
          </div>
        </div>

        <div
          className={`px-3 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-[11px] ${
            isMissingBackup || isStaleBackup
              ? 'bg-amber-500/12 border-amber-500/35 text-amber-900 dark:text-amber-200'
              : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <span className="font-semibold inline-flex items-center gap-1.5">
            <Icon
              name={isMissingBackup || isStaleBackup ? 'warning' : 'verified_user'}
              className="w-[15px] h-[15px] shrink-0"
            />
            {isMissingBackup
              ? 'هنوز هیچ بکاپ رمزگذاری‌شده‌ای تهیه نشده است — پیشنهاد می‌شود هم‌اکنون یک نسخه امن بگیرید.'
              : isStaleBackup
              ? `${toPersianDigits(daysSinceBackup ?? 0)} روز از آخرین بکاپ گذشته است (دستگاه ${lastMeta.deviceId}) — تهیه بکاپ جدید توصیه می‌شود.`
              : `آخرین بکاپ رمزگذاری‌شده: ${toPersianDigits(lastMeta.exportedAtShamsi)} (${backupAgeLabel} · دستگاه ${lastMeta.deviceId})`}
          </span>
          {lastMeta && (
            <span className="tabular-nums opacity-90">
              {toPersianDigits(lastMeta.journalsCount)} سند · {toPersianDigits(lastMeta.invoicesCount)} فاکتور
              {hasUnsavedChanges && (
                <strong className="ms-1.5 font-bold">
                  (جدید: {newJournalsDelta > 0 ? `${toPersianDigits(newJournalsDelta)} سند` : ''}
                  {newJournalsDelta > 0 && newInvoicesDelta > 0 ? '، ' : ''}
                  {newInvoicesDelta > 0 ? `${toPersianDigits(newInvoicesDelta)} فاکتور` : ''})
                </strong>
              )}
            </span>
          )}
        </div>

        <AnimatePresence initial={false}>
          {errorMsg && (
            <motion.div
              key="enc-err"
              initial={motionAllowed ? { opacity: 0, y: -6 } : false}
              animate={{ opacity: 1, y: 0 }}
              exit={motionAllowed ? { opacity: 0, y: -4 } : undefined}
              transition={BH_TRANSITION_FAST}
              className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-800 dark:text-rose-200 text-[11.5px] font-semibold"
            >
              {errorMsg}
            </motion.div>
          )}
          {statusMsg && (
            <motion.div
              key="enc-status"
              initial={motionAllowed ? { opacity: 0, y: -6 } : false}
              animate={{ opacity: 1, y: 0 }}
              exit={motionAllowed ? { opacity: 0, y: -4 } : undefined}
              transition={BH_TRANSITION_FAST}
              className="px-3 py-2 rounded-xl bg-indigo-500/12 border border-indigo-500/30 text-indigo-800 dark:text-indigo-200 text-[11.5px] font-semibold"
            >
              {statusMsg}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Export Form */}
        <form
          onSubmit={handleExportEncrypted}
          className="p-3.5 rounded-xl bg-indigo-600/8 border border-indigo-500/25 flex flex-col gap-2.5"
        >
          <div className="font-bold text-[12.5px] flex items-center gap-1.5">
            <Icon name="lock" className="w-[16px] h-[16px] text-indigo-600 dark:text-indigo-300" />
            <span>۱. دریافت فایل پشتیبان رمزگذاری‌شده (.bhesab.enc.json)</span>
          </div>
          <p className="text-[11px] text-light-on-surface-variant">
            فایل خروجی با استاندارد AES-256-GCM و کلید PBKDF2 قفل می‌شود و در واتساپ، تلگرام یا فلش کاملاً غیرقابل خواندن است.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={exportPass}
              onChange={(e) => setExportPass(e.target.value)}
              placeholder="رمز عبور فایل بکاپ (حداقل ۴ کاراکتر)"
              className="flex-1 min-w-[180px] min-h-[42px] md:min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-[13px] md:text-[12px]"
            />
            <motion.button
              type="submit"
              disabled={busyExport}
              whileHover={motionAllowed && !busyExport ? { scale: 1.015 } : undefined}
              whileTap={motionAllowed && !busyExport ? { scale: 0.97 } : undefined}
              transition={BH_TRANSITION_FAST}
              className="min-h-[42px] md:min-h-[36px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer disabled:opacity-60"
            >
              {busyExport ? 'در حال رمزگذاری...' : 'دانلود بکاپ امن'}
            </motion.button>
          </div>
        </form>

        {/* Restore Box */}
        <div className="p-3.5 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-[12.5px] flex items-center gap-1.5">
                <Icon name="restore" className="w-[16px] h-[16px] text-emerald-600 dark:text-emerald-400" />
                <span>۲. بازیابی روی دستگاه جدید (لپ‌تاپ یا موبایل)</span>
              </div>
              <div className="text-[11px] text-light-on-surface-variant">
                فایل <span dir="ltr" className="font-mono">.bhesab.enc.json</span> یا <span dir="ltr" className="font-mono">.json</span> را انتخاب کنید.
              </div>
            </div>
            <label className="min-h-[40px] md:min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer">
              <Icon name="upload_file" className="w-[16px] h-[16px]" />
              <span>انتخاب فایل بکاپ</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  handleSelectRestoreFile(file);
                }}
              />
            </label>
          </div>

          <AnimatePresence initial={false}>
            {pendingEncryptedRaw && (
              <motion.div
                key="pending-enc-restore"
                initial={motionAllowed ? { opacity: 0, height: 0 } : false}
                animate={{ opacity: 1, height: 'auto' }}
                exit={motionAllowed ? { opacity: 0, height: 0 } : undefined}
                transition={BH_SPRING}
                className="overflow-hidden flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant/60"
              >
                <input
                  type="password"
                  dir="ltr"
                  autoComplete="current-password"
                  value={restorePass}
                  onChange={(e) => setRestorePass(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleConfirmEncryptedRestore();
                    }
                  }}
                  placeholder="رمز عبور فایل رمزگذاری‌شده..."
                  className="flex-1 min-w-[180px] min-h-[42px] md:min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-[13px] md:text-[12px]"
                />
                <motion.button
                  type="button"
                  disabled={busyRestore}
                  whileTap={motionAllowed && !busyRestore ? { scale: 0.97 } : undefined}
                  transition={BH_TRANSITION_FAST}
                  onClick={() => void handleConfirmEncryptedRestore()}
                  className="min-h-[42px] md:min-h-[36px] px-4 py-1.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {busyRestore ? 'در حال رمزگشایی...' : 'تایید و بازیابی'}
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
  );
};
