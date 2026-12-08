/**
 * Item 7.7: o texto dos erros das funções mora em public.mensagens_sistema.
 * Migration nova (a partir da 20261207000300) não lança texto literal:
 *   RAISE EXCEPTION '%', public.msg('codigo', arg1, ...);
 * e todo código usado tem texto cadastrado. Assim, trocar um texto é um UPDATE
 * na tabela, sem reescrever a função inteira.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const PASTA = path.resolve(__dirname, '..', '..', 'supabase', 'migrations');
const DESDE = '20261207000300';

const todas = readdirSync(PASTA).filter((f) => f.endsWith('.sql')).sort();
const novas = todas.filter((f) => f >= DESDE);
/** SQL sem os comentários de linha (o cabeçalho traz exemplos de uso). */
const ler = (f: string) => readFileSync(path.join(PASTA, f), 'utf-8').replace(/--[^\n]*/g, '');

/** Códigos com texto: linhas ('codigo', 'texto') dos INSERT em mensagens_sistema. */
function codigosCadastrados(): Set<string> {
  const codigos = new Set<string>();
  for (const f of todas) {
    for (const bloco of ler(f).matchAll(/INSERT INTO public\.mensagens_sistema[\s\S]*?;/g)) {
      for (const m of bloco[0].matchAll(/\(\s*'([a-z_]+\.[a-z_]+)'\s*,/g)) codigos.add(m[1]);
    }
  }
  return codigos;
}

describe('mensagens das funções (7.7)', () => {
  it('existe ao menos a migration que criou a tabela', () => {
    expect(novas.length).toBeGreaterThan(0);
  });

  it.each(novas)('%s: RAISE EXCEPTION sem texto literal', (arquivo) => {
    const literais = [...ler(arquivo).matchAll(/RAISE\s+EXCEPTION\s+E?'((?:[^']|'')*)'/gi)]
      .map((m) => m[1])
      .filter((t) => t !== '%');
    expect(literais, "Use RAISE EXCEPTION '%', public.msg('codigo') e cadastre o texto.").toEqual([]);
  });

  it('todo código usado no msg() tem texto cadastrado', () => {
    const cadastrados = codigosCadastrados();
    const usados = novas.flatMap((f) => [...ler(f).matchAll(/public\.msg\('([^']+)'/g)].map((m) => m[1]));
    expect(usados.length).toBeGreaterThan(0);
    expect(usados.filter((c) => !cadastrados.has(c))).toEqual([]);
  });
});
