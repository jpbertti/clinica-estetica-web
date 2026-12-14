import { ptBRInicial, type Dict } from './translations';

/**
 * O pt-BR em uso: começa com as chaves das telas leves e ganha o resto quando
 * `pt-BR-resto.ts` chega (auditoria 12/12, 10.25). Fica fora do index.ts para o
 * setup dos testes juntar o resto sem importar o store (e sem furar os vi.mock).
 */
export const ptBR = { atual: ptBRInicial as Dict, completo: false };

export function juntarResto(resto: Dict): void {
  ptBR.atual = { ...ptBRInicial, ...resto };
  ptBR.completo = true;
}
