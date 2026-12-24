// Modal: digitar num campo dentro dele não pode tirar o foco (no celular, o teclado fechava a cada letra).
import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Modal } from './Modal';

function ComCampo() {
  const [texto, setTexto] = useState('');
  // onClose novo a cada render, como nas telas (arrow function inline)
  return (
    <Modal open onClose={() => setTexto('')} title="Observações">
      <textarea aria-label="obs" value={texto} onChange={(e) => setTexto(e.target.value)} />
    </Modal>
  );
}

describe('Modal', () => {
  it('o foco fica no campo enquanto a pessoa digita', async () => {
    render(<ComCampo />);
    await act(() => new Promise((r) => setTimeout(r, 10)));
    const campo = screen.getByLabelText('obs');
    campo.focus();
    for (const letra of ['a', 'ab', 'abc']) {
      fireEvent.change(campo, { target: { value: letra } });
      await act(() => new Promise((r) => setTimeout(r, 10)));
      expect(document.activeElement).toBe(campo);
    }
    expect((campo as HTMLTextAreaElement).value).toBe('abc');
  });
});
