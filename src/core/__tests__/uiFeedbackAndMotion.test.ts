import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  HOLD_TO_CONFIRM_DEFAULT_MS,
  TOAST_DEFAULT_MS,
  TOAST_MAX_VISIBLE,
  clampHoldProgress,
  inferToastTone,
  pushToastQueue,
  removeToastById,
  resolveTabSlideDirection,
  type ToastQueueItem,
} from '../services/uiFeedback';

function makeToast(id: string, message: string, undoLabel?: string): ToastQueueItem {
  return {
    id,
    message,
    tone: inferToastTone(message),
    createdAt: Date.now(),
    durationMs: TOAST_DEFAULT_MS,
    undo: undoLabel ? { label: undoLabel } : null,
  };
}

describe('uiFeedback helpers', () => {
  it('infers semantic tones from Persian accounting messages', () => {
    assert.equal(inferToastTone('خطا در ذخیره‌سازی سند'), 'error');
    assert.equal(inferToastTone('دوره مالی قفل است'), 'error');
    assert.equal(inferToastTone('سند با موفقیت ثبت شد.'), 'success');
    assert.equal(inferToastTone('فاکتور ذخیره شد.'), 'success');
    assert.equal(inferToastTone('هشدار: موجودی کافی نیست'), 'warning');
    assert.equal(inferToastTone('فاکتور ابطال شد'), 'warning');
    assert.equal(inferToastTone('در حال آماده‌سازی فایل...'), 'info');
    assert.equal(inferToastTone(''), 'info');
  });

  it('caps toast stack at maxVisible and deduplicates identical active messages', () => {
    let queue: ToastQueueItem[] = [];
    for (let i = 1; i <= 6; i += 1) {
      queue = pushToastQueue(queue, makeToast(`t${i}`, `اعلان شماره ${i}`));
    }
    assert.equal(queue.length, TOAST_MAX_VISIBLE);
    assert.equal(queue[0].id, 't3');
    assert.equal(queue[queue.length - 1].id, 't6');

    const deduped = pushToastQueue(queue, makeToast('t6-new', 'اعلان شماره 6'));
    assert.equal(deduped.length, TOAST_MAX_VISIBLE);
    assert.equal(deduped[deduped.length - 1].id, 't6-new');
    assert.equal(deduped.filter((item) => item.message === 'اعلان شماره 6').length, 1);

    // Same text with undo payload should replace non-undo duplicate cleanly
    const withUndo = pushToastQueue(deduped, makeToast('t6-undo', 'اعلان شماره 6', 'لغو حذف'));
    assert.equal(withUndo[withUndo.length - 1].undo?.label, 'لغو حذف');

    const removed = removeToastById(withUndo, 't6-undo');
    assert.equal(removed.some((item) => item.id === 't6-undo'), false);
  });

  it('computes RTL-aware horizontal tab slide directions', () => {
    assert.equal(resolveTabSlideDirection(0, 2), -1);
    assert.equal(resolveTabSlideDirection(3, 1), 1);
    assert.equal(resolveTabSlideDirection(2, 2), 0);
    assert.equal(resolveTabSlideDirection(Number.NaN, 1), 0);
  });

  it('clamps hold-to-confirm progress strictly within [0, 1]', () => {
    assert.equal(clampHoldProgress(-50, HOLD_TO_CONFIRM_DEFAULT_MS), 0);
    assert.equal(clampHoldProgress(0, HOLD_TO_CONFIRM_DEFAULT_MS), 0);
    assert.equal(clampHoldProgress(HOLD_TO_CONFIRM_DEFAULT_MS / 2, HOLD_TO_CONFIRM_DEFAULT_MS), 0.5);
    assert.equal(clampHoldProgress(HOLD_TO_CONFIRM_DEFAULT_MS, HOLD_TO_CONFIRM_DEFAULT_MS), 1);
    assert.equal(clampHoldProgress(HOLD_TO_CONFIRM_DEFAULT_MS + 500, HOLD_TO_CONFIRM_DEFAULT_MS), 1);
    assert.equal(clampHoldProgress(100, 0), 1);
    assert.equal(clampHoldProgress(0, 0), 0);
  });
});
