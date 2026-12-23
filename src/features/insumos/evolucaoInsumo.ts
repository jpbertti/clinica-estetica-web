// O que muda no produto da evolução ao escolher o insumo ou o lote (11.4).
import type { ProdutoEvolucao } from '@/features/evolucao/evolucao';
import type { LoteInsumo } from '@/repositories/insumos';
import type { InsumoResumo } from './insumos';

export function mudancaDoInsumo(insumo: InsumoResumo | undefined): Partial<ProdutoEvolucao> {
  if (!insumo) return { insumoId: '', loteId: '' };
  return { insumoId: insumo.id, loteId: '', produto: insumo.nome, unidade: insumo.unidade, lote: '', validade: '' };
}

export function mudancaDoLote(lote: LoteInsumo | undefined): Partial<ProdutoEvolucao> {
  if (!lote) return { loteId: '', lote: '', validade: '' };
  return { loteId: lote.id, lote: lote.lote ?? '', validade: lote.validade ?? '' };
}
