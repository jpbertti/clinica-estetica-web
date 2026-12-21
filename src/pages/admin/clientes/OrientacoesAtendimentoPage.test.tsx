// Orientações do atendimento (14.4): o que já foi enviado (lida ou não), o
// envio à mão com o modelo do serviço sugerido, e quem pode enviar.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { appointmentsRepo } from '@/repositories/appointments';
import { productsRepo } from '@/repositories/products';
import type { AppointmentModel } from '@/types/models';
import OrientacoesAtendimentoPage from './OrientacoesAtendimentoPage';

const appt: AppointmentModel = {
  id: 'ag1',
  clinicaId: 'c1',
  clienteId: 'cli1',
  clienteNome: 'Maria Souza',
  profissionalId: 'p1',
  servicoId: 's1',
  dataHora: '2026-12-10T12:00:00Z',
  status: 'concluido',
  servicoNome: 'Limpeza de pele',
  profissionalNome: 'Ana Souza',
};

const modelo = (id: string, titulo: string, texto: string) => ({
  id,
  clinica_id: 'c1',
  titulo,
  texto,
  produtos: [],
  ativo: true,
  compartilhado: true,
  criado_por: 'a1',
  criado_em: '2026-12-01T10:00:00Z',
  atualizado_em: '2026-12-01T10:00:00Z',
});

const enviada = {
  id: 'o1',
  clinica_id: 'c1',
  cliente_id: 'cli1',
  agendamento_id: 'ag1',
  profissional_id: 'p1',
  modelo_id: 'm1',
  clinica_nome: 'Bella Estética',
  servico_nome: 'Limpeza de pele',
  profissional_nome: 'Ana',
  data_atendimento: '2026-12-10T12:00:00Z',
  titulo: 'Cuidados após a limpeza',
  texto: 'Evite sol por 48 horas.',
  produtos: [{ nome: 'Protetor solar FPS 50', uso: 'Toda manhã' }],
  origem: 'automatico',
  email: true,
  lida_em: null,
  criado_em: '2026-12-10T13:00:00Z',
};

function responder(enviadas: unknown[]) {
  sb.responder({
    orientacoes_enviadas: { data: enviadas },
    orientacoes_modelo: { data: [modelo('m0', 'Cuidados gerais', 'Beba água.'), modelo('m1', 'Cuidados após a limpeza', 'Evite sol por 48 horas.')] },
    orientacoes_modelo_servicos: { data: [{ modelo_id: 'm1', servico_id: 's1' }] },
    'rpc:enviar_orientacoes': { data: 'o2' },
  });
}

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <OrientacoesAtendimentoPage />
    </QueryClientProvider>,
    { caminho: '/admin/clientes/cli1/orientacoes/ag1', rota: '/admin/clientes/:id/orientacoes/:agendamentoId' },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  vi.spyOn(appointmentsRepo, 'getById').mockResolvedValue(appt);
  vi.spyOn(productsRepo, 'list').mockResolvedValue([]);
  window.scrollTo = vi.fn() as never;
  useAuth.setState({ userId: 'p1', clinicaAtivaId: 'c1', isAdmin: () => false } as never);
});

describe('orientações do atendimento', () => {
  it('mostra a enviada na conclusão, ainda não lida, com os produtos', async () => {
    responder([enviada]);
    abrir();
    expect(await screen.findByRole('heading', { name: 'Cuidados após a limpeza' })).toBeInTheDocument();
    expect(screen.getByText(/Enviada ao concluir, em .* · Também por e-mail/)).toBeInTheDocument();
    expect(screen.getByText('Ainda não lida')).toBeInTheDocument();
    expect(screen.getByText('Protetor solar FPS 50')).toBeInTheDocument();
    expect(screen.getByText('Enviar outra')).toBeInTheDocument();
  });

  it('sugere o modelo do serviço e envia o texto ajustado', async () => {
    responder([]);
    const t = abrir();
    expect(await screen.findByText('Nenhuma orientação enviada para este atendimento.')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Modelo' })).toHaveValue('m1');
    const texto = screen.getByRole('textbox', { name: 'Orientações' });
    expect(texto).toHaveValue('Evite sol por 48 horas.');
    await t.user.type(texto, ' Use protetor.');
    await t.user.click(screen.getByRole('button', { name: 'Enviar orientações' }));

    await waitFor(() => expect(sb.de('rpc:enviar_orientacoes')).toHaveLength(1));
    expect(arg(sb.de('rpc:enviar_orientacoes')[0], 'rpc')).toEqual({
      p_agendamento: 'ag1',
      p_modelo: 'm1',
      p_titulo: 'Cuidados após a limpeza',
      p_texto: 'Evite sol por 48 horas. Use protetor.',
      p_produtos: [],
    });
    expect(toast.success).toHaveBeenCalledWith('Orientações enviadas');
  });

  it('trocar o modelo troca o texto', async () => {
    responder([]);
    const t = abrir();
    await t.user.selectOptions(await screen.findByRole('combobox', { name: 'Modelo' }), 'm0');
    expect(screen.getByRole('textbox', { name: 'Orientações' })).toHaveValue('Beba água.');
  });

  it('atendimento não concluído: sem envio', async () => {
    vi.spyOn(appointmentsRepo, 'getById').mockResolvedValue({ ...appt, status: 'confirmado' });
    responder([]);
    abrir();
    expect(await screen.findByText('Conclua o atendimento para enviar as orientações.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar orientações' })).not.toBeInTheDocument();
  });

  it('outra profissional só vê o que foi enviado', async () => {
    useAuth.setState({ userId: 'p2' } as never);
    responder([enviada]);
    abrir();
    expect(await screen.findByRole('heading', { name: 'Cuidados após a limpeza' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar orientações' })).not.toBeInTheDocument();
  });
});
