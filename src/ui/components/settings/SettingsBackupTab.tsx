import React, { Suspense, lazy, useState } from 'react';
import { getTodayShamsi, toPersianDigits } from '../../../core/domain/accountingData';
import type { CompanySettings, LocalSnapshotRecord } from '../../../core/domain/types';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  isEncryptedBackupEnvelope,
} from '../../../core/services/parityEngines';
import {
  createFullBackupSnapshot,
  recordEncryptedBackupMeta,
} from '../../../core/storage/localStorage';
import { getActiveDeviceShortCode } from '../../../core/sync/types';
import { Icon } from '../Icon';
import { AutoSnapshotsPanel } from '../UtilityModals';

const CloudSyncPanel = lazy(() =>
  import('../CloudSyncPanel').then((m) => ({ default: m.CloudSyncPanel }))
);

interface SettingsBackupTabProps {
  company: CompanySettings;
  snapshots: LocalSnapshotRecord[];
  canDeleteRecords: boolean;
  canManageSettings: boolean;
  onCreateSnapshot: (label: string) => void;
  onRestoreSnapshot: (sn: LocalSnapshotRecord) => void;
  onDeleteSnapshot: (id: string) => void;
  onImportBackup: (rawJson: string) => void;
  onSelectiveReset: (scope: 'invoices' | 'journals' | 'settings') => void;
  onResetDemo: () => void;
  onOpenFreshStoreWizard?: () => void;
  onCloseModal: () => void;
  onNotify: (msg: string) => void;
}

export const SettingsBackupTab: React.FC<SettingsBackupTabProps> = ({
  company,
  snapshots,
  canDeleteRecords,
  canManageSettings,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onImportBackup,
  onSelectiveReset,
  onResetDemo,
  onOpenFreshStoreWizard,
  onCloseModal,
  onNotify,
}) => {
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [pendingEncryptedRaw, setPendingEncryptedRaw] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState('');
  const [restoreScope, setRestoreScope] = useState({
    journals: true,
    invoices: true,
    inventory: true,
    cheques: true,
    parties: true,
    settings: true,
  });

  const handleDownloadJsonBackup = () => {
    const snap = createFullBackupSnapshot();
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `billion-hesab-backup-${company.fiscalYear}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('فایل پشتیبان کامل JSON با موفقیت دانلود شد.');
  };

  const handleDownloadEncryptedBackup = async () => {
    try {
      const snap = createFullBackupSnapshot();
      const envelope = await encryptBackupPayload(JSON.stringify(snap), backupPassphrase);
      const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `billion-hesab-${company.fiscalYear}.bhesab.enc.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      recordEncryptedBackupMeta({
        exportedAtIso: new Date().toISOString(),
        exportedAtShamsi: getTodayShamsi(),
        deviceId: getActiveDeviceShortCode() ?? 'LP',
        journalsCount: snap.journals.length,
        invoicesCount: snap.invoices.length,
        inventoryCount: snap.inventory.length,
        partiesCount: snap.parties?.length ?? 0,
      });
      setBackupNotice(`فایل پشتیبان رمزگذاری‌شده با الگوریتم ${envelope.alg} دانلود شد.`);
      onNotify('فایل پشتیبان رمزگذاری‌شده AES-256 آماده و دانلود شد.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در رمزگذاری پشتیبان.';
      setBackupNotice(msg);
      onNotify(msg);
    }
  };

  const handleSaveToLocalFolder = async () => {
    const picker = (window as unknown as {
      showDirectoryPicker?: () => Promise<{
        getFileHandle: (name: string, opts: { create: boolean }) => Promise<{
          createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
        }>;
      }>;
    }).showDirectoryPicker;
    if (typeof picker !== 'function') {
      setBackupNotice('مرورگر یا محیط ایزوله فعلی از ذخیره مستقیم در پوشه پشتیبانی نمی‌کند؛ از دانلود استاندارد JSON استفاده کنید.');
      onNotify('دسترسی مستقیم به پوشه محلی در این مرورگر فعال نیست.');
      return;
    }
    try {
      const dir = await picker();
      const fileName = `billion-hesab-${company.fiscalYear}-${Date.now()}.json`;
      const handle = await dir.getFileHandle(fileName, { create: true });
      const writable = await handle.createWritable();
      await writable.write(JSON.stringify(createFullBackupSnapshot(), null, 2));
      await writable.close();
      setBackupNotice(`فایل «${fileName}» مستقیماً در پوشه انتخاب‌شده ذخیره شد.`);
      onNotify('فایل پشتیبان با موفقیت در پوشه محلی ذخیره شد.');
    } catch {
      setBackupNotice('انتخاب پوشه لغو شد یا دسترسی به دیسک اعطا نشد.');
    }
  };

  return (
    <div className="flex flex-col gap-3 text-[12px]">
      <div className="p-4 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold">نقاط بازگشت محلی (Local Snapshots)</div>
            <div className="text-[11px] text-light-on-surface-variant">
              ذخیره و بازگردانی سریع وضعیت فعلی اسناد و فاکتورها در حافظه مرورگر
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
            <input
              type="text"
              value={snapshotLabel}
              onChange={(e) => setSnapshotLabel(e.target.value)}
              placeholder="برچسب اسنپ‌شات (مثلاً پایان آذر)"
              className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
            />
            <button
              type="button"
              onClick={() => {
                onCreateSnapshot(snapshotLabel.trim() || `اسنپ‌شات ${toPersianDigits(snapshots.length + 1)}`);
                setSnapshotLabel('');
              }}
              className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer shrink-0"
            >
              + ثبت اسنپ‌شات
            </button>
          </div>
        </div>
        {snapshots.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {snapshots.map((sn) => (
              <div key={sn.id} className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]">
                <div>
                  <span className="font-bold">{sn.label}</span> · {sn.createdAt} ({toPersianDigits(sn.journalCount)} سند، {toPersianDigits(sn.invoiceCount)} فاکتور)
                </div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => onRestoreSnapshot(sn)} className="px-2 py-0.5 rounded bg-emerald-600 text-white font-semibold cursor-pointer">
                    بازیابی
                  </button>
                  <button type="button" onClick={() => onDeleteSnapshot(sn.id)} className="px-2 py-0.5 rounded bg-light-error-container text-light-on-error-container cursor-pointer">
                    حذف
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Suspense
        fallback={
          <div className="p-3 rounded-xl border border-light-outline-variant text-[11.5px] text-light-on-surface-variant">
            در حال بارگذاری بخش همگام‌سازی ابری...
          </div>
        }
      >
        <CloudSyncPanel
          onApplyRemoteSnapshot={(remoteData) => {
            const base = createFullBackupSnapshot();
            const merged = {
              ...base,
              ...remoteData,
              exportedAt: new Date().toISOString(),
            };
            onImportBackup(JSON.stringify(merged));
          }}
          onNotify={onNotify}
        />
      </Suspense>

      <AutoSnapshotsPanel onRestoreJson={onImportBackup} onNotify={onNotify} />

      <div className="p-4 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-bold">دریافت نسخه پشتیبان کامل (JSON) و پوشه محلی</div>
          <div className="text-[11px] text-light-on-surface-variant">
            شامل تمامی اسناد، فاکتورها، چک‌ها، انبار FIFO، دارایی‌ها، نرخ ارز و تنظیمات کاربر
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={handleDownloadJsonBackup} className="px-3.5 py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
            دانلود فایل پشتیبان JSON
          </button>
          <button
            type="button"
            onClick={handleSaveToLocalFolder}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-light-tertiary text-white font-semibold cursor-pointer"
          >
            <Icon name="folder_open" className="w-[16px] h-[16px]" />
            ذخیره مستقیم در پوشه محلی
          </button>
        </div>
      </div>

      {/* Encrypted Offline Backup Section */}
      <div className="p-4 rounded-xl bg-indigo-600/10 border border-indigo-500/25 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold flex items-center gap-1.5">
              <Icon name="enhanced_encryption" className="w-[16px] h-[16px] text-indigo-600 dark:text-indigo-300" />
              <span>پشتیبان آفلاین رمزگذاری‌شده (AES-256-GCM + PBKDF2)</span>
            </div>
            <div className="text-[11px] text-light-on-surface-variant">
              خروجی امن با رمز عبور دلخواه (.bhesab.enc.json) برای نگهداری در حافظه جانبی یا فضای ابری
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            dir="ltr"
            value={backupPassphrase}
            onChange={(e) => setBackupPassphrase(e.target.value)}
            placeholder="رمز عبور رمزگذاری (حداقل ۴ کاراکتر)"
            className="w-full sm:flex-1 min-w-0 sm:min-w-[200px] px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-[12px]"
          />
          <button
            type="button"
            onClick={handleDownloadEncryptedBackup}
            className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer"
          >
            دانلود بکاپ رمزگذاری‌شده
          </button>
        </div>
      </div>

      <div className="p-4 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold">بازیابی اطلاعات از فایل پشتیبان (JSON یا رمزگذاری‌شده)</div>
            <div className="text-[11px] text-light-on-surface-variant">
              تشخیص خودکار فایل‌های استاندارد JSON و فایل‌های رمزگذاری‌شده (.bhesab.enc.json)
            </div>
          </div>
          <label className="px-4 py-2 rounded-xl bg-light-tertiary text-white font-semibold cursor-pointer">
            انتخاب فایل پشتیبان
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const reader = new FileReader();
                reader.onload = async () => {
                  if (typeof reader.result !== 'string') return;
                  const filterSnapshotJson = (rawText: string) => {
                    try {
                      const obj = JSON.parse(rawText) as Record<string, unknown>;
                      if (!obj || typeof obj !== 'object') return rawText;
                      const allSelected = Object.values(restoreScope).every(Boolean);
                      if (allSelected) return rawText;
                      const cloned = { ...obj };
                      if (!restoreScope.journals) delete cloned.journals;
                      if (!restoreScope.invoices) delete cloned.invoices;
                      if (!restoreScope.inventory) {
                        delete cloned.inventory;
                        delete cloned.movements;
                        delete cloned.fifoLayers;
                      }
                      if (!restoreScope.cheques) {
                        delete cloned.cheques;
                        delete cloned.bankTxs;
                      }
                      if (!restoreScope.parties) delete cloned.parties;
                      if (!restoreScope.settings) {
                        delete cloned.company;
                        delete cloned.invoiceSettings;
                        delete cloned.userPrefs;
                      }
                      return JSON.stringify(cloned);
                    } catch {
                      return rawText;
                    }
                  };
                  try {
                    const parsed = JSON.parse(reader.result);
                    if (isEncryptedBackupEnvelope(parsed)) {
                      if (restorePassphrase.trim().length >= 4) {
                        const plain = await decryptBackupPayload(parsed, restorePassphrase);
                        onImportBackup(filterSnapshotJson(plain));
                        setPendingEncryptedRaw(null);
                        setBackupNotice('فایل رمزگذاری‌شده رمزگشایی و بخش‌های انتخابی بازیابی شدند.');
                      } else {
                        setPendingEncryptedRaw(reader.result);
                        setBackupNotice('فایل رمزگذاری‌شده شناسایی شد؛ لطفاً رمز عبور فایل را وارد و تایید کنید.');
                      }
                    } else {
                      onImportBackup(filterSnapshotJson(reader.result));
                      setPendingEncryptedRaw(null);
                    }
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'فایل JSON معتبر نیست یا رمز عبور نادرست است.';
                    setBackupNotice(msg);
                    onNotify(msg);
                  }
                };
                reader.readAsText(f);
              }}
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-[11px]">
          <span className="font-semibold text-light-on-surface-variant">بازیابی انتخابی بخش‌ها:</span>
          {([
            { key: 'journals', label: 'اسناد' },
            { key: 'invoices', label: 'فاکتورها' },
            { key: 'inventory', label: 'انبار و FIFO' },
            { key: 'cheques', label: 'چک و بانک' },
            { key: 'parties', label: 'طرف‌حساب‌ها' },
            { key: 'settings', label: 'تنظیمات' },
          ] as const).map((m) => (
            <label key={m.key} className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={restoreScope[m.key]}
                onChange={(e) =>
                  setRestoreScope((prev) => ({ ...prev, [m.key]: e.target.checked }))
                }
              />
              <span>{m.label}</span>
            </label>
          ))}
        </div>
        {pendingEncryptedRaw && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant">
            <input
              type="password"
              dir="ltr"
              value={restorePassphrase}
              onChange={(e) => setRestorePassphrase(e.target.value)}
              placeholder="رمز عبور فایل رمزگذاری‌شده..."
              className="w-full sm:flex-1 min-w-0 sm:min-w-[200px] px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  const env = JSON.parse(pendingEncryptedRaw);
                  const plain = await decryptBackupPayload(env, restorePassphrase);
                  onImportBackup(plain);
                  setPendingEncryptedRaw(null);
                  setRestorePassphrase('');
                  setBackupNotice('بکاپ رمزگذاری‌شده با موفقیت رمزگشایی و بازیابی شد.');
                } catch (err) {
                  const msg = err instanceof Error ? err.message : 'رمز عبور اشتباه است.';
                  setBackupNotice(msg);
                  onNotify(msg);
                }
              }}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
            >
              رمزگشایی و بازیابی
            </button>
          </div>
        )}
        {backupNotice && (
          <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
            {backupNotice}
          </div>
        )}
      </div>

      <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
        <div className="font-bold">بازنشانی انتخابی بخش‌ها (Selective Reset Center)</div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!canDeleteRecords && !canManageSettings}
            onClick={() => onSelectiveReset('invoices')}
            className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            بازنشانی فقط فاکتورها
          </button>
          <button
            type="button"
            disabled={!canDeleteRecords && !canManageSettings}
            onClick={() => onSelectiveReset('journals')}
            className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            بازنشانی فقط اسناد حسابداری
          </button>
          <button
            type="button"
            disabled={!canManageSettings}
            onClick={() => onSelectiveReset('settings')}
            className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            بازنشانی تنظیمات و قالب فاکتور
          </button>
        </div>
      </div>

      {onOpenFreshStoreWizard && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold text-emerald-800 dark:text-emerald-200">
              شروع تمیز دفتر واقعی (پاک‌سازی داده‌های نمونه)
            </div>
            <div className="text-[11px] text-light-on-surface-variant">
              حذف فاکتورها و اسناد آزمایشی با حفظ کدینگ و ثبت موجودی اول دوره صندوق و بانک مغازه
            </div>
          </div>
          <button
            type="button"
            disabled={!canManageSettings}
            onClick={() => {
              onCloseModal();
              onOpenFreshStoreWizard();
            }}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            اجرای ویزارد شروع دفتر واقعی
          </button>
        </div>
      )}

      <div className="p-4 rounded-xl bg-light-error-container/50 border border-light-error/30 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-bold text-light-on-error-container">بازنشانی کامل برنامه و داده‌های نمونه</div>
          <div className="text-[11px] text-light-on-error-container/80">
            تمامی تغییرات محلی و اطلاعات فعلی پاک شده و برنامه به وضعیت اولیه {toPersianDigits(company.fiscalYear)} بازمی‌گردد.
          </div>
        </div>
        <button
          type="button"
          disabled={!canManageSettings}
          onClick={onResetDemo}
          className="px-4 py-2 rounded-xl bg-light-error text-white font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          بازنشانی کامل برنامه
        </button>
      </div>
    </div>
  );
};
