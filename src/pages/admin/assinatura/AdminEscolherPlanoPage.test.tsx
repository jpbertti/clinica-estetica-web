// Auditoria 12/2026, P-16: escolher e trocar de plano. O servidor decide o valor
// e quando vale; a tela só mostra o que ele responde.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { abrirTela } from '@/test/tela';

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const repo = vi.hoisted(() => ({
  getByClinica: vi.fn(), listAtivos: vi.fn(), listPrecosCiclo: vi.fn(), listFaturas: vi.fn(), getTrocaPendente: vi.fn(),
  previewChange: vi.fn(), changePlan: vi.fn(), changePaymentMethod: vi.fn(), createSubscription: vi.fn(),
}));
vi.mock('@/repositories/subscriptions', () => ({ subscriptionsRepo: repo }));
const cupons = vi.hoisted(() => ({ validar: vi.fn() }));
vi.mock('@/repositories/coupons', () => ({ couponsRepo: cupons }));

import { useAuth } from '@/stores/auth';
import AdminEscolherPlanoPage from './AdminEscolherPlanoPage';

const plano = (id: string, nome: string, precoMensal: number) => ({
  id, nome, descricao: null, precoMensal, precoOriginal: null, maxProfissionais: null, maxAdmins: null, maxClientesAtivos: null, recursos: [], ordem: 1, ativo: true,
});
const planos = [plano('st', 'Starter', 100), plano('pro', 'Pro', 200)];
const precos = planos.flatMap((p) => (['mensal', 'semestral', 'anual'] as const).map((ciclo) => ({ planoId: p.id, ciclo, precoMensal: p.precoMensal, precoMensalOriginal: null })));
const assinatura = (extra: object) => ({
  id: 'a1', clinicaId: 'cl1', planoId: 'st', planoNome: 'Starter', status: 'ativa', ciclo: 'mensal', formaPagamento: 'pix', trialAte: null,
  dataInicio: null, proximoVencimento: '2027-01-10T12:00:00Z', bloqueioEm: null, valorPagoUltimo: 100, cardBrand: null, cardLast4: null, cardExp: null, ...extra,
});
const teste = () => assinatura({ status: 'trial', ciclo: null, formaPagamento: null, trialAte: new Date(Date.now() + 10 * 86_400_000).toISOString() });

const abrir = (state?: unknown) =>
  abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminEscolherPlanoPage />
    </QueryClientProvider>,
    { caminho: '/admin/assinatura/plano', state },
  );
const botao = (name: string | RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  [...Object.values(repo), cupons.validar].forEach((f) => f.mockReset());
  vi.clearAllMocks();
  window.scrollTo = vi.fn() as never;
  useAuth.setState({ clinicaAtivaId: 'cl1', userTipo: 'admin' });
  repo.listAtivos.mockResolvedValue(planos);
  repo.listPrecosCiclo.mockResolvedValue(precos);
  repo.listFaturas.mockResolvedValue([]);
  repo.getTrocaPendente.mockResolvedValue(null);
});

describe('quem já paga e troca de plano', () => {
  beforeEach(() => repo.getByClinica.mockResolvedValue(assinatura({})));

  it('o plano atual não passa: pede outro plano ou ciclo', async () => {
    const { user } = abrir();
    await screen.findByRole('radio', { name: /Starter/ });
    await user.click(botao('Continuar'));
    expect(screen.getByRole('alert')).toHaveTextContent('Esse já é o seu plano');
    expect(repo.previewChange).not.toHaveBeenCalled();
  });

  it('subir de plano mostra a diferença do servidor e termina em "Falta pagar a diferença", não em plano trocado', async () => {
    repo.previewChange.mockResolvedValue({ ok: true, tipo: 'upgrade', diferenca: 57.3, ate: '2027-01-10T12:00:00Z' });
    repo.changePlan.mockResolvedValue({ ok: true, tipo: 'upgrade', diferenca: 57.3, fatura: { url: 'https://www.asaas.com/i/1', vencimento: '2026-12-28' } });
    const { user } = abrir();
    await user.click(await screen.findByRole('radio', { name: /Pro/ }));
    await user.click(botao('Continuar'));
    expect((await screen.findAllByText(/57,30/)).length).toBeGreaterThan(0);
    await user.click(botao('Confirmar troca'));
    expect(await screen.findByText('Falta pagar a diferença')).toBeInTheDocument();
    expect(screen.queryByText('Plano trocado!')).toBeNull();
    expect(repo.changePlan).toHaveBeenCalledWith('cl1', 'pro', 'mensal');
    expect(repo.createSubscription).not.toHaveBeenCalled();
  });

  it('se o servidor não deixa trocar, a confirmação fica travada com o motivo na tela', async () => {
    repo.previewChange.mockResolvedValue({ ok: false, message: 'Pague a fatura vencida antes de trocar.' });
    const { user } = abrir();
    await user.click(await screen.findByRole('radio', { name: /Pro/ }));
    await user.click(botao('Continuar'));
    expect(await screen.findByText('Pague a fatura vencida antes de trocar.')).toBeInTheDocument();
    expect(botao('Confirmar troca')).toBeDisabled();
  });

  it('mudar só a forma de pagamento não troca o plano nem cobra de novo', async () => {
    repo.changePaymentMethod.mockResolvedValue({ ok: true });
    const { user } = abrir({ inicio: 'pagamento' });
    await user.click(await screen.findByRole('radio', { name: /Boleto/ }));
    await user.click(botao('Continuar'));
    await user.click(botao('Mudar forma de pagamento'));
    expect(await screen.findByText('Forma de pagamento alterada')).toBeInTheDocument();
    expect(repo.changePaymentMethod).toHaveBeenCalledWith('cl1', 'boleto');
    expect(repo.changePlan).not.toHaveBeenCalled();
    expect(repo.createSubscription).not.toHaveBeenCalled();
  });
});

describe('quem está no teste e assina', () => {
  beforeEach(() => repo.getByClinica.mockResolvedValue(teste()));

  async function ateRevisao() {
    const t = abrir();
    await t.user.click(await screen.findByRole('radio', { name: /Pro/ }));
    await t.user.click(botao('Continuar'));
    await t.user.click(screen.getByRole('radio', { name: /Pix/ }));
    await t.user.type(screen.getByRole('textbox', { name: /CPF/ }), '52998224725');
    await t.user.click(botao('Continuar'));
    return t;
  }

  it('sem CPF ou CNPJ não segue', async () => {
    const { user } = abrir();
    await user.click(await screen.findByRole('radio', { name: /Pro/ }));
    await user.click(botao('Continuar'));
    await user.click(botao('Continuar'));
    expect(screen.getByRole('alert')).toHaveTextContent('Informe um CPF ou CNPJ válido.');
  });

  it('Pix: manda os dados certos e mostra a fatura para pagar, sem dizer que já pagou', async () => {
    repo.createSubscription.mockResolvedValue({ ok: true, fatura: { valor: 2400, vencimento: '2027-01-05', pixPayload: '000201', url: null } });
    const { user } = await ateRevisao();
    await user.click(botao('Gerar Pix'));
    expect(await screen.findByText('Fatura gerada')).toBeInTheDocument();
    expect(botao('Pagar agora')).toBeInTheDocument();
    expect(repo.createSubscription).toHaveBeenCalledWith({
      clinicaId: 'cl1', planoId: 'pro', ciclo: 'anual', forma: 'pix', cpfCnpj: '52998224725', parcelas: 1, cupom: undefined,
    });
  });

  it('cupom digitado e recusado: não assina sem o desconto', async () => {
    cupons.validar.mockResolvedValue({ ok: false, motivo: 'invalido' });
    const { user } = await ateRevisao();
    await user.type(screen.getByRole('textbox', { name: /Cupom/ }), 'nada10');
    await user.click(botao('Gerar Pix'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Confira o cupom: corrija ou apague antes de assinar.'));
    expect(cupons.validar).toHaveBeenCalledWith('NADA10', 'pro', 'anual');
    expect(repo.createSubscription).not.toHaveBeenCalled();
    expect(await screen.findByText('Cupom inválido ou expirado.')).toBeInTheDocument();
  });

  it('erro do servidor fica na revisão, com aviso', async () => {
    repo.createSubscription.mockResolvedValue({ ok: false, message: 'O Asaas não respondeu.' });
    const { user } = await ateRevisao();
    await user.click(botao('Gerar Pix'));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.queryByText('Fatura gerada')).toBeNull();
    expect(botao('Gerar Pix')).toBeEnabled();
  });
});

describe('parcelas no cartão (T-54)', () => {
  const anualNoCartao = async (a: object) => {
    repo.getByClinica.mockResolvedValue(a);
    const { user } = abrir();
    await user.click(await screen.findByRole('radio', { name: /Pro/ }));
    await user.click(screen.getByText('Anual'));
    await user.click(botao('Continuar'));
    await user.click(await screen.findByRole('radio', { name: /Cartão/ }));
    return user;
  };

  it('no teste grátis não oferece parcelas: nada é cobrado agora', async () => {
    await anualNoCartao(teste());
    expect(screen.queryByLabelText('Parcelamento')).not.toBeInTheDocument();
  });

  it('com o teste vencido oferece', async () => {
    await anualNoCartao({ ...teste(), trialAte: '2026-01-01T12:00:00Z' });
    expect(await screen.findByLabelText('Parcelamento')).toBeInTheDocument();
  });
});
