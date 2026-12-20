// Ficha da cliente: os atalhos "Nova ficha", "Assinar termo" e "Nova sessão de
// fotos" do modal do agendamento navegam para a própria página com ?tab=...&novo=1.
// A aba tem de seguir a URL, e não só a da primeira carga.
import { screen } from '@testing-library/react';
import { useReducer } from 'react';
import { useNavigate } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

type Estado = { tab: string };
vi.mock('@/features/clientes/useFichaCliente', () => ({
  useFichaCliente: ({ abaInicial }: { abaInicial: string }) => {
    const [estado, dispatch] = useReducer(
      (s: Estado, a: { type: string; tab?: string }) => (a.type === 'aba' && a.tab ? { ...s, tab: a.tab } : s),
      { tab: abaInicial },
    );
    return {
      estado: {
        ...estado,
        loading: false,
        client: { id: 'c1', nomeCompleto: 'Ana Teste', email: 'ana@exemplo.com', telefone: null, ativo: true },
        dados: { fichas: [], termos: [], fotos: [], agendamentos: [], compras: [], pacotes: [], avaliacoes: [] },
        actionAppt: null,
        evaluationDetail: null,
        productDetail: null,
        pacote: null,
        payPackage: null,
      },
      dispatch,
      load: vi.fn(),
      openPackage: vi.fn(),
      handlePackagePayment: vi.fn(),
      copy: vi.fn(),
    };
  },
}));
vi.mock('@/features/anamnese/components/ProntuarioList', () => ({
  ProntuarioList: ({ autoNew }: { autoNew?: boolean }) => <p>prontuário {autoNew ? 'novo' : ''}</p>,
}));
vi.mock('@/features/termos/components/TermosList', () => ({
  TermosList: ({ autoNew }: { autoNew?: boolean }) => <p>termos {autoNew ? 'novo' : ''}</p>,
}));
vi.mock('@/features/fotos/components/FotosList', () => ({
  FotosList: ({ autoNew }: { autoNew?: boolean }) => <p>fotos {autoNew ? 'novo' : ''}</p>,
}));
vi.mock('@/features/clientes/InfoCliente', () => ({ InfoCliente: () => <p>informações</p> }));

import AdminDetalhesClientePage from './AdminDetalhesClientePage';

/** Botão de fora que navega como o modal do agendamento faz. */
function Atalho({ para }: { para: string }) {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(para)}>
      atalho
    </button>
  );
}

describe('ficha da cliente: atalhos do agendamento', () => {
  it.each([
    ['prontuario', 'prontuário novo'],
    ['termos', 'termos novo'],
    ['fotos', 'fotos novo'],
  ])('na própria página, ?tab=%s&novo=1 abre a aba e o "novo"', async (aba, esperado) => {
    const t = abrirTela(
      <>
        <AdminDetalhesClientePage />
        <Atalho para={`/admin/clientes/c1?tab=${aba}&novo=1&ag=ag1`} />
      </>,
      { caminho: '/admin/clientes/c1', rota: '/admin/clientes/:id' },
    );
    expect(await screen.findByText('informações')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'atalho' }));
    expect(await screen.findByText(esperado)).toBeInTheDocument();
  });
});
