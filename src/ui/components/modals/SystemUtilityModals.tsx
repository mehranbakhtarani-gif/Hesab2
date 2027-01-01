import { Icon } from "../Icon";
import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { formatMoney } from "../../../core/domain/accountingData";
import { downloadCsvFile } from "../../../core/services/exportUtils";
import { getLastAuthDeviceId, verifyRbacOrOperatorPin, type AuthActionResult } from "../../../core/auth";
import type { SyncDeviceId } from "../../../core/sync/types";
import { AuditLogEntry, CurrencyUnit, JournalEntry, RbacOperatorRecord } from "../../../core/domain/types";
import { evaluateCalculatorExpression } from "../../../core/utils/safeCalculator";
import { BH_SPRING, BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from "../MotionPrimitives";
import { ModalPortal } from "../ModalPortal";

/* 2. Account Ledger Drawer */
export const AccountDrawer: React.FC<{
  account: { code: string; title: string } | null;
  journals: JournalEntry[];
  currencyUnit: CurrencyUnit;
  onClose: () => void;
}> = ({ account, journals, currencyUnit, onClose }) => {
  const motionAllowed = useMotionAllowed();
  if (!account) return null;
  const related = journals.filter(
    (j) =>
      j.accountCode.includes(account.code.slice(0, 3)) ||
      (j.lineItems ?? []).some((l) => l.accountCode.includes(account.code.slice(0, 3)))
  );
  return (
    <ModalPortal>
    <motion.div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={`گردش حساب ${account.title}`}
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[90] flex justify-end bg-slate-950/45 backdrop-blur-xs no-print"
      onClick={onClose}
    >
      <motion.aside
        initial={motionAllowed ? { x: '-100%' } : false}
        animate={{ x: 0 }}
        exit={motionAllowed ? { x: '-100%' } : undefined}
        transition={BH_SPRING_SOFT}
        className="w-[calc(100vw-1.5rem)] sm:w-full max-w-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low h-full p-4 sm:p-5 shadow-2xl border-s border-light-outline-variant overflow-y-auto flex flex-col gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-3">
          <div>
            <h2 className="font-title text-[15px] font-bold">{account.title}</h2>
            <span className="font-mono text-[11px] text-light-on-surface-variant">{account.code}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="بستن" className="cursor-pointer shrink-0">
            <Icon name="close" className="w-[18px] h-[18px]" />
          </button>
        </div>
        <div className="space-y-2 text-[12px]">
          {related.length === 0 ? (
            <p className="text-light-on-surface-variant">گردشی در این سرفصل یافت نشد.</p>
          ) : (
            related.map((j) => (
              <div key={j.id} className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                <div className="flex justify-between font-mono text-[11px] mb-1">
                  <span className="font-bold">{j.docNumber}</span>
                  <span>{j.date}</span>
                </div>
                <div className="text-[11.5px] mb-1">{j.description}</div>
                <div className="font-bold tabular-nums sensitive-money">
                  {j.debit > 0
                    ? `بدهکار: ${formatMoney(j.debit, currencyUnit)}`
                    : `بستانکار: ${formatMoney(j.credit, currencyUnit)}`}
                </div>
              </div>
            ))
          )}
        </div>
      </motion.aside>
    </motion.div>
    </ModalPortal>
  );
};


/* 5. Audit Log Modal */
export const AuditLogModal: React.FC<{
  open: boolean;
  logs: AuditLogEntry[];
  onClose: () => void;
}> = ({ open, logs, onClose }) => {
  const motionAllowed = useMotionAllowed();
  if (!open) return null;
  return (
    <ModalPortal>
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, scale: 0.95, y: 12 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={motionAllowed ? { opacity: 0, scale: 0.96, y: 8 } : undefined}
        transition={BH_SPRING}
        className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
          <h2 className="font-title text-[15px] font-bold">تاریخچه تغییرات و لاگ ممیزی (Audit Trail)</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  'billion-audit-log.csv',
                  ['زمان', 'کاربر', 'نقش', 'بخش', 'عملیات', 'جزئیات'],
                  logs.map((l) => [l.timestamp, l.user, l.role, l.module, l.action, l.details])
                )
              }
              className="px-2.5 py-1 rounded-lg bg-light-surface-container text-[11px] font-semibold cursor-pointer"
            >
              خروجی CSV
            </button>
            <button type="button" onClick={onClose} aria-label="بستن" className="cursor-pointer shrink-0">
              <Icon name="close" className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>
        <div className="space-y-2 text-[12px]">
          {logs.map((l) => (
            <div key={l.id} className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <div className="flex flex-wrap justify-between gap-1 text-[11px] text-light-on-surface-variant mb-1">
                <span className="font-bold text-light-on-surface dark:text-dark-on-surface">
                  {l.user} ({l.role}) · {l.action}
                </span>
                <span dir="ltr">{l.timestamp}</span>
              </div>
              <div className="text-[11.5px]">{l.details}</div>
            </div>
          ))}
        </div>
      </motion.div>
    </motion.div>
    </ModalPortal>
  );
};

/* 6. Floating Quick Accounting Calculator (Alt+C) - Strictly LTR math layout */
export const CalculatorModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const motionAllowed = useMotionAllowed();
  const [expr, setExpr] = useState('');
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<Array<{ expr: string; result: string; raw: number }>>([]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const livePreview = expr.trim() ? evaluateCalculatorExpression(expr) : null;

  const evaluate = () => {
    const res = evaluateCalculatorExpression(expr);
    if (res === null) return;
    const formatted = res.toLocaleString('en-US', { maximumFractionDigits: 6 });
    setHistory((prev) => [{ expr: expr.trim(), result: formatted, raw: res }, ...prev.slice(0, 4)]);
    setExpr(String(res));
  };

  const handleCopy = async () => {
    const valueToCopy =
      livePreview !== null ? String(livePreview) : expr.trim();
    if (!valueToCopy || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(valueToCopy);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleKeyPress = (key: string) => {
    if (key === 'C') {
      setExpr('');
      return;
    }
    if (key === 'BACK') {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }
    if (key === '=') {
      evaluate();
      return;
    }
    setExpr((prev) => prev + key);
  };

  const keypadRows: Array<Array<{ id: string; label: string; kind: 'digit' | 'op' | 'clear' | 'eq' }>> = [
    [
      { id: 'C', label: 'C', kind: 'clear' },
      { id: 'BACK', label: '⌫', kind: 'op' },
      { id: '%', label: '%', kind: 'op' },
      { id: '/', label: '÷', kind: 'op' },
    ],
    [
      { id: '7', label: '7', kind: 'digit' },
      { id: '8', label: '8', kind: 'digit' },
      { id: '9', label: '9', kind: 'digit' },
      { id: '*', label: '×', kind: 'op' },
    ],
    [
      { id: '4', label: '4', kind: 'digit' },
      { id: '5', label: '5', kind: 'digit' },
      { id: '6', label: '6', kind: 'digit' },
      { id: '-', label: '−', kind: 'op' },
    ],
    [
      { id: '1', label: '1', kind: 'digit' },
      { id: '2', label: '2', kind: 'digit' },
      { id: '3', label: '3', kind: 'digit' },
      { id: '+', label: '+', kind: 'op' },
    ],
    [
      { id: '00', label: '00', kind: 'digit' },
      { id: '0', label: '0', kind: 'digit' },
      { id: '.', label: '.', kind: 'digit' },
      { id: '=', label: '=', kind: 'eq' },
    ],
  ];

  return (
    <ModalPortal>
    <motion.div
      initial={motionAllowed ? { opacity: 0, y: 16, scale: 0.94 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={motionAllowed ? { opacity: 0, y: 12, scale: 0.95 } : undefined}
      transition={BH_SPRING}
      className="no-print bh-floating-widget fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 start-3 sm:start-5 z-[88] w-[calc(100vw-1.5rem)] max-w-[292px] rounded-2xl glass-bento bg-light-surface-container-lowest/92 dark:bg-dark-surface-container-low/92 border border-light-outline-variant/85 dark:border-dark-outline-variant/85 shadow-2xl backdrop-blur-xl p-3 flex flex-col gap-2.5"
      role="dialog"
      aria-label="ماشین حساب حسابداری"
    >
      {/* Persian RTL Header */}
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-light-primary/12 text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
            <Icon name="calculate" className="w-[15px] h-[15px]" aria-hidden="true" />
          </span>
          <span className="font-title text-[12.5px] font-bold truncate">ماشین‌حساب حسابداری</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy()}
            title="کپی نتیجه"
            aria-label="کپی نتیجه"
            className="w-7 h-7 rounded-lg hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-center cursor-pointer"
          >
            <Icon name={copied ? 'check' : 'content_copy'} className="w-[14px] h-[14px]" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن ماشین‌حساب"
            className="w-7 h-7 rounded-lg hover:bg-rose-500/12 hover:text-rose-600 dark:hover:text-rose-400 text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-center cursor-pointer"
          >
            <Icon name="close" className="w-[15px] h-[15px]" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Strictly LTR Math Display, Keypad & Tape */}
      <div dir="ltr" className="bh-calc-body flex flex-col gap-2 text-left">
        <div className="bh-recessed-well rounded-xl border border-light-outline-variant/75 dark:border-dark-outline-variant/75 px-3 py-2 flex flex-col gap-1">
          <input
            type="text"
            dir="ltr"
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                evaluate();
              }
            }}
            placeholder="0"
            aria-label="عبارت محاسبه"
            className="!bg-transparent !border-0 !shadow-none !p-0 !min-h-0 w-full text-right font-mono text-[16px] font-bold tracking-tight text-light-on-surface dark:text-dark-on-surface focus:outline-none tabular-nums"
          />
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums min-h-[16px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span className="opacity-70">{copied ? 'Copied' : 'LTR'}</span>
            <span className="font-semibold text-light-primary dark:text-dark-primary truncate">
              {livePreview !== null ? `= ${livePreview.toLocaleString('en-US', { maximumFractionDigits: 6 })}` : ''}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5 font-mono">
          {keypadRows.flat().map((btn) => {
            const baseClass =
              btn.kind === 'eq'
                ? 'bg-light-primary text-white hover:opacity-95 shadow-sm'
                : btn.kind === 'clear'
                  ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/25 hover:bg-rose-500/20'
                  : btn.kind === 'op'
                    ? 'bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary border border-light-primary/20 dark:border-dark-primary/25 hover:bg-light-primary/18'
                    : 'bg-light-surface-container-low/90 dark:bg-dark-surface-container/90 text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant/65 dark:border-dark-outline-variant/65 hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high';
            return (
              <motion.button
                key={btn.id}
                type="button"
                whileHover={motionAllowed ? { scale: 1.03 } : undefined}
                whileTap={motionAllowed ? { scale: 0.93 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={() => handleKeyPress(btn.id)}
                className={`bh-calc-key h-9 rounded-xl text-[13.5px] font-bold flex items-center justify-center cursor-pointer transition-colors ${baseClass}`}
              >
                {btn.label}
              </motion.button>
            );
          })}
        </div>

        {history.length > 0 && (
          <div className="border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 pt-1.5 text-[11px] font-mono space-y-1 max-h-20 overflow-y-auto no-scrollbar">
            {history.map((h, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setExpr(String(h.raw))}
                title="Click to reuse result"
                className="w-full flex items-center justify-between gap-2 px-1.5 py-0.5 rounded-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
              >
                <span className="truncate opacity-80">{h.expr}</span>
                <span className="font-bold text-light-on-surface dark:text-dark-on-surface shrink-0 tabular-nums">
                  = {h.result}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </motion.div>
    </ModalPortal>
  );
};

/* 7. PIN Verification Prompt Modal for RBAC Role/Operator Switching & Sensitive Settings */
export const PinVerifyModal: React.FC<{
  open: boolean;
  title: string;
  description?: string;
  submitting?: boolean;
  errorFa?: string | null;
  onCancel: () => void;
  onConfirm: (pin: string) => Promise<void> | void;
}> = ({ open, title, description, submitting = false, errorFa, onCancel, onConfirm }) => {
  const [pin, setPin] = useState('');
  const motionAllowed = useMotionAllowed();

  useEffect(() => {
    if (open) {
      setPin('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim() || submitting) return;
    await onConfirm(pin);
  };

  return (
    <ModalPortal>
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
    >
      <motion.form
        initial={motionAllowed ? { opacity: 0, scale: 0.94, y: 12 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={motionAllowed ? { opacity: 0, scale: 0.96, y: 8 } : undefined}
        transition={BH_SPRING}
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-3 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl bg-light-primary/12 text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
              <Icon name="verified_user" className="w-[20px] h-[20px]" />
            </span>
            <div>
              <h2 className="font-title text-[14.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                {title}
              </h2>
              {description && (
                <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  {description}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="بستن"
            className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer shrink-0"
          >
            <Icon name="close" className="w-[17px] h-[17px]" />
          </button>
        </div>

        <label className="flex flex-col gap-1 text-[11.5px]">
          <span className="font-semibold">رمز تایید (PIN اپراتور یا رمز دستگاه)</span>
          <input
            type="password"
            dir="ltr"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="رمز PIN را وارد کنید..."
            className="min-h-[42px] md:min-h-[38px] px-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-center text-[13px]"
          />
        </label>

        {errorFa && (
          <div className="px-3 py-2 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-[11px] font-semibold">
            {errorFa}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] md:min-h-[36px] px-3.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-semibold cursor-pointer"
          >
            انصراف
          </button>
          <button
            type="submit"
            disabled={submitting || !pin.trim()}
            className="min-h-[40px] md:min-h-[36px] px-4 rounded-xl bg-light-primary text-white text-[12px] font-bold cursor-pointer disabled:opacity-50"
          >
            {submitting ? 'در حال بررسی...' : 'تایید و اعمال'}
          </button>
        </div>
      </motion.form>
    </motion.div>
    </ModalPortal>
  );
};

/* 8. Session Lock Modal */
export const SessionLockModal: React.FC<{
  locked: boolean;
  requiredPin: string;
  userName: string;
  activeDeviceId?: SyncDeviceId;
  operators?: RbacOperatorRecord[];
  onSwitchOperator?: (op: RbacOperatorRecord, pin: string) => Promise<AuthActionResult> | AuthActionResult | void;
  onUnlock: () => void;
}> = ({
  locked,
  requiredPin,
  userName,
  activeDeviceId,
  operators = [],
  onSwitchOperator,
  onUnlock,
}) => {
  const motionAllowed = useMotionAllowed();
  const [pinInput, setPinInput] = useState('');
  const [selectedOpId, setSelectedOpId] = useState('');
  const [err, setErr] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (locked) {
      setPinInput('');
      setSelectedOpId('');
      setErr('');
      setSubmitting(false);
    }
  }, [locked]);

  if (!locked) return null;

  const activeOps = operators.filter((o) => o.active);
  const targetOp = activeOps.find((o) => o.id === selectedOpId) ?? null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!pinInput.trim()) {
      setErr('وارد کردن رمز تایید (PIN) یا رمز ورود دستگاه برای بازگشایی جلسه الزامی است.');
      return;
    }
    setSubmitting(true);
    setErr('');
    try {
      if (targetOp) {
        if (onSwitchOperator) {
          const res = await onSwitchOperator(targetOp, pinInput);
          if (res && typeof res === 'object' && 'ok' in res && !res.ok) {
            setErr(res.errorFa ?? 'رمز PIN اپراتور انتخاب‌شده نادرست است.');
            return;
          }
        } else {
          const check = await verifyRbacOrOperatorPin({
            rawPin: pinInput,
            activeDeviceId: activeDeviceId ?? getLastAuthDeviceId(),
            targetOperator: targetOp,
            operators,
            requireDevicePasscodeFallback: !targetOp.pinHash,
          });
          if (!check.ok) {
            setErr(check.errorFa ?? 'رمز PIN اپراتور انتخاب‌شده نادرست است.');
            return;
          }
        }
      } else {
        let unlocked = false;
        if (requiredPin.trim() && pinInput.trim() === requiredPin.trim()) {
          unlocked = true;
        } else {
          const check = await verifyRbacOrOperatorPin({
            rawPin: pinInput,
            activeDeviceId: activeDeviceId ?? getLastAuthDeviceId(),
            operators,
            requireDevicePasscodeFallback: true,
          });
          if (check.ok) {
            unlocked = true;
          } else {
            setErr(check.errorFa ?? 'رمز تایید یا رمز ورود دستگاه نادرست است.');
            return;
          }
        }
        if (!unlocked) {
          setErr('رمز PIN اشتباه است.');
          return;
        }
      }
      setPinInput('');
      setErr('');
      onUnlock();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md no-print"
      role="dialog"
      aria-modal="true"
      aria-label="قفل جلسه کاری"
    >
      <motion.form
        initial={motionAllowed ? { opacity: 0, scale: 0.94, y: 12 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={motionAllowed ? { opacity: 0, scale: 0.96, y: 8 } : undefined}
        transition={BH_SPRING}
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-sm rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-6 text-center flex flex-col gap-3 shadow-2xl"
      >
        <Icon name="lock" className="w-[40px] h-[40px] text-light-primary mx-auto" />
        <h2 className="font-title text-[16px] font-bold">جلسه کاری قفل شده است</h2>
        <p className="text-[12px] text-light-on-surface-variant">
          کاربر فعال: {targetOp ? targetOp.fullName : userName}
        </p>
        {activeOps.length > 1 && (
          <select
            value={selectedOpId}
            onChange={(e) => {
              setSelectedOpId(e.target.value);
              setErr('');
            }}
            className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
          >
            <option value="">ادامه با کاربر فعلی ({userName})</option>
            {activeOps.map((op) => (
              <option key={op.id} value={op.id}>
                تغییر به: {op.fullName} ({op.role})
              </option>
            ))}
          </select>
        )}
        <input
          type="password"
          dir="ltr"
          autoFocus
          value={pinInput}
          onChange={(e) => {
            setPinInput(e.target.value);
            if (err) setErr('');
          }}
          placeholder="رمز PIN یا رمز ورود دستگاه..."
          className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-center"
        />
        {err && <div className="text-[11px] text-rose-600 dark:text-rose-300 font-semibold">{err}</div>}
        <motion.button
          type="submit"
          whileHover={motionAllowed && !submitting && pinInput.trim() ? { scale: 1.02 } : undefined}
          whileTap={motionAllowed && !submitting && pinInput.trim() ? { scale: 0.97 } : undefined}
          transition={BH_TRANSITION_FAST}
          disabled={submitting || !pinInput.trim()}
          className="min-h-[44px] md:min-h-[38px] py-2 rounded-xl bg-light-primary text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
        >
          {submitting ? 'در حال بررسی...' : 'بازگشایی جلسه'}
        </motion.button>
      </motion.form>
    </motion.div>
    </ModalPortal>
  );
};

