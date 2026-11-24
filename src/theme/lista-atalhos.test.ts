/**
 * Lista de atalhos (DESIGN.md › Lista de atalhos): linha com ícone, nome, descrição e seta
 * que leva a outra tela. Só existe no componente MenuList/MenuItem.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const COMPONENTE = 'components/ui/MenuList.tsx';

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.tsx$/.test(n) && !/\.test\.tsx$/.test(n) ? [p] : [];
  });
}

const rel = (p: string) => path.relative(SRC, p).split(path.sep).join('/');

/** Telas que já usam MenuList: voltar a montar a linha à mão quebra o teste. */
const USAM_MENULIST = [
  'pages/usuario/perfil/PerfilPage.tsx',
  'pages/profissional/perfil/ProfissionalPerfilPage.tsx',
  'pages/profissional/relatorios/ProfissionalRelatoriosPage.tsx',
  'pages/admin/relatorios/AdminRelatoriosPage.tsx',
  'pages/admin/configuracoes/AdminConfiguracoesPage.tsx',
  'pages/usuario/perfil/MeusTermosPage.tsx',
  'pages/usuario/perfil/MinhasFotosPage.tsx',
];

/** Um <button> com ícone em fundo verde claro, título em Playfair e seta: a linha antiga. */
const LINHA_ANTIGA = /<button[^>]*>(?:(?!<\/button>)[\s\S]){0,900}?bg-primary\/10(?:(?!<\/button>)[\s\S]){0,900}?font-display(?:(?!<\/button>)[\s\S]){0,900}?<ChevronRight/;

describe('lista de atalhos', () => {
  it('a seta é dourada (vermelha só no item de perigo)', () => {
    const s = readFileSync(path.join(SRC, COMPONENTE), 'utf-8');
    expect(/<ChevronRight[^>]*perigo \? 'text-status-error' : 'text-accent'/.test(s), 'Seta dourada no MenuItem').toBe(true);
  });

  it('nome em Playfair verde, ícone em círculo, um cartão só', () => {
    const s = readFileSync(path.join(SRC, COMPONENTE), 'utf-8');
    expect(/font-display text-base font-bold/.test(s), 'Nome em Playfair').toBe(true);
    expect(/rounded-full/.test(s), 'Ícone em círculo').toBe(true);
    expect(/divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card/.test(s), 'Cartão único dividido').toBe(true);
  });

  it('as telas de atalhos usam MenuList e não têm linha própria', () => {
    const sem = USAM_MENULIST.filter((f) => {
      const s = readFileSync(path.join(SRC, f), 'utf-8');
      return !/<MenuItem\b/.test(s) || /function (ActionItem|ActionCard|ShortcutCard)\b/.test(s);
    });
    expect(sem, `Use MenuList/MenuItem: ${sem.join(', ')}`).toEqual([]);
  });

  it('ninguém monta a linha antiga (ícone + Playfair + seta) à mão', () => {
    const com = arquivos(SRC)
      // Opções de pagamento são cartões de escolha (fora da regra, ver DESIGN.md).
      .filter((p) => rel(p) !== COMPONENTE && !rel(p).endsWith('OpcoesPagamentoPage.tsx'))
      .filter((p) => LINHA_ANTIGA.test(readFileSync(p, 'utf-8')))
      .map(rel);
    expect(com, `Lista de atalhos fora do MenuList: ${com.join(', ')}`).toEqual([]);
  });

  it('cartões de escolha (Opções de pagamento) com nome em Playfair e seta dourada', () => {
    const s = readFileSync(path.join(SRC, 'pages/usuario/agenda/OpcoesPagamentoPage.tsx'), 'utf-8');
    expect(/font-display text-base font-bold/.test(s), 'Nome da opção em Playfair').toBe(true);
    expect(/<ChevronRight[^>]*text-accent-bright/.test(s), 'Seta dourada (text-accent)').toBe(false);
  });
});
