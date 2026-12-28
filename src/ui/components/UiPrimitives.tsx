import React, { useMemo } from 'react';
import { Icon } from './Icon';
import { normalizeDigitsToAscii, numberToPersianWords } from '../../core/domain/accountingData';

/* ============================================================================
 * 1. AmountInput — Live Thousand-Separator Financial Input (100% Offline, RTL)
 * Accepts Persian/Arabic/Latin digits, displays crisp commas, outputs raw ASCII
 * integer string to parent state so existing handlers work with zero changes.
 * ============================================================================ */

function formatAsciiWithCommas(raw: string): string {
  const digits = normalizeDigitsToAscii(raw).replace(/[^0-9]/g, '');
  if (!digits) return '';
  const stripped = digits.replace(/^0+(?=\d)/, '');
  return stripped.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export interface AmountInputProps {
  value: string | number;
  onValueChange: (rawAsciiDigits: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  showWords?: boolean;
  wordsUnit?: 'ریال' | 'تومان';
  error?: string;
  selectOnFocus?: boolean;
  ariaLabel?: string;
  id?: string;
}

export const AmountInput: React.FC<AmountInputProps> = ({
  value,
  onValueChange,
  placeholder = '۰',
  className = '',
  disabled = false,
  showWords = false,
  wordsUnit = 'ریال',
  error,
  selectOnFocus = true,
  ariaLabel,
  id,
}) => {
  const rawStr = value === undefined || value === null ? '' : String(value);
  const formatted = useMemo(() => formatAsciiWithCommas(rawStr), [rawStr]);
  const numericValue = Number(normalizeDigitsToAscii(rawStr).replace(/[^0-9]/g, '')) || 0;

  return (
    <div className="flex flex-col gap-0.5 w-full min-w-0">
      <input
        id={id}
        type="text"
        inputMode="numeric"
        dir="ltr"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={Boolean(error)}
        value={formatted}
        placeholder={placeholder}
        onFocus={(e) => {
          if (selectOnFocus) e.currentTarget.select();
        }}
        onChange={(e) => {
          const clean = normalizeDigitsToAscii(e.target.value).replace(/[^0-9]/g, '');
          onValueChange(clean.replace(/^0+(?=\d)/, ''));
        }}
        className={`bh-money text-start placeholder:text-light-on-surface-variant/50 dark:placeholder:text-dark-on-surface-variant/50 ${
          error
            ? '!border-rose-500 focus:!border-rose-600 focus:!ring-rose-500/25'
            : ''
        } ${className}`}
      />
      {error && (
        <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
          {error}
        </span>
      )}
      {!error && showWords && numericValue > 0 && (
        <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
          {numberToPersianWords(numericValue)} {wordsUnit}
        </span>
      )}
    </div>
  );
};

/* ============================================================================
 * 2. EmptyState — Calm, Guided Empty View for Tables & Filtered Lists
 * ============================================================================ */

export interface EmptyStateProps {
  icon?: string;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon = 'inbox',
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
}) => {
  const isFilterReset = Boolean(
    actionLabel && (actionLabel.includes('پاک') || actionLabel.includes('همه') || actionLabel.includes('بازنشانی'))
  );
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center text-center py-10 px-4 gap-3.5 bh-view-enter"
    >
      <div className="relative flex items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute -inset-3 rounded-3xl bg-gradient-to-br from-light-primary/10 via-sky-400/10 to-emerald-400/10 dark:from-dark-primary/12 dark:via-sky-400/10 dark:to-emerald-400/10 blur-md pointer-events-none"
        />
        <span
          aria-hidden="true"
          className="absolute -top-1.5 -end-1.5 w-2.5 h-2.5 rounded-full bg-light-primary/45 dark:bg-dark-primary/55 pointer-events-none"
        />
        <span
          aria-hidden="true"
          className="absolute -bottom-1 -start-2 w-2 h-2 rounded-full bg-sky-500/45 dark:bg-sky-400/50 pointer-events-none"
        />
        <div className="bh-empty-halo w-14 h-14 rounded-2xl bg-gradient-to-br from-light-surface-container-lowest to-light-surface-container dark:from-dark-surface-container dark:to-dark-surface-container-low border border-light-outline-variant/85 dark:border-dark-outline-variant/85 shadow-sm flex items-center justify-center text-light-primary dark:text-dark-primary">
          <Icon name={icon} className="w-6 h-6" aria-hidden="true" />
        </div>
      </div>

      <div className="space-y-1 max-w-sm">
        <h3 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
          {title}
        </h3>
        {description && (
          <p className="text-[12px] leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {description}
          </p>
        )}
      </div>

      {(actionLabel || secondaryLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="min-h-[40px] md:min-h-[36px] px-4 rounded-xl bg-light-primary text-white text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-95 shadow-sm transition-opacity"
            >
              <Icon
                name={isFilterReset ? 'filter_alt_off' : 'add'}
                className="w-[15px] h-[15px]"
                aria-hidden="true"
              />
              <span>{actionLabel}</span>
            </button>
          )}
          {secondaryLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="min-h-[40px] md:min-h-[36px] px-3.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/80 dark:bg-dark-surface-container/80 text-light-on-surface dark:text-dark-on-surface text-[12px] font-semibold inline-flex items-center gap-1.5 hover:border-light-primary/50 dark:hover:border-dark-primary/50 cursor-pointer transition-colors"
            >
              <Icon name="add" className="w-[15px] h-[15px]" aria-hidden="true" />
              <span>{secondaryLabel}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 3. Keyboard-First Form Navigation (`Enter` → Next field, `Ctrl+Enter` → Submit)
 * Zero dependencies, skips disabled/hidden elements cleanly.
 * ============================================================================ */

export function handleFormEnterKeyDown(
  e: React.KeyboardEvent<HTMLElement>,
  onSubmitShortcut?: () => void
): void {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && onSubmitShortcut) {
    e.preventDefault();
    onSubmitShortcut();
    return;
  }
  if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;

  const target = e.target as HTMLElement | null;
  if (!target) return;
  const tag = target.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'button') return;

  const form = target.closest('form, [data-enter-nav]');
  if (!form) return;

  const focusables = Array.from(
    form.querySelectorAll<HTMLElement>(
      'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])'
    )
  ).filter((el) => el.offsetParent !== null);

  const idx = focusables.indexOf(target);
  if (idx >= 0 && idx < focusables.length - 1) {
    e.preventDefault();
    const next = focusables[idx + 1];
    next.focus();
    if (next instanceof HTMLInputElement && (next.type === 'text' || next.type === 'number')) {
      next.select();
    }
  }
}

/* ============================================================================
 * 4. BottomSheetGrabHandle — Subtle Mobile Drag Handle for Responsive Modals
 * ============================================================================ */

export const BottomSheetGrabHandle: React.FC = () => (
  <div className="md:hidden flex justify-center pt-1 pb-2 shrink-0" aria-hidden="true">
    <span className="w-10 h-1 rounded-full bg-light-outline-variant dark:bg-dark-outline-variant" />
  </div>
);

/* ============================================================================
 * 5. KbdHint — Quiet Keyboard Shortcut Badge (Desktop only)
 * ============================================================================ */

export const KbdHint: React.FC<{ keys: string; className?: string }> = ({ keys, className = '' }) => (
  <kbd
    dir="ltr"
    className={`hidden lg:inline-flex items-center px-1.5 py-0.5 rounded-md border border-light-outline-variant/80 dark:border-dark-outline-variant/80 bg-light-surface-container-low/90 dark:bg-dark-surface-container/80 text-[11px] font-sans font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant leading-none ${className}`}
  >
    {keys}
  </kbd>
);

/* ============================================================================
 * 6. Smart Entry Defaults (100% Offline localStorage persistence)
 * Remembers last-used warehouse, cashbox, or bank so daily entries need fewer clicks.
 * ============================================================================ */

const SMART_DEFAULT_PREFIX = 'bh_smart_default_';

export type SmartDefaultKey = 'warehouse' | 'cashbox' | 'bank';

export function getSmartDefault(key: SmartDefaultKey, fallback = ''): string {
  try {
    const val = window.localStorage.getItem(`${SMART_DEFAULT_PREFIX}${key}`);
    return val && val.trim() ? val : fallback;
  } catch {
    return fallback;
  }
}

export function setSmartDefault(key: SmartDefaultKey, value: string): void {
  try {
    if (value && value.trim()) {
      window.localStorage.setItem(`${SMART_DEFAULT_PREFIX}${key}`, value.trim());
    }
  } catch {
    // ignore storage quota errors
  }
}

