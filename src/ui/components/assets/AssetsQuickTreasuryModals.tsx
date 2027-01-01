import React from 'react';
import { AmountInput, handleFormEnterKeyDown, setSmartDefault } from '../UiPrimitives';
import { MobileBottomSheet, triggerHaptic } from '../MotionPrimitives';
import { formatMoney, getTodayShamsi, toPersianDigits } from '../../../core/domain/accountingData';
import { parseBankSmsText } from '../../../core/services/enterpriseEngines';
import { BankTransaction, CashAccountRecord, CurrencyUnit } from '../../../core/domain/types';
import { loadStoredCashAccounts } from '../HolooCorporatePanels';

interface AssetsQuickTreasuryModalsProps {
  currencyUnit: CurrencyUnit;
  smsOpen: boolean;
  setSmsOpen: (open: boolean) => void;
  smsInput: string;
  setSmsInput: (val: string) => void;
  onAddBankTx: (tx: BankTransaction) => void;
  transferOpen: boolean;
  setTransferOpen: (open: boolean) => void;
  txFrom: string;
  setTxFrom: (val: string) => void;
  txTo: string;
  setTxTo: (val: string) => void;
  txAmt: string;
  setTxAmt: (val: string) => void;
  txNote: string;
  setTxNote: (val: string) => void;
  onFundTransfer: (fromAcc: string, toAcc: string, amountIrr: number, note: string) => void;
  shiftOpen: boolean;
  setShiftOpen: (open: boolean) => void;
  shiftCountedCash: string;
  setShiftCountedCash: (val: string) => void;
  cashboxBookBalanceIrr?: number;
}

export const AssetsQuickTreasuryModals: React.FC<AssetsQuickTreasuryModalsProps> = ({
  currencyUnit,
  smsOpen,
  setSmsOpen,
  smsInput,
  setSmsInput,
  onAddBankTx,
  transferOpen,
  setTransferOpen,
  txFrom,
  setTxFrom,
  txTo,
  setTxTo,
  txAmt,
  setTxAmt,
  txNote,
  setTxNote,
  onFundTransfer,
  shiftOpen,
  setShiftOpen,
  shiftCountedCash,
  setShiftCountedCash,
  cashboxBookBalanceIrr = 22_500_000,
}) => {
  const [transferErr, setTransferErr] = React.useState('');
  const [cashAccounts, setCashAccounts] = React.useState<CashAccountRecord[]>(() => loadStoredCashAccounts());

  React.useEffect(() => {
    const syncAccounts = () => setCashAccounts(loadStoredCashAccounts());
    window.addEventListener('bh-cash-accounts-changed', syncAccounts);
    return () => window.removeEventListener('bh-cash-accounts-changed', syncAccounts);
  }, [transferOpen]);

  const activeAccountLabels = React.useMemo(() => {
    const labels = cashAccounts
      .filter((a) => a.active !== false)
      .map((a) => `${a.title} (${a.code})`);
    return Array.from(new Set(labels));
  }, [cashAccounts]);

  return (
  <>
    {/* Bank SMS Parser Modal */}
    <MobileBottomSheet
      open={smsOpen}
      onClose={() => setSmsOpen(false)}
      ariaLabel="تجزیه هوشمند پیامک بانکی"
      maxWidthClass="max-w-lg"
    >
      <div className="flex flex-col gap-3 text-[12px]">
        <h2 className="font-title text-[15px] font-bold">تجزیه هوشمند پیامک واریز و برداشت بانکی</h2>
        <textarea
          rows={3}
          value={smsInput}
          onChange={(e) => setSmsInput(e.target.value)}
          placeholder="متن پیامک بانکی را اینجا جای‌گذاری کنید..."
          className="w-full p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
        />
        {(() => {
          const parsed = parseBankSmsText(smsInput);
          return parsed ? (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
              <div className="font-bold">{parsed.kind} · {parsed.bankName} · مرجع {parsed.refCode}</div>
              <div className="text-[13px] font-bold sensitive-money">{formatMoney(parsed.amountIrr, currencyUnit)}</div>
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onAddBankTx({
                      id: `btx-${Date.now()}`,
                      date: parsed.date,
                      bankName: parsed.bankName,
                      description: `پیامک بانکی (${parsed.refCode}): ${parsed.description}`,
                      amount: parsed.amountIrr,
                      type: parsed.kind,
                      reconciled: false,
                    });
                    triggerHaptic('success');
                    setSmsOpen(false);
                  }}
                  className="min-h-[42px] px-4 py-1.5 rounded-xl bg-emerald-600 text-white font-semibold cursor-pointer"
                >
                  ثبت در گردش بانکی و صف تطبیق
                </button>
              </div>
            </div>
          ) : (
            <div className="text-rose-600">مبلغ معتبر در متن پیامک شناسایی نشد.</div>
          );
        })()}
      </div>
    </MobileBottomSheet>

    {/* Fund Transfer Modal */}
    <MobileBottomSheet
      open={transferOpen}
      onClose={() => {
        setTransferErr('');
        setTransferOpen(false);
      }}
      ariaLabel="انتقال وجه بین صندوق، بانک و تنخواه"
      maxWidthClass="max-w-md"
    >
      <form
        data-enter-nav="true"
        onKeyDown={(e) => handleFormEnterKeyDown(e)}
        onSubmit={(e) => {
          e.preventDefault();
          setTransferErr('');
          if (txFrom === txTo) {
            setTransferErr('حساب مبدا و حساب مقصد نمی‌توانند یکسان باشند.');
            return;
          }
          const amt = Math.round(Number(txAmt) || 0);
          if (!Number.isFinite(amt) || amt <= 0) {
            setTransferErr('مبلغ انتقال باید بزرگ‌تر از صفر باشد.');
            return;
          }
          setSmartDefault('cashbox', txFrom);
          onFundTransfer(txFrom, txTo, amt, txNote);
          triggerHaptic('success');
          setTransferErr('');
          setTransferOpen(false);
        }}
        className="flex flex-col gap-3 text-[12px]"
      >
        <h2 className="font-title text-[15px] font-bold">انتقال وجه بین صندوق، بانک و تنخواه</h2>
        {transferErr && (
          <div role="alert" className="p-2.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-[11.5px] font-semibold">
            {transferErr}
          </div>
        )}
        <select value={txFrom} onChange={(e) => { setTransferErr(''); setTxFrom(e.target.value); }} className="min-h-[42px] px-2.5 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
          {!activeAccountLabels.includes(txFrom) && txFrom && (
            <option value={txFrom}>از: {txFrom}</option>
          )}
          {activeAccountLabels.map((label) => (
            <option key={`from-${label}`} value={label}>از: {label}</option>
          ))}
        </select>
        <select value={txTo} onChange={(e) => { setTransferErr(''); setTxTo(e.target.value); }} className="min-h-[42px] px-2.5 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
          {!activeAccountLabels.includes(txTo) && txTo && (
            <option value={txTo}>به: {txTo}</option>
          )}
          {activeAccountLabels.map((label) => (
            <option key={`to-${label}`} value={label}>به: {label}</option>
          ))}
        </select>
        <AmountInput ariaLabel="مبلغ انتقال (ریال)" showWords value={txAmt} onValueChange={(v) => { setTransferErr(''); setTxAmt(v); }} className="min-h-[42px] px-2.5 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
        <input type="text" value={txNote} onChange={(e) => setTxNote(e.target.value)} placeholder="شرح انتقال" className="min-h-[42px] px-2.5 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={() => { setTransferErr(''); setTransferOpen(false); }} className="min-h-[42px] px-3.5 py-1.5 rounded-xl bg-light-surface-container cursor-pointer">انصراف</button>
          <button type="submit" className="min-h-[42px] px-4 py-1.5 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">ثبت سند انتقال</button>
        </div>
      </form>
    </MobileBottomSheet>

    {/* Cash Shift Close Modal */}
    <MobileBottomSheet
      open={shiftOpen}
      onClose={() => setShiftOpen(false)}
      ariaLabel="بستن شیفت صندوق"
      maxWidthClass="max-w-md"
    >
      <div className="flex flex-col gap-3 text-[12px]">
        <h2 className="font-title text-[15px] font-bold">بستن شیفت صندوق و تطبیق موجودی نقد (Z-Report)</h2>
        <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container space-y-1">
          <div className="flex justify-between">
            <span>موجودی دفتری صندوق (۱۰۱۰۱):</span>
            <strong className="bh-money sensitive-money">{formatMoney(cashboxBookBalanceIrr, currencyUnit)}</strong>
          </div>
          <div className="flex justify-between">
            <span>موجودی شمارش‌شده فیزیکی:</span>
            <strong className="bh-money sensitive-money">{formatMoney(Number(shiftCountedCash) || 0, currencyUnit)}</strong>
          </div>
          <div className="flex justify-between border-t border-light-outline-variant pt-1">
            <span>کسری / اضافی صندوق:</span>
            <strong className="bh-money sensitive-money">{formatMoney((Number(shiftCountedCash) || 0) - cashboxBookBalanceIrr, currencyUnit)}</strong>
          </div>
        </div>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">مبلغ شمارش‌شده نقد در دخل (ریال)</span>
          <AmountInput ariaLabel="مبلغ شمارش‌شده نقد در دخل" showWords value={shiftCountedCash} onValueChange={setShiftCountedCash} className="min-h-[42px] px-2.5 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
        </label>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={() => setShiftOpen(false)} className="min-h-[42px] px-3.5 py-1.5 rounded-xl bg-light-surface-container cursor-pointer">بستن</button>
          <button
            type="button"
            onClick={() => {
              onAddBankTx({
                id: `btx-shift-${Date.now()}`,
                date: getTodayShamsi(),
                bankName: 'صندوق مرکزی',
                description: `بستن شیفت صندوق (شمارش: ${toPersianDigits(Number(shiftCountedCash) || 0)})`,
                amount: Number(shiftCountedCash) || 0,
                type: 'واریز',
                reconciled: true,
              });
              triggerHaptic('success');
              setShiftOpen(false);
            }}
            className="min-h-[42px] px-4 py-1.5 rounded-xl bg-emerald-600 text-white font-semibold cursor-pointer"
          >
            ثبت نهایی و بستن شیفت
          </button>
        </div>
      </div>
    </MobileBottomSheet>
  </>
  );
};
