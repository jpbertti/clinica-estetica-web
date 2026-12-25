// ============================================================================
// send-whatsapp-reminders: a regra, sem Deno.serve nem variáveis de ambiente.
// ----------------------------------------------------------------------------
// O banco escolhe e reserva cada lembrete antes do envio (lembretes_reservar) e
// decide se a falha tenta de novo (lembretes_resultado). Aqui só se monta a
// mensagem e se chama o provedor. Testes: src/edge/lembretesWhatsapp.test.ts.
// ============================================================================
import type { SupabaseClient } from '../_shared/tipos.ts';
import type { Variaveis, WhatsAppProvider } from './mensagem.ts';

const TZ = 'America/Sao_Paulo';

/** Linha devolvida por lembretes_reservar. */
export interface LembreteReservado {
  log_id: string;
  tentativa: number;
  clinica_id: string;
  cliente_id: string | null;
  agendamento_id: string;
  data_hora: string;
  acao_token: string | null;
  template: string;
  cliente: string | null;
  telefone: string | null;
  profissional: string | null;
  servico: string | null;
  clinica: string | null;
}

export type DepsLembretes = {
  /** Cliente Supabase com a service role. */
  svc: SupabaseClient;
  provider: WhatsAppProvider;
  /** URL do app, sem barra no fim. Vazia: o {{link}} sai vazio. */
  appBaseUrl: string;
  /** Quanto à frente da antecedência cada execução olha, em minutos. */
  janelaMinutos: number;
  /** Para de reservar depois disto; o resto fica para a próxima execução. */
  tempoMaximoMs: number;
  agora?: () => number;
};

/** Normaliza telefone BR para E.164 (só dígitos, com DDI 55). '' se inválido. */
export function normalizePhone(raw: string | null | undefined): string {
  if (!raw) return '';
  let d = raw.replace(/\D/g, '');
  if (!d) return '';
  // Remove zeros à esquerda de DDD discado (ex: 011 -> 11) só se vier sem DDI.
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  // Já com DDI 55 e tamanho plausível (12 = fixo, 13 = celular).
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return d;
  // Outros países / formatos já completos: aceita como veio.
  if (d.length >= 11) return d;
  return '';
}

/** O que cada {{campo}} do texto vira. */
export function variaveisDoLembrete(l: LembreteReservado, appBaseUrl: string): Variaveis {
  const dt = new Date(l.data_hora);
  return {
    cliente: l.cliente ?? 'cliente',
    clinica: l.clinica ?? '',
    servico: l.servico ?? 'seu atendimento',
    profissional: l.profissional ?? 'nosso profissional',
    data: new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }).format(dt),
    hora: new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(dt),
    // Link para confirmar/cancelar (abre a página; a ação é feita lá com 1 toque).
    link: appBaseUrl && l.acao_token ? `${appBaseUrl}/lembrete/${l.acao_token}` : '',
  };
}

export const renderTemplate = (tpl: string, v: Variaveis): string =>
  tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, chave) => v[chave] ?? '');

export async function enviarLembretes(deps: DepsLembretes) {
  const { svc, provider } = deps;
  const agora = deps.agora ?? Date.now;
  const fim = agora() + deps.tempoMaximoMs;
  const resumo = { provider: provider.name, candidatos: 0, enviados: 0, simulados: 0, falhas: 0, sem_telefone: 0 };

  // Lotes pequenos: se a função cair, só o lote em andamento espera a próxima vez.
  while (agora() < fim) {
    const { data, error } = await svc.rpc('lembretes_reservar', {
      p_provider: provider.name,
      p_janela_minutos: deps.janelaMinutos,
      p_limite: 10,
    });
    if (error) throw error;
    const lote = (data ?? []) as LembreteReservado[];
    if (!lote.length) break;

    for (const l of lote) {
      resumo.candidatos++;
      const v = variaveisDoLembrete(l, deps.appBaseUrl);
      const mensagem = renderTemplate(l.template, v);
      const telefone = normalizePhone(l.telefone);

      let status: 'enviado' | 'simulado' | 'falha' | 'sem_telefone';
      let erro: string | null = null;
      let repetir = true;
      if (!telefone) {
        status = 'sem_telefone';
        resumo.sem_telefone++;
      } else {
        const r = await provider.send(telefone, mensagem, v);
        if (r.ok) {
          status = provider.name === 'simulado' ? 'simulado' : 'enviado';
          if (status === 'simulado') resumo.simulados++;
          else resumo.enviados++;
        } else {
          status = 'falha';
          erro = r.error ?? 'erro desconhecido';
          repetir = !r.definitivo;
          resumo.falhas++;
        }
      }

      const { error: erroLog } = await svc.rpc('lembretes_resultado', {
        p_log: l.log_id,
        p_status: status,
        p_telefone: telefone || null,
        p_mensagem: mensagem,
        p_erro: erro,
        p_repetir: repetir,
      });
      if (erroLog) console.error(`[reminders] log falhou (${l.agendamento_id}): ${erroLog.message}`);

      // Aviso no app: só na primeira tentativa, para não repetir o sino.
      if (l.cliente_id && l.tentativa === 1) await avisarNoApp(svc, l, v);
    }
  }
  return resumo;
}

async function avisarNoApp(svc: SupabaseClient, l: LembreteReservado, v: Variaveis): Promise<void> {
  const { error } = await svc.from('notificacoes').insert({
    user_id: l.cliente_id,
    clinica_id: l.clinica_id,
    titulo: 'Lembrete de agendamento',
    mensagem: `Você tem ${l.servico ?? 'um atendimento'} em ${v.data} às ${v.hora}${l.profissional ? ` com ${l.profissional}` : ''}.`,
    tipo: 'lembrete',
    metadata: { agendamento_id: l.agendamento_id },
  });
  if (error) console.error(`[reminders] notif in-app falhou (${l.agendamento_id}): ${error.message}`);
}
