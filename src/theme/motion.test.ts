/**
 * Guarda das regras de modal e movimento (ver DESIGN.md › Modais e Movimento).
 * - Nada de folha que sobe de baixo: sobreposições usam `.modal-overlay` + `.modal-panel` (ou <Modal>).
 * - Durações só da paleta (`duration-fast|base|slow`), nunca `duration-300` etc.
 * - Indicador girando só pelo componente <Spinner> (ou <Loading> para telas/listas).
 *
 * Exceções: a landing (etapa 5) e o próprio Spinner.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const IGNORAR = [/[\\/]landing[\\/]/, /Print\.tsx$/, /[\\/]ui[\\/]Spinner\.tsx$/];

const REGRAS: { nome: string; re: RegExp }[] = [
  { nome: 'folha de baixo (use .modal-overlay/.modal-panel)', re: /fixed inset-0[^"]*\b(items-end|justify-end)\b/ },
  { nome: 'canto só em cima (folha de baixo)', re: /\brounded-t-(\[\d+px\]|2xl|3xl)\b/ },
  { nome: 'duração fora da paleta (use duration-fast|base|slow)', re: /\bduration-\d+\b/ },
  { nome: 'spinner feito à mão (use <Spinner> ou <Loading>)', re: /animate-spin rounded-full/ },
  { nome: 'esqueleto feito à mão (use <Skeleton> ou .skeleton)', re: /\banimate-pulse\b/ },
  { nome: 'pulso infinito (animate-ping): o selo de sucesso só usa anim-pop', re: /\banimate-ping\b/ },
];

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return p.endsWith('.tsx') ? [p] : [];
  });
}

describe('regras de modal e movimento', () => {
  it('não usa folhas de baixo, durações avulsas nem spinners feitos à mão', () => {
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
