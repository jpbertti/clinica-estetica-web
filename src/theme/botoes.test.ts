/**
 * Guarda de botões e elementos clicáveis (ver DESIGN.md › Botões).
 * - Todo <button> diz o tipo: sem `type`, dentro de um <form> ele vira "submit"
 *   e pode salvar sem querer. Use type="button" (ação) ou type="submit" (enviar).
 * - Clique só em elemento que o teclado e o leitor de tela alcançam: <div>/<span>
 *   com onClick precisa de `role` (e teclado), ou deve virar <button>.
 *   Exceção: o onClick que só impede o clique de chegar ao fundo (stopPropagation)
 *   não é uma ação; marque o elemento com role="presentation".
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const SRC = path.resolve(__dirname, '..');

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.tsx$/.test(p) && !/\.test\.tsx$/.test(p) ? [p] : [];
  });
}

type Tag = ts.JsxOpeningElement | ts.JsxSelfClosingElement;

function varrer(regra: (n: Tag, sf: ts.SourceFile) => boolean): string[] {
  const erros: string[] = [];
  for (const f of arquivos(SRC)) {
    const src = readFileSync(f, 'utf-8');
    const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visitar = (n: ts.Node) => {
      if ((ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && regra(n, sf)) {
        erros.push(`${path.relative(SRC, f)}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`);
      }
      ts.forEachChild(n, visitar);
    };
    visitar(sf);
  }
  return erros;
}

const tem = (n: Tag, sf: ts.SourceFile, nome: string) =>
  n.attributes.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText(sf) === nome);
const repassaProps = (n: Tag) => n.attributes.properties.some((a) => ts.isJsxSpreadAttribute(a));

describe('botões', () => {
  it('todo <button> tem type', () => {
    const erros = varrer((n, sf) => n.tagName.getText(sf) === 'button' && !tem(n, sf, 'type') && !repassaProps(n));
    expect(erros, `<button> sem type (use type="button" ou type="submit"):\n${erros.join('\n')}`).toEqual([]);
  });

  it('<div>/<span> com onClick tem role', () => {
    const erros = varrer((n, sf) => /^(div|span)$/.test(n.tagName.getText(sf)) && tem(n, sf, 'onClick') && !tem(n, sf, 'role'));
    expect(erros, `Clicável sem role (vire <button> ou dê role + teclado):\n${erros.join('\n')}`).toEqual([]);
  });
});
