import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Icon } from './Icon';
import { toPersianDigits } from '../../core/domain/accountingData';
import { BH_SPRING, BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

export interface SpotlightStep {
  targets: string[];
  title: string;
  desc: string;
}

const DEFAULT_STEPS: SpotlightStep[] = [
  {
    targets: ['customize-studio', 'tools-menu'],
    title: 'استودیوی شخصی‌سازی زنده',
    desc: 'از اینجا یا منوی ابزارها می‌توانید چیدمان نوار ناوبری، کارت‌های داشبورد، پوسته محیطی (کاغذ گرم، OLED، شفق) و سطح انیمیشن را زنده تغییر دهید.',
  },
  {
    targets: ['cloud-sync'],
    title: 'همگام‌سازی ابری هوشمند',
    desc: 'وضعیت اتصال و تغییرات تیمی به‌صورت خودکار نمایش داده می‌شود و در صورت بروز تعارض با یک کلیک قابل بررسی است.',
  },
  {
    targets: ['ai-fab', 'ai-fab-mobile'],
    title: 'دستیار هوشمند همه‌کاره',
    desc: 'علاوه بر گزارش‌گیری مالی و ثبت فاکتور، می‌توانید از دستیار بخواهید تم، نوار ناوبری یا ترتیب کارت‌ها را برایتان جابه‌جا کند.',
  },
];

interface SpotlightTourOverlayProps {
  open: boolean;
  onClose: () => void;
}

function findVisibleTargetRect(targets: string[]): DOMRect | null {
  for (const t of targets) {
    const nodes = document.querySelectorAll(`[data-spotlight="${t}"]`);
    for (const el of Array.from(nodes)) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        return r;
      }
    }
  }
  return null;
}

export const SpotlightTourOverlay: React.FC<SpotlightTourOverlayProps> = ({
  open,
  onClose,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardPos, setCardPos] = useState<{ top: number; left: number }>({
    top: 84,
    left: 16,
  });
  const motionAllowed = useMotionAllowed();

  const step = DEFAULT_STEPS[stepIdx];

  useLayoutEffect(() => {
    if (!open) return;

    const measure = () => {
      const targetRect = findVisibleTargetRect(step.targets);
      setRect(targetRect);

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = vw < 640 ? 12 : 16;
      const bottomSafeReserve = vw < 1024 ? 76 : 16;

      const cardEl = cardRef.current;
      const cardW = cardEl ? Math.min(cardEl.offsetWidth || 304, vw - margin * 2) : Math.min(304, vw - margin * 2);
      const cardH = cardEl ? cardEl.offsetHeight || 195 : 195;

      if (!targetRect) {
        const centeredLeft = Math.max(margin, (vw - cardW) / 2);
        const centeredTop = Math.max(margin, Math.min((vh - bottomSafeReserve - cardH) / 2, vh - bottomSafeReserve - cardH - margin));
        setCardPos({ top: centeredTop, left: centeredLeft });
        return;
      }

      const maxLeft = Math.max(margin, vw - cardW - margin);
      const preferredLeft = targetRect.left + targetRect.width / 2 - cardW / 2;
      const clampedLeft = Math.max(margin, Math.min(preferredLeft, maxLeft));

      const spaceBelow = vh - bottomSafeReserve - (targetRect.bottom + 14);
      const spaceAbove = targetRect.top - 14 - margin;

      let chosenTop: number;
      if (spaceBelow >= cardH || spaceBelow >= spaceAbove) {
        chosenTop = Math.min(targetRect.bottom + 14, Math.max(margin, vh - bottomSafeReserve - cardH - margin));
      } else {
        chosenTop = Math.max(margin, targetRect.top - 14 - cardH);
      }

      setCardPos({ top: chosenTop, left: clampedLeft });
    };

    measure();
    const rafId = window.requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, stepIdx, step.targets]);

  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const isLast = stepIdx === DEFAULT_STEPS.length - 1;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="spotlight-overlay"
          initial={motionAllowed ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={motionAllowed ? { opacity: 0 } : undefined}
          transition={BH_TRANSITION_FAST}
          role="dialog"
          aria-modal="true"
          aria-label="راهنمای نقطه‌ای امکانات جدید"
          className="no-print bh-spotlight-overlay fixed inset-0 z-[130]"
        >
          {/* Clickable backdrop: dimmed when no visible target, transparent above ring's shadow when target exists */}
          <div
            className={`absolute inset-0 ${rect ? 'bg-transparent' : 'bg-slate-950/60 backdrop-blur-[2px]'}`}
            onClick={onClose}
          />

          {/* Highlight cutout ring */}
          {rect && (
            <motion.div
              aria-hidden="true"
              animate={
                motionAllowed
                  ? {
                      top: Math.max(4, rect.top - 6),
                      left: Math.max(4, rect.left - 6),
                      width: Math.min(rect.width + 12, window.innerWidth - 8),
                      height: rect.height + 12,
                    }
                  : undefined
              }
              transition={BH_SPRING}
              className="fixed rounded-2xl pointer-events-none bh-spotlight-ring"
              style={
                !motionAllowed
                  ? {
                      top: Math.max(4, rect.top - 6),
                      left: Math.max(4, rect.left - 6),
                      width: Math.min(rect.width + 12, window.innerWidth - 8),
                      height: rect.height + 12,
                    }
                  : undefined
              }
            />
          )}

          {/* Floating Info Card */}
          <motion.div
            ref={cardRef}
            onClick={(e) => e.stopPropagation()}
            initial={motionAllowed ? { opacity: 0, scale: 0.94, y: 10 } : false}
            animate={
              motionAllowed
                ? {
                    opacity: 1,
                    scale: 1,
                    y: 0,
                    top: Math.round(cardPos.top),
                    left: Math.round(cardPos.left),
                  }
                : { opacity: 1 }
            }
            exit={motionAllowed ? { opacity: 0, scale: 0.95 } : undefined}
            transition={BH_SPRING_SOFT}
            className="fixed w-[312px] max-w-[calc(100vw-24px)] rounded-2xl border border-light-primary/45 dark:border-dark-primary/45 bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 shadow-2xl space-y-2.5 z-[2]"
            style={
              !motionAllowed
                ? {
                    top: `${Math.round(cardPos.top)}px`,
                    left: `${Math.round(cardPos.left)}px`,
                  }
                : undefined
            }
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-light-primary/15 text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
                  <Icon name="auto_awesome" className="w-[16px] h-[16px]" aria-hidden="true" />
                </span>
                <h3 className="text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                  {step.title}
                </h3>
              </div>
              <motion.button
                type="button"
                whileTap={motionAllowed ? { scale: 0.9 } : undefined}
                onClick={onClose}
                aria-label="بستن راهنما"
                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high cursor-pointer shrink-0"
              >
                <Icon name="close" className="w-[15px] h-[15px]" aria-hidden="true" />
              </motion.button>
            </div>

            <p className="text-[11.5px] leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {step.desc}
            </p>

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                {DEFAULT_STEPS.map((_, i) => (
                  <span
                    key={i}
                    className={`h-1.5 rounded-full transition-all ${
                      i === stepIdx ? 'w-4 bg-light-primary' : 'w-1.5 bg-light-outline-variant dark:bg-dark-outline-variant'
                    }`}
                  />
                ))}
                <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant ms-1 tabular-nums">
                  {toPersianDigits(stepIdx + 1)} / {toPersianDigits(DEFAULT_STEPS.length)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {stepIdx > 0 && (
                  <motion.button
                    type="button"
                    whileTap={motionAllowed ? { scale: 0.95 } : undefined}
                    onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                    className="px-2.5 h-8 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[11px] font-semibold cursor-pointer hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
                  >
                    قبلی
                  </motion.button>
                )}
                <motion.button
                  type="button"
                  whileTap={motionAllowed ? { scale: 0.95 } : undefined}
                  onClick={() => {
                    if (isLast) onClose();
                    else setStepIdx((i) => i + 1);
                  }}
                  className="px-3 h-8 rounded-lg bg-light-primary text-white text-[11px] font-bold cursor-pointer hover:opacity-95"
                >
                  {isLast ? 'متوجه شدم' : 'بعدی'}
                </motion.button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const CHORD_HINTS = [
  { keys: 'Ctrl + K', label: 'جستجوی سریع' },
  { keys: 'Alt + P', label: 'پالت فرمان‌ها' },
  { keys: 'Alt + 1..7', label: 'جابه‌جایی ماژول‌ها' },
  { keys: 'Shift + ?', label: 'همه میانبرها' },
];

export const KeyboardChordHintBar: React.FC = () => {
  const [visible, setVisible] = useState(false);
  const motionAllowed = useMotionAllowed();

  useEffect(() => {
    let holdTimer: number | null = null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt' && !e.repeat) {
        holdTimer = window.setTimeout(() => setVisible(true), 220);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        if (holdTimer) window.clearTimeout(holdTimer);
        setVisible(false);
      }
    };
    const onBlur = () => {
      if (holdTimer) window.clearTimeout(holdTimer);
      setVisible(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      if (holdTimer) window.clearTimeout(holdTimer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="chord-hint-bar"
          aria-hidden="true"
          initial={motionAllowed ? { opacity: 0, y: 12, scale: 0.96 } : false}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={motionAllowed ? { opacity: 0, y: 10, scale: 0.96 } : undefined}
          transition={BH_SPRING}
          className="no-print hidden lg:flex fixed bottom-5 left-1/2 -translate-x-1/2 z-[96] items-center gap-3 px-4 py-2 rounded-2xl border border-white/15 bg-slate-900/92 text-white shadow-2xl backdrop-blur-md text-[11px]"
        >
          {CHORD_HINTS.map((h) => (
            <div key={h.keys} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <kbd
                dir="ltr"
                className="px-1.5 py-0.5 rounded-md bg-white/15 border border-white/20 font-mono text-[10px] font-bold"
              >
                {h.keys}
              </kbd>
              <span className="text-slate-200">{h.label}</span>
            </div>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
