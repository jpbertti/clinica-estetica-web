// Tour guiado da cliente: passa pelos itens do menu e pelo sino, e dá para pular.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { GuiaCliente } from './GuiaCliente';

function montar() {
  // Os alvos que o tour procura (barra de baixo e sino), com tamanho na tela.
  document.body.innerHTML = '';
  for (const alvo of ['/clinicas', '/agenda', 'sino', '/perfil']) {
    const el = document.createElement('a');
    el.dataset.guia = alvo;
    el.getBoundingClientRect = () => ({ left: 10, top: 700, right: 90, bottom: 760, width: 80, height: 60, x: 10, y: 700, toJSON: () => ({}) });
    document.body.appendChild(el);
  }
  const onFim = vi.fn();
  render(<GuiaCliente onFim={onFim} />);
  return { onFim, user: userEvent.setup() };
}

describe('tour guiado da cliente', () => {
  it('vai do início ao fim: Clínicas, Agendamentos, Avisos e Perfil', async () => {
    const { onFim, user } = montar();
    expect(screen.getByRole('heading', { name: 'Boas-vindas ao Vellora' })).toBeInTheDocument();
    for (const titulo of ['Clínicas', 'Agendamentos', 'Avisos', 'Perfil', 'Tudo pronto']) {
      await user.click(screen.getByRole('button', { name: 'Próximo' }));
      expect(screen.getByRole('heading', { name: titulo })).toBeInTheDocument();
    }
    expect(screen.getByText('6 de 6')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(onFim).toHaveBeenCalledTimes(1);
  });

  it('pular fecha o tour', async () => {
    const { onFim, user } = montar();
    await user.click(screen.getByRole('button', { name: 'Pular guia' }));
    expect(onFim).toHaveBeenCalledTimes(1);
  });
});
