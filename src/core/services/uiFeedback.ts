export type ToastTone = 'success' | 'warning' | 'error' | 'info';

export interface ToastUndoPayloadLike {
  label: string;
}

export interface ToastQueueItem<TUndo extends ToastUndoPayloadLike = ToastUndoPayloadLike> {
  id: string;
  message: string;
  tone: ToastTone;
  createdAt: number;
  durationMs: number;
  undo?: TUndo | null;
}

export const TOAST_MAX_VISIBLE = 4;
export const TOAST_DEFAULT_MS = 3600;
export const TOAST_UNDO_MS = 5600;
export const HOLD_TO_CONFIRM_DEFAULT_MS = 850;

const ERROR_KEYWORDS = [
  'خطا',
  'ناموفق',
  'قفل است',
  'مجاز نیست',
  'دسترسی ندارید',
  'نامعتبر',
  'نمی‌توان',
  'یافت نشد',
  'لغو نشد',
  'تراز نیست',
  'منفی',
];

const WARNING_KEYWORDS = [
  'هشدار',
  'مراقب',
  'تاخیر',
  'بررسی',
  'ابطال',
  'سررسید',
  'تکراری',
  'کافی نیست',
  'آفلاین',
  'محدود',
  'حذف شد',
];

const SUCCESS_KEYWORDS = [
  'موفقیت',
  'ذخیره شد',
  'ثبت شد',
  'قطعی شد',
  'بازگردانی شد',
  'صادر شد',
  'کپی شد',
  'اعمال شد',
  'به‌روزرسانی شد',
  'همگام‌سازی شد',
  'تایید شد',
  'آماده است',
];

/**
 * Infers a semantic notification tone from Persian feedback copy when callers
 * do not pass an explicit tone (preserving 100% backward compatibility).
 */
export function inferToastTone(message: string): ToastTone {
  const text = (message || '').trim();
  if (!text) return 'info';
  if (ERROR_KEYWORDS.some((kw) => text.includes(kw))) return 'error';
  if (SUCCESS_KEYWORDS.some((kw) => text.includes(kw))) return 'success';
  if (WARNING_KEYWORDS.some((kw) => text.includes(kw))) return 'warning';
  return 'info';
}

/**
 * Pushes a toast onto a bounded stack (newest last for bottom-up stack order),
 * replacing identical active messages to avoid noisy duplicates.
 */
export function pushToastQueue<TUndo extends ToastUndoPayloadLike>(
  current: ToastQueueItem<TUndo>[],
  incoming: ToastQueueItem<TUndo>,
  maxVisible = TOAST_MAX_VISIBLE
): ToastQueueItem<TUndo>[] {
  const cap = Math.max(1, Math.floor(maxVisible));
  const deduped = current.filter(
    (item) => !(item.message === incoming.message && Boolean(item.undo) === Boolean(incoming.undo))
  );
  const next = [...deduped, incoming];
  return next.length > cap ? next.slice(next.length - cap) : next;
}

export function removeToastById<TUndo extends ToastUndoPayloadLike>(
  current: ToastQueueItem<TUndo>[],
  id: string
): ToastQueueItem<TUndo>[] {
  return current.filter((item) => item.id !== id);
}

/**
 * Computes RTL-aware horizontal slide direction when switching segmented tabs:
 * - Forward (next > prev): enters from left (-1) in RTL reading order
 * - Backward (next < prev): enters from right (+1)
 * - Same / unknown: 0 (fade only)
 */
export function resolveTabSlideDirection(prevIndex: number, nextIndex: number): -1 | 0 | 1 {
  if (!Number.isFinite(prevIndex) || !Number.isFinite(nextIndex)) return 0;
  if (nextIndex === prevIndex) return 0;
  return nextIndex > prevIndex ? -1 : 1;
}

/**
 * Clamps pointer/keyboard hold duration progress cleanly into [0, 1].
 */
export function clampHoldProgress(elapsedMs: number, durationMs = HOLD_TO_CONFIRM_DEFAULT_MS): number {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return elapsedMs > 0 ? 1 : 0;
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  if (elapsedMs >= durationMs) return 1;
  return elapsedMs / durationMs;
}
