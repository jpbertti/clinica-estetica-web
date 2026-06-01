// Separa/mescla as respostas por audience (cliente vs profissional) a partir do
// schema. O banco guarda dois JSONB (respostas_cliente, respostas_profissional);
// na UI trabalhamos com um único mapa de valores e usamos estas funções na
// fronteira (load/save).

import type { FichaAudience, FichaSchema } from '../schema/types';

/** Conjunto de chaves (incluindo detailKey) que pertencem a uma audience. */
function keysFor(schema: FichaSchema, audience: FichaAudience): Set<string> {
  const keys = new Set<string>();
  for (const section of schema.sections) {
    if (section.audience !== audience) continue;
    for (const field of section.fields) {
      keys.add(field.key);
      if (field.type === 'boolean_detail') {
        keys.add(field.detailKey ?? `${field.key}_detalhe`);
      }
    }
  }
  return keys;
}

/** Junta os dois blobs num único mapa de valores para a UI. */
export function mergeRespostas(
  cliente: Record<string, unknown>,
  profissional: Record<string, unknown>
): Record<string, unknown> {
  return { ...cliente, ...profissional };
}

/** Divide o mapa da UI nos dois blobs conforme a audience de cada seção. */
export function splitRespostas(
  schema: FichaSchema,
  values: Record<string, unknown>
): { cliente: Record<string, unknown>; profissional: Record<string, unknown> } {
  const clienteKeys = keysFor(schema, 'cliente');
  const cliente: Record<string, unknown> = {};
  const profissional: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) {
    if (clienteKeys.has(k)) cliente[k] = v;
    else profissional[k] = v;
  }
  return { cliente, profissional };
}
