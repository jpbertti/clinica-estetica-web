// Retornos (12.1) e clientes sumidas (12.2): a lista do mês com os atrasados
// no topo, dispensar, a mensagem pronta (WhatsApp e app), a aba de sumidas e o
// aviso automático (só a admin grava).
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { hojeLocal, somarDias } from '@/features/financeiro/despesas';
import AdminRetornosPage from './AdminRetornosPage';

type Linha = Record<string, unknown>;
const hoje = hojeLocal();
const retorno = (p: Linha): Linha => ({
  agendamento_id: 'ag',
  cliente_id: 'cli',
  cliente_nome: 'Ana Souza',
  cliente_telefone: '11999990000',
  cliente_tem_email: true,
  recebe_retorno: true,
  servico_id: 's1',
  servico_nome: 'Limpeza de pele',
  feito_em: `${somarDias(hoje, -70)}T13:00:00Z`,
  retorno_dias: 60,
  data_retorno: somarDias(hoje, -10),
  situacao: 'atrasado',
  agendado_id: null,
  agendado_em: null,
  aviso_em: somarDias(hoje, -17),
  ultimo_contato_em: null,
  ultimo_contato_canal: null,
  ...p,
});

let retornos: Linha[];
let sumidas: Linha[];
let admin: boolean;

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  admin = true;
  retornos = [
    retorno({ agendamento_id: 'r-prazo', cliente_id: 'c2', cliente_nome: 'Bia Lima', situacao: 'a_vencer', data_retorno: somarDias(hoje, 12) }),
    retorno({ agendamento_id: 'r-atraso', cliente_nome: 'Ana Souza' }),
  ];
  sumidas = [
    {
      cliente_id: 'c9',
      cliente_nome: 'Carla Dias',
      cliente_telefone: null,
      cliente_tem_email: true,
      recebe_retorno: true,
      ultimo_agendamento_id: 'ult9',
      ultima_visita: `${somarDias(hoje, -95)}T13:00:00Z`,
      ultimo_servico: 'Massagem',
      visitas: 4,
      total_gasto: 480,
      ultimo_contato_em: null,
      ultimo_contato_canal: null,
    },
  ];
  useAuth.setState({
    userId: 'adm1',
    clinicaAtivaId: 'c1',
    clinicasAcessiveis: [{ clinicaId: 'c1', slug: 'clinica-exemplo', nome: 'Clínica Exemplo', logoUrl: null, papel: 'admin' }],
    hasPermissao: () => true,
    isAdmin: () => admin,
  } as never);
  sb.responder((c) => {
    if (c.alvo === 'rpc:listar_retornos') return { data: retornos };
    if (c.alvo === 'rpc:listar_clientes_sumidas') return { data: sumidas };
    if (c.alvo === 'retornos_config') return { data: null };
    if (c.alvo.startsWith('rpc:')) return {};
    return undefined;
  });
});

function abrir(caminho = '/admin/retornos') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminRetornosPage />
    </QueryClientProvider>,
    { caminho },
  );
}

const cartao = async (nome: string) => (await screen.findByRole('button', { name: `Abrir a ficha de ${nome}` })).closest('article')!;

describe('retornos do mês', () => {
  it('mostra os números e os atrasados primeiro', async () => {
    abrir();
    await screen.findByText('Ana Souza');
    expect(screen.getByTestId('resumo-atrasados').textContent).toContain('1');
    const nomes = screen.getAllByRole('button', { name: /Abrir a ficha de/ }).map((b) => b.textContent);
    expect(nomes).toEqual(['Ana Souza', 'Bia Lima']);
    expect(within(await cartao('Ana Souza')).getByText('Atrasado há 10 dias')).toBeInTheDocument();
    expect(arg(sb.de('rpc:listar_retornos')[0], 'rpc')).toEqual({ p_clinica: 'c1', p_mes: `${hoje.slice(0, 7)}-01` });
  });

  it('dispensa o retorno', async () => {
    const t = abrir();
    await t.user.click(within(await cartao('Ana Souza')).getByRole('button', { name: 'Dispensar' }));
    await waitFor(() => expect(sb.de('rpc:dispensar_retorno')).toHaveLength(1));
    expect(arg(sb.de('rpc:dispensar_retorno')[0], 'rpc')).toEqual({
      p_clinica: 'c1',
      p_tipo: 'retorno',
      p_agendamento: 'r-atraso',
      p_desfazer: false,
    });
  });

  it('WhatsApp: mensagem pronta com o link do serviço, abre a conversa e registra', async () => {
    const abrirJanela = vi.spyOn(window, 'open').mockReturnValue(null);
    const t = abrir();
    await t.user.click(within(await cartao('Ana Souza')).getByRole('button', { name: 'WhatsApp' }));
    const modal = await screen.findByRole('dialog');
    const texto = (within(modal).getByLabelText('Mensagem') as HTMLTextAreaElement).value;
    expect(texto).toMatch(/^Clínica Exemplo: oi, Ana! Já está na hora do retorno de Limpeza de pele\./);
    expect(texto).toContain('/c/clinica-exemplo/servico-detalhes?id=s1');
    await t.user.click(within(modal).getByRole('button', { name: 'Abrir o WhatsApp' }));
    expect(abrirJanela.mock.calls[0][0]).toContain('?text=');
    await waitFor(() => expect(sb.de('rpc:contatar_cliente_retorno')).toHaveLength(1));
    expect(arg(sb.de('rpc:contatar_cliente_retorno')[0], 'rpc')).toMatchObject({ p_tipo: 'retorno', p_agendamento: 'r-atraso', p_canal: 'whatsapp' });
    abrirJanela.mockRestore();
  });

  it('agendar leva ao novo agendamento com a cliente e o serviço', async () => {
    const t = abrir();
    await t.user.click(within(await cartao('Ana Souza')).getByRole('button', { name: 'Agendar' }));
    expect(t.onde()).toBe('/admin/agendamentos/novo');
    expect(t.estado()).toEqual({ waitlist: { clienteId: 'cli', clienteNome: 'Ana Souza', servicoId: 's1' } });
  });
});

describe('clientes sumidas', () => {
  it('lista quem sumiu e troca o corte', async () => {
    const t = abrir('/admin/retornos?aba=sumidas');
    const c = await cartao('Carla Dias');
    expect(within(c).getByText('95 dias sem vir')).toBeInTheDocument();
    expect(within(c).queryByRole('button', { name: 'WhatsApp' })).not.toBeInTheDocument();
    expect(arg(sb.de('rpc:listar_clientes_sumidas')[0], 'rpc')).toEqual({ p_clinica: 'c1', p_dias: 60 });
    await t.user.click(screen.getByRole('button', { name: 'Há 180+ dias' }));
    await waitFor(() => expect(sb.de('rpc:listar_clientes_sumidas').some((x) => arg(x, 'rpc').p_dias === 180)).toBe(true));
  });

  it('envia pelo app', async () => {
    const t = abrir('/admin/retornos?aba=sumidas');
    await t.user.click(within(await cartao('Carla Dias')).getByRole('button', { name: 'Enviar pelo app' }));
    const modal = await screen.findByRole('dialog');
    expect(within(modal).getByText(/^Clínica Exemplo: oi, Carla! Sentimos sua falta\./)).toBeInTheDocument();
    await t.user.click(within(modal).getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(sb.de('rpc:contatar_cliente_retorno')).toHaveLength(1));
    expect(arg(sb.de('rpc:contatar_cliente_retorno')[0], 'rpc')).toMatchObject({ p_tipo: 'sumida', p_agendamento: 'ult9', p_canal: 'app' });
    expect(toast.success).toHaveBeenCalledWith('Mensagem enviada.');
  });
});

describe('aviso automático', () => {
  it('a admin muda a antecedência e salva', async () => {
    const t = abrir();
    await screen.findByText('Ana Souza');
    await t.user.click(screen.getAllByRole('button', { name: 'Aviso automático' })[0]);
    const modal = await screen.findByRole('dialog');
    expect(within(modal).getByRole('switch', { name: /WhatsApp/ })).toBeDisabled();
    await t.user.click(within(modal).getByRole('radio', { name: '14 dias antes' }));
    await t.user.click(within(modal).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(sb.de('retornos_config').some((c) => c.chamadas.some((x) => x.m === 'upsert'))).toBe(true));
    const up = sb.de('retornos_config').find((c) => c.chamadas.some((x) => x.m === 'upsert'));
    expect(arg(up, 'upsert')).toMatchObject({ clinica_id: 'c1', antecedencia_dias: 14, ativo: true });
  });

  it('a profissional só vê', async () => {
    admin = false;
    const t = abrir();
    await screen.findByText('Ana Souza');
    await t.user.click(screen.getAllByRole('button', { name: 'Aviso automático' })[0]);
    const modal = await screen.findByRole('dialog');
    expect(within(modal).queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
    expect(within(modal).getByRole('switch', { name: /Avisar automaticamente/ })).toBeDisabled();
  });
});
