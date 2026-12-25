// Evolução do atendimento (item 11.3): registrar com produto e lote, aviso de
// validade vencida, trava de 24 h com adendo, e só leitura para quem não é a
// profissional do atendimento nem admin.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb, type Consulta } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { appointmentsRepo } from '@/repositories';
import type { AppointmentModel } from '@/types/models';
import EvolucaoPage from './EvolucaoPage';

const appt: AppointmentModel = {
  id: 'ag1',
  clinicaId: 'c1',
  clienteId: 'cli1',
  profissionalId: 'p1',
  servicoId: 's1',
  dataHora: '2026-12-10T12:00:00Z',
  status: 'concluido',
  servicoNome: 'Toxina botulínica',
  profissionalNome: 'Ana Souza',
};

const linhaEvolucao = (over: Record<string, unknown> = {}) => ({
  id: 'ev1',
  clinica_id: 'c1',
  cliente_id: 'cli1',
  agendamento_id: 'ag1',
  profissional_id: 'p1',
  servico_id: 's1',
  servico_nome: 'Toxina botulínica',
  data_atendimento: '2026-12-10T12:00:00Z',
  procedimento: 'Toxina no terço superior.',
  areas: ['Testa', 'Glabela'],
  parametros: [{ nome: 'Diluição', valor: '2,5 ml' }],
  intercorrencias: null,
  orientacoes: 'Não deitar por 4 horas.',
  criado_por: 'p1',
  criado_em: '2026-12-10T13:00:00Z',
  atualizado_em: '2026-12-10T13:00:00Z',
  fecha_em: '2026-12-11T13:00:00Z',
  profissional: { nome_completo: 'Ana Souza' },
  produtos: [{ id: 'pr1', evolucao_id: 'ev1', clinica_id: 'c1', ordem: 0, produto: 'Toxina 100U', lote: 'C3456A', validade: '2027-08-31', quantidade: 24, unidade: 'U' }],
  adendos: [],
  ...over,
});

/** A primeira consulta a evolucoes com agendamento_id é a do atendimento. */
const ehDoAtendimento = (c: Consulta) => c.chamadas.some((x) => x.m === 'maybeSingle');

function responder(evolucao: unknown, parametrosAnteriores: unknown[] = [], podeVer = true) {
  sb.responder((c) => {
    if (c.alvo === 'evolucoes') {
      if (ehDoAtendimento(c)) return { data: evolucao };
      if (c.chamadas.some((x) => x.m === 'eq' && x.a[0] === 'servico_id')) return { data: parametrosAnteriores };
      return { data: [] };
    }
    if (c.alvo === 'rpc:salvar_evolucao') return { data: 'ev1' };
    if (c.alvo === 'rpc:adicionar_adendo_evolucao') return { data: 'ad1' };
    if (c.alvo === 'rpc:pode_ver_prontuario') return { data: podeVer };
    if (c.alvo.startsWith('rpc:')) return {};
    return undefined;
  });
}

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <EvolucaoPage />
    </QueryClientProvider>,
    { caminho: '/admin/clientes/cli1/evolucao/ag1', rota: '/admin/clientes/:id/evolucao/:agendamentoId' },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  sb.limpar();
  vi.spyOn(appointmentsRepo, 'getById').mockResolvedValue(appt);
  useAuth.setState({ userId: 'p1', clinicaAtivaId: 'c1', isAdmin: () => false } as never);
});

describe('evolução nova', () => {
  it('registra procedimento, área, produto com lote e repete os parâmetros da última sessão', async () => {
    responder(null, [{ parametros: [{ nome: 'Diluição', valor: '2,5 ml' }], agendamento_id: 'ag0' }]);
    const t = abrir();
    expect(await screen.findByText(/pode ser editada por 24 horas/)).toBeInTheDocument();
    expect(screen.getByDisplayValue('Diluição')).toBeInTheDocument();

    await t.user.type(screen.getByLabelText('O que foi feito'), 'Toxina no terço superior.');
    await t.user.click(screen.getByRole('button', { name: 'Testa' }));
    const produto = screen.getByRole('group', { name: 'Produto 1' });
    await t.user.type(within(produto).getByLabelText('Produto'), 'Toxina 100U');
    await t.user.type(within(produto).getByLabelText('Lote'), 'C3456A');
    await t.user.type(within(produto).getByLabelText('Validade'), '2027-08-31');
    await t.user.type(within(produto).getByLabelText('Quantidade'), '24');
    await t.user.selectOptions(within(produto).getByLabelText('Unidade'), 'U');
    await t.user.click(screen.getByRole('button', { name: 'Salvar evolução' }));

    await waitFor(() => expect(sb.de('rpc:salvar_evolucao')).toHaveLength(1));
    expect(arg(sb.de('rpc:salvar_evolucao')[0], 'rpc')).toMatchObject({
      p_agendamento: 'ag1',
      p_procedimento: 'Toxina no terço superior.',
      p_areas: ['Testa'],
      p_parametros: [{ nome: 'Diluição', valor: '2,5 ml' }],
      p_produtos: [{ produto: 'Toxina 100U', lote: 'C3456A', validade: '2027-08-31', quantidade: 24, unidade: 'U' }],
    });
    expect(toast.success).toHaveBeenCalledWith('Evolução salva.');
  });

  it('do estoque: o insumo traz nome e unidade; o lote traz número e validade; vai com insumo_id e lote_id', async () => {
    const estoque = (c: Consulta) => {
      if (c.alvo === 'rpc:insumos_da_clinica') {
        return {
          data: [{
            id: 'tox', nome: 'Toxina 100U', unidade: 'U', embalagem: 'frasco', conteudo_embalagem: 100, estoque_minimo: 0, ativo: true,
            saldo: 160, custo_atual: 12, proxima_validade: '2027-03-01', lotes_vencendo: 0, lotes_vencidos: 0, baixo: false,
          }],
        };
      }
      if (c.alvo === 'insumo_lotes') {
        return {
          data: [
            { id: 'l1', insumo_id: 'tox', lote: 'AB123', validade: '2027-03-01', quantidade_inicial: 100, saldo: 60, custo_unitario: 12, fornecedor: null, sem_lote: false, criado_em: '2026-12-01T12:00:00Z' },
            { id: 'l9', insumo_id: 'tox', lote: 'VAZIO', validade: '2027-01-01', quantidade_inicial: 100, saldo: 0, custo_unitario: 12, fornecedor: null, sem_lote: false, criado_em: '2026-11-01T12:00:00Z' },
          ],
        };
      }
      return undefined;
    };
    sb.responder((c) => {
      const r = estoque(c);
      if (r) return r;
      if (c.alvo === 'evolucoes') return { data: ehDoAtendimento(c) ? null : [] };
      if (c.alvo === 'rpc:salvar_evolucao') return { data: 'ev1' };
      if (c.alvo === 'rpc:pode_ver_prontuario') return { data: true };
      if (c.alvo.startsWith('rpc:')) return {};
      return undefined;
    });
    const t = abrir();
    await t.user.type(await screen.findByLabelText('O que foi feito'), 'Toxina.');
    const produto = screen.getByRole('group', { name: 'Produto 1' });
    await t.user.selectOptions(await within(produto).findByLabelText('Do estoque'), 'tox');
    expect(within(produto).getByLabelText('Produto')).toHaveValue('Toxina 100U');
    expect(within(produto).getByLabelText('Unidade')).toHaveValue('U');
    expect(within(produto).getByLabelText('Unidade')).toBeDisabled();
    const lote = within(produto).getByLabelText('Lote do estoque');
    expect(within(lote).queryByText(/VAZIO/)).toBeNull();
    await t.user.selectOptions(lote, 'l1');
    expect(within(produto).getByLabelText('Lote')).toHaveValue('AB123');
    expect(within(produto).getByLabelText('Validade')).toHaveValue('2027-03-01');
    await t.user.type(within(produto).getByLabelText('Quantidade'), '20');
    await t.user.click(screen.getByRole('button', { name: 'Salvar evolução' }));

    await waitFor(() => expect(sb.de('rpc:salvar_evolucao')).toHaveLength(1));
    expect(arg(sb.de('rpc:salvar_evolucao')[0], 'rpc').p_produtos).toEqual([
      { produto: 'Toxina 100U', lote: 'AB123', validade: '2027-03-01', quantidade: 20, unidade: 'U', insumo_id: 'tox', lote_id: 'l1' },
    ]);
  });

  it('avisa a validade vencida, mas deixa salvar', async () => {
    responder(null);
    const t = abrir();
    const produto = await screen.findByRole('group', { name: 'Produto 1' });
    await t.user.type(within(produto).getByLabelText('Produto'), 'Ácido hialurônico');
    await t.user.type(within(produto).getByLabelText('Validade'), '2026-11-30');
    expect(within(produto).getByText('Vencido na data do atendimento')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Salvar evolução' }));
    await waitFor(() => expect(sb.de('rpc:salvar_evolucao')).toHaveLength(1));
  });

  it('produto sem nome não vai para o banco', async () => {
    responder(null);
    const t = abrir();
    const produto = await screen.findByRole('group', { name: 'Produto 1' });
    await t.user.type(within(produto).getByLabelText('Lote'), 'C3456A');
    await t.user.click(screen.getByRole('button', { name: 'Salvar evolução' }));
    expect(toast.error).toHaveBeenCalledWith('Dê o nome do produto ou apague a linha.');
    expect(sb.de('rpc:salvar_evolucao')).toHaveLength(0);
  });

  it('atendimento futuro não recebe evolução', async () => {
    vi.spyOn(appointmentsRepo, 'getById').mockResolvedValue({ ...appt, status: 'confirmado', dataHora: '2099-01-01T12:00:00Z' });
    responder(null);
    abrir();
    expect(await screen.findByText(/a partir do dia do atendimento/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar evolução' })).not.toBeInTheDocument();
  });
});

describe('evolução existente', () => {
  it('aberta: mostra até quando dá para editar e salva de novo', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T20:00:00Z'));
    responder(linhaEvolucao());
    const t = abrir();
    expect(await screen.findByText(/Pode ser editada até/)).toBeInTheDocument();
    expect(screen.getByDisplayValue('C3456A')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Salvar evolução' }));
    await waitFor(() => expect(sb.de('rpc:salvar_evolucao')).toHaveLength(1));
  });

  it('fechada: só leitura, sem salvar, e a profissional adiciona adendo', async () => {
    responder(
      linhaEvolucao({
        adendos: [{ id: 'a0', evolucao_id: 'ev1', clinica_id: 'c1', autor_id: 'p1', texto: 'Retorno em 15 dias.', criado_em: '2026-12-12T10:00:00Z', autor: { nome_completo: 'Ana Souza' } }],
      }),
    );
    const t = abrir();
    expect(await screen.findByText(/Fechada em/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar evolução' })).not.toBeInTheDocument();
    expect(screen.getByText('Toxina 100U')).toBeInTheDocument();
    expect(screen.getByText(/Lote C3456A/)).toBeInTheDocument();
    expect(screen.getByText('Diluição: 2,5 ml')).toBeInTheDocument();
    expect(screen.getByText('Retorno em 15 dias.')).toBeInTheDocument();

    await t.user.type(screen.getByLabelText('Novo adendo'), 'Correção: foram 22 U.');
    await t.user.click(screen.getByRole('button', { name: 'Adicionar adendo' }));
    await waitFor(() => expect(sb.de('rpc:adicionar_adendo_evolucao')).toHaveLength(1));
    expect(arg(sb.de('rpc:adicionar_adendo_evolucao')[0], 'rpc')).toEqual({ p_evolucao: 'ev1', p_texto: 'Correção: foram 22 U.' });
  });

  it('outra profissional só lê: sem salvar e sem adendo', async () => {
    useAuth.setState({ userId: 'p2', clinicaAtivaId: 'c1', isAdmin: () => false } as never);
    responder(linhaEvolucao());
    abrir();
    expect(await screen.findByText('Toxina 100U')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar evolução' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Novo adendo')).not.toBeInTheDocument();
  });

  it('quem não atende a cliente vê o aviso, sem formulário (P-07)', async () => {
    useAuth.setState({ userId: 'p2', clinicaAtivaId: 'c1', isAdmin: () => false } as never);
    responder(null, [], false);
    abrir();
    expect(await screen.findByText('Prontuário restrito')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar evolução' })).not.toBeInTheDocument();
    expect(arg(sb.de('rpc:pode_ver_prontuario')[0], 'rpc')).toEqual({ p_clinica: 'c1', p_cliente: 'cli1' });
  });

  it('as fotos do atendimento ficam a um toque', async () => {
    const fotos = [
      {
        id: 'fs1',
        clinica_id: 'c1',
        cliente_id: 'cli1',
        agendamento_id: 'ag1',
        titulo: 'Toxina, terço superior',
        data_sessao: '2026-12-10',
        criado_em: '2026-12-10T13:00:00Z',
        arquivos: [{ id: 'fa1', sessao_id: 'fs1', momento: 'antes', storage_path: 'c1/cli1/fs1/antes.webp', ordem: 0 }],
      },
    ];
    sb.responder((c) => {
      if (c.alvo === 'evolucoes') return ehDoAtendimento(c) ? { data: linhaEvolucao() } : { data: [] };
      if (c.alvo === 'fotos_sessoes') return { data: fotos };
      if (c.alvo === 'storage:antes-depois') return { data: [{ path: 'c1/cli1/fs1/antes.webp', signedUrl: 'https://x/antes.webp' }] };
      if (c.alvo === 'rpc:pode_ver_prontuario') return { data: true };
      return c.alvo.startsWith('rpc:') ? {} : undefined;
    });
    const t = abrir();
    const link = await screen.findByRole('button', { name: /Toxina, terço superior/ });
    expect(sb.de('fotos_sessoes').some((c) => c.chamadas.some((x) => x.m === 'eq' && x.a[0] === 'agendamento_id' && x.a[1] === 'ag1'))).toBe(true);
    await t.user.click(link);
    expect(t.onde()).toBe('/admin/clientes/cli1/foto/fs1');
  });

  it('sem fotos do atendimento, a profissional vai direto para registrar', async () => {
    responder(linhaEvolucao());
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Registrar fotos' }));
    expect(t.onde()).toBe('/admin/clientes/cli1/foto/nova');
  });

  it('abrir a evolução avisa o log de acesso', async () => {
    responder(linhaEvolucao());
    abrir();
    await screen.findByText('Toxina 100U');
    await waitFor(() => expect(sb.de('rpc:registrar_acesso_prontuario')).toHaveLength(1));
    expect(arg(sb.de('rpc:registrar_acesso_prontuario')[0], 'rpc')).toEqual({ p_recurso: 'evolucao', p_ids: ['ev1'] });
  });
});

describe('mapa de aplicação', () => {
  /** O desenho do rosto com 200 x 240 px na tela: o toque em (100, 48) é x 50%, y 20%. */
  function tocarNoRosto(clientX: number, clientY: number) {
    const desenho = screen.getByRole('group', { name: /Rosto: toque para marcar um ponto/ });
    vi.spyOn(desenho, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 200, height: 240 } as DOMRect);
    fireEvent.click(desenho, { clientX, clientY });
  }

  it('sem produto escrito, pede o produto antes de marcar', async () => {
    responder(null);
    abrir();
    expect(await screen.findByText(/Escreva os produtos usados acima/)).toBeInTheDocument();
    tocarNoRosto(100, 48);
    expect(screen.queryByRole('button', { name: /^Ponto 1/ })).not.toBeInTheDocument();
  });

  it('toque no desenho marca o ponto com o produto da lista; vai para o banco com a soma na tela', async () => {
    responder(null);
    const t = abrir();
    const produto = await screen.findByRole('group', { name: 'Produto 1' });
    await t.user.type(within(produto).getByLabelText('Produto'), 'Toxina 100U');
    await t.user.selectOptions(within(produto).getByLabelText('Unidade'), 'U');

    tocarNoRosto(100, 48);
    tocarNoRosto(50, 60);
    expect(screen.getByRole('button', { name: 'Ponto 1 · Toxina 100U · U' })).toBeInTheDocument();
    const quantidades = screen.getAllByLabelText('Quantidade').slice(1);
    await t.user.type(quantidades[0], '4');
    await t.user.type(quantidades[1], '2,5');
    expect(screen.getByText(/6,5 U · 2 pontos/)).toBeInTheDocument();

    // Teclado: seta para a direita move o ponto 2 em 1%.
    screen.getByRole('button', { name: /^Ponto 2/ }).focus();
    fireEvent.keyDown(screen.getByRole('button', { name: /^Ponto 2/ }), { key: 'ArrowRight' });

    await t.user.click(screen.getByRole('button', { name: 'Salvar evolução' }));
    await waitFor(() => expect(sb.de('rpc:salvar_evolucao')).toHaveLength(1));
    expect(arg(sb.de('rpc:salvar_evolucao')[0], 'rpc').p_mapa).toEqual([
      { vista: 'rosto', x: 50, y: 20, produto: 'Toxina 100U', quantidade: 4, unidade: 'U' },
      { vista: 'rosto', x: 26, y: 25, produto: 'Toxina 100U', quantidade: 2.5, unidade: 'U' },
    ]);
  });

  it('ponto com produto que saiu da lista não vai para o banco', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T20:00:00Z'));
    responder(linhaEvolucao({ mapa: [{ vista: 'rosto', x: 50, y: 20, produto: 'Outro produto', quantidade: 4, unidade: 'U' }] }));
    const t = abrir();
    await screen.findByDisplayValue('C3456A');
    await t.user.click(screen.getByRole('button', { name: 'Salvar evolução' }));
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/não está na lista/));
    expect(sb.de('rpc:salvar_evolucao')).toHaveLength(0);
  });

  it('fechada: mostra o mapa só para leitura, com a soma por produto', async () => {
    responder(
      linhaEvolucao({
        mapa: [
          { vista: 'rosto', x: 50, y: 20, produto: 'Toxina 100U', quantidade: 4, unidade: 'U' },
          { vista: 'rosto', x: 40, y: 22, produto: 'Toxina 100U', quantidade: 4, unidade: 'U' },
        ],
      }),
    );
    abrir();
    expect(await screen.findByText('Mapa de aplicação')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Ponto 1 · Toxina 100U · 4 U' })).toBeInTheDocument();
    expect(screen.getByText(/8 U · 2 pontos/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Ponto 1/ })).not.toBeInTheDocument();
  });
});
