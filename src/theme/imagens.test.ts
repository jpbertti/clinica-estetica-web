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
});
