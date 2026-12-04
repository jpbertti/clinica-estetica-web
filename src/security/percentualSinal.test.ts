// Fase 2, item 2.22 (Banca 28/11, C14): "% do sinal".
// O campo guardava número: apagar virava "0" na hora (não dava para digitar
// de novo) e, ao salvar, 0 ou 150 viravam 1 ou 100 sem aviso. Agora a tela
// guarda o texto digitado e valida de 1 a 100 com mensagem.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { percentualSinalDe } from '@/utils/validacao';

describe('percentualSinalDe', () => {
  it.each([
    ['1', 1],
    ['50', 50],
    ['100', 100],
    [' 30 ', 30],
  ])('"%s" → %s', (txt, n) => expect(percentualSinalDe(txt)).toBe(n));

  it.each(['', '0', '101', '150', '-5', '12.5', '12,5', 'abc'])('"%s" é inválido', (txt) =>
    expect(percentualSinalDe(txt)).toBeNull(),
  );
});

describe('tela de pagamentos', () => {
  const src = readFileSync(join(process.cwd(), 'src/pages/admin/configuracoes/AdminPagamentosPage.tsx'), 'utf8');
  it('guarda o texto digitado do sinal', () => {
    expect(src).toMatch(/const \[sinalTexto, setSinalTexto\] = useState/);
    expect(src).toMatch(/value=\{sinalTexto\}/);
  });
  it('valida antes de salvar e mostra o erro no campo', () => {
    expect(src).toMatch(/percentualSinalDe\(sinalTexto\)/);
    expect(src).toMatch(/error=\{erroSinal/);
  });
  it('não corrige o valor sem avisar', () => {
    expect(src).not.toMatch(/Math\.min\(Math\.max\(cfg\.percentualSinal/);
  });
});
