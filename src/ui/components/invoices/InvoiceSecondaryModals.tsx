import React from 'react';
import { motion } from 'motion/react';
import { formatMoney, toPersianDigits } from '../../../core/domain/accountingData';
import { computeRealizedFxOnSettlement } from '../../../core/services/fxRevaluationEngine';
import type { CurrencyUnit, InvoiceRecord, PartyRecord } from '../../../core/domain/types';
import { Icon } from '../Icon';
import { BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from '../MotionPrimitives';
import { ModalPortal } from '../ModalPortal';
import { AmountInput, BottomSheetGrabHandle } from '../UiPrimitives';

interface MixedSettleModalProps {
  target: InvoiceRecord;
  currencyUnit: CurrencyUnit;
  mixCash: string;
  mixBank: string;
  mixCheque: string;
  mixFxRate?: string;
  setMixCash: (v: string) => void;
  setMixBank: (v: string) => void;
  setMixCheque: (v: string) => void;
  setMixFxRate?: (v: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

export const InvoiceMixedSettleModal: React.FC<MixedSettleModalProps> = ({
  target,
  currencyUnit,
  mixCash,
  mixBank,
  mixCheque,
  mixFxRate,
  setMixCash,
  setMixBank,
  setMixCheque,
  setMixFxRate,
  onClose,
  onSubmit,
}) => {
  const motionAllowed = useMotionAllowed();
  const isForeign = target.currencyCode && target.currencyCode !== 'IRR';
  const totalPayIrr =
    Math.max(0, Number(mixCash) || 0) +
    Math.max(0, Number(mixBank) || 0) +
    Math.max(0, Number(mixCheque) || 0);
  const parsedRate = Math.max(1, Number(mixFxRate) || target.exchangeRate || 1);
  const fxPreview =
    isForeign && totalPayIrr > 0
      ? computeRealizedFxOnSettlement({
          invoiceType: target.invoiceType,
          settlementIrr: totalPayIrr,
          historicalRateToIrr: target.exchangeRate || 1,
          settlementRateToIrr: parsedRate,
        })
      : null;

  return (
    <ModalPortal>
      <motion.div
        className="fixed inset-0 z-[90] flex items-end md:items-center justify-center md:p-4 bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="تسویه ترکیبی فاکتور"
      onClick={onClose}
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
    >
      <motion.form
        data-enter-nav
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        onClick={(e) => e.stopPropagation()}
        initial={motionAllowed ? { opacity: 0, scale: 0.96, y: 18 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={motionAllowed ? { opacity: 0, scale: 0.97, y: 12 } : undefined}
        transition={BH_SPRING_SOFT}
        className="w-full max-w-md rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] md:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
      >
        <BottomSheetGrabHandle />
        <h2 className="font-title text-[15px] font-bold">
          تسویه ترکیبی (F9) — {target.invoiceNumber}
        </h2>
        <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container flex justify-between">
          <span>مانده قابل تسویه:</span>
          <strong className="bh-money sensitive-money">
            {formatMoney(target.creditAmount, currencyUnit)}
          </strong>
        </div>
        {isForeign && (
          <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/25 flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px]">
              <span>ارز فاکتور: <strong className="font-mono">{target.currencyCode}</strong></span>
              <span>نرخ تاریخی: <strong className="font-mono">{toPersianDigits(target.exchangeRate.toLocaleString('en-US'))}</strong> ریال</span>
            </div>
            {typeof target.foreignAmount === 'number' && (
              <div className="text-[11px] text-light-on-surface-variant">
                تسویه‌شده ارزی تاکنون: <strong className="font-mono">{target.settledForeignAmount ?? 0}</strong> از <strong className="font-mono">{target.foreignAmount}</strong> {target.currencyCode}
              </div>
            )}
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[11px]">نرخ ارز در لحظه تسویه (ریال)</span>
              <AmountInput
                value={mixFxRate ?? String(target.exchangeRate || 1)}
                onValueChange={(v) => setMixFxRate?.(v)}
                ariaLabel="نرخ ارز در لحظه تسویه به ریال"
                className="w-full px-2.5 py-2 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono"
              />
            </label>
            {fxPreview && (
              <div className="text-[11px] flex flex-wrap items-center justify-between gap-1 pt-1 border-t border-sky-500/20">
                <span>معادل ارزی تسویه: <strong className="font-mono">{fxPreview.settledForeignAmount} {target.currencyCode}</strong></span>
                <span className={fxPreview.realizedDiffIrr > 0 ? 'text-emerald-700 dark:text-emerald-300 font-bold' : fxPreview.realizedDiffIrr < 0 ? 'text-rose-700 dark:text-rose-300 font-bold' : 'text-light-on-surface-variant'}>
                  {fxPreview.realizedDiffIrr > 0
                    ? `سود تسعیر: ${formatMoney(fxPreview.fxGainIrr, currencyUnit)}`
                    : fxPreview.realizedDiffIrr < 0
                      ? `زیان تسعیر: ${formatMoney(fxPreview.fxLossIrr, currencyUnit)}`
                      : 'بدون اختلاف تسعیر'}
                </span>
              </div>
            )}
          </div>
        )}
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">دریافت نقدی صندوق (ریال)</span>
            {currencyUnit === 'IRT' && (Number(mixCash) || 0) > 0 && (
              <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                معادل {formatMoney(Number(mixCash) || 0, 'IRT')}
              </span>
            )}
          </div>
          <AmountInput
            value={mixCash}
            onValueChange={setMixCash}
            showWords
            wordsUnit="ریال"
            ariaLabel="دریافت نقدی صندوق به ریال"
            className="w-full px-2.5 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
          />
        </label>
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">کارتخوان POS / حواله پایا بانکی (ریال)</span>
            {currencyUnit === 'IRT' && (Number(mixBank) || 0) > 0 && (
              <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                معادل {formatMoney(Number(mixBank) || 0, 'IRT')}
              </span>
            )}
          </div>
          <AmountInput
            value={mixBank}
            onValueChange={setMixBank}
            showWords
            wordsUnit="ریال"
            ariaLabel="کارتخوان یا حواله بانکی به ریال"
            className="w-full px-2.5 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
          />
        </label>
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">چک صیادی دریافتی (ریال)</span>
            {currencyUnit === 'IRT' && (Number(mixCheque) || 0) > 0 && (
              <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                معادل {formatMoney(Number(mixCheque) || 0, 'IRT')}
              </span>
            )}
          </div>
          <AmountInput
            value={mixCheque}
            onValueChange={setMixCheque}
            showWords
            wordsUnit="ریال"
            ariaLabel="چک صیادی دریافتی به ریال"
            className="w-full px-2.5 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
          />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <motion.button
            type="button"
            onClick={onClose}
            whileTap={motionAllowed ? { scale: 0.97 } : undefined}
            className="min-h-[44px] md:min-h-[36px] px-4 rounded-xl bg-light-surface-container cursor-pointer font-semibold"
          >
            انصراف
          </motion.button>
          <motion.button
            type="submit"
            whileHover={motionAllowed ? { y: -1 } : undefined}
            whileTap={motionAllowed ? { scale: 0.97 } : undefined}
            className="min-h-[44px] md:min-h-[36px] px-5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer"
          >
            ثبت تسویه ترکیبی
          </motion.button>
        </div>
      </motion.form>
      </motion.div>
    </ModalPortal>
  );
};

interface ConsolidatedStatementModalProps {
  parties: PartyRecord[];
  invoices: InvoiceRecord[];
  selectedParty: string;
  onChangeParty: (name: string) => void;
  currencyUnit: CurrencyUnit;
  onClose: () => void;
}

export const InvoiceConsolidatedStatementModal: React.FC<ConsolidatedStatementModalProps> = ({
  parties,
  invoices,
  selectedParty,
  onChangeParty,
  currencyUnit,
  onClose,
}) => {
  const motionAllowed = useMotionAllowed();
  const rows = invoices.filter(
    (i) => i.partyName === selectedParty && i.status !== 'ابطال‌شده'
  );
  const sumAmount = rows.reduce((s, r) => s + r.amount, 0);
  const sumOpen = rows.reduce((s, r) => s + r.creditAmount, 0);

  return (
    <ModalPortal>
      <motion.div
        className="fixed inset-0 z-[90] flex items-end md:items-center justify-center p-0 md:p-4 bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="صورتحساب تجمیعی طرف‌حساب"
      onClick={onClose}
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        initial={motionAllowed ? { opacity: 0, scale: 0.96, y: 12 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={motionAllowed ? { opacity: 0, scale: 0.97, y: 8 } : undefined}
        transition={BH_SPRING_SOFT}
        className="w-full max-w-2xl rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] flex flex-col gap-3 max-h-[92dvh] overflow-y-auto text-[12px]"
      >
        <BottomSheetGrabHandle />
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
          <h2 className="font-title text-[15px] font-bold">
            صورتحساب تجمیعی مشتری / تامین‌کننده
          </h2>
          <motion.button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            whileTap={motionAllowed ? { scale: 0.9 } : undefined}
            className="w-9 h-9 md:w-8 md:h-8 flex items-center justify-center rounded-lg hover:bg-light-surface-container cursor-pointer shrink-0"
          >
            <Icon name="close" className="w-[18px] h-[18px]" />
          </motion.button>
        </div>
        <select
          value={selectedParty}
          onChange={(e) => onChangeParty(e.target.value)}
          className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
        >
          {parties.map((p) => (
            <option key={p.id} value={p.name}>
              {p.name} ({p.code})
            </option>
          ))}
        </select>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
            <div className="text-[11px] text-light-on-surface-variant">تعداد فاکتورها</div>
            <div className="font-bold text-[14px]">{toPersianDigits(rows.length)} فقره</div>
          </div>
          <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
            <div className="text-[11px] text-light-on-surface-variant">جمع کل گردش</div>
            <div className="font-bold text-[14px] sensitive-money">
              {formatMoney(sumAmount, currencyUnit)}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25">
            <div className="text-[11px] text-light-on-surface-variant">مانده بدهی باز</div>
            <div className="font-bold text-[14px] sensitive-money">
              {formatMoney(sumOpen, currencyUnit)}
            </div>
          </div>
        </div>
        <div className="divide-y divide-light-outline-variant">
          {rows.map((r) => (
            <div key={r.id} className="py-2 flex flex-wrap items-center justify-between gap-1">
              <div>
                <span className="font-mono font-bold me-2">{r.invoiceNumber}</span>
                <span className="text-[11px] text-light-on-surface-variant">{r.date}</span>
              </div>
              <div className="font-bold tabular-nums sensitive-money">
                {formatMoney(r.amount, currencyUnit)}
              </div>
            </div>
          ))}
        </div>
      </motion.div>
      </motion.div>
    </ModalPortal>
  );
};

interface CompareInvoicesModalProps {
  invoices: InvoiceRecord[];
  leftId: string;
  rightId: string;
  setLeftId: (id: string) => void;
  setRightId: (id: string) => void;
  currencyUnit: CurrencyUnit;
  onClose: () => void;
}

export const InvoiceCompareModal: React.FC<CompareInvoicesModalProps> = ({
  invoices,
  leftId,
  rightId,
  setLeftId,
  setRightId,
  currencyUnit,
  onClose,
}) => {
  const motionAllowed = useMotionAllowed();
  return (
    <ModalPortal>
      <motion.div
        className="fixed inset-0 z-[90] flex items-end md:items-center justify-center p-0 md:p-4 bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="مقایسه دو فاکتور کنار هم"
      onClick={onClose}
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        initial={motionAllowed ? { opacity: 0, scale: 0.96, y: 12 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={motionAllowed ? { opacity: 0, scale: 0.97, y: 8 } : undefined}
        transition={BH_SPRING_SOFT}
        className="w-full max-w-3xl rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
      >
        <BottomSheetGrabHandle />
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
          <h2 className="font-title text-[15px] font-bold">
            مقایسه تطبیقی ۲ فاکتور در نمای Split
          </h2>
          <motion.button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            whileTap={motionAllowed ? { scale: 0.9 } : undefined}
            className="w-9 h-9 md:w-8 md:h-8 flex items-center justify-center rounded-lg hover:bg-light-surface-container cursor-pointer shrink-0"
          >
            <Icon name="close" className="w-[18px] h-[18px]" />
          </motion.button>
        </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {[
          { id: leftId, setId: setLeftId },
          { id: rightId, setId: setRightId },
        ].map((col, idx) => {
          const inv = invoices.find((i) => i.id === col.id) ?? invoices[0];
          return (
            <div
              key={idx}
              className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-2"
            >
              <select
                value={col.id}
                onChange={(e) => col.setId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-bold"
              >
                {invoices.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.invoiceNumber} — {i.partyName}
                  </option>
                ))}
              </select>
              {inv && (
                <div className="space-y-1 text-[11.5px]">
                  <div>
                    طرف‌حساب: <strong>{inv.partyName}</strong>
                  </div>
                  <div className="tabular-nums">
                    تاریخ: {toPersianDigits(inv.date)} · سررسید: {toPersianDigits(inv.dueDate)}
                  </div>
                  <div>
                    مبلغ کل:{' '}
                    <strong className="sensitive-money">
                      {formatMoney(inv.amount, currencyUnit)}
                    </strong>
                  </div>
                  <div>
                    مانده باز:{' '}
                    <strong className="sensitive-money">
                      {formatMoney(inv.creditAmount, currencyUnit)}
                    </strong>
                  </div>
                  <div>
                    وضعیت: <span className="font-bold">{inv.status}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      </motion.div>
      </motion.div>
    </ModalPortal>
  );
};
