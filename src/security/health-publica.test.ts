import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// 8.4: a função `health` é a sonda pública do monitor de uptime. Ela não exige
// JWT (monitores externos não mandam a chave) e por isso não pode vazar nada
// além de "ok"/"down".
const raiz = join(__dirname, '../..');
const ler = (p: string) => readFileSync(join(raiz, p), 'utf8');

describe('health pública e monitor de disponibilidade', () => {
  it('health não exige JWT; as outras funções continuam como estão', () => {
    const cfg = ler('supabase/config.toml');
    expect(cfg).toMatch(/\[functions\.health\]\s*\nverify_jwt = false/);
    // Só os webhooks do Asaas e a health ficam sem JWT.
    const semJwt = [...cfg.matchAll(/\[functions\.([a-z-]+)\]\s*\nverify_jwt = false/g)].map((m) => m[1]).sort();
    expect(semJwt).toEqual(['asaas-platform-webhook', 'asaas-webhook', 'health']);
  });

  it('a resposta da health não leva mensagem de erro nem dado do banco', () => {
    const fn = ler('supabase/functions/health/index.ts');
    const corpo = fn.slice(fn.indexOf('const body = {'), fn.indexOf('};', fn.indexOf('const body = {')));
    expect(corpo).toMatch(/status:/);
    expect(corpo).not.toMatch(/dbError|error|message|detail/i);
    // Só lê com head: true (contagem sem linhas).
    expect(fn).toMatch(/select\('id', \{ count: 'exact', head: true \}\)/);
  });

  it('o monitor agenda a verificação do site e da health, sem chave', () => {
    const wf = ler('.github/workflows/monitor.yml');
    expect(wf).toMatch(/schedule:\s*\n\s+- cron: '\*\/15 \* \* \* \*'/);
    expect(wf).toMatch(/SITE_URL: https:\/\/bellora-xi\.vercel\.app/);
    expect(wf).toMatch(/HEALTH_URL: https:\/\/hbvhrnapsfgvbiiiecgd\.supabase\.co\/functions\/v1\/health/);
    expect(wf).toMatch(/"status":"ok"/);
    expect(wf).not.toMatch(/secrets\./);
  });
});
