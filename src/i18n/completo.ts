/**
 * pt-BR inteiro (primeira carga + resto), só para os testes.
 * O app nunca importa este arquivo: o resto chega por import dinâmico.
 */
import { ptBRInicial } from './translations';
import ptBRResto from './pt-BR-resto';

export const ptBR = { ...ptBRInicial, ...ptBRResto };
