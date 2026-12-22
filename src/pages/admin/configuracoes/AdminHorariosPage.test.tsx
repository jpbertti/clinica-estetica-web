// 7.1: com os tipos do banco, apareceu que a tela de horários da clínica
// lia horários e bloqueios de todas as clínicas (a leitura é pública) e
// criava bloqueio sem clinica_id (sempre falhava no NOT NULL).
process.env.TZ = 'America/Sao_Paulo';

import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, eq, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import AdminHorariosPage from './AdminHorariosPage';

beforeEach(() => {
  sb.limpar();
  // Leituras voltam vazias; inserts e updates sem erro.
  sb.responder((c) => (c.chamadas.some((x) => x.m === 'select' || x.m === 'rpc') ? { data: [] } : undefined));
  useAuth.setState({ clinicaAtivaId: 'c1', userId: 'u1' } as never);
});

const inserts = (alvo: string) => sb.de(alvo).filter((c) => c.chamadas.some((x) => x.m === 'insert'));

describe('horários da clínica', () => {
  it('lê horários e bloqueios só da clínica ativa', async () => {
    abrirTela(<AdminHorariosPage />);
    await screen.findByText('Salvar horários');
    expect(eq(sb.de('horarios_clinica')[0], 'clinica_id')).toBe('c1');
    expect(arg(sb.de('rpc:bloqueios_agenda_periodo')[0], 'rpc')).toMatchObject({ p_clinica: 'c1' });
  });

  it('dia sem linha no banco é criado com a clínica ativa', async () => {
    const { user } = abrirTela(<AdminHorariosPage />);
    await user.click(await screen.findByText('Salvar horários'));
    await waitFor(() => expect(inserts('horarios_clinica')).toHaveLength(7));
    for (const c of inserts('horarios_clinica')) expect(arg(c, 'insert').clinica_id).toBe('c1');
  });

  it('novo bloqueio leva a clínica ativa', async () => {
    const { user } = abrirTela(<AdminHorariosPage />);
    await user.click((await screen.findAllByRole('button', { name: /novo bloqueio/i }))[0]);
    const modal = await screen.findByRole('dialog');
    await user.click(within(modal).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(inserts('bloqueios_agenda')).toHaveLength(1));
    expect(arg(inserts('bloqueios_agenda')[0], 'insert')).toMatchObject({ clinica_id: 'c1', usuario_id: 'u1' });
  });
});

describe('horários da clínica: para onde volta', () => {
  it('aberta pelos Detalhes da clínica, volta para os Detalhes', async () => {
    const t = abrirTela(<AdminHorariosPage />, { state: { voltar: '/admin/configuracoes/detalhes' } });
    await t.user.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(t.onde()).toBe('/admin/configuracoes/detalhes');
  });

  it('aberta pelas Configurações (sem origem), volta para as Configurações', async () => {
    const t = abrirTela(<AdminHorariosPage />);
    await t.user.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(t.onde()).toBe('/admin/configuracoes');
  });

  it('origem que não é caminho interno é ignorada', async () => {
    const t = abrirTela(<AdminHorariosPage />, { state: { voltar: '//site-externo.com' } });
    await t.user.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(t.onde()).toBe('/admin/configuracoes');
  });
});
