// Item 7.4: partes puras da agenda única (admin e profissional).
import { describe, expect, it, vi } from 'vitest';

// Sem .env no CI: os hooks puxam os repositórios, que criam o cliente do Supabase.
vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { avisoDeStatus } from './notificacaoStatus';
import { DIALOGOS_FECHADOS, dialogosReducer } from './useAcoesAgenda';
import { ehDiaFuturo } from './diaFuturo';
import { lerAlmoco, periodo } from './useAgenda';
import type { AppointmentModel } from '@/types/models';
import { moeda } from '@/utils/format';

const appt = { dataHora: new Date(2026, 11, 7, 14, 30).toISOString(), servicoNome: 'Limpeza de pele' };

describe('avisoDeStatus', () => {
  it('concluído: texto com dia e hora e chaves de tradução', () => {
    const a = avisoDeStatus(appt, 'concluido');
    expect(a.titulo).toBe('Atendimento Finalizado');
    expect(a.tipo).toBe('concluido');
    expect(a.mensagem).toBe('Seu atendimento de Limpeza de pele em 07/12 às 14:30 foi finalizado.');
    expect(a.metadata).toEqual({
      i18n: { titleKey: 'notificacoes.completed.title', msgKey: 'notificacoes.completed.msg', params: { servico: 'Limpeza de pele' }, dt: appt.dataHora },
    });
  });

  it('pagamento com valor leva o valor no texto e no metadata', () => {
    const a = avisoDeStatus(appt, 'pagar', 150);
    expect(a.tipo).toBe('pagamento');
    expect(a.mensagem).toBe(`Pagamento do atendimento de Limpeza de pele em 07/12 às 14:30 registrado. Valor: ${moeda(150)}.`);
    expect(a.metadata).toMatchObject({ valor: 150, i18n: { msgKey: 'notificacoes.payment.msg', valor: 150 } });
  });

  it('pagamento sem valor usa a mensagem sem valor', () => {
    const a = avisoDeStatus(appt, 'pagar');
    expect(a.mensagem).toBe('Pagamento do atendimento de Limpeza de pele em 07/12 às 14:30 registrado.');
    expect(a.metadata).toMatchObject({ i18n: { msgKey: 'notificacoes.payment.msgNoValue' } });
    expect(a.metadata).not.toHaveProperty('valor');
  });

  it('valor só entra no lançamento de pagamento', () => {
    expect(avisoDeStatus(appt, 'concluido', 150).metadata).not.toHaveProperty('valor');
  });

  it('pendente: aviso genérico sem tradução', () => {
    expect(avisoDeStatus({ ...appt, servicoNome: null }, 'pendente')).toEqual({
      titulo: 'Status de Agendamento',
      mensagem: 'O status do seu agendamento de procedimento foi atualizado.',
      tipo: 'status_change',
    });
  });
});

describe('dialogosReducer', () => {
  const a = { id: 'a1' } as AppointmentModel;

  it('abre um diálogo sem mexer nos outros', () => {
    const s = dialogosReducer({ ...DIALOGOS_FECHADOS, naoPago: a }, { tipo: 'abrir', dialogo: { reagendar: a } });
    expect(s.reagendar).toBe(a);
    expect(s.naoPago).toBe(a);
  });

  it('fechar volta o diálogo ao inicial', () => {
    const s = dialogosReducer({ ...DIALOGOS_FECHADOS, caixaFechado: true, recibo: a }, { tipo: 'fechar', dialogo: 'caixaFechado' });
    expect(s.caixaFechado).toBe(false);
    expect(s.recibo).toBe(a);
  });
});

describe('ehDiaFuturo', () => {
  const agora = new Date(2026, 11, 7, 9, 0);
  it('mais tarde hoje ainda pode concluir', () => {
    expect(ehDiaFuturo(new Date(2026, 11, 7, 20, 0).toISOString(), agora)).toBe(false);
  });
  it('ontem pode, amanhã não', () => {
    expect(ehDiaFuturo(new Date(2026, 11, 6, 10, 0).toISOString(), agora)).toBe(false);
    expect(ehDiaFuturo(new Date(2026, 11, 8, 0, 1).toISOString(), agora)).toBe(true);
  });
});

describe('lerAlmoco e periodo', () => {
  it('lê o horário de almoço do banco', () => {
    expect(lerAlmoco({ hora_inicio: '12:00:00', hora_fim: '13:30:00' })).toEqual({ inicio: { h: 12, m: 0 }, fim: { h: 13, m: 30 } });
    expect(lerAlmoco(null)).toBeNull();
    expect(lerAlmoco({ hora_inicio: '', hora_fim: '13:00' })).toBeNull();
  });

  it('dia inteiro ou mês inteiro', () => {
    const dia = new Date(2026, 1, 10);
    expect(periodo(dia, false)).toEqual({ start: new Date(2026, 1, 10, 0, 0, 0), end: new Date(2026, 1, 10, 23, 59, 59) });
    expect(periodo(dia, true)).toEqual({ start: new Date(2026, 1, 1, 0, 0, 0), end: new Date(2026, 1, 28, 23, 59, 59) });
  });
});
