import { supabase } from '@/lib/supabase';
import type { Tables } from '@/types/database';
import type { NfseAmbiente, NfseConfigModel, NfseNotaModel, NfseStatus } from '@/types/models';

export type AcaoNfse = 'emitir' | 'consultar' | 'cancelar';

const mapConfig = (row: Tables<'nfse_config'>): NfseConfigModel => ({
  clinicaId: row.clinica_id,
  ativo: !!row.ativo,
  provedor: row.provedor ?? 'asaas',
  ambiente: (row.ambiente ?? 'homologacao') as NfseAmbiente,
  razaoSocial: row.razao_social,
  cnpj: row.cnpj,
  inscricaoMunicipal: row.inscricao_municipal,
  regimeTributario: row.regime_tributario,
  codigoServico: row.codigo_servico,
  aliquotaIss: Number(row.aliquota_iss ?? 0),
  descricaoPadrao: row.descricao_padrao,
  reterIss: !!row.reter_iss,
  servicoMunicipalId: row.servico_municipal_id ?? null,
  servicoMunicipalNome: row.servico_municipal_nome ?? null,
});

const mapNota = (
  row: Tables<'nfse_notas'> & { cliente?: { nome_completo: string } | null },
): NfseNotaModel => ({
  id: row.id,
  clinicaId: row.clinica_id,
  agendamentoId: row.agendamento_id,
  vendaProdutoId: row.venda_produto_id,
  clienteId: row.cliente_id,
  descricao: row.descricao,
  valor: Number(row.valor ?? 0),
  status: row.status as NfseStatus,
  numero: row.numero,
  codigoVerificacao: row.codigo_verificacao,
  urlPdf: row.url_pdf,
  urlXml: row.url_xml ?? null,
  mensagem: row.mensagem,
  criadoEm: row.criado_em,
  clienteNome: row.cliente?.nome_completo ?? null,
});

export const nfseRepo = {
  async getConfig(clinicaId: string): Promise<NfseConfigModel | null> {
    const { data, error } = await supabase.from('nfse_config').select('*').eq('clinica_id', clinicaId).maybeSingle();
    if (error) throw error;
    return data ? mapConfig(data) : null;
  },

  async saveConfig(clinicaId: string, input: Omit<NfseConfigModel, 'clinicaId'>): Promise<NfseConfigModel> {
    const { data, error } = await supabase
      .from('nfse_config')
      .upsert(
        {
          clinica_id: clinicaId,
          ativo: input.ativo,
          provedor: input.provedor,
          ambiente: input.ambiente,
          razao_social: input.razaoSocial ?? null,
          cnpj: input.cnpj ?? null,
          inscricao_municipal: input.inscricaoMunicipal ?? null,
          regime_tributario: input.regimeTributario ?? null,
          codigo_servico: input.codigoServico ?? null,
          aliquota_iss: input.aliquotaIss ?? 0,
          descricao_padrao: input.descricaoPadrao ?? null,
          reter_iss: !!input.reterIss,
          servico_municipal_id: input.servicoMunicipalId?.trim() || null,
          servico_municipal_nome: input.servicoMunicipalNome?.trim() || null,
        },
        { onConflict: 'clinica_id' },
      )
      .select('*')
      .single();
    if (error) throw error;
    return mapConfig(data);
  },

  async listNotas(clinicaId: string): Promise<NfseNotaModel[]> {
    const { data, error } = await supabase
      .from('nfse_notas')
      .select('*, cliente:perfis!nfse_notas_cliente_id_fkey ( nome_completo )')
      .eq('clinica_id', clinicaId)
      .order('criado_em', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(mapNota);
  },

  async listByAppointment(agendamentoId: string): Promise<NfseNotaModel[]> {
    const { data, error } = await supabase
      .from('nfse_notas')
      .select('*')
      .eq('agendamento_id', agendamentoId)
      .order('criado_em', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(mapNota);
  },

  /**
   * Registra a nota (o banco só aceita com o atendimento pago e grava o valor
   * pago e o cliente do atendimento) e pede a emissão ao Asaas pela Edge
   * Function emitir-nfse. Devolve a nota como ficou; se a função recusar, o
   * motivo sobe (a nota fica pendente e pode ser emitida de novo).
   */
  async emitir(input: {
    clinicaId: string;
    agendamentoId?: string | null;
    vendaProdutoId?: string | null;
    clienteId?: string | null;
    descricao: string;
    valor: number;
    criadoPor?: string | null;
  }): Promise<NfseNotaModel> {
    const { data, error } = await supabase
      .from('nfse_notas')
      .insert({
        clinica_id: input.clinicaId,
        agendamento_id: input.agendamentoId ?? null,
        venda_produto_id: input.vendaProdutoId ?? null,
        cliente_id: input.clienteId ?? null,
        descricao: input.descricao,
        valor: input.valor,
        status: 'pendente',
        criado_por: input.criadoPor ?? null,
      })
      .select('*')
      .single();
    if (error) throw error;
    return nfseRepo.acao(data.id, 'emitir');
  },

  /** Emite de novo (pendente ou com erro), atualiza com a prefeitura ou cancela (admin). */
  async acao(notaId: string, acao: AcaoNfse): Promise<NfseNotaModel> {
    const { data, error } = await supabase.functions.invoke('emitir-nfse', { body: { notaId, acao } });
    if (error) throw error;
    if (!data?.ok) throw new Error(data?.message || 'Não foi possível falar com o emissor de notas.');
    return mapNota(data.nota);
  },
};
