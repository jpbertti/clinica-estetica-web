import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ptBR } from './translations';
import enUS from './en-US';

const tokens = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.(ts|tsx)$/.test(nome) && !/\.(test|spec)\.tsx?$/.test(nome) ? [p] : [];
  });
}

describe('i18n: paridade PT × EN', () => {
  const pt = Object.keys(ptBR);
  const en = Object.keys(enUS);

  it('toda chave do português existe no inglês', () => {
    expect(pt.filter((k) => !(k in enUS))).toEqual([]);
  });

  it('toda chave do inglês existe no português', () => {
    expect(en.filter((k) => !(k in ptBR))).toEqual([]);
  });

  it('nenhuma tradução vazia', () => {
    expect(pt.filter((k) => !ptBR[k].trim())).toEqual([]);
    expect(en.filter((k) => !enUS[k].trim())).toEqual([]);
  });

  it('os mesmos {tokens} nos dois idiomas', () => {
    const diferentes = pt
      .filter((k) => k in enUS)
      .filter((k) => tokens(ptBR[k]).join() !== tokens(enUS[k]).join())
      .map((k) => `${k}: pt {${tokens(ptBR[k])}} × en {${tokens(enUS[k])}}`);
    expect(diferentes).toEqual([]);
  });

  it('toda chave literal usada no código existe no dicionário', () => {
    const raiz = join(__dirname, '..');
    const faltando: string[] = [];
    for (const arq of arquivos(raiz)) {
      if (arq.includes(`${join('src', 'i18n')}`)) continue;
      const src = readFileSync(arq, 'utf8');
      // t('chave') ou t('chave', {...}): só chaves literais completas.
      for (const m of src.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'\s*[,)]/g)) {
        if (!(m[1] in ptBR)) faltando.push(`${relative(raiz, arq)}: ${m[1]}`);
      }
    }
    expect(faltando).toEqual([]);
  });
});
