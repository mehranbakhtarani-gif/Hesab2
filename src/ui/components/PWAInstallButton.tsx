import React, { useState } from 'react';
import { CheckCircle2, Download, ExternalLink, Info, Share, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

interface PWAInstallButtonProps {
  className?: string;
  compact?: boolean;
  showInstalledBadge?: boolean;
  showFallbackWhenUnavailable?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = '',
  compact = false,
  showInstalledBadge = false,
  showFallbackWhenUnavailable = false,
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [guideKind, setGuideKind] = useState<'ios' | 'browser' | null>(null);
  const motionAllowed = useMotionAllowed();

  if (isInstalled) {
    if (!showInstalledBadge) return null;
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0 ${className}`}
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>نسخه نصبی فعال</span>
      </span>
    );
  }

  if (isInstallable) {
    return (
      <motion.button
        type="button"
        onClick={() => {
          void install();
        }}
        whileHover={motionAllowed ? { y: -1 } : undefined}
        whileTap={motionAllowed ? { scale: 0.96 } : undefined}
        title="نصب نسخه آفلاین بیلیون حساب"
        aria-label="نصب اپلیکیشن آفلاین بیلیون حساب"
        className={`inline-flex items-center justify-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 cursor-pointer shrink-0 transition-colors ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        {!compact && <span>نصب اپلیکیشن</span>}
      </motion.button>
    );
  }

  if (isIOS) {
    return (
      <>
        <motion.button
          type="button"
          onClick={() => setGuideKind('ios')}
          whileHover={motionAllowed ? { y: -1 } : undefined}
          whileTap={motionAllowed ? { scale: 0.96 } : undefined}
          title="راهنمای نصب روی آیفون و آیپد"
          aria-label="نصب روی آیفون و آیپد"
          className={`inline-flex items-center justify-center gap-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/75 backdrop-blur-md px-2.5 py-1.5 text-[11px] font-bold text-light-on-surface dark:text-dark-on-surface hover:border-light-primary/45 cursor-pointer shrink-0 ${className}`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          {!compact && <span>نصب روی iOS</span>}
        </motion.button>

        <AnimatePresence>
          {guideKind === 'ios' && (
            <PwaInstallGuideModal key="pwa-guide-ios" mode="ios" onClose={() => setGuideKind(null)} />
          )}
        </AnimatePresence>
      </>
    );
  }

  if (isInIframe && showFallbackWhenUnavailable && typeof window !== 'undefined') {
    return (
      <a
        href={window.location.href}
        target="_top"
        rel="noopener noreferrer"
        title="مرورگر داخل پیش‌نمایش قاب‌دار اجازه نصب PWA نمی‌دهد؛ برای نصب در پنجره مستقل باز کنید."
        className={`inline-flex items-center justify-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/12 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-200 hover:bg-amber-500/20 cursor-pointer shrink-0 ${className}`}
      >
        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'باز کردن برای نصب' : 'باز کردن در تب مستقل برای نصب PWA'}</span>
      </a>
    );
  }

  if (showFallbackWhenUnavailable) {
    return (
      <>
        <motion.button
          type="button"
          onClick={() => setGuideKind('browser')}
          whileHover={motionAllowed ? { y: -1 } : undefined}
          whileTap={motionAllowed ? { scale: 0.96 } : undefined}
          title="راهنمای نصب نسخه آفلاین از منوی مرورگر"
          className={`inline-flex items-center justify-center gap-1.5 rounded-full border border-indigo-500/35 bg-indigo-500/12 px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-200 hover:bg-indigo-500/20 cursor-pointer shrink-0 ${className}`}
        >
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>{compact ? 'نصب PWA' : 'نصب اپلیکیشن آفلاین (PWA)'}</span>
        </motion.button>

        <AnimatePresence>
          {guideKind === 'browser' && (
            <PwaInstallGuideModal key="pwa-guide-browser" mode="browser" onClose={() => setGuideKind(null)} />
          )}
        </AnimatePresence>
      </>
    );
  }

  return null;
};

const PwaInstallGuideModal: React.FC<{ mode: 'ios' | 'browser'; onClose: () => void }> = ({
  mode,
  onClose,
}) => {
  const motionAllowed = useMotionAllowed();
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={
        mode === 'ios' ? 'راهنمای نصب بیلیون حساب روی آیفون و آیپد' : 'راهنمای نصب اپلیکیشن بیلیون حساب'
      }
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      onClick={onClose}
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
    >
      <motion.div
        className="w-full max-w-sm rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low p-5 shadow-2xl text-start"
        onClick={(e) => e.stopPropagation()}
        initial={motionAllowed ? { opacity: 0, scale: 0.96, y: 12 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={motionAllowed ? { opacity: 0, scale: 0.97, y: 8 } : undefined}
        transition={BH_SPRING_SOFT}
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-bold text-light-on-surface dark:text-dark-on-surface">
            {mode === 'ios' ? 'نصب بیلیون حساب روی iPhone / iPad' : 'نصب نسخه آفلاین بیلیون حساب'}
          </h3>
          <motion.button
            type="button"
            onClick={onClose}
            whileTap={motionAllowed ? { scale: 0.9 } : undefined}
            className="p-1.5 rounded-full hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high text-light-on-surface-variant cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </motion.button>
        </div>
        {mode === 'ios' ? (
          <ol className="space-y-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant leading-6 list-decimal ps-4">
            <li>
              در نوار پایین مرورگر Safari روی دکمه{' '}
              <span className="inline-flex items-center gap-1 font-bold text-light-on-surface dark:text-dark-on-surface">
                Share <Share className="w-3 h-3 inline" />
              </span>{' '}
              بزنید.
            </li>
            <li>
              منو را به پایین بکشید و گزینه{' '}
              <strong className="text-light-on-surface dark:text-dark-on-surface">
                Add to Home Screen
              </strong>{' '}
              را انتخاب کنید.
            </li>
            <li>برنامه به‌صورت کاملاً آفلاین و تمام‌صفحه به صفحه اصلی اضافه می‌شود.</li>
          </ol>
        ) : (
          <ol className="space-y-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant leading-6 list-decimal ps-4">
            <li>
              مطمئن شوید صفحه به‌صورت مستقیم (و نه داخل قاب پیش‌نمایش) در مرورگر Chrome، Edge یا Safari باز است.
            </li>
            <li>
              در نوار آدرس دسکتاپ روی آیکون{' '}
              <strong className="text-light-on-surface dark:text-dark-on-surface">Install App</strong> یا در منوی سه‌نقطه موبایل روی{' '}
              <strong className="text-light-on-surface dark:text-dark-on-surface">Install app / Add to Home screen</strong>{' '}
              بزنید.
            </li>
            <li>
              اگر اخیراً پنجره نصب را رد کرده باشید، دکمه نصب خودکار مرورگر پس از چند ثانیه تعامل یا از منوی سه‌نقطه مرورگر دوباره فعال می‌شود.
            </li>
          </ol>
        )}
        <motion.button
          type="button"
          onClick={onClose}
          whileTap={motionAllowed ? { scale: 0.97 } : undefined}
          className="mt-4 w-full rounded-xl bg-light-primary text-white py-2 text-xs font-bold hover:opacity-95 cursor-pointer"
        >
          متوجه شدم
        </motion.button>
      </motion.div>
    </motion.div>
  );
};
