// ============================================================================
// Edge Function: payment-method
// ----------------------------------------------------------------------------
// Gerencia as formas de pagamento (cartões) da MENSALIDADE da clínica.
//   action: 'add'        → tokeniza o cartão no Asaas e salva (principal se 1º)
//           'setDefault' → torna um cartão o principal (troca o débito da assinatura)
//           'remove'     → exclui um cartão
//           'deactivate' → inativa um cartão
// JWT do admin da clínica exigido. Secrets: ASAAS_PLATFORM_API_KEY, ASAAS_PLATFORM_AMBIENTE.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import {
  findOrCreateCustomer,
  tokenizeCard,
  updateSubscriptionCard,
  type AsaasAmbiente,
} from '../_shared/asaas.ts';
import { mensagemPublica } from '../_shared/seguranca.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
const fail = (code: string, message?: string) => json({ ok: false, code, message });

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
  const { action, clinicaId, id } = body ?? {};
  if (!clinicaId || !['add', 'setDefault', 'remove', 'deactivate', 'clearCurrent'].includes(action)) return fail('invalid_input');

  // Admin ativo da clínica?
  const { data: vinculo } = await svc
    .from('profissional_clinicas')
    .select('id')
    .eq('profissional_id', user.id)
    .eq('clinica_id', clinicaId)
    .eq('papel', 'admin')
    .eq('ativo', true)
    .maybeSingle();
  if (!vinculo) return fail('forbidden');

  const { data: ass } = await svc
    .from('assinaturas_clinicas')
    .select('gateway_subscription_id, gateway_customer_id')
    .eq('clinica_id', clinicaId)
    .maybeSingle();
  const subId: string | null = ass?.gateway_subscription_id ?? null;

  // Aplica um cartão como principal: desmarca os outros, marca este, atualiza a
  // assinatura no Asaas (se houver) e os dados de exibição em assinaturas_clinicas.
  async function aplicarPrincipal(forma: any): Promise<{ ok: boolean; code?: string; message?: string }> {
    if (subId && forma.gateway_token) {
      try {
        await updateSubscriptionCard(ambiente, apiKey!, subId, forma.gateway_token);
      } catch (e) {
        return { ok: false, code: 'gateway_error', message: mensagemPublica(e, 'payment-method') };
      }
    }
    await svc.from('formas_pagamento_clinica').update({ principal: false }).eq('clinica_id', clinicaId).eq('principal', true);
    await svc.from('formas_pagamento_clinica').update({ principal: true }).eq('id', forma.id);
    await svc
      .from('assinaturas_clinicas')
      .update({ card_brand: forma.brand ?? null, card_last4: forma.last4 ?? null, card_exp: forma.exp ?? null, forma_pagamento: 'cartao', atualizado_em: new Date().toISOString() })
      .eq('clinica_id', clinicaId);
    return { ok: true };
  }

  // Promove o cartão ativo mais recente a principal (após remover/inativar o atual).
  async function promoverOutro(excluirId: string) {
    const { data: prox } = await svc
      .from('formas_pagamento_clinica')
      .select('*')
      .eq('clinica_id', clinicaId)
      .eq('ativo', true)
      .neq('id', excluirId)
      .order('criado_em', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (prox) { await aplicarPrincipal(prox); return true; }
    return false;
  }

  // Sem cartões ativos? Limpa o cartão exibido na assinatura.
  async function limparSeVazio() {
    const { count } = await svc
      .from('formas_pagamento_clinica')
      .select('id', { count: 'exact', head: true })
      .eq('clinica_id', clinicaId)
      .eq('ativo', true);
    if ((count ?? 0) === 0) {
      await svc
        .from('assinaturas_clinicas')
        .update({ card_brand: null, card_last4: null, card_exp: null, atualizado_em: new Date().toISOString() })
        .eq('clinica_id', clinicaId);
    }
  }

  try {
    // ---------------------------------------------------------------- add
    if (action === 'add') {
      const card = body?.card;
      if (!card?.number) return fail('card_required');

      // Um cartão ativo por vez: bloqueia se já houver cartão (forma ou legado).
      const { count: jaTem } = await svc
        .from('formas_pagamento_clinica')
        .select('id', { count: 'exact', head: true })
        .eq('clinica_id', clinicaId)
        .eq('ativo', true);
      const { data: assCard } = await svc.from('assinaturas_clinicas').select('card_last4').eq('clinica_id', clinicaId).maybeSingle();
      if ((jaTem ?? 0) > 0 || assCard?.card_last4) return fail('card_exists');

      const { data: clinica } = await svc
        .from('clinicas')
        .select('nome_comercial, email_contato, telefone, cpf_cnpj')
        .eq('id', clinicaId)
        .maybeSingle();
      if (!clinica) return fail('clinic_not_found');

      const cpfCnpj = (body?.cpfCnpj as string | undefined)?.replace(/\D/g, '') || (clinica.cpf_cnpj ?? '').replace(/\D/g, '') || '';
      if (!cpfCnpj) return fail('cpf_required');
      const phone = (body?.holderPhone as string | undefined)?.replace(/\D/g, '') || (clinica.telefone ?? '').replace(/\D/g, '') || null;
      if (!phone) return fail('phone_required');
      if (cpfCnpj !== (clinica.cpf_cnpj ?? '').replace(/\D/g, '')) {
        await svc.from('clinicas').update({ cpf_cnpj: cpfCnpj }).eq('id', clinicaId);
      }

      const customerId = ass?.gateway_customer_id || (await findOrCreateCustomer(ambiente, apiKey, {
        name: clinica.nome_comercial ?? 'Clínica',
        email: clinica.email_contato ?? user.email,
        cpfCnpj,
        mobilePhone: phone,
        externalReference: clinicaId,
      }));

      const tok = await tokenizeCard(ambiente, apiKey, {
        customerId,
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

      const exp = `${card.expiryMonth}/${String(card.expiryYear).slice(-2)}`;

      // 1º cartão (ou pedido explícito) vira principal.
      const { count } = await svc
        .from('formas_pagamento_clinica')
        .select('id', { count: 'exact', head: true })
        .eq('clinica_id', clinicaId)
        .eq('ativo', true);
      const tornarPrincipal = body?.principal === true || (count ?? 0) === 0;

      const { data: inserted, error: insErr } = await svc
        .from('formas_pagamento_clinica')
        .insert({ clinica_id: clinicaId, brand: tok.brand, last4: tok.last4, exp, gateway_token: tok.token, gateway_customer_id: customerId, principal: false, ativo: true })
        .select('*')
        .single();
      if (insErr || !inserted) return fail('db_error', insErr?.message);

      if (tornarPrincipal) {
        const r = await aplicarPrincipal(inserted);
        if (!r.ok) return fail(r.code ?? 'gateway_error', r.message);
      }
      return json({ ok: true, id: inserted.id, brand: tok.brand, last4: tok.last4, principal: tornarPrincipal });
    }

    // Limpa o cartão "legado" (salvo só em assinaturas_clinicas) + formas.
    if (action === 'clearCurrent') {
      await svc.from('formas_pagamento_clinica').delete().eq('clinica_id', clinicaId);
      await svc
        .from('assinaturas_clinicas')
        .update({ card_brand: null, card_last4: null, card_exp: null, atualizado_em: new Date().toISOString() })
        .eq('clinica_id', clinicaId);
      return json({ ok: true });
    }

    // ------------------------------------------------------------- others
    if (!id) return fail('invalid_input');
    const { data: forma } = await svc.from('formas_pagamento_clinica').select('*').eq('id', id).eq('clinica_id', clinicaId).maybeSingle();
    if (!forma) return fail('not_found');

    if (action === 'setDefault') {
      if (!forma.ativo) return fail('inactive_card');
      const r = await aplicarPrincipal(forma);
      if (!r.ok) return fail(r.code ?? 'gateway_error', r.message);
      return json({ ok: true });
    }

    if (action === 'deactivate') {
      await svc.from('formas_pagamento_clinica').update({ ativo: false, principal: false }).eq('id', id);
      if (forma.principal) { const promovido = await promoverOutro(id); if (!promovido) await limparSeVazio(); }
      else await limparSeVazio();
      return json({ ok: true });
    }

    if (action === 'remove') {
      await svc.from('formas_pagamento_clinica').delete().eq('id', id);
      if (forma.principal) { const promovido = await promoverOutro(id); if (!promovido) await limparSeVazio(); }
      else await limparSeVazio();
      return json({ ok: true });
    }

    return fail('invalid_input');
  } catch (e) {
    return fail('gateway_error', mensagemPublica(e, 'payment-method'));
  }
});
