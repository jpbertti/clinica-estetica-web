/**
 * Guarda da regra do travessão (ver DESIGN.md › Texto).
 * Nenhum "—" em texto que aparece para alguém: strings, templates e texto de JSX
 * do app, das funções do Supabase (mensagens, cobranças) e do index.html.
 * Comentários podem usar à vontade (não aparecem na tela).
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const RAIZ = path.resolve(__dirname, '..', '..');
const PASTAS = [path.join(RAIZ, 'src'), path.join(RAIZ, 'supabase', 'functions')];

const TEXTO = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
  ts.SyntaxKind.JsxText,
]);

function arquivos(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((nome) => {
    if (nome === 'node_modules') return [];
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p) ? [p] : [];
  });
}

describe('regra do travessão', () => {
  it('não usa "—" em texto visível', () => {
    const erros: string[] = [];
    for (const f of PASTAS.flatMap(arquivos)) {
      const src = readFileSync(f, 'utf-8');
      if (!src.includes('—')) continue;
      const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const visitar = (n: ts.Node) => {
        if (TEXTO.has(n.kind) && n.getText(sf).includes('—')) {
          const linha = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
          erros.push(`${path.relative(RAIZ, f)}:${linha}`);
        }
        ts.forEachChild(n, visitar);
      };
      visitar(sf);
    }
    // index.html: fora dos comentários <!-- -->
    const html = readFileSync(path.join(RAIZ, 'index.html'), 'utf-8').replace(/<!--[\s\S]*?-->/g, '');
    if (html.includes('—')) erros.push('index.html');
    expect(erros, `Travessão em texto visível (troque por palavras ou pontuação):\n${erros.join('\n')}`).toEqual([]);
  });
});
