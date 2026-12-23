// "Insumos usados" no serviço (11.4): carrega a receita salva, mostra o custo
// estimado e a sobra sobre o preço, e grava só o que tem insumo e quantidade.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { chamou, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';
import { ReceitaInsumos } from './ReceitaInsumos';
import { useReceitaServico } from './useReceitaServico';

const insumo = (id: string, nome: string, unidade: string, custo: number) => ({
  id, nome, unidade, embalagem: null, conteudo_embalagem: 1, estoque_minimo: 0, ativo: true, saldo: 10,
  custo_atual: custo, proxima_validade: null, lotes_vencendo: 0, lotes_vencidos: 0, baixo: false,
});

function Tela() {
  const t = useT();
  const r = useReceitaServico('s1');
  return (
    <>
      <ReceitaInsumos itens={r.itens} onChange={r.mudar} preco={900} />
      <button type="button" onClick={() => void r.gravar('s1', t)}>
        gravar
      </button>
    </>
  );
}

beforeEach(() => {
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1', hasPermissao: () => true, isAdmin: () => true } as never);
  sb.responder({
    'rpc:insumos_da_clinica': { data: [insumo('tox', 'Toxina', 'U', 12), insumo('luva', 'Luva', 'unidade', 0.4)] },
    servico_insumos: { data: [{ insumo_id: 'tox', quantidade: 50 }] },
  });
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <Tela />
    </QueryClientProvider>,
  );
}

describe('insumos usados no serviço', () => {
  it('receita salva com custo estimado e a sobra sobre o preço', async () => {
    abrir();
    expect(await screen.findByDisplayValue('50')).toBeInTheDocument();
    expect(screen.getByText('Custo estimado').nextElementSibling?.textContent).toMatch(/R\$\s600,00/);
    expect(screen.getByText('Sobra depois dos insumos').nextElementSibling?.textContent).toMatch(/R\$\s300,00\s*\(33%\)/);
  });

  it('adicionar a luva e gravar manda os dois itens; sem mudar, não grava', async () => {
    const t = abrir();
    await screen.findByDisplayValue('50');
    await t.user.click(screen.getByRole('button', { name: 'gravar' }));
    expect(sb.de('rpc:salvar_receita_servico')).toHaveLength(0);

    await t.user.click(screen.getByRole('button', { name: 'Adicionar insumo' }));
    const selects = screen.getAllByLabelText('Insumo');
    await t.user.selectOptions(selects[1], 'luva');
    await t.user.type(screen.getAllByLabelText('Quantidade')[1], '2');
    await t.user.click(screen.getByRole('button', { name: 'gravar' }));
    await waitFor(() => expect(sb.de('rpc:salvar_receita_servico')).toHaveLength(1));
    expect(
      chamou(sb.de('rpc:salvar_receita_servico')[0], 'rpc', {
        p_servico: 's1',
        p_itens: [{ insumo_id: 'tox', quantidade: 50 }, { insumo_id: 'luva', quantidade: 2 }],
      }),
    ).toBe(true);
  });
});
