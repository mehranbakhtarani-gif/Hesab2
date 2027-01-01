import { Icon } from '../components/Icon';
import { DirectionalTabSlide, HoldToConfirmButton, TapPillGlide } from '../components/MotionPrimitives';
import { resolveTabSlideDirection } from '../../core/services/uiFeedback';
import React, { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_PAYROLL_STATUTORY_1404,
  computeLiveCostCenterActuals,
  normalizeFiscalYearCode,
  runAccountingIntegrityAudit,
  type PayrollStatutoryTable,
} from '../../core/domain/accountingCore';
import { formatMoney, getTodayShamsi, matchesSearchQuery, numberToPersianWords, toPersianDigits } from '../../core/domain/accountingData';
import {
  calculateIranPayrollItem,
  resolvePayrollStatutoryTable,
} from '../../core/services/enterpriseEngines';
import {
  AccountNode,
  BankTransaction,
  ChequeItem,
  CompanySettings,
  CostCenterRecord,
  CurrencyUnit,
  EmployeeRecord,
  FifoCostLayer,
  ImportDossier,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  NavTab,
  PartyRecord,
  SubcontractJob,
} from '../../core/domain/types';
import { downloadCsvFile } from '../../core/services/exportUtils';
import {
  parseHolooAccountRows,
  parseHolooCostCenterRows,
  parseHolooEmployeeRows,
  parseHolooImportDossierRows,
} from '../../core/services/holooExcelImport';
import { BulkExcelImportModal } from '../components/BulkExcelImportModal';
import { PayrollStatutoryExportModal } from '../components/PayrollStatutoryExportModal';
import { AmountInput, BottomSheetGrabHandle, handleFormEnterKeyDown } from '../components/UiPrimitives';
import { ModalPortal } from '../components/ModalPortal';
import {
  loadProcurementState,
  saveProcurementState,
  type ProcurementStoreState,
} from '../../core/services/crmAndProcurementEngine';
import { ProcurementRfqPanel } from '../components/commercial/ProcurementRfqPanel';
import { PurchaseOrdersAndSuppliersPanel } from '../components/commercial/PurchaseOrdersAndSuppliersPanel';

interface ExtraModulesWorkspaceProps {
  mode: 'accounts' | 'audit' | 'commercial' | 'corporate';
  accounts: AccountNode[];
  onAddAccount: (node: AccountNode) => void;
  onUpdateAccount?: (oldCode: string, next: AccountNode) => void;
  onDeleteAccount?: (code: string) => void;
  onBulkImportAccounts?: (nodes: AccountNode[]) => void;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  fifoLayers?: FifoCostLayer[];
  bankTxs?: BankTransaction[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  employees: EmployeeRecord[];
  onAddEmployee: (emp: EmployeeRecord) => void;
  onUpdateEmployee?: (emp: EmployeeRecord) => void;
  onDeleteEmployee?: (id: string) => void;
  onBulkImportEmployees?: (emps: EmployeeRecord[]) => void;
  onPostPayrollRun?: () => void;
  costCenters: CostCenterRecord[];
  onAddCostCenter?: (cc: CostCenterRecord) => void;
  onBulkImportCostCenters?: (ccs: CostCenterRecord[]) => void;
  onUpdateCostCenter?: (cc: CostCenterRecord) => void;
  onDeleteCostCenter?: (id: string) => void;
  importDossiers: ImportDossier[];
  onAddImportDossier: (dossier: ImportDossier) => void;
  onDeleteImportDossier?: (id: string) => void;
  onBulkImportDossiers?: (dossiers: ImportDossier[]) => void;
  onClearImportDossier?: (payload: {
    dossierId: string;
    exchangeRateIrr: number;
    freightIrr: number;
    targetWarehouse: string;
    sku: string;
    productName: string;
    unit: string;
    qty: number;
  }) => void;
  defaultFxRate?: number;
  companyName?: string;
  companyNationalId?: string;
  payrollStatutoryYear?: number;
  payrollStatutoryOverrides?: CompanySettings['payrollStatutoryOverrides'];
  onUpdatePayrollStatutory?: (payload: {
    year: number;
    overrides: CompanySettings['payrollStatutoryOverrides'];
  }) => void;
  subcontractJobs: SubcontractJob[];
  onAddSubcontractJob?: (job: SubcontractJob) => void;
  onUpdateSubcontractStatus?: (id: string, status: SubcontractJob['status']) => void;
  onDeleteSubcontractJob?: (id: string) => void;
  onPostSubcontractFee?: (id: string) => void;
  currencyUnit: CurrencyUnit;
  onRenumberJournals: () => void;
  onUpgradeSingleLineJournals?: () => void;
  onSyncFifoValues?: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onSelectAccount: (code: string, title: string) => void;
  onNotify?: (msg: string) => void;
  fiscalYear?: string;
}

export const ExtraModulesWorkspace: React.FC<ExtraModulesWorkspaceProps> = ({
  mode,
  accounts,
  onAddAccount,
  onUpdateAccount,
  onDeleteAccount,
  onBulkImportAccounts,
  journals,
  invoices,
  inventory,
  fifoLayers = [],
  bankTxs = [],
  cheques,
  parties,
  employees,
  onAddEmployee,
  onUpdateEmployee,
  onDeleteEmployee,
  onBulkImportEmployees,
  onPostPayrollRun,
  costCenters,
  onAddCostCenter,
  onBulkImportCostCenters,
  onUpdateCostCenter,
  onDeleteCostCenter,
  importDossiers,
  onAddImportDossier,
  onDeleteImportDossier,
  onBulkImportDossiers,
  onClearImportDossier,
  defaultFxRate = 685_000,
  companyName = 'بیلیون حساب',
  companyNationalId = '14008812345',
  payrollStatutoryYear = 1404,
  payrollStatutoryOverrides,
  onUpdatePayrollStatutory,
  subcontractJobs,
  onAddSubcontractJob,
  onUpdateSubcontractStatus,
  onDeleteSubcontractJob,
  onPostSubcontractFee,
  currencyUnit,
  onRenumberJournals,
  onUpgradeSingleLineJournals,
  onSyncFifoValues,
  onNavigateTab,
  onSelectAccount,
  onNotify,
  fiscalYear = '1404',
}) => {
  const normalizedFy = normalizeFiscalYearCode(fiscalYear);
  const [payrollTableEditorOpen, setPayrollTableEditorOpen] = useState(false);
  const [selectedStatutoryYear, setSelectedStatutoryYear] = useState<number>(payrollStatutoryYear);
  useEffect(() => {
    setSelectedStatutoryYear(payrollStatutoryYear);
  }, [payrollStatutoryYear]);
  const activePayrollTable: PayrollStatutoryTable = useMemo(
    () =>
      resolvePayrollStatutoryTable(
        selectedStatutoryYear,
        undefined,
        payrollStatutoryOverrides
      ),
    [selectedStatutoryYear, payrollStatutoryOverrides]
  );
  const empInsPctLabel = `${toPersianDigits(Math.round(activePayrollTable.employeeInsuranceRate * 1000) / 10)}٪`;
  const emplyrInsPctLabel = `${toPersianDigits(Math.round(activePayrollTable.employerInsuranceRate * 1000) / 10)}٪`;
  // Chart of accounts filters
  const [accSearch, setAccSearch] = useState('');
  const [accLevel, setAccLevel] = useState<'all' | 'group' | 'kol' | 'moein' | 'tafsili'>('all');
  const [accGroupFilter, setAccGroupFilter] = useState<'all' | AccountNode['group']>('all');
  const [accViewMode, setAccViewMode] = useState<'table' | 'tree'>('table');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [newAccCode, setNewAccCode] = useState('');
  const [newAccTitle, setNewAccTitle] = useState('');
  const [newAccGroup, setNewAccGroup] = useState<AccountNode['group']>('دارایی');
  const [newAccLevel, setNewAccLevel] = useState<'auto' | AccountNode['level']>('auto');
  const [newAccNormalSide, setNewAccNormalSide] = useState<'auto' | 'بد' | 'بس'>('auto');
  const [editingAccCode, setEditingAccCode] = useState<string | null>(null);

  // Commercial modal/form state
  const [commercialTab, setCommercialTab] = useState<'customs' | 'rfq' | 'po_suppliers'>('customs');
  const [procurementState, setProcurementState] = useState<ProcurementStoreState>(() =>
    loadProcurementState()
  );
  React.useEffect(() => {
    const onChanged = () => setProcurementState(loadProcurementState());
    window.addEventListener('bh-erp-modules-changed', onChanged);
    return () => window.removeEventListener('bh-erp-modules-changed', onChanged);
  }, []);
  const updateProcurementState = (next: ProcurementStoreState) => {
    setProcurementState(next);
    saveProcurementState(next);
    window.dispatchEvent(new CustomEvent('bh-erp-modules-changed'));
  };
  const [cotageNumber, setCotageNumber] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [goodsDesc, setGoodsDesc] = useState('');
  const [foreignTotal, setForeignTotal] = useState('12000');

  // Customs clearance calculator state
  const [clearanceTarget, setClearanceTarget] = useState<ImportDossier | null>(null);
  const [clFxRate, setClFxRate] = useState(String(defaultFxRate));
  const [clFreight, setClFreight] = useState('35000000');
  const [clWarehouse, setClWarehouse] = useState('انبار مرکزی تهران');
  const [clSku, setClSku] = useState('');
  const [clQty, setClQty] = useState('1000');
  const [clUnit, setClUnit] = useState('کیلوگرم');

  // Corporate tabs
  const [corpTab, setCorpTab] = useState<'payroll' | 'cost_centers'>('payroll');
  const [empName, setEmpName] = useState('');
  const [empSalary, setEmpSalary] = useState('240000000');
  const [empCode, setEmpCode] = useState('');
  const [empNationalId, setEmpNationalId] = useState('');
  const [empDepartment, setEmpDepartment] = useState('عملیات مالی و انبار');
  const [empRoleTitle, setEmpRoleTitle] = useState('کارشناس مالی');
  const [empHousing, setEmpHousing] = useState('22000000');
  const [empGrocery, setEmpGrocery] = useState('18000000');
  const [empChildren, setEmpChildren] = useState('0');
  const [empOvertime, setEmpOvertime] = useState('0');
  const [empLoanDed, setEmpLoanDed] = useState('0');
  const [empActive, setEmpActive] = useState(true);
  const [empDetailsOpen, setEmpDetailsOpen] = useState(false);
  const [editingEmpId, setEditingEmpId] = useState<string | null>(null);
  const [payslipEmp, setPayslipEmp] = useState<EmployeeRecord | null>(null);

  const resetEmployeeForm = () => {
    setEditingEmpId(null);
    setEmpName('');
    setEmpSalary('240000000');
    setEmpCode('');
    setEmpNationalId('');
    setEmpDepartment('عملیات مالی و انبار');
    setEmpRoleTitle('کارشناس مالی');
    setEmpHousing('22000000');
    setEmpGrocery('18000000');
    setEmpChildren('0');
    setEmpOvertime('0');
    setEmpLoanDed('0');
    setEmpActive(true);
  };

  const startEditEmployee = (emp: EmployeeRecord) => {
    setEditingEmpId(emp.id);
    setEmpName(emp.fullName);
    setEmpSalary(String(emp.baseMonthlySalaryIrr));
    setEmpCode(emp.personnelCode);
    setEmpNationalId(emp.nationalId);
    setEmpDepartment(emp.department);
    setEmpRoleTitle(emp.roleTitle);
    setEmpHousing(String(emp.housingAllowanceIrr));
    setEmpGrocery(String(emp.groceryBonusIrr));
    setEmpChildren(String(emp.childrenCount));
    setEmpOvertime(String(emp.overtimeHours ?? 0));
    setEmpLoanDed(String(emp.loanInstallmentDeductionIrr ?? 0));
    setEmpActive(emp.active);
    setEmpDetailsOpen(true);
  };
  const [guideOpen, setGuideOpen] = useState<Record<string, boolean>>({});
  const [accountsExcelOpen, setAccountsExcelOpen] = useState(false);
  const [dossiersExcelOpen, setDossiersExcelOpen] = useState(false);
  const [employeesExcelOpen, setEmployeesExcelOpen] = useState(false);
  const [statutoryExportOpen, setStatutoryExportOpen] = useState(false);
  const [costCentersExcelOpen, setCostCentersExcelOpen] = useState(false);

  // Subcontract creation form
  const [subOrderNo, setSubOrderNo] = useState('');
  const [subContractor, setSubContractor] = useState('');
  const [subProcess, setSubProcess] = useState<SubcontractJob['processType']>('رنگرزی');
  const [subInKg, setSubInKg] = useState('500');
  const [subOutKg, setSubOutKg] = useState('485');
  const [subWageKg, setSubWageKg] = useState('145000');

  // Cost Center CRUD state
  const [editingCcId, setEditingCcId] = useState<string | null>(null);
  const [ccCode, setCcCode] = useState('');
  const [ccName, setCcName] = useState('');
  const [ccManager, setCcManager] = useState('');
  const [ccBudget, setCcBudget] = useState('120000000');
  const [ccStatus, setCcStatus] = useState<CostCenterRecord['status']>('فعال');
  const liveCostActuals = useMemo(
    () => computeLiveCostCenterActuals(costCenters, journals),
    [costCenters, journals]
  );

  const integrityAudit = useMemo(
    () =>
      runAccountingIntegrityAudit({
        journals,
        invoices,
        inventory,
        fifoLayers,
        cheques,
        bankTxs,
        parties,
      }),
    [journals, invoices, inventory, fifoLayers, cheques, bankTxs, parties]
  );

  const filteredAccounts = useMemo(
    () =>
      accounts.filter((a) => {
        if (accLevel !== 'all' && a.level !== accLevel) return false;
        if (accGroupFilter !== 'all' && a.group !== accGroupFilter) return false;
        if (accSearch.trim() && !matchesSearchQuery(`${a.code} ${a.title} ${a.group}`, accSearch)) {
          return false;
        }
        return true;
      }),
    [accounts, accLevel, accGroupFilter, accSearch]
  );

  if (mode === 'accounts') {
    return (
      <div className="flex flex-col gap-3">
        <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-title text-[16px] font-bold">کدینگ حساب‌ها (گروه، کل، معین و تفصیلی)</h1>
              <p className="text-[12px] text-light-on-surface-variant">
                ساختار استاندارد کدینگ حسابداری ایران — {toPersianDigits(accounts.length)} سرفصل فعال
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex rounded-full p-0.5 bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setAccViewMode('table')}
                  className={`px-2.5 py-1 rounded-full cursor-pointer ${accViewMode === 'table' ? 'bg-light-primary text-white' : ''}`}
                >
                  جدول کدینگ
                </button>
                <button
                  type="button"
                  onClick={() => setAccViewMode('tree')}
                  className={`px-2.5 py-1 rounded-full cursor-pointer ${accViewMode === 'tree' ? 'bg-light-primary text-white' : ''}`}
                >
                  شجره درختی
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadCsvFile(
                    'chart-of-accounts.csv',
                    ['کد حساب', 'سطح', 'عنوان سرفصل', 'گروه حساب', 'ماهیت'],
                    filteredAccounts.map((a) => [a.code, a.level, a.title, a.group, a.normalSide === 'بد' ? 'بدهکار' : 'بستانکار'])
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <Icon name="download" className="w-[14px] h-[14px]" />
                خروجی CSV
              </button>
              {onBulkImportAccounts && (
                <button
                  type="button"
                  onClick={() => setAccountsExcelOpen(true)}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-600/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                >
                  <Icon name="upload_file" className="w-[15px] h-[15px]" />
                  ورود گروهی اکسل
                </button>
              )}
              {(['all', 'group', 'kol', 'moein', 'tafsili'] as const).map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => setAccLevel(lv)}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                    accLevel === lv ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'
                  }`}
                >
                  {lv === 'all' ? 'همه سطوح' : lv === 'group' ? 'گروه' : lv === 'kol' ? 'کل' : lv === 'moein' ? 'معین' : 'تفصیلی'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-light-on-surface-variant font-semibold">فیلتر گروه:</span>
            {(['all', 'دارایی', 'بدهی', 'سرمایه', 'درآمد', 'هزینه'] as const).map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => setAccGroupFilter(grp)}
                className={`px-2.5 py-1 rounded-full border font-semibold cursor-pointer ${
                  accGroupFilter === grp
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                }`}
              >
                {grp === 'all' ? 'همه گروه‌ها' : grp}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 text-[12px]">
            <input
              type="text"
              value={accSearch}
              onChange={(e) => setAccSearch(e.target.value)}
              placeholder="جستجوی کد یا عنوان حساب..."
              className="sm:col-span-2 lg:col-span-4 px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <input
              type="text"
              dir="ltr"
              value={newAccCode}
              onChange={(e) => setNewAccCode(e.target.value)}
              placeholder="کد حساب (مثلاً 10409)"
              className="lg:col-span-3 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
            <input
              type="text"
              value={newAccTitle}
              onChange={(e) => setNewAccTitle(e.target.value)}
              placeholder="عنوان حساب جدید..."
              className="lg:col-span-5 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <select
              aria-label="گروه حساب"
              value={newAccGroup}
              onChange={(e) => setNewAccGroup(e.target.value as AccountNode['group'])}
              className="lg:col-span-3 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            >
              {(['دارایی', 'بدهی', 'سرمایه', 'درآمد', 'هزینه'] as const).map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
            <select
              aria-label="سطح حساب"
              value={newAccLevel}
              onChange={(e) => setNewAccLevel(e.target.value as 'auto' | AccountNode['level'])}
              className="lg:col-span-3 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            >
              <option value="auto">سطح خودکار</option>
              <option value="group">گروه</option>
              <option value="kol">کل</option>
              <option value="moein">معین</option>
              <option value="tafsili">تفصیلی</option>
            </select>
            <select
              aria-label="ماهیت حساب"
              value={newAccNormalSide}
              onChange={(e) => setNewAccNormalSide(e.target.value as 'auto' | 'بد' | 'بس')}
              className="lg:col-span-4 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            >
              <option value="auto">ماهیت خودکار گروه</option>
              <option value="بد">بدهکار (بد)</option>
              <option value="بس">بستانکار (بس / کاهنده)</option>
            </select>
            <button
              type="button"
              onClick={() => {
                if (!newAccCode.trim() || !newAccTitle.trim()) return;
                const cleanCode = newAccCode.trim();
                const resolvedLevel: AccountNode['level'] =
                  newAccLevel !== 'auto'
                    ? newAccLevel
                    : cleanCode.length <= 1
                    ? 'group'
                    : cleanCode.length <= 3
                    ? 'kol'
                    : cleanCode.length <= 5
                    ? 'moein'
                    : 'tafsili';
                const resolvedSide: 'بد' | 'بس' =
                  newAccNormalSide !== 'auto'
                    ? newAccNormalSide
                    : newAccGroup === 'دارایی' || newAccGroup === 'هزینه'
                    ? 'بد'
                    : 'بس';
                const node: AccountNode = {
                  code: cleanCode,
                  title: newAccTitle.trim(),
                  level: resolvedLevel,
                  group: newAccGroup,
                  normalSide: resolvedSide,
                };
                if (editingAccCode && onUpdateAccount) {
                  onUpdateAccount(editingAccCode, node);
                  setEditingAccCode(null);
                } else {
                  onAddAccount(node);
                }
                setNewAccCode('');
                setNewAccTitle('');
                setNewAccLevel('auto');
                setNewAccNormalSide('auto');
              }}
              className="sm:col-span-2 lg:col-span-2 px-3 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
            >
              {editingAccCode ? 'ذخیره سرفصل' : 'افزودن سرفصل'}
            </button>
          </div>
          {editingAccCode && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/25 text-[11.5px]">
              <span>در حال ویرایش سرفصل <strong className="font-mono">{editingAccCode}</strong></span>
              <button
                type="button"
                onClick={() => {
                  setEditingAccCode(null);
                  setNewAccCode('');
                  setNewAccTitle('');
                  setNewAccLevel('auto');
                  setNewAccNormalSide('auto');
                }}
                className="text-indigo-700 dark:text-indigo-300 font-bold cursor-pointer"
              >
                انصراف
              </button>
            </div>
          )}
        </article>

        <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant rounded-2xl p-4 glass-bento">
          {accViewMode === 'tree' ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                <span className="text-[11.5px] font-semibold text-light-on-surface-variant">
                  نمایش درختی بر اساس گروه‌های استاندارد حسابداری ({toPersianDigits(filteredAccounts.length)} سرفصل)
                </span>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCollapsedGroups({})}
                    className="px-2.5 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-semibold cursor-pointer"
                  >
                    باز کردن همه
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedGroups({
                        دارایی: true,
                        بدهی: true,
                        سرمایه: true,
                        درآمد: true,
                        هزینه: true,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-semibold cursor-pointer"
                  >
                    بستن همه
                  </button>
                </div>
              </div>
              {filteredAccounts.length === 0 ? (
                <div className="py-8 text-center rounded-xl border border-dashed border-light-outline-variant text-[12px] text-light-on-surface-variant">
                  هیچ سرفصل حسابی مطابق با فیلتر جستجو یافت نشد.
                </div>
              ) : (
                (['دارایی', 'بدهی', 'سرمایه', 'درآمد', 'هزینه'] as const).map((grp) => {
                  const grpItems = filteredAccounts
                    .filter((a) => a.group === grp)
                    .slice()
                    .sort((a, b) => a.code.localeCompare(b.code, 'en'));
                  if (grpItems.length === 0) return null;
                  const isCollapsed = Boolean(collapsedGroups[grp]);
                  return (
                    <div key={grp} className="rounded-xl border border-light-outline-variant/80 bg-light-surface-container-low/30 dark:bg-dark-surface-container/30 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setCollapsedGroups((prev) => ({ ...prev, [grp]: !prev[grp] }))}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12.5px] font-bold hover:bg-light-surface-container-low/60 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Icon name={isCollapsed ? 'chevron_left' : 'expand_more'} className="w-[16px] h-[16px]" />
                          <span>گروه حساب‌های {grp}</span>
                          <span className="px-2 py-0.5 rounded-full bg-light-primary/12 text-light-primary text-[10.5px] tabular-nums">
                            {toPersianDigits(grpItems.length)} سرفصل
                          </span>
                        </span>
                      </button>
                      {!isCollapsed && (
                        <div className="divide-y divide-light-outline-variant/50 px-2 pb-2">
                          {grpItems.map((acc) => (
                            <div
                              key={acc.code}
                              className={`flex flex-wrap items-center justify-between gap-2 py-1.5 px-2 rounded-lg hover:bg-light-surface-container-lowest/70 dark:hover:bg-dark-surface-container-low/70 text-[12px] ${
                                acc.level === 'tafsili' ? 'ps-10' : acc.level === 'moein' ? 'ps-7' : acc.level === 'kol' ? 'ps-4' : ''
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono font-bold text-light-tertiary dark:text-dark-tertiary shrink-0">{acc.code}</span>
                                <span className="font-semibold truncate">{acc.title}</span>
                                <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant shrink-0">
                                  {acc.level === 'group' ? 'گروه' : acc.level === 'kol' ? 'کل' : acc.level === 'moein' ? 'معین' : 'تفصیلی'} · {acc.normalSide}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {onUpdateAccount && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingAccCode(acc.code);
                                      setNewAccCode(acc.code);
                                      setNewAccTitle(acc.title);
                                      setNewAccGroup(acc.group);
                                      setNewAccLevel(acc.level);
                                      setNewAccNormalSide(acc.normalSide);
                                    }}
                                    className="px-2 py-1 rounded bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                                  >
                                    ویرایش
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onSelectAccount(acc.code, acc.title)}
                                  className="px-2.5 py-1 rounded bg-light-primary/10 text-light-primary text-[11px] font-semibold cursor-pointer"
                                >
                                  گردش حساب
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          ) : (
          <>
          {/* Mobile Card View (<md) */}
          <div className="md:hidden space-y-2">
            {filteredAccounts.map((acc) => (
              <div key={acc.code} className="bh-mobile-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-[13px] truncate">{acc.title}</div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      <span className="font-mono font-semibold">{acc.code}</span> · {acc.level === 'group' ? 'گروه' : acc.level === 'kol' ? 'کل' : acc.level === 'moein' ? 'معین' : 'تفصیلی'} · {acc.group}
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-light-on-surface-variant shrink-0">
                    {acc.normalSide === 'بد' ? 'بدهکار' : 'بستانکار'}
                  </span>
                </div>
                <div className="flex flex-wrap justify-end gap-1.5 pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                  {onUpdateAccount && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingAccCode(acc.code);
                        setNewAccCode(acc.code);
                        setNewAccTitle(acc.title);
                        setNewAccGroup(acc.group);
                        setNewAccLevel(acc.level);
                        setNewAccNormalSide(acc.normalSide);
                      }}
                      className="px-2.5 h-9 rounded-lg bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[11.5px] font-semibold cursor-pointer"
                    >
                      ویرایش
                    </button>
                  )}
                  {onDeleteAccount && (
                    <HoldToConfirmButton
                      label="حذف"
                      holdLabel="حذف..."
                      onConfirm={() => onDeleteAccount(acc.code)}
                      className="px-2.5 h-9 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11.5px] font-semibold cursor-pointer"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectAccount(acc.code, acc.title)}
                    className="px-3 h-9 rounded-lg bg-light-primary/10 text-light-primary text-[11.5px] font-semibold cursor-pointer"
                  >
                    مشاهده گردش
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto max-h-[65vh] bh-table-sticky-head">
          <table className="w-full min-w-[540px] text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">کد حساب</th>
                <th className="py-2 px-2">سطح</th>
                <th className="py-2 px-2">عنوان سرفصل</th>
                <th className="py-2 px-2">گروه</th>
                <th className="py-2 px-2 text-center">ماهیت</th>
                <th className="py-2 px-2 text-end">گردش</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {filteredAccounts.map((acc) => (
                <tr key={acc.code} className="hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/50">
                  <td className="py-2 px-2 font-mono font-bold">{acc.code}</td>
                  <td className="py-2 px-2 text-[11px]">
                    {acc.level === 'group' ? 'گروه' : acc.level === 'kol' ? 'کل' : acc.level === 'moein' ? 'معین' : 'تفصیلی'}
                  </td>
                  <td className={`py-2 px-2 font-semibold ${acc.level === 'tafsili' ? 'ps-9' : acc.level === 'moein' ? 'ps-6' : acc.level === 'kol' ? 'ps-3' : ''}`}>
                    {acc.title}
                  </td>
                  <td className="py-2 px-2">{acc.group}</td>
                  <td className="py-2 px-2 text-center">{acc.normalSide === 'بد' ? 'بدهکار' : 'بستانکار'}</td>
                  <td className="py-2 px-2 text-end">
                    <div className="inline-flex items-center gap-1">
                      {onUpdateAccount && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAccCode(acc.code);
                            setNewAccCode(acc.code);
                            setNewAccTitle(acc.title);
                            setNewAccGroup(acc.group);
                            setNewAccLevel(acc.level);
                            setNewAccNormalSide(acc.normalSide);
                          }}
                          className="px-2 py-1 rounded bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                        >
                          ویرایش
                        </button>
                      )}
                      {onDeleteAccount && (
                        <HoldToConfirmButton
                          label="حذف"
                          holdLabel="حذف..."
                          onConfirm={() => onDeleteAccount(acc.code)}
                          className="px-2 py-1 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectAccount(acc.code, acc.title)}
                        className="px-2.5 py-1 rounded bg-light-primary/10 text-light-primary text-[11px] font-semibold cursor-pointer"
                      >
                        مشاهده گردش
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          </>
          )}
        </article>
        {onBulkImportAccounts && (
          <BulkExcelImportModal<AccountNode>
            open={accountsExcelOpen}
            onClose={() => setAccountsExcelOpen(false)}
            title="ورود گروهی سرفصل‌های کدینگ حساب از اکسل / هلو"
            templateKind="accounts"
            entityUnitLabel="حساب"
            parseRows={parseHolooAccountRows}
            previewColumns={[
              { header: 'کد حساب', render: (a) => <span className="font-mono font-bold">{a.code}</span> },
              { header: 'عنوان سرفصل', render: (a) => <span className="font-semibold">{a.title}</span> },
              { header: 'سطح', render: (a) => a.level },
              { header: 'گروه', render: (a) => a.group },
              { header: 'ماهیت', render: (a) => (a.normalSide === 'بد' ? 'بدهکار' : 'بستانکار') },
            ]}
            onConfirm={(nodes) => onBulkImportAccounts(nodes)}
          />
        )}
      </div>
    );
  }

  if (mode === 'audit') {
    const scoreTone =
      integrityAudit.scorePct >= 90
        ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
        : integrityAudit.scorePct >= 70
        ? 'text-amber-700 dark:text-amber-300 bg-amber-500/15 border-amber-500/30'
        : 'text-rose-700 dark:text-rose-300 bg-rose-500/15 border-rose-500/30';
    return (
      <div className="flex flex-col gap-3">
        <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className={`w-14 h-14 rounded-2xl border flex flex-col items-center justify-center shrink-0 ${scoreTone}`}>
              <span className="font-headline text-[18px] font-bold leading-none tabular-nums">
                {toPersianDigits(integrityAudit.scorePct)}
              </span>
              <span className="text-[11px] font-bold mt-0.5">از ۱۰۰</span>
            </div>
            <div className="min-w-0">
              <h1 className="font-title text-[16px] font-bold">مرکز حسابرسی هوشمند، کنترل داخلی و سلامت تراز</h1>
              <p className="text-[12px] text-light-on-surface-variant">
                {toPersianDigits(integrityAudit.passCount)} کنترل سالم ·{' '}
                {toPersianDigits(integrityAudit.warningCount)} هشدار ·{' '}
                {toPersianDigits(integrityAudit.errorCount)} خطای بحرانی
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onUpgradeSingleLineJournals && integrityAudit.singleLineJournalIds.length > 0 && (
              <button
                type="button"
                onClick={onUpgradeSingleLineJournals}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <Icon name="auto_fix_high" className="w-[16px] h-[16px]" />
                دوطرفه کردن اسناد تک‌خطی
              </button>
            )}
            {onSyncFifoValues && integrityAudit.fifoMismatchSkus.length > 0 && (
              <button
                type="button"
                onClick={onSyncFifoValues}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <Icon name="sync" className="w-[16px] h-[16px]" />
                همگام‌سازی ارزش FIFO
              </button>
            )}
            <button
              type="button"
              onClick={onRenumberJournals}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-light-primary text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
            >
              <Icon name="format_list_numbered" className="w-[16px] h-[16px]" />
              مرتب‌سازی و شماره‌گذاری مجدد اسناد
            </button>
          </div>
        </article>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {integrityAudit.findings.map((chk) => (
            <article
              key={chk.id}
              className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-col justify-between gap-2.5 text-[12px]"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold text-light-on-surface-variant">{chk.category}</span>
                  <h2 className="font-bold text-[13.5px] mt-0.5">{chk.title}</h2>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                    chk.severity === 'pass'
                      ? 'bg-success-container text-on-success-container'
                      : chk.severity === 'error'
                      ? 'bg-light-error-container text-light-on-error-container'
                      : 'bg-warning-container text-on-warning-container'
                  }`}
                >
                  {chk.severity === 'pass' ? 'سالم' : `${toPersianDigits(chk.count)} مورد`}
                </span>
              </div>
              <p className="text-light-on-surface-variant leading-relaxed">{chk.details}</p>
              {chk.affectedRefs && chk.affectedRefs.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {chk.affectedRefs.map((ref) => (
                    <span
                      key={ref}
                      className="px-1.5 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]"
                    >
                      {ref}
                    </span>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {chk.repairAction === 'upgrade_single_line' && onUpgradeSingleLineJournals && (
                  <button
                    type="button"
                    onClick={onUpgradeSingleLineJournals}
                    className="px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                  >
                    اصلاح خودکار
                  </button>
                )}
                {chk.repairAction === 'sync_fifo_values' && onSyncFifoValues && (
                  <button
                    type="button"
                    onClick={onSyncFifoValues}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-semibold cursor-pointer"
                  >
                    تراز کردن با لایه‌ها
                  </button>
                )}
                {chk.repairAction === 'renumber_journals' && (
                  <button
                    type="button"
                    onClick={onRenumberJournals}
                    className="px-2.5 py-1 rounded-lg bg-light-primary/15 text-light-primary dark:text-dark-primary text-[11px] font-semibold cursor-pointer"
                  >
                    شماره‌گذاری مجدد
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigateTab(chk.targetTab)}
                  className="px-3 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold hover:border-light-primary cursor-pointer"
                >
                  بررسی و رفع در ماژول
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'commercial') {
    return (
      <div className="flex flex-col gap-3">
        <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold">بازرگانی خارجی، خرید و تدارکات</h1>
            <p className="text-[11.5px] text-light-on-surface-variant">
              مدیریت کوتاژ گمرکی، درخواست و استعلام خرید (RFQ)، سفارش خرید (PO) و ارزیابی تامین‌کنندگان
            </p>
          </div>
          <div
            role="tablist"
            aria-label="بخش‌های بازرگانی و خرید"
            className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto no-scrollbar rounded-xl p-1 bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/70 text-[11px] font-semibold"
          >
            {[
              { id: 'customs' as const, label: 'کوتاژ و کارمزدی' },
              { id: 'rfq' as const, label: 'استعلام خرید (PR/RFQ)' },
              { id: 'po_suppliers' as const, label: 'سفارش خرید و تامین‌کنندگان' },
            ].map((tb) => (
              <button
                key={tb.id}
                type="button"
                role="tab"
                aria-selected={commercialTab === tb.id}
                onClick={() => setCommercialTab(tb.id)}
                className={`relative px-3 py-1.5 rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  commercialTab === tb.id
                    ? 'text-white'
                    : 'text-light-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container-lowest/60 dark:hover:bg-dark-surface-container-low/60'
                }`}
              >
                {commercialTab === tb.id && <TapPillGlide layoutId="commercial-subtab-pill" />}
                <span className="relative z-10">{tb.label}</span>
              </button>
            ))}
          </div>
        </article>

        {commercialTab !== 'customs' && (
          <DirectionalTabSlide
            activeKey={commercialTab}
            direction={resolveTabSlideDirection(
              commercialTab === 'rfq' ? 0 : 1,
              commercialTab === 'po_suppliers' ? 2 : 1
            )}
          >
            {commercialTab === 'rfq' && (
              <ProcurementRfqPanel
                state={procurementState}
                onUpdateState={updateProcurementState}
                inventory={inventory}
                parties={parties}
                currencyUnit={currencyUnit}
                onNotify={(msg) => onNotify?.(msg)}
                onAwardedPo={() => setCommercialTab('po_suppliers')}
              />
            )}

            {commercialTab === 'po_suppliers' && (
              <PurchaseOrdersAndSuppliersPanel
                state={procurementState}
                onUpdateState={updateProcurementState}
                invoices={invoices}
                currencyUnit={currencyUnit}
                onNotify={(msg) => onNotify?.(msg)}
              />
            )}
          </DirectionalTabSlide>
        )}

        {commercialTab === 'customs' && (
        <>
        <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-title text-[14px] font-bold">پرونده کوتاژ گمرکی و برون‌سپاری کارمزدی</h2>
            <div className="flex flex-wrap items-center gap-1.5">
              {onBulkImportDossiers && (
                <button
                  type="button"
                  onClick={() => setDossiersExcelOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 text-[11px] font-bold cursor-pointer min-h-[32px]"
                >
                  <Icon name="upload_file" className="w-[15px] h-[15px]" aria-hidden="true" />
                  ورود گروهی اکسل کوتاژها
                </button>
              )}
              <button
                type="button"
                onClick={() => setGuideOpen((g) => ({ ...g, customs: !g.customs }))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer min-h-[32px]"
              >
                <Icon name="help_outline" className="w-[15px] h-[15px]" aria-hidden="true" />
                راهنمای تخصصی کوتاژ و بهای تمام‌شده
              </button>
            </div>
          </div>
          {guideOpen.customs && (
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] leading-relaxed text-light-on-surface-variant space-y-1">
              <p><strong className="text-light-on-surface dark:text-dark-on-surface">فرمول بهای تمام‌شده (Landed Cost):</strong> ارزش ارزی × نرخ تسعیر روز + حقوق ورودی و عوارض گمرکی + کرایه حمل و بیمه.</p>
              <p>با کلیک روی «ترخیص و ورود FIFO»، یک لایه بهای تمام‌شده دقیق در انبار ایجاد و سند مرکب حسابداری به‌صورت خودکار صادر می‌شود.</p>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-[12px]">
            <input
              type="text"
              dir="ltr"
              value={cotageNumber}
              onChange={(e) => setCotageNumber(e.target.value)}
              placeholder="شماره کوتاژ (COT-...)"
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
            <input
              type="text"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="نام تامین‌کننده خارجی..."
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <input
              type="text"
              value={goodsDesc}
              onChange={(e) => setGoodsDesc(e.target.value)}
              placeholder="شرح محموله گمرکی..."
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <input
              type="number"
              dir="ltr"
              value={foreignTotal}
              onChange={(e) => setForeignTotal(e.target.value)}
              placeholder="ارزش ارزی (USD)"
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
            <button
              type="button"
              onClick={() => {
                const fxTotal = Number(foreignTotal);
                if (!cotageNumber.trim() || !supplierName.trim() || !Number.isFinite(fxTotal) || fxTotal <= 0) {
                  onNotify?.('شماره کوتاژ، نام تامین‌کننده و ارزش ارزی مثبت الزامی است.');
                  return;
                }
                onAddImportDossier({
                  id: `imp-${Date.now()}`,
                  cotageNumber: cotageNumber.trim(),
                  supplierName: supplierName.trim(),
                  customsOffice: 'گمرک شهید رجایی بندرعباس',
                  goodsDescription: goodsDesc.trim() || 'محموله وارداتی تجاری',
                  currencyCode: 'USD',
                  foreignTotal: fxTotal,
                  customsDutyIrr: Math.round(fxTotal * 22_000),
                  etaDate: `${toPersianDigits(normalizedFy)}/10/25`,
                  status: 'در گمرک',
                });
                setCotageNumber('');
                setSupplierName('');
                setGoodsDesc('');
              }}
              className="sm:col-span-2 lg:col-span-1 px-3 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer min-h-[36px]"
            >
              ثبت پرونده واردات
            </button>
          </div>
        </article>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant rounded-2xl p-4 glass-bento">
            <h2 className="font-title text-[14px] font-bold mb-2">پرونده‌های کوتاژ و ترخیص گمرک</h2>
            {/* Mobile Card View with Step Progress (<md) */}
            <div className="md:hidden space-y-2.5">
              {importDossiers.map((d) => {
                const cleared = d.status === 'ترخیص شده';
                return (
                  <div key={d.id} className="bh-mobile-card">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-[12.5px] font-bold" dir="ltr">{d.cotageNumber}</div>
                        <div className="font-semibold text-[12.5px] truncate">{d.supplierName}</div>
                        <div className="text-[11px] text-light-on-surface-variant truncate">{d.goodsDescription}</div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          cleared
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {d.status}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${cleared ? 'bg-success w-full' : 'bg-amber-500 w-1/2'}`}
                        />
                      </div>
                      <div className="flex justify-between text-[11px] text-light-on-surface-variant">
                        <span>ثبت کوتاژ</span>
                        <span>در گمرک</span>
                        <span className={cleared ? 'font-bold text-success' : ''}>ترخیص و FIFO</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11.5px] tabular-nums sensitive-money">
                      <span className="font-mono" dir="ltr">{d.foreignTotal.toLocaleString()} {d.currencyCode}</span>
                      <span>گمرک: {formatMoney(d.customsDutyIrr, currencyUnit, false)}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {onClearImportDossier && !cleared && (
                        <button
                          type="button"
                          onClick={() => {
                            setClearanceTarget(d);
                            setClFxRate(String(defaultFxRate));
                            setClFreight('35000000');
                            setClSku(inventory[0]?.sku ?? `IMP-${d.cotageNumber}`);
                            setClQty('1000');
                          }}
                          className="flex-1 h-9 rounded-lg bg-light-primary text-white text-[11.5px] font-bold cursor-pointer"
                        >
                          ترخیص و ورود به FIFO
                        </button>
                      )}
                      {onDeleteImportDossier && !cleared && (
                        <HoldToConfirmButton
                          label="حذف"
                          holdLabel="حذف..."
                          onConfirm={() => onDeleteImportDossier(d.id)}
                          className="px-3 h-9 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11.5px] font-semibold cursor-pointer"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hidden md:block overflow-x-auto max-h-[58vh] bh-table-sticky-head">
            <table className="w-full min-w-[520px] text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">کوتاژ</th>
                  <th className="py-2 px-2">تامین‌کننده / شرح</th>
                  <th className="py-2 px-2 text-end">مبلغ ارزی</th>
                  <th className="py-2 px-2 text-end">حقوق گمرکی</th>
                  <th className="py-2 px-2 text-center">وضعیت</th>
                  {onClearImportDossier && <th className="py-2 px-2 text-center">عملیات ترخیص</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {importDossiers.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 px-2 font-mono font-bold">{d.cotageNumber}</td>
                    <td className="py-2 px-2">
                      <div className="font-semibold">{d.supplierName}</div>
                      <div className="text-[11px] text-light-on-surface-variant">{d.goodsDescription}</div>
                      {d.landedCostIrr && (
                        <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold sensitive-money">
                          بهای تمام‌شده: {formatMoney(d.landedCostIrr, currencyUnit)}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2 text-end font-mono" dir="ltr">
                      {d.foreignTotal.toLocaleString()} {d.currencyCode}
                    </td>
                    <td className="py-2 px-2 text-end sensitive-money">
                      {formatMoney(d.customsDutyIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2 px-2 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                          d.status === 'ترخیص شده'
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {d.status}
                      </span>
                    </td>
                    {(onClearImportDossier || onDeleteImportDossier) && (
                      <td className="py-2 px-2 text-center">
                        <div className="inline-flex items-center gap-1">
                          {onClearImportDossier && d.status !== 'ترخیص شده' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setClearanceTarget(d);
                                setClFxRate(String(defaultFxRate));
                                setClFreight('35000000');
                                setClSku(inventory[0]?.sku ?? `IMP-${d.cotageNumber}`);
                                setClQty('1000');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              ترخیص و ورود FIFO
                            </button>
                          ) : (
                            <span className="text-[11px] text-light-on-surface-variant font-mono">
                              {d.clearedDate ?? 'ثبت‌شده'}
                            </span>
                          )}
                          {onDeleteImportDossier && d.status !== 'ترخیص شده' && (
                            <HoldToConfirmButton
                              label="حذف"
                              holdLabel="حذف..."
                              onConfirm={() => onDeleteImportDossier(d.id)}
                              className="px-2 py-1 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            />
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>

            {clearanceTarget && onClearImportDossier && (() => {
              const fx = Math.max(1, Number(clFxRate) || defaultFxRate);
              const freight = Math.max(0, Number(clFreight) || 0);
              const qty = Math.max(1, Number(clQty) || 1);
              const cifIrr = Math.round(clearanceTarget.foreignTotal * fx);
              const totalLanded = cifIrr + Math.max(0, clearanceTarget.customsDutyIrr) + freight;
              const unitCost = Math.round(totalLanded / qty);
              return (
                <ModalPortal>
                <div
                  className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm no-print"
                  role="dialog"
                  aria-modal="true"
                  onClick={() => setClearanceTarget(null)}
                >
                  <form
                    data-enter-nav
                    onKeyDown={(e) => handleFormEnterKeyDown(e)}
                    onSubmit={(e) => {
                      e.preventDefault();
                      onClearImportDossier({
                        dossierId: clearanceTarget.id,
                        exchangeRateIrr: fx,
                        freightIrr: freight,
                        targetWarehouse: clWarehouse,
                        sku: clSku.trim() || `IMP-${clearanceTarget.cotageNumber}`,
                        productName: clearanceTarget.goodsDescription,
                        unit: clUnit,
                        qty,
                      });
                      setClearanceTarget(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
                  >
                    <BottomSheetGrabHandle />
                    <div className="flex items-center justify-between border-b border-light-outline-variant dark:border-dark-outline-variant pb-2">
                      <h3 className="font-title text-[14.5px] font-bold">
                        محاسبه بهای تمام‌شده و ترخیص کوتاژ {clearanceTarget.cotageNumber}
                      </h3>
                      <button type="button" onClick={() => setClearanceTarget(null)} aria-label="بستن فرم ترخیص" className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-light-surface-container cursor-pointer shrink-0">
                        <Icon name="close" className="" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold">نرخ ارز تسعیر ({clearanceTarget.currencyCode} به ریال)</span>
                        <AmountInput
                          value={clFxRate}
                          onValueChange={setClFxRate}
                          ariaLabel="نرخ ارز تسعیر به ریال"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold">کرایه حمل و بیمه ترخیص (ریال)</span>
                        <AmountInput
                          value={clFreight}
                          onValueChange={setClFreight}
                          ariaLabel="کرایه حمل و بیمه ترخیص به ریال"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold">کد کالای مقصد (SKU)</span>
                        <input type="text" dir="ltr" value={clSku} onChange={(e) => setClSku(e.target.value)} list="imp-sku-list" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono" />
                        <datalist id="imp-sku-list">
                          {inventory.map((it) => (
                            <option key={it.id} value={it.sku}>{it.name}</option>
                          ))}
                        </datalist>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold">انبار مقصد</span>
                        <input type="text" value={clWarehouse} onChange={(e) => setClWarehouse(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant" />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold">مقدار ترخیص‌شده</span>
                        <input type="number" min={1} dir="ltr" value={clQty} onChange={(e) => setClQty(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono" />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold">واحد سنجش</span>
                        <input type="text" value={clUnit} onChange={(e) => setClUnit(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant" />
                      </label>
                    </div>
                    <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant space-y-1 text-[11.5px]">
                      <div className="flex justify-between"><span>بهای ارزی (CIF):</span><strong className="sensitive-money tabular-nums">{formatMoney(cifIrr, currencyUnit)}</strong></div>
                      <div className="flex justify-between"><span>حقوق ورودی گمرک:</span><strong className="sensitive-money tabular-nums">{formatMoney(clearanceTarget.customsDutyIrr, currencyUnit)}</strong></div>
                      <div className="flex justify-between"><span>کرایه حمل و بیمه:</span><strong className="sensitive-money tabular-nums">{formatMoney(freight, currencyUnit)}</strong></div>
                      <div className="flex justify-between pt-1 border-t border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary font-bold">
                        <span>جمع بهای تمام‌شده (Landed Cost):</span><span className="sensitive-money tabular-nums">{formatMoney(totalLanded, currencyUnit)}</span>
                      </div>
                      <div className="flex justify-between text-emerald-700 dark:text-emerald-300 font-bold">
                        <span>بهای تمام‌شده هر {clUnit} در لایه FIFO:</span><span className="sensitive-money tabular-nums">{formatMoney(unitCost, currencyUnit)}</span>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setClearanceTarget(null)} className="px-3.5 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container font-semibold cursor-pointer">انصراف</button>
                      <button type="submit" className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">تایید ترخیص و صدور سند مرکب</button>
                    </div>
                  </form>
                </div>
                </ModalPortal>
              );
            })()}
          </article>

          <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
            <h2 className="font-title text-[14px] font-bold">سفارش‌های تولید کارمزدی (رنگرزی / بافندگی)</h2>
            {onAddSubcontractJob && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 p-2.5 rounded-xl bg-light-surface-container-low/32 dark:bg-dark-surface-container/32 border border-light-outline-variant text-[11.5px]">
                <input
                  type="text"
                  dir="ltr"
                  value={subOrderNo}
                  onChange={(e) => setSubOrderNo(e.target.value)}
                  placeholder="کد سفارش (SUB-...)"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                />
                <input
                  type="text"
                  value={subContractor}
                  onChange={(e) => setSubContractor(e.target.value)}
                  placeholder="نام پیمانکار کارمزدی..."
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
                />
                <select
                  aria-label="نوع فرایند کارمزدی"
                  value={subProcess}
                  onChange={(e) => setSubProcess(e.target.value as SubcontractJob['processType'])}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
                >
                  <option value="رنگرزی">رنگرزی</option>
                  <option value="بافندگی">بافندگی</option>
                  <option value="برش صنعتی">برش صنعتی</option>
                  <option value="تکمیل و بسته‌بندی">تکمیل و بسته‌بندی</option>
                </select>
                <input
                  type="number"
                  dir="ltr"
                  min={1}
                  value={subInKg}
                  onChange={(e) => setSubInKg(e.target.value)}
                  placeholder="وزن ورودی (ک‌گ)"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                />
                <input
                  type="number"
                  dir="ltr"
                  min={1}
                  value={subOutKg}
                  onChange={(e) => setSubOutKg(e.target.value)}
                  placeholder="وزن خروجی (ک‌گ)"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                />
                <div className="flex gap-1.5">
                  <AmountInput
                    value={subWageKg}
                    onValueChange={setSubWageKg}
                    placeholder="دستمزد هر ک‌گ"
                    ariaLabel="دستمزد کارمزدی هر کیلوگرم به ریال"
                    className="w-full min-w-0 px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const wage = Number(subWageKg);
                      if (!subOrderNo.trim() || !subContractor.trim() || !Number.isFinite(wage) || wage <= 0) {
                        onNotify?.('شماره سفارش، نام پیمانکار و دستمزد معتبر الزامی است.');
                        return;
                      }
                      onAddSubcontractJob({
                        id: `sub-${Date.now()}`,
                        orderNumber: subOrderNo.trim(),
                        contractorName: subContractor.trim(),
                        processType: subProcess,
                        inputWeightKg: Math.max(1, Number(subInKg) || 1),
                        outputWeightKg: Math.max(1, Number(subOutKg) || 1),
                        wagePerKgIrr: Math.round(wage),
                        dueDate: getTodayShamsi(),
                        status: 'در حال تولید',
                      });
                      setSubOrderNo('');
                      setSubContractor('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer whitespace-nowrap shrink-0 min-h-[36px]"
                  >
                    + ثبت
                  </button>
                </div>
              </div>
            )}
            {/* Mobile Card View with Step Progress (<md) */}
            <div className="md:hidden space-y-2.5">
              {subcontractJobs.map((j) => {
                const done = j.status === 'تکمیل‌شده';
                const posted = Boolean(j.journalDocNumber);
                const pctClass = posted ? 'w-full bg-success' : done ? 'w-2/3 bg-indigo-500' : 'w-1/3 bg-amber-500';
                return (
                  <div key={j.id} className="bh-mobile-card">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-[12.5px] font-bold" dir="ltr">{j.orderNumber}</div>
                        <div className="font-semibold text-[12.5px] truncate">{j.contractorName}</div>
                        <div className="text-[11px] text-light-on-surface-variant">{j.processType}</div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          done ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {j.status}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                        <div className={`h-full rounded-full transition-all duration-300 ${pctClass}`} />
                      </div>
                      <div className="flex justify-between text-[11px] text-light-on-surface-variant">
                        <span>در تولید</span>
                        <span className={done ? 'font-bold text-indigo-600 dark:text-indigo-300' : ''}>تکمیل‌شده</span>
                        <span className={posted ? 'font-bold text-success' : ''}>صدور سند</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11.5px] tabular-nums sensitive-money">
                      <span>{toPersianDigits(j.inputWeightKg)} / {toPersianDigits(j.outputWeightKg)} ک‌گ</span>
                      <span className="font-bold">{formatMoney(j.outputWeightKg * j.wagePerKgIrr, currencyUnit, false)}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {onPostSubcontractFee && !posted && (
                        <button
                          type="button"
                          onClick={() => onPostSubcontractFee(j.id)}
                          className="flex-1 h-9 rounded-lg bg-indigo-600 text-white text-[11.5px] font-bold cursor-pointer"
                        >
                          صدور سند کارمزد
                        </button>
                      )}
                      {onDeleteSubcontractJob && !posted && (
                        <HoldToConfirmButton
                          label="حذف"
                          holdLabel="حذف..."
                          onConfirm={() => onDeleteSubcontractJob(j.id)}
                          className="px-3 h-9 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11.5px] font-semibold cursor-pointer"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hidden md:block overflow-x-auto max-h-[58vh] bh-table-sticky-head">
            <table className="w-full min-w-[600px] text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">کد سفارش</th>
                  <th className="py-2 px-2">پیمانکار / فرایند</th>
                  <th className="py-2 px-2 text-end">وزن ورودی/خروجی</th>
                  <th className="py-2 px-2 text-end">جمع کارمزد</th>
                  <th className="py-2 px-2 text-center">وضعیت</th>
                  {onPostSubcontractFee && <th className="py-2 px-2 text-center">سند کارمزد</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {subcontractJobs.map((j) => (
                  <tr key={j.id}>
                    <td className="py-2 px-2 font-mono font-bold">{j.orderNumber}</td>
                    <td className="py-2 px-2">
                      <div className="font-semibold">{j.contractorName}</div>
                      <div className="text-[11px] text-light-on-surface-variant">{j.processType}</div>
                    </td>
                    <td className="py-2 px-2 text-end tabular-nums">
                      {toPersianDigits(j.inputWeightKg)} / {toPersianDigits(j.outputWeightKg)} ک‌گ
                    </td>
                    <td className="py-2 px-2 text-end font-bold sensitive-money">
                      {formatMoney(j.outputWeightKg * j.wagePerKgIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2 px-2 text-center">
                      {onUpdateSubcontractStatus ? (
                        <select
                          aria-label={`وضعیت سفارش ${j.orderNumber}`}
                          value={j.status}
                          onChange={(e) =>
                            onUpdateSubcontractStatus(j.id, e.target.value as SubcontractJob['status'])
                          }
                          className={`px-2 py-1 rounded-full text-[11px] font-semibold cursor-pointer border border-transparent ${
                            j.status === 'تکمیل‌شده'
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-warning-container text-on-warning-container'
                          }`}
                        >
                          <option value="در حال تولید">در حال تولید</option>
                          <option value="تکمیل‌شده">تکمیل‌شده</option>
                        </select>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container text-[11px] font-semibold">
                          {j.status}
                        </span>
                      )}
                    </td>
                    {(onPostSubcontractFee || onDeleteSubcontractJob) && (
                      <td className="py-2 px-2 text-center">
                        <div className="inline-flex items-center gap-1">
                          {j.journalDocNumber ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-mono font-bold whitespace-nowrap">
                              سند {j.journalDocNumber}
                            </span>
                          ) : (
                            <>
                              {onPostSubcontractFee && (
                                <button
                                  type="button"
                                  onClick={() => onPostSubcontractFee(j.id)}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap min-h-[32px]"
                                >
                                  صدور سند کارمزد
                                </button>
                              )}
                              {onDeleteSubcontractJob && (
                                <HoldToConfirmButton
                                  label="حذف"
                                  holdLabel="حذف..."
                                  onConfirm={() => onDeleteSubcontractJob(j.id)}
                                  className="px-2 py-1 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap min-h-[32px]"
                                />
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </article>
        </div>
        {onBulkImportDossiers && (
          <BulkExcelImportModal<ImportDossier>
            open={dossiersExcelOpen}
            onClose={() => setDossiersExcelOpen(false)}
            title="ورود گروهی پرونده‌های کوتاژ و واردات از اکسل"
            templateKind="import_dossiers"
            entityUnitLabel="پرونده کوتاژ"
            parseRows={parseHolooImportDossierRows}
            previewColumns={[
              { header: 'شماره کوتاژ', render: (d) => <span className="font-mono font-bold">{d.cotageNumber}</span> },
              { header: 'تامین‌کننده', render: (d) => <span className="font-semibold">{d.supplierName}</span> },
              { header: 'شرح محموله', render: (d) => d.goodsDescription },
              { header: 'مبلغ ارزی', render: (d) => <span className="font-mono">{d.foreignTotal.toLocaleString()} {d.currencyCode}</span> },
            ]}
            onConfirm={(items) => onBulkImportDossiers(items)}
          />
        )}
        </>
        )}
      </div>
    );
  }

  // Corporate: Payroll & Cost Centers
  return (
    <div className="flex flex-col gap-3">
      <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-title text-[16px] font-bold">حقوق و دستمزد (تامین اجتماعی)، مراکز هزینه و بودجه</h1>
          <p className="text-[12px] text-light-on-surface-variant">
            محاسبه خودکار حق بیمه ۷٪ کارمند، ۲۳٪ کارفرما، مالیات حقوق ۱۴۰۴ و انحراف بودجه مراکز هزینه
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCorpTab('payroll')}
            className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
              corpTab === 'payroll' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'
            }`}
          >
            لیست حقوق و دستمزد ({toPersianDigits(employees.length)})
          </button>
          <button
            type="button"
            onClick={() => setCorpTab('cost_centers')}
            className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
              corpTab === 'cost_centers' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'
            }`}
          >
            مراکز هزینه و بودجه ({toPersianDigits(costCenters.length)})
          </button>
        </div>
      </article>

      {corpTab === 'payroll' ? (
        <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-bold">محاسبه لیست حقوق و صدور فیش رسمی پرسنل</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {onBulkImportEmployees && (
                <button
                  type="button"
                  onClick={() => setEmployeesExcelOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 text-[11px] font-bold cursor-pointer min-h-[32px]"
                >
                  <Icon name="upload_file" className="w-[15px] h-[15px]" aria-hidden="true" />
                  ورود اکسل پرسنل
                </button>
              )}
              <button
                type="button"
                onClick={() => setStatutoryExportOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600/15 text-sky-800 dark:text-sky-200 border border-sky-500/30 text-[11px] font-bold cursor-pointer min-h-[32px]"
              >
                <Icon name="assignment_turned_in" className="w-[15px] h-[15px]" aria-hidden="true" />
                خروجی رسمی بیمه (DSK) و مالیات (TTMS)
              </button>
              <button
                type="button"
                onClick={() => setPayrollTableEditorOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30 text-[11px] font-bold cursor-pointer min-h-[32px]"
              >
                <Icon name="tune" className="w-[15px] h-[15px]" aria-hidden="true" />
                جدول قانونی حقوق ({toPersianDigits(selectedStatutoryYear)})
              </button>
              <button
                type="button"
                onClick={() => setGuideOpen((g) => ({ ...g, payroll: !g.payroll }))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer min-h-[32px]"
              >
                <Icon name="help_outline" className="w-[15px] h-[15px]" aria-hidden="true" />
                راهنمای فرمول بیمه {empInsPctLabel}/{emplyrInsPctLabel} و مالیات
              </button>
            </div>
          </div>
          {payrollTableEditorOpen && (
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-amber-500/30 space-y-2.5 text-[11.5px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-light-on-surface dark:text-dark-on-surface">
                  تنظیمات جدول بیمه و مالیات سالانه (قابل ویرایش برای سال‌های آینده)
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="انتخاب سال جدول حقوق"
                    value={selectedStatutoryYear}
                    onChange={(e) => {
                      const nextYear = Number(e.target.value) || 1404;
                      setSelectedStatutoryYear(nextYear);
                      onUpdatePayrollStatutory?.({
                        year: nextYear,
                        overrides: payrollStatutoryOverrides,
                      });
                    }}
                    className="px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                  >
                    <option value={1404}>۱۴۰۴ (پایه)</option>
                    <option value={1405}>۱۴۰۵ (قابل ویرایش)</option>
                    <option value={1406}>۱۴۰۶ (قابل ویرایش)</option>
                  </select>
                  <HoldToConfirmButton
                    label="بازنشانی پایه"
                    holdLabel="نگه دارید..."
                    tone="warning"
                    icon="refresh"
                    className="px-2.5 py-1 text-[11px]"
                    onConfirm={() => {
                      const nextOverrides = { ...(payrollStatutoryOverrides ?? {}) };
                      delete nextOverrides[String(selectedStatutoryYear)];
                      onUpdatePayrollStatutory?.({
                        year: selectedStatutoryYear,
                        overrides: nextOverrides,
                      });
                      onNotify?.(`جدول حقوق سال ${toPersianDigits(selectedStatutoryYear)} به مقادیر پایه ۱۴۰۴ بازنشانی شد.`);
                    }}
                  />
                </div>
              </div>
              <div className="text-[11px] text-amber-800 dark:text-amber-300">
                توجه: برای سال‌های غیر از ۱۴۰۴ نرخ رسمی خودکار جعل نشده است؛ تا زمان ویرایش دستی، مقادیر پایه ۱۴۰۴ اعمال می‌شود.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <label className="flex flex-col gap-1">
                  <span>بیمه سهم کارمند (٪)</span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={0.5}
                    value={Math.round(activePayrollTable.employeeInsuranceRate * 1000) / 10}
                    onChange={(e) => {
                      const rate = Math.min(0.5, Math.max(0, (Number(e.target.value) || 0) / 100));
                      onUpdatePayrollStatutory?.({
                        year: selectedStatutoryYear,
                        overrides: {
                          ...(payrollStatutoryOverrides ?? {}),
                          [String(selectedStatutoryYear)]: {
                            ...(payrollStatutoryOverrides?.[String(selectedStatutoryYear)] ?? {}),
                            employeeInsuranceRate: rate,
                          },
                        },
                      });
                    }}
                    className="px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span>بیمه سهم کارفرما (٪)</span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={0.5}
                    value={Math.round(activePayrollTable.employerInsuranceRate * 1000) / 10}
                    onChange={(e) => {
                      const rate = Math.min(0.5, Math.max(0, (Number(e.target.value) || 0) / 100));
                      onUpdatePayrollStatutory?.({
                        year: selectedStatutoryYear,
                        overrides: {
                          ...(payrollStatutoryOverrides ?? {}),
                          [String(selectedStatutoryYear)]: {
                            ...(payrollStatutoryOverrides?.[String(selectedStatutoryYear)] ?? {}),
                            employerInsuranceRate: rate,
                          },
                        },
                      });
                    }}
                    className="px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span>سقف بیمه ماهانه (ریال)</span>
                  <AmountInput
                    value={String(activePayrollTable.monthlyInsuranceCeilingIrr)}
                    onValueChange={(v) => {
                      onUpdatePayrollStatutory?.({
                        year: selectedStatutoryYear,
                        overrides: {
                          ...(payrollStatutoryOverrides ?? {}),
                          [String(selectedStatutoryYear)]: {
                            ...(payrollStatutoryOverrides?.[String(selectedStatutoryYear)] ?? {}),
                            monthlyInsuranceCeilingIrr: Math.max(0, Number(v) || DEFAULT_PAYROLL_STATUTORY_1404.monthlyInsuranceCeilingIrr),
                          },
                        },
                      });
                    }}
                    ariaLabel="سقف بیمه ماهانه به ریال"
                    className="px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span>حق اولاد هر فرزند (ریال)</span>
                  <AmountInput
                    value={String(activePayrollTable.childAllowancePerChildIrr)}
                    onValueChange={(v) => {
                      onUpdatePayrollStatutory?.({
                        year: selectedStatutoryYear,
                        overrides: {
                          ...(payrollStatutoryOverrides ?? {}),
                          [String(selectedStatutoryYear)]: {
                            ...(payrollStatutoryOverrides?.[String(selectedStatutoryYear)] ?? {}),
                            childAllowancePerChildIrr: Math.max(0, Number(v) || 0),
                          },
                        },
                      });
                    }}
                    ariaLabel="حق اولاد هر فرزند به ریال"
                    className="px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                  />
                </label>
              </div>
            </div>
          )}
          {guideOpen.payroll && (
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] leading-relaxed text-light-on-surface-variant space-y-1">
              <p><strong className="text-light-on-surface dark:text-dark-on-surface">حق بیمه تامین اجتماعی:</strong> سهم کارمند {empInsPctLabel} از حقوق و مزایای مشمول و سهم کارفرما {emplyrInsPctLabel} محاسبه می‌شود (حق اولاد غیرمشمول است).</p>
              <p><strong className="text-light-on-surface dark:text-dark-on-surface">مالیات حقوق:</strong> پس از کسر حق بیمه سهم کارمند، مازاد بر معافیت پایه سال {toPersianDigits(selectedStatutoryYear)} به صورت پلکانی محاسبه می‌شود.</p>
            </div>
          )}
          <div className="p-3 rounded-xl bg-light-surface-container-low/30 dark:bg-dark-surface-container/30 border border-light-outline-variant/80 space-y-2.5 text-[12px]">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 items-center">
              <input
                type="text"
                value={empName}
                onChange={(e) => setEmpName(e.target.value)}
                placeholder="نام و نام خانوادگی پرسنل..."
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
              />
              <AmountInput
                value={empSalary}
                onValueChange={setEmpSalary}
                placeholder="حقوق پایه ماهانه (ریال)"
                ariaLabel="حقوق پایه ماهانه پرسنل به ریال"
                className="w-full px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEmpDetailsOpen((v) => !v)}
                  className="px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-semibold cursor-pointer min-h-[36px]"
                >
                  {empDetailsOpen ? 'بستن مزایا و کسورات' : 'جزئیات مزایا و کسورات'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const sal = Number(empSalary);
                    if (!empName.trim() || !Number.isFinite(sal) || sal <= 0) {
                      onNotify?.('نام پرسنل و حقوق پایه معتبر الزامی است.');
                      return;
                    }
                    const payloadFields = {
                      personnelCode: empCode.trim() || `P-${101 + employees.length}`,
                      fullName: empName.trim(),
                      nationalId: empNationalId.trim() || `008100${1000 + employees.length}`,
                      department: empDepartment.trim() || 'عملیات مالی و انبار',
                      roleTitle: empRoleTitle.trim() || 'کارشناس مالی',
                      baseMonthlySalaryIrr: Math.round(sal),
                      housingAllowanceIrr: Math.max(0, Math.round(Number(empHousing) || 0)),
                      groceryBonusIrr: Math.max(0, Math.round(Number(empGrocery) || 0)),
                      childrenCount: Math.max(0, Math.round(Number(empChildren) || 0)),
                      overtimeHours: Math.max(0, Number(empOvertime) || 0),
                      loanInstallmentDeductionIrr: Math.max(0, Math.round(Number(empLoanDed) || 0)),
                      active: empActive,
                    };
                    if (editingEmpId && onUpdateEmployee) {
                      const existing = employees.find((e) => e.id === editingEmpId);
                      if (existing) {
                        onUpdateEmployee({
                          ...existing,
                          ...payloadFields,
                        });
                      }
                    } else {
                      onAddEmployee({
                        id: `emp-${Date.now()}`,
                        ...payloadFields,
                      });
                    }
                    resetEmployeeForm();
                  }}
                  className="flex-1 px-3.5 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer min-h-[36px] whitespace-nowrap"
                >
                  {editingEmpId ? 'ذخیره ویرایش' : '+ افزودن پرسنل'}
                </button>
                {editingEmpId && (
                  <button
                    type="button"
                    onClick={resetEmployeeForm}
                    className="px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-[11.5px] font-semibold cursor-pointer min-h-[36px]"
                  >
                    انصراف
                  </button>
                )}
              </div>
              {onPostPayrollRun && (
                <button
                  type="button"
                  onClick={onPostPayrollRun}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer min-h-[36px] whitespace-nowrap"
                >
                  صدور سند اتوماتیک لیست حقوق
                </button>
              )}
            </div>
            {empDetailsOpen && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-2 border-t border-light-outline-variant/60 text-[11.5px]">
                <label className="flex flex-col gap-1">
                  <span>کد پرسنلی</span>
                  <input type="text" dir="ltr" value={empCode} onChange={(e) => setEmpCode(e.target.value)} placeholder={`P-${101 + employees.length}`} className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono" />
                </label>
                <label className="flex flex-col gap-1">
                  <span>کد ملی</span>
                  <input type="text" dir="ltr" inputMode="numeric" value={empNationalId} onChange={(e) => setEmpNationalId(e.target.value)} placeholder="۱۰ رقمی" className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono" />
                </label>
                <label className="flex flex-col gap-1">
                  <span>واحد سازمانی</span>
                  <input type="text" value={empDepartment} onChange={(e) => setEmpDepartment(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
                </label>
                <label className="flex flex-col gap-1">
                  <span>سمت شغلی</span>
                  <input type="text" value={empRoleTitle} onChange={(e) => setEmpRoleTitle(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
                </label>
                <label className="flex flex-col gap-1">
                  <span>تعداد فرزند مشمول</span>
                  <input type="number" min={0} value={empChildren} onChange={(e) => setEmpChildren(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono" />
                </label>
                <label className="flex flex-col gap-1">
                  <span>حق مسکن (ریال)</span>
                  <AmountInput ariaLabel="حق مسکن به ریال" value={empHousing} onValueChange={setEmpHousing} className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
                </label>
                <label className="flex flex-col gap-1">
                  <span>بن کارگری (ریال)</span>
                  <AmountInput ariaLabel="بن کارگری به ریال" value={empGrocery} onValueChange={setEmpGrocery} className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
                </label>
                <label className="flex flex-col gap-1">
                  <span>ساعت اضافه‌کاری</span>
                  <input type="number" min={0} step="0.5" value={empOvertime} onChange={(e) => setEmpOvertime(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono" />
                </label>
                <label className="flex flex-col gap-1">
                  <span>کسر قسط وام / مساعده (ریال)</span>
                  <AmountInput ariaLabel="کسر قسط وام به ریال" value={empLoanDed} onValueChange={setEmpLoanDed} className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
                </label>
                <label className="flex items-center gap-2 pt-4 cursor-pointer select-none">
                  <input type="checkbox" checked={empActive} onChange={(e) => setEmpActive(e.target.checked)} className="w-4 h-4 accent-emerald-600" />
                  <span className="font-semibold">پرسنل فعال در لیست</span>
                </label>
              </div>
            )}
          </div>

          {/* Mobile Card View (<md) */}
          <div className="md:hidden space-y-2.5">
            {employees.map((emp) => {
              const calc = calculateIranPayrollItem(emp, {
                statutoryYear: selectedStatutoryYear,
                statutoryTable: activePayrollTable,
              });
              return (
                <div key={emp.id} className="bh-mobile-card">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[13px] truncate">{emp.fullName}</div>
                      <div className="text-[11px] text-light-on-surface-variant truncate">
                        <span className="font-mono">{emp.personnelCode}</span> · {emp.department} · {emp.roleTitle}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-light-surface-container-low/28 dark:bg-dark-surface-container/28 rounded-lg p-2 tabular-nums sensitive-money">
                    <div className="flex justify-between gap-1">
                      <span className="text-light-on-surface-variant">ناخالص:</span>
                      <span className="font-semibold">{formatMoney(calc.grossPayIrr, currencyUnit, false)}</span>
                    </div>
                    <div className="flex justify-between gap-1">
                      <span className="text-light-on-surface-variant">بیمه {empInsPctLabel}:</span>
                      <span>{formatMoney(calc.employeeInsuranceIrr, currencyUnit, false)}</span>
                    </div>
                    <div className="flex justify-between gap-1">
                      <span className="text-light-on-surface-variant">مالیات:</span>
                      <span>{formatMoney(calc.incomeTaxIrr, currencyUnit, false)}</span>
                    </div>
                    <div className="flex justify-between gap-1">
                      <span className="text-light-on-surface-variant">خالص:</span>
                      <span className="font-bold text-success">{formatMoney(calc.netPayIrr, currencyUnit, false)}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1.5 pt-1">
                    {onUpdateEmployee && (
                      <button
                        type="button"
                        onClick={() => startEditEmployee(emp)}
                        className="px-2.5 h-9 rounded-lg bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[11.5px] font-semibold cursor-pointer"
                      >
                        ویرایش
                      </button>
                    )}
                    {onDeleteEmployee && (
                      <HoldToConfirmButton
                        label="حذف"
                        holdLabel="حذف..."
                        onConfirm={() => onDeleteEmployee(emp.id)}
                        className="px-2.5 h-9 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11.5px] font-semibold cursor-pointer"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setPayslipEmp(emp)}
                      className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg bg-light-primary/10 text-light-primary dark:text-dark-primary text-[11.5px] font-semibold cursor-pointer"
                    >
                      <Icon name="print" className="w-[15px] h-[15px]" aria-hidden="true" />
                      چاپ فیش حقوقی
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto max-h-[65vh] bh-table-sticky-head">
          <table className="w-full min-w-[740px] text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">کد</th>
                <th className="py-2 px-2">نام پرسنل / واحد</th>
                <th className="py-2 px-2 text-end">حقوق و مزایا ناخالص</th>
                <th className="py-2 px-2 text-end">بیمه {empInsPctLabel} کارمند</th>
                <th className="py-2 px-2 text-end">بیمه {emplyrInsPctLabel} کارفرما</th>
                <th className="py-2 px-2 text-end">مالیات حقوق</th>
                <th className="py-2 px-2 text-end">خالص پرداختی</th>
                <th className="py-2 px-2 text-center bh-sticky-col-end">فیش حقوقی</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {employees.map((emp) => {
                const calc = calculateIranPayrollItem(emp, {
                  statutoryYear: selectedStatutoryYear,
                  statutoryTable: activePayrollTable,
                });
                return (
                  <tr key={emp.id}>
                    <td className="py-2.5 px-2 font-mono font-bold">{emp.personnelCode}</td>
                    <td className="py-2.5 px-2">
                      <div className="font-semibold">{emp.fullName}</div>
                      <div className="text-[11px] text-light-on-surface-variant">{emp.department} · {emp.roleTitle}</div>
                    </td>
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      {formatMoney(calc.grossPayIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      {formatMoney(calc.employeeInsuranceIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      {formatMoney(calc.employerInsuranceIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      {formatMoney(calc.incomeTaxIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2.5 px-2 text-end font-bold text-success tabular-nums sensitive-money">
                      {formatMoney(calc.netPayIrr, currencyUnit)}
                    </td>
                    <td className="py-2.5 px-2 text-center bh-sticky-col-end">
                      <div className="inline-flex items-center gap-1">
                        {onUpdateEmployee && (
                          <button
                            type="button"
                            onClick={() => startEditEmployee(emp)}
                            className="px-2 py-1 rounded-lg bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer min-h-[32px]"
                          >
                            ویرایش
                          </button>
                        )}
                        {onDeleteEmployee && (
                          <HoldToConfirmButton
                            label="حذف"
                            holdLabel="حذف..."
                            onConfirm={() => onDeleteEmployee(emp.id)}
                            className="px-2 py-1 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer min-h-[32px]"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setPayslipEmp(emp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-primary/10 text-light-primary dark:text-dark-primary text-[11px] font-semibold cursor-pointer whitespace-nowrap min-h-[32px]"
                        >
                          <Icon name="print" className="w-[14px] h-[14px]" aria-hidden="true" />
                          چاپ فیش
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>

          {payslipEmp && (() => {
            const calc = calculateIranPayrollItem(payslipEmp, {
              statutoryYear: selectedStatutoryYear,
              statutoryTable: activePayrollTable,
            });
            const totalDeductions = calc.employeeInsuranceIrr + calc.incomeTaxIrr;
            return (
              <ModalPortal>
              <div
                className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm print-only-container"
                role="dialog"
                aria-modal="true"
                onClick={() => setPayslipEmp(null)}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="print-sheet w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-2xl bg-white dark:bg-dark-surface-container-low text-slate-900 dark:text-dark-on-surface border border-light-outline-variant p-5 sm:p-6 shadow-2xl space-y-4 text-[12px] print:shadow-none print:border-0 print:max-h-none print:overflow-visible print:p-2 print:rounded-none"
                >
                  <div className="flex items-start justify-between border-b-2 border-slate-800 dark:border-dark-outline-variant pb-3">
                    <div>
                      <h2 className="font-title text-[16px] font-bold">فیش حقوق و دستمزد پرسنل</h2>
                      <p className="text-[11.5px] text-slate-600 dark:text-dark-on-surface-variant">{companyName}</p>
                    </div>
                    <div className="text-end tabular-nums text-[11px] space-y-0.5">
                      <div>کد پرسنلی: <strong className="font-mono">{payslipEmp.personnelCode}</strong></div>
                      <div>کد ملی: {toPersianDigits(payslipEmp.nationalId)}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-dark-surface-container border border-slate-200 dark:border-dark-outline-variant text-[11.5px] break-inside-avoid">
                    <div><span className="text-slate-500">نام و نام خانوادگی:</span><div className="font-bold">{payslipEmp.fullName}</div></div>
                    <div><span className="text-slate-500">واحد سازمانی:</span><div className="font-bold">{payslipEmp.department}</div></div>
                    <div><span className="text-slate-500">سمت شغلی:</span><div className="font-bold">{payslipEmp.roleTitle}</div></div>
                    <div><span className="text-slate-500">تعداد اولاد:</span><div className="font-bold">{toPersianDigits(payslipEmp.childrenCount)} نفر</div></div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 break-inside-avoid">
                    <div className="rounded-xl border border-slate-200 dark:border-dark-outline-variant overflow-hidden">
                      <div className="bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 font-bold text-emerald-800 dark:text-emerald-300 border-b border-slate-200 dark:border-dark-outline-variant">مزایا و پرداخت‌ها</div>
                      <div className="p-3 space-y-1.5 text-[11.5px]">
                        <div className="flex justify-between"><span>حقوق پایه ماهانه:</span><span className="tabular-nums">{formatMoney(payslipEmp.baseMonthlySalaryIrr, currencyUnit, false)}</span></div>
                        <div className="flex justify-between"><span>حق مسکن:</span><span className="tabular-nums">{formatMoney(payslipEmp.housingAllowanceIrr, currencyUnit, false)}</span></div>
                        <div className="flex justify-between"><span>بن خواروبار:</span><span className="tabular-nums">{formatMoney(payslipEmp.groceryBonusIrr, currencyUnit, false)}</span></div>
                        <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-dark-outline-variant font-bold">
                          <span>جمع ناخالص:</span><span className="tabular-nums">{formatMoney(calc.grossPayIrr, currencyUnit, false)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-dark-outline-variant overflow-hidden">
                      <div className="bg-rose-50 dark:bg-rose-950/40 px-3 py-1.5 font-bold text-rose-800 dark:text-rose-300 border-b border-slate-200 dark:border-dark-outline-variant">کسورات قانونی</div>
                      <div className="p-3 space-y-1.5 text-[11.5px]">
                        <div className="flex justify-between"><span>حق بیمه سهم کارمند ({empInsPctLabel}):</span><span className="tabular-nums">{formatMoney(calc.employeeInsuranceIrr, currencyUnit, false)}</span></div>
                        <div className="flex justify-between"><span>مالیات حقوق:</span><span className="tabular-nums">{formatMoney(calc.incomeTaxIrr, currencyUnit, false)}</span></div>
                        <div className="flex justify-between text-slate-500"><span>بیمه سهم کارفرما (اطلاعاتی {emplyrInsPctLabel}):</span><span className="tabular-nums">{formatMoney(calc.employerInsuranceIrr, currencyUnit, false)}</span></div>
                        <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-dark-outline-variant font-bold">
                          <span>جمع کسورات:</span><span className="tabular-nums">{formatMoney(totalDeductions, currencyUnit, false)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700 space-y-1 break-inside-avoid">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[14px] font-bold text-emerald-900 dark:text-emerald-200">
                      <span>خالص قابل پرداخت به پرسنل:</span>
                      <span className="tabular-nums">{formatMoney(calc.netPayIrr, currencyUnit)}</span>
                    </div>
                    <div className="text-[11px] text-emerald-800 dark:text-emerald-300">
                      به حروف: {numberToPersianWords(calc.netPayIrr, currencyUnit)}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-6 pt-4 text-center text-[11px] text-slate-600 dark:text-dark-on-surface-variant break-inside-avoid print:break-inside-avoid">
                    <div className="border-t border-dashed border-slate-400 pt-2">امضاء و تایید واحد مالی / منابع انسانی</div>
                    <div className="border-t border-dashed border-slate-400 pt-2">امضاء دریافت‌کننده: {payslipEmp.fullName}</div>
                  </div>
                  <div className="flex justify-end gap-2 pt-2 no-print">
                    <button
                      type="button"
                      onClick={() => setPayslipEmp(null)}
                      className="px-3.5 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container font-semibold cursor-pointer min-h-[36px]"
                    >
                      بستن
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-light-primary text-white font-bold cursor-pointer min-h-[36px]"
                    >
                      <Icon name="print" className="w-[16px] h-[16px]" aria-hidden="true" />
                      چاپ / ذخیره PDF
                    </button>
                  </div>
                </div>
              </div>
              </ModalPortal>
            );
          })()}
          {onBulkImportEmployees && (
            <BulkExcelImportModal<EmployeeRecord>
              open={employeesExcelOpen}
              onClose={() => setEmployeesExcelOpen(false)}
              title="ورود گروهی لیست پرسنل و حقوق پایه از اکسل"
              templateKind="employees"
              entityUnitLabel="پرسنل"
              parseRows={parseHolooEmployeeRows}
              previewColumns={[
                { header: 'کد پرسنلی', render: (e) => <span className="font-mono font-bold">{e.personnelCode}</span> },
                { header: 'نام و نام خانوادگی', render: (e) => <span className="font-semibold">{e.fullName}</span> },
                { header: 'واحد / سمت', render: (e) => `${e.department} (${e.roleTitle})` },
                { header: 'حقوق پایه', render: (e) => <span className="tabular-nums font-bold">{formatMoney(e.baseMonthlySalaryIrr, currencyUnit)}</span> },
              ]}
              onConfirm={(emps) => onBulkImportEmployees(emps)}
            />
          )}
          <PayrollStatutoryExportModal
            open={statutoryExportOpen}
            onClose={() => setStatutoryExportOpen(false)}
            companyName={companyName}
            companyNationalId={companyNationalId}
            employees={employees}
            currencyUnit={currencyUnit}
            statutoryYear={selectedStatutoryYear}
            statutoryTable={activePayrollTable}
            onNotify={(msg) => onNotify?.(msg)}
          />
        </article>
      ) : (
        <div className="flex flex-col gap-3 text-[12px]">
          {/* Add / Edit Cost Center Form */}
          {(onAddCostCenter || onUpdateCostCenter) && (
            <form
              data-enter-nav
              onKeyDown={(e) => handleFormEnterKeyDown(e)}
              onSubmit={(e) => {
                e.preventDefault();
                if (!ccName.trim()) return;
                const budgetVal = Math.max(1_000_000, Number(ccBudget) || 0);
                if (editingCcId && onUpdateCostCenter) {
                  const existing = costCenters.find((x) => x.id === editingCcId);
                  if (existing) {
                    onUpdateCostCenter({
                      ...existing,
                      code: ccCode.trim() || existing.code,
                      name: ccName.trim(),
                      manager: ccManager.trim() || 'نامشخص',
                      monthlyBudgetIrr: budgetVal,
                      status: ccStatus,
                    });
                  }
                  setEditingCcId(null);
                } else if (onAddCostCenter) {
                  onAddCostCenter({
                    id: `cc-${Date.now()}`,
                    code: ccCode.trim() || `CC-${101 + costCenters.length}`,
                    name: ccName.trim(),
                    manager: ccManager.trim() || 'نامشخص',
                    monthlyBudgetIrr: budgetVal,
                    actualExpenseIrr: 0,
                    status: ccStatus,
                  });
                }
                setCcCode('');
                setCcName('');
                setCcManager('');
                setCcBudget('120000000');
                setCcStatus('فعال');
              }}
              className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant rounded-2xl p-4 glass-bento space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-title text-[14px] font-bold">
                  {editingCcId ? 'ویرایش مرکز هزینه' : '+ تعریف مرکز هزینه جدید'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onBulkImportCostCenters && (
                    <button
                      type="button"
                      onClick={() => setCostCentersExcelOpen(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 text-[11px] font-bold cursor-pointer"
                    >
                      <Icon name="upload_file" className="w-[15px] h-[15px]" aria-hidden="true" />
                      ورود اکسل مراکز هزینه
                    </button>
                  )}
                  <span className="hidden sm:inline text-[11px] text-light-on-surface-variant">
                    <kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Tab</kbd> فیلد بعدی ·{' '}
                    <kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Enter</kbd> ثبت
                  </span>
                </div>
              </div>
              {onBulkImportCostCenters && (
                <BulkExcelImportModal<CostCenterRecord>
                  open={costCentersExcelOpen}
                  onClose={() => setCostCentersExcelOpen(false)}
                  title="ورود گروهی مراکز هزینه و بودجه از اکسل"
                  templateKind="cost_centers"
                  entityUnitLabel="مرکز هزینه"
                  parseRows={parseHolooCostCenterRows}
                  previewColumns={[
                    { header: 'کد مرکز', render: (c) => <span className="font-mono font-bold">{c.code}</span> },
                    { header: 'نام مرکز هزینه', render: (c) => <span className="font-semibold">{c.name}</span> },
                    { header: 'مسئول', render: (c) => c.manager },
                    { header: 'بودجه ماهانه', render: (c) => <span className="tabular-nums font-bold">{formatMoney(c.monthlyBudgetIrr, currencyUnit)}</span> },
                  ]}
                  onConfirm={(ccs) => onBulkImportCostCenters(ccs)}
                />
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                <input
                  type="text"
                  value={ccCode}
                  onChange={(e) => setCcCode(e.target.value)}
                  placeholder="کد (مثلاً CC-105)"
                  className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
                <input
                  type="text"
                  required
                  value={ccName}
                  onChange={(e) => setCcName(e.target.value)}
                  placeholder="نام مرکز هزینه..."
                  className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <input
                  type="text"
                  value={ccManager}
                  onChange={(e) => setCcManager(e.target.value)}
                  placeholder="نام مسئول"
                  className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <AmountInput
                  value={ccBudget}
                  onValueChange={setCcBudget}
                  placeholder="بودجه ماهانه (ریال)"
                  ariaLabel="بودجه ماهانه مرکز هزینه به ریال"
                  className="w-full px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <div className="flex items-center gap-1.5">
                  <select
                    value={ccStatus}
                    onChange={(e) => setCcStatus(e.target.value as CostCenterRecord['status'])}
                    className="flex-1 px-2 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                  >
                    <option value="فعال">فعال</option>
                    <option value="بسته">بسته</option>
                  </select>
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg bg-light-primary text-white font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {editingCcId ? 'ذخیره' : 'ثبت'}
                  </button>
                  {editingCcId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCcId(null);
                        setCcCode('');
                        setCcName('');
                        setCcManager('');
                      }}
                      className="px-2.5 py-2 rounded-lg bg-light-surface-container dark:bg-dark-surface-container cursor-pointer"
                    >
                      لغو
                    </button>
                  )}
                </div>
              </div>
            </form>
          )}

          {/* Live Cost Center Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {costCenters.map((cc) => {
              const live = liveCostActuals[cc.id] ?? {
                liveExpenseIrr: cc.actualExpenseIrr,
                journalCount: 0,
                variancePct: Math.round(((cc.actualExpenseIrr - Math.max(1, cc.monthlyBudgetIrr)) / Math.max(1, cc.monthlyBudgetIrr)) * 100),
              };
              const pct = Math.min(130, Math.round((live.liveExpenseIrr / Math.max(1, cc.monthlyBudgetIrr)) * 100));
              const over = live.liveExpenseIrr > cc.monthlyBudgetIrr;
              return (
                <article
                  key={cc.id}
                  className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant rounded-2xl p-4 glass-bento space-y-2.5 text-[12px]"
                >
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-light-on-surface-variant">
                        <span className="font-mono">{cc.code}</span>
                        <span aria-hidden="true">·</span>
                        <span>{cc.status}</span>
                        <span aria-hidden="true">·</span>
                        <span>{toPersianDigits(live.journalCount)} سند متصل</span>
                      </div>
                      <h2 className="font-bold text-[14px] truncate">{cc.name}</h2>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        over
                          ? 'bg-light-error-container text-light-on-error-container'
                          : 'bg-success-container text-on-success-container'
                      }`}
                    >
                      {toPersianDigits(pct)}٪ مصرف {live.variancePct > 0 ? `(+${toPersianDigits(live.variancePct)}٪)` : ''}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${over ? 'bg-light-primary' : 'bg-success'}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap justify-between items-center gap-1.5 text-[11px] text-light-on-surface-variant">
                    <span>مسئول: {cc.manager}</span>
                    <span className="sensitive-money tabular-nums">
                      عملکرد زنده: {formatMoney(live.liveExpenseIrr, currencyUnit, false)} / بودجه: {formatMoney(cc.monthlyBudgetIrr, currencyUnit, false)}
                    </span>
                  </div>
                  {(onUpdateCostCenter || onDeleteCostCenter) && (
                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                      {onUpdateCostCenter && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateCostCenter({
                                ...cc,
                                status: cc.status === 'فعال' ? 'بسته' : 'فعال',
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                          >
                            {cc.status === 'فعال' ? 'بستن مرکز' : 'فعال‌سازی'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCcId(cc.id);
                              setCcCode(cc.code);
                              setCcName(cc.name);
                              setCcManager(cc.manager);
                              setCcBudget(String(cc.monthlyBudgetIrr));
                              setCcStatus(cc.status);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-light-tertiary/12 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer"
                          >
                            ویرایش
                          </button>
                        </>
                      )}
                      {onDeleteCostCenter && (
                        <HoldToConfirmButton
                          label="حذف"
                          holdLabel="نگه دارید..."
                          icon="delete"
                          tone="danger"
                          onConfirm={() => onDeleteCostCenter(cc.id)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold"
                        />
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
