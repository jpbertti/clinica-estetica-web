// Detalhes da clínica: as comodidades ficam sempre numa linha só, em qualquer
// largura de tela (as colunas encolhem em vez de pular para a linha de baixo).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('comodidades da clínica', () => {
  it('numa linha só, sem quebrar para a linha de baixo', () => {
    const fonte = readFileSync(path.join(__dirname, 'DetalhesTab.tsx'), 'utf8');
    const linha = fonte.match(/data-testid="comodidades" className="([^"]+)"/)?.[1] ?? '';
    expect(linha).toContain('grid-flow-col');
    expect(linha).not.toMatch(/flex-wrap|grid-cols-/);
  });
});
