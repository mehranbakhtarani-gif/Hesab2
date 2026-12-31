import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Database,
  FolderSync,
  HardDriveDownload,
  Laptop,
  RefreshCw,
  Smartphone,
  Trash2,
  Upload,
  Wifi,
} from 'lucide-react';
import {
  MAX_SUPABASE_BACKUPS,
  type SupabaseBackupMeta,
} from '../../core/sync/supabaseBackup';
import {
  isPostgresConnectionString,
  isSecretSupabaseKey,
  SUPABASE_SYNC_SCHEMA_SQL,
} from '../../core/sync/supabaseMode';
import {
  getSyncDeviceInfo,
  SYNC_DEVICES,
  type SyncBadgeStatus,
  type SyncDeviceId,
} from '../../core/sync/types';
import { useSyncEngine } from '../../hooks/useSyncEngine';
import { P2pHandshakeModal } from './P2pHandshakeModal';

interface SyncDevicePanelProps {
  onNotify?: (msg: string) => void;
}

function StatusBadge({
  status,
  offlineText,
  unconfigured,
  disabled,
}: {
  status: SyncBadgeStatus;
  offlineText?: string;
  unconfigured?: boolean;
  disabled?: boolean;
}) {
  if (unconfigured) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
        تنظیم‌نشده
      </span>
    );
  }
  if (disabled) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/12 border border-slate-500/25 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
        <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
        غیرفعال
      </span>
    );
  }
  if (status === 'syncing') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 border border-sky-500/30 px-2.5 py-0.5 text-[11px] font-bold text-sky-700 dark:text-sky-300">
        <RefreshCw className="w-3 h-3 animate-spin" />
        در حال همگام‌سازی
      </span>
    );
  }
  if (status === 'online') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        آنلاین
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
        خطای اتصال
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/15 border border-slate-500/30 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
      <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
      {offlineText ?? 'آفلاین'}
    </span>
  );
}

export const SyncDevicePanel: React.FC<SyncDevicePanelProps> = ({ onNotify }) => {
  const {
    snapshot,
    selectDevice,
    setModeEnabled,
    selectLocalFolder,
    updateLocalSchedule,
    runLocalBackup,
    importLocalBackupJson,
    updateSupabaseConfig,
    testSupabaseConnection,
    syncWithSupabase,
    listCloudBackups,
    saveCloudBackup,
    restoreCloudBackup,
    deleteCloudBackup,
    createP2pOfferCode,
    acceptP2pOfferAndCreateAnswer,
    acceptP2pAnswerCode,
    closeP2pSession,
  } = useSyncEngine();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [p2pModalOpen, setP2pModalOpen] = useState(false);
  const [supaUrl, setSupaUrl] = useState(snapshot.supabase.url);
  const [supaKey, setSupaKey] = useState('');
  const [supaBusy, setSupaBusy] = useState(false);
  const [supaFeedback, setSupaFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [showSql, setShowSql] = useState(false);
  const [cloudBackups, setCloudBackups] = useState<SupabaseBackupMeta[]>([]);
  const [cloudBackupBusy, setCloudBackupBusy] = useState(false);
  const [cloudBackupFeedback, setCloudBackupFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [backupPassphrase, setBackupPassphrase] = useState('');

  // Sync URL input once async IndexedDB bootstrap finishes
  useEffect(() => {
    if (snapshot.supabase.url && !supaUrl) {
      setSupaUrl(snapshot.supabase.url);
    }
  }, [snapshot.supabase.url, supaUrl]);

  const handleRefreshCloudBackups = async (silent = false) => {
    if (!snapshot.supabase.configured || !snapshot.isNavigatorOnline) return;
    setCloudBackupBusy(true);
    if (!silent) setCloudBackupFeedback(null);
    try {
      const items = await listCloudBackups();
      setCloudBackups(items);
    } catch (err) {
      if (!silent) {
        setCloudBackupFeedback({
          ok: false,
          text: err instanceof Error ? err.message : 'خطا در دریافت لیست بکاپ‌های ابری',
        });
      }
    } finally {
      setCloudBackupBusy(false);
    }
  };

  useEffect(() => {
    if (snapshot.initialized && snapshot.supabase.configured && snapshot.isNavigatorOnline && snapshot.modes.supabaseEnabled) {
      void handleRefreshCloudBackups(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.initialized, snapshot.supabase.configured, snapshot.isNavigatorOnline, snapshot.modes.supabaseEnabled]);

  const handleSaveCloudBackup = async () => {
    const cleanPass = backupPassphrase.trim();
    if (cleanPass.length < 4) {
      const msg = 'برای رمزگذاری AES-256 بکاپ ابری، لطفاً یک رمز عبور حداقل ۴ کاراکتری وارد کنید.';
      setCloudBackupFeedback({ ok: false, text: msg });
      onNotify?.(msg);
      return;
    }
    setCloudBackupBusy(true);
    setCloudBackupFeedback(null);
    try {
      const devLabel = snapshot.deviceId ? getSyncDeviceInfo(snapshot.deviceId).labelFa : 'نامشخص';
      const res = await saveCloudBackup(`بکاپ ${devLabel}`, cleanPass);
      const items = await listCloudBackups();
      setCloudBackups(items);
      const prunedMsg =
        res.deletedCount > 0 ? ` (${res.deletedCount} بکاپ قدیمی‌تر برای جلوگیری از پرشدن حافظه حذف شد)` : '';
      const msg = `بکاپ ابری رمزگذاری‌شده (AES-256) ذخیره شد؛ ${res.remainingCount} نسخه از حداکثر ${MAX_SUPABASE_BACKUPS} نسخه نگهداری می‌شود${prunedMsg}.`;
      setCloudBackupFeedback({ ok: true, text: msg });
      onNotify?.(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در ذخیره بکاپ ابری در Supabase';
      setCloudBackupFeedback({ ok: false, text: msg });
      onNotify?.(msg);
    } finally {
      setCloudBackupBusy(false);
    }
  };

  const handleRestoreCloudBackup = async (id: string) => {
    setCloudBackupBusy(true);
    setCloudBackupFeedback(null);
    try {
      const summary = await restoreCloudBackup(id, backupPassphrase.trim() || undefined);
      const msg = `بازیابی و ادغام بدون تعارض انجام شد: ${summary.addedOperations} عملیات جدید، ${summary.newerLocalKept} رکورد جدیدتر محلی حفظ شد.`;
      setCloudBackupFeedback({ ok: true, text: msg });
      onNotify?.(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در بازیابی بکاپ ابری';
      setCloudBackupFeedback({ ok: false, text: msg });
      onNotify?.(msg);
    } finally {
      setCloudBackupBusy(false);
    }
  };

  const handleDeleteCloudBackup = async (id: string) => {
    setCloudBackupBusy(true);
    setCloudBackupFeedback(null);
    try {
      await deleteCloudBackup(id);
      setCloudBackups((prev) => prev.filter((b) => b.id !== id));
      onNotify?.('نسخه بکاپ انتخاب‌شده از Supabase حذف شد.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در حذف بکاپ ابری';
      setCloudBackupFeedback({ ok: false, text: msg });
      onNotify?.(msg);
    } finally {
      setCloudBackupBusy(false);
    }
  };

  const handlePickDevice = async (id: SyncDeviceId) => {
    await selectDevice(id);
    onNotify?.(`هویت این دستگاه روی «${getSyncDeviceInfo(id).labelFa}» تنظیم شد.`);
  };

  const handleFileImport = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const summary = await importLocalBackupJson(text);
      onNotify?.(
        `ادغام پشتیبان کامل شد: ${summary.addedOperations} عملیات جدید، ${summary.newerLocalKept} رکورد جدیدتر حفظ شد.`
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'خطا در خواندن فایل پشتیبان');
    }
  };

  const handleSaveSupabase = async () => {
    const trimmedUrl = supaUrl.trim();
    const trimmedKey = supaKey.trim();

    if (isPostgresConnectionString(trimmedUrl)) {
      const msg =
        'آدرس postgresql:// قابل استفاده در مرورگر نیست. از Settings → API مقدار «Project URL» را که با https:// شروع و به .supabase.co ختم می‌شود کپی کنید.';
      setSupaFeedback({ ok: false, text: msg });
      onNotify?.(msg);
      return;
    }

    if (trimmedKey && isSecretSupabaseKey(trimmedKey)) {
      const msg =
        'کلید sb_secret_ محرمانه است و نباید در مرورگر وارد شود. فقط کلید عمومی «Publishable» (sb_publishable_) یا «anon public» را وارد کنید.';
      setSupaFeedback({ ok: false, text: msg });
      onNotify?.(msg);
      return;
    }

    setSupaBusy(true);
    setSupaFeedback(null);
    try {
      await updateSupabaseConfig({
        url: trimmedUrl,
        ...(trimmedKey ? { anonKey: trimmedKey } : {}),
      });
      if (trimmedKey) setSupaKey('');

      const check = await testSupabaseConnection(
        trimmedKey ? { url: trimmedUrl, anonKey: trimmedKey } : { url: trimmedUrl }
      );
      if (check.status === 'pass') {
        setSupaFeedback({ ok: true, text: `موفق ✅ — ${check.summaryFa}` });
        onNotify?.(`اتصال Supabase برقرار شد (${check.summaryFa}).`);
      } else {
        setSupaFeedback({
          ok: false,
          text: `${check.summaryFa}${check.explanationFa ? ` — ${check.explanationFa}` : ''}`,
        });
        onNotify?.(check.summaryFa);
      }
    } finally {
      setSupaBusy(false);
    }
  };

  const localDeviceLabel = snapshot.deviceId
    ? getSyncDeviceInfo(snapshot.deviceId).labelFa
    : 'انتخاب نشده';

  return (
    <div dir="rtl" className="flex flex-col gap-3 text-[12px]">
      {/* Device Identity Selector */}
      <div className="p-4 rounded-xl bg-light-surface-container-low/36 dark:bg-dark-surface-container/36 border border-light-outline-variant space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold text-[13px]">هویت دستگاه و موتور همگام‌سازی بدون تعارض (HLC)</div>
            <div className="text-[11px] text-light-on-surface-variant">
              رکوردهای محلی: {snapshot.totalRecords} · عملیات Outbox: {snapshot.totalOperations} · در انتظار ارسال ابری: {snapshot.pendingSupabaseOps}
            </div>
          </div>
          <StatusBadge status={snapshot.isNavigatorOnline ? 'online' : 'offline'} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {SYNC_DEVICES.map((dev) => {
            const active = snapshot.deviceId === dev.id;
            const DeviceIcon = dev.id === 'shop-laptop' ? Laptop : Smartphone;
            return (
              <button
                key={dev.id}
                type="button"
                onClick={() => void handlePickDevice(dev.id)}
                className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-start transition cursor-pointer ${
                  active
                    ? 'border-light-primary bg-light-primary/10 text-light-primary dark:text-dark-primary shadow-sm'
                    : 'border-light-outline-variant bg-white dark:bg-dark-surface-container-low hover:border-slate-400'
                }`}
              >
                <DeviceIcon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <div className="font-bold text-[12px] truncate">{dev.labelFa}</div>
                  <div className="text-[11px] text-light-on-surface-variant truncate">{dev.id}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode A: Local Folder Backup & Restore */}
      <div className="p-4 rounded-xl bg-white/85 dark:bg-dark-surface-container-low/85 border border-light-outline-variant space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold">
            <FolderSync className="w-4 h-4 text-amber-600" />
            <span>حالت A: پشتیبان‌گیری و بازیابی پوشه محلی</span>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={snapshot.localBackup.status} offlineText="آماده" />
            <label className="inline-flex items-center gap-1 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={snapshot.modes.localFolderEnabled}
                onChange={(e) => void setModeEnabled('localFolderEnabled', e.target.checked)}
              />
              فعال
            </label>
          </div>
        </div>

        <div className="text-[11px] text-light-on-surface-variant">
          {snapshot.localBackup.supportsDirectoryPicker
            ? snapshot.localBackup.folderName
              ? `پوشه متصل: «${snapshot.localBackup.folderName}»`
              : 'می‌توانید یک پوشه محلی برای ذخیره خودکار یا دستی فایل‌های پشتیبان انتخاب کنید.'
            : 'در مرورگر موبایل، پشتیبان به‌صورت فایل JSON قابل دانلود ذخیره می‌شود.'}
        </div>

        {snapshot.localBackup.lastMessage && (
          <div className="text-[11px] rounded-lg bg-amber-500/10 border border-amber-500/25 px-2.5 py-1.5 text-amber-900 dark:text-amber-200">
            {snapshot.localBackup.lastMessage}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {snapshot.localBackup.supportsDirectoryPicker && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await selectLocalFolder();
                  if (res) onNotify?.(`پوشه «${res.name}» انتخاب شد.`);
                } catch (err) {
                  onNotify?.(err instanceof Error ? err.message : 'انتخاب پوشه لغو شد.');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-light-outline-variant font-semibold hover:bg-light-surface-container-low cursor-pointer"
            >
              <FolderSync className="w-3.5 h-3.5" />
              انتخاب پوشه محلی
            </button>
          )}
          <button
            type="button"
            disabled={!snapshot.deviceSelected || !snapshot.modes.localFolderEnabled}
            onClick={async () => {
              try {
                const res = await runLocalBackup();
                onNotify?.(
                  res.method === 'folder'
                    ? `پشتیبان در پوشه ذخیره شد: ${res.filename}`
                    : `پشتیبان دانلود شد: ${res.filename}`
                );
              } catch (err) {
                onNotify?.(err instanceof Error ? err.message : 'خطا در پشتیبان‌گیری');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold disabled:opacity-50 cursor-pointer"
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            تهیه پشتیبان همین حالا
          </button>
          <button
            type="button"
            disabled={!snapshot.deviceSelected}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            واردکردن و ادغام پشتیبان
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileImport}
            className="hidden"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-[11px] pt-1 cursor-pointer">
          <input
            type="checkbox"
            checked={snapshot.localBackup.autoBackupEnabled}
            onChange={(e) =>
              void updateLocalSchedule(e.target.checked, snapshot.localBackup.intervalMinutes)
            }
          />
          <span>پشتیبان‌گیری خودکار دوره‌ای (هر {snapshot.localBackup.intervalMinutes} دقیقه، در صورت انتخاب پوشه)</span>
        </label>
      </div>

      {/* Mode B: Supabase Encrypted Backup ONLY */}
      <div className="p-4 rounded-xl bg-white/85 dark:bg-dark-surface-container-low/85 border border-light-outline-variant space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold">
            <Cloud className="w-4 h-4 text-sky-600" />
            <span>حالت B: بکاپ ابری رمزگذاری‌شده Supabase (فقط پشتیبان‌گیری، حداکثر {MAX_SUPABASE_BACKUPS} نسخه)</span>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge
              status={snapshot.supabase.status}
              unconfigured={!snapshot.supabase.configured}
              disabled={snapshot.supabase.configured && !snapshot.modes.supabaseEnabled}
            />
            <label className="inline-flex items-center gap-1.5 text-[11.5px] cursor-pointer">
              <input
                type="checkbox"
                checked={snapshot.modes.supabaseEnabled}
                onChange={(e) => void setModeEnabled('supabaseEnabled', e.target.checked)}
              />
              فعال
            </label>
          </div>
        </div>

        <div className="text-[11px] rounded-lg border border-sky-500/20 bg-sky-500/6 px-3 py-1.5 text-sky-900 dark:text-sky-200 leading-relaxed">
          معماری ذخیره‌سازی: داده‌ها آفلاین-اول روی دستگاه نگهداری می‌شوند و Supabase صرفاً برای نگهداری {MAX_SUPABASE_BACKUPS} نسخه آخر بکاپ رمزگذاری‌شده AES-256-GCM استفاده می‌شود (نه همگام‌سازی زنده عملیات).
        </div>

        {!snapshot.supabase.configured && (
          <div className="text-[11.5px] rounded-lg border border-amber-500/25 bg-amber-500/8 px-3 py-2 text-amber-800 dark:text-amber-200 leading-relaxed">
            هنوز آدرس و کلید عمومی Supabase روی این دستگاه ذخیره نشده است. مقدارها را وارد کرده و روی «ذخیره و تست اتصال» بزنید (تا آن زمان برنامه به‌صورت کاملاً محلی ذخیره می‌شود).
          </div>
        )}

        <p className="text-[11px] leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container/50 rounded-lg px-2.5 py-2 border border-light-outline-variant/60">
          راهنما: همگام‌سازی ابری Supabase کاملاً اختیاری است. بدون اتصال ابری هم می‌توانید از فایل بکاپ رمزگذاری‌شده یا همگام‌سازی مستقیم P2P بین دو دستگاه استفاده کنید.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="flex flex-col gap-1">
            <span className="text-[11.5px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Project URL (با https:// — نه postgresql://)
            </span>
            <input
              type="url"
              dir="ltr"
              value={supaUrl}
              onChange={(e) => setSupaUrl(e.target.value)}
              placeholder="https://xxxx.supabase.co"
              className="rounded-xl border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-2.5 py-2 text-[12px] font-mono"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11.5px] font-semibold text-light-on-surface-variant">
              Anon / Publishable Key (نه کلید Secret)
            </span>
            <input
              type="password"
              dir="ltr"
              value={supaKey}
              onChange={(e) => setSupaKey(e.target.value)}
              placeholder={snapshot.supabase.configured ? 'کلید ذخیره شده (تغییر اختیاری)' : 'sb_publishable_... یا eyJ...'}
              className="rounded-xl border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-2.5 py-2 text-[12px] font-mono"
            />
          </label>
        </div>

        {supaFeedback && (
          <div
            className={`text-[11px] rounded-lg border px-2.5 py-2 leading-relaxed ${
              supaFeedback.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'
            }`}
          >
            {supaFeedback.text}
          </div>
        )}

        {!supaFeedback && snapshot.supabase.lastError && (
          <div className="text-[11px] rounded-lg bg-rose-500/10 border border-rose-500/25 px-2.5 py-1.5 text-rose-700 dark:text-rose-300 leading-relaxed">
            {snapshot.supabase.lastError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={supaBusy}
            onClick={() => void handleSaveSupabase()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-light-outline-variant font-semibold hover:bg-light-surface-container-low disabled:opacity-50 cursor-pointer"
          >
            {supaBusy && <RefreshCw className="w-3 h-3 animate-spin" />}
            ذخیره و تست اتصال
          </button>
          <button
            type="button"
            disabled={
              !snapshot.deviceSelected ||
              !snapshot.modes.supabaseEnabled ||
              !snapshot.supabase.configured ||
              snapshot.supabase.status === 'syncing'
            }
            onClick={async () => {
              try {
                const res = await syncWithSupabase();
                onNotify?.(`همگام‌سازی ابری کامل شد (دریافت: ${res.pulled} · ارسال: ${res.pushed}).`);
              } catch (err) {
                onNotify?.(err instanceof Error ? err.message : 'خطا در همگام‌سازی Supabase');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 text-white font-semibold disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${snapshot.supabase.status === 'syncing' ? 'animate-spin' : ''}`} />
            همگام‌سازی ابری الان
          </button>
          <button
            type="button"
            onClick={() => setShowSql((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
          >
            {showSql ? 'مخفی کردن SQL جدول' : 'مشاهده SQL جدول Supabase'}
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(SUPABASE_SYNC_SCHEMA_SQL);
                onNotify?.('کد SQL جداول Supabase کپی شد — در SQL Editor جای‌گذاری و Run کنید.');
              } catch {
                setShowSql(true);
                onNotify?.('کادر SQL باز شد؛ متن را انتخاب و کپی کنید.');
              }
            }}
            className="px-2.5 py-1.5 rounded-lg border border-sky-500/30 text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 cursor-pointer"
          >
            کپی SQL
          </button>
        </div>

        {showSql && (
          <textarea
            readOnly
            dir="ltr"
            rows={10}
            value={SUPABASE_SYNC_SCHEMA_SQL}
            className="w-full rounded-lg border border-light-outline-variant bg-slate-950 text-slate-100 p-2.5 text-[11px] font-mono"
          />
        )}

        {/* Rolling 3-Backup Encrypted Storage in Supabase */}
        <div className="pt-2.5 border-t border-light-outline-variant/70 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11.5px] font-bold">
              <Database className="w-3.5 h-3.5 text-sky-600" />
              <span>بکاپ‌های ابری رمزگذاری‌شده Supabase (نگهداری خودکار {MAX_SUPABASE_BACKUPS} تای آخر)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!snapshot.supabase.configured || !snapshot.isNavigatorOnline || cloudBackupBusy}
                onClick={() => void handleRefreshCloudBackups(false)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-light-outline-variant text-[11px] font-semibold hover:bg-light-surface-container-low disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${cloudBackupBusy ? 'animate-spin' : ''}`} />
                بروزرسانی لیست
              </button>
              <button
                type="button"
                disabled={!snapshot.deviceSelected || !snapshot.supabase.configured || !snapshot.isNavigatorOnline || cloudBackupBusy}
                onClick={() => void handleSaveCloudBackup()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-700 text-white text-[11px] font-semibold hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
              >
                <HardDriveDownload className="w-3 h-3" />
                ذخیره بکاپ رمزگذاری‌شده الان
              </button>
            </div>
          </div>

          <label className="flex flex-col gap-1 max-w-sm">
            <span className="text-[11px] font-semibold text-light-on-surface-variant">
              رمز عبور رمزگذاری AES-256-GCM (حداقل ۴ کاراکتر — هنگام بازیابی لازم است)
            </span>
            <input
              type="password"
              dir="ltr"
              value={backupPassphrase}
              onChange={(e) => setBackupPassphrase(e.target.value)}
              placeholder="رمز عبور امن بکاپ ابری"
              className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-2.5 py-1.5 text-[12px] font-mono"
            />
          </label>

          {cloudBackupFeedback && (
            <div
              className={`text-[11px] rounded-lg border px-2.5 py-1.5 leading-relaxed ${
                cloudBackupFeedback.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'
              }`}
            >
              {cloudBackupFeedback.text}
            </div>
          )}

          {cloudBackups.length === 0 ? (
            <div className="text-[11px] text-light-on-surface-variant bg-light-surface-container-low/28 dark:bg-dark-surface-container/28 rounded-lg px-2.5 py-2">
              هنوز بکاپ ابری ثبت نشده است. با هر ذخیره جدید، سیستم به‌صورت خودکار فقط {MAX_SUPABASE_BACKUPS} نسخه آخر را نگه می‌دارد تا حافظه Supabase پر نشود.
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {cloudBackups.map((bk, idx) => {
                const kb = Math.max(1, Math.round(bk.sizeBytes / 1024));
                const devLabel = getSyncDeviceInfo(bk.deviceId).labelFa;
                const dateLabel = (() => {
                  try {
                    return new Date(bk.createdAtIso).toLocaleString('fa-IR');
                  } catch {
                    return bk.createdAtIso;
                  }
                })();
                return (
                  <div
                    key={bk.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg border border-light-outline-variant/70 bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 text-[11px]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold flex items-center gap-1.5">
                        <span>{bk.label}</span>
                        {idx === 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10.5px]">
                            جدیدترین
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-light-on-surface-variant">
                        {devLabel} · {dateLabel} · {kb} KB · {bk.recordsCount} رکورد · {bk.operationsCount} عملیات
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={!snapshot.deviceSelected || cloudBackupBusy}
                        onClick={() => void handleRestoreCloudBackup(bk.id)}
                        className="px-2 py-1 rounded-md bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        بازیابی (ادغام)
                      </button>
                      <button
                        type="button"
                        aria-label="حذف بکاپ"
                        disabled={cloudBackupBusy}
                        onClick={() => void handleDeleteCloudBackup(bk.id)}
                        className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded-md border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Mode C: P2P Local Sync */}
      <div className="p-4 rounded-xl bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-low/85 border border-light-outline-variant space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold">
            <Wifi className="w-4 h-4 text-emerald-600" />
            <span>حالت C: همگام‌سازی محلی P2P (قطع اینترنت بین‌الملل)</span>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={snapshot.p2p.status} offlineText="آماده اتصال محلی" />
            <label className="inline-flex items-center gap-1 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={snapshot.modes.p2pEnabled}
                onChange={(e) => void setModeEnabled('p2pEnabled', e.target.checked)}
              />
              فعال
            </label>
          </div>
        </div>

        <p className="text-[11px] text-light-on-surface-variant">
          اتصال مستقیم دو دستگاه روی وای‌فای/LAN یا اینترانت ملی از طریق WebRTC DataChannel و اسکن QR یا کپی کد (بدون سرور واسط و بدون STUN/TURN خارجی).
        </p>

        <button
          type="button"
          disabled={!snapshot.deviceSelected || !snapshot.modes.p2pEnabled}
          onClick={() => setP2pModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
        >
          <Wifi className="w-4 h-4" />
          همگام‌سازی P2P با دستگاه دیگر
        </button>
      </div>

      <P2pHandshakeModal
        open={p2pModalOpen}
        localDeviceLabel={localDeviceLabel}
        phase={snapshot.p2p.phase}
        lastError={snapshot.p2p.lastError}
        lastResult={snapshot.p2p.lastResult}
        onCreateOffer={createP2pOfferCode}
        onAcceptOfferCreateAnswer={acceptP2pOfferAndCreateAnswer}
        onAcceptAnswer={acceptP2pAnswerCode}
        onClose={() => {
          setP2pModalOpen(false);
          closeP2pSession();
        }}
        onNotify={onNotify}
      />
    </div>
  );
};
