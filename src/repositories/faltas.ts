// Política de faltas (item 13.2). A equipe lê a política e as faltas pela RLS
// e muda tudo pelas funções do banco (salvar só o admin; desconsiderar,
// liberar, dispensar e receber quem tem Caixa; mandar no link, Financeiro).
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import {
  POLITICA_PADRAO,
  lerSituacao,
  type FormaTaxa,
  type OcorrenciaFalta,
  type PoliticaFaltas,
  type SituacaoFaltas,
  type StatusTaxa,
  type TipoOcorrencia,
} from '@/features/faltas/faltas';

const OCORRENCIA = `
  id, agendamento_id, tipo, data_hora, taxa_valor, taxa_abatida, devolver, taxa_status, taxa_forma,
  taxa_motivo, cobranca_avulsa_id, desconsiderada_em, desconsiderada_motivo,
  agendamento:agendamentos!faltas_ocorrencias_agendamento_id_fkey ( reembolso_pendente, servico:servicos ( nome ) )
`;

const n = (v: unknown) => Number(v ?? 0);

export const faltasRepo = {
  /** A política da clínica; sem linha salva, os padrões (tudo desligado). */
  async politica(clinicaId: string): Promise<PoliticaFaltas> {
    const r = await unwrap(supabase.from('politica_faltas').select('*').eq('clinica_id', clinicaId).maybeSingle());
    if (!r) return POLITICA_PADRAO;
    return {
      sinalAtivo: r.sinal_ativo,
      sinalFaltas: r.sinal_faltas,
      bloqueioAtivo: r.bloqueio_ativo,
      bloqueioFaltas: r.bloqueio_faltas,
      taxaAtiva: r.taxa_ativa,
      taxaTipo: r.taxa_tipo === 'fixo' ? 'fixo' : 'percentual',
      taxaValor: n(r.taxa_valor),
      taxaNaFalta: r.taxa_na_falta,
    };
  },

  async salvarPolitica(clinicaId: string, p: PoliticaFaltas): Promise<void> {
    await unwrap(
      supabase.rpc('salvar_politica_faltas', {
        p_clinica: clinicaId,
        p_sinal_ativo: p.sinalAtivo,
        p_sinal_faltas: p.sinalFaltas,
        p_bloqueio_ativo: p.bloqueioAtivo,
        p_bloqueio_faltas: p.bloqueioFaltas,
        p_taxa_ativa: p.taxaAtiva,
        p_taxa_tipo: p.taxaTipo,
        p_taxa_valor: p.taxaValor,
        p_taxa_na_falta: p.taxaNaFalta,
      }),
    );
  },

  async situacao(clinicaId: string, clienteId: string): Promise<SituacaoFaltas> {
    return lerSituacao(await unwrap(supabase.rpc('faltas_da_cliente', { p_clinica: clinicaId, p_cliente: clienteId })));
  },

  /** Faltas contadas (12 meses) de várias clientes: o selo da agenda. */
  async porCliente(clinicaId: string, clienteIds: string[]): Promise<Map<string, number>> {
    const ids = [...new Set(clienteIds)].slice(0, 500);
    if (!ids.length) return new Map();
    const r = await unwrap(supabase.rpc('faltas_por_cliente', { p_clinica: clinicaId, p_clientes: ids }));
    return new Map((r ?? []).map((x) => [x.cliente_id, n(x.faltas)]));
  },

  /** Faltas e cancelamentos fora do prazo da cliente, do mais novo ao mais antigo. */
  async ocorrencias(clinicaId: string, clienteId: string): Promise<OcorrenciaFalta[]> {
    const r = await unwrap(
      supabase
        .from('faltas_ocorrencias')
        .select(OCORRENCIA)
        .eq('clinica_id', clinicaId)
        .eq('cliente_id', clienteId)
        .order('data_hora', { ascending: false })
        .limit(100),
    );
    return (r ?? []).map((o) => ({
      id: o.id,
      agendamentoId: o.agendamento_id,
      tipo: o.tipo as TipoOcorrencia,
      dataHora: o.data_hora,
      servicoNome: o.agendamento?.servico?.nome ?? null,
      taxaValor: o.taxa_valor == null ? null : n(o.taxa_valor),
      taxaAbatida: n(o.taxa_abatida),
      devolver: n(o.devolver),
      reembolsoPendente: o.agendamento?.reembolso_pendente === true,
      taxaStatus: (o.taxa_status as StatusTaxa | null) ?? null,
      taxaForma: o.taxa_forma,
      taxaMotivo: o.taxa_motivo,
      cobrancaAvulsaId: o.cobranca_avulsa_id,
      desconsideradaEm: o.desconsiderada_em,
      desconsideradaMotivo: o.desconsiderada_motivo,
    }));
  },

  async desconsiderar(ocorrenciaId: string, motivo: string): Promise<void> {
    await unwrap(supabase.rpc('desconsiderar_falta', { p_ocorrencia: ocorrenciaId, p_motivo: motivo.trim() }));
  },

  async liberar(clinicaId: string, clienteId: string): Promise<void> {
    await unwrap(supabase.rpc('liberar_cliente_faltas', { p_clinica: clinicaId, p_cliente: clienteId }));
  },

  async dispensarTaxa(ocorrenciaId: string, motivo: string): Promise<void> {
    await unwrap(supabase.rpc('dispensar_taxa_falta', { p_ocorrencia: ocorrenciaId, p_motivo: motivo.trim() }));
  },

  /** Recebe no caixa aberto; devolve a conta criada. */
  async receberTaxa(ocorrenciaId: string, forma: FormaTaxa): Promise<string> {
    return String(await unwrap(supabase.rpc('receber_taxa_falta', { p_ocorrencia: ocorrenciaId, p_forma: forma })));
  },

  async taxaNoLink(ocorrenciaId: string, cobrancaId: string): Promise<void> {
    await unwrap(supabase.rpc('taxa_no_link', { p_ocorrencia: ocorrenciaId, p_cobranca: cobrancaId }));
  },
};
