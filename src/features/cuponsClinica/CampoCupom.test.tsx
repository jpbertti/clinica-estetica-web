// "Tenho um cupom" da cliente (12.8): aplica no agendamento, mostra o motivo
// quando não vale, tira o cupom e aplica sozinho o código do link.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { CampoCupom } from './CampoCupom';

const OK = { ok: true, codigo: 'VERAO10', tipo: 'percentual', valor: 10, valor_original: 180, desconto: 18, total: 162 };
let aplicado: unknown;
let aplicar: { data?: unknown; error?: unknown };
const onMudou = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  aplicado = null;
  aplicar = { data: OK };
  sb.responder((c) => {
    if (c.alvo === 'cupons_clinica_usos') return { data: aplicado };
    if (c.alvo === 'rpc:aplicar_cupom_clinica') return aplicar;
    if (c.alvo === 'rpc:remover_cupom_clinica') return { data: null };
    return undefined;
  });
});

function abrir(codigoDoLink?: string, onUsou = vi.fn(), soAplicado = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <CampoCupom
        agendamentoId="ag1"
        codigoDoLink={codigoDoLink}
        onMudou={onMudou}
        onUsouCodigoDoLink={onUsou}
        soAplicado={soAplicado}
      />
    </QueryClientProvider>,
  );
}

describe('tenho um cupom', () => {
  it('aplica o código digitado e avisa a tela do novo total', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Tenho um cupom' }));
    await t.user.type(screen.getByLabelText('Código do cupom'), 'verao10');
    await t.user.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() => expect(sb.de('rpc:aplicar_cupom_clinica')).toHaveLength(1));
    expect(arg(sb.de('rpc:aplicar_cupom_clinica')[0], 'rpc')).toEqual({ p_agendamento: 'ag1', p_codigo: 'VERAO10' });
    expect(await screen.findByText('Cupom VERAO10')).toBeInTheDocument();
    await waitFor(() => expect(onMudou).toHaveBeenLastCalledWith({ codigo: 'VERAO10', valorOriginal: 180, desconto: 18, total: 162 }));
  });

  it('quando não vale, mostra o motivo do banco no campo', async () => {
    aplicar = { error: { message: 'Este cupom venceu.', code: 'P0001' } };
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Tenho um cupom' }));
    await t.user.type(screen.getByLabelText('Código do cupom'), 'VELHO1');
    await t.user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(await screen.findByText('Este cupom venceu.')).toBeInTheDocument();
  });

  it('cupom já no agendamento: mostra e tira', async () => {
    aplicado = { codigo: 'VERAO10', valor_original: 180, desconto: 18 };
    const t = abrir();
    expect(await screen.findByText('Cupom VERAO10')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Tirar cupom' }));
    await waitFor(() => expect(sb.de('rpc:remover_cupom_clinica')).toHaveLength(1));
    expect(await screen.findByRole('button', { name: 'Tenho um cupom' })).toBeInTheDocument();
    await waitFor(() => expect(onMudou).toHaveBeenLastCalledWith(null));
  });

  it('código do link entra sozinho, uma vez', async () => {
    const onUsou = vi.fn();
    abrir('VERAO10', onUsou);
    await waitFor(() => expect(sb.de('rpc:aplicar_cupom_clinica')).toHaveLength(1));
    expect(onUsou).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Cupom VERAO10')).toBeInTheDocument();
  });

  it('cupom pedido na confirmação: sem cupom, não mostra o campo', async () => {
    abrir(undefined, vi.fn(), true);
    await waitFor(() => expect(sb.de('cupons_clinica_usos')).toHaveLength(1));
    await waitFor(() => expect(onMudou).toHaveBeenLastCalledWith(null));
    expect(screen.queryByRole('button', { name: 'Tenho um cupom' })).not.toBeInTheDocument();
  });

  it('cupom pedido na confirmação: o aplicado aparece e sai', async () => {
    aplicado = { codigo: 'VERAO10', valor_original: 180, desconto: 18 };
    const t = abrir(undefined, vi.fn(), true);
    await t.user.click(await screen.findByRole('button', { name: 'Tirar cupom' }));
    await waitFor(() => expect(sb.de('rpc:remover_cupom_clinica')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText('Cupom VERAO10')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Tenho um cupom' })).not.toBeInTheDocument();
  });
});
