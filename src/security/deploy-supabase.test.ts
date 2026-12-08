import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// 8.1: o deploy para o banco de produção só acontece à mão, da main, com o CI
// verde e a confirmação digitada. A prévia automática nunca muda nada.
const wf = readFileSync(join(__dirname, '../../.github/workflows/deploy.yml'), 'utf8');

function job(nome: string): string {
  const inicio = wf.indexOf(`\n  ${nome}:\n`);
  expect(inicio, `job ${nome}`).toBeGreaterThan(-1);
  const resto = wf.slice(inicio + 1);
  const proximo = resto.slice(1).search(/\n {2}[a-z]+:\n/);
  return proximo === -1 ? resto : resto.slice(0, proximo + 1);
}

describe('workflow de deploy do Supabase', () => {
  it('a prévia roda só depois do CI verde num push e só faz dry-run', () => {
    const previa = job('previa');
    expect(previa).toMatch(/github\.event_name == 'workflow_run'/);
    expect(previa).toMatch(/workflow_run\.conclusion == 'success'/);
    expect(previa).toMatch(/workflow_run\.event == 'push'/);
    const pushes = previa.match(/supabase db push[^\n]*/g) ?? [];
    expect(pushes.length).toBeGreaterThan(0);
    for (const p of pushes) expect(p).toContain('--dry-run');
    expect(previa).not.toMatch(/functions deploy/);
  });

  it('o deploy só roda à mão, com PRODUCAO, da main e com o CI verde', () => {
    const deploy = job('deploy');
    expect(deploy).toMatch(/if: github\.event_name == 'workflow_dispatch'/);
    expect(deploy).toMatch(/"\$CONFIRMACAO" != "PRODUCAO"/);
    expect(deploy).toMatch(/"\$GITHUB_REF" != "refs\/heads\/main"/);
    expect(deploy).toMatch(/gh run list[\s\S]*--commit "\$GITHUB_SHA"[\s\S]*!= "success"/);
    // As checagens vêm antes de qualquer comando que muda a produção.
    expect(deploy.indexOf('PRODUCAO')).toBeLessThan(deploy.indexOf('supabase db push'));
    expect(deploy.indexOf('gh run list')).toBeLessThan(deploy.indexOf('supabase db push'));
  });

  it('o texto digitado não entra direto no script (injeção)', () => {
    expect(wf).not.toMatch(/run:[^\n]*\$\{\{\s*inputs\./);
    const runs = wf.split(/\n\s+run: \|/).slice(1).map((b) => b.split(/\n\s+- name:/)[0]);
    for (const r of runs) expect(r).not.toMatch(/\$\{\{\s*inputs\./);
  });

  it('não reseta banco nem apaga funções, e um deploy não cancela o outro', () => {
    expect(wf).not.toMatch(/db reset|--prune|--include-all/);
    expect(wf).toMatch(/concurrency:\s*\n\s+group: deploy-supabase\s*\n\s+cancel-in-progress: false/);
  });

  it('aponta para o projeto vellora, com a CLI fixa', () => {
    expect(wf).toMatch(/PROJECT_REF: hbvhrnapsfgvbiiiecgd/);
    const versoes = wf.match(/version: [^\n]+/g) ?? [];
    expect(versoes.length).toBeGreaterThan(0);
    for (const v of versoes) expect(v).toMatch(/version: \d+\.\d+\.\d+/);
  });
});
