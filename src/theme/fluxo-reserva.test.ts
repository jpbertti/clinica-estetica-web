/**
 * Guarda do fluxo de reserva do cliente (ver DESIGN.md › Fluxo de reserva).
 * - Toda tela do fluxo mostra o passo (<FlowSteps>).
 * - Escolha de dia pela faixa de dias (<DayStrip>), nunca calendário de mês.
 * - O botão que avança fica na <StickyActionBar>.
 * - Nada de título cortado com reticências.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const AGENDA = path.resolve(__dirname, '..', 'pages', 'usuario', 'agenda');
const ler = (n: string) => readFileSync(path.join(AGENDA, n), 'utf-8');

const FLUXO = ['AgendamentoPage.tsx', 'ConfirmacaoAgendamentoPage.tsx', 'OpcoesPagamentoPage.tsx', 'CheckoutPage.tsx'];

describe('fluxo de reserva', () => {
  it('toda tela do fluxo mostra o passo', () => {
    const sem = FLUXO.filter((n) => !/<FlowSteps\b/.test(ler(n)));
    expect(sem, `Tela do fluxo sem <FlowSteps>: ${sem.join(', ')}`).toEqual([]);
  });

  it('dia pela faixa de dias, sem calendário de mês', () => {
    const s = ler('AgendamentoPage.tsx');
    expect(/<DayStrip\b/.test(s), 'AgendamentoPage deve usar <DayStrip>').toBe(true);
    expect(/grid-cols-7/.test(s), 'AgendamentoPage não deve ter grade de mês (grid-cols-7)').toBe(false);
  });

  it('botão de avançar preso embaixo', () => {
    const sem = ['AgendamentoPage.tsx', 'ConfirmacaoAgendamentoPage.tsx'].filter(
      (n) => !/<StickyActionBar\b/.test(ler(n)),
    );
    expect(sem, `Sem <StickyActionBar>: ${sem.join(', ')}`).toEqual([]);
  });

  it('título em uma linha e seções com sobretítulo + Playfair', () => {
    const semFit = FLUXO.filter((n) => !/<PageHeader\b[^>]*\bfit\b/.test(ler(n)));
    expect(semFit, `Título do fluxo sem fit (uma linha): ${semFit.join(', ')}`).toEqual([]);
    const s = ler('AgendamentoPage.tsx');
    const eyebrows = (s.match(/className="eyebrow"/g) ?? []).length;
    expect(eyebrows, 'AgendamentoPage: cada seção abre com .eyebrow').toBeGreaterThanOrEqual(2);
    expect(/<h2 className="font-display/.test(s), 'AgendamentoPage: título de seção em Playfair').toBe(true);
  });

  it('nada de título cortado', () => {
    const com = FLUXO.filter((n) => /\btruncate\b/.test(ler(n)));
    expect(com, `truncate no fluxo (use quebra de linha ou FitText): ${com.join(', ')}`).toEqual([]);
  });
});
