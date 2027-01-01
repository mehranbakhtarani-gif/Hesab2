import React, { useEffect, useMemo, useState } from 'react';
import {
  canEditField,
  canViewField,
  getEntityCustomValues,
  loadCustomSchemaState,
  saveCustomSchemaState,
  setEntityCustomValue,
  type CustomSchemaStoreState,
  type SchemaEntityKey,
} from '../../../core/services/portalSchemaBiEngine';
import type { UserRole } from '../../../core/domain/types';

interface CustomFieldsEditorCardProps {
  entity: SchemaEntityKey;
  recordId: string;
  currentRole?: UserRole;
  title?: string;
}

export const CustomFieldsEditorCard: React.FC<CustomFieldsEditorCardProps> = ({
  entity,
  recordId,
  currentRole = 'cfo',
  title = 'فیلدهای سفارشی (No-Code)',
}) => {
  const [schemaState, setSchemaState] = useState<CustomSchemaStoreState>(() =>
    loadCustomSchemaState()
  );

  useEffect(() => {
    const onChanged = () => setSchemaState(loadCustomSchemaState());
    window.addEventListener('bh-erp-modules-changed', onChanged);
    return () => window.removeEventListener('bh-erp-modules-changed', onChanged);
  }, []);

  const entityFields = useMemo(
    () => schemaState.fields.filter((f) => f.entity === entity),
    [schemaState.fields, entity]
  );

  const canView = canViewField(schemaState, currentRole, 'customFields');
  const canEdit = canEditField(schemaState, currentRole, 'customFields');

  if (!canView || entityFields.length === 0) return null;

  const values = getEntityCustomValues(schemaState, entity, recordId);

  const updateVal = (fieldKey: string, val: string | number | boolean) => {
    const next = setEntityCustomValue(schemaState, entity, recordId, fieldKey, val);
    setSchemaState(next);
    saveCustomSchemaState(next);
    window.dispatchEvent(new CustomEvent('bh-erp-modules-changed'));
  };

  return (
    <div className="p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant dark:border-dark-outline-variant space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold">{title}</span>
        {!canEdit && (
          <span className="text-[10px] text-light-on-surface-variant">فقط مشاهده</span>
        )}
      </div>
      <div className="flex flex-col gap-2">
        {entityFields.map((field) => {
          const rawVal = values[field.key];
          if (field.type === 'boolean') {
            return (
              <label key={field.id} className="inline-flex items-center justify-between gap-2 text-[11px]">
                <span>{field.label}</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={Boolean(rawVal)}
                  onChange={(e) => updateVal(field.key, e.target.checked)}
                />
              </label>
            );
          }
          if (field.type === 'select') {
            return (
              <label key={field.id} className="flex flex-col gap-0.5 text-[11px]">
                <span className="text-light-on-surface-variant">
                  {field.label}
                  {field.required ? ' *' : ''}
                </span>
                <select
                  disabled={!canEdit}
                  value={String(rawVal ?? '')}
                  onChange={(e) => updateVal(field.key, e.target.value)}
                  className="px-2 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11.5px] disabled:opacity-60"
                >
                  <option value="">انتخاب کنید...</option>
                  {(field.options ?? []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
            );
          }
          return (
            <label key={field.id} className="flex flex-col gap-0.5 text-[11px]">
              <span className="text-light-on-surface-variant">
                {field.label}
                {field.required ? ' *' : ''}
              </span>
              <input
                type={field.type === 'number' ? 'number' : 'text'}
                dir={field.type === 'number' || field.type === 'date' ? 'ltr' : 'rtl'}
                disabled={!canEdit}
                value={rawVal === undefined ? '' : String(rawVal)}
                onChange={(e) =>
                  updateVal(
                    field.key,
                    field.type === 'number'
                      ? e.target.value === ''
                        ? ''
                        : Number(e.target.value)
                      : e.target.value
                  )
                }
                placeholder={field.type === 'date' ? '1404/01/01' : ''}
                className="px-2 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11.5px] disabled:opacity-60"
              />
            </label>
          );
        })}
      </div>
    </div>
  );
};
