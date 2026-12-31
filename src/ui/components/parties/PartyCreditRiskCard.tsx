import React from 'react';
import {
  type CreditRiskTier,
  type PartyCreditProfile,
} from '../../../core/services/bikaranErpEngine';
import { formatCompactRial, toPersianDigits } from '../../../core/domain/accountingData';
import type { CurrencyUnit } from '../../../core/domain/types';

export function getCreditTierClasses(tier: CreditRiskTier): string {
  switch (tier) {
    case 'کم‌ریسک':
      return 'text-emerald-700 dark:text-emerald-300';
    case 'متوسط':
      return 'text-amber-700 dark:text-amber-300';
    case 'پرریسک':
      return 'text-orange-700 dark:text-orange-300';
    case 'مسدود اعتباری':
      return 'text-rose-700 dark:text-rose-300';
  }
}

export function getCreditBarClass(tier: CreditRiskTier): string {
  switch (tier) {
    case 'کم‌ریسک':
      return 'bg-emerald-500';
    case 'متوسط':
      return 'bg-amber-500';
    case 'پرریسک':
      return 'bg-orange-500';
    case 'مسدود اعتباری':
      return 'bg-rose-500';
  }
}

interface PartyCreditRiskCardProps {
  profile: PartyCreditProfile;
  currencyUnit: CurrencyUnit;
  onApplyRecommendedLimit?: (newLimitIrr: number) => void;
}

export const PartyCreditRiskCard: React.FC<PartyCreditRiskCardProps> = ({
  profile,
  currencyUnit,
  onApplyRecommendedLimit,
}) => {
  const tierTextClass = getCreditTierClasses(profile.tier);
  const barClass = getCreditBarClass(profile.tier);
  const utilClamped = Math.min(100, Math.max(0, profile.utilizationPct));

  return (
    <div className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/40 dark:bg-dark-surface-container/40 p-4 flex flex-col gap-3 text-[11.5px]">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            اعتبارسنجی هوشمند طرف‌حساب
          </div>
          <div className="flex items-baseline gap-2 mt-0.5">
            <span className="text-[20px] font-black tabular-nums leading-none text-light-on-surface dark:text-dark-on-surface">
              {toPersianDigits(profile.score)}
            </span>
            <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              از ۱۰۰
            </span>
            <span aria-hidden="true" className="opacity-40">·</span>
            <span className={`font-bold ${tierTextClass}`}>{profile.tier}</span>
          </div>
        </div>
        {profile.creditLimitIrr > 0 && (
          <div className="text-left">
            <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              مصرف سقف اعتبار
            </div>
            <div className="font-bold tabular-nums">{toPersianDigits(profile.utilizationPct)}٪</div>
          </div>
        )}
      </div>

      {/* Utilization Bar */}
      <div className="w-full h-1.5 rounded-full bg-light-outline-variant/45 dark:bg-dark-outline-variant/45 overflow-hidden">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${barClass}`}
          style={{ width: `${profile.creditLimitIrr > 0 ? utilClamped : Math.min(100, profile.score)}%` }}
        />
      </div>

      {/* Compact Numeric Breakdown */}
      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-light-outline-variant/50 dark:border-dark-outline-variant/50 tabular-nums">
        <div>
          <span className="block text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            مطالبات باز
          </span>
          <strong className="sensitive-money">
            {formatCompactRial(profile.openReceivableIrr, currencyUnit)}
          </strong>
        </div>
        <div>
          <span className="block text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            مانده معوق ({toPersianDigits(profile.overdueCount)} فاکتور)
          </span>
          <strong className={profile.overdueIrr > 0 ? 'text-rose-700 dark:text-rose-300 sensitive-money' : 'sensitive-money'}>
            {formatCompactRial(profile.overdueIrr, currencyUnit)}
          </strong>
        </div>
        <div>
          <span className="block text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            چک برگشتی
          </span>
          <strong className={profile.bouncedChequesCount > 0 ? 'text-rose-700 dark:text-rose-300' : ''}>
            {toPersianDigits(profile.bouncedChequesCount)} فقره
          </strong>
        </div>
        <div>
          <span className="block text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            تسویه به‌موقع
          </span>
          <strong>{toPersianDigits(profile.settledInvoicesCount)} فاکتور</strong>
        </div>
      </div>

      {/* Transparent Reasons */}
      <ul className="space-y-1 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant border-t border-light-outline-variant/50 dark:border-dark-outline-variant/50 pt-2">
        {profile.reasons.map((r, idx) => (
          <li key={idx}>• {r}</li>
        ))}
      </ul>

      {onApplyRecommendedLimit && profile.recommendedLimitIrr !== profile.creditLimitIrr && (
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/50 dark:border-dark-outline-variant/50">
          <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            سقف پیشنهادی:{' '}
            <strong className="text-light-on-surface dark:text-dark-on-surface tabular-nums sensitive-money">
              {formatCompactRial(profile.recommendedLimitIrr, currencyUnit)}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => onApplyRecommendedLimit(profile.recommendedLimitIrr)}
            className="px-2.5 py-1 rounded-lg bg-light-primary/12 hover:bg-light-primary/20 text-light-primary text-[10.5px] font-bold cursor-pointer whitespace-nowrap"
          >
            اعمال سقف پیشنهادی
          </button>
        </div>
      )}
    </div>
  );
};
