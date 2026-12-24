// Notificações da confirmação inteligente (13.6): o lembrete leva o botão
// Confirmar presença; o aviso à clínica abre o Início de quem recebeu; o
// horário liberado oferece agendar de novo na clínica.
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import type { NotificationModel } from '@/types/models';
import {
  agendamentoDoLembrete,
  linkReservaSemSinalDaNotificacao,
  linkSemConfirmacaoDaNotificacao,
} from './UserNotificationsModal';

const ID = '0b6f12ab-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const n = (tipo: string, metadata: Record<string, unknown>) => ({ id: 'n1', tipo, metadata }) as unknown as NotificationModel;

describe('notificações da confirmação de presença', () => {
  it('o lembrete traz o agendamento a confirmar; outro tipo, não', () => {
    expect(agendamentoDoLembrete(n('lembrete', { agendamento_id: ID }))).toBe(ID);
    expect(agendamentoDoLembrete(n('agendamento', { agendamento_id: ID }))).toBeNull();
    expect(agendamentoDoLembrete(n('lembrete', {}))).toBeNull();
  });

  it('sem confirmação abre o Início do admin ou da profissional', () => {
    const aviso = n('sem_confirmacao', { agendamentoId: ID });
    expect(linkSemConfirmacaoDaNotificacao(aviso, '/admin/agenda')).toBe('/admin');
    expect(linkSemConfirmacaoDaNotificacao(aviso, '/profissional/agenda')).toBe('/profissional/inicio');
    expect(linkSemConfirmacaoDaNotificacao(aviso, '/agenda')).toBeNull();
    expect(linkSemConfirmacaoDaNotificacao(n('lembrete', {}), '/admin')).toBeNull();
  });

  it('horário liberado leva à página da clínica, e só a ela', () => {
    expect(linkReservaSemSinalDaNotificacao(n('horario_liberado', { link: '/c/bella-estetica' }))).toBe('/c/bella-estetica');
    expect(linkReservaSemSinalDaNotificacao(n('horario_liberado', { link: 'https://exemplo.com' }))).toBeNull();
  });
});
