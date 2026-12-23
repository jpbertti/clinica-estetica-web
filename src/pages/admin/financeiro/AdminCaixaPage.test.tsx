// Fase 3, item 3.4: tela do caixa. Abrir, ver o dinheiro esperado na gaveta
// (só o que é dinheiro vivo), registrar sangria e fechar com a diferença.
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, chamou, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import AdminCaixaPage from './AdminCaixaPage';

type Linha = Record<string, unknown>;
let caixa: Linha | null;
let contas: Linha[];
let erroAoAbrir: { code: string; message: string } | null;

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  caixa = null;
  contas = [];
  erroAoAbrir = null;
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1' } as never);
  sb.responder((c) => {
    if (c.alvo === 'caixas') {
      if (chamou(c, 'insert')) {
        if (erroAoAbrir) return { error: erroAoAbrir };
        caixa = { id: 'cx1', status: 'aberto', aberto_em: new Date().toISOString(), ...arg(c, 'insert') };
        return { data: caixa };
      }
      if (chamou(c, 'update')) {
        caixa = null;
        return {};
      }
      return { data: caixa };
    }
    if (c.alvo === 'contas') {
      if (chamou(c, 'insert')) {
        contas.push(arg(c, 'insert'));
        return {};
      }
      return { data: contas };
    }
    return undefined;
  });
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminCaixaPage />
    </QueryClientProvider>,
    { caminho: '/admin/caixa' },
  );
}

const reais = (s: string | null | undefined) => (s ?? '').replace(/\s/g, ' ');

describe('caixa fechado', () => {
  it('abre o caixa com o troco inicial', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Abrir caixa hoje' }));
    const modal = await screen.findByRole('dialog');
    await t.user.type(within(modal).getByLabelText('Saldo inicial em dinheiro'), '15000');
    await t.user.click(within(modal).getByRole('button', { name: 'Abrir' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Caixa aberto.'));
    expect(arg(sb.de('caixas').find((c) => chamou(c, 'insert')), 'insert')).toMatchObject({
      clinica_id: 'c1',
      saldo_inicial: 150,
      usuario_id: 'adm1',
      status: 'aberto',
    });
    expect(await screen.findByText('Dinheiro esperado na gaveta')).toBeInTheDocument();
  });

  it('outra pessoa abriu antes: avisa e não duplica', async () => {
    erroAoAbrir = { code: '23505', message: 'duplicate key' };
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Abrir caixa hoje' }));
    const modal = await screen.findByRole('dialog');
    await t.user.click(within(modal).getByRole('button', { name: 'Abrir' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe('caixa aberto', () => {
  beforeEach(() => {
    caixa = { id: 'cx1', status: 'aberto', saldo_inicial: 100, aberto_em: new Date().toISOString() };
    contas = [
      { id: 1, tipo_conta: 'receber', valor: 50, forma_pagamento: 'dinheiro', categoria: 'procedimento' },
      { id: 2, tipo_conta: 'receber', valor: 200, forma_pagamento: 'pix', categoria: 'procedimento' },
      { id: 3, tipo_conta: 'pagar', valor: 30, forma_pagamento: 'dinheiro', categoria: 'sangria' },
    ];
  });

  it('dinheiro esperado = troco + entradas em dinheiro − saídas em dinheiro (o Pix não entra na gaveta)', async () => {
    abrir();
    const rotulo = await screen.findByText('Dinheiro esperado na gaveta');
    expect(reais(rotulo.parentElement?.textContent)).toContain('R$ 120,00');
  });

  it('entradas, saídas e sangrias: ícone ilustrado na linha e no topo do modal, e o título aparece inteiro', async () => {
    contas[0] = { ...contas[0], titulo: 'Atendimento: Limpeza de pele profunda com extração', cliente: { nome_completo: 'Cliente Teste' } };
    const { user } = abrir();
    for (const [rotulo, icone] of [['Entradas', 'entrada'], ['Saídas', 'saida'], ['Sangrias', 'sangria']] as const) {
      const linha = (await screen.findByText(rotulo)).closest('button')!;
      expect(linha.querySelector(`[data-icone-sistema="${icone}"]`), rotulo).not.toBeNull();
      await user.click(linha);
      const modal = await screen.findByRole('dialog');
      expect(modal.querySelector(`[data-icone-sistema="${icone}"]`), rotulo).not.toBeNull();
      if (icone === 'entrada') {
        const titulo = within(modal).getByText('Atendimento: Limpeza de pele profunda com extração');
        expect(titulo.className).not.toMatch(/\btruncate\b/);
        expect(titulo.className).toMatch(/\bbreak-words\b/);
        // Cliente segue numa linha só.
        expect(within(modal).getByText('Cliente Teste').className).toMatch(/\btruncate\b/);
      }
      await user.click(within(modal).getByRole('button', { name: /fechar/i }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    }
  });

  it('botão Sangria e o modal de registrar sangria usam o ícone sangria', async () => {
    const t = abrir();
    const botao = await screen.findByRole('button', { name: 'Sangria' });
    expect(botao.querySelector('[data-icone-sistema="sangria"]')).not.toBeNull();
    await t.user.click(botao);
    const modal = await screen.findByRole('dialog');
    expect(modal.querySelector('[data-icone-sistema="sangria"]')).not.toBeNull();
  });

  it('sangria sem valor nem motivo: avisa e não grava', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Sangria' }));
    const modal = await screen.findByRole('dialog');
    await t.user.click(within(modal).getByRole('button', { name: 'Registrar' }));
    expect(await within(modal).findByText('Informe um valor maior que zero.')).toBeInTheDocument();
    expect(within(modal).getByText('Informe o motivo da sangria.')).toBeInTheDocument();
    expect(contas).toHaveLength(3);
  });

  it('sangria registrada sai do caixa com o motivo', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Sangria' }));
    const modal = await screen.findByRole('dialog');
    await t.user.type(within(modal).getByLabelText('Valor'), '2000');
    await t.user.type(within(modal).getByLabelText('Motivo'), 'Troco do banco');
    await t.user.click(within(modal).getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Sangria registrada.'));
    expect(contas[3]).toMatchObject({ categoria: 'sangria', tipo_conta: 'pagar', valor: 20, caixa_id: 'cx1', titulo: 'Sangria: Troco do banco' });
  });

  it('fechar: mostra a falta quando o contado é menor e grava o valor contado', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Fechar caixa' }));
    const modal = await screen.findByRole('dialog');
    const contado = within(modal).getByLabelText('Saldo final em dinheiro contado');
    expect(contado).toHaveValue('120,00');
    await t.user.clear(contado);
    await t.user.type(contado, '10000');
    expect(reais(within(modal).getByText(/Diferença/).textContent)).toMatch(/-R\$ 20,00 \(falta\)/);
    await t.user.click(within(modal).getByRole('button', { name: 'Confirmar fechamento' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Caixa fechado.'));
    expect(arg(sb.de('caixas').find((c) => chamou(c, 'update')), 'update')).toMatchObject({ status: 'fechado', saldo_final_real: 100 });
    expect(await screen.findByRole('button', { name: 'Abrir caixa hoje' })).toBeInTheDocument();
  });
});
