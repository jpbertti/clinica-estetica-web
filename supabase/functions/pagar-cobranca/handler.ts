// ============================================================================
// pagar-cobranca: a regra, sem Deno.serve nem variáveis de ambiente.
// ----------------------------------------------------------------------------
// index.ts liga as dependências reais (Supabase e Asaas) e chama
// pagarCobranca. Os testes (src/edge/pagarCobranca.test.ts) chamam com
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
  type MetodoCliente,
} from '../_shared/pagamentoCliente.ts';
import { mensagemPublica } from '../_shared/seguranca.ts';
import { fail, ipDoCliente, json, lerCorpo, preflight } from '../_shared/http.ts';
import type { SegredosPagamento, SupabaseClient } from '../_shared/tipos.ts';

/** O que a função usa de fora. */
export type DepsCobranca = {
  /** Cliente Supabase com a service role. */
  svc: SupabaseClient;
  /** Chamadas ao Asaas (as de _shared/asaas.ts). */
  asaas: Pick<typeof Asaas, 'getPayment' | 'cancelPayment' | 'findOrCreateCustomer' | 'createPayment' | 'isPaidStatus'>;
  /** Sal do hash do IP (a URL do projeto). */
  sal: string;
  /** Relógio (os testes fixam a data). */
  agora?: () => Date;
};

type Cobranca = {
  id: string;
  clinica_id: string;
  cliente_id: string | null;
  nome: string;
  telefone: string | null;
  status: string;
  validade: string;
  total: number | string;
  aceita_pix: boolean;
  aceita_cartao: boolean;
  parcelas_max: number;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUNAS_COBRANCA =
  'id, clinica_id, cliente_id, nome, telefone, status, validade, total, aceita_pix, aceita_cartao, parcelas_max';

/** Hoje em Brasília (a validade do link é uma data local). */
function hojeSP(agora: Date): string {
  return new Date(agora.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Chave da clínica no Vault; null se o Asaas não estiver ligado. */
async function segredosDaClinica(
  svc: SupabaseClient,
  clinicaId: string,
): Promise<{ chave: string; ambiente: AsaasAmbiente } | null> {
  const { data: seg } = await svc.rpc('pagamento_segredos', { p_clinica: clinicaId }).maybeSingle();
  const s = seg as SegredosPagamento | null;
  if (!s || !s.ativo || s.provedor !== 'asaas' || !s.chave_api) return null;
  return { chave: s.chave_api as string, ambiente: (s.ambiente === 'producao' ? 'producao' : 'sandbox') as AsaasAmbiente };
}

export async function pagarCobranca(req: Request, deps: DepsCobranca): Promise<Response> {
  const resposta = preflight(req);
  if (resposta) return resposta;

  const body = await lerCorpo<{
    /** Token do link (/pagar/:token). */
    token: string;
    metodo: MetodoCliente;
    parcelas: number;
    /** CPF ou CNPJ de quem paga (o Asaas exige). */
    cpf: string;
    /** Quem paga desistiu desta cobrança pendente para trocar a forma. */
    cancelarTransacaoId: string;
    /** A clínica cancelou o link (ou ele venceu): cancela as cobranças pendentes no Asaas. */
    limparCobrancaId: string;
  }>(req);
  if (!body) return fail('invalid_json');

  if (body.limparCobrancaId !== undefined) {
    if (typeof body.limparCobrancaId !== 'string' || !UUID_RE.test(body.limparCobrancaId)) return fail('invalid_input');
    return limparPendentes(body.limparCobrancaId, deps);
  }

  if (typeof body.token !== 'string' || !UUID_RE.test(body.token)) return fail('invalid_input');
  const { svc, asaas } = deps;
  const agora = deps.agora ?? (() => new Date());

  const { data: cobRow } = await svc.from('cobrancas_avulsas').select(COLUNAS_COBRANCA).eq('token', body.token).maybeSingle();
  const cob = cobRow as Cobranca | null;
  if (!cob) return fail('link_not_found', 'Este link de pagamento não é válido.');

  if (body.cancelarTransacaoId !== undefined) {
    if (typeof body.cancelarTransacaoId !== 'string' || body.metodo) return fail('invalid_input');
    return cancelarCobranca(body.cancelarTransacaoId, cob, deps);
  }

  const metodo = body.metodo;
  if (metodo !== 'pix' && metodo !== 'cartao_credito') return fail('invalid_input');

  if (cob.status === 'paga') return fail('already_paid', 'Este link já foi pago.');
  if (cob.status === 'cancelada' || cob.status === 'estornada') {
    return fail('link_not_payable', 'Este link de pagamento foi cancelado pela clínica.');
  }
  if (cob.status === 'vencida' || String(cob.validade) < hojeSP(agora())) {
    return fail('link_expired', 'Este link de pagamento venceu. Peça um novo à clínica.');
  }

  // Limite por IP e por link: a página não pede login.
  const ipHash = await sha256(`${deps.sal}|${ipDoCliente(req.headers) ?? 'sem-ip'}`);
  const { data: pode, error: errLimite } = await svc.rpc('cobranca_avulsa_tentativa', {
    p_ip_hash: ipHash,
    p_cobranca: cob.id,
  });
  if (errLimite) return fail('server_error', 'Não foi possível gerar a cobrança agora. Tente de novo.');
  if (!pode) return fail('too_many_attempts', 'Muitas tentativas. Espere um pouco e tente de novo.');

  // O link e a clínica precisam aceitar a forma escolhida.
  const { data: cfg } = await svc
    .from('pagamentos_config')
    .select('aceita_pix, aceita_cartao')
    .eq('clinica_id', cob.clinica_id)
    .maybeSingle();
  const seg = await segredosDaClinica(svc, cob.clinica_id);
  if (!cfg || !seg) return fail('gateway_not_configured');
  const aceitaNoLink = metodo === 'pix' ? cob.aceita_pix : cob.aceita_cartao;
  if (!aceitaNoLink || !metodoAceito(cfg, metodo)) {
    return fail('method_not_accepted', 'Esta forma de pagamento não está disponível neste link.');
  }
  const qtdParcelas = Math.min(parcelasDaCobranca(metodo, body.parcelas), Math.max(1, Number(cob.parcelas_max) || 1));
  const valor = Number(cob.total);
  if (!(valor > 0)) return fail('invalid_amount');
  const hoje = agora().toISOString().slice(0, 10);
  const { chave, ambiente } = seg;

  // Cobranças pendentes deste link: no máximo um Pix e um cartão (índice único).
  const { data: pendentes } = await svc
    .from('pagamentos_transacoes')
    .select('id, metodo, tipo, valor, parcelas, criado_em, pix_payload, pix_qr_base64, link_pagamento, gateway_payment_id')
    .eq('cobranca_avulsa_id', cob.id)
    .in('metodo', ['pix', 'cartao_credito'])
    .eq('status', 'pendente');
  for (const p of pendentes ?? []) {
    let statusAsaas: string | null = null;
    if (p.gateway_payment_id) {
      try {
        statusAsaas = (await asaas.getPayment(ambiente, chave, p.gateway_payment_id)).status;
      } catch {
        statusAsaas = null;
      }
    }
    const aindaVale = statusAsaas === null || pixAindaVale(statusAsaas);
    if (metodo === 'pix' && p.metodo === 'pix' && pixPendenteServe(p, { tipo: 'total', valor, hoje }) && aindaVale) {
      return json({
        ok: true,
        status: 'pendente',
        transacaoId: p.id,
        reaproveitado: true,
        pix: { payload: p.pix_payload, qrBase64: p.pix_qr_base64 },
      });
    }
    if (
      metodo === 'cartao_credito' &&
      p.metodo === 'cartao_credito' &&
      cartaoPendenteServe(p, { tipo: 'total', valor, parcelas: qtdParcelas, hoje }) &&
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
      return fail('payment_in_progress', 'Já recebemos este pagamento. A confirmação chega em instantes.');
    }
    // Não serve mais (outro dia, outras parcelas) ou trocou de forma: cancela.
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

  // Quem paga: o nome do link; o e-mail e o CPF do perfil, se for cliente
  // cadastrada (o CPF digitado vale primeiro: pode ser outra pessoa pagando).
  const { data: perfil } = cob.cliente_id
    ? await svc.from('perfis').select('email, cpf').eq('id', cob.cliente_id).maybeSingle()
    : { data: null };
  const cpfDigitado = typeof body.cpf === 'string' ? body.cpf.replace(/\D/g, '') : '';
  const cpfCnpj = cpfDigitado || ((perfil?.cpf as string | undefined) ?? '').replace(/\D/g, '');
  if (cpfCnpj.length !== 11 && cpfCnpj.length !== 14) return fail('cpf_required');

  try {
    const customerId = await asaas.findOrCreateCustomer(ambiente, chave, {
      name: cob.nome,
      email: (perfil?.email as string | undefined) ?? null,
      cpfCnpj,
      mobilePhone: cob.telefone,
      // Cliente do Asaas preso à conta da cliente, ou ao link quando não há conta.
      externalReference: cob.cliente_id ?? `link:${cob.id}`,
    });

    const payment = await asaas.createPayment(ambiente, chave, {
      customerId,
      metodo,
      valor,
      parcelas: qtdParcelas,
      dueDate: hoje,
      description: `Link de pagamento ${cob.id}`,
      externalReference: cob.id,
    });

    const linkPagamento = metodo === 'cartao_credito' ? linkAsaasSeguro(payment.invoiceUrl) : null;
    if (metodo === 'cartao_credito' && !linkPagamento) {
      await asaas.cancelPayment(ambiente, chave, payment.id).catch(() => {});
      throw new Error(`invoiceUrl ausente ou fora do Asaas: ${payment.invoiceUrl ?? '(vazio)'}`);
    }

    const confirmed = asaas.isPaidStatus(payment.status);
    const { data: tx, error: txErr } = await svc
      .from('pagamentos_transacoes')
      .insert({
        clinica_id: cob.clinica_id,
        cobranca_avulsa_id: cob.id,
        cliente_id: cob.cliente_id,
        provedor: 'asaas',
        gateway_payment_id: payment.id,
        metodo,
        tipo: 'total',
        parcelas: qtdParcelas,
        valor,
        status: confirmed ? 'confirmado' : 'pendente',
        pix_payload: payment.pixPayload ?? null,
        pix_qr_base64: payment.pixQrBase64 ?? null,
        link_pagamento: linkPagamento,
      })
      .select('id')
      .single();
    // Dois pedidos ao mesmo tempo: o índice único deixa um só pendente por
    // forma. Este cancela a cobrança que acabou de criar e devolve a que ganhou.
    if (txErr?.code === '23505') {
      await asaas.cancelPayment(ambiente, chave, payment.id).catch(() => {});
      const { data: outro } = await svc
        .from('pagamentos_transacoes')
        .select('id, pix_payload, pix_qr_base64, link_pagamento')
        .eq('cobranca_avulsa_id', cob.id)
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

    // Já pago na criação (raro): aplica agora.
    if (confirmed && !(await markAppointmentPaid(svc, tx.id))) {
      return fail('link_not_payable', 'O link mudou durante o pagamento. A clínica vai devolver o valor.');
    }

    return json({
      ok: true,
      status: confirmed ? 'confirmado' : 'pendente',
      transacaoId: tx.id,
      pix: payment.pixPayload ? { payload: payment.pixPayload, qrBase64: payment.pixQrBase64 } : undefined,
      linkPagamento: linkPagamento ?? undefined,
    });
  } catch (e) {
    return fail('gateway_error', mensagemPublica(e, 'pagar-cobranca'));
  }
}

/**
 * Quem paga desistiu da cobrança gerada (Pix ou cartão) para pagar de outro
 * jeito: cancela no Asaas e marca a transação. Já paga e sem aviso: não cancela.
 */
async function cancelarCobranca(transacaoId: string, cob: Cobranca, deps: DepsCobranca): Promise<Response> {
  const { svc, asaas } = deps;
  if (!UUID_RE.test(transacaoId)) return fail('invalid_input');
  const { data: tx } = await svc
    .from('pagamentos_transacoes')
    .select('id, cobranca_avulsa_id, status, gateway_payment_id')
    .eq('id', transacaoId)
    .maybeSingle();
  if (!tx || tx.cobranca_avulsa_id !== cob.id) return fail('payment_not_found');
  if (tx.status === 'confirmado') return fail('already_paid');
  if (tx.status !== 'pendente') return json({ ok: true, cancelada: true });

  if (tx.gateway_payment_id) {
    const seg = await segredosDaClinica(svc, cob.clinica_id);
    if (!seg) return fail('gateway_not_configured');
    let statusAsaas: string | null = null;
    try {
      statusAsaas = (await asaas.getPayment(seg.ambiente, seg.chave, tx.gateway_payment_id)).status;
    } catch {
      statusAsaas = null;
    }
    if (statusAsaas !== null && asaas.isPaidStatus(statusAsaas)) {
      return fail('payment_in_progress', 'Já recebemos este pagamento. A confirmação chega em instantes.');
    }
    if (!(await cobrancaCancelada(asaas, seg.ambiente, seg.chave, tx.gateway_payment_id))) {
      return fail('previous_charge_active', MENSAGEM_NAO_CANCELOU);
    }
  }
  await svc
    .from('pagamentos_transacoes')
    .update({ status: 'falhou', mensagem: 'Cancelada por quem paga para trocar a forma de pagamento.' })
    .eq('id', tx.id)
    .eq('status', 'pendente');
  return json({ ok: true, cancelada: true });
}

/**
 * Link cancelado pela clínica ou vencido: cancela no Asaas as cobranças ainda
 * pendentes, para ninguém pagar por elas. Não age em link aberto ou pago, por
 * isso não precisa de login.
 */
async function limparPendentes(cobrancaId: string, deps: DepsCobranca): Promise<Response> {
  const { svc, asaas } = deps;
  const { data: cob } = await svc.from('cobrancas_avulsas').select('id, clinica_id, status').eq('id', cobrancaId).maybeSingle();
  if (!cob) return fail('link_not_found');
  if (cob.status !== 'cancelada' && cob.status !== 'vencida') return fail('link_still_open');

  const { data: pendentes } = await svc
    .from('pagamentos_transacoes')
    .select('id, gateway_payment_id')
    .eq('cobranca_avulsa_id', cob.id)
    .eq('status', 'pendente');
  if (!pendentes?.length) return json({ ok: true, canceladas: 0 });

  const seg = await segredosDaClinica(svc, cob.clinica_id);
  let canceladas = 0;
  for (const p of pendentes) {
    if (p.gateway_payment_id && seg) {
      let statusAsaas: string | null = null;
      try {
        statusAsaas = (await asaas.getPayment(seg.ambiente, seg.chave, p.gateway_payment_id)).status;
      } catch {
        statusAsaas = null;
      }
      // Já pago: o webhook confirma, e o banco deixa o valor para devolver.
      if (statusAsaas !== null && asaas.isPaidStatus(statusAsaas)) continue;
      // Não cancelou agora: segue pendente. Se for paga, o banco marca o valor para devolver.
      if (!(await cobrancaCancelada(asaas, seg.ambiente, seg.chave, p.gateway_payment_id))) continue;
    }
    await svc
      .from('pagamentos_transacoes')
      .update({ status: 'falhou', mensagem: 'Link de pagamento cancelado ou vencido.' })
      .eq('id', p.id)
      .eq('status', 'pendente');
    canceladas++;
  }
  return json({ ok: true, canceladas });
}
