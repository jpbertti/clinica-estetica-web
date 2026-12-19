// Orçamento e plano de tratamento (item 11.2). A equipe lê pela RLS (o admin
// vê todos; a profissional, os dela) e escreve só pelas funções do banco. A
// cliente lê e responde pelo token (sem login) e vê os dela em meus_orcamentos.
// A configuração do lembrete (orcamentos_config) o admin grava direto.
import type { QueryData } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import {
  lerOrcamentoPublico,
  lerStatus,
  paraSalvar,
  type DescontoTipo,
  type EscolhaPagamento,
  type ItemRascunho,
  type OrcamentoPublico,
  type StatusOrcamento,
  type TipoItem,
} from '@/features/orcamentos/orcamentos';
import type { LinhaConversao } from '@/features/orcamentos/conversao';

const LISTA = `
  id, clinica_id, cliente_id, profissional_id, status, validade, total, sinal_percentual,
  token, enviado_em, respondido_em, criado_em, pagamento_escolha,
  cliente:perfis!orcamentos_cliente_id_fkey ( nome_completo, telefone ),
  profissional:perfis!orcamentos_profissional_id_fkey ( nome_completo ),
  itens:orcamento_itens ( tipo, entregue_em )
`;

const DETALHE = `
  *,
  cliente:perfis!orcamentos_cliente_id_fkey ( nome_completo, telefone, email ),
  profissional:perfis!orcamentos_profissional_id_fkey ( nome_completo ),
  itens:orcamento_itens ( * )
`;

const _lista = () => supabase.from('orcamentos').select(LISTA);
const _detalhe = () => supabase.from('orcamentos').select(DETALHE);
type LinhaLista = QueryData<ReturnType<typeof _lista>>[number];
type LinhaDetalhe = QueryData<ReturnType<typeof _detalhe>>[number];

export interface OrcamentoResumo {
  id: string;
  clienteId: string;
  clienteNome: string;
  clienteTelefone: string | null;
  profissionalId: string | null;
  profissionalNome: string | null;
  status: StatusOrcamento;
  validade: string;
  total: number;
  token: string;
  enviadoEm: string | null;
  respondidoEm: string | null;
  criadoEm: string;
  /** Produtos de orçamento aprovado ainda não entregues. */
  aEntregar: number;
}

export interface ItemOrcamento {
  id: string;
  ordem: number;
  tipo: TipoItem;
  refId: string | null;
  nome: string;
  quantidade: number;
  valorUnitario: number;
  valorBruto: number;
  valorFinal: number;
  servicos: { servicoId: string; nome: string; sessoes: number }[];
  entregueEm: string | null;
  vendaId: string | null;
  /** Parte do item já paga online (o plano é abatido primeiro). */
  valorPagoOnline: number;
}

export interface OrcamentoDetalhe extends OrcamentoResumo {
  clinicaId: string;
  clienteEmail: string | null;
  descontoTipo: DescontoTipo | null;
  descontoValor: number;
  subtotal: number;
  sinalPercentual: number | null;
  observacoes: string | null;
  notaInterna: string | null;
  aceiteNome: string | null;
  pagamentoEscolha: EscolhaPagamento | null;
  recusaMotivo: string | null;
  pacoteContratadoId: string | null;
  canceladoEm: string | null;
  origemId: string | null;
  itens: ItemOrcamento[];
}

export interface MeuOrcamento {
  id: string;
  token: string;
  clinicaNome: string;
  status: StatusOrcamento;
  total: number;
  validade: string;
  enviadoEm: string | null;
  respondidoEm: string | null;
}

const dia = (v: string | null | undefined) => String(v ?? '').slice(0, 10);
const tipo = (v: string): TipoItem => (v === 'pacote' || v === 'produto' ? v : 'servico');
const escolha = (v: string | null): EscolhaPagamento | null => (v === 'online' || v === 'clinica' ? v : null);

const resumo = (r: LinhaLista): OrcamentoResumo => {
  const status = lerStatus(r.status);
  return {
    id: r.id,
    clienteId: r.cliente_id,
    clienteNome: r.cliente?.nome_completo ?? '',
    clienteTelefone: r.cliente?.telefone ?? null,
    profissionalId: r.profissional_id,
    profissionalNome: r.profissional?.nome_completo ?? null,
    status,
    validade: dia(r.validade),
    total: Number(r.total),
    token: r.token,
    enviadoEm: r.enviado_em,
    respondidoEm: r.respondido_em,
    criadoEm: r.criado_em,
    aEntregar: status === 'aprovado' ? (r.itens ?? []).filter((i) => i.tipo === 'produto' && !i.entregue_em).length : 0,
  };
};

function lerServicos(j: unknown): ItemOrcamento['servicos'] {
  if (!Array.isArray(j)) return [];
  return j.flatMap((s) =>
    s && typeof s === 'object' && typeof (s as { servico_id?: unknown }).servico_id === 'string'
      ? [
          {
            servicoId: (s as { servico_id: string }).servico_id,
            nome: String((s as { nome?: unknown }).nome ?? ''),
            sessoes: Number((s as { sessoes?: unknown }).sessoes ?? 0),
          },
        ]
      : [],
  );
}

const detalhe = (r: LinhaDetalhe): OrcamentoDetalhe => {
  const itens = [...(r.itens ?? [])]
    .sort((a, b) => a.ordem - b.ordem)
    .map<ItemOrcamento>((i) => ({
      id: i.id,
      ordem: i.ordem,
      tipo: tipo(i.tipo),
      refId: i.servico_id ?? i.pacote_id ?? i.produto_id,
      nome: i.nome,
      quantidade: i.quantidade,
      valorUnitario: Number(i.valor_unitario),
      valorBruto: Number(i.valor_bruto),
      valorFinal: Number(i.valor_final),
      servicos: lerServicos(i.servicos),
      entregueEm: i.entregue_em,
      vendaId: i.venda_id,
      valorPagoOnline: Number(i.valor_pago_online ?? 0),
    }));
  const status = lerStatus(r.status);
  return {
    id: r.id,
    clinicaId: r.clinica_id,
    clienteId: r.cliente_id,
    clienteNome: r.cliente?.nome_completo ?? '',
    clienteTelefone: r.cliente?.telefone ?? null,
    clienteEmail: r.cliente?.email ?? null,
    profissionalId: r.profissional_id,
    profissionalNome: r.profissional?.nome_completo ?? null,
    status,
    validade: dia(r.validade),
    total: Number(r.total),
    subtotal: Number(r.subtotal),
    descontoTipo: r.desconto_tipo === 'valor' || r.desconto_tipo === 'percentual' ? r.desconto_tipo : null,
    descontoValor: Number(r.desconto_valor),
    sinalPercentual: r.sinal_percentual,
    observacoes: r.observacoes,
    notaInterna: r.nota_interna,
    token: r.token,
    enviadoEm: r.enviado_em,
    respondidoEm: r.respondido_em,
    criadoEm: r.criado_em,
    aceiteNome: r.aceite_nome,
    pagamentoEscolha: escolha(r.pagamento_escolha),
    recusaMotivo: r.recusa_motivo,
    pacoteContratadoId: r.pacote_contratado_id,
    canceladoEm: r.cancelado_em,
    origemId: r.origem_id,
    aEntregar: status === 'aprovado' ? itens.filter((i) => i.tipo === 'produto' && !i.entregueEm).length : 0,
    itens,
  };
};

export interface DadosOrcamento {
  id: string | null;
  clinicaId: string;
  clienteId: string;
  profissionalId: string | null;
  itens: ItemRascunho[];
  descontoTipo: DescontoTipo | null;
  descontoValor: number | null;
  validade: string;
  sinalPercentual: number | null;
  observacoes: string;
  notaInterna: string;
}

export const orcamentosRepo = {
  /** Os que esperam a cliente (cartão do Início): a conta fica em resumoAbertos. */
  async abertos(clinicaId: string): Promise<{ status: StatusOrcamento; total: number; validade: string }[]> {
    const data = await unwrap(
      supabase
        .from('orcamentos')
        .select('status, total, validade')
        .eq('clinica_id', clinicaId)
        .in('status', ['enviado', 'aguardando_pagamento'])
        .limit(1000),
    );
    return (data ?? []).map((r) => ({ status: lerStatus(r.status), total: Number(r.total), validade: dia(r.validade) }));
  },

  /** Enviados no período (relatório de conversão): a conta fica em resumoConversao. */
  async enviadosNoPeriodo(clinicaId: string, inicio: Date, fim: Date): Promise<LinhaConversao[]> {
    const data = await unwrap(
      supabase
        .from('orcamentos')
        .select('status, total, profissional_id, profissional:perfis!orcamentos_profissional_id_fkey ( nome_completo )')
        .eq('clinica_id', clinicaId)
        .gte('enviado_em', inicio.toISOString())
        .lte('enviado_em', fim.toISOString())
        .limit(5000),
    );
    return (data ?? []).map((r) => ({
      status: lerStatus(r.status),
      total: Number(r.total),
      profissionalId: r.profissional_id,
      profissionalNome: r.profissional?.nome_completo ?? null,
    }));
  },

  /** O lembrete automático 2 dias antes de vencer (ligado se a clínica nunca mexeu). */
  async lembreteAtivo(clinicaId: string): Promise<boolean> {
    const data = await unwrap(
      supabase.from('orcamentos_config').select('lembrete_ativo').eq('clinica_id', clinicaId).maybeSingle(),
    );
    return data?.lembrete_ativo ?? true;
  },

  async salvarLembrete(clinicaId: string, ativo: boolean): Promise<void> {
    await unwrap(
      supabase
        .from('orcamentos_config')
        .upsert(
          { clinica_id: clinicaId, lembrete_ativo: ativo, atualizado_em: new Date().toISOString() },
          { onConflict: 'clinica_id' },
        ),
    );
  },

  /** Os orçamentos que o usuário pode ver na clínica (os mais novos primeiro). */
  async listar(clinicaId: string): Promise<OrcamentoResumo[]> {
    const data = await unwrap(
      _lista().eq('clinica_id', clinicaId).order('criado_em', { ascending: false }).limit(500),
    );
    return (data ?? []).map(resumo);
  },

  async daCliente(clinicaId: string, clienteId: string): Promise<OrcamentoResumo[]> {
    const data = await unwrap(
      _lista().eq('clinica_id', clinicaId).eq('cliente_id', clienteId).order('criado_em', { ascending: false }),
    );
    return (data ?? []).map(resumo);
  },

  async obter(id: string): Promise<OrcamentoDetalhe | null> {
    const data = await unwrap(_detalhe().eq('id', id).maybeSingle());
    return data ? detalhe(data) : null;
  },

  /** Cria (id nulo) ou troca o rascunho. Devolve o id. */
  async salvar(d: DadosOrcamento): Promise<string> {
    return unwrap(
      supabase.rpc('salvar_orcamento', {
        p_id: d.id,
        p_clinica: d.clinicaId,
        p_cliente: d.clienteId,
        p_profissional: d.profissionalId ?? undefined,
        p_itens: paraSalvar(d.itens),
        p_desconto_tipo: d.descontoTipo && (d.descontoValor ?? 0) > 0 ? d.descontoTipo : undefined,
        p_desconto_valor: d.descontoTipo ? (d.descontoValor ?? 0) : 0,
        p_validade: d.validade,
        p_sinal_percentual: d.sinalPercentual ?? undefined,
        p_observacoes: d.observacoes.trim() || undefined,
        p_nota_interna: d.notaInterna.trim() || undefined,
      }),
    );
  },

  /** Envia (ou manda de novo) e devolve o token do link. */
  async enviar(id: string): Promise<string> {
    return unwrap(supabase.rpc('enviar_orcamento', { p_id: id }));
  },

  async cancelar(id: string): Promise<void> {
    await unwrap(supabase.rpc('cancelar_orcamento', { p_id: id }));
  },

  /** Rascunho novo com os mesmos itens; devolve o id dele. */
  async duplicar(id: string): Promise<string> {
    return unwrap(supabase.rpc('duplicar_orcamento', { p_id: id }));
  },

  /**
   * Entrega o produto: a venda entra no caixa aberto pelo valor do orçamento
   * (pago em parte online, só o restante). Todo pago online, sem forma nem
   * caixa: só baixa o estoque e conta a comissão.
   */
  async entregar(itemId: string, forma: string | null, parcelas = 1): Promise<void> {
    await unwrap(
      supabase.rpc('entregar_produto_orcamento', {
        p_item: itemId,
        // Nulo só quando o item já está todo pago online (o banco confere).
        p_forma: forma as string,
        p_parcelas: parcelas,
      }),
    );
  },

  // ── A cliente ──────────────────────────────────────────────────────────

  async porToken(token: string): Promise<OrcamentoPublico | null> {
    const data = await unwrap(supabase.rpc('orcamento_por_token', { p_token: token }));
    return lerOrcamentoPublico(data);
  },

  async responder(
    token: string,
    r: { aprovar: true; nome: string; pagamento: EscolhaPagamento | null } | { aprovar: false; motivo: string },
  ): Promise<StatusOrcamento> {
    const status = await unwrap(
      supabase.rpc(
        'responder_orcamento',
        r.aprovar
          ? { p_token: token, p_aprovar: true, p_nome: r.nome.trim(), p_pagamento: r.pagamento ?? undefined }
          : { p_token: token, p_aprovar: false, p_motivo: r.motivo.trim() || undefined },
      ),
    );
    return lerStatus(status);
  },

  async meus(): Promise<MeuOrcamento[]> {
    const data = await unwrap(supabase.rpc('meus_orcamentos'));
    return (data ?? []).map((r) => ({
      id: r.id,
      token: r.token,
      clinicaNome: r.clinica_nome,
      status: lerStatus(r.status),
      total: Number(r.total),
      validade: dia(r.validade),
      enviadoEm: r.enviado_em,
      respondidoEm: r.respondido_em,
    }));
  },
};
