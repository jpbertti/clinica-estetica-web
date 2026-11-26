import type { FichaAudience, FichaSchema, FieldDef } from '../schema/types';
import { SectionCard } from './SectionCard';
import { FieldRenderer } from './FieldRenderer';

interface Props {
  schema: FichaSchema;
  values: Record<string, unknown>;
  setField: (key: string, value: unknown) => void;
  /** Audiences que o usuário atual pode editar. Vazio = tudo somente leitura. */
  editableAudiences: Set<FichaAudience>;
}

const detailKeyOf = (f: FieldDef) => f.detailKey ?? `${f.key}_detalhe`;

export function AnamneseForm({ schema, values, setField, editableAudiences }: Props) {
  const visible = (f: FieldDef): boolean => {
    if (!f.showIf) return true;
    const cur = values[f.showIf.key];
    return Array.isArray(cur) ? cur.includes(f.showIf.equals) : cur === f.showIf.equals;
  };

  // Tudo em leitura (ficha só sendo consultada)? Então o cadeado em cada seção é ruído.
  const leituraTotal = editableAudiences.size === 0;

  return (
    <div className="flex flex-col gap-4">
      {schema.sections.map((section) => {
        const readOnly = !editableAudiences.has(section.audience);
        return (
          <SectionCard key={section.key} section={section} locked={readOnly && !leituraTotal}>
            <div className="grid gap-4 md:grid-cols-2">
              {section.fields.filter(visible).map((field) => (
                <div key={field.key} className={field.fullWidth ? 'md:col-span-2' : ''}>
                  <FieldRenderer
                    field={field}
                    value={values[field.key]}
                    detailValue={values[detailKeyOf(field)]}
                    readOnly={readOnly}
                    onChange={(v) => setField(field.key, v)}
                    onDetailChange={(v) => setField(detailKeyOf(field), v)}
                  />
                </div>
              ))}
            </div>
          </SectionCard>
        );
      })}
    </div>
  );
}
