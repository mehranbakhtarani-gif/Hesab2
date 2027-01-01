import React, { useMemo } from 'react';
import { Icon } from '../Icon';
import { AmountInput, EmptyState } from '../UiPrimitives';
import {
  CURRENCY_META,
  formatMoney,
  toPersianDigits,
} from '../../../core/domain/accountingData';
import {
  CurrencyRate,
  CurrencyUnit,
  FixedAsset,
  ForeignCurrencyCode,
  RbacPermissions,
} from '../../../core/domain/types';

interface AssetsCurrenciesTabProps {
  currencies: CurrencyRate[];
  permissions: RbacPermissions;
  onUpdateCurrencyRate: (code: ForeignCurrencyCode, newRate: number) => void;
  onOpenFxRevaluation?: () => void;
  fxCode: ForeignCurrencyCode;
  setFxCode: (code: ForeignCurrencyCode) => void;
  fxAmount: string;
  setFxAmount: (val: string) => void;
  convertedIrr: number;
}

export const AssetsCurrenciesTab: React.FC<AssetsCurrenciesTabProps> = ({
  currencies,
  permissions,
  onUpdateCurrencyRate,
  onOpenFxRevaluation,
  fxCode,
  setFxCode,
  fxAmount,
  setFxAmount,
  convertedIrr,
}) => (
  <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
    <article className="xl:col-span-8 bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="font-title text-[14px] font-bold">نرخ ارزهای مبادلاتی و تسعیر پایان دوره</h2>
        {onOpenFxRevaluation && (
          <button
            type="button"
            onClick={onOpenFxRevaluation}
            className="min-h-[36px] px-3 rounded-xl bg-light-primary text-white text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-110 transition-all shadow-sm"
          >
            <Icon name="currency_exchange" className="w-4 h-4" />
            <span>تسعیر خودکار ارز پایان دوره</span>
          </button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[540px] text-right border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
              <th className="py-2 px-2">ارز</th>
              <th className="py-2 px-2">عنوان</th>
              <th className="py-2 px-2 text-end">نرخ معادل (ریال)</th>
              <th className="py-2 px-2 text-center">تغییر روزانه</th>
              <th className="py-2 px-2">به‌روزرسانی</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
            {currencies.map((cur) => (
              <tr key={cur.code}>
                <td className="py-2.5 px-2 font-mono font-bold">
                  {cur.code} ({CURRENCY_META[cur.code].symbol})
                </td>
                <td className="py-2.5 px-2">{cur.title}</td>
                <td className="py-2.5 px-2 text-end">
                  <AmountInput
                    ariaLabel={`نرخ ${cur.title}`}
                    disabled={!permissions.canManageCurrencies}
                    value={cur.rateToIrr}
                    onValueChange={(raw) => onUpdateCurrencyRate(cur.code, Number(raw) || 0)}
                    className="w-28 sm:w-32 min-h-[34px] px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] text-end"
                  />
                </td>
                <td className="py-2.5 px-2 text-center tabular-nums">
                  <span className={cur.changePct >= 0 ? 'text-success' : 'text-light-primary'}>
                    {cur.changePct >= 0 ? '+' : ''}
                    {toPersianDigits(cur.changePct)}٪
                  </span>
                </td>
                <td className="py-2.5 px-2 text-[11px] text-light-on-surface-variant">{cur.updatedAt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>

    <article className="xl:col-span-4 bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
      <h2 className="font-title text-[14px] font-bold">مبدل فوری ارز به ریال / تومان</h2>
      <label className="flex flex-col gap-1 text-[12px]">
        <span className="font-semibold">انتخاب ارز</span>
        <select
          value={fxCode}
          onChange={(e) => setFxCode(e.target.value as ForeignCurrencyCode)}
          className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
        >
          {currencies.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} — {c.title}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-[12px]">
        <span className="font-semibold">مبلغ ارزی</span>
        <AmountInput
          ariaLabel="مبلغ ارزی"
          value={fxAmount}
          onValueChange={setFxAmount}
          className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
        />
      </label>
      <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[12px] space-y-1">
        <div className="text-light-on-surface-variant">معادل ریالی:</div>
        <div className="font-bold text-[15px] text-light-primary dark:text-dark-primary sensitive-money">
          {formatMoney(convertedIrr, 'IRR')}
        </div>
        <div className="text-[11px] text-light-on-surface-variant sensitive-money">
          معادل تومانی: {formatMoney(convertedIrr, 'IRT')}
        </div>
      </div>
    </article>
  </div>
);

interface AssetsFixedAssetsTabProps {
  filteredAssets: FixedAsset[];
  assetCategoryFilter: string;
  setAssetCategoryFilter: (cat: string) => void;
  currencyUnit: CurrencyUnit;
  permissions: RbacPermissions;
  onRunMonthlyDepreciation: () => void;
  onOpenAssetExcel?: () => void;
  onOpenAddAsset?: () => void;
  onEditAsset?: (asset: FixedAsset) => void;
  onDeleteAsset?: (asset: FixedAsset) => void;
  onPrintLabel: (asset: FixedAsset) => void;
  onOpenDispose?: (asset: FixedAsset, bookValue: number) => void;
}

export const AssetsFixedAssetsTab: React.FC<AssetsFixedAssetsTabProps> = ({
  filteredAssets,
  assetCategoryFilter,
  setAssetCategoryFilter,
  currencyUnit,
  permissions,
  onRunMonthlyDepreciation,
  onOpenAssetExcel,
  onOpenAddAsset,
  onEditAsset,
  onDeleteAsset,
  onPrintLabel,
  onOpenDispose,
}) => {
  const summary = useMemo(() => {
    let totalCost = 0;
    let totalDep = 0;
    let activeCount = 0;
    for (const a of filteredAssets) {
      totalCost += a.cost;
      totalDep += a.accumulatedDepreciation;
      if (a.status !== 'خارج از رده') activeCount += 1;
    }
    return {
      totalCost,
      totalDep,
      netBookValue: Math.max(0, totalCost - totalDep),
      activeCount,
    };
  }, [filteredAssets]);

  return (
    <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento flex flex-col gap-3 min-w-0">
      {/* Compact Treasury / Fixed Asset Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11.5px]">
        <div className="p-2.5 rounded-xl bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border border-light-outline-variant/60">
          <div className="text-[10.5px] text-light-on-surface-variant">تعداد دارایی فعال</div>
          <div className="font-bold text-[13.5px] tabular-nums">{toPersianDigits(summary.activeCount)} قلم</div>
        </div>
        <div className="p-2.5 rounded-xl bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border border-light-outline-variant/60">
          <div className="text-[10.5px] text-light-on-surface-variant">بهای تمام‌شده کل</div>
          <div className="font-bold text-[13px] bh-money sensitive-money truncate">{formatMoney(summary.totalCost, currencyUnit)}</div>
        </div>
        <div className="p-2.5 rounded-xl bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border border-light-outline-variant/60">
          <div className="text-[10.5px] text-light-on-surface-variant">استهلاک انباشته</div>
          <div className="font-bold text-[13px] text-amber-700 dark:text-amber-300 bh-money sensitive-money truncate">{formatMoney(summary.totalDep, currencyUnit)}</div>
        </div>
        <div className="p-2.5 rounded-xl bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border border-light-outline-variant/60">
          <div className="text-[10.5px] text-light-on-surface-variant">ارزش دفتری خالص</div>
          <div className="font-bold text-[13px] text-emerald-700 dark:text-emerald-300 bh-money sensitive-money truncate">{formatMoney(summary.netBookValue, currencyUnit)}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <span className="text-[12px] font-bold">گروه دارایی:</span>
          {['همه', 'ماشین‌آلات انبار', 'ساختمان و سوله', 'تجهیزات IT', 'ناوگان حمل‌ونقل'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setAssetCategoryFilter(cat)}
              className={`min-h-[34px] px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                assetCategoryFilter === cat
                  ? 'bg-light-primary text-white'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenAddAsset && permissions.canCreateVoucher && (
            <button
              type="button"
              onClick={onOpenAddAsset}
              className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-semibold cursor-pointer"
            >
              <Icon name="add" className="w-[15px] h-[15px]" />
              ثبت دارایی جدید
            </button>
          )}
          {onOpenAssetExcel && (
            <button
              type="button"
              onClick={onOpenAssetExcel}
              className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant hover:border-light-primary text-[12px] font-semibold cursor-pointer"
            >
              <Icon name="upload_file" className="w-[15px] h-[15px]" />
              ورود گروهی اکسل
            </button>
          )}
          <button
            type="button"
            disabled={!permissions.canCreateVoucher}
            onClick={onRunMonthlyDepreciation}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold disabled:opacity-50 cursor-pointer"
          >
            اجرای استهلاک ماه جاری
          </button>
        </div>
      </div>

      {filteredAssets.length === 0 ? (
        <EmptyState
          icon="domain"
          title="دارایی ثابتی در این گروه ثبت نشده است"
          description="با تغییر فیلتر گروه دارایی می‌توانید کل دفتر اموال ثابت را مشاهده کنید."
          actionLabel="نمایش همه گروه‌ها"
          onAction={() => setAssetCategoryFilter('همه')}
        />
      ) : (
        <>
          <div className="md:hidden space-y-2.5">
            {filteredAssets.map((a) => {
              const bv = Math.max(0, a.cost - a.accumulatedDepreciation);
              const retired = a.status === 'خارج از رده';
              return (
                <div
                  key={a.id}
                  className={`p-3 rounded-xl bg-light-surface-container-low/32 dark:bg-dark-surface-container/32 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2 text-[12px] ${retired ? 'opacity-70' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold truncate">{a.name}</div>
                      <div className="text-[11px] text-light-on-surface-variant">
                        {a.category} · <span className="font-mono">{a.code}</span>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        retired
                          ? 'bg-light-error-container text-light-on-error-container'
                          : 'bg-success-container text-on-success-container'
                      }`}
                    >
                      {a.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11.5px] pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                    <div>
                      <div className="text-[11px] text-light-on-surface-variant">بهای تمام‌شده</div>
                      <div className="bh-money sensitive-money">{formatMoney(a.cost, currencyUnit)}</div>
                    </div>
                    <div className="text-end">
                      <div className="text-[11px] text-light-on-surface-variant">ارزش دفتری خالص</div>
                      <div className="font-bold bh-money sensitive-money">{formatMoney(bv, currencyUnit)}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {onEditAsset && permissions.canCreateVoucher && (
                      <button
                        type="button"
                        onClick={() => onEditAsset(a)}
                        className="min-h-[38px] py-2 px-2.5 rounded-lg bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        ویرایش
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onPrintLabel(a)}
                      className="flex-1 min-h-[38px] py-2 px-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      برچسب اموال
                    </button>
                    {!retired && onOpenDispose && (
                      <button
                        type="button"
                        onClick={() => onOpenDispose(a, bv)}
                        className="flex-1 min-h-[38px] py-2 px-2 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        فروش / اسقاط
                      </button>
                    )}
                    {onDeleteAsset && permissions.canDeleteRecords && !retired && a.accumulatedDepreciation === 0 && (
                      <button
                        type="button"
                        onClick={() => onDeleteAsset(a)}
                        className="min-h-[38px] py-2 px-2.5 rounded-lg bg-rose-600/12 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        title="حذف دارایی بدون سابقه استهلاک"
                      >
                        حذف
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[720px] text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">کد اموال</th>
                  <th className="py-2 px-2">عنوان دارایی</th>
                  <th className="py-2 px-2">روش استهلاک</th>
                  <th className="py-2 px-2 text-end">بهای تمام‌شده</th>
                  <th className="py-2 px-2 text-end">استهلاک انباشته</th>
                  <th className="py-2 px-2 text-end">ارزش دفتری خالص</th>
                  <th className="py-2 px-2 text-center">وضعیت</th>
                  <th className="py-2 px-2 text-end">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {filteredAssets.map((a) => {
                  const bv = Math.max(0, a.cost - a.accumulatedDepreciation);
                  const retired = a.status === 'خارج از رده';
                  return (
                    <tr key={a.id} className={retired ? 'opacity-65' : ''}>
                      <td className="py-2.5 px-2 font-mono">{a.code}</td>
                      <td className="py-2.5 px-2">
                        <div className="font-semibold">{a.name}</div>
                        <div className="text-[11px] text-light-on-surface-variant">{a.category}</div>
                      </td>
                      <td className="py-2.5 px-2">{a.method} ({toPersianDigits(a.usefulLifeYears)} سال)</td>
                      <td className="py-2.5 px-2 text-end bh-money sensitive-money">
                        {formatMoney(a.cost, currencyUnit)}
                      </td>
                      <td className="py-2.5 px-2 text-end bh-money sensitive-money">
                        {formatMoney(a.accumulatedDepreciation, currencyUnit)}
                      </td>
                      <td className="py-2.5 px-2 text-end font-bold bh-money sensitive-money">
                        {formatMoney(bv, currencyUnit)}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            retired
                              ? 'bg-light-error-container text-light-on-error-container'
                              : 'bg-success-container text-on-success-container'
                          }`}
                        >
                          {a.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-end">
                        <div className="inline-flex items-center gap-1">
                          {onEditAsset && permissions.canCreateVoucher && (
                            <button
                              type="button"
                              onClick={() => onEditAsset(a)}
                              className="px-2 py-1 rounded bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              ویرایش
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onPrintLabel(a)}
                            className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            برچسب اموال
                          </button>
                          {!retired && onOpenDispose && (
                            <button
                              type="button"
                              onClick={() => onOpenDispose(a, bv)}
                              className="px-2 py-1 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              فروش / اسقاط
                            </button>
                          )}
                          {onDeleteAsset && permissions.canDeleteRecords && !retired && a.accumulatedDepreciation === 0 && (
                            <button
                              type="button"
                              onClick={() => onDeleteAsset(a)}
                              className="px-2 py-1 rounded bg-rose-600/12 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              title="حذف دارایی بدون سابقه استهلاک"
                            >
                              حذف
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </article>
  );
};
