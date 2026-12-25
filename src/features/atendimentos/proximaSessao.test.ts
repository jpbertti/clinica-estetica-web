// T-02: a equipe marca a próxima sessão livre do pacote.
import { describe, expect, it } from 'vitest';
import { diaSeguinteDe, proximaSessao } from './proximaSessao';

const sessao = (servicoId: string, sessaoNumero: number, dia: string, status = 'confirmado') =>
  ({ servicoId, sessaoNumero, status: status as 'confirmado', dataHora: `${dia}T10:00:00` });
const pacote = {
  quantidadeSessoes: 3,
  servicos: [
    { servicoId: 'a', quantidade: 2, nome: 'Limpeza' },
    { servicoId: 'b', quantidade: 1, nome: 'Peeling' },
  ],
};

describe('próxima sessão do pacote', () => {
  it('sem nada marcado, é a primeira do primeiro serviço', () => {
    expect(proximaSessao(pacote, [])).toEqual({ serviceId: 'a', serviceName: 'Limpeza', sessaoNumero: 1 });
  });

  it('a seguinte só pode a partir do dia depois da anterior', () => {
    expect(proximaSessao(pacote, [sessao('a', 1, '2027-01-31')])).toMatchObject({
      serviceId: 'a', sessaoNumero: 2, aPartirDe: '2027-02-01', sessaoAnteriorEm: '2027-01-31T10:00:00',
    });
  });

  it('terminou um serviço, passa para o outro; terminou tudo, não há próxima', () => {
    const doisDoA = [sessao('a', 1, '2027-01-10'), sessao('a', 2, '2027-01-20')];
    expect(proximaSessao(pacote, doisDoA)).toMatchObject({ serviceId: 'b', sessaoNumero: 1 });
    expect(proximaSessao(pacote, [...doisDoA, sessao('b', 1, '2027-01-25')])).toBeNull();
  });

  it('sessão cancelada fica livre de novo', () => {
    expect(proximaSessao(pacote, [sessao('a', 1, '2027-01-10', 'cancelado')])).toMatchObject({ sessaoNumero: 1 });
  });

  it('pacote sem serviços conta pelo total de sessões', () => {
    const p = { quantidadeSessoes: 1, servicos: [] };
    expect(proximaSessao(p, [])).toMatchObject({ sessaoNumero: 1, serviceId: undefined });
    expect(proximaSessao(p, [sessao('x', 1, '2027-01-10')])).toBeNull();
  });

  it('o dia seguinte vira o ano', () => {
    expect(diaSeguinteDe('2026-12-31T22:00:00')).toBe('2027-01-01');
  });
});
