// Cartão "Orçamentos em aberto" do Início (11.2, PR C3): o valor, a
// quantidade e os que vencem em até 3 dias; some sem o recurso e sem orçamento.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { chamou, eq, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
let temRecurso = true;
vi.mock('@/features/flags/useFeature', () => ({ useFeature: () => ({ enabled: temRecurso, loading: false }) }));

import { hojeLocal, somarDias } from '@/features/financeiro/despesas';
import { ResumoOrcamentos } from './ResumoOrcamentos';

const hoje = hojeLocal();
let linhas: Record<string, unknown>[];

beforeEach(() => {
  sb.limpar();
  temRecurso = true;
  linhas = [
    { status: 'enviado', total: 500, validade: somarDias(hoje, 1) },
    { status: 'aguardando_pagamento', total: 250.5, validade: somarDias(hoje, 10) },
  ];
  sb.responder((c) => (c.alvo === 'orcamentos' ? { data: linhas } : undefined));
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <ResumoOrcamentos clinicaId="c1" />
    </QueryClientProvider>,
  );
}

describe('cartão de orçamentos no Início', () => {
  it('valor e quantidade em aberto, e os que vencem logo em destaque', async () => {
    const t = abrir();
    expect(await screen.findByText('Orçamentos em aberto')).toBeInTheDocument();
    expect(screen.getByText('R$ 750,50')).toBeInTheDocument();
    expect(screen.getByText('2 orçamentos em aberto')).toBeInTheDocument();
    expect(screen.getByText('Vencem em até 3 dias').previousElementSibling).toHaveTextContent('1');
    await t.user.click(screen.getByRole('button', { name: /R\$\s750,50/ }));
    expect(t.onde()).toBe('/admin/orcamentos');
  });

  it('pede só os que esperam a cliente, da clínica ativa', async () => {
    abrir();
    await screen.findByText('Orçamentos em aberto');
    const c = sb.de('orcamentos')[0];
    expect(eq(c, 'clinica_id')).toBe('c1');
    expect(chamou(c, 'in', 'status', ['enviado', 'aguardando_pagamento'])).toBe(true);
  });

  it('sem o recurso do plano e sem orçamento em aberto, não aparece', async () => {
    temRecurso = false;
    linhas = [];
    abrir();
    await waitFor(() => expect(sb.de('orcamentos')).toHaveLength(1));
    expect(screen.queryByText('Orçamentos em aberto')).not.toBeInTheDocument();
  });
});
