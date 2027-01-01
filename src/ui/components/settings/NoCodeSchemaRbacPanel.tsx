import React, { useEffect, useState } from 'react';
import { Icon } from '../Icon';
import {
  ACCESS_SCOPE_LABELS,
  loadCustomSchemaState,
  ROLE_LABELS_FA,
  sanitizeFieldKey,
  saveCustomSchemaState,
  SCHEMA_ENTITY_LABELS,
  SENSITIVE_FIELD_KEYS,
  SENSITIVE_FIELD_LABELS,
  type CustomFieldDef,
  type CustomFieldType,
  type CustomSchemaStoreState,
  type FieldAccessLevel,
  type RecordAccessScope,
  type SchemaEntityKey,
  type SensitiveFieldKey,
} from '../../../core/services/portalSchemaBiEngine';
import { toPersianDigits } from '../../../core/domain/accountingData';
import type { UserRole } from '../../../core/domain/types';

interface NoCodeSchemaRbacPanelProps {
  onNotify?: (msg: string) => void;
}

const ENTITY_LIST: SchemaEntityKey[] = ['parties', 'invoices', 'inventory'];
const ROLE_LIST: UserRole[] = ['cfo', 'chief_accountant', 'warehouse', 'auditor'];
const ACCESS_LEVELS: { id: FieldAccessLevel; label: string }[] = [
  { id: 'edit', label: 'ویرایش' },
  { id: 'view', label: 'فقط مشاهده' },
  { id: 'hidden', label: 'مخفی' },
];

export const NoCodeSchemaRbacPanel: React.FC<NoCodeSchemaRbacPanelProps> = ({
  onNotify = () => undefined,
}) => {
  const [schema, setSchema] = useState<CustomSchemaStoreState>(() => loadCustomSchemaState());
  useEffect(() => {
    const onChanged = () => setSchema(loadCustomSchemaState());
    window.addEventListener('bh-erp-modules-changed', onChanged);
    return () => window.removeEventListener('bh-erp-modules-changed', onChanged);
  }, []);
  const [entity, setEntity] = useState<SchemaEntityKey>('parties');
  const [label, setLabel] = useState('');
  const [rawKey, setRawKey] = useState('');
  const [type, setType] = useState<CustomFieldType>('text');
  const [optionsText, setOptionsText] = useState('');
  const [required, setRequired] = useState(false);

  const persist = (next: CustomSchemaStoreState) => {
    setSchema(next);
    saveCustomSchemaState(next);
    window.dispatchEvent(new CustomEvent('bh-erp-modules-changed'));
  };

  const handleAddField = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) {
      onNotify('عنوان فارسی فیلد سفارشی الزامی است.');
      return;
    }
    const key = sanitizeFieldKey(rawKey || label);
    if (schema.fields.some((f) => f.entity === entity && f.key === key)) {
      onNotify(`فیلدی با کلید «${key}» در این بخش وجود دارد.`);
      return;
    }
    const options =
      type === 'select'
        ? optionsText
            .split(/[,،]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    if (type === 'select' && (!options || options.length === 0)) {
      onNotify('برای فیلد از نوع لیست انتخابی، حداقل یک گزینه با کاما وارد کنید.');
      return;
    }

    const field: CustomFieldDef = {
      id: `cf-${Date.now()}`,
      entity,
      key,
      label: label.trim(),
      type,
      options,
      required,
    };
    persist({ ...schema, fields: [field, ...schema.fields] });
    setLabel('');
    setRawKey('');
    setOptionsText('');
    setRequired(false);
    onNotify(`فیلد سفارشی «${field.label}» به ${SCHEMA_ENTITY_LABELS[entity]} اضافه شد.`);
  };

  const handleDeleteField = (id: string) => {
    persist({ ...schema, fields: schema.fields.filter((f) => f.id !== id) });
    onNotify('فیلد سفارشی حذف شد.');
  };

  const updatePolicyField = (role: UserRole, fieldKey: SensitiveFieldKey, level: FieldAccessLevel) => {
    const current = schema.policies[role];
    persist({
      ...schema,
      policies: {
        ...schema.policies,
        [role]: {
          ...current,
          fields: {
            ...current.fields,
            [fieldKey]: level,
          },
        },
      },
    });
  };

  const updateRecordScope = (role: UserRole, scope: RecordAccessScope) => {
    const current = schema.policies[role];
    persist({
      ...schema,
      policies: {
        ...schema.policies,
        [role]: {
          ...current,
          recordScope: scope,
        },
      },
    });
  };

  const entityFields = schema.fields.filter((f) => f.entity === entity);

  return (
    <div className="flex flex-col gap-3 text-[12px]">
      {/* Custom Fields Builder */}
      <article className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant">
          <div>
            <h3 className="font-title text-[14px] font-bold">فیلدساز سفارشی بدون کدنویسی (No-Code Schema)</h3>
            <p className="text-[11.5px] text-light-on-surface-variant">
              فیلدهای دلخواه خود را به پرونده اشخاص، فاکتورها یا کالاها اضافه کنید تا بلافاصله در پنل جزئیات نمایش داده شوند.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] font-semibold">
            {ENTITY_LIST.map((en) => (
              <button
                key={en}
                type="button"
                onClick={() => setEntity(en)}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  entity === en ? 'bg-light-primary text-white' : 'text-light-on-surface-variant'
                }`}
              >
                {SCHEMA_ENTITY_LABELS[en]}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleAddField} className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-end">
          <label className="sm:col-span-2 flex flex-col gap-1">
            <span className="font-semibold">عنوان نمایشی فیلد *</span>
            <input
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="مثال: رتبه منطقه‌ای مشتری"
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">کلید انگلیسی</span>
            <input
              type="text"
              dir="ltr"
              value={rawKey}
              onChange={(e) => setRawKey(e.target.value)}
              placeholder="region_rank"
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">نوع داده</span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as CustomFieldType)}
              className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
            >
              <option value="text">متن</option>
              <option value="number">عدد</option>
              <option value="date">تاریخ</option>
              <option value="select">لیست انتخابی</option>
              <option value="boolean">بله / خیر</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5 pb-2 cursor-pointer">
            <input
              type="checkbox"
              checked={required}
              onChange={(e) => setRequired(e.target.checked)}
            />
            <span>اجباری</span>
          </label>
          <button type="submit" className="bh-btn-primary py-1.5 px-3 rounded-lg font-bold cursor-pointer h-[34px]">
            + افزودن فیلد
          </button>
          {type === 'select' && (
            <label className="sm:col-span-6 flex flex-col gap-1">
              <span className="font-semibold">گزینه‌های لیست (با کاما جدا کنید)</span>
              <input
                type="text"
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                placeholder="مثال: طلایی، نقره‌ای، برنزی"
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
            </label>
          )}
        </form>

        <div className="pt-2 border-t border-light-outline-variant/60">
          <div className="font-bold mb-2">
            فیلدهای تعریف‌شده برای {SCHEMA_ENTITY_LABELS[entity]} ({toPersianDigits(entityFields.length)})
          </div>
          {entityFields.length === 0 ? (
            <div className="text-[11.5px] text-light-on-surface-variant py-3">
              هنوز فیلد سفارشی برای این بخش تعریف نشده است.
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {entityFields.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 px-3 py-2"
                >
                  <div>
                    <span className="font-bold">{f.label}</span>
                    <span className="text-light-on-surface-variant"> · </span>
                    <span className="font-mono text-[11px]">{f.key}</span>
                    <span className="text-light-on-surface-variant"> · نوع: {f.type}</span>
                    {f.required && <span className="text-rose-600 font-semibold"> · اجباری</span>}
                    {f.options && f.options.length > 0 && (
                      <span className="text-light-on-surface-variant"> · گزینه‌ها: {f.options.join('، ')}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteField(f.id)}
                    className="text-rose-600 cursor-pointer inline-flex items-center gap-1 text-[11px] font-semibold"
                  >
                    <Icon name="delete" className="w-3.5 h-3.5" />
                    حذف
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </article>

      {/* Field-Level & Record-Level RBAC Matrix */}
      <article className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 flex flex-col gap-3">
        <div className="pb-2 border-b border-light-outline-variant">
          <h3 className="font-title text-[14px] font-bold">ماتریس دسترسی سطح فیلد و رکورد (Field-Level RBAC)</h3>
          <p className="text-[11.5px] text-light-on-surface-variant">
            برای هر نقش تعیین کنید به کدام فیلدهای حساس دسترسی ویرایش، مشاهده یا عدم نمایش داشته باشد و محدوده رکوردها چه باشد.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-right border-collapse text-[11.5px]">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2 font-bold">فیلد / محدوده</th>
                {ROLE_LIST.map((r) => (
                  <th key={r} className="py-2 px-2 font-bold text-center">{ROLE_LABELS_FA[r]}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60">
              <tr className="bg-light-surface-container-low/40 dark:bg-dark-surface-container/40">
                <td className="py-2 px-2 font-bold">محدوده دسترسی به رکوردها</td>
                {ROLE_LIST.map((r) => (
                  <td key={r} className="py-2 px-2 text-center">
                    <select
                      aria-label={`محدوده رکورد برای ${ROLE_LABELS_FA[r]}`}
                      value={schema.policies[r]?.recordScope ?? 'all'}
                      onChange={(e) => updateRecordScope(r, e.target.value as RecordAccessScope)}
                      className="px-2 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
                    >
                      {(['all', 'department', 'own'] as RecordAccessScope[]).map((sc) => (
                        <option key={sc} value={sc}>{ACCESS_SCOPE_LABELS[sc]}</option>
                      ))}
                    </select>
                  </td>
                ))}
              </tr>
              {SENSITIVE_FIELD_KEYS.map((fk) => (
                <tr key={fk}>
                  <td className="py-2 px-2 font-semibold">{SENSITIVE_FIELD_LABELS[fk]}</td>
                  {ROLE_LIST.map((r) => (
                    <td key={r} className="py-2 px-2 text-center">
                      <select
                        aria-label={`دسترسی ${ROLE_LABELS_FA[r]} به ${SENSITIVE_FIELD_LABELS[fk]}`}
                        value={schema.policies[r]?.fields[fk] ?? 'view'}
                        onChange={(e) => updatePolicyField(r, fk, e.target.value as FieldAccessLevel)}
                        className="px-2 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
                      >
                        {ACCESS_LEVELS.map((lv) => (
                          <option key={lv.id} value={lv.id}>{lv.label}</option>
                        ))}
                      </select>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </div>
  );
};
