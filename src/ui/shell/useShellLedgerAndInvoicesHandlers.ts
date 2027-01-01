import type { AccountingAppState } from '../../hooks/useAccountingApp';
import {
  executeInvoiceVoidAtomically,
  prepareInvoiceStatusSettlement,
} from '../../core/domain/accountingCore';
import {
  formatMoney,
  generateNextInvoiceNumber,
  getTodayShamsi,
  toPersianDigits,
} from '../../core/domain/accountingData';
import { validateJournalForPosting } from '../../core/domain/accountingPrimitives';
import type {
  InvoiceInitialSettlement,
  InvoiceRecord,
  InvoiceStatus,
  JournalEntry,
  VoucherTemplateRecord,
} from '../../core/domain/types';
import { generateNextDocNumber, type UndoPayload } from '../../core/services/appHelpers';
import { playAudioCue } from '../../core/services/enterpriseEngines';
import { isDateInLockedPeriod } from '../../core/services/holooCorporateEngine';
import { STORAGE_KEYS } from '../../core/storage/localStorage';
import type { ActionReceiptPayload } from '../components/ActionReceiptCard';

const resolveChannelSplit = (inv: InvoiceRecord, amountIrr: number) => {
  const terms = `${inv.paymentChannel || ''} ${inv.paymentTerms || ''}`;
  if (inv.paymentChannel === 'cash' || terms.includes('نقد') || terms.includes('صندوق')) {
    return { cashIrr: amountIrr, bankIrr: 0, chequeIrr: 0 };
  }
  if (inv.paymentChannel === 'cheque' || terms.includes('چک')) {
    return { cashIrr: 0, bankIrr: 0, chequeIrr: amountIrr };
  }
  return { cashIrr: 0, bankIrr: amountIrr, chequeIrr: 0 };
};

export function useShellLedgerAndInvoicesHandlers(
  app: AccountingAppState,
  setActionReceipt: (receipt: ActionReceiptPayload | null) => void
) {
  const {
    accounts,
    appendAudit,
    assertCanMutate,
    audioEnabled,
    cheques,
    company,
    fifoLayers,
    inventory,
    invoiceSettings,
    invoices,
    issueInvoiceWithAccounting,
    updateInvoiceWithAccounting,
    journals,
    movements,
    recordOfflineMutationAndBroadcast,
    setCheques,
    setEditingJournal,
    setFifoLayers,
    setInventory,
    setInvoiceSettings,
    setInvoices,
    setJournalPrefill,
    setJournals,
    setMovements,
    setNewJournalModalOpen,
    setPinnedInvoices,
    setPrintTarget,
    setSendCustomerInvoice,
    setVoucherTemplates,
    showToast,
    userPrefs,
  } = app;

  const onUpdateLedgerInvoiceStatus = (id: string, status: InvoiceStatus) => {
    if (!assertCanMutate('issue_invoice')) return;
    const target = invoices.find((inv) => inv.id === id);
    if (!target) return;
    if (target.status === 'ابطال‌شده') {
      showToast(`فاکتور ${target.invoiceNumber} ابطال شده است.`);
      return;
    }
    if (
      target.invoiceType !== 'proforma' &&
      isDateInLockedPeriod(target.date, company.lockedPeriodUntilShamsi)
    ) {
      showToast(`دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است.`);
      return;
    }
    setInvoices((prev) => prev.map((inv) => (inv.id === id ? { ...inv, status } : inv)));
    appendAudit(
      'تصمیم کارتابل تایید فاکتور',
      'فاکتورها',
      `وضعیت فاکتور ${target.invoiceNumber} از کارتابل تایید به «${status}» تغییر یافت.`,
      { entityRef: target.invoiceNumber }
    );
    playAudioCue('success', audioEnabled);
    showToast(`وضعیت فاکتور ${target.invoiceNumber} به «${status}» تغییر کرد.`);
  };

  const onAddVoucherTemplate = (tpl: VoucherTemplateRecord) => {
    if (!assertCanMutate('create_voucher')) return;
    setVoucherTemplates((prev) => [tpl, ...prev]);
    playAudioCue('success', audioEnabled);
    showToast(`الگوی سند «${tpl.label}» ذخیره شد.`);
  };

  const onDeleteVoucherTemplate = (id: string) => {
    if (!assertCanMutate('create_voucher')) return;
    setVoucherTemplates((prev) => prev.filter((t) => t.id !== id));
    showToast('الگوی سند حذف شد.');
  };

  const onFinalizeJournal = (id: string) => {
    if (!assertCanMutate('finalize_voucher')) return;
    const target = journals.find((j) => j.id === id);
    if (!target) return;
    const check = validateJournalForPosting({
      entry: target,
      accounts,
      lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      requirePartyDimensions: Boolean(company.requirePartyDimensions),
    });
    if (!check.valid) {
      playAudioCue('warning', audioEnabled);
      showToast(check.errors[0]);
      return;
    }
    const undoSnap: UndoPayload = { label: 'قطعی‌سازی سند', journals, invoices, cheques };
    setJournals((prev) =>
      prev.map((j) =>
        j.id === id
          ? {
              ...j,
              status: 'قطعی',
              approvalStatus: 'approved',
              approvedBy: userPrefs.displayName,
              approvedAt: getTodayShamsi(),
            }
          : j
      )
    );
    appendAudit('قطعی‌سازی سند', 'اسناد', `سند ${target.docNumber} قطعی شد.`, {
      entityRef: target.docNumber,
    });
    playAudioCue('success', audioEnabled);
    showToast(`سند ${target.docNumber} با موفقیت قطعی شد.`, undoSnap);
  };

  const onEditJournal = (entry: JournalEntry) => {
    if (!assertCanMutate('edit_voucher')) return;
    if (entry.status === 'قطعی') {
      playAudioCue('warning', audioEnabled);
      showToast(
        `سند ${entry.docNumber} قطعی است و قابل ویرایش نیست. برای اصلاح، سند معکوس / برگشتی صادر کنید.`
      );
      return;
    }
    setJournalPrefill(null);
    setEditingJournal(entry);
    setNewJournalModalOpen(true);
  };

  const onDeleteDraftJournal = (id: string) => {
    if (!assertCanMutate('edit_voucher')) return;
    const target = journals.find((j) => j.id === id);
    if (!target) return;
    if (target.status === 'قطعی') {
      playAudioCue('warning', audioEnabled);
      showToast(`سند قطعی ${target.docNumber} قابل حذف نیست؛ فقط با «سند معکوس» اصلاح می‌شود.`);
      return;
    }
    if (isDateInLockedPeriod(target.date, company.lockedPeriodUntilShamsi)) {
      playAudioCue('warning', audioEnabled);
      showToast(`دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است.`);
      return;
    }
    const undoSnap: UndoPayload = {
      label: `حذف سند پیش‌نویس ${target.docNumber}`,
      journals,
      invoices,
      cheques,
    };
    setJournals((prev) => prev.filter((j) => j.id !== id));
    appendAudit('حذف سند پیش‌نویس', 'اسناد', `سند پیش‌نویس ${target.docNumber} حذف شد.`, {
      entityRef: target.docNumber,
    });
    playAudioCue('click', audioEnabled);
    showToast(`سند پیش‌نویس ${target.docNumber} حذف شد.`, undoSnap);
  };

  const onBulkImportJournals = (entries: JournalEntry[]) => {
    if (!assertCanMutate('create_voucher')) return;
    const validEntries: JournalEntry[] = [];
    let skippedCount = 0;
    for (const entry of entries) {
      const check = validateJournalForPosting({
        entry,
        accounts,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
        requirePartyDimensions: Boolean(company.requirePartyDimensions),
      });
      if (check.valid) validEntries.push(entry);
      else skippedCount += 1;
    }
    if (validEntries.length === 0) {
      playAudioCue('warning', audioEnabled);
      showToast('هیچ سند معتبری برای ورود یافت نشد (خطای توازن، کدینگ یا قفل دوره مالی).');
      return;
    }
    const undoSnap: UndoPayload = { label: 'ورود گروهی اسناد', journals, invoices, cheques };
    const nextJ = [...validEntries, ...journals];
    setJournals(nextJ);
    appendAudit(
      'ورود گروهی اکسل/CSV اسناد',
      'اسناد',
      `${toPersianDigits(validEntries.length)} سند معتبر وارد شد${
        skippedCount > 0 ? ` (${toPersianDigits(skippedCount)} سند نامعتبر رد شد)` : ''
      }.`
    );
    recordOfflineMutationAndBroadcast(
      'journals',
      'ورود گروهی اسناد حسابداری',
      `${toPersianDigits(validEntries.length)} سند`,
      STORAGE_KEYS.journals,
      nextJ
    );
    playAudioCue('success', audioEnabled);
    showToast(
      `${toPersianDigits(validEntries.length)} سند حسابداری معتبر وارد شد.${
        skippedCount > 0
          ? ` (${toPersianDigits(skippedCount)} مورد نامعتبر/قفل نادیده گرفته شد)`
          : ''
      }`,
      undoSnap
    );
  };

  const onAddInvoice = (inv: InvoiceRecord, initialSettlement?: InvoiceInitialSettlement) => {
    const issued = issueInvoiceWithAccounting(inv, undefined, initialSettlement);
    if (!issued) return;
    setActionReceipt({
      id: `rcpt-${Date.now()}`,
      title: `فاکتور ${inv.invoiceNumber} ثبت شد`,
      subtitle: inv.partyName || 'ثبت موفق در دفتر فروش',
      amountLabel: formatMoney(inv.amount, userPrefs.currencyUnit),
      onPrint: () => setPrintTarget({ invoice: inv }),
      onSend: () => setSendCustomerInvoice(inv),
    });
  };

  const onUpdateInvoice = (
    originalId: string,
    inv: InvoiceRecord,
    initialSettlement?: InvoiceInitialSettlement
  ) => {
    const ok = updateInvoiceWithAccounting(originalId, inv, initialSettlement);
    if (!ok) return;
    setActionReceipt({
      id: `rcpt-ed-${Date.now()}`,
      title: `فاکتور ${inv.invoiceNumber} ویرایش شد`,
      subtitle: inv.partyName || 'به‌روزرسانی در دفتر فاکتورها',
      amountLabel: formatMoney(inv.amount, userPrefs.currencyUnit),
      onPrint: () => setPrintTarget({ invoice: inv }),
      onSend: () => setSendCustomerInvoice(inv),
    });
  };

  const onUpdateInvoiceStatus = (id: string, status: InvoiceStatus) => {
    if (!assertCanMutate('issue_invoice')) return;
    const target = invoices.find((inv) => inv.id === id);
    if (!target) return;
    if (target.status === 'ابطال‌شده') {
      playAudioCue('warning', audioEnabled);
      showToast(`فاکتور ${target.invoiceNumber} قبلاً ابطال شده و امکان تغییر وضعیت آن وجود ندارد.`);
      return;
    }
    if (target.invoiceType === 'proforma' && status === 'تسویه شده') {
      playAudioCue('warning', audioEnabled);
      showToast('پیش‌فاکتور قابل تسویه مستقیم نیست؛ ابتدا آن را به فاکتور فروش تبدیل کنید.');
      return;
    }
    if (
      target.invoiceType !== 'proforma' &&
      isDateInLockedPeriod(target.date, company.lockedPeriodUntilShamsi)
    ) {
      playAudioCue('warning', audioEnabled);
      showToast(
        `دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است و امکان تغییر وضعیت فاکتور ${target.invoiceNumber} وجود ندارد.`
      );
      return;
    }
    const undoSnap: UndoPayload = {
      label: `تغییر وضعیت فاکتور به ${status}`,
      journals,
      invoices,
      cheques,
      inventory,
      movements,
      fifoLayers,
    };

    if (status === 'ابطال‌شده') {
      const docNum = generateNextDocNumber(journals);
      try {
        const voidRes = executeInvoiceVoidAtomically({
          invoice: target,
          journals,
          inventory,
          fifoLayers,
          cheques,
          docNumber: docNum,
          effectiveDate: target.date,
          lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
          accountMapping: company.autoAccountMapping,
        });
        setInvoices((prev) => prev.map((inv) => (inv.id === id ? voidRes.voidedInvoice : inv)));
        setInventory(voidRes.nextInventory);
        setFifoLayers(voidRes.nextFifoLayers);
        setCheques(voidRes.nextCheques);
        if (voidRes.newMovements.length > 0) {
          setMovements((prev) => [...voidRes.newMovements, ...prev]);
        }
        if (voidRes.reversalJournal) {
          setJournals((prev) => [voidRes.reversalJournal!, ...prev]);
        }
        appendAudit(
          'ابطال اتمی فاکتور',
          'فاکتورها',
          `فاکتور ${target.invoiceNumber} ابطال شد (برگشت سند/موجودی/FIFO${
            voidRes.voidedChequeCount > 0
              ? ` و ابطال ${toPersianDigits(voidRes.voidedChequeCount)} چک مرتبط`
              : ''
          }).`,
          { entityRef: target.invoiceNumber }
        );
        playAudioCue('click', audioEnabled);
        showToast(
          `فاکتور ${target.invoiceNumber} به‌صورت کامل ابطال و موجودی/سند معکوس آن ثبت شد.`,
          undoSnap
        );
      } catch (err) {
        playAudioCue('warning', audioEnabled);
        showToast(err instanceof Error ? err.message : 'خطا در ابطال فاکتور.');
      }
      return;
    }

    if (status === 'تسویه شده' && target.creditAmount > 0) {
      let prepared: ReturnType<typeof prepareInvoiceStatusSettlement>;
      try {
        const split = resolveChannelSplit(target, target.creditAmount);
        const docNum = generateNextDocNumber(journals);
        const isForeign = Boolean(target.currencyCode && target.currencyCode !== 'IRR');
        prepared = prepareInvoiceStatusSettlement({
          invoice: target,
          ...split,
          docNumber: docNum,
          effectiveDate: target.date,
          settlementRateToIrr: isForeign ? target.exchangeRate : undefined,
          accountMapping: company.autoAccountMapping,
          lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
          markFullySettled: true,
        });
      } catch (err) {
        playAudioCue('warning', audioEnabled);
        showToast(err instanceof Error ? err.message : 'ثبت تسویه فاکتور مجاز نیست.');
        return;
      }
      setInvoices((prev) => prev.map((inv) => (inv.id === id ? prepared.updatedInvoice : inv)));
      if (prepared.settlementJournal) {
        setJournals((prev) => [prepared.settlementJournal!, ...prev]);
      }
      appendAudit(
        'تغییر وضعیت فاکتور',
        'فاکتورها',
        `وضعیت فاکتور ${target.invoiceNumber} به ${status} تغییر یافت.`,
        { entityRef: target.invoiceNumber }
      );
      playAudioCue('settle', audioEnabled);
      const isForeignSettled = Boolean(target.currencyCode && target.currencyCode !== 'IRR');
      showToast(
        isForeignSettled
          ? `فاکتور ارزی ${target.invoiceNumber} با نرخ تاریخی (${toPersianDigits(target.exchangeRate)}) تسویه شد؛ برای نرخ تسویه متفاوت از «تسویه ترکیبی» استفاده کنید.`
          : `وضعیت فاکتور به «${status}» به‌روزرسانی شد.`,
        undoSnap
      );
      return;
    }

    setInvoices((prev) =>
      prev.map((inv) =>
        inv.id === id
          ? {
              ...inv,
              status,
              paidAmount: status === 'تسویه شده' ? inv.amount : inv.paidAmount,
              creditAmount: status === 'تسویه شده' ? 0 : inv.creditAmount,
              settledForeignAmount:
                status === 'تسویه شده' &&
                inv.currencyCode &&
                inv.currencyCode !== 'IRR' &&
                typeof inv.foreignAmount === 'number'
                  ? inv.foreignAmount
                  : inv.settledForeignAmount,
            }
          : inv
      )
    );
    appendAudit(
      'تغییر وضعیت فاکتور',
      'فاکتورها',
      `وضعیت فاکتور ${target.invoiceNumber} به ${status} تغییر یافت.`,
      { entityRef: target.invoiceNumber }
    );
    playAudioCue(status === 'تسویه شده' ? 'settle' : 'click', audioEnabled);
    showToast(`وضعیت فاکتور به «${status}» به‌روزرسانی شد.`, undoSnap);
  };

  const onBulkUpdateStatus = (ids: string[], status: InvoiceStatus) => {
    if (!assertCanMutate('issue_invoice')) return;
    const undoSnap: UndoPayload = {
      label: 'تغییر وضعیت گروهی فاکتورها',
      journals,
      invoices,
      cheques,
      inventory,
      movements,
      fifoLayers,
    };
    const idSet = new Set(ids);
    const targets = invoices.filter((inv) => idSet.has(inv.id));
    const updatedIds = new Set<string>();
    let skippedLocked = 0;

    let curInventory = inventory;
    let curFifoLayers = fifoLayers;
    let curCheques = cheques;
    let curMovements = movements;
    const voidedMap = new Map<string, InvoiceRecord>();
    const settledMap = new Map<string, InvoiceRecord>();
    const newEntries: JournalEntry[] = [];
    let seqOffset = 0;

    for (const inv of targets) {
      if (
        inv.status === 'ابطال‌شده' ||
        (inv.invoiceType === 'proforma' && status === 'تسویه شده') ||
        (inv.invoiceType !== 'proforma' &&
          isDateInLockedPeriod(inv.date, company.lockedPeriodUntilShamsi))
      ) {
        skippedLocked += 1;
        continue;
      }
      const docNum = generateNextDocNumber(journals, seqOffset);
      if (status === 'ابطال‌شده') {
        try {
          const voidRes = executeInvoiceVoidAtomically({
            invoice: inv,
            journals: [...newEntries, ...journals],
            inventory: curInventory,
            fifoLayers: curFifoLayers,
            cheques: curCheques,
            docNumber: docNum,
            effectiveDate: inv.date,
            lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
            accountMapping: company.autoAccountMapping,
          });
          curInventory = voidRes.nextInventory;
          curFifoLayers = voidRes.nextFifoLayers;
          curCheques = voidRes.nextCheques;
          if (voidRes.newMovements.length > 0) {
            curMovements = [...voidRes.newMovements, ...curMovements];
          }
          voidedMap.set(inv.id, voidRes.voidedInvoice);
          if (voidRes.reversalJournal) {
            newEntries.push(voidRes.reversalJournal);
            seqOffset += 1;
          }
          updatedIds.add(inv.id);
        } catch {
          skippedLocked += 1;
        }
      } else if (status === 'تسویه شده' && inv.creditAmount > 0) {
        try {
          const split = resolveChannelSplit(inv, inv.creditAmount);
          const isForeign = Boolean(inv.currencyCode && inv.currencyCode !== 'IRR');
          const prepared = prepareInvoiceStatusSettlement({
            invoice: inv,
            ...split,
            docNumber: docNum,
            effectiveDate: inv.date,
            settlementRateToIrr: isForeign ? inv.exchangeRate : undefined,
            accountMapping: company.autoAccountMapping,
            lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
            markFullySettled: true,
          });
          settledMap.set(inv.id, prepared.updatedInvoice);
          if (prepared.settlementJournal) {
            newEntries.push(prepared.settlementJournal);
            seqOffset += 1;
          }
          updatedIds.add(inv.id);
        } catch {
          skippedLocked += 1;
        }
      } else {
        updatedIds.add(inv.id);
      }
    }

    setInvoices((prev) =>
      prev.map((inv) => {
        if (!updatedIds.has(inv.id)) return inv;
        if (voidedMap.has(inv.id)) return voidedMap.get(inv.id)!;
        if (settledMap.has(inv.id)) return settledMap.get(inv.id)!;
        return {
          ...inv,
          status,
          paidAmount: status === 'تسویه شده' ? inv.amount : inv.paidAmount,
          creditAmount: status === 'تسویه شده' ? 0 : inv.creditAmount,
          settledForeignAmount:
            status === 'تسویه شده' &&
            inv.currencyCode &&
            inv.currencyCode !== 'IRR' &&
            typeof inv.foreignAmount === 'number'
              ? inv.foreignAmount
              : inv.settledForeignAmount,
        };
      })
    );
    if (status === 'ابطال‌شده') {
      setInventory(curInventory);
      setFifoLayers(curFifoLayers);
      setCheques(curCheques);
      setMovements(curMovements);
    }
    if (newEntries.length > 0) {
      setJournals((prev) => [...newEntries, ...prev]);
    }
    appendAudit(
      'تغییر وضعیت گروهی فاکتورها',
      'فاکتورها',
      `${toPersianDigits(updatedIds.size)} فاکتور به ${status}${
        newEntries.length > 0 ? ` (${toPersianDigits(newEntries.length)} سند خودکار)` : ''
      }${skippedLocked > 0 ? ` · ${toPersianDigits(skippedLocked)} مورد رد شد` : ''}`
    );
    playAudioCue(updatedIds.size > 0 ? 'success' : 'warning', audioEnabled);
    showToast(
      `${toPersianDigits(updatedIds.size)} فاکتور به «${status}» تغییر یافت${
        newEntries.length > 0 ? ` و ${toPersianDigits(newEntries.length)} سند صادر شد` : ''
      }.${skippedLocked > 0 ? ` (${toPersianDigits(skippedLocked)} مورد در دوره قفل یا نامعتبر نادیده گرفته شد)` : ''}`,
      undoSnap
    );
  };

  const onMixedSettleInvoice = (
    id: string,
    cashIrr: number,
    bankIrr: number,
    chequeIrr: number,
    settlementRateToIrr?: number
  ) => {
    if (!assertCanMutate('manage_treasury')) return;
    const target = invoices.find((inv) => inv.id === id);
    if (!target) return;
    if (target.status === 'ابطال‌شده') {
      playAudioCue('warning', audioEnabled);
      showToast(`فاکتور ${target.invoiceNumber} ابطال‌شده است و قابل تسویه نیست.`);
      return;
    }
    if (target.invoiceType === 'proforma') {
      playAudioCue('warning', audioEnabled);
      showToast('پیش‌فاکتور قابل تسویه نیست؛ ابتدا آن را به فاکتور فروش تبدیل کنید.');
      return;
    }
    if (target.status === 'تسویه شده' || target.creditAmount <= 0) {
      playAudioCue('warning', audioEnabled);
      showToast(`فاکتور ${target.invoiceNumber} مانده باز قابل تسویه ندارد.`);
      return;
    }
    const totalPaidNow = cashIrr + bankIrr + chequeIrr;
    if (!Number.isFinite(totalPaidNow) || totalPaidNow <= 0) {
      playAudioCue('warning', audioEnabled);
      showToast('حداقل یکی از مبالغ نقد، کارتخوان یا چک باید بزرگ‌تر از صفر باشد.');
      return;
    }
    const settleDate = getTodayShamsi();
    if (isDateInLockedPeriod(settleDate, company.lockedPeriodUntilShamsi)) {
      playAudioCue('warning', audioEnabled);
      showToast(
        `دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است و امکان ثبت تسویه جدید وجود ندارد.`
      );
      return;
    }
    const undoSnap: UndoPayload = { label: 'تسویه ترکیبی فاکتور', journals, invoices, cheques };
    let prepared: ReturnType<typeof prepareInvoiceStatusSettlement>;
    try {
      prepared = prepareInvoiceStatusSettlement({
        invoice: target,
        cashIrr,
        bankIrr,
        chequeIrr,
        docNumber: generateNextDocNumber(journals),
        effectiveDate: settleDate,
        settlementRateToIrr,
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'خطا در ثبت سند تسویه.');
      return;
    }
    const settledNum = target.invoiceNumber;
    const settledParty = target.partyName;
    setInvoices((prev) => prev.map((inv) => (inv.id === id ? prepared.updatedInvoice : inv)));
    if (prepared.settlementJournal) {
      setJournals((prev) => [prepared.settlementJournal!, ...prev]);
    }
    if (chequeIrr > 0) {
      const isOutgoing =
        target.invoiceType === 'purchase' || target.invoiceType === 'sale_return';
      setCheques((prev) => [
        {
          id: `chk-mix-${target.id}-${Date.now()}`,
          chequeNumber: `CHK-${String(Date.now()).slice(-5)}`,
          party: settledParty || 'طرف حساب',
          bank: 'بانک ملت',
          dueDate: settleDate,
          amount: chequeIrr,
          type: isOutgoing ? 'پرداختنی' : 'دریافتنی',
          status: 'در جریان',
          linkedInvoiceNumber: settledNum,
          notes: `مرتبط با فاکتور ${settledNum}`,
        },
        ...prev,
      ]);
    }
    appendAudit('تسویه ترکیبی (F9)', 'فاکتورها', `${settledNum} به مبلغ ${totalPaidNow} ریال`, {
      entityRef: settledNum,
    });
    playAudioCue('success', audioEnabled);
    showToast(`تسویه ترکیبی و سند خزانه برای ${settledNum} ثبت شد.`, undoSnap);
  };

  const onConvertProformaToSale = (inv: InvoiceRecord) => {
    if (!assertCanMutate('issue_invoice')) return;
    if (inv.invoiceType !== 'proforma' || inv.status === 'ابطال‌شده') {
      playAudioCue('warning', audioEnabled);
      showToast('فقط پیش‌فاکتور فعال قابل تبدیل به فاکتور فروش رسمی است.');
      return;
    }
    const nextNum = generateNextInvoiceNumber(
      invoiceSettings.invoicePrefix,
      invoiceSettings.nextInvoiceSeq
    );
    const converted: InvoiceRecord = {
      ...inv,
      id: `inv-conv-${Date.now()}`,
      invoiceNumber: nextNum,
      invoiceType: 'sale',
      date: getTodayShamsi(),
      status: 'تایید شده',
      notes: `تبدیل‌شده از پیش‌فاکتور ${inv.invoiceNumber}`,
    };
    issueInvoiceWithAccounting(
      converted,
      `پیش‌فاکتور ${inv.invoiceNumber} به فاکتور رسمی ${nextNum} تبدیل و سند FIFO صادر شد.`
    );
  };

  const onCreateCorrectiveInvoice = (inv: InvoiceRecord) => {
    if (!assertCanMutate('issue_invoice')) return;
    if (inv.status === 'ابطال‌شده' || inv.invoiceType === 'proforma') {
      playAudioCue('warning', audioEnabled);
      showToast('صدور فاکتور اصلاحی برای پیش‌فاکتور یا فاکتور ابطال‌شده مجاز نیست.');
      return;
    }
    const todayStr = getTodayShamsi();
    if (isDateInLockedPeriod(todayStr, company.lockedPeriodUntilShamsi)) {
      playAudioCue('warning', audioEnabled);
      showToast(
        `دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است و امکان صدور فاکتور اصلاحی وجود ندارد.`
      );
      return;
    }
    const nextNum = generateNextInvoiceNumber(
      invoiceSettings.invoicePrefix,
      invoiceSettings.nextInvoiceSeq
    );
    const corrective: InvoiceRecord = {
      ...inv,
      id: `inv-corr-${Date.now()}`,
      invoiceNumber: nextNum,
      isCorrective: true,
      referenceTaxId: inv.invoiceNumber,
      date: todayStr,
      status: 'پیش‌نویس',
      notes: `فاکتور اصلاحی عطف به ${inv.invoiceNumber}`,
    };
    setInvoices((prev) => [corrective, ...prev]);
    setInvoiceSettings((prev) => ({
      ...prev,
      nextInvoiceSeq: prev.nextInvoiceSeq + 1,
    }));
    appendAudit('صدور فاکتور اصلاحی', 'فاکتورها', `${nextNum} عطف به ${inv.invoiceNumber}`);
    playAudioCue('success', audioEnabled);
    showToast(`فاکتور اصلاحی ${nextNum} (پیش‌نویس) صادر شد.`);
  };

  const onDeleteDraftInvoice = (inv: InvoiceRecord) => {
    if (!assertCanMutate('issue_invoice')) return;
    const target = invoices.find((i) => i.id === inv.id);
    if (!target) return;
    if (target.status !== 'پیش‌نویس' && target.invoiceType !== 'proforma') {
      playAudioCue('warning', audioEnabled);
      showToast(
        `فاکتور رسمی ${target.invoiceNumber} قابل حذف مستقیم نیست؛ از «ابطال اتمی فاکتور» استفاده کنید.`
      );
      return;
    }
    const undoSnap: UndoPayload = {
      label: `حذف ${target.invoiceType === 'proforma' ? 'پیش‌فاکتور' : 'فاکتور پیش‌نویس'} ${target.invoiceNumber}`,
      journals,
      invoices,
      cheques,
      inventory,
      movements,
      fifoLayers,
    };
    setInvoices((prev) => prev.filter((i) => i.id !== target.id));
    setPinnedInvoices((prev) => prev.filter((pid) => pid !== target.id));
    appendAudit(
      'حذف پیش‌نویس/پیش‌فاکتور',
      'فاکتورها',
      `${target.invoiceType === 'proforma' ? 'پیش‌فاکتور' : 'فاکتور پیش‌نویس'} ${target.invoiceNumber} حذف شد.`,
      { entityRef: target.invoiceNumber }
    );
    playAudioCue('click', audioEnabled);
    showToast(
      `${target.invoiceType === 'proforma' ? 'پیش‌فاکتور' : 'فاکتور پیش‌نویس'} ${target.invoiceNumber} حذف شد.`,
      undoSnap
    );
  };

  return {
    onUpdateLedgerInvoiceStatus,
    onAddVoucherTemplate,
    onDeleteVoucherTemplate,
    onFinalizeJournal,
    onEditJournal,
    onDeleteDraftJournal,
    onBulkImportJournals,
    onAddInvoice,
    onUpdateInvoice,
    onUpdateInvoiceStatus,
    onBulkUpdateStatus,
    onMixedSettleInvoice,
    onConvertProformaToSale,
    onCreateCorrectiveInvoice,
    onDeleteDraftInvoice,
  };
}
