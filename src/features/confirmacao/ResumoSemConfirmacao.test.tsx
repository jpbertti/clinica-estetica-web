// Cartão "Sem confirmação" do Início (13.6): quem não confirmou, com Ligar,
// WhatsApp, Confirmou por telefone e Liberar horário; depois de liberar, quem
// da lista de espera cabe no horário, com Encaixar.
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import { ResumoSemConfirmacao } from './ResumoSemConfirmacao';

const AG = '0b6f12ab-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
let pendentes: Record<string, unknown>[];
let espera: Record<string, unknown>[];

beforeEach(() => {
  sb.limpar();
  useAuth.setState({
    userId: 'u1',
    userTipo: 'admin',
    clinicaAtivaId: 'c1',
    clinicasAcessiveis: [{ clinicaId: 'c1', nome: 'Clínica Sol' }],
    permissoesAtivas: {},
  } as never);
  pendentes = [
    {
      agendamento_id: AG, data_hora: '2027-01-21T14:00:00', status: 'pendente', cliente_id: 'cli1', cliente_nome: 'Ana Teste',
      cliente_telefone: '11988887777', servico_id: 's1', servico_nome: 'Limpeza de pele', profissional_id: 'p1',
      profissional_nome: 'Carla', lembrete_em: '2027-01-20T08:00:00', aviso_em: '2027-01-20T14:00:00',
    },
  ];
  espera = [
    {
      espera_id: 'e1', cliente_id: 'cli2', cliente_nome: 'Bia Teste', cliente_telefone: '11977776666', servico_nome: null,
      profissional_nome: null, preferencia: 'Tardes', mesmo_servico: false, mesma_profissional: false, criado_em: '2027-01-10T10:00:00',
    },
  ];
  sb.responder((c) => {
    if (c.alvo === 'rpc:sem_confirmacao') return { data: pendentes };
    if (c.alvo === 'rpc:lista_espera_para_horario') return { data: espera };
    if (c.alvo === 'rpc:liberar_horario') return { data: { ok: true, reembolso_pendente: false } };
    return undefined;
  });
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <ResumoSemConfirmacao clinicaId="c1" />
    </QueryClientProvider>,
    { caminho: '/admin' },
  );
}

describe('cartão Sem confirmação', () => {
  it('lista quem não confirmou, com serviço, hora, profissional e os contatos', async () => {
    abrir();
    expect(await screen.findByText('Sem confirmação')).toBeInTheDocument();
    expect(screen.getByText('1 cliente não confirmou o lembrete')).toBeInTheDocument();
    expect(screen.getByText('Ana Teste')).toBeInTheDocument();
    expect(screen.getByText(/Limpeza de pele · 21\/01 · 14:00 · com Carla/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ligar/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /WhatsApp/ })).toBeInTheDocument();
    expect(arg(sb.de('rpc:sem_confirmacao')[0], 'rpc')).toEqual({ p_clinica: 'c1' });
  });

  it('sem telefone, avisa em vez de mostrar Ligar e WhatsApp', async () => {
    pendentes[0].cliente_telefone = null;
    abrir();
    expect(await screen.findByText('Sem telefone no cadastro')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ligar/ })).not.toBeInTheDocument();
  });

  it('Confirmou por telefone grava a presença pela clínica', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Confirmou por telefone/ }));
    await waitFor(() => expect(sb.de('rpc:confirmar_presenca_clinica')).toHaveLength(1));
    expect(arg(sb.de('rpc:confirmar_presenca_clinica')[0], 'rpc')).toEqual({ p_agendamento: AG });
  });

  it('Liberar pede confirmação, cancela e mostra a lista de espera; Encaixar leva ao novo agendamento', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Liberar horário/ }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText(/Não conta como falta nem gera taxa/)).toBeInTheDocument();
    expect(sb.de('rpc:liberar_horario')).toHaveLength(0);
    await t.user.click(within(dialogo).getByRole('button', { name: 'Liberar horário' }));
    await waitFor(() => expect(sb.de('rpc:liberar_horario')).toHaveLength(1));
    expect(arg(sb.de('rpc:liberar_horario')[0], 'rpc')).toEqual({ p_agendamento: AG });

    expect(await screen.findByText('Bia Teste')).toBeInTheDocument();
    expect(screen.getByText('Qualquer serviço · Qualquer profissional')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: /Encaixar/ }));
    await waitFor(() => expect(t.onde()).toBe('/admin/agendamentos/novo'));
    expect(t.estado().waitlist).toMatchObject({ clienteId: 'cli2', servicoId: 's1', profissionalId: 'p1' });
    expect(t.estado().waitlist.esperaId).toBeTruthy();
    // Só sai da fila quando o horário é marcado (T-24).
    expect(sb.de('lista_espera')).toHaveLength(0);
  });

  it('profissional sem a permissão da lista de espera libera sem abrir a lista', async () => {
    useAuth.setState({ userTipo: 'profissional', permissoesAtivas: {} } as never);
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Liberar horário/ }));
    await t.user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Liberar horário' }));
    await waitFor(() => expect(sb.de('rpc:liberar_horario')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(sb.de('rpc:lista_espera_para_horario')).toHaveLength(0);
  });

  it('sem ninguém para confirmar, não aparece', async () => {
    pendentes = [];
    abrir();
    await waitFor(() => expect(sb.de('rpc:sem_confirmacao')).toHaveLength(1));
    expect(screen.queryByText('Sem confirmação')).not.toBeInTheDocument();
  });
});
