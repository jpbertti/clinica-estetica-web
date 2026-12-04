// Fase 1, item 1.6 (Banca 28/11, C1): Pix sem duplicar.
// Cada clique em "Pagar" (ou cada volta ao checkout) criava um Pix novo para o
// mesmo agendamento. O cliente podia pagar dois e a clínica tinha de devolver um.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  diaUtc,
  pixAindaVale,
  pixPendenteServe,
} from '../../supabase/functions/_shared/pagamentoCliente.ts';

// Supabase falso: guarda os filtros e devolve `linha`.
let linha: Record<string, unknown> | null = null;
let filtros: Array<[string, string, unknown]> = [];
vi.mock('@/lib/supabase', () => {
  const query: any = {
    select: () => query,
    eq: (c: string, v: unknown) => (filtros.push(['eq', c, v]), query),
    gte: (c: string, v: unknown) => (filtros.push(['gte', c, v]), query),
    order: () => query,
    limit: () => query,
    maybeSingle: () => Promise.resolve({ data: linha, error: null }),
  };
  return { supabase: { from: () => query } };
});

import { pagamentosRepo } from '@/repositories/pagamentos';

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

const hoje = '2026-12-04';
const pix = (o: Partial<{ tipo: string; valor: number | string; criado_em: string; pix_payload: string | null }> = {}) => ({
  tipo: 'total',
  valor: '150.00',
  criado_em: '2026-12-04T13:20:00+00:00',
  pix_payload: '000201...',
  ...o,
});

describe('quando o Pix pendente serve de novo', () => {
  it('mesmo tipo, mesmo valor e criado hoje: serve', () => {
    expect(pixPendenteServe(pix(), { tipo: 'total', valor: 150, hoje })).toBe(true);
  });
  it('valor diferente (outro desconto) não serve', () => {
    expect(pixPendenteServe(pix(), { tipo: 'total', valor: 135, hoje })).toBe(false);
  });
  it('centavos iguais com arredondamento de número decimal: serve', () => {
    expect(pixPendenteServe(pix({ valor: 0.3 }), { tipo: 'total', valor: 0.1 + 0.2, hoje })).toBe(true);
  });
  it('sinal não serve para pagamento total', () => {
    expect(pixPendenteServe(pix({ tipo: 'sinal' }), { tipo: 'total', valor: 150, hoje })).toBe(false);
  });
  it('Pix de ontem não serve (venceu)', () => {
    expect(pixPendenteServe(pix({ criado_em: '2026-12-03T23:59:00+00:00' }), { tipo: 'total', valor: 150, hoje })).toBe(false);
  });
  it('a data vale em UTC, a mesma do vencimento', () => {
    // 22h de 03/12 em São Paulo já é 04/12 em UTC.
    expect(pixPendenteServe(pix({ criado_em: '2026-12-03T22:00:00-03:00' }), { tipo: 'total', valor: 150, hoje })).toBe(true);
    expect(diaUtc(new Date('2026-12-03T22:00:00-03:00'))).toBe('2026-12-04');
  });
  it('sem QR, ou sem Pix, não serve', () => {
    expect(pixPendenteServe(pix({ pix_payload: null }), { tipo: 'total', valor: 150, hoje })).toBe(false);
    expect(pixPendenteServe(null, { tipo: 'total', valor: 150, hoje })).toBe(false);
  });
});

describe('status do Asaas em que o Pix antigo ainda vale', () => {
  it('aguardando ou já pago: vale', () => {
    for (const s of ['PENDING', 'CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH']) expect(pixAindaVale(s)).toBe(true);
  });
  it('vencido, estornado ou desconhecido: não vale', () => {
    for (const s of ['OVERDUE', 'REFUNDED', 'DELETED', '', null]) expect(pixAindaVale(s)).toBe(false);
  });
});

describe('process-payment', () => {
  const fonte = ler('supabase/functions/process-payment/handler.ts');
  it('procura o Pix pendente do agendamento antes de criar outro', () => {
    expect(fonte.includes('pixPendenteServe(') && fonte.includes('pixAindaVale(')).toBe(true);
    expect(fonte.indexOf('pixPendenteServe(')).toBeLessThan(fonte.indexOf('createPayment('));
  });
  it('cancela no Asaas o Pix que não serve mais', () => {
    expect(fonte.includes('cancelPayment(')).toBe(true);
  });
  it('dois pedidos ao mesmo tempo: trata a violação do índice único', () => {
    expect(fonte.includes("'23505'")).toBe(true);
  });
});

describe('pagamentosRepo.pixPendente (checkout ao abrir)', () => {
  beforeEach(() => {
    linha = null;
    filtros = [];
  });

  it('devolve o Pix pendente de hoje do agendamento', async () => {
    linha = { id: 'tx1', tipo: 'sinal', pix_payload: 'copia-e-cola', pix_qr_base64: 'png' };
    const r = await pagamentosRepo.pixPendente('ag1');
    expect(r).toEqual({ transacaoId: 'tx1', tipo: 'sinal', payload: 'copia-e-cola', qrBase64: 'png' });
    expect(filtros).toContainEqual(['eq', 'agendamento_id', 'ag1']);
    expect(filtros).toContainEqual(['eq', 'metodo', 'pix']);
    expect(filtros).toContainEqual(['eq', 'status', 'pendente']);
    expect(filtros.some(([op, c]) => op === 'gte' && c === 'criado_em')).toBe(true);
  });

  it('sem Pix pendente devolve null', async () => {
    expect(await pagamentosRepo.pixPendente('ag1')).toBeNull();
  });
});
