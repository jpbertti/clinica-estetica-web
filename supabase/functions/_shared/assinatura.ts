// ============================================================================
// Regras da troca de plano da mensalidade (subscription-manage).
// Funções puras, sem rede nem banco, para poderem ser testadas.
// ============================================================================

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
