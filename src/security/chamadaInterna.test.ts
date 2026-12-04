// Fase 2, item 2.10 (Avaliação geral, H8): CRON_SECRET comparado em tempo
// constante em send-push e send-whatsapp-reminders.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chamadaInterna, safeEqual } from '../../supabase/functions/_shared/seguranca.ts';

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
const h = (o: Record<string, string>) => new Headers(o);
const segredos = { cronSecret: 'segredo-cron', serviceKey: 'chave-servico' };

describe('safeEqual', () => {
  it('iguais, diferentes e vazios', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual('', '')).toBe(false);
    expect(safeEqual(null, 'abc')).toBe(false);
  });
});

describe('chamadaInterna', () => {
  it('aceita o CRON_SECRET certo ou o service_role', () => {
    expect(chamadaInterna(h({ 'x-cron-secret': 'segredo-cron' }), segredos)).toBe(true);
    expect(chamadaInterna(h({ Authorization: 'Bearer chave-servico' }), segredos)).toBe(true);
  });

  it('recusa segredo errado, ausente ou sem CRON_SECRET configurado', () => {
    expect(chamadaInterna(h({ 'x-cron-secret': 'segredo-cro' }), segredos)).toBe(false);
    expect(chamadaInterna(h({ Authorization: 'Bearer chave' }), segredos)).toBe(false);
    expect(chamadaInterna(h({}), segredos)).toBe(false);
    expect(chamadaInterna(h({ 'x-cron-secret': '' }), { cronSecret: '', serviceKey: null })).toBe(false);
  });

  it('send-push e send-whatsapp-reminders usam a comparação segura', () => {
    for (const f of ['supabase/functions/send-push/index.ts', 'supabase/functions/send-whatsapp-reminders/index.ts']) {
      const fonte = ler(f);
      expect(fonte).toContain('chamadaInterna(req.headers');
      expect(fonte).not.toMatch(/provided === cronSecret/);
    }
  });
});
