// ============================================================================
// E-mails que o banco dispara pela send-email (fase 5, item 5.1). Sem Deno
// (testado em src/edge/emailDisparos.test.ts).
//
//   boas_vindas_conta: trigger em auth.users, quando a cliente cria a conta
//     sozinha pelo app (e a confirma); apresenta o Lembrê.
//   boas_vindas_cliente: trigger em clinica_clientes, quando a clínica
//     cadastra a cliente ou ela aceita o pedido de vínculo; a importação por
//     planilha não dispara. Cadastrada pela equipe, leva o link de criar a
//     senha (auditoria 12/12, V6).
//   convite_equipe: register_user_as_admin, quando a clínica põe um
//     profissional ou admin na equipe; leva o link de criar a senha. Quem entrou sozinha e agendou ('proprio') já
//     recebeu a do Lembrê e a confirmação.
//   agendamento_confirmado: trigger em agendamentos, quando o status vira
//     'confirmado' num horário futuro, sem troca de horário.
//   agendamento_reagendado: trigger em agendamentos, quando o horário muda
//     (pela clínica ou pela cliente) num agendamento em aberto; leva a data
//     anterior, que o trigger manda (o banco já não a tem).
//   trial_acabando: cron diário; avisa nos dias de DIAS_AVISO_TRIAL antes do
//     fim do teste, só quem ainda não escolheu plano.
//   retorno_cliente: fn_retorno_enviar (aviso automático do retorno ou a
//     clínica mandando pela lista); o contato em retornos_contatos diz se é o
//     retorno de um serviço (12.1) ou "sentimos sua falta" (12.2).
//   orcamento_enviado: enviar_orcamento, quando a equipe envia (ou reenvia)
//     um orçamento; o botão abre o link do token, sem login (11.2).
//   orcamento_vencendo: fn_lembrar_orcamentos (cron das 09:05), um lembrete
//     por orçamento que vence em até 2 dias, sem resposta ou aguardando o
//     pagamento online (11.2, PR C3).
//   parabens_cliente: enviar_parabens pelo app (12.3); o envio em
//     aniversarios_envios diz a cliente, a clínica e o cupom de presente.
//   orientacoes_cliente: fn_orientacoes_registrar (14.4), quando o
//     atendimento é concluído ou a equipe envia à mão; a linha em
//     orientacoes_enviadas já traz os nomes e o título.
//   avaliacao_lembrete: fn_lembrar_avaliacoes (cron das 09:10, 12.5), uma vez
//     por atendimento concluído há 2 dias e ainda sem nota; o banco marca
//     avaliacoes_convites.lembrete_em antes de pedir.
// ============================================================================
import type { SupabaseClient } from '../tipos.ts';
import { adminsDaClinica, clinicaParaEmail, primeiroNome } from './destinatarios.ts';
import { DOMINIO_IMPORTADO, emailValido, type PedidoEmail } from './enviar.ts';
import { diaSP, valorBR } from './modelos.ts';

export const TAREFAS = [
  'boas_vindas_conta',
  'boas_vindas_cliente',
  'convite_equipe',
  'agendamento_confirmado',
  'agendamento_reagendado',
  'trial_acabando',
  'retorno_cliente',
  'orcamento_enviado',
  'orcamento_vencendo',
  'parabens_cliente',
  'orientacoes_cliente',
  'avaliacao_lembrete',
] as const;

/** Como a cliente entrou na clínica (clinica_clientes.origem) e se recebe boas-vindas. */
export const ORIGENS_BOAS_VINDAS = ['cadastro_clinica', 'convite'] as const;
export type Tarefa = (typeof TAREFAS)[number];

export function ehTarefa(v: unknown): v is Tarefa {
  return typeof v === 'string' && (TAREFAS as readonly string[]).includes(v);
}

/** Quantos dias antes do fim do teste sai o aviso. */
export const DIAS_AVISO_TRIAL = [3, 1] as const;

/** Monta link absoluto para uma rota do app. */
export type LinkApp = (caminho: string) => string;

/** Link do Auth para criar a senha do e-mail; null se não deu para gerar. */
export type LinkSenha = (email: string) => Promise<string | null>;

/** Link de criar a senha; sem ele (ou e-mail interno), a tela do "Esqueci a senha". */
async function linkCriarSenha(email: string, linkApp: LinkApp, linkSenha?: LinkSenha): Promise<string> {
  const direto = linkSenha && !email.endsWith(DOMINIO_IMPORTADO) ? await linkSenha(email) : null;
  return direto ?? linkApp('/esqueci-senha');
}

/** Dias de `de` até `ate` (AAAA-MM-DD). */
export function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);
}

/** Boas-vindas ao Lembrê para a conta que a cliente criou; null se não é cliente ou falta e-mail. */
export async function pedidoBoasVindasConta(
  svc: SupabaseClient,
  usuarioId: string,
  linkApp: LinkApp,
): Promise<PedidoEmail | null> {
  const { data: perfil } = await svc.from('perfis').select('nome_completo, email, tipo').eq('id', usuarioId).maybeSingle();
  if (!perfil?.email || perfil.tipo !== 'cliente') return null;
  return {
    para: perfil.email,
    modelo: 'boas_vindas_conta',
    dados: { nome: primeiroNome(perfil.nome_completo, 'cliente'), linkClinicas: linkApp('/clinicas') },
    chave: `boas-vindas-conta:${usuarioId}`,
  };
}

/**
 * Boas-vindas da clínica à cliente nova. Cadastrada pela equipe (conta sem
 * confirmação): o botão abre a tela de criar a senha. null sem vínculo ou sem
 * e-mail (a importada sem e-mail é pulada no envio).
 */
export async function pedidoBoasVindasCliente(
  svc: SupabaseClient,
  clinicaId: string,
  clienteId: string,
  linkApp: LinkApp,
  linkSenha?: LinkSenha,
): Promise<PedidoEmail | null> {
  const { data: vinculo } = await svc
    .from('clinica_clientes')
    .select('origem')
    .eq('clinica_id', clinicaId)
    .eq('cliente_id', clienteId)
    .maybeSingle();
  if (!vinculo || !(ORIGENS_BOAS_VINDAS as readonly string[]).includes(vinculo.origem)) return null;

  const { data: cliente } = await svc.from('perfis').select('nome_completo, email').eq('id', clienteId).maybeSingle();
  if (!cliente?.email) return null;
  const { data: c } = await svc
    .from('clinicas')
    .select('nome_comercial, slug, email_contato, endereco')
    .eq('id', clinicaId)
    .maybeSingle();
  if (!c) return null;

  return {
    para: cliente.email,
    modelo: 'boas_vindas_cliente',
    dados: {
      nomeCliente: primeiroNome(cliente.nome_completo, 'cliente'),
      clinica: c.nome_comercial,
      ...(c.endereco ? { endereco: c.endereco } : {}),
      linkAgendar: linkApp(`/c/${encodeURIComponent(c.slug)}`),
      ...(vinculo.origem === 'cadastro_clinica'
        ? { linkCriarSenha: await linkCriarSenha(cliente.email, linkApp, linkSenha) }
        : {}),
    },
    chave: `boas-vindas-cliente:${clinicaId}:${clienteId}`,
    ...(emailValido(c.email_contato) ? { responderPara: c.email_contato } : {}),
  };
}

/**
 * Convite de quem a clínica pôs na equipe (profissional ou admin). null se a
 * pessoa não é da equipe da clínica ou não tem e-mail.
 */
export async function pedidoConviteEquipe(
  svc: SupabaseClient,
  clinicaId: string,
  usuarioId: string,
  linkApp: LinkApp,
  linkSenha?: LinkSenha,
): Promise<PedidoEmail | null> {
  const { data: vinculo } = await svc
    .from('profissional_clinicas')
    .select('papel')
    .eq('clinica_id', clinicaId)
    .eq('profissional_id', usuarioId)
    .maybeSingle();
  if (!vinculo) return null;
  const { data: pessoa } = await svc.from('perfis').select('nome_completo, email').eq('id', usuarioId).maybeSingle();
  if (!pessoa?.email || pessoa.email.endsWith(DOMINIO_IMPORTADO)) return null;
  const { data: c } = await svc.from('clinicas').select('nome_comercial, email_contato').eq('id', clinicaId).maybeSingle();
  if (!c) return null;

  return {
    para: pessoa.email,
    modelo: 'convite_equipe',
    dados: {
      nome: primeiroNome(pessoa.nome_completo),
      clinica: c.nome_comercial,
      acesso: vinculo.papel === 'admin' ? 'Administração' : 'Profissional',
      linkCriarSenha: await linkCriarSenha(pessoa.email, linkApp, linkSenha),
    },
    chave: `convite-equipe:${clinicaId}:${usuarioId}`,
    ...(emailValido(c.email_contato) ? { responderPara: c.email_contato } : {}),
  };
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

/** Status em que o agendamento ainda vai acontecer. */
const STATUS_EM_ABERTO = ['reservado', 'pendente', 'confirmado'];

/**
 * Reagendamento: a data anterior (do trigger) e a nova. null se o agendamento
 * não está em aberto, o horário novo já passou, a data anterior não vale ou
 * falta e-mail.
 */
export async function pedidoReagendamento(
  svc: SupabaseClient,
  agendamentoId: string,
  anteriorEm: string,
  agora: Date,
  linkApp: LinkApp,
): Promise<PedidoEmail | null> {
  const anterior = Date.parse(anteriorEm);
  if (!Number.isFinite(anterior)) return null;
  const { data: ag } = await svc
    .from('agendamentos')
    .select('id, clinica_id, cliente_id, profissional_id, servico_id, data_hora, status')
    .eq('id', agendamentoId)
    .maybeSingle();
  if (!ag || !STATUS_EM_ABERTO.includes(ag.status)) return null;
  const inicio = Date.parse(ag.data_hora);
  if (!(inicio > agora.getTime()) || inicio === anterior) return null;

  const { data: cliente } = await svc.from('perfis').select('nome_completo, email').eq('id', ag.cliente_id).maybeSingle();
  if (!cliente?.email) return null;
  const clinica = await clinicaParaEmail(svc, ag.clinica_id);
  if (!clinica) return null;
  const { data: servico } = await svc.from('servicos').select('nome').eq('id', ag.servico_id).maybeSingle();
  const { data: prof } = await svc.from('perfis').select('nome_completo').eq('id', ag.profissional_id).maybeSingle();

  return {
    para: cliente.email,
    modelo: 'agendamento_reagendado',
    dados: {
      nomeCliente: primeiroNome(cliente.nome_completo, 'cliente'),
      clinica: clinica.nome,
      servico: servico?.nome ?? 'Atendimento',
      ...(prof?.nome_completo ? { profissional: prof.nome_completo } : {}),
      anterior: new Date(anterior).toISOString(),
      inicio: new Date(inicio).toISOString(),
      ...(clinica.endereco ? { endereco: clinica.endereco } : {}),
      linkAgendamentos: linkApp('/agenda'),
    },
    // Cada horário novo, um e-mail.
    chave: `reagendamento:${ag.id}:${inicio}`,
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

/**
 * Aviso de retorno ou "sentimos sua falta", a partir do contato gravado pelo
 * banco. null se o contato não existe, a cliente parou de receber os avisos da
 * clínica ou não tem e-mail.
 */
export async function pedidoRetornoCliente(
  svc: SupabaseClient,
  contatoId: string,
  linkApp: LinkApp,
): Promise<PedidoEmail | null> {
  const { data: contato } = await svc
    .from('retornos_contatos')
    .select('id, clinica_id, cliente_id, tipo, agendamento_id, servico_id')
    .eq('id', contatoId)
    .maybeSingle();
  if (!contato) return null;

  const { data: vinculo } = await svc
    .from('clinica_clientes')
    .select('recebe_retorno, retorno_token')
    .eq('clinica_id', contato.clinica_id)
    .eq('cliente_id', contato.cliente_id)
    .maybeSingle();
  if (!vinculo?.retorno_token || vinculo.recebe_retorno === false) return null;

  const { data: cliente } = await svc.from('perfis').select('nome_completo, email').eq('id', contato.cliente_id).maybeSingle();
  if (!cliente?.email) return null;
  const { data: c } = await svc.from('clinicas').select('nome_comercial, slug, email_contato').eq('id', contato.clinica_id).maybeSingle();
  if (!c) return null;
  const { data: ag } = await svc.from('agendamentos').select('data_hora').eq('id', contato.agendamento_id).maybeSingle();
  if (!ag?.data_hora) return null;

  const slug = encodeURIComponent(c.slug);
  const comum = {
    nomeCliente: primeiroNome(cliente.nome_completo, 'cliente'),
    clinica: c.nome_comercial,
    linkParar: linkApp(`/retorno/parar/${vinculo.retorno_token}`),
  };
  const responder = emailValido(c.email_contato) ? { responderPara: c.email_contato } : {};

  if (contato.tipo === 'retorno') {
    const { data: servico } = await svc.from('servicos').select('nome, retorno_dias').eq('id', contato.servico_id).maybeSingle();
    if (!servico?.nome || !servico.retorno_dias) return null;
    return {
      para: cliente.email,
      modelo: 'retorno_procedimento',
      dados: {
        ...comum,
        servico: servico.nome,
        feitoEm: new Date(ag.data_hora).toISOString(),
        retornoDias: servico.retorno_dias,
        linkAgendar: linkApp(`/c/${slug}/servico-detalhes?id=${encodeURIComponent(contato.servico_id)}`),
      },
      chave: `retorno:${contato.id}`,
      ...responder,
    };
  }
  return {
    para: cliente.email,
    modelo: 'sentimos_sua_falta',
    dados: { ...comum, ultimaVisita: new Date(ag.data_hora).toISOString(), linkAgendar: linkApp(`/c/${slug}`) },
    chave: `sumida:${contato.id}`,
    ...responder,
  };
}

/**
 * Orçamento enviado pela clínica. null se não existe, não está esperando
 * resposta (só 'enviado') ou a cliente não tem e-mail. Reenviar é outro
 * e-mail (a chave leva a data do envio).
 */
export async function pedidoOrcamentoEnviado(
  svc: SupabaseClient,
  orcamentoId: string,
  linkApp: LinkApp,
): Promise<PedidoEmail | null> {
  const { data: o } = await svc
    .from('orcamentos')
    .select('id, clinica_id, cliente_id, profissional_id, status, total, validade, sinal_percentual, token, ultimo_envio_em')
    .eq('id', orcamentoId)
    .maybeSingle();
  if (!o || o.status !== 'enviado' || !o.token) return null;

  const { data: cliente } = await svc.from('perfis').select('nome_completo, email').eq('id', o.cliente_id).maybeSingle();
  if (!cliente?.email) return null;
  const { data: c } = await svc.from('clinicas').select('nome_comercial, email_contato').eq('id', o.clinica_id).maybeSingle();
  if (!c) return null;
  const { data: prof } = o.profissional_id
    ? await svc.from('perfis').select('nome_completo').eq('id', o.profissional_id).maybeSingle()
    : { data: null };

  return {
    para: cliente.email,
    modelo: 'orcamento_enviado',
    dados: {
      nomeCliente: primeiroNome(cliente.nome_completo, 'cliente'),
      clinica: c.nome_comercial,
      ...(prof?.nome_completo ? { profissional: prof.nome_completo } : {}),
      total: Number(o.total),
      validade: String(o.validade).slice(0, 10),
      ...(o.sinal_percentual ? { sinalPercentual: Number(o.sinal_percentual) } : {}),
      linkOrcamento: linkApp(`/orcamento/${encodeURIComponent(o.token)}`),
    },
    chave: `orcamento:${o.id}:${Date.parse(o.ultimo_envio_em ?? '') || 0}`,
    ...(emailValido(c.email_contato) ? { responderPara: c.email_contato } : {}),
  };
}

/**
 * Lembrete de que o orçamento vai vencer. Só sai o que o cron marcou
 * (lembrete_enviado_em) e ainda espera a cliente: sem resposta ('enviado') ou
 * aprovado para pagar online ('aguardando_pagamento', com o quanto falta).
 * Um e-mail por orçamento.
 */
export async function pedidoOrcamentoVencendo(
  svc: SupabaseClient,
  orcamentoId: string,
  linkApp: LinkApp,
): Promise<PedidoEmail | null> {
  const { data: o } = await svc
    .from('orcamentos')
    .select('id, clinica_id, cliente_id, status, total, validade, sinal_percentual, token, lembrete_enviado_em')
    .eq('id', orcamentoId)
    .maybeSingle();
  if (!o || !o.token || !o.lembrete_enviado_em) return null;
  if (o.status !== 'enviado' && o.status !== 'aguardando_pagamento') return null;

  const { data: cliente } = await svc.from('perfis').select('nome_completo, email').eq('id', o.cliente_id).maybeSingle();
  if (!cliente?.email) return null;
  const { data: c } = await svc.from('clinicas').select('nome_comercial, email_contato').eq('id', o.clinica_id).maybeSingle();
  if (!c) return null;

  const total = Number(o.total);
  const sinal = Number(o.sinal_percentual ?? 0);
  // O sinal é arredondado como no process-payment.
  const pagarOnline = sinal > 0 ? Math.round(total * sinal) / 100 : total;
  return {
    para: cliente.email,
    modelo: 'orcamento_vencendo',
    dados: {
      nomeCliente: primeiroNome(cliente.nome_completo, 'cliente'),
      clinica: c.nome_comercial,
      total,
      validade: String(o.validade).slice(0, 10),
      ...(o.status === 'aguardando_pagamento' ? { pagarOnline } : {}),
      linkOrcamento: linkApp(`/orcamento/${encodeURIComponent(o.token)}`),
    },
    chave: `orcamento_vencendo:${o.id}`,
    ...(emailValido(c.email_contato) ? { responderPara: c.email_contato } : {}),
  };
}

/** "10% de desconto" ou "R$ 20,00 de desconto", como o banco escreve no texto. */
export function textoPresente(tipo: string, valor: number): string {
  return tipo === 'percentual'
    ? `${String(Number(valor)).replace('.', ',')}% de desconto`
    : `${valorBR(Number(valor))} de desconto`;
}

/**
 * Parabéns de aniversário pelo app. null se o envio não existe ou não é pelo
 * app, a cliente parou de receber os avisos da clínica ou não tem e-mail. Um
 * e-mail por envio.
 */
export async function pedidoParabensCliente(
  svc: SupabaseClient,
  envioId: string,
  linkApp: LinkApp,
): Promise<PedidoEmail | null> {
  const { data: envio } = await svc
    .from('aniversarios_envios')
    .select('id, clinica_id, cliente_id, canal, cupom_id')
    .eq('id', envioId)
    .maybeSingle();
  if (!envio || envio.canal !== 'app') return null;

  const { data: vinculo } = await svc
    .from('clinica_clientes')
    .select('recebe_retorno, retorno_token')
    .eq('clinica_id', envio.clinica_id)
    .eq('cliente_id', envio.cliente_id)
    .maybeSingle();
  if (!vinculo?.retorno_token || vinculo.recebe_retorno === false) return null;

  const { data: cliente } = await svc.from('perfis').select('nome_completo, email').eq('id', envio.cliente_id).maybeSingle();
  if (!cliente?.email) return null;
  const { data: c } = await svc.from('clinicas').select('nome_comercial, slug, email_contato').eq('id', envio.clinica_id).maybeSingle();
  if (!c) return null;
  const { data: cupom } = envio.cupom_id
    ? await svc.from('cupons_clinica').select('codigo, tipo, valor, fim').eq('id', envio.cupom_id).maybeSingle()
    : { data: null };

  const slug = encodeURIComponent(c.slug);
  const presente = cupom?.codigo && cupom.fim
    ? {
        codigo: cupom.codigo as string,
        desconto: textoPresente(cupom.tipo, cupom.valor),
        validade: String(cupom.fim).slice(0, 10),
      }
    : null;
  return {
    para: cliente.email,
    modelo: 'parabens_aniversario',
    dados: {
      nomeCliente: primeiroNome(cliente.nome_completo, 'cliente'),
      clinica: c.nome_comercial,
      ...(presente ?? {}),
      linkAgendar: linkApp(presente ? `/c/${slug}?cupom=${encodeURIComponent(presente.codigo)}` : `/c/${slug}`),
      linkParar: linkApp(`/retorno/parar/${vinculo.retorno_token}`),
    },
    chave: `parabens:${envio.id}`,
    ...(emailValido(c.email_contato) ? { responderPara: c.email_contato } : {}),
  };
}

/**
 * Orientações pós-procedimento (14.4). null se o envio não existe ou a cliente
 * não tem e-mail válido (conta importada). Um e-mail por envio.
 */
export async function pedidoOrientacoesCliente(
  svc: SupabaseClient,
  orientacaoId: string,
  linkApp: LinkApp,
): Promise<PedidoEmail | null> {
  const { data: o } = await svc
    .from('orientacoes_enviadas')
    .select('id, clinica_id, cliente_id, clinica_nome, servico_nome, profissional_nome, data_atendimento, titulo')
    .eq('id', orientacaoId)
    .maybeSingle();
  if (!o) return null;

  const { data: cliente } = await svc.from('perfis').select('nome_completo, email').eq('id', o.cliente_id).maybeSingle();
  if (!cliente?.email || !emailValido(cliente.email) || String(cliente.email).endsWith(DOMINIO_IMPORTADO)) return null;
  const { data: c } = await svc.from('clinicas').select('nome_comercial, email_contato').eq('id', o.clinica_id).maybeSingle();

  const titulo = String(o.titulo ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return {
    para: cliente.email,
    modelo: 'orientacoes_pos',
    dados: {
      nomeCliente: primeiroNome(cliente.nome_completo, 'cliente'),
      clinica: c?.nome_comercial ?? o.clinica_nome,
      titulo: titulo || 'Cuidados depois do atendimento',
      ...(o.servico_nome ? { servico: o.servico_nome } : {}),
      ...(o.profissional_nome ? { profissional: o.profissional_nome } : {}),
      ...(o.data_atendimento ? { data: diaSP(String(o.data_atendimento)) } : {}),
      linkVer: linkApp(`/minhas-orientacoes/${o.id}`),
    },
    chave: `orientacoes:${o.id}`,
    ...(c && emailValido(c.email_contato) ? { responderPara: c.email_contato } : {}),
  };
}

/**
 * Lembrete de avaliar o atendimento (12.5). null se o banco não marcou o
 * lembrete, se a cliente já avaliou ou se ela não tem e-mail válido. Um
 * e-mail por atendimento.
 */
export async function pedidoAvaliacaoLembrete(
  svc: SupabaseClient,
  agendamentoId: string,
  linkApp: LinkApp,
): Promise<PedidoEmail | null> {
  const { data: convite } = await svc
    .from('avaliacoes_convites')
    .select('agendamento_id, clinica_id, cliente_id, lembrete_em, lembrete_email')
    .eq('agendamento_id', agendamentoId)
    .maybeSingle();
  if (!convite || !convite.lembrete_em || !convite.lembrete_email) return null;

  const { data: avaliada } = await svc.from('avaliacoes').select('id').eq('agendamento_id', agendamentoId).maybeSingle();
  if (avaliada) return null;

  const { data: cliente } = await svc.from('perfis').select('nome_completo, email').eq('id', convite.cliente_id).maybeSingle();
  if (!cliente?.email || !emailValido(cliente.email) || String(cliente.email).endsWith(DOMINIO_IMPORTADO)) return null;
  const { data: c } = await svc.from('clinicas').select('nome_comercial, email_contato').eq('id', convite.clinica_id).maybeSingle();
  if (!c) return null;

  const { data: ag } = await svc
    .from('agendamentos')
    .select('id, data_hora, servico_id, profissional_id')
    .eq('id', agendamentoId)
    .maybeSingle();
  const { data: servico } = ag?.servico_id
    ? await svc.from('servicos').select('nome').eq('id', ag.servico_id).maybeSingle()
    : { data: null };
  const { data: prof } = ag?.profissional_id
    ? await svc.from('perfis').select('nome_completo').eq('id', ag.profissional_id).maybeSingle()
    : { data: null };

  return {
    para: cliente.email,
    modelo: 'avaliacao_lembrete',
    dados: {
      nomeCliente: primeiroNome(cliente.nome_completo, 'cliente'),
      clinica: c.nome_comercial,
      ...(servico?.nome ? { servico: servico.nome } : {}),
      ...(prof?.nome_completo ? { profissional: prof.nome_completo } : {}),
      ...(ag?.data_hora ? { data: diaSP(String(ag.data_hora)) } : {}),
      linkAvaliar: linkApp(`/avaliar-atendimento?id=${encodeURIComponent(agendamentoId)}`),
    },
    chave: `avaliacao_lembrete:${agendamentoId}`,
    ...(emailValido(c.email_contato) ? { responderPara: c.email_contato } : {}),
  };
}
