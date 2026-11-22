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
  cancelSubscription,
  createPayment,
  createSubscription,
  findOrCreateCustomer,
  getPixQrCode,
  isPaidStatus,
  listSubscriptionPayments,
  tokenizeCard,
  updatePaymentValue,
  type AsaasAmbiente,
  type Ciclo,
  type FormaAssinatura,
} from '../_shared/asaas.ts';
import { BRL, brDate, notifyClinicAdmins } from '../_shared/notify.ts';

const CICLO_PT: Record<string, string> = { mensal: 'Mensal', semestral: 'Semestral', anual: 'Anual' };
const FORMA_PT: Record<string, string> = { cartao: 'cartão', pix: 'PIX', boleto: 'boleto' };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
const fail = (code: string, message?: string) => json({ ok: false, code, message });

const MESES: Record<Ciclo, number> = { mensal: 1, semestral: 6, anual: 12 };
// Máximo de parcelas no cartão por ciclo (não parcela além do período).
const MAX_PARCELAS: Record<Ciclo, number> = { mensal: 1, semestral: 6, anual: 12 };
const today = () => new Date().toISOString().slice(0, 10);
const addMonths = (iso: string, m: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + m);
  return d.toISOString().slice(0, 10);
};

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

  // Nome do plano (para a notificação de movimentação).
  const { data: planoRow } = await svc.from('planos_assinatura').select('nome').eq('id', planoId).maybeSingle();
  const planoNome = planoRow?.nome ?? 'Plano';

  // Cupom de desconto — aplicado SÓ na 1ª cobrança. Validação no servidor.
  const cupomCodigo = (body?.cupom as string | undefined)?.trim();
  let cupomRow: any = null;
  let desconto = 0;
  if (cupomCodigo) {
    const { data: c } = await svc.from('cupons').select('*').ilike('codigo', cupomCodigo).maybeSingle();
    const valido =
      c && c.ativo &&
      (!c.validade || String(c.validade).slice(0, 10) >= today()) &&
      (c.max_usos == null || c.usos < c.max_usos);
    if (valido) {
      cupomRow = c;
      desconto = c.tipo === 'percentual' ? (valor * Number(c.valor)) / 100 : Math.min(Number(c.valor), valor);
      desconto = Math.round(desconto * 100) / 100;
    }
  }
  const valorComDesconto = Math.max(0, Math.round((valor - desconto) * 100) / 100);
  const consumirCupom = async () => {
    if (cupomRow && desconto > 0) {
      await svc.from('cupons').update({ usos: (cupomRow.usos ?? 0) + 1, atualizado_em: new Date().toISOString() }).eq('id', cupomRow.id);
    }
  };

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

  // Telefone do titular (cartão exige). Usa o informado no form ou o da clínica.
  const phone = (body?.holderPhone as string | undefined)?.replace(/\D/g, '') || (clinica.telefone ?? '').replace(/\D/g, '') || null;
  if (forma === 'cartao' && !phone) return fail('phone_required');

  // Está em trial? Então NÃO cobra agora — só registra/valida a forma de pagamento
  // e agenda a 1ª cobrança para o FIM do período de teste.
  const { data: assRow } = await svc
    .from('assinaturas_clinicas')
    .select('status, trial_ate, gateway_subscription_id')
    .eq('clinica_id', clinicaId)
    .maybeSingle();
  const trialEnd = assRow?.trial_ate ? String(assRow.trial_ate).slice(0, 10) : null;
  const inTrial = assRow?.status === 'trial' && !!trialEnd && trialEnd >= today();
  const firstDue = inTrial && trialEnd ? trialEnd : today();

  // Parcelamento (só cartão em ciclo semestral/anual, e fora do trial). Mensal sempre 1x.
  const parcelas =
    forma === 'cartao' && ciclo !== 'mensal'
      ? Math.min(Math.max(parseInt(String(body?.parcelas ?? 1), 10) || 1, 1), MAX_PARCELAS[ciclo as Ciclo])
      : 1;

  try {
    const customerId = await findOrCreateCustomer(ambiente, apiKey, {
      name: clinica.nome_comercial ?? 'Clínica',
      email: clinica.email_contato ?? user.email,
      cpfCnpj,
      mobilePhone: phone,
    });

    // Cancela a assinatura recorrente anterior (se houver) antes de criar a nova,
    // pra não deixar duas assinaturas cobrando. Best-effort (ignora se já não existe).
    if (assRow?.gateway_subscription_id) {
      try { await cancelSubscription(ambiente, apiKey, assRow.gateway_subscription_id); } catch { /* ok */ }
    }

    // Registra o cartão usado na lista de formas de pagamento (como principal),
    // tokenizando para permitir troca de cartão depois. Dedupe por last4+validade.
    const syncPrincipalForma = async (brand: string | null, last4: string | null) => {
      if (forma !== 'cartao' || !card) return;
      const exp = `${card.expiryMonth}/${String(card.expiryYear).slice(-2)}`;
      let token: string | null = null;
      let b = brand;
      let l = last4;
      try {
        const tk = await tokenizeCard(ambiente, apiKey, {
          customerId,
          card: { holderName: card.holderName, number: String(card.number ?? '').replace(/\s/g, ''), expiryMonth: card.expiryMonth, expiryYear: card.expiryYear, ccv: card.ccv },
          holder: { name: clinica.nome_comercial ?? 'Clínica', email: clinica.email_contato ?? user.email, cpfCnpj, mobilePhone: phone },
          remoteIp: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim(),
        });
        token = tk.token;
        b = tk.brand ?? brand;
        l = tk.last4 ?? last4;
      } catch { /* segue sem token (cartão ainda aparece na lista) */ }
      await svc.from('formas_pagamento_clinica').update({ principal: false }).eq('clinica_id', clinicaId).eq('principal', true);
      const { data: existing } = await svc.from('formas_pagamento_clinica').select('id').eq('clinica_id', clinicaId).eq('last4', l).eq('exp', exp).maybeSingle();
      if (existing) {
        await svc.from('formas_pagamento_clinica').update({ brand: b, gateway_token: token, gateway_customer_id: customerId, principal: true, ativo: true }).eq('id', existing.id);
      } else {
        await svc.from('formas_pagamento_clinica').insert({ clinica_id: clinicaId, brand: b, last4: l, exp, gateway_token: token, gateway_customer_id: customerId, principal: true, ativo: true });
      }
    };

    // ── Cartão PARCELADO (semestral/anual em Nx) → cobrança avulsa, NÃO recorrente.
    //    A renovação do próximo período é manual (nova cobrança). O webhook
    //    confirma o pagamento pelo externalReference = clinicaId.
    //    Em trial NÃO entra aqui: parcelar é cobrar agora; durante o teste só
    //    registramos o cartão (cai no fluxo de assinatura com vencimento no fim do trial).
    if (forma === 'cartao' && parcelas > 1 && !inTrial) {
      const pay = await createPayment(ambiente, apiKey, {
        customerId,
        metodo: 'cartao_credito',
        valor: valorComDesconto,
        parcelas,
        dueDate: today(),
        description: `Plano ${ciclo} (${parcelas}x) da clínica ${clinica.nome_comercial ?? clinicaId}`,
        externalReference: clinicaId,
        card: {
          holderName: card.holderName,
          number: String(card.number ?? '').replace(/\s/g, ''),
          expiryMonth: card.expiryMonth,
          expiryYear: card.expiryYear,
          ccv: card.ccv,
        },
        holder: { name: clinica.nome_comercial ?? 'Clínica', email: clinica.email_contato ?? user.email, cpfCnpj, mobilePhone: phone },
        remoteIp: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim(),
      });
      const cardExp = `${card.expiryMonth}/${String(card.expiryYear).slice(-2)}`;
      const paid = isPaidStatus(pay.status);
      await svc
        .from('assinaturas_clinicas')
        .update({
          plano_id: planoId,
          ciclo,
          forma_pagamento: 'cartao',
          gateway_subscription_id: pay.id, // id da cobrança parcelada (não há subscription)
          gateway_customer_id: customerId,
          proximo_vencimento: addMonths(today(), MESES[ciclo as Ciclo]),
          card_brand: pay.cardBrand ?? null,
          card_last4: pay.cardLast4 ?? null,
          card_exp: cardExp,
          ...(paid ? { status: 'ativa' } : {}),
          atualizado_em: new Date().toISOString(),
        })
        .eq('clinica_id', clinicaId);
      if (paid) await svc.from('clinicas').update({ ativo: true }).eq('id', clinicaId);
      await svc.from('assinaturas_faturas').upsert(
        {
          clinica_id: clinicaId,
          gateway_payment_id: pay.id,
          descricao: `Plano ${ciclo} em ${parcelas}x`,
          valor: valorComDesconto,
          status: paid ? 'pago' : 'pendente',
          vencimento: today(),
          pago_em: paid ? new Date().toISOString() : null,
          forma_pagamento: 'cartao',
        },
        { onConflict: 'gateway_payment_id' },
      );
      await syncPrincipalForma(pay.cardBrand ?? null, pay.cardLast4 ?? null);
      await consumirCupom();
      const cupomTxt = desconto > 0 ? ` (cupom ${cupomRow.codigo}: −${BRL(desconto)})` : '';
      await notifyClinicAdmins(svc, clinicaId, {
        titulo: 'Assinatura atualizada',
        mensagem: `Plano ${planoNome} (${CICLO_PT[ciclo]}) contratado no cartão em ${parcelas}x de ${BRL(valorComDesconto / parcelas)}, total de ${BRL(valorComDesconto)}${cupomTxt}.${paid ? ' Pagamento confirmado.' : ' Processando o pagamento.'}`,
        tipo: 'assinatura',
      });
      return json({
        ok: true,
        subscriptionId: pay.id,
        forma,
        valor: valorComDesconto,
        parcelas,
        installmentValue: pay.installmentValue ?? Math.round((valorComDesconto / parcelas) * 100) / 100,
        status: pay.status,
        desconto,
      });
    }

    const sub = await createSubscription(ambiente, apiKey, {
      customerId,
      forma: forma as FormaAssinatura,
      ciclo: ciclo as Ciclo,
      valor,
      nextDueDate: firstDue,
      description: `Assinatura ${ciclo} da clínica ${clinica.nome_comercial ?? clinicaId}`,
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
      holder: { name: clinica.nome_comercial ?? 'Clínica', email: clinica.email_contato ?? user.email, cpfCnpj, mobilePhone: phone },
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
        proximo_vencimento: firstDue,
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
      // Cupom: desconta SÓ a 1ª fatura, se ainda estiver pendente (a recorrência
      // segue com o valor cheio nos próximos ciclos).
      let firstValue = Number(first.value ?? valor);
      if (desconto > 0 && !isPaidStatus(first.status)) {
        try {
          await updatePaymentValue(ambiente, apiKey, first.id, valorComDesconto);
          firstValue = valorComDesconto;
          await consumirCupom();
        } catch { /* não aplicou o cupom — segue com valor cheio */ }
      }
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
          valor: firstValue,
          status: 'pendente',
          vencimento: first.dueDate ?? today(),
          forma_pagamento: forma,
          pix_payload: pixPayload,
          url_fatura: first.invoiceUrl ?? first.bankSlipUrl ?? null,
        },
        { onConflict: 'gateway_payment_id' },
      );
      fatura = {
        valor: firstValue,
        vencimento: first.dueDate ?? today(),
        pixPayload,
        qrBase64,
        url: first.invoiceUrl ?? first.bankSlipUrl ?? null,
      };
    }

    if (forma === 'cartao') await syncPrincipalForma(sub.cardBrand ?? null, sub.cardLast4 ?? null);

    const quando = inTrial
      ? ` A 1ª cobrança será em ${brDate(firstDue)} (fim do teste).`
      : ' Renovação automática a cada ciclo.';
    const msgForma =
      forma === 'cartao'
        ? `Cartão cadastrado para o plano ${planoNome} (${CICLO_PT[ciclo]}).${quando}`
        : `Cobrança por ${FORMA_PT[forma]} gerada para o plano ${planoNome} (${CICLO_PT[ciclo]}), no valor de ${BRL(valor)}.${inTrial ? ` Vencimento em ${brDate(firstDue)}.` : ''}`;
    await notifyClinicAdmins(svc, clinicaId, { titulo: 'Assinatura atualizada', mensagem: msgForma, tipo: 'assinatura' });

    return json({ ok: true, subscriptionId: sub.id, forma, valor, fatura });
  } catch (e) {
    return fail('gateway_error', (e as Error)?.message ?? 'erro');
  }
});
