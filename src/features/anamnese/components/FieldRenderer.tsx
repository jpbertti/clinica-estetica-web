import type { BooleanDetailValue, FieldDef, TableValue } from '../schema/types';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { YesNoToggle } from './fields/YesNoToggle';
import { ChecklistField } from './fields/ChecklistField';
import { MultiSelectField } from './fields/MultiSelectField';
import { TableField } from './fields/TableField';

interface Props {
  field: FieldDef;
  value: unknown;
  detailValue?: unknown;
  readOnly?: boolean;
  onChange: (v: unknown) => void;
  onDetailChange?: (v: string) => void;
}

export function FieldRenderer({ field, value, detailValue, readOnly, onChange, onDetailChange }: Props) {
  switch (field.type) {
    case 'text':
      return (
        <Input
          label={field.label}
          value={(value as string) ?? ''}
          placeholder={field.placeholder}
          disabled={readOnly}
          onChange={(e) => onChange(e.target.value)}
        />
      );

    case 'number':
      return (
        <Input
          label={field.label}
          type="number"
          inputMode="decimal"
          value={value == null ? '' : String(value)}
          disabled={readOnly}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        />
      );

    case 'date':
      return (
        <Input
          label={field.label}
          type="date"
          value={(value as string) ?? ''}
          disabled={readOnly}
          onChange={(e) => onChange(e.target.value)}
        />
      );

    case 'textarea':
      return (
        <Textarea
          label={field.label}
          value={(value as string) ?? ''}
          placeholder={field.placeholder}
          disabled={readOnly}
          onChange={(e) => onChange(e.target.value)}
        />
      );

    case 'computed':
      return (
        <Input
          label={field.label}
          value={value == null || value === '' ? '' : String(value)}
          disabled
          hint="Calculado automaticamente"
        />
      );

    case 'boolean':
      return (
        <YesNoToggle
          label={field.label}
          value={value as boolean | null}
          readOnly={readOnly}
          onChange={(v) => onChange(v)}
        />
      );

    case 'boolean_detail': {
      const bd = (value as BooleanDetailValue) ?? { sim: null };
      return (
        <div>
          <YesNoToggle
            label={field.label}
            value={bd.sim}
            readOnly={readOnly}
            onChange={(v) => onChange({ ...bd, sim: v })}
          />
          {bd.sim === true && (
            <div className="mt-2">
              <Input
                label={field.detailLabel ?? 'Detalhe'}
                value={(detailValue as string) ?? ''}
                disabled={readOnly}
                onChange={(e) => onDetailChange?.(e.target.value)}
              />
            </div>
          )}
        </div>
      );
    }

    case 'select':
      return (
        <div>
          <span className="label">{field.label}</span>
          <select
            className="input-field"
            value={(value as string) ?? ''}
            disabled={readOnly}
            onChange={(e) => onChange(e.target.value || null)}
          >
            <option value="">Selecione</option>
            {(field.options ?? []).map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      );

    case 'multiselect':
      return (
        <MultiSelectField
          label={field.label}
          options={field.options ?? []}
          value={(value as string[]) ?? []}
          readOnly={readOnly}
          onChange={(v) => onChange(v)}
        />
      );

    case 'checklist':
      return (
        <ChecklistField
          label={field.label}
          options={field.options ?? []}
          value={(value as string[]) ?? []}
          readOnly={readOnly}
          onChange={(v) => onChange(v)}
        />
      );

    case 'table':
      return (
        <TableField
          field={field}
          value={(value as TableValue) ?? {}}
          readOnly={readOnly}
          onChange={(v) => onChange(v)}
        />
      );

    default:
      return null;
  }
}
