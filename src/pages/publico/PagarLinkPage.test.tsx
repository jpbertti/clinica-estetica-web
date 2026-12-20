// Página pública do link de pagamento (14.3): sem login, pede o CPF, gera o
// Pix na tela ou abre o cartão no Asaas, traduz os erros da pagar-cobranca e
// mostra o pago, o vencido e o cancelado.
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import PagarLinkPage from './PagarLinkPage';

const TOKEN = '11111111-2222-3333-4444-555555555555';
let link: Record<string, unknown>;
let resposta: Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  link = {
    status: 'aberta',
    clinica: { nome: 'Clínica Exemplo', slug: 'clinica-exemplo', logo: null },
    primeiro_nome: 'Maria',
    validade: '2026-12-27',
    total: 120,
    observacoes: 'Obrigada pela visita!',
    aceita_pix: true,
    aceita_cartao: true,
    parcelas_max: 3,
    pagamento_online: true,
    pago_em: null,
    itens: [{ tipo: 'livre', nome: 'Taxa de avaliação', quantidade: 1, valor_unitario: 120, valor_total: 120 }],
  };
  resposta = { ok: true, status: 'pendente', transacaoId: 't1', pix: { payload: '000201PIXEXEMPLO', qrBase64: 'QUJD' } };
  sb.responder((c) => {
    if (c.alvo === 'rpc:cobranca_por_token') return { data: link };
    if (c.alvo === 'fn:pagar-cobranca') return { data: resposta };
    return undefined;
  });
});

const abrir = (token = TOKEN) => abrirTela(<PagarLinkPage />, { caminho: `/pagar/${token}`, rota: '/pagar/:token' });

describe('link de pagamento público', () => {
  it('mostra a clínica, os itens e gera o Pix com o CPF', async () => {
    const t = abrir();
    expect(await screen.findByRole('heading', { name: 'Olá, Maria' })).toBeInTheDocument();
    expect(screen.getByText('Taxa de avaliação')).toBeInTheDocument();
    expect(screen.getByText('Obrigada pela visita!')).toBeInTheDocument();
    await t.user.type(screen.getByLabelText('CPF de quem paga'), '52998224725');
    await t.user.click(screen.getByRole('button', { name: /^Pagar R\$\s120,00$/ }));
    await waitFor(() => expect(sb.de('fn:pagar-cobranca')).toHaveLength(1));
    expect(arg(sb.de('fn:pagar-cobranca')[0], 'invoke')).toEqual({
      body: { token: TOKEN, metodo: 'pix', parcelas: 1, cpf: '52998224725' },
    });
    expect(await screen.findByText('000201PIXEXEMPLO')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alterar forma de pagamento' })).toBeInTheDocument();
  });

  it('CPF errado não chama o servidor', async () => {
    const t = abrir();
    await t.user.type(await screen.findByLabelText('CPF de quem paga'), '11111111111');
    await t.user.click(screen.getByRole('button', { name: /^Pagar R\$\s120,00$/ }));
    expect(await screen.findByText('Confira o CPF.')).toBeInTheDocument();
    expect(sb.de('fn:pagar-cobranca')).toHaveLength(0);
  });

  it('cartão em 3x abre a página do Asaas', async () => {
    const abrirJanela = vi.spyOn(window, 'open').mockReturnValue(null);
    resposta = { ok: true, status: 'pendente', transacaoId: 't2', linkPagamento: 'https://sandbox.asaas.com/i/abc' };
    const t = abrir();
    await t.user.click(await screen.findByRole('tab', { name: 'Cartão' }));
    await t.user.type(screen.getByLabelText('CPF de quem paga'), '52998224725');
    await t.user.selectOptions(screen.getByLabelText('Parcelas'), '3');
    await t.user.click(screen.getByRole('button', { name: /^Pagar R\$\s120,00$/ }));
    await waitFor(() => expect(abrirJanela).toHaveBeenCalledWith('https://sandbox.asaas.com/i/abc', '_blank', 'noopener,noreferrer'));
    expect(arg(sb.de('fn:pagar-cobranca')[0], 'invoke').body).toMatchObject({ metodo: 'cartao_credito', parcelas: 3 });
    expect(screen.getByRole('button', { name: 'Abrir página de pagamento' })).toBeInTheDocument();
    abrirJanela.mockRestore();
  });

  it('erro do servidor vira texto para a pessoa', async () => {
    resposta = { ok: false, code: 'too_many_attempts' };
    const t = abrir();
    await t.user.type(await screen.findByLabelText('CPF de quem paga'), '52998224725');
    await t.user.click(screen.getByRole('button', { name: /^Pagar R\$\s120,00$/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Muitas tentativas. Espere um pouco e tente de novo.');
  });

  it('pago: só a confirmação, sem pagar de novo', async () => {
    link = { ...link, status: 'paga', pago_em: '2026-12-20T12:00:00Z' };
    abrir();
    expect(await screen.findByText('Pagamento confirmado')).toBeInTheDocument();
    expect(screen.queryByLabelText('CPF de quem paga')).not.toBeInTheDocument();
  });

  it('vencido e sem pagamento online: explica', async () => {
    link = { ...link, status: 'vencida' };
    abrir();
    expect(await screen.findByText('Este link venceu. Peça um novo à clínica.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Pagar/ })).not.toBeInTheDocument();
  });

  it('token estranho ou link que não existe', async () => {
    abrir('nao-e-token');
    expect(await screen.findByText('Este link de pagamento não é válido.')).toBeInTheDocument();
    expect(sb.de('rpc:cobranca_por_token')).toHaveLength(0);
  });
});
