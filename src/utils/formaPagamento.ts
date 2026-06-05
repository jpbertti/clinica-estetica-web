/** Rótulos legíveis das formas de pagamento (chaves cruas do banco → exibição). */
const FORMA_PAGAMENTO_LABEL: Record<string, string> = {
  dinheiro: 'Dinheiro',
  pix: 'PIX',
  cartao_credito: 'Cartão de Crédito',
  cartao_debito: 'Cartão de Débito',
  convenio: 'Convênio',
  outros: 'Outros',
  outro: 'Outros',
};

export function formaPagamentoLabel(key: string | null | undefined): string {
  if (!key) return 'Outros';
  return FORMA_PAGAMENTO_LABEL[key] ?? key;
}

/** Reescreve as chaves de um mapa { forma_crua: valor } para os rótulos legíveis. */
export function relabelFormasPagamento(rec: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec)) {
    const label = formaPagamentoLabel(k);
    out[label] = (out[label] ?? 0) + v;
  }
  return out;
}
