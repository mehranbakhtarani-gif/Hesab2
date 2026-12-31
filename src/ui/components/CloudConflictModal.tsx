import React from 'react';
import { motion } from 'motion/react';
import {
  countCollectionRecords,
  getCloudCollectionLabel,
  type CloudSyncConflict,
} from '../../core/services/cloudSyncService';
import { toPersianDigits } from '../../core/domain/accountingData';
import { Icon } from './Icon';
import { BH_SPRING, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

interface CloudConflictModalProps {
  conflicts: CloudSyncConflict[];
  busyKey: string | null;
  onResolveOne: (conflict: CloudSyncConflict, resolution: 'local' | 'server') => void;
  onResolveAll: (resolution: 'local' | 'server') => void;
  onClose: () => void;
}

function formatRecordCount(payload: unknown): string {
  const count = countCollectionRecords(payload);
  if (count === null) return 'نامشخص';
  if (Array.isArray(payload)) return `${toPersianDigits(count)} ردیف`;
  return `${toPersianDigits(count)} بخش`;
}

function formatTimestamp(raw: string): string {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fa-IR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export const CloudConflictModal: React.FC<CloudConflictModalProps> = ({
  conflicts,
  busyKey,
  onResolveOne,
  onResolveAll,
  onClose,
}) => {
  const motionAllowed = useMotionAllowed();
  if (conflicts.length === 0) return null;

  const isAllBusy = busyKey === '__all__';

  return (
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="حل تعارض نسخه‌های همگام‌سازی"
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, scale: 0.95, y: 12 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={motionAllowed ? { opacity: 0, scale: 0.96, y: 8 } : undefined}
        transition={BH_SPRING}
        className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-amber-500/40 shadow-2xl overflow-hidden text-[12px] pb-[env(safe-area-inset-bottom,0px)]"
      >
        <div className="sm:hidden bh-sheet-handle mt-2 mb-0" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3 p-4 border-b border-light-outline-variant dark:border-dark-outline-variant bg-amber-500/10">
          <div className="flex items-start gap-2.5 min-w-0">
            <Icon name="sync_problem" className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h3 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
                حل تعارض نسخه‌ها ({toPersianDigits(conflicts.length)} بخش)
              </h3>
              <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                برخی بخش‌ها هم‌زمان در این دستگاه و در سرور مرکزی تغییر کرده‌اند. انتخاب نسخه برای هر بخش، فقط همان بخش را به‌روزرسانی می‌کند و به سایر بخش‌ها آسیب نمی‌زند.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره حل تعارض"
            className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer shrink-0"
          >
            <Icon name="close" className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5">
          {conflicts.map((conflict) => {
            const label = getCloudCollectionLabel(conflict.storageKey);
            const rowBusy = isAllBusy || busyKey === conflict.storageKey;
            return (
              <div
                key={conflict.storageKey}
                className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 p-3 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-[12.5px] text-light-on-surface dark:text-dark-on-surface">
                    {label}
                  </div>
                  <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    آخرین تغییر سرور: {formatTimestamp(conflict.updatedAt)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg border border-sky-500/25 bg-sky-500/8 p-2.5">
                    <div className="font-semibold text-sky-800 dark:text-sky-200 mb-0.5">
                      نسخه این دستگاه
                    </div>
                    <div className="text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      تعداد: {formatRecordCount(conflict.localPayloadJson)} · نسخه{' '}
                      {toPersianDigits(conflict.expectedRevision)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/8 p-2.5">
                    <div className="font-semibold text-emerald-800 dark:text-emerald-200 mb-0.5">
                      نسخه سرور مرکزی
                    </div>
                    <div className="text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      تعداد: {formatRecordCount(conflict.serverPayloadJson)} · نسخه{' '}
                      {toPersianDigits(conflict.serverRevision)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => onResolveOne(conflict, 'local')}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold text-[11.5px] cursor-pointer disabled:opacity-50"
                  >
                    {rowBusy ? 'در حال اعمال...' : 'نگه‌داشتن نسخه این دستگاه'}
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => onResolveOne(conflict, 'server')}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11.5px] cursor-pointer disabled:opacity-50"
                  >
                    {rowBusy ? 'در حال اعمال...' : 'دریافت نسخه سرور'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-3 sm:p-4 border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={onClose}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-light-outline-variant text-[11.5px] font-semibold cursor-pointer disabled:opacity-50"
          >
            بررسی بعدی
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => onResolveAll('local')}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-sky-600/15 border border-sky-500/35 text-sky-800 dark:text-sky-200 font-semibold text-[11.5px] cursor-pointer disabled:opacity-50"
            >
              اعمال همه از این دستگاه
            </button>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => onResolveAll('server')}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600/15 border border-emerald-500/35 text-emerald-800 dark:text-emerald-200 font-semibold text-[11.5px] cursor-pointer disabled:opacity-50"
            >
              دریافت همه از سرور
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
