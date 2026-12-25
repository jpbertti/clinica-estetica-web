// Fase 2, itens 2.1 (Banca 28/11, C2) e 2.5 (Avaliação geral, H4): resgate de
// pontos seguro.
// 2.1: o resgate gastava os pontos antes da cobrança; o cartão recusado levava
//      os pontos junto e a nova tentativa batia em "já tem desconto".
// 2.5: "produto grátis" zerava o valor do serviço.
// As regras do banco estão em supabase/tests/fidelidade_resgate_seguro.sql.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { descontoDaRecompensa, recompensaValeNoAgendamento } from '@/utils/recompensa';
import type { FidelidadeRecompensaTipo } from '@/types/models';

let chamadas: Array<[string, unknown]> = [];
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (nome: string, args: unknown) => {
      chamadas.push([nome, args]);
      return Promise.resolve({ data: true, error: null });
    },
  },
}));

import { fidelidadeRepo } from '@/repositories/fidelidade';

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
const rec = (tipo: FidelidadeRecompensaTipo, valor: number | null = null, servicoId: string | null = null) => ({
  tipo,
  valor,
  servicoId,
});

describe('desconto da recompensa (a mesma conta do banco)', () => {
  it('percentual e crédito descontam do preço', () => {
    expect(descontoDaRecompensa(rec('desconto_percentual', 10), 199.9)).toBe(19.99);
    expect(descontoDaRecompensa(rec('credito_reais', 50), 200)).toBe(50);
    expect(descontoDaRecompensa(rec('credito_reais', 500), 200)).toBe(200);
  });

  it('serviço grátis zera o serviço', () => {
    expect(descontoDaRecompensa(rec('servico_gratis'), 200)).toBe(200);
  });

  it('produto grátis e brinde não mexem no valor do serviço (2.5)', () => {
    expect(descontoDaRecompensa(rec('produto_gratis'), 200)).toBe(0);
    expect(descontoDaRecompensa(rec('brinde'), 200)).toBe(0);
  });

  it('sem recompensa ou sem preço, sem desconto', () => {
    expect(descontoDaRecompensa(undefined, 200)).toBe(0);
    expect(descontoDaRecompensa(rec('credito_reais', 50), 0)).toBe(0);
  });
});

describe('recompensa válida no agendamento', () => {
  it('serviço grátis de outro serviço não aparece', () => {
    expect(recompensaValeNoAgendamento(rec('servico_gratis', null, 's2'), 's1')).toBe(false);
    expect(recompensaValeNoAgendamento(rec('servico_gratis', null, 's1'), 's1')).toBe(true);
  });

  it('sem serviço definido, a recompensa aparece (o banco decide)', () => {
    expect(recompensaValeNoAgendamento(rec('servico_gratis', null, null), 's1')).toBe(true);
    expect(recompensaValeNoAgendamento(rec('servico_gratis', null, 's2'), undefined)).toBe(true);
    expect(recompensaValeNoAgendamento(rec('credito_reais', 50), 's1')).toBe(true);
  });
});

describe('desfazer o resgate quando a cobrança falha (2.1)', () => {
  beforeEach(() => {
    chamadas = [];
  });

  it('o repositório chama fidelidade_desfazer_resgate com o agendamento', async () => {
    await expect(fidelidadeRepo.desfazerResgate('ag-1')).resolves.toBe(true);
    expect(chamadas).toEqual([['fidelidade_desfazer_resgate', { p_agendamento: 'ag-1' }]]);
  });

  it('o checkout desfaz o resgate quando a cobrança falha ou dá erro', () => {
    const fonte = ler('src/pages/usuario/agenda/CheckoutPage.tsx');
    expect(fonte).toContain('fidelidadeRepo.desfazerResgate(');
    expect(fonte).toContain('descontoDaRecompensa(');
  });

  it('no balcão, os pontos saem no mesmo pedido do pagamento: não há o que desfazer (T-36)', () => {
    const fonte = ler('src/components/dialogs/PaymentDialog.tsx');
    expect(fonte).toContain('recompensa_id: rewardId || null');
    expect(fonte).not.toContain('fidelidadeRepo.resgatar(');
    expect(ler('supabase/migrations/20270123000000_dinheiro_uso_real.sql')).toContain('PERFORM public.fidelidade_resgatar(v.clinica_id');
    // Produto grátis não vira 100% de desconto.
    expect(fonte).not.toMatch(/r\.tipo === 'produto_gratis'\)\s*\{\s*setDescontoTipo\('percentual'\)/);
  });

  it('o banco tem a função de desfazer e o resgate idempotente', () => {
    const sql = ler('supabase/migrations/20261204000500_fidelidade_resgate_seguro.sql');
    expect(sql).toContain('FUNCTION public.fidelidade_desfazer_resgate(p_agendamento UUID)');
    expect(sql).toContain('fn_resgate_ativo_no_agendamento(p_agendamento)');
  });
});
