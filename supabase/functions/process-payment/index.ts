// ============================================================================
// Edge Function: process-payment
// ----------------------------------------------------------------------------
// Cria uma cobrança REAL no gateway (Asaas) para um agendamento, a partir do
// checkout do cliente. O valor é recalculado no servidor (não confia no client).
//
// Invocação (cliente autenticado — JWT no Authorization):
//   POST {
//     appointmentId, metodo: 'pix'|'cartao_credito', tipo: 'total'|'sinal',
//     parcelas?
//   }
// O valor cobrado é sempre o valor_total gravado no agendamento (desconto de
// fidelidade já aplicado pelo RPC fidelidade_resgatar). Nada de valor vem do app.
//
// PIX  → retorna { status:'pendente', transacaoId, pix:{ payload, qrBase64 } }.
//        A confirmação chega depois pelo `asaas-webhook` (marca o agendamento pago).
//        Um Pix pendente do mesmo agendamento, mesmo tipo e valor, criado hoje,
//        é devolvido de novo em vez de criar outro (item 1.6). O que não serve
//        mais é cancelado no Asaas e marcado como 'falhou'.
// Cartão → o número do cartão não passa por aqui (item 2.14). A cobrança é
//        criada sem ele e volta { status:'pendente', transacaoId, linkPagamento }:
//        a página do Asaas onde a pessoa digita o cartão. A confirmação chega
//        pelo `asaas-webhook`. Um cartão pendente do mesmo agendamento, tipo,
//        valor e parcelas, criado hoje, devolve o mesmo link.
//
// Pré-requisitos: pagamentos_config da clínica com ativo=true, provedor='asaas'
// e chave de API salva no Vault (via payment-config). Caso contrário retorna 'gateway_not_configured' e o
// frontend cai no fluxo simulado.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import {
  cancelPayment,
  createPayment,
  findOrCreateCustomer,
  getPayment,
  isPaidStatus,
  type AsaasAmbiente,
} from '../_shared/asaas.ts';
import { markAppointmentPaid } from '../_shared/appointmentPayment.ts';
import {
  cartaoPendenteServe,
  linkAsaasSeguro,
  metodoAceito,
  parcelasDaCobranca,
  pixAindaVale,
  pixPendenteServe,
} from '../_shared/pagamentoCliente.ts';
import { mensagemPublica } from '../_shared/seguranca.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

// Resultados de negócio voltam como HTTP 200 com `ok:false` para o frontend
// poder ramificar sem precisar ler o corpo de um erro do functions.invoke.
function fail(code: string, message?: string): Response {
  return json({ ok: false, code, message });
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
  const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
  const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const authHeader = req.headers.get('Authorization') ?? '';

  // Cliente "como usuário" (valida o JWT) e cliente service (ignora RLS).
  const asUser = createClient(SUPABASE_URL, ANON, {
    global: { headers: { Authorization: authHeader } },
  });
  const svc = createClient(SUPABASE_URL, SERVICE);

  const { data: userData } = await asUser.auth.getUser();
  const user = userData?.user;
  if (!user) return fail('unauthorized');

  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail('invalid_json');
  }

  const { appointmentId, metodo, tipo = 'total', parcelas = 1 } = body ?? {};
  if (
    !appointmentId ||
    (metodo !== 'pix' && metodo !== 'cartao_credito') ||
    (tipo !== 'total' && tipo !== 'sinal')
  ) {
    return fail('invalid_input');
  }

  // Agendamento + autorização (o cliente só paga o próprio).
  const { data: ag, error: agErr } = await svc
    .from('agendamentos')
    .select('id, clinica_id, cliente_id, valor_total, valor_original, pago, status, data_hora')
    .eq('id', appointmentId)
    .maybeSingle();
  if (agErr || !ag) return fail('appointment_not_found');
  if (ag.cliente_id !== user.id) return fail('forbidden');
  if (ag.pago) return fail('already_paid');
  // Só agendamento ativo e futuro recebe pagamento online.
  if (
    (ag.status !== 'pendente' && ag.status !== 'confirmado') ||
    !(new Date(ag.data_hora).getTime() > Date.now())
  ) {
    return fail('appointment_not_payable', 'Este agendamento não está mais disponível para pagamento.');
  }

  // Config de pagamento da clínica (a chave de API vem do Vault).
  const { data: cfgRow } = await svc
    .from('pagamentos_config')
    .select('aceita_pix, aceita_cartao, permite_sinal, percentual_sinal')
    .eq('clinica_id', ag.clinica_id)
    .maybeSingle();
  const { data: seg } = await svc.rpc('pagamento_segredos', { p_clinica: ag.clinica_id }).maybeSingle();
  // deno-lint-ignore no-explicit-any
  const s = seg as any;
  if (!cfgRow || !s || !s.ativo || s.provedor !== 'asaas' || !s.chave_api) {
    return fail('gateway_not_configured');
  }
  // A clínica pode desligar PIX ou cartão; o servidor respeita (C14).
  if (!metodoAceito(cfgRow, metodo)) {
    return fail('method_not_accepted', 'Esta clínica não aceita esta forma de pagamento.');
  }
  const qtdParcelas = parcelasDaCobranca(metodo, parcelas);
  const cfg = { ...cfgRow, ambiente: s.ambiente as string, chave_api: s.chave_api as string };
  const ambiente = (cfg.ambiente === 'producao' ? 'producao' : 'sandbox') as AsaasAmbiente;

  // Valor recalculado no servidor.
  const base = Number(ag.valor_total ?? 0);
  const pct = cfg.permite_sinal ? Math.min(Math.max(Number(cfg.percentual_sinal ?? 50), 1), 100) : 100;
  const valor = tipo === 'sinal' ? Math.round(base * pct) / 100 : base;
  if (!(valor > 0)) return fail('invalid_amount');

  // Cobranças pendentes deste agendamento: no máximo um Pix (item 1.6) e um
  // cartão (item 2.14), garantido pelo banco.
  const hoje = today();
  const { data: pendentes } = await svc
    .from('pagamentos_transacoes')
    .select('id, metodo, tipo, valor, parcelas, criado_em, pix_payload, pix_qr_base64, link_pagamento, gateway_payment_id')
    .eq('agendamento_id', appointmentId)
    .in('metodo', ['pix', 'cartao_credito'])
    .eq('status', 'pendente');
  for (const p of pendentes ?? []) {
    // Status no Asaas; null quando o Asaas não respondeu.
    let statusAsaas: string | null = null;
    if (p.gateway_payment_id) {
      try {
        statusAsaas = (await getPayment(ambiente, cfg.chave_api, p.gateway_payment_id)).status;
      } catch {
        statusAsaas = null;
      }
    }
    const aindaVale = statusAsaas === null || pixAindaVale(statusAsaas);
    // Mesmo Pix ainda valendo: devolve o mesmo QR.
    if (
      metodo === 'pix' &&
      p.metodo === 'pix' &&
      pixPendenteServe(p, { tipo, valor, hoje }) &&
      aindaVale
    ) {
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
    if (statusAsaas !== null && isPaidStatus(statusAsaas)) {
      return fail(
        'payment_in_progress',
        'Já recebemos o pagamento deste agendamento. A confirmação chega em instantes.',
      );
    }
    // Não serve mais (outro valor, outro dia, vencido) ou a pessoa trocou de
    // forma de pagamento: cancela no Asaas. Se ainda assim for pago, o webhook
    // confirma.
    if (p.gateway_payment_id) {
      await cancelPayment(ambiente, cfg.chave_api, p.gateway_payment_id).catch(() => {});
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
    (body?.cpf as string | undefined)?.replace(/\D/g, '') ||
    null;
  if (!cpfCnpj) return fail('cpf_required');

  try {
    const customerId = await findOrCreateCustomer(ambiente, cfg.chave_api, {
      name: perfil?.nome_completo ?? 'Cliente',
      email: perfil?.email ?? user.email,
      cpfCnpj,
      mobilePhone: perfil?.telefone ?? null,
      // Cliente do Asaas preso a este usuário, não ao CPF digitado (C20).
      externalReference: user.id,
    });

    const payment = await createPayment(ambiente, cfg.chave_api, {
      customerId,
      metodo,
      valor,
      parcelas: qtdParcelas,
      dueDate: today(),
      description: `Agendamento ${appointmentId}`,
      externalReference: appointmentId,
    });

    // Cartão: sem a página do Asaas não há onde pagar. Não deixa cobrança órfã.
    const linkPagamento = metodo === 'cartao_credito' ? linkAsaasSeguro(payment.invoiceUrl) : null;
    if (metodo === 'cartao_credito' && !linkPagamento) {
      await cancelPayment(ambiente, cfg.chave_api, payment.id).catch(() => {});
      throw new Error(`invoiceUrl ausente ou fora do Asaas: ${payment.invoiceUrl ?? '(vazio)'}`);
    }

    const confirmed = isPaidStatus(payment.status);

    const { data: tx, error: txErr } = await svc
      .from('pagamentos_transacoes')
      .insert({
        clinica_id: ag.clinica_id,
        agendamento_id: appointmentId,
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
      await cancelPayment(ambiente, cfg.chave_api, payment.id).catch(() => {});
      const { data: outro } = await svc
        .from('pagamentos_transacoes')
        .select('id, pix_payload, pix_qr_base64, link_pagamento')
        .eq('agendamento_id', appointmentId)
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

    // Cobrança já paga na criação (raro) → marca o agendamento pago.
    // Se o agendamento mudou durante a cobrança, ele não é confirmado e fica
    // marcado para a clínica devolver o valor.
    if (confirmed && !(await markAppointmentPaid(svc, tx.id))) {
      return fail(
        'appointment_not_payable',
        'O agendamento mudou durante o pagamento. A clínica vai devolver o valor.',
      );
    }

    return json({
      ok: true,
      status: confirmed ? 'confirmado' : 'pendente',
      transacaoId: tx.id,
      pix: payment.pixPayload
        ? { payload: payment.pixPayload, qrBase64: payment.pixQrBase64 }
        : undefined,
      linkPagamento: linkPagamento ?? undefined,
    });
  } catch (e) {
    return fail('gateway_error', mensagemPublica(e, 'process-payment'));
  }
});
