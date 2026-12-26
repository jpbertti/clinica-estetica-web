// Pagamento pela agenda: quem não tem Caixa (T-10), clínica do atendimento
// (T-12), falha no meio (T-36) e correção de pagamento já lançado (T-09).
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { arg, eq, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

const confirmar = vi.hoisted(() => vi.fn());
vi.mock('@/components/dialogs/ConfirmDialog', () => ({ confirmar }));

import { useAuth } from '@/stores/auth';
import type { AppointmentModel, PagamentoRecebido } from '@/types/models';
import { useAcoesAgenda } from './useAcoesAgenda';

const appt = {
  id: 'ag1', clinicaId: 'c2', clienteId: 'cli1', profissionalId: 'p1', servicoId: 's1',
  dataHora: '2026-01-10T12:00:00Z', status: 'confirmado', valorTotal: 200, pago: false,
} as unknown as AppointmentModel;
const PAG: PagamentoRecebido = {
  valor_original: 200, desconto_valor: 0, desconto_tipo: null, desconto_motivo: null, valor_total: 200,
  forma_pagamento: 'pix', parcelas: 1, convenio_nome: null, observacoes: '',
};
let erroAoReceber: { code?: string; message: string } | null;
const recarregar = vi.fn().mockResolvedValue(undefined);

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  erroAoReceber = null;
  confirmar.mockResolvedValue(true);
  sb.responder((c) => {
    if (c.alvo === 'caixas') return { data: { id: `cx-${eq(c, 'clinica_id')}`, status: 'aberto', aberto_em: '2026-01-10T10:00:00Z' } };
    if (c.alvo === 'rpc:receber_atendimento') return erroAoReceber ? { error: erroAoReceber } : { data: 200 };
    if (c.alvo === 'rpc:cancelar_pela_equipe') return { data: { status: 'cancelado', reembolso_pendente: arg(c, 'rpc').p_devolver } };
    if (c.alvo === 'rpc:registrar_reembolso_agendamento') return { data: 200 };
    if (c.alvo === 'agendamentos') return { data: [{ id: 'ag1' }] };
    return { data: null };
  });
});

const montar = (caixa: boolean) => {
  useAuth.setState({ userId: 'p1', userTipo: 'profissional', clinicaAtivaId: 'c1', permissoesAtivas: { caixa } } as never);
  return renderHook(() => useAcoesAgenda({ escopo: 'profissional', clinicaId: 'c1', userId: 'p1', userTipo: 'profissional', recarregar }), {
    wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>,
  }).result;
};

describe('sem a permissão Caixa (T-10)', () => {
  it('concluir só muda o status e avisa que o pagamento fica para o caixa', async () => {
    const h = montar(false);
    await act(() => h.current.mudarStatus(appt, 'concluido'));
    expect(h.current.dialogos.pagamento).toBeNull();
    expect(arg(sb.de('agendamentos')[0], 'update')).toEqual({ status: 'concluido' });
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('O pagamento fica para quem cuida do caixa'));
  });

  it('lançar pagamento é recusado, sem gravar nem avisar a cliente', async () => {
    const h = montar(false);
    await act(() => h.current.mudarStatus(appt, 'pagar'));
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('permissão Caixa'));
    expect(sb.de('agendamentos')).toHaveLength(0);
    expect(sb.de('notificacoes')).toHaveLength(0);
  });
});

describe('cancelar e marcar falta (T-37)', () => {
  it('cancelar abre a pergunta e só grava e avisa depois da confirmação', async () => {
    const h = montar(false);
    await act(() => h.current.mudarStatus(appt, 'cancelado'));
    expect(h.current.dialogos.cancelar?.id).toBe('ag1');
    expect(sb.de('rpc:cancelar_pela_equipe')).toHaveLength(0);
    expect(sb.de('notificacoes')).toHaveLength(0);
    await act(() => h.current.confirmarCancelamento(true));
    expect(arg(sb.de('rpc:cancelar_pela_equipe')[0], 'rpc')).toEqual({ p_agendamento: 'ag1', p_devolver: true });
    expect(h.current.dialogos.cancelar).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('Atendimento cancelado, com reembolso pendente.');
    expect(arg(sb.de('notificacoes')[0], 'insert')).toMatchObject({ titulo: 'Agendamento Cancelado' });
  });

  it('falta: sem confirmar, nada muda', async () => {
    confirmar.mockResolvedValue(false);
    const h = montar(false);
    await act(() => h.current.mudarStatus(appt, 'no_show'));
    expect(sb.de('agendamentos')).toHaveLength(0);
    confirmar.mockResolvedValue(true);
    await act(() => h.current.mudarStatus(appt, 'no_show'));
    expect(arg(sb.de('agendamentos')[0], 'update')).toEqual({ status: 'no_show' });
  });

  it('registrar devolução confirma e mostra o valor (T-38)', async () => {
    const h = montar(true);
    act(() => h.current.acao('registrar_devolucao', { ...appt, status: 'cancelado', reembolsoPendente: true }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/Devolução de R\$\s200,00 registrada/)));
  });
});

describe('dia que ainda não chegou (T-27)', () => {
  it.each(['concluido', 'no_show', 'ausente'] as const)('%s: avisa e não grava', async (novo) => {
    const h = montar(true);
    const amanha = new Date(Date.now() + 86_400_000).toISOString();
    await act(() => h.current.mudarStatus({ ...appt, dataHora: amanha }, novo));
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('dia que ainda não chegou'));
    expect(h.current.dialogos.pagamento).toBeNull();
    expect(sb.de('agendamentos')).toHaveLength(0);
  });
});

describe('receber', () => {
  it('usa o caixa da clínica do atendimento, não o da clínica ativa (T-12)', async () => {
    const h = montar(true);
    await act(() => h.current.mudarStatus(appt, 'concluido'));
    expect(h.current.dialogos.pagamento?.caixaId).toBe('cx-c2');
    await act(() => h.current.confirmarPagamento(PAG));
    expect(arg(sb.de('rpc:receber_atendimento')[0], 'rpc')).toMatchObject({ p_agendamento: 'ag1', p_caixa: 'cx-c2', p_concluir: true });
    expect(h.current.dialogos.pagamento).toBeNull();
  });

  it('se falha, o erro sobe, a janela fica e a cliente não é avisada (T-36)', async () => {
    erroAoReceber = { message: 'Failed to fetch' };
    const h = montar(true);
    await act(() => h.current.mudarStatus(appt, 'pagar'));
    await act(async () => {
      await expect(h.current.confirmarPagamento(PAG)).rejects.toBeTruthy();
    });
    expect(h.current.dialogos.pagamento).not.toBeNull();
    expect(toast.success).not.toHaveBeenCalled();
    expect(sb.de('notificacoes')).toHaveLength(0);
  });

  it('alterar pagamento já lançado corrige o atendimento, sem receber de novo (T-09)', async () => {
    const h = montar(true);
    await act(() => h.current.mudarStatus({ ...appt, pago: true }, 'pagar'));
    await act(() => h.current.confirmarPagamento({ ...PAG, valor_total: 150 }));
    expect(sb.de('rpc:receber_atendimento')).toHaveLength(0);
    await waitFor(() => expect(arg(sb.de('agendamentos')[0], 'update')).toMatchObject({ valor_total: 150 }));
  });
});
