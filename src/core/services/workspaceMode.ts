export type WorkspaceMode = 'uninitialized' | 'real' | 'demo';

export const WORKSPACE_MODE_STORAGE_KEY = 'billion_hesab_workspace_mode_v1';

export interface WorkspacePostingCheck {
  allowed: boolean;
  errorFa?: string;
}

export function isValidWorkspaceMode(raw: unknown): raw is WorkspaceMode {
  return raw === 'uninitialized' || raw === 'real' || raw === 'demo';
}

export function canPostFinancialTransactions(mode: WorkspaceMode): WorkspacePostingCheck {
  if (mode === 'uninitialized') {
    return {
      allowed: false,
      errorFa:
        'ابتدا در پنجره راه‌اندازی، حالت «شروع دفتر واقعی» یا «حالت آزمایشی» را انتخاب کنید؛ ثبت سند، فاکتور و تراکنش تا پیش از انتخاب حالت غیرفعال است.',
    };
  }
  return { allowed: true };
}
