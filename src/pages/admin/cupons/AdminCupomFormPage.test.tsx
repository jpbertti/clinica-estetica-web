// Formulário do cupom (12.8): criar com os argumentos certos, a validação
// antes do banco e, editando um cupom já usado, código e desconto travados.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { hojeLocal } from '@/features/financeiro/despesas';
import AdminCupomFormPage from './AdminCupomFormPage';

const hoje = hojeLocal();
let usos = 0;

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  usos = 0;
  useAuth.setState({
    userId: 'adm1',
    clinicaAtivaId: 'c1',
    clinicasAcessiveis: [{ clinicaId: 'c1', slug: 'clinica-exemplo', nome: 'Clínica Exemplo', logoUrl: null, papel: 'admin' }],
    hasPermissao: () => true,
    isAdmin: () => true,
  } as never);
  sb.responder((c) => {
    if (c.alvo === 'servicos') {
      return { data: [{ id: 's1', nome: 'Limpeza de pele', preco: 180, duracao_minutos: 60, ativo: true }, { id: 's2', nome: 'Peeling', preco: 250, duracao_minutos: 45, ativo: true }] };
    }
    if (c.alvo === 'cupons_clinica') {
      return {
        data: {
          id: 'k1',
          clinica_id: 'c1',
          codigo: 'VERAO10',
          descricao: null,
          tipo: 'percentual',
          valor: 10,
          inicio: hoje,
          fim: null,
          max_usos: null,
          max_por_cliente: 1,
          primeira_visita: false,
          servicos_ids: ['s2'],
          vale_avulso: true,
          vale_pacote: false,
          pacotes_ids: null,
          cliente_id: null,
          ativo: true,
          criado_em: `${hoje}T12:00:00Z`,
          cliente: null,
          criador: null,
        },
      };
    }
    if (c.alvo === 'rpc:cupons_clinica_resumo') return { data: [{ cupom_id: 'k1', usos, desconto: 18 * usos, faturado: 162 * usos }] };
    if (c.alvo === 'rpc:salvar_cupom_clinica') return { data: 'k9' };
    if (c.alvo === 'pacotes_templates') {
      return { data: [{ id: 'p1', titulo: 'Pacote Glow', valor_total: 600, quantidade_sessoes: 3, ativo: true }, { id: 'p2', titulo: 'Pacote Detox', valor_total: 400, quantidade_sessoes: 2, ativo: true }] };
    }
    return { data: [] };
  });
});

function abrir(caminho = '/admin/cupons/novo', rota = '/admin/cupons/novo') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminCupomFormPage />
    </QueryClientProvider>,
    { caminho, rota },
  );
}

describe('novo cupom', () => {
  it('cria em reais, só em um serviço, e abre o cupom', async () => {
    const t = abrir();
    await t.user.type(await screen.findByLabelText('Código'), 'natal 20');
    expect(screen.getByLabelText('Código')).toHaveValue('NATAL20');
    await t.user.click(screen.getByRole('tab', { name: 'R$' }));
    await t.user.type(screen.getByLabelText('Valor do desconto'), '2000');
    await t.user.type(screen.getByLabelText(/^Usos no total/), '50');
    await t.user.click(screen.getByRole('tab', { name: 'Escolher serviços' }));
    await t.user.click(await screen.findByRole('checkbox', { name: 'Peeling' }));
    await t.user.click(screen.getByRole('button', { name: 'Criar cupom' }));

    await waitFor(() => expect(sb.de('rpc:salvar_cupom_clinica')).toHaveLength(1));
    expect(arg(sb.de('rpc:salvar_cupom_clinica')[0], 'rpc')).toMatchObject({
      p_clinica: 'c1',
      p_ativo: true,
      p_codigo: 'NATAL20',
      p_tipo: 'reais',
      p_valor: 20,
      p_inicio: hoje,
      p_max_usos: 50,
      p_max_por_cliente: 1,
      p_primeira_visita: false,
      p_servicos: ['s2'],
    });
    await waitFor(() => expect(t.onde()).toBe('/admin/cupons/k9'));
  });

  it('erros na tela, sem chamar o banco', async () => {
    const t = abrir();
    await t.user.type(await screen.findByLabelText('Código'), 'AB');
    await t.user.type(screen.getByLabelText('Valor do desconto'), '120');
    await t.user.click(screen.getByRole('tab', { name: 'Escolher serviços' }));
    await t.user.click(screen.getByRole('button', { name: 'Criar cupom' }));
    expect(await screen.findByText('O código vai de 3 a 20 letras ou números.')).toBeInTheDocument();
    expect(screen.getByText('O desconto vai de 0,01% a 100%.')).toBeInTheDocument();
    expect(screen.getByText('Escolha pelo menos um serviço.')).toBeInTheDocument();
    expect(sb.de('rpc:salvar_cupom_clinica')).toHaveLength(0);
  });
});

describe('onde vale', () => {
  it('só em pacotes escolhidos: manda os pacotes e não os serviços', async () => {
    const t = abrir();
    await t.user.type(await screen.findByLabelText('Código'), 'PACOTE20');
    await t.user.type(screen.getByLabelText('Valor do desconto'), '20');
    await t.user.click(screen.getByRole('checkbox', { name: /Serviço avulso/ }));
    expect(screen.queryByRole('tab', { name: 'Escolher serviços' })).not.toBeInTheDocument();
    await t.user.click(screen.getByRole('checkbox', { name: /^Pacote/ }));
    await t.user.click(screen.getByRole('tab', { name: 'Escolher pacotes' }));
    await t.user.click(await screen.findByRole('checkbox', { name: 'Pacote Detox' }));
    await t.user.click(screen.getByRole('button', { name: 'Criar cupom' }));

    await waitFor(() => expect(sb.de('rpc:salvar_cupom_clinica')).toHaveLength(1));
    const args = arg(sb.de('rpc:salvar_cupom_clinica')[0], 'rpc');
    expect(args).toMatchObject({ p_codigo: 'PACOTE20', p_vale_avulso: false, p_vale_pacote: true, p_pacotes: ['p2'] });
    expect(args.p_servicos).toBeUndefined();
  });

  it('sem lugar nenhum ou sem pacote escolhido: erro na tela', async () => {
    const t = abrir();
    await t.user.type(await screen.findByLabelText('Código'), 'NADA10');
    await t.user.type(screen.getByLabelText('Valor do desconto'), '10');
    await t.user.click(screen.getByRole('checkbox', { name: /Serviço avulso/ }));
    await t.user.click(screen.getByRole('button', { name: 'Criar cupom' }));
    expect(await screen.findByText('Escolha onde o cupom vale: serviço avulso, pacote ou os dois.')).toBeInTheDocument();
    await t.user.click(screen.getByRole('checkbox', { name: /^Pacote/ }));
    await t.user.click(screen.getByRole('tab', { name: 'Escolher pacotes' }));
    await t.user.click(screen.getByRole('button', { name: 'Criar cupom' }));
    expect(await screen.findByText('Escolha pelo menos um pacote.')).toBeInTheDocument();
    expect(sb.de('rpc:salvar_cupom_clinica')).toHaveLength(0);
  });
});

describe('editar cupom', () => {
  it('sem uso: tudo editável e salva no mesmo cupom', async () => {
    const t = abrir('/admin/cupons/k1/editar', '/admin/cupons/:id/editar');
    expect(await screen.findByDisplayValue('VERAO10')).toBeEnabled();
    expect(await screen.findByRole('checkbox', { name: 'Peeling' })).toBeChecked();
    await t.user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(sb.de('rpc:salvar_cupom_clinica')).toHaveLength(1));
    expect(arg(sb.de('rpc:salvar_cupom_clinica')[0], 'rpc')).toMatchObject({ p_id: 'k1', p_codigo: 'VERAO10', p_servicos: ['s2'] });
  });

  it('já usado: código e desconto travados, com o aviso', async () => {
    usos = 2;
    abrir('/admin/cupons/k1/editar', '/admin/cupons/:id/editar');
    expect(await screen.findByDisplayValue('VERAO10')).toBeDisabled();
    expect(screen.getByLabelText('Valor do desconto')).toBeDisabled();
    expect(screen.getByText(/Este cupom já foi usado: o código e o desconto não mudam/)).toBeInTheDocument();
  });
});
