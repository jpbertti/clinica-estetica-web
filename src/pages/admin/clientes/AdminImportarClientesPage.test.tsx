// Fase 5, item 5.4: tela de importar clientes por planilha. Escolhe o
// arquivo, vê a prévia com os problemas, importa em lotes e baixa o relatório.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import AdminImportarClientesPage from './AdminImportarClientesPage';

const RPC = 'rpc:importar_clientes';
const lotes = () => sb.de(RPC).map((c) => (c.chamadas[0].a[0] as { p_linhas: Array<{ linha: number }> }).p_linhas);

const CSV = [
  'Nome;E-mail;Celular;CPF',
  'Ana Lima;ana@x.com;(11) 99999-0000;529.982.247-25',
  'Bia Souza;;11 98888-0000;',
  ';sem@nome.com;11977770000;',
  'Ana de novo;;11999990000;',
].join('\n');

const arquivo = (texto: string, nome = 'clientes.csv') => new File([texto], nome, { type: 'text/csv' });

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1' } as never);
  sb.responder((c) => {
    if (c.alvo !== RPC) return undefined;
    const linhas = (c.chamadas[0].a[0] as { p_linhas: Array<{ linha: number }> }).p_linhas;
    return {
      data: linhas.map((l, i) => ({
        linha: l.linha,
        resultado: i === 1 ? 'pedido_enviado' : 'criado',
        motivo: null,
        cliente_id: null,
      })),
    };
  });
});

async function abrirComArquivo(texto = CSV) {
  const t = abrirTela(<AdminImportarClientesPage />, { caminho: '/admin/clientes/importar' });
  await t.user.upload(await screen.findByLabelText('Arquivo da planilha (CSV)'), arquivo(texto));
  return t;
}

describe('prévia', () => {
  it('acha as colunas e mostra o que entra e o que fica de fora', async () => {
    await abrirComArquivo();
    expect(await screen.findByText('2 prontas para importar')).toBeInTheDocument();
    expect(screen.getByText('1 com problema (ficam de fora)')).toBeInTheDocument();
    expect(screen.getByText('1 repetidas na planilha (ficam de fora)')).toBeInTheDocument();
    expect((screen.getByLabelText('Telefone') as HTMLSelectElement).value).toBe('2');
    expect(screen.getByText('Nome vazio ou muito curto')).toBeInTheDocument();
    expect(screen.getByText('Repetida na planilha (linha 2)')).toBeInTheDocument();
    expect(sb.de(RPC)).toHaveLength(0);
  });

  it('trocar a coluna refaz a prévia', async () => {
    const t = await abrirComArquivo();
    await screen.findByText('2 prontas para importar');
    await t.user.selectOptions(screen.getByLabelText('Telefone'), '(não usar)');
    // Sem telefone: a Bia fica sem contato; a Ana ainda tem e-mail.
    expect(await screen.findByText('1 prontas para importar')).toBeInTheDocument();
    expect(screen.getAllByText('Sem telefone nem e-mail').length).toBeGreaterThan(0);
  });

  it('planilha só com cabeçalho avisa', async () => {
    await abrirComArquivo('Nome;Telefone\n');
    expect(await screen.findByText('A planilha está vazia ou só tem o cabeçalho.')).toBeInTheDocument();
  });
});

describe('importar', () => {
  it('manda só as linhas prontas e mostra o resultado', async () => {
    const t = await abrirComArquivo();
    await t.user.click(await screen.findByRole('button', { name: 'Importar 2 clientes' }));
    expect(await screen.findByText('Importação concluída')).toBeInTheDocument();
    expect(lotes()).toEqual([
      [
        { linha: 2, nome: 'Ana Lima', email: 'ana@x.com', telefone: '11999990000', cpf: '52998224725', nascimento: null, observacoes: null },
        { linha: 3, nome: 'Bia Souza', email: null, telefone: '11988880000', cpf: null, nascimento: null, observacoes: null },
      ],
    ]);
    const resumo = screen.getByRole('list', { name: 'Resumo' });
    expect(within(resumo).getByText('Cadastrado')).toBeInTheDocument();
    expect(within(resumo).getByText('Pedido de vínculo enviado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Baixar relatório' })).toBeInTheDocument();
  });

  it('planilha grande vai em lotes de 50', async () => {
    const linhas = ['Nome;Telefone'];
    for (let i = 0; i < 120; i++) linhas.push(`Pessoa ${i};119${String(i).padStart(8, '0')}`);
    const t = await abrirComArquivo(linhas.join('\n'));
    await t.user.click(await screen.findByRole('button', { name: 'Importar 120 clientes' }));
    await screen.findByText('Importação concluída');
    expect(lotes().map((l) => l.length)).toEqual([50, 50, 20]);
  });

  it('lote que falhou vira erro no relatório e os outros seguem', async () => {
    let n = 0;
    sb.responder((c) => {
      if (c.alvo !== RPC) return undefined;
      n += 1;
      if (n === 1) return { error: { message: 'statement timeout' } };
      const ls = (c.chamadas[0].a[0] as { p_linhas: Array<{ linha: number }> }).p_linhas;
      return { data: ls.map((l) => ({ linha: l.linha, resultado: 'criado', motivo: null, cliente_id: null })) };
    });
    const linhas = ['Nome;Telefone'];
    for (let i = 0; i < 60; i++) linhas.push(`Pessoa ${i};119${String(i).padStart(8, '0')}`);
    const t = await abrirComArquivo(linhas.join('\n'));
    await t.user.click(await screen.findByRole('button', { name: 'Importar 60 clientes' }));
    await screen.findByText('Importação concluída');
    expect(lotes()).toHaveLength(2);
    const resumo = screen.getByRole('list', { name: 'Resumo' });
    expect(within(resumo).getByText('50')).toBeInTheDocument();
    expect(within(resumo).getByText('10')).toBeInTheDocument();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });
});
