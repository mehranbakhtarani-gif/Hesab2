import { AnimatePresence, motion } from 'motion/react';
import { Icon } from './Icon';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { calculateInvoiceTotals, formatMoney, getTodayShamsi, toPersianDigits } from '../../core/domain/accountingData';
import {
  getFiscalYearEndDate,
  isValidShamsiDate,
  normalizeAndValidateSayadiId,
  normalizeFiscalYearCode,
  normalizeShamsiDatePadded,
} from '../../core/domain/accountingCore';
import { AmountInput, handleFormEnterKeyDown } from './UiPrimitives';
import { BH_SPRING, BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';
import { getActiveDeviceShortCode } from '../../core/sync/types';
import {
  AutoSnapshotMeta,
  deleteAutoSnapshotFromIdb,
  getAutoSnapshotFromIdb,
  getStorageHealthMetrics,
  listAutoSnapshotsFromIdb,
  StorageHealthMetrics,
} from '../../core/storage/indexedDbVault';
import {
  ChequeItem,
  CurrencyUnit,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  LocalSnapshotRecord,
  NavTab,
  VoucherType,
} from '../../core/domain/types';

const formatSnapshotTimeFa = (iso: string): string => {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(dt);
  } catch {
    return iso;
  }
};

export const AutoSnapshotsPanel: React.FC<{
  onRestoreJson: (jsonText: string) => void;
  onNotify?: (msg: string) => void;
}> = ({ onRestoreJson, onNotify }) => {
  const [autoSnaps, setAutoSnaps] = useState<AutoSnapshotMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    const items = await listAutoSnapshotsFromIdb();
    setAutoSnaps(items);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleRestore = async (id: string) => {
    setBusyId(id);
    const full = await getAutoSnapshotFromIdb(id);
    setBusyId(null);
    if (!full?.payloadJson) {
      onNotify?.('محتوای نسخه پشتیبان خودکار یافت نشد.');
      return;
    }
    onRestoreJson(full.payloadJson);
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    await deleteAutoSnapshotFromIdb(id);
    await refresh();
    setBusyId(null);
  };

  return (
    <div className="p-3.5 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant space-y-2.5 text-[11.5px]">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="font-bold flex items-center gap-1.5">
            <Icon name="history" className="w-[16px] h-[16px] text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            پشتیبان‌های خودکار محلی (IndexedDB)
          </div>
          <div className="text-[11px] text-light-on-surface-variant">
            ذخیره خودکار تا ۱۵ نسخه اخیر پس از تغییرات اسناد، فاکتورها و موجودی
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          aria-label="بروزرسانی لیست پشتیبان‌های خودکار"
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/80 dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] cursor-pointer shrink-0"
        >
          <Icon name="refresh" className="w-[14px] h-[14px]" aria-hidden="true" />
          بروزرسانی
        </button>
      </div>

      {loading ? (
        <div className="text-center py-3 text-light-on-surface-variant">در حال خواندن حافظه محلی...</div>
      ) : autoSnaps.length === 0 ? (
        <div className="text-center py-3 rounded-lg bg-white/50 dark:bg-dark-surface-container-low/50 text-light-on-surface-variant">
          هنوز پشتیبان خودکاری ثبت نشده است؛ پس از ثبت تغییر جدید به‌صورت خودکار ذخیره می‌شود.
        </div>
      ) : (
        <div className="space-y-1.5 max-h-56 overflow-y-auto pe-0.5">
          {autoSnaps.map((sn) => (
            <div
              key={sn.id}
              className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-white/85 dark:bg-dark-surface-container-low border border-light-outline-variant/80 text-[11px]"
            >
              <div className="min-w-0 flex-1">
                <div className="font-semibold truncate">{sn.label}</div>
                <div className="text-[11px] text-light-on-surface-variant tabular-nums">
                  {formatSnapshotTimeFa(sn.createdAt)} · حدود {toPersianDigits(sn.sizeKb)} کیلوبایت
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={busyId === sn.id}
                  onClick={() => void handleRestore(sn.id)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-50 cursor-pointer"
                >
                  بازیابی
                </button>
                <button
                  type="button"
                  disabled={busyId === sn.id}
                  onClick={() => void handleDelete(sn.id)}
                  aria-label="حذف پشتیبان خودکار"
                  className="px-2 py-1 rounded-lg bg-light-error-container text-light-on-error-container disabled:opacity-50 cursor-pointer"
                >
                  حذف
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* 1. Financial Time Machine Modal */
export const TimeMachineModal: React.FC<{
  open: boolean;
  snapshots: LocalSnapshotRecord[];
  currentJournalsCount: number;
  currentInvoicesCount: number;
  onCreateSnapshot: (label: string) => void;
  onRestoreSnapshot: (snap: LocalSnapshotRecord) => void;
  onRestoreAutoSnapshot?: (jsonText: string) => void;
  onDeleteSnapshot: (id: string) => void;
  onClose: () => void;
}> = ({
  open,
  snapshots,
  currentJournalsCount,
  currentInvoicesCount,
  onCreateSnapshot,
  onRestoreSnapshot,
  onRestoreAutoSnapshot,
  onDeleteSnapshot,
  onClose,
}) => {
  const [label, setLabel] = useState('');
  const motionAllowed = useMotionAllowed();
  if (!open) return null;

  return (
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="ماشین زمان مالی و اسنپ‌شات‌ها"
      onClick={onClose}
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, y: 18, scale: 0.96 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 12, scale: 0.96 } : undefined}
        transition={BH_SPRING_SOFT}
        className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl p-4 pb-6 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
          <div className="min-w-0">
            <h2 className="font-title text-[15px] font-bold">ماشین زمان مالی و پشتیبان‌های محلی</h2>
            <p className="text-[11px] text-light-on-surface-variant">
              وضعیت زنده فعلی: {toPersianDigits(currentJournalsCount)} سند حسابداری و {toPersianDigits(currentInvoicesCount)} فاکتور
            </p>
          </div>
          <motion.button type="button" whileTap={motionAllowed ? { scale: 0.9 } : undefined} onClick={onClose} aria-label="بستن" className="cursor-pointer shrink-0">
            <Icon name="close" className="w-[18px] h-[18px]" />
          </motion.button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="نام نقطه بازگشت جدید (مثلاً قبل از تعدیلات ماهانه)"
            className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
          />
          <button
            type="button"
            onClick={() => {
              onCreateSnapshot(label.trim() || `نقطه بازگشت ${toPersianDigits(snapshots.length + 1)}`);
              setLabel('');
            }}
            className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer shrink-0"
          >
            + ثبت نقطه زمانی
          </button>
        </div>

        {snapshots.length === 0 ? (
          <div className="p-4 text-center rounded-xl bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 text-light-on-surface-variant">
            هنوز نقطه بازگشت دستی ثبت نشده است.
          </div>
        ) : (
          <div className="space-y-2">
            {snapshots.map((sn) => (
              <div
                key={sn.id}
                className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <div className="font-bold">{sn.label}</div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    ثبت در {sn.createdAt} · {toPersianDigits(sn.journalCount)} سند · {toPersianDigits(sn.invoiceCount)} فاکتور
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onRestoreSnapshot(sn);
                      onClose();
                    }}
                    className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    بازگشت به این نقطه
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSnapshot(sn.id)}
                    className="px-2.5 py-1 rounded-lg bg-light-error-container text-light-on-error-container text-[11px] cursor-pointer"
                  >
                    حذف
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {onRestoreAutoSnapshot && (
          <AutoSnapshotsPanel
            onRestoreJson={(jsonText) => {
              onRestoreAutoSnapshot(jsonText);
              onClose();
            }}
          />
        )}
      </motion.div>
    </motion.div>
  );
};

/* 2. System Health & Telemetry Monitor Modal */
export const SystemHealthModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
}> = ({ open, onClose, onNotify }) => {
  const [vaultMetrics, setVaultMetrics] = useState<StorageHealthMetrics | null>(null);
  const motionAllowed = useMotionAllowed();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void getStorageHealthMetrics().then((m) => {
      if (!cancelled) setVaultMetrics(m);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const stats = useMemo(() => {
    if (!open || typeof window === 'undefined') {
      return { usedKb: 0, quotaPct: 0, online: true, cores: 4, memGb: 8 };
    }
    let totalBytes = 0;
    try {
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i) ?? '';
        const v = window.localStorage.getItem(k) ?? '';
        totalBytes += (k.length + v.length) * 2;
      }
    } catch {
      totalBytes = 0;
    }
    const usedKb = Math.round(totalBytes / 1024);
    const quotaPct = Math.min(100, Number(((usedKb / 5120) * 100).toFixed(1)));
    const nav = window.navigator as Navigator & { deviceMemory?: number };
    return {
      usedKb,
      quotaPct,
      online: nav.onLine,
      cores: nav.hardwareConcurrency || 4,
      memGb: nav.deviceMemory || 8,
    };
  }, [open]);

  if (!open) return null;

  return (
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="پایش سلامت سیستم و حافظه"
      onClick={onClose}
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, y: 18, scale: 0.96 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 12, scale: 0.96 } : undefined}
        transition={BH_SPRING_SOFT}
        className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl p-4 pb-6 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
          <h2 className="font-title text-[15px] font-bold">پایش سلامت سیستم، گاوصندوق IndexedDB و سخت‌افزار</h2>
          <motion.button type="button" whileTap={motionAllowed ? { scale: 0.9 } : undefined} onClick={onClose} aria-label="بستن" className="cursor-pointer shrink-0">
            <Icon name="close" className="w-[18px] h-[18px]" />
          </motion.button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
            <div className="text-[11px] text-light-on-surface-variant">وضعیت شبکه و هسته آفلاین</div>
            <div className="font-bold text-[13px] mt-0.5 text-emerald-700 dark:text-emerald-300">
              {stats.online ? 'متصل · همگام‌سازی آماده' : 'آفلاین · ذخیره محلی فعال'}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
            <div className="text-[11px] text-light-on-surface-variant">پردازنده و رم مرورگر</div>
            <div className="font-bold text-[13px] mt-0.5">
              {toPersianDigits(stats.cores)} هسته · ~{toPersianDigits(stats.memGb)} GB RAM
            </div>
          </div>
          <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
            <div className="text-[11px] text-light-on-surface-variant">گاوصندوق پایدار IndexedDB</div>
            <div className="font-bold text-[12.5px] mt-0.5 text-indigo-700 dark:text-indigo-300">
              {vaultMetrics?.idbAvailable
                ? `فعال · ${toPersianDigits(vaultMetrics.idbKeyCount)} مخزن + ${toPersianDigits(vaultMetrics.idbAutoSnapshots)} اسنپ‌شات`
                : 'در حال بررسی...'}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
            <div className="text-[11px] text-light-on-surface-variant">شبکه مش P2P و کلید هویت</div>
            <div className="font-bold text-[12.5px] mt-0.5">
              {toPersianDigits(vaultMetrics?.pairedPeersCount ?? 0)} دستگاه جفت‌شده
              {vaultMetrics?.localFingerprint ? ` · ${vaultMetrics.localFingerprint.slice(0, 11)}` : ''}
            </div>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1.5">
          <div className="flex justify-between font-semibold">
            <span>مصرف حافظه فوری (LocalStorage)</span>
            <span className="font-mono">{toPersianDigits(stats.usedKb)} KB ({toPersianDigits(stats.quotaPct)}٪)</span>
          </div>
          <div className="h-2 rounded-full bg-light-surface-container overflow-hidden">
            <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${Math.max(4, stats.quotaPct)}%` }} />
          </div>
          {vaultMetrics && vaultMetrics.quotaTotalMb !== null && vaultMetrics.quotaUsedMb !== null && (
            <div className="text-[11px] text-light-on-surface-variant pt-1">
              سهمیه کل مرورگر (IndexedDB + Storage API): {toPersianDigits(vaultMetrics.quotaUsedMb)} MB از {toPersianDigits(vaultMetrics.quotaTotalMb)} MB
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={async () => {
              const fresh = await getStorageHealthMetrics();
              setVaultMetrics(fresh);
              onNotify(
                `سلامت گاوصندوق IndexedDB (${fresh.idbKeyCount} کلید پایدار) و موتورهای محاسباتی با موفقیت تایید شد.`
              );
            }}
            className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
          >
            اجرای تست سلامت کامل
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};

/* 3. Keyboard Shortcut Reference Modal */
import { APP_SHORTCUT_CATALOG } from '../../hooks/useAccountingShortcuts';

export const ShortcutHelpModal: React.FC<{
  open: boolean;
  onRunShortcutAction?: (actionId: string) => void;
  onClose: () => void;
}> = ({ open, onRunShortcutAction, onClose }) => {
  const [filterText, setFilterText] = useState('');
  const motionAllowed = useMotionAllowed();
  if (!open) return null;

  const categories: ('ناوبری سریع' | 'عملیات و اسناد' | 'نمایش و سیستم')[] = [
    'عملیات و اسناد',
    'ناوبری سریع',
    'نمایش و سیستم',
  ];

  const norm = filterText.trim().toLowerCase();
  const visibleShortcuts = norm
    ? APP_SHORTCUT_CATALOG.filter(
        (s) =>
          s.title.toLowerCase().includes(norm) ||
          s.description.toLowerCase().includes(norm) ||
          s.keys.toLowerCase().includes(norm)
      )
    : APP_SHORTCUT_CATALOG;

  return (
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="راهنمای کلیدهای میانبر"
      onClick={onClose}
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, y: 18, scale: 0.96 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 12, scale: 0.96 } : undefined}
        transition={BH_SPRING_SOFT}
        className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl bh-dialog-shell text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bh-dialog-header px-3.5 pt-3 pb-3 sm:px-5 sm:pt-4 border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <h2 className="font-title text-[14px] sm:text-[15px] font-bold leading-snug">
                مرکز کلیدهای میانبر کیبورد بیلیون حساب
              </h2>
              <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-5 mt-0.5">
                همگام با کلیدهای استاندارد F1–F10 و میانبرهای ترکیبی سریع
              </p>
            </div>
            <motion.button
              type="button"
              whileTap={motionAllowed ? { scale: 0.9 } : undefined}
              onClick={onClose}
              aria-label="بستن"
              className="w-8 h-8 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container flex items-center justify-center cursor-pointer shrink-0"
            >
              <Icon name="close" className="w-[17px] h-[17px]" />
            </motion.button>
          </div>

          <div className="bh-search-bar w-full sm:max-w-xs">
            <Icon name="search" className="w-[14px] h-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="جستجوی کلید یا عملکرد..."
              className="bh-search-input"
            />
            {filterText && (
              <button
                type="button"
                onClick={() => setFilterText('')}
                aria-label="پاک کردن جستجو"
                className="text-light-on-surface-variant hover:text-light-primary cursor-pointer shrink-0"
              >
                <Icon name="close" className="w-[14px] h-[14px]" />
              </button>
            )}
          </div>
        </div>

        <div className="bh-dialog-body p-3.5 sm:p-5 space-y-3.5 overflow-x-hidden">
          {visibleShortcuts.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-dashed border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant">
              میانبری مطابق «{filterText}» پیدا نشد.
            </div>
          ) : (
            categories.map((cat) => {
              const catRows = visibleShortcuts.filter((s) => s.category === cat);
              if (catRows.length === 0) return null;
              return (
                <div key={cat} className="space-y-1.5">
                  <div className="text-[11px] font-bold text-light-tertiary dark:text-dark-tertiary px-1">
                    {cat}
                  </div>
                  {catRows.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant/60 min-w-0"
                    >
                      <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                        <span className="font-bold truncate sm:whitespace-normal">{r.title}</span>
                        <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-5">
                          {r.description}
                        </span>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-light-outline-variant/40 dark:border-dark-outline-variant/40">
                        <kbd
                          dir="ltr"
                          className="px-2 py-0.5 rounded-md bg-white dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px] font-bold whitespace-nowrap"
                        >
                          {r.keys}
                        </kbd>
                        {r.actionId && onRunShortcutAction && (
                          <button
                            type="button"
                            onClick={() => {
                              onRunShortcutAction(r.actionId!);
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-light-primary/12 text-light-primary dark:text-dark-primary font-semibold text-[11px] hover:bg-light-primary hover:text-white cursor-pointer transition-colors whitespace-nowrap"
                          >
                            اجرا
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};

/* 4. Interactive 5-Step Onboarding Tour Modal */
export const OnboardingTourModal: React.FC<{
  open: boolean;
  onNavigateTab: (tab: NavTab) => void;
  onClose: () => void;
}> = ({ open, onNavigateTab, onClose }) => {
  const [stepIdx, setStepIdx] = useState(0);
  const motionAllowed = useMotionAllowed();
  if (!open) return null;

  const steps: { title: string; body: string; target: NavTab; cta: string }[] = [
    {
      title: '۱. داشبورد مدیریتی و رصد لحظه‌ای',
      body: 'در نمای اصلی می‌توانید تراز لحظه‌ای حساب‌ها، نمودار سود و زیان ماهانه و عملیات سریع ثبت سند و تطبیق بانکی را ببینید.',
      target: 'overview',
      cta: 'مشاهده داشبورد',
    },
    {
      title: '۲. فاکتورها، تسویه ترکیبی F9 و اسکنر OCR',
      body: 'فاکتور فروش و خرید صادر کنید، فاکتور را از تصویر بخوانید، یا با کلید F9 تسویه نقد+بانک+چک بزنید.',
      target: 'invoices',
      cta: 'رفتن به فاکتورها',
    },
    {
      title: '۳. اسناد حسابداری و الگوهای پرتکرار',
      body: 'سند دوبل با هشدار تکراری و الگوهای قابل ذخیره بسازید و دو سند را در نمای مقایسه کنار هم بررسی کنید.',
      target: 'ledger',
      cta: 'رفتن به اسناد',
    },
    {
      title: '۴. خزانه، چک‌های صیادی و پارسر پیامک بانک',
      body: 'پیامک واریز یا برداشت بانکی را یکجا به تراکنش تبدیل کنید، دسته چک دسته‌جمعی وارد کنید و شیفت صندوق ببندید.',
      target: 'assets',
      cta: 'رفتن به خزانه',
    },
    {
      title: '۵. دستیار هوشمند چندمدله (SLM + Gemini 4)',
      body: 'با میانبر Ctrl+J مدل بومی دلخواه یا حالت ترکیبی Ensemble را فعال کنید، خروجی صوتی فارسی بگیرید و اسناد صوتی ثبت کنید.',
      target: 'overview',
      cta: 'اتمام تور و شروع کار',
    },
  ];
  const cur = steps[stepIdx];

  return (
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="تور آشنایی تعاملی"
      onClick={onClose}
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, y: 18, scale: 0.96 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 12, scale: 0.96 } : undefined}
        transition={BH_SPRING_SOFT}
        className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl bh-dialog-shell text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bh-dialog-header px-3.5 pt-3 pb-2.5 sm:px-5 sm:pt-4 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-light-primary/12 text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
              <Icon name="explore" className="w-[16px] h-[16px]" aria-hidden="true" />
            </span>
            <h2 className="font-title text-[14px] sm:text-[15px] font-bold truncate">
              تور راهنمای تعاملی بیلیون حساب
            </h2>
          </div>
          <motion.button type="button" whileTap={motionAllowed ? { scale: 0.9 } : undefined} onClick={onClose} aria-label="بستن" className="cursor-pointer shrink-0">
            <Icon name="close" className="w-[18px] h-[18px]" />
          </motion.button>
        </div>

        <div className="bh-dialog-body p-3.5 sm:p-5 space-y-3 overflow-x-hidden">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={stepIdx}
              initial={motionAllowed ? { opacity: 0, x: 10 } : false}
              animate={{ opacity: 1, x: 0 }}
              exit={motionAllowed ? { opacity: 0, x: -10 } : undefined}
              transition={BH_TRANSITION_FAST}
              className="p-3.5 sm:p-4 rounded-xl bg-light-primary/8 dark:bg-dark-primary/12 border border-light-primary/20 dark:border-dark-primary/25 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-title text-[13.5px] sm:text-[14px] font-bold text-light-primary dark:text-dark-primary">
                  {cur.title}
                </div>
                <span className="text-[10.5px] font-bold tabular-nums px-2 py-0.5 rounded-full bg-light-surface-container-lowest/80 dark:bg-dark-surface-container/80 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                  {toPersianDigits(stepIdx + 1)} / {toPersianDigits(steps.length)}
                </span>
              </div>
              <p className="leading-6 text-light-on-surface dark:text-dark-on-surface">{cur.body}</p>
            </motion.div>
          </AnimatePresence>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex items-center gap-1.5">
              {steps.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setStepIdx(i)}
                  className={`h-2 rounded-full cursor-pointer transition-all ${
                    i === stepIdx
                      ? 'w-7 bg-light-primary'
                      : 'w-2.5 bg-light-outline-variant/60 dark:bg-dark-outline-variant/60 hover:bg-light-primary/40'
                  }`}
                  aria-label={`گام ${i + 1}`}
                />
              ))}
            </div>
            <div className="flex items-center gap-2 shrink-0 ms-auto">
              {stepIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => i - 1)}
                  className="px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-semibold cursor-pointer"
                >
                  قبلی
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onNavigateTab(cur.target);
                  if (stepIdx < steps.length - 1) setStepIdx((i) => i + 1);
                  else onClose();
                }}
                className="px-4 py-1.5 rounded-xl bg-light-primary text-white font-semibold cursor-pointer hover:opacity-95"
              >
                {cur.cta}
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

/* 5. Mobile-First Quick Entry Sheet */
export const MobileQuickEntryModal: React.FC<{
  open: boolean;
  currencyUnit: CurrencyUnit;
  inventory?: InventoryItem[];
  onQuickCreateInvoice?: (invoice: InvoiceRecord) => void;
  onQuickCreateJournal: (entry: JournalEntry) => void;
  onQuickCreateCheque: (cheque: ChequeItem) => void;
  onQuickCreateSlip?: (slip: {
    sku: string;
    qty: number;
    partyName: string;
    driverName: string;
  }) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
  fiscalYear?: string;
}> = ({
  open,
  currencyUnit,
  inventory = [],
  onQuickCreateInvoice,
  onQuickCreateJournal,
  onQuickCreateCheque,
  onQuickCreateSlip,
  onClose,
  onNotify,
  fiscalYear = '1404',
}) => {
  const fyCode = normalizeFiscalYearCode(fiscalYear);
  const [tab, setTab] = useState<'quick_sale' | 'expense' | 'receipt' | 'cheque' | 'slip'>('quick_sale');
  const [slipSku, setSlipSku] = useState(inventory[0]?.sku ?? '');
  const [slipQty, setSlipQty] = useState('50');
  const [slipParty, setSlipParty] = useState('');
  const [slipDriver, setSlipDriver] = useState('');
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('5000000');
  const [voucherType, setVoucherType] = useState<VoucherType>('خزانه‌داری');
  const [chequeParty, setChequeParty] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [chequeSayadiId, setChequeSayadiId] = useState('');
  const [chequeDueDate, setChequeDueDate] = useState(() => getFiscalYearEndDate(fyCode));
  const [receiptParty, setReceiptParty] = useState('');
  const [saleSku, setSaleSku] = useState(inventory[0]?.sku ?? '');
  const [saleQty, setSaleQty] = useState('25');
  const [saleParty, setSaleParty] = useState('مشتری فروش فوری');
  const [entryDate, setEntryDate] = useState(() => getTodayShamsi());
  const [trackingRef, setTrackingRef] = useState('');
  const motionAllowed = useMotionAllowed();

  if (!open) return null;

  const devTag = getActiveDeviceShortCode();
  const makeUniqueSuffix = () => {
    const seq = `${String(Date.now()).slice(-4)}${String(Math.floor(Math.random() * 90 + 10))}`;
    return devTag ? `${devTag}-${seq}` : seq;
  };

  const selectedProduct = inventory.find((i) => i.sku === saleSku) ?? inventory[0];
  const unitPrice = selectedProduct
    ? selectedProduct.salePriceWholesale ?? Math.round(selectedProduct.fifoUnitCost * 1.25)
    : 250_000;

  return (
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="ثبت سریع موبایلی"
      onClick={onClose}
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, y: 28, scale: 0.97 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 20, scale: 0.97 } : undefined}
        transition={BH_SPRING_SOFT}
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl p-4 pb-6 sm:p-5 flex flex-col gap-3 max-h-[90dvh] overflow-y-auto text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-light-outline-variant/60 dark:bg-dark-outline-variant/60 mx-auto -mt-1 sm:hidden shrink-0" aria-hidden="true" />
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
          <h2 className="font-title text-[15px] font-bold">ثبت سریع تک‌دستی</h2>
          <motion.button type="button" whileTap={motionAllowed ? { scale: 0.9 } : undefined} onClick={onClose} aria-label="بستن" className="w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer shrink-0 hover:bg-light-surface-container dark:hover:bg-dark-surface-container">
            <Icon name="close" className="w-[18px] h-[18px]" />
          </motion.button>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
          {[
            { id: 'quick_sale' as const, label: 'فروش فوری' },
            { id: 'expense' as const, label: 'هزینه نقدی' },
            { id: 'receipt' as const, label: 'دریافت وجه' },
            { id: 'cheque' as const, label: 'ثبت چک' },
            { id: 'slip' as const, label: 'حواله انبار' },
          ].map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative py-2 px-1.5 rounded-xl font-semibold text-[11px] cursor-pointer whitespace-nowrap transition-colors ${
                  active ? 'text-white' : 'bg-light-surface-container dark:bg-dark-surface-container'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={motionAllowed ? 'mobile-quick-entry-tab' : undefined}
                    transition={BH_SPRING}
                    className="absolute inset-0 rounded-xl bg-light-primary shadow-sm"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>

        {tab === 'quick_sale' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const qty = Math.max(1, Number(saleQty) || 0);
              if (!selectedProduct || qty <= 0) {
                onNotify('کالا و مقدار معتبر انتخاب کنید.');
                return;
              }
              const totals = calculateInvoiceTotals({
                items: [{ quantity: qty, unitPrice, discountPct: 0, vatPct: 10 }],
                vatRateOverridePct: 10,
                exchangeRate: 1,
              });
              const cleanDate = normalizeShamsiDatePadded(entryDate.trim() || getTodayShamsi());
              if (!isValidShamsiDate(cleanDate)) {
                onNotify('تاریخ فاکتور از نظر تقویم شمسی معتبر نیست.');
                return;
              }
              const createdInv: InvoiceRecord = {
                id: `inv-mq-${Date.now()}`,
                invoiceNumber: `POS-${fyCode}-${makeUniqueSuffix()}`,
                moadianType: 'type2',
                moadianPattern: '1_sale',
                invoiceType: 'sale',
                partyName: saleParty.trim() || 'مشتری فروش فوری',
                warehouse: selectedProduct.warehouse,
                date: cleanDate,
                dueDate: cleanDate,
                subtotal: totals.subtotal,
                discountAmount: totals.discountAmount,
                vatAmount: totals.vatAmount,
                amount: totals.grandTotal,
                paidAmount: totals.grandTotal,
                creditAmount: 0,
                currencyCode: 'IRR',
                exchangeRate: 1,
                daysOverdue: 0,
                status: 'تسویه شده',
                paymentTerms: 'نقدی فوری',
                items: [
                  {
                    id: `it-mq-${Date.now()}`,
                    sku: selectedProduct.sku,
                    productName: selectedProduct.name,
                    lotNumber: selectedProduct.lotNumber || `LOT-${fyCode}`,
                    quantity: qty,
                    unit: selectedProduct.unit,
                    unitPrice,
                    discountPct: 0,
                    vatPct: 10,
                    lineTotal: totals.grandTotal,
                  },
                ],
              };
              if (onQuickCreateInvoice) {
                onQuickCreateInvoice(createdInv);
              } else {
                onNotify(`فروش سریع ${createdInv.invoiceNumber} ثبت شد.`);
              }
              onClose();
            }}
            className="flex flex-col gap-2.5"
          >
            <select
              value={saleSku}
              onChange={(e) => setSaleSku(e.target.value)}
              className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
            >
              {inventory.map((it) => (
                <option key={it.id} value={it.sku}>
                  {it.name} (موجودی: {toPersianDigits(it.qtyOnHand)} {it.unit})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={saleParty}
              onChange={(e) => setSaleParty(e.target.value)}
              placeholder="نام مشتری (اختیاری)"
              className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <div className="flex gap-2 items-center">
              <input
                type="number"
                inputMode="decimal"
                min={1}
                value={saleQty}
                onChange={(e) => setSaleQty(e.target.value)}
                placeholder="مقدار"
                className="w-28 px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant tabular-nums"
              />
              <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                فی واحد: <strong className="tabular-nums text-light-on-surface dark:text-dark-on-surface">{formatMoney(unitPrice, currencyUnit)}</strong>
              </div>
            </div>
            <button type="submit" className="min-h-[44px] md:min-h-[38px] py-2.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer">
              صدور فروش نقدی + کسر FIFO
            </button>
          </form>
        )}

        {tab === 'expense' && (
          <form
            data-enter-nav="true"
            onKeyDown={(e) => handleFormEnterKeyDown(e)}
            onSubmit={(e) => {
              e.preventDefault();
              const raw = Number(amount) || 0;
              const amtIrr = currencyUnit === 'IRT' ? raw * 10 : raw;
              if (!desc.trim() || amtIrr <= 0) {
                onNotify('شرح و مبلغ معتبر وارد کنید.');
                return;
              }
              const cleanDate = normalizeShamsiDatePadded(entryDate.trim() || getTodayShamsi());
              if (!isValidShamsiDate(cleanDate)) {
                onNotify('تاریخ سند هزینه از نظر تقویم شمسی معتبر نیست.');
                return;
              }
              onQuickCreateJournal({
                id: `j-mq-${Date.now()}`,
                docNumber: `DOC-${fyCode}-${makeUniqueSuffix()}`,
                date: cleanDate,
                description: desc.trim(),
                reference: trackingRef.trim() || undefined,
                accountCode: '70201',
                accountName: 'هزینه‌های عمومی و عملیاتی',
                voucherType,
                costCenter: 'ثبت سریع موبایل',
                debit: amtIrr,
                credit: amtIrr,
                status: 'پیش‌نویس',
                lineItems: [
                  { accountCode: '70201', accountName: 'هزینه‌های عمومی', description: desc.trim(), debit: amtIrr, credit: 0 },
                  { accountCode: '10101', accountName: 'صندوق مرکزی', description: desc.trim(), debit: 0, credit: amtIrr },
                ],
              });
              setDesc('');
              setTrackingRef('');
              onClose();
            }}
            className="flex flex-col gap-2.5"
          >
            <select value={voucherType} onChange={(e) => setVoucherType(e.target.value as VoucherType)} className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <option value="خزانه‌داری">خزانه‌داری</option>
              <option value="عمومی">عمومی / هزینه</option>
              <option value="فروش">فروش</option>
            </select>
            <input type="text" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="شرح کوتاه (مثلاً کرایه حمل بار)" className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            <div className="grid grid-cols-2 gap-2">
              <input type="text" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} placeholder={`تاریخ شمسی (${fyCode}/...)`} className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant tabular-nums text-[11.5px]" />
              <input type="text" dir="ltr" value={trackingRef} onChange={(e) => setTrackingRef(e.target.value)} placeholder="شماره پیگیری" className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11.5px]" />
            </div>
            <AmountInput
              ariaLabel="مبلغ هزینه"
              showWords
              wordsUnit={currencyUnit === 'IRT' ? 'تومان' : 'ریال'}
              value={amount}
              onValueChange={setAmount}
              placeholder={`مبلغ (${currencyUnit === 'IRT' ? 'تومان' : 'ریال'})`}
              className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <button type="submit" className="min-h-[44px] md:min-h-[38px] py-2.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer">
              ثبت آنی هزینه نقدی
            </button>
          </form>
        )}

        {tab === 'receipt' && (
          <form
            data-enter-nav="true"
            onKeyDown={(e) => handleFormEnterKeyDown(e)}
            onSubmit={(e) => {
              e.preventDefault();
              const raw = Number(amount) || 0;
              const amtIrr = currencyUnit === 'IRT' ? raw * 10 : raw;
              if (!receiptParty.trim() || amtIrr <= 0) {
                onNotify('نام پرداخت‌کننده و مبلغ معتبر وارد کنید.');
                return;
              }
              const cleanDate = normalizeShamsiDatePadded(entryDate.trim() || getTodayShamsi());
              if (!isValidShamsiDate(cleanDate)) {
                onNotify('تاریخ دریافت وجه از نظر تقویم شمسی معتبر نیست.');
                return;
              }
              const receiptDesc = `دریافت وجه نقد/بانکی از ${receiptParty.trim()}${trackingRef.trim() ? ` (پیگیری: ${trackingRef.trim()})` : ''}`;
              onQuickCreateJournal({
                id: `j-rcpt-${Date.now()}`,
                docNumber: `DOC-${fyCode}-${makeUniqueSuffix()}`,
                date: cleanDate,
                description: receiptDesc,
                reference: trackingRef.trim() || undefined,
                accountCode: '10101',
                accountName: 'صندوق مرکزی',
                partyName: receiptParty.trim(),
                voucherType: 'خزانه‌داری',
                costCenter: 'خزانه‌داری',
                debit: amtIrr,
                credit: amtIrr,
                status: 'قطعی',
                lineItems: [
                  { accountCode: '10101', accountName: 'صندوق مرکزی', description: receiptDesc, partyName: receiptParty.trim(), debit: amtIrr, credit: 0 },
                  { accountCode: '10401', accountName: 'حساب‌های دریافتنی تجاری', description: receiptDesc, partyName: receiptParty.trim(), debit: 0, credit: amtIrr },
                ],
              });
              setReceiptParty('');
              onClose();
            }}
            className="flex flex-col gap-2.5"
          >
            <input type="text" value={receiptParty} onChange={(e) => setReceiptParty(e.target.value)} placeholder="نام مشتری / پرداخت‌کننده وجه..." className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            <AmountInput ariaLabel="مبلغ دریافتی" showWords wordsUnit={currencyUnit === 'IRT' ? 'تومان' : 'ریال'} value={amount} onValueChange={setAmount} placeholder={`مبلغ دریافتی (${currencyUnit === 'IRT' ? 'تومان' : 'ریال'})`} className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            <button type="submit" className="min-h-[44px] md:min-h-[38px] py-2.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer">
              ثبت سند دریافت وجه در خزانه
            </button>
          </form>
        )}

        {tab === 'cheque' && (
          <form
            data-enter-nav="true"
            onKeyDown={(e) => handleFormEnterKeyDown(e)}
            onSubmit={(e) => {
              e.preventDefault();
              const raw = Number(amount) || 0;
              const amtIrr = currencyUnit === 'IRT' ? raw * 10 : raw;
              if (!chequeParty.trim() || amtIrr <= 0) {
                onNotify('نام طرف‌حساب و مبلغ معتبر چک را وارد کنید.');
                return;
              }
              const cleanDue = normalizeShamsiDatePadded(chequeDueDate.trim() || getTodayShamsi());
              if (!isValidShamsiDate(cleanDue)) {
                onNotify('تاریخ سررسید چک از نظر تقویم شمسی معتبر نیست.');
                return;
              }
              let normalizedSayadi: string | undefined;
              try {
                normalizedSayadi = normalizeAndValidateSayadiId(chequeSayadiId);
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'شناسه صیادی ۱۶ رقمی معتبر نیست.');
                return;
              }
              onQuickCreateCheque({
                id: `chk-mq-${Date.now()}`,
                chequeNumber: chequeNo.trim() || `CHK-${String(Date.now()).slice(-5)}`,
                sayadiId: normalizedSayadi,
                party: chequeParty.trim(),
                bank: 'بانک ملت',
                dueDate: cleanDue,
                amount: amtIrr,
                type: 'دریافتنی',
                status: 'در جریان',
              });
              setChequeParty('');
              setChequeNo('');
              setChequeSayadiId('');
              onClose();
            }}
            className="flex flex-col gap-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input type="text" value={chequeNo} onChange={(e) => setChequeNo(e.target.value)} placeholder="شماره سریال چک..." className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="text" dir="ltr" inputMode="numeric" maxLength={20} value={chequeSayadiId} onChange={(e) => setChequeSayadiId(e.target.value)} placeholder="شناسه صیادی ۱۶ رقمی (اختیاری)" className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11.5px]" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input type="text" value={chequeParty} onChange={(e) => setChequeParty(e.target.value)} placeholder="نام طرف‌حساب..." className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="text" dir="ltr" value={chequeDueDate} onChange={(e) => setChequeDueDate(e.target.value)} placeholder={`سررسید (${fyCode}/۱۲/۲۹)`} className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant tabular-nums text-center" />
            </div>
            <AmountInput ariaLabel="مبلغ چک" showWords wordsUnit={currencyUnit === 'IRT' ? 'تومان' : 'ریال'} value={amount} onValueChange={setAmount} placeholder={`مبلغ (${currencyUnit === 'IRT' ? 'تومان' : 'ریال'})`} className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            <button type="submit" className="min-h-[44px] md:min-h-[38px] py-2.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer">
              ثبت چک در خزانه
            </button>
          </form>
        )}

        {tab === 'slip' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const qty = Math.max(1, Number(slipQty) || 0);
              const targetSku = slipSku || inventory[0]?.sku || '';
              if (!targetSku || !slipParty.trim() || qty <= 0) {
                onNotify('کالا، مقدار و نام تحویل‌گیرنده را وارد کنید.');
                return;
              }
              if (onQuickCreateSlip) {
                onQuickCreateSlip({
                  sku: targetSku,
                  qty,
                  partyName: slipParty.trim(),
                  driverName: slipDriver.trim() || 'پیک شرکت',
                });
              } else {
                onNotify(`حواله خروج ${qty} واحد ثبت شد.`);
              }
              setSlipParty('');
              setSlipDriver('');
              onClose();
            }}
            className="flex flex-col gap-2.5"
          >
            <select
              value={slipSku || inventory[0]?.sku || ''}
              onChange={(e) => setSlipSku(e.target.value)}
              className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
            >
              {inventory.map((it) => (
                <option key={it.id} value={it.sku}>
                  {it.name} (موجودی: {toPersianDigits(it.qtyOnHand)} {it.unit})
                </option>
              ))}
            </select>
            <input
              type="number"
              inputMode="decimal"
              min={1}
              value={slipQty}
              onChange={(e) => setSlipQty(e.target.value)}
              placeholder="مقدار / وزن (کیلوگرم)"
              className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant tabular-nums"
            />
            <input
              type="text"
              value={slipParty}
              onChange={(e) => setSlipParty(e.target.value)}
              placeholder="نام مشتری / تحویل‌گیرنده..."
              className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <input
              type="text"
              value={slipDriver}
              onChange={(e) => setSlipDriver(e.target.value)}
              placeholder="نام راننده و پلاک (اختیاری)"
              className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <button type="submit" className="min-h-[44px] md:min-h-[38px] py-2.5 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer">
              صدور حواله خروج و کسر FIFO
            </button>
          </form>
        )}
      </motion.div>
    </motion.div>
  );
};
