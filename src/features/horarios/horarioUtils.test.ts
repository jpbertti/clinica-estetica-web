// 6.13: as telas de horário mostram a semana como a agenda da cliente usa.
// - Expediente sem registro num dia: a agenda usa o horário da clínica (ou fecha, se a clínica fecha).
// - Almoço sem registro num dia: a agenda não aplica pausa.
import { describe, expect, it } from 'vitest';
import { diaAberto, semanaAlmoco, semanaExpediente } from './horarioUtils';

const CLINICA = {
  0: { dia_semana: 0, hora_inicio: '08:00:00', hora_fim: '19:00:00', fechado: true },
  1: { dia_semana: 1, hora_inicio: '08:00:00', hora_fim: '19:00:00', fechado: false },
  6: { dia_semana: 6, hora_inicio: '09:00:00', hora_fim: '13:00:00', fechado: false },
};

describe('semana de expediente', () => {
  it('dia salvo: usa o que foi salvo', () => {
    const s = semanaExpediente([{ dia_semana: 1, hora_inicio: '10:00:00', hora_fim: '16:00:00', fechado: false }], CLINICA);
    expect(s[1]).toMatchObject({ diaSemana: 1, inicio: '10:00', fim: '16:00', ligado: true });
  });

  it('dia salvo como folga: desligado', () => {
    const s = semanaExpediente([{ dia_semana: 6, hora_inicio: '09:00:00', hora_fim: '13:00:00', fechado: true }], CLINICA);
    expect(s[6].ligado).toBe(false);
  });

  it('dia sem registro: segue o horário da clínica', () => {
    const s = semanaExpediente([], CLINICA);
    expect(s[6]).toMatchObject({ inicio: '09:00', fim: '13:00', ligado: true });
    expect(s[0].ligado).toBe(false);
  });

  it('dia sem registro e sem horário da clínica: desligado', () => {
    expect(semanaExpediente([], CLINICA)[3].ligado).toBe(false);
  });

  it('sempre os 7 dias, na ordem do domingo ao sábado', () => {
    expect(semanaExpediente([], {}).map((l) => l.diaSemana)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});

describe('semana de almoço', () => {
  it('dia salvo e ativo: com pausa no horário salvo', () => {
    const s = semanaAlmoco([{ dia_semana: 2, hora_inicio: '12:30:00', hora_fim: '13:30:00', ativo: true }]);
    expect(s[2]).toMatchObject({ inicio: '12:30', fim: '13:30', ligado: true });
  });

  it('dia sem registro: sem pausa', () => {
    expect(semanaAlmoco([]).every((l) => !l.ligado)).toBe(true);
  });
});

describe('dia aberto', () => {
  it('só fecha quando está marcado fechado', () => {
    expect(diaAberto({ fechado: false })).toBe(true);
    expect(diaAberto({ fechado: null })).toBe(true);
    expect(diaAberto({ fechado: true })).toBe(false);
  });

  it('sem configuração do dia não está aberto', () => {
    expect(diaAberto(null)).toBe(false);
    expect(diaAberto(undefined)).toBe(false);
  });
});
