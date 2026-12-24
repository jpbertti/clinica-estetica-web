import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Stethoscope, Trash2, User } from 'lucide-react';
import type { FichaAudience, FieldDef, SectionDef } from '../schema/types';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { FieldEditor } from './FieldEditor';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');

interface Props {
  section: SectionDef;
  index: number;
  count: number;
  onChange: (patch: Partial<SectionDef>) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
  makeFieldKey: (label: string) => string;
  /** Começa aberta? (seções novas e vazias abrem; as que já têm perguntas ficam fechadas). */
  defaultOpen?: boolean;
}

/** Uma seção do modelo de ficha: cabeçalho que abre e fecha, título, quem preenche e as perguntas. */
export function SectionEditor({ section, index, count, onChange, onRemove, onMove, makeFieldKey, defaultOpen }: Props) {
  const [aberta, setAberta] = useState(defaultOpen ?? section.fields.length === 0);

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

  const n = section.fields.length;
  const quem = section.audience === 'cliente' ? 'Cliente preenche' : 'Profissional preenche';

  return (
    <article className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
      <div className="flex items-center gap-1 pr-2">
        <button
          type="button"
          onClick={() => setAberta((v) => !v)}
          aria-expanded={aberta}
          className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left transition-colors duration-fast hover:bg-bg focus-visible:bg-bg focus-visible:outline-none"
        >
          <span className="min-w-0 flex-1">
            <span className="eyebrow-sm block">Seção {index + 1}</span>
            <span className="block truncate font-display text-lg font-bold leading-snug text-primary">{section.title || 'Sem título'}</span>
            <span className="block text-sm text-ink-muted">
              {n === 1 ? '1 pergunta' : `${n} perguntas`} · {quem}
            </span>
          </span>
          <ChevronDown className={cn('h-5 w-5 shrink-0 text-accent transition-transform duration-fast', aberta && 'rotate-180')} />
        </button>
        <button type="button" disabled={index === 0} onClick={() => onMove(-1)}
          className="icon-btn disabled:opacity-30" aria-label="Subir seção" title="Subir seção">
          <ArrowUp className="h-5 w-5" />
        </button>
        <button type="button" disabled={index === count - 1} onClick={() => onMove(1)}
          className="icon-btn disabled:opacity-30" aria-label="Descer seção" title="Descer seção">
          <ArrowDown className="h-5 w-5" />
        </button>
        <button type="button" onClick={onRemove}
          className="icon-btn text-status-error hover:text-status-error" aria-label="Remover seção" title="Remover seção">
          <Trash2 className="h-5 w-5" />
        </button>
      </div>

      {aberta && (
        <div className="flex flex-col gap-4 border-t border-divider p-4">
          <Input label="Título da seção" value={section.title} onChange={(e) => onChange({ title: e.target.value })} />
          <div>
            <span className="label">Quem preenche</span>
            <GrupoDeslizante valor={section.audience} className="flex flex-wrap gap-2">
              <AudienceBtn active={section.audience === 'cliente'} onClick={() => setAudience('cliente')} icon={<User className="h-4 w-4" />}>
                Cliente
              </AudienceBtn>
              <AudienceBtn active={section.audience === 'profissional'} onClick={() => setAudience('profissional')} icon={<Stethoscope className="h-4 w-4" />}>
                Profissional
              </AudienceBtn>
            </GrupoDeslizante>
          </div>

          {n > 0 && (
            <ul className="divide-y divide-divider overflow-hidden rounded-xl border border-divider">
              {section.fields.map((field, i) => (
                <FieldEditor
                  key={field.key}
                  field={field}
                  index={i}
                  count={n}
                  onChange={(patch) => setField(i, patch)}
                  onRemove={() => removeField(i)}
                  onMove={(dir) => moveField(i, dir)}
                />
              ))}
            </ul>
          )}

          <div>
            <Button variant="outline" size="sm" leftIcon={<Adicionar />} onClick={addField}>
              Adicionar pergunta
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}

function AudienceBtn({ active, onClick, icon, children }: { active: boolean; onClick: () => void; icon: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'press inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors',
        active ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card text-ink hover:border-primary/40'
      )}
    >
      <span className="relative inline-flex items-center gap-2">
        {icon}
        {children}
      </span>
    </button>
  );
}
