// Monta uma página com rotas em memória, para os testes de tela (item 3.4).
// `onde()` diz em que caminho o usuário terminou; `estado()` traz o state da
// navegação.
import type { ReactElement } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

export function abrirTela(
  pagina: ReactElement,
  opts: { caminho?: string; rota?: string; state?: unknown } = {},
) {
  // O caminho pode trazer a query (ex.: /redefinir-senha?convite=1).
  const [caminho, query] = (opts.caminho ?? '/tela').split('?');
  // Para onde a tela navegou (fica aqui dentro: o arquivo só exporta funções).
  const Destino = () => {
    const l = useLocation();
    return (
      <div data-testid="destino" data-state={JSON.stringify(l.state ?? null)}>
        {l.pathname}
      </div>
    );
  };
  const user = userEvent.setup();
  const r = render(
    <MemoryRouter initialEntries={[{ pathname: caminho, search: query ? `?${query}` : '', state: opts.state }]}>
      <Routes>
        <Route path={opts.rota ?? caminho} element={pagina} />
        <Route path="*" element={<Destino />} />
      </Routes>
    </MemoryRouter>,
  );
  return {
    ...r,
    user,
    /** Caminho para onde a tela navegou (null se ainda está nela). */
    onde: () => screen.queryByTestId('destino')?.textContent ?? null,
    estado: () => JSON.parse(screen.getByTestId('destino').dataset.state ?? 'null'),
  };
}
