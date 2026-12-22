// Lista de cupons (12.8): abas pela situação (vencido, esgotado e desativado
// vão para Encerrados), os usos do resumo, a busca e o copiar código.
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { hojeLocal, somarDias } from '@/features/financeiro/despesas';
import AdminCuponsPage from './AdminCuponsPage';

const hoje = hojeLocal();
const linhaCupom = (p: Record<string, unknown>) => ({
  id: 'k1',
  clinica_id: 'c1',
  codigo: 'VERAO10',
  descricao: 'Promoção de verão',
  tipo: 'percentual',
  valor: 10,
  inicio: somarDias(hoje, -3),
  fim: somarDias(hoje, 10),
  max_usos: 50,
  max_por_cliente: 1,
  primeira_visita: false,
  servicos_ids: null,
  vale_avulso: true,
  vale_pacote: false,
  pacotes_ids: null,
  cliente_id: null,
  ativo: true,
  criado_em: `${hoje}T12:00:00Z`,
  cliente: null,
  criador: { nome_completo: 'Admin Exemplo' },
  ...p,
});

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({
    userId: 'adm1',
    clinicaAtivaId: 'c1',
    clinicasAcessiveis: [{ clinicaId: 'c1', slug: 'clinica-exemplo', nome: 'Clínica Exemplo', logoUrl: null, papel: 'admin' }],
    hasPermissao: () => true,
    isAdmin: () => true,
  } as never);
  sb.responder((c) => {
    if (c.alvo === 'cupons_clinica') {
      return {
        data: [
          linhaCupom({}),
          linhaCupom({ id: 'k2', codigo: 'NATAL20', tipo: 'reais', valor: 20, fim: somarDias(hoje, -1) }),
          linhaCupom({ id: 'k3', codigo: 'ESGOTOU', max_usos: 2 }),
          linhaCupom({ id: 'k4', codigo: 'DESLIGADO', ativo: false }),
          linhaCupom({ id: 'k5', codigo: 'ANO2028', inicio: somarDias(hoje, 5) }),
        ],
      };
    }
    if (c.alvo === 'rpc:cupons_clinica_resumo') {
      return {
        data: [
          { cupom_id: 'k1', usos: 3, desconto: 54, faturado: 486 },
          { cupom_id: 'k3', usos: 2, desconto: 30, faturado: 270 },
        ],
      };
    }
    return undefined;
  });
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminCuponsPage />
    </QueryClientProvider>,
    { caminho: '/admin/cupons' },
  );
}

describe('lista de cupons', () => {
  it('abas contam pela situação, com usos e desconto dado do resumo', async () => {
    const t = abrir();
    expect(await screen.findByRole('tab', { name: 'Ativos (2)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Encerrados (3)' })).toBeInTheDocument();
    const cartao = screen.getByText('VERAO10').closest('article') as HTMLElement;
    expect(within(cartao).getByText('10%')).toBeInTheDocument();
    expect(within(cartao).getByText('3 de 50')).toBeInTheDocument();
    expect(within(cartao).getByText(/R\$\s54,00/)).toBeInTheDocument();
    expect(screen.getByText('Ainda não começou')).toBeInTheDocument();

    await t.user.click(screen.getByRole('tab', { name: 'Encerrados (3)' }));
    expect(await screen.findByText('NATAL20')).toBeInTheDocument();
    expect(screen.getByText('Vencido')).toBeInTheDocument();
    expect(screen.getByText('Esgotado')).toBeInTheDocument();
    expect(screen.getByText('Desativado')).toBeInTheDocument();
  });

  it('copiar código e abrir o cupom', async () => {
    const t = abrir();
    const escrever = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const cartao = (await screen.findByText('VERAO10')).closest('article') as HTMLElement;
    await t.user.click(within(cartao).getByRole('button', { name: 'Copiar código' }));
    await waitFor(() => expect(escrever).toHaveBeenCalledWith('VERAO10'));
    expect(toast.success).toHaveBeenCalledWith('Código copiado');
    await t.user.click(screen.getByRole('button', { name: 'Abrir o cupom VERAO10' }));
    expect(t.onde()).toBe('/admin/cupons/k1');
  });

  it('busca pelo código', async () => {
    const t = abrir();
    await screen.findByText('VERAO10');
    await t.user.type(screen.getByRole('searchbox', { name: 'Buscar por código' }), 'xyz');
    expect(await screen.findByText('Nenhum cupom com este código')).toBeInTheDocument();
  });
});

describe('cupons nas Configurações', () => {
  it('no admin, o voltar leva para as Configurações (Cupons fica junto de Promoções e Fidelidade)', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Voltar' }));
    expect(t.onde()).toBe('/admin/configuracoes');
  });
});
