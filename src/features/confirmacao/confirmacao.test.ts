// Confirmação inteligente (13.6): regras puras do selo, do botão da cliente,
// do id na notificação e do link de ligar.
import { describe, expect, it } from 'vitest';
import {
  agendamentoDaNotificacao,
  emAberto,
  linkLigar,
  podeConfirmarPresenca,
  quandoCurto,
  situacaoPresenca,
} from './confirmacao';

const agora = new Date('2027-01-20T10:00:00');
const amanha = '2027-01-21T14:00:00';
const ontem = '2027-01-19T14:00:00';
const ID = '0b6f12ab-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

describe('situação da presença na agenda da clínica', () => {
  it('confirmou, sem resposta depois do aviso, ou nada', () => {
    const base = { status: 'pendente' as const, dataHora: amanha, presencaConfirmadaEm: null, presencaAvisoEm: null };
    expect(situacaoPresenca(base, agora)).toBeNull();
    expect(situacaoPresenca({ ...base, presencaAvisoEm: ontem }, agora)).toBe('sem_resposta');
    expect(situacaoPresenca({ ...base, presencaAvisoEm: ontem, presencaConfirmadaEm: ontem }, agora)).toBe('confirmou');
  });

  it('atendimento passado, cancelado ou concluído não tem selo', () => {
    const conf = { presencaConfirmadaEm: ontem, presencaAvisoEm: null };
    expect(situacaoPresenca({ ...conf, status: 'confirmado', dataHora: ontem }, agora)).toBeNull();
    expect(situacaoPresenca({ ...conf, status: 'cancelado', dataHora: amanha }, agora)).toBeNull();
    expect(situacaoPresenca({ ...conf, status: 'concluido', dataHora: amanha }, agora)).toBeNull();
  });
});

describe('botão Confirmar presença da cliente', () => {
  it('só em atendimento em aberto e ainda não confirmado', () => {
    expect(podeConfirmarPresenca({ status: 'pendente', dataHora: amanha, presencaConfirmadaEm: null }, agora)).toBe(true);
    expect(podeConfirmarPresenca({ status: 'confirmado', dataHora: amanha, presencaConfirmadaEm: null }, agora)).toBe(true);
    expect(podeConfirmarPresenca({ status: 'confirmado', dataHora: amanha, presencaConfirmadaEm: ontem }, agora)).toBe(false);
    expect(podeConfirmarPresenca({ status: 'cancelado', dataHora: amanha, presencaConfirmadaEm: null }, agora)).toBe(false);
    expect(emAberto({ status: 'pendente', dataHora: ontem }, agora)).toBe(false);
  });
});

describe('id do agendamento na notificação', () => {
  it('lê o do lembrete (snake_case) e o do aviso à clínica', () => {
    expect(agendamentoDaNotificacao({ agendamento_id: ID })).toBe(ID);
    expect(agendamentoDaNotificacao({ agendamentoId: ID })).toBe(ID);
  });

  it('recusa o que não é um id', () => {
    expect(agendamentoDaNotificacao({ agendamentoId: 'x; drop' })).toBeNull();
    expect(agendamentoDaNotificacao({ agendamentoId: 42 })).toBeNull();
    expect(agendamentoDaNotificacao(null)).toBeNull();
  });
});

describe('ligar e data curta', () => {
  it('tel: só com os dígitos; sem telefone, nada', () => {
    expect(linkLigar('(11) 98888-7777')).toBe('tel:11988887777');
    expect(linkLigar('123')).toBeNull();
    expect(linkLigar(null)).toBeNull();
  });

  it('dia e hora do atendimento', () => {
    expect(quandoCurto('2027-01-21T09:05:00')).toBe('21/01 · 09:05');
  });
});
