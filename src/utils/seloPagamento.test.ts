import { describe, expect, it } from 'vitest';
import { seloAgendamento, seloPacote } from './seloPagamento';

describe('seloAgendamento', () => {
  it('todo pago online: "Pago (online)"', () => {
    expect(seloAgendamento({ pago: true, valorTotal: 200, valorPagoOnline: 200 })).toEqual({ tipo: 'online' });
  });

  it('sessão de pacote pago online: "Pago (online)", mesmo com valor zero', () => {
    expect(seloAgendamento({ pago: true, valorTotal: 0, valorPagoOnline: 0, pacotePagoOnline: true })).toEqual({ tipo: 'online' });
  });

  it('sinal online de 30%: "Pago (parcial - 30%)"', () => {
    expect(seloAgendamento({ pago: false, valorTotal: 200, valorPagoOnline: 60 })).toEqual({ tipo: 'parcial', pct: 30 });
  });

  it('o percentual nunca mostra 0% nem 100% num parcial', () => {
    expect(seloAgendamento({ pago: false, valorTotal: 1000, valorPagoOnline: 1 })).toEqual({ tipo: 'parcial', pct: 1 });
    expect(seloAgendamento({ pago: false, valorTotal: 1000, valorPagoOnline: 999 })).toEqual({ tipo: 'parcial', pct: 99 });
  });

  it('sinal online e o resto na clínica: "Pago"', () => {
    expect(seloAgendamento({ pago: true, valorTotal: 200, valorPagoOnline: 60 })).toEqual({ tipo: 'pago' });
  });

  it('pago na clínica: "Pago"; em aberto: sem selo', () => {
    expect(seloAgendamento({ pago: true, valorTotal: 200, valorPagoOnline: 0 })).toEqual({ tipo: 'pago' });
    expect(seloAgendamento({ pago: false, valorTotal: 200, valorPagoOnline: 0 })).toBeNull();
    expect(seloAgendamento({ pago: false, valorTotal: 200 })).toBeNull();
  });

  it('"pago" mandado pela tela não vira "online" sem o registro do servidor', () => {
    expect(seloAgendamento({ pago: true, valorTotal: 200 })).toEqual({ tipo: 'pago' });
  });
});

describe('seloPacote', () => {
  it('pago online, pago na clínica e em aberto pela escolha', () => {
    expect(seloPacote({ pago: true, pagoOnline: true, pagamentoEscolha: 'online' })).toBe('online');
    expect(seloPacote({ pago: true, pagoOnline: false, pagamentoEscolha: 'online' })).toBe('clinica');
    expect(seloPacote({ pago: false, pagamentoEscolha: 'online' })).toBe('aguardando_online');
    expect(seloPacote({ pago: false, pagamentoEscolha: 'clinica' })).toBe('pagar_na_clinica');
    expect(seloPacote({ pago: false })).toBe('pagar_na_clinica');
  });
});
