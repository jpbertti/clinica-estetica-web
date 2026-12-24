import { Trash2 } from 'lucide-react';
import type { OptionDef } from '../schema/types';
import { slugify } from '../schema/validate';
import { Input } from '@/components/ui/Input';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');

interface Props {
  options: OptionDef[];
  onChange: (options: OptionDef[]) => void;
}

/** Editor das opções de resposta (select/multiselect/checklist). */
export function OptionsEditor({ options, onChange }: Props) {
  const setLabel = (i: number, label: string) => {
    const next = options.slice();
    // value derivado do label, mas estável: só (re)gera se ainda não foi salvo um value custom.
    next[i] = { value: next[i].value || slugify(label), label };
    onChange(next);
  };
  const add = () => onChange([...options, { value: '', label: '' }]);
  const remove = (i: number) => onChange(options.filter((_, idx) => idx !== i));

  return (
    <div className="rounded-xl bg-bg p-3">
      <span className="label">Opções de resposta</span>
      <div className="flex flex-col gap-2">
        {options.map((opt, i) => (
          <div key={i} className="flex items-center gap-1">
            <Input
              value={opt.label}
              placeholder={`Opção ${i + 1}`}
              aria-label={`Opção ${i + 1}`}
              onChange={(e) => setLabel(i, e.target.value)}
            />
            <button
              type="button"
              onClick={() => remove(i)}
              className="icon-btn shrink-0 text-status-error hover:text-status-error"
              aria-label={`Remover opção ${i + 1}`}
              title="Remover opção"
            >
              <Trash2 className="h-5 w-5" />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={add}
        className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline"
      >
        <Adicionar /> Adicionar opção
      </button>
    </div>
  );
}
