/**
 * Guarda da barra de ação nos cadastros e edições (ver DESIGN.md › Barra de ação).
 * Toda tela de criar ou editar (rota terminada em novo, nova ou editar) leva o
 * Salvar e o Cancelar na <StickyActionBar>, presa embaixo no celular e no
 * computador: a pessoa não precisa rolar a tela inteira para salvar.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const ler = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8');

/** Telas que montam um componente com a barra, em vez de ter a barra no arquivo. */
const BARRA_EM_COMPONENTE: Record<string, string> = {
  'pages/admin/agendamentos/AdminNovoAgendamentoPage.tsx': 'components/agenda/NovoAgendamentoForm.tsx',
  'pages/profissional/agenda/ProfissionalNovoAgendamentoPage.tsx': 'components/agenda/NovoAgendamentoForm.tsx',
};

/** Arquivo de cada rota de criar ou editar, lido de routes/index.tsx. */
function telasDeCadastro(): string[] {
  const rotas = ler('routes/index.tsx');
  const telas = new Set<string>();
  const re = /path: '([^']+)'[^\n]*?import\('@\/(pages\/[^']+)'\)/g;
  for (const m of rotas.matchAll(re)) {
    if (/\/(novo|nova|editar)(\/|$)|\/novo-/.test(m[1])) telas.add(`${m[2]}.tsx`);
  }
  return [...telas].sort();
}

describe('barra fixa nos cadastros e edições', () => {
  const telas = telasDeCadastro();

  it('acha as telas de cadastro nas rotas', () => {
    expect(telas).toContain('pages/admin/servicos/AdminAddProcedimentoPage.tsx');
    expect(telas).toContain('pages/admin/servicos/AdminEditProcedimentoPage.tsx');
    expect(telas.length).toBeGreaterThanOrEqual(14);
  });

  it.each(telas)('%s tem a StickyActionBar', (tela) => {
    const arquivo = BARRA_EM_COMPONENTE[tela] ?? tela;
    expect(ler(arquivo)).toMatch(/<StickyActionBar\b/);
  });

  it.each(telas)('%s não tem mais o bloco solto de botões no fim', (tela) => {
    // O bloco antigo: Cancelar e Salvar num div que só aparecia ao rolar até o fim.
    expect(ler(tela)).not.toMatch(/flex flex-col-reverse gap-2 sm:flex-row/);
  });
});
