// Aniversariantes (12.3). Leitura e escrita pelas funções do banco (migration
// 20270109000000_aniversariantes.sql), que conferem a permissão 'clientes'.
// A configuração do presente é a tabela aniversarios_config (admin grava; sem
// linha = os padrões).
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import {
  CONFIG_ANIVERSARIO_PADRAO,
  lerResultado,
  type Aniversariante,
  type CanalParabens,
  type ConfigAniversario,
  type ResultadoParabens,
} from '@/features/aniversarios/aniversarios';

export const aniversariosRepo = {
  /** Clientes da clínica com aniversário entre `de` e `ate` (AAAA-MM-DD, até 62 dias). */
  async lista(clinicaId: string, de: string, ate: string): Promise<Aniversariante[]> {
    const data = await unwrap(supabase.rpc('aniversariantes', { p_clinica: clinicaId, p_de: de, p_ate: ate }));
    return (data ?? []).map((r) => ({
      clienteId: r.cliente_id,
      nome: r.nome,
      telefone: r.telefone,
      avatarUrl: r.avatar_url,
      dataNascimento: String(r.data_nascimento).slice(0, 10),
      aniversario: String(r.aniversario).slice(0, 10),
      idade: Number(r.idade),
      ultimaVisita: r.ultima_visita,
      recebeApp: r.recebe_app,
      temEmail: r.tem_email,
      whatsappEm: r.whatsapp_em,
      appEm: r.app_em,
      cupomCodigo: r.cupom_codigo,
    }));
  },

  async semData(clinicaId: string): Promise<number> {
    const data = await unwrap(supabase.rpc('aniversariantes_sem_data', { p_clinica: clinicaId }));
    return Number(data ?? 0);
  },

  /** Cria o cupom de presente (uma vez no ano) e registra; pelo app, manda a notificação e o e-mail. */
  async enviar(clinicaId: string, clienteId: string, canal: CanalParabens): Promise<ResultadoParabens> {
    const data = await unwrap(
      supabase.rpc('enviar_parabens', { p_clinica: clinicaId, p_cliente: clienteId, p_canal: canal }),
    );
    return lerResultado(data);
  },

  /** A equipe preenche a data de nascimento da cliente, só quando está vazia. */
  async preencherNascimento(clinicaId: string, clienteId: string, data: string): Promise<void> {
    await unwrap(
      supabase.rpc('preencher_nascimento_cliente', { p_clinica: clinicaId, p_cliente: clienteId, p_data: data }),
    );
  },

  async config(clinicaId: string): Promise<ConfigAniversario> {
    const data = await unwrap(
      supabase
        .from('aniversarios_config')
        .select('presente_ativo, presente_tipo, presente_valor, presente_dias, texto_presente, texto_sem_presente')
        .eq('clinica_id', clinicaId)
        .maybeSingle(),
    );
    if (!data) return { ...CONFIG_ANIVERSARIO_PADRAO };
    return {
      presenteAtivo: data.presente_ativo,
      presenteTipo: data.presente_tipo === 'reais' ? 'reais' : 'percentual',
      presenteValor: Number(data.presente_valor),
      presenteDias: data.presente_dias,
      textoPresente: data.texto_presente,
      textoSemPresente: data.texto_sem_presente,
    };
  },

  async salvarConfig(clinicaId: string, c: ConfigAniversario): Promise<void> {
    await unwrap(
      supabase.from('aniversarios_config').upsert(
        {
          clinica_id: clinicaId,
          presente_ativo: c.presenteAtivo,
          presente_tipo: c.presenteTipo,
          presente_valor: Math.round(Number(c.presenteValor) * 100) / 100,
          presente_dias: c.presenteDias,
          texto_presente: c.textoPresente.trim(),
          texto_sem_presente: c.textoSemPresente.trim(),
          atualizado_em: new Date().toISOString(),
        },
        { onConflict: 'clinica_id' },
      ),
    );
  },

  /** Cartão do Início: quantas fazem aniversário nos próximos 7 dias (hoje incluso). */
  async daSemana(clinicaId: string, hoje: string, ate: string): Promise<{ total: number; hoje: number }> {
    const lista = await this.lista(clinicaId, hoje, ate);
    return { total: lista.length, hoje: lista.filter((a) => a.aniversario === hoje).length };
  },
};
