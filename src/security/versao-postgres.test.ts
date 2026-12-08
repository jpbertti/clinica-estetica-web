import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// A produção (projeto vellora) roda Postgres 17. O banco local, os testes do
// CI e os testes de restauração precisam rodar na mesma versão.
const PRODUCAO = 17;
const raiz = join(__dirname, '../..');
const ler = (p: string) => readFileSync(join(raiz, p), 'utf8');

describe('versão do Postgres igual à da produção', () => {
  it('supabase/config.toml', () => {
    expect(ler('supabase/config.toml')).toMatch(new RegExp(`^major_version = ${PRODUCAO}$`, 'm'));
  });

  it('teste de restauração do CI e o script local', () => {
    expect(ler('scripts/ci/teste-restauracao.sh')).toMatch(new RegExp(`major_version = ${PRODUCAO}\\n`));
    expect(ler('scripts/db-restore-test.ps1')).toMatch(new RegExp(`postgres:${PRODUCAO}\\b`));
  });

  it('o CI instala o pg_dump da mesma versão antes de comparar a estrutura', () => {
    const ci = ler('.github/workflows/ci.yml');
    const cliente = ci.indexOf(`postgresql-client-${PRODUCAO}`);
    expect(cliente).toBeGreaterThan(-1);
    expect(cliente).toBeLessThan(ci.indexOf('scripts/ci/estrutura-completa.sh'));
  });
});
