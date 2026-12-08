// Tipos de campo que os modelos declaram para a validação (modelos.ts).
export type TipoCampo = 'texto' | 'link' | 'data' | 'dataHora' | 'valor' | 'inteiro';
export type Campo = { tipo: TipoCampo; opcional?: boolean };
