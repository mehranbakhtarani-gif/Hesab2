import React, { useEffect, useMemo, useState } from 'react';
import { buildFreshStoreOpeningData } from '../../core/domain/accountingCore';
import { formatMoney, toPersianDigits } from '../../core/domain/accountingData';
import type {
  CompanySettings,
  CurrencyUnit,
  FreshStoreSetupInput,
  InventoryItem,
  PartyRecord,
  WorkspaceMode,
} from '../../core/domain/types';
import { motion } from 'motion/react';
import { Icon } from './Icon';
import { AmountInput, BottomSheetGrabHandle, handleFormEnterKeyDown } from './UiPrimitives';
import { BH_SPRING, BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

interface FreshStoreWizardModalProps {
  open: boolean;
  workspaceMode?: WorkspaceMode;
  company: CompanySettings;
  currencyUnit: CurrencyUnit;
  inventory: InventoryItem[];
  parties: PartyRecord[];
  onClose: () => void;
  onApplyFreshStore: (input: FreshStoreSetupInput) => void;
  onActivateDemoMode?: () => void;
}

export const FreshStoreWizardModal: React.FC<FreshStoreWizardModalProps> = ({
  open,
  workspaceMode = 'demo',
  company,
  currencyUnit,
  inventory,
  parties,
  onClose,
  onApplyFreshStore,
  onActivateDemoMode,
}) => {
  const [companyName, setCompanyName] = useState(company.companyName);
  const [fiscalYear, setFiscalYear] = useState(company.fiscalYear);
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyUnit>(currencyUnit);
  const [cashOpeningStr, setCashOpeningStr] = useState('0');
  const [bankOpeningStr, setBankOpeningStr] = useState('0');
  const [posOpeningStr, setPosOpeningStr] = useState('0');
  const [keepInventory, setKeepInventory] = useState(false);
  const [keepParties, setKeepParties] = useState(false);
  const [confirmedClean, setConfirmedClean] = useState(false);
  const motionAllowed = useMotionAllowed();

  useEffect(() => {
    if (!open) return;
    setCompanyName(company.companyName);
    setFiscalYear(company.fiscalYear);
    setSelectedCurrency(currencyUnit);
    setCashOpeningStr('0');
    setBankOpeningStr('0');
    setPosOpeningStr('0');
    setKeepInventory(false);
    setKeepParties(false);
    setConfirmedClean(false);
  }, [open, company, currencyUnit]);

  const toIrr = (rawStr: string) => {
    const val = Math.max(0, Math.round(Number(rawStr) || 0));
    return selectedCurrency === 'IRT' ? val * 10 : val;
  };

  const setupDraft: FreshStoreSetupInput = useMemo(
    () => ({
      companyName: companyName.trim() || company.companyName,
      fiscalYear: fiscalYear.trim() || company.fiscalYear,
      currencyUnit: selectedCurrency,
      cashOpeningIrr: toIrr(cashOpeningStr),
      bankOpeningIrr: toIrr(bankOpeningStr),
      posOpeningIrr: toIrr(posOpeningStr),
      keepInventory,
      keepParties,
    }),
    [
      companyName,
      company.companyName,
      fiscalYear,
      company.fiscalYear,
      selectedCurrency,
      cashOpeningStr,
      bankOpeningStr,
      posOpeningStr,
      keepInventory,
      keepParties,
    ]
  );

  const preview = useMemo(
    () =>
      buildFreshStoreOpeningData({
        setup: setupDraft,
        existingInventory: inventory,
        existingParties: parties,
      }),
    [setupDraft, inventory, parties]
  );

  if (!open) return null;

  const isMandatory = workspaceMode === 'uninitialized';
  const unitLabel = selectedCurrency === 'IRT' ? 'تومان' : 'ریال';

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!confirmedClean) return;
    onApplyFreshStore(setupDraft);
    onClose();
  };

  return (
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[95] flex items-end md:items-center justify-center md:p-4 bg-slate-950/65 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="ویزارد شروع تمیز دفتر واقعی"
      onClick={isMandatory ? undefined : onClose}
    >
      <motion.form
        initial={motionAllowed ? { opacity: 0, y: 24, scale: 0.97 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 18, scale: 0.97 } : undefined}
        transition={BH_SPRING_SOFT}
        data-enter-nav="true"
        onKeyDown={(e) => handleFormEnterKeyDown(e)}
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 sm:p-5 pb-[calc(1.1rem+env(safe-area-inset-bottom,0px))] max-h-[92dvh] overflow-y-auto flex flex-col gap-3.5 text-[12px]"
      >
        <BottomSheetGrabHandle />

        <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
          <div>
            <h2 className="font-title text-[15.5px] font-bold flex items-center gap-1.5 text-light-on-surface dark:text-dark-on-surface">
              <Icon name="storefront" className="w-[18px] h-[18px] text-emerald-600 dark:text-emerald-400" />
              <span>
                {isMandatory
                  ? 'انتخاب نحوه شروع دفتر حسابداری (دفتر واقعی یا آزمایشی)'
                  : 'شروع تمیز دفتر واقعی (پاک‌سازی داده‌های نمونه)'}
              </span>
            </h2>
            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              {isMandatory
                ? 'برای جلوگیری از ترکیب داده‌های آزمایشی با حساب‌های واقعی، سیستم با فهرست خالی باز شده است. پیش از ثبت اولین سند یا فاکتور، دفتر واقعی را راه‌اندازی کنید یا وارد حالت آزمایشی شوید.'
                : 'ساختار کدینگ استاندارد حساب‌ها حفظ می‌شود و اسناد آزمایشی حذف می‌گردند تا حسابداری واقعی شرکت با موجودی اول دوره شما آغاز شود.'}
            </p>
          </div>
          {!isMandatory && (
            <motion.button
              type="button"
              whileTap={motionAllowed ? { scale: 0.9 } : undefined}
              onClick={onClose}
              aria-label="بستن ویزارد شروع مغازه"
              className="min-h-[40px] min-w-[40px] md:min-h-[32px] md:min-w-[32px] flex items-center justify-center rounded-lg hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
            >
              <Icon name="close" className="w-[18px] h-[18px]" />
            </motion.button>
          )}
        </div>

        {/* Store Identity & Currency */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="sm:col-span-2 flex flex-col gap-1">
            <span className="font-semibold text-[11.5px]">نام فروشگاه / مجموعه</span>
            <input
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="min-h-[42px] md:min-h-[36px] px-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12.5px]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[11.5px]">سال مالی</span>
            <input
              type="text"
              dir="ltr"
              inputMode="numeric"
              value={fiscalYear}
              onChange={(e) => setFiscalYear(e.target.value)}
              className="min-h-[42px] md:min-h-[36px] px-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant tabular-nums text-[12.5px] text-center"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[11.5px]">واحد نمایش مبالغ در مغازه:</span>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60">
            {(
              [
                { id: 'IRT', label: 'تومان (پیشنهادی مغازه)' },
                { id: 'IRR', label: 'ریال رسمی' },
              ] as { id: CurrencyUnit; label: string }[]
            ).map((opt) => {
              const active = selectedCurrency === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedCurrency(opt.id)}
                  className={`relative min-h-[36px] md:min-h-[30px] px-3 rounded-lg text-[11.5px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                    active ? 'text-light-primary dark:text-dark-primary' : 'text-light-on-surface-variant'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={motionAllowed ? 'fresh-store-currency-pill' : undefined}
                      transition={BH_SPRING}
                      className="absolute inset-0 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Opening Balances */}
        <div className="p-3.5 rounded-xl bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border border-light-outline-variant flex flex-col gap-2.5">
          <div className="space-y-0.5">
            <div className="font-bold text-[12px]">
              موجودی اول دوره صندوق، بانک و کارتخوان ({unitLabel})
            </div>
            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              اگر فعلاً آماده نیستید می‌توانید صفر بگذارید و بعداً از بخش اسناد حسابداری تکمیل کنید.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold">نقد داخل صندوق</span>
              <AmountInput
                ariaLabel="موجودی اول دوره صندوق"
                value={cashOpeningStr}
                onValueChange={setCashOpeningStr}
                showWords
                wordsUnit={unitLabel}
                className="min-h-[40px] md:min-h-[34px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant tabular-nums text-[12.5px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold">موجودی حساب بانکی</span>
              <AmountInput
                ariaLabel="موجودی اول دوره بانک"
                value={bankOpeningStr}
                onValueChange={setBankOpeningStr}
                showWords
                wordsUnit={unitLabel}
                className="min-h-[40px] md:min-h-[34px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant tabular-nums text-[12.5px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold">مانده تسویه‌نشده POS</span>
              <AmountInput
                ariaLabel="مانده اول دوره کارتخوان"
                value={posOpeningStr}
                onValueChange={setPosOpeningStr}
                showWords
                wordsUnit={unitLabel}
                className="min-h-[40px] md:min-h-[34px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant tabular-nums text-[12.5px]"
              />
            </label>
          </div>
        </div>

        {/* Preserve Imported Catalog / Parties Options */}
        <div className="flex flex-col gap-2 p-3 rounded-xl border border-light-outline-variant/80">
          <div className="font-bold text-[11.5px]">تعیین تکلیف کالاها و طرف‌حساب‌های فعلی</div>
          <label className="inline-flex items-center gap-2 text-[11.5px] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={keepInventory}
              onChange={(e) => setKeepInventory(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
            <span>
              حفظ فهرست کالاهای فعلی ({toPersianDigits(inventory.length)} قلم — مثلاً اگر از اکسل یا هلو وارد کرده‌اید)
            </span>
          </label>
          <label className="inline-flex items-center gap-2 text-[11.5px] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={keepParties}
              onChange={(e) => setKeepParties(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
            <span>
              حفظ طرف‌حساب‌های فعلی ({toPersianDigits(parties.length)} شخص)
            </span>
          </label>
        </div>

        {/* Summary Preview */}
        <div className="p-3 rounded-xl bg-emerald-500/8 border border-emerald-500/25 text-[11.5px] space-y-1">
          <div className="font-bold text-emerald-800 dark:text-emerald-200">
            خلاصه وضعیت پس از اجرا:
          </div>
          <div className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
            فاکتورها، اسناد، چک‌ها و تراکنش‌های نمونه پاک می‌شوند · کدینگ حساب‌ها حفظ می‌شود ·{' '}
            {preview.openingJournal ? (
              <>
                سند افتتاحیه تراز به مبلغ{' '}
                <strong className="bh-money text-light-on-surface dark:text-dark-on-surface">
                  {formatMoney(preview.openingJournal.debit, selectedCurrency)}
                </strong>{' '}
                در حساب سرمایه اول دوره (۵۰۱۰۱) صادر می‌شود.
              </>
            ) : (
              'دفتر با مانده صفر آماده ورود اولین فاکتور یا فایل اکسل شما خواهد بود.'
            )}
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-[11.5px] font-semibold text-rose-700 dark:text-rose-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={confirmedClean}
            onChange={(e) => setConfirmedClean(e.target.checked)}
            className="w-4 h-4 accent-rose-600"
          />
          <span>
            {isMandatory
              ? 'تایید می‌کنم دفتر واقعی و خالی با کدینگ استاندارد حساب‌ها برای این شرکت ایجاد شود.'
              : 'تایید می‌کنم اسناد و فاکتورهای آزمایشی حذف و دفتر واقعی مغازه شروع شود.'}
          </span>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          {isMandatory && onActivateDemoMode ? (
            <motion.button
              type="button"
              whileTap={motionAllowed ? { scale: 0.97 } : undefined}
              transition={BH_TRANSITION_FAST}
              onClick={onActivateDemoMode}
              className="min-h-[44px] md:min-h-[36px] px-4 rounded-xl border border-amber-500/40 bg-amber-500/12 text-amber-900 dark:text-amber-200 font-bold cursor-pointer whitespace-nowrap hover:bg-amber-500/20"
            >
              ورود به حالت آزمایشی (داده‌های نمونه)
            </motion.button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2 ms-auto">
            {!isMandatory && (
              <motion.button
                type="button"
                whileTap={motionAllowed ? { scale: 0.97 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={onClose}
                className="min-h-[44px] md:min-h-[36px] px-4 rounded-xl border border-light-outline-variant font-semibold cursor-pointer whitespace-nowrap"
              >
                انصراف
              </motion.button>
            )}
            <motion.button
              type="submit"
              disabled={!confirmedClean}
              whileHover={motionAllowed && confirmedClean ? { scale: 1.015 } : undefined}
              whileTap={motionAllowed && confirmedClean ? { scale: 0.97 } : undefined}
              transition={BH_TRANSITION_FAST}
              className="min-h-[44px] md:min-h-[36px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              {isMandatory ? 'شروع دفتر واقعی (تمیز و خالی)' : 'شروع دفتر واقعی مغازه'}
            </motion.button>
          </div>
        </div>
      </motion.form>
    </motion.div>
  );
};
