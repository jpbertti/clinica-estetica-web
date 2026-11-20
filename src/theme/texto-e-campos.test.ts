/**
 * Guarda das regras de texto, campos e rolagem (ver DESIGN.md › Texto, Campos e Abas).
 * - Sem caixa alta (`uppercase`) e sem espaçamento de letras (`tracking-wide…`, `tracking-[…]`).
 * - Tamanho de fonte só da escala (text-xs … text-5xl), nada de `text-[13px]`.
 * - Rolagem horizontal sem barra (`no-scrollbar`), salvo tabela (`table-scroll`).
 * - Campo de formulário usa `.input-field`, ou fica dentro de `.input-shell`,
 *   ou é o <Input>/<Textarea> de components/ui.
 *
 * Exceções: a landing (etapa 5), as folhas de impressão e a Assinatura
 * (CSS próprio, `.vas .inp`, já com a mesma medida do `.input-field`).
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const IGNORAR = [/[\\/]landing[\\/]/, /Print\.tsx$/, /\.test\.tsx$/];

const LINHA: { nome: string; re: RegExp; exceto?: RegExp }[] = [
  { nome: 'caixa alta (escreva o texto normal)', re: /\buppercase\b/ },
  {
    // Texto exibido com .toUpperCase(). Ficam livres: inicial de avatar, código curto e campo de código.
    nome: 'caixa alta via .toUpperCase() (use o texto normal ou capitalize())',
    re: /\.toUpperCase\(\)\s*\}/,
    exceto: /charAt\(0\)\.toUpperCase|slice\(0, \d+\)\.toUpperCase|target\.value\.toUpperCase/,
  },
  { nome: 'espaçamento de letras', re: /\btracking-(wide|wider|widest|\[)/ },
  {
    nome: 'foco de campo fora do padrão (verde, DESIGN.md › Campos)',
    re: /\b(focus|focus-within|focus-visible):(border|ring|outline)-(accent|status-warning|status-info)\b/,
  },
  { nome: 'tamanho de fonte fora da escala (use text-xs…text-5xl)', re: /\btext-\[\d+(\.\d+)?px\]/ },
  { nome: 'rolagem horizontal com barra (use no-scrollbar)', re: /\boverflow-x-auto\b/, exceto: /\b(no-scrollbar|table-scroll)\b/ },
];

const CAMPO = /<(input|select|textarea)\b/g;
const TIPO_LIVRE = /type=["'{]*(checkbox|radio|file|hidden|range|color)/;
const CAMPO_LIVRE = [/components[\\/]ui[\\/](Input|Textarea)\.tsx$/, /[\\/]assinatura[\\/]/];

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return p.endsWith('.tsx') ? [p] : [];
  });
}

/** Texto da tag de abertura, de `<` até o `>` fora de chaves. */
function tag(s: string, i: number) {
  let prof = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '{') prof++;
    else if (s[j] === '}') prof--;
    else if (s[j] === '>' && prof === 0) return s.slice(i, j + 1);
  }
  return s.slice(i);
}

describe('regras de texto, campos e rolagem', () => {
  const lista = arquivos(SRC).filter((f) => !IGNORAR.some((r) => r.test(f)));

  it('sem caixa alta, fonte da escala e rolagem sem barra', () => {
    const erros: string[] = [];
    for (const f of lista) {
      readFileSync(f, 'utf-8')
        .split('\n')
        .forEach((linha, i) => {
          for (const { nome, re, exceto } of LINHA) {
            if (re.test(linha) && !(exceto && exceto.test(linha))) {
              erros.push(`${path.relative(SRC, f)}:${i + 1}  ${nome}`);
            }
          }
        });
    }
    expect(erros, `Fora da regra (DESIGN.md):\n${erros.join('\n')}`).toEqual([]);
  });

  it('campos usam .input-field ou .input-shell', () => {
    const erros: string[] = [];
    for (const f of lista) {
      if (CAMPO_LIVRE.some((r) => r.test(f))) continue;
      const s = readFileSync(f, 'utf-8');
      for (const m of s.matchAll(CAMPO)) {
        const t = tag(s, m.index!);
        if (TIPO_LIVRE.test(t) || /\binput-field\b|\bsr-only\b/.test(t)) continue;
        if (/className="[^"]*\bhidden\b/.test(t)) continue;
        if (s.slice(Math.max(0, m.index! - 400), m.index!).includes('input-shell')) continue;
        // Comentários que citam a tag não contam.
        const inicioLinha = s.lastIndexOf('\n', m.index!) + 1;
        if (/^\s*(\*|\/\/)/.test(s.slice(inicioLinha, m.index!))) continue;
        erros.push(`${path.relative(SRC, f)}:${s.slice(0, m.index!).split('\n').length}  <${m[1]}> sem .input-field`);
      }
    }
    expect(erros, `Campo feito à mão (DESIGN.md › Campos):\n${erros.join('\n')}`).toEqual([]);
  });
});
