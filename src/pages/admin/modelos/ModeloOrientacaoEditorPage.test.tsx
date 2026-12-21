// Editor do modelo de orientações (14.4): criar a partir de um exemplo e ligar
// ao serviço, serviço de outro modelo travado, modelo só meu sem serviço, e só
// leitura para quem não criou nem é admin.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { servicesRepo } from '@/repositories/services';
import { productsRepo } from '@/repositories/products';
import ModeloOrientacaoEditorPage from './ModeloOrientacaoEditorPage';

const modeloToxina = {
  id: 'm2',
  clinica_id: 'c1',
  titulo: 'Cuidados após a toxina',
  texto: 'Não deitar por 4 horas.',
  produtos: [],
  ativo: true,
  compartilhado: true,
  criado_por: 'p9',
  criado_em: '2026-12-01T10:00:00Z',
  atualizado_em: '2026-12-01T10:00:00Z',
};

function responder() {
  sb.responder({
    orientacoes_modelo: { data: [modeloToxina] },
    orientacoes_modelo_servicos: { data: [{ modelo_id: 'm2', servico_id: 's2' }] },
    'rpc:salvar_orientacao_modelo': { data: 'm9' },
  });
}

function abrir(caminho: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <ModeloOrientacaoEditorPage />
    </QueryClientProvider>,
    { caminho, rota: '/admin/modelos-orientacao/:modeloId' },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  responder();
  vi.spyOn(servicesRepo, 'listAll').mockResolvedValue([
    { id: 's1', nome: 'Limpeza de pele' },
    { id: 's2', nome: 'Toxina botulínica' },
  ] as never);
  vi.spyOn(productsRepo, 'list').mockResolvedValue([{ id: 'pr1', nome: 'Protetor solar FPS 50' }] as never);
  useAuth.setState({ userId: 'a1', clinicaAtivaId: 'c1', isAdmin: () => true } as never);
});

describe('modelo novo', () => {
  it('parte do exemplo, liga ao serviço livre e salva no banco', async () => {
    const t = abrir('/admin/modelos-orientacao/novo?exemplo=0');
    expect(await screen.findByDisplayValue('Cuidados após a limpeza de pele')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Protetor solar FPS 50')).toBeInTheDocument();

    // O serviço da toxina já está em outro modelo: fica travado.
    expect(screen.getByRole('checkbox', { name: /Toxina botulínica/ })).toBeDisabled();
    expect(screen.getByText('Já está em "Cuidados após a toxina"')).toBeInTheDocument();
    await t.user.click(screen.getByRole('checkbox', { name: /Limpeza de pele/ }));
    await t.user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(sb.de('rpc:salvar_orientacao_modelo')).toHaveLength(1));
    expect(arg(sb.de('rpc:salvar_orientacao_modelo')[0], 'rpc')).toMatchObject({
      p_clinica: 'c1',
      p_id: null,
      p_titulo: 'Cuidados após a limpeza de pele',
      p_servicos: ['s1'],
      p_ativo: true,
      p_compartilhado: true,
      p_produtos: [
        { nome: 'Protetor solar FPS 50', uso: expect.any(String) },
        { nome: 'Gel de limpeza suave', uso: expect.any(String) },
      ],
    });
    expect(toast.success).toHaveBeenCalledWith('Modelo salvo');
  });

  it('em branco sem exemplo; sem título não salva', async () => {
    const t = abrir('/admin/modelos-orientacao/novo');
    const titulo = await screen.findByLabelText('Título');
    expect(titulo).toHaveValue('');
    await t.user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(toast.error).toHaveBeenCalledWith('Dê um título de até 120 caracteres, sem quebra de linha.');
    expect(sb.de('rpc:salvar_orientacao_modelo')).toHaveLength(0);
  });

  it('a variável entra no texto pelo botão', async () => {
    const t = abrir('/admin/modelos-orientacao/novo');
    await screen.findByLabelText('Título');
    await t.user.click(screen.getByRole('button', { name: 'Nome da cliente' }));
    expect(screen.getByRole('textbox', { name: 'Orientações' })).toHaveValue('{{cliente}}');
  });

  it('só meu: os serviços somem e não vão para o banco', async () => {
    const t = abrir('/admin/modelos-orientacao/novo?exemplo=1');
    await screen.findByDisplayValue('Cuidados após a toxina botulínica');
    await t.user.click(screen.getByRole('checkbox', { name: /Limpeza de pele/ }));
    await t.user.click(screen.getByRole('switch', { name: /Compartilhar com a equipe/ }));
    expect(screen.queryByRole('checkbox', { name: /Limpeza de pele/ })).not.toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(sb.de('rpc:salvar_orientacao_modelo')).toHaveLength(1));
    expect(arg(sb.de('rpc:salvar_orientacao_modelo')[0], 'rpc')).toMatchObject({ p_servicos: [], p_compartilhado: false });
  });
});

describe('modelo de outra pessoa', () => {
  it('profissional que não criou só lê', async () => {
    useAuth.setState({ userId: 'p1', isAdmin: () => false } as never);
    abrir('/admin/modelos-orientacao/m2');
    expect(await screen.findByDisplayValue('Cuidados após a toxina')).toBeDisabled();
    expect(screen.getByText('Só quem criou o modelo ou o administrador pode mudar.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
  });
});
