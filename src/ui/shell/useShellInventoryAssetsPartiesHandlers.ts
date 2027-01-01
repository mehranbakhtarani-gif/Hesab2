import type { AccountingAppState } from '../../hooks/useAccountingApp';
import {
  applyManualInventoryMovementAndFifo,
  buildAssetDisposalJournal,
  buildChequeLifecycleJournal,
  buildCommissionSettlementJournal,
  buildDepreciationJournal,
  buildFundTransferJournal,
  buildInventoryVarianceJournal,
  normalizeAndValidateSayadiId,
} from '../../core/domain/accountingCore';
import { getTodayShamsi, toPersianDigits } from '../../core/domain/accountingData';
import { isValidShamsiDate, validateJournalForPosting } from '../../core/domain/accountingPrimitives';
import type {
  BankTransaction,
  ChequeItem,
  FixedAsset,
  ForeignCurrencyCode,
  InventoryItem,
  JournalEntry,
  PartyRecord,
} from '../../core/domain/types';
import { generateNextDocNumber, type UndoPayload } from '../../core/services/appHelpers';
import { playAudioCue } from '../../core/services/enterpriseEngines';
import {
  buildDepositChequeJournal,
  isDateInLockedPeriod,
} from '../../core/services/holooCorporateEngine';
import { STORAGE_KEYS } from '../../core/storage/localStorage';
import { createValidatedCheque, upsertCollectionByKey } from './shellSharedHelpers';

export function useShellInventoryAssetsPartiesHandlers(app: AccountingAppState) {
  const {
    accounts,
    appendAudit,
    assertCanMutate,
    assets,
    audioEnabled,
    cheques,
    company,
    fifoLayers,
    inventory,
    invoices,
    journals,
    movements,
    parties,
    recordOfflineMutationAndBroadcast,
    setAssets,
    setBankTxs,
    setCheques,
    setCurrencies,
    setFifoLayers,
    setInventory,
    setJournals,
    setMovements,
    setParties,
    showToast,
  } = app;

  const onAddInventoryMovement = ({
    itemId,
    type,
    qty,
    cartons,
    bobbins,
    sourceWarehouse,
    targetWarehouse,
    unitCost,
    referenceDoc,
    source,
  }: {
    itemId: string;
    type: 'ورود' | 'خروج' | 'انتقال';
    qty: number;
    cartons?: number;
    bobbins?: number;
    sourceWarehouse?: string;
    targetWarehouse?: string;
    unitCost: number;
    referenceDoc: string;
    source?: 'movement' | 'stocktake';
  }) => {
    if (!assertCanMutate('edit_inventory')) return;
    const target = inventory.find((i) => i.id === itemId);
    if (!target) return;
    const undoSnap: UndoPayload = {
      label: source === 'stocktake' ? `ثبت مغایرت انبارگردانی ${target.name}` : `ثبت ${type} انبار`,
      journals,
      invoices,
      cheques,
      inventory,
      movements,
      fifoLayers,
    };
    let fifoRes: ReturnType<typeof applyManualInventoryMovementAndFifo>;
    try {
      fifoRes = applyManualInventoryMovementAndFifo({
        item: target,
        type,
        qty,
        cartons,
        bobbins,
        sourceWarehouse,
        targetWarehouse,
        unitCost,
        referenceDoc,
        fifoLayers,
        costingMethod: company.inventoryCostingMethod ?? 'fifo',
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'ثبت گردش انبار مجاز نیست.');
      return;
    }
    let varJournal: JournalEntry | null = null;
    if (source === 'stocktake' && fifoRes.totalValueDeltaIrr > 0) {
      try {
        varJournal = buildInventoryVarianceJournal({
          item: target,
          direction: type === 'ورود' ? 'surplus' : 'shortage',
          qty,
          totalValueIrr: fifoRes.totalValueDeltaIrr,
          docNumber: generateNextDocNumber(journals),
          referenceDoc,
          accountMapping: company.autoAccountMapping,
          lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
        });
      } catch (err) {
        playAudioCue('warning', audioEnabled);
        showToast(err instanceof Error ? err.message : 'ثبت سند انبارگردانی مجاز نیست.');
        return;
      }
    }
    const nextInv = inventory.map((i) => (i.id === itemId ? fifoRes.updatedItem : i));
    setInventory(nextInv);
    setFifoLayers(fifoRes.nextFifoLayers);
    setMovements((prev) => [fifoRes.movement, ...prev]);
    if (varJournal) {
      setJournals((prev) => [varJournal!, ...prev]);
    }
    appendAudit(
      source === 'stocktake' ? 'تعدیل انبارگردانی فیزیکی FIFO' : `ثبت ${type} انبار`,
      'انبار FIFO',
      `${toPersianDigits(qty)} ${target.unit} از ${target.name}${
        varJournal ? ` · سند ${varJournal.docNumber}` : ''
      }`
    );
    recordOfflineMutationAndBroadcast(
      'inventory',
      source === 'stocktake' ? `انبارگردانی ${target.name}` : `${type} انبار ${target.name}`,
      `${toPersianDigits(qty)} ${target.unit}`,
      STORAGE_KEYS.inventory,
      nextInv
    );
    playAudioCue('success', audioEnabled);
    showToast(
      varJournal
        ? `مغایرت انبارگردانی در لایه‌های FIFO اعمال و سند ${varJournal.docNumber} صادر شد.`
        : `سند ${type} انبار در کاردکس FIFO ثبت شد.`,
      undoSnap
    );
  };

  const onUpsertInventoryItem = (item: InventoryItem) => {
    if (!assertCanMutate('edit_inventory')) return;
    setInventory((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
    });
    appendAudit('ثبت/ویرایش کالا', 'انبار FIFO', `${item.sku} - ${item.name}`);
    playAudioCue('success', audioEnabled);
    showToast(`مشخصات کالای «${item.name}» ذخیره شد.`);
  };

  const onDeleteInventoryItem = (itemId: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = inventory.find((x) => x.id === itemId);
    if (!target) return;
    const hasQty = target.qtyOnHand !== 0;
    const hasMovements = movements.some((m) => m.sku === target.sku);
    const hasFifo = fifoLayers.some((l) => l.sku === target.sku);
    const hasInvoices = invoices.some(
      (inv) =>
        inv.status !== 'ابطال‌شده' && inv.items.some((li) => li.sku && li.sku === target.sku)
    );
    if (hasQty || hasMovements || hasFifo || hasInvoices) {
      playAudioCue('warning', audioEnabled);
      const reasons = [
        hasQty ? 'موجودی غیرصفر' : '',
        hasMovements ? 'سابقه گردش کاردکس' : '',
        hasFifo ? 'لایه بهای تمام‌شده FIFO' : '',
        hasInvoices ? 'فاکتور فعال مرتبط' : '',
      ]
        .filter(Boolean)
        .join('، ');
      showToast(
        `حذف کالای «${target.name}» به دلیل (${reasons}) مجاز نیست. از تعدیل/انبارگردانی استفاده کنید.`
      );
      return;
    }
    const undoSnap: UndoPayload = {
      label: `حذف کالای بدون گردش ${target.name}`,
      journals,
      invoices,
      cheques,
      inventory,
      movements,
      fifoLayers,
    };
    setInventory((prev) => prev.filter((x) => x.id !== itemId));
    appendAudit('حذف کالای بدون گردش', 'انبار FIFO', `${target.sku} - ${target.name}`);
    playAudioCue('click', audioEnabled);
    showToast(`کالای بدون گردش «${target.name}» حذف شد.`, undoSnap);
  };

  const onBulkImportItems = (incomingItems: InventoryItem[]) => {
    if (!assertCanMutate('edit_inventory')) return;
    let added = 0;
    let updated = 0;
    setInventory((prev) => {
      const res = upsertCollectionByKey(prev, incomingItems, (it) => it.sku, {
        prependNew: true,
        preserveExistingId: true,
      });
      added = res.added;
      updated = res.updated;
      return res.nextList;
    });
    appendAudit(
      'ورود گروهی اکسل/هلو انبار',
      'انبار FIFO',
      `${toPersianDigits(added)} جدید، ${toPersianDigits(updated)} به‌روزرسانی`
    );
    playAudioCue('success', audioEnabled);
    showToast(
      `${toPersianDigits(added)} کالای جدید اضافه و ${toPersianDigits(updated)} کالا از اکسل/هلو به‌روزرسانی شد.`
    );
  };

  const onBulkAdjustPrices = (pctDelta: number, category: string) => {
    if (!assertCanMutate('edit_inventory')) return;
    const factor = 1 + pctDelta / 100;
    setInventory((prev) =>
      prev.map((it) => {
        if (category !== 'همه' && it.category !== category) return it;
        return {
          ...it,
          salePriceWholesale: Math.round((it.salePriceWholesale ?? it.fifoUnitCost * 1.2) * factor),
          salePricePartner: Math.round((it.salePricePartner ?? it.fifoUnitCost * 1.15) * factor),
          salePriceRetail: Math.round((it.salePriceRetail ?? it.fifoUnitCost * 1.3) * factor),
          salePriceVip: Math.round((it.salePriceVip ?? it.fifoUnitCost * 1.1) * factor),
        };
      })
    );
    appendAudit(
      'به‌روزرسانی گروهی نرخ فروش',
      'انبار FIFO',
      `${toPersianDigits(pctDelta)}٪ در دسته ${category}`
    );
    playAudioCue('success', audioEnabled);
    showToast(`لیست قیمت ${category} به میزان ${toPersianDigits(pctDelta)}٪ به‌روزرسانی شد.`);
  };

  const onEndorseCheque = (
    cheque: ChequeItem,
    recipientParty: string,
    recipientCode?: string,
    endorsedJournal?: JournalEntry,
    meta?: { amountIrr?: number; linkedInvoiceNumber?: string }
  ) => {
    if (!assertCanMutate('manage_treasury')) return;
    const undoSnap: UndoPayload = {
      label: `خرج کردن چک ${cheque.chequeNumber} به ${recipientParty}`,
      journals,
      invoices,
      cheques,
    };
    const available = Math.max(0, Math.round(cheque.remainingAmount ?? cheque.amount));
    const usedAmt = Math.min(available, Math.max(0, Math.round(meta?.amountIrr ?? available)));
    const nextRem = Math.max(0, available - usedAmt);
    setCheques((prev) =>
      prev.map((c) =>
        c.id === cheque.id
          ? {
              ...c,
              status: nextRem === 0 ? 'خرج شده' : c.status,
              remainingAmount: nextRem,
              endorsedToParty: recipientParty,
              endorsedToPartyCode: recipientCode,
              linkedInvoiceNumber: meta?.linkedInvoiceNumber || c.linkedInvoiceNumber,
            }
          : c
      )
    );
    if (endorsedJournal) {
      setJournals((prev) => [
        { ...endorsedJournal, docNumber: generateNextDocNumber(journals) },
        ...prev,
      ]);
    }
    appendAudit(
      'خرج / واگذاری چک به شخص ثالث',
      'خزانه و چک‌ها',
      `چک ${cheque.chequeNumber} (${cheque.party}) ← ${recipientParty}${
        nextRem > 0 ? ` · جزئی (${usedAmt.toLocaleString('en-US')})` : ''
      }`
    );
    playAudioCue('success', audioEnabled);
    showToast(
      nextRem > 0
        ? `بخشی از چک ${cheque.chequeNumber} به «${recipientParty}» خرج شد (مانده: ${nextRem.toLocaleString('en-US')} ریال).`
        : `چک ${cheque.chequeNumber} به «${recipientParty}» خرج شد و سند دوبل صحیح ثبت گردید.`,
      undoSnap
    );
  };

  const onUpdateChequeStatus = (id: string, status: ChequeItem['status']) => {
    if (!assertCanMutate('manage_treasury')) return;
    const target = cheques.find((c) => c.id === id);
    if (!target || target.status === status) return;
    if (target.status === 'پاس شده' || target.status === 'باطل شده' || target.status === 'خرج شده') {
      playAudioCue('warning', audioEnabled);
      showToast(
        `چک ${target.chequeNumber} در وضعیت نهایی «${target.status}» قرار دارد و تغییر وضعیت مجدد آن مجاز نیست.`
      );
      return;
    }
    const txDate = getTodayShamsi();
    if (isDateInLockedPeriod(txDate, company.lockedPeriodUntilShamsi)) {
      playAudioCue('warning', audioEnabled);
      showToast(
        `دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است و امکان تغییر وضعیت چک وجود ندارد.`
      );
      return;
    }
    const undoSnap: UndoPayload = { label: `تغییر وضعیت چک به ${status}`, journals, invoices, cheques };
    let postedJournal = false;
    const docNumber = generateNextDocNumber(journals);
    try {
      const chkJournal =
        target.type === 'دریافتنی' && target.status === 'نزد صندوق' && status === 'در جریان'
          ? buildDepositChequeJournal({
              cheque: target,
              targetBankTitle: target.depositBankName || target.bank || 'بانک عامل',
              docNumber,
              date: txDate,
              accountMapping: company.autoAccountMapping,
              lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
            })
          : buildChequeLifecycleJournal({
              cheque: target,
              nextStatus: status,
              docNumber,
              effectiveDate: txDate,
              accountMapping: company.autoAccountMapping,
              lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
            });
      if (chkJournal) {
        setJournals((prev) => [chkJournal, ...prev]);
        postedJournal = true;
      }
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'خطا در ثبت سند خزانه چک.');
      return;
    }
    setCheques((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
    playAudioCue('click', audioEnabled);
    showToast(
      postedJournal
        ? `وضعیت چک به «${status}» تغییر یافت و سند خزانه ثبت شد.`
        : `وضعیت چک به «${status}» تغییر یافت.`,
      postedJournal ? undoSnap : undefined
    );
  };

  const onAddCheque = (chk: ChequeItem) =>
    createValidatedCheque(app, chk, {
      auditAction: 'ثبت چک صیادی',
      toastMessage: `چک صیادی ${chk.chequeNumber} ثبت شد.`,
      checkLockedPeriod: true,
      validateIssueDate: true,
    });

  const onUpdateCheque = (chk: ChequeItem) => {
    if (!assertCanMutate('manage_treasury')) return;
    const existing = cheques.find((c) => c.id === chk.id);
    if (
      existing &&
      (existing.status === 'پاس شده' ||
        existing.status === 'باطل شده' ||
        existing.status === 'خرج شده') &&
      (chk.status !== existing.status ||
        chk.amount !== existing.amount ||
        chk.dueDate !== existing.dueDate ||
        chk.type !== existing.type)
    ) {
      playAudioCue('warning', audioEnabled);
      showToast(
        `چک ${existing.chequeNumber} در وضعیت نهایی «${existing.status}» است و مبلغ، سررسید یا وضعیت آن قابل ویرایش نیست.`
      );
      return;
    }
    let sayadiId: string | undefined;
    try {
      sayadiId = normalizeAndValidateSayadiId(chk.sayadiId);
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'شناسه صیادی ۱۶ رقمی معتبر نیست.');
      return;
    }
    const normalizedCheque = { ...chk, sayadiId };
    setCheques((prev) => prev.map((c) => (c.id === normalizedCheque.id ? normalizedCheque : c)));
    appendAudit(
      'ویرایش مشخصات چک',
      'خزانه و چک‌ها',
      `${normalizedCheque.chequeNumber} - ${normalizedCheque.party}`
    );
    playAudioCue('success', audioEnabled);
    showToast(`اطلاعات چک ${normalizedCheque.chequeNumber} به‌روزرسانی شد.`);
  };

  const onDeleteUnusedCheque = (chequeId: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = cheques.find((c) => c.id === chequeId);
    if (!target) return;
    if (
      target.status === 'پاس شده' ||
      target.status === 'باطل شده' ||
      target.status === 'خرج شده' ||
      (target.remainingAmount !== undefined && target.remainingAmount < target.amount) ||
      Boolean(target.linkedInvoiceNumber)
    ) {
      playAudioCue('warning', audioEnabled);
      showToast(
        `چک ${target.chequeNumber} دارای سابقه نهایی یا اتصال به فاکتور است؛ فقط ابطال آن مجاز است.`
      );
      return;
    }
    const undoSnap: UndoPayload = {
      label: `حذف چک ثبت‌اشتباه ${target.chequeNumber}`,
      journals,
      invoices,
      cheques,
    };
    setCheques((prev) => prev.filter((c) => c.id !== chequeId));
    appendAudit('حذف چک ثبت‌اشتباه', 'خزانه و چک‌ها', `${target.chequeNumber} - ${target.party}`);
    playAudioCue('click', audioEnabled);
    showToast(`چک استفاده‌نشده ${target.chequeNumber} حذف شد.`, undoSnap);
  };

  const onBatchAddCheques = (list: ChequeItem[]) => {
    if (!assertCanMutate('manage_treasury')) return;
    const validList = list.filter((c) => {
      if (!isValidShamsiDate(c.dueDate) || !Number.isFinite(c.amount) || c.amount <= 0) return false;
      if (isDateInLockedPeriod(c.issueDate || c.dueDate, company.lockedPeriodUntilShamsi)) return false;
      return true;
    });
    if (validList.length === 0) {
      playAudioCue('warning', audioEnabled);
      showToast('هیچ چک معتبری (با تاریخ شمسی صحیح، مبلغ مثبت و خارج از دوره قفل) برای ثبت یافت نشد.');
      return;
    }
    setCheques((prev) => [...validList, ...prev]);
    const skippedCount = list.length - validList.length;
    appendAudit(
      'ورود دسته‌ای چک',
      'خزانه و چک‌ها',
      `${toPersianDigits(validList.length)} فقره چک${
        skippedCount > 0 ? ` (${toPersianDigits(skippedCount)} مورد نامعتبر رد شد)` : ''
      }`
    );
    playAudioCue('success', audioEnabled);
    showToast(
      skippedCount > 0
        ? `${toPersianDigits(validList.length)} فقره چک اضافه شد (${toPersianDigits(
            skippedCount
          )} مورد با تاریخ/مبلغ نامعتبر یا در دوره قفل نادیده گرفته شد).`
        : `${toPersianDigits(validList.length)} فقره چک به خزانه اضافه شد.`
    );
  };

  const onAddBankTx = (tx: BankTransaction) => {
    if (!assertCanMutate('manage_treasury')) return;
    setBankTxs((prev) => [tx, ...prev]);
    appendAudit('ثبت گردش بانکی', 'خزانه', `${tx.bankName} - ${tx.description}`);
    playAudioCue('success', audioEnabled);
    showToast('تراکنش بانکی در لیست تطبیق ثبت شد.');
  };

  const onFundTransfer = (fromAcc: string, toAcc: string, amountIrr: number, note?: string) => {
    if (!assertCanMutate('manage_treasury')) return;
    const undoSnap: UndoPayload = { label: 'انتقال وجه بین‌حسابی', journals, invoices, cheques };
    const docNum = generateNextDocNumber(journals);
    try {
      const trJournal = buildFundTransferJournal({
        fromAccountName: fromAcc,
        toAccountName: toAcc,
        amountIrr,
        note,
        docNumber: docNum,
        date: getTodayShamsi(),
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
      setJournals((prev) => [trJournal, ...prev]);
      appendAudit('انتقال وجه بین‌حسابی', 'خزانه', `${fromAcc} ← ${toAcc} · سند ${docNum}`);
      playAudioCue('success', audioEnabled);
      showToast(`انتقال وجه ثبت و سند دوطرفه ${docNum} صادر شد.`, undoSnap);
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'خطا در انتقال وجه.');
    }
  };

  const onRunMonthlyDepreciation = () => {
    if (!assertCanMutate('finalize_voucher')) return;
    let depResult: ReturnType<typeof buildDepreciationJournal>;
    try {
      depResult = buildDepreciationJournal({
        assets,
        docNumber: generateNextDocNumber(journals),
        date: getTodayShamsi(),
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'دوره مالی برای ثبت استهلاک قفل است.');
      return;
    }
    const { journal, monthlyByAssetId } = depResult;
    setAssets((prev) =>
      prev.map((a) => {
        const inc = monthlyByAssetId[a.id] ?? 0;
        return inc > 0
          ? { ...a, accumulatedDepreciation: Math.min(a.cost, a.accumulatedDepreciation + inc) }
          : a;
      })
    );
    if (journal) setJournals((prev) => [journal, ...prev]);
    appendAudit(
      'محاسبه استهلاک ماهانه',
      'دارایی‌های ثابت',
      journal ? `سند استهلاک ${journal.docNumber} ثبت شد.` : 'دارایی قابل استهلاک باقی نمانده است.'
    );
    playAudioCue('success', audioEnabled);
    showToast(
      journal
        ? `استهلاک ماه جاری محاسبه و سند ${journal.docNumber} در دفتر کل ثبت شد.`
        : 'دارایی فعال قابل استهلاک یافت نشد.'
    );
  };

  const onUpdateCurrencyRate = (code: ForeignCurrencyCode, newRate: number) => {
    if (!assertCanMutate('manage_currencies')) return;
    setCurrencies((prev) =>
      prev.map((c) =>
        c.code === code ? { ...c, rateToIrr: newRate, updatedAt: getTodayShamsi() } : c
      )
    );
    playAudioCue('click', audioEnabled);
  };

  const onPostRevaluationJournal = (entry: JournalEntry) => {
    if (!assertCanMutate('manage_treasury')) return;
    const validation = validateJournalForPosting({
      entry,
      accounts,
      lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      requirePartyDimensions: Boolean(company.requirePartyDimensions),
    });
    if (!validation.valid) {
      playAudioCue('warning', audioEnabled);
      showToast(validation.errors[0]);
      return;
    }
    setJournals((prev) => [entry, ...prev]);
    appendAudit(
      'سند تسعیر ارز پایان دوره (استاندارد ۱۶)',
      'خزانه و ارز',
      `${entry.docNumber} · ${entry.reference || ''}`
    );
    playAudioCue('success', audioEnabled);
    showToast(`سند تسعیر ارز پایان دوره ${entry.docNumber} با تراز کامل در دفتر کل ثبت شد.`);
  };

  const onDisposeAsset = ({
    assetId,
    disposalKind,
    proceedsIrr,
  }: {
    assetId: string;
    disposalKind: 'sale' | 'scrap';
    proceedsIrr: number;
  }) => {
    if (!assertCanMutate('finalize_voucher')) return;
    const target = assets.find((a) => a.id === assetId);
    if (!target || target.status === 'خارج از رده') return;
    const docNumber = generateNextDocNumber(journals);
    let journal: JournalEntry;
    let gainLossIrr = 0;
    try {
      const res = buildAssetDisposalJournal({
        asset: target,
        disposalKind,
        proceedsIrr,
        docNumber,
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
      journal = res.journal;
      gainLossIrr = res.gainLossIrr;
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'ثبت واگذاری دارایی مجاز نیست.');
      return;
    }
    setJournals((prev) => [journal, ...prev]);
    setAssets((prev) =>
      prev.map((a) =>
        a.id === assetId ? { ...a, status: 'خارج از رده', accumulatedDepreciation: a.cost } : a
      )
    );
    appendAudit(
      disposalKind === 'sale' ? 'فروش دارایی ثابت' : 'اسقاط دارایی ثابت',
      'دارایی‌های ثابت',
      `${target.code} — ${target.name} · سند ${docNumber}`
    );
    playAudioCue('success', audioEnabled);
    showToast(
      `دارایی ${target.code} خارج از رده شد و سند ${docNumber} (${
        gainLossIrr >= 0 ? 'سود' : 'زیان'
      } ${Math.abs(gainLossIrr).toLocaleString('en-US')} ریال) ثبت گردید.`
    );
  };

  const onAddAsset = (asset: FixedAsset) => {
    if (!assertCanMutate('create_voucher')) return;
    if (assets.some((a) => a.code.trim().toLowerCase() === asset.code.trim().toLowerCase())) {
      playAudioCue('warning', audioEnabled);
      showToast(`کد اموال ${asset.code} تکراری است.`);
      return;
    }
    setAssets((prev) => [asset, ...prev]);
    appendAudit('ثبت دارایی ثابت جدید', 'دارایی‌های ثابت', `${asset.code} — ${asset.name}`);
    playAudioCue('success', audioEnabled);
    showToast(`دارایی ثابت «${asset.name}» با کد ${asset.code} ثبت شد.`);
  };

  const onUpdateAsset = (updated: FixedAsset) => {
    if (!assertCanMutate('create_voucher')) return;
    setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    appendAudit('ویرایش دارایی ثابت', 'دارایی‌های ثابت', `${updated.code} — ${updated.name}`);
    playAudioCue('success', audioEnabled);
    showToast(`مشخصات دارایی «${updated.name}» به‌روزرسانی شد.`);
  };

  const onDeleteAsset = (assetId: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = assets.find((a) => a.id === assetId);
    if (!target) return;
    if (target.status === 'خارج از رده' || target.accumulatedDepreciation > 0) {
      playAudioCue('warning', audioEnabled);
      showToast('دارایی دارای استهلاک یا خارج از رده قابل حذف نیست (از فروش / اسقاط استفاده کنید).');
      return;
    }
    setAssets((prev) => prev.filter((a) => a.id !== assetId));
    appendAudit('حذف دارایی ثابت بدون استهلاک', 'دارایی‌های ثابت', `${target.code} — ${target.name}`);
    playAudioCue('success', audioEnabled);
    showToast(`دارایی «${target.name}» حذف شد.`);
  };

  const onBulkImportAssets = (incomingAssets: FixedAsset[]) => {
    if (!assertCanMutate('create_voucher')) return;
    let added = 0;
    let updated = 0;
    setAssets((prev) => {
      const res = upsertCollectionByKey(prev, incomingAssets, (a) => a.code, {
        prependNew: true,
        preserveExistingId: true,
      });
      added = res.added;
      updated = res.updated;
      return res.nextList;
    });
    appendAudit(
      'ورود گروهی اکسل دارایی‌های ثابت',
      'دارایی‌های ثابت',
      `${toPersianDigits(added)} جدید، ${toPersianDigits(updated)} به‌روزرسانی`
    );
    playAudioCue('success', audioEnabled);
    showToast(
      `${toPersianDigits(added)} دارایی جدید ثبت و ${toPersianDigits(updated)} دارایی به‌روزرسانی شد.`
    );
  };

  const onAddParty = (party: PartyRecord) => {
    if (!assertCanMutate('manage_parties')) return;
    setParties((prev) => [party, ...prev]);
    appendAudit('تعریف طرف‌حساب جدید', 'طرف‌حساب‌ها', `${party.code} - ${party.name}`);
    playAudioCue('success', audioEnabled);
    showToast(`طرف‌حساب «${party.name}» ثبت شد.`);
  };

  const onUpdateParty = (party: PartyRecord) => {
    if (!assertCanMutate('manage_parties')) return;
    setParties((prev) => prev.map((p) => (p.id === party.id ? party : p)));
    appendAudit('ویرایش طرف‌حساب', 'طرف‌حساب‌ها', `${party.code} - ${party.name}`);
    playAudioCue('success', audioEnabled);
    showToast(`اطلاعات «${party.name}» به‌روزرسانی شد.`);
  };

  const onDeleteParty = (partyId: string) => {
    if (!assertCanMutate('delete_records')) return;
    const target = parties.find((p) => p.id === partyId);
    if (!target) return;
    const normName = target.name.trim().toLowerCase();
    const hasInv = invoices.some(
      (inv) => inv.partyCode === target.code || inv.partyName.trim().toLowerCase() === normName
    );
    const hasChk = cheques.some(
      (c) =>
        c.party.trim().toLowerCase() === normName ||
        c.endorsedToParty?.trim().toLowerCase() === normName
    );
    const hasJournal = journals.some(
      (j) =>
        (j.partyName ?? '').trim().toLowerCase() === normName ||
        (j.lineItems ?? []).some((li) => (li.partyName ?? '').trim().toLowerCase() === normName)
    );
    if (hasInv || hasChk || hasJournal || target.openingBalance !== 0) {
      playAudioCue('warning', audioEnabled);
      const reasons = [
        hasInv ? 'فاکتور ثبت‌شده' : '',
        hasChk ? 'چک مرتبط' : '',
        hasJournal ? 'سند حسابداری' : '',
        target.openingBalance !== 0 ? 'مانده اول دوره غیرصفر' : '',
      ]
        .filter(Boolean)
        .join('، ');
      showToast(
        `حذف «${target.name}» به دلیل (${reasons}) مجاز نیست. وضعیت را به «غیرفعال/مسدود» تغییر دهید.`
      );
      return;
    }
    setParties((prev) => prev.filter((p) => p.id !== partyId));
    appendAudit('حذف طرف‌حساب بدون گردش', 'طرف‌حساب‌ها', `${target.code} - ${target.name}`);
    playAudioCue('click', audioEnabled);
    showToast(`طرف‌حساب بدون گردش «${target.name}» حذف شد.`);
  };

  const onBulkImportParties = (list: PartyRecord[]) => {
    if (!assertCanMutate('manage_parties')) return;
    let added = 0;
    let updated = 0;
    setParties((prev) => {
      const res = upsertCollectionByKey(prev, list, (p) => p.code, {
        prependNew: true,
        preserveExistingId: true,
      });
      added = res.added;
      updated = res.updated;
      return res.nextList;
    });
    appendAudit(
      'ورود گروهی اکسل/هلو طرف‌حساب‌ها',
      'طرف‌حساب‌ها',
      `${toPersianDigits(added)} جدید، ${toPersianDigits(updated)} به‌روزرسانی`
    );
    playAudioCue('success', audioEnabled);
    showToast(
      `${toPersianDigits(added)} طرف‌حساب اضافه و ${toPersianDigits(updated)} طرف‌حساب از اکسل/هلو به‌روزرسانی شد.`
    );
  };

  const onSettleCommission = ({
    brokerName,
    amountIrr,
    ratePct = 2,
  }: {
    brokerName: string;
    amountIrr: number;
    ratePct?: number;
  }) => {
    if (!assertCanMutate('manage_treasury')) return;
    const docNumber = generateNextDocNumber(journals);
    let j: JournalEntry;
    try {
      j = buildCommissionSettlementJournal({
        brokerName,
        amountIrr,
        ratePct,
        docNumber,
        accountMapping: company.autoAccountMapping,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'ثبت سند تسویه پورسانت مجاز نیست.');
      return;
    }
    setJournals((prev) => [j, ...prev]);
    appendAudit(
      'تسویه پورسانت واسطه / بازاریاب',
      ratePct === 2 ? 'طرف‌حساب‌ها' : 'کمیسیون‌ها',
      `${brokerName} · ${docNumber} · ${amountIrr.toLocaleString('en-US')} ریال`
    );
    playAudioCue('success', audioEnabled);
    showToast(`سند تسویه پورسانت ${brokerName} (${docNumber}) در دفتر روزنامه ثبت شد.`);
  };

  return {
    onAddInventoryMovement,
    onUpsertInventoryItem,
    onDeleteInventoryItem,
    onBulkImportItems,
    onBulkAdjustPrices,
    onEndorseCheque,
    onUpdateChequeStatus,
    onAddCheque,
    onUpdateCheque,
    onDeleteUnusedCheque,
    onBatchAddCheques,
    onAddBankTx,
    onFundTransfer,
    onRunMonthlyDepreciation,
    onUpdateCurrencyRate,
    onPostRevaluationJournal,
    onDisposeAsset,
    onAddAsset,
    onUpdateAsset,
    onDeleteAsset,
    onBulkImportAssets,
    onAddParty,
    onUpdateParty,
    onDeleteParty,
    onBulkImportParties,
    onSettleCommission,
  };
}
