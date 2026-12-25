// Auditoria 12/2026, P-16: lista de serviços, pacotes e categorias.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { abrirTela } from '@/test/tela';
import { arg, eq, sb, type Consulta, type Resposta } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import AdminServicosPage from './AdminServicosPage';

const servicos = [
  { id: 's1', nome: 'Limpeza de pele', preco: 200, duracao_minutos: 60, categoria_id: 'c1', ativo: true, preco_promocional: 150 },
  { id: 's2', nome: 'Drenagem', preco: 120, duracao_minutos: 50, categoria_id: 'c2', ativo: false },
];
const pacotes = [{ id: 'p1', titulo: 'Pacote Verão', valor_total: 900, quantidade_sessoes: 6, ativo: true, pacote_servicos: [] }];
const categorias = [
  { id: 'c1', nome: 'Facial', icone_url: null, ordem: 1 },
  { id: 'c2', nome: 'Corporal', icone_url: null, ordem: 2 },
];
const gravou = (alvo: string, metodo: string) => sb.de(alvo).find((c) => c.chamadas.some((x) => x.m === metodo));

let falha: ((c: Consulta) => Resposta | undefined) | undefined;
function abrir(caminho = '/admin/servicos') {
  return abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminServicosPage />
    </QueryClientProvider>,
    { caminho },
  );
}

beforeEach(() => {
  sb.limpar();
  vi.clearAllMocks();
  falha = undefined;
  useAuth.setState({ clinicaAtivaId: 'cl1', userTipo: 'admin' });
  sb.responder((c) => falha?.(c) ?? { data: { servicos, pacotes_templates: pacotes, categorias }[c.alvo] ?? [] });
});

describe('serviços', () => {
  it('lista os serviços da clínica, com a oferta e o preço cheio', async () => {
    abrir();
    expect(await screen.findByText('Limpeza de pele')).toBeInTheDocument();
    expect(screen.getByText('2 procedimentos')).toBeInTheDocument();
    expect(screen.getByText('Oferta')).toBeInTheDocument();
    expect(screen.getByText(/150,00/)).toBeInTheDocument();
    expect(screen.getByText(/200,00/)).toHaveClass('line-through');
    expect(eq(sb.de('servicos')[0], 'clinica_id')).toBe('cl1');
  });

  it('busca pelo nome e filtra pela categoria', async () => {
    const { user } = abrir();
    await screen.findByText('Drenagem');
    await user.type(screen.getByRole('searchbox', { name: /Buscar procedimentos/ }), 'dren');
    expect(screen.queryByText('Limpeza de pele')).toBeNull();
    await user.clear(screen.getByRole('searchbox', { name: /Buscar procedimentos/ }));
    await user.click(screen.getByRole('button', { name: 'Facial' }));
    expect(screen.getByText('Limpeza de pele')).toBeInTheDocument();
    expect(screen.queryByText('Drenagem')).toBeNull();
  });

  it('a chave liga e desliga só aquele serviço', async () => {
    const { user } = abrir();
    await user.click(await screen.findByRole('switch', { name: 'Ativo: Drenagem' }));
    await waitFor(() => expect(gravou('servicos', 'update')).toBeTruthy());
    expect(arg(gravou('servicos', 'update'), 'update')).toMatchObject({ ativo: true });
    expect(eq(gravou('servicos', 'update'), 'id')).toBe('s2');
  });

  it('remover pede confirmação; cancelar não apaga nada', async () => {
    const { user } = abrir();
    await screen.findByText('Drenagem');
    await user.click(screen.getAllByRole('button', { name: 'Remover' })[0]);
    const janela = await screen.findByRole('dialog');
    expect(janela).toHaveTextContent('Limpeza de pele');
    await user.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    expect(gravou('servicos', 'delete')).toBeUndefined();
  });

  it('serviço em uso: o banco recusa, a janela fecha e o aviso aparece', async () => {
    const { user } = abrir();
    await screen.findByText('Drenagem');
    falha = (c) => (c.chamadas.some((x) => x.m === 'delete') ? { error: { code: '23503', message: 'violates foreign key' } } : undefined);
    await user.click(screen.getAllByRole('button', { name: 'Remover' })[0]);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Limpeza de pele')).toBeInTheDocument();
  });

  it('?aba=pacotes abre nos pacotes, e o pacote é desativado, não apagado', async () => {
    const { user } = abrir('/admin/servicos?aba=pacotes');
    expect(await screen.findByText('Pacote Verão')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Desativar' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Desativar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Pacote desativado.'));
    expect(arg(gravou('pacotes_templates', 'update'), 'update')).toMatchObject({ ativo: false });
    expect(gravou('pacotes_templates', 'delete')).toBeUndefined();
  });

  it('as categorias mostram quantos serviços têm, e o botão novo muda com a aba', async () => {
    const { user, onde } = abrir();
    await screen.findByText('Drenagem');
    await user.click(screen.getByRole('tab', { name: 'Categorias' }));
    expect(screen.getAllByText('1 procedimento')).toHaveLength(2);
    await user.click(screen.getByRole('tab', { name: 'Procedimentos' }));
    await user.click(screen.getAllByRole('button', { name: 'Novo procedimento' })[0]);
    expect(onde()).toBe('/admin/servicos/novo');
  });
});
