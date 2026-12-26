// T-04 e T-50: o painel mostra o link da clínica e se ela já recebe reservas.
import { screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const onb = vi.hoisted(() => ({ getStatus: vi.fn() }));
vi.mock('@/repositories/onboarding', () => ({ onboardingRepo: onb }));

import { useAuth } from '@/stores/auth';
import { SuaPagina } from './SuaPagina';

const PRONTA = {
  temServico: true, temProfissional: true, temHorario: true, temServicoLigado: true,
  servicosSemProfissional: 0, ligarA: null, ativa: true, pronta: true,
};

beforeEach(() => {
  useAuth.setState({ clinicasAcessiveis: [{ clinicaId: 'c1', nome: 'Bella', slug: 'bella' }] } as never);
  onb.getStatus.mockResolvedValue(PRONTA);
});

const abrir = () =>
  abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SuaPagina clinicaId="c1" />
    </QueryClientProvider>,
  );

describe('Sua página', () => {
  it('pronta: avisa e mostra o link público', async () => {
    abrir();
    expect(await screen.findByText('Sua página já recebe reservas.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir a página da clínica' })).toHaveAttribute('href', `${window.location.origin}/c/bella`);
  });

  it('incompleta: diz o que falta, na ordem, e leva ao primeiro passo', async () => {
    onb.getStatus.mockResolvedValue({ ...PRONTA, temProfissional: false, temServicoLigado: false, temHorario: false, pronta: false });
    const t = abrir();
    expect(await screen.findByText('Falta isto para a sua página receber reservas: incluir quem atende, definir os horários da clínica.')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Incluir quem atende' }));
    expect(t.onde()).toBe('/admin/profissionais/novo');
  });

  it('serviços sem ninguém ligado: abre a tela de vincular de quem atende', async () => {
    onb.getStatus.mockResolvedValue({ ...PRONTA, temServicoLigado: false, ligarA: 'p1', pronta: false });
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Ligar os serviços' }));
    expect(t.onde()).toBe('/admin/profissionais/vincular/p1');
  });

  it('suspensa: não promete reserva', async () => {
    onb.getStatus.mockResolvedValue({ ...PRONTA, ativa: false, pronta: false });
    abrir();
    expect(await screen.findByText('Sua página está fora do ar porque a clínica está suspensa.')).toBeInTheDocument();
  });

  it('QR code abre com o link da clínica', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'QR code' }));
    expect(await screen.findByRole('img', { name: 'QR code da página de Bella' })).toBeInTheDocument();
  });
});
