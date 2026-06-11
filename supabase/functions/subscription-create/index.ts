// ============================================================================
// Edge Function: subscription-create
// ----------------------------------------------------------------------------
// Cria a assinatura recorrente da MENSALIDADE da clínica na conta Asaas da
// PLATAFORMA (você). Chamada pelo admin da clínica ao assinar/converter o trial.
//
// Invocação (admin da clínica autenticado — JWT):
//   POST {
//     clinicaId, planoId, ciclo: 'mensal'|'semestral'|'anual',
//     forma: 'cartao'|'pix'|'boleto',
//     cpfCnpj?,                              // salvo em clinicas.cpf_cnpj
//     card?: { holderName, number, expiryMonth, expiryYear, ccv }
//   }
//
// Cartão → cobra automático todo ciclo. PIX/Boleto → gera a 1ª fatura (retorna
// QR/linha) e o cliente paga manualmente; as próximas vêm pelo Asaas.
// A confirmação do pagamento chega pelo `asaas-platform-webhook`.
//
// Secrets: ASAAS_PLATFORM_API_KEY, ASAAS_PLATFORM_AMBIENTE (sandbox|producao).
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import {
  createSubscription,
  findOrCreateCustomer,
  getPixQrCode,
  listSubscriptionPayments,
  type AsaasAmbiente,
  type Ciclo,
  type FormaAssinatura,
} from '../_shared/asaas.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
const fail = (code: string, message?: string) => json({ ok: false, code, message });

const MESES: Record<Ciclo, number> = { mensal: 1, semestral: 6, anual: 12 };
const today = () => new Date().toISOString().slice(0, 10);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
  const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
  const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const apiKey = Deno.env.get('ASAAS_PLATFORM_API_KEY');
  const ambiente = (Deno.env.get('ASAAS_PLATFORM_AMBIENTE') === 'producao' ? 'producao' : 'sandbox') as AsaasAmbiente;
  if (!apiKey) return fail('platform_not_configured');

  const asUser = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const svc = createClient(SUPABASE_URL, SERVICE);

  const { data: userData } = await asUser.auth.getUser();
  const user = userData?.user;
  if (!user) return fail('unauthorized');

  let body: any;
  try { body = await req.json(); } catch { return fail('invalid_json'); }
  const { clinicaId, planoId, ciclo, forma, card } = body ?? {};
  if (!clinicaId || !planoId || !['mensal', 'semestral', 'anual'].includes(ciclo) || !['cartao', 'pix', 'boleto'].includes(forma)) {
    return fail('invalid_input');
  }
  if (forma === 'cartao' && !card) return fail('card_required');

  // Autorização: o usuário precisa ser admin ativo da clínica.
  const { data: vinculo } = await svc
    .from('profissional_clinicas')
    .select('id')
    .eq('profissional_id', user.id)
    .eq('clinica_id', clinicaId)
    .eq('papel', 'admin')
    .eq('ativo', true)
    .maybeSingle();
  if (!vinculo) return fail('forbidden');

  // Preço do ciclo (fonte única).
  const { data: preco } = await svc
    .from('planos_precos_ciclo')
    .select('preco_mensal')
    .eq('plano_id', planoId)
    .eq('ciclo', ciclo)
    .eq('ativo', true)
    .maybeSingle();
  if (!preco) return fail('price_not_found');
  const valor = Math.round(Number(preco.preco_mensal) * MESES[ciclo as Ciclo] * 100) / 100;
  if (!(valor > 0)) return fail('invalid_amount');

  // Dados da clínica + CPF/CNPJ (Asaas exige).
  const { data: clinica } = await svc
    .from('clinicas')
    .select('nome_comercial, email_contato, telefone, cpf_cnpj')
    .eq('id', clinicaId)
    .maybeSingle();
  if (!clinica) return fail('clinic_not_found');

  const cpfCnpj = (body?.cpfCnpj as string | undefined)?.replace(/\D/g, '') || (clinica.cpf_cnpj ?? '').replace(/\D/g, '') || '';
  if (!cpfCnpj) return fail('cpf_required');
  if (cpfCnpj !== (clinica.cpf_cnpj ?? '').replace(/\D/g, '')) {
    await svc.from('clinicas').update({ cpf_cnpj: cpfCnpj }).eq('id', clinicaId);
  }

  try {
    const customerId = await findOrCreateCustomer(ambiente, apiKey, {
      name: clinica.nome_comercial ?? 'Clínica',
      email: clinica.email_contato ?? user.email,
      cpfCnpj,
      mobilePhone: clinica.telefone ?? null,
    });

    const sub = await createSubscription(ambiente, apiKey, {
      customerId,
      forma: forma as FormaAssinatura,
      ciclo: ciclo as Ciclo,
      valor,
      nextDueDate: today(),
      description: `Assinatura ${ciclo} — ${clinica.nome_comercial ?? clinicaId}`,
      externalReference: clinicaId,
      card: card
        ? {
            holderName: card.holderName,
            number: String(card.number ?? '').replace(/\s/g, ''),
            expiryMonth: card.expiryMonth,
            expiryYear: card.expiryYear,
            ccv: card.ccv,
          }
        : undefined,
      holder: { name: clinica.nome_comercial ?? 'Clínica', email: clinica.email_contato ?? user.email, cpfCnpj, mobilePhone: clinica.telefone ?? null },
      remoteIp: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim(),
    });

    // Dados do cartão salvo (só exibição) — limpa quando muda p/ PIX/boleto.
    const cardExp = forma === 'cartao' && card ? `${card.expiryMonth}/${String(card.expiryYear).slice(-2)}` : null;

    // Guarda os vínculos na assinatura (status final virá pelo webhook).
    await svc
      .from('assinaturas_clinicas')
      .update({
        plano_id: planoId,
        ciclo,
        forma_pagamento: forma,
        gateway_subscription_id: sub.id,
        gateway_customer_id: customerId,
        proximo_vencimento: today(),
        card_brand: forma === 'cartao' ? sub.cardBrand ?? null : null,
        card_last4: forma === 'cartao' ? sub.cardLast4 ?? null : null,
        card_exp: cardExp,
        atualizado_em: new Date().toISOString(),
      })
      .eq('clinica_id', clinicaId);

    // 1ª cobrança (para PIX/Boleto, devolve QR/linha pro cliente pagar agora).
    let fatura: any = null;
    const pays = await listSubscriptionPayments(ambiente, apiKey, sub.id);
    const first = pays[0];
    if (first) {
      let pixPayload: string | null = null;
      let qrBase64: string | undefined;
      if (forma === 'pix') {
        const qr = await getPixQrCode(ambiente, apiKey, first.id);
        pixPayload = qr.payload ?? null;
        qrBase64 = qr.encodedImage;
      }
      await svc.from('assinaturas_faturas').upsert(
        {
          clinica_id: clinicaId,
          gateway_payment_id: first.id,
          descricao: `Assinatura ${ciclo}`,
          valor: Number(first.value ?? valor),
          status: 'pendente',
          vencimento: first.dueDate ?? today(),
          forma_pagamento: forma,
          pix_payload: pixPayload,
          url_fatura: first.invoiceUrl ?? first.bankSlipUrl ?? null,
        },
        { onConflict: 'gateway_payment_id' },
      );
      fatura = {
        valor: Number(first.value ?? valor),
        vencimento: first.dueDate ?? today(),
        pixPayload,
        qrBase64,
        url: first.invoiceUrl ?? first.bankSlipUrl ?? null,
      };
    }

    return json({ ok: true, subscriptionId: sub.id, forma, valor, fatura });
  } catch (e) {
    return fail('gateway_error', (e as Error)?.message ?? 'erro');
  }
});
