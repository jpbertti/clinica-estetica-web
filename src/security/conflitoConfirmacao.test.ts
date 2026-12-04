// Fase 2, item 2.17 (Banca 28/11, C8): as consultas de conflito da
// Confirmação ignoravam `error`. Sem rede ou com a consulta recusada, a lista
// vinha vazia e o agendamento seguia sem checar choque de horário.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(join(process.cwd(), 'src/pages/usuario/agenda/ConfirmacaoAgendamentoPage.tsx'), 'utf8');

describe('Confirmação: conflito de horário', () => {
  it('agendamentos do cliente: para quando a consulta falha', () => {
    expect(src).toMatch(/const \{ data: clientBookings, error: (\w+) \}[\s\S]*?if \(\1\) throw \1;/);
  });
  it('agendamentos do profissional: para quando a consulta falha', () => {
    expect(src).toMatch(/const \{ data: profBookings, error: (\w+) \}[\s\S]*?if \(\1\) throw \1;/);
  });
  it('almoço e bloqueios do profissional: o repositório para quando a consulta falha', () => {
    const repo = readFileSync(join(process.cwd(), 'src/repositories/professionals.ts'), 'utf8');
    const inicio = repo.indexOf('async getProfessionalBlocksAndLunch(');
    const corpo = repo.slice(inicio, repo.indexOf('\n  },', inicio));
    expect(corpo).toMatch(/blocksRes\.error \?\? workRes\.error \?\? lunchRes\.error/);
    expect(corpo).toMatch(/if \(erro\) throw erro;/);
  });
});
