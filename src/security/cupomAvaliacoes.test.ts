// Fase 2, itens 2.12 (H10) e 2.13 (H11). As regras do banco estão em
// supabase/tests/seguranca_cupom_avaliacoes.sql; aqui, a tela do cupom.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ptBR } from '@/i18n/translations';
import enUS from '@/i18n/en-US';

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('cupom com limite de tentativas (2.12)', () => {
  it('a tela avisa quando passou do limite', () => {
    const fonte = ler('src/pages/admin/assinatura/AdminEscolherPlanoPage.tsx');
    expect(fonte).toContain("cupomInfo.motivo === 'muitas_tentativas'");
    expect(ptBR['assinar.couponTooMany']).toBeTruthy();
    expect(enUS['assinar.couponTooMany']).toBeTruthy();
  });

  it('o banco responde de forma genérica e só com login', () => {
    const sql = ler('supabase/migrations/20261204000700_seguranca_cupom_avaliacoes.sql');
    expect(sql).toContain("'motivo', 'invalido'");
    expect(sql).not.toMatch(/'motivo', '(nao_encontrado|inativo|expirado|esgotado)'/);
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.validar_cupom(text, uuid, text) TO authenticated;');
  });
});

describe('avaliações públicas (2.13)', () => {
  it('nome abreviado e no máximo 50', () => {
    const sql = ler('supabase/migrations/20261204000700_seguranca_cupom_avaliacoes.sql');
    expect(sql).toContain('public.fn_nome_abreviado(c.nome_completo)');
    expect(sql).toContain('LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 0), 50)');
  });
});
