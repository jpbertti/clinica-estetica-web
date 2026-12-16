// Evolução por sessão (item 11.3): consultas auxiliares do repositório.
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { evolucoesRepo } from './evolucoes';
import { SeloEvolucaoPendente } from '@/components/agenda/AgendaViews';
import type { AppointmentModel } from '@/types/models';

beforeEach(() => sb.limpar());

describe('agendamentosComEvolucao', () => {
  it('pergunta em lotes de 200 e devolve os que têm evolução', async () => {
    sb.responder((c) => {
      if (c.alvo !== 'evolucoes') return undefined;
      const ids = c.chamadas.find((x) => x.m === 'in')?.a[1] as string[];
      return { data: ids.filter((id) => id.endsWith('7')).map((id) => ({ agendamento_id: id })) };
    });
    const ids = Array.from({ length: 450 }, (_, i) => `ag${i}`);
    const com = await evolucoesRepo.agendamentosComEvolucao(ids);
    expect(sb.de('evolucoes')).toHaveLength(3);
    expect(com.has('ag7')).toBe(true);
    expect(com.has('ag447')).toBe(true);
    expect(com.has('ag8')).toBe(false);
  });

  it('sem ids, não consulta', async () => {
    expect((await evolucoesRepo.agendamentosComEvolucao([])).size).toBe(0);
    expect(sb.de('evolucoes')).toHaveLength(0);
  });
});

describe('produtosRecentes', () => {
  it('um por nome, o mais recente primeiro', async () => {
    sb.responder({
      evolucoes: {
        data: [
          { criado_em: '2026-12-10', produtos: [{ produto: 'Toxina 100U', lote: 'NOVO1', validade: '2027-08-31', unidade: 'U', ordem: 0 }] },
          { criado_em: '2026-12-01', produtos: [{ produto: 'toxina 100u', lote: 'VELHO', validade: '2027-01-31', unidade: 'U', ordem: 0 }, { produto: 'Anestésico', lote: null, validade: null, unidade: 'litro', ordem: 1 }] },
        ],
      },
    });
    expect(await evolucoesRepo.produtosRecentes('c1')).toEqual([
      { produto: 'Toxina 100U', lote: 'NOVO1', validade: '2027-08-31', unidade: 'U' },
      { produto: 'Anestésico', lote: '', validade: '', unidade: '' },
    ]);
  });
});

describe('selo da agenda', () => {
  const appt = { id: 'a', status: 'concluido' } as AppointmentModel;
  it('aparece só no atendimento com evolução pendente', () => {
    const { rerender } = render(<SeloEvolucaoPendente appt={{ ...appt, evolucaoPendente: true }} />);
    expect(screen.getByText('Evolução pendente')).toBeInTheDocument();
    rerender(<SeloEvolucaoPendente appt={{ ...appt, evolucaoPendente: false }} />);
    expect(screen.queryByText('Evolução pendente')).not.toBeInTheDocument();
  });

  it('no cartão da grade mostra só o ícone, com o nome para leitor de tela', () => {
    render(<SeloEvolucaoPendente appt={{ ...appt, evolucaoPendente: true }} compacto />);
    const nome = screen.getByText('Evolução pendente');
    expect(nome).toHaveClass('sr-only');
    expect(nome.parentElement).toHaveAttribute('title', 'Evolução pendente');
  });
});
