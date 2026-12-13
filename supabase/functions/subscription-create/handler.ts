// ============================================================================
// subscription-create: a regra, sem Deno.serve nem variáveis de ambiente.
// ----------------------------------------------------------------------------
// index.ts liga o Supabase e o Asaas de verdade e chama criarAssinatura.
// Os testes (src/edge/subscriptionCreate.test.ts) chamam com
// dependências falsas. O que a função faz está em index.ts.
// ============================================================================
import { ehAdminDaClinica } from '../_shared/permissao.ts';
import { fail, json } from '../_shared/http.ts';
import {
  isPaidStatus,
  type AsaasAmbiente,
  type Ciclo,
  type FormaAssinatura,
} from '../_shared/asaas.ts';
import type * as Asaas from '../_shared/asaas.ts';
import type * as Cupom from '../_shared/cupom.ts';
import type { SupabaseClient } from '../_shared/tipos.ts';
import { BRL, brDate, notifyClinicAdmins } from '../_shared/notify.ts';
import { calcularDesconto, type CupomRow } from '../_shared/cupom.ts';
import { mensagemPublica } from '../_shared/seguranca.ts';

/** O que a função usa de fora: index.ts liga o de verdade, os testes ligam falsos. */
export type DepsCriar = {
  /** Quem chamou (JWT já conferido). */
  usuario: { id: string; email?: string | null };
  /** Cliente com o JWT de quem chamou: is_clinic_admin usa auth.uid(). */
  asUser: SupabaseClient;
  /** Cliente service_role. */
  svc: SupabaseClient;
  /** Secret ASAAS_PLATFORM_API_KEY (conta Asaas da plataforma). */
  apiKey: string | undefined;
  ambiente: AsaasAmbiente;
  asaas: Pick<
    typeof Asaas,
    'cancelSubscription' | 'createPayment' | 'createSubscription' | 'findOrCreateCustomer' | 'getPixQrCode' | 'listSubscriptionPayments'
  >;
  cupom: Pick<typeof Cupom, 'aplicarCupomNaCobranca'>;
};

const CICLO_PT: Record<string, string> = { mensal: 'Mensal', semestral: 'Semestral', anual: 'Anual' };
const FORMA_PT: Record<string, string> = { cartao: 'cartão', pix: 'PIX', boleto: 'boleto' };

type Corpo = {
  clinicaId: string;
  planoId: string;
  ciclo: Ciclo;
  forma: FormaAssinatura;
  cupom: string;
  cpfCnpj: string;
  parcelas: number;
};

const MESES: Record<Ciclo, number> = { mensal: 1, semestral: 6, anual: 12 };
// Máximo de parcelas no cartão por ciclo (não parcela além do período).
const MAX_PARCELAS: Record<Ciclo, number> = { mensal: 1, semestral: 6, anual: 12 };
const today = () => new Date().toISOString().slice(0, 10);
const addMonths = (iso: string, m: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + m);
  return d.toISOString().slice(0, 10);
};

export type CorpoCriar = Corpo;

export async function criarAssinatura(body: Partial<Corpo>, deps: DepsCriar): Promise<Response> {
  const { usuario: user, asUser, svc, asaas, cupom } = deps;
  const { apiKey, ambiente } = deps;
  if (!apiKey) return fail('platform_not_configured');

  const { clinicaId, planoId } = body;
  // Conferidos logo abaixo.
  const ciclo = body.ciclo as Ciclo;
  const forma = body.forma as FormaAssinatura;
  if (!clinicaId || !planoId || !['mensal', 'semestral', 'anual'].includes(ciclo) || !['cartao', 'pix', 'boleto'].includes(forma)) {
    return fail('invalid_input');
  }

  // Autorização: o usuário precisa ser admin ativo da clínica (perfil ativo e 2FA, V12).
  const vinculo = await ehAdminDaClinica(asUser, clinicaId);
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

  // Cupom de desconto: resgatado mais abaixo, pela RPC fn_cupom_plataforma_resgatar
  // (código exato, um resgate por clínica, usos contado na hora; C18 e C19).
  // Vale nas N primeiras cobranças (cupons.duracao_cobrancas; NULL = todas).
  const cupomCodigo = (body?.cupom as string | undefined)?.trim();
  let cupomRow: CupomRow | null = null;
  let desconto = 0;
  let valorComDesconto = valor;
  // Cópia do cupom na assinatura (as próximas cobranças usam esta cópia).
  const cupomNaAssinatura = (jaUsadas: number) =>
    cupomRow
      ? {
          cupom_id: cupomRow.id,
          cupom_codigo: cupomRow.codigo,
          cupom_tipo: cupomRow.tipo,
          cupom_valor: Number(cupomRow.valor),
          cupom_cobrancas_restantes: cupomRow.duracao_cobrancas == null ? null : Math.max(0, cupomRow.duracao_cobrancas - jaUsadas),
        }
      : {};
  // Devolve o resgate quando o Asaas falha antes de o cupom ir para a
  // assinatura (o uso volta para o cupom).
  let cupomGravado = false;
  const devolverCupom = async () => {
    if (cupomRow && !cupomGravado) {
      await svc.rpc('fn_cupom_plataforma_devolver', { p_clinica_id: clinicaId, p_cupom_id: cupomRow.id });
      cupomRow = null;
    }
  };
  const duracaoTxt = (c: CupomRow) =>
    c.duracao_cobrancas == null ? 'em todas as cobranças' : c.duracao_cobrancas === 1 ? 'na 1ª cobrança' : `nas ${c.duracao_cobrancas} primeiras cobranças`;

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
  const phone = (clinica.telefone ?? '').replace(/\D/g, '') || null;

  // Está em trial? Então NÃO cobra agora: a 1ª cobrança vence no FIM do teste.
  const { data: assRow } = await svc
    .from('assinaturas_clinicas')
    .select('status, trial_ate, gateway_subscription_id, gateway_customer_id')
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

  // Resgata o cupom só depois das validações e antes do Asaas.
  if (cupomCodigo) {
    const { data: r } = await svc.rpc('fn_cupom_plataforma_resgatar', {
      p_clinica_id: clinicaId,
      p_codigo: cupomCodigo,
      p_plano_id: planoId,
      p_ciclo: ciclo,
    });
    // A RPC já validou (ativo, validade, usos, plano, ciclo e resgate anterior).
    if (r?.ok) cupomRow = r as CupomRow;
  }
  desconto = cupomRow ? calcularDesconto(cupomRow.tipo, Number(cupomRow.valor), valor) : 0;
  if (cupomRow && !(desconto > 0)) await devolverCupom();
  valorComDesconto = Math.max(0, Math.round((valor - desconto) * 100) / 100);

  try {
    // Cliente do Asaas da própria clínica: o salvo na assinatura ou o que tem
    // externalReference = clinicaId. Nunca um achado só pelo CPF/CNPJ (C20).
    const customerId =
      assRow?.gateway_customer_id ||
      (await asaas.findOrCreateCustomer(ambiente, apiKey, {
        name: clinica.nome_comercial ?? 'Clínica',
        email: clinica.email_contato ?? user.email,
        cpfCnpj,
        mobilePhone: phone,
        externalReference: clinicaId,
      }));

    // Cancela a assinatura recorrente anterior (se houver) antes de criar a nova,
    // pra não deixar duas assinaturas cobrando. Best-effort (ignora se já não existe).
    if (assRow?.gateway_subscription_id) {
      try { await asaas.cancelSubscription(ambiente, apiKey, assRow.gateway_subscription_id); } catch { /* ok */ }
    }

    // ── Cartão PARCELADO (semestral/anual em Nx) → cobrança avulsa, NÃO recorrente.
    //    A clínica paga na página do Asaas. A renovação do próximo período é
    //    manual (nova cobrança). O webhook confirma pelo externalReference = clinicaId.
    //    Em trial NÃO entra aqui: parcelar é cobrar agora; durante o teste a
    //    assinatura recorrente vence no fim do trial.
    if (forma === 'cartao' && parcelas > 1 && !inTrial) {
      const pay = await asaas.createPayment(ambiente, apiKey, {
        customerId,
        metodo: 'cartao_credito',
        valor: valorComDesconto,
        parcelas,
        dueDate: today(),
        description: `Plano ${ciclo} (${parcelas}x) da clínica ${clinica.nome_comercial ?? clinicaId}`,
        externalReference: clinicaId,
      });
      await svc
        .from('assinaturas_clinicas')
        .update({
          plano_id: planoId,
          ciclo,
          forma_pagamento: 'cartao',
          gateway_subscription_id: pay.id, // id da cobrança parcelada (não há subscription)
          gateway_customer_id: customerId,
          proximo_vencimento: addMonths(today(), MESES[ciclo as Ciclo]),
          // O cartão vem pelo webhook, quando a clínica pagar na página do Asaas.
          card_brand: null,
          card_last4: null,
          card_exp: null,
          ...cupomNaAssinatura(1),
          atualizado_em: new Date().toISOString(),
        })
        .eq('clinica_id', clinicaId);
      cupomGravado = true;
      await svc.from('assinaturas_faturas').upsert(
        {
          clinica_id: clinicaId,
          gateway_payment_id: pay.id,
          descricao: `Plano ${ciclo} em ${parcelas}x`,
          valor: valorComDesconto,
          status: 'pendente',
          vencimento: today(),
          forma_pagamento: 'cartao',
          url_fatura: pay.invoiceUrl ?? null,
        },
        { onConflict: 'gateway_payment_id' },
      );
      if (cupomRow && desconto > 0) {
        await svc.from('cupons_aplicacoes').upsert(
          { gateway_payment_id: pay.id, clinica_id: clinicaId, cupom_id: cupomRow.id, cupom_codigo: cupomRow.codigo, valor_original: valor, desconto },
          { onConflict: 'gateway_payment_id', ignoreDuplicates: true },
        );
      }
      const cupomTxt = cupomRow && desconto > 0 ? ` (cupom ${cupomRow.codigo}: −${BRL(desconto)}, ${duracaoTxt(cupomRow)})` : '';
      await notifyClinicAdmins(svc, clinicaId, {
        titulo: 'Assinatura atualizada',
        mensagem: `Plano ${planoNome} (${CICLO_PT[ciclo]}) no cartão em ${parcelas}x de ${BRL(valorComDesconto / parcelas)}, total de ${BRL(valorComDesconto)}${cupomTxt}. Pague pela fatura para ativar.`,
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
        fatura: { valor: valorComDesconto, vencimento: today(), pixPayload: null, url: pay.invoiceUrl ?? null },
      });
    }

    const sub = await asaas.createSubscription(ambiente, apiKey, {
      customerId,
      forma: forma as FormaAssinatura,
      ciclo: ciclo as Ciclo,
      valor,
      nextDueDate: firstDue,
      description: `Assinatura ${ciclo} da clínica ${clinica.nome_comercial ?? clinicaId}`,
      externalReference: clinicaId,
    });

    // Guarda os vínculos na assinatura (status final virá pelo webhook). O
    // cartão de uma assinatura anterior não vale para a nova: o da nova chega
    // pelo webhook quando a 1ª fatura for paga.
    await svc
      .from('assinaturas_clinicas')
      .update({
        plano_id: planoId,
        ciclo,
        forma_pagamento: forma,
        gateway_subscription_id: sub.id,
        gateway_customer_id: customerId,
        proximo_vencimento: firstDue,
        card_brand: null,
        card_last4: null,
        card_exp: null,
        ...cupomNaAssinatura(0),
        atualizado_em: new Date().toISOString(),
      })
      .eq('clinica_id', clinicaId);
    cupomGravado = true;

    // 1ª cobrança: QR/linha no PIX, link da página do Asaas no boleto e no cartão.
    let fatura: {
      valor: number;
      vencimento: string;
      pixPayload: string | null;
      qrBase64?: string;
      url: string | null;
    } | null = null;
    const pays = await asaas.listSubscriptionPayments(ambiente, apiKey, sub.id);
    const first = pays[0];
    if (first) {
      // Cupom: desconta a 1ª fatura, se ainda estiver pendente. As seguintes são
      // descontadas pelo webhook enquanto houver cobranças restantes.
      let firstValue = Number(first.value ?? valor);
      if (cupomRow && desconto > 0 && !isPaidStatus(first.status)) {
        // Se o webhook já descontou esta cobrança, a reserva falha e o valor vem do Asaas.
        const novo = await cupom.aplicarCupomNaCobranca(svc, ambiente, apiKey, { clinicaId, paymentId: first.id, valorAtual: firstValue });
        if (novo != null) firstValue = novo;
      }
      let pixPayload: string | null = null;
      let qrBase64: string | undefined;
      if (forma === 'pix') {
        const qr = await asaas.getPixQrCode(ambiente, apiKey, first.id);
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

    const msgForma =
      forma === 'cartao'
        ? `Plano ${planoNome} (${CICLO_PT[ciclo]}) no cartão. ${
            inTrial
              ? `A 1ª cobrança vence em ${brDate(firstDue)} (fim do teste).`
              : 'Pague a 1ª fatura com o cartão.'
          } O cartão fica salvo para as próximas cobranças.`
        : `Cobrança por ${FORMA_PT[forma]} gerada para o plano ${planoNome} (${CICLO_PT[ciclo]}), no valor de ${BRL(valor)}.${inTrial ? ` Vencimento em ${brDate(firstDue)}.` : ''}`;
    const msgCupom = cupomRow && desconto > 0 ? ` Cupom ${cupomRow.codigo} aplicado ${duracaoTxt(cupomRow)}.` : '';
    await notifyClinicAdmins(svc, clinicaId, { titulo: 'Assinatura atualizada', mensagem: msgForma + msgCupom, tipo: 'assinatura' });

    return json({ ok: true, subscriptionId: sub.id, forma, valor, fatura });
  } catch (e) {
    await devolverCupom();
    return fail('gateway_error', mensagemPublica(e, 'subscription-create'));
  }
}
