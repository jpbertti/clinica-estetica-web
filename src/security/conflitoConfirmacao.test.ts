// Fase 2, item 2.17 (Banca 28/11, C8): as consultas de conflito da
// Confirmação ignoravam `error`. Sem rede ou com a consulta recusada, a lista
// vinha vazia e o agendamento seguia sem checar choque de horário.
// 7.5: as consultas foram para o repositório, que lança a falha (unwrap).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { appointmentsRepo } from '@/repositories/appointments';

const src = readFileSync(join(process.cwd(), 'src/pages/usuario/agenda/ConfirmacaoAgendamentoPage.tsx'), 'utf8');

beforeEach(() => {
  sb.limpar();
  sb.responder(() => ({ error: { message: 'sem rede' } }));
});

describe('Confirmação: conflito de horário', () => {
  it('agendamentos do cliente: para quando a consulta falha', async () => {
    expect(src).toMatch(/await appointmentsRepo\.doClienteNoPeriodo\(/);
    await expect(appointmentsRepo.doClienteNoPeriodo('c1', 'a', 'b')).rejects.toThrow('sem rede');
  });
  it('agendamentos do profissional: para quando a consulta falha', async () => {
    expect(src).toMatch(/await appointmentsRepo\.doProfissionalNoPeriodo\(/);
    await expect(appointmentsRepo.doProfissionalNoPeriodo('p1', 'a', 'b')).rejects.toThrow('sem rede');
  });
  it('almoço e bloqueios do profissional: o repositório para quando a consulta falha', () => {
    const repo = readFileSync(join(process.cwd(), 'src/repositories/professionals.ts'), 'utf8');
    const inicio = repo.indexOf('async getProfessionalBlocksAndLunch(');
    const corpo = repo.slice(inicio, repo.indexOf('\n  },', inicio));
    expect(corpo).toMatch(/blocksRes\.error \?\? workRes\.error \?\? lunchRes\.error/);
    expect(corpo).toMatch(/if \(erro\) throw erro;/);
  });
});
