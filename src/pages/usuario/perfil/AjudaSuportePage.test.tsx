// Ajuda e suporte: o tour guiado abre na tela de Clínicas, e as perguntas frequentes
// valem para qualquer clínica (horário e endereço ficam na página de cada clínica).
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import AjudaSuportePage from './AjudaSuportePage';

describe('ajuda e suporte', () => {
  it('"Tour guiado" leva para Clínicas com o tour aberto', async () => {
    const t = abrirTela(<AjudaSuportePage />);
    await t.user.click(screen.getByRole('button', { name: /Tour guiado/ }));
    expect(t.onde()).toBe('/clinicas');
  });

  it('perguntas por assunto, sem horário nem endereço de uma clínica', async () => {
    const t = abrirTela(<AjudaSuportePage />);
    for (const assunto of ['Sobre o app', 'Agendamentos', 'Pagamentos', 'Pacotes e procedimentos']) {
      expect(screen.getByRole('button', { name: new RegExp(assunto) })).toBeInTheDocument();
    }
    await t.user.click(screen.getByRole('button', { name: /Sobre o app/ }));
    const modal = await screen.findByRole('dialog');
    expect(within(modal).getByText('Onde vejo endereço, horários e formas de pagamento?')).toBeInTheDocument();
    expect(within(modal).queryByText(/Horário de funcionamento/)).not.toBeInTheDocument();
    expect(within(modal).queryByText(/Seg:/)).not.toBeInTheDocument();
  });

  it('ícones ilustrados no tour, nos assuntos e no e-mail (24/12)', () => {
    abrirTela(<AjudaSuportePage />);
    const icone = (nome: RegExp) =>
      screen.getByRole('button', { name: nome }).querySelector('[data-icone-sistema]')?.getAttribute('data-icone-sistema');
    expect(icone(/Tour guiado/)).toBe('bussula');
    expect(icone(/Sobre o app/)).toBe('informacoes');
    expect(icone(/Agendamentos/)).toBe('calendario');
    expect(icone(/Pagamentos/)).toBe('planos-cobrancas');
    expect(icone(/Pacotes e procedimentos/)).toBe('venda-servico');
    expect(icone(/Enviar e-mail/)).toBe('email');
  });
});
