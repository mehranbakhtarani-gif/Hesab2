import React, { useState } from 'react';
import { HoldToConfirmButton } from './MotionPrimitives';
import { formatMoney, getTodayShamsi, toPersianDigits } from '../../core/domain/accountingData';
import { normalizeFiscalYearCode } from '../../core/domain/accountingCore';
import { isValidShamsiDate } from '../../core/domain/accountingPrimitives';
import type { CurrencyUnit, FixedAsset, InventoryItem, JournalEntry } from '../../core/domain/types';
import {
  buildAssetLifecycleJournal,
  buildProductionCompletionJournal,
  buildStocktakingAdjustmentJournal,
  computeLiveCenterRollupDetailed,
  computeProductionVariance,
  computeStocktakingVariance,
  generateNextCategoryCode,
  type AssetLifecycleEvent,
  type CustomPriceListRecord,
  type EnterprisePlusState,
  type MultiLevelCenterNode,
  type ProductCategoryNode,
  type ProductionOrderRecord,
  type SerialLotRecord,
  type StocktakingSessionRecord,
} from '../../core/services/enterprisePlusStore';
import { Icon } from './Icon';
import { QrCodeSvg } from './QrCodeSvg';
import { AmountInput } from './UiPrimitives';

interface SharedProps {
  state: EnterprisePlusState;
  onUpdate: (updater: (prev: EnterprisePlusState) => EnterprisePlusState) => void;
  currencyUnit: CurrencyUnit;
  inventory: InventoryItem[];
  journals?: JournalEntry[];
  assets: FixedAsset[];
  accountMapping?: import('../../core/domain/types').AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  accounts?: import('../../core/domain/types').AccountNode[];
  onNotify: (msg: string) => void;
  onPostJournal?: (entry: JournalEntry) => void;
  onAdjustInventory?: (deltas: Array<{ sku: string; deltaQty: number; reason: string; refDoc: string }>) => void;
  onUpdateAsset?: (assetCode: string, patch: Partial<FixedAsset>) => void;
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
 * 1. 3-LEVEL CATEGORIES, CUSTOM PRICE LISTS & PRODUCT IMAGES
 * ============================================================================ */
export const CatalogDepthPanel: React.FC<SharedProps> = ({
  state,
  onUpdate,
  currencyUnit,
  inventory,
  onNotify,
  fiscalYear = '1404',
}) => {
  const fy = normalizeFiscalYearCode(fiscalYear);
  const [catName, setCatName] = useState('');
  const [catLevel, setCatLevel] = useState<1 | 2 | 3>(1);
  const [catParentId, setCatParentId] = useState('');

  const [plTitle, setPlTitle] = useState('');
  const [plTarget, setPlTarget] = useState('vip');
  const [plSku, setPlSku] = useState(inventory[0]?.sku ?? '');
  const [plPrice, setPlPrice] = useState('395000');

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const parentId = catLevel === 1 ? undefined : catParentId || undefined;
    const nextCode = generateNextCategoryCode(state.categories, catLevel, parentId);
    const node: ProductCategoryNode = {
      id: `cat-${Date.now()}`,
      code: nextCode,
      name: catName.trim(),
      level: catLevel,
      parentId,
    };
    onUpdate((prev) => ({ ...prev, categories: [...prev.categories, node] }));
    setCatName('');
    onNotify(`دسته سطح ${toPersianDigits(catLevel)} با کد ${nextCode} ایجاد شد.`);
  };

  const handleAddPriceList = (e: React.FormEvent) => {
    e.preventDefault();
    if (!plTitle.trim()) return;
    const product = inventory.find((i) => i.sku === plSku);
    const list: CustomPriceListRecord = {
      id: `pl-${Date.now()}`,
      title: plTitle.trim(),
      targetType: 'tier',
      targetValue: plTarget,
      validFrom: getTodayShamsi(),
      validTo: `${toPersianDigits(fy)}/12/29`,
      active: true,
      overrides: [
        {
          sku: plSku || 'SKU-001',
          productName: product?.name ?? plSku,
          specialUnitPriceIrr: Math.max(0, Number(plPrice) || 0),
          tiers: [
            { minQty: 100, discountPct: 2 },
            { minQty: 500, discountPct: 5 },
          ],
        },
      ],
    };
    onUpdate((prev) => ({ ...prev, priceLists: [list, ...prev.priceLists] }));
    setPlTitle('');
    onNotify(`لیست قیمت «${list.title}» ذخیره شد.`);
  };

  const handleImageUpload = (sku: string, file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('لطفاً یک فایل تصویری معتبر انتخاب کنید.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 220;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/webp', 0.8);
        onUpdate((prev) => ({
          ...prev,
          productImages: { ...prev.productImages, [sku]: dataUrl },
        }));
        onNotify(`تصویر کالا برای ${sku} ذخیره شد.`);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const parentOptions = state.categories.filter((c) => c.level === catLevel - 1);

  return (
    <div className="space-y-6">
      {/* 3-level Categories */}
      <div className="space-y-3">
        <h3 className="text-[14px] font-bold">کدینگ و دسته‌بندی ۳سطحی کالا</h3>
        <form onSubmit={handleAddCategory} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">سطح دسته</span>
            <select
              value={catLevel}
              onChange={(e) => {
                const lv = Number(e.target.value) as 1 | 2 | 3;
                setCatLevel(lv);
                setCatParentId('');
              }}
              className={inputCls}
            >
              <option value={1}>سطح ۱ (گروه اصلی)</option>
              <option value={2}>سطح ۲ (گروه فرعی)</option>
              <option value={3}>سطح ۳ (زیرگروه کالا)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">گروه والد</span>
            <select
              value={catParentId}
              disabled={catLevel === 1}
              onChange={(e) => setCatParentId(e.target.value)}
              className={`${inputCls} disabled:opacity-50`}
            >
              <option value="">{catLevel === 1 ? 'بدون والد' : 'انتخاب والد...'}</option>
              {parentOptions.map((p) => (
                <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">نام گروه جدید</span>
            <input value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="مثلاً نخ اکریلیک" className={inputCls} />
          </label>
          <button type="submit" className={btnPrimaryCls}>افزودن با کد خودکار</button>
        </form>

        <div className="divide-y divide-light-outline-variant/60 text-[12px]">
          {[...state.categories]
            .sort((a, b) => a.code.localeCompare(b.code))
            .map((cat) => (
              <div
                key={cat.id}
                className="py-2 flex items-center justify-between gap-2"
                style={{ paddingInlineStart: `${(cat.level - 1) * 20}px` }}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-light-on-surface-variant">{cat.code}</span>
                  <span className={cat.level === 1 ? 'font-bold' : cat.level === 2 ? 'font-semibold' : ''}>
                    {cat.name}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-light-on-surface-variant">سطح {toPersianDigits(cat.level)}</span>
                  <HoldToConfirmButton
                    label="حذف"
                    holdLabel="حذف..."
                    onConfirm={() => {
                      const hasChildren = state.categories.some((c) => c.parentId === cat.id);
                      if (hasChildren) {
                        onNotify('ابتدا زیرگروه‌های این دسته‌بندی را حذف کنید.');
                        return;
                      }
                      onUpdate((prev) => ({
                        ...prev,
                        categories: prev.categories.filter((c) => c.id !== cat.id),
                      }));
                      onNotify(`دسته‌بندی «${cat.name}» حذف شد.`);
                    }}
                    className="px-2 py-0.5 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                  />
                </div>
              </div>
            ))}
        </div>
      </div>

      {/* Custom Price Lists */}
      <div className="pt-4 border-t border-light-outline-variant/60 space-y-3">
        <h3 className="text-[14px] font-bold">لیست قیمت اختصاصی و تخفیف پلکانی</h3>
        <form onSubmit={handleAddPriceList} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">عنوان لیست قیمت</span>
            <input value={plTitle} onChange={(e) => setPlTitle(e.target.value)} placeholder="جشنواره زمستانه" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">گروه هدف</span>
            <select value={plTarget} onChange={(e) => setPlTarget(e.target.value)} className={inputCls}>
              <option value="vip">مشتریان ویژه (VIP)</option>
              <option value="partner">همکاری / بنکداری</option>
              <option value="wholesale">عمده</option>
              <option value="retail">مصرف‌کننده</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">کالا</span>
            <select value={plSku} onChange={(e) => setPlSku(e.target.value)} className={inputCls}>
              {inventory.map((it) => <option key={it.id} value={it.sku}>{it.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">قیمت ویژه (ریال)</span>
            <AmountInput value={plPrice} onValueChange={setPlPrice} className={inputCls} ariaLabel="قیمت ویژه" />
          </label>
          <button type="submit" className={btnPrimaryCls}>ثبت لیست قیمت</button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
          {state.priceLists.map((pl) => (
            <div key={pl.id} className="p-3 rounded-xl bg-light-surface-container-low/40 dark:bg-dark-surface-container/40 border border-light-outline-variant/60 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-[13px]">{pl.title}</strong>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    {toPersianDigits(pl.validFrom)} تا {toPersianDigits(pl.validTo)}
                  </span>
                  <HoldToConfirmButton
                    label="حذف"
                    holdLabel="حذف..."
                    onConfirm={() => {
                      onUpdate((prev) => ({
                        ...prev,
                        priceLists: prev.priceLists.filter((it) => it.id !== pl.id),
                      }));
                      onNotify(`لیست قیمت «${pl.title}» حذف شد.`);
                    }}
                    className="px-2 py-0.5 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                  />
                </div>
              </div>
              {pl.overrides.map((ov, i) => (
                <div key={i} className="flex items-center justify-between text-[11.5px] pt-1 border-t border-light-outline-variant/40">
                  <span>{ov.productName}</span>
                  <span className="font-semibold tabular-nums sensitive-money">
                    {formatMoney(ov.specialUnitPriceIrr, currencyUnit)}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Product Images */}
      <div className="pt-4 border-t border-light-outline-variant/60 space-y-3">
        <h3 className="text-[14px] font-bold">گالری تصویر کالاها (ذخیره محلی فشرده)</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {inventory.slice(0, 10).map((item) => {
            const imgUrl = state.productImages[item.sku];
            return (
              <div key={item.id} className="p-2.5 rounded-xl bg-light-surface-container-low/40 dark:bg-dark-surface-container/40 border border-light-outline-variant/60 flex flex-col gap-2 text-[11.5px]">
                <div className="aspect-square rounded-lg overflow-hidden bg-light-surface-container dark:bg-dark-surface-container-high flex items-center justify-center">
                  {imgUrl ? (
                    <img src={imgUrl} alt={item.name} className="w-full h-full object-cover" />
                  ) : (
                    <Icon name="inventory_2" className="w-8 h-8 text-light-on-surface-variant/50" />
                  )}
                </div>
                <div className="font-semibold truncate">{item.name}</div>
                <label className={`${btnGhostCls} w-full text-center`}>
                  <span>{imgUrl ? 'تعویض تصویر' : 'افزودن تصویر'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImageUpload(item.sku, e.target.files?.[0])}
                  />
                </label>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. FORMAL STOCKTAKING & SERIAL/IMEI/EXPIRY TRACKING
 * ============================================================================ */
export const StocktakingAndSerialsPanel: React.FC<SharedProps> = ({
  state,
  onUpdate,
  currencyUnit,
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
  const [newSerialSku, setNewSerialSku] = useState(inventory[0]?.sku ?? '');
  const [newSerialCode, setNewSerialCode] = useState('');
  const [newBatch, setNewBatch] = useState('');
  const [newExpiry, setNewExpiry] = useState(() => `${toPersianDigits(String(Number(fy) + 2))}/09/30`);

  const handleStartSession = () => {
    const session: StocktakingSessionRecord = {
      id: `stk-${Date.now()}`,
      sessionCode: `INV-CNT-${fy}-${String(state.stocktakings.length + 1).padStart(2, '0')}`,
      warehouse: inventory[0]?.warehouse ?? 'انبار مرکزی FIFO',
      date: getTodayShamsi(),
      frozen: true,
      committeeMembers: 'مدیر انبار · حسابرس داخلی',
      status: 'شمارش اول',
      lines: inventory.slice(0, 8).map((it) => ({
        sku: it.sku,
        productName: it.name,
        systemQty: it.qtyOnHand,
        unitCostIrr: it.fifoUnitCost,
        count1: null,
        count2: null,
        count3: null,
        finalQty: null,
      })),
    };
    onUpdate((prev) => ({ ...prev, stocktakings: [session, ...prev.stocktakings] }));
    onNotify(`جلسه انبارگردانی رسمی ${session.sessionCode} ایجاد و انبار قفل شد.`);
  };

  const updateCount = (sessionId: string, sku: string, field: 'count1' | 'count2' | 'count3', raw: string) => {
    const val = raw.trim() === '' ? null : Math.max(0, Number(raw) || 0);
    onUpdate((prev) => ({
      ...prev,
      stocktakings: prev.stocktakings.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              lines: s.lines.map((l) => (l.sku === sku ? { ...l, [field]: val, finalQty: val ?? l.finalQty } : l)),
            }
          : s
      ),
    }));
  };

  const finalizeSession = (sessionId: string) => {
    const target = state.stocktakings.find((s) => s.id === sessionId);
    if (!target || target.status === 'نهایی شده') return;
    // Validate and build stocktaking adjustment journal BEFORE mutating session or inventory
    let entry: JournalEntry | null = null;
    if (onPostJournal && getNextDocNumber) {
      try {
        entry = buildStocktakingAdjustmentJournal({
          session: target,
          docNumber: getNextDocNumber(),
          accountMapping,
          lockedPeriodUntilShamsi,
          accounts,
        });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'ثبت سند انبارگردانی در دوره جاری مجاز نیست.');
        return;
      }
    }
    onUpdate((prev) => ({
      ...prev,
      stocktakings: prev.stocktakings.map((s) =>
        s.id === sessionId ? { ...s, status: 'نهایی شده', frozen: false } : s
      ),
    }));
    const deltas = target.lines
      .map((line) => {
        const measured = line.finalQty ?? line.count3 ?? line.count2 ?? line.count1;
        if (measured === null) return null;
        const diff = measured - line.systemQty;
        if (diff === 0) return null;
        return {
          sku: line.sku,
          deltaQty: diff,
          reason: `تعدیل انبارگردانی ${target.sessionCode}`,
          refDoc: target.sessionCode,
        };
      })
      .filter((d): d is NonNullable<typeof d> => d !== null);
    if (deltas.length > 0 && onAdjustInventory) {
      onAdjustInventory(deltas);
    }
    if (entry && onPostJournal) {
      onPostJournal(entry);
      onNotify(`انبارگردانی نهایی شد، ${toPersianDigits(deltas.length)} کالا تعدیل و سند ${entry.docNumber} صادر گردید.`);
      return;
    }
    onNotify('صورت‌جلسه انبارگردانی نهایی شد و قفل انبار آزاد گردید.');
  };

  const handleAddSerial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSerialCode.trim()) return;
    if (newExpiry.trim() && !isValidShamsiDate(newExpiry.trim())) {
      onNotify('تاریخ انقضا معتبر نیست (فرمت صحیح: ۱۴۰۶/۰۹/۳۰).');
      return;
    }
    const item = inventory.find((i) => i.sku === newSerialSku);
    const rec: SerialLotRecord = {
      id: `ser-${Date.now()}`,
      sku: newSerialSku,
      productName: item?.name ?? newSerialSku,
      serialOrImei: newSerialCode.trim(),
      batchCode: newBatch.trim() || undefined,
      expiryDate: newExpiry.trim() || undefined,
      warehouse: item?.warehouse ?? 'انبار مرکزی FIFO',
      status: 'موجود',
    };
    onUpdate((prev) => ({ ...prev, serialLots: [rec, ...prev.serialLots] }));
    setNewSerialCode('');
    onNotify(`سریال ${rec.serialOrImei} ثبت شد.`);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[14px] font-bold">انبارگردانی رسمی (۳ شمارشه با صورت‌جلسه و قفل انبار)</h3>
          <button type="button" onClick={handleStartSession} className={btnPrimaryCls}>
            شروع جلسه انبارگردانی جدید
          </button>
        </div>

        {state.stocktakings.map((stk) => {
          const v = computeStocktakingVariance(stk);
          return (
            <div key={stk.id} className="p-3.5 rounded-xl bg-light-surface-container-low/40 dark:bg-dark-surface-container/40 border border-light-outline-variant/60 space-y-3 text-[12px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="font-mono text-[13px]">{stk.sessionCode}</strong>
                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant ms-2 tabular-nums">
                    {stk.warehouse} · {toPersianDigits(stk.date)} · {stk.status} {stk.frozen ? '(قفل انبار فعال)' : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11.5px] tabular-nums">
                    کسری: <strong className="text-rose-600 dark:text-rose-400 sensitive-money">{formatMoney(v.shortageValueIrr, currencyUnit)}</strong> ·
                    اضافی: <strong className="text-emerald-700 dark:text-emerald-400 sensitive-money">{formatMoney(v.surplusValueIrr, currencyUnit)}</strong>
                  </span>
                  {stk.status !== 'نهایی شده' && (
                    <>
                      <button type="button" onClick={() => finalizeSession(stk.id)} className={btnGhostCls}>
                        تایید نهایی صورت‌جلسه
                      </button>
                      <HoldToConfirmButton
                        label="حذف"
                        holdLabel="حذف..."
                        onConfirm={() => {
                          onUpdate((prev) => ({
                            ...prev,
                            stocktakings: prev.stocktakings.filter((it) => it.id !== stk.id),
                          }));
                          onNotify(`صورت‌جلسه انبارگردانی ${stk.sessionCode} حذف شد.`);
                        }}
                        className="px-2 py-1 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                      />
                    </>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-right border-collapse">
                  <thead>
                    <tr className="border-b border-light-outline-variant text-light-on-surface-variant text-[11px]">
                      <th className="py-1.5 px-2">کالا</th>
                      <th className="py-1.5 px-2 text-center">موجودی سیستم</th>
                      <th className="py-1.5 px-2 text-center">شمارش ۱</th>
                      <th className="py-1.5 px-2 text-center">شمارش ۲</th>
                      <th className="py-1.5 px-2 text-center">شمارش ۳</th>
                      <th className="py-1.5 px-2 text-center">مغایرت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant/40">
                    {stk.lines.map((l) => {
                      const measured = l.finalQty ?? l.count3 ?? l.count2 ?? l.count1;
                      const diff = measured === null ? null : measured - l.systemQty;
                      return (
                        <tr key={l.sku}>
                          <td className="py-2 px-2 font-semibold">{l.productName}</td>
                          <td className="py-2 px-2 text-center tabular-nums">{toPersianDigits(l.systemQty)}</td>
                          {(['count1', 'count2', 'count3'] as const).map((f) => (
                            <td key={f} className="py-1.5 px-1 text-center">
                              <input
                                type="number"
                                disabled={stk.status === 'نهایی شده'}
                                value={l[f] ?? ''}
                                onChange={(e) => updateCount(stk.id, l.sku, f, e.target.value)}
                                className="w-20 px-2 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-center tabular-nums text-[11.5px]"
                              />
                            </td>
                          ))}
                          <td className={`py-2 px-2 text-center font-bold tabular-nums ${diff === null ? '' : diff < 0 ? 'text-rose-600 dark:text-rose-400' : diff > 0 ? 'text-emerald-700 dark:text-emerald-400' : ''}`}>
                            {diff === null ? '—' : toPersianDigits(diff)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>

      {/* Serial / IMEI & Expiry */}
      <div className="pt-4 border-t border-light-outline-variant/60 space-y-3">
        <h3 className="text-[14px] font-bold">رهگیری شماره سریال / IMEI، بچ و تاریخ انقضا</h3>
        <form onSubmit={handleAddSerial} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">کالا</span>
            <select value={newSerialSku} onChange={(e) => setNewSerialSku(e.target.value)} className={inputCls}>
              {inventory.map((it) => <option key={it.id} value={it.sku}>{it.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">شماره سریال / IMEI</span>
            <input value={newSerialCode} onChange={(e) => setNewSerialCode(e.target.value)} placeholder={`SN-${fy}-...`} className={`${inputCls} font-mono`} dir="ltr" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">کد بچ</span>
            <input value={newBatch} onChange={(e) => setNewBatch(e.target.value)} placeholder="BATCH-B1" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">تاریخ انقضا</span>
            <input value={newExpiry} onChange={(e) => setNewExpiry(e.target.value)} className={inputCls} />
          </label>
          <button type="submit" className={btnPrimaryCls}>ثبت سریال</button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">سریال / IMEI</th>
                <th className="py-2 px-2">کالا</th>
                <th className="py-2 px-2">بچ</th>
                <th className="py-2 px-2">تاریخ انقضا</th>
                <th className="py-2 px-2 text-center">وضعیت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60">
              {state.serialLots.map((s) => (
                <tr key={s.id}>
                  <td className="py-2 px-2 font-mono font-semibold">{s.serialOrImei}</td>
                  <td className="py-2 px-2">{s.productName}</td>
                  <td className="py-2 px-2 font-mono">{s.batchCode ?? '—'}</td>
                  <td className="py-2 px-2 tabular-nums">{s.expiryDate ?? '—'}</td>
                  <td className="py-2 px-2 text-center">
                    <div className="inline-flex items-center gap-1.5">
                      <span>{s.status}</span>
                      <HoldToConfirmButton
                        label="حذف"
                        holdLabel="حذف..."
                        onConfirm={() => {
                          onUpdate((prev) => ({
                            ...prev,
                            serialLots: prev.serialLots.filter((it) => it.id !== s.id),
                          }));
                          onNotify(`سریال/بچ ${s.serialOrImei} حذف شد.`);
                        }}
                        className="px-2 py-0.5 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. PRODUCTION ORDERS, WIP, VARIANCE & REVERSAL
 * ============================================================================ */
export const ProductionDepthPanel: React.FC<SharedProps> = ({
  state,
  onUpdate,
  currencyUnit,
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
  const [sku, setSku] = useState(inventory[0]?.sku ?? '');
  const [plannedQty, setPlannedQty] = useState('500');
  const [stdCost, setStdCost] = useState('150000000');
  const [actCost, setActCost] = useState('156000000');
  const [overhead, setOverhead] = useState('22000000');

  const handleAddOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const item = inventory.find((i) => i.sku === sku);
    const pQty = Math.max(1, Number(plannedQty) || 1);
    const order: ProductionOrderRecord = {
      id: `po-${Date.now()}`,
      orderNumber: `PRD-${fy}-${String(41 + state.productionOrders.length).padStart(3, '0')}`,
      productSku: sku,
      productName: item?.name ?? sku,
      date: getTodayShamsi(),
      plannedQty: pQty,
      completedQty: pQty,
      wipQty: 0,
      standardMaterialCostIrr: Math.max(0, Number(stdCost) || 0),
      actualMaterialCostIrr: Math.max(0, Number(actCost) || 0),
      overheadCostIrr: Math.max(0, Number(overhead) || 0),
      status: 'تکمیل شده',
    };
    // Validate and build production journal BEFORE mutating orders or inventory
    let entry: JournalEntry | null = null;
    if (onPostJournal && getNextDocNumber) {
      try {
        entry = buildProductionCompletionJournal({
          order,
          docNumber: getNextDocNumber(),
          accountMapping,
          lockedPeriodUntilShamsi,
          accounts,
        });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'ثبت سند تولید در دوره جاری مجاز نیست.');
        return;
      }
    }
    onUpdate((prev) => ({ ...prev, productionOrders: [order, ...prev.productionOrders] }));
    if (onAdjustInventory) {
      onAdjustInventory([
        {
          sku: order.productSku,
          deltaQty: order.completedQty,
          reason: `رسید تولید ${order.orderNumber}`,
          refDoc: order.orderNumber,
        },
      ]);
    }
    if (entry && onPostJournal) {
      onPostJournal(entry);
      onNotify(`سفارش تولید ${order.orderNumber} با موجودی انبار و سند ${entry.docNumber} ثبت شد.`);
      return;
    }
    onNotify(`سفارش تولید ${order.orderNumber} ثبت شد.`);
  };

  const reverseOrder = (id: string) => {
    const target = state.productionOrders.find((o) => o.id === id);
    if (!target || target.status === 'برگشت خورده') return;
    // Validate and build reversal journal BEFORE mutating orders or inventory
    let entry: JournalEntry | null = null;
    if (onPostJournal && getNextDocNumber) {
      try {
        entry = buildProductionCompletionJournal({
          order: target,
          docNumber: getNextDocNumber(),
          isReversal: true,
          accountMapping,
          lockedPeriodUntilShamsi,
          accounts,
        });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'ثبت سند برگشت تولید در دوره جاری مجاز نیست.');
        return;
      }
    }
    onUpdate((prev) => ({
      ...prev,
      productionOrders: prev.productionOrders.map((o) =>
        o.id === id ? { ...o, status: 'برگشت خورده', reversalReason: 'برگشت از تولید به درخواست واحد کنترل کیفیت' } : o
      ),
    }));
    if (onAdjustInventory && target.completedQty > 0) {
      onAdjustInventory([
        {
          sku: target.productSku,
          deltaQty: -target.completedQty,
          reason: `برگشت تولید ${target.orderNumber}`,
          refDoc: target.orderNumber,
        },
      ]);
    }
    if (entry && onPostJournal) {
      onPostJournal(entry);
      onNotify(`برگشت تولید ${target.orderNumber} در انبار و سند ${entry.docNumber} اعمال شد.`);
      return;
    }
    onNotify('برگشت از تولید ثبت شد.');
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleAddOrder} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">محصول خروجی</span>
          <select value={sku} onChange={(e) => setSku(e.target.value)} className={inputCls}>
            {inventory.map((it) => <option key={it.id} value={it.sku}>{it.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">مقدار تولید</span>
          <input type="number" min={1} value={plannedQty} onChange={(e) => setPlannedQty(e.target.value)} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">مواد استاندارد</span>
          <AmountInput value={stdCost} onValueChange={setStdCost} className={inputCls} ariaLabel="بهای استاندارد مواد" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">مواد واقعی</span>
          <AmountInput value={actCost} onValueChange={setActCost} className={inputCls} ariaLabel="بهای واقعی مواد" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">سربار تولید</span>
          <AmountInput value={overhead} onValueChange={setOverhead} className={inputCls} ariaLabel="سربار تولید" />
        </label>
        <button type="submit" className={btnPrimaryCls}>ثبت سفارش تولید</button>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[740px] text-right border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
              <th className="py-2 px-2">شماره</th>
              <th className="py-2 px-2">محصول</th>
              <th className="py-2 px-2 text-center">تکمیل / WIP</th>
              <th className="py-2 px-2 text-end">انحراف مصرف و نرخ</th>
              <th className="py-2 px-2 text-end">بهای تمام‌شده واحد</th>
              <th className="py-2 px-2 text-center">وضعیت</th>
              <th className="py-2 px-2 text-center">برگشت</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant/60">
            {state.productionOrders.map((o) => {
              const v = computeProductionVariance(o);
              return (
                <tr key={o.id}>
                  <td className="py-2.5 px-2 font-mono font-semibold">{o.orderNumber}</td>
                  <td className="py-2.5 px-2">{o.productName}</td>
                  <td className="py-2.5 px-2 text-center tabular-nums">
                    {toPersianDigits(o.completedQty)} / {toPersianDigits(o.wipQty)}
                  </td>
                  <td className={`py-2.5 px-2 text-end tabular-nums font-semibold sensitive-money ${v.varianceIrr > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                    {formatMoney(v.varianceIrr, currencyUnit, false)} ({toPersianDigits(v.variancePct)}٪)
                  </td>
                  <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                    {formatMoney(v.totalUnitCostIrr, currencyUnit, false)}
                  </td>
                  <td className="py-2.5 px-2 text-center font-semibold">{o.status}</td>
                  <td className="py-2.5 px-2 text-center">
                    <div className="inline-flex items-center gap-1">
                      {o.status !== 'برگشت خورده' ? (
                        <button type="button" onClick={() => reverseOrder(o.id)} className={btnGhostCls}>
                          برگشت از تولید
                        </button>
                      ) : '—'}
                      <HoldToConfirmButton
                        label="حذف"
                        holdLabel="حذف..."
                        onConfirm={() => {
                          onUpdate((prev) => ({
                            ...prev,
                            productionOrders: prev.productionOrders.filter((it) => it.id !== o.id),
                          }));
                          onNotify(`سفارش تولید ${o.orderNumber} حذف شد.`);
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

/* ============================================================================
 * 4. MULTI-LEVEL COST & INCOME CENTERS
 * ============================================================================ */
export const MultiLevelCentersPanel: React.FC<SharedProps> = ({
  state,
  onUpdate,
  currencyUnit,
  journals = [],
  onNotify,
}) => {
  const [kind, setKind] = useState<'cost' | 'income'>('cost');
  const [name, setName] = useState('');
  const [level, setLevel] = useState<1 | 2 | 3>(2);
  const [parentId, setParentId] = useState('');
  const [budget, setBudget] = useState('200000000');
  const [actual, setActual] = useState('140000000');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const node: MultiLevelCenterNode = {
      id: `ctr-${Date.now()}`,
      code: `${kind === 'cost' ? '1' : '2'}${level}${String(state.centers.length + 1).padStart(2, '0')}`,
      name: name.trim(),
      kind,
      level,
      parentId: level === 1 ? undefined : parentId || undefined,
      budgetIrr: Math.max(0, Number(budget) || 0),
      directActualIrr: Math.max(0, Number(actual) || 0),
    };
    onUpdate((prev) => ({ ...prev, centers: [...prev.centers, node] }));
    setName('');
    onNotify(`مرکز ${kind === 'cost' ? 'هزینه' : 'درآمد'} «${node.name}» اضافه شد.`);
  };

  const filtered = state.centers.filter((c) => c.kind === kind);
  const parents = filtered.filter((c) => c.level === level - 1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setKind('cost')}
          className={`px-3.5 py-2 rounded-xl text-[12px] font-semibold cursor-pointer ${kind === 'cost' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant'}`}
        >
          مراکز هزینه چندسطحی
        </button>
        <button
          type="button"
          onClick={() => setKind('income')}
          className={`px-3.5 py-2 rounded-xl text-[12px] font-semibold cursor-pointer ${kind === 'income' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant'}`}
        >
          مراکز درآمد چندسطحی
        </button>
      </div>

      <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">سطح و والد</span>
          <div className="flex gap-1.5">
            <select value={level} onChange={(e) => { setLevel(Number(e.target.value) as 1 | 2 | 3); setParentId(''); }} className={`${inputCls} w-20`}>
              <option value={1}>سطح ۱</option>
              <option value={2}>سطح ۲</option>
              <option value={3}>سطح ۳</option>
            </select>
            <select value={parentId} disabled={level === 1} onChange={(e) => setParentId(e.target.value)} className={`${inputCls} flex-1 disabled:opacity-50`}>
              <option value="">والد...</option>
              {parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">نام مرکز</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلاً شعبه اصفهان" className={inputCls} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">بودجه (ریال)</span>
          <AmountInput value={budget} onValueChange={setBudget} className={inputCls} ariaLabel="بودجه مرکز" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">عملکرد مستقیم</span>
          <AmountInput value={actual} onValueChange={setActual} className={inputCls} ariaLabel="عملکرد مستقیم مرکز" />
        </label>
        <button type="submit" className={btnPrimaryCls}>افزودن به درختواره</button>
      </form>

      <div className="divide-y divide-light-outline-variant/60 text-[12px]">
        {filtered.map((n) => {
          const rollup = computeLiveCenterRollupDetailed(n.id, state.centers, journals);
          return (
            <div
              key={n.id}
              className="py-2.5 flex flex-wrap items-center justify-between gap-2"
              style={{ paddingInlineStart: `${(n.level - 1) * 24}px` }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] text-light-on-surface-variant">{n.code}</span>
                <span className={n.level === 1 ? 'font-bold' : n.level === 2 ? 'font-semibold' : ''}>{n.name}</span>
                {rollup.unstructuredWarning && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300">
                    اسناد بدون مرکز هزینه ساختاریافته
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 tabular-nums sensitive-money text-[11.5px]">
                <span className="text-light-on-surface-variant">بودجه: {formatMoney(n.budgetIrr, currencyUnit, false)}</span>
                <strong className={kind === 'income' ? 'text-emerald-700 dark:text-emerald-400' : ''}>
                  جمع تجمیعی: {formatMoney(rollup.totalIrr, currencyUnit)}
                </strong>
                <HoldToConfirmButton
                  label="حذف"
                  holdLabel="حذف..."
                  onConfirm={() => {
                    const hasKids = state.centers.some((c) => c.parentId === n.id);
                    if (hasKids) {
                      onNotify('ابتدا زیرمجموعه‌های این مرکز را حذف کنید.');
                      return;
                    }
                    onUpdate((prev) => ({
                      ...prev,
                      centers: prev.centers.filter((c) => c.id !== n.id),
                    }));
                    onNotify(`مرکز «${n.name}» حذف شد.`);
                  }}
                  className="px-2 py-0.5 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. FIXED ASSETS: QR TAG, TRANSFER LOG, REVALUATION & PHYSICAL CHECK
 * ============================================================================ */
export const AssetLifecyclePanel: React.FC<SharedProps> = ({
  state,
  onUpdate,
  currencyUnit,
  assets,
  accountMapping,
  lockedPeriodUntilShamsi,
  onNotify,
  onPostJournal,
  onUpdateAsset,
  getNextDocNumber,
}) => {
  const [selectedCode, setSelectedCode] = useState(assets[0]?.code ?? '');
  const [kind, setKind] = useState<AssetLifecycleEvent['kind']>('انتقال تحویل‌گیرنده');
  const [custodian, setCustodian] = useState('');
  const [location, setLocation] = useState('');
  const [delta, setDelta] = useState('0');
  const [notes, setNotes] = useState('');

  const selectedAsset = assets.find((a) => a.code === selectedCode) ?? assets[0];

  const handleLogEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAsset) return;
    const ev: AssetLifecycleEvent = {
      id: `aev-${Date.now()}`,
      assetCode: selectedAsset.code,
      assetName: selectedAsset.name,
      kind,
      date: getTodayShamsi(),
      fromLocation: selectedAsset.location,
      toLocation: location.trim() || undefined,
      custodian: custodian.trim() || undefined,
      amountDeltaIrr: Number(delta) || 0,
      notes: notes.trim() || kind,
    };
    // Validate & build journal FIRST so locked-period or validation errors prevent partial mutation
    let entry: JournalEntry | null = null;
    if (onPostJournal && getNextDocNumber) {
      try {
        entry = buildAssetLifecycleJournal({
          event: ev,
          docNumber: getNextDocNumber(),
          accountMapping,
          lockedPeriodUntilShamsi,
        });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'ثبت رویداد دارایی در دوره جاری مجاز نیست.');
        return;
      }
    }
    onUpdate((prev) => ({ ...prev, assetEvents: [ev, ...prev.assetEvents] }));
    if (onUpdateAsset) {
      const patch: Partial<FixedAsset> = {};
      if (ev.toLocation) patch.location = ev.toLocation;
      if ((ev.kind === 'تجدید ارزیابی' || ev.kind === 'مخارج سرمایه‌ای') && (ev.amountDeltaIrr ?? 0) > 0) {
        patch.cost = selectedAsset.cost + Math.round(ev.amountDeltaIrr ?? 0);
      }
      if (Object.keys(patch).length > 0) onUpdateAsset(selectedAsset.code, patch);
    }
    if (entry && onPostJournal) {
      onPostJournal(entry);
      setNotes('');
      onNotify(`رویداد «${kind}» روی دارایی ${selectedAsset.code} اعمال و سند ${entry.docNumber} صادر شد.`);
      return;
    }
    setNotes('');
    onNotify(`رویداد «${kind}» برای پلاک ${selectedAsset.code} ثبت شد.`);
  };

  return (
    <div className="space-y-4">
      {selectedAsset && (
        <div className="p-4 rounded-xl bg-light-surface-container-low/40 dark:bg-dark-surface-container/40 border border-light-outline-variant/60 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 text-[12px]">
            <div className="text-[11px] text-light-on-surface-variant">کارت پلاک QR اموال ثابت</div>
            <div className="text-[15px] font-bold">{selectedAsset.name}</div>
            <div className="font-mono text-[12px]">کد پلاک: {selectedAsset.code}</div>
            <div className="tabular-nums sensitive-money">
              ارزش دفتری: {formatMoney(selectedAsset.cost - selectedAsset.accumulatedDepreciation, currencyUnit)}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white rounded-xl border border-slate-200">
              <QrCodeSvg value={`ASSET:${selectedAsset.code}|${selectedAsset.name}`} size={84} />
            </div>
            <button type="button" onClick={() => window.print()} className={btnGhostCls}>
              چاپ پلاک QR
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleLogEvent} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">انتخاب دارایی</span>
          <select value={selectedCode} onChange={(e) => setSelectedCode(e.target.value)} className={inputCls}>
            {assets.map((a) => <option key={a.id} value={a.code}>{a.code} — {a.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">نوع رویداد</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as AssetLifecycleEvent['kind'])} className={inputCls}>
            <option value="انتقال تحویل‌گیرنده">انتقال تحویل‌گیرنده</option>
            <option value="تجدید ارزیابی">تجدید ارزیابی</option>
            <option value="مخارج سرمایه‌ای">مخارج سرمایه‌ای / تعمیر اساسی</option>
            <option value="انبارگردانی اموال">انبارگردانی فیزیکی اموال</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">تحویل‌گیرنده / محل جدید</span>
          <input value={custodian || location} onChange={(e) => { setCustodian(e.target.value); setLocation(e.target.value); }} placeholder="مثلاً واحد انبار ۲" className={inputCls} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">اثر مبلغی (ریال)</span>
          <AmountInput value={delta} onValueChange={setDelta} className={inputCls} ariaLabel="تغییر مبلغی دارایی" />
        </label>
        <button type="submit" className={btnPrimaryCls}>ثبت سابقه دارایی</button>
      </form>

      <div className="divide-y divide-light-outline-variant/60 text-[12px]">
        {state.assetEvents.length === 0 ? (
          <p className="py-5 text-center text-light-on-surface-variant">هنوز رویداد انتقال، تجدید ارزیابی یا انبارگردانی ثبت نشده است.</p>
        ) : (
          state.assetEvents.map((ev) => (
            <div key={ev.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono font-semibold me-2">{ev.assetCode}</span>
                <strong>{ev.assetName}</strong>
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant ms-2 tabular-nums">· {ev.kind} · {toPersianDigits(ev.date)}</span>
              </div>
              <div className="flex items-center gap-2 tabular-nums sensitive-money">
                <span>
                  {ev.custodian ? `تحویل: ${ev.custodian}` : ''}
                  {ev.amountDeltaIrr ? ` · اثر: ${formatMoney(ev.amountDeltaIrr, currencyUnit)}` : ''}
                </span>
                <HoldToConfirmButton
                  label="حذف"
                  holdLabel="حذف..."
                  onConfirm={() => {
                    onUpdate((prev) => ({
                      ...prev,
                      assetEvents: prev.assetEvents.filter((it) => it.id !== ev.id),
                    }));
                    onNotify(`رویداد دارایی ${ev.assetCode} حذف شد.`);
                  }}
                  className="px-2 py-0.5 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                />
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
