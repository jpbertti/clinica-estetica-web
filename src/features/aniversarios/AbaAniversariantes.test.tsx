// Aba "Aniversariantes" (12.3): a lista do período, mandar os parabéns pelo app
// ou pelo WhatsApp (o servidor cria o cupom) e o presente de aniversário (só o
// admin grava).
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { hojeLocal } from '@/features/aniversarios/nascimento';
import { AbaAniversariantes } from './AbaAniversariantes';

const hoje = hojeLocal();

const linha = (extra: Record<string, unknown> = {}) => ({
  cliente_id: 'cli1',
  nome: 'Ana Lima',
  telefone: '11999990000',
  avatar_url: null,
  data_nascimento: `1990-${hoje.slice(5)}`,
  aniversario: hoje,
  idade: Number(hoje.slice(0, 4)) - 1990,
  ultima_visita: null,
  recebe_app: true,
  tem_email: true,
  whatsapp_em: null,
  app_em: null,
  cupom_codigo: null,
  ...extra,
});

let lista: unknown[];
const abrirJanela = vi.spyOn(window, 'open').mockImplementation(() => null);

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  lista = [linha()];
  sb.responder((c) => {
    if (c.alvo === 'rpc:aniversariantes') return { data: lista };
    if (c.alvo === 'rpc:aniversariantes_sem_data') return { data: 2 };
    if (c.alvo === 'aniversarios_config') return { data: null };
    if (c.alvo === 'rpc:enviar_parabens') {
      const canal = arg(c, 'rpc').p_canal;
      return {
        data: {
          envio_id: 'e1',
          canal,
          aniversario: hoje,
          idade: 36,
          codigo: 'ANIVERANA7KX',
          tipo: 'percentual',
          valor: 10,
          validade: '2027-01-19',
          email: true,
          link: '/c/bela?cupom=ANIVERANA7KX',
          texto: 'Feliz aniversário, Ana! Use o código ANIVERANA7KX: {{link}}',
        },
      };
    }
    return undefined;
  });
});

afterEach(() => abrirJanela.mockClear());

function abrir(isAdmin = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AbaAniversariantes clinicaId="c1" base="/admin" isAdmin={isAdmin} />
    </QueryClientProvider>,
  );
}

describe('aba aniversariantes', () => {
  it('lista quem faz aniversário, avisa quem está sem data e resume o presente', async () => {
    abrir();
    expect(await screen.findByText('Ana Lima')).toBeInTheDocument();
    expect(screen.getByText(/Faz \d+ anos hoje/)).toBeInTheDocument();
    expect(screen.getByText('Ainda não veio')).toBeInTheDocument();
    expect(screen.getByText(/2 clientes ainda não têm data de nascimento/)).toBeInTheDocument();
    expect(screen.getByText('Presente de aniversário: 10% de desconto, vale 30 dias.')).toBeInTheDocument();
    // Começa nos próximos 7 dias.
    const consulta = arg(sb.de('rpc:aniversariantes')[0], 'rpc');
    expect(consulta.p_de).toBe(hoje);
  });

  it('troca o período', async () => {
    const t = abrir();
    await screen.findByText('Ana Lima');
    lista = [];
    await t.user.click(screen.getByRole('button', { name: 'Este mês' }));
    expect(await screen.findByText('Ninguém faz aniversário neste período')).toBeInTheDocument();
    const ultima = arg(sb.de('rpc:aniversariantes').at(-1), 'rpc');
    expect(ultima.p_de).toBe(`${hoje.slice(0, 7)}-01`);
  });

  it('manda os parabéns pelo app', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Mandar parabéns' }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText('Ela ganha 10% de desconto, que vale 30 dias.')).toBeInTheDocument();
    expect(within(dialogo).getByText('Pelo app, ela recebe uma notificação e um e-mail.')).toBeInTheDocument();
    await t.user.click(within(dialogo).getByRole('button', { name: 'Pelo app' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Parabéns enviados pelo app e por e-mail.'));
    expect(arg(sb.de('rpc:enviar_parabens')[0], 'rpc')).toEqual({ p_clinica: 'c1', p_cliente: 'cli1', p_canal: 'app' });
  });

  it('pelo WhatsApp: mostra o texto com o link e abre a conversa', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Mandar parabéns' }));
    await t.user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Pelo WhatsApp' }));
    const caixa = (await screen.findByRole('textbox')) as HTMLTextAreaElement;
    expect(caixa.value).toBe(`Feliz aniversário, Ana! Use o código ANIVERANA7KX: ${window.location.origin}/c/bela?cupom=ANIVERANA7KX`);
    await t.user.click(screen.getByRole('button', { name: /WhatsApp/ }));
    expect(abrirJanela).toHaveBeenCalledTimes(1);
    expect(String(abrirJanela.mock.calls[0][0])).toContain('5511999990000');
  });

  it('já enviado pelo app: não oferece o app de novo', async () => {
    lista = [linha({ app_em: `${hoje}T10:00:00Z`, cupom_codigo: 'ANIVERANA7KX' })];
    const t = abrir();
    expect(await screen.findByText('Cupom ANIVERANA7KX')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Ver parabéns' }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText('O cupom ANIVERANA7KX já foi criado para ela neste ano.')).toBeInTheDocument();
    expect(within(dialogo).queryByRole('button', { name: 'Pelo app' })).not.toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Pelo WhatsApp' })).toBeInTheDocument();
  });

  it('o admin muda o presente e salva', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Presente de aniversário' }));
    const dialogo = await screen.findByRole('dialog');
    const valor = within(dialogo).getByLabelText('Desconto (%)');
    await t.user.clear(valor);
    await t.user.type(valor, '150');
    expect(within(dialogo).getByText('Confira o valor do desconto (porcentagem até 100).')).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Salvar' })).toBeDisabled();
    await t.user.clear(valor);
    await t.user.type(valor, '15');
    await t.user.click(within(dialogo).getByRole('radio', { name: '60 dias' }));
    await t.user.click(within(dialogo).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Presente de aniversário salvo.'));
    const gravado = arg(sb.de('aniversarios_config').find((c) => c.chamadas.some((x) => x.m === 'upsert')), 'upsert');
    expect(gravado).toMatchObject({ clinica_id: 'c1', presente_ativo: true, presente_valor: 15, presente_dias: 60 });
  });

  it('quem não é admin só vê o presente', async () => {
    const t = abrir(false);
    await t.user.click(await screen.findByRole('button', { name: 'Presente de aniversário' }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText('Só o administrador da clínica pode mudar o presente.')).toBeInTheDocument();
    expect(within(dialogo).queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
    expect(within(dialogo).getByRole('switch')).toBeDisabled();
  });
});
