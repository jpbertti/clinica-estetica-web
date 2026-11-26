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

const vazio = (v: unknown) => v == null || v === '' || (Array.isArray(v) && v.length === 0);

/** Resposta em texto, para o modo leitura: pergunta em cinza, resposta em tinta. */
function RespostaLeitura({ field, value, detailValue }: { field: FieldDef; value: unknown; detailValue?: unknown }) {
  const opt = (v: string) => field.options?.find((o) => o.value === v)?.label ?? v;
  let texto: string | null = null;
  switch (field.type) {
    case 'boolean':
      texto = value === true ? 'Sim' : value === false ? 'Não' : null;
      break;
    case 'boolean_detail': {
      const bd = (value as BooleanDetailValue) ?? { sim: null };
      if (bd.sim === true) texto = vazio(detailValue) ? 'Sim' : `Sim · ${String(detailValue)}`;
      else if (bd.sim === false) texto = 'Não';
      break;
    }
    case 'select':
      texto = vazio(value) ? null : opt(String(value));
      break;
    case 'multiselect':
    case 'checklist':
      texto = vazio(value) ? null : (value as string[]).map(opt).join(', ');
      break;
    case 'date': {
      const s = (value as string) ?? '';
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
      texto = m ? `${m[3]}/${m[2]}/${m[1]}` : s || null;
      break;
    }
    default:
      texto = vazio(value) ? null : String(value);
  }
  return (
    <div>
      <p className="text-sm text-ink-muted">{field.label}</p>
      {texto ? (
        <p className="whitespace-pre-wrap break-words text-ink">{texto}</p>
      ) : (
        <p className="text-sm italic text-ink-muted/70">Sem resposta</p>
      )}
    </div>
  );
}

export function FieldRenderer({ field, value, detailValue, readOnly, onChange, onDetailChange }: Props) {
  // Modo leitura: resposta em texto (a tabela continua como tabela, só leitura).
  if (readOnly && field.type !== 'table') {
    return <RespostaLeitura field={field} value={value} detailValue={detailValue} />;
  }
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
