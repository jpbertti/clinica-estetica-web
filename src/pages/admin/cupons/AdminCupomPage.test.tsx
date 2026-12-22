// Detalhe do cupom (12.8): regras, totais do resumo, usos (com o devolvido),
// o texto do WhatsApp com o link da clínica, desativar e excluir só sem uso.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { hojeLocal, somarDias } from '@/features/financeiro/despesas';
import AdminCupomPage from './AdminCupomPage';

const hoje = hojeLocal();
let resumo: { usos: number; desconto: number; faturado: number };
let usos: unknown[];

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  resumo = { usos: 1, desconto: 18, faturado: 162 };
  usos = [
    {
      id: 'u1',
      criado_em: `${hoje}T12:00:00Z`,
      desconto: 18,
      valor_original: 180,
      devolvido_em: null,
      devolvido_motivo: null,
      cliente: { nome_completo: 'Ana Souza' },
      agendamento: { id: 'ag1', data_hora: `${hoje}T13:00:00Z`, status: 'confirmado', pago: false, servico: { nome: 'Limpeza de pele' } },
    },
    {
      id: 'u2',
      criado_em: `${hoje}T11:00:00Z`,
      desconto: 25,
      valor_original: 250,
      devolvido_em: `${hoje}T11:30:00Z`,
      devolvido_motivo: 'cancelado',
      cliente: { nome_completo: 'Bia Lima' },
      agendamento: { id: 'ag2', data_hora: `${hoje}T15:00:00Z`, status: 'cancelado', pago: false, servico: { nome: 'Peeling' } },
    },
    {
      id: 'u3',
      criado_em: `${hoje}T10:00:00Z`,
      desconto: 60,
      valor_original: 600,
      devolvido_em: null,
      devolvido_motivo: null,
      cliente: { nome_completo: 'Cora Reis' },
      agendamento: null,
      pacote: { id: 'ct1', status: 'ativo', pago: false, criado_em: `${hoje}T10:00:00Z`, template: { titulo: 'Pacote Glow' } },
    },
  ];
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
        data: {
          id: 'k1',
          clinica_id: 'c1',
          codigo: 'VERAO10',
          descricao: 'Promoção de verão',
          tipo: 'percentual',
          valor: 10,
          inicio: hoje,
          fim: somarDias(hoje, 30),
          max_usos: 50,
          max_por_cliente: 1,
          primeira_visita: true,
          servicos_ids: null,
          vale_avulso: true,
          vale_pacote: false,
          pacotes_ids: null,
          cliente_id: null,
          ativo: true,
          criado_em: `${hoje}T12:00:00Z`,
          cliente: null,
          criador: { nome_completo: 'Admin Exemplo' },
        },
      };
    }
    if (c.alvo === 'rpc:cupons_clinica_resumo') return { data: [{ cupom_id: 'k1', ...resumo }] };
    if (c.alvo === 'cupons_clinica_usos') return { data: usos };
    return { data: null };
  });
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminCupomPage />
    </QueryClientProvider>,
    { caminho: '/admin/cupons/k1', rota: '/admin/cupons/:id' },
  );
}

describe('detalhe do cupom', () => {
  it('regras, totais e usos (o devolvido aparece marcado)', async () => {
    abrir();
    expect(await screen.findByText('10% de desconto')).toBeInTheDocument();
    expect(screen.getByText('50 usos no total · 1 por cliente')).toBeInTheDocument();
    expect(screen.getByText('Todos os serviços')).toBeInTheDocument();
    expect(screen.getByText(/só na primeira visita/)).toBeInTheDocument();
    expect(screen.getByText(/R\$\s162,00/)).toBeInTheDocument();
    expect(await screen.findByText('Ana Souza')).toBeInTheDocument();
    expect(screen.getByText('Devolvido: agendamento cancelado')).toBeInTheDocument();
    // Uso num pacote: o nome do pacote no lugar do serviço.
    expect(screen.getByText(/^Pacote Pacote Glow/)).toBeInTheDocument();
    // Controle de usos: do limite, por lugar, quanto resta e os devolvidos.
    expect(screen.getByText('1 de 50')).toBeInTheDocument();
    expect(screen.getByText('1 em serviços · 1 em pacotes')).toBeInTheDocument();
    expect(screen.getByText('Restam 48')).toBeInTheDocument();
    expect(screen.getByText('1 devolvido')).toBeInTheDocument();
    // Com uso, não exclui (só desativa).
    expect(screen.queryByRole('button', { name: 'Excluir cupom' })).not.toBeInTheDocument();
  });

  it('WhatsApp leva o código, o desconto e o link da clínica com o cupom', async () => {
    const abrirJanela = vi.spyOn(window, 'open').mockReturnValue(null);
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Enviar no WhatsApp' }));
    const url = decodeURIComponent(String(abrirJanela.mock.calls[0][0]));
    expect(url).toContain('https://wa.me/?text=Use o cupom VERAO10 e ganhe 10% de desconto na Clínica Exemplo até ');
    expect(url).toContain('/c/clinica-exemplo?cupom=VERAO10');
    abrirJanela.mockRestore();
  });

  it('desativar manda o cupom inteiro com ativo falso', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Desativar' }));
    await waitFor(() => expect(sb.de('rpc:salvar_cupom_clinica')).toHaveLength(1));
    expect(arg(sb.de('rpc:salvar_cupom_clinica')[0], 'rpc')).toMatchObject({
      p_id: 'k1',
      p_codigo: 'VERAO10',
      p_valor: 10,
      p_primeira_visita: true,
      p_ativo: false,
      // Desativar não muda onde o cupom vale.
      p_vale_avulso: true,
      p_vale_pacote: false,
    });
  });

  it('sem uso: pode excluir', async () => {
    resumo = { usos: 0, desconto: 0, faturado: 0 };
    usos = [];
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Excluir cupom' }));
    const botoes = await screen.findAllByRole('button', { name: 'Excluir cupom' });
    await t.user.click(botoes[botoes.length - 1]);
    await waitFor(() => expect(sb.de('rpc:excluir_cupom_clinica')).toHaveLength(1));
    await waitFor(() => expect(t.onde()).toBe('/admin/cupons'));
  });
});
