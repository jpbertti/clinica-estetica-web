// Detalhes da clínica: as comodidades ficam numa linha só, em colunas iguais que
// ocupam toda a largura; só em tela muito pequena (abaixo de 360px) ficam 2 por linha.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const fonte = readFileSync(path.join(__dirname, 'DetalhesTab.tsx'), 'utf8');

describe('comodidades da clínica', () => {
  it('uma coluna igual para cada comodidade, ocupando toda a largura', () => {
    const linha = fonte.match(/data-testid="comodidades"\s+className="([^"]+)"/)?.[1] ?? '';
    expect(linha).toContain('grid-cols-[repeat(var(--colunas),minmax(0,1fr))]');
    expect(linha).not.toMatch(/flex-wrap|justify-start|auto-cols/);
    expect(fonte).toContain("'--colunas': comodidadesAtivas.length");
  });

  it('abaixo de 360px, 2 por linha', () => {
    const linha = fonte.match(/data-testid="comodidades"\s+className="([^"]+)"/)?.[1] ?? '';
    expect(linha).toContain('max-[359px]:grid-cols-[repeat(var(--colunas-pequena),minmax(0,1fr))]');
    expect(fonte).toContain("'--colunas-pequena': Math.min(comodidadesAtivas.length, 2)");
  });

  it('palavras longas quebram com hífen, não em qualquer letra', () => {
    expect(fonte).toContain("Estacionamento: 'Estacio\\u00ADnamento'");
    expect(fonte).toContain('{comHifen(t(meta.labelKey))}');
  });
});
