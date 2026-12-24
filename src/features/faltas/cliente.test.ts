import { describe, expect, it } from 'vitest';
import { POLITICA_PADRAO, type PoliticaFaltas } from './faltas';
import {
  caminhoCancelamento,
  lerPrevia,
  linhasPolitica,
  taxaDaReserva,
  temPolitica,
  type PreviaCancelamento,
} from './cliente';

const PREVIA: PreviaCancelamento = {
  prazoHoras: 24,
  dentroPrazo: false,
  podeCancelar: true,
  taxa: 60,
  pago: 0,
  abatido: 0,
  aPagar: 60,
  devolver: 0,
};

const pol = (p: Partial<PoliticaFaltas>): PoliticaFaltas => ({ ...POLITICA_PADRAO, ...p });

describe('lerPrevia', () => {
  it('lê o jsonb de previa_cancelamento', () => {
    expect(
      lerPrevia({
        prazo_horas: 24,
        dentro_prazo: false,
        pode_cancelar: true,
        taxa: '60.00',
        pago: 200,
        abatido: 60,
        a_pagar: 0,
        devolver: '140',
      }),
    ).toEqual({ ...PREVIA, pago: 200, abatido: 60, aPagar: 0, devolver: 140 });
  });

  it('sem resposta ou com erro, null', () => {
    expect(lerPrevia(null)).toBeNull();
    expect(lerPrevia('x')).toBeNull();
    expect(lerPrevia({ erro: 'nao_encontrado' })).toBeNull();
  });
});

describe('caminhoCancelamento', () => {
  it('no prazo, cancela como sempre', () => {
    expect(caminhoCancelamento({ ...PREVIA, dentroPrazo: true, taxa: 0, aPagar: 0 })).toBe('normal');
  });

  it('fora do prazo com a taxa da reserva, cancela com o aviso', () => {
    expect(caminhoCancelamento(PREVIA)).toBe('com_taxa');
  });

  it('fora do prazo sem taxa, fala com a clínica', () => {
    expect(caminhoCancelamento({ ...PREVIA, podeCancelar: false, taxa: 0 })).toBe('falar_com_clinica');
  });

  it('sem a prévia, deixa o banco decidir', () => {
    expect(caminhoCancelamento(null)).toBe('normal');
  });
});

describe('taxaDaReserva', () => {
  it('percentual sobre o valor, com centavos', () => {
    expect(taxaDaReserva(pol({ taxaAtiva: true, taxaTipo: 'percentual', taxaValor: 30 }), 200)).toBe(60);
    expect(taxaDaReserva(pol({ taxaAtiva: true, taxaTipo: 'percentual', taxaValor: 33 }), 99.99)).toBe(33);
  });

  it('fixo nunca passa do valor do serviço (igual ao banco)', () => {
    expect(taxaDaReserva(pol({ taxaAtiva: true, taxaTipo: 'fixo', taxaValor: 50 }), 200)).toBe(50);
    expect(taxaDaReserva(pol({ taxaAtiva: true, taxaTipo: 'fixo', taxaValor: 50 }), 30)).toBe(30);
  });

  it('sem taxa ligada ou sem valor, null', () => {
    expect(taxaDaReserva(pol({ taxaAtiva: false }), 200)).toBeNull();
    expect(taxaDaReserva(pol({ taxaAtiva: true }), 0)).toBeNull();
  });
});

describe('linhasPolitica', () => {
  it('nada ligado, nada a mostrar', () => {
    expect(temPolitica(POLITICA_PADRAO)).toBe(false);
    expect(linhasPolitica(POLITICA_PADRAO, 24)).toEqual([]);
  });

  it('taxa percentual e na falta, sinal e bloqueio com singular e plural', () => {
    const p = pol({
      taxaAtiva: true,
      taxaTipo: 'percentual',
      taxaValor: 30,
      taxaNaFalta: true,
      sinalAtivo: true,
      sinalFaltas: 1,
      bloqueioAtivo: true,
      bloqueioFaltas: 3,
    });
    expect(temPolitica(p)).toBe(true);
    expect(linhasPolitica(p, 12)).toEqual([
      { chave: 'faltas.cliente.linhaTaxaPct', params: { h: 12, pct: 30 } },
      { chave: 'faltas.cliente.linhaTaxaNaFalta', params: {} },
      { chave: 'faltas.cliente.linhaSinalUma', params: { n: 1 } },
      { chave: 'faltas.cliente.linhaBloqueioN', params: { n: 3 } },
    ]);
  });

  it('taxa fixa leva o valor em reais', () => {
    expect(linhasPolitica(pol({ taxaAtiva: true, taxaTipo: 'fixo', taxaValor: 40 }), 24)).toEqual([
      { chave: 'faltas.cliente.linhaTaxaFixa', params: { h: 24, valor: 40 } },
    ]);
  });
});
