import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import type { FieldDef, FieldType, OptionDef } from '../schema/types';
import { EDITABLE_FIELD_TYPES, FIELD_TYPE_LABEL, hasOptions } from '../schema/validate';
import { Input } from '@/components/ui/Input';
import { Toggle } from '@/components/ui/Toggle';
import { OptionsEditor } from './OptionsEditor';

interface Props {
  field: FieldDef;
  index: number;
  count: number;
  onChange: (patch: Partial<FieldDef>) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}

/** Uma pergunta dentro da seção (linha da lista): rótulo, tipo, opções e largura. */
export function FieldEditor({ field, index, count, onChange, onRemove, onMove }: Props) {
  const showOptions = hasOptions(field.type);
  const tipoId = `tipo-${field.key}`;
  return (
    <li className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-1">
        <p className="flex-1 text-sm font-semibold text-ink-muted">Pergunta {index + 1}</p>
        <button type="button" disabled={index === 0} onClick={() => onMove(-1)}
          className="icon-btn disabled:opacity-30" aria-label="Subir pergunta" title="Subir">
          <ArrowUp className="h-5 w-5" />
        </button>
        <button type="button" disabled={index === count - 1} onClick={() => onMove(1)}
          className="icon-btn disabled:opacity-30" aria-label="Descer pergunta" title="Descer">
          <ArrowDown className="h-5 w-5" />
        </button>
        <button type="button" onClick={onRemove}
          className="icon-btn text-status-error hover:text-status-error" aria-label="Remover pergunta" title="Remover pergunta">
          <Trash2 className="h-5 w-5" />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Pergunta" value={field.label} onChange={(e) => onChange({ label: e.target.value })} />
        <div>
          <label className="label" htmlFor={tipoId}>Tipo de resposta</label>
          <select
            id={tipoId}
            className="input-field"
            value={field.type}
            onChange={(e) => {
              const type = e.target.value as FieldType;
              const patch: Partial<FieldDef> = { type };
              if (hasOptions(type) && !field.options) patch.options = [];
              onChange(patch);
            }}
          >
            {EDITABLE_FIELD_TYPES.map((t) => (
              <option key={t} value={t}>{FIELD_TYPE_LABEL[t]}</option>
            ))}
            {/* tipos não editáveis (table/computed) aparecem se já vierem do exemplo */}
            {!EDITABLE_FIELD_TYPES.includes(field.type) && (
              <option value={field.type}>{FIELD_TYPE_LABEL[field.type]}</option>
            )}
          </select>
        </div>
      </div>

      {showOptions && (
        <OptionsEditor options={field.options ?? []} onChange={(options: OptionDef[]) => onChange({ options })} />
      )}

      {field.type === 'boolean_detail' && (
        <Input
          label="Detalhe quando a resposta for Sim"
          placeholder="Ex.: Qual? / Região / Frequência"
          value={field.detailLabel ?? ''}
          onChange={(e) => onChange({ detailLabel: e.target.value })}
        />
      )}

      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-ink">Ocupar a linha inteira</span>
        <Toggle checked={!!field.fullWidth} onChange={(v) => onChange({ fullWidth: v })} label="Ocupar a linha inteira" />
      </div>
    </li>
  );
}
