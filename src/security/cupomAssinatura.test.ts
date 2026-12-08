// Fase 2, item 2.18 (Banca 28/11, C9): cupom na assinatura.
// - Quem digitava o cupom e clicava direto em Assinar assinava sem desconto
//   (o cupom só valia depois de "Aplicar").
// - "Aplicar" não mostrava carregando.
// - Falha de rede aparecia como "Cupom inválido ou expirado".
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

let resposta: { data: unknown; error: unknown } = { data: null, error: null };
vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: () => Promise.resolve(resposta) },
}));

import { couponsRepo } from '@/repositories/coupons';
import { cupomAntesDeAssinar } from '@/pages/admin/assinatura/assinaturaDados';

describe('cupomAntesDeAssinar', () => {
  it('sem cupom digitado: segue', () => {
    expect(cupomAntesDeAssinar('  ', null)).toBe('seguir');
  });
  it('cupom digitado e ainda não validado: valida antes', () => {
    expect(cupomAntesDeAssinar('BEMVINDO10', null)).toBe('validar');
  });
  it('cupom válido: segue', () => {
    expect(
      cupomAntesDeAssinar('BEMVINDO10', { ok: true, codigo: 'BEMVINDO10', tipo: 'percentual', valor: 10, duracao: 1 }),
    ).toBe('seguir');
  });
  it('cupom recusado: para (não assina sem o desconto que a pessoa esperava)', () => {
    expect(cupomAntesDeAssinar('XYZ', { ok: false, motivo: 'invalido' })).toBe('parar');
    expect(cupomAntesDeAssinar('XYZ', { ok: false, motivo: 'erro' })).toBe('parar');
  });
});

describe('couponsRepo.validar separa erro de rede de cupom inválido', () => {
  it('erro da chamada vira motivo "erro"', async () => {
    resposta = { data: null, error: { message: 'Failed to fetch' } };
    expect(await couponsRepo.validar('X')).toMatchObject({ ok: false, motivo: 'erro' });
  });
  it('resposta do banco passa como está', async () => {
    resposta = { data: { ok: false, motivo: 'invalido' }, error: null };
    expect(await couponsRepo.validar('X')).toEqual({ ok: false, motivo: 'invalido' });
  });
});

describe('tela de escolher plano', () => {
  const src = readFileSync(join(process.cwd(), 'src/pages/admin/assinatura/AdminEscolherPlanoPage.tsx'), 'utf8');
  it('valida o cupom ao clicar em Assinar', () => {
    expect(src).toMatch(/cupomAntesDeAssinar\(/);
  });
  it('mostra carregando no Aplicar', () => {
    expect(src).toMatch(/onClick=\{aplicarCupom\}[^>]*loading=\{validandoCupom\}|loading=\{validandoCupom\}[^>]*onClick=\{aplicarCupom\}/);
  });
  it('tem mensagem própria para erro de rede', () => {
    expect(src).toMatch(/motivo === 'erro'[\s\S]{0,80}assinar\.couponNetError/);
  });
});
