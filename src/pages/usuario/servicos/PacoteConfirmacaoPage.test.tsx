// Pagamento online do pacote (Etapa 6, item 3, PR B): a cliente escolhe
// pagar online ou na clínica ao contratar. Online vai para o pagamento com o
// contrato; na clínica segue direto para agendar as sessões.
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const repos = vi.hoisted(() => ({
  hire: vi.fn(),
  listByPackage: vi.fn(),
  getConfigPublica: vi.fn(),
  getCpf: vi.fn(),
}));
vi.mock('@/repositories/packages', () => ({ packagesRepo: { hire: repos.hire } }));
vi.mock('@/repositories/professionals', () => ({ professionalsRepo: { listByPackage: repos.listByPackage } }));
vi.mock('@/repositories/pagamentos', () => ({ pagamentosRepo: { getConfigPublica: repos.getConfigPublica } }));
vi.mock('@/repositories/perfil', () => ({ perfilRepo: { getCpf: repos.getCpf } }));

import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import PacoteConfirmacaoPage from './PacoteConfirmacaoPage';

const PACOTE = { id: 'pk1', clinicaId: 'c1', titulo: 'Pacote Glow', valorTotal: 600, quantidadeSessoes: 3, servicos: [] };
const ANA = { id: 'p1', nomeCompleto: 'Ana Souza' };
const CFG = { ativo: true, provedor: 'asaas', aceitaPix: true, aceitaCartao: true, permiteSinal: false, percentualSinal: 50 };
const CPF_TITULO = 'Informe seu CPF';

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.setState({ userId: 'u1' } as never);
  useClinicSelection.setState({ id: 'c1', slug: 'bella' } as never);
  repos.listByPackage.mockResolvedValue([ANA]);
  repos.hire.mockResolvedValue({ id: 'ct1' });
  repos.getCpf.mockResolvedValue('12345678909');
});

const abrir = () => abrirTela(<PacoteConfirmacaoPage />, { caminho: '/c/bella/pacote-confirmacao', state: { pacote: PACOTE } });

describe('contratar pacote: como pagar', () => {
  it('clínica com pagamento online: escolhe online e vai para o pagamento com o contrato', async () => {
    repos.getConfigPublica.mockResolvedValue(CFG);
    const t = abrir();
    await t.user.click(await screen.findByRole('radio', { name: /Ana Souza/ }));
    const contratar = screen.getByRole('button', { name: 'Contratar pacote' });
    expect(contratar).toBeDisabled();
    await t.user.click(await screen.findByRole('radio', { name: /Pagar online agora/ }));
    // A escolha aparece no resumo do pacote (além da opção marcada).
    expect(screen.getAllByText('Pagar online agora')).toHaveLength(2);
    await t.user.click(screen.getByRole('button', { name: 'Contratar e pagar' }));
    expect(repos.hire).toHaveBeenCalledWith('c1', 'u1', PACOTE, { profissionalId: 'p1', pagamentoEscolha: 'online' });
    expect(t.onde()).toBe('/c/bella/checkout');
    expect(t.estado()).toMatchObject({
      contratoId: 'ct1',
      bookingData: { serviceName: 'Pacote Glow', priceValue: 600 },
      successTo: '/c/bella/pacote-sessao-selecao',
      successState: { contratoId: 'ct1', sessaoNumero: 1, pagouOnline: true },
    });
  });

  it('escolhe pagar na clínica: contrata e vai direto para as sessões', async () => {
    repos.getConfigPublica.mockResolvedValue(CFG);
    const t = abrir();
    await t.user.click(await screen.findByRole('radio', { name: /Ana Souza/ }));
    await t.user.click(await screen.findByRole('radio', { name: /Pagar na clínica/ }));
    await t.user.click(screen.getByRole('button', { name: 'Contratar pacote' }));
    expect(repos.hire).toHaveBeenCalledWith('c1', 'u1', PACOTE, { profissionalId: 'p1', pagamentoEscolha: 'clinica' });
    expect(t.onde()).toBe('/c/bella/pacote-sessao-selecao');
  });

  it('clínica sem pagamento online: não pergunta e contrata para pagar na clínica', async () => {
    repos.getConfigPublica.mockResolvedValue(null);
    const t = abrir();
    await t.user.click(await screen.findByRole('radio', { name: /Ana Souza/ }));
    expect(screen.queryByText('Como você quer pagar?')).not.toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Contratar pacote' }));
    expect(repos.hire).toHaveBeenCalledWith('c1', 'u1', PACOTE, { profissionalId: 'p1', pagamentoEscolha: 'clinica' });
  });

  it('online sem CPF: pede o CPF antes de contratar', async () => {
    repos.getConfigPublica.mockResolvedValue(CFG);
    repos.getCpf.mockResolvedValue(null);
    const t = abrir();
    await t.user.click(await screen.findByRole('radio', { name: /Ana Souza/ }));
    await t.user.click(await screen.findByRole('radio', { name: /Pagar online agora/ }));
    await t.user.click(screen.getByRole('button', { name: 'Contratar e pagar' }));
    expect(repos.hire).not.toHaveBeenCalled();
    expect(await screen.findByText(CPF_TITULO)).toBeInTheDocument();
  });
});
