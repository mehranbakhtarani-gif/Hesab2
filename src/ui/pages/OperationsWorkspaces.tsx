import { Icon } from '../components/Icon';
import React, { useEffect, useState } from 'react';
import {
  computeFiscalYearClosing,
  getNextFiscalYearCode,
  normalizeFiscalYearCode,
} from '../../core/domain/accountingCore';
import {
  formatMoney,
  getTodayShamsi,
  numberToPersianWords,
  toPersianDigits,
} from '../../core/domain/accountingData';
import {
  BankLoanRecord,
  BomFormulaRecord,
  CompanySettings,
  CurrencyUnit,
  DyeLotRecord,
  InstallmentPlanRecord,
  InventoryItem,
  InvoiceAccentColor,
  InvoiceFontFamily,
  InvoicePaperSize,
  InvoicePrintSettings,
  JournalEntry,
  PettyCashFund,
  RecurringVoucherRule,
  WarehouseSlipRecord,
} from '../../core/domain/types';
import { AmountInput, handleFormEnterKeyDown, KbdHint } from '../components/UiPrimitives';
import { HoldToConfirmButton } from '../components/MotionPrimitives';
import { ModalPortal } from '../components/ModalPortal';

interface OperationsWorkspacesProps {
  mode: 'finance-ops' | 'warehouse-crm' | 'studio';
  currencyUnit: CurrencyUnit;
  company: CompanySettings;
  journals?: JournalEntry[];
  invoiceSettings: InvoicePrintSettings;
  onUpdateInvoiceSettings: (next: InvoicePrintSettings) => void;
  pettyCash: PettyCashFund[];
  onAddPettyCash: (fund: PettyCashFund) => void;
  onUpdatePettyCash?: (fund: PettyCashFund) => void;
  onDeletePettyCash?: (id: string) => void;
  onReplenishOrSpendPettyCash: (id: string, deltaIrr: number, reason: string) => void;
  recurringVouchers: RecurringVoucherRule[];
  onAddRecurringVoucher: (rule: RecurringVoucherRule) => void;
  onUpdateRecurringVoucher?: (rule: RecurringVoucherRule) => void;
  onDeleteRecurringVoucher?: (id: string) => void;
  onToggleRecurringActive: (id: string) => void;
  onExecuteRecurringVoucher: (rule: RecurringVoucherRule) => void;
  bankLoans: BankLoanRecord[];
  onAddBankLoan: (loan: BankLoanRecord) => void;
  onUpdateBankLoan?: (loan: BankLoanRecord) => void;
  onDeleteBankLoan?: (id: string) => void;
  onPayLoanInstallment: (id: string) => void;
  onCloseFiscalYear: (nextFiscalYear: string) => void;
  dyeLots: DyeLotRecord[];
  onAddDyeLot: (lot: DyeLotRecord) => void;
  onUpdateDyeLot?: (lot: DyeLotRecord) => void;
  onDeleteDyeLot?: (id: string) => void;
  onCycleDyeLotStatus: (id: string, status: DyeLotRecord['qualityStatus']) => void;
  onPostDyeLotRework?: (id: string, reworkCostIrr: number) => void;
  warehouseSlips: WarehouseSlipRecord[];
  onAddWarehouseSlip: (slip: WarehouseSlipRecord) => void;
  onUpdateWarehouseSlip?: (slip: WarehouseSlipRecord) => void;
  onDeleteWarehouseSlip?: (id: string) => void;
  onToggleSlipStatus: (id: string) => void;
  bomFormulas: BomFormulaRecord[];
  onAddBomFormula: (bom: BomFormulaRecord) => void;
  onUpdateBomFormula?: (bom: BomFormulaRecord) => void;
  onDeleteBomFormula?: (id: string) => void;
  inventory?: InventoryItem[];
  onExecuteBomProduction?: (payload: {
    formula: BomFormulaRecord;
    batches: number;
    targetWarehouse: string;
  }) => void;
  installments: InstallmentPlanRecord[];
  onAddInstallmentPlan: (plan: InstallmentPlanRecord) => void;
  onUpdateInstallmentPlan?: (plan: InstallmentPlanRecord) => void;
  onDeleteInstallmentPlan?: (id: string) => void;
  onCollectInstallment: (id: string) => void;
  onPrintSampleInvoice: () => void;
  onNotify: (msg: string) => void;
}

const ACCENT_HEX_MAP: Record<InvoiceAccentColor, string> = {
  rose: '#B50C08',
  teal: '#0F766E',
  navy: '#1E3A8A',
  emerald: '#047857',
  slate: '#334155',
};

export const OperationsWorkspaces: React.FC<OperationsWorkspacesProps> = ({
  mode,
  currencyUnit,
  company,
  journals = [],
  invoiceSettings,
  onUpdateInvoiceSettings,
  pettyCash,
  onAddPettyCash,
  onUpdatePettyCash,
  onDeletePettyCash,
  onReplenishOrSpendPettyCash,
  recurringVouchers,
  onAddRecurringVoucher,
  onUpdateRecurringVoucher,
  onDeleteRecurringVoucher,
  onToggleRecurringActive,
  onExecuteRecurringVoucher,
  bankLoans,
  onAddBankLoan,
  onUpdateBankLoan,
  onDeleteBankLoan,
  onPayLoanInstallment,
  onCloseFiscalYear,
  dyeLots,
  onAddDyeLot,
  onUpdateDyeLot,
  onDeleteDyeLot,
  onCycleDyeLotStatus,
  onPostDyeLotRework,
  warehouseSlips,
  onAddWarehouseSlip,
  onUpdateWarehouseSlip,
  onDeleteWarehouseSlip,
  onToggleSlipStatus,
  bomFormulas,
  onAddBomFormula,
  onUpdateBomFormula,
  onDeleteBomFormula,
  inventory = [],
  onExecuteBomProduction,
  installments,
  onAddInstallmentPlan,
  onUpdateInstallmentPlan,
  onDeleteInstallmentPlan,
  onCollectInstallment,
  onPrintSampleInvoice,
  onNotify,
}) => {
  // Finance-Ops states
  const [finTab, setFinTab] = useState<'petty' | 'recurring' | 'loans' | 'fiscal'>('petty');
  const [newPcTitle, setNewPcTitle] = useState('');
  const [newPcCustodian, setNewPcCustodian] = useState('');
  const [newPcCeiling, setNewPcCeiling] = useState('50000000');
  const [editingPcId, setEditingPcId] = useState<string | null>(null);
  const [pcActionId, setPcActionId] = useState(pettyCash[0]?.id ?? '');
  const [pcActionAmt, setPcActionAmt] = useState('5000000');
  const [pcActionNote, setPcActionNote] = useState('هزینه پیک و ایاب‌وذهاب');

  const [recTitle, setRecTitle] = useState('');
  const [recDay, setRecDay] = useState('1');
  const [recAmt, setRecAmt] = useState('25000000');
  const [editingRecId, setEditingRecId] = useState<string | null>(null);

  const [loanBank, setLoanBank] = useState('');
  const [loanContract, setLoanContract] = useState('');
  const [loanPrincipal, setLoanPrincipal] = useState('500000000');
  const [loanRate, setLoanRate] = useState('21');
  const [loanCount, setLoanCount] = useState('24');
  const [editingLoanId, setEditingLoanId] = useState<string | null>(null);
  const activeFiscalYearCode = normalizeFiscalYearCode(company.fiscalYear);
  const [nextFiscalYear, setNextFiscalYear] = useState(() => getNextFiscalYearCode(company.fiscalYear));
  useEffect(() => {
    setNextFiscalYear(getNextFiscalYearCode(company.fiscalYear));
  }, [company.fiscalYear]);

  // Warehouse-CRM states
  const [whTab, setWhTab] = useState<'lots' | 'slips' | 'bom' | 'installments'>('lots');
  const [bomRunBatches, setBomRunBatches] = useState<Record<string, string>>({});
  const [bomRunWarehouse, setBomRunWarehouse] = useState('انبار مرکزی تهران');
  const [lotCode, setLotCode] = useState('');
  const [lotShade, setLotShade] = useState('');
  const [lotHex, setLotHex] = useState('#0F766E');
  const [lotProduct, setLotProduct] = useState('نخ پلی‌استر DTY 150/48');
  const [lotWeight, setLotWeight] = useState('450');
  const [editingLotId, setEditingLotId] = useState<string | null>(null);
  const [dyeReworkCostMap, setDyeReworkCostMap] = useState<Record<string, string>>({});

  const [slipParty, setSlipParty] = useState('');
  const [slipType, setSlipType] = useState<WarehouseSlipRecord['slipType']>('حواله خروج');
  const [slipWeight, setSlipWeight] = useState('250');
  const [slipDriver, setSlipDriver] = useState('');
  const [slipSku, setSlipSku] = useState('');
  const [editingSlipId, setEditingSlipId] = useState<string | null>(null);

  const [bomName, setBomName] = useState('');
  const [bomOutSku, setBomOutSku] = useState('');
  const [bomBatchKg, setBomBatchKg] = useState('100');
  const [bomWastePct, setBomWastePct] = useState('3');
  const [bomComponents, setBomComponents] = useState<
    Array<{ sku: string; name: string; qtyPerBatch: string }>
  >([{ sku: 'RAW-01', name: 'نخ خام پلی‌استر', qtyPerBatch: '97' }]);
  const [editingBomId, setEditingBomId] = useState<string | null>(null);

  const [instCustomer, setInstCustomer] = useState('');
  const [instTotal, setInstTotal] = useState('360000000');
  const [instDown, setInstDown] = useState('120000000');
  const [instMonths, setInstMonths] = useState('6');
  const [editingInstId, setEditingInstId] = useState<string | null>(null);
  const [printSlip, setPrintSlip] = useState<WarehouseSlipRecord | null>(null);
  const [printInstallment, setPrintInstallment] = useState<InstallmentPlanRecord | null>(null);

  if (mode === 'finance-ops') {
    return (
      <section className="flex flex-col gap-3" aria-label="عملیات مالی پیشرفته و خزانه">
        <div className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold">
              عملیات مالی، تنخواه‌گردان، اسناد تکرارشونده و تسهیلات
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              مدیریت متمرکز تنخواه، زمان‌بندی اسناد ماهانه، اقساط وام‌های بانکی و عملیات پایان سال مالی
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11.5px]">
            {[
              { id: 'petty' as const, label: 'تنخواه‌گردان', icon: 'payments' },
              { id: 'recurring' as const, label: 'اسناد تکرارشونده', icon: 'autorenew' },
              { id: 'loans' as const, label: 'وام‌ها و تسهیلات', icon: 'account_balance' },
              { id: 'fiscal' as const, label: 'بستن سال مالی', icon: 'event_repeat' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFinTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-semibold cursor-pointer ${
                  finTab === t.id
                    ? 'bg-light-primary text-white'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant'
                }`}
              >
                <Icon name={t.icon} className="w-[15px] h-[15px]" />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {finTab === 'petty' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-3">
              <div className="font-title text-[14px] font-bold">صندوق‌های تنخواه‌گردان فعال</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pettyCash.map((pc) => {
                  const pct = pc.ceilingIrr > 0 ? Math.min(100, Math.round((pc.balanceIrr / pc.ceilingIrr) * 100)) : 0;
                  return (
                    <div
                      key={pc.id}
                      className="p-3.5 rounded-xl bg-light-surface-container-low/36 dark:bg-dark-surface-container/36 border border-light-outline-variant space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-[13px]">{pc.title}</div>
                          <div className="text-[11px] text-light-on-surface-variant">
                            مسئول: {pc.custodianName} · معین {pc.accountCode}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-light-primary/10 text-light-primary font-bold text-[11px]">
                          {toPersianDigits(pct)}٪ مانده
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container-low overflow-hidden">
                        <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] tabular-nums sensitive-money">
                        <span>مانده: <strong>{formatMoney(pc.balanceIrr, currencyUnit)}</strong></span>
                        <span>سقف: {formatMoney(pc.ceilingIrr, currencyUnit)}</span>
                        <div className="inline-flex items-center gap-1">
                          {onUpdatePettyCash && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPcId(pc.id);
                                setNewPcTitle(pc.title);
                                setNewPcCustodian(pc.custodianName);
                                setNewPcCeiling(String(pc.ceilingIrr));
                              }}
                              className="px-2 py-0.5 rounded bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[10.5px] font-semibold cursor-pointer"
                            >
                              ویرایش
                            </button>
                          )}
                          {onDeletePettyCash && (
                            <HoldToConfirmButton
                              label="حذف"
                              holdLabel="حذف..."
                              onConfirm={() => onDeletePettyCash(pc.id)}
                              className="px-2 py-0.5 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-3 rounded-xl bg-light-surface-container-low/28 dark:bg-dark-surface-container/28 border border-light-outline-variant flex flex-wrap items-end gap-2">
                <label className="flex flex-col gap-1 flex-1 min-w-[160px]">
                  <span className="font-semibold">انتخاب تنخواه</span>
                  <select
                    value={pcActionId || pettyCash[0]?.id || ''}
                    onChange={(e) => setPcActionId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                  >
                    {pettyCash.map((pc) => (
                      <option key={pc.id} value={pc.id}>{pc.title}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 w-full sm:w-40">
                  <span className="font-semibold">مبلغ (ریال)</span>
                  <AmountInput
                    value={pcActionAmt}
                    onValueChange={setPcActionAmt}
                    ariaLabel="مبلغ تنخواه به ریال"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                  />
                </label>
                <label className="flex flex-col gap-1 flex-1 min-w-[160px]">
                  <span className="font-semibold">بابت</span>
                  <input
                    type="text"
                    value={pcActionNote}
                    onChange={(e) => setPcActionNote(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const amt = Number(pcActionAmt);
                    const id = pcActionId || pettyCash[0]?.id;
                    if (!id || !amt || amt <= 0) return;
                    onReplenishOrSpendPettyCash(id, -amt, pcActionNote);
                  }}
                  className="flex-1 sm:flex-none px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                >
                  ثبت هزینه (- سند)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const amt = Number(pcActionAmt);
                    const id = pcActionId || pettyCash[0]?.id;
                    if (!id || !amt || amt <= 0) return;
                    onReplenishOrSpendPettyCash(id, amt, `شارژ مجدد: ${pcActionNote}`);
                  }}
                  className="flex-1 sm:flex-none px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                >
                  شارژ تنخواه (+ سند)
                </button>
              </div>
            </div>

            <form
              data-enter-nav
              onKeyDown={(e) => handleFormEnterKeyDown(e)}
              onSubmit={(e) => {
                e.preventDefault();
                if (!newPcTitle.trim() || !newPcCustodian.trim()) return;
                const ceil = Math.max(1_000_000, Number(newPcCeiling) || 50_000_000);
                if (editingPcId && onUpdatePettyCash) {
                  const existing = pettyCash.find((p) => p.id === editingPcId);
                  if (existing) {
                    onUpdatePettyCash({
                      ...existing,
                      title: newPcTitle.trim(),
                      custodianName: newPcCustodian.trim(),
                      ceilingIrr: ceil,
                      balanceIrr: Math.min(ceil, existing.balanceIrr),
                    });
                  }
                  setEditingPcId(null);
                } else {
                  onAddPettyCash({
                    id: `pc-${Date.now()}`,
                    title: newPcTitle.trim(),
                    custodianName: newPcCustodian.trim(),
                    accountCode: `1010${pettyCash.length + 2}`,
                    ceilingIrr: ceil,
                    balanceIrr: ceil,
                    lastReplenished: getTodayShamsi(),
                  });
                }
                setNewPcTitle('');
                setNewPcCustodian('');
              }}
              className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="font-title text-[14px] font-bold">
                  {editingPcId ? 'ویرایش صندوق تنخواه' : '+ تعریف تنخواه‌گردان جدید'}
                </div>
                {editingPcId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPcId(null);
                      setNewPcTitle('');
                      setNewPcCustodian('');
                      setNewPcCeiling('50000000');
                    }}
                    className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                  >
                    انصراف
                  </button>
                )}
              </div>
              <input
                type="text"
                value={newPcTitle}
                onChange={(e) => setNewPcTitle(e.target.value)}
                placeholder="عنوان صندوق تنخواه..."
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
              <input
                type="text"
                value={newPcCustodian}
                onChange={(e) => setNewPcCustodian(e.target.value)}
                placeholder="نام تنخواه‌دار مسئول..."
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
              <AmountInput
                value={newPcCeiling}
                onValueChange={setNewPcCeiling}
                showWords
                placeholder="سقف تنخواه (ریال)"
                ariaLabel="سقف تنخواه به ریال"
                className="w-full px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
              <button type="submit" className="min-h-[44px] md:min-h-[38px] py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                {editingPcId ? 'ذخیره تغییرات تنخواه' : 'ایجاد صندوق تنخواه'}
              </button>
              <KbdHint keys="Enter ↵" className="text-center justify-center" />
            </form>
          </div>
        )}

        {finTab === 'recurring' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-2.5">
              <div className="font-title text-[14px] font-bold">قوانین اسناد تکرارشونده ماهانه</div>
              {recurringVouchers.map((rv) => (
                <div
                  key={rv.id}
                  className="p-3 rounded-xl bg-light-surface-container-low/36 dark:bg-dark-surface-container/36 border border-light-outline-variant flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-bold">{rv.title}</div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      روز {toPersianDigits(rv.dayOfMonth)} هر ماه · معین {rv.accountCode} ({rv.accountName}) · مرکز هزینه: {rv.costCenter}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold tabular-nums sensitive-money">{formatMoney(rv.amountIrr, currencyUnit)}</span>
                    <button
                      type="button"
                      onClick={() => onToggleRecurringActive(rv.id)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        rv.active ? 'bg-success-container text-on-success-container' : 'bg-light-surface-container'
                      }`}
                    >
                      {rv.active ? 'فعال' : 'متوقف'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onExecuteRecurringVoucher(rv)}
                      className="px-2.5 py-1 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer"
                    >
                      اجرای فوری و ثبت سند
                    </button>
                    {onUpdateRecurringVoucher && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRecId(rv.id);
                          setRecTitle(rv.title);
                          setRecDay(String(rv.dayOfMonth));
                          setRecAmt(String(rv.amountIrr));
                        }}
                        className="px-2 py-1 rounded-lg bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                      >
                        ویرایش
                      </button>
                    )}
                    {onDeleteRecurringVoucher && (
                      <HoldToConfirmButton
                        label="حذف"
                        holdLabel="حذف..."
                        onConfirm={() => onDeleteRecurringVoucher(rv.id)}
                        className="px-2 py-1 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
            <form
              data-enter-nav
              onKeyDown={(e) => handleFormEnterKeyDown(e)}
              onSubmit={(e) => {
                e.preventDefault();
                if (!recTitle.trim()) return;
                if (editingRecId && onUpdateRecurringVoucher) {
                  const existing = recurringVouchers.find((r) => r.id === editingRecId);
                  if (existing) {
                    onUpdateRecurringVoucher({
                      ...existing,
                      title: recTitle.trim(),
                      dayOfMonth: Math.min(30, Math.max(1, Number(recDay) || 1)),
                      amountIrr: Math.max(100_000, Number(recAmt) || 10_000_000),
                    });
                  }
                  setEditingRecId(null);
                } else {
                  onAddRecurringVoucher({
                    id: `rec-${Date.now()}`,
                    title: recTitle.trim(),
                    dayOfMonth: Math.min(30, Math.max(1, Number(recDay) || 1)),
                    accountCode: '70201',
                    accountName: 'هزینه‌های عمومی و اداری',
                    amountIrr: Math.max(100_000, Number(recAmt) || 10_000_000),
                    costCenter: 'ستاد مرکزی',
                    active: true,
                  });
                }
                setRecTitle('');
              }}
              className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="font-title text-[14px] font-bold">
                  {editingRecId ? 'ویرایش سند دوره‌ای' : '+ تعریف سند دوره‌ای جدید'}
                </div>
                {editingRecId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRecId(null);
                      setRecTitle('');
                      setRecDay('1');
                      setRecAmt('25000000');
                    }}
                    className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                  >
                    انصراف
                  </button>
                )}
              </div>
              <input
                type="text"
                value={recTitle}
                onChange={(e) => setRecTitle(e.target.value)}
                placeholder="عنوان سند ماهانه (مثلاً بیمه مسئولیت)..."
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
              <input
                type="number"
                min={1}
                max={30}
                value={recDay}
                onChange={(e) => setRecDay(e.target.value)}
                placeholder="روز اجرا در ماه"
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
              />
              <AmountInput
                value={recAmt}
                onValueChange={setRecAmt}
                showWords
                placeholder="مبلغ هر دوره (ریال)"
                ariaLabel="مبلغ سند تکرارشونده به ریال"
                className="w-full px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
              <button type="submit" className="min-h-[44px] md:min-h-[38px] py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                {editingRecId ? 'ذخیره تغییرات سند' : 'ذخیره زمان‌بند سند'}
              </button>
              <KbdHint keys="Enter ↵" className="text-center justify-center" />
            </form>
          </div>
        )}

        {finTab === 'loans' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-2.5">
              <div className="font-title text-[14px] font-bold">تسهیلات و وام‌های بانکی</div>
              {bankLoans.map((ln) => {
                const progress = ln.totalInstallments > 0 ? Math.round((ln.paidInstallments / ln.totalInstallments) * 100) : 0;
                return (
                  <div key={ln.id} className="p-3.5 rounded-xl bg-light-surface-container-low/36 dark:bg-dark-surface-container/36 border border-light-outline-variant space-y-2">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <div>
                        <div className="font-bold">{ln.bankName} — قرارداد {ln.contractNumber}</div>
                        <div className="text-[11px] text-light-on-surface-variant">
                          اصل وام: {formatMoney(ln.principalIrr, currencyUnit)} · سود {toPersianDigits(ln.interestRatePct)}٪ · سررسید بعدی: {ln.nextDueDate}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={ln.paidInstallments >= ln.totalInstallments}
                          onClick={() => onPayLoanInstallment(ln.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-40 cursor-pointer"
                        >
                          پرداخت قسط ({formatMoney(ln.monthlyInstallmentIrr, currencyUnit)})
                        </button>
                        {onUpdateBankLoan && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLoanId(ln.id);
                              setLoanBank(ln.bankName);
                              setLoanContract(ln.contractNumber);
                              setLoanPrincipal(String(ln.principalIrr));
                              setLoanRate(String(ln.interestRatePct));
                              setLoanCount(String(ln.totalInstallments));
                            }}
                            className="px-2 py-1.5 rounded-lg bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                          >
                            ویرایش
                          </button>
                        )}
                        {onDeleteBankLoan && (
                          <HoldToConfirmButton
                            label="حذف"
                            holdLabel="حذف..."
                            onConfirm={() => onDeleteBankLoan(ln.id)}
                            className="px-2 py-1.5 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                          />
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <div className="flex-1 h-2 rounded-full bg-light-surface-container overflow-hidden">
                        <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${progress}%` }} />
                      </div>
                      <span>
                        {toPersianDigits(ln.paidInstallments)} از {toPersianDigits(ln.totalInstallments)} قسط
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <form
              data-enter-nav
              onKeyDown={(e) => handleFormEnterKeyDown(e)}
              onSubmit={(e) => {
                e.preventDefault();
                if (!loanBank.trim()) return;
                const principal = Math.max(10_000_000, Number(loanPrincipal) || 500_000_000);
                const count = Math.max(1, Number(loanCount) || 24);
                const rate = Math.max(0, Number(loanRate) || 18);
                const installment = Math.round((principal * (1 + rate / 100)) / count);
                if (editingLoanId && onUpdateBankLoan) {
                  const existing = bankLoans.find((l) => l.id === editingLoanId);
                  if (existing) {
                    onUpdateBankLoan({
                      ...existing,
                      bankName: loanBank.trim(),
                      contractNumber: loanContract.trim() || existing.contractNumber,
                      principalIrr: principal,
                      interestRatePct: rate,
                      totalInstallments: count,
                      monthlyInstallmentIrr: installment,
                    });
                  }
                  setEditingLoanId(null);
                } else {
                  onAddBankLoan({
                    id: `loan-${Date.now()}`,
                    bankName: loanBank.trim(),
                    contractNumber: loanContract.trim() || `LN-${String(Date.now()).slice(-4)}`,
                    principalIrr: principal,
                    interestRatePct: rate,
                    totalInstallments: count,
                    paidInstallments: 0,
                    monthlyInstallmentIrr: installment,
                    nextDueDate: getTodayShamsi(),
                  });
                }
                setLoanBank('');
                setLoanContract('');
              }}
              className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="font-title text-[14px] font-bold">
                  {editingLoanId ? 'ویرایش تسهیلات بانکی' : '+ ثبت تسهیلات بانکی جدید'}
                </div>
                {editingLoanId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLoanId(null);
                      setLoanBank('');
                      setLoanContract('');
                    }}
                    className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                  >
                    انصراف
                  </button>
                )}
              </div>
              <input type="text" value={loanBank} onChange={(e) => setLoanBank(e.target.value)} placeholder="نام بانک و شعبه..." className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="text" value={loanContract} onChange={(e) => setLoanContract(e.target.value)} placeholder="شماره قرارداد..." className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <AmountInput
                value={loanPrincipal}
                onValueChange={setLoanPrincipal}
                showWords
                placeholder="اصل وام (ریال)"
                ariaLabel="اصل مبلغ وام به ریال"
                className="w-full px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="number" value={loanRate} onChange={(e) => setLoanRate(e.target.value)} placeholder="نرخ سود ٪" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
                <input type="number" value={loanCount} onChange={(e) => setLoanCount(e.target.value)} placeholder="تعداد اقساط" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </div>
              <button type="submit" className="min-h-[44px] md:min-h-[38px] py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                {editingLoanId ? 'ذخیره تغییرات وام' : 'ثبت قرارداد وام'}
              </button>
              <KbdHint keys="Enter ↵" className="text-center justify-center" />
            </form>
          </div>
        )}

        {finTab === 'fiscal' && (
          <div className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-3 text-[12px]">
            <div className="font-title text-[15px] font-bold">بستن حساب‌های موقت و انتقال واقعی به سال مالی جدید</div>
            <p className="text-light-on-surface-variant">
              سال مالی فعال فعلی: <strong>{toPersianDigits(company.fiscalYear)}</strong>. پیش از انتقال سال مالی، یک اسنپ‌شات خودکار ذخیره شده و تمام حساب‌های موقت درآمد (۶*) و هزینه (۷*) به حساب ۵۰۱۰۲ (سود و زیان انباشته) بسته شده و سند افتتاحیه ترازنامه (۱* تا ۵*) در سال جدید صادر می‌شود.
            </p>
            {(() => {
              const targetYear = nextFiscalYear.trim() || getNextFiscalYearCode(company.fiscalYear);
              let preview: ReturnType<typeof computeFiscalYearClosing> | null = null;
              let previewError = '';
              try {
                preview = computeFiscalYearClosing({
                  journals,
                  company,
                  nextFiscalYear: targetYear,
                  closingDocNumber: 'PREVIEW-CLOSE',
                  openingDocNumber: 'PREVIEW-OPEN',
                });
              } catch (err) {
                previewError =
                  err instanceof Error
                    ? err.message
                    : 'پیش‌نمایش بستن سال مالی در شرایط فعلی امکان‌پذیر نیست.';
              }
              if (previewError || !preview) {
                return (
                  <div className="space-y-3">
                    <div className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-800 dark:text-rose-200 font-semibold leading-relaxed">
                      ⚠️ امکان بستن خودکار سال مالی فعال وجود ندارد: {previewError}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <label className="flex items-center gap-2">
                        <span className="font-semibold">سال مالی مقصد:</span>
                        <input
                          type="text"
                          value={nextFiscalYear}
                          onChange={(e) => setNextFiscalYear(e.target.value)}
                          className="w-28 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                        />
                      </label>
                      <button
                        type="button"
                        disabled
                        className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold opacity-45 cursor-not-allowed"
                      >
                        صدور سند بستن موقت، اختتامیه و افتتاحیه سال جدید
                      </button>
                    </div>
                  </div>
                );
              }
              return (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                      <div className="text-[11px] text-light-on-surface-variant">جمع درآمدهای بستنی (۶*)</div>
                      <div className="font-bold text-emerald-700 dark:text-emerald-300 mt-0.5 sensitive-money">
                        {formatMoney(preview.summary.totalRevenueIrr, currencyUnit)}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                      <div className="text-[11px] text-light-on-surface-variant">جمع بهای تمام‌شده و هزینه (۷*)</div>
                      <div className="font-bold text-rose-700 dark:text-rose-300 mt-0.5 sensitive-money">
                        {formatMoney(preview.summary.totalExpenseIrr, currencyUnit)}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                      <div className="text-[11px] text-light-on-surface-variant">سود/زیان انتقالی به ۵۰۱۰۲</div>
                      <div className="font-bold text-indigo-700 dark:text-indigo-300 mt-0.5 sensitive-money">
                        {formatMoney(preview.summary.netIncomeIrr, currencyUnit)}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                      <div className="text-[11px] text-light-on-surface-variant">تعداد آرتیکل بستن و افتتاحیه</div>
                      <div className="font-bold mt-0.5">
                        {toPersianDigits(preview.summary.tempAccountsClosed)} موقت · {toPersianDigits(preview.summary.permanentAccountsCarried)} دائمی
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label className="flex items-center gap-2">
                      <span className="font-semibold">سال مالی مقصد:</span>
                      <input
                        type="text"
                        value={nextFiscalYear}
                        onChange={(e) => setNextFiscalYear(e.target.value)}
                        className="w-28 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => onCloseFiscalYear(targetYear)}
                      className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold cursor-pointer"
                    >
                      صدور سند بستن موقت، اختتامیه و افتتاحیه سال جدید
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </section>
    );
  }

  if (mode === 'warehouse-crm') {
    return (
      <section className="flex flex-col gap-3" aria-label="تولید، لات رنگ، حواله‌ها و اقساط">
        <div className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold">
              مدیریت لات رنگرزی، حواله‌های انبار، فرمول ساخت (BOM) و فروش اقساطی
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              کنترل کیفیت شید رنگی، صدور برگه‌های خروج و امانی انبار، بهای تمام‌شده فرمول تولید و دفتر اقساط مشتریان
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11.5px]">
            {[
              { id: 'lots' as const, label: 'لات رنگرزی و QC', icon: 'palette' },
              { id: 'slips' as const, label: 'حواله و برگه امانی', icon: 'local_shipping' },
              { id: 'bom' as const, label: 'فرمول ساخت (BOM)', icon: 'precision_manufacturing' },
              { id: 'installments' as const, label: 'فروش اقساطی', icon: 'credit_score' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setWhTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-semibold cursor-pointer ${
                  whTab === t.id
                    ? 'bg-light-primary text-white'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant'
                }`}
              >
                <Icon name={t.icon} className="w-[15px] h-[15px]" />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {whTab === 'lots' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-2.5">
              <div className="font-title text-[14px] font-bold">لات‌های رنگرزی و شیدهای فعال</div>
              {dyeLots.map((dl) => (
                <div key={dl.id} className="p-3 rounded-xl bg-light-surface-container-low/36 dark:bg-dark-surface-container/36 border border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="w-8 h-8 rounded-xl border border-black/15 shrink-0" style={{ backgroundColor: dl.shadeHex }} />
                    <div>
                      <div className="font-bold">
                        <span className="font-mono me-1.5">{dl.lotCode}</span>
                        {dl.shadeName}
                      </div>
                      <div className="text-[11px] text-light-on-surface-variant">
                        {dl.productName} · کارخانه: {dl.dyeHouse} · {toPersianDigits(dl.weightKg)} کیلوگرم ({toPersianDigits(dl.cartonCount)} کارتن)
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={dl.qualityStatus}
                      onChange={(e) => onCycleDyeLotStatus(dl.id, e.target.value as DyeLotRecord['qualityStatus'])}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold"
                    >
                      <option value="تایید QC">تایید QC</option>
                      <option value="در انتظار تست شید">در انتظار تست شید</option>
                      <option value="نیازمند تکرار رنگ">نیازمند تکرار رنگ</option>
                    </select>
                    {dl.qualityStatus === 'نیازمند تکرار رنگ' && onPostDyeLotRework && (
                      dl.wasteJournalDocNumber ? (
                        <span className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-mono font-semibold">
                          سند {dl.wasteJournalDocNumber}
                        </span>
                      ) : (
                        <div className="flex items-center gap-1">
                          <AmountInput
                            value={dyeReworkCostMap[dl.id] ?? String(dl.weightKg * 35_000)}
                            onValueChange={(val) =>
                              setDyeReworkCostMap((prev) => ({ ...prev, [dl.id]: val }))
                            }
                            placeholder="هزینه تکرار (ریال)"
                            ariaLabel="هزینه تکرار رنگ به ریال"
                            className="w-32 px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const cost = Math.max(
                                1,
                                Number(dyeReworkCostMap[dl.id] ?? dl.weightKg * 35_000) || 0
                              );
                              onPostDyeLotRework(dl.id, cost);
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            سند ضایعات رنگ
                          </button>
                        </div>
                      )
                    )}
                    {onUpdateDyeLot && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLotId(dl.id);
                          setLotCode(dl.lotCode);
                          setLotShade(dl.shadeName);
                          setLotHex(dl.shadeHex);
                          setLotProduct(dl.productName);
                          setLotWeight(String(dl.weightKg));
                        }}
                        className="px-2 py-1 rounded-lg bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                      >
                        ویرایش
                      </button>
                    )}
                    {onDeleteDyeLot && (
                      <HoldToConfirmButton
                        label="حذف"
                        holdLabel="حذف..."
                        onConfirm={() => onDeleteDyeLot(dl.id)}
                        className="px-2 py-1 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
            <form
              data-enter-nav
              onKeyDown={(e) => handleFormEnterKeyDown(e)}
              onSubmit={(e) => {
                e.preventDefault();
                if (!lotCode.trim() || !lotShade.trim()) return;
                const w = Math.max(10, Number(lotWeight) || 200);
                if (editingLotId && onUpdateDyeLot) {
                  const existing = dyeLots.find((d) => d.id === editingLotId);
                  if (existing) {
                    onUpdateDyeLot({
                      ...existing,
                      lotCode: lotCode.trim(),
                      shadeName: lotShade.trim(),
                      shadeHex: lotHex,
                      productName: lotProduct,
                      weightKg: w,
                      cartonCount: Math.max(1, Math.round(w / 25)),
                    });
                  }
                  setEditingLotId(null);
                } else {
                  onAddDyeLot({
                    id: `lot-${Date.now()}`,
                    lotCode: lotCode.trim(),
                    shadeName: lotShade.trim(),
                    shadeHex: lotHex,
                    productName: lotProduct,
                    dyeHouse: 'رنگرزی مرکزی',
                    weightKg: w,
                    cartonCount: Math.max(1, Math.round(w / 25)),
                    qualityStatus: 'در انتظار تست شید',
                  });
                }
                setLotCode('');
                setLotShade('');
              }}
              className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="font-title text-[14px] font-bold">
                  {editingLotId ? 'ویرایش لات رنگرزی' : '+ ثبت لات رنگرزی جدید'}
                </div>
                {editingLotId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLotId(null);
                      setLotCode('');
                      setLotShade('');
                    }}
                    className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                  >
                    انصراف
                  </button>
                )}
              </div>
              <input type="text" value={lotCode} onChange={(e) => setLotCode(e.target.value)} placeholder="کد لات (مثلاً DL-404-925)" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <div className="flex gap-2">
                <input type="text" value={lotShade} onChange={(e) => setLotShade(e.target.value)} placeholder="نام شید رنگی..." className="flex-1 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
                <input type="color" value={lotHex} onChange={(e) => setLotHex(e.target.value)} className="w-10 h-9 rounded-lg cursor-pointer" />
              </div>
              <input type="text" value={lotProduct} onChange={(e) => setLotProduct(e.target.value)} placeholder="نام نخ / کالا" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="number" value={lotWeight} onChange={(e) => setLotWeight(e.target.value)} placeholder="وزن کل (کیلوگرم)" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <button type="submit" className="min-h-[44px] md:min-h-[38px] py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                {editingLotId ? 'ذخیره تغییرات لات' : 'ثبت لات و ارسال به QC'}
              </button>
              <KbdHint keys="Enter ↵" className="text-center justify-center" />
            </form>
          </div>
        )}

        {whTab === 'slips' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-2.5">
              <div className="font-title text-[14px] font-bold">حواله‌های خروج و برگه‌های امانی انبار</div>
              {warehouseSlips.map((sl) => (
                <div key={sl.id} className="p-3 rounded-xl bg-light-surface-container-low/36 dark:bg-dark-surface-container/36 border border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">
                      <span className="font-mono me-1.5">{sl.slipNumber}</span>
                      {sl.slipType} — {sl.partyName}
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      {sl.date} · {sl.warehouse} · {toPersianDigits(sl.totalWeightKg)} کیلوگرم · راننده: {sl.driverName}
                      {sl.linkedSku && (
                        <span className="ms-1.5 font-mono text-emerald-700 dark:text-emerald-300">
                          · FIFO: {sl.linkedSku}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPrintSlip(sl)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                    >
                      <Icon name="print" className="w-[14px] h-[14px]" aria-hidden="true" />
                      چاپ حواله
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleSlipStatus(sl.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        sl.status === 'تحویل مشتری' ? 'bg-success-container text-on-success-container' : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {sl.status}
                    </button>
                    {onUpdateWarehouseSlip && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSlipId(sl.id);
                          setSlipType(sl.slipType);
                          setSlipParty(sl.partyName);
                          setSlipWeight(String(sl.totalWeightKg));
                          setSlipDriver(sl.driverName);
                          setSlipSku(sl.linkedSku ?? '');
                        }}
                        className="px-2 py-1 rounded-lg bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                      >
                        ویرایش
                      </button>
                    )}
                    {onDeleteWarehouseSlip && (
                      <HoldToConfirmButton
                        label="حذف"
                        holdLabel="حذف..."
                        onConfirm={() => onDeleteWarehouseSlip(sl.id)}
                        className="px-2 py-1 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
            <form
              data-enter-nav
              onKeyDown={(e) => handleFormEnterKeyDown(e)}
              onSubmit={(e) => {
                e.preventDefault();
                if (!slipParty.trim()) return;
                const matchedItem = inventory?.find((it) => it.sku === slipSku);
                const weightVal = Math.max(1, Number(slipWeight) || 100);
                if (editingSlipId && onUpdateWarehouseSlip) {
                  const existing = warehouseSlips.find((s) => s.id === editingSlipId);
                  if (existing) {
                    onUpdateWarehouseSlip({
                      ...existing,
                      slipType,
                      partyName: slipParty.trim(),
                      totalWeightKg: weightVal,
                      driverName: slipDriver.trim() || existing.driverName,
                    });
                  }
                  setEditingSlipId(null);
                } else {
                  onAddWarehouseSlip({
                    id: `slp-${Date.now()}`,
                    slipNumber: `SLP-${activeFiscalYearCode}-${301 + warehouseSlips.length}`,
                    date: getTodayShamsi(),
                    slipType,
                    partyName: slipParty.trim(),
                    warehouse: matchedItem?.warehouse ?? 'انبار مرکزی FIFO',
                    totalWeightKg: weightVal,
                    driverName: slipDriver.trim() || 'پیک حمل بار شرکت',
                    status: 'صادر شده',
                    linkedSku: matchedItem?.sku,
                    linkedQty: matchedItem ? weightVal : undefined,
                    unitCostIrr: matchedItem?.fifoUnitCost,
                  });
                }
                setSlipParty('');
                setSlipDriver('');
                setSlipSku('');
              }}
              className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="font-title text-[14px] font-bold">
                  {editingSlipId ? 'ویرایش حواله انبار' : '+ صدور حواله / برگه امانی'}
                </div>
                {editingSlipId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSlipId(null);
                      setSlipParty('');
                      setSlipDriver('');
                      setSlipSku('');
                    }}
                    className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                  >
                    انصراف
                  </button>
                )}
              </div>
              <select value={slipType} onChange={(e) => setSlipType(e.target.value as WarehouseSlipRecord['slipType'])} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                <option value="حواله خروج">حواله خروج</option>
                <option value="برگه تحویل امانی">برگه تحویل امانی</option>
                <option value="برگه مرجوعی">برگه مرجوعی</option>
              </select>
              {!editingSlipId && inventory && inventory.length > 0 && (
                <select
                  value={slipSku}
                  onChange={(e) => setSlipSku(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
                >
                  <option value="">اتصال به کالای FIFO (اختیاری)</option>
                  {inventory.map((it) => (
                    <option key={it.id} value={it.sku}>
                      {it.sku} — {it.name} ({toPersianDigits(it.qtyOnHand)} {it.unit})
                    </option>
                  ))}
                </select>
              )}
              <input type="text" value={slipParty} onChange={(e) => setSlipParty(e.target.value)} placeholder="نام طرف‌حساب..." className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="number" value={slipWeight} onChange={(e) => setSlipWeight(e.target.value)} placeholder="وزن کل (کیلوگرم)" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="text" value={slipDriver} onChange={(e) => setSlipDriver(e.target.value)} placeholder="نام راننده و پلاک..." className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <button type="submit" className="min-h-[44px] md:min-h-[38px] py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                {editingSlipId ? 'ذخیره تغییرات حواله' : slipSku ? 'صدور حواله و به‌روزرسانی FIFO' : 'صدور حواله انبار'}
              </button>
              <KbdHint keys="Enter ↵" className="text-center justify-center" />
            </form>
          </div>
        )}

        {whTab === 'bom' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-2.5">
              <div className="font-title text-[14px] font-bold">فرمول‌های ساخت و نرخ ضایعات تولید (BOM)</div>
              {bomFormulas.map((bm) => {
                const batchesVal = Math.max(1, Number(bomRunBatches[bm.id] ?? '1') || 1);
                const netYieldKg = Number(
                  (batchesVal * bm.batchSizeKg * (1 - bm.wastePct / 100)).toFixed(1)
                );
                const estRawCost = bm.components.reduce((sum, comp) => {
                  const invMatch = inventory.find((it) => it.sku === comp.sku);
                  const unitCost = invMatch?.fifoUnitCost ?? 850_000;
                  return sum + comp.qtyPerBatch * batchesVal * unitCost;
                }, 0);
                return (
                  <div key={bm.id} className="p-3.5 rounded-xl bg-light-surface-container-low/36 dark:bg-dark-surface-container/36 border border-light-outline-variant dark:border-dark-outline-variant space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                      <span>
                        <span className="font-mono me-1.5">{bm.outputSku}</span>
                        {bm.outputName}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-rose-600 dark:text-rose-400">نرخ ضایعات: {toPersianDigits(bm.wastePct)}٪</span>
                        {onUpdateBomFormula && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBomId(bm.id);
                              setBomOutSku(bm.outputSku);
                              setBomName(bm.outputName);
                              setBomBatchKg(String(bm.batchSizeKg));
                              setBomWastePct(String(bm.wastePct));
                              setBomComponents(
                                bm.components.length > 0
                                  ? bm.components.map((c) => ({
                                      sku: c.sku,
                                      name: c.name,
                                      qtyPerBatch: String(c.qtyPerBatch),
                                    }))
                                  : [{ sku: 'RAW-01', name: 'نخ خام پلی‌استر', qtyPerBatch: '95' }]
                              );
                            }}
                            className="px-2 py-0.5 rounded bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                          >
                            ویرایش
                          </button>
                        )}
                        {onDeleteBomFormula && (
                          <HoldToConfirmButton
                            label="حذف"
                            holdLabel="حذف..."
                            onConfirm={() => onDeleteBomFormula(bm.id)}
                            className="px-2 py-0.5 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                          />
                        )}
                      </div>
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      بچ استاندارد: {toPersianDigits(bm.batchSizeKg)} کیلوگرم | خروجی خالص برای {toPersianDigits(batchesVal)} بچ: <strong>{toPersianDigits(netYieldKg)} کیلوگرم</strong> | برآورد مصرف مواد FIFO: <strong className="sensitive-money">{formatMoney(estRawCost, currencyUnit)}</strong>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {bm.components.map((c, idx) => {
                        const invMatch = inventory.find((it) => it.sku === c.sku);
                        const needed = c.qtyPerBatch * batchesVal;
                        const enough = !invMatch || invMatch.qtyOnHand >= needed;
                        return (
                          <span
                            key={idx}
                            className={`px-2 py-0.5 rounded border text-[11px] ${
                              enough
                                ? 'bg-white dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant'
                                : 'bg-rose-500/10 border-rose-400/50 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {c.name}: {toPersianDigits(needed)} kg
                            {invMatch ? ` (موجودی: ${toPersianDigits(invMatch.qtyOnHand)})` : ''}
                          </span>
                        );
                      })}
                    </div>
                    {onExecuteBomProduction && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                        <label className="inline-flex items-center gap-1.5 text-[11px]">
                          <span>تعداد بچ:</span>
                          <input
                            type="number"
                            min={1}
                            dir="ltr"
                            value={bomRunBatches[bm.id] ?? '1'}
                            onChange={(e) =>
                              setBomRunBatches((prev) => ({ ...prev, [bm.id]: e.target.value }))
                            }
                            className="w-16 px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-mono"
                          />
                        </label>
                        <input
                          type="text"
                          list="ops-bom-warehouses"
                          value={bomRunWarehouse}
                          onChange={(e) => setBomRunWarehouse(e.target.value)}
                          placeholder="انبار محصول نهایی"
                          className="flex-1 min-w-[140px] px-2.5 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onExecuteBomProduction({
                              formula: bm,
                              batches: batchesVal,
                              targetWarehouse: bomRunWarehouse,
                            })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Icon name="factory" className="w-[15px] h-[15px]" aria-hidden="true" />
                          اجرای دستور تولید و صدور سند
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              <datalist id="ops-bom-warehouses">
                {Array.from(new Set(['انبار مرکزی تهران', 'انبار مرکزی FIFO', ...inventory.map((it) => it.warehouse).filter(Boolean)])).map((wh) => (
                  <option key={wh} value={wh} />
                ))}
              </datalist>
            </div>
            <form
              data-enter-nav
              onKeyDown={(e) => handleFormEnterKeyDown(e)}
              onSubmit={(e) => {
                e.preventDefault();
                if (!bomName.trim()) return;
                const cleanComponents = bomComponents
                  .map((c) => ({
                    sku: c.sku.trim() || 'RAW-01',
                    name: c.name.trim() || c.sku.trim() || 'ماده اولیه',
                    qtyPerBatch: Math.max(0.01, Number(c.qtyPerBatch) || 1),
                  }))
                  .filter((c) => c.sku && c.name);
                if (cleanComponents.length === 0) return;
                const resolvedOutSku = bomOutSku.trim() || `PRD-${100 + bomFormulas.length}`;
                if (editingBomId && onUpdateBomFormula) {
                  const existing = bomFormulas.find((b) => b.id === editingBomId);
                  if (existing) {
                    onUpdateBomFormula({
                      ...existing,
                      outputSku: bomOutSku.trim() || existing.outputSku,
                      outputName: bomName.trim(),
                      batchSizeKg: Math.max(1, Number(bomBatchKg) || 100),
                      wastePct: Math.max(0, Number(bomWastePct) || 0),
                      components: cleanComponents,
                    });
                  }
                  setEditingBomId(null);
                } else {
                  onAddBomFormula({
                    id: `bom-${Date.now()}`,
                    outputSku: resolvedOutSku,
                    outputName: bomName.trim(),
                    batchSizeKg: Math.max(1, Number(bomBatchKg) || 100),
                    wastePct: Math.max(0, Number(bomWastePct) || 0),
                    components: cleanComponents,
                  });
                }
                setBomName('');
                setBomOutSku('');
                setBomComponents([{ sku: 'RAW-01', name: 'نخ خام پلی‌استر', qtyPerBatch: '97' }]);
              }}
              className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="font-title text-[14px] font-bold">
                  {editingBomId ? 'ویرایش فرمول تولید' : '+ تعریف فرمول تولید جدید'}
                </div>
                {editingBomId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBomId(null);
                      setBomName('');
                      setBomOutSku('');
                      setBomComponents([{ sku: 'RAW-01', name: 'نخ خام پلی‌استر', qtyPerBatch: '97' }]);
                    }}
                    className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                  >
                    انصراف
                  </button>
                )}
              </div>
              {inventory.length > 0 && (
                <select
                  aria-label="انتخاب محصول خروجی از کالاهای انبار"
                  value={inventory.some((i) => i.sku === bomOutSku) ? bomOutSku : ''}
                  onChange={(e) => {
                    const matched = inventory.find((i) => i.sku === e.target.value);
                    if (matched) {
                      setBomOutSku(matched.sku);
                      setBomName(matched.name);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="">انتخاب محصول خروجی از انبار (اختیاری)...</option>
                  {inventory.map((it) => (
                    <option key={it.id} value={it.sku}>
                      {it.sku} — {it.name}
                    </option>
                  ))}
                </select>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input type="text" dir="ltr" value={bomOutSku} onChange={(e) => setBomOutSku(e.target.value)} placeholder="کد محصول (PRD-...)" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
                <input type="text" value={bomName} onChange={(e) => setBomName(e.target.value)} placeholder="نام محصول خروجی..." className="sm:col-span-2 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="number" value={bomBatchKg} onChange={(e) => setBomBatchKg(e.target.value)} placeholder="وزن بچ (kg)" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
                <input type="number" step="0.1" value={bomWastePct} onChange={(e) => setBomWastePct(e.target.value)} placeholder="درصد ضایعات" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </div>
              <div className="space-y-2 pt-1 border-t border-light-outline-variant/60">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-bold">مواد اولیه تشکیل‌دهنده ({toPersianDigits(bomComponents.length)})</span>
                  <button
                    type="button"
                    onClick={() =>
                      setBomComponents((prev) => [...prev, { sku: '', name: '', qtyPerBatch: '10' }])
                    }
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                  >
                    <Icon name="add" className="w-[14px] h-[14px]" />
                    افزودن ردیف ماده
                  </button>
                </div>
                <div className="space-y-2 max-h-56 overflow-y-auto pe-0.5">
                  {bomComponents.map((comp, idx) => (
                    <div key={idx} className="p-2 rounded-xl bg-light-surface-container-low/55 dark:bg-dark-surface-container/55 border border-light-outline-variant/70 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        {inventory.length > 0 ? (
                          <select
                            aria-label={`انتخاب ماده اولیه ردیف ${idx + 1} از انبار`}
                            value={inventory.some((i) => i.sku === comp.sku) ? comp.sku : ''}
                            onChange={(e) => {
                              const matched = inventory.find((i) => i.sku === e.target.value);
                              if (matched) {
                                setBomComponents((prev) =>
                                  prev.map((row, rIdx) =>
                                    rIdx === idx ? { ...row, sku: matched.sku, name: matched.name } : row
                                  )
                                );
                              }
                            }}
                            className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                          >
                            <option value="">انتخاب ماده اولیه از موجودی انبار...</option>
                            {inventory.map((it) => (
                              <option key={it.id} value={it.sku}>
                                {it.sku} — {it.name} (موجودی: {toPersianDigits(it.qtyOnHand)})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[11px] font-semibold">ردیف {toPersianDigits(idx + 1)}</span>
                        )}
                        <button
                          type="button"
                          disabled={bomComponents.length <= 1}
                          onClick={() =>
                            setBomComponents((prev) => prev.filter((_, rIdx) => rIdx !== idx))
                          }
                          aria-label={`حذف ماده اولیه ${idx + 1}`}
                          className="p-1 rounded text-rose-600 hover:bg-rose-500/12 disabled:opacity-30 cursor-pointer shrink-0"
                        >
                          <Icon name="delete" className="w-[15px] h-[15px]" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                        <input
                          type="text"
                          dir="ltr"
                          value={comp.sku}
                          onChange={(e) =>
                            setBomComponents((prev) =>
                              prev.map((row, rIdx) => (rIdx === idx ? { ...row, sku: e.target.value } : row))
                            )
                          }
                          placeholder="کد ماده"
                          className="px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-[11px]"
                        />
                        <input
                          type="text"
                          value={comp.name}
                          onChange={(e) =>
                            setBomComponents((prev) =>
                              prev.map((row, rIdx) => (rIdx === idx ? { ...row, name: e.target.value } : row))
                            )
                          }
                          placeholder="نام ماده اولیه..."
                          className="px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                        />
                        <input
                          type="number"
                          step="any"
                          min="0.01"
                          value={comp.qtyPerBatch}
                          onChange={(e) =>
                            setBomComponents((prev) =>
                              prev.map((row, rIdx) =>
                                rIdx === idx ? { ...row, qtyPerBatch: e.target.value } : row
                              )
                            )
                          }
                          placeholder="مقدار"
                          className="px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-[11px]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <button type="submit" className="min-h-[44px] md:min-h-[38px] py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                {editingBomId ? 'ذخیره تغییرات BOM' : 'ثبت فرمول BOM'}
              </button>
              <KbdHint keys="Enter ↵" className="text-center justify-center" />
            </form>
          </div>
        )}

        {whTab === 'installments' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-2.5">
              <div className="font-title text-[14px] font-bold">دفترچه فروش اقساطی مشتریان</div>
              {installments.map((ins) => (
                <div key={ins.id} className="p-3.5 rounded-xl bg-light-surface-container-low/36 dark:bg-dark-surface-container/36 border border-light-outline-variant flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <div className="font-bold">
                      {ins.customerName} ({ins.contractNumber})
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      کل قرارداد: {formatMoney(ins.totalAmountIrr, currencyUnit)} · پیش‌پرداخت: {formatMoney(ins.downPaymentIrr, currencyUnit)} · اقساط وصولی: {toPersianDigits(ins.paidCount)}/{toPersianDigits(ins.installmentsCount)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPrintInstallment(ins)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                    >
                      <Icon name="print" className="w-[14px] h-[14px]" aria-hidden="true" />
                      چاپ قرارداد
                    </button>
                    <button
                      type="button"
                      disabled={ins.paidCount >= ins.installmentsCount}
                      onClick={() => onCollectInstallment(ins.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      ثبت وصول قسط ({formatMoney(ins.monthlyAmountIrr, currencyUnit)})
                    </button>
                    {onUpdateInstallmentPlan && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingInstId(ins.id);
                          setInstCustomer(ins.customerName);
                          setInstTotal(String(ins.totalAmountIrr));
                          setInstDown(String(ins.downPaymentIrr));
                          setInstMonths(String(ins.installmentsCount));
                        }}
                        className="px-2 py-1.5 rounded-lg bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                      >
                        ویرایش
                      </button>
                    )}
                    {onDeleteInstallmentPlan && (
                      <HoldToConfirmButton
                        label="حذف"
                        holdLabel="حذف..."
                        onConfirm={() => onDeleteInstallmentPlan(ins.id)}
                        className="px-2 py-1.5 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
            <form
              data-enter-nav
              onKeyDown={(e) => handleFormEnterKeyDown(e)}
              onSubmit={(e) => {
                e.preventDefault();
                if (!instCustomer.trim()) return;
                const total = Math.max(10_000_000, Number(instTotal) || 300_000_000);
                const down = Math.min(total, Math.max(0, Number(instDown) || 0));
                const count = Math.max(1, Number(instMonths) || 6);
                if (editingInstId && onUpdateInstallmentPlan) {
                  const existing = installments.find((ins) => ins.id === editingInstId);
                  if (existing) {
                    onUpdateInstallmentPlan({
                      ...existing,
                      customerName: instCustomer.trim(),
                      totalAmountIrr: total,
                      downPaymentIrr: down,
                      installmentsCount: count,
                      monthlyAmountIrr: Math.round((total - down) / count),
                    });
                  }
                  setEditingInstId(null);
                } else {
                  onAddInstallmentPlan({
                    id: `inst-${Date.now()}`,
                    contractNumber: `INS-${activeFiscalYearCode}-${String(Date.now()).slice(-3)}`,
                    customerName: instCustomer.trim(),
                    totalAmountIrr: total,
                    downPaymentIrr: down,
                    installmentsCount: count,
                    paidCount: 0,
                    monthlyAmountIrr: Math.round((total - down) / count),
                    nextDueDate: getTodayShamsi(),
                  });
                }
                setInstCustomer('');
              }}
              className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="font-title text-[14px] font-bold">
                  {editingInstId ? 'ویرایش قرارداد اقساطی' : '+ تعریف قرارداد اقساطی'}
                </div>
                {editingInstId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingInstId(null);
                      setInstCustomer('');
                    }}
                    className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                  >
                    انصراف
                  </button>
                )}
              </div>
              <input type="text" value={instCustomer} onChange={(e) => setInstCustomer(e.target.value)} placeholder="نام مشتری..." className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <AmountInput
                value={instTotal}
                onValueChange={setInstTotal}
                showWords
                placeholder="مبلغ کل قرارداد (ریال)"
                ariaLabel="مبلغ کل قرارداد اقساطی به ریال"
                className="w-full px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
              <AmountInput
                value={instDown}
                onValueChange={setInstDown}
                placeholder="پیش‌پرداخت (ریال)"
                ariaLabel="مبلغ پیش‌پرداخت به ریال"
                className="w-full px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
              <input type="number" value={instMonths} onChange={(e) => setInstMonths(e.target.value)} placeholder="تعداد اقساط" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <button type="submit" className="min-h-[44px] md:min-h-[38px] py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                {editingInstId ? 'ذخیره تغییرات قرارداد' : 'ثبت قرارداد اقساط'}
              </button>
              <KbdHint keys="Enter ↵" className="text-center justify-center" />
            </form>
          </div>
        )}

        {/* Printable Warehouse Slip Modal */}
        {printSlip && (
          <ModalPortal>
          <div
            className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm print-only-container"
            role="dialog"
            aria-modal="true"
            onClick={() => setPrintSlip(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white text-slate-900 border border-slate-300 p-6 shadow-2xl space-y-4 print-sheet text-[12px] print:shadow-none print:border-0 print:max-h-none print:overflow-visible print:p-2 print:rounded-none"
            >
              <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
                <div>
                  <h2 className="font-bold text-[16px]">{company.companyName}</h2>
                  <p className="text-[11px] text-slate-600">فرم رسمی {printSlip.slipType}</p>
                </div>
                <div className="text-end tabular-nums text-[11px] space-y-0.5">
                  <div>شماره حواله: <strong className="font-mono">{printSlip.slipNumber}</strong></div>
                  <div>تاریخ: {toPersianDigits(printSlip.date)}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 break-inside-avoid">
                <div>تحویل‌گیرنده / طرف‌حساب: <strong>{printSlip.partyName}</strong></div>
                <div>انبار مبدا: <strong>{printSlip.warehouse}</strong></div>
                <div>راننده / حامل: <strong>{printSlip.driverName}</strong></div>
                <div>وزن کل: <strong className="tabular-nums">{toPersianDigits(printSlip.totalWeightKg)} کیلوگرم</strong></div>
                {printSlip.linkedSku && (
                  <div className="col-span-2">کد کالای متصل (FIFO): <strong className="font-mono">{printSlip.linkedSku}</strong></div>
                )}
              </div>
              <div className="grid grid-cols-3 gap-4 pt-8 text-center text-[11px] font-semibold break-inside-avoid print:break-inside-avoid">
                <div className="border-t border-slate-400 pt-2">امضای انباردار</div>
                <div className="border-t border-slate-400 pt-2">امضای راننده / حامل</div>
                <div className="border-t border-slate-400 pt-2">امضای تحویل‌گیرنده</div>
              </div>
              <div className="flex justify-end gap-2 pt-2 no-print">
                <button type="button" onClick={() => setPrintSlip(null)} className="px-3 py-1.5 rounded-lg bg-slate-200 text-slate-800 cursor-pointer">بستن</button>
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer">
                  <Icon name="print" className="w-[16px] h-[16px]" aria-hidden="true" />
                  چاپ حواله
                </button>
              </div>
            </div>
          </div>
          </ModalPortal>
        )}

        {/* Printable Installment Contract Modal */}
        {printInstallment && (
          <ModalPortal>
          <div
            className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm print-only-container"
            role="dialog"
            aria-modal="true"
            onClick={() => setPrintInstallment(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white text-slate-900 border border-slate-300 p-6 shadow-2xl space-y-4 print-sheet text-[12px] print:shadow-none print:border-0 print:max-h-none print:overflow-visible print:p-2 print:rounded-none"
            >
              <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
                <div>
                  <h2 className="font-bold text-[16px]">قرارداد رسمی فروش اقساطی</h2>
                  <p className="text-[11px] text-slate-600">فروشنده: {company.companyName}</p>
                </div>
                <div className="text-end tabular-nums text-[11px] space-y-0.5">
                  <div>شماره قرارداد: <strong className="font-mono">{printInstallment.contractNumber}</strong></div>
                  <div>تاریخ سررسید بعدی: {toPersianDigits(printInstallment.nextDueDate)}</div>
                </div>
              </div>
              <div className="space-y-1.5 leading-relaxed break-inside-avoid">
                <p>
                  خریدار محترم <strong>{printInstallment.customerName}</strong> متعهد به پرداخت مبلغ کل{' '}
                  <strong className="tabular-nums">{formatMoney(printInstallment.totalAmountIrr, currencyUnit)}</strong>{' '}
                  ({numberToPersianWords(printInstallment.totalAmountIrr, currencyUnit)}) بابت خرید اقساطی می‌باشد.
                </p>
                <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                  <div>
                    <div className="text-[10.5px] text-slate-500">پیش‌پرداخت</div>
                    <div className="font-bold tabular-nums">{formatMoney(printInstallment.downPaymentIrr, currencyUnit)}</div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-slate-500">تعداد اقساط</div>
                    <div className="font-bold tabular-nums">{toPersianDigits(printInstallment.installmentsCount)} قسط</div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-slate-500">مبلغ هر قسط</div>
                    <div className="font-bold tabular-nums">{formatMoney(printInstallment.monthlyAmountIrr, currencyUnit)}</div>
                  </div>
                </div>
              </div>
              <table className="w-full text-right border-collapse border border-slate-300 text-[11px]">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="p-2 border border-slate-300">ردیف قسط</th>
                    <th className="p-2 border border-slate-300">مبلغ قسط</th>
                    <th className="p-2 border border-slate-300 text-center">وضعیت</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: printInstallment.installmentsCount }).map((_, idx) => {
                    const paid = idx < printInstallment.paidCount;
                    return (
                      <tr key={idx} className="break-inside-avoid">
                        <td className="p-1.5 border border-slate-300">قسط {toPersianDigits(idx + 1)}</td>
                        <td className="p-1.5 border border-slate-300 tabular-nums">{formatMoney(printInstallment.monthlyAmountIrr, currencyUnit)}</td>
                        <td className="p-1.5 border border-slate-300 text-center font-semibold">
                          {paid ? 'وصول‌شده' : 'در انتظار سررسید'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="grid grid-cols-2 gap-8 pt-8 text-center text-[11px] font-semibold break-inside-avoid print:break-inside-avoid">
                <div className="border-t border-slate-400 pt-2">مهر و امضای فروشنده ({company.companyName})</div>
                <div className="border-t border-slate-400 pt-2">امضای خریدار ({printInstallment.customerName})</div>
              </div>
              <div className="flex justify-end gap-2 pt-2 no-print">
                <button type="button" onClick={() => setPrintInstallment(null)} className="px-3 py-1.5 rounded-lg bg-slate-200 text-slate-800 cursor-pointer">بستن</button>
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer">
                  <Icon name="print" className="w-[16px] h-[16px]" aria-hidden="true" />
                  چاپ قرارداد
                </button>
              </div>
            </div>
          </div>
          </ModalPortal>
        )}
      </section>
    );
  }

  // STUDIO MODE: Brand Identity & Print Designer Studio
  const accentHex = ACCENT_HEX_MAP[invoiceSettings.accentColor];
  return (
    <section className="flex flex-col gap-3" aria-label="استودیو برند و هویت چاپ">
      <div className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-title text-[16px] font-bold">
            استودیو طراحی برند، سربرگ اختصاصی و هویت چاپ فاکتور
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            سفارشی‌سازی زنده لوگو، فونت چاپ، رنگ سازمانی سربرگ، شرایط پرداخت و پیش‌نمایش چاپ واقعی
          </p>
        </div>
        <button
          type="button"
          onClick={onPrintSampleInvoice}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-light-primary text-white text-[12px] font-semibold cursor-pointer"
        >
          <Icon name="print" className="w-[16px] h-[16px]" />
          <span>چاپ نمونه استودیو با فاکتور واقعی</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-[12px]">
        <div className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-3">
          <div className="font-title text-[14px] font-bold">تنظیمات هویت بصری برگه</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">عنوان سربرگ فاکتور</span>
              <input
                type="text"
                value={invoiceSettings.customTitle}
                onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, customTitle: e.target.value })}
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">اندازه کاغذ</span>
              <select
                value={invoiceSettings.paperSize}
                onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, paperSize: e.target.value as InvoicePaperSize })}
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              >
                <option value="A4">A4 استاندارد</option>
                <option value="A5">A5 نیم‌برگ</option>
                <option value="thermal_80mm">فیش ۸۰mm</option>
                <option value="thermal_58mm">فیش ۵۸mm</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">فونت چاپ</span>
              <select
                value={invoiceSettings.fontFamily ?? 'vazirmatn'}
                onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, fontFamily: e.target.value as InvoiceFontFamily })}
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              >
                <option value="vazirmatn">وزیرمتن</option>
                <option value="iransans">ایران‌سنس</option>
                <option value="shabnam">شبنم</option>
                <option value="tahoma">تاهوما</option>
                <option value="naskh">نسخ / اداری</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">جایگاه لوگو</span>
              <select
                value={invoiceSettings.logoPosition}
                onChange={(e) =>
                  onUpdateInvoiceSettings({ ...invoiceSettings, logoPosition: e.target.value as 'right' | 'center' | 'left' })
                }
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              >
                <option value="right">سمت راست</option>
                <option value="center">وسط سربرگ</option>
                <option value="left">سمت چپ</option>
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">متن پانوشت و شرایط حقوقی ذیل فاکتور</span>
            <textarea
              rows={2}
              value={invoiceSettings.footerTerms}
              onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, footerTerms: e.target.value })}
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <label className="px-3 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">
              آپلود لوگو (PNG / SVG)
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') {
                      onUpdateInvoiceSettings({ ...invoiceSettings, logoDataUrl: reader.result });
                      onNotify('لوگوی اختصاصی استودیو به‌روزرسانی شد.');
                    }
                  };
                  reader.readAsDataURL(file);
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                onUpdateInvoiceSettings({ ...invoiceSettings });
                onNotify('تنظیمات استودیو برند ذخیره و در موتور چاپ اعمال شد.');
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
            >
              تایید و اعمال برندینگ (ذخیره خودکار فعال)
            </button>
          </div>
        </div>

        {/* Live Studio Preview Sheet */}
        <div className="glass-bento p-4 rounded-2xl bg-white text-slate-900 border border-slate-300 shadow-lg space-y-3 min-w-0">
          <div
            className="p-3 rounded-xl text-white flex flex-wrap items-center justify-between gap-2"
            style={{ backgroundColor: accentHex }}
          >
            {invoiceSettings.logoDataUrl ? (
              <img src={invoiceSettings.logoDataUrl} alt="لوگو" className="h-10 object-contain rounded bg-white/90 p-1" />
            ) : (
              <div className="w-10 h-10 rounded bg-white/20 flex items-center justify-center font-bold shrink-0">BH</div>
            )}
            <div className="text-center flex-1 min-w-[140px]">
              <div className="font-bold text-[15px]">{invoiceSettings.customTitle}</div>
              <div className="text-[11px] opacity-90">{company.companyName}</div>
            </div>
            <div className="text-[11px] font-mono text-end">
              <div>شناسه ملی: {company.nationalId}</div>
              <div>کاغذ: {invoiceSettings.paperSize}</div>
            </div>
          </div>
          <div className="text-[11px] text-slate-600 flex flex-wrap justify-between gap-1 border-b border-slate-200 pb-2">
            <span>نشانی: {invoiceSettings.sellerAddress}</span>
            <span>تلفن: {invoiceSettings.sellerPhone}</span>
          </div>
          <div className="rounded-lg border border-slate-200 p-2 text-[11px]">
            <div className="font-bold mb-1">نمونه سطر اقلام:</div>
            <div className="flex flex-wrap justify-between gap-1">
              <span>نخ پلی‌استر DTY 150/48 · ۱۰ کارتن</span>
              <span className="bh-money font-semibold">۲۴۰,۰۰۰,۰۰۰ ریال</span>
            </div>
          </div>
          <div className="text-[11px] text-slate-500 border-t border-slate-200 pt-2">
            {invoiceSettings.footerTerms}
          </div>
        </div>
      </div>
    </section>
  );
};
