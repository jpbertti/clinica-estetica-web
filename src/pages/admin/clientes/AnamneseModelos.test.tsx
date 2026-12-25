// 6.15: ficha de anamnese e editor de modelo.
// - "Cliente preenche" e "Seção N" em sobretítulo, como os outros rótulos.
// - Dados do cliente: rótulos em sobretítulo, nome em Playfair verde.
// - Celular já vem formatado na ficha nova.
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('@/repositories', async (orig) => {
  const real = await orig<typeof import('@/repositories')>();
  const { MODELOS_SEED } = await import('@/features/anamnese/schema/seeds');
  return {
    ...real,
    clientsRepo: { getById: async () => ({ id: 'k1', nomeCompleto: 'Maria Lima', email: 'maria@exemplo.com', telefone: '12988887777' }) },
    modelosFichaRepo: { getById: async () => ({ id: 'm1', nome: 'Avaliação facial', schema: MODELOS_SEED[0].schema }) },
    appointmentsRepo: { listAll: async () => [] },
  };
});

import { sb } from '@/test/supabaseMock';
import { useAuth } from '@/stores/auth';
import { SectionCard } from '@/features/anamnese/components/SectionCard';
import { SectionEditor } from '@/features/anamnese/editor/SectionEditor';
import AnamneseFichaPage from './AnamneseFichaPage';

const SECAO = { key: 's1', title: 'Dados pessoais', audience: 'cliente', fields: [] } as never;

describe('anamnese e modelos de ficha', () => {
  it('seção da ficha: "Cliente preenche" em sobretítulo', () => {
    render(<SectionCard section={SECAO}>{null}</SectionCard>);
    expect(screen.getByText('Cliente preenche')).toHaveClass('eyebrow-sm');
  });

  it('editor do modelo: "Seção 1" em sobretítulo, título em Playfair', () => {
    render(
      <SectionEditor section={SECAO} index={0} count={1} makeFieldKey={() => 'k'} onChange={() => {}} onRemove={() => {}} onMove={() => {}} />,
    );
    expect(screen.getByText('Seção 1')).toHaveClass('eyebrow-sm');
    expect(screen.getByText('Dados pessoais')).toHaveClass('font-display', 'text-primary');
  });

  it('ficha nova: rótulos em sobretítulo, nome em Playfair verde e celular formatado', async () => {
    sb.responder({ 'rpc:pode_ver_prontuario': { data: true } });
    useAuth.setState({ clinicaAtivaId: 'c1', userId: 'a1', userTipo: 'admin' } as never);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/admin/clientes/k1/anamnese/nova?modelo=m1']}>
          <Routes>
            <Route path="/admin/clientes/:id/anamnese/:fichaId" element={<AnamneseFichaPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const nome = await screen.findByText('Maria Lima', { selector: 'dd' });
    expect(nome).toHaveClass('font-display', 'font-bold', 'text-primary');
    expect(screen.getByText('E-mail', { selector: 'dt' })).toHaveClass('eyebrow-sm');
    expect(screen.getByLabelText('Celular')).toHaveValue('(12) 98888-7777');
  });
});
