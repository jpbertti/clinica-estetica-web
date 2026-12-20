// Link de pagamento avulso (item 14.3). A equipe lê pela RLS (Financeiro vê
// todos; os outros, os que criaram ou de que são a responsável) e escreve só
// pelas funções do banco. Quem paga abre pelo token, sem login, e paga pela
// Edge Function pública pagar-cobranca.
import type { QueryData } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import { linkPagamentoSeguro } from '@/utils/linkPagamento';
import {
  itensParaSalvar,
  lerLinkPublico,
  lerStatusLink,
  lerTipoItem,
  type ItemRascunhoLink,
  type LinkPublico,
  type StatusLink,
  type TipoItemLink,
} from '@/features/linksPagamento/linksPagamento';

const LISTA = `
  id, clinica_id, cliente_id, nome, telefone, profissional_id, status, validade, total, token,
  criado_em, pago_em,
  profissional:perfis!cobrancas_avulsas_profissional_id_fkey ( nome_completo ),
  itens:cobranca_avulsa_itens ( tipo, entregue_em )
`;

const DETALHE = `
  *,
  profissional:perfis!cobrancas_avulsas_profissional_id_fkey ( nome_completo ),
  criador:perfis!cobrancas_avulsas_criado_por_fkey ( nome_completo ),
  itens:cobranca_avulsa_itens ( * ),
  transacao:pagamentos_transacoes!cobrancas_avulsas_transacao_id_fkey ( metodo, parcelas, valor, mensagem, aplicacao )
`;

const _lista = () => supabase.from('cobrancas_avulsas').select(LISTA);
const _detalhe = () => supabase.from('cobrancas_avulsas').select(DETALHE);
type LinhaLista = QueryData<ReturnType<typeof _lista>>[number];
type LinhaDetalhe = QueryData<ReturnType<typeof _detalhe>>[number];

export interface LinkResumo {
  id: string;
  clienteId: string | null;
  nome: string;
  telefone: string | null;
  profissionalNome: string | null;
  /** Como está no banco: a tela soma a data (aberta com validade passada = vencida). */
  status: StatusLink;
  validade: string;
  total: number;
  token: string;
  criadoEm: string;
  pagoEm: string | null;
  /** Produtos de link pago ainda não entregues. */
  aEntregar: number;
}

export interface ItemLink {
  id: string;
  tipo: TipoItemLink;
  agendamentoId: string | null;
  produtoId: string | null;
  nome: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
  valorPago: number;
  entregueEm: string | null;
}

export interface LinkDetalhe extends LinkResumo {
  clinicaId: string;
  profissionalId: string | null;
  criadoPorNome: string | null;
  aceitaPix: boolean;
  aceitaCartao: boolean;
  parcelasMax: number;
  observacoes: string | null;
  canceladoEm: string | null;
  pagamento: { metodo: string; parcelas: number; valor: number; mensagem: string | null; devolver: number } | null;
  itens: ItemLink[];
}

/** Agendamento da cliente que ainda pode entrar num link (marcado, sem pacote, com valor a pagar). */
export interface AgendamentoEmAberto {
  id: string;
  dataHora: string;
  servicoNome: string;
  aPagar: number;
}

export interface DadosLink {
  clinicaId: string;
  clienteId: string | null;
  nome: string;
  telefone: string;
  profissionalId: string | null;
  itens: ItemRascunhoLink[];
  aceitaPix: boolean;
  aceitaCartao: boolean;
  parcelasMax: number;
  validade: string;
  observacoes: string;
}

export type RespostaPagar = {
  ok: boolean;
  code?: string;
  message?: string;
  status?: 'pendente' | 'confirmado';
  transacaoId?: string;
  pix?: { payload: string; qrBase64: string };
  linkPagamento?: string;
};

const dia = (v: string | null | undefined) => String(v ?? '').slice(0, 10);

const resumo = (r: LinhaLista): LinkResumo => {
  const status = lerStatusLink(r.status);
  return {
    id: r.id,
    clienteId: r.cliente_id,
    nome: r.nome,
    telefone: r.telefone,
    profissionalNome: r.profissional?.nome_completo ?? null,
    status,
    validade: dia(r.validade),
    total: Number(r.total),
    token: r.token,
    criadoEm: r.criado_em,
    pagoEm: r.pago_em,
    aEntregar: status === 'paga' ? (r.itens ?? []).filter((i) => i.tipo === 'produto' && !i.entregue_em).length : 0,
  };
};

function devolverDe(aplicacao: unknown): number {
  if (!aplicacao || typeof aplicacao !== 'object') return 0;
  const v = Number((aplicacao as { devolver?: unknown }).devolver ?? 0);
  return Number.isFinite(v) ? v : 0;
}

const detalhe = (r: LinhaDetalhe): LinkDetalhe => {
  const itens = [...(r.itens ?? [])]
    .sort((a, b) => a.ordem - b.ordem)
    .map<ItemLink>((i) => ({
      id: i.id,
      tipo: lerTipoItem(i.tipo),
      agendamentoId: i.agendamento_id,
      produtoId: i.produto_id,
      nome: i.nome,
      quantidade: i.quantidade,
      valorUnitario: Number(i.valor_unitario),
      valorTotal: Number(i.valor_total),
      valorPago: Number(i.valor_pago ?? 0),
      entregueEm: i.entregue_em,
    }));
  const status = lerStatusLink(r.status);
  const tx = r.transacao;
  return {
    id: r.id,
    clinicaId: r.clinica_id,
    clienteId: r.cliente_id,
    nome: r.nome,
    telefone: r.telefone,
    profissionalId: r.profissional_id,
    profissionalNome: r.profissional?.nome_completo ?? null,
    criadoPorNome: r.criador?.nome_completo ?? null,
    status,
    validade: dia(r.validade),
    total: Number(r.total),
    token: r.token,
    criadoEm: r.criado_em,
    pagoEm: r.pago_em,
    canceladoEm: r.cancelado_em,
    aceitaPix: r.aceita_pix,
    aceitaCartao: r.aceita_cartao,
    parcelasMax: r.parcelas_max,
    observacoes: r.observacoes,
    pagamento: tx
      ? {
          metodo: tx.metodo,
          parcelas: Number(tx.parcelas ?? 1),
          valor: Number(tx.valor),
          mensagem: tx.mensagem,
          devolver: devolverDe(tx.aplicacao),
        }
      : null,
    aEntregar: status === 'paga' ? itens.filter((i) => i.tipo === 'produto' && !i.entregueEm).length : 0,
    itens,
  };
};

async function invocar(body: Record<string, unknown>): Promise<RespostaPagar> {
  const { data, error } = await supabase.functions.invoke<RespostaPagar>('pagar-cobranca', { body });
  if (error) return { ok: false, code: 'invoke_error', message: error.message };
  return data ?? { ok: false, code: 'invoke_error' };
}

export const linksPagamentoRepo = {
  async listar(clinicaId: string): Promise<LinkResumo[]> {
    const data = await unwrap(_lista().eq('clinica_id', clinicaId).order('criado_em', { ascending: false }).limit(500));
    return (data ?? []).map(resumo);
  },

  async daCliente(clinicaId: string, clienteId: string): Promise<LinkResumo[]> {
    const data = await unwrap(
      _lista().eq('clinica_id', clinicaId).eq('cliente_id', clienteId).order('criado_em', { ascending: false }),
    );
    return (data ?? []).map(resumo);
  },

  async obter(id: string): Promise<LinkDetalhe | null> {
    const data = await unwrap(_detalhe().eq('id', id).maybeSingle());
    return data ? detalhe(data) : null;
  },

  /** Links (abertos ou pagos) que cobram este agendamento, para o detalhe do atendimento. */
  async doAgendamento(agendamentoId: string): Promise<{ id: string; status: StatusLink; validade: string }[]> {
    const data = await unwrap(
      supabase
        .from('cobranca_avulsa_itens')
        .select('cobranca:cobrancas_avulsas!cobranca_avulsa_itens_cobranca_id_fkey ( id, status, validade )')
        .eq('agendamento_id', agendamentoId),
    );
    return (data ?? []).flatMap((l) =>
      l.cobranca ? [{ id: l.cobranca.id, status: lerStatusLink(l.cobranca.status), validade: dia(l.cobranca.validade) }] : [],
    );
  },

  async agendamentosEmAberto(clinicaId: string, clienteId: string): Promise<AgendamentoEmAberto[]> {
    const data = await unwrap(
      supabase
        .from('agendamentos')
        .select('id, data_hora, valor_total, valor_pago, servico:servicos ( nome )')
        .eq('clinica_id', clinicaId)
        .eq('cliente_id', clienteId)
        .in('status', ['pendente', 'confirmado', 'concluido'])
        .eq('pago', false)
        .is('pacote_contratado_id', null)
        .order('data_hora', { ascending: true })
        .limit(50),
    );
    return (data ?? [])
      .map((a) => ({
        id: a.id,
        dataHora: a.data_hora,
        servicoNome: a.servico?.nome ?? '',
        aPagar: Math.round((Number(a.valor_total ?? 0) - Number(a.valor_pago ?? 0)) * 100) / 100,
      }))
      .filter((a) => a.aPagar >= 0.01);
  },

  /** Cria o link; devolve o id e o token. */
  async criar(d: DadosLink): Promise<{ id: string; token: string }> {
    const r = await unwrap(
      supabase.rpc('criar_cobranca_avulsa', {
        p_clinica: d.clinicaId,
        p_cliente: d.clienteId,
        p_nome: d.clienteId ? null : d.nome.trim(),
        p_telefone: d.clienteId ? null : d.telefone.replace(/\D/g, '') || null,
        p_profissional: d.profissionalId,
        p_itens: itensParaSalvar(d.itens),
        p_aceita_pix: d.aceitaPix,
        p_aceita_cartao: d.aceitaCartao,
        p_parcelas_max: d.aceitaCartao ? d.parcelasMax : 1,
        p_validade: d.validade,
        p_observacoes: d.observacoes.trim() || null,
      }),
    );
    const j = (r ?? {}) as { id?: unknown; token?: unknown };
    return { id: String(j.id ?? ''), token: String(j.token ?? '') };
  },

  /** Cancela no banco e depois as cobranças pendentes no Asaas (se falhar, o pagamento que chegar fica para devolver). */
  async cancelar(id: string): Promise<void> {
    await unwrap(supabase.rpc('cancelar_cobranca_avulsa', { p_id: id }));
    await invocar({ limparCobrancaId: id });
  },

  /** Entrega o produto pago pelo link: baixa o estoque e conta a comissão da responsável. */
  async entregar(itemId: string): Promise<void> {
    await unwrap(supabase.rpc('entregar_produto_cobranca', { p_item: itemId }));
  },

  // ── Quem paga ──────────────────────────────────────────────────────────

  async porToken(token: string): Promise<LinkPublico | null> {
    const data = await unwrap(supabase.rpc('cobranca_por_token', { p_token: token }));
    return lerLinkPublico(data);
  },

  async pagar(token: string, metodo: 'pix' | 'cartao_credito', parcelas: number, cpf: string): Promise<RespostaPagar> {
    const r = await invocar({ token, metodo, parcelas: metodo === 'cartao_credito' ? parcelas : 1, cpf });
    return r.linkPagamento ? { ...r, linkPagamento: linkPagamentoSeguro(r.linkPagamento) ?? undefined } : r;
  },

  /** Cancela a cobrança gerada para escolher outra forma. */
  async trocarForma(token: string, transacaoId: string): Promise<RespostaPagar> {
    return invocar({ token, cancelarTransacaoId: transacaoId });
  },
};
