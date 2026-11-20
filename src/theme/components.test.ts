/**
 * Guarda das regras de cabeçalho e botões (ver DESIGN.md › Cabeçalho de tela e Botões).
 * - Título de tela não fica centralizado com `absolute left-1/2` (use <PageHeader>).
 * - "Voltar" é a seta do <PageHeader back>, não um botão de texto com ArrowLeft.
 * - Botão com altura de botão (h-11/h-12/py-4) não usa caixa alta nem espaçamento de letras.
 *
 * Exceções: a landing (etapa 5) e as folhas de impressão.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const IGNORAR = [/[\\/]landing[\\/]/, /Print\.tsx$/];

const REGRAS: { nome: string; re: RegExp }[] = [
  { nome: 'título centralizado à mão (use <PageHeader>)', re: /absolute left-1\/2 -translate-x-1\/2 font-display/ },
  { nome: '"Voltar" em texto (use <PageHeader back>)', re: /variant="text"\s+leftIcon=\{<ArrowLeft/ },
  {
    nome: 'botão em caixa alta (use texto normal, font-semibold)',
    re: /className=["'{][^"']*\b(h-1[12]|py-4)\b[^"']*\b(uppercase|tracking-(wide|wider|widest|\[))/,
  },
  {
    nome: 'botão em caixa alta (use texto normal, font-semibold)',
    re: /className=["'{][^"']*\b(uppercase|tracking-(wide|wider|widest|\[))[^"']*\b(h-1[12]|py-4)\b/,
  },
];

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return p.endsWith('.tsx') ? [p] : [];
  });
}

describe('regras de cabeçalho e botões', () => {
  it('usa o PageHeader e botões sem caixa alta', () => {
    const erros: string[] = [];
    for (const f of arquivos(SRC)) {
      if (IGNORAR.some((r) => r.test(f))) continue;
      readFileSync(f, 'utf-8')
        .split('\n')
        .forEach((linha, i) => {
          for (const { nome, re } of REGRAS) {
            if (re.test(linha)) erros.push(`${path.relative(SRC, f)}:${i + 1}  ${nome}`);
          }
        });
    }
    expect(erros, `Fora da regra (DESIGN.md):\n${erros.join('\n')}`).toEqual([]);
  });
});
