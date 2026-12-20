// Lista dos links de pagamento (14.3): abas pela situação (a aberta com a
// validade passada já conta como vencida), busca e o texto do WhatsApp.
import { screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import { hojeLocal, somarDias } from '@/features/financeiro/despesas';
import AdminLinksPagamentoPage from './AdminLinksPagamentoPage';

const hoje = hojeLocal();
const link = (p: Record<string, unknown>) => ({
  id: 'l1',
  clinica_id: 'c1',
  cliente_id: null,
  nome: 'Maria Teste',
  telefone: '11988887777',
  profissional_id: null,
  status: 'aberta',
  validade: somarDias(hoje, 5),
  total: 150,
  token: '11111111-2222-3333-4444-555555555555',
  criado_em: `${hoje}T12:00:00Z`,
  pago_em: null,
  profissional: null,
  itens: [{ tipo: 'livre', entregue_em: null }],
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
  sb.responder((c) =>
    c.alvo === 'cobrancas_avulsas'
      ? {
          data: [
            link({}),
            link({ id: 'l2', nome: 'Paula Paga', status: 'paga', pago_em: `${hoje}T13:00:00Z`, itens: [{ tipo: 'produto', entregue_em: null }] }),
            link({ id: 'l3', nome: 'Vera Vencida', validade: somarDias(hoje, -1) }),
            link({ id: 'l4', nome: 'Carla Cancelada', status: 'cancelada' }),
          ],
        }
      : undefined,
  );
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminLinksPagamentoPage />
    </QueryClientProvider>,
    { caminho: '/admin/links-pagamento' },
  );
}

describe('lista de links de pagamento', () => {
  it('abas contam pela situação; a aberta vencida vai para encerrados', async () => {
    const t = abrir();
    expect(await screen.findByRole('tab', { name: 'Aguardando (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Pagos (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Vencidos e cancelados (2)' })).toBeInTheDocument();
    expect(screen.getByText('Maria Teste')).toBeInTheDocument();
    expect(screen.getByText('Faltam 5 dias')).toBeInTheDocument();

    await t.user.click(screen.getByRole('tab', { name: 'Pagos (1)' }));
    expect(await screen.findByText('Paula Paga')).toBeInTheDocument();
    expect(screen.getByText('1 produto a entregar')).toBeInTheDocument();

    await t.user.click(screen.getByRole('tab', { name: 'Vencidos e cancelados (2)' }));
    expect(await screen.findByText('Vera Vencida')).toBeInTheDocument();
    expect(screen.getByText('Vencido')).toBeInTheDocument();
  });

  it('WhatsApp abre com o texto pronto e o link', async () => {
    const abrirJanela = vi.spyOn(window, 'open').mockReturnValue(null);
    const t = abrir();
    const cartao = (await screen.findByText('Maria Teste')).closest('article') ?? document.body;
    await t.user.click(within(cartao as HTMLElement).getByRole('button', { name: 'Enviar no WhatsApp' }));
    const url = decodeURIComponent(String(abrirJanela.mock.calls[0][0]));
    expect(url).toContain('wa.me/5511988887777');
    expect(url).toContain('Olá, Maria!');
    expect(url).toContain('Clínica Exemplo');
    expect(url).toContain('/pagar/11111111-2222-3333-4444-555555555555');
    abrirJanela.mockRestore();
  });

  it('busca pelo nome', async () => {
    const t = abrir();
    await screen.findByText('Maria Teste');
    await t.user.type(screen.getByRole('searchbox', { name: 'Buscar por nome' }), 'xyz');
    expect(await screen.findByText('Nenhum link com esse nome')).toBeInTheDocument();
  });
});
