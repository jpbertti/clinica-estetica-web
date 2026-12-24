// A tela de serviços da clínica termina no último cartão: o espaço do menu de baixo
// já vem do AppShell (pb com --bottom-nav-h), sem bloco vazio a mais no fim.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Serviços da clínica', () => {
  it('sem espaço vazio sobrando no fim da página', () => {
    const fonte = readFileSync(path.join(__dirname, 'ServicosPage.tsx'), 'utf8');
    expect(fonte).not.toMatch(/<div className="h-\d+" \/>/);
  });
});
