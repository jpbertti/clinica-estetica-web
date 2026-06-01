import type { FichaSchema, FichaTipo } from './types';
import { FICHA_FACIAL } from './facial';
import { FICHA_CORPORAL } from './corporal';

export * from './types';

export const SCHEMAS: Record<FichaTipo, FichaSchema> = {
  facial: FICHA_FACIAL,
  corporal: FICHA_CORPORAL,
};

export function getSchema(tipo: FichaTipo): FichaSchema {
  return SCHEMAS[tipo];
}

export const FICHA_TIPO_LABEL: Record<FichaTipo, string> = {
  facial: 'Facial',
  corporal: 'Corporal',
};
