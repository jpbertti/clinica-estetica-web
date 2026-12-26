// Contas da grade da agenda: faixa de horas, altura da hora na tela cheia e
// tamanho do cartão conforme a altura que sobra para ele.
import { describe, expect, it } from 'vitest';
import type { AppointmentModel } from '@/types/models';
import { ALTURA_CANCELADO, ALTURA_CARTAO, HORA_VAZIA, alturaDaHora, computeHourHeight, eixoDasHoras, faixaDeHoras, placeAppointments, posicionarNoEixo } from './gridLayout';

const appt = (id: string, h: number, m: number, dur = 60) =>
  ({ id, dataHora: new Date(2026, 11, 21, h, m).toISOString(), servicoDuracao: dur }) as AppointmentModel;

describe('faixaDeHoras', () => {
  it('usa o funcionamento da clínica quando vem', () => {
    expect(faixaDeHoras(9, 18, [])).toEqual({ startHour: 9, endHour: 18 });
  });

  it('sem funcionamento, vai das 8 às 21', () => {
    expect(faixaDeHoras(null, null, [])).toEqual({ startHour: 8, endHour: 21 });
  });

  it('cresce para não cortar atendimento fora do expediente', () => {
    expect(faixaDeHoras(9, 18, [appt('a', 7, 30), appt('b', 18, 0, 30)])).toEqual({ startHour: 7, endHour: 19 });
  });

  it('termina na hora cheia: 17:00 + 60 min não abre a hora das 18', () => {
    expect(faixaDeHoras(9, 17, [appt('a', 17, 0)])).toEqual({ startHour: 9, endHour: 18 });
  });
});

describe('alturaDaHora', () => {
  it('divide a altura da tela pelas horas, sem sobra', () => {
    expect(alturaDaHora(650, 13)).toBe(50);
    expect(alturaDaHora(655, 13)).toBe(50);
  });

  it('nunca fica abaixo de 16 px', () => {
    expect(alturaDaHora(100, 13)).toBe(16);
  });

  it('sem medida (altura 0), cai no mínimo', () => {
    expect(alturaDaHora(0, 10)).toBe(16);
  });
});

describe('placeAppointments com altura mínima', () => {
  it('na tela cheia o cartão tem a altura da duração, não 140 px', () => {
    const [c] = placeAppointments([appt('a', 10, 0, 30)], 50, 8, 0);
    expect(c.top).toBe(100);
    expect(c.height).toBe(25);
  });

  it('na grade normal continua com 140 px no mínimo', () => {
    const [c] = placeAppointments([appt('a', 10, 0, 30)], 50, 8);
    expect(c.height).toBe(140);
  });
});

describe('eixoDasHoras (tela cheia)', () => {
  it('a hora com atendimento tem a altura do cartão, e o resto da tela vai para as horas vazias', () => {
    const e = eixoDasHoras(8, 12, [appt('a', 9, 0)], 4 * ALTURA_CARTAO + 40);
    const vazia = Math.floor((3 * ALTURA_CARTAO + 40) / 3);
    expect(e.alturas).toEqual([vazia, ALTURA_CARTAO, vazia, vazia]);
    expect(e.rola).toBe(false);
  });

  it('a hora com atendimento não cresce com a tela grande (sem espaço em branco no cartão)', () => {
    const e = eixoDasHoras(8, 21, [appt('a', 13, 0, 30)], 600);
    expect(e.alturas[5]).toBe(ALTURA_CARTAO);
    expect(e.alturas.filter((h, i) => i !== 5).every((h) => h === Math.floor((600 - ALTURA_CARTAO) / 12))).toBe(true);
  });

  it('sem espaço: hora vazia encolhe até o mínimo', () => {
    const e = eixoDasHoras(8, 12, [appt('a', 9, 0)], 150);
    expect(e.alturas).toEqual([HORA_VAZIA, ALTURA_CARTAO, HORA_VAZIA, HORA_VAZIA]);
    expect(e.rola).toBe(true);
  });

  it('atendimento curto no meio da hora ocupa também a hora seguinte (o cartão inteiro cabe)', () => {
    const e = eixoDasHoras(8, 12, [appt('a', 9, 30, 30)], 200);
    expect(e.alturas[1]).toBe(ALTURA_CARTAO);
    expect(e.alturas[2]).toBe(ALTURA_CARTAO);
    expect(e.alturas[3]).toBe(HORA_VAZIA);
  });

  it('rola só quando a soma passa da altura da tela', () => {
    const e = eixoDasHoras(8, 12, [appt('a', 8, 0), appt('b', 9, 0), appt('c', 10, 0), appt('d', 11, 0)], 300);
    expect(e.total).toBe(4 * ALTURA_CARTAO);
    expect(e.rola).toBe(true);
  });

  it('todas as horas ocupadas e sobra tela: dividem a tela por igual', () => {
    const e = eixoDasHoras(8, 10, [appt('a', 8, 0), appt('b', 9, 0)], 400);
    expect(e.alturas).toEqual([200, 200]);
  });

  it('y() acompanha as alturas de cada hora', () => {
    const e = eixoDasHoras(8, 12, [appt('a', 9, 0)], 300);
    expect(e.y(new Date(2026, 11, 21, 9, 0))).toBe(e.alturas[0]);
    expect(e.y(new Date(2026, 11, 21, 9, 30))).toBe(e.alturas[0] + ALTURA_CARTAO / 2);
  });
});

describe('posicionarNoEixo', () => {
  it('o cartão de 30 min ocupa exatamente a hora dele, sem espaço em branco', () => {
    const e = eixoDasHoras(8, 21, [appt('a', 13, 0, 30)], 700);
    const [c] = posicionarNoEixo([appt('a', 13, 0, 30)], e);
    expect(c.top).toBe(e.tops[5]);
    expect(c.height).toBe(e.alturas[5]);
    expect(c.height).toBe(ALTURA_CARTAO);
  });

  it('o cartão de 2 h ocupa as duas horas dele', () => {
    const e = eixoDasHoras(8, 21, [appt('a', 13, 0, 120)], 700);
    const [c] = posicionarNoEixo([appt('a', 13, 0, 120)], e);
    expect(c.height).toBe(2 * ALTURA_CARTAO);
  });

  it('dois seguidos de 30 min não se cobrem: ficam lado a lado', () => {
    const lista = [appt('a', 9, 0, 30), appt('b', 9, 30, 30)];
    const e = eixoDasHoras(8, 12, lista, 300);
    const [a, b] = posicionarNoEixo(lista, e);
    expect(a.widthPct).toBe(50);
    expect(b.leftPct).toBe(50);
  });

  it('sozinho ocupa a largura toda', () => {
    const e = eixoDasHoras(8, 12, [appt('a', 9, 0)], 300);
    expect(posicionarNoEixo([appt('a', 9, 0)], e)[0].widthPct).toBe(100);
  });
});

describe('cancelado não ocupa a agenda', () => {
  const cancelado = (id: string, h: number, m: number, dur = 60) =>
    ({ ...appt(id, h, m, dur), status: 'cancelado' }) as AppointmentModel;

  it('o ativo no mesmo horário fica com a largura toda; o cancelado vem antes (por baixo), pequeno', () => {
    const placed = placeAppointments([cancelado('c', 10, 0), appt('a', 10, 0)], 140);
    expect(placed.map((p) => p.appt.id)).toEqual(['c', 'a']);
    expect(placed[1]).toMatchObject({ leftPct: 0, widthPct: 100, height: 140 });
    expect(placed[0]).toMatchObject({ top: 280, height: ALTURA_CANCELADO, leftPct: 0, widthPct: 100 });
  });

  it('dois cancelados juntos dividem a largura só entre eles', () => {
    const placed = placeAppointments([cancelado('c1', 9, 0), cancelado('c2', 9, 15), appt('a', 9, 0)], 140);
    expect(placed.find((p) => p.appt.id === 'a')).toMatchObject({ widthPct: 100 });
    expect(placed.filter((p) => p.appt.id !== 'a').map((p) => p.widthPct)).toEqual([50, 50]);
  });

  it('com devolução pendente, fica ao lado de quem ocupou o horário, sem ser coberto', () => {
    const c = { ...cancelado('c', 10, 0), reembolsoPendente: true } as AppointmentModel;
    const placed = placeAppointments([c, appt('a', 10, 0)], 140);
    expect(placed.find((p) => p.appt.id === 'a')).toMatchObject({ leftPct: 0, widthPct: 50, height: 140 });
    expect(placed.find((p) => p.appt.id === 'c')).toMatchObject({ leftPct: 50, widthPct: 50, height: ALTURA_CANCELADO });
    // Já devolvido: volta a ser a faixa por baixo.
    const depois = placeAppointments([{ ...c, reembolsoPendente: false }, appt('a', 10, 0)], 140);
    expect(depois.find((p) => p.appt.id === 'a')).toMatchObject({ widthPct: 100 });
  });

  it('não aumenta a altura da hora', () => {
    expect(computeHourHeight([cancelado('c1', 9, 0), cancelado('c2', 9, 0), appt('a', 9, 0)])).toBe(140);
    expect(computeHourHeight([cancelado('c', 9, 0)])).toBe(120);
  });

  it('na tela cheia, a hora só com cancelado continua vazia na régua', () => {
    const eixo = eixoDasHoras(8, 12, [cancelado('c', 9, 0)], 400);
    expect(eixo.alturas).toEqual([100, 100, 100, 100]);
    const placed = posicionarNoEixo([cancelado('c', 9, 0), appt('a', 9, 0)], eixoDasHoras(8, 12, [appt('a', 9, 0)], 400));
    expect(placed.map((p) => p.appt.id)).toEqual(['c', 'a']);
    expect(placed[0].height).toBe(ALTURA_CANCELADO);
    expect(placed[1].widthPct).toBe(100);
  });
});
