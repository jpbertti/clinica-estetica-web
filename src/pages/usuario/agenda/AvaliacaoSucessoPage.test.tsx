// 12.5: depois de avaliar, o convite do Google aparece para toda nota (regra
// do Google): em destaque na nota 5, discreto nas outras. Sem o link
// cadastrado pela clínica, não aparece.
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { eq, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import AvaliacaoSucessoPage from './AvaliacaoSucessoPage';

const LINK = 'https://g.page/r/bella/review';
const APPT = {
  id: 'a1', clienteId: 'u1', profissionalId: 'p1', servicoId: 's1', clinicaId: 'c1',
  dataHora: '2026-12-18T13:00:00Z', status: 'concluido',
  servicoNome: 'Limpeza de pele', profissionalNome: 'Júlia Lima',
};

const abrir = (nota: number) => abrirTela(<AvaliacaoSucessoPage />, { state: { appointment: APPT, nota } });

beforeEach(() => {
  sb.limpar();
  vi.restoreAllMocks();
});

describe('convite do Google depois de avaliar', () => {
  it('nota 5: convite em destaque, que abre o link da clínica em outra aba', async () => {
    sb.responder({ configuracoes_clinica: { data: { link_avaliacao_google: LINK } } });
    const abrirAba = vi.spyOn(window, 'open').mockReturnValue(null);
    const { user } = abrir(5);
    expect(await screen.findByText('Que bom que gostou! Conte também no Google')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Avaliar no Google' }));
    expect(abrirAba).toHaveBeenCalledWith(LINK, '_blank', 'noopener,noreferrer');
    const c = sb.de('configuracoes_clinica')[0];
    expect(eq(c, 'clinica_id')).toBe('c1');
  });

  it('nota de 1 a 4: o convite aparece discreto, sem o destaque', async () => {
    sb.responder({ configuracoes_clinica: { data: { link_avaliacao_google: LINK } } });
    abrir(3);
    expect(await screen.findByRole('button', { name: 'Contar também no Google' })).toHaveClass('link-action');
    expect(screen.queryByText('Que bom que gostou! Conte também no Google')).not.toBeInTheDocument();
  });

  it('clínica sem o link: nada do Google', async () => {
    sb.responder({ configuracoes_clinica: { data: { link_avaliacao_google: null } } });
    abrir(5);
    await vi.waitFor(() => expect(sb.de('configuracoes_clinica')).toHaveLength(1));
    expect(screen.queryByRole('button', { name: /Google/ })).not.toBeInTheDocument();
  });

  it('o agradecimento leva o nome da clínica do atendimento', async () => {
    sb.responder({ configuracoes_clinica: { data: { link_avaliacao_google: null } } });
    abrirTela(<AvaliacaoSucessoPage />, { state: { appointment: { ...APPT, clinicaNome: 'Espaço Bella' }, nota: 5 } });
    expect(await screen.findByText(/Espaço Bella\./)).toBeInTheDocument();
  });
});
