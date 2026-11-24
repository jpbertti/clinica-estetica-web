/**
 * Guarda das imagens (ver DESIGN.md › Imagens).
 * Foto de serviço, de profissional ou de clínica vem só da própria clínica.
 * Sem foto, mostra o ícone ✦ (serviço/clínica) ou a inicial (pessoa) — nunca
 * uma imagem de banco ou de outro site, que o cliente tomaria como da clínica.
 * Fica de fora: landing e as telas de login/senha (enfeite do próprio Vellora).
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
    return /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p) ? [p] : [];
  });
}

describe('imagens', () => {
  it('nenhuma imagem de banco no lugar da foto da clínica', () => {
    const fora = /[\\/](landing|auth)[\\/]/;
    const banco = /(images\.unsplash\.com|pexels\.com|picsum\.photos|flaticon\.com|randomuser\.me|pravatar\.cc|ui-avatars\.com)/;
    const erros: string[] = [];
    for (const f of arquivos(SRC).filter((x) => !fora.test(x))) {
      readFileSync(f, 'utf-8')
        .split('\n')
        .forEach((linha, i) => {
          if (banco.test(linha)) erros.push(`${path.relative(SRC, f)}:${i + 1}`);
        });
    }
    expect(erros, `Imagem de banco no lugar da foto da clínica (use ✦ ou <Avatar>):\n${erros.join('\n')}`).toEqual([]);
  });

  it('toda <img> diz quando carregar (lazy fora da primeira tela)', () => {
    // Impressões carregam tudo na hora (imagem lazy fora da tela não sai no papel).
    const erros: string[] = [];
    for (const f of arquivos(SRC).filter((x) => x.endsWith('.tsx') && !/Print\.tsx$/.test(x))) {
      const src = readFileSync(f, 'utf-8');
      if (!src.includes('<img')) continue;
      const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const visitar = (n: ts.Node) => {
        if ((ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && n.tagName.getText(sf) === 'img') {
          const temLoading = n.attributes.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText(sf) === 'loading');
          if (!temLoading) erros.push(`${path.relative(SRC, f)}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`);
        }
        ts.forEachChild(n, visitar);
      };
      visitar(sf);
    }
    const dica = 'use loading="lazy" decoding="async"; "eager" só no que aparece na abertura';
    expect(erros, `<img> sem loading (${dica}):\n${erros.join('\n')}`).toEqual([]);
  });
});
