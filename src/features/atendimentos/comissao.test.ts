// A comissão lida com falha virava 0 e o pagamento seguia: o profissional
// ficava sem a comissão do atendimento. Agora o lançamento para.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { comissaoParaLancamento } from './comissao';
import { humanizeError } from '@/lib/errors';

beforeEach(() => sb.limpar());

describe('comissão para lançar o pagamento', () => {
  it('devolve o percentual do profissional na clínica do atendimento', async () => {
    sb.responder(() => ({ data: [{ id: 'p1', comissao_agendamentos_percentual: 35 }] }));
    await expect(comissaoParaLancamento('p1', 'c1')).resolves.toBe(35);
    expect(sb.de('rpc:perfis_dados_internos')[0].chamadas[0].a[0]).toEqual({ p_ids: ['p1'], p_clinica: 'c1' });
  });

  it('sem a leitura, para com uma mensagem clara em vez de lançar 0', async () => {
    sb.responder(() => ({ error: { message: 'permission denied' } }));
    const erro = await comissaoParaLancamento('p1', 'c1').catch((e) => e);
    expect(humanizeError(erro)).toBe('Não foi possível ler a comissão do profissional. Tente de novo.');
    expect((erro as Error).cause).toBeTruthy();
  });

  it('sem a clínica do atendimento, também para (não lança 0)', async () => {
    const erro = await comissaoParaLancamento('p1', null).catch((e) => e);
    expect(humanizeError(erro)).toBe('Não foi possível ler a comissão do profissional. Tente de novo.');
    expect(sb.de('rpc:perfis_dados_internos')).toHaveLength(0);
  });

  it('as duas telas de pagamento usam a leitura que para', () => {
    for (const f of ['src/features/atendimentos/AppointmentActionsModal.tsx', 'src/features/agenda/useAcoesAgenda.ts']) {
      const fonte = readFileSync(join(process.cwd(), f), 'utf8');
      expect(fonte, f).toContain('comissaoParaLancamento(');
      expect(fonte, f).not.toContain('getCommissionPct(');
    }
  });
});
