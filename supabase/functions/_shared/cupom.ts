// ============================================================================
// Cupom da mensalidade: validação e desconto por cobrança.
// ----------------------------------------------------------------------------
// A assinatura no Asaas fica sempre com o valor cheio. O desconto é aplicado em
// cada cobrança nova (a 1ª no subscription-create, as seguintes no
// asaas-platform-webhook) enquanto houver cobranças restantes no cupom da clínica
// (assinaturas_clinicas.cupom_*). A tabela cupons_aplicacoes garante que a mesma
// cobrança não é descontada duas vezes.
// ============================================================================
import { listSubscriptionPayments, updatePaymentValue, type AsaasAmbiente } from './asaas.ts';
import type { CupomDaContratacao } from './assinatura.ts';
import type { SupabaseClient } from './tipos.ts';

export type CupomRow = {
  id: string;
  codigo: string;
  tipo: 'percentual' | 'reais';
  valor: number | string;
  ativo: boolean;
  validade: string | null;
  max_usos: number | null;
  usos: number | null;
  duracao_cobrancas: number | null;
  planos_ids: string[] | null;
  ciclos: string[] | null;
};

const hoje = () => new Date().toISOString().slice(0, 10);
const centavos = (n: number) => Math.round(n * 100) / 100;

/** O cupom vale para este plano e ciclo, hoje? */
export function cupomValido(c: CupomRow | null, planoId: string, ciclo: string): c is CupomRow {
  if (!c || !c.ativo) return false;
  if (c.validade && String(c.validade).slice(0, 10) < hoje()) return false;
  if (c.max_usos != null && (c.usos ?? 0) >= c.max_usos) return false;
  if (c.planos_ids && c.planos_ids.length > 0 && !c.planos_ids.includes(planoId)) return false;
  if (c.ciclos && c.ciclos.length > 0 && !c.ciclos.includes(ciclo)) return false;
  return true;
}

/** Desconto em reais sobre um valor. */
export function calcularDesconto(tipo: string, valorCupom: number, base: number): number {
  const d = tipo === 'percentual' ? (base * valorCupom) / 100 : Math.min(valorCupom, base);
  return centavos(Math.max(0, Math.min(d, base)));
}

/**
 * Aplica o cupom da clínica numa cobrança PENDENTE, se ainda houver cobranças
 * com desconto. Devolve o novo valor (ou null se não aplicou).
 */
export async function aplicarCupomNaCobranca(
  svc: SupabaseClient,
  ambiente: AsaasAmbiente,
  apiKey: string,
  input: { clinicaId: string; paymentId: string; valorAtual: number; cupom?: CupomDaContratacao },
): Promise<number | null> {
  // Contratação que aguarda pagamento: o cupom ainda não está na assinatura, e
  // quem chama desconta 1 das cobranças restantes.
  const ass = input.cupom
    ? {
        cupom_id: input.cupom.id,
        cupom_codigo: input.cupom.codigo,
        cupom_tipo: input.cupom.tipo,
        cupom_valor: input.cupom.valor,
        cupom_cobrancas_restantes: input.cupom.restantes,
      }
    : (
        await svc
          .from('assinaturas_clinicas')
          .select('cupom_id, cupom_codigo, cupom_tipo, cupom_valor, cupom_cobrancas_restantes')
          .eq('clinica_id', input.clinicaId)
          .maybeSingle()
      ).data;
  if (!ass?.cupom_codigo || !ass.cupom_tipo || ass.cupom_valor == null) return null;
  const restantes: number | null = ass.cupom_cobrancas_restantes;
  if (restantes != null && restantes <= 0) return null;

  const desconto = calcularDesconto(ass.cupom_tipo, Number(ass.cupom_valor), input.valorAtual);
  if (!(desconto > 0)) return null;
  const novo = centavos(input.valorAtual - desconto);

  // Reserva a cobrança: se outra chamada já descontou, para aqui.
  const { error: claimErr } = await svc.from('cupons_aplicacoes').insert({
    gateway_payment_id: input.paymentId,
    clinica_id: input.clinicaId,
    cupom_id: ass.cupom_id,
    cupom_codigo: ass.cupom_codigo,
    valor_original: input.valorAtual,
    desconto,
  });
  if (claimErr) return null;

  try {
    await updatePaymentValue(ambiente, apiKey, input.paymentId, novo);
  } catch {
    await svc.from('cupons_aplicacoes').delete().eq('gateway_payment_id', input.paymentId);
    return null;
  }

  if (restantes != null && !input.cupom) {
    await svc
      .from('assinaturas_clinicas')
      .update({ cupom_cobrancas_restantes: restantes - 1, atualizado_em: new Date().toISOString() })
      .eq('clinica_id', input.clinicaId);
  }
  return novo;
}

/**
 * Depois de mudar o valor da recorrência com as pendentes (troca de plano), a
 * cobrança pendente que já tinha desconto do cupom volta ao valor cheio no
 * Asaas. Aqui o desconto é refeito sobre o novo valor (ou retirado, se a
 * clínica perdeu o cupom na troca). Melhor esforço: falha não desfaz a troca.
 */
export async function reaplicarCupomNasPendentes(
  svc: SupabaseClient,
  ambiente: AsaasAmbiente,
  apiKey: string,
  input: { clinicaId: string; subscriptionId: string; valorCheio: number },
): Promise<void> {
  let pendentes: Array<{ id: string; status?: string; deleted?: boolean }> = [];
  try {
    pendentes = (await listSubscriptionPayments(ambiente, apiKey, input.subscriptionId))
      .filter((p) => p?.status === 'PENDING' && !p?.deleted);
  } catch {
    return;
  }
  if (pendentes.length === 0) return;

  const { data: ass } = await svc
    .from('assinaturas_clinicas')
    .select('cupom_tipo, cupom_valor')
    .eq('clinica_id', input.clinicaId)
    .maybeSingle();

  for (const p of pendentes) {
    const { data: ap } = await svc
      .from('cupons_aplicacoes')
      .select('gateway_payment_id')
      .eq('gateway_payment_id', p.id)
      .maybeSingle();
    if (!ap) continue;
    const desconto = ass?.cupom_tipo && ass.cupom_valor != null
      ? calcularDesconto(ass.cupom_tipo, Number(ass.cupom_valor), input.valorCheio)
      : 0;
    try {
      if (desconto > 0) await updatePaymentValue(ambiente, apiKey, p.id, centavos(input.valorCheio - desconto));
      await svc
        .from('cupons_aplicacoes')
        .update({ valor_original: input.valorCheio, desconto })
        .eq('gateway_payment_id', p.id);
    } catch {
      /* segue: a cobrança fica com o valor cheio do novo plano */
    }
  }
}
