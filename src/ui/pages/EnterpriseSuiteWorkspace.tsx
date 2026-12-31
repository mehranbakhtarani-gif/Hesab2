import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BH_SPRING, BH_TRANSITION_VIEW, useMotionAllowed } from '../components/MotionPrimitives';
import type {
  CurrencyRate,
  CurrencyUnit,
  FixedAsset,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
} from '../../core/domain/types';
import type {
  EnterprisePlusState,
  SalesOrderRecord,
} from '../../core/services/enterprisePlusStore';
import {
  ConsignmentPanel,
  ContractingPanel,
  SalesOrdersAndCartablePanel,
} from '../components/EnterpriseContractsSalesPanels';
import {
  AssetLifecyclePanel,
  CatalogDepthPanel,
  MultiLevelCentersPanel,
  ProductionDepthPanel,
  StocktakingAndSerialsPanel,
} from '../components/EnterpriseInventoryOpsPanels';
import {
  HardwareAndBankPresetsPanel,
  MultiCurrencyBalancePanel,
  PayrollPayaPanel,
  PromissoryAndChequeTemplatesPanel,
  RealSmsGatewayPanel,
} from '../components/EnterpriseTreasurySmsPanels';
import { Icon } from '../components/Icon';

type SuiteTabId =
  | 'contracting'
  | 'sales_cartable'
  | 'consignment'
  | 'catalog_depth'
  | 'stocktaking'
  | 'production_wip'
  | 'centers_tree'
  | 'asset_lifecycle'
  | 'promissory_templates'
  | 'payroll_paya'
  | 'sms_gateway'
  | 'hardware_bank'
  | 'fx_balance';

const SUITE_TABS: { id: SuiteTabId; label: string; icon: string }[] = [
  { id: 'contracting', label: 'پیمانکاری و صورت وضعیت', icon: 'engineering' },
  { id: 'sales_cartable', label: 'سفارش فروش و کارتابل', icon: 'assignment_turned_in' },
  { id: 'consignment', label: 'امانی و حق‌العمل', icon: 'swap_horiz' },
  { id: 'catalog_depth', label: 'کدینگ ۳سطحی، قیمت و تصویر', icon: 'category' },
  { id: 'stocktaking', label: 'انبارگردانی و سریال', icon: 'fact_check' },
  { id: 'production_wip', label: 'تولید و WIP', icon: 'precision_manufacturing' },
  { id: 'centers_tree', label: 'مراکز هزینه/درآمد', icon: 'account_tree' },
  { id: 'asset_lifecycle', label: 'اموال و پلاک QR', icon: 'qr_code_2' },
  { id: 'promissory_templates', label: 'سفته و قالب چاپ چک', icon: 'receipt_long' },
  { id: 'payroll_paya', label: 'حقوق و فایل پایا', icon: 'payments' },
  { id: 'sms_gateway', label: 'سامانه پیامک واقعی', icon: 'sms' },
  { id: 'hardware_bank', label: 'سخت‌افزار و بانک', icon: 'point_of_sale' },
  { id: 'fx_balance', label: 'تراز ارزی', icon: 'currency_exchange' },
];

export interface InventoryDeltaRequest {
  sku: string;
  deltaQty: number;
  reason: string;
  refDoc: string;
}

export interface EnterpriseSuiteWorkspaceProps {
  state: EnterprisePlusState;
  onUpdate: (updater: (prev: EnterprisePlusState) => EnterprisePlusState) => void;
  currencyUnit: CurrencyUnit;
  parties: PartyRecord[];
  inventory: InventoryItem[];
  invoices: InvoiceRecord[];
  journals: JournalEntry[];
  assets: FixedAsset[];
  currencies: CurrencyRate[];
  accountMapping?: import('../../core/domain/types').AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  accounts?: import('../../core/domain/types').AccountNode[];
  onNotify: (msg: string) => void;
  onPostJournal: (entry: JournalEntry) => void;
  onConvertOrderToInvoice: (order: SalesOrderRecord) => void;
  onAdjustInventory: (deltas: InventoryDeltaRequest[]) => void;
  onUpdateAsset: (assetCode: string, patch: Partial<FixedAsset>) => void;
  getNextDocNumber: () => string;
  fiscalYear?: string;
}

export const EnterpriseSuiteWorkspace: React.FC<EnterpriseSuiteWorkspaceProps> = ({
  state,
  onUpdate,
  currencyUnit,
  parties,
  inventory,
  invoices,
  journals,
  assets,
  currencies,
  accountMapping,
  lockedPeriodUntilShamsi,
  accounts,
  onNotify,
  onPostJournal,
  onConvertOrderToInvoice,
  onAdjustInventory,
  onUpdateAsset,
  getNextDocNumber,
  fiscalYear = '1404',
}) => {
  const motionAllowed = useMotionAllowed();
  const [activeSubTab, setActiveSubTab] = useState<SuiteTabId>('contracting');

  const sharedProps = {
    state,
    onUpdate,
    currencyUnit,
    parties,
    inventory,
    invoices,
    journals,
    assets,
    currencies,
    accountMapping,
    lockedPeriodUntilShamsi,
    accounts,
    onNotify,
    onPostJournal,
    onConvertOrderToInvoice,
    onAdjustInventory,
    onUpdateAsset,
    getNextDocNumber,
    fiscalYear,
  };

  return (
    <div className="flex flex-col gap-3">
      <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface">
              امکانات تکمیلی سازمانی و پیامک واقعی
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              یکپارچه با دفتر روزنامه، انبار FIFO، دارایی‌ها، فاکتورها و پشتیبان رمزنگاری‌شده IndexedDB
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SUITE_TABS.map((t) => {
            const active = activeSubTab === t.id;
            return (
              <motion.button
                key={t.id}
                type="button"
                onClick={() => setActiveSubTab(t.id)}
                whileTap={motionAllowed ? { scale: 0.97 } : undefined}
                className={`relative inline-flex items-center gap-1.5 min-h-[38px] md:min-h-[34px] px-3.5 rounded-xl text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bh-btn-primary'
                    : 'bh-btn-secondary'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={motionAllowed ? 'enterprise-suite-tab-ring' : undefined}
                    transition={BH_SPRING}
                    className="absolute inset-0 rounded-xl ring-2 ring-light-primary/35 pointer-events-none"
                    aria-hidden="true"
                  />
                )}
                <Icon name={t.icon} className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </motion.button>
            );
          })}
        </div>
      </article>

      <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeSubTab}
            initial={motionAllowed ? { opacity: 0, y: 8 } : false}
            animate={{ opacity: 1, y: 0 }}
            exit={motionAllowed ? { opacity: 0, y: -6 } : undefined}
            transition={BH_TRANSITION_VIEW}
          >
            {activeSubTab === 'contracting' && <ContractingPanel {...sharedProps} />}
            {activeSubTab === 'sales_cartable' && <SalesOrdersAndCartablePanel {...sharedProps} />}
            {activeSubTab === 'consignment' && <ConsignmentPanel {...sharedProps} />}
            {activeSubTab === 'catalog_depth' && <CatalogDepthPanel {...sharedProps} />}
            {activeSubTab === 'stocktaking' && <StocktakingAndSerialsPanel {...sharedProps} />}
            {activeSubTab === 'production_wip' && <ProductionDepthPanel {...sharedProps} />}
            {activeSubTab === 'centers_tree' && <MultiLevelCentersPanel {...sharedProps} />}
            {activeSubTab === 'asset_lifecycle' && <AssetLifecyclePanel {...sharedProps} />}
            {activeSubTab === 'promissory_templates' && <PromissoryAndChequeTemplatesPanel {...sharedProps} />}
            {activeSubTab === 'payroll_paya' && <PayrollPayaPanel {...sharedProps} />}
            {activeSubTab === 'sms_gateway' && <RealSmsGatewayPanel {...sharedProps} />}
            {activeSubTab === 'hardware_bank' && <HardwareAndBankPresetsPanel {...sharedProps} />}
            {activeSubTab === 'fx_balance' && <MultiCurrencyBalancePanel {...sharedProps} />}
          </motion.div>
        </AnimatePresence>
      </article>
    </div>
  );
};

export default EnterpriseSuiteWorkspace;
