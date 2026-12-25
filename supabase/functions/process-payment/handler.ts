// ============================================================================
// process-payment: a regra, sem Deno.serve nem variáveis de ambiente.
// ----------------------------------------------------------------------------
// index.ts liga as dependências reais (Supabase e Asaas) e chama
// processarPagamento. Os testes (src/edge/processPayment.test.ts) chamam com
// dependências falsas. Explicação do fluxo em index.ts.
// ============================================================================
import type * as Asaas from '../_shared/asaas.ts';
import type { AsaasAmbiente } from '../_shared/asaas.ts';
import { markAppointmentPaid } from '../_shared/appointmentPayment.ts';
import {
  MENSAGEM_NAO_CANCELOU,
  cartaoPendenteServe,
  cobrancaCancelada,
  linkAsaasSeguro,
  metodoAceito,
  parcelasDaCobranca,
  pixAindaVale,
  pixPendenteServe,
} from '../_shared/pagamentoCliente.ts';
import { mensagemPublica } from '../_shared/seguranca.ts';
import { fail, json, lerCorpo, preflight } from '../_shared/http.ts';
import type { SegredosPagamento, SupabaseClient } from '../_shared/tipos.ts';

/** O que a função usa de fora. */
export type DepsPagamento = {
  /** Usuário do JWT do pedido (null se inválido). */
  usuario: () => Promise<{ id: string; email?: string | null } | null>;
  /** Cliente Supabase com a service role. */
  svc: SupabaseClient;
  /** Chamadas ao Asaas (as de _shared/asaas.ts). */
  asaas: Pick<
    typeof Asaas,
    'getPayment' | 'cancelPayment' | 'findOrCreateCustomer' | 'createPayment' | 'isPaidStatus'
  >;
  /** Relógio (os testes fixam a data). */
  agora?: () => Date;
};

/** O que está sendo pago, com o valor lido do banco. */
type Alvo = {
  campo: 'agendamento_id' | 'pacote_contratado_id' | 'orcamento_id';
  id: string;
  clinicaId: string;
  base: number;
  descricao: string;
  /** Orçamento: o % do sinal é o do orçamento, não o da clínica. */
  pctSinal?: number | null;
  /** Política de faltas: a reserva pede sinal mesmo sem a clínica oferecer. */
  sinalExigido?: boolean;
};

/** Hoje em Brasília (a validade do orçamento é uma data local). */
function hojeSP(agora: Date): string {
  return new Date(agora.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

export async function processarPagamento(req: Request, deps: DepsPagamento): Promise<Response> {
  const resposta = preflight(req);
  if (resposta) return resposta;

  const { svc, asaas } = deps;
  const agora = deps.agora ?? (() => new Date());
  const hoje = agora().toISOString().slice(0, 10);

  const user = await deps.usuario();
  if (!user) return fail('unauthorized');

  // Resultados de negócio voltam como HTTP 200 com `ok:false` (fail) para o
  // frontend ramificar sem ler o corpo de um erro do functions.invoke.
  const body = await lerCorpo<{
    appointmentId: string;
    /** Contrato de pacote (no lugar do agendamento): sempre o valor todo. */
    contratoId: string;
    /** Orçamento aprovado para pagar online: o sinal (se houver) ou o total. */
    orcamentoId: string;
    metodo: 'pix' | 'cartao_credito';
    tipo: 'total' | 'sinal';
    parcelas: number;
    /** CPF digitado no checkout (quando o perfil não tem). */
    cpf: string;
    /** Cancela esta cobrança pendente para a cliente escolher outra forma. */
    cancelarTransacaoId: string;
  }>(req);
  if (!body) return fail('invalid_json');

  if (body.cancelarTransacaoId) {
    if (body.appointmentId || body.contratoId || body.orcamentoId || body.metodo) return fail('invalid_input');
    return cancelarCobranca(body.cancelarTransacaoId, user.id, deps);
  }

  const { appointmentId, contratoId, orcamentoId, metodo, tipo = 'total', parcelas = 1 } = body;
  if (
    [appointmentId, contratoId, orcamentoId].filter(Boolean).length !== 1 ||
    (metodo !== 'pix' && metodo !== 'cartao_credito') ||
    (tipo !== 'total' && tipo !== 'sinal') ||
    (contratoId && tipo !== 'total')
  ) {
    return fail('invalid_input');
  }

  // O que está sendo pago: o agendamento ou o contrato do pacote. O valor
  // sai do banco; o app só diz qual é.
  let alvo: Alvo;
  if (orcamentoId) {
    const { data: orc, error: orcErr } = await svc
      .from('orcamentos')
      .select('id, clinica_id, cliente_id, status, total, sinal_percentual, validade')
      .eq('id', orcamentoId)
      .maybeSingle();
    if (orcErr || !orc) return fail('quote_not_found');
    if (orc.cliente_id !== user.id) return fail('forbidden');
    if (orc.status === 'aprovado') return fail('already_paid');
    // Só o orçamento aprovado para pagar online, dentro da validade.
    if (orc.status !== 'aguardando_pagamento' || String(orc.validade) < hojeSP(agora())) {
      return fail('quote_not_payable', 'Este orçamento não está mais disponível para pagamento.');
    }
    // Sinal só quando o orçamento tem sinal.
    if (tipo === 'sinal' && orc.sinal_percentual == null) return fail('invalid_input');
    alvo = {
      campo: 'orcamento_id',
      id: orc.id,
      clinicaId: orc.clinica_id,
      base: Number(orc.total ?? 0),
      descricao: `Orçamento ${orc.id}`,
      pctSinal: orc.sinal_percentual == null ? null : Number(orc.sinal_percentual),
    };
  } else if (contratoId) {
    const { data: pc, error: pcErr } = await svc
      .from('pacotes_contratados')
      .select('id, clinica_id, cliente_id, valor_pago, pago, status')
      .eq('id', contratoId)
      .maybeSingle();
    if (pcErr || !pc) return fail('package_not_found');
    if (pc.cliente_id !== user.id) return fail('forbidden');
    if (pc.pago) return fail('already_paid');
    if (pc.status !== 'ativo') {
      return fail('package_not_payable', 'Este pacote não está mais disponível para pagamento.');
    }
    alvo = {
      campo: 'pacote_contratado_id',
      id: pc.id,
      clinicaId: pc.clinica_id,
      base: Number(pc.valor_pago ?? 0),
      descricao: `Pacote ${pc.id}`,
    };
  } else {
    // Agendamento + autorização (o cliente só paga o próprio).
    const { data: ag, error: agErr } = await svc
      .from('agendamentos')
      .select('id, clinica_id, cliente_id, valor_total, valor_original, pago, status, data_hora, sinal_exigido_ate')
      .eq('id', appointmentId)
      .maybeSingle();
    if (agErr || !ag) return fail('appointment_not_found');
    if (ag.cliente_id !== user.id) return fail('forbidden');
    if (ag.pago) return fail('already_paid');
    // Só agendamento ativo e futuro recebe pagamento online.
    if (
      (ag.status !== 'pendente' && ag.status !== 'confirmado') ||
      !(new Date(ag.data_hora).getTime() > agora().getTime())
    ) {
      return fail('appointment_not_payable', 'Este agendamento não está mais disponível para pagamento.');
    }
    alvo = {
      campo: 'agendamento_id',
      id: ag.id,
      clinicaId: ag.clinica_id,
      base: Number(ag.valor_total ?? 0),
      descricao: `Agendamento ${ag.id}`,
      sinalExigido: ag.sinal_exigido_ate != null,
    };
  }
  const ehPacote = alvo.campo === 'pacote_contratado_id';
  const ehOrcamento = alvo.campo === 'orcamento_id';

  // Config de pagamento da clínica (a chave de API vem do Vault).
  const { data: cfgRow } = await svc
    .from('pagamentos_config')
    .select('aceita_pix, aceita_cartao, permite_sinal, percentual_sinal')
    .eq('clinica_id', alvo.clinicaId)
    .maybeSingle();
  const { data: seg } = await svc.rpc('pagamento_segredos', { p_clinica: alvo.clinicaId }).maybeSingle();
  const s = seg as SegredosPagamento | null;
  if (!cfgRow || !s || !s.ativo || s.provedor !== 'asaas' || !s.chave_api) {
    return fail('gateway_not_configured');
  }
  // A clínica pode desligar PIX ou cartão; o servidor respeita (C14).
  if (!metodoAceito(cfgRow, metodo)) {
    return fail('method_not_accepted', 'Esta clínica não aceita esta forma de pagamento.');
  }
  const qtdParcelas = parcelasDaCobranca(metodo, parcelas);
  const chave = s.chave_api as string;
  const ambiente = (s.ambiente === 'producao' ? 'producao' : 'sandbox') as AsaasAmbiente;

  // Valor recalculado no servidor.
  const base = alvo.base;
  const pct = ehOrcamento
    ? Math.min(Math.max(Number(alvo.pctSinal ?? 100), 1), 100)
    : cfgRow.permite_sinal || alvo.sinalExigido
      ? Math.min(Math.max(Number(cfgRow.percentual_sinal ?? 50), 1), 100)
      : 100;
  const valor = tipo === 'sinal' ? Math.round(base * pct) / 100 : base;
  if (!(valor > 0)) return fail('invalid_amount');

  // Cobranças pendentes deste agendamento ou pacote: no máximo um Pix (item
  // 1.6) e um cartão (item 2.14), garantido pelo banco.
  const { data: pendentes } = await svc
    .from('pagamentos_transacoes')
    .select('id, metodo, tipo, valor, parcelas, criado_em, pix_payload, pix_qr_base64, link_pagamento, gateway_payment_id')
    .eq(alvo.campo, alvo.id)
    .in('metodo', ['pix', 'cartao_credito'])
    .eq('status', 'pendente');
  for (const p of pendentes ?? []) {
    // Status no Asaas; null quando o Asaas não respondeu.
    let statusAsaas: string | null = null;
    if (p.gateway_payment_id) {
      try {
        statusAsaas = (await asaas.getPayment(ambiente, chave, p.gateway_payment_id)).status;
      } catch {
        statusAsaas = null;
      }
    }
    const aindaVale = statusAsaas === null || pixAindaVale(statusAsaas);
    // Mesmo Pix ainda valendo: devolve o mesmo QR.
    if (metodo === 'pix' && p.metodo === 'pix' && pixPendenteServe(p, { tipo, valor, hoje }) && aindaVale) {
      return json({
        ok: true,
        status: 'pendente',
        transacaoId: p.id,
        reaproveitado: true,
        pix: { payload: p.pix_payload, qrBase64: p.pix_qr_base64 },
      });
    }
    // Mesmo cartão ainda valendo: devolve a mesma página de pagamento.
    if (
      metodo === 'cartao_credito' &&
      p.metodo === 'cartao_credito' &&
      cartaoPendenteServe(p, { tipo, valor, parcelas: qtdParcelas, hoje }) &&
      aindaVale
    ) {
      return json({
        ok: true,
        status: 'pendente',
        transacaoId: p.id,
        reaproveitado: true,
        linkPagamento: linkAsaasSeguro(p.link_pagamento),
      });
    }
    // Já pago no Asaas e o aviso ainda não chegou: não cobra de novo.
    if (statusAsaas !== null && asaas.isPaidStatus(statusAsaas)) {
      return fail(
        'payment_in_progress',
        ehOrcamento
          ? 'Já recebemos o pagamento deste orçamento. A confirmação chega em instantes.'
          : ehPacote
            ? 'Já recebemos o pagamento deste pacote. A confirmação chega em instantes.'
            : 'Já recebemos o pagamento deste agendamento. A confirmação chega em instantes.',
      );
    }
    // Não serve mais (outro valor, outro dia, vencido) ou a pessoa trocou de
    // forma de pagamento: cancela no Asaas. Se ainda assim for pago, o webhook
    // confirma.
    if (p.gateway_payment_id) {
      if (!(await cobrancaCancelada(asaas, ambiente, chave, p.gateway_payment_id))) {
        return fail('previous_charge_active', MENSAGEM_NAO_CANCELOU);
      }
    }
    await svc
      .from('pagamentos_transacoes')
      .update({
        status: 'falhou',
        mensagem: p.metodo === 'pix' ? 'Pix substituído por uma nova cobrança.' : 'Cartão substituído por uma nova cobrança.',
      })
      .eq('id', p.id)
      .eq('status', 'pendente');
  }

  // Dados do cliente (perfil global). O CPF (perfis.cpf) é coletado no checkout
  // online e exigido pelo Asaas p/ criar a cobrança.
  const { data: perfil } = await svc
    .from('perfis')
    .select('nome_completo, email, telefone, cpf')
    .eq('id', user.id)
    .maybeSingle();
  const cpfCnpj =
    (perfil?.cpf as string | undefined)?.replace(/\D/g, '') ||
    (typeof body.cpf === 'string' ? body.cpf.replace(/\D/g, '') : '') ||
    null;
  if (!cpfCnpj) return fail('cpf_required');

  try {
    const customerId = await asaas.findOrCreateCustomer(ambiente, chave, {
      name: perfil?.nome_completo ?? 'Cliente',
      email: perfil?.email ?? user.email,
      cpfCnpj,
      mobilePhone: perfil?.telefone ?? null,
      // Cliente do Asaas preso a este usuário, não ao CPF digitado (C20).
      externalReference: user.id,
    });

    const payment = await asaas.createPayment(ambiente, chave, {
      customerId,
      metodo,
      valor,
      parcelas: qtdParcelas,
      dueDate: hoje,
      description: alvo.descricao,
      externalReference: alvo.id,
    });

    // Cartão: sem a página do Asaas não há onde pagar. Não deixa cobrança órfã.
    const linkPagamento = metodo === 'cartao_credito' ? linkAsaasSeguro(payment.invoiceUrl) : null;
    if (metodo === 'cartao_credito' && !linkPagamento) {
      await asaas.cancelPayment(ambiente, chave, payment.id).catch(() => {});
      throw new Error(`invoiceUrl ausente ou fora do Asaas: ${payment.invoiceUrl ?? '(vazio)'}`);
    }

    const confirmed = asaas.isPaidStatus(payment.status);

    const { data: tx, error: txErr } = await svc
      .from('pagamentos_transacoes')
      .insert({
        clinica_id: alvo.clinicaId,
        [alvo.campo]: alvo.id,
        cliente_id: user.id,
        provedor: 'asaas',
        gateway_payment_id: payment.id,
        metodo,
        tipo,
        parcelas: qtdParcelas,
        valor,
        status: confirmed ? 'confirmado' : 'pendente',
        pix_payload: payment.pixPayload ?? null,
        pix_qr_base64: payment.pixQrBase64 ?? null,
        link_pagamento: linkPagamento,
      })
      .select('id')
      .single();
    // Dois pedidos ao mesmo tempo (clique duplo, duas abas): o índice único
    // deixa um só pendente por forma de pagamento. Este cancela a cobrança que
    // acabou de criar e devolve a que ganhou.
    if (txErr?.code === '23505') {
      await asaas.cancelPayment(ambiente, chave, payment.id).catch(() => {});
      const { data: outro } = await svc
        .from('pagamentos_transacoes')
        .select('id, pix_payload, pix_qr_base64, link_pagamento')
        .eq(alvo.campo, alvo.id)
        .eq('metodo', metodo)
        .eq('status', 'pendente')
        .maybeSingle();
      if (metodo === 'pix' && outro?.pix_payload) {
        return json({
          ok: true,
          status: 'pendente',
          transacaoId: outro.id,
          reaproveitado: true,
          pix: { payload: outro.pix_payload, qrBase64: outro.pix_qr_base64 },
        });
      }
      if (metodo === 'cartao_credito' && linkAsaasSeguro(outro?.link_pagamento)) {
        return json({
          ok: true,
          status: 'pendente',
          transacaoId: outro!.id,
          reaproveitado: true,
          linkPagamento: linkAsaasSeguro(outro!.link_pagamento),
        });
      }
    }
    if (txErr) throw txErr;

    // Cobrança já paga na criação (raro) → marca o agendamento ou o pacote
    // pago. Se ele mudou durante a cobrança, não é confirmado e fica para a
    // clínica devolver o valor.
    if (confirmed && !(await markAppointmentPaid(svc, tx.id))) {
      if (ehOrcamento) {
        return fail('quote_not_payable', 'O orçamento mudou durante o pagamento. A clínica vai devolver o valor.');
      }
      return ehPacote
        ? fail('package_not_payable', 'O pacote mudou durante o pagamento. A clínica vai devolver o valor.')
        : fail('appointment_not_payable', 'O agendamento mudou durante o pagamento. A clínica vai devolver o valor.');
    }

    return json({
      ok: true,
      status: confirmed ? 'confirmado' : 'pendente',
      transacaoId: tx.id,
      pix: payment.pixPayload ? { payload: payment.pixPayload, qrBase64: payment.pixQrBase64 } : undefined,
      linkPagamento: linkPagamento ?? undefined,
    });
  } catch (e) {
    return fail('gateway_error', mensagemPublica(e, 'process-payment'));
  }
}

/**
 * A cliente desistiu da cobrança gerada (Pix ou cartão) para pagar de outro
 * jeito: cancela no Asaas e marca a transação. Se já foi paga e o aviso ainda
 * não chegou, não cancela.
 */
async function cancelarCobranca(transacaoId: string, clienteId: string, deps: DepsPagamento): Promise<Response> {
  const { svc, asaas } = deps;
  const { data: tx } = await svc
    .from('pagamentos_transacoes')
    .select('id, cliente_id, clinica_id, status, gateway_payment_id')
    .eq('id', transacaoId)
    .maybeSingle();
  if (!tx) return fail('payment_not_found');
  if (tx.cliente_id !== clienteId) return fail('forbidden');
  if (tx.status === 'confirmado') return fail('already_paid');
  if (tx.status !== 'pendente') return json({ ok: true, cancelada: true });

  if (tx.gateway_payment_id) {
    const { data: seg } = await svc.rpc('pagamento_segredos', { p_clinica: tx.clinica_id }).maybeSingle();
    const s = seg as SegredosPagamento | null;
    if (!s || !s.chave_api) return fail('gateway_not_configured');
    const chave = s.chave_api as string;
    const ambiente = (s.ambiente === 'producao' ? 'producao' : 'sandbox') as AsaasAmbiente;
    let statusAsaas: string | null = null;
    try {
      statusAsaas = (await asaas.getPayment(ambiente, chave, tx.gateway_payment_id)).status;
    } catch {
      statusAsaas = null;
    }
    if (statusAsaas !== null && asaas.isPaidStatus(statusAsaas)) {
      return fail('payment_in_progress', 'Já recebemos este pagamento. A confirmação chega em instantes.');
    }
    if (!(await cobrancaCancelada(asaas, ambiente, chave, tx.gateway_payment_id))) {
      return fail('previous_charge_active', MENSAGEM_NAO_CANCELOU);
    }
  }
  await svc
    .from('pagamentos_transacoes')
    .update({ status: 'falhou', mensagem: 'Cancelada pela cliente para trocar a forma de pagamento.' })
    .eq('id', tx.id)
    .eq('status', 'pendente');
  return json({ ok: true, cancelada: true });
}
