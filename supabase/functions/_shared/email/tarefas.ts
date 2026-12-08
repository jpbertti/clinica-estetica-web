// ============================================================================
// E-mails que o banco dispara pela send-email (fase 5, item 5.1). Sem Deno
// (testado em src/edge/emailDisparos.test.ts).
//
//   agendamento_confirmado: trigger em agendamentos, quando o status vira
//     'confirmado' num horário futuro.
//   trial_acabando: cron diário; avisa nos dias de DIAS_AVISO_TRIAL antes do
//     fim do teste, só quem ainda não escolheu plano.
// ============================================================================
import type { SupabaseClient } from '../tipos.ts';
import { adminsDaClinica, clinicaParaEmail, primeiroNome } from './destinatarios.ts';
import { emailValido, type PedidoEmail } from './enviar.ts';
import { diaSP } from './modelos.ts';

export const TAREFAS = ['agendamento_confirmado', 'trial_acabando'] as const;
export type Tarefa = (typeof TAREFAS)[number];

export function ehTarefa(v: unknown): v is Tarefa {
  return typeof v === 'string' && (TAREFAS as readonly string[]).includes(v);
}

/** Quantos dias antes do fim do teste sai o aviso. */
export const DIAS_AVISO_TRIAL = [3, 1] as const;

/** Monta link absoluto para uma rota do app. */
export type LinkApp = (caminho: string) => string;

/** Dias de `de` até `ate` (AAAA-MM-DD). */
export function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);
}

/** Confirmação de um agendamento; null se não está confirmado, já passou ou falta e-mail. */
export async function pedidoConfirmacao(
  svc: SupabaseClient,
  agendamentoId: string,
  agora: Date,
  linkApp: LinkApp,
): Promise<PedidoEmail | null> {
  const { data: ag } = await svc
    .from('agendamentos')
    .select('id, clinica_id, cliente_id, profissional_id, servico_id, data_hora, status')
    .eq('id', agendamentoId)
    .maybeSingle();
  if (!ag || ag.status !== 'confirmado') return null;
  const inicio = Date.parse(ag.data_hora);
  if (!(inicio > agora.getTime())) return null;

  const { data: cliente } = await svc.from('perfis').select('nome_completo, email').eq('id', ag.cliente_id).maybeSingle();
  if (!cliente?.email) return null;
  const clinica = await clinicaParaEmail(svc, ag.clinica_id);
  if (!clinica) return null;
  const { data: servico } = await svc.from('servicos').select('nome').eq('id', ag.servico_id).maybeSingle();
  const { data: prof } = await svc.from('perfis').select('nome_completo').eq('id', ag.profissional_id).maybeSingle();

  return {
    para: cliente.email,
    modelo: 'agendamento_confirmado',
    dados: {
      nomeCliente: primeiroNome(cliente.nome_completo, 'cliente'),
      clinica: clinica.nome,
      servico: servico?.nome ?? 'Atendimento',
      ...(prof?.nome_completo ? { profissional: prof.nome_completo } : {}),
      inicio: new Date(inicio).toISOString(),
      ...(clinica.endereco ? { endereco: clinica.endereco } : {}),
      linkAgendamentos: linkApp('/agenda'),
    },
    // Remarcou e confirmou de novo: outro horário, outro e-mail.
    chave: `confirmacao:${ag.id}:${inicio}`,
    ...(emailValido(clinica.emailContato) ? { responderPara: clinica.emailContato } : {}),
  };
}

/** Avisos de fim de teste de hoje, um por admin de cada clínica. */
export async function pedidosTrialAcabando(svc: SupabaseClient, agora: Date, linkApp: LinkApp): Promise<PedidoEmail[]> {
  const hoje = diaSP(agora);
  const { data: assinaturas } = await svc
    .from('assinaturas_clinicas')
    .select('clinica_id, trial_ate, gateway_subscription_id')
    .eq('status', 'trial');

  const pedidos: PedidoEmail[] = [];
  for (const a of assinaturas ?? []) {
    // Já escolheu plano e cadastrou o pagamento: a cobrança começa sozinha.
    if (!a.trial_ate || a.gateway_subscription_id) continue;
    const fim = diaSP(a.trial_ate);
    const dias = diasEntre(hoje, fim);
    if (!(DIAS_AVISO_TRIAL as readonly number[]).includes(dias)) continue;

    const clinica = await clinicaParaEmail(svc, a.clinica_id);
    if (!clinica) continue;
    for (const admin of await adminsDaClinica(svc, a.clinica_id)) {
      pedidos.push({
        para: admin.email,
        modelo: 'trial_acabando',
        dados: {
          nome: admin.nome,
          clinica: clinica.nome,
          trialAte: fim,
          diasRestantes: dias,
          linkAssinatura: linkApp('/admin/assinatura/planos'),
        },
        chave: `trial:${a.clinica_id}:${fim}:${dias}:${admin.id}`,
      });
    }
  }
  return pedidos;
}
