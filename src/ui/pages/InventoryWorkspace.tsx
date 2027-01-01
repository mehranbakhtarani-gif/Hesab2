import { Icon } from '../components/Icon';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ModalPortal } from '../components/ModalPortal';
import {
  formatMoney,
  getTodayShamsi,
  matchesSearchQuery,
  toPersianDigits,
} from '../../core/domain/accountingData';
import { isDateInFiscalYear, isDateInLockedPeriod, normalizeFiscalYearCode } from '../../core/domain/accountingCore';
import { PRICE_TIER_LABELS } from '../../core/services/enterpriseEngines';
import {
  downloadCsvFile,
  exportBulkImportTemplateXlsx,
  parseDelimitedTextRows,
  parseSpreadsheetOrCsvRows,
} from '../../core/services/exportUtils';
import { parseHolooInventoryRows } from '../../core/services/holooExcelImport';
import { loadStored, saveStored, STORAGE_KEYS } from '../../core/storage/localStorage';
import { useHardwareBarcodeScanner } from '../../hooks/useAccountingShortcuts';
import { useDebouncedValue, useWindowedRows } from '../hooks/usePerf';
import { ColumnPreferenceMap, CurrencyUnit, FifoCostLayer, InventoryItem, RbacPermissions, WarehouseMovement } from '../../core/domain/types';
import { LiveTableTotalsBar, TableColumnCustomizer } from '../components/ParityOverlays';
import { MoreActionsMenu } from '../components/MoreActionsMenu';
import {
  AmountInput,
  BottomSheetGrabHandle,
  EmptyState,
  getSmartDefault,
  handleFormEnterKeyDown,
  setSmartDefault,
} from '../components/UiPrimitives';
import {
  computeWeightedAverageUnitCost,
  convertPrimaryToSecondaryQty,
  convertSecondaryToPrimaryQty,
  getStockByWarehouse,
} from '../../core/services/holooCorporateEngine';
import type { ProductCategoryNode, SerialLotRecord } from '../../core/services/enterprisePlusStore';
import { CustomFieldsEditorCard } from '../components/settings/CustomFieldsEditorCard';
import { HoldToConfirmButton } from '../components/MotionPrimitives';
import { canViewField, loadCustomSchemaState, type CustomSchemaStoreState } from '../../core/services/portalSchemaBiEngine';
import type { UserRole } from '../../core/domain/types';

interface InventoryWorkspaceProps {
  items: InventoryItem[];
  movements: WarehouseMovement[];
  fifoLayers?: FifoCostLayer[];
  currencyUnit: CurrencyUnit;
  costingMethod?: 'fifo' | 'weighted_avg';
  permissions: RbacPermissions;
  currentRole?: UserRole;
  onAddMovement: (payload: {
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
  }) => void;
  onUpsertItem: (item: InventoryItem) => void;
  onDeleteItem?: (itemId: string) => void;
  onBulkImportItems: (items: InventoryItem[]) => void;
  onBulkAdjustPrices: (pctDelta: number, category: string) => void;
  onOpenVoiceAssistant?: () => void;
  productImages?: Record<string, string>;
  serialLots?: SerialLotRecord[];
  categories?: ProductCategoryNode[];
  fiscalYear?: string;
  lockedPeriodUntilShamsi?: string;
}

export const InventoryWorkspace: React.FC<InventoryWorkspaceProps> = ({
  items,
  movements,
  fifoLayers = [],
  currencyUnit,
  costingMethod = 'fifo',
  permissions,
  currentRole = 'cfo',
  onAddMovement,
  onUpsertItem,
  onDeleteItem,
  onBulkImportItems,
  onBulkAdjustPrices,
  onOpenVoiceAssistant,
  productImages = {},
  serialLots = [],
  fiscalYear = '1404',
  lockedPeriodUntilShamsi,
}) => {
  const [schemaState, setSchemaState] = useState<CustomSchemaStoreState>(() => loadCustomSchemaState());
  useEffect(() => {
    const onChanged = () => setSchemaState(loadCustomSchemaState());
    window.addEventListener('bh-erp-modules-changed', onChanged);
    return () => window.removeEventListener('bh-erp-modules-changed', onChanged);
  }, []);
  const canViewFifoCost = canViewField(schemaState, currentRole, 'fifoUnitCost');
  const normalizedFy = normalizeFiscalYearCode(fiscalYear);
  const [movementYearScope, setMovementYearScope] = useState<'active_year' | 'all'>('active_year');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('همه');
  const [warehouseFilter, setWarehouseFilter] = useState('همه');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [sortBy, setSortBy] = useState<'name' | 'qty' | 'value'>('value');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState(items[0]?.id ?? '');
  const [moveType, setMoveType] = useState<'ورود' | 'خروج' | 'انتقال'>('ورود');
  const [moveQty, setMoveQty] = useState('50');
  const [moveCartons, setMoveCartons] = useState('2');
  const [moveBobbins, setMoveBobbins] = useState('24');
  const [sourceWarehouse, setSourceWarehouse] = useState(() => items[0]?.warehouse ?? 'انبار مرکزی FIFO');
  const [targetWarehouse, setTargetWarehouse] = useState(() => getSmartDefault('warehouse', 'انبار گمرک شهید رجایی'));
  const [moveCost, setMoveCost] = useState('200000');
  const [moveRef, setMoveRef] = useState('');
  const [formErr, setFormErr] = useState('');

  useEffect(() => {
    const it = items.find((i) => i.id === selectedItemId);
    if (!it) return;
    const whMap = getStockByWarehouse(it);
    const nonZeroWh = Object.entries(whMap).find(([, bal]) => bal > 0)?.[0];
    setSourceWarehouse(nonZeroWh || it.warehouse || 'انبار مرکزی FIFO');
  }, [selectedItemId, items, modalOpen]);

  // Add/Edit Product Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Partial<InventoryItem>>({});
  const [productFormErr, setProductFormErr] = useState('');

  // Bulk CSV / Holoo Excel Import Modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvPasteText, setCsvPasteText] = useState(
    'کد کالا,نام کالا,دسته‌بندی,انبار,موجودی,واحد,فی خرید,فی فروش\nYRN-901,نخ اسپندکس ۷۰ دنیه,نخ و الیاف,انبار مرکزی FIFO,500,کیلوگرم,310000,380000'
  );
  const [uploadedSheetRows, setUploadedSheetRows] = useState<string[][] | null>(null);
  const [importErrorMsg, setImportErrorMsg] = useState('');

  const parsedBulkInventory = useMemo(() => {
    const rawRows =
      uploadedSheetRows && uploadedSheetRows.length > 0
        ? uploadedSheetRows
        : parseDelimitedTextRows(csvPasteText);
    return parseHolooInventoryRows(rawRows);
  }, [uploadedSheetRows, csvPasteText]);

  // Price List & Bulk % Updater Modal
  const [priceListOpen, setPriceListOpen] = useState(false);
  const [priceDeltaPct, setPriceDeltaPct] = useState('10');
  const [priceCat, setPriceCat] = useState('همه');

  // Stocktake & Barcode & 4-Section Kardex Modals
  const [stocktakeOpen, setStocktakeOpen] = useState(false);
  const [stocktakeItemId, setStocktakeItemId] = useState(items[0]?.id ?? '');
  const [stocktakeCounted, setStocktakeCounted] = useState('');
  const [barcodeItemId, setBarcodeItemId] = useState<string | null>(null);
  const [kardexItemId, setKardexItemId] = useState<string | null>(null);
  const barcodeTarget = useMemo(
    () => (barcodeItemId ? items.find((i) => i.id === barcodeItemId) ?? null : null),
    [barcodeItemId, items]
  );
  const kardexTarget = useMemo(
    () => (kardexItemId ? items.find((i) => i.id === kardexItemId) ?? null : null),
    [kardexItemId, items]
  );
  const setBarcodeTarget = (it: InventoryItem | null) => setBarcodeItemId(it ? it.id : null);
  const setKardexTarget = (it: InventoryItem | null) => setKardexItemId(it ? it.id : null);
  const [inspectedItemId, setInspectedItemId] = useState<string | null>(null);
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inlineReorder, setInlineReorder] = useState('');
  const [inlinePrice, setInlinePrice] = useState('');
  const csvFileRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [colPrefs, setColPrefs] = useState<Record<string, boolean>>(() => {
    const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
    return all.inventory ?? { warehouse: true, fifoUnitCost: true, status: true };
  });

  const toggleCol = (key: string) => {
    setColPrefs((prev) => {
      const next = { ...prev, [key]: prev[key] === false };
      const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
      saveStored(STORAGE_KEYS.columnPrefs, { ...all, inventory: next });
      return next;
    });
  };

  useHardwareBarcodeScanner(true, (code) => {
    const norm = code.toLowerCase();
    const matched = items.find(
      (i) => i.sku.toLowerCase() === norm || (i.barcode ?? '').toLowerCase() === norm
    );
    if (matched) {
      setSearch(matched.sku);
      setKardexTarget(matched);
    } else {
      setSearch(code);
    }
  });

  const categories = useMemo(
    () => ['همه', ...Array.from(new Set(items.map((i) => i.category)))],
    [items]
  );
  const warehouses = useMemo(
    () => ['همه', ...Array.from(new Set(items.map((i) => i.warehouse)))],
    [items]
  );
  const warehouseSuggestions = useMemo(
    () =>
      Array.from(
        new Set([
          'انبار مرکزی FIFO',
          'انبار گمرک شهید رجایی',
          'انبار مرکزی تهران',
          'انبار فروشگاه',
          ...items.map((i) => i.warehouse).filter(Boolean),
        ])
      ),
    [items]
  );
  const categorySuggestions = useMemo(
    () =>
      Array.from(
        new Set([
          'نخ و منسوجات',
          'نخ و الیاف',
          'پارچه',
          'مواد اولیه',
          'کالای تجاری',
          ...items.map((i) => i.category).filter(Boolean),
        ])
      ),
    [items]
  );

  const debouncedSearch = useDebouncedValue(search, 200);
  const filteredItems = useMemo(() => {
    const list = items.filter((item) => {
      if (categoryFilter !== 'همه' && item.category !== categoryFilter) return false;
      if (warehouseFilter !== 'همه' && item.warehouse !== warehouseFilter) return false;
      if (onlyLowStock && item.qtyOnHand > item.reorderPoint) return false;
      if (debouncedSearch.trim()) {
        const blob = `${item.sku} ${item.barcode ?? ''} ${item.name} ${item.category} ${item.warehouse} ${item.lotNumber}`;
        if (!matchesSearchQuery(blob, debouncedSearch)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name, 'fa');
      if (sortBy === 'qty') return b.qtyOnHand - a.qtyOnHand;
      return b.totalValue - a.totalValue;
    });
  }, [items, categoryFilter, warehouseFilter, onlyLowStock, debouncedSearch, sortBy]);
  const inventoryWindow = useWindowedRows(filteredItems, { rowHeight: 58, viewportHeight: 620, threshold: 80 });

  const scopedMovements = useMemo(
    () =>
      movementYearScope === 'active_year'
        ? movements.filter((mv) => isDateInFiscalYear(mv.date, normalizedFy))
        : movements,
    [movements, movementYearScope, normalizedFy]
  );

  const totalInventoryValue = useMemo(
    () => filteredItems.reduce((s, i) => s + i.totalValue, 0),
    [filteredItems]
  );
  const lowStockCount = useMemo(
    () => items.filter((i) => i.qtyOnHand <= i.reorderPoint).length,
    [items]
  );
  const hasFilters =
    Boolean(search.trim()) ||
    categoryFilter !== 'همه' ||
    warehouseFilter !== 'همه' ||
    onlyLowStock;

  const resetFilters = () => {
    setSearch('');
    setCategoryFilter('همه');
    setWarehouseFilter('همه');
    setOnlyLowStock(false);
    setSortBy('value');
  };

  const handleSubmitMovement = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(moveQty);
    const cost = Number(moveCost);
    const item = items.find((i) => i.id === selectedItemId);
    if (!item || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cost) || cost <= 0) {
      setFormErr('کالا، تعداد مثبت و بهای تمام‌شده معتبر را وارد کنید.');
      return;
    }
    const todayShamsi = getTodayShamsi();
    if (isDateInLockedPeriod(todayShamsi, lockedPeriodUntilShamsi)) {
      setFormErr(`دوره مالی تا تاریخ ${lockedPeriodUntilShamsi} قفل است و امکان ثبت گردش انبار وجود ندارد.`);
      return;
    }
    if (moveType === 'خروج' && qty > item.qtyOnHand) {
      setFormErr('موجودی انبار برای خروج این مقدار کافی نیست.');
      return;
    }
    const cleanSourceWh = (sourceWarehouse || item.warehouse || 'انبار مرکزی FIFO').trim();
    const cleanTargetWh = targetWarehouse.trim();
    if (moveType === 'انتقال') {
      if (!cleanTargetWh) {
        setFormErr('نام انبار مقصد را وارد کنید.');
        return;
      }
      if (cleanTargetWh === cleanSourceWh) {
        setFormErr('انبار مبدأ و انبار مقصد نمی‌توانند یکسان باشند.');
        return;
      }
      const whBalances = getStockByWarehouse(item);
      const availableInSource = whBalances[cleanSourceWh] ?? 0;
      if (qty > availableInSource) {
        setFormErr(
          `موجودی «${cleanSourceWh}» (${toPersianDigits(availableInSource)} ${item.unit}) برای انتقال ${toPersianDigits(qty)} ${item.unit} کافی نیست.`
        );
        return;
      }
    }
    onAddMovement({
      itemId: item.id,
      type: moveType,
      qty,
      cartons: Number(moveCartons) || 0,
      bobbins: Number(moveBobbins) || 0,
      sourceWarehouse: moveType === 'انتقال' ? cleanSourceWh : undefined,
      targetWarehouse: moveType === 'انتقال' ? cleanTargetWh : undefined,
      unitCost: cost,
      referenceDoc: moveRef.trim() || `WH-${getTodayShamsi()}`,
    });
    setModalOpen(false);
    setFormErr('');
    setMoveRef('');
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Header & Filters */}
      <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold flex flex-wrap items-center gap-2">
              <span>مدیریت انبار مرکزی و بهای تمام‌شده</span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/25">
                {costingMethod === 'weighted_avg' ? 'روش فعال: میانگین موزون' : 'روش فعال: FIFO'}
              </span>
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              ارزش موجودی فیلترشده:{' '}
              <span className="font-bold sensitive-money">{formatMoney(totalInventoryValue, currencyUnit)}</span> ·{' '}
              {toPersianDigits(lowStockCount)} قلم کالا در آستانه نقطه سفارش
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <TableColumnCustomizer
              columns={[
                { key: 'warehouse', label: 'نام انبار' },
                { key: 'fifoUnitCost', label: 'بهای واحد FIFO' },
                { key: 'status', label: 'وضعیت نقطه سفارش' },
              ]}
              visibleMap={colPrefs}
              onToggleColumn={toggleCol}
              onResetDefaults={() => {
                const def = { warehouse: true, fifoUnitCost: true, status: true };
                setColPrefs(def);
                const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
                saveStored(STORAGE_KEYS.columnPrefs, { ...all, inventory: def });
              }}
            />
            <MoreActionsMenu
              label="ابزارها"
              ariaLabel="ابزارها و عملیات انبار"
              items={[
                {
                  id: 'new-product',
                  label: 'تعریف کالا / محصول جدید',
                  icon: 'add_box',
                  tone: 'success',
                  disabled: !permissions.canEditInventory,
                  onClick: () => {
                    setEditingProduct({
                      sku: `SKU-${100 + items.length}`,
                      name: '',
                      category: 'نخ و منسوجات',
                      warehouse: 'انبار مرکزی FIFO',
                      shelfLocation: 'A-01',
                      originCountry: 'ایران',
                      denier: '150/48',
                      unit: 'کیلوگرم',
                      qtyOnHand: 0,
                      reorderPoint: 100,
                      maxStockLevel: 2000,
                      fifoUnitCost: 220_000,
                      purchasePrice: 220_000,
                      salePriceWholesale: 265_000,
                      salePricePartner: 255_000,
                      salePriceRetail: 290_000,
                      salePriceVip: 245_000,
                      lotNumber: `LOT-${normalizedFy}`,
                      cartonCount: 0,
                      bobbinCount: 0,
                    });
                    setProductFormErr('');
                    setProductModalOpen(true);
                  },
                },
                {
                  id: 'stocktake',
                  label: 'انبارگردانی فیزیکی',
                  icon: 'fact_check',
                  tone: 'primary',
                  disabled: !permissions.canEditInventory,
                  onClick: () => {
                    setStocktakeItemId(items[0]?.id ?? '');
                    setStocktakeCounted(String(items[0]?.qtyOnHand ?? 0));
                    setStocktakeOpen(true);
                  },
                },
                {
                  id: 'pricelist',
                  label: 'لیست قیمت ۴سطحی',
                  icon: 'sell',
                  onClick: () => setPriceListOpen(true),
                },
                {
                  id: 'import-csv',
                  label: 'ورود گروهی Excel / CSV',
                  icon: 'upload_file',
                  disabled: !permissions.canEditInventory,
                  onClick: () => setCsvModalOpen(true),
                },
                {
                  id: 'export-csv',
                  label: 'خروجی CSV موجودی',
                  icon: 'download',
                  onClick: () =>
                    downloadCsvFile(
                      'billion-hesab-fifo-inventory.csv',
                      ['کد کالا', 'نام کالا', 'دسته‌بندی', 'انبار', 'لات', 'موجودی', 'واحد', 'بهای FIFO', 'ارزش کل'],
                      filteredItems.map((i) => [
                        i.sku,
                        i.name,
                        i.category,
                        i.warehouse,
                        i.lotNumber,
                        i.qtyOnHand,
                        i.unit,
                        i.fifoUnitCost,
                        i.totalValue,
                      ])
                    ),
                },
              ]}
            />
            {onOpenVoiceAssistant && (
              <button
                type="button"
                onClick={onOpenVoiceAssistant}
                className="bh-btn-secondary inline-flex items-center gap-1.5 min-h-[38px] md:min-h-[34px] px-3 rounded-xl text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <Icon name="mic" className="w-[16px] h-[16px] text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                دستیار صوتی انبار
              </button>
            )}
            <button
              type="button"
              disabled={!permissions.canEditInventory}
              onClick={() => {
                setSelectedItemId(items[0]?.id ?? '');
                setModalOpen(true);
              }}
              className="bh-btn-primary inline-flex items-center gap-1.5 min-h-[38px] md:min-h-[34px] px-4 rounded-xl text-[12px] font-bold cursor-pointer whitespace-nowrap"
            >
              <Icon name="swap_vert" className="w-[16px] h-[16px]" />
              ثبت رسید / حواله
            </button>
          </div>
        </div>

        {/* Compact Interactive Inventory Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11.5px]">
          <button
            type="button"
            onClick={() => setOnlyLowStock(false)}
            className={`text-start p-2.5 rounded-xl border transition-colors cursor-pointer min-h-[54px] ${
              !onlyLowStock
                ? 'bg-light-primary/8 border-light-primary/35 dark:bg-dark-primary/12'
                : 'bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 border-light-outline-variant/60 hover:border-light-primary/40'
            }`}
          >
            <div className="text-[10.5px] text-light-on-surface-variant">تنوع کل اقلام انبار</div>
            <div className="font-bold text-[13.5px] tabular-nums">{toPersianDigits(items.length)} قلم کالا</div>
          </button>
          <div className="p-2.5 rounded-xl bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 border border-light-outline-variant/60 min-h-[54px]">
            <div className="text-[10.5px] text-light-on-surface-variant">ارزش ریالی موجودی</div>
            <div className="font-bold text-[13px] bh-money sensitive-money truncate">
              {formatMoney(totalInventoryValue, currencyUnit)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOnlyLowStock((prev) => !prev)}
            className={`col-span-2 sm:col-span-1 text-start p-2.5 rounded-xl border transition-colors cursor-pointer min-h-[54px] ${
              onlyLowStock
                ? 'bg-amber-500/20 border-amber-500/60 text-amber-900 dark:text-amber-100'
                : lowStockCount > 0
                  ? 'bg-amber-500/10 border-amber-500/35 hover:bg-amber-500/15'
                  : 'bg-emerald-500/10 border-emerald-500/30'
            }`}
          >
            <div className="text-[10.5px] text-light-on-surface-variant flex items-center justify-between gap-1">
              <span>نقطه سفارش (کم‌موجود)</span>
              {lowStockCount > 0 && (
                <span className="text-[10px] font-semibold">
                  {onlyLowStock ? 'نمایش همه' : 'فیلتر سریع'}
                </span>
              )}
            </div>
            <div className={`font-bold text-[13.5px] tabular-nums ${lowStockCount > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
              {lowStockCount > 0 ? `${toPersianDigits(lowStockCount)} قلم نیاز به شارژ` : 'موجودی همگی کافی است'}
            </div>
          </button>
        </div>

        {/* Mobile Sticky Search & Filter Bar */}
        <div className="sm:hidden sticky top-[calc(var(--bh-header-height,56px)+var(--bh-header-top-gap,0px)+6px)] z-20 flex items-center gap-1.5 bg-light-surface-container-lowest/45 dark:bg-dark-surface-container-low/45 backdrop-blur-sm p-1.5 -mx-1 rounded-xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm">
          <div className="relative flex-1 min-w-0">
            <Icon name="search" className="w-[16px] h-[16px] text-light-on-surface-variant absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="جستجوی سریع کالا"
              placeholder="جستجوی SKU، بارکد یا نام کالا..."
              className="w-full h-9 ps-8 pe-2.5 rounded-lg bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-[12px]"
            />
          </div>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            aria-expanded={mobileFiltersOpen}
            className={`inline-flex items-center gap-1 px-2.5 h-9 rounded-lg text-[11.5px] font-semibold border shrink-0 cursor-pointer ${
              hasFilters
                ? 'bg-light-primary/10 border-light-primary/40 text-light-primary dark:text-dark-primary'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
            }`}
          >
            <Icon name="tune" className="w-[16px] h-[16px]" aria-hidden="true" />
            <span>فیلتر</span>
          </button>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              aria-label="پاک‌سازی فیلترها"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-light-primary bg-light-primary/10 shrink-0 cursor-pointer"
            >
              <Icon name="close" className="w-[16px] h-[16px]" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Input Filters */}
        <div className={`${mobileFiltersOpen ? 'grid' : 'hidden sm:grid'} grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant`}>
          <div className="sm:col-span-2 lg:col-span-4 relative min-w-0">
            <Icon name="search" className="w-[17px] h-[17px] text-light-on-surface-variant absolute top-2 start-2.5" />
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی کد SKU، بارکد (اسکنر USB)، نام کالا..."
              className="w-full ps-8 pe-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
            />
          </div>
          <div className="lg:col-span-2">
            <select
              aria-label="فیلتر دسته‌بندی کالا"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c === 'همه' ? 'همه دسته‌ها' : c}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <select
              aria-label="فیلتر انبار"
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
            >
              {warehouses.map((w) => (
                <option key={w} value={w}>
                  {w === 'همه' ? 'همه انبارها' : w}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <select
              aria-label="مرتب‌سازی موجودی"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'name' | 'qty' | 'value')}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
            >
              <option value="value">بیشترین ارزش ریالی</option>
              <option value="qty">بیشترین مقدار موجودی</option>
              <option value="name">نام کالا (الف-ی)</option>
            </select>
          </div>
          <div className="lg:col-span-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOnlyLowStock((v) => !v)}
              className={`flex-1 py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                onlyLowStock
                  ? 'bg-light-error-container text-light-on-error-container border-light-primary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
              }`}
            >
              نقطه سفارش ({toPersianDigits(lowStockCount)})
            </button>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                title="پاک کردن فیلترها"
                className="p-1.5 rounded-lg bg-light-error-container text-light-on-error-container cursor-pointer"
              >
                <Icon name="filter_alt_off" className="w-[15px] h-[15px]" />
              </button>
            )}
          </div>
        </div>
      </article>

      {/* Inventory Table + Movements */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        <article className="xl:col-span-8 bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento min-w-0">
          {filteredItems.length === 0 ? (
            <EmptyState
              icon="inventory_2"
              title="کالایی با فیلتر فعلی پیدا نشد"
              description="عبارت جستجو، انبار یا فیلتر نقطه سفارش را تغییر دهید."
              actionLabel={hasFilters ? 'پاک کردن فیلترها' : undefined}
              onAction={hasFilters ? resetFilters : undefined}
            />
          ) : (
            <>
              {/* Compact Mobile Card View */}
              <div className="md:hidden space-y-2.5">
                {filteredItems.map((item) => {
                  const low = item.qtyOnHand <= item.reorderPoint;
                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl bg-light-surface-container-low/32 dark:bg-dark-surface-container/32 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2 text-[12px]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                            {item.name}
                          </div>
                          <div className="text-[11px] font-mono text-light-on-surface-variant flex items-center gap-1.5" dir="ltr">
                            {productImages[item.sku] && (
                              <img src={productImages[item.sku]} alt={item.name} className="w-6 h-6 rounded object-cover border border-light-outline-variant shrink-0" />
                            )}
                            <span>{item.sku} · {item.lotNumber}</span>
                            {serialLots.some((s) => s.sku === item.sku) && (
                              <span className="text-[10px] text-sky-600 dark:text-sky-400">
                                ({toPersianDigits(serialLots.filter((s) => s.sku === item.sku).length)} SN)
                              </span>
                            )}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            low
                              ? 'bg-light-error-container text-light-on-error-container'
                              : 'bg-success-container text-on-success-container'
                          }`}
                        >
                          {low ? 'کمبود' : 'نرمال'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11.5px] pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                        <div>
                          <div className="text-[11px] text-light-on-surface-variant">موجودی</div>
                          <div className="font-bold tabular-nums">{toPersianDigits(item.qtyOnHand)} {item.unit}</div>
                        </div>
                        <div className="text-end">
                          <div className="text-[11px] text-light-on-surface-variant">ارزش کل</div>
                          <div className="font-bold bh-money sensitive-money">{formatMoney(item.totalValue, currencyUnit)}</div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setInspectedItemId(item.id)}
                          className="flex-1 min-w-[92px] py-2 px-2 rounded-lg bg-light-tertiary/12 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          لایه‌های FIFO
                        </button>
                        <button
                          type="button"
                          onClick={() => setKardexTarget(item)}
                          className="flex-1 min-w-[74px] py-2 px-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          کاردکس
                        </button>
                        <button
                          type="button"
                          onClick={() => setBarcodeTarget(item)}
                          aria-label="چاپ برچسب بارکد"
                          className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer shrink-0"
                        >
                          <Icon name="qr_code" className="w-[16px] h-[16px]" />
                        </button>
                        {permissions.canEditInventory && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProduct(item);
                              setProductModalOpen(true);
                            }}
                            aria-label="ویرایش مشخصات کالا"
                            className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer shrink-0"
                          >
                            <Icon name="edit" className="w-[16px] h-[16px]" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Data Table */}
              <div
                onScroll={(e) => inventoryWindow.onScroll(e.currentTarget.scrollTop)}
                className="hidden md:block overflow-x-auto overflow-y-auto max-h-[68vh] bh-table-sticky-head"
              >
              <table className="w-full min-w-[700px] text-right border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2">کد / لات</th>
                    <th className="py-2 px-2">نام کالا</th>
                    {colPrefs.warehouse !== false && <th className="py-2 px-2">انبار</th>}
                    <th className="py-2 px-2 text-end">موجودی</th>
                    {colPrefs.fifoUnitCost !== false && canViewFifoCost && <th className="py-2 px-2 text-end">بهای واحد FIFO</th>}
                    {canViewFifoCost && <th className="py-2 px-2 text-end">ارزش کل</th>}
                    {colPrefs.status !== false && <th className="py-2 px-2 text-center">وضعیت</th>}
                    <th className="py-2 px-2 text-end bh-sticky-col-end">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {inventoryWindow.paddingTop > 0 && (
                    <tr aria-hidden="true"><td colSpan={canViewFifoCost ? 8 : 6} style={{ height: inventoryWindow.paddingTop }} /></tr>
                  )}
                  {inventoryWindow.visibleRows.map((item) => {
                    const low = item.qtyOnHand <= item.reorderPoint;
                    return (
                      <React.Fragment key={item.id}>
                      <tr className="hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/50">
                        <td className="py-2.5 px-2 font-mono text-[11px]" dir="ltr">
                          <div className="font-bold">{item.sku}</div>
                          <div className="text-light-on-surface-variant">{item.lotNumber}</div>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="font-semibold">{item.name}</div>
                          <div className="text-[11px] text-light-on-surface-variant">
                            {item.category}{item.originCountry ? ` · ${item.originCountry}` : ''}{item.shelfLocation ? ` · قفسه ${item.shelfLocation}` : ''}
                          </div>
                        </td>
                        {colPrefs.warehouse !== false && <td className="py-2.5 px-2 text-[11px]">{item.warehouse}</td>}
                        <td className="py-2.5 px-2 text-end tabular-nums">
                          <div>{toPersianDigits(item.qtyOnHand)} {item.unit}</div>
                          <div className="text-[11px] text-light-on-surface-variant">
                            {toPersianDigits(item.cartonCount)} کارتن{item.bobbinCount ? ` · ${toPersianDigits(item.bobbinCount)} بوبین` : ''}
                          </div>
                        </td>
                        {colPrefs.fifoUnitCost !== false && canViewFifoCost && (
                        <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                          {formatMoney(item.fifoUnitCost, currencyUnit, false)}
                        </td>
                        )}
                        {canViewFifoCost && (
                        <td className="py-2.5 px-2 text-end font-bold tabular-nums sensitive-money">
                          {formatMoney(item.totalValue, currencyUnit)}
                        </td>
                        )}
                        {colPrefs.status !== false && (
                        <td className="py-2.5 px-2 text-center">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              low
                                ? 'bg-light-error-container text-light-on-error-container'
                                : 'bg-success-container text-on-success-container'
                            }`}
                          >
                            {low ? 'کمتر از نقطه سفارش' : 'نرمال'}
                          </span>
                        </td>
                        )}
                        <td className="py-2.5 px-2 text-end bh-sticky-col-end">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setInspectedItemId(item.id)}
                              title="مشاهده لایه‌های قیمت FIFO"
                              className="px-2 py-1 rounded bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              لایه‌های FIFO
                            </button>
                            <button
                              type="button"
                              onClick={() => setKardexTarget(item)}
                              title="کاردکس ۴بخشی FIFO"
                              className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                            >
                              کاردکس
                            </button>
                            <button
                              type="button"
                              onClick={() => setBarcodeTarget(item)}
                              title="چاپ برچسب بارکد"
                              className="p-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant cursor-pointer"
                            >
                              <Icon name="qr_code" className="w-[15px] h-[15px]" />
                            </button>
                            {permissions.canEditInventory && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (inlineEditId === item.id) {
                                      setInlineEditId(null);
                                    } else {
                                      setInlineEditId(item.id);
                                      setInlineReorder(String(item.reorderPoint));
                                      setInlinePrice(String(item.salePriceWholesale ?? Math.round(item.fifoUnitCost * 1.2)));
                                    }
                                  }}
                                  title="ویرایش سریع قیمت و نقطه سفارش"
                                  className="p-1 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 cursor-pointer"
                                >
                                  <Icon name="bolt" className="w-[15px] h-[15px]" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingProduct(item);
                                    setProductModalOpen(true);
                                  }}
                                  title="ویرایش مشخصات کالا"
                                  className="p-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant cursor-pointer"
                                >
                                  <Icon name="edit" className="w-[15px] h-[15px]" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                      {inlineEditId === item.id && (
                        <tr className="bg-amber-500/5 dark:bg-amber-500/10">
                          <td colSpan={8} className="px-3 py-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold">ویرایش سریع «{item.name}»:</span>
                                <label className="inline-flex items-center gap-1">
                                  <span>نقطه سفارش:</span>
                                  <input
                                    type="number"
                                    min={0}
                                    dir="ltr"
                                    value={inlineReorder}
                                    onChange={(e) => setInlineReorder(e.target.value)}
                                    className="w-20 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                                  />
                                </label>
                                <label className="inline-flex items-center gap-1">
                                  <span>قیمت عمده (ریال):</span>
                                  <AmountInput
                                    value={inlinePrice}
                                    onValueChange={setInlinePrice}
                                    ariaLabel="قیمت عمده به ریال"
                                    className="w-32 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                                  />
                                </label>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setInlineEditId(null)}
                                  className="px-2.5 py-1 rounded bg-light-surface-container dark:bg-dark-surface-container cursor-pointer"
                                >
                                  انصراف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpsertItem({
                                      ...item,
                                      reorderPoint: Math.max(0, Number(inlineReorder) || 0),
                                      salePriceWholesale: Math.max(0, Number(inlinePrice) || 0),
                                    });
                                    setInlineEditId(null);
                                  }}
                                  className="px-3 py-1 rounded bg-emerald-600 text-white font-bold cursor-pointer"
                                >
                                  ذخیره سریع
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                    );
                  })}
                  {inventoryWindow.paddingBottom > 0 && (
                    <tr aria-hidden="true"><td colSpan={8} style={{ height: inventoryWindow.paddingBottom }} /></tr>
                  )}
                </tbody>
              </table>
              </div>
            </>
          )}
          <LiveTableTotalsBar
            count={filteredItems.length}
            currencyUnit={currencyUnit}
            metrics={[
              {
                label: 'ارزش کل فیلترشده',
                valueIrr: filteredItems.reduce((s, x) => s + x.totalValue, 0),
                tone: 'success',
              },
              {
                label: 'کمتر از نقطه سفارش',
                rawText: `${toPersianDigits(filteredItems.filter((x) => x.qtyOnHand <= x.reorderPoint).length)} قلم`,
                tone: filteredItems.some((x) => x.qtyOnHand <= x.reorderPoint) ? 'danger' : 'default',
              },
            ]}
          />
        </article>

        {/* Recent Movements Card */}
        <article className="xl:col-span-4 bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-title text-[14px] font-bold">گردش اخیر کاردکس FIFO</h2>
            <div className="inline-flex items-center rounded-full p-0.5 bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/70 text-[10.5px] font-semibold">
              <button
                type="button"
                onClick={() => setMovementYearScope('active_year')}
                className={`px-2 py-0.5 rounded-full cursor-pointer transition-colors ${
                  movementYearScope === 'active_year'
                    ? 'bg-light-primary text-white'
                    : 'text-light-on-surface-variant'
                }`}
              >
                {toPersianDigits(normalizedFy)}
              </button>
              <button
                type="button"
                onClick={() => setMovementYearScope('all')}
                className={`px-2 py-0.5 rounded-full cursor-pointer transition-colors ${
                  movementYearScope === 'all'
                    ? 'bg-light-primary text-white'
                    : 'text-light-on-surface-variant'
                }`}
              >
                همه
              </button>
            </div>
          </div>
          <div className="space-y-2">
            {scopedMovements.length === 0 ? (
              <div className="py-6 text-center text-[11.5px] text-light-on-surface-variant">
                گردش انباری در {movementYearScope === 'active_year' ? `سال مالی ${toPersianDigits(normalizedFy)}` : 'این بازه'} ثبت نشده است.
              </div>
            ) : (
              scopedMovements.map((mv) => (
              <div
                key={mv.id}
                className="p-2.5 rounded-xl bg-light-surface-container-low/30 dark:bg-dark-surface-container/30 border border-light-outline-variant dark:border-dark-outline-variant text-[11.5px]"
              >
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                      mv.type === 'ورود'
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-warning-container text-on-warning-container'
                    }`}
                  >
                    {mv.type} کالا
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] text-light-on-surface-variant">{mv.date}</span>
                    {permissions.canEditInventory && (
                      <button
                        type="button"
                        onClick={() => {
                          const matched = items.find((i) => i.sku === mv.sku || i.name === mv.itemName);
                          if (matched) setSelectedItemId(matched.id);
                          setMoveType(mv.type === 'ورود' ? 'خروج' : 'ورود');
                          setMoveQty(String(mv.qty));
                          setMoveCost(String(mv.unitCost));
                          setMoveRef(`برگشت-${mv.referenceDoc}`);
                          setFormErr('');
                          setModalOpen(true);
                        }}
                        title="ثبت سند برگشت / اصلاح این گردش"
                        className="px-1.5 py-0.5 rounded bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold cursor-pointer"
                      >
                        برگشت / اصلاح
                      </button>
                    )}
                  </div>
                </div>
                <div className="font-semibold">{mv.itemName}</div>
                <div className="flex justify-between text-light-on-surface-variant mt-0.5">
                  <span>تعداد: {toPersianDigits(mv.qty)} · مرجع: {mv.referenceDoc}</span>
                  <span className="sensitive-money font-bold text-light-on-surface dark:text-dark-on-surface">
                    {formatMoney(mv.unitCost, currencyUnit, false)}
                  </span>
                </div>
              </div>
            ))
            )}
          </div>
        </article>
      </div>

      {/* Stock Movement Modal */}
      {modalOpen && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-[90] flex items-end md:items-center justify-center md:p-4 bg-slate-950/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
        >
          <form
            data-enter-nav
            onKeyDown={(e) => handleFormEnterKeyDown(e, () => {
              const fake = { preventDefault: () => {} } as React.FormEvent;
              handleSubmitMovement(fake);
            })}
            onSubmit={handleSubmitMovement}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] md:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3"
          >
            <BottomSheetGrabHandle />
            <h2 className="font-title text-[15px] font-bold">ثبت رسید یا حواله خروج انبار</h2>
            {formErr && (
              <div className="p-2 rounded bg-light-error-container text-light-on-error-container text-[11px]">
                {formErr}
              </div>
            )}
            <label className="flex flex-col gap-1 text-[12px]">
              <span className="font-semibold">انتخاب کالا</span>
              <select
                value={selectedItemId}
                onChange={(e) => setSelectedItemId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              >
                {items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.sku} — {it.name} (موجودی: {toPersianDigits(it.qtyOnHand)})
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نوع حرکت انبار</span>
                <select
                  value={moveType}
                  onChange={(e) => setMoveType(e.target.value as 'ورود' | 'خروج' | 'انتقال')}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="ورود">رسید ورود به انبار</option>
                  <option value="خروج">حواله خروج از انبار</option>
                  <option value="انتقال">حواله انتقال بین انبارها</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">وزن / تعداد واحد اصلی</span>
                <input
                  type="number"
                  min={1}
                  value={moveQty}
                  onChange={(e) => setMoveQty(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>
            {moveType === 'انتقال' && (() => {
              const selectedItem = items.find((i) => i.id === selectedItemId);
              if (!selectedItem) return null;
              const whMap = getStockByWarehouse(selectedItem);
              const sourceOptions = Array.from(new Set([selectedItem.warehouse, ...Object.keys(whMap)].filter(Boolean)));
              return (
                <label className="flex flex-col gap-1 text-[12px]">
                  <span className="font-semibold">انبار مبدأ (موجودی تفکیکی)</span>
                  <select
                    value={sourceWarehouse}
                    onChange={(e) => setSourceWarehouse(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                  >
                    {sourceOptions.map((wh) => (
                      <option key={wh} value={wh}>
                        {wh} (موجودی: {toPersianDigits(whMap[wh] ?? 0)} {selectedItem.unit})
                      </option>
                    ))}
                  </select>
                </label>
              );
            })()}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[12px]">
              {(() => {
                const selectedItem = items.find((i) => i.id === selectedItemId);
                const hasSec = Boolean(selectedItem?.secondaryUnitName && selectedItem.unitConversionFactor && selectedItem.unitConversionFactor > 0);
                return (
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">
                      {hasSec
                        ? `تعداد ${selectedItem!.secondaryUnitName} (×${toPersianDigits(selectedItem!.unitConversionFactor!)})`
                        : 'تعداد کارتن'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={moveCartons}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setMoveCartons(raw);
                        if (hasSec) {
                          const secQty = Number(raw);
                          if (Number.isFinite(secQty) && secQty > 0) {
                            setMoveQty(String(convertSecondaryToPrimaryQty(secQty, selectedItem!.unitConversionFactor)));
                          }
                        }
                      }}
                      className={`px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border font-mono ${
                        hasSec ? 'border-indigo-500/50' : 'border-light-outline-variant'
                      }`}
                    />
                  </label>
                );
              })()}
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تعداد بوبین / رول</span>
                <input
                  type="number"
                  min={0}
                  value={moveBobbins}
                  onChange={(e) => setMoveBobbins(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">انبار مقصد</span>
                <input
                  type="text"
                  list="inventory-warehouses-list"
                  value={targetWarehouse}
                  onChange={(e) => {
                    setTargetWarehouse(e.target.value);
                    if (e.target.value.trim()) setSmartDefault('warehouse', e.target.value.trim());
                  }}
                  placeholder="نام انبار مقصد..."
                  className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">فی تمام‌شده (ریال)</span>
                <AmountInput
                  value={moveCost}
                  onValueChange={setMoveCost}
                  showWords
                  ariaLabel="فی تمام‌شده واحد به ریال"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">شماره عطف / سند</span>
                <input
                  type="text"
                  value={moveRef}
                  onChange={(e) => setMoveRef(e.target.value)}
                  placeholder={`INV-${normalizedFy}-...`}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>
            {moveType === 'ورود' && costingMethod === 'weighted_avg' && (() => {
              const selectedItem = items.find((i) => i.id === selectedItemId);
              const q = Number(moveQty);
              const c = Number(moveCost);
              if (!selectedItem || !Number.isFinite(q) || q <= 0 || !Number.isFinite(c) || c <= 0) return null;
              const projectedAvg = computeWeightedAverageUnitCost({
                existingQty: selectedItem.qtyOnHand,
                existingUnitCost: selectedItem.fifoUnitCost,
                incomingQty: q,
                incomingUnitCost: c,
              });
              return (
                <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/25 px-3 py-2 text-[11.5px] text-indigo-800 dark:text-indigo-200 flex flex-wrap items-center justify-between gap-2">
                  <span>بهای تمام‌شده واحد جدید پس از این رسید (میانگین موزون):</span>
                  <strong className="font-mono sensitive-money">{formatMoney(projectedAvg, currencyUnit)}</strong>
                </div>
              );
            })()}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] md:min-h-[36px] px-3 py-1.5 rounded-lg bg-light-surface-container text-[12px] font-semibold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="min-h-[44px] md:min-h-[36px] px-4 py-1.5 rounded-lg bg-light-primary text-white text-[12px] font-semibold cursor-pointer"
              >
                {moveType === 'انتقال' ? 'ثبت حواله انتقال بین انبارها' : 'ثبت در کاردکس FIFO'}
              </button>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}
      {/* Add / Edit Product Modal */}
      {productModalOpen && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setProductModalOpen(false)}>
          <form
            data-enter-nav
            onKeyDown={(e) => handleFormEnterKeyDown(e)}
            onSubmit={(e) => {
              e.preventDefault();
              setProductFormErr('');
              if (!editingProduct.name?.trim() || !editingProduct.sku?.trim()) {
                setProductFormErr('کد کالا (SKU) و نام دقیق کالا الزامی هستند.');
                return;
              }
              const normSku = editingProduct.sku.trim().toLowerCase();
              if (!editingProduct.id && items.some((it) => it.sku.trim().toLowerCase() === normSku)) {
                setProductFormErr('کد کالای واردشده تکراری است.');
                return;
              }
              if (
                editingProduct.secondaryUnitName?.trim() &&
                (!editingProduct.unitConversionFactor || Number(editingProduct.unitConversionFactor) <= 0)
              ) {
                setProductFormErr('برای واحد فرعی، ضریب تبدیل بزرگ‌تر از صفر وارد کنید.');
                return;
              }
              const qty = Math.max(0, Number(editingProduct.qtyOnHand) || 0);
              const cost = Math.max(0, Number(editingProduct.fifoUnitCost) || 0);
              onUpsertItem({
                id: editingProduct.id || `inv-${Date.now()}`,
                sku: editingProduct.sku.trim(),
                barcode: editingProduct.barcode || `626${String(Date.now()).slice(-6)}`,
                name: editingProduct.name.trim(),
                category: editingProduct.category || 'نخ و منسوجات',
                warehouse: editingProduct.warehouse || 'انبار مرکزی FIFO',
                shelfLocation: editingProduct.shelfLocation || 'A-01',
                originCountry: editingProduct.originCountry || 'ایران',
                denier: editingProduct.denier || '',
                netWeightPerCarton: Number(editingProduct.netWeightPerCarton) || 25,
                qtyOnHand: qty,
                reorderPoint: Number(editingProduct.reorderPoint) || 50,
                maxStockLevel: Number(editingProduct.maxStockLevel) || 2000,
                unit: editingProduct.unit || 'کیلوگرم',
                fifoUnitCost: cost,
                purchasePrice: Number(editingProduct.purchasePrice) || cost,
                salePriceWholesale: Number(editingProduct.salePriceWholesale) || Math.round(cost * 1.2),
                salePricePartner: Number(editingProduct.salePricePartner) || Math.round(cost * 1.15),
                salePriceRetail: Number(editingProduct.salePriceRetail) || Math.round(cost * 1.3),
                salePriceVip: Number(editingProduct.salePriceVip) || Math.round(cost * 1.12),
                totalValue: qty * cost,
                lastBatchDate: getTodayShamsi(),
                lotNumber: editingProduct.lotNumber || `LOT-${normalizedFy}`,
                cartonCount: Number(editingProduct.cartonCount) || 0,
                bobbinCount: Number(editingProduct.bobbinCount) || 0,
                secondaryUnitName: editingProduct.secondaryUnitName?.trim() || undefined,
                unitConversionFactor:
                  editingProduct.unitConversionFactor && Number(editingProduct.unitConversionFactor) > 0
                    ? Number(editingProduct.unitConversionFactor)
                    : undefined,
                warehouseBalances:
                  editingProduct.warehouseBalances && Object.keys(editingProduct.warehouseBalances).length > 0
                    ? editingProduct.warehouseBalances
                    : { [editingProduct.warehouse || 'انبار مرکزی FIFO']: qty },
              });
              setProductFormErr('');
              setProductModalOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto text-[12px]"
          >
            <BottomSheetGrabHandle />
            <h2 className="font-title text-[15px] font-bold">
              {editingProduct.id ? `ویرایش مشخصات کالا (${editingProduct.sku})` : 'تعریف کالا / محصول جدید انبار'}
            </h2>
            {productFormErr && (
              <div role="alert" className="p-2.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-[11.5px] font-semibold">
                {productFormErr}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="flex flex-col gap-1">
                <span>کد کالا (SKU) *</span>
                <input type="text" required dir="ltr" value={editingProduct.sku ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, sku: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="sm:col-span-2 flex flex-col gap-1">
                <span>نام دقیق کالا *</span>
                <input type="text" required value={editingProduct.name ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, name: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
              <label className="flex flex-col gap-1">
                <span>دسته‌بندی</span>
                <input type="text" list="inventory-categories-list" value={editingProduct.category ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, category: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
              <label className="flex flex-col gap-1">
                <span>انبار نگهداری</span>
                <input type="text" list="inventory-warehouses-list" value={editingProduct.warehouse ?? ''} onChange={(e) => {
                  const val = e.target.value;
                  setEditingProduct((p) => ({ ...p, warehouse: val }));
                  if (val.trim()) setSmartDefault('warehouse', val.trim());
                }} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
              <datalist id="inventory-warehouses-list">
                {warehouseSuggestions.map((w) => (
                  <option key={w} value={w} />
                ))}
              </datalist>
              <datalist id="inventory-categories-list">
                {categorySuggestions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <label className="flex flex-col gap-1">
                <span>قفسه / راهرو (Shelf)</span>
                <input type="text" dir="ltr" value={editingProduct.shelfLocation ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, shelfLocation: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span>کشور سازنده (Origin)</span>
                <input type="text" value={editingProduct.originCountry ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, originCountry: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
              <label className="flex flex-col gap-1">
                <span>نمره / دنیه (Denier)</span>
                <input type="text" dir="ltr" value={editingProduct.denier ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, denier: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span>شماره لات (Lot)</span>
                <input type="text" dir="ltr" value={editingProduct.lotNumber ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, lotNumber: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <label className="flex flex-col gap-1">
                <span>موجودی فعلی</span>
                <input type="number" min={0} value={editingProduct.qtyOnHand ?? 0} onChange={(e) => setEditingProduct((p) => ({ ...p, qtyOnHand: Number(e.target.value) }))} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span>نقطه سفارش (Min)</span>
                <input type="number" min={0} value={editingProduct.reorderPoint ?? 50} onChange={(e) => setEditingProduct((p) => ({ ...p, reorderPoint: Number(e.target.value) }))} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span>سقف انبار (Max)</span>
                <input type="number" min={0} value={editingProduct.maxStockLevel ?? 2000} onChange={(e) => setEditingProduct((p) => ({ ...p, maxStockLevel: Number(e.target.value) }))} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span>بهای FIFO (ریال)</span>
                <AmountInput
                  value={String(editingProduct.fifoUnitCost ?? 0)}
                  onValueChange={(raw) => setEditingProduct((p) => ({ ...p, fifoUnitCost: Number(raw) || 0 }))}
                  ariaLabel="بهای واحد FIFO به ریال"
                  className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <label className="flex flex-col gap-1">
                <span>قیمت عمده (ریال)</span>
                <AmountInput
                  value={String(editingProduct.salePriceWholesale ?? 0)}
                  onValueChange={(raw) => setEditingProduct((p) => ({ ...p, salePriceWholesale: Number(raw) || 0 }))}
                  ariaLabel="قیمت فروش عمده به ریال"
                  className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span>قیمت همکاری (ریال)</span>
                <AmountInput
                  value={String(editingProduct.salePricePartner ?? 0)}
                  onValueChange={(raw) => setEditingProduct((p) => ({ ...p, salePricePartner: Number(raw) || 0 }))}
                  ariaLabel="قیمت فروش همکاری به ریال"
                  className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span>قیمت خرده (ریال)</span>
                <AmountInput
                  value={String(editingProduct.salePriceRetail ?? 0)}
                  onValueChange={(raw) => setEditingProduct((p) => ({ ...p, salePriceRetail: Number(raw) || 0 }))}
                  ariaLabel="قیمت فروش خرده به ریال"
                  className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span>قیمت VIP (ریال)</span>
                <AmountInput
                  value={String(editingProduct.salePriceVip ?? 0)}
                  onValueChange={(raw) => setEditingProduct((p) => ({ ...p, salePriceVip: Number(raw) || 0 }))}
                  ariaLabel="قیمت فروش VIP به ریال"
                  className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5 rounded-xl bg-light-surface-container-low/28 dark:bg-dark-surface-container/28 border border-light-outline-variant/60">
              <label className="flex flex-col gap-1">
                <span>واحد اصلی کالا</span>
                <input type="text" value={editingProduct.unit ?? 'کیلوگرم'} onChange={(e) => setEditingProduct((p) => ({ ...p, unit: e.target.value }))} className="px-2 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
              </label>
              <label className="flex flex-col gap-1">
                <span>واحد فرعی (مثلاً کارتن)</span>
                <input type="text" value={editingProduct.secondaryUnitName ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, secondaryUnitName: e.target.value }))} placeholder="اختیاری (مثلاً کارتن)" className="px-2 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
              </label>
              <label className="flex flex-col gap-1">
                <span>ضریب تبدیل (اصلی در هر فرعی)</span>
                <input type="number" min={0} step="any" value={editingProduct.unitConversionFactor ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, unitConversionFactor: Number(e.target.value) || undefined }))} placeholder="مثلاً 25" className="px-2 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono" />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div>
                {editingProduct.id && onDeleteItem && (
                  <HoldToConfirmButton
                    label="حذف کالای بدون گردش"
                    holdLabel="نگه دارید..."
                    icon="delete"
                    tone="danger"
                    title="فقط کالاهای با موجودی صفر و بدون سابقه گردش/FIFO/فاکتور قابل حذف هستند."
                    onConfirm={() => {
                      if (!editingProduct.id) return;
                      onDeleteItem(editingProduct.id);
                      setProductModalOpen(false);
                    }}
                    className="min-h-[44px] md:min-h-[36px] px-3 py-1.5 rounded-lg text-[11.5px] font-semibold"
                  />
                )}
              </div>
              <div className="flex items-center gap-2 ms-auto">
                <button type="button" onClick={() => setProductModalOpen(false)} className="min-h-[44px] md:min-h-[36px] px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
                <button type="submit" className="min-h-[44px] md:min-h-[36px] px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer">ذخیره مشخصات کالا</button>
              </div>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}

      {/* Bulk CSV / Holoo Excel Import Modal */}
      {csvModalOpen && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setCsvModalOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-3xl rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]">
            <BottomSheetGrabHandle />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-title text-[15px] font-bold">ورود دسته‌ای کالا از فایل اکسل / هلو / CSV</h2>
                <p className="text-[11px] text-light-on-surface-variant">
                  تشخیص خودکار عنوان ستون‌های فارسی خروجی نرم‌افزار هلو و اکسل بدون نیاز به ترتیب ثابت
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void exportBulkImportTemplateXlsx('inventory')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 text-[11px] font-bold cursor-pointer"
                >
                  <Icon name="download" className="w-[15px] h-[15px]" />
                  فایل نمونه اکسل (.xlsx)
                </button>
                <input
                  ref={csvFileRef}
                  type="file"
                  accept=".xlsx,.csv,.tsv,.txt"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setImportErrorMsg('');
                    try {
                      const rows = await parseSpreadsheetOrCsvRows(file);
                      if (rows.length > 0) {
                        setUploadedSheetRows(rows);
                        setCsvPasteText(rows.slice(0, 80).map((r) => r.join(',')).join('\n'));
                      } else {
                        setImportErrorMsg('فایل انتخابی ردیف معتبری ندارد.');
                      }
                    } catch (err) {
                      setImportErrorMsg(
                        err instanceof Error && err.message ? err.message : 'خطا در خواندن فایل اکسل/CSV.'
                      );
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => csvFileRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-light-tertiary text-white text-[11px] font-bold cursor-pointer"
                >
                  <Icon name="upload_file" className="w-[15px] h-[15px]" />
                  بارگذاری فایل اکسل / هلو
                </button>
              </div>
            </div>

            {importErrorMsg && (
              <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-[11px] font-semibold">
                {importErrorMsg}
              </div>
            )}

            <textarea
              rows={4}
              dir="ltr"
              value={csvPasteText}
              onChange={(e) => {
                setUploadedSheetRows(null);
                setCsvPasteText(e.target.value);
              }}
              placeholder="ردیف‌های اکسل یا CSV را اینجا بچسبانید یا فایل را بارگذاری کنید..."
              className="w-full p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]"
            />

            <div className="rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant p-2.5 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-indigo-700 dark:text-indigo-300">
                  {parsedBulkInventory.usedHeaderMapping
                    ? `تشخیص هوشمند ستون‌های هلو/اکسل (${parsedBulkInventory.matchedColumns.join(' · ')})`
                    : 'حالت ترتیب استاندارد ستون‌ها'}
                </span>
                <span className="tabular-nums font-semibold">
                  آماده ثبت: <strong>{toPersianDigits(parsedBulkInventory.items.length)}</strong> کالا
                  {parsedBulkInventory.skippedCount > 0 && (
                    <span className="text-amber-700 dark:text-amber-300 ms-2">
                      ({toPersianDigits(parsedBulkInventory.skippedCount)} ردیف ناقص نادیده گرفته شد)
                    </span>
                  )}
                </span>
              </div>

              {parsedBulkInventory.items.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-light-outline-variant/60">
                  <table className="w-full text-right text-[11px]">
                    <thead className="bg-light-surface-container dark:bg-dark-surface-container-high font-bold">
                      <tr>
                        <th className="px-2 py-1.5">کد کالا</th>
                        <th className="px-2 py-1.5">نام کالا</th>
                        <th className="px-2 py-1.5">موجودی</th>
                        <th className="px-2 py-1.5">فی خرید</th>
                        <th className="px-2 py-1.5">فی فروش</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant/40">
                      {parsedBulkInventory.items.slice(0, 5).map((row, idx) => (
                        <tr key={`${row.sku}-${idx}`}>
                          <td className="px-2 py-1 font-mono">{row.sku}</td>
                          <td className="px-2 py-1 font-semibold">{row.name}</td>
                          <td className="px-2 py-1 tabular-nums">{toPersianDigits(row.qtyOnHand)} {row.unit}</td>
                          <td className="px-2 py-1 tabular-nums">{formatMoney(row.fifoUnitCost, currencyUnit)}</td>
                          <td className="px-2 py-1 tabular-nums">{formatMoney(row.salePriceWholesale ?? row.fifoUnitCost, currencyUnit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCsvModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
              <button
                type="button"
                disabled={parsedBulkInventory.items.length === 0}
                onClick={() => {
                  const stamped = parsedBulkInventory.items.map((it, i) => ({
                    ...it,
                    id: `inv-xls-${Date.now()}-${i}`,
                  }));
                  if (stamped.length > 0) onBulkImportItems(stamped);
                  setUploadedSheetRows(null);
                  setCsvModalOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold disabled:opacity-50 cursor-pointer"
              >
                ثبت و به‌روزرسانی {toPersianDigits(parsedBulkInventory.items.length)} کالا در انبار
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* FIFO Cost Layers Slide-Over Drawer */}
      {inspectedItemId && (() => {
        const target = items.find((x) => x.id === inspectedItemId);
        if (!target) return null;
        const skuLayers = fifoLayers.filter((l) => l.sku === target.sku);
        const activeLayers = skuLayers.filter((l) => l.remainingQty > 0);
        const itemMoves = movements.filter((m) => m.sku === target.sku).slice(0, 6);
        return (
          <ModalPortal>
          <div
            className="fixed inset-0 z-[90] flex justify-end bg-slate-950/50 backdrop-blur-sm no-print"
            role="dialog"
            aria-modal="true"
            onClick={() => setInspectedItemId(null)}
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md h-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-s border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 overflow-y-auto flex flex-col gap-3.5 text-[12px]"
            >
              <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
                <div>
                  <h2 className="font-title text-[15px] font-bold">{target.name}</h2>
                  <div className="text-[11px] font-mono text-light-on-surface-variant">{target.sku} · {target.warehouse}</div>
                </div>
                <button type="button" onClick={() => setInspectedItemId(null)} aria-label="بستن پنل لایه‌های FIFO" className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-light-surface-container cursor-pointer shrink-0">
                  <Icon name="close" className="" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                  <div className="text-[11px] text-light-on-surface-variant">موجودی فعلی</div>
                  <div className="font-bold text-[14px] tabular-nums">{toPersianDigits(target.qtyOnHand)} {target.unit}</div>
                  {target.secondaryUnitName && target.unitConversionFactor && target.unitConversionFactor > 0 && (
                    <div className="text-[11px] text-indigo-600 dark:text-indigo-300 font-semibold mt-0.5">
                      معادل {toPersianDigits(convertPrimaryToSecondaryQty(target.qtyOnHand, target.unitConversionFactor))} {target.secondaryUnitName}
                    </div>
                  )}
                </div>
                <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                  <div className="text-[11px] text-light-on-surface-variant">ارزش موجودی</div>
                  <div className="font-bold text-[14px] bh-money sensitive-money">
                    {canViewFifoCost ? formatMoney(target.totalValue, currencyUnit) : 'محدود (RBAC)'}
                  </div>
                </div>
              </div>
              <CustomFieldsEditorCard entity="inventory" recordId={target.id} currentRole={currentRole} />
              <div className="space-y-1.5">
                <div className="font-bold text-[12px]">تفکیک موجودی به تفکیک انبارها</div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(getStockByWarehouse(target)).map(([whName, whQty]) => (
                    <span
                      key={whName}
                      className="px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/25 text-indigo-800 dark:text-indigo-200 text-[11px] font-semibold"
                    >
                      {whName}: <strong className="font-mono">{toPersianDigits(whQty)}</strong> {target.unit}
                    </span>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <div className="font-bold text-[12.5px]">لایه‌های فعال بهای تمام‌شده ({toPersianDigits(activeLayers.length)})</div>
                {activeLayers.length === 0 ? (
                  <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] text-light-on-surface-variant">
                    لایه بازی ثبت نشده است.
                  </div>
                ) : (
                  activeLayers.map((l) => (
                    <div key={l.id} className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-2 text-[11px]">
                      <div>
                        <div className="font-bold font-mono">{l.lotNumber} · {l.date}</div>
                        <div className="text-light-on-surface-variant">مرجع: {l.sourceDoc}</div>
                      </div>
                      <div className="text-end tabular-nums">
                        <div className="font-bold sensitive-money">{formatMoney(l.unitCost, currencyUnit)}</div>
                        <div className="text-light-on-surface-variant">مانده: {toPersianDigits(l.remainingQty)} از {toPersianDigits(l.initialQty)}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="space-y-1.5">
                <div className="font-bold text-[12.5px]">آخرین گردش‌های کاردکس</div>
                {itemMoves.map((m) => (
                  <div key={m.id} className="p-2 rounded-lg bg-light-surface-container-low/32 dark:bg-dark-surface-container/32 flex justify-between items-center text-[11px]">
                    <span>{m.type} · {m.date} · {m.referenceDoc}</span>
                    <span className="font-bold tabular-nums sensitive-money">{toPersianDigits(m.qty)} {target.unit}</span>
                  </div>
                ))}
              </div>
            </aside>
          </div>
          </ModalPortal>
        );
      })()}

      {/* 4-Tier Price List & Bulk % Updater */}
      {priceListOpen && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setPriceListOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-3xl rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto text-[12px]">
            <BottomSheetGrabHandle />
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <h2 className="font-title text-[15px] font-bold">کاتالوگ قیمت ۴ سطحی و تعدیل گروهی درصدی</h2>
              <button type="button" onClick={() => setPriceListOpen(false)} aria-label="بستن کاتالوگ قیمت" className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-light-surface-container cursor-pointer shrink-0"><Icon name="close" className="" /></button>
            </div>
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
              <span>تغییر گروهی قیمت‌های فروش:</span>
              <select value={priceCat} onChange={(e) => setPriceCat(e.target.value)} className="px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant">
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input type="number" value={priceDeltaPct} onChange={(e) => setPriceDeltaPct(e.target.value)} className="w-20 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono" />
              <span>٪</span>
              <button type="button" onClick={() => onBulkAdjustPrices(Number(priceDeltaPct) || 0, priceCat)} className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer">
                اعمال تعدیل روی سطوح قیمت
              </button>
            </div>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-right border-collapse text-[11.5px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-1.5 px-2">کالا</th>
                  <th className="py-1.5 px-2 text-end">{PRICE_TIER_LABELS.wholesale}</th>
                  <th className="py-1.5 px-2 text-end">{PRICE_TIER_LABELS.partner}</th>
                  <th className="py-1.5 px-2 text-end">{PRICE_TIER_LABELS.retail}</th>
                  <th className="py-1.5 px-2 text-end">{PRICE_TIER_LABELS.vip}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {items.map((it) => (
                  <tr key={it.id}>
                    <td className="py-2 px-2 font-semibold">{it.name}</td>
                    <td className="py-2 px-2 text-end font-mono sensitive-money">{formatMoney(it.salePriceWholesale ?? it.fifoUnitCost * 1.2, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end font-mono sensitive-money">{formatMoney(it.salePricePartner ?? it.fifoUnitCost * 1.15, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end font-mono sensitive-money">{formatMoney(it.salePriceRetail ?? it.fifoUnitCost * 1.3, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end font-mono sensitive-money">{formatMoney(it.salePriceVip ?? it.fifoUnitCost * 1.12, currencyUnit, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Physical Stocktake Modal */}
      {stocktakeOpen && (() => {
        const target = items.find((i) => i.id === stocktakeItemId);
        const counted = Math.max(0, Number(stocktakeCounted) || 0);
        const diff = target ? counted - target.qtyOnHand : 0;
        const estVarianceIrr = target ? Math.abs(diff) * (target.fifoUnitCost || 0) : 0;
        const stocktakeLocked = isDateInLockedPeriod(getTodayShamsi(), lockedPeriodUntilShamsi);
        return (
          <ModalPortal>
          <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setStocktakeOpen(false)}>
            <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]">
              <BottomSheetGrabHandle />
              <h2 className="font-title text-[15px] font-bold">تعدیل انبارگردانی فیزیکی (FIFO و صدور سند خودکار)</h2>
              {stocktakeLocked && (
                <div role="alert" className="p-2.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-[11.5px] font-semibold">
                  دوره مالی تا تاریخ {lockedPeriodUntilShamsi} قفل است و امکان ثبت تعدیل انبارگردانی وجود ندارد.
                </div>
              )}
              <select value={stocktakeItemId} onChange={(e) => {
                const found = items.find((i) => i.id === e.target.value);
                setStocktakeItemId(e.target.value);
                setStocktakeCounted(String(found?.qtyOnHand ?? 0));
              }} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                {items.map((i) => <option key={i.id} value={i.id}>{i.sku} — {i.name} (سیستم: {toPersianDigits(i.qtyOnHand)})</option>)}
              </select>
              <label className="flex flex-col gap-1">
                <span>موجودی واقعی شمارش‌شده در انبار</span>
                <input type="number" min={0} value={stocktakeCounted} onChange={(e) => setStocktakeCounted(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              {target && (
                <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span>اختلاف تعدادی انبار:</span>
                    <strong className={`tabular-nums ${diff > 0 ? 'text-emerald-600' : diff < 0 ? 'text-rose-600' : ''}`}>
                      {diff > 0 ? `+${toPersianDigits(diff)} (اضافی)` : diff < 0 ? `-${toPersianDigits(Math.abs(diff))} (کسری)` : 'بدون مغایرت'} {target.unit}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>ارزش ریالی تعدیل (FIFO):</span>
                    <strong className="tabular-nums sensitive-money">{formatMoney(estVarianceIrr, currencyUnit)}</strong>
                  </div>
                  {diff !== 0 && (
                    <div className="text-[11px] text-light-on-surface-variant pt-1 border-t border-light-outline-variant/60">
                      {diff > 0
                        ? 'سند اتوماتیک بدهکار ۱۰۵۰۱ (موجودی کالا) و بستانکار ۶۰۲۰۹ (اضافات انبار) صادر می‌شود.'
                        : 'سند اتوماتیک بدهکار ۷۰۲۰۴ (کسری و ضایعات انبار) و بستانکار ۱۰۵۰۱ (خروج FIFO) صادر می‌شود.'}
                    </div>
                  )}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setStocktakeOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
                <button
                  type="button"
                  disabled={diff === 0 || stocktakeLocked}
                  onClick={() => {
                    if (!target || diff === 0 || stocktakeLocked) return;
                    onAddMovement({
                      itemId: target.id,
                      type: diff > 0 ? 'ورود' : 'خروج',
                      qty: Math.abs(diff),
                      unitCost: target.fifoUnitCost,
                      referenceDoc: `STK-${getTodayShamsi()}`,
                      source: 'stocktake',
                    });
                    setStocktakeOpen(false);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-50 cursor-pointer"
                >
                  ثبت سند کسری / اضافی انبارگردانی
                </button>
              </div>
            </div>
          </div>
          </ModalPortal>
        );
      })()}

      {/* Printable Barcode Label Modal */}
      {barcodeTarget && (
        <ModalPortal>
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setBarcodeTarget(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col items-center gap-3 text-[12px]">
            <h2 className="font-title text-[15px] font-bold">برچسب بارکد قفسه انبار</h2>
            <div className="w-full p-4 rounded-xl bg-white text-slate-900 border border-slate-300 text-center space-y-1.5">
              <div className="font-bold text-[13px]">{barcodeTarget.name}</div>
              <div className="text-[11px] text-slate-600">لات: {barcodeTarget.lotNumber} · قفسه: {barcodeTarget.shelfLocation || 'A-01'}</div>
              <svg viewBox="0 0 180 42" className="w-44 h-12 mx-auto" aria-hidden="true">
                {[4, 10, 14, 22, 26, 33, 39, 44, 52, 58, 63, 70, 77, 83, 91, 96, 104, 111, 118, 125, 132, 140, 148, 155, 162, 170].map((x, idx) => (
                  <rect key={x} x={x} y={2} width={idx % 3 === 0 ? 3 : 1.5} height={38} fill="#0f172a" />
                ))}
              </svg>
              <div className="font-mono text-[11px] tracking-widest">{barcodeTarget.barcode || barcodeTarget.sku}</div>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => window.print()} className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">چاپ لیبل</button>
              <button type="button" onClick={() => setBarcodeTarget(null)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">بستن</button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* 4-Section FIFO Kardex Modal */}
      {kardexTarget && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setKardexTarget(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]">
            <BottomSheetGrabHandle />
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <h2 className="font-title text-[15px] font-bold">کاردکس جامع ۴ بخشی — {kardexTarget.name}</h2>
              <button type="button" onClick={() => setKardexTarget(null)} aria-label="بستن کاردکس کالا" className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-light-surface-container cursor-pointer shrink-0"><Icon name="close" className="" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
                <div className="font-bold mb-1">۱. مشخصات فنی و جانمایی</div>
                <div>کد SKU: <span className="font-mono">{kardexTarget.sku}</span> · لات: {kardexTarget.lotNumber}</div>
                <div>انبار: {kardexTarget.warehouse} · قفسه: {kardexTarget.shelfLocation || 'A-01'}</div>
                <div>کشور سازنده: {kardexTarget.originCountry || 'ایران'} · دنیه: {kardexTarget.denier || '-'}</div>
              </div>
              <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
                <div className="font-bold mb-1">
                  ۲. ارزش‌گذاری ({costingMethod === 'weighted_avg' ? 'میانگین موزون' : 'FIFO'}) و نرخ فروش
                </div>
                <div>موجودی: <strong>{toPersianDigits(kardexTarget.qtyOnHand)} {kardexTarget.unit}</strong></div>
                <div>
                  بهای واحد {costingMethod === 'weighted_avg' ? 'میانگین موزون' : 'FIFO'}:{' '}
                  <strong className="sensitive-money">
                    {costingMethod === 'weighted_avg' && !Number.isInteger(kardexTarget.fifoUnitCost)
                      ? `${toPersianDigits(
                          (currencyUnit === 'IRT' ? kardexTarget.fifoUnitCost / 10 : kardexTarget.fifoUnitCost).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 4,
                          })
                        )} ${currencyUnit === 'IRT' ? 'تومان' : 'ریال'}`
                      : formatMoney(kardexTarget.fifoUnitCost, currencyUnit)}
                  </strong>
                </div>
                <div>ارزش کل: <strong className="sensitive-money">{formatMoney(kardexTarget.totalValue, currencyUnit)}</strong></div>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
              <div className="font-bold mb-1">۳. سوابق گردش ورود و خروج این کالا</div>
              {movements.filter((m) => m.sku === kardexTarget.sku).map((m) => (
                <div key={m.id} className="flex flex-wrap justify-between gap-1 py-1 border-b border-light-outline-variant/60 last:border-none">
                  <span>{m.date} · {m.type} · مرجع {m.referenceDoc}</span>
                  <span>{toPersianDigits(m.qty)} {kardexTarget.unit}</span>
                </div>
              ))}
              {movements.filter((m) => m.sku === kardexTarget.sku).length === 0 && (
                <div className="text-light-on-surface-variant">گردش ثبت‌شده‌ای برای این کالا یافت نشد.</div>
              )}
            </div>
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap justify-between gap-1">
              <span>۴. وضعیت کنترل نقطه سفارش: حداقل {toPersianDigits(kardexTarget.reorderPoint)} / سقف {toPersianDigits(kardexTarget.maxStockLevel ?? 2000)}</span>
              <span className="font-bold">{kardexTarget.qtyOnHand <= kardexTarget.reorderPoint ? 'نیازمند سفارش تامین' : 'نرمال'}</span>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
};
