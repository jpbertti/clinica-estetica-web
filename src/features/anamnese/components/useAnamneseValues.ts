import { useCallback, useState } from 'react';
import type { FichaSchema } from '../schema/types';
import { compute } from '../utils/computed';

/** Lista de campos computed do schema (key + computeId + dependsOn). */
function computedFields(schema: FichaSchema) {
  const out: { key: string; computeId: string; dependsOn: string[] }[] = [];
  for (const section of schema.sections) {
    for (const f of section.fields) {
      if (f.type === 'computed' && f.computeId) {
        out.push({ key: f.key, computeId: f.computeId, dependsOn: f.dependsOn ?? [] });
      }
    }
  }
  return out;
}

/** Recalcula todos os campos computed cujas dependências mudaram. */
function recompute(schema: FichaSchema, values: Record<string, unknown>): Record<string, unknown> {
  const next = { ...values };
  for (const cf of computedFields(schema)) {
    next[cf.key] = compute(cf.computeId, next);
  }
  return next;
}

export function useAnamneseValues(schema: FichaSchema, initial: Record<string, unknown>) {
  const [values, setValues] = useState<Record<string, unknown>>(() => recompute(schema, initial));

  const setField = useCallback(
    (key: string, val: unknown) => {
      setValues((prev) => recompute(schema, { ...prev, [key]: val }));
    },
    [schema]
  );

  const reset = useCallback(
    (next: Record<string, unknown>) => setValues(recompute(schema, next)),
    [schema]
  );

  return { values, setField, reset };
}
