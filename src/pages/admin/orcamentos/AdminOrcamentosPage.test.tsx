// A lista de orçamentos (11.2): abas com a contagem, busca pela cliente, o
// selo de produtos a entregar e o lembrete no WhatsApp com o texto pronto.
import { screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import { hojeLocal, somarDias } from '@/features/financeiro/despesas';
import AdminOrcamentosPage from './AdminOrcamentosPage';

type Linha = Record<string, unknown>;
const hoje = hojeLocal();
const linha = (p: Linha): Linha => ({
  id: 'o1',
  clinica_id: 'c1',
  cliente_id: 'cli1',
  profissional_id: 'p1',
  status: 'enviado',
  validade: somarDias(hoje, 5),
  total: 765,
  sinal_percentual: null,
  token: '11111111-2222-3333-4444-555555555555',
  enviado_em: `${hoje}T12:00:00Z`,
  respondido_em: null,
  criado_em: `${hoje}T11:00:00Z`,
  pagamento_escolha: null,
  cliente: { nome_completo: 'Ana Souza', telefone: '11999990000' },
  profissional: { nome_completo: 'Bia Lima' },
  itens: [{ tipo: 'servico', entregue_em: null }],
  ...p,
});

let lista: Linha[];

beforeEach(() => {
  sb.limpar();
  lista = [
    linha({}),
    linha({ id: 'o2', status: 'rascunho', cliente: { nome_completo: 'Carla Dias', telefone: null } }),
    linha({
      id: 'o3',
      status: 'aprovado',
      cliente: { nome_completo: 'Dora Reis', telefone: null },
      itens: [
        { tipo: 'produto', entregue_em: null },
        { tipo: 'produto', entregue_em: null },
        { tipo: 'produto', entregue_em: `${hoje}T10:00:00Z` },
      ],
    }),
    linha({ id: 'o4', status: 'vencido', cliente: { nome_completo: 'Eva Melo', telefone: null } }),
  ];
  useAuth.setState({
    userId: 'adm1',
    clinicaAtivaId: 'c1',
    clinicasAcessiveis: [{ clinicaId: 'c1', slug: 'clinica-exemplo', nome: 'Clínica Exemplo', logoUrl: null, papel: 'admin' }],
    hasPermissao: () => true,
    isAdmin: () => true,
  } as never);
  sb.responder((c) => {
    if (c.alvo === 'orcamentos') return { data: lista };
    if (c.alvo === 'orcamentos_config') return { data: null };
    return undefined;
  });
});

function abrir(caminho = '/admin/orcamentos') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminOrcamentosPage />
    </QueryClientProvider>,
    { caminho, rota: caminho.split('?')[0] },
  );
}

const cartao = async (nome: string) => (await screen.findByRole('button', { name: `Abrir o orçamento de ${nome}` })).closest('article')!;

describe('lista de orçamentos', () => {
  it('abas com a contagem e só os em aberto na primeira', async () => {
    abrir();
    await screen.findByText('Ana Souza');
    expect(screen.getByRole('tab', { name: 'Em aberto (2)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Aprovados (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Vencidos e cancelados (1)' })).toBeInTheDocument();
    expect(screen.getByText('Carla Dias')).toBeInTheDocument();
    expect(screen.queryByText('Dora Reis')).not.toBeInTheDocument();
    expect(within(await cartao('Ana Souza')).getByText('Faltam 5 dias')).toBeInTheDocument();
  });

  it('o enviado com telefone lembra no WhatsApp com o link do orçamento', async () => {
    const janela = vi.spyOn(window, 'open').mockReturnValue(null);
    const t = abrir();
    await t.user.click(within(await cartao('Ana Souza')).getByRole('button', { name: 'Lembrar no WhatsApp' }));
    const url = decodeURIComponent(String(janela.mock.calls[0][0]));
    expect(url).toContain('Oi, Ana! Passando para lembrar do orçamento da Clínica Exemplo');
    expect(url).toContain('/orcamento/11111111-2222-3333-4444-555555555555');
    expect(within(await cartao('Carla Dias')).queryByRole('button', { name: 'Lembrar no WhatsApp' })).not.toBeInTheDocument();
    janela.mockRestore();
  });

  it('aprovados mostram os produtos a entregar', async () => {
    abrir('/admin/orcamentos?aba=aprovados');
    expect(within(await cartao('Dora Reis')).getByText('2 produtos a entregar')).toBeInTheDocument();
  });

  it('busca pela cliente', async () => {
    const t = abrir();
    await screen.findByText('Ana Souza');
    await t.user.type(screen.getByLabelText('Buscar pela cliente'), 'carla');
    expect(screen.queryByText('Ana Souza')).not.toBeInTheDocument();
    expect(screen.getByText('Carla Dias')).toBeInTheDocument();
    await t.user.clear(screen.getByLabelText('Buscar pela cliente'));
    await t.user.type(screen.getByLabelText('Buscar pela cliente'), 'zzz');
    expect(screen.getByText('Nenhum orçamento para esta busca')).toBeInTheDocument();
  });

  it('o admin desliga o lembrete automático (ligado se a clínica nunca mexeu)', async () => {
    const t = abrir();
    const chave = await screen.findByRole('switch', { name: 'Lembrete automático' });
    expect(chave).toHaveAttribute('aria-checked', 'true');
    await t.user.click(chave);
    expect(chave).toHaveAttribute('aria-checked', 'false');
    const gravou = sb.de('orcamentos_config').find((c) => c.chamadas.some((x) => x.m === 'upsert'));
    expect(arg(gravou, 'upsert')).toMatchObject({ clinica_id: 'c1', lembrete_ativo: false });
  });

  it('a profissional não vê a chave do lembrete', async () => {
    abrir('/profissional/orcamentos');
    await screen.findByText('Ana Souza');
    expect(screen.queryByRole('switch', { name: 'Lembrete automático' })).not.toBeInTheDocument();
  });

  it('abrir o cartão leva ao orçamento', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Abrir o orçamento de Ana Souza' }));
    expect(t.onde()).toBe('/admin/orcamentos/o1');
  });
});
