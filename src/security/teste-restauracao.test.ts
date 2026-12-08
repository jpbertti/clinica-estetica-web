import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// 8.3: o teste de restauração lê a produção e restaura num banco descartável.
// Ele nunca escreve na produção e nunca guarda o dump (tem dados de clientes).
const raiz = join(__dirname, '../..');
const wf = readFileSync(join(raiz, '.github/workflows/restauracao.yml'), 'utf8');
const sh = readFileSync(join(raiz, 'scripts/ci/teste-restauracao.sh'), 'utf8');
const codigo = sh.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');

describe('teste de restauração', () => {
  it('só roda agendado ou à mão, nunca em push ou PR', () => {
    const gatilhos = wf.slice(wf.indexOf('\non:'), wf.indexOf('\nconcurrency:'));
    expect(gatilhos).toMatch(/schedule:/);
    expect(gatilhos).toMatch(/workflow_dispatch:/);
    expect(gatilhos).not.toMatch(/\bpush:|pull_request/);
  });

  it('da produção só faz dump (leitura)', () => {
    const remotos = codigo.match(/supabase [^\n]*--remote[^\n]*/g) ?? [];
    expect(remotos.length).toBe(3);
    for (const r of remotos) expect(r).toMatch(/^supabase db dump /);
    expect(codigo).not.toMatch(/db push|db reset|functions deploy/);
  });

  it('restaura só no banco local descartável', () => {
    const psql = codigo.match(/psql "\$[A-Z_]+"/g) ?? [];
    expect(psql.length).toBeGreaterThan(0);
    for (const p of psql) expect(p).toBe('psql "$URL"');
    expect(codigo).toMatch(/URL="postgresql:\/\/postgres:postgres@127\.0\.0\.1:\$PORTA\/postgres"/);
    expect(codigo).toMatch(/--single-transaction/);
  });

  it('não guarda o dump: pasta temporária apagada no fim e nada de artefato', () => {
    expect(codigo).toMatch(/TMP=\$\(mktemp -d\)/);
    expect(codigo).toMatch(/trap limpar EXIT/);
    expect(codigo).toMatch(/rm -rf "\$TMP"/);
    expect(wf).not.toMatch(/upload-artifact|actions\/cache/);
  });

  it('falha se alguma contagem diferir ou se vier vazio', () => {
    expect(codigo).toMatch(/Contagem diferente[^\n]*exit 1|exit 1[^\n]*Contagem diferente|"::error::Contagem diferente[\s\S]{0,80}exit 1/);
    expect(codigo).toMatch(/set -euo pipefail/);
  });
});
