/**
 * Guarda do topo da área da cliente (ver DESIGN.md › Topo da área da cliente).
 * As telas da área (início, agenda, perfil e as listas "Meus…") usam o topo com
 * folhas (<TopoFolhas>), nunca o cabeçalho liso. A arte de folhas só existe no
 * componente: ninguém copia o <picture> de novo.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const ler = (rel: string) => readFileSync(path.join(SRC, rel), 'utf-8');

const AREA = [
  'pages/usuario/agenda/AgendaPage.tsx',
  'pages/usuario/perfil/PerfilPage.tsx',
  'pages/usuario/perfil/ClienteFidelidadePage.tsx',
  'pages/usuario/perfil/MeusTermosPage.tsx',
  'pages/usuario/perfil/MeusPacotesPage.tsx',
  'pages/usuario/perfil/MeusProdutosPage.tsx',
  'pages/usuario/perfil/MinhasFichasPage.tsx',
  'pages/usuario/perfil/MinhasFotosPage.tsx',
  'pages/usuario/perfil/MinhasEvolucoesPage.tsx',
  'pages/usuario/perfil/MinhasOrientacoesPage.tsx',
  'pages/usuario/perfil/MinhaOrientacaoPage.tsx',
  'pages/usuario/perfil/MeusOrcamentosPage.tsx',
  'pages/usuario/perfil/HistoricoAvaliacoesPage.tsx',
  'pages/usuario/perfil/PedidosClinicasPage.tsx',
];

function arquivos(dir: string): string[] {
  return readdirSync(path.join(SRC, dir)).flatMap((nome) => {
    const rel = `${dir}/${nome}`;
    if (statSync(path.join(SRC, rel)).isDirectory()) return arquivos(rel);
    return /\.tsx$/.test(nome) && !/\.test\.tsx$/.test(nome) ? [rel] : [];
  });
}

describe('topo da área da cliente: com folhas em todas as telas da área', () => {
  it.each(AREA)('%s usa o <TopoFolhas> e não o cabeçalho liso', (arquivo) => {
    const s = ler(arquivo);
    expect(s, `${arquivo}: use <TopoFolhas titulo=…>`).toMatch(/<TopoFolhas\b/);
    expect(s, `${arquivo}: o título vai no <TopoFolhas>, sem <PageHeader> solto`).not.toMatch(/<PageHeader\b/);
  });

  it('a lista de clínicas (início) usa a mesma arte', () => {
    expect(ler('pages/cliente/ClinicasListPage.tsx')).toMatch(/<FundoFolhas\s*\/>/);
  });

  it('a arte de folhas só aparece no componente', () => {
    const copias = [...arquivos('pages'), ...arquivos('components')]
      .filter((a) => a !== 'components/common/TopoFolhas.tsx')
      .filter((a) => ler(a).includes('/clinicas/fundo-'));
    expect(copias).toEqual([]);
  });
});
