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

export function trocaDePlanoNoGateway(ass: AssinaturaAtual): TrocaNoGateway {
  const subId = ass.gateway_subscription_id;
  if (subId && (ass.status === 'ativa' || ass.status === 'inadimplente')) return 'atualizar_recorrencia';
  return 'sem_gateway';
}

/** Preço mensal da troca (null = plano ou ciclo indisponível). */
export function precoMensalDaTroca(
  plano: { ativo?: boolean | null; preco_mensal: number | string | null } | null,
  precoCiclo: { preco_mensal: number | string | null } | null,
): number | null {
  if (!plano) return null;
  return precoCiclo?.preco_mensal != null ? Number(precoCiclo.preco_mensal) : Number(plano.preco_mensal ?? 0);
}
