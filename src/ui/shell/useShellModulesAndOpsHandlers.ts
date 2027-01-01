import type { AccountingAppState } from '../../hooks/useAccountingApp';
import {
  applyManualInventoryMovementAndFifo,
  buildBankReconciliationAdjustmentJournal,
  buildDyeLotReworkJournal,
  buildInstallmentReceiptJournal,
  buildLoanInstallmentJournal,
  buildPayrollRunJournal,
  buildPettyCashJournal,
  buildRecurringVoucherJournal,
  buildSubcontractFeeJournal,
  clearImportDossierToFifo,
  computeFiscalYearClosing,
  executeBomProductionRun,
  reconcileInventoryValuesFromFifo,
  upgradeLegacySingleLineJournals,
} from '../../core/domain/accountingCore';
import {
  generateNextInvoiceNumber,
  getTodayShamsi,
  toPersianDigits,
} from '../../core/domain/accountingData';
import type {
  AccountNode,
  BankLoanRecord,
  BankTransaction,
  BomFormulaRecord,
  CompanySettings,
  CostCenterRecord,
  DyeLotRecord,
  EmployeeRecord,
  FixedAsset,
  ImportDossier,
  InstallmentPlanRecord,
  InvoiceRecord,
  JournalEntry,
  PettyCashFund,
  RecurringVoucherRule,
  SubcontractJob,
  WarehouseMovement,
  WarehouseSlipRecord,
} from '../../core/domain/types';
import { generateNextDocNumber, type UndoPayload } from '../../core/services/appHelpers';
import {
  playAudioCue,
  resolvePayrollStatutoryTable,
} from '../../core/services/enterpriseEngines';
import type { SalesOrderRecord } from '../../core/services/enterprisePlusStore';
import { STORAGE_KEYS } from '../../core/storage/localStorage';
import { upsertCollectionByKey } from './shellSharedHelpers';

export function useShellModulesAndOpsHandlers(app: AccountingAppState) {
  const {
    accounts,
    appendAudit,
    assertCanMutate,
    audioEnabled,
    bankLoans,
    bankTxs,
    bomFormulas,
    cheques,
    company,
    costCenters,
    dyeLots,
    employees,
    fifoLayers,
    handleCreateSnapshot,
    importDossiers,
    installments,
    inventory,
    invoiceSettings,
    invoices,
    issueInvoiceWithAccounting,
    journals,
    movements,
    pettyCash,
    recordOfflineMutationAndBroadcast,
    recurringVouchers,
    setAccounts,
    setAssets,
    setBankLoans,
    setBankTxs,
    setBomFormulas,
    setCompany,
    setCostCenters,
    setDyeLots,
    setEmployees,
    setFifoLayers,
    setImportDossiers,
    setInstallments,
    setInventory,
    setJournals,
    setMovements,
    setPettyCash,
    setRecurringVouchers,
    setSubcontractJobs,
    setWarehouseSlips,
    showToast,
    subcontractJobs,
    warehouseSlips,
  } = app;

  // ── ExtraModules (Accounts, Employees, Payroll, Cost Centers, Commercial, Audit) ──
  const onAddAccount = (node: AccountNode) => {
    if (!assertCanMutate('manage_settings')) return;
    if (accounts.some((a) => a.code.trim() === node.code.trim())) {
      playAudioCue('warning', audioEnabled);
      showToast(`کد حساب ${node.code} قبلاً ثبت شده است.`);
      return;
    }
    setAccounts((prev) => [...prev, node]);
    appendAudit('تعریف حساب جدید', 'کدینگ حساب‌ها', `${node.code} - ${node.title}`);
    playAudioCue('success', audioEnabled);
    showToast(`حساب «${node.title}» به کدینگ اضافه شد.`);
  };

  const onUpdateAccount = (oldCode: string, next: AccountNode) => {
    if (!assertCanMutate('manage_settings')) return;
    if (
      oldCode.trim() !== next.code.trim() &&
      accounts.some((a) => a.code.trim() === next.code.trim())
    ) {
      playAudioCue('warning', audioEnabled);
      showToast(`کد حساب جدید ${next.code} تکراری است.`);
      return;
    }
    setAccounts((prev) => prev.map((a) => (a.code === oldCode ? { ...a, ...next } : a)));
    appendAudit('ویرایش سرفصل کدینگ حساب', 'کدینگ حساب‌ها', `${oldCode} → ${next.code} (${next.title})`);
    playAudioCue('success', audioEnabled);
    showToast(`سرفصل «${next.title}» به‌روزرسانی شد.`);
  };

  const onDeleteAccount = (code: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = accounts.find((a) => a.code === code);
    if (!target) return;
    const usedInJournals = journals.some(
      (j) =>
        j.accountCode === code ||
        (j.lineItems ?? []).some((li) => li.accountCode === code)
    );
    if (usedInJournals) {
      playAudioCue('warning', audioEnabled);
      showToast(`حساب ${code} در اسناد حسابداری گردش دارد و قابل حذف نیست.`);
      return;
    }
    setAccounts((prev) => prev.filter((a) => a.code !== code));
    appendAudit('حذف سرفصل کدینگ حساب', 'کدینگ حساب‌ها', `${code} - ${target.title}`);
    playAudioCue('success', audioEnabled);
    showToast(`سرفصل «${target.title}» از کدینگ حذف شد.`);
  };

  const onBulkImportAccounts = (nodes: AccountNode[]) => {
    if (!assertCanMutate('manage_settings')) return;
    let added = 0;
    let updated = 0;
    setAccounts((prev) => {
      const next = [...prev];
      for (const inc of nodes) {
        const k = inc.code.trim();
        const idx = next.findIndex((a) => a.code.trim() === k);
        if (idx >= 0) {
          next[idx] = { ...next[idx], ...inc };
          updated += 1;
        } else {
          next.push(inc);
          added += 1;
        }
      }
      return next;
    });
    appendAudit(
      'ورود گروهی اکسل کدینگ حساب‌ها',
      'کدینگ حساب‌ها',
      `${toPersianDigits(added)} جدید، ${toPersianDigits(updated)} به‌روزرسانی`
    );
    playAudioCue('success', audioEnabled);
    showToast(
      `${toPersianDigits(added)} سرفصل جدید اضافه و ${toPersianDigits(updated)} سرفصل به‌روزرسانی شد.`
    );
  };

  const onAddEmployee = (emp: EmployeeRecord) => {
    if (!assertCanMutate('manage_settings')) return;
    setEmployees((prev) => [...prev, emp]);
    appendAudit('استخدام / تعریف پرسنل', 'حقوق و دستمزد', emp.fullName);
    playAudioCue('success', audioEnabled);
    showToast(`پرسنل جدید «${emp.fullName}» ثبت شد.`);
  };

  const onUpdateEmployee = (emp: EmployeeRecord) => {
    if (!assertCanMutate('manage_settings')) return;
    setEmployees((prev) => prev.map((e) => (e.id === emp.id ? emp : e)));
    appendAudit('ویرایش پرونده پرسنل', 'حقوق و دستمزد', `${emp.personnelCode} — ${emp.fullName}`);
    playAudioCue('success', audioEnabled);
    showToast(`اطلاعات پرسنل «${emp.fullName}» به‌روزرسانی شد.`);
  };

  const onDeleteEmployee = (id: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = employees.find((e) => e.id === id);
    if (!target) return;
    setEmployees((prev) => prev.filter((e) => e.id !== id));
    appendAudit('حذف پرسنل', 'حقوق و دستمزد', `${target.personnelCode} — ${target.fullName}`);
    playAudioCue('success', audioEnabled);
    showToast(`پرسنل «${target.fullName}» حذف شد.`);
  };

  const onBulkImportEmployees = (emps: EmployeeRecord[]) => {
    if (!assertCanMutate('manage_settings')) return;
    let added = 0;
    let updated = 0;
    setEmployees((prev) => {
      const res = upsertCollectionByKey(prev, emps, (e) => e.personnelCode, {
        prependNew: false,
        preserveExistingId: true,
      });
      added = res.added;
      updated = res.updated;
      return res.nextList;
    });
    appendAudit(
      'ورود گروهی اکسل پرسنل',
      'حقوق و دستمزد',
      `${toPersianDigits(added)} جدید، ${toPersianDigits(updated)} به‌روزرسانی`
    );
    playAudioCue('success', audioEnabled);
    showToast(
      `${toPersianDigits(added)} پرسنل جدید و ${toPersianDigits(updated)} به‌روزرسانی از اکسل ثبت شد.`
    );
  };

  const onUpdatePayrollStatutory = ({
    year,
    overrides,
  }: {
    year: number;
    overrides: CompanySettings['payrollStatutoryOverrides'];
  }) => {
    if (!assertCanMutate('manage_settings')) return;
    setCompany((prev) => ({
      ...prev,
      payrollStatutoryYear: year,
      payrollStatutoryOverrides: overrides,
    }));
  };

  const onPostPayrollRun = () => {
    if (!assertCanMutate('finalize_voucher')) return;
    const activeYear = company.payrollStatutoryYear ?? 1404;
    const statutoryTable = resolvePayrollStatutoryTable(
      activeYear,
      undefined,
      company.payrollStatutoryOverrides
    );
    let payJournal: JournalEntry | null;
    try {
      payJournal = buildPayrollRunJournal({
        employees,
        docNumber: generateNextDocNumber(journals),
        date: getTodayShamsi(),
        statutoryTable,
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'خطا در صدور سند حقوق و دستمزد.');
      return;
    }
    if (!payJournal) {
      showToast('پرسنل فعالی برای صدور سند حقوق یافت نشد.');
      return;
    }
    setJournals((prev) => [payJournal, ...prev]);
    appendAudit(
      'صدور سند حقوق و دستمزد',
      'حقوق و دستمزد',
      `${payJournal.docNumber} — ${payJournal.debit.toLocaleString('en-US')} ریال`
    );
    playAudioCue('success', audioEnabled);
    showToast(`سند حقوق و بیمه ${payJournal.docNumber} در دفتر روزنامه ثبت شد.`);
  };

  const onAddCostCenter = (cc: CostCenterRecord) => {
    if (!assertCanMutate('manage_settings')) return;
    setCostCenters((prev) => [...prev, cc]);
    appendAudit('تعریف مرکز هزینه', 'مراکز هزینه و بودجه', `${cc.code} — ${cc.name}`);
    playAudioCue('success', audioEnabled);
    showToast(`مرکز هزینه «${cc.name}» ثبت شد.`);
  };

  const onBulkImportCostCenters = (ccs: CostCenterRecord[]) => {
    if (!assertCanMutate('manage_settings')) return;
    let added = 0;
    let updated = 0;
    setCostCenters((prev) => {
      const res = upsertCollectionByKey(prev, ccs, (c) => c.code, {
        prependNew: false,
        preserveExistingId: true,
      });
      added = res.added;
      updated = res.updated;
      return res.nextList;
    });
    appendAudit(
      'ورود گروهی اکسل مراکز هزینه',
      'مراکز هزینه و بودجه',
      `${toPersianDigits(added)} جدید، ${toPersianDigits(updated)} به‌روزرسانی`
    );
    playAudioCue('success', audioEnabled);
    showToast(
      `${toPersianDigits(added)} مرکز هزینه جدید و ${toPersianDigits(updated)} به‌روزرسانی ثبت شد.`
    );
  };

  const onUpdateCostCenter = (cc: CostCenterRecord) => {
    if (!assertCanMutate('manage_settings')) return;
    setCostCenters((prev) => prev.map((item) => (item.id === cc.id ? cc : item)));
    appendAudit('ویرایش مرکز هزینه', 'مراکز هزینه و بودجه', `${cc.code} — ${cc.name}`);
    playAudioCue('success', audioEnabled);
    showToast(`مرکز هزینه «${cc.name}» به‌روزرسانی شد.`);
  };

  const onDeleteCostCenter = (id: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = costCenters.find((c) => c.id === id);
    if (!target) return;
    const normCcCode = target.code.trim().toLowerCase();
    const normCcName = target.name.trim().toLowerCase();
    const hasCostCenterMatch = (val?: string) => {
      if (!val) return false;
      const norm = val.trim().toLowerCase();
      return norm === target.id.toLowerCase() || norm === normCcCode || norm === normCcName;
    };
    const hasJournals = journals.some(
      (j) =>
        hasCostCenterMatch(j.costCenter) ||
        (j.lineItems ?? []).some((li) => hasCostCenterMatch(li.costCenter))
    );
    if (hasJournals) {
      playAudioCue('warning', audioEnabled);
      showToast(
        `مرکز هزینه «${target.name}» به اسناد حسابداری متصل است و قابل حذف نیست؛ وضعیت آن را به «بسته» تغییر دهید.`
      );
      return;
    }
    setCostCenters((prev) => prev.filter((item) => item.id !== id));
    appendAudit('حذف مرکز هزینه', 'مراکز هزینه و بودجه', `${target.code} — ${target.name}`);
    showToast(`مرکز هزینه «${target.name}» حذف شد.`);
    playAudioCue('click', audioEnabled);
  };

  const onAddImportDossier = (dossier: ImportDossier) => {
    if (!assertCanMutate('edit_inventory')) return;
    setImportDossiers((prev) => [dossier, ...prev]);
    appendAudit('ثبت پرونده کوتاژ گمرکی', 'بازرگانی', dossier.cotageNumber);
    playAudioCue('success', audioEnabled);
    showToast(`پرونده وارداتی ${dossier.cotageNumber} ثبت شد.`);
  };

  const onDeleteImportDossier = (id: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = importDossiers.find((d) => d.id === id);
    if (!target) return;
    if (target.status === 'ترخیص شده') {
      playAudioCue('warning', audioEnabled);
      showToast('پرونده ترخیص‌شده دارای لایه FIFO است و قابل حذف نیست.');
      return;
    }
    setImportDossiers((prev) => prev.filter((d) => d.id !== id));
    appendAudit('حذف پرونده کوتاژ گمرکی', 'بازرگانی', target.cotageNumber);
    playAudioCue('success', audioEnabled);
    showToast(`پرونده کوتاژ ${target.cotageNumber} حذف شد.`);
  };

  const onBulkImportDossiers = (dossiers: ImportDossier[]) => {
    if (!assertCanMutate('edit_inventory')) return;
    setImportDossiers((prev) => [...dossiers, ...prev]);
    appendAudit(
      'ورود گروهی اکسل کوتاژها',
      'بازرگانی',
      `${toPersianDigits(dossiers.length)} پرونده کوتاژ`
    );
    playAudioCue('success', audioEnabled);
    showToast(`${toPersianDigits(dossiers.length)} پرونده کوتاژ گمرکی از اکسل ثبت شد.`);
  };

  const onClearImportDossier = ({
    dossierId,
    exchangeRateIrr,
    freightIrr,
    targetWarehouse,
    sku,
    productName,
    unit,
    qty,
  }: {
    dossierId: string;
    exchangeRateIrr: number;
    freightIrr: number;
    targetWarehouse: string;
    sku: string;
    productName: string;
    unit: string;
    qty: number;
  }) => {
    if (!assertCanMutate('edit_inventory')) return;
    const target = importDossiers.find((d) => d.id === dossierId);
    if (!target || target.status === 'ترخیص شده') return;
    const undoSnap: UndoPayload = {
      label: `ترخیص کوتاژ ${target.cotageNumber}`,
      journals,
      invoices,
      cheques,
      inventory,
      movements,
      fifoLayers,
    };
    const docNum = generateNextDocNumber(journals);
    let res: ReturnType<typeof clearImportDossierToFifo>;
    try {
      res = clearImportDossierToFifo({
        dossier: target,
        exchangeRateIrr,
        freightIrr,
        targetWarehouse,
        sku,
        productName,
        unit,
        qty,
        inventory,
        fifoLayers,
        docNumber: docNum,
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'ترخیص کوتاژ در دوره جاری مجاز نیست.');
      return;
    }
    setImportDossiers((prev) =>
      prev.map((d) => (d.id === dossierId ? res.updatedDossier : d))
    );
    setInventory(res.nextInventory);
    setFifoLayers(res.nextFifoLayers);
    setMovements((prev) => [res.movement, ...prev]);
    const nextJ = [res.journal, ...journals];
    setJournals(nextJ);
    appendAudit(
      'ترخیص کوتاژ گمرکی و ورود FIFO',
      'بازرگانی',
      `${target.cotageNumber} · سند ${res.journal.docNumber} · ${toPersianDigits(qty)} ${unit}`
    );
    recordOfflineMutationAndBroadcast(
      'inventory',
      `ترخیص کوتاژ ${target.cotageNumber}`,
      `${toPersianDigits(qty)} ${unit} — ${productName}`,
      STORAGE_KEYS.inventory,
      res.nextInventory
    );
    playAudioCue('success', audioEnabled);
    showToast(
      `کوتاژ ${target.cotageNumber} ترخیص شد؛ لایه FIFO ثبت و سند ${res.journal.docNumber} صادر گردید.`,
      undoSnap
    );
  };

  const onAddSubcontractJob = (job: SubcontractJob) => {
    if (!assertCanMutate('edit_inventory')) return;
    setSubcontractJobs((prev) => [job, ...prev]);
    appendAudit('ثبت سفارش برون‌سپاری کارمزدی', 'بازرگانی', `${job.orderNumber} — ${job.contractorName}`);
    playAudioCue('success', audioEnabled);
    showToast(`سفارش کارمزدی ${job.orderNumber} ثبت شد.`);
  };

  const onUpdateSubcontractStatus = (id: string, status: SubcontractJob['status']) => {
    if (!assertCanMutate('edit_inventory')) return;
    setSubcontractJobs((prev) => prev.map((j) => (j.id === id ? { ...j, status } : j)));
    showToast(`وضعیت سفارش کارمزدی به «${status}» تغییر یافت.`);
  };

  const onDeleteSubcontractJob = (id: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = subcontractJobs.find((j) => j.id === id);
    if (!target) return;
    if (target.journalDocNumber) {
      playAudioCue('warning', audioEnabled);
      showToast('سفارش دارای سند کارمزد صادرشده قابل حذف نیست.');
      return;
    }
    setSubcontractJobs((prev) => prev.filter((j) => j.id !== id));
    appendAudit('حذف سفارش کارمزدی', 'بازرگانی', target.orderNumber);
    playAudioCue('success', audioEnabled);
    showToast(`سفارش کارمزدی ${target.orderNumber} حذف شد.`);
  };

  const onPostSubcontractFee = (id: string) => {
    if (!assertCanMutate('create_voucher')) return;
    const target = subcontractJobs.find((j) => j.id === id);
    if (!target || target.journalDocNumber) return;
    const docNumber = generateNextDocNumber(journals);
    let j: JournalEntry;
    try {
      j = buildSubcontractFeeJournal({
        job: target,
        docNumber,
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'ثبت سند کارمزد برون‌سپاری مجاز نیست.');
      return;
    }
    setJournals((prev) => [j, ...prev]);
    setSubcontractJobs((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, journalDocNumber: docNumber, status: 'تکمیل‌شده' } : item
      )
    );
    appendAudit(
      'صدور سند کارمزد برون‌سپاری',
      'بازرگانی',
      `${target.orderNumber} · ${docNumber} · ${j.debit.toLocaleString('en-US')} ریال`
    );
    playAudioCue('success', audioEnabled);
    showToast(`سند کارمزد سفارش ${target.orderNumber} با شماره ${docNumber} صادر شد.`);
  };

  const onUpgradeSingleLineJournals = () => {
    if (!assertCanMutate('finalize_voucher')) return;
    const undoSnap: UndoPayload = { label: 'دوطرفه کردن اسناد تک‌خطی', journals, invoices, cheques };
    const { nextJournals, upgradedCount } = upgradeLegacySingleLineJournals(journals);
    if (upgradedCount === 0) {
      showToast('سند تک‌خطی بدون آرتیکل مقابل یافت نشد.');
      return;
    }
    setJournals(nextJournals);
    appendAudit(
      'اصلاح خودکار اسناد تک‌خطی',
      'حسابرسی و کنترل داخلی',
      `${toPersianDigits(upgradedCount)} سند به دوطرفه متوازن ارتقا یافت.`
    );
    playAudioCue('success', audioEnabled);
    showToast(`${toPersianDigits(upgradedCount)} سند تک‌خطی به سند دوطرفه متوازن ارتقا یافت.`, undoSnap);
  };

  const onSyncFifoValues = () => {
    if (!assertCanMutate('edit_inventory')) return;
    const undoSnap: UndoPayload = {
      label: 'همگام‌سازی ارزش FIFO',
      journals,
      invoices,
      cheques,
      inventory,
      movements,
      fifoLayers,
    };
    const { nextInventory, repairedCount } = reconcileInventoryValuesFromFifo(inventory, fifoLayers);
    if (repairedCount === 0) {
      showToast('تمام کالاها با لایه‌های FIFO منطبق هستند.');
      return;
    }
    setInventory(nextInventory);
    appendAudit(
      'همگام‌سازی ارزش انبار با لایه‌های FIFO',
      'حسابرسی و کنترل داخلی',
      `${toPersianDigits(repairedCount)} کالا تراز شد.`
    );
    playAudioCue('success', audioEnabled);
    showToast(`ارزش ${toPersianDigits(repairedCount)} کالا با لایه‌های FIFO همگام‌سازی شد.`, undoSnap);
  };

  // ── EnterpriseSuite ──
  const onPostEnterpriseJournal = (entry: JournalEntry) => {
    if (!assertCanMutate('create_voucher')) return;
    setJournals((prev) => [entry, ...prev]);
    recordOfflineMutationAndBroadcast(
      'journals',
      `سند خودکار (${entry.costCenter ?? 'سازمانی'})`,
      entry.docNumber,
      STORAGE_KEYS.journals,
      [entry, ...journals]
    );
    appendAudit(`ثبت سند ${entry.costCenter ?? 'سازمانی'}`, 'دفتر روزنامه', entry.description);
    playAudioCue('success', audioEnabled);
  };

  const onAdjustEnterpriseInventory = (
    deltas: { sku: string; deltaQty: number; reason: string; refDoc: string }[]
  ) => {
    if (!assertCanMutate('edit_inventory')) return;
    if (deltas.length === 0) return;
    const costingMethod = company.inventoryCostingMethod ?? 'fifo';
    const workingInv = inventory.map((it) => ({ ...it }));
    let workingLayers = fifoLayers.map((l) => ({ ...l }));
    const newMovs: WarehouseMovement[] = [];
    try {
      for (const d of deltas) {
        if (!d.deltaQty) continue;
        const idx = workingInv.findIndex((item) => item.sku === d.sku);
        if (idx < 0) continue;
        const res = applyManualInventoryMovementAndFifo({
          item: workingInv[idx],
          type: d.deltaQty >= 0 ? 'ورود' : 'خروج',
          qty: Math.abs(d.deltaQty),
          unitCost: workingInv[idx].fifoUnitCost,
          referenceDoc: d.refDoc,
          date: getTodayShamsi(),
          fifoLayers: workingLayers,
          costingMethod,
          lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
        });
        workingInv[idx] = res.updatedItem;
        workingLayers = res.nextFifoLayers;
        newMovs.push(res.movement);
      }
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'تعدیل موجودی انبار مجاز نیست.');
      return;
    }
    setInventory(workingInv);
    setFifoLayers(workingLayers);
    if (newMovs.length > 0) {
      setMovements((prev) => [...newMovs, ...prev]);
    }
    appendAudit(
      'تعدیل خودکار انبار',
      'انبار FIFO',
      deltas.map((d) => `${d.sku}: ${d.deltaQty > 0 ? '+' : ''}${d.deltaQty}`).join(' · ')
    );
  };

  const onUpdateEnterpriseAsset = (assetCode: string, patch: Partial<FixedAsset>) => {
    if (!assertCanMutate('create_voucher')) return;
    setAssets((prev) => prev.map((a) => (a.code === assetCode ? { ...a, ...patch } : a)));
    appendAudit('به‌روزرسانی دارایی ثابت', 'اموال و دارایی', `پلاک ${assetCode}`);
  };

  const onConvertOrderToInvoice = (order: SalesOrderRecord) => {
    const nextNum = generateNextInvoiceNumber(
      invoiceSettings.invoicePrefix,
      invoiceSettings.nextInvoiceSeq
    );
    const invItems = order.lines.map((ln, idx) => {
      const invItem = inventory.find((it) => it.sku === ln.sku);
      const gross = Math.round(ln.qty * ln.unitPriceIrr);
      return {
        id: `it-so-${Date.now()}-${idx}`,
        sku: ln.sku,
        productName: ln.productName,
        quantity: ln.qty,
        unit: invItem?.unit ?? 'کیلوگرم',
        unitPrice: ln.unitPriceIrr,
        discountPct: ln.discountPct ?? 0,
        vatPct: 0,
        lineTotal: gross,
      };
    });
    const total = invItems.reduce((s, it) => s + it.lineTotal, 0);
    const newInvoice: InvoiceRecord = {
      id: `inv-so-${Date.now()}`,
      invoiceNumber: nextNum,
      invoiceType: 'sale',
      warehouse: order.warehouse || 'انبار مرکزی FIFO',
      date: getTodayShamsi(),
      dueDate: getTodayShamsi(),
      partyName: order.customerName,
      currencyCode: 'IRR',
      exchangeRate: 1,
      subtotal: total,
      discountAmount: 0,
      vatAmount: 0,
      amount: total,
      paidAmount: 0,
      creditAmount: total,
      status: 'تایید شده',
      daysOverdue: 0,
      paymentTerms: 'اعتباری (تبدیل از سفارش فروش)',
      items: invItems,
      notes: `تبدیل‌شده از سفارش فروش ${order.orderNumber}`,
    };
    issueInvoiceWithAccounting(
      newInvoice,
      `سفارش ${order.orderNumber} به فاکتور فروش ${nextNum} تبدیل و سند و کسر موجودی اعمال شد.`
    );
  };

  // ── OperationsWorkspaces (Petty Cash, Recurring, Loans, Fiscal Year, Dye Lots, Slips, BOM, Installments) ──
  const onAddPettyCash = (fund: PettyCashFund) => {
    if (!assertCanMutate('manage_treasury')) return;
    setPettyCash((prev) => [fund, ...prev]);
    playAudioCue('success', audioEnabled);
    showToast(`تنخواه «${fund.title}» ایجاد شد.`);
  };

  const onUpdatePettyCash = (fund: PettyCashFund) => {
    if (!assertCanMutate('manage_treasury')) return;
    setPettyCash((prev) => prev.map((pc) => (pc.id === fund.id ? fund : pc)));
    appendAudit('ویرایش صندوق تنخواه‌گردان', 'خزانه', fund.title);
    playAudioCue('success', audioEnabled);
    showToast(`تنخواه «${fund.title}» به‌روزرسانی شد.`);
  };

  const onDeletePettyCash = (id: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = pettyCash.find((pc) => pc.id === id);
    if (!target) return;
    setPettyCash((prev) => prev.filter((pc) => pc.id !== id));
    appendAudit('حذف صندوق تنخواه‌گردان', 'خزانه', target.title);
    playAudioCue('success', audioEnabled);
    showToast(`صندوق تنخواه «${target.title}» حذف شد.`);
  };

  const onReplenishOrSpendPettyCash = (id: string, deltaIrr: number, reason: string) => {
    if (!assertCanMutate('manage_treasury')) return;
    const targetPc = pettyCash.find((pc) => pc.id === id);
    const undoSnap: UndoPayload = { label: 'عملیات تنخواه‌گردان', journals, invoices, cheques };
    const docNum = generateNextDocNumber(journals);
    let pcJournal: JournalEntry;
    try {
      pcJournal = buildPettyCashJournal({
        fundTitle: targetPc?.title ?? 'تنخواه مرکزی',
        deltaIrr,
        reason,
        docNumber: docNum,
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'ثبت عملیات تنخواه‌گردان مجاز نیست.');
      return;
    }
    setPettyCash((prev) =>
      prev.map((pc) =>
        pc.id === id
          ? {
              ...pc,
              balanceIrr: Math.max(0, Math.min(pc.ceilingIrr, pc.balanceIrr + deltaIrr)),
              lastReplenished: deltaIrr > 0 ? getTodayShamsi() : pc.lastReplenished,
            }
          : pc
      )
    );
    setJournals((prev) => [pcJournal, ...prev]);
    appendAudit('عملیات تنخواه', 'خزانه', `${targetPc?.title ?? 'تنخواه'} · سند ${docNum}`);
    playAudioCue('success', audioEnabled);
    showToast(`عملیات تنخواه ثبت و سند دوطرفه ${docNum} صادر شد.`, undoSnap);
  };

  const onAddRecurringVoucher = (rule: RecurringVoucherRule) => {
    if (!assertCanMutate('create_voucher')) return;
    setRecurringVouchers((prev) => [rule, ...prev]);
    playAudioCue('success', audioEnabled);
    showToast(`سند تکرارشونده «${rule.title}» ذخیره شد.`);
  };

  const onUpdateRecurringVoucher = (rule: RecurringVoucherRule) => {
    if (!assertCanMutate('create_voucher')) return;
    setRecurringVouchers((prev) => prev.map((r) => (r.id === rule.id ? rule : r)));
    appendAudit('ویرایش سند تکرارشونده', 'اسناد', rule.title);
    playAudioCue('success', audioEnabled);
    showToast(`سند تکرارشونده «${rule.title}» به‌روزرسانی شد.`);
  };

  const onDeleteRecurringVoucher = (id: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = recurringVouchers.find((r) => r.id === id);
    if (!target) return;
    setRecurringVouchers((prev) => prev.filter((r) => r.id !== id));
    appendAudit('حذف سند تکرارشونده', 'اسناد', target.title);
    playAudioCue('success', audioEnabled);
    showToast(`سند تکرارشونده «${target.title}» حذف شد.`);
  };

  const onToggleRecurringActive = (id: string) => {
    if (!assertCanMutate('create_voucher')) return;
    setRecurringVouchers((prev) =>
      prev.map((r) => (r.id === id ? { ...r, active: !r.active } : r))
    );
  };

  const onExecuteRecurringVoucher = (rule: RecurringVoucherRule) => {
    if (!assertCanMutate('create_voucher')) return;
    const undoSnap: UndoPayload = { label: 'اجرای سند تکرارشونده', journals, invoices, cheques };
    const docNum = generateNextDocNumber(journals);
    let recJournal: JournalEntry;
    try {
      recJournal = buildRecurringVoucherJournal({
        title: rule.title,
        accountCode: rule.accountCode,
        accountName: rule.accountName,
        amountIrr: rule.amountIrr,
        costCenter: rule.costCenter,
        docNumber: docNum,
        accounts,
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'اجرای سند تکرارشونده مجاز نیست.');
      return;
    }
    setJournals((prev) => [recJournal, ...prev]);
    appendAudit('اجرای سند تکرارشونده', 'اسناد', `${rule.title} · سند ${docNum}`);
    playAudioCue('success', audioEnabled);
    showToast(`سند دوطرفه تکرارشونده ${docNum} در دفتر روزنامه ثبت شد.`, undoSnap);
  };

  const onAddBankLoan = (loan: BankLoanRecord) => {
    if (!assertCanMutate('manage_treasury')) return;
    setBankLoans((prev) => [loan, ...prev]);
    playAudioCue('success', audioEnabled);
    showToast(`قرارداد تسهیلات ${loan.bankName} ثبت شد.`);
  };

  const onUpdateBankLoan = (loan: BankLoanRecord) => {
    if (!assertCanMutate('manage_treasury')) return;
    setBankLoans((prev) => prev.map((l) => (l.id === loan.id ? loan : l)));
    appendAudit('ویرایش تسهیلات بانکی', 'خزانه', `${loan.bankName} - ${loan.contractNumber}`);
    playAudioCue('success', audioEnabled);
    showToast(`قرارداد تسهیلات ${loan.bankName} به‌روزرسانی شد.`);
  };

  const onDeleteBankLoan = (id: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = bankLoans.find((l) => l.id === id);
    if (!target) return;
    setBankLoans((prev) => prev.filter((l) => l.id !== id));
    appendAudit('حذف تسهیلات بانکی', 'خزانه', `${target.bankName} - ${target.contractNumber}`);
    playAudioCue('success', audioEnabled);
    showToast(`قرارداد تسهیلات ${target.bankName} حذف شد.`);
  };

  const onPayLoanInstallment = (id: string) => {
    if (!assertCanMutate('manage_treasury')) return;
    const targetLoan = bankLoans.find((l) => l.id === id);
    if (!targetLoan || targetLoan.paidInstallments >= targetLoan.totalInstallments) return;
    let loanJournal: JournalEntry;
    try {
      loanJournal = buildLoanInstallmentJournal({
        loan: targetLoan,
        docNumber: generateNextDocNumber(journals),
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'ثبت قسط تسهیلات مجاز نیست.');
      return;
    }
    setBankLoans((prev) =>
      prev.map((l) =>
        l.id === id
          ? { ...l, paidInstallments: Math.min(l.totalInstallments, l.paidInstallments + 1) }
          : l
      )
    );
    setJournals((prev) => [loanJournal, ...prev]);
    playAudioCue('success', audioEnabled);
    showToast('قسط تسهیلات بانکی پرداخت و سند اصل و سود آن ثبت شد.');
  };

  const onCloseFiscalYear = (nextYear: string) => {
    if (!assertCanMutate('manage_settings')) return;
    const prevYear = company.fiscalYear;
    let closing: ReturnType<typeof computeFiscalYearClosing>;
    try {
      closing = computeFiscalYearClosing({
        journals,
        company,
        nextFiscalYear: nextYear,
        closingDocNumber: `CLOSE-${prevYear}-9999`,
        openingDocNumber: `OPEN-${nextYear}-0001`,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'خطا در بستن سال مالی.');
      return;
    }
    handleCreateSnapshot(`قبل از بستن سال مالی ${prevYear}`);
    setCompany((prev) => ({
      ...prev,
      fiscalYear: nextYear,
      closedFiscalYears: Array.from(new Set([...(prev.closedFiscalYears ?? []), prevYear])),
    }));
    setJournals((prev) => [closing.openingNextYearVoucher, closing.closingTempVoucher, ...prev]);
    appendAudit(
      'بستن حساب‌های موقت و افتتاح سال جدید',
      'عملیات پایان سال',
      `انتقال از ${prevYear} به ${nextYear} (${toPersianDigits(
        closing.summary.tempAccountsClosed
      )} حساب موقت بسته شد)`
    );
    playAudioCue('success', audioEnabled);
    showToast(
      `حساب‌های موقت سال ${toPersianDigits(prevYear)} بسته شد و سند افتتاحیه سال ${toPersianDigits(
        nextYear
      )} صادر گردید.`
    );
  };

  const onAddDyeLot = (lot: DyeLotRecord) => {
    if (!assertCanMutate('edit_inventory')) return;
    setDyeLots((prev) => [lot, ...prev]);
    playAudioCue('success', audioEnabled);
    showToast(`لات رنگرزی ${lot.lotCode} ثبت شد.`);
  };

  const onUpdateDyeLot = (lot: DyeLotRecord) => {
    if (!assertCanMutate('edit_inventory')) return;
    setDyeLots((prev) => prev.map((d) => (d.id === lot.id ? lot : d)));
    appendAudit('ویرایش لات رنگرزی', 'تولید و رنگرزی', lot.lotCode);
    playAudioCue('success', audioEnabled);
    showToast(`لات رنگرزی ${lot.lotCode} به‌روزرسانی شد.`);
  };

  const onDeleteDyeLot = (id: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = dyeLots.find((d) => d.id === id);
    if (!target) return;
    setDyeLots((prev) => prev.filter((d) => d.id !== id));
    appendAudit('حذف لات رنگرزی', 'تولید و رنگرزی', target.lotCode);
    playAudioCue('success', audioEnabled);
    showToast(`لات رنگرزی ${target.lotCode} حذف شد.`);
  };

  const onCycleDyeLotStatus = (id: string, status: DyeLotRecord['qualityStatus']) => {
    if (!assertCanMutate('edit_inventory')) return;
    setDyeLots((prev) => prev.map((d) => (d.id === id ? { ...d, qualityStatus: status } : d)));
    showToast(`وضعیت QC لات رنگ به «${status}» تغییر یافت.`);
  };

  const onPostDyeLotRework = (id: string, reworkCostIrr: number) => {
    if (!assertCanMutate('edit_inventory')) return;
    const targetLot = dyeLots.find((d) => d.id === id);
    if (!targetLot) return;
    const undoSnap: UndoPayload = {
      label: `سند ضایعات لات ${targetLot.lotCode}`,
      journals,
      invoices,
      cheques,
    };
    const docNum = generateNextDocNumber(journals);
    let dyeJournal: JournalEntry;
    try {
      dyeJournal = buildDyeLotReworkJournal({
        lotCode: targetLot.lotCode,
        shadeName: targetLot.shadeName,
        productName: targetLot.productName,
        weightKg: targetLot.weightKg,
        reworkCostIrr,
        docNumber: docNum,
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'ثبت هزینه تکرار رنگ مجاز نیست.');
      return;
    }
    setJournals((prev) => [dyeJournal, ...prev]);
    setDyeLots((prev) =>
      prev.map((d) =>
        d.id === id ? { ...d, reworkCostIrr, wasteJournalDocNumber: docNum } : d
      )
    );
    appendAudit('ثبت هزینه تکرار رنگ', 'تولید و رنگرزی', `${targetLot.lotCode} · سند ${docNum}`);
    playAudioCue('success', audioEnabled);
    showToast(`سند هزینه تکرار رنگ ${docNum} ثبت شد.`, undoSnap);
  };

  const onAddWarehouseSlip = (slip: WarehouseSlipRecord) => {
    if (!assertCanMutate('edit_inventory')) return;
    let fifoApplied = false;
    const undoSnap: UndoPayload = {
      label: `صدور حواله ${slip.slipNumber}`,
      journals,
      invoices,
      cheques,
      inventory,
      movements,
      fifoLayers,
    };
    if (slip.linkedSku && slip.linkedQty && slip.linkedQty > 0) {
      const targetItem = inventory.find((it) => it.sku === slip.linkedSku);
      if (targetItem) {
        const moveType = slip.slipType === 'برگه مرجوعی' ? 'ورود' : 'خروج';
        let res: ReturnType<typeof applyManualInventoryMovementAndFifo>;
        try {
          res = applyManualInventoryMovementAndFifo({
            item: targetItem,
            type: moveType,
            qty: slip.linkedQty,
            unitCost: targetItem.fifoUnitCost,
            referenceDoc: slip.slipNumber,
            date: slip.date,
            fifoLayers,
            costingMethod: company.inventoryCostingMethod ?? 'fifo',
            lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
          });
        } catch (err) {
          playAudioCue('warning', audioEnabled);
          showToast(err instanceof Error ? err.message : 'ثبت حرکت انبار حواله مجاز نیست.');
          return;
        }
        setInventory((prev) => prev.map((it) => (it.id === targetItem.id ? res.updatedItem : it)));
        setFifoLayers(res.nextFifoLayers);
        setMovements((prev) => [res.movement, ...prev]);
        fifoApplied = true;
      }
    }
    setWarehouseSlips((prev) => [{ ...slip, fifoDeducted: fifoApplied }, ...prev]);
    appendAudit(
      'صدور حواله انبار',
      'انبار و لجستیک',
      `${slip.slipNumber} — ${slip.partyName}${fifoApplied ? ` (FIFO: ${slip.linkedSku})` : ''}`
    );
    playAudioCue('success', audioEnabled);
    showToast(
      fifoApplied
        ? `حواله ${slip.slipNumber} صادر و موجودی FIFO به‌روزرسانی شد.`
        : `حواله ${slip.slipNumber} صادر شد.`,
      fifoApplied ? undoSnap : undefined
    );
  };

  const onUpdateWarehouseSlip = (slip: WarehouseSlipRecord) => {
    if (!assertCanMutate('edit_inventory')) return;
    setWarehouseSlips((prev) => prev.map((s) => (s.id === slip.id ? slip : s)));
    appendAudit('ویرایش حواله انبار', 'انبار', slip.slipNumber);
    playAudioCue('success', audioEnabled);
    showToast(`حواله ${slip.slipNumber} به‌روزرسانی شد.`);
  };

  const onDeleteWarehouseSlip = (id: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = warehouseSlips.find((s) => s.id === id);
    if (!target) return;
    setWarehouseSlips((prev) => prev.filter((s) => s.id !== id));
    appendAudit('حذف حواله انبار', 'انبار', target.slipNumber);
    playAudioCue('success', audioEnabled);
    showToast(`حواله ${target.slipNumber} حذف شد.`);
  };

  const onToggleSlipStatus = (id: string) => {
    if (!assertCanMutate('edit_inventory')) return;
    setWarehouseSlips((prev) =>
      prev.map((s) =>
        s.id === id
          ? { ...s, status: s.status === 'صادر شده' ? 'تحویل مشتری' : 'صادر شده' }
          : s
      )
    );
  };

  const onAddBomFormula = (bom: BomFormulaRecord) => {
    if (!assertCanMutate('edit_inventory')) return;
    setBomFormulas((prev) => [bom, ...prev]);
    playAudioCue('success', audioEnabled);
    showToast(`فرمول ساخت «${bom.outputName}» ثبت شد.`);
  };

  const onUpdateBomFormula = (bom: BomFormulaRecord) => {
    if (!assertCanMutate('edit_inventory')) return;
    setBomFormulas((prev) => prev.map((b) => (b.id === bom.id ? bom : b)));
    appendAudit('ویرایش فرمول تولید BOM', 'تولید و انبار', bom.outputName);
    playAudioCue('success', audioEnabled);
    showToast(`فرمول ساخت «${bom.outputName}» به‌روزرسانی شد.`);
  };

  const onDeleteBomFormula = (id: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = bomFormulas.find((b) => b.id === id);
    if (!target) return;
    setBomFormulas((prev) => prev.filter((b) => b.id !== id));
    appendAudit('حذف فرمول تولید BOM', 'تولید و انبار', target.outputName);
    playAudioCue('success', audioEnabled);
    showToast(`فرمول تولید «${target.outputName}» حذف شد.`);
  };

  const onExecuteBomProduction = ({
    formula,
    batches,
    targetWarehouse,
  }: {
    formula: BomFormulaRecord;
    batches: number;
    targetWarehouse: string;
  }) => {
    if (!assertCanMutate('edit_inventory')) return;
    const undoSnap: UndoPayload = {
      label: `تولید BOM ${formula.outputName}`,
      journals,
      invoices,
      cheques,
      inventory,
      movements,
      fifoLayers,
    };
    const docNum = generateNextDocNumber(journals);
    let res: ReturnType<typeof executeBomProductionRun>;
    try {
      res = executeBomProductionRun({
        formula,
        batches,
        targetWarehouse,
        inventory,
        fifoLayers,
        docNumber: docNum,
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'اجرای دستور تولید BOM مجاز نیست.');
      return;
    }
    setInventory(res.nextInventory);
    setFifoLayers(res.nextFifoLayers);
    setMovements((prev) => [...res.movements, ...prev]);
    setJournals([res.journal, ...journals]);
    appendAudit(
      'اجرای دستور تولید BOM',
      'انبار و تولید',
      `${formula.outputName} (${toPersianDigits(batches)} بچ) · سند ${res.journal.docNumber}`
    );
    recordOfflineMutationAndBroadcast(
      'inventory',
      `تولید BOM ${formula.outputName}`,
      `${toPersianDigits(res.goodOutputQty)} کیلوگرم`,
      STORAGE_KEYS.inventory,
      res.nextInventory
    );
    playAudioCue('success', audioEnabled);
    showToast(
      `دستور تولید اجرا شد: ${toPersianDigits(res.goodOutputQty)} کیلوگرم محصول وارد انبار و سند ${
        res.journal.docNumber
      } صادر گردید.`,
      undoSnap
    );
  };

  const onAddInstallmentPlan = (plan: InstallmentPlanRecord) => {
    if (!assertCanMutate('manage_treasury')) return;
    setInstallments((prev) => [plan, ...prev]);
    playAudioCue('success', audioEnabled);
    showToast(`قرارداد اقساط ${plan.contractNumber} ثبت شد.`);
  };

  const onUpdateInstallmentPlan = (plan: InstallmentPlanRecord) => {
    if (!assertCanMutate('manage_treasury')) return;
    setInstallments((prev) => prev.map((ins) => (ins.id === plan.id ? plan : ins)));
    appendAudit('ویرایش قرارداد فروش اقساطی', 'اقساط و خزانه', plan.contractNumber);
    playAudioCue('success', audioEnabled);
    showToast(`قرارداد اقساط ${plan.contractNumber} به‌روزرسانی شد.`);
  };

  const onDeleteInstallmentPlan = (id: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = installments.find((ins) => ins.id === id);
    if (!target) return;
    setInstallments((prev) => prev.filter((ins) => ins.id !== id));
    appendAudit('حذف قرارداد فروش اقساطی', 'اقساط و خزانه', target.contractNumber);
    playAudioCue('success', audioEnabled);
    showToast(`قرارداد اقساط ${target.contractNumber} حذف شد.`);
  };

  const onCollectInstallment = (id: string) => {
    if (!assertCanMutate('manage_treasury')) return;
    const targetPlan = installments.find((ins) => ins.id === id);
    if (!targetPlan || targetPlan.paidCount >= targetPlan.installmentsCount) return;
    const undoSnap: UndoPayload = {
      label: `وصول قسط ${targetPlan.contractNumber}`,
      journals,
      invoices,
      cheques,
    };
    const nextPaidCount = Math.min(targetPlan.installmentsCount, targetPlan.paidCount + 1);
    let instJournal: JournalEntry;
    try {
      instJournal = buildInstallmentReceiptJournal({
        contractNumber: targetPlan.contractNumber,
        customerName: targetPlan.customerName,
        installmentAmountIrr: targetPlan.monthlyAmountIrr,
        installmentIndex: nextPaidCount,
        docNumber: generateNextDocNumber(journals),
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'ثبت سند وصول قسط مجاز نیست.');
      return;
    }
    setInstallments((prev) =>
      prev.map((ins) => (ins.id === id ? { ...ins, paidCount: nextPaidCount } : ins))
    );
    setJournals((prev) => [instJournal, ...prev]);
    appendAudit(
      'وصول قسط فروش مشتری',
      'اقساط و خزانه',
      `${targetPlan.contractNumber} — قسط ${toPersianDigits(nextPaidCount)} · سند ${
        instJournal.docNumber
      }`
    );
    playAudioCue('success', audioEnabled);
    showToast(`قسط فروش مشتری وصول و سند دریافت ${instJournal.docNumber} ثبت شد.`, undoSnap);
  };

  // ── Bank Reconcile ──
  const onReconcileBankTx = (
    id: string,
    matchedDocNumber?: string,
    autoAdjustmentKind?: 'bank_fee' | 'unmatched_clearing',
    bankAccountCode?: string
  ) => {
    if (!assertCanMutate('manage_treasury')) return;
    const tx = bankTxs.find((b) => b.id === id);
    if (!tx) return;
    const undoSnap: UndoPayload = { label: 'تطبیق تراکنش بانکی', journals, invoices, cheques };
    if (autoAdjustmentKind === 'bank_fee' || autoAdjustmentKind === 'unmatched_clearing') {
      let adj: JournalEntry;
      try {
        adj = buildBankReconciliationAdjustmentJournal({
          tx,
          adjustmentKind: autoAdjustmentKind,
          docNumber: generateNextDocNumber(journals),
          bankAccountCode,
          accountMapping: company.autoAccountMapping,
          accounts,
          lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
        });
      } catch (err) {
        playAudioCue('warning', audioEnabled);
        showToast(err instanceof Error ? err.message : 'ثبت سند تعدیل بانکی مجاز نیست.');
        return;
      }
      setJournals((prev) => [adj, ...prev]);
      setBankTxs((prev) =>
        prev.map((bt) =>
          bt.id === id ? { ...bt, reconciled: true, matchedDocNumber: adj.docNumber } : bt
        )
      );
      appendAudit(
        autoAdjustmentKind === 'bank_fee' ? 'ثبت سند کارمزد بانکی' : 'تسویه مغایرت بانکی',
        'خزانه و تطبیق',
        `${tx.bankName} · سند ${adj.docNumber}`
      );
      playAudioCue('success', audioEnabled);
      showToast(`سند تعدیل ${adj.docNumber} صادر و تراکنش بانکی تطبیق داده شد.`, undoSnap);
      return;
    }
    const resolvedRef = matchedDocNumber || `MATCH-${id.slice(-4).toUpperCase()}`;
    setBankTxs((prev) =>
      prev.map((bt) =>
        bt.id === id ? { ...bt, reconciled: true, matchedDocNumber: resolvedRef } : bt
      )
    );
    appendAudit('تطبیق تراکنش بانکی', 'خزانه و تطبیق', `${tx.bankName} ← ${resolvedRef}`);
    playAudioCue('success', audioEnabled);
    showToast(`تراکنش بانکی با مرجع ${resolvedRef} تطبیق داده شد.`);
  };

  const onBatchReconcileBankTxs = (pairs: { id: string; matchedDocNumber: string }[]) => {
    if (!assertCanMutate('manage_treasury')) return;
    if (pairs.length === 0) return;
    const refById = new Map(pairs.map((p) => [p.id, p.matchedDocNumber]));
    setBankTxs((prev) =>
      prev.map((bt) =>
        refById.has(bt.id)
          ? { ...bt, reconciled: true, matchedDocNumber: refById.get(bt.id) }
          : bt
      )
    );
    appendAudit(
      'تطبیق هوشمند گروهی بانک',
      'خزانه و تطبیق',
      `${toPersianDigits(pairs.length)} تراکنش به‌صورت خودکار تطبیق داده شد.`
    );
    playAudioCue('success', audioEnabled);
    showToast(`${toPersianDigits(pairs.length)} تراکنش بانکی با موفقیت تطبیق گروهی شد.`);
  };

  const onImportBankTxs = (txs: BankTransaction[]) => {
    if (!assertCanMutate('manage_treasury')) return;
    if (txs.length === 0) return;
    setBankTxs((prev) => [...txs, ...prev]);
    appendAudit(
      'ورود صورتحساب بانکی CSV/Excel',
      'خزانه و تطبیق',
      `${toPersianDigits(txs.length)} ردیف تراکنش وارد شد.`
    );
    playAudioCue('success', audioEnabled);
    showToast(`${toPersianDigits(txs.length)} تراکنش بانکی از فایل وارد شد.`);
  };

  const onUnreconcileBankTx = (id: string) => {
    if (!assertCanMutate('manage_treasury')) return;
    const tx = bankTxs.find((b) => b.id === id);
    if (!tx || !tx.reconciled) return;
    setBankTxs((prev) =>
      prev.map((bt) =>
        bt.id === id ? { ...bt, reconciled: false, matchedDocNumber: undefined } : bt
      )
    );
    appendAudit(
      'لغو تطبیق تراکنش بانکی',
      'خزانه و تطبیق',
      `${tx.bankName} · ${tx.description} (${tx.matchedDocNumber ?? ''})`
    );
    playAudioCue('success', audioEnabled);
    showToast('تطبیق تراکنش لغو شد و ردیف به وضعیت باز برگشت.');
  };

  const onDeleteBankTx = (id: string) => {
    if (!assertCanMutate('manage_treasury')) return;
    const tx = bankTxs.find((b) => b.id === id);
    if (!tx) return;
    if (tx.reconciled) {
      playAudioCue('warning', audioEnabled);
      showToast('ابتدا تطبیق تراکنش را لغو کنید تا حذف آن مجاز شود.');
      return;
    }
    setBankTxs((prev) => prev.filter((bt) => bt.id !== id));
    appendAudit('حذف تراکنش بانکی تطبیق‌نشده', 'خزانه و تطبیق', `${tx.bankName} · ${tx.description}`);
    playAudioCue('success', audioEnabled);
    showToast('تراکنش بانکی از جدول تطبیق حذف شد.');
  };

  return {
    onAddAccount,
    onUpdateAccount,
    onDeleteAccount,
    onBulkImportAccounts,
    onAddEmployee,
    onUpdateEmployee,
    onDeleteEmployee,
    onBulkImportEmployees,
    onUpdatePayrollStatutory,
    onPostPayrollRun,
    onAddCostCenter,
    onBulkImportCostCenters,
    onUpdateCostCenter,
    onDeleteCostCenter,
    onAddImportDossier,
    onDeleteImportDossier,
    onBulkImportDossiers,
    onClearImportDossier,
    onAddSubcontractJob,
    onUpdateSubcontractStatus,
    onDeleteSubcontractJob,
    onPostSubcontractFee,
    onUpgradeSingleLineJournals,
    onSyncFifoValues,
    onPostEnterpriseJournal,
    onAdjustEnterpriseInventory,
    onUpdateEnterpriseAsset,
    onConvertOrderToInvoice,
    onAddPettyCash,
    onUpdatePettyCash,
    onDeletePettyCash,
    onReplenishOrSpendPettyCash,
    onAddRecurringVoucher,
    onUpdateRecurringVoucher,
    onDeleteRecurringVoucher,
    onToggleRecurringActive,
    onExecuteRecurringVoucher,
    onAddBankLoan,
    onUpdateBankLoan,
    onDeleteBankLoan,
    onPayLoanInstallment,
    onCloseFiscalYear,
    onAddDyeLot,
    onUpdateDyeLot,
    onDeleteDyeLot,
    onCycleDyeLotStatus,
    onPostDyeLotRework,
    onAddWarehouseSlip,
    onUpdateWarehouseSlip,
    onDeleteWarehouseSlip,
    onToggleSlipStatus,
    onAddBomFormula,
    onUpdateBomFormula,
    onDeleteBomFormula,
    onExecuteBomProduction,
    onAddInstallmentPlan,
    onUpdateInstallmentPlan,
    onDeleteInstallmentPlan,
    onCollectInstallment,
    onReconcileBankTx,
    onBatchReconcileBankTxs,
    onImportBankTxs,
    onUnreconcileBankTx,
    onDeleteBankTx,
  };
}
