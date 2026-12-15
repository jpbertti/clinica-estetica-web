import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// A CLI do Supabase entra nos workflows com versão fixa. Com "latest", a ação
// consulta a API do GitHub a cada job e às vezes cai com "rate limit exceeded",
// derrubando o CI sem motivo. Para atualizar, troque a versão em todos de uma vez.
const DIR = join(__dirname, '../../.github/workflows');
const workflows = readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f));

describe('CLI do Supabase nos workflows', () => {
  it('acha os workflows que usam a CLI', () => {
    const usam = workflows.filter((f) => readFileSync(join(DIR, f), 'utf8').includes('supabase/setup-cli'));
    expect(usam.length).toBeGreaterThan(3);
  });

  it.each(workflows)('%s usa versão fixa da CLI (nunca latest)', (f) => {
    const wf = readFileSync(join(DIR, f), 'utf8');
    const usos = wf.split('supabase/setup-cli').slice(1);
    for (const uso of usos) {
      const versao = uso.match(/version:\s*([^\s#]+)/)?.[1];
      expect(versao, `${f}: setup-cli sem "version"`).toBeDefined();
      expect(versao, `${f}: fixe a versão da CLI`).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });
});
