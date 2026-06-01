import { ChevronDown, ChevronUp, Plus, Trash2, User, Stethoscope } from 'lucide-react';
import type { FichaAudience, FieldDef, SectionDef } from '../schema/types';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/cn';
import { FieldEditor } from './FieldEditor';

interface Props {
  section: SectionDef;
  index: number;
  count: number;
  onChange: (patch: Partial<SectionDef>) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
  makeFieldKey: (label: string) => string;
}

export function SectionEditor({ section, index, count, onChange, onRemove, onMove, makeFieldKey }: Props) {
  const setField = (i: number, patch: Partial<FieldDef>) => {
    const fields = section.fields.slice();
    fields[i] = { ...fields[i], ...patch };
    onChange({ fields });
  };
  const removeField = (i: number) => onChange({ fields: section.fields.filter((_, idx) => idx !== i) });
  const moveField = (i: number, dir: -1 | 1) => {
    const fields = section.fields.slice();
    const j = i + dir;
    if (j < 0 || j >= fields.length) return;
    [fields[i], fields[j]] = [fields[j], fields[i]];
    onChange({ fields });
  };
  const addField = () => {
    const label = 'Nova pergunta';
    onChange({ fields: [...section.fields, { key: makeFieldKey(label), label, type: 'text' }] });
  };
  const setAudience = (audience: FichaAudience) => onChange({ audience });

  return (
    <Card className="mb-4">
      <div className="mb-3 flex items-start gap-2 border-b border-divider pb-3">
        <div className="flex-1">
          <Input
            label="Título da seção"
            value={section.title}
            onChange={(e) => onChange({ title: e.target.value })}
          />
          <div className="mt-2">
            <span className="label">Quem preenche</span>
            <div className="flex gap-2">
              <AudienceBtn active={section.audience === 'cliente'} onClick={() => setAudience('cliente')} icon={<User className="h-4 w-4" />}>
                Cliente
              </AudienceBtn>
              <AudienceBtn active={section.audience === 'profissional'} onClick={() => setAudience('profissional')} icon={<Stethoscope className="h-4 w-4" />}>
                Profissional
              </AudienceBtn>
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <button type="button" disabled={index === 0} onClick={() => onMove(-1)}
            className="rounded p-1 text-ink-muted hover:bg-bg disabled:opacity-30" title="Subir seção">
            <ChevronUp className="h-4 w-4" />
          </button>
          <button type="button" disabled={index === count - 1} onClick={() => onMove(1)}
            className="rounded p-1 text-ink-muted hover:bg-bg disabled:opacity-30" title="Descer seção">
            <ChevronDown className="h-4 w-4" />
          </button>
          <button type="button" onClick={onRemove}
            className="rounded p-1 text-ink-muted hover:bg-status-error-light hover:text-status-error" title="Remover seção">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {section.fields.map((field, i) => (
          <FieldEditor
            key={field.key}
            field={field}
            index={i}
            count={section.fields.length}
            onChange={(patch) => setField(i, patch)}
            onRemove={() => removeField(i)}
            onMove={(dir) => moveField(i, dir)}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={addField}
        className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
      >
        <Plus className="h-4 w-4" /> Adicionar pergunta
      </button>
    </Card>
  );
}

function AudienceBtn({ active, onClick, icon, children }: { active: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors',
        active ? 'border-primary bg-primary text-white' : 'border-divider text-ink-muted hover:bg-bg'
      )}
    >
      {icon}
      {children}
    </button>
  );
}
