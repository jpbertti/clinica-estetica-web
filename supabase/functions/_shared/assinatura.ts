// ============================================================================
// Regras da troca de plano da mensalidade (subscription-manage).
// Funções puras, sem rede nem banco, para poderem ser testadas.
// (encerrarNoGateway fala com o Asaas pelas dependências recebidas.)
// ============================================================================
import type * as Asaas from './asaas.ts';
import { isPaidStatus, type AsaasAmbiente } from './asaas.ts';

export type AssinaturaAtual = {
  status: string | null;
  gateway_subscription_id: string | null;
};

/** O que fazer no Asaas quando o admin troca de plano. */
export type TrocaNoGateway = 'atualizar_recorrencia' | 'sem_gateway' | 'bloquear';

// Cancelada ou expirada: a recorrência não existe mais; trocar é assinar de novo.
// Cartão parcelado guarda o id da cobrança avulsa (pay_...): o período já foi
// pago no plano antigo, então trocar exige nova contratação.
// Com recorrência (inclusive em teste grátis com cartão cadastrado), o valor
// no Asaas precisa mudar junto, senão cobra o plano antigo (C17).
export function trocaDePlanoNoGateway(ass: AssinaturaAtual): TrocaNoGateway {
  const subId = ass.gateway_subscription_id;
  if (ass.status === 'cancelada' || ass.status === 'expirada') return 'bloquear';
  if (!subId) return 'sem_gateway';
  if (subId.startsWith('pay_')) return 'bloquear';
  return 'atualizar_recorrencia';
}

// ============================================================================
// Cartão da mensalidade pela página do Asaas (item 2.14)
// ============================================================================

/** Campos da cobrança do Asaas que dizem qual cartão pagou. */
export type CobrancaPaga = {
  billingType?: string | null;
  subscription?: string | null;
  creditCard?: { creditCardBrand?: string | null; creditCardNumber?: string | null } | null;
};

/**
 * Cartão que passa a valer na assinatura quando uma cobrança é paga.
 * A clínica digita o cartão na fatura do Asaas, e o Asaas o guarda na
 * assinatura; aqui só copiamos bandeira e 4 finais para exibir. Vale para a
 * recorrência atual ou para o plano parcelado (cobrança sem assinatura). Uma
 * cobrança de outra assinatura (antiga) não muda o cartão exibido.
 */
export function cartaoDaCobranca(
  p: CobrancaPaga,
  assinaturaAtual: string | null,
): { card_brand: string | null; card_last4: string } | null {
  if (p.billingType !== 'CREDIT_CARD') return null;
  const last4 = String(p.creditCard?.creditCardNumber ?? '').replace(/\D/g, '').slice(-4);
  if (last4.length !== 4) return null;
  if (p.subscription && p.subscription !== assinaturaAtual) return null;
  return { card_brand: p.creditCard?.creditCardBrand ?? null, card_last4: last4 };
}

/**
 * Manda o e-mail de fatura nova? Pix e boleto, sempre. No cartão, só enquanto
 * a assinatura não tem cartão salvo: a clínica precisa abrir a fatura e
 * digitar o cartão. Com cartão salvo, o Asaas cobra sozinho.
 */
export function avisarFaturaNova(billingType: string | null | undefined, cartaoSalvo: string | null | undefined): boolean {
  return billingType !== 'CREDIT_CARD' || !cartaoSalvo;
}

/** Preço mensal da troca (null = plano ou ciclo indisponível). */
export function precoMensalDaTroca(
  plano: { ativo?: boolean | null; preco_mensal: number | string | null } | null,
  precoCiclo: { preco_mensal: number | string | null } | null,
): number | null {
  // Só plano ativo com preço ativo para o ciclo (sem cair no preço mensal do plano).
  if (!plano || plano.ativo !== true) return null;
  if (precoCiclo?.preco_mensal == null) return null;
  const preco = Number(precoCiclo.preco_mensal);
  return preco > 0 ? preco : null;
}

// ============================================================================
// Proração da troca de plano (Fase 1, item 1.5; Avaliação geral, H3)
// ----------------------------------------------------------------------------
// Antes, o plano mudava na hora e o preço só no próximo vencimento: o upgrade
// liberava o plano maior sem cobrar nada e o downgrade tirava na hora recursos
// já pagos. Agora:
//   - upgrade (preço mensal maior): cobra a diferença proporcional aos dias que
//     faltam no período pago e troca quando o pagamento confirmar;
//   - downgrade ou troca de ciclo: agenda para o fim do período pago;
//   - teste grátis, sem recorrência no Asaas, ou diferença abaixo do mínimo de
//     cobrança do Asaas: troca na hora, sem cobrança.
// ============================================================================

export type CicloTroca = 'mensal' | 'semestral' | 'anual';

/** Menor cobrança avulsa que o Asaas aceita (R$ 5,00). */
export const VALOR_MINIMO_COBRANCA = 5;

const MESES_CICLO: Record<CicloTroca, number> = { mensal: 1, semestral: 6, anual: 12 };
const centavos = (n: number) => Math.round(n * 100);

export type DecisaoTroca =
  | { tipo: 'imediata' }
  | { tipo: 'upgrade'; diferenca: number; ate: string }
  | { tipo: 'agendada'; em: string }
  | { tipo: 'bloquear'; code: string; message: string };

/** Início do período pago que termina em `vencimento` (mesmo dia, meses antes, UTC). */
export function inicioDoPeriodo(vencimento: Date, ciclo: CicloTroca): Date {
  const d = new Date(vencimento.getTime());
  d.setUTCMonth(d.getUTCMonth() - MESES_CICLO[ciclo]);
  return d;
}

/**
 * Diferença proporcional: quanto o restante do período pago custaria a mais no
 * plano novo. (novo − atual) × meses do ciclo atual × fração que falta.
 */
export function diferencaProporcional(input: {
  atualMensal: number;
  novoMensal: number;
  cicloAtual: CicloTroca;
  proximoVencimento: Date;
  agora: Date;
}): number {
  const fim = input.proximoVencimento.getTime();
  const ini = inicioDoPeriodo(input.proximoVencimento, input.cicloAtual).getTime();
  const total = fim - ini;
  const fracao = total > 0 ? Math.min(Math.max((fim - input.agora.getTime()) / total, 0), 1) : 0;
  const bruto = (input.novoMensal - input.atualMensal) * MESES_CICLO[input.cicloAtual] * fracao;
  return Math.max(0, Math.round(bruto * 100) / 100);
}

/** Como fazer a troca: na hora, upgrade com cobrança, ou agendada. */
export function decidirTroca(input: {
  status: string | null;
  noGateway: TrocaNoGateway;
  atualMensal: number | null;
  novoMensal: number;
  cicloAtual: string | null;
  proximoVencimento: string | null;
  agora: Date;
}): DecisaoTroca {
  if (input.noGateway === 'bloquear') {
    return { tipo: 'bloquear', code: 'change_requires_new_subscription', message: 'Para mudar de plano, assine de novo.' };
  }
  if (input.status === 'inadimplente') {
    return {
      tipo: 'bloquear',
      code: 'subscription_overdue',
      message: 'Regularize o pagamento em aberto antes de trocar de plano.',
    };
  }
  // Teste grátis ou sem recorrência no Asaas: nada foi pago, troca na hora.
  if (input.status !== 'ativa' || input.noGateway === 'sem_gateway') return { tipo: 'imediata' };

  const ciclo = input.cicloAtual as CicloTroca | null;
  const venc = input.proximoVencimento ? new Date(input.proximoVencimento) : null;
  if (
    !ciclo || !(ciclo in MESES_CICLO) || input.atualMensal == null ||
    !venc || Number.isNaN(venc.getTime()) || venc.getTime() <= input.agora.getTime()
  ) {
    return { tipo: 'imediata' };
  }

  if (centavos(input.novoMensal) > centavos(input.atualMensal)) {
    const diferenca = diferencaProporcional({
      atualMensal: input.atualMensal,
      novoMensal: input.novoMensal,
      cicloAtual: ciclo,
      proximoVencimento: venc,
      agora: input.agora,
    });
    if (diferenca < VALOR_MINIMO_COBRANCA) return { tipo: 'imediata' };
    return { tipo: 'upgrade', diferenca, ate: venc.toISOString() };
  }
  return { tipo: 'agendada', em: venc.toISOString() };
}

// ============================================================================
// Contratação nova e cobrança de assinatura antiga (auditoria de dezembro, P-03 e P-04)
// ============================================================================

/** Campos da cobrança que dizem a qual assinatura ela pertence. */
export type OrigemDaCobranca = { id: string; subscription?: string | null; installment?: string | null };

/**
 * A cobrança é da assinatura `gatewayId`? Recorrência (sub_...) compara a
 * assinatura; plano parcelado (pay_...) compara a 1ª parcela.
 */
export function cobrancaDaAssinatura(p: OrigemDaCobranca, gatewayId: string | null | undefined): boolean {
  if (!gatewayId) return false;
  return p.subscription ? p.subscription === gatewayId : p.id === gatewayId;
}

/** Cupom guardado na contratação que aguarda pagamento. */
export type CupomDaContratacao = {
  id: string;
  codigo: string;
  tipo: string;
  valor: number;
  /** Cobranças que ainda terão desconto (null = todas). */
  restantes: number | null;
};

/** Aviso aos admins quando a cobrança antiga pode ter continuado no Asaas. */
export const AVISO_COBRANCA_ANTIGA = {
  titulo: 'Confira a cobrança anterior',
  mensagem:
    'Não conseguimos confirmar o encerramento da cobrança anterior da assinatura. Se ela chegar, não pague e fale com o suporte.',
  tipo: 'assinatura',
};

/**
 * Encerra no Asaas uma recorrência (sub_...) ou um parcelamento ainda não pago
 * (pay_...). Cobrança paga nunca é apagada. Devolve false quando o Asaas não
 * confirmou: quem chama precisa avisar, porque a cobrança pode continuar.
 */
export async function encerrarNoGateway(
  asaas: Pick<typeof Asaas, 'cancelPayment' | 'cancelSubscription' | 'getPayment'>,
  ambiente: AsaasAmbiente,
  apiKey: string,
  gatewayId: string,
): Promise<boolean> {
  try {
    if (gatewayId.startsWith('pay_')) {
      const p = await asaas.getPayment(ambiente, apiKey, gatewayId);
      if (p.deleted || isPaidStatus(String(p.status ?? ''))) return true;
      await asaas.cancelPayment(ambiente, apiKey, gatewayId);
    } else {
      await asaas.cancelSubscription(ambiente, apiKey, gatewayId);
    }
    return true;
  } catch (e) {
    // Já não existe no Asaas: não há o que encerrar.
    if (/→ 404\]/.test((e as Error)?.message ?? '')) return true;
    console.error('[assinatura] não encerrou a cobrança anterior no Asaas');
    return false;
  }
}
