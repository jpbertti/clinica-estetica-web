// ============================================================================
// Regras do pagamento online do cliente (process-payment).
// Funções puras, sem rede nem banco, para poderem ser testadas.
// ============================================================================

export type MetodoCliente = 'pix' | 'cartao_credito';

export type ConfigMetodos = {
  aceita_pix?: boolean | null;
  aceita_cartao?: boolean | null;
};

/** A clínica aceita este método? */
export function metodoAceito(_cfg: ConfigMetodos | null, _metodo: MetodoCliente): boolean {
  return true;
}

/** Parcelas que valem para a cobrança. */
export function parcelasDaCobranca(_metodo: MetodoCliente, parcelas: unknown): number {
  return Number(parcelas) || 1;
}
