import React, { useState } from 'react';
import { HoldToConfirmButton } from './MotionPrimitives';
import { formatMoney, getTodayShamsi, toPersianDigits } from '../../core/domain/accountingData';
import { normalizeFiscalYearCode } from '../../core/domain/accountingCore';
import type {
  AccountNode,
  AutoAccountMapping,
  CurrencyUnit,
  InventoryItem,
  JournalEntry,
  PartyRecord,
} from '../../core/domain/types';
import {
  buildConsignmentSettlementJournal,
  buildProgressStatementJournal,
  calculateProgressStatement,
  computeConsignmentSummary,
  type ApprovalItemRecord,
  type ConsignmentRecord,
  type ContractRecord,
  type EnterprisePlusState,
  type ProgressStatementRecord,
  type SalesOrderRecord,
  type SalesOrderStage,
} from '../../core/services/enterprisePlusStore';
import { Icon } from './Icon';
import { AmountInput } from './UiPrimitives';

interface SharedProps {
  state: EnterprisePlusState;
  onUpdate: (updater: (prev: EnterprisePlusState) => EnterprisePlusState) => void;
  currencyUnit: CurrencyUnit;
  parties: PartyRecord[];
  inventory: InventoryItem[];
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  accounts?: AccountNode[];
  onNotify: (msg: string) => void;
  onPostJournal?: (entry: JournalEntry) => void;
  onConvertOrderToInvoice?: (order: SalesOrderRecord) => void;
  onAdjustInventory?: (deltas: Array<{ sku: string; deltaQty: number; reason: string; refDoc: string }>) => void;
  getNextDocNumber?: () => string;
  fiscalYear?: string;
}

const inputCls =
  'px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px] text-light-on-surface dark:text-dark-on-surface outline-none focus:border-light-primary';

const btnPrimaryCls =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-light-primary text-white text-[12px] font-semibold cursor-pointer hover:opacity-95 active:scale-[0.98] transition whitespace-nowrap shrink-0 min-h-[40px]';

const btnGhostCls =
  'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[11.5px] font-semibold cursor-pointer hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high active:scale-[0.98] transition whitespace-nowrap shrink-0';

/* ============================================================================
 * 1. CONTRACTING & PROGRESS STATEMENTS
 * ============================================================================ */
export const ContractingPanel: React.FC<SharedProps> = ({
  state,
  onUpdate,
  currencyUnit,
  parties,
  accountMapping,
  lockedPeriodUntilShamsi,
  accounts,
  onNotify,
  onPostJournal,
  getNextDocNumber,
  fiscalYear = '1404',
}) => {
  const fy = normalizeFiscalYearCode(fiscalYear);
  const [title, setTitle] = useState('');
  const [employer, setEmployer] = useState(parties[0]?.name ?? '');
  const [amount, setAmount] = useState('1000000000');
  const [retentionPct, setRetentionPct] = useState('10');
  const [insurancePct, setInsurancePct] = useState('5');
  const [selectedContractId, setSelectedContractId] = useState(state.contracts[0]?.id ?? '');
  const [stWorkIrr, setStWorkIrr] = useState('250000000');
  const [stCumPct, setStCumPct] = useState('25');
  const [stActualCostIrr, setStActualCostIrr] = useState('');

  const activeContract = state.contracts.find((c) => c.id === selectedContractId) ?? state.contracts[0];

  const handleAddContract = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !employer.trim()) return;
    const total = Math.max(0, Number(amount) || 0);
    const next: ContractRecord = {
      id: `cnt-${Date.now()}`,
      contractNumber: `CT-${fy}-${String(state.contracts.length + 1).padStart(2, '0')}`,
      title: title.trim(),
      employerName: employer.trim(),
      totalAmountIrr: total,
      startDate: getTodayShamsi(),
      endDate: `${toPersianDigits(fy)}/12/29`,
      retentionPct: Number(retentionPct) || 0,
      insurancePct: Number(insurancePct) || 0,
      prepaymentIrr: 0,
      actualCostIrr: 0,
      status: 'فعال',
    };
    const approval: ApprovalItemRecord = {
      id: `ap-${Date.now()}`,
      module: 'قرارداد پیمانکاری',
      refNumber: next.contractNumber,
      title: next.title,
      requestedBy: 'واحد پروژه‌ها',
      date: next.startDate,
      amountIrr: next.totalAmountIrr,
      status: 'در انتظار',
    };
    onUpdate((prev) => ({
      ...prev,
      contracts: [next, ...prev.contracts],
      approvals: [approval, ...prev.approvals],
    }));
    setSelectedContractId(next.id);
    setTitle('');
    onNotify(`قرارداد ${next.contractNumber} ثبت و به کارتابل تاییدات ارسال شد.`);
  };

  const handleAddStatement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContract) return;
    const periodWork = Math.max(0, Number(stWorkIrr) || 0);
    const explicitPeriodCost =
      stActualCostIrr.trim() !== '' ? Math.max(0, Math.round(Number(stActualCostIrr) || 0)) : 0;
    const calc = calculateProgressStatement({
      contract: activeContract,
      periodWorkIrr: periodWork,
      cumulativePct: Math.min(100, Math.max(0, Number(stCumPct) || 0)),
    });
    const st: ProgressStatementRecord = {
      id: `st-${Date.now()}`,
      contractId: activeContract.id,
      statementNumber: `PS-${String(state.statements.filter((s) => s.contractId === activeContract.id).length + 1).padStart(2, '0')}`,
      date: getTodayShamsi(),
      cumulativePct: Math.min(100, Math.max(0, Number(stCumPct) || 0)),
      periodWorkIrr: periodWork,
      ...calc,
      status: 'در انتظار تایید',
    };
    // Validate and build the journal BEFORE mutating contract/statement state
    let entry: JournalEntry | null = null;
    if (onPostJournal && getNextDocNumber) {
      try {
        entry = buildProgressStatementJournal({
          contract: activeContract,
          statement: st,
          docNumber: getNextDocNumber(),
          accountMapping,
          lockedPeriodUntilShamsi,
          accounts,
        });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'ثبت سند صورت وضعیت در دوره جاری مجاز نیست.');
        return;
      }
    }
    onUpdate((prev) => ({
      ...prev,
      statements: [st, ...prev.statements],
      contracts:
        explicitPeriodCost > 0
          ? prev.contracts.map((c) =>
              c.id === activeContract.id
                ? { ...c, actualCostIrr: c.actualCostIrr + explicitPeriodCost }
                : c
            )
          : prev.contracts,
    }));
    setStActualCostIrr('');
    if (entry && onPostJournal) {
      onPostJournal(entry);
      onNotify(`صورت وضعیت ${st.statementNumber} ثبت و سند دوبل ${entry.docNumber} صادر شد.`);
      return;
    }
    onNotify(`صورت وضعیت ${st.statementNumber} با کسر خودکار سپرده حسن انجام کار و بیمه ثبت شد.`);
  };

  const totalContractsVal = state.contracts.reduce((s, c) => s + c.totalAmountIrr, 0);
  const totalStatementsNet = state.statements.reduce((s, st) => s + st.netPayableIrr, 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
        <div className="p-3.5 rounded-xl bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 border border-light-outline-variant/60">
          <div className="text-[11px] text-light-on-surface-variant">تعداد قراردادهای فعال</div>
          <div className="text-[18px] font-bold tabular-nums mt-0.5">
            {toPersianDigits(state.contracts.filter((c) => c.status === 'فعال').length)}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 border border-light-outline-variant/60">
          <div className="text-[11px] text-light-on-surface-variant">ارزش کل پیمان‌ها</div>
          <div className="text-[16px] font-bold tabular-nums sensitive-money mt-0.5">
            {formatMoney(totalContractsVal, currencyUnit)}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 border border-light-outline-variant/60">
          <div className="text-[11px] text-light-on-surface-variant">خالص صورت وضعیت‌های ثبت‌شده</div>
          <div className="text-[16px] font-bold tabular-nums sensitive-money text-emerald-700 dark:text-emerald-400 mt-0.5">
            {formatMoney(totalStatementsNet, currencyUnit)}
          </div>
        </div>
      </div>

      <form onSubmit={handleAddContract} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end pt-2 border-t border-light-outline-variant/50">
        <label className="flex flex-col gap-1 lg:col-span-2">
          <span className="text-[11px] font-semibold">عنوان قرارداد جدید</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً تامین و اجرای فاز ۲..." className={inputCls} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">کارفرما</span>
          <input value={employer} onChange={(e) => setEmployer(e.target.value)} list="ent-parties-list" className={inputCls} />
          <datalist id="ent-parties-list">
            {parties.map((p) => <option key={p.id} value={p.name} />)}
          </datalist>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">مبلغ کل قرارداد (ریال)</span>
          <AmountInput value={amount} onValueChange={setAmount} className={inputCls} ariaLabel="مبلغ کل قرارداد" />
        </label>
        <div className="flex gap-2">
          <label className="flex flex-col gap-1 w-20">
            <span className="text-[11px] font-semibold">حسن انجام٪</span>
            <input type="number" min={0} max={30} value={retentionPct} onChange={(e) => setRetentionPct(e.target.value)} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 w-20">
            <span className="text-[11px] font-semibold">بیمه٪</span>
            <input type="number" min={0} max={30} value={insurancePct} onChange={(e) => setInsurancePct(e.target.value)} className={inputCls} />
          </label>
          <button type="submit" className={`${btnPrimaryCls} self-end flex-1`}>
            <Icon name="add" className="w-4 h-4" />
            ثبت
          </button>
        </div>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-right border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
              <th className="py-2 px-2">شماره</th>
              <th className="py-2 px-2">عنوان قرارداد</th>
              <th className="py-2 px-2">کارفرما</th>
              <th className="py-2 px-2 text-end">مبلغ کل</th>
              <th className="py-2 px-2 text-end">هزینه واقعی</th>
              <th className="py-2 px-2 text-end">سود / حاشیه فعلی</th>
              <th className="py-2 px-2 text-center">کسورات</th>
              <th className="py-2 px-2 text-center">وضعیت</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant/60">
            {state.contracts.map((c) => {
              const billed = state.statements.filter((s) => s.contractId === c.id).reduce((sum, s) => sum + s.periodWorkIrr, 0);
              const profit = billed - c.actualCostIrr;
              return (
                <tr
                  key={c.id}
                  onClick={() => setSelectedContractId(c.id)}
                  className={`cursor-pointer transition-colors ${activeContract?.id === c.id ? 'bg-light-primary/6' : 'hover:bg-light-surface-container-low/50 dark:hover:bg-dark-surface-container/50'}`}
                >
                  <td className="py-2.5 px-2 font-mono font-semibold">{c.contractNumber}</td>
                  <td className="py-2.5 px-2 font-semibold">{c.title}</td>
                  <td className="py-2.5 px-2 text-light-on-surface-variant">{c.employerName}</td>
                  <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">{formatMoney(c.totalAmountIrr, currencyUnit, false)}</td>
                  <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">{formatMoney(c.actualCostIrr, currencyUnit, false)}</td>
                  <td className={`py-2.5 px-2 text-end tabular-nums font-semibold sensitive-money ${profit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}`}>
                    {formatMoney(profit, currencyUnit, false)}
                  </td>
                  <td className="py-2.5 px-2 text-center text-[11px] tabular-nums text-light-on-surface-variant">
                    {toPersianDigits(c.retentionPct)}٪ / {toPersianDigits(c.insurancePct)}٪
                  </td>
                  <td className="py-2.5 px-2 text-center text-[11.5px] font-semibold">
                    <div className="inline-flex items-center gap-1.5">
                      <span>{c.status}</span>
                      <HoldToConfirmButton
                        label="حذف"
                        holdLabel="حذف..."
                        onConfirm={() => {
                          onUpdate((prev) => ({
                            ...prev,
                            contracts: prev.contracts.filter((it) => it.id !== c.id),
                            statements: prev.statements.filter((s) => s.contractId !== c.id),
                          }));
                          onNotify(`قرارداد ${c.contractNumber} حذف شد.`);
                        }}
                        className="px-2 py-0.5 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {activeContract && (
        <div className="pt-3 border-t border-light-outline-variant/60 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold">
              صورت وضعیت‌های قرارداد {activeContract.contractNumber} — {activeContract.title}
            </h3>
            <span className="text-[11px] text-light-on-surface-variant">
              حسن انجام کار {toPersianDigits(activeContract.retentionPct)}٪ · بیمه پیمانکار {toPersianDigits(activeContract.insurancePct)}٪
            </span>
          </div>

          <form onSubmit={handleAddStatement} className="flex flex-wrap items-end gap-2.5">
            <label className="flex flex-col gap-1 w-48">
              <span className="text-[11px] font-semibold">کارکرد دوره (ریال)</span>
              <AmountInput value={stWorkIrr} onValueChange={setStWorkIrr} className={inputCls} ariaLabel="مبلغ کارکرد دوره" />
            </label>
            <label className="flex flex-col gap-1 w-48">
              <span className="text-[11px] font-semibold">هزینه واقعی دوره (اختیاری - ریال)</span>
              <AmountInput value={stActualCostIrr} onValueChange={setStActualCostIrr} className={inputCls} ariaLabel="هزینه واقعی دوره" placeholder="۰" />
            </label>
            <label className="flex flex-col gap-1 w-28">
              <span className="text-[11px] font-semibold">پیشرفت تجمعی٪</span>
              <input type="number" min={0} max={100} value={stCumPct} onChange={(e) => setStCumPct(e.target.value)} className={inputCls} />
            </label>
            <button type="submit" className={btnPrimaryCls}>ثبت صورت وضعیت جدید</button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">شماره</th>
                  <th className="py-2 px-2">تاریخ</th>
                  <th className="py-2 px-2 text-center">پیشرفت٪</th>
                  <th className="py-2 px-2 text-end">کارکرد دوره</th>
                  <th className="py-2 px-2 text-end">سپرده حسن انجام</th>
                  <th className="py-2 px-2 text-end">بیمه پیمانکار</th>
                  <th className="py-2 px-2 text-end">خالص قابل مطالبه</th>
                  <th className="py-2 px-2 text-center">وضعیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/60">
                {state.statements
                  .filter((s) => s.contractId === activeContract.id)
                  .map((s) => (
                    <tr key={s.id}>
                      <td className="py-2 px-2 font-mono font-semibold">{s.statementNumber}</td>
                      <td className="py-2 px-2 tabular-nums">{s.date}</td>
                      <td className="py-2 px-2 text-center tabular-nums">{toPersianDigits(s.cumulativePct)}٪</td>
                      <td className="py-2 px-2 text-end tabular-nums sensitive-money">{formatMoney(s.periodWorkIrr, currencyUnit, false)}</td>
                      <td className="py-2 px-2 text-end tabular-nums text-amber-700 dark:text-amber-400 sensitive-money">{formatMoney(s.retentionWithheldIrr, currencyUnit, false)}</td>
                      <td className="py-2 px-2 text-end tabular-nums text-amber-700 dark:text-amber-400 sensitive-money">{formatMoney(s.insuranceWithheldIrr, currencyUnit, false)}</td>
                      <td className="py-2 px-2 text-end tabular-nums font-bold text-emerald-700 dark:text-emerald-400 sensitive-money">{formatMoney(s.netPayableIrr, currencyUnit, false)}</td>
                      <td className="py-2 px-2 text-center">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const nextStatus = s.status === 'در انتظار تایید' ? 'تایید شده' : s.status === 'تایید شده' ? 'تسویه شده' : s.status;
                              onUpdate((prev) => ({
                                ...prev,
                                statements: prev.statements.map((it) => (it.id === s.id ? { ...it, status: nextStatus } : it)),
                              }));
                              onNotify(`وضعیت ${s.statementNumber} به «${nextStatus}» تغییر یافت.`);
                            }}
                            className={btnGhostCls}
                          >
                            {s.status}
                          </button>
                          <HoldToConfirmButton
                            label="حذف"
                            holdLabel="حذف..."
                            onConfirm={() => {
                              onUpdate((prev) => ({
                                ...prev,
                                statements: prev.statements.filter((it) => it.id !== s.id),
                              }));
                              onNotify(`صورت وضعیت ${s.statementNumber} حذف شد.`);
                            }}
                            className="px-2 py-1 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 2. SALES ORDERS & APPROVAL CARTABLE
 * ============================================================================ */
export const SalesOrdersAndCartablePanel: React.FC<SharedProps> = ({
  state,
  onUpdate,
  currencyUnit,
  parties,
  inventory,
  onNotify,
  onConvertOrderToInvoice,
  fiscalYear = '1404',
}) => {
  const fy = normalizeFiscalYearCode(fiscalYear);
  const [customer, setCustomer] = useState(parties[0]?.name ?? '');
  const [sku, setSku] = useState(inventory[0]?.sku ?? 'YRN-POY-150');
  const [qty, setQty] = useState('100');
  const [unitPrice, setUnitPrice] = useState('420000');

  const STAGES: SalesOrderStage[] = ['پیش‌فاکتور', 'سفارش فروش', 'حواله خروج', 'تبدیل به فاکتور'];

  const handleCreateOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const product = inventory.find((i) => i.sku === sku);
    const nQty = Math.max(1, Number(qty) || 1);
    const nPrice = Math.max(0, Number(unitPrice) || 0);
    const total = nQty * nPrice;
    const order: SalesOrderRecord = {
      id: `so-${Date.now()}`,
      orderNumber: `SO-${fy}-${101 + state.salesOrders.length}`,
      date: getTodayShamsi(),
      customerName: customer.trim() || 'مشتری عمومی',
      warehouse: product?.warehouse ?? 'انبار مرکزی FIFO',
      stage: 'سفارش فروش',
      approvalStatus: 'در انتظار',
      lines: [{ sku, productName: product?.name ?? sku, qty: nQty, unitPriceIrr: nPrice }],
      totalAmountIrr: total,
    };
    const approval: ApprovalItemRecord = {
      id: `ap-${Date.now()}`,
      module: 'سفارش فروش',
      refNumber: order.orderNumber,
      title: `تایید سفارش ${order.customerName}`,
      requestedBy: 'واحد فروش',
      date: order.date,
      amountIrr: total,
      status: 'در انتظار',
    };
    onUpdate((prev) => ({
      ...prev,
      salesOrders: [order, ...prev.salesOrders],
      approvals: [approval, ...prev.approvals],
    }));
    onNotify(`سفارش ${order.orderNumber} ثبت و به کارتابل تایید مدیر ارسال شد.`);
  };

  const advanceOrder = (order: SalesOrderRecord) => {
    if (order.approvalStatus === 'رد شده' || order.stage === 'رد شده') {
      onNotify(`سفارش ${order.orderNumber} در کارتابل رد شده و امکان پیشبرد آن وجود ندارد.`);
      return;
    }
    const idx = STAGES.indexOf(order.stage);
    if (idx < 0 || idx >= STAGES.length - 1) return;
    const nextStage = STAGES[idx + 1];
    if (nextStage === 'تبدیل به فاکتور' && onConvertOrderToInvoice) {
      onConvertOrderToInvoice(order);
      onUpdate((prev) => ({
        ...prev,
        salesOrders: prev.salesOrders.map((o) =>
          o.id === order.id ? { ...o, stage: nextStage, approvalStatus: 'تایید شده' } : o
        ),
        approvals: prev.approvals.map((a) =>
          a.refNumber === order.orderNumber ? { ...a, status: 'تایید شده' } : a
        ),
      }));
      return;
    }
    onUpdate((prev) => ({
      ...prev,
      salesOrders: prev.salesOrders.map((o) => (o.id === order.id ? { ...o, stage: nextStage } : o)),
    }));
    onNotify(`سفارش ${order.orderNumber} به مرحله «${nextStage}» منتقل شد.`);
  };

  const decideApproval = (item: ApprovalItemRecord, decision: 'تایید شده' | 'رد شده') => {
    onUpdate((prev) => ({
      ...prev,
      approvals: prev.approvals.map((a) => (a.id === item.id ? { ...a, status: decision } : a)),
      salesOrders:
        item.module === 'سفارش فروش'
          ? prev.salesOrders.map((o) =>
              o.orderNumber === item.refNumber
                ? {
                    ...o,
                    approvalStatus: decision,
                    stage: decision === 'رد شده' ? 'رد شده' : o.stage,
                  }
                : o
            )
          : prev.salesOrders,
    }));
    onNotify(`${item.refNumber} در کارتابل «${decision}» شد.`);
  };

  const pendingApprovals = state.approvals.filter((a) => a.status === 'در انتظار');

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[14px] font-bold">گردش سفارش فروش (پیش‌فاکتور تا فاکتور)</h3>
          <span className="text-[11.5px] text-light-on-surface-variant tabular-nums">
            {toPersianDigits(state.salesOrders.length)} سفارش ثبت‌شده
          </span>
        </div>

        <form onSubmit={handleCreateOrder} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">مشتری</span>
            <input value={customer} onChange={(e) => setCustomer(e.target.value)} list="so-parties" className={inputCls} />
            <datalist id="so-parties">
              {parties.map((p) => <option key={p.id} value={p.name} />)}
            </datalist>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">کالا</span>
            <select value={sku} onChange={(e) => setSku(e.target.value)} className={inputCls}>
              {inventory.map((it) => (
                <option key={it.id} value={it.sku}>{it.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">تعداد / مقدار</span>
            <input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">فی واحد (ریال)</span>
            <AmountInput value={unitPrice} onValueChange={setUnitPrice} className={inputCls} ariaLabel="فی واحد سفارش" />
          </label>
          <button type="submit" className={btnPrimaryCls}>ثبت سفارش فروش</button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[660px] text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">شماره سفارش</th>
                <th className="py-2 px-2">مشتری</th>
                <th className="py-2 px-2">تاریخ</th>
                <th className="py-2 px-2 text-end">جمع مبلغ</th>
                <th className="py-2 px-2 text-center">تایید مدیریت</th>
                <th className="py-2 px-2 text-center">مرحله جاری</th>
                <th className="py-2 px-2 text-center">اقدام</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60">
              {state.salesOrders.map((o) => (
                <tr key={o.id}>
                  <td className="py-2.5 px-2 font-mono font-semibold">{o.orderNumber}</td>
                  <td className="py-2.5 px-2">{o.customerName}</td>
                  <td className="py-2.5 px-2 tabular-nums">{o.date}</td>
                  <td className="py-2.5 px-2 text-end tabular-nums font-semibold sensitive-money">{formatMoney(o.totalAmountIrr, currencyUnit, false)}</td>
                  <td className="py-2.5 px-2 text-center text-[11.5px] font-semibold">{o.approvalStatus}</td>
                  <td className="py-2.5 px-2 text-center text-[11.5px]">{o.stage}</td>
                  <td className="py-2.5 px-2 text-center">
                    <div className="inline-flex items-center gap-1">
                      {o.stage !== 'تبدیل به فاکتور' && o.stage !== 'رد شده' ? (
                        <button type="button" onClick={() => advanceOrder(o)} className={btnGhostCls}>
                          مرحله بعد
                        </button>
                      ) : (
                        <span className="text-[11px] text-light-on-surface-variant">—</span>
                      )}
                      {o.stage !== 'تبدیل به فاکتور' && (
                        <HoldToConfirmButton
                          label="حذف"
                          holdLabel="حذف..."
                          onConfirm={() => {
                            onUpdate((prev) => ({
                              ...prev,
                              salesOrders: prev.salesOrders.filter((it) => it.id !== o.id),
                            }));
                            onNotify(`سفارش فروش ${o.orderNumber} حذف شد.`);
                          }}
                          className="px-2 py-1 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                        />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="pt-4 border-t border-light-outline-variant/60 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[14px] font-bold">کارتابل تاییدات مدیریت</h3>
          <span className="text-[11.5px] text-amber-700 dark:text-amber-400 font-semibold tabular-nums">
            {toPersianDigits(pendingApprovals.length)} مورد در انتظار بررسی
          </span>
        </div>

        <div className="divide-y divide-light-outline-variant/60">
          {state.approvals.length === 0 ? (
            <p className="py-6 text-center text-[12px] text-light-on-surface-variant">موردی در کارتابل تاییدات وجود ندارد.</p>
          ) : (
            state.approvals.map((a) => (
              <div key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-[12px]">
                <div className="min-w-0">
                  <div className="font-semibold text-light-on-surface dark:text-dark-on-surface">
                    {a.title}
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant mt-0.5 tabular-nums">
                    {a.module} · {a.refNumber} · درخواست‌کننده: {a.requestedBy} · {a.date}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-bold tabular-nums sensitive-money">{formatMoney(a.amountIrr, currencyUnit)}</span>
                  {a.status === 'در انتظار' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => decideApproval(a, 'تایید شده')}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-[11.5px] font-semibold cursor-pointer"
                      >
                        تایید
                      </button>
                      <button
                        type="button"
                        onClick={() => decideApproval(a, 'رد شده')}
                        className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-[11.5px] font-semibold cursor-pointer"
                      >
                        رد
                      </button>
                    </>
                  ) : (
                    <span className={`text-[11.5px] font-semibold ${a.status === 'تایید شده' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}`}>
                      {a.status}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. CONSIGNMENT INVOICES
 * ============================================================================ */
export const ConsignmentPanel: React.FC<SharedProps> = ({
  state,
  onUpdate,
  currencyUnit,
  parties,
  inventory,
  accountMapping,
  lockedPeriodUntilShamsi,
  accounts,
  onNotify,
  onPostJournal,
  onAdjustInventory,
  getNextDocNumber,
  fiscalYear = '1404',
}) => {
  const fy = normalizeFiscalYearCode(fiscalYear);
  const [direction, setDirection] = useState<'outgoing' | 'incoming'>('outgoing');
  const [partyName, setPartyName] = useState(parties[0]?.name ?? '');
  const [sku, setSku] = useState(inventory[0]?.sku ?? 'YRN-POY-150');
  const [deliveredQty, setDeliveredQty] = useState('200');
  const [unitPrice, setUnitPrice] = useState('450000');
  const [commissionPct, setCommissionPct] = useState('5');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const product = inventory.find((i) => i.sku === sku);
    const rec: ConsignmentRecord = {
      id: `cs-${Date.now()}`,
      docNumber: `CNG-${fy}-${String(state.consignments.length + 1).padStart(2, '0')}`,
      direction,
      partyName: partyName.trim() || 'طرف حساب',
      sku,
      productName: product?.name ?? sku,
      date: getTodayShamsi(),
      deliveredQty: Math.max(1, Number(deliveredQty) || 1),
      soldQty: 0,
      returnedQty: 0,
      unitPriceIrr: Math.max(0, Number(unitPrice) || 0),
      commissionPct: Math.max(0, Number(commissionPct) || 0),
      status: 'باز',
    };
    onUpdate((prev) => ({ ...prev, consignments: [rec, ...prev.consignments] }));
    onNotify(`حواله امانی ${rec.docNumber} ثبت شد.`);
  };

  const adjustConsignment = (id: string, field: 'soldQty' | 'returnedQty', delta: number) => {
    const target = state.consignments.find((c) => c.id === id);
    if (!target) return;
    const other = field === 'soldQty' ? target.returnedQty : target.soldQty;
    const nextVal = Math.max(0, Math.min(target.deliveredQty - other, target[field] + delta));
    const appliedDelta = nextVal - target[field];
    if (appliedDelta === 0) return;

    // Validate and build settlement journal BEFORE mutating consignment qty or inventory
    let entry: JournalEntry | null = null;
    if (field === 'soldQty' && appliedDelta > 0 && onPostJournal && getNextDocNumber) {
      try {
        entry = buildConsignmentSettlementJournal({
          rec: target,
          settleQty: appliedDelta,
          docNumber: getNextDocNumber(),
          accountMapping,
          lockedPeriodUntilShamsi,
          accounts,
        });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'ثبت سند تسویه امانی در دوره جاری مجاز نیست.');
        return;
      }
    }

    onUpdate((prev) => ({
      ...prev,
      consignments: prev.consignments.map((c) => {
        if (c.id !== id) return c;
        const rem = c.deliveredQty - (nextVal + other);
        const status: ConsignmentRecord['status'] =
          rem === 0 ? 'تسویه شده' : nextVal + other > 0 ? 'تسویه جزئی' : 'باز';
        return { ...c, [field]: nextVal, status };
      }),
    }));

    if (field === 'soldQty' && appliedDelta > 0) {
      if (entry && onPostJournal) {
        onPostJournal(entry);
      }
      if (onAdjustInventory && target.direction === 'outgoing') {
        onAdjustInventory([
          {
            sku: target.sku,
            deltaQty: -appliedDelta,
            reason: `تسویه فروش امانی ${target.docNumber}`,
            refDoc: target.docNumber,
          },
        ]);
      }
      onNotify(`فروش امانی ${target.docNumber} (${toPersianDigits(appliedDelta)} عدد) با سند حسابداری ثبت شد.`);
    } else if (field === 'returnedQty' && appliedDelta > 0 && onAdjustInventory) {
      const sign = target.direction === 'outgoing' ? 1 : -1;
      onAdjustInventory([
        {
          sku: target.sku,
          deltaQty: sign * appliedDelta,
          reason: `برگشت امانی ${target.docNumber}`,
          refDoc: target.docNumber,
        },
      ]);
      onNotify(`برگشت امانی ${target.docNumber} در موجودی انبار اعمال شد.`);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">نوع امانی</span>
          <select value={direction} onChange={(e) => setDirection(e.target.value as 'outgoing' | 'incoming')} className={inputCls}>
            <option value="outgoing">امانی خروجی (نزد مشتری)</option>
            <option value="incoming">امانی ورودی (نزد ما)</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">طرف حساب</span>
          <input value={partyName} onChange={(e) => setPartyName(e.target.value)} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">کالا</span>
          <select value={sku} onChange={(e) => setSku(e.target.value)} className={inputCls}>
            {inventory.map((it) => <option key={it.id} value={it.sku}>{it.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">مقدار تحویلی</span>
          <input type="number" min={1} value={deliveredQty} onChange={(e) => setDeliveredQty(e.target.value)} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">فی / کارمزد٪</span>
          <div className="flex gap-1.5">
            <AmountInput value={unitPrice} onValueChange={setUnitPrice} className={`${inputCls} w-full`} ariaLabel="فی واحد امانی" />
            <input type="number" min={0} max={50} value={commissionPct} onChange={(e) => setCommissionPct(e.target.value)} className={`${inputCls} w-16`} />
          </div>
        </label>
        <button type="submit" className={btnPrimaryCls}>ثبت سند امانی</button>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-right border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
              <th className="py-2 px-2">سند</th>
              <th className="py-2 px-2">نوع</th>
              <th className="py-2 px-2">طرف حساب</th>
              <th className="py-2 px-2">کالا</th>
              <th className="py-2 px-2 text-center">تحویلی / فروخته‌شده / برگشتی / مانده</th>
              <th className="py-2 px-2 text-end">خالص تسویه</th>
              <th className="py-2 px-2 text-center">ثبت سریع</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant/60">
            {state.consignments.map((c) => {
              const s = computeConsignmentSummary(c);
              return (
                <tr key={c.id}>
                  <td className="py-2.5 px-2 font-mono font-semibold">{c.docNumber}</td>
                  <td className="py-2.5 px-2">{c.direction === 'outgoing' ? 'خروجی' : 'ورودی'}</td>
                  <td className="py-2.5 px-2">{c.partyName}</td>
                  <td className="py-2.5 px-2">{c.productName}</td>
                  <td className="py-2.5 px-2 text-center tabular-nums">
                    {toPersianDigits(c.deliveredQty)} / {toPersianDigits(c.soldQty)} / {toPersianDigits(c.returnedQty)} / <strong>{toPersianDigits(s.remainingQty)}</strong>
                  </td>
                  <td className="py-2.5 px-2 text-end tabular-nums font-semibold sensitive-money text-emerald-700 dark:text-emerald-400">
                    {formatMoney(s.netSettleIrr, currencyUnit, false)}
                  </td>
                  <td className="py-2.5 px-2 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => adjustConsignment(c.id, 'soldQty', 10)} className={btnGhostCls}>+۱۰ فروش</button>
                      <button type="button" onClick={() => adjustConsignment(c.id, 'returnedQty', 10)} className={btnGhostCls}>+۱۰ برگشت</button>
                      <HoldToConfirmButton
                        label="حذف"
                        holdLabel="حذف..."
                        onConfirm={() => {
                          onUpdate((prev) => ({
                            ...prev,
                            consignments: prev.consignments.filter((it) => it.id !== c.id),
                          }));
                          onNotify(`برگه امانی ${c.docNumber} حذف شد.`);
                        }}
                        className="px-2 py-1 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
