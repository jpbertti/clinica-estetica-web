// Fase 3, item 3.4: formulários do admin. Cadastro de serviço (campos
// obrigatórios, promoção abaixo do preço, categoria nova sem sair da tela,
// remover a foto) e de profissional (validação, envio, o limite do plano e
// remover a foto).
import { screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import AdminAddProcedimentoPage from './servicos/AdminAddProcedimentoPage';
import AdminAddProfissionalPage from './profissionais/AdminAddProfissionalPage';
import AdminEditProcedimentoPage from './servicos/AdminEditProcedimentoPage';
import AdminEditProfissionalPage from './profissionais/AdminEditProfissionalPage';

// A tela do serviço carrega os insumos usados (11.4) pelo react-query.
const comQuery = (el: ReactElement) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{el}</QueryClientProvider>
);

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ clinicaAtivaId: 'c1', userId: 'adm1' } as never);
});

describe('novo serviço', () => {
  beforeEach(() => {
    sb.responder({
      categorias: { data: [{ id: 'cat1', nome: 'Facial' }, { id: 'cat2', nome: 'Corporal' }] },
      servicos: { data: { id: 's1', nome: 'Limpeza' } },
    });
  });
  const abrir = () => abrirTela(comQuery(<AdminAddProcedimentoPage />), { caminho: '/admin/servicos/novo' });
  const salvar = (t: ReturnType<typeof abrir>) => t.user.click(screen.getByRole('button', { name: 'Cadastrar serviço' }));

  it('sem nome, categoria e preço: marca os três e não grava', async () => {
    const t = abrir();
    await salvar(t);
    expect(await screen.findAllByText('Este campo é obrigatório')).toHaveLength(3);
    expect(sb.de('servicos')).toHaveLength(0);
  });

  it('corrigir o nome tira só o erro dele', async () => {
    const t = abrir();
    await salvar(t);
    await t.user.type(screen.getByLabelText('Nome'), 'Limpeza');
    expect(screen.getAllByText('Este campo é obrigatório')).toHaveLength(2);
  });

  it('promoção igual ou maior que o preço: recusa', async () => {
    const t = abrir();
    await t.user.type(screen.getByLabelText('Nome'), 'Limpeza de pele');
    await t.user.selectOptions(await screen.findByLabelText('Categoria'), 'cat1');
    await t.user.type(screen.getByLabelText('Preço'), '15000');
    await t.user.type(screen.getByLabelText('Preço promocional'), '15000');
    await salvar(t);
    expect(toast.error).toHaveBeenCalledWith('O preço promocional deve ser menor que o preço normal.');
    expect(sb.de('servicos')).toHaveLength(0);
  });

  it('grava na clínica ativa e volta para a lista', async () => {
    const t = abrir();
    await t.user.type(screen.getByLabelText('Nome'), '  Limpeza de pele ');
    await t.user.selectOptions(await screen.findByLabelText('Categoria'), 'cat2');
    await t.user.type(screen.getByLabelText('Preço'), '18990');
    await t.user.selectOptions(screen.getByLabelText('Duração'), '90');
    await t.user.click(screen.getByRole('switch'));
    await salvar(t);
    await waitFor(() => expect(t.onde()).toBe('/admin/servicos'));
    expect(arg(sb.de('servicos')[0], 'insert')).toMatchObject({
      clinica_id: 'c1',
      nome: 'Limpeza de pele',
      categoria_id: 'cat2',
      preco: 189.9,
      duracao_minutos: 90,
      ativo: false,
      preco_promocional: null,
      descricao: null,
    });
    expect(toast.success).toHaveBeenCalledWith('Procedimento cadastrado.');
  });

  it('erro ao gravar: fica na tela', async () => {
    sb.responder({ categorias: { data: [{ id: 'cat1', nome: 'Facial' }] }, servicos: { error: { message: 'permission denied' } } });
    const t = abrir();
    await t.user.type(screen.getByLabelText('Nome'), 'Limpeza');
    await t.user.selectOptions(await screen.findByLabelText('Categoria'), 'cat1');
    await t.user.type(screen.getByLabelText('Preço'), '10000');
    await salvar(t);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(t.onde()).toBeNull();
  });
});

describe('categoria nova no cadastro do serviço', () => {
  it('cria pela janela e já deixa a categoria escolhida', async () => {
    let criada = false;
    sb.responder({
      categorias: (c) => {
        if (c.chamadas.some((x) => x.m === 'insert')) {
          criada = true;
          return { data: { id: 'cat3', nome: 'Capilar', icone_url: null, ordem: 999 } };
        }
        return { data: [{ id: 'cat1', nome: 'Facial' }, ...(criada ? [{ id: 'cat3', nome: 'Capilar' }] : [])] };
      },
      servicos: { data: { id: 's1' } },
    });
    const t = abrirTela(comQuery(<AdminAddProcedimentoPage />), { caminho: '/admin/servicos/novo' });
    await t.user.click(await screen.findByRole('button', { name: 'Nova categoria' }));
    await t.user.type(await screen.findByLabelText('Nome da categoria'), 'Capilar');
    await t.user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.getByLabelText('Categoria')).toHaveValue('cat3'));
    expect(arg(sb.de('categorias').find((c) => c.chamadas.some((x) => x.m === 'insert')), 'insert')).toMatchObject({
      clinica_id: 'c1',
      nome: 'Capilar',
    });

    await t.user.type(screen.getByLabelText('Nome'), 'Hidratação capilar');
    await t.user.type(screen.getByLabelText('Preço'), '9000');
    await t.user.click(screen.getByRole('button', { name: 'Cadastrar serviço' }));
    await waitFor(() => expect(t.onde()).toBe('/admin/servicos'));
    expect(arg(sb.de('servicos')[0], 'insert')).toMatchObject({ categoria_id: 'cat3' });
  });
});

describe('remover a foto', () => {
  it('serviço: a foto sai e grava sem imagem', async () => {
    sb.responder({ categorias: { data: [{ id: 'cat1', nome: 'Facial' }] } });
    const procedure = {
      id: 's1', nome: 'Limpeza', descricao: null, preco: 100, precoPromocional: null, duracaoMinutos: 60,
      categoriaId: 'cat1', imagemUrl: 'https://exemplo.com/foto.webp', ativo: true,
      dataInicioPromocao: null, dataFimPromocao: null, retornoDias: null,
    };
    sb.responder({
      categorias: { data: [{ id: 'cat1', nome: 'Facial' }] },
      servicos: {
        data: {
          id: 's1', clinica_id: 'c1', nome: 'Limpeza nova', preco: 120, duracao_minutos: 60, categoria_id: 'cat1',
          imagem_url: 'https://exemplo.com/foto.webp', ativo: true,
        },
      },
    });
    const t = abrirTela(comQuery(<AdminEditProcedimentoPage />), {
      caminho: '/admin/servicos/s1/editar', rota: '/admin/servicos/:id/editar', state: { procedure },
    });
    await t.user.click(await screen.findByRole('button', { name: 'Remover foto' }));
    expect(screen.queryByRole('button', { name: 'Remover foto' })).toBeNull();
    await t.user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(t.onde()).toBe('/admin/servicos'));
    // Só o que mudou vai para o banco (T-21): nome e preço de agora ficam como estão.
    const gravado = arg(sb.de('servicos').find((c) => c.chamadas.some((x) => x.m === 'update')), 'update');
    expect(JSON.parse(JSON.stringify(gravado))).toEqual({ imagem_url: null });
  });

  it('serviço sem foto: não mostra o botão', async () => {
    const t = abrirTela(comQuery(<AdminAddProcedimentoPage />), { caminho: '/admin/servicos/novo' });
    await screen.findByLabelText('Categoria');
    expect(screen.queryByRole('button', { name: 'Remover foto' })).toBeNull();
    expect(t.onde()).toBeNull();
  });

  it('profissional: a foto sai e grava avatar vazio', async () => {
    const professional = {
      id: 'p1', nomeCompleto: 'Ana Lima', email: 'ana@exemplo.com', cargo: 'Esteticista', telefone: '11988887777',
      tipo: 'profissional', avatarUrl: 'https://exemplo.com/ana.webp', ativo: true,
      comissaoAgendamentosPercentual: 0, comissaoProdutosPercentual: 0, observacoesInternas: '',
    };
    const t = abrirTela(<AdminEditProfissionalPage />, {
      caminho: '/admin/profissionais/p1/editar', rota: '/admin/profissionais/:id/editar', state: { professional },
    });
    await t.user.click(await screen.findByRole('button', { name: 'Remover foto' }));
    await t.user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(t.onde()).toBe('/admin/profissionais'));
    expect(arg(sb.de('perfis')[0], 'update')).toMatchObject({ avatar_url: null });
  });
});

describe('novo profissional', () => {
  const abrir = () => abrirTela(comQuery(<AdminAddProfissionalPage />), { caminho: '/admin/profissionais/novo' });
  const salvar = (t: ReturnType<typeof abrir>) => t.user.click(screen.getByRole('button', { name: 'Cadastrar profissional' }));

  async function preencher(t: ReturnType<typeof abrir>) {
    await t.user.type(screen.getByLabelText('Nome completo'), 'Ana Lima');
    await t.user.type(screen.getByLabelText('Cargo'), 'Esteticista');
    await t.user.type(screen.getByLabelText('Telefone'), '11988887777');
    await t.user.type(screen.getByLabelText('E-mail corporativo'), 'ana@bella.com');
  }

  // Sem campo de senha (auditoria 12/12, V6): quatro obrigatórios.
  it('tudo vazio: quatro campos obrigatórios', async () => {
    const t = abrir();
    await salvar(t);
    expect(await screen.findAllByText('Este campo é obrigatório')).toHaveLength(4);
    expect(sb.de('rpc:register_user_as_admin')).toHaveLength(0);
  });

  it('e-mail inválido', async () => {
    const t = abrir();
    await preencher(t);
    await t.user.clear(screen.getByLabelText('E-mail corporativo'));
    await t.user.type(screen.getByLabelText('E-mail corporativo'), 'ana@bella');
    await salvar(t);
    expect(await screen.findByText('E-mail inválido')).toBeInTheDocument();
    expect(sb.de('rpc:register_user_as_admin')).toHaveLength(0);
  });

  it('cria com acesso, comissão e nível de permissão', async () => {
    const t = abrir();
    await preencher(t);
    await t.user.type(screen.getByLabelText('Comissão agenda'), '4000');
    await t.user.selectOptions(screen.getByLabelText('Nível de permissão'), 'admin');
    await salvar(t);
    await waitFor(() => expect(t.onde()).toBe('/admin/profissionais'));
    expect(sb.de('rpc:register_user_as_admin')[0].chamadas[0].a[0]).toMatchObject({
      p_nome: 'Ana Lima',
      p_email: 'ana@bella.com',
      p_password: '',
      p_cargo: 'Esteticista',
      p_tipo: 'admin',
      p_papel: 'admin',
      p_clinica: 'c1',
      p_comissao_agendamentos_percentual: 40,
    });
    expect(toast.success).toHaveBeenCalledWith('Profissional cadastrado. Enviamos o convite para ana@bella.com.');
  });

  it('limite do plano: explica em vez de mostrar o erro do banco', async () => {
    sb.responder({ 'rpc:register_user_as_admin': { error: { message: 'plan_limit_profissionais:3' } } });
    const t = abrir();
    await preencher(t);
    await salvar(t);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Limite de profissionais do seu plano atingido. Faça upgrade para adicionar mais.'),
    );
    expect(t.onde()).toBeNull();
  });
});
