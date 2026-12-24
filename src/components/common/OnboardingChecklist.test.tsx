// Primeiros passos no Painel e, quando a lista é fechada ou fica pronta, o
// atalho "Meu plano" no lugar dela.
import { screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

// O jsdom do Vitest não traz localStorage: um em memória basta.
const guardado = new Map<string, string>();
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
    removeItem: (k: string) => void guardado.delete(k),
    clear: () => guardado.clear(),
  },
});

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const onb = vi.hoisted(() => ({ getStatus: vi.fn() }));
vi.mock('@/repositories/onboarding', () => ({ onboardingRepo: onb }));
const subs = vi.hoisted(() => ({ getByClinica: vi.fn() }));
vi.mock('@/repositories/subscriptions', () => ({ subscriptionsRepo: subs }));

import { useAuth } from '@/stores/auth';
import { guiaKey } from '@/lib/guia';
import { fmtData } from '@/pages/admin/assinatura/assinaturaDados';
import { OnboardingChecklist } from './OnboardingChecklist';

const FALTANDO = { temServico: true, temProfissional: false, temHorario: false, temIdentidade: false, temPagamento: false };
const PRONTO = { temServico: true, temProfissional: true, temHorario: true, temIdentidade: true, temPagamento: true };
const ASSINATURA = { planoId: 'p1', planoNome: 'Profissional', status: 'trial', trialAte: '2027-01-05T12:00:00Z', proximoVencimento: null };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useAuth.setState({ userId: null } as never);
  onb.getStatus.mockResolvedValue(FALTANDO);
  subs.getByClinica.mockResolvedValue(ASSINATURA);
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <OnboardingChecklist clinicaId="c1" acoes={<section aria-label="Ações rápidas">atalhos</section>} />
    </QueryClientProvider>,
  );
}

/** true se `a` vem antes de `b` na página. */
const antes = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('primeiros passos e atalho Meu plano', () => {
  it('com passos faltando: mostra a lista e não o atalho', async () => {
    abrir();
    expect(await screen.findByRole('button', { name: 'Fechar lista' })).toBeInTheDocument();
    expect(screen.queryByText('Meu plano')).toBeNull();
  });

  it('fechou a lista: aparece o atalho Meu plano, que leva à assinatura', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Fechar lista' }));
    expect(await screen.findByText('Meu plano')).toBeInTheDocument();
    expect(await screen.findByText('Profissional')).toBeInTheDocument();
    expect(screen.getByText(`Teste grátis até ${fmtData('2027-01-05T12:00:00Z')}`)).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: /Profissional/ }));
    expect(t.onde()).toBe('/admin/assinatura');
  });

  it('todos os passos prontos: o atalho, com a próxima cobrança', async () => {
    onb.getStatus.mockResolvedValue(PRONTO);
    useAuth.setState({ userId: 'u1' } as never);
    localStorage.setItem(guiaKey('u1'), 'feito');
    subs.getByClinica.mockResolvedValue({ ...ASSINATURA, status: 'ativa', trialAte: null, proximoVencimento: '2027-02-10T12:00:00Z' });
    abrir();
    expect(await screen.findByText('Meu plano')).toBeInTheDocument();
    expect(await screen.findByText(`Próxima cobrança em ${fmtData('2027-02-10T12:00:00Z')}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Fechar lista' })).toBeNull();
  });

  it('ações rápidas: logo abaixo da lista aberta; com a lista fechada, em primeiro e o Meu plano depois', async () => {
    const t = abrir();
    const lista = await screen.findByText('Primeiros passos', { selector: 'h2' });
    const acoes = screen.getByRole('region', { name: 'Ações rápidas' });
    expect(antes(lista, acoes)).toBe(true);
    await t.user.click(screen.getByRole('button', { name: 'Fechar lista' }));
    const plano = await screen.findByText('Meu plano');
    expect(antes(screen.getByRole('region', { name: 'Ações rápidas' }), plano)).toBe(true);
  });

  it('ações rápidas aparecem enquanto os passos ainda carregam', () => {
    onb.getStatus.mockReturnValue(new Promise(() => {}));
    abrir();
    expect(screen.getByRole('region', { name: 'Ações rápidas' })).toBeInTheDocument();
  });

  it('lista já fechada antes e clínica sem assinatura: o atalho com o texto geral', async () => {
    localStorage.setItem('onboarding_dismissed_c1', '1');
    subs.getByClinica.mockResolvedValue(null);
    abrir();
    expect(await screen.findByText('Meu plano')).toBeInTheDocument();
    expect(await screen.findByText('Plano, cobranças e forma de pagamento')).toBeInTheDocument();
  });
});
