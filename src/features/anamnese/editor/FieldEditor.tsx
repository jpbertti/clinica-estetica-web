import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import type { FieldDef, FieldType, OptionDef } from '../schema/types';
import { EDITABLE_FIELD_TYPES, FIELD_TYPE_LABEL, hasOptions } from '../schema/validate';
import { Input } from '@/components/ui/Input';
import { OptionsEditor } from './OptionsEditor';

interface Props {
  field: FieldDef;
  index: number;
  count: number;
  /** A key já existe em ficha preenchida? Então não deixa trocar tipo nem remover livremente. */
  onChange: (patch: Partial<FieldDef>) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}

export function FieldEditor({ field, index, count, onChange, onRemove, onMove }: Props) {
  const showOptions = hasOptions(field.type);
  return (
    <div className="rounded-lg border border-divider bg-bg-card p-3">
      <div className="flex items-start gap-2">
        <div className="grid flex-1 gap-3 md:grid-cols-2">
          <Input
            label="Rótulo da pergunta"
            value={field.label}
            onChange={(e) => onChange({ label: e.target.value })}
          />
          <div>
            <span className="label">Tipo de resposta</span>
            <select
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
              {/* tipos não editáveis (table/computed) aparecem se já vierem do seed */}
              {!EDITABLE_FIELD_TYPES.includes(field.type) && (
                <option value={field.type}>{FIELD_TYPE_LABEL[field.type]}</option>
              )}
            </select>
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <button type="button" disabled={index === 0} onClick={() => onMove(-1)}
            className="rounded p-1 text-ink-muted hover:bg-bg disabled:opacity-30" title="Subir">
            <ChevronUp className="h-4 w-4" />
          </button>
          <button type="button" disabled={index === count - 1} onClick={() => onMove(1)}
            className="rounded p-1 text-ink-muted hover:bg-bg disabled:opacity-30" title="Descer">
            <ChevronDown className="h-4 w-4" />
          </button>
          <button type="button" onClick={onRemove}
            className="rounded p-1 text-ink-muted hover:bg-status-error-light hover:text-status-error" title="Remover campo">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {showOptions && (
        <div className="mt-3">
          <OptionsEditor
            options={field.options ?? []}
            onChange={(options: OptionDef[]) => onChange({ options })}
          />
        </div>
      )}

      {field.type === 'boolean_detail' && (
        <div className="mt-3">
          <Input
            label="Rótulo do campo de detalhe (quando 'Sim')"
            placeholder="Ex: Qual? / Região / Frequência"
            value={field.detailLabel ?? ''}
            onChange={(e) => onChange({ detailLabel: e.target.value })}
          />
        </div>
      )}

      <label className="mt-3 flex items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          checked={!!field.fullWidth}
          onChange={(e) => onChange({ fullWidth: e.target.checked })}
        />
        Ocupar a linha inteira
      </label>
    </div>
  );
}
