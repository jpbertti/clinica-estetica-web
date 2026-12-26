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
import { ConfirmHost } from '@/components/dialogs/ConfirmDialog';
import AdminCaixaPage from './AdminCaixaPage';

type Linha = Record<string, unknown>;
let caixa: Linha | null;
let contas: Linha[];
let erroAoAbrir: { code: string; message: string } | null;
/** Sem a permissão Caixa, o banco não muda nenhuma linha e não dá erro. */
let semPermissao: boolean;

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  caixa = null;
  contas = [];
  erroAoAbrir = null;
  semPermissao = false;
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1' } as never);
  sb.responder((c) => {
    if (c.alvo === 'caixas') {
      if (chamou(c, 'insert')) {
        if (erroAoAbrir) return { error: erroAoAbrir };
        caixa = { id: 'cx1', status: 'aberto', aberto_em: new Date().toISOString(), ...arg(c, 'insert') };
        return { data: caixa };
      }
      if (chamou(c, 'update')) {
        if (semPermissao) return { data: [] };
        caixa = null;
        return { data: [{ id: 'cx1' }] };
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
      <ConfirmHost />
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

  // T-67: sangria com um zero a mais passava direto, e não havia como desfazer.
  it('sangria maior que o dinheiro da gaveta: pergunta antes; voltar não grava', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Sangria' }));
    const modal = await screen.findByRole('dialog');
    await t.user.type(within(modal).getByLabelText('Valor'), '50000');
    await t.user.type(within(modal).getByLabelText('Motivo'), 'Banco');
    await t.user.click(within(modal).getByRole('button', { name: 'Registrar' }));
    const pergunta = await screen.findByRole('dialog', { name: 'Retirar mais do que há na gaveta?' });
    expect(reais(pergunta.textContent)).toContain('R$ 500,00, mas o dinheiro esperado na gaveta é R$ 120,00');
    await t.user.click(within(pergunta).getByRole('button', { name: 'Voltar' }));
    expect(contas).toHaveLength(3);
    await t.user.click(within(modal).getByRole('button', { name: 'Registrar' }));
    await t.user.click(await screen.findByRole('button', { name: 'Registrar assim' }));
    await waitFor(() => expect(contas).toHaveLength(4));
  });

  it('sangria por Pix não sai da gaveta: não pergunta', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Sangria' }));
    const modal = await screen.findByRole('dialog');
    await t.user.type(within(modal).getByLabelText('Valor'), '50000');
    await t.user.type(within(modal).getByLabelText('Motivo'), 'Banco');
    await t.user.selectOptions(within(modal).getByRole('combobox'), 'pix');
    await t.user.click(within(modal).getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(contas).toHaveLength(4));
  });

  it('desfazer sangria: só na lista de sangrias, com confirmação', async () => {
    const t = abrir();
    await t.user.click((await screen.findByText('Saídas')).closest('button')!);
    const saidas = await screen.findByRole('dialog');
    expect(within(saidas).queryByRole('button', { name: 'Desfazer' })).toBeNull();
    await t.user.click(within(saidas).getByRole('button', { name: /fechar/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await t.user.click((await screen.findByText('Sangrias')).closest('button')!);
    await t.user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Desfazer' }));
    const pergunta = await screen.findByRole('dialog', { name: 'Desfazer esta sangria?' });
    expect(sb.de('rpc:desfazer_sangria')).toHaveLength(0);
    await t.user.click(within(pergunta).getByRole('button', { name: 'Desfazer' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Sangria desfeita.'));
    expect(arg(sb.de('rpc:desfazer_sangria')[0], 'rpc')).toEqual({ p_conta: '3' });
  });

  it('fechar: mostra a falta quando o contado é menor e grava o valor contado', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Fechar caixa' }));
    const modal = await screen.findByRole('dialog');
    const contado = within(modal).getByLabelText('Saldo final em dinheiro contado');
    // Abre vazio (T-32): o esperado no campo convidava a confirmar sem contar.
    expect(contado).toHaveValue('');
    await t.user.click(within(modal).getByRole('button', { name: 'Confirmar fechamento' }));
    expect(await within(modal).findByText('Conte o dinheiro da gaveta e digite o valor.')).toBeInTheDocument();
    expect(sb.de('caixas').some((c) => chamou(c, 'update'))).toBe(false);
    await t.user.type(contado, '10000');
    expect(reais(within(modal).getByText(/Diferença/).textContent)).toMatch(/-R\$ 20,00 \(falta\)/);
    await t.user.click(within(modal).getByRole('button', { name: 'Confirmar fechamento' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Caixa fechado.'));
    expect(arg(sb.de('caixas').find((c) => chamou(c, 'update')), 'update')).toMatchObject({ status: 'fechado', saldo_final_real: 100 });
    expect(await screen.findByRole('button', { name: 'Abrir caixa hoje' })).toBeInTheDocument();
  });

  it('fechar: uma venda no meio não apaga o que foi digitado (T-32)', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const t = abrirTela(<QueryClientProvider client={qc}><AdminCaixaPage /></QueryClientProvider>, { caminho: '/admin/caixa' });
    await t.user.click(await screen.findByRole('button', { name: 'Fechar caixa' }));
    const modal = await screen.findByRole('dialog');
    await t.user.type(within(modal).getByLabelText('Saldo final em dinheiro contado'), '10000');
    await t.user.type(within(modal).getByRole('textbox', { name: /observa/i }), 'faltou troco');
    contas = [...contas, { id: 9, tipo_conta: 'receber', valor: 70, forma_pagamento: 'dinheiro', categoria: 'venda_produto' }];
    await qc.invalidateQueries();
    await waitFor(() => expect(reais(modal.textContent)).toContain('R$ 190,00'));
    expect(within(modal).getByLabelText('Saldo final em dinheiro contado')).toHaveValue('100,00');
    expect(within(modal).getByRole('textbox', { name: /observa/i })).toHaveValue('faltou troco');
  });

  it('fechar: gaveta vazia grava zero', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Fechar caixa' }));
    const modal = await screen.findByRole('dialog');
    await t.user.click(within(modal).getByLabelText('A gaveta está vazia (R$ 0,00)'));
    await t.user.click(within(modal).getByRole('button', { name: 'Confirmar fechamento' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Caixa fechado.'));
    expect(arg(sb.de('caixas').find((c) => chamou(c, 'update')), 'update')).toMatchObject({ saldo_final_real: 0 });
  });

  it('fechar sem a permissão: diz que não fechou (T-28)', async () => {
    semPermissao = true;
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Fechar caixa' }));
    const modal = await screen.findByRole('dialog');
    await t.user.type(within(modal).getByLabelText('Saldo final em dinheiro contado'), '10000');
    await t.user.click(within(modal).getByRole('button', { name: 'Confirmar fechamento' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('O caixa não foi fechado')));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
