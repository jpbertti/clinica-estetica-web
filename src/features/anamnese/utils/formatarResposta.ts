import type { BooleanDetailValue, FichaSchema, FieldDef, TableValue } from '../schema/types';

/** Resposta de um campo da ficha em texto corrido (impressão e histórico). */
export function formatarResposta(field: FieldDef, values: Record<string, unknown>): string {
  const v = values[field.key];
  switch (field.type) {
    case 'boolean':
      return v === true ? 'Sim' : v === false ? 'Não' : 'Não informado';
    case 'boolean_detail': {
      const bd = (v as BooleanDetailValue) ?? { sim: null };
      if (bd.sim == null) return 'Não informado';
      const det = values[field.detailKey ?? `${field.key}_detalhe`] as string | undefined;
      return bd.sim ? `Sim${det ? `: ${det}` : ''}` : 'Não';
    }
    case 'select': {
      const opt = field.options?.find((o) => o.value === v);
      return opt?.label ?? 'Não informado';
    }
    case 'multiselect':
    case 'checklist': {
      const arr = (v as string[]) ?? [];
      if (!arr.length) return 'Não informado';
      return arr
        .map((val) => field.options?.find((o) => o.value === val)?.label ?? val)
        .join(', ');
    }
    case 'table': {
      const data = (v as TableValue) ?? {};
      const parts: string[] = [];
      for (const row of field.rows ?? []) {
        const cells = (field.columns ?? [])
          .map((c) => {
            const cell = row.fixed?.[c.key] ?? data[row.key]?.[c.key] ?? '';
            return cell ? `${c.label}: ${cell}` : '';
          })
          .filter(Boolean)
          .join(' · ');
        if (cells) parts.push(`${row.label} (${cells})`);
      }
      return parts.length ? parts.join('; ') : 'Não informado';
    }
    default:
      return v == null || v === '' ? 'Não informado' : String(v);
  }
}

export interface MudancaResposta {
  campo: string;
  antes: string;
  depois: string;
}

/** Campos cuja resposta mudou de uma versão para a seguinte, na ordem da ficha. */
export function mudancasDaFicha(
  schema: FichaSchema,
  antes: Record<string, unknown>,
  depois: Record<string, unknown>,
): MudancaResposta[] {
  return schema.sections
    .flatMap((s) => s.fields)
    .map((f) => ({ campo: f.label, antes: formatarResposta(f, antes), depois: formatarResposta(f, depois) }))
    .filter((m) => m.antes !== m.depois);
}
