// Arrastar a tela para o lado troca de aba da barra de baixo, na ordem dela.
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { CalendarDays, LayoutDashboard, Users } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { useArrastarEntreAbas } from './useArrastarEntreAbas';

const ABAS = [
  { to: '/painel', label: 'Painel', icon: LayoutDashboard },
  { to: '/agenda', label: 'Agenda', icon: CalendarDays },
  { to: '/clientes', label: 'Clientes', icon: Users },
];

function Tela({ children }: { children?: React.ReactNode }) {
  const ref = useArrastarEntreAbas(ABAS, true);
  const { pathname } = useLocation();
  return (
    <div ref={ref} data-testid="area">
      <p>rota:{pathname}</p>
      {children}
    </div>
  );
}

const abrir = (caminho: string, filhos?: React.ReactNode) =>
  render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes>
        <Route path="*" element={<Tela>{filhos}</Tela>} />
      </Routes>
    </MemoryRouter>,
  );

function arrastar(alvo: Element, de: number, ate: number, dy = 0) {
  fireEvent.touchStart(alvo, { touches: [{ clientX: de, clientY: 300 }] });
  fireEvent.touchMove(alvo, { touches: [{ clientX: (de + ate) / 2, clientY: 300 + dy / 2 }] });
  fireEvent.touchMove(alvo, { touches: [{ clientX: ate, clientY: 300 + dy }] });
  fireEvent.touchEnd(alvo, { touches: [] });
}

describe('arrastar entre abas', () => {
  it('para a esquerda vai à próxima aba; para a direita, à anterior', () => {
    abrir('/agenda');
    arrastar(screen.getByTestId('area'), 300, 150);
    expect(screen.getByText('rota:/clientes')).toBeInTheDocument();
    arrastar(screen.getByTestId('area'), 100, 250);
    arrastar(screen.getByTestId('area'), 100, 250);
    expect(screen.getByText('rota:/painel')).toBeInTheDocument();
  });

  it('não passa da última aba', () => {
    abrir('/clientes');
    arrastar(screen.getByTestId('area'), 300, 150);
    expect(screen.getByText('rota:/clientes')).toBeInTheDocument();
  });

  it('arrasto curto, vertical ou começando na borda não troca', () => {
    abrir('/agenda');
    const area = screen.getByTestId('area');
    arrastar(area, 300, 260);
    arrastar(area, 300, 150, 200);
    arrastar(area, 10, 200);
    expect(screen.getByText('rota:/agenda')).toBeInTheDocument();
  });

  it('tela de detalhe e campos de texto ficam de fora', () => {
    abrir('/agenda/123', <input aria-label="campo" />);
    arrastar(screen.getByTestId('area'), 300, 150);
    expect(screen.getByText('rota:/agenda/123')).toBeInTheDocument();
  });

  it('não reage ao arrasto dentro de um campo', () => {
    abrir('/agenda', <input aria-label="campo" />);
    arrastar(screen.getByLabelText('campo'), 300, 150);
    expect(screen.getByText('rota:/agenda')).toBeInTheDocument();
  });
});
