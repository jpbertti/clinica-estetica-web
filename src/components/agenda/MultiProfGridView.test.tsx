// Agenda > Todos (grade): as colunas dos profissionais dividem a largura por
// igual (com um mínimo, rolando de lado quando são muitas).
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// O menu Ações lê a permissão do store de login, que carrega o Supabase.
vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { MultiProfGridView } from './AgendaViews';

describe('grade de todos os profissionais', () => {
  it('cada coluna ocupa a mesma fração do espaço, com largura mínima', () => {
    const { container } = render(
      <MultiProfGridView
        professionals={[
          { id: 'p1', nome: 'Ana', avatarUrl: null },
          { id: 'p2', nome: 'Bia', avatarUrl: null },
          { id: 'p3', nome: 'Cris', avatarUrl: null },
        ]}
        appointments={[]}
        lunchByProf={{}}
        blocksByProf={{}}
        onAction={vi.fn()}
        activeCaixaId={null}
      />,
    );
    const colunas = container.querySelectorAll('[data-coluna-prof]');
    expect(colunas).toHaveLength(3);
    for (const c of colunas) {
      expect(c).toHaveClass('flex-1', 'basis-0', 'min-w-[150px]');
      expect(c.className).not.toMatch(/(^|\s)w-\[/);
    }
  });
});
