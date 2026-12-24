// Política de faltas (item 13.2), lado da cliente: o que a reserva e o
// cancelamento mostram. O banco decide (bloqueio, sinal, taxa); aqui só a
// leitura do que ele devolve e o texto da política.
import type { PoliticaFaltas } from './faltas';

/** O que acontece se a cliente cancelar agora (previa_cancelamento). */
export interface PreviaCancelamento {
  prazoHoras: number;
  dentroPrazo: boolean;
  /** Ainda dá para cancelar pelo app: no prazo, ou fora dele com a taxa da reserva. */
  podeCancelar: boolean;
  taxa: number;
  /** Quanto ela já pagou do atendimento. */
  pago: number;
  /** Parte da taxa que sai do que já foi pago. */
  abatido: number;
  /** Parte da taxa que fica para pagar. */
  aPagar: number;
  /** O que a clínica devolve. */
  devolver: number;
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function lerPrevia(j: unknown): PreviaCancelamento | null {
  if (!j || typeof j !== 'object') return null;
  const o = j as Record<string, unknown>;
  if (o.erro || typeof o.dentro_prazo !== 'boolean') return null;
  return {
    prazoHoras: num(o.prazo_horas),
    dentroPrazo: o.dentro_prazo,
    podeCancelar: o.pode_cancelar === true,
    taxa: num(o.taxa),
    pago: num(o.pago),
    abatido: num(o.abatido),
    aPagar: num(o.a_pagar),
    devolver: num(o.devolver),
  };
}

export type CaminhoCancelamento = 'normal' | 'com_taxa' | 'falar_com_clinica';

/**
 * No prazo, o cancelamento de sempre; fora dele, com a taxa que a reserva
 * aceitou ou, sem taxa, só falando com a clínica. Sem a prévia, segue o
 * cancelamento de sempre e o banco recusa o que não puder.
 */
export function caminhoCancelamento(p: PreviaCancelamento | null): CaminhoCancelamento {
  if (!p || p.dentroPrazo) return 'normal';
  return p.podeCancelar ? 'com_taxa' : 'falar_com_clinica';
}

/** A taxa que esta reserva teria fora do prazo (a mesma conta de fn_falta_taxa). */
export function taxaDaReserva(p: PoliticaFaltas, valor: number): number | null {
  if (!p.taxaAtiva || !(valor > 0)) return null;
  if (p.taxaTipo === 'fixo') return Math.min(p.taxaValor, valor);
  return Math.round(valor * p.taxaValor) / 100;
}

export const temPolitica = (p: PoliticaFaltas) => p.taxaAtiva || p.sinalAtivo || p.bloqueioAtivo;

export type LinhaPolitica =
  | { chave: 'faltas.cliente.linhaTaxaPct'; params: { h: number; pct: number } }
  | { chave: 'faltas.cliente.linhaTaxaFixa'; params: { h: number; valor: number } }
  | { chave: 'faltas.cliente.linhaTaxaNaFalta'; params: Record<string, never> }
  | { chave: 'faltas.cliente.linhaSinalUma' | 'faltas.cliente.linhaSinalN'; params: { n: number } }
  | { chave: 'faltas.cliente.linhaBloqueioUma' | 'faltas.cliente.linhaBloqueioN'; params: { n: number } };

/** A política em frases curtas, na ordem: taxa, sinal, bloqueio. */
export function linhasPolitica(p: PoliticaFaltas, prazoHoras: number): LinhaPolitica[] {
  const l: LinhaPolitica[] = [];
  if (p.taxaAtiva) {
    l.push(
      p.taxaTipo === 'fixo'
        ? { chave: 'faltas.cliente.linhaTaxaFixa', params: { h: prazoHoras, valor: p.taxaValor } }
        : { chave: 'faltas.cliente.linhaTaxaPct', params: { h: prazoHoras, pct: p.taxaValor } },
    );
    if (p.taxaNaFalta) l.push({ chave: 'faltas.cliente.linhaTaxaNaFalta', params: {} });
  }
  if (p.sinalAtivo)
    l.push({ chave: p.sinalFaltas === 1 ? 'faltas.cliente.linhaSinalUma' : 'faltas.cliente.linhaSinalN', params: { n: p.sinalFaltas } });
  if (p.bloqueioAtivo)
    l.push({
      chave: p.bloqueioFaltas === 1 ? 'faltas.cliente.linhaBloqueioUma' : 'faltas.cliente.linhaBloqueioN',
      params: { n: p.bloqueioFaltas },
    });
  return l;
}
