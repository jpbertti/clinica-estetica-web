// Fase 2, item 2.6 (Banca 28/11, S12): comissão numa RPC única.
// O "a receber" era calculado no navegador (valor_total × %), com regra
// diferente da do banco na sessão de pacote. Agora o banco devolve o relatório
// pronto (supabase/tests/comissao_relatorio.sql) e o app só mostra.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let chamadas: Array<[string, any]> = [];
let resposta: unknown = null;
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (nome: string, args: unknown) => {
      chamadas.push([nome, args]);
      return Promise.resolve({ data: resposta, error: null });
    },
  },
}));

import { mapComissao, reportsRepo } from '@/repositories/reports';

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

beforeEach(() => {
  chamadas = [];
  resposta = null;
});

describe('relatório de comissão vem do banco', () => {
  it('chama relatorio_comissao_profissional com o período', async () => {
    resposta = { total: 25, atendimentos: 20, produtos: 5 };
    const range = { start: new Date('2026-12-01T03:00:00Z'), end: new Date('2026-12-31T03:00:00Z') };
    const r = await reportsRepo.getProfessionalCommissions('c1', 'p1', range);
    expect(chamadas).toEqual([
      [
        'relatorio_comissao_profissional',
        { p_clinica: 'c1', p_profissional: 'p1', p_inicio: range.start.toISOString(), p_fim: range.end.toISOString() },
      ],
    ]);
    expect(r.total).toBe(25);
  });

  it('mapeia o JSON do banco (números vêm como texto ou número)', () => {
    const r = mapComissao({
      total: '125.50',
      atendimentos: 120.5,
      produtos: '5',
      atendimentos_pagos: 3,
      pct_atendimentos: '10.00',
      pct_produtos: 5,
      por_dia: [{ date: '2026-12-04', value: '120.50' }],
      por_servico: { Limpeza: '120.50' },
      por_produto: { Sérum: 5 },
      a_receber: '40.00',
      a_receber_qtd: 2,
    });
    expect(r).toEqual({
      total: 125.5,
      atendimentos: 120.5,
      produtos: 5,
      atendimentosPagos: 3,
      pctAtendimentos: 10,
      pctProdutos: 5,
      porDia: [{ date: '2026-12-04', value: 120.5 }],
      porServico: { Limpeza: 120.5 },
      porProduto: { Sérum: 5 },
      aReceber: 40,
      aReceberQtd: 2,
    });
  });

  it('sem dados, tudo zerado', () => {
    const r = mapComissao(null);
    expect(r.total).toBe(0);
    expect(r.porDia).toEqual([]);
    expect(r.porServico).toEqual({});
  });

  it('o app não calcula comissão com o percentual', () => {
    const fonte = ler('src/repositories/reports.ts');
    expect(fonte).not.toMatch(/\*\s*pctAtendimentos/);
    expect(fonte).not.toContain("supabase.rpc('perfis_dados_internos', { p_ids: [profId] })");
  });
});
