// Regras do pagamento online do cliente (process-payment), fora do Deno.serve
// para poderem ser testadas no vitest (src/security/pagamentoPush.test.ts).

import type * as Asaas from './asaas.ts';
import type { AsaasAmbiente } from './asaas.ts';

export type MetodoCliente = 'pix' | 'cartao_credito';

export type ConfigMetodos = {
  aceita_pix?: boolean | null;
  aceita_cartao?: boolean | null;
};

/** Máximo de parcelas no cartão (limite do Asaas para cobrança parcelada). */
export const MAX_PARCELAS_CARTAO = 12;

/** A clínica aceita este método? Sem configuração, nada é aceito (C14). */
export function metodoAceito(cfg: ConfigMetodos | null, metodo: MetodoCliente): boolean {
  if (!cfg) return false;
  if (metodo === 'pix') return cfg.aceita_pix === true;
  if (metodo === 'cartao_credito') return cfg.aceita_cartao === true;
  return false;
}

/** PIX é sempre à vista; cartão fica entre 1 e 12 parcelas inteiras (C14). */
export function parcelasDaCobranca(metodo: MetodoCliente, parcelas: unknown): number {
  if (metodo !== 'cartao_credito') return 1;
  const n = Math.trunc(Number(parcelas));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, MAX_PARCELAS_CARTAO);
}

// ----------------------------------------------------------------------------
// Pix sem duplicar (Fase 1, item 1.6; Banca 28/11, C1)
// ----------------------------------------------------------------------------
// Clicar duas vezes em "Pagar", voltar e pagar de novo, ou abrir o checkout em
// outra aba criava um Pix novo a cada vez. O cliente podia pagar dois e a
// clínica tinha de devolver um. Agora o Pix pendente do agendamento é
// reaproveitado enquanto vale para a mesma cobrança.

export type PixPendente = {
  tipo: string;
  valor: number | string;
  criado_em: string;
  pix_payload: string | null;
};

/** Data AAAA-MM-DD (UTC), a mesma usada como vencimento do Pix. */
export function diaUtc(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

/**
 * O Pix pendente serve para esta cobrança? Precisa ser do mesmo tipo (total ou
 * sinal), do mesmo valor, ter QR e ter sido criado hoje (vence no dia).
 */
export function pixPendenteServe(
  tx: PixPendente | null | undefined,
  pedido: { tipo: string; valor: number; hoje: string },
): boolean {
  if (!tx || !tx.pix_payload) return false;
  if (tx.tipo !== pedido.tipo) return false;
  if (Math.round(Number(tx.valor) * 100) !== Math.round(pedido.valor * 100)) return false;
  const criado = new Date(tx.criado_em);
  return !Number.isNaN(criado.getTime()) && diaUtc(criado) === pedido.hoje;
}

/**
 * Status do Asaas em que o Pix antigo ainda vale: aguardando pagamento, ou já
 * pago e só falta o aviso (webhook) chegar. Vencido, removido ou estornado não.
 */
export function pixAindaVale(status: string | null | undefined): boolean {
  return (
    status === 'PENDING' ||
    status === 'CONFIRMED' ||
    status === 'RECEIVED' ||
    status === 'RECEIVED_IN_CASH'
  );
}

// ----------------------------------------------------------------------------
// Cartão pela página do Asaas (Fase 2, item 2.14; Avaliação geral, H12)
// ----------------------------------------------------------------------------
// O app não recebe mais o número do cartão: cria a cobrança e manda a pessoa
// para a página de pagamento do Asaas (invoiceUrl).

/** Só aceita https em asaas.com ou num subdomínio dele (sandbox, www). */
export function linkAsaasSeguro(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    return host === 'asaas.com' || host.endsWith('.asaas.com') ? u.toString() : null;
  } catch {
    return null;
  }
}

export type CartaoPendente = {
  tipo: string;
  valor: number | string;
  parcelas: number | string | null;
  criado_em: string;
  link_pagamento: string | null;
};

/**
 * O cartão pendente serve para esta cobrança? Mesmo tipo, valor e parcelas,
 * criado hoje (vence no dia) e com o link da página do Asaas.
 */
export function cartaoPendenteServe(
  tx: CartaoPendente | null | undefined,
  pedido: { tipo: string; valor: number; parcelas: number; hoje: string },
): boolean {
  if (!tx || !linkAsaasSeguro(tx.link_pagamento)) return false;
  if (Number(tx.parcelas ?? 1) !== pedido.parcelas) return false;
  return pixPendenteServe(
    { tipo: tx.tipo, valor: tx.valor, criado_em: tx.criado_em, pix_payload: 'cartao' },
    pedido,
  );
}

/**
 * O valor que o Asaas confirmou cobre o esperado? No parcelado, o Asaas avisa
 * uma parcela por vez: o total é a parcela vezes a quantidade (com até um
 * centavo de arredondamento por parcela).
 */
export function valorRecebidoCobre(valorRecebido: number, parcelas: number, esperado: number): boolean {
  const n = Math.max(1, Math.trunc(Number(parcelas) || 1));
  return valorRecebido * n + 0.01 * n >= esperado;
}

/**
 * Cancela no Asaas a cobrança que vai ser trocada por outra. Devolve false
 * quando ela pode continuar valendo (Asaas fora do ar, cartão em análise):
 * criar outra nesse caso deixa a pessoa pagar em dobro (auditoria, P-05).
 */
export async function cobrancaCancelada(
  asaas: Pick<typeof Asaas, 'cancelPayment' | 'getPayment'>,
  ambiente: AsaasAmbiente,
  chave: string,
  paymentId: string,
): Promise<boolean> {
  try {
    await asaas.cancelPayment(ambiente, chave, paymentId);
    return true;
  } catch (e) {
    if (naoExisteNoAsaas(e)) return true;
  }
  try {
    return (await asaas.getPayment(ambiente, chave, paymentId)).deleted === true;
  } catch (e) {
    return naoExisteNoAsaas(e);
  }
}

/** O erro é "não encontrado" no Asaas? (formato do asaasFetch) */
function naoExisteNoAsaas(e: unknown): boolean {
  return /→ 404\]/.test((e as Error)?.message ?? '');
}

export const MENSAGEM_NAO_CANCELOU =
  'A cobrança anterior ainda está ativa e não deu para cancelar agora. Pague por ela ou tente de novo em alguns minutos.';
