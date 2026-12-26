// T-29: sair ou recarregar no meio da anamnese apagava tudo sem perguntar.
import { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter, Link } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { CuidarDoRascunho } from '@/components/common/CuidarDoRascunho';
import { apagarRascunhos, chaveRascunho, guardarRascunho, lerRascunho, limparRascunhosVencidos } from '@/lib/rascunho';
import { useAuth } from '@/stores/auth';
import { useRascunho } from './useRascunho';

function Formulario({ salvo }: { salvo: string }) {
  const [texto, setTexto] = useState(salvo);
  const rascunho = useRascunho({ tela: 'teste', base: salvo, valor: texto, aplicar: setTexto });
  return (
    <>
      <CuidarDoRascunho rascunho={rascunho} />
      <input aria-label="Texto" value={texto} onChange={(e) => setTexto(e.target.value)} />
      <button onClick={rascunho.concluir}>Salvar</button>
      <Link to="/outra">Ir</Link>
    </>
  );
}

const abrir = (salvo = 'antes') =>
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: '/', element: <Formulario salvo={salvo} /> }, { path: '/outra', element: <p>Outra tela</p> }])}
    />,
  );
const chave = chaveRascunho('u1', 'c1', 'teste');
const esperar = (ms = 500) => act(() => new Promise((r) => setTimeout(r, ms)));

beforeEach(() => {
  localStorage.clear();
  useAuth.setState({ userId: 'u1', clinicaAtivaId: 'c1' } as never);
});

describe('rascunho', () => {
  it('recarregou no meio: o que foi digitado volta, e dá para descartar', async () => {
    const t = abrir();
    await userEvent.type(screen.getByLabelText('Texto'), ' e depois');
    await esperar();
    t.unmount();
    abrir();
    expect(await screen.findByText('Recuperamos o que você tinha digitado e não salvou.')).toBeInTheDocument();
    expect(screen.getByLabelText('Texto')).toHaveValue('antes e depois');
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(screen.getByLabelText('Texto')).toHaveValue('antes');
    await esperar();
    expect(lerRascunho(chave, '"antes"')).toBeNull();
  });

  it('trocar de tela com algo digitado pergunta antes', async () => {
    abrir();
    await userEvent.type(screen.getByLabelText('Texto'), '!');
    await userEvent.click(screen.getByText('Ir'));
    expect(await screen.findByText('Sair sem salvar?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Continuar aqui' }));
    expect(screen.getByLabelText('Texto')).toHaveValue('antes!');
    await userEvent.click(screen.getByText('Ir'));
    await userEvent.click(await screen.findByRole('button', { name: 'Sair sem salvar' }));
    expect(await screen.findByText('Outra tela')).toBeInTheDocument();
    expect(lerRascunho(chave, '"antes"')).toBeNull();
  });

  it('salvo ou sem mudança: sai direto', async () => {
    abrir();
    await userEvent.type(screen.getByLabelText('Texto'), '!');
    await userEvent.click(screen.getByText('Salvar'));
    await userEvent.click(screen.getByText('Ir'));
    expect(await screen.findByText('Outra tela')).toBeInTheDocument();
  });

  it('o registro mudou no banco: o rascunho velho não volta', () => {
    guardarRascunho(chave, '"antigo"', 'texto velho');
    abrir('novo');
    expect(screen.getByLabelText('Texto')).toHaveValue('novo');
  });

  it('é de cada conta, vence em um dia e some ao sair da conta', () => {
    guardarRascunho(chave, '""', 'a');
    expect(lerRascunho(chaveRascunho('u2', 'c1', 'teste'), '""')).toBeNull();
    apagarRascunhos();
    expect(lerRascunho(chave, '""')).toBeNull();
    localStorage.setItem(chave, JSON.stringify({ em: Date.now() - 25 * 3600 * 1000, base: '""', valor: 'a' }));
    limparRascunhosVencidos();
    expect(localStorage.getItem(chave)).toBeNull();
  });
});
