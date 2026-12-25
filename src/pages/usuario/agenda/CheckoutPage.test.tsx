// Fase 3, item 3.4: checkout do agendamento. Pix com QR e espera da
// confirmação, cartão pela página do Asaas, sinal, recompensa de fidelidade
// (desfeita se a cobrança falha) e clínica sem pagamento online.
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
const pag = vi.hoisted(() => ({
  getConfigPublica: vi.fn(),
  processPayment: vi.fn(),
  pixPendente: vi.fn(),
  cartaoPendente: vi.fn(),
  getTransacaoStatus: vi.fn(),
  cancelarCobranca: vi.fn(),
}));
vi.mock('@/repositories/pagamentos', () => ({ pagamentosRepo: pag }));
const fid = vi.hoisted(() => ({ listRedeemable: vi.fn(), resgatar: vi.fn(), desfazerResgate: vi.fn() }));
vi.mock('@/repositories/fidelidade', () => ({ fidelidadeRepo: fid }));

const perfil = vi.hoisted(() => ({ setCpf: vi.fn(async () => undefined) }));
vi.mock('@/repositories/perfil', () => ({ perfilRepo: perfil }));

import { useAuth } from '@/stores/auth';
import CheckoutPage from './CheckoutPage';

const CFG = { ativo: true, provedor: 'asaas', aceitaPix: true, aceitaCartao: true, permiteSinal: true, percentualSinal: 30 };
const RESERVA = { serviceId: 's1', serviceName: 'Limpeza de pele', priceValue: 200 };
const DEZ_REAIS = { id: 'r1', titulo: 'R$ 50 de crédito', tipo: 'credito_reais', valor: 50, pontosCusto: 100, servicoId: null };

let intervalos: Array<() => void>;
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  useAuth.setState({ userId: 'cl1' } as never);
  pag.pixPendente.mockResolvedValue(null);
  pag.cartaoPendente.mockResolvedValue(null);
  fid.listRedeemable.mockResolvedValue({ rewards: [], saldo: 0 });
  // A espera da confirmação é um setInterval de 4 s: o teste dispara na mão.
  intervalos = [];
  const real = globalThis.setInterval;
  vi.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms?: number) => {
    if (ms === 4000) {
      intervalos.push(fn);
      return 0 as never;
    }
    return real(fn, ms);
  }) as typeof setInterval);
  window.open = vi.fn() as never;
});
afterEach(() => vi.restoreAllMocks());

const abrir = (state: Record<string, unknown> = {}) =>
  abrirTela(<CheckoutPage />, {
    caminho: '/c/bella/checkout',
    state: { bookingData: RESERVA, appointmentId: 'ag1', clinicaId: 'c1', payCfg: CFG, ...state },
  });
const pagar = (t: ReturnType<typeof abrirTela>) => t.user.click(screen.getByRole('button', { name: 'Pagar agora' }));
const total = () => screen.getByText('Total a pagar').parentElement!.textContent!.replace(/\s/g, ' ');

describe('checkout', () => {
  it('sem agendamento no estado: avisa em vez de abrir a tela', () => {
    abrirTela(<CheckoutPage />, { state: {} });
    expect(screen.getByText('Dados do checkout não encontrados.')).toBeInTheDocument();
  });

  it('Pix: mostra o código e, quando o banco confirma, vai para o sucesso', async () => {
    pag.processPayment.mockResolvedValue({ ok: true, status: 'pendente', transacaoId: 'tx1', pix: { payload: 'PIX-COPIA-E-COLA', qrBase64: 'qr' } });
    pag.getTransacaoStatus.mockResolvedValue('confirmado');
    const t = abrir();
    await pagar(t);
    expect(pag.processPayment).toHaveBeenCalledWith({ appointmentId: 'ag1', metodo: 'pix', tipo: 'total', parcelas: 1 });
    expect(await screen.findByText('PIX-COPIA-E-COLA')).toBeInTheDocument();
    expect(t.onde()).toBeNull();
    intervalos[0]();
    await waitFor(() => expect(t.onde()).toBe('/sucesso-agendamento'));
    expect(t.estado()).toEqual({ paid: true, sinal: false });
    expect(pag.getTransacaoStatus).toHaveBeenCalledWith('tx1');
  });

  it('Pix que falhou: some o QR e avisa', async () => {
    pag.processPayment.mockResolvedValue({ ok: true, status: 'pendente', transacaoId: 'tx1', pix: { payload: 'PIX-1', qrBase64: 'qr' } });
    pag.getTransacaoStatus.mockResolvedValue('falhou');
    const t = abrir();
    await pagar(t);
    await screen.findByText('PIX-1');
    intervalos[0]();
    await waitFor(() => expect(screen.queryByText('PIX-1')).toBeNull());
    expect(toast.error).toHaveBeenCalledWith('Erro ao processar o pagamento.');
  });

  it('voltou à tela com um Pix de hoje: mostra o mesmo código', async () => {
    pag.pixPendente.mockResolvedValue({ transacaoId: 'tx9', tipo: 'total', payload: 'PIX-DE-ANTES', qrBase64: 'qr' });
    abrir();
    expect(await screen.findByText('PIX-DE-ANTES')).toBeInTheDocument();
  });

  it('sinal: cobra só a porcentagem da clínica', async () => {
    pag.processPayment.mockResolvedValue({ ok: true, status: 'confirmado' });
    const t = abrir();
    expect(total()).toContain('200,00');
    await t.user.click(screen.getByRole('radio', { name: /Sinal/ }));
    expect(total()).toContain('60,00');
    await pagar(t);
    expect(pag.processPayment).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'sinal' }));
    await waitFor(() => expect(t.onde()).toBe('/sucesso-agendamento'));
    expect(t.estado()).toEqual({ paid: false, sinal: true });
  });

  it('cartão: abre a página do Asaas e espera a confirmação', async () => {
    pag.processPayment.mockResolvedValue({ ok: true, status: 'pendente', transacaoId: 'tx2', linkPagamento: 'https://sandbox.asaas.com/i/abc' });
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: /Cartão/ }));
    await t.user.selectOptions(screen.getByRole('combobox'), '3');
    await pagar(t);
    expect(pag.processPayment).toHaveBeenCalledWith({ appointmentId: 'ag1', metodo: 'cartao_credito', tipo: 'total', parcelas: 3 });
    expect(window.open).toHaveBeenCalledWith('https://sandbox.asaas.com/i/abc', '_blank', 'noopener,noreferrer');
    expect(await screen.findByRole('button', { name: /Abrir página de pagamento/ })).toBeInTheDocument();
  });

  it('Pix gerado: só o Pix na tela; ir e voltar de aba antes de gerar não chama o servidor', async () => {
    pag.processPayment.mockResolvedValue({ ok: true, status: 'pendente', transacaoId: 'tx1', pix: { payload: 'PIX-1', qrBase64: 'qr' } });
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: /Cartão/ }));
    await t.user.click(screen.getByRole('tab', { name: /Pix/ }));
    expect(pag.processPayment).not.toHaveBeenCalled();
    await pagar(t);
    await screen.findByText('PIX-1');
    expect(screen.queryByRole('tab', { name: /Cartão/ })).toBeNull();
    expect(screen.queryByRole('radio', { name: /Sinal/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pagar agora' })).toBeNull();
    expect(pag.processPayment).toHaveBeenCalledTimes(1);
  });

  it('alterar a forma de pagamento: cancela a cobrança e volta à escolha', async () => {
    pag.processPayment.mockResolvedValue({ ok: true, status: 'pendente', transacaoId: 'tx1', pix: { payload: 'PIX-1', qrBase64: 'qr' } });
    pag.cancelarCobranca.mockResolvedValue({ ok: true, cancelada: true });
    const t = abrir();
    await pagar(t);
    await screen.findByText('PIX-1');
    await t.user.click(screen.getByRole('button', { name: 'Alterar forma de pagamento' }));
    expect(pag.cancelarCobranca).toHaveBeenCalledWith('tx1');
    await waitFor(() => expect(screen.queryByText('PIX-1')).toBeNull());
    expect(screen.getByRole('tab', { name: /Cartão/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pagar agora' })).toBeInTheDocument();
  });

  it('alterar a forma de um cartão já pago: não cancela e mantém a tela', async () => {
    pag.cartaoPendente.mockResolvedValue({ transacaoId: 'tx2', tipo: 'total', parcelas: 1, link: 'https://sandbox.asaas.com/i/abc' });
    pag.cancelarCobranca.mockResolvedValue({ ok: false, code: 'payment_in_progress', message: 'Já recebemos este pagamento. A confirmação chega em instantes.' });
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Alterar forma de pagamento' }));
    expect(pag.cancelarCobranca).toHaveBeenCalledWith('tx2');
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: /Abrir página de pagamento/ })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Pix/ })).toBeNull();
  });

  it('cartão com link fora do Asaas: não abre e avisa', async () => {
    pag.processPayment.mockResolvedValue({ ok: true, status: 'pendente', transacaoId: 'tx2', linkPagamento: 'https://golpe.com/pagar' });
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: /Cartão/ }));
    await pagar(t);
    expect(window.open).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Erro ao processar o pagamento.');
  });

  it('recompensa: desconta do total e é desfeita se a cobrança falhar', async () => {
    fid.listRedeemable.mockResolvedValue({ rewards: [DEZ_REAIS], saldo: 150 });
    pag.processPayment.mockResolvedValue({ ok: false, code: 'card_refused', message: 'Pagamento recusado.' });
    const t = abrir();
    await t.user.selectOptions(await screen.findByLabelText('Recompensa de fidelidade'), 'r1');
    expect(total()).toContain('150,00');
    await pagar(t);
    expect(fid.resgatar).toHaveBeenCalledWith('c1', 'cl1', 'r1', 'ag1');
    await waitFor(() => expect(fid.desfazerResgate).toHaveBeenCalledWith('ag1'));
    expect(t.onde()).toBeNull();
  });

  it('sem CPF no cadastro: pede o CPF, salva e tenta de novo', async () => {
    pag.processPayment
      .mockResolvedValueOnce({ ok: false, code: 'cpf_required' })
      .mockResolvedValueOnce({ ok: true, status: 'confirmado' });
    const t = abrir();
    await pagar(t);
    const campo = await screen.findByLabelText('CPF');
    expect(toast.error).not.toHaveBeenCalled();
    await t.user.type(campo, '52998224725');
    await t.user.click(screen.getByRole('button', { name: 'Próximo' }));
    await waitFor(() => expect(t.onde()).toBe('/sucesso-agendamento'));
    expect(perfil.setCpf).toHaveBeenCalledWith('cl1', '529.982.247-25');
    expect(pag.processPayment).toHaveBeenCalledTimes(2);
  });

  it('serviço grátis de outro serviço não aparece entre as recompensas', async () => {
    fid.listRedeemable.mockResolvedValue({
      rewards: [DEZ_REAIS, { ...DEZ_REAIS, id: 'r2', tipo: 'servico_gratis', servicoId: 'outro', titulo: 'Massagem grátis' }],
      saldo: 500,
    });
    abrir();
    await screen.findByLabelText('Recompensa de fidelidade');
    expect(screen.queryByRole('option', { name: /Massagem grátis/ })).toBeNull();
    expect(screen.getByRole('option', { name: /R\$ 50 de crédito/ })).toBeInTheDocument();
  });

  it('clínica sem pagamento online: avisa e segue com o pagamento no atendimento', async () => {
    const t = abrir({ payCfg: { ...CFG, ativo: false } });
    await t.user.click(screen.getByRole('button', { name: /Já paguei|Pagar agora/ }));
    expect(pag.processPayment).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Pagamento online indisponível nesta clínica. Você pode pagar no atendimento.');
    expect(t.onde()).toBe('/sucesso-agendamento');
    expect(t.estado()).toEqual({ paid: false, sinal: false });
  });
});

describe('checkout da reserva: só sai pagando', () => {
  it('sem botão de voltar na reserva; no pagar depois (fora da reserva) ele continua', async () => {
    abrir();
    expect(await screen.findByRole('button', { name: 'Pagar agora' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeInTheDocument();
  });

  it('pagar depois pelo agendamento mantém o voltar', async () => {
    abrirTela(<CheckoutPage />, {
      caminho: '/checkout',
      state: { bookingData: RESERVA, appointmentId: 'ag1', clinicaId: 'c1', payCfg: CFG, successTo: '/agenda' },
    });
    expect(await screen.findByRole('button', { name: 'Pagar agora' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeInTheDocument();
  });

  it('prefiro pagar na clínica: termina sem cobrar', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Prefiro pagar na clínica' }));
    expect(t.onde()).toBe('/c/bella/sucesso-agendamento');
    expect(pag.processPayment).not.toHaveBeenCalled();
    expect(pag.cancelarCobranca).not.toHaveBeenCalled();
  });

  it('prefiro pagar na clínica com um Pix gerado: cancela o Pix antes', async () => {
    pag.processPayment.mockResolvedValue({ ok: true, status: 'pendente', transacaoId: 'tx1', pix: { payload: 'PIX-COPIA-E-COLA', qrBase64: 'qr' } });
    pag.cancelarCobranca.mockResolvedValue({ ok: true });
    const t = abrir();
    await pagar(t);
    await screen.findByText('PIX-COPIA-E-COLA');
    await t.user.click(screen.getByRole('button', { name: 'Prefiro pagar na clínica' }));
    expect(pag.cancelarCobranca).toHaveBeenCalledWith('tx1');
    await waitFor(() => expect(t.onde()).toBe('/c/bella/sucesso-agendamento'));
  });

  it('pagar depois pelo agendamento não mostra o pagar na clínica', async () => {
    abrirTela(<CheckoutPage />, {
      caminho: '/checkout',
      state: { bookingData: RESERVA, appointmentId: 'ag1', clinicaId: 'c1', payCfg: CFG, successTo: '/agenda' },
    });
    expect(await screen.findByRole('button', { name: 'Pagar agora' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Prefiro pagar na clínica' })).not.toBeInTheDocument();
  });

  it('ao atualizar a página (sem o estado da rota), volta com os dados do agendamento', async () => {
    const primeira = abrir();
    expect(await screen.findByRole('button', { name: 'Pagar agora' })).toBeInTheDocument();
    primeira.unmount();
    const depois = abrirTela(<CheckoutPage />, { caminho: '/c/bella/checkout' });
    expect(await screen.findByRole('button', { name: 'Pagar agora' })).toBeInTheDocument();
    expect(total()).toContain('200,00');
    pag.processPayment.mockResolvedValue({ ok: true, status: 'confirmado' });
    await pagar(depois);
    expect(pag.processPayment).toHaveBeenCalledWith(expect.objectContaining({ appointmentId: 'ag1' }));
  });
});

describe('checkout do pacote (pagamento online do pacote)', () => {
  const SESSOES = { pacote: { id: 'pk1' }, contratoId: 'ct1', sessaoNumero: 1, doFluxo: true, pagouOnline: true };
  const abrirPacote = () =>
    abrirTela(<CheckoutPage />, {
      caminho: '/c/bella/checkout',
      state: {
        bookingData: { serviceName: 'Pacote Glow', priceValue: 600 },
        contratoId: 'ct1',
        clinicaId: 'c1',
        payCfg: CFG,
        successTo: '/c/bella/pacote-sessao-selecao',
        successState: SESSOES,
      },
    });

  it('cobra o contrato inteiro: sem sinal, sem recompensa e sem agendamento no pedido', async () => {
    pag.processPayment.mockResolvedValue({ ok: true, status: 'pendente', transacaoId: 'tx9', pix: { payload: 'PIX-PACOTE', qrBase64: 'qr' } });
    const t = abrirPacote();
    expect(screen.queryByText('Sinal (30%)')).not.toBeInTheDocument();
    expect(fid.listRedeemable).not.toHaveBeenCalled();
    expect(total()).toContain('600,00');
    await pagar(t);
    expect(pag.processPayment).toHaveBeenCalledWith({ contratoId: 'ct1', metodo: 'pix', tipo: 'total', parcelas: 1 });
    expect(await screen.findByText('PIX-PACOTE')).toBeInTheDocument();
  });

  it('confirmado: "Pacote pago!" e segue para agendar as sessões com o pacote', async () => {
    pag.processPayment.mockResolvedValue({ ok: true, status: 'pendente', transacaoId: 'tx9', pix: { payload: 'PIX-PACOTE', qrBase64: 'qr' } });
    pag.getTransacaoStatus.mockResolvedValue('confirmado');
    const t = abrirPacote();
    await pagar(t);
    await screen.findByText('PIX-PACOTE');
    intervalos[0]();
    await waitFor(() => expect(t.onde()).toBe('/c/bella/pacote-sessao-selecao'));
    expect(t.estado()).toEqual(SESSOES);
    expect(toast.success).toHaveBeenCalledWith('Pacote pago!');
  });

  it('volta à tela com um Pix de hoje do pacote: mostra o mesmo código', async () => {
    pag.pixPendente.mockResolvedValue({ transacaoId: 'tx9', tipo: 'total', payload: 'PIX-DE-HOJE', qrBase64: 'qr' });
    abrirPacote();
    expect(await screen.findByText('PIX-DE-HOJE')).toBeInTheDocument();
    expect(pag.pixPendente).toHaveBeenCalledWith('ct1', 'pacote_contratado_id');
  });
});

describe('checkout do orçamento (pagamento online do orçamento)', () => {
  const abrirOrcamento = (sinal: number | null = 40) =>
    abrirTela(<CheckoutPage />, {
      caminho: '/checkout',
      state: {
        bookingData: { serviceName: 'Orçamento da Clínica Exemplo', priceValue: 1000 },
        orcamentoId: 'orc1',
        orcamentoSinalPct: sinal,
        clinicaId: 'c1',
        payCfg: CFG,
        successTo: '/orcamento/tok1',
      },
    });

  it('sinal do próprio orçamento (não o da clínica) e sem recompensa', async () => {
    pag.processPayment.mockResolvedValue({ ok: true, status: 'confirmado' });
    const t = abrirOrcamento();
    expect(fid.listRedeemable).not.toHaveBeenCalled();
    expect(total()).toContain('1.000,00');
    await t.user.click(screen.getByRole('radio', { name: /Sinal \(40%\)/ }));
    expect(total()).toContain('400,00');
    await pagar(t);
    expect(pag.processPayment).toHaveBeenCalledWith({ orcamentoId: 'orc1', metodo: 'pix', tipo: 'sinal', parcelas: 1 });
    await waitFor(() => expect(t.onde()).toBe('/orcamento/tok1'));
    expect(toast.success).toHaveBeenCalledWith('Pagamento do orçamento confirmado!');
  });

  it('orçamento sem sinal: só o total', async () => {
    pag.processPayment.mockResolvedValue({ ok: true, status: 'confirmado' });
    const t = abrirOrcamento(null);
    expect(screen.queryByRole('radio', { name: /Sinal/ })).not.toBeInTheDocument();
    await pagar(t);
    expect(pag.processPayment).toHaveBeenCalledWith({ orcamentoId: 'orc1', metodo: 'pix', tipo: 'total', parcelas: 1 });
  });

  it('volta à tela com um Pix de hoje do orçamento: mostra o mesmo código', async () => {
    pag.pixPendente.mockResolvedValue({ transacaoId: 'tx7', tipo: 'sinal', payload: 'PIX-ORCAMENTO', qrBase64: 'qr' });
    abrirOrcamento();
    expect(await screen.findByText('PIX-ORCAMENTO')).toBeInTheDocument();
    expect(pag.pixPendente).toHaveBeenCalledWith('orc1', 'orcamento_id');
  });
});
