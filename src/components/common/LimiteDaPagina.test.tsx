// T-07 e T-19: a falha ao ler virava tela vazia ("o caixa está fechado").
import { useEffect } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';
import { DE_APOIO, mostrarFalha } from '@/lib/falhaAoCarregar';
import { FaixaSemConexao } from './FaixaSemConexao';
import { LimiteDaPagina } from './LimiteDaPagina';

let ler: () => Promise<string>;
const Tela = () => {
  const { data } = useQuery({ queryKey: ['tela'], queryFn: () => ler() });
  return <p>{data ?? 'O caixa está fechado'}</p>;
};
const TelaComEfeito = () => {
  const falhou = useFalhaAoCarregar();
  useEffect(() => {
    ler().catch(falhou);
  }, [falhou]);
  return <p>Formulário vazio</p>;
};
const ComApoio = () => {
  const { isError } = useQuery({ queryKey: ['apoio'], queryFn: () => ler(), ...DE_APOIO });
  return <p>{isError ? 'Sem o cartão' : 'Lendo'}</p>;
};

const montar = (tela: React.ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, throwOnError: mostrarFalha, networkMode: 'always' } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <LimiteDaPagina>{tela}</LimiteDaPagina>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('falha ao carregar a tela', () => {
  it('servidor falhou: mostra o aviso, e "Tentar de novo" traz a tela', async () => {
    ler = () => Promise.reject(Object.assign(new Error('boom'), { status: 500 }));
    montar(<Tela />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('O caixa está fechado')).toBeNull();
    ler = () => Promise.resolve('Caixa aberto');
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Caixa aberto')).toBeInTheDocument();
  });

  it('tela que lê num efeito também troca o formulário vazio pelo aviso', async () => {
    ler = () => Promise.reject(new Error('boom'));
    montar(<TelaComEfeito />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Formulário vazio')).toBeNull();
  });

  it('consulta de apoio não derruba a tela', async () => {
    ler = () => Promise.reject(new Error('boom'));
    montar(<ComApoio />);
    expect(await screen.findByText('Sem o cartão')).toBeInTheDocument();
  });

  it('sem internet: fala em conexão, na tela e na faixa', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    ler = () => Promise.reject(new TypeError('Failed to fetch'));
    montar(
      <>
        <Tela />
      </>,
    );
    expect(await screen.findByText('Você está sem conexão')).toBeInTheDocument();
    render(<FaixaSemConexao />);
    expect(screen.getAllByText(/sem conexão/i).length).toBeGreaterThan(1);
  });
});
