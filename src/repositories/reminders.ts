import { supabase } from '@/lib/supabase';
import type { Tables } from '@/types/database';
import type { LembretesConfigModel, LembreteLogModel, LembreteStatus } from '@/types/models';
import { unwrap } from '@/lib/appError';

/** Texto padrão do lembrete — mesmo default da migration (mantenha em sincronia). */
export const DEFAULT_TEMPLATE =
  'Olá {{cliente}}! 👋 Passando para lembrar do seu agendamento na {{clinica}}: ' +
  '{{servico}} com {{profissional}} em {{data}} às {{hora}}.\n\n' +
  'Confirme ou gerencie seu horário aqui: {{link}}';

/** Placeholders suportados no template (para a UI exibir/inserir). */
export const TEMPLATE_PLACEHOLDERS = [
  { key: '{{cliente}}', label: 'Nome do cliente' },
  { key: '{{clinica}}', label: 'Nome da clínica' },
  { key: '{{servico}}', label: 'Serviço' },
  { key: '{{profissional}}', label: 'Profissional' },
  { key: '{{data}}', label: 'Data (dd/mm/aaaa)' },
  { key: '{{hora}}', label: 'Hora (hh:mm)' },
  { key: '{{link}}', label: 'Link p/ confirmar/cancelar' },
] as const;

/** Dados públicos de um agendamento, lidos por token (página /lembrete/:token). */
export interface AgendamentoPublico {
  clienteNome: string;
  servicoNome: string | null;
  profissionalNome: string | null;
  dataHora: string;
  status: string;
  clinicaNome: string;
  clinicaWhatsapp: string | null;
}

/** JSON de `agendamento_por_token` (ou `{ erro }` quando o token não vale). */
type AgendamentoTokenBruto = {
  erro?: string;
  cliente_nome: string;
  servico_nome: string | null;
  profissional_nome: string | null;
  data_hora: string;
  status: string;
  clinica_nome: string;
  clinica_whatsapp: string | null;
};

/** `cancelar_com_taxa`: fora do prazo, com a taxa que a reserva aceitou (13.2). */
export type AcaoLembrete = 'confirmar' | 'cancelar' | 'cancelar_com_taxa';

export interface AcaoResultado {
  ok: boolean;
  status?: string;
  erro?: string;
}

function defaults(clinicaId: string): LembretesConfigModel {
  return {
    clinicaId,
    ativo: false,
    antecedenciaHoras: 24,
    templateMensagem: DEFAULT_TEMPLATE,
    confirmacaoAtiva: false,
    confirmacaoPrazoHoras: 6,
  };
}

const mapConfig = (row: Tables<'lembretes_config'>): LembretesConfigModel => ({
  clinicaId: row.clinica_id,
  ativo: !!row.ativo,
  antecedenciaHoras: row.antecedencia_horas ?? 24,
  templateMensagem: row.template_mensagem ?? DEFAULT_TEMPLATE,
  confirmacaoAtiva: !!row.confirmacao_ativa,
  confirmacaoPrazoHoras: row.confirmacao_prazo_horas ?? 6,
});

const mapLog = (row: Tables<'lembretes_log'>): LembreteLogModel => ({
  id: row.id,
  clinicaId: row.clinica_id,
  agendamentoId: row.agendamento_id,
  telefone: row.telefone,
  mensagem: row.mensagem,
  status: row.status as LembreteStatus,
  provider: row.provider,
  erro: row.erro,
  criadoEm: row.criado_em,
});

export const remindersRepo = {
  /** Lê a config da clínica; se ainda não existe, devolve os defaults (não grava). */
  async getConfig(clinicaId: string): Promise<LembretesConfigModel> {
    const data = await unwrap(supabase
      .from('lembretes_config')
      .select('*')
      .eq('clinica_id', clinicaId)
      .maybeSingle());
    return data ? mapConfig(data) : defaults(clinicaId);
  },

  /** Cria/atualiza a config da clínica (upsert por clinica_id). */
  async saveConfig(cfg: LembretesConfigModel): Promise<void> {
    await unwrap(supabase.from('lembretes_config').upsert(
      {
        clinica_id: cfg.clinicaId,
        ativo: cfg.ativo,
        antecedencia_horas: cfg.antecedenciaHoras,
        template_mensagem: cfg.templateMensagem,
        confirmacao_ativa: cfg.confirmacaoAtiva,
        confirmacao_prazo_horas: cfg.confirmacaoPrazoHoras,
        atualizado_em: new Date().toISOString(),
      },
      { onConflict: 'clinica_id' }
    ));
  },

  /** Histórico de lembretes da clínica (mais recentes primeiro). */
  async listLog(clinicaId: string, limit = 50): Promise<LembreteLogModel[]> {
    const data = await unwrap(supabase
      .from('lembretes_log')
      .select('*')
      .eq('clinica_id', clinicaId)
      .order('criado_em', { ascending: false })
      .limit(limit));
    return (data ?? []).map(mapLog);
  },

  /** Lê (sem login) os dados de um agendamento pelo token público do lembrete. */
  async getByToken(token: string): Promise<AgendamentoPublico | null> {
    const data = await unwrap(supabase.rpc('agendamento_por_token', { p_token: token }));
    const r = data as unknown as AgendamentoTokenBruto | null;
    if (!r || r.erro) return null;
    return {
      clienteNome: r.cliente_nome,
      servicoNome: r.servico_nome,
      profissionalNome: r.profissional_nome,
      dataHora: r.data_hora,
      status: r.status,
      clinicaNome: r.clinica_nome,
      clinicaWhatsapp: r.clinica_whatsapp,
    };
  },

  /** Confirma ou cancela (sem login) um agendamento pelo token público. */
  async acaoByToken(token: string, acao: AcaoLembrete): Promise<AcaoResultado> {
    const data = await unwrap(supabase.rpc('agendamento_acao_token', {
      p_token: token,
      p_acao: acao,
    }));
    return (data as unknown as AcaoResultado | null) ?? { ok: false, erro: 'desconhecido' };
  },
};
