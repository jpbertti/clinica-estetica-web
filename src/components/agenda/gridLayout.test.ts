// Contas da grade da agenda: faixa de horas, altura da hora na tela cheia e
// tamanho do cartão conforme a altura que sobra para ele.
import { describe, expect, it } from 'vitest';
import type { AppointmentModel } from '@/types/models';
import { alturaDaHora, faixaDeHoras, placeAppointments, tamanhoDoCartao } from './gridLayout';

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

describe('tamanhoDoCartao', () => {
  it('cartão baixo mostra uma linha só', () => {
    expect(tamanhoDoCartao(25)).toBe('linha');
  });
  it('cartão médio mostra hora e serviço em duas linhas', () => {
    expect(tamanhoDoCartao(40)).toBe('duas');
  });
  it('cartão alto mostra também a cliente', () => {
    expect(tamanhoDoCartao(60)).toBe('cheio');
  });
});
