// Retornos (12.1) e clientes sumidas (12.2). Leitura e escrita pelas funções do
// banco (migrations 20261226000000_retornos.sql e 20261227000000), que conferem
// a permissão 'clientes'. A configuração do aviso é a tabela retornos_config
// (admin grava; sem linha = os padrões).
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import {
  CONFIG_PADRAO,
  type CanalContato,
  type ClienteSumida,
  type ConfigRetornos,
  type Retorno,
  type RetornoDaCliente,
  type SituacaoRetorno,
  type TipoContato,
} from '@/features/retornos/retornos';

const canal = (v: string | null): CanalContato | null =>
  v === 'automatico' || v === 'app' || v === 'whatsapp' ? v : null;

export const retornosRepo = {
  /** Retornos com data no mês (AAAA-MM); no mês atual, também os atrasados de antes. */
  async doMes(clinicaId: string, mes: string): Promise<Retorno[]> {
    const data = await unwrap(supabase.rpc('listar_retornos', { p_clinica: clinicaId, p_mes: `${mes}-01` }));
    return (data ?? []).map((r) => ({
      agendamentoId: r.agendamento_id,
      clienteId: r.cliente_id,
      clienteNome: r.cliente_nome,
      clienteTelefone: r.cliente_telefone,
      clienteTemEmail: r.cliente_tem_email,
      recebeRetorno: r.recebe_retorno,
      servicoId: r.servico_id,
      servicoNome: r.servico_nome,
      feitoEm: r.feito_em,
      retornoDias: r.retorno_dias,
      dataRetorno: String(r.data_retorno).slice(0, 10),
      situacao: r.situacao as SituacaoRetorno,
      agendadoId: r.agendado_id,
      agendadoEm: r.agendado_em,
      avisoEm: String(r.aviso_em).slice(0, 10),
      ultimoContatoEm: r.ultimo_contato_em,
      ultimoContatoCanal: canal(r.ultimo_contato_canal),
    }));
  },

  async sumidas(clinicaId: string, dias: number): Promise<ClienteSumida[]> {
    const data = await unwrap(supabase.rpc('listar_clientes_sumidas', { p_clinica: clinicaId, p_dias: dias }));
    return (data ?? []).map((r) => ({
      clienteId: r.cliente_id,
      clienteNome: r.cliente_nome,
      clienteTelefone: r.cliente_telefone,
      clienteTemEmail: r.cliente_tem_email,
      recebeRetorno: r.recebe_retorno,
      ultimoAgendamentoId: r.ultimo_agendamento_id,
      ultimaVisita: r.ultima_visita,
      ultimoServico: r.ultimo_servico,
      visitas: Number(r.visitas ?? 0),
      totalGasto: Number(r.total_gasto ?? 0),
      ultimoContatoEm: r.ultimo_contato_em,
      ultimoContatoCanal: canal(r.ultimo_contato_canal),
    }));
  },

  async daCliente(clinicaId: string, clienteId: string): Promise<RetornoDaCliente[]> {
    const data = await unwrap(supabase.rpc('retornos_da_cliente', { p_clinica: clinicaId, p_cliente: clienteId }));
    return (data ?? []).map((r) => ({
      agendamentoId: r.agendamento_id,
      servicoId: r.servico_id,
      servicoNome: r.servico_nome,
      feitoEm: r.feito_em,
      dataRetorno: String(r.data_retorno).slice(0, 10),
      situacao: r.situacao as SituacaoRetorno,
      agendadoEm: r.agendado_em,
    }));
  },

  /** A cliente recebe os avisos de retorno desta clínica? (sem vínculo = sim) */
  async recebe(clinicaId: string, clienteId: string): Promise<boolean> {
    const data = await unwrap(
      supabase
        .from('clinica_clientes')
        .select('recebe_retorno')
        .eq('clinica_id', clinicaId)
        .eq('cliente_id', clienteId)
        .maybeSingle(),
    );
    return data?.recebe_retorno ?? true;
  },

  async definirRecebe(clinicaId: string, clienteId: string, recebe: boolean): Promise<void> {
    await unwrap(supabase.rpc('definir_recebe_retorno', { p_clinica: clinicaId, p_cliente: clienteId, p_recebe: recebe }));
  },

  async dispensar(clinicaId: string, tipo: TipoContato, agendamentoId: string, desfazer = false): Promise<void> {
    await unwrap(
      supabase.rpc('dispensar_retorno', {
        p_clinica: clinicaId,
        p_tipo: tipo,
        p_agendamento: agendamentoId,
        p_desfazer: desfazer,
      }),
    );
  },

  /** WhatsApp só registra; 'app' manda a notificação e o e-mail. */
  async contatar(clinicaId: string, tipo: TipoContato, agendamentoId: string, via: 'app' | 'whatsapp'): Promise<void> {
    await unwrap(
      supabase.rpc('contatar_cliente_retorno', {
        p_clinica: clinicaId,
        p_tipo: tipo,
        p_agendamento: agendamentoId,
        p_canal: via,
      }),
    );
  },

  async config(clinicaId: string): Promise<ConfigRetornos> {
    const data = await unwrap(
      supabase
        .from('retornos_config')
        .select('ativo, antecedencia_dias, canal_app, canal_email, texto_retorno, texto_sumida')
        .eq('clinica_id', clinicaId)
        .maybeSingle(),
    );
    if (!data) return { ...CONFIG_PADRAO };
    return {
      ativo: data.ativo,
      antecedenciaDias: data.antecedencia_dias,
      canalApp: data.canal_app,
      canalEmail: data.canal_email,
      textoRetorno: data.texto_retorno,
      textoSumida: data.texto_sumida,
    };
  },

  async salvarConfig(clinicaId: string, c: ConfigRetornos): Promise<void> {
    await unwrap(
      supabase.from('retornos_config').upsert(
        {
          clinica_id: clinicaId,
          ativo: c.ativo,
          antecedencia_dias: c.antecedenciaDias,
          canal_app: c.canalApp,
          canal_email: c.canalEmail,
          texto_retorno: c.textoRetorno.trim(),
          texto_sumida: c.textoSumida.trim(),
          atualizado_em: new Date().toISOString(),
        },
        { onConflict: 'clinica_id' },
      ),
    );
  },

  /** Página "parar de receber" (link do e-mail, sem login): a clínica e se ainda recebe. */
  async infoPorToken(token: string): Promise<{ clinica: string; recebe: boolean } | null> {
    const data = await unwrap(supabase.rpc('retorno_info_token', { p_token: token }));
    const r = (data ?? [])[0];
    return r ? { clinica: r.clinica, recebe: r.recebe } : null;
  },

  async definirPorToken(token: string, recebe: boolean): Promise<boolean> {
    const data = await unwrap(supabase.rpc('retorno_definir_por_token', { p_token: token, p_recebe: recebe }));
    return Boolean(data);
  },

  /** Contagem do cartão do Início: atrasados (mês atual) e sumidas (60 dias). */
  async resumoInicio(clinicaId: string, mes: string): Promise<{ atrasados: number; sumidas: number }> {
    const [lista, sumidas] = await Promise.all([this.doMes(clinicaId, mes), this.sumidas(clinicaId, 60)]);
    return { atrasados: lista.filter((r) => r.situacao === 'atrasado').length, sumidas: sumidas.length };
  },
};
