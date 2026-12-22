// ============================================================================
// send-email: a regra, sem Deno.serve nem variáveis de ambiente.
// ----------------------------------------------------------------------------
// index.ts lê os segredos e chama processarEmail. Os testes
// (src/edge/sendEmail.test.ts e emailDisparos.test.ts) chamam com um fetch e
// um Supabase falsos.
// ============================================================================
import { enviarEmail, type ConfigEnvio, type PedidoEmail, type ResultadoEnvio } from '../_shared/email/enviar.ts';
import {
  ehTarefa,
  pedidoBoasVindasCliente,
  pedidoBoasVindasConta,
  pedidoConfirmacao,
  pedidoConviteEquipe,
  pedidoOrcamentoEnviado,
  pedidoOrcamentoVencendo,
  pedidoReagendamento,
  pedidoOrientacoesCliente,
  pedidoAvaliacaoLembrete,
  pedidoParabensCliente,
  pedidoRetornoCliente,
  pedidosTrialAcabando,
  type LinkApp,
  type LinkSenha,
} from '../_shared/email/tarefas.ts';
import { json, lerCorpo } from '../_shared/http.ts';
import { chamadaInterna } from '../_shared/seguranca.ts';
import type { Modelo } from '../_shared/email/modelos.ts';
import type { SupabaseClient } from '../_shared/tipos.ts';

export interface DepsEmail {
  segredos: { cronSecret?: string | null; serviceKey?: string | null };
  /** null quando RESEND_API_KEY não está configurada. */
  envio: ConfigEnvio | null;
  /** Cliente service_role, para as tarefas que leem o banco. */
  svc?: SupabaseClient;
  linkApp?: LinkApp;
  /** Link do Auth para criar a senha (convite da equipe e cliente cadastrada pela equipe). */
  linkSenha?: LinkSenha;
  agora?: () => Date;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS: Record<Exclude<ResultadoEnvio, { ok: true }>['code'], number> = {
  modelo_invalido: 400,
  email_invalido: 400,
  chave_invalida: 400,
  dados_invalidos: 400,
  provedor: 502,
};

type Corpo = {
  para: string;
  modelo: Modelo;
  dados: unknown;
  chave: string;
  responderPara: string;
  tarefa: string;
  agendamentoId: string;
  clinicaId: string;
  clienteId: string;
  usuarioId: string;
  contatoId: string;
  orcamentoId: string;
  /** Parabéns de aniversário: o envio em aniversarios_envios. */
  envioId: string;
  /** orientacoes_cliente (14.4). */
  orientacaoId: string;
  /** Reagendamento: o horário de antes, que o trigger manda. */
  anteriorEm: string;
};

export async function processarEmail(req: Request, deps: DepsEmail): Promise<Response> {
  // Só servidor chama (trigger, cron, outra função): sem CORS.
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!chamadaInterna(req.headers, deps.segredos)) return json({ error: 'unauthorized' }, 401);
  if (!deps.envio) return json({ ok: false, code: 'email_nao_configurado' }, 503);

  const corpo = await lerCorpo<Corpo>(req);
  if (!corpo) return json({ ok: false, code: 'invalid_json' }, 400);

  if (corpo.tarefa !== undefined) return await processarTarefa(corpo, deps, deps.envio);

  const resultado = await enviarEmail(deps.envio, {
    para: corpo.para as string,
    modelo: corpo.modelo as Modelo,
    dados: corpo.dados,
    chave: corpo.chave,
    responderPara: corpo.responderPara,
  });
  return json(resultado, resultado.ok ? 200 : STATUS[resultado.code]);
}

/** Tarefa disparada pelo banco: monta os pedidos a partir dos dados e envia. */
async function processarTarefa(corpo: Partial<Corpo>, deps: DepsEmail, envio: ConfigEnvio): Promise<Response> {
  if (!ehTarefa(corpo.tarefa)) return json({ ok: false, code: 'tarefa_invalida' }, 400);
  if (!deps.svc || !deps.linkApp) return json({ ok: false, code: 'email_nao_configurado' }, 503);
  const agora = (deps.agora ?? (() => new Date()))();

  let pedidos: PedidoEmail[];
  if (corpo.tarefa === 'boas_vindas_conta') {
    const usuarioId = String(corpo.usuarioId ?? '');
    if (!UUID_RE.test(usuarioId)) return json({ ok: false, code: 'invalid_input' }, 400);
    const pedido = await pedidoBoasVindasConta(deps.svc, usuarioId, deps.linkApp);
    pedidos = pedido ? [pedido] : [];
  } else if (corpo.tarefa === 'boas_vindas_cliente') {
    const clinicaId = String(corpo.clinicaId ?? '');
    const clienteId = String(corpo.clienteId ?? '');
    if (!UUID_RE.test(clinicaId) || !UUID_RE.test(clienteId)) return json({ ok: false, code: 'invalid_input' }, 400);
    const pedido = await pedidoBoasVindasCliente(deps.svc, clinicaId, clienteId, deps.linkApp, deps.linkSenha);
    pedidos = pedido ? [pedido] : [];
  } else if (corpo.tarefa === 'convite_equipe') {
    const clinicaId = String(corpo.clinicaId ?? '');
    const usuarioId = String(corpo.usuarioId ?? '');
    if (!UUID_RE.test(clinicaId) || !UUID_RE.test(usuarioId)) return json({ ok: false, code: 'invalid_input' }, 400);
    const pedido = await pedidoConviteEquipe(deps.svc, clinicaId, usuarioId, deps.linkApp, deps.linkSenha);
    pedidos = pedido ? [pedido] : [];
  } else if (corpo.tarefa === 'agendamento_confirmado') {
    const id = String(corpo.agendamentoId ?? '');
    if (!UUID_RE.test(id)) return json({ ok: false, code: 'invalid_input' }, 400);
    const pedido = await pedidoConfirmacao(deps.svc, id, agora, deps.linkApp);
    pedidos = pedido ? [pedido] : [];
  } else if (corpo.tarefa === 'agendamento_reagendado') {
    const id = String(corpo.agendamentoId ?? '');
    if (!UUID_RE.test(id)) return json({ ok: false, code: 'invalid_input' }, 400);
    const pedido = await pedidoReagendamento(deps.svc, id, String(corpo.anteriorEm ?? ''), agora, deps.linkApp);
    pedidos = pedido ? [pedido] : [];
  } else if (corpo.tarefa === 'retorno_cliente') {
    const id = String(corpo.contatoId ?? '');
    if (!UUID_RE.test(id)) return json({ ok: false, code: 'invalid_input' }, 400);
    const pedido = await pedidoRetornoCliente(deps.svc, id, deps.linkApp);
    pedidos = pedido ? [pedido] : [];
  } else if (corpo.tarefa === 'orcamento_enviado') {
    const id = String(corpo.orcamentoId ?? '');
    if (!UUID_RE.test(id)) return json({ ok: false, code: 'invalid_input' }, 400);
    const pedido = await pedidoOrcamentoEnviado(deps.svc, id, deps.linkApp);
    pedidos = pedido ? [pedido] : [];
  } else if (corpo.tarefa === 'orcamento_vencendo') {
    const id = String(corpo.orcamentoId ?? '');
    if (!UUID_RE.test(id)) return json({ ok: false, code: 'invalid_input' }, 400);
    const pedido = await pedidoOrcamentoVencendo(deps.svc, id, deps.linkApp);
    pedidos = pedido ? [pedido] : [];
  } else if (corpo.tarefa === 'parabens_cliente') {
    const id = String(corpo.envioId ?? '');
    if (!UUID_RE.test(id)) return json({ ok: false, code: 'invalid_input' }, 400);
    const pedido = await pedidoParabensCliente(deps.svc, id, deps.linkApp);
    pedidos = pedido ? [pedido] : [];
  } else if (corpo.tarefa === 'orientacoes_cliente') {
    const id = String(corpo.orientacaoId ?? '');
    if (!UUID_RE.test(id)) return json({ ok: false, code: 'invalid_input' }, 400);
    const pedido = await pedidoOrientacoesCliente(deps.svc, id, deps.linkApp);
    pedidos = pedido ? [pedido] : [];
  } else if (corpo.tarefa === 'avaliacao_lembrete') {
    const id = String(corpo.agendamentoId ?? '');
    if (!UUID_RE.test(id)) return json({ ok: false, code: 'invalid_input' }, 400);
    const pedido = await pedidoAvaliacaoLembrete(deps.svc, id, deps.linkApp);
    pedidos = pedido ? [pedido] : [];
  } else {
    pedidos = await pedidosTrialAcabando(deps.svc, agora, deps.linkApp);
  }

  // Um envio que falha não impede os outros; o detalhe fica no log.
  const resumo = { ok: true, enviados: 0, pulados: 0, falhas: 0 };
  for (const pedido of pedidos) {
    const r = await enviarEmail(envio, pedido);
    if (!r.ok) {
      resumo.falhas++;
      console.error(`[send-email] ${corpo.tarefa}: ${JSON.stringify(r)}`);
    } else if ('pulado' in r) resumo.pulados++;
    else resumo.enviados++;
  }
  return json(resumo);
}
