import type { AccountingAppState } from '../../hooks/useAccountingApp';
import { normalizeAndValidateSayadiId } from '../../core/domain/accountingCore';
import { isValidShamsiDate, validateJournalForPosting } from '../../core/domain/accountingPrimitives';
import type { ChequeItem, JournalEntry } from '../../core/domain/types';
import { isDateInLockedPeriod } from '../../core/services/holooCorporateEngine';
import { playAudioCue } from '../../core/services/enterpriseEngines';
import { STORAGE_KEYS } from '../../core/storage/localStorage';

/**
 * Shared validation + posting helper for new journal entries (manual, AI, or quick entry).
 * Eliminates duplicated validation/audit/broadcast blocks across workspaces and modals.
 */
export function postValidatedJournalEntry(
  app: AccountingAppState,
  entry: JournalEntry,
  options: {
    auditAction: string;
    auditSection: string;
    auditSummary?: string;
    toastMessage: string;
    broadcast?: boolean;
  }
): boolean {
  const {
    accounts,
    appendAudit,
    assertCanMutate,
    audioEnabled,
    company,
    journals,
    recordOfflineMutationAndBroadcast,
    setJournals,
    showToast,
  } = app;

  if (!assertCanMutate('create_voucher')) return false;

  const validation = validateJournalForPosting({
    entry,
    accounts,
    lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
    requirePartyDimensions: Boolean(company.requirePartyDimensions),
  });
  if (!validation.valid) {
    playAudioCue('warning', audioEnabled);
    showToast(validation.errors[0]);
    return false;
  }

  const nextJournals = [entry, ...journals];
  setJournals(nextJournals);
  appendAudit(
    options.auditAction,
    options.auditSection,
    options.auditSummary ?? `${entry.docNumber}: ${entry.description}`,
    { entityRef: entry.docNumber }
  );
  if (options.broadcast) {
    recordOfflineMutationAndBroadcast(
      'journals',
      `ثبت سند ${entry.docNumber}`,
      entry.description,
      STORAGE_KEYS.journals,
      nextJournals
    );
  }
  playAudioCue('success', audioEnabled);
  showToast(options.toastMessage);
  return true;
}

/**
 * Shared validation + creation helper for cheques (assets tab, AI scanner, quick entry).
 */
export function createValidatedCheque(
  app: AccountingAppState,
  chk: ChequeItem,
  options: {
    auditAction: string;
    toastMessage: string;
    checkLockedPeriod?: boolean;
    validateIssueDate?: boolean;
  }
): boolean {
  const { appendAudit, assertCanMutate, audioEnabled, company, setCheques, showToast } = app;

  if (!assertCanMutate('manage_treasury')) return false;

  if (
    !isValidShamsiDate(chk.dueDate) ||
    (options.validateIssueDate && chk.issueDate && !isValidShamsiDate(chk.issueDate))
  ) {
    playAudioCue('warning', audioEnabled);
    showToast('تاریخ صدور یا سررسید چک از نظر تقویم شمسی معتبر نیست.');
    return false;
  }

  if (options.checkLockedPeriod) {
    const effectiveDate = chk.issueDate || chk.dueDate;
    if (effectiveDate && isDateInLockedPeriod(effectiveDate, company.lockedPeriodUntilShamsi)) {
      playAudioCue('warning', audioEnabled);
      showToast(`ثبت چک در دوره مالی قفل‌شده (تا ${company.lockedPeriodUntilShamsi}) مجاز نیست.`);
      return false;
    }
  }

  if (!Number.isFinite(chk.amount) || chk.amount <= 0) {
    playAudioCue('warning', audioEnabled);
    showToast('مبلغ چک باید بزرگ‌تر از صفر باشد.');
    return false;
  }

  let sayadiId: string | undefined;
  try {
    sayadiId = normalizeAndValidateSayadiId(chk.sayadiId);
  } catch (err) {
    playAudioCue('warning', audioEnabled);
    showToast(err instanceof Error ? err.message : 'شناسه صیادی ۱۶ رقمی معتبر نیست.');
    return false;
  }

  const normalizedCheque: ChequeItem = { ...chk, sayadiId };
  setCheques((prev) => [normalizedCheque, ...prev]);
  appendAudit(
    options.auditAction,
    'خزانه و چک‌ها',
    `${normalizedCheque.chequeNumber} - ${normalizedCheque.party}`
  );
  playAudioCue('success', audioEnabled);
  showToast(options.toastMessage);
  return true;
}

/**
 * Shared immutable bulk-upsert helper keyed by a normalized identifier (e.g. SKU, asset code, party code).
 */
export function upsertCollectionByKey<T extends { id?: string }>(
  existingList: T[],
  incomingList: T[],
  getKey: (item: T) => string,
  options?: { prependNew?: boolean; preserveExistingId?: boolean }
): { nextList: T[]; added: number; updated: number } {
  const byKey = new Map<string, number>();
  const nextList = [...existingList];

  nextList.forEach((item, idx) => {
    byKey.set(getKey(item).trim().toLowerCase(), idx);
  });

  let added = 0;
  let updated = 0;

  for (const incoming of incomingList) {
    const key = getKey(incoming).trim().toLowerCase();
    const existingIdx = byKey.get(key);
    if (existingIdx !== undefined) {
      const existing = nextList[existingIdx];
      nextList[existingIdx] = {
        ...existing,
        ...incoming,
        ...(options?.preserveExistingId && existing.id !== undefined ? { id: existing.id } : {}),
      };
      updated += 1;
    } else {
      if (options?.prependNew) {
        nextList.unshift(incoming);
        // Refresh indices after unshift
        byKey.clear();
        nextList.forEach((item, idx) => byKey.set(getKey(item).trim().toLowerCase(), idx));
      } else {
        byKey.set(key, nextList.length);
        nextList.push(incoming);
      }
      added += 1;
    }
  }

  return { nextList, added, updated };
}
