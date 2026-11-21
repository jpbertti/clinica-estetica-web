/**
 * Guarda das telas do admin e da profissional no celular (ver DESIGN.md › Admin e profissional no celular).
 * Cada tela redesenhada na etapa 4 entra aqui.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const ler = (rel: string) => readFileSync(path.join(SRC, rel), 'utf-8');

const PAINEL = 'pages/admin/dashboard/AdminDashboardPage.tsx';
const REDESENHADAS = [PAINEL];

describe('admin e profissional no celular', () => {
  it('cartões usam bg-bg-card, nunca bg-white', () => {
    const com = REDESENHADAS.filter((f) => /\bbg-white(?![\w/-])/.test(ler(f)));
    expect(com, `bg-white some no modo escuro: ${com.join(', ')}`).toEqual([]);
  });

  it('seções com sobretítulo + Playfair', () => {
    const sem = REDESENHADAS.filter((f) => {
      const s = ler(f);
      return !/className="eyebrow"/.test(s) || !/<h2 className="[^"]*font-display/.test(s);
    });
    expect(sem, `Seção sem .eyebrow + título Playfair: ${sem.join(', ')}`).toEqual([]);
  });

  it('Painel: título "Painel", pendentes em linha e grades de 3 colunas', () => {
    const s = ler(PAINEL);
    expect(/<PageHeader\b[^>]*title=\{t\('nav\.painel'\)\}/.test(s), 'Painel usa PageHeader com nav.painel').toBe(true);
    expect(/<PendingAppointmentsCard\b[^>]*variant="row"/.test(s), 'Pendentes como aviso em linha').toBe(true);
    expect((s.match(/grid grid-cols-3/g) ?? []).length, 'Indicadores e ações em 3 colunas').toBeGreaterThanOrEqual(2);
  });
});
