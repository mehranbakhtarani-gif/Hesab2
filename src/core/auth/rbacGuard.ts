import type { RbacPermissions, UserRole } from '../domain/types';
import { RBAC_ROLE_PRESETS } from '../domain/accountingData';

export type RbacAction =
  | 'create_voucher'
  | 'edit_voucher'
  | 'finalize_voucher'
  | 'reverse_voucher'
  | 'issue_invoice'
  | 'void_invoice'
  | 'settle_invoice'
  | 'edit_inventory'
  | 'manage_treasury'
  | 'manage_currencies'
  | 'manage_parties'
  | 'manage_settings'
  | 'manage_operators'
  | 'delete_records';

export interface RbacCheckResult {
  allowed: boolean;
  errorFa?: string;
}

const ACTION_PERMISSION_MAP: Record<RbacAction, keyof RbacPermissions> = {
  create_voucher: 'canCreateVoucher',
  edit_voucher: 'canCreateVoucher',
  finalize_voucher: 'canFinalizeVoucher',
  reverse_voucher: 'canCreateVoucher',
  issue_invoice: 'canIssueInvoice',
  void_invoice: 'canIssueInvoice',
  settle_invoice: 'canManageTreasury',
  edit_inventory: 'canEditInventory',
  manage_treasury: 'canManageTreasury',
  manage_currencies: 'canManageCurrencies',
  manage_parties: 'canIssueInvoice',
  manage_settings: 'canManageSettings',
  manage_operators: 'canManageSettings',
  delete_records: 'canDeleteRecords',
};

const ACTION_DENIAL_MESSAGES: Record<RbacAction, string> = {
  create_voucher: 'شما مجوز ثبت سند حسابداری جدید را ندارید.',
  edit_voucher: 'شما مجوز ویرایش اسناد حسابداری را ندارید.',
  finalize_voucher: 'شما مجوز قطعی‌سازی و تایید نهایی اسناد را ندارید.',
  reverse_voucher: 'شما مجوز صدور سند برگشتی (معکوس) را ندارید.',
  issue_invoice: 'شما مجوز صدور یا ویرایش فاکتور را ندارید.',
  void_invoice: 'شما مجوز ابطال فاکتور را ندارید.',
  settle_invoice: 'شما مجوز ثبت تسویه و دریافت/پرداخت خزانه را ندارید.',
  edit_inventory: 'شما مجوز ثبت حواله، رسید یا تغییر موجودی انبار را ندارید.',
  manage_treasury: 'شما مجوز مدیریت چک‌ها، بانک و خزانه را ندارید.',
  manage_currencies: 'شما مجوز تغییر نرخ ارز و عملیات ارزی را ندارید.',
  manage_parties: 'شما مجوز تعریف یا ویرایش طرف‌حساب‌ها را ندارید.',
  manage_settings: 'شما مجوز تغییر تنظیمات شرکت و سامانه را ندارید.',
  manage_operators: 'فقط مدیر مجاز دارای دسترسی تنظیمات می‌تواند اپراتورها یا سطوح دسترسی را تغییر دهد.',
  delete_records: 'شما مجوز حذف یا بازنشانی سوابق حساس را ندارید.',
};

/**
 * Enforces strict role capability bounds so custom permission flags
 * cannot elevate read-only or restricted roles beyond their ceiling.
 */
export function sanitizePermissionsForRole(
  role: UserRole,
  requested: Partial<RbacPermissions>
): RbacPermissions {
  const preset = RBAC_ROLE_PRESETS[role];
  if (role === 'auditor') {
    // Auditor is strictly read-only across all mutating financial actions
    return {
      canCreateVoucher: false,
      canFinalizeVoucher: false,
      canIssueInvoice: false,
      canEditInventory: false,
      canManageTreasury: false,
      canManageCurrencies: false,
      canManageSettings: false,
      canDeleteRecords: false,
    };
  }
  if (role === 'warehouse') {
    return {
      canCreateVoucher: false,
      canFinalizeVoucher: false,
      canIssueInvoice: Boolean(requested.canIssueInvoice ?? preset.canIssueInvoice),
      canEditInventory: Boolean(requested.canEditInventory ?? preset.canEditInventory),
      canManageTreasury: false,
      canManageCurrencies: false,
      canManageSettings: false,
      canDeleteRecords: false,
    };
  }
  return {
    canCreateVoucher: Boolean(requested.canCreateVoucher ?? preset.canCreateVoucher),
    canFinalizeVoucher: Boolean(requested.canFinalizeVoucher ?? preset.canFinalizeVoucher),
    canIssueInvoice: Boolean(requested.canIssueInvoice ?? preset.canIssueInvoice),
    canEditInventory: Boolean(requested.canEditInventory ?? preset.canEditInventory),
    canManageTreasury: Boolean(requested.canManageTreasury ?? preset.canManageTreasury),
    canManageCurrencies: Boolean(requested.canManageCurrencies ?? preset.canManageCurrencies),
    canManageSettings: Boolean(requested.canManageSettings ?? preset.canManageSettings),
    canDeleteRecords: Boolean(requested.canDeleteRecords ?? preset.canDeleteRecords),
  };
}

/**
 * Server/domain-layer RBAC guard executed independently of UI element visibility.
 */
export function checkRbacAction(
  role: UserRole,
  permissions: RbacPermissions,
  action: RbacAction
): RbacCheckResult {
  const effective = sanitizePermissionsForRole(role, permissions);
  if (role === 'auditor') {
    return {
      allowed: false,
      errorFa: 'نقش «حسابرس قانونی» فقط مجاز به مشاهده و گزارش‌گیری است و امکان تغییر داده‌ها را ندارد.',
    };
  }

  // Some actions allow either treasury OR voucher/invoice permission only if role allows it;
  // specifically shop_expense or party settlement stays gated strictly on its mapped permission(s).
  if (action === 'settle_invoice') {
    if (!effective.canManageTreasury && !effective.canCreateVoucher) {
      return { allowed: false, errorFa: ACTION_DENIAL_MESSAGES[action] };
    }
    return { allowed: true };
  }

  if (action === 'manage_parties') {
    if (!effective.canIssueInvoice && !effective.canCreateVoucher && !effective.canManageSettings) {
      return { allowed: false, errorFa: ACTION_DENIAL_MESSAGES[action] };
    }
    return { allowed: true };
  }

  const requiredFlag = ACTION_PERMISSION_MAP[action];
  if (!effective[requiredFlag]) {
    return { allowed: false, errorFa: ACTION_DENIAL_MESSAGES[action] };
  }
  return { allowed: true };
}
