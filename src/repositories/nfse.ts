import { supabase } from '@/lib/supabase';
import type { NfseConfigModel, NfseNotaModel, NfseStatus } from '@/types/models';

const mapConfig = (row: any): NfseConfigModel => ({
  clinicaId: row.clinica_id,
  ativo: !!row.ativo,
  provedor: row.provedor ?? 'focus_nfe',
  ambiente: row.ambiente ?? 'homologacao',
  razaoSocial: row.razao_social,
  cnpj: row.cnpj,
  inscricaoMunicipal: row.inscricao_municipal,
  regimeTributario: row.regime_tributario,
  codigoServico: row.codigo_servico,
  aliquotaIss: Number(row.aliquota_iss ?? 0),
  descricaoPadrao: row.descricao_padrao,
});

const mapNota = (row: any): NfseNotaModel => ({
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
   * Registra uma nota `pendente` e tenta acionar a Edge Function de emissão do
   * provedor (`emitir-nfse`). Se a função ainda não estiver implantada, a nota
   * permanece `pendente` com a mensagem — a emissão de fato será concluída quando
   * o provedor estiver configurado em produção.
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
    const nota = mapNota(data);

    try {
      const { error: fnErr } = await supabase.functions.invoke('emitir-nfse', { body: { notaId: nota.id } });
      if (fnErr) throw fnErr;
    } catch {
      // Edge Function ainda não implantada — a nota fica pendente para processamento futuro.
    }
    return nota;
  },
};
