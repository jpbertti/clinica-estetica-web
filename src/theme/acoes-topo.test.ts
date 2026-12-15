/**
 * Guarda das ações do topo (ver DESIGN.md › Cabeçalho de tela).
 * No celular, o título e as ações ficam numa linha só: todo <Button> nas `actions`
 * do PageHeader mostra só o ícone até o `sm` (texto em `hidden sm:inline`, ou o par
 * `sm:hidden` só ícone + `hidden sm:inline-flex` com texto). Botões com texto
 * sempre visível descem para a linha de baixo, que é o que não queremos.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');

function arquivos(dir: string): string[] {
  return readdirSync(path.join(SRC, dir)).flatMap((nome) => {
    const rel = `${dir}/${nome}`;
    if (statSync(path.join(SRC, rel)).isDirectory()) return arquivos(rel);
    return /\.tsx$/.test(nome) && !/\.test\.tsx$/.test(nome) ? [rel] : [];
  });
}

/** O conteúdo de cada `actions={…}`, casando as chaves. */
function blocosDeAcoes(s: string): string[] {
  const blocos: string[] = [];
  for (let i = s.indexOf('actions={'); i !== -1; i = s.indexOf('actions={', i + 1)) {
    let nivel = 0;
    for (let j = i + 'actions='.length; j < s.length; j++) {
      if (s[j] === '{') nivel++;
      else if (s[j] === '}' && --nivel === 0) {
        blocos.push(s.slice(i, j + 1));
        break;
      }
    }
  }
  return blocos;
}

/** Cada <Button …>…</Button> de um bloco. */
function botoes(bloco: string): string[] {
  // Até o </Button>: o "/>" do ícone em leftIcon não fecha o botão.
  return bloco.match(/<Button\b[\s\S]*?<\/Button>/g) ?? [];
}

const soIconeNoCelular = (b: string) =>
  /\bsm:hidden\b/.test(b) || /\bhidden sm:inline-flex\b/.test(b) || /className="hidden sm:inline"/.test(b);

const ARQUIVOS = [...arquivos('pages'), ...arquivos('features'), ...arquivos('components')];

describe('ações do topo: uma linha só com o título no celular', () => {
  it('acha as ações do topo', () => {
    const total = ARQUIVOS.reduce((n, a) => n + blocosDeAcoes(readFileSync(path.join(SRC, a), 'utf-8')).length, 0);
    expect(total).toBeGreaterThan(15);
  });

  it.each(ARQUIVOS)('%s: botões do topo só com ícone no celular', (arquivo) => {
    const s = readFileSync(path.join(SRC, arquivo), 'utf-8');
    const comTexto = blocosDeAcoes(s).flatMap(botoes).filter((b) => !soIconeNoCelular(b));
    expect(
      comTexto.map((b) => b.split('\n')[0].trim()),
      `${arquivo}: no topo, o texto do botão vai em <span className="hidden sm:inline"> (com aria-label no botão)`,
    ).toEqual([]);
  });
});
