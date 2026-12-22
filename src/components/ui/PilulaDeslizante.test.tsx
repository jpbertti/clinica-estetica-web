import { describe, it, expect, vi, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usePilulaDeslizante } from './PilulaDeslizante';

const OPCOES = ['Todos', 'Ativos', 'Inativos'];

function Grupo() {
  const [valor, setValor] = useState('Todos');
  const { ref, pilula, grupo } = usePilulaDeslizante<HTMLDivElement>(valor);
  return (
    <div ref={ref} {...grupo} className="relative flex">
      {pilula}
      {OPCOES.map((o) => (
        <button key={o} type="button" aria-pressed={valor === o} onClick={() => setValor(o)}>
          <span className="relative">{o}</span>
        </button>
      ))}
    </div>
  );
}

// O jsdom não mede nada: cada botão tem 100 px e fica 108 px depois do anterior.
function medidas() {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(0);
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    return Math.max(0, OPCOES.indexOf(this.textContent ?? '')) * 108;
  });
}

afterEach(() => vi.restoreAllMocks());

describe('usePilulaDeslizante', () => {
  it('sem medida não desenha pílula e o grupo fica como antes', () => {
    render(<Grupo />);
    expect(document.querySelector('[data-pilula]')).toBeNull();
    expect(document.querySelector('[data-deslizante]')).toBeNull();
  });

  it('a pílula fica sob a opção marcada e desliza até a nova', async () => {
    medidas();
    render(<Grupo />);
    const pilula = document.querySelector<HTMLElement>('[data-pilula]')!;
    expect(document.querySelector('[data-deslizante]')).not.toBeNull();
    expect(pilula.style.transform).toBe('translate(0px, 0px)');
    expect(pilula.style.width).toBe('100px');
    await userEvent.click(screen.getByRole('button', { name: 'Inativos' }));
    expect(pilula.style.transform).toBe('translate(216px, 0px)');
  });
});
