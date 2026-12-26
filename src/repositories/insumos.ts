// Estoque de insumos (item 11.4). Quem é da clínica lê os insumos, os lotes e
// as receitas pela RLS; o histórico de movimentos pede a permissão Estoque.
// Toda escrita passa pelas funções do banco (salvar_insumo,
// registrar_entrada_insumo, ajustar_estoque_insumo...), que conferem a
// permissão, o saldo do lote e a validade.
import type { QueryData } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import {
  lerMotivo,
  lerNumero,
  lerTipoMovimento,
  lerUnidade,
  type InsumoResumo,
  type MotivoAjuste,
  type RascunhoEntrada,
  type RascunhoInsumo,
  type TipoMovimento,
  type UnidadeInsumo,
} from '@/features/insumos/insumos';
import type { LinhaMargemBanco } from '@/features/insumos/margem';

const LOTES = 'id, insumo_id, lote, validade, quantidade_inicial, saldo, custo_unitario, fornecedor, sem_lote, criado_em';
const MOVIMENTOS = `
  id, tipo, quantidade, custo_unitario, motivo, observacao, criado_em, lote_id, agendamento_id,
  lote:insumo_lotes!insumo_movimentos_lote_id_fkey ( lote, sem_lote ),
  agendamento:agendamentos!insumo_movimentos_agendamento_id_fkey ( data_hora, servico:servicos ( nome ) ),
  criador:perfis!insumo_movimentos_criado_por_fkey ( nome_completo )
`;

const _lotes = () => supabase.from('insumo_lotes').select(LOTES);
const _movimentos = () => supabase.from('insumo_movimentos').select(MOVIMENTOS);
type LinhaLote = QueryData<ReturnType<typeof _lotes>>[number];
type LinhaMovimento = QueryData<ReturnType<typeof _movimentos>>[number];

export interface Insumo {
  id: string;
  clinicaId: string;
  nome: string;
  unidade: UnidadeInsumo;
  embalagem: string | null;
  conteudoEmbalagem: number;
  estoqueMinimo: number;
  ativo: boolean;
}

export interface LoteInsumo {
  id: string;
  insumoId: string;
  lote: string | null;
  validade: string | null;
  quantidadeInicial: number;
  saldo: number;
  custoUnitario: number;
  fornecedor: string | null;
  semLote: boolean;
  criadoEm: string;
}

export interface MovimentoInsumo {
  id: string;
  tipo: TipoMovimento;
  quantidade: number;
  custoUnitario: number;
  motivo: MotivoAjuste | null;
  observacao: string | null;
  criadoEm: string;
  loteId: string;
  lote: string | null;
  semLote: boolean;
  agendamentoId: string | null;
  dataAtendimento: string | null;
  servicoNome: string | null;
  criadoPorNome: string | null;
}

export interface ItemReceitaSalvo {
  insumoId: string;
  quantidade: number;
}

const paraLote = (l: LinhaLote): LoteInsumo => ({
  id: l.id,
  insumoId: l.insumo_id,
  lote: l.lote,
  validade: l.validade,
  quantidadeInicial: Number(l.quantidade_inicial),
  saldo: Number(l.saldo),
  custoUnitario: Number(l.custo_unitario),
  fornecedor: l.fornecedor,
  semLote: l.sem_lote,
  criadoEm: l.criado_em,
});

const paraMovimento = (m: LinhaMovimento): MovimentoInsumo => ({
  id: m.id,
  tipo: lerTipoMovimento(m.tipo),
  quantidade: Number(m.quantidade),
  custoUnitario: Number(m.custo_unitario),
  motivo: lerMotivo(m.motivo),
  observacao: m.observacao,
  criadoEm: m.criado_em,
  loteId: m.lote_id,
  lote: m.lote?.lote ?? null,
  semLote: !!m.lote?.sem_lote,
  agendamentoId: m.agendamento_id,
  dataAtendimento: m.agendamento?.data_hora ?? null,
  servicoNome: m.agendamento?.servico?.nome ?? null,
  criadoPorNome: m.criador?.nome_completo ?? null,
});

/** Lote com saldo (ou o "sem lote" em falta) primeiro, pela validade; depois os vazios, do mais novo. */
function ordenarLotes(lotes: LoteInsumo[]): LoteInsumo[] {
  const ativo = (l: LoteInsumo) => l.saldo !== 0;
  return [...lotes].sort((a, b) => {
    if (ativo(a) !== ativo(b)) return ativo(a) ? -1 : 1;
    if (ativo(a)) {
      if (a.semLote !== b.semLote) return a.semLote ? -1 : 1;
      const va = a.validade ?? '9999-12-31';
      const vb = b.validade ?? '9999-12-31';
      if (va !== vb) return va < vb ? -1 : 1;
      return a.criadoEm < b.criadoEm ? -1 : 1;
    }
    return a.criadoEm > b.criadoEm ? -1 : 1;
  });
}

export const insumosRepo = {
  async listar(clinicaId: string): Promise<InsumoResumo[]> {
    const rows = await unwrap(supabase.rpc('insumos_da_clinica', { p_clinica: clinicaId }));
    return (rows ?? []).map((r) => ({
      id: r.id,
      nome: r.nome,
      unidade: lerUnidade(r.unidade),
      embalagem: r.embalagem,
      conteudoEmbalagem: Number(r.conteudo_embalagem),
      estoqueMinimo: Number(r.estoque_minimo),
      ativo: r.ativo,
      saldo: Number(r.saldo),
      custoAtual: Number(r.custo_atual),
      proximaValidade: r.proxima_validade,
      lotesVencendo: Number(r.lotes_vencendo),
      lotesVencidos: Number(r.lotes_vencidos),
      baixo: r.baixo,
    }));
  },

  async obter(id: string): Promise<Insumo | null> {
    const r = await unwrap(
      supabase
        .from('insumos')
        .select('id, clinica_id, nome, unidade, embalagem, conteudo_embalagem, estoque_minimo, ativo')
        .eq('id', id)
        .maybeSingle(),
    );
    if (!r) return null;
    return {
      id: r.id,
      clinicaId: r.clinica_id,
      nome: r.nome,
      unidade: lerUnidade(r.unidade),
      embalagem: r.embalagem,
      conteudoEmbalagem: Number(r.conteudo_embalagem),
      estoqueMinimo: Number(r.estoque_minimo),
      ativo: r.ativo,
    };
  },

  async lotes(insumoId: string): Promise<LoteInsumo[]> {
    const rows = await unwrap(_lotes().eq('insumo_id', insumoId));
    return ordenarLotes((rows ?? []).map(paraLote));
  },

  /** Lotes de verdade (sem o "sem lote") de todos os insumos da clínica, para escolher na evolução. */
  async lotesDaClinica(clinicaId: string): Promise<LoteInsumo[]> {
    const rows = await unwrap(_lotes().eq('clinica_id', clinicaId).eq('sem_lote', false));
    return ordenarLotes((rows ?? []).map(paraLote));
  },

  /** Os últimos movimentos do insumo (pede a permissão Estoque; sem ela a RLS devolve vazio). */
  async movimentos(insumoId: string, limite = 100): Promise<MovimentoInsumo[]> {
    const rows = await unwrap(_movimentos().eq('insumo_id', insumoId).order('criado_em', { ascending: false }).limit(limite));
    return (rows ?? []).map(paraMovimento);
  },

  async salvar(clinicaId: string, id: string | null, r: RascunhoInsumo): Promise<string> {
    const embalagem = r.embalagem.trim();
    return unwrap(
      supabase.rpc('salvar_insumo', {
        p_clinica: clinicaId,
        p_id: id,
        p_nome: r.nome.trim(),
        p_unidade: r.unidade,
        p_embalagem: embalagem || undefined,
        p_conteudo: lerNumero(r.conteudo) ?? 1,
        p_minimo: r.minimo.trim() ? (lerNumero(r.minimo) ?? 0) : 0,
        p_ativo: r.ativo,
      }),
    );
  },

  async excluir(id: string): Promise<void> {
    await unwrap(supabase.rpc('excluir_insumo', { p_id: id }));
  },

  async registrarEntrada(insumoId: string, r: RascunhoEntrada): Promise<string> {
    return unwrap(
      supabase.rpc('registrar_entrada_insumo', {
        p_insumo: insumoId,
        p_embalagens: lerNumero(r.embalagens) ?? 0,
        p_valor_total: r.valorTotal ?? 0,
        p_lote: r.lote.trim() || undefined,
        p_validade: r.validade || undefined,
        p_fornecedor: r.fornecedor.trim() || undefined,
        ...(r.lancar ? { p_lancar_financeiro: true, p_vencimento: r.vencimento || undefined } : {}),
      }),
    );
  },

  async excluirEntrada(loteId: string): Promise<void> {
    await unwrap(supabase.rpc('excluir_entrada_insumo', { p_lote: loteId }));
  },

  async ajustar(loteId: string, quantidade: number, motivo: MotivoAjuste, observacao: string): Promise<void> {
    await unwrap(
      supabase.rpc('ajustar_estoque_insumo', {
        p_lote: loteId,
        p_quantidade: quantidade,
        p_motivo: motivo,
        p_observacao: observacao.trim() || undefined,
      }),
    );
  },

  /** Margem por procedimento no período (AAAA-MM-DD, até 366 dias; pede a permissão Financeiro). */
  async margem(clinicaId: string, de: string, ate: string): Promise<LinhaMargemBanco[]> {
    const rows = await unwrap(supabase.rpc('margem_procedimentos', { p_clinica: clinicaId, p_de: de, p_ate: ate }));
    return (rows ?? []).map((r) => ({
      servicoId: r.servico_id,
      servicoNome: r.servico_nome,
      atendimentos: Number(r.atendimentos),
      receita: Number(r.receita),
      recebido: Number(r.recebido ?? 0),
      custoInsumos: Number(r.custo_insumos),
      comissao: Number(r.comissao),
    }));
  },

  async receita(servicoId: string): Promise<ItemReceitaSalvo[]> {
    const rows = await unwrap(supabase.from('servico_insumos').select('insumo_id, quantidade').eq('servico_id', servicoId));
    return (rows ?? []).map((r) => ({ insumoId: r.insumo_id, quantidade: Number(r.quantidade) }));
  },

  async salvarReceita(servicoId: string, itens: { insumo_id: string; quantidade: number }[]): Promise<void> {
    await unwrap(supabase.rpc('salvar_receita_servico', { p_servico: servicoId, p_itens: itens }));
  },
};
