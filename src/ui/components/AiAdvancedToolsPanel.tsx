import React, { useMemo, useState } from 'react';
import { formatMoney, toPersianDigits } from '../../core/domain/accountingData';
import type {
  CurrencyUnit,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
} from '../../core/domain/types';
import {
  addAiBusinessRule,
  detectRecurringVouchers,
  getRuleMinMarginPct,
  loadAiBusinessRules,
  parseCustomerMessageToOrder,
  removeAiBusinessRule,
  saveAiBusinessRules,
  simulateFxAndCostPricing,
  translateStatementsToPlainPersian,
  type AiBusinessRule,
  type AiRuleKind,
  type ReminderTonePref,
} from '../../core/services/aiAdvancedCopilot';
import { Icon } from './Icon';

type AdvancedToolTab = 'order' | 'recurring' | 'fx_sim' | 'plain' | 'rules';

export interface AiAdvancedToolsPanelProps {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  parties: PartyRecord[];
  currencyUnit: CurrencyUnit;
  onCreateInvoiceFromAi?: (inv: InvoiceRecord) => void;
  onCreateJournalFromAi?: (entry: JournalEntry) => void;
  onNotify: (msg: string) => void;
}

const TOOL_TABS: { id: AdvancedToolTab; label: string; icon: string }[] = [
  { id: 'order', label: 'پیام به پیش‌فاکتور', icon: 'sms' },
  { id: 'recurring', label: 'اسناد تکراری', icon: 'event_repeat' },
  { id: 'fx_sim', label: 'شبیه‌ساز قیمت', icon: 'currency_exchange' },
  { id: 'plain', label: 'خلاصه ساده ۵ جمله‌ای', icon: 'menu_book' },
  { id: 'rules', label: 'حافظه و قواعد', icon: 'psychology' },
];

export const AiAdvancedToolsPanel: React.FC<AiAdvancedToolsPanelProps> = ({
  journals,
  invoices,
  inventory,
  parties,
  currencyUnit,
  onCreateInvoiceFromAi,
  onCreateJournalFromAi,
  onNotify,
}) => {
  const [tab, setTab] = useState<AdvancedToolTab>('order');
  const [rules, setRules] = useState<AiBusinessRule[]>(() => loadAiBusinessRules());
  const [orderText, setOrderText] = useState('');
  const [shockPct, setShockPct] = useState(15);
  const [targetMarginPct, setTargetMarginPct] = useState(() => getRuleMinMarginPct(loadAiBusinessRules(), 20));
  const [committedRecIds, setCommittedRecIds] = useState<Set<string>>(() => new Set());

  // Rules form state
  const [ruleKind, setRuleKind] = useState<AiRuleKind>('account_mapping');
  const [ruleKeyword, setRuleKeyword] = useState('');
  const [ruleAccountCode, setRuleAccountCode] = useState('6105');
  const [ruleAccountName, setRuleAccountName] = useState('');
  const [rulePartyName, setRulePartyName] = useState('');
  const [ruleTone, setRuleTone] = useState<ReminderTonePref>('polite');
  const [ruleMargin, setRuleMargin] = useState('20');
  const [ruleNote, setRuleNote] = useState('');

  const parsedOrder = useMemo(
    () =>
      orderText.trim().length > 2
        ? parseCustomerMessageToOrder({ text: orderText, inventory, parties })
        : null,
    [orderText, inventory, parties]
  );

  const recurringList = useMemo(() => detectRecurringVouchers(journals), [journals]);

  const fxSimulation = useMemo(
    () => simulateFxAndCostPricing({ inventory, costShockPct: shockPct, targetMarginPct }),
    [inventory, shockPct, targetMarginPct]
  );

  const plainStatements = useMemo(
    () => translateStatementsToPlainPersian({ journals, invoices, currencyUnit }),
    [journals, invoices, currencyUnit]
  );

  const persistRules = (next: AiBusinessRule[]) => {
    setRules(next);
    saveAiBusinessRules(next);
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (ruleKind === 'account_mapping') {
      if (!ruleKeyword.trim() || !ruleAccountCode.trim()) {
        onNotify('کلیدواژه و کد حساب را وارد کنید.');
        return;
      }
      persistRules(
        addAiBusinessRule(rules, {
          kind: 'account_mapping',
          keyword: ruleKeyword.trim(),
          accountCode: ruleAccountCode.trim(),
          accountName: ruleAccountName.trim() || undefined,
        })
      );
      setRuleKeyword('');
      setRuleAccountName('');
      onNotify('قاعده کدینگ حساب در حافظه دستیار ذخیره شد.');
    } else if (ruleKind === 'reminder_tone') {
      persistRules(
        addAiBusinessRule(rules, {
          kind: 'reminder_tone',
          partyName: rulePartyName.trim() || undefined,
          tone: ruleTone,
        })
      );
      setRulePartyName('');
      onNotify('لحن پیش‌فرض پیام یادآوری ذخیره شد.');
    } else if (ruleKind === 'min_margin_pct') {
      const m = Number(ruleMargin);
      if (!Number.isFinite(m) || m <= 0 || m > 90) {
        onNotify('درصد حداقل سود باید بین ۱ تا ۹۰ باشد.');
        return;
      }
      persistRules(addAiBusinessRule(rules, { kind: 'min_margin_pct', marginPct: m }));
      setTargetMarginPct(m);
      onNotify(`حداقل حاشیه سود هدف روی ${toPersianDigits(m)}٪ تنظیم شد.`);
    } else if (ruleNote.trim()) {
      persistRules(addAiBusinessRule(rules, { kind: 'note', note: ruleNote.trim() }));
      setRuleNote('');
      onNotify('یادداشت کسب‌وکار در حافظه دستیار ثبت شد.');
    }
  };

  return (
    <div className="mt-4 pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant space-y-3 text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-[12.5px] text-[var(--aura-text-primary)]">
          <Icon name="sparkles" className="w-4 h-4 text-[#6760FD]" />
          <span>دستیار عملیاتی و ابزارهای پیشرفته آفلاین</span>
        </div>
        <div className="flex flex-wrap gap-1">
          {TOOL_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[10.5px] font-bold cursor-pointer transition-colors ${
                tab === t.id
                  ? 'bg-[#6760FD] text-white shadow-sm'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container text-[var(--aura-text-secondary)] hover:bg-[var(--aura-surface-hover)]'
              }`}
            >
              <Icon name={t.icon} className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 1. Message-to-Order */}
      {tab === 'order' && (
        <div className="space-y-2.5 p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant">
          <p className="text-[11px] text-[var(--aura-text-secondary)]">
            متن سفارش مشتری از واتساپ، تلگرام یا ایتا را بچسبانید تا با کالاهای انبار و سطح قیمت مشتری تطبیق داده شود:
          </p>
          <textarea
            rows={3}
            value={orderText}
            onChange={(e) => setOrderText(e.target.value)}
            placeholder="مثلاً: سلام وقت بخیر، برای فروشگاه رضایی ۳ کارتن ... و ۲ عدد ... پیش‌فاکتور بزنید"
            className="w-full p-2.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11.5px] outline-none focus:border-[#6760FD]"
          />
          {parsedOrder && (
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span>
                  طرف‌حساب شناسایی‌شده:{' '}
                  <strong>{parsedOrder.matchedParty?.name || 'یافت نشد (مشتری عمومی)'}</strong>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#6760FD]/12 text-[#6760FD] font-bold">
                  سطح قیمت: {parsedOrder.priceTier}
                </span>
              </div>
              {parsedOrder.lines.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
                  <table className="w-full text-[11px]">
                    <thead className="bg-light-surface-container-low dark:bg-dark-surface-container">
                      <tr>
                        <th className="p-2 text-right">کالا</th>
                        <th className="p-2 text-center">تعداد</th>
                        <th className="p-2 text-end">فی</th>
                        <th className="p-2 text-end">جمع</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {parsedOrder.lines.map((l) => (
                        <tr key={l.inventoryItem.id}>
                          <td className="p-2">
                            <span className="font-semibold">{l.inventoryItem.name}</span>
                            {l.stockWarning && (
                              <span className="ms-1.5 text-[10px] text-rose-600 font-bold">
                                (کمبود موجودی)
                              </span>
                            )}
                          </td>
                          <td className="p-2 text-center tabular-nums">{toPersianDigits(l.quantity)}</td>
                          <td className="p-2 text-end tabular-nums sensitive-money">
                            {formatMoney(l.unitPriceIrr, currencyUnit, false)}
                          </td>
                          <td className="p-2 text-end tabular-nums font-bold sensitive-money">
                            {formatMoney(l.lineTotalIrr, currencyUnit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-[11px] text-amber-700 dark:text-amber-300">
                  کالای منطبقی در انبار پیدا نشد؛ نام یا کد کالا را دقیق‌تر بنویسید.
                </div>
              )}
              {parsedOrder.draftProforma && onCreateInvoiceFromAi && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="font-bold tabular-nums sensitive-money">
                    جمع پیش‌فاکتور: {formatMoney(parsedOrder.grandTotalIrr, currencyUnit)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!parsedOrder.draftProforma) return;
                      onCreateInvoiceFromAi(parsedOrder.draftProforma);
                      setOrderText('');
                      onNotify(`پیش‌فاکتور ${parsedOrder.draftProforma.invoiceNumber} با موفقیت ایجاد شد.`);
                    }}
                    className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                  >
                    ایجاد پیش‌فاکتور پیش‌نویس
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2. Recurring Vouchers Detector */}
      {tab === 'recurring' && (
        <div className="space-y-2">
          {recurringList.length === 0 ? (
            <div className="p-4 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant text-[11.5px] text-[var(--aura-text-secondary)]">
              هنوز الگوی سند تکراری ماهانه‌ای (حداقل ۲ تکرار مشابه در دفتر روزنامه) شناسایی نشده است.
            </div>
          ) : (
            recurringList.map((rec) => {
              const done = committedRecIds.has(rec.id);
              return (
                <div
                  key={rec.id}
                  className="p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold truncate">{rec.description}</div>
                    <div className="text-[10.5px] text-[var(--aura-text-secondary)] tabular-nums">
                      {rec.accountCode} · {rec.accountName} · تکرار: {toPersianDigits(rec.occurrences)} بار · آخرین ثبت: {toPersianDigits(rec.lastDate)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold tabular-nums sensitive-money">
                      {formatMoney(rec.averageAmountIrr, currencyUnit)}
                    </span>
                    {onCreateJournalFromAi && (
                      <button
                        type="button"
                        disabled={done}
                        onClick={() => {
                          onCreateJournalFromAi(rec.suggestedDraft);
                          setCommittedRecIds((prev) => new Set(prev).add(rec.id));
                          onNotify(`پیش‌نویس سند دوره‌ای «${rec.description}» ثبت شد.`);
                        }}
                        className="h-7 px-2.5 rounded-lg bg-[#6760FD] text-white font-bold text-[10.5px] disabled:opacity-45 cursor-pointer"
                      >
                        {done ? 'ثبت شد' : 'ثبت پیش‌نویس'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 3. FX / Inflation Margin & Pricing Simulator */}
      {tab === 'fx_sim' && (
        <div className="space-y-3 p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
            <label className="flex flex-col gap-1">
              <div className="flex justify-between font-bold">
                <span>افزایش نرخ ارز / بهای خرید</span>
                <span className="tabular-nums text-[#6760FD]">{toPersianDigits(shockPct)}٪+</span>
              </div>
              <input
                type="range"
                min={0}
                max={80}
                step={5}
                value={shockPct}
                onChange={(e) => setShockPct(Number(e.target.value))}
              />
            </label>
            <label className="flex flex-col gap-1">
              <div className="flex justify-between font-bold">
                <span>حداقل حاشیه سود هدف</span>
                <span className="tabular-nums text-emerald-600">{toPersianDigits(targetMarginPct)}٪</span>
              </div>
              <input
                type="range"
                min={5}
                max={60}
                step={1}
                value={targetMarginPct}
                onChange={(e) => setTargetMarginPct(Number(e.target.value))}
              />
            </label>
          </div>
          <div className="text-[11px] font-semibold">
            کالاهای نیازمند اصلاح قیمت: <strong className="text-rose-600 tabular-nums">{toPersianDigits(fxSimulation.atRiskCount)}</strong> از {toPersianDigits(fxSimulation.items.length)} قلم
          </div>
          <div className="max-h-56 overflow-y-auto rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
            <table className="w-full text-[10.5px]">
              <thead className="sticky top-0 bg-light-surface-container-low dark:bg-dark-surface-container">
                <tr>
                  <th className="p-2 text-right">کالا</th>
                  <th className="p-2 text-center">سود جدید</th>
                  <th className="p-2 text-end">عمده پیشنهادی</th>
                  <th className="p-2 text-end">خرده پیشنهادی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {fxSimulation.items.slice(0, 8).map((it) => (
                  <tr key={it.itemId} className={it.atRisk ? 'bg-rose-500/6' : ''}>
                    <td className="p-2 font-semibold truncate max-w-[140px]">{it.name}</td>
                    <td className={`p-2 text-center font-bold tabular-nums ${it.atRisk ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {toPersianDigits(it.shockedMarginPct)}٪
                    </td>
                    <td className="p-2 text-end tabular-nums sensitive-money">
                      {formatMoney(it.suggestedWholesaleIrr, currencyUnit, false)}
                    </td>
                    <td className="p-2 text-end tabular-nums font-bold sensitive-money">
                      {formatMoney(it.suggestedRetailIrr, currencyUnit, false)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. Plain-Persian Executive Translator */}
      {tab === 'plain' && (
        <div className="p-3.5 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant space-y-2">
          <div className="font-bold text-[12px] text-[var(--aura-text-primary)]">
            ترجمه ساده ترازنامه و سود و زیان به زبان روزمره مدیر:
          </div>
          <ul className="space-y-1.5 text-[11.5px] leading-6">
            {plainStatements.sentences.map((s, idx) => (
              <li key={idx} className="p-2 rounded-lg bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-low border border-light-outline-variant/60">
                {s}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 5. Persistent AI Business Memory & Rules */}
      {tab === 'rules' && (
        <div className="space-y-2.5 p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant">
          <form onSubmit={handleAddRule} className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              <select
                value={ruleKind}
                onChange={(e) => setRuleKind(e.target.value as AiRuleKind)}
                className="h-8 px-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
              >
                <option value="account_mapping">قاعده کدینگ خودکار</option>
                <option value="reminder_tone">لحن یادآوری مشتری</option>
                <option value="min_margin_pct">حداقل حاشیه سود هدف</option>
                <option value="note">یادداشت کسب‌وکار</option>
              </select>

              {ruleKind === 'account_mapping' && (
                <>
                  <input
                    type="text"
                    value={ruleKeyword}
                    onChange={(e) => setRuleKeyword(e.target.value)}
                    placeholder="کلیدواژه (مثلاً اسنپ)"
                    className="h-8 px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] flex-1 min-w-[110px]"
                  />
                  <input
                    type="text"
                    value={ruleAccountCode}
                    onChange={(e) => setRuleAccountCode(e.target.value)}
                    placeholder="کد حساب (6104)"
                    className="h-8 px-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] w-24 tabular-nums"
                  />
                </>
              )}

              {ruleKind === 'reminder_tone' && (
                <>
                  <input
                    type="text"
                    value={rulePartyName}
                    onChange={(e) => setRulePartyName(e.target.value)}
                    placeholder="نام مشتری (خالی = همه)"
                    className="h-8 px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] flex-1 min-w-[120px]"
                  />
                  <select
                    value={ruleTone}
                    onChange={(e) => setRuleTone(e.target.value as ReminderTonePref)}
                    className="h-8 px-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                  >
                    <option value="friendly">دوستانه</option>
                    <option value="polite">محترمانه</option>
                    <option value="formal">رسمی</option>
                  </select>
                </>
              )}

              {ruleKind === 'min_margin_pct' && (
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={ruleMargin}
                  onChange={(e) => setRuleMargin(e.target.value)}
                  placeholder="٪"
                  className="h-8 px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] w-24 tabular-nums"
                />
              )}

              {ruleKind === 'note' && (
                <input
                  type="text"
                  value={ruleNote}
                  onChange={(e) => setRuleNote(e.target.value)}
                  placeholder="قانون یا یادداشت مهم فروشگاه..."
                  className="h-8 px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] flex-1 min-w-[150px]"
                />
              )}

              <button
                type="submit"
                className="h-8 px-3 rounded-lg bg-[#6760FD] text-white font-bold text-[11px] cursor-pointer"
              >
                ذخیره قاعده
              </button>
            </div>
          </form>

          {rules.length === 0 ? (
            <div className="text-[11px] text-[var(--aura-text-secondary)]">
              قواعد ذخیره شده اینجا در پیشنهاد کد حساب، شبیه‌ساز قیمت و پیام یادآوری مشتری به‌طور خودکار اعمال می‌شوند.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {rules.map((r) => (
                <div
                  key={r.id}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="truncate">
                    {r.kind === 'account_mapping' && `کدینگ: «${r.keyword}» ← حساب ${r.accountCode}`}
                    {r.kind === 'reminder_tone' && `لحن یادآوری ${r.partyName ? `(${r.partyName})` : '(پیش‌فرض)'}: ${r.tone === 'friendly' ? 'دوستانه' : r.tone === 'formal' ? 'رسمی' : 'محترمانه'}`}
                    {r.kind === 'min_margin_pct' && `حداقل حاشیه سود هدف: ${toPersianDigits(r.marginPct ?? 0)}٪`}
                    {r.kind === 'note' && `یادداشت: ${r.note}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => persistRules(removeAiBusinessRule(rules, r.id))}
                    aria-label="حذف قاعده"
                    className="text-rose-500 hover:bg-rose-500/10 p-1 rounded cursor-pointer shrink-0"
                  >
                    <Icon name="delete" className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
