// Arrastar para o lado troca de aba dentro da tela (ex.: abas da página da clínica).
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useArrastarLateral } from './useArrastarLateral';

const ABAS = ['Serviços', 'Detalhes', 'Equipe', 'Pacotes', 'Avaliações'];

function Tela({ inicial = 0, filhos }: { inicial?: number; filhos?: React.ReactNode }) {
  const [i, setI] = useState(inicial);
  const ref = useArrastarLateral({ total: ABAS.length, indice: i, ir: setI });
  return (
    <div ref={ref} data-testid="area">
      <p>aba:{ABAS[i]}</p>
      {filhos}
    </div>
  );
}

function arrastar(alvo: Element, de: number, ate: number, dy = 0) {
  fireEvent.touchStart(alvo, { touches: [{ clientX: de, clientY: 300 }] });
  fireEvent.touchMove(alvo, { touches: [{ clientX: (de + ate) / 2, clientY: 300 + dy / 2 }] });
  fireEvent.touchMove(alvo, { touches: [{ clientX: ate, clientY: 300 + dy }] });
  fireEvent.touchEnd(alvo, { touches: [] });
}

describe('arrastar para trocar de aba', () => {
  it('para a esquerda vai à próxima aba; para a direita, à anterior', () => {
    render(<Tela />);
    const area = screen.getByTestId('area');
    arrastar(area, 300, 150);
    expect(screen.getByText('aba:Detalhes')).toBeInTheDocument();
    arrastar(area, 300, 150);
    expect(screen.getByText('aba:Equipe')).toBeInTheDocument();
    arrastar(area, 100, 250);
    expect(screen.getByText('aba:Detalhes')).toBeInTheDocument();
  });

  it('não passa da primeira nem da última', () => {
    render(<Tela />);
    arrastar(screen.getByTestId('area'), 100, 250);
    expect(screen.getByText('aba:Serviços')).toBeInTheDocument();
    render(<Tela inicial={4} />);
    arrastar(screen.getAllByTestId('area')[1], 300, 150);
    expect(screen.getByText('aba:Avaliações')).toBeInTheDocument();
  });

  it('arrasto curto, vertical ou começando na borda não troca', () => {
    render(<Tela />);
    const area = screen.getByTestId('area');
    arrastar(area, 300, 260);
    arrastar(area, 300, 150, 200);
    arrastar(area, 10, 200);
    expect(screen.getByText('aba:Serviços')).toBeInTheDocument();
  });

  it('não reage dentro de um campo', () => {
    render(<Tela filhos={<input aria-label="campo" />} />);
    arrastar(screen.getByLabelText('campo'), 300, 150);
    expect(screen.getByText('aba:Serviços')).toBeInTheDocument();
  });

  it('com um modal aberto não troca de aba (nem dentro dele, nem no fundo)', () => {
    // O Modal fica dentro da página: o arrasto nele trocava a aba e o modal fechava junto.
    render(
      <Tela
        filhos={
          <div role="presentation" className="modal-overlay">
            <div role="dialog" aria-modal="true">
              <p>no modal</p>
            </div>
          </div>
        }
      />,
    );
    arrastar(screen.getByText('no modal'), 300, 150);
    arrastar(screen.getByText('aba:Serviços'), 300, 150);
    expect(screen.getByText('aba:Serviços')).toBeInTheDocument();
  });

  it('modal aberto fora da área (portal) também trava o arrasto da tela', () => {
    render(<Tela />);
    const fora = document.createElement('div');
    fora.setAttribute('role', 'dialog');
    fora.setAttribute('aria-modal', 'true');
    document.body.appendChild(fora);
    arrastar(screen.getByTestId('area'), 300, 150);
    expect(screen.getByText('aba:Serviços')).toBeInTheDocument();
    fora.remove();
    arrastar(screen.getByTestId('area'), 300, 150);
    expect(screen.getByText('aba:Detalhes')).toBeInTheDocument();
  });

  it('uma área de dentro com abas próprias fica só com o gesto dela', () => {
    render(
      <Tela
        filhos={
          <div data-abas-arrasto="">
            <p>dentro</p>
          </div>
        }
      />,
    );
    arrastar(screen.getByText('dentro'), 300, 150);
    expect(screen.getByText('aba:Serviços')).toBeInTheDocument();
  });
});
