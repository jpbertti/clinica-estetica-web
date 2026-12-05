// 6.6: as sugestões da avaliação ficaram em minúsculas ("Atendimento excelente").
// Uma avaliação antiga, salva com "Atendimento Excelente", continua marcada ao editar.
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import AvaliarAtendimentoPage from './AvaliarAtendimentoPage';

const APPT = {
  id: 'a1', clienteId: 'u1', profissionalId: 'p1', servicoId: 's1', clinicaId: 'c1',
  dataHora: new Date(Date.now() - 86_400_000).toISOString(), status: 'concluido',
  servicoNome: 'Massagem relaxante', profissionalNome: 'Ana Souza',
};

describe('avaliar atendimento', () => {
  it('avaliação antiga com outras maiúsculas: a sugestão continua marcada', async () => {
    abrirTela(<AvaliarAtendimentoPage />, {
      state: {
        appointment: APPT,
        initialEvaluation: { id: 'e1', nota: 5, comentario: 'Ótimo', tags: ['Atendimento Excelente', 'AMBIENTE ACOLHEDOR'] },
      },
    });
    expect(await screen.findByRole('button', { name: 'Atendimento excelente', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ambiente acolhedor', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Profissionalismo', pressed: false })).toBeInTheDocument();
  });

  it('o nome do serviço aparece em destaque', () => {
    abrirTela(<AvaliarAtendimentoPage />, { state: { appointment: APPT } });
    expect(screen.getByText('Massagem relaxante')).toHaveClass('font-display');
  });
});
