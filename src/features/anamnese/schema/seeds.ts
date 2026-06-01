// Modelos-semente. Os schemas Facial e Corporal originais servem como base para
// "criar modelos padrão" numa clínica — a partir daí viram modelos editáveis no banco.

import type { FichaSchema } from './types';
import { FICHA_FACIAL } from './facial';
import { FICHA_CORPORAL } from './corporal';

export interface ModeloSeed {
  nome: string;
  descricao: string;
  schema: FichaSchema;
}

export const MODELOS_SEED: ModeloSeed[] = [
  { nome: 'Facial', descricao: 'Ficha de avaliação facial', schema: FICHA_FACIAL },
  { nome: 'Corporal', descricao: 'Ficha de avaliação corporal', schema: FICHA_CORPORAL },
];
