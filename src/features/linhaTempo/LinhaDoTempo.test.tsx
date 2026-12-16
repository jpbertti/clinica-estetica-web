// Aba Linha do tempo e comparador de fotos (item 11.3, PR C).
import { screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import type { FichaAnamneseModel, FotoSessaoModel, TermoAssinadoModel } from '@/types/models';
import { LinhaDoTempo } from './LinhaDoTempo';
import { CompararFotos } from '@/features/fotos/components/CompararFotos';

const evolucao = {
  id: 'ev1',
  clinica_id: 'c1',
  cliente_id: 'cli1',
  agendamento_id: 'ag1',
  profissional_id: 'p1',
  servico_id: 's1',
  servico_nome: 'Toxina botulínica',
  data_atendimento: '2026-12-07T18:00:00Z',
  procedimento: 'Toxina no terço superior.',
  areas: ['Testa'],
  parametros: [],
  intercorrencias: null,
  orientacoes: null,
  criado_por: 'p1',
  criado_em: '2026-12-07T19:00:00Z',
  atualizado_em: '2026-12-07T19:00:00Z',
  fecha_em: '2026-12-08T19:00:00Z',
  profissional: { nome_completo: 'Ana Souza' },
  produtos: [{ id: 'pr1', evolucao_id: 'ev1', clinica_id: 'c1', ordem: 0, produto: 'Toxina 100U', lote: 'C3456A', validade: '2027-08-31', quantidade: 24, unidade: 'U' }],
  adendos: [{ id: 'a1', evolucao_id: 'ev1', clinica_id: 'c1', autor_id: 'p1', texto: 'Foram 22 U, e não 24.', criado_em: '2026-12-09T10:00:00Z', autor: { nome_completo: 'Ana Souza' } }],
};

const fotos: FotoSessaoModel[] = [
  {
    id: 'fs1',
    clinicaId: 'c1',
    clienteId: 'cli1',
    titulo: 'Rosto, frente',
    dataSessao: '2026-09-01',
    arquivos: [
      { id: 'f-antes', sessaoId: 'fs1', momento: 'antes', storagePath: 'a', ordem: 0, url: 'https://x/antes.webp' },
      { id: 'f-depois', sessaoId: 'fs1', momento: 'depois', storagePath: 'b', ordem: 1, url: 'https://x/depois.webp' },
    ],
  },
];
const fichas = [{ id: 'an1', tipo: 'Facial', modeloNome: 'Anamnese facial', criadoEm: '2026-08-20T13:00:00Z' }] as FichaAnamneseModel[];
const termos = [
  { id: 'tm1', titulo: 'Termo de toxina', assinanteNome: 'Mariana Souza', assinadoEm: '2026-12-07T17:00:00Z', invalidadoEm: '2026-12-08T10:00:00Z' },
] as TermoAssinadoModel[];

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <LinhaDoTempo clinicaId="c1" clienteId="cli1" basePath="/admin/clientes/cli1" fichas={fichas} termos={termos} fotos={fotos} />
    </QueryClientProvider>,
    { caminho: '/admin/clientes/cli1' },
  );
}

beforeEach(() => {
  sb.limpar();
  sb.responder((c) => (c.alvo === 'evolucoes' ? { data: [evolucao] } : c.alvo.startsWith('rpc:') ? {} : undefined));
});

describe('linha do tempo', () => {
  it('mostra os quatro tipos por mês, do mais recente, com o resumo da evolução e o adendo', async () => {
    abrir();
    expect(await screen.findByText('Toxina botulínica')).toBeInTheDocument();
    const meses = screen.getAllByText(/de 2026$/).map((m) => m.textContent);
    expect(meses).toEqual(['Dezembro de 2026', 'Setembro de 2026', 'Agosto de 2026']);
    expect(screen.getByText(/Lote C3456A · 24 U/)).toBeInTheDocument();
    expect(screen.getByText('Foram 22 U, e não 24.')).toBeInTheDocument();
    expect(screen.getByText('Invalidado')).toBeInTheDocument();
    expect(screen.getByText(/1 antes · 1 depois/)).toBeInTheDocument();
  });

  it('filtra por tipo', async () => {
    const t = abrir();
    await screen.findByText('Toxina botulínica');
    await t.user.click(screen.getByRole('button', { name: 'Fotos · 1' }));
    expect(screen.getByText('Rosto, frente')).toBeInTheDocument();
    expect(screen.queryByText('Toxina botulínica')).not.toBeInTheDocument();
    expect(screen.queryByText('Termo de toxina')).not.toBeInTheDocument();
  });

  it('cada item abre a sua página', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Toxina botulínica/ }));
    expect(t.onde()).toBe('/admin/clientes/cli1/evolucao/ag1');
  });

  it('a anamnese abre a ficha', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Anamnese facial/ }));
    expect(t.onde()).toBe('/admin/clientes/cli1/anamnese/an1');
  });

  it('sem nada registrado, explica o que aparece aqui', async () => {
    sb.responder((c) => (c.alvo === 'evolucoes' ? { data: [] } : undefined));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    abrirTela(
      <QueryClientProvider client={qc}>
        <LinhaDoTempo clinicaId="c1" clienteId="cli1" basePath="/b" fichas={[]} termos={[]} fotos={[]} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Nada registrado ainda')).toBeInTheDocument();
  });
});

describe('comparar fotos', () => {
  it('escolhe duas fotos e mostra as duas lado a lado, com a data de cada uma', async () => {
    const t = abrirTela(<CompararFotos sessoes={fotos} open onClose={() => {}} />);
    const comparar = screen.getByRole('button', { name: 'Comparar' });
    expect(comparar).toBeDisabled();
    await t.user.click(screen.getByRole('button', { name: 'Depois · 01/09/2026' }));
    await t.user.click(screen.getByRole('button', { name: 'Antes · 01/09/2026' }));
    await t.user.click(comparar);

    const par = screen.getAllByRole('figure');
    expect(par).toHaveLength(2);
    // A mais antiga (o antes) fica à esquerda, mesmo escolhida por último.
    expect(within(par[0]).getByRole('img')).toHaveAttribute('src', 'https://x/antes.webp');
    expect(within(par[1]).getByRole('img')).toHaveAttribute('src', 'https://x/depois.webp');

    await t.user.click(screen.getByRole('button', { name: 'Escolher outras' }));
    expect(screen.queryAllByRole('figure')).toHaveLength(0);
  });
});
